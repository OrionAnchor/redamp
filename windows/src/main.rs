#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::{
    path::PathBuf,
    thread,
    time::{Duration, Instant},
};
use url::Url;
use tao::{
    dpi::{LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize},
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoopBuilder, EventLoopProxy},
    window::{Fullscreen, Icon, ResizeDirection, WindowBuilder},
};
use wry::{PageLoadEvent, WebContext, WebViewBuilder};

#[cfg(windows)]
use wry::WebViewBuilderExtWindows;

const ICON_PNG_BYTES: &[u8] = include_bytes!("../assets/icon_128.png");
const ICON_ICO_BYTES: &[u8] = include_bytes!("../assets/icon.ico");
const WORDMARK_PNG_BYTES: &[u8] = include_bytes!("../assets/wordmark.png");
const LOGO_HQ_PNG_BYTES: &[u8] = include_bytes!("../assets/logo_1024.png");
const INNERTUBE_JS: &str = include_str!("innertube.js");
const DSP_ENGINE_JS: &str = include_str!("dsp_engine.js");
const VISUALIZER_JS: &str = include_str!("visualizer.js");
const MINI_VIZ_JS: &str = include_str!("mini_viz.js");
const APP_UI_TEMPLATE: &str = include_str!("app_ui.js");

const YTM_HOME_URL: &str = "https://music.youtube.com";
const MINI_WIDTH: f64 = 528.0;
const MINI_HEIGHT: f64 = 324.0;
const MINI_EXPANDED_HEIGHT: f64 = 574.0;

/// Switch timings. The page owns the same numbers in app_ui.js
/// (`SWITCH_PHASE_A_MS` 480, `SWITCH_FALLBACK_PAD_MS` 300).
/// `win_mini` carries `phaseAMs`. The cover fallback waits that long plus the pad,
/// then cloaks even if the page never posts `switch_covered`.
/// Safety is 3000 ms. The page busy timer is 3400 ms, so this one settles first.
const SWITCH_PHASE_A_MS: u64 = 480;
const SWITCH_FALLBACK_PAD_MS: u64 = 300;
const SWITCH_SAFETY_MS: u64 = 3000;

const APP_DATA_NAME: &str = "RedAmp";
const WINDOW_TITLE: &str = "RedAmp";
const SINGLE_INSTANCE_MUTEX: &str = "Local\\RedAmp_Desktop_SingleInstance";

/// One-shot permit for NavigateToString (`about:blank`). Anything else still needs https.
static ALLOW_LOCAL_NAV: AtomicBool = AtomicBool::new(false);

/// Set before data removal. Close must not save settings or scrub the profile after this.
static DATA_REMOVAL: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone)]
enum UserEvent {
    WinClose,
    /// Page confirmed Remove my data. Delete this build's data and exit without saving.
    RemoveMyData,
    WinMinimize,
    WinMaximizeToggle,
    WinDrag,
    WinResize(ResizeDirection),
    WinFullscreen(bool),
    WinMiniMode {
        enabled: bool,
        reduced: bool,
        phase_a_ms: u64,
    },
    WinMiniExpand(bool),
    WinAlwaysOnTop(bool),
    WinHideToTray,
    TrayShow,
    TrayMediaCmd(&'static str),
    SmtcUpdate {
        title: String,
        artist: String,
        art: String,
        playing: bool,
    },
    SmtcTimeline {
        position: f64,
        duration: f64,
    },
    SmtcSeek(f64),
    AppReload,
    /// Main-frame navigation finished. Used to return from account pages to the player.
    PageFinished(String),
    /// Opens https://music.youtube.com in the default browser. The URL is fixed
    /// in Rust so the page cannot choose it. This does not import cookies.
    OpenYtmExternal,
    /// An allowed sign-in or YouTube URL that must stay in the main view.
    LoadInMain(String),
    NavStarted,
    NavTimeout(u64),
    NavReady,
    ShowOffline,
    LazyAssets,
    LazyHq,
    IntroDone,
    IntroFallback(u64),
    /// The page has drawn the intro's first frame with the logo on it.
    IntroFrameReady,
    /// 2.5 s backup so the window cannot stay hidden if that frame never arrives.
    IntroShowFallback,
    ModeReady,
    ModeRevealed,
    /// Page cover is opaque. Cloak and resize now. `gen` 0 means the live job.
    SwitchCovered,
    /// `phaseAMs + 300` backup so a missed `switch_covered` cannot stall the switch.
    SwitchCoverFallback(u64),
    SwitchSafety(u64),
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct IpcMessage {
    cmd: String,
    dir: Option<String>,
    enabled: Option<bool>,
    title: Option<String>,
    artist: Option<String>,
    art: Option<String>,
    playing: Option<bool>,
    position: Option<f64>,
    duration: Option<f64>,
    settings: Option<serde_json::Value>,
    reduced: Option<bool>,
    phase_a_ms: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct WindowState {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    maximized: bool,
    #[serde(default)]
    mini_x: Option<i32>,
    #[serde(default)]
    mini_y: Option<i32>,
}

/// Minimal dependency-free base64 encoder for embedding the app's PNG brand assets into the UI.
fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        out.push(if chunk.len() > 1 {
            TABLE[((n >> 6) & 63) as usize] as char
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            TABLE[(n & 63) as usize] as char
        } else {
            '='
        });
    }
    out
}

fn load_window_icon() -> Option<Icon> {
    let img = image::load_from_memory(ICON_PNG_BYTES).ok()?.into_rgba8();
    let (w, h) = img.dimensions();
    Icon::from_rgba(img.into_raw(), w, h).ok()
}

fn app_root_dir() -> PathBuf {
    let Some(base) = std::env::var_os("LOCALAPPDATA") else {
        return PathBuf::from(APP_DATA_NAME);
    };
    let path = PathBuf::from(base).join(APP_DATA_NAME);
    let _ = std::fs::create_dir_all(&path);
    path
}

fn app_data_dir(subdir: &str) -> PathBuf {
    let path = app_root_dir().join(subdir);
    let _ = std::fs::create_dir_all(&path);
    path
}

fn window_state_path() -> PathBuf {
    app_root_dir().join("window_state.json")
}

fn coord_sane(v: i32) -> bool {
    (-32000..=32000).contains(&v)
}

/// Corrupt or hand-edited geometry falls back to the default window. Integers
/// from JSON are finite; out-of-range values are rejected here.
fn window_state_sane(st: &WindowState) -> bool {
    if st.width < 780 || st.height < 520 || st.width > 16000 || st.height > 16000 {
        return false;
    }
    if !coord_sane(st.x) || !coord_sane(st.y) {
        return false;
    }
    match (st.mini_x, st.mini_y) {
        (Some(x), Some(y)) => coord_sane(x) && coord_sane(y),
        (None, None) => true,
        (Some(x), None) => coord_sane(x),
        (None, Some(y)) => coord_sane(y),
    }
}

fn load_window_state() -> Option<WindowState> {
    let raw = std::fs::read_to_string(window_state_path()).ok()?;
    if raw.len() > 4096 {
        return None;
    }
    let st: WindowState = serde_json::from_str(&raw).ok()?;
    if !window_state_sane(&st) {
        return None;
    }
    Some(st)
}

fn save_window_state(st: &WindowState) {
    if DATA_REMOVAL.load(Ordering::SeqCst) {
        return;
    }
    if st.width < 780 || st.height < 520 {
        return;
    }
    if let Ok(json) = serde_json::to_string(st) {
        let _ = std::fs::write(window_state_path(), json);
    }
}

fn settings_path() -> PathBuf {
    app_root_dir().join("settings.json")
}

fn js_quote(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string())
}

fn clamp_f64(v: f64, lo: f64, hi: f64) -> Option<f64> {
    if !v.is_finite() {
        return None;
    }
    Some(v.clamp(lo, hi))
}

fn clean_eq(v: &serde_json::Value) -> Option<Vec<f64>> {
    let arr = v.as_array()?;
    if arr.len() != 10 {
        return None;
    }
    let mut out = Vec::with_capacity(10);
    for item in arr {
        let n = item.as_f64()?;
        out.push(clamp_f64(n, -8.0, 8.0)?);
    }
    Some(out)
}

fn clean_dsp(v: &serde_json::Value) -> Option<serde_json::Value> {
    let obj = v.as_object()?;
    for key in obj.keys() {
        match key.as_str() {
            "powerEnabled" | "aiEnabled" | "aiIntensity" | "subBass" | "bassFreq"
            | "spatialWidth" | "reverb" | "balance" | "eq" | "preset" | "volume" | "muted"
            | "sinkId" => {}
            _ => return None,
        }
    }
    let mut out = serde_json::Map::new();
    if let Some(b) = obj.get("powerEnabled").and_then(|x| x.as_bool()) {
        out.insert("powerEnabled".into(), serde_json::Value::Bool(b));
    }
    if let Some(b) = obj.get("aiEnabled").and_then(|x| x.as_bool()) {
        out.insert("aiEnabled".into(), serde_json::Value::Bool(b));
    }
    if let Some(s) = obj.get("aiIntensity").and_then(|x| x.as_str()) {
        if s == "low" || s == "high" {
            out.insert("aiIntensity".into(), serde_json::Value::String(s.into()));
        }
    }
    for (key, lo, hi) in [("subBass", 0.0, 1.0), ("spatialWidth", 0.0, 1.0), ("reverb", 0.0, 1.0), ("volume", 0.0, 1.0)] {
        if let Some(n) = obj.get(key).and_then(|x| x.as_f64()) {
            out.insert(key.into(), serde_json::json!(clamp_f64(n, lo, hi)?));
        }
    }
    if let Some(n) = obj.get("balance").and_then(|x| x.as_f64()) {
        out.insert("balance".into(), serde_json::json!(clamp_f64(n, -1.0, 1.0)?));
    }
    if let Some(n) = obj.get("bassFreq").and_then(|x| x.as_f64()) {
        let hz = n.round() as i64;
        if hz == 60 || hz == 80 || hz == 100 {
            out.insert("bassFreq".into(), serde_json::json!(hz));
        }
    }
    if let Some(eq) = obj.get("eq") {
        if let Some(clean) = clean_eq(eq) {
            out.insert("eq".into(), serde_json::json!(clean));
        }
    }
    if let Some(s) = obj.get("preset").and_then(|x| x.as_str()) {
        if !s.is_empty() && s.len() <= 48 && s.chars().all(|c| c.is_ascii_graphic() || c == ' ') {
            out.insert("preset".into(), serde_json::Value::String(s.into()));
        }
    }
    if let Some(b) = obj.get("muted").and_then(|x| x.as_bool()) {
        out.insert("muted".into(), serde_json::Value::Bool(b));
    }
    if let Some(s) = obj.get("sinkId").and_then(|x| x.as_str()) {
        if s.len() <= 300 && !s.chars().any(|c| c.is_control()) {
            out.insert("sinkId".into(), serde_json::Value::String(s.into()));
        }
    }
    Some(serde_json::Value::Object(out))
}

fn clean_preset_cfg(v: &serde_json::Value) -> Option<serde_json::Value> {
    let obj = v.as_object()?;
    let label = obj.get("label").and_then(|x| x.as_str()).unwrap_or("Preset");
    if label.chars().count() > 20 || label.chars().any(|c| c.is_control()) {
        return None;
    }
    let ai_intensity = obj.get("aiIntensity").and_then(|x| x.as_str()).unwrap_or("high");
    if ai_intensity != "low" && ai_intensity != "high" {
        return None;
    }
    let bass = obj.get("bassFreq").and_then(|x| x.as_f64()).unwrap_or(80.0).round() as i64;
    if bass != 60 && bass != 80 && bass != 100 {
        return None;
    }
    let eq = obj.get("eq").and_then(clean_eq)?;
    Some(serde_json::json!({
        "label": label,
        "aiEnabled": obj.get("aiEnabled").and_then(|x| x.as_bool()).unwrap_or(true),
        "aiIntensity": ai_intensity,
        "subBass": clamp_f64(obj.get("subBass").and_then(|x| x.as_f64()).unwrap_or(0.42), 0.0, 1.0)?,
        "bassFreq": bass,
        "spatialWidth": clamp_f64(obj.get("spatialWidth").and_then(|x| x.as_f64()).unwrap_or(0.45), 0.0, 1.0)?,
        "reverb": clamp_f64(obj.get("reverb").and_then(|x| x.as_f64()).unwrap_or(0.16), 0.0, 1.0)?,
        "balance": clamp_f64(obj.get("balance").and_then(|x| x.as_f64()).unwrap_or(0.0), -1.0, 1.0)?,
        "eq": eq,
    }))
}

fn flag_01(v: &serde_json::Value) -> Option<&'static str> {
    match v {
        serde_json::Value::Bool(true) => Some("1"),
        serde_json::Value::Bool(false) => Some("0"),
        serde_json::Value::String(s) if s == "1" => Some("1"),
        serde_json::Value::String(s) if s == "0" => Some("0"),
        _ => None,
    }
}

/// Keep only RedAmp's own settings. Unknown keys are rejected so the file cannot grow
/// into a junk drawer. Returns the object that is safe to write and to inject.
fn clean_settings(value: &serde_json::Value) -> Option<serde_json::Value> {
    let obj = value.as_object()?;
    for key in obj.keys() {
        match key.as_str() {
            "dsp" | "customPresets" | "viz" | "miniViz" | "vidPaneLarge" | "closeToTray" => {}
            _ => return None,
        }
    }
    let mut out = serde_json::Map::new();
    if let Some(dsp) = obj.get("dsp") {
        if !dsp.is_null() {
            out.insert("dsp".into(), clean_dsp(dsp)?);
        }
    }
    if let Some(presets) = obj.get("customPresets") {
        if !presets.is_null() {
            let map = presets.as_object()?;
            if map.len() > 40 {
                return None;
            }
            let mut clean_map = serde_json::Map::new();
            for (key, cfg) in map {
                if key.is_empty() || key.len() > 48 || !key.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                    return None;
                }
                clean_map.insert(key.clone(), clean_preset_cfg(cfg)?);
            }
            out.insert("customPresets".into(), serde_json::Value::Object(clean_map));
        }
    }
    if let Some(viz) = obj.get("viz") {
        if !viz.is_null() {
            let viz_obj = viz.as_object()?;
            for key in viz_obj.keys() {
                match key.as_str() {
                    "mode" | "palette" | "autoCycle" => {}
                    _ => return None,
                }
            }
            let mut clean_viz = serde_json::Map::new();
            if let Some(mode) = viz_obj.get("mode").and_then(|x| x.as_str()) {
                if mode.len() > 32 || !mode.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                    return None;
                }
                clean_viz.insert("mode".into(), serde_json::Value::String(mode.into()));
            }
            if let Some(palette) = viz_obj.get("palette").and_then(|x| x.as_str()) {
                if palette.len() > 32 || !palette.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
                    return None;
                }
                clean_viz.insert("palette".into(), serde_json::Value::String(palette.into()));
            }
            if let Some(cycle) = viz_obj.get("autoCycle").and_then(|x| x.as_bool()) {
                clean_viz.insert("autoCycle".into(), serde_json::Value::Bool(cycle));
            }
            out.insert("viz".into(), serde_json::Value::Object(clean_viz));
        }
    }
    if let Some(mini) = obj.get("miniViz").and_then(|x| x.as_str()) {
        if !mini.is_empty() && mini.len() <= 32 && mini.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
            out.insert("miniViz".into(), serde_json::Value::String(mini.into()));
        }
    }
    if let Some(flag) = obj.get("vidPaneLarge").and_then(flag_01) {
        out.insert("vidPaneLarge".into(), serde_json::Value::String(flag.into()));
    }
    if let Some(flag) = obj.get("closeToTray").and_then(flag_01) {
        out.insert("closeToTray".into(), serde_json::Value::String(flag.into()));
    }
    let value = serde_json::Value::Object(out);
    let text = serde_json::to_string(&value).ok()?;
    if text.len() > 48 * 1024 {
        return None;
    }
    Some(value)
}

/// Drops a legacy recent-search list. Returns true when the key was present.
fn drop_recent_searches(value: &mut serde_json::Value) -> bool {
    match value.as_object_mut() {
        Some(obj) => obj.remove("recentSearches").is_some(),
        None => false,
    }
}

fn load_settings_value() -> serde_json::Value {
    let Ok(raw) = std::fs::read_to_string(settings_path()) else {
        return serde_json::json!({});
    };
    if raw.len() > 48 * 1024 {
        return serde_json::json!({});
    }
    let Ok(mut value) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return serde_json::json!({});
    };
    let dropped = drop_recent_searches(&mut value);
    match clean_settings(&value) {
        Some(clean) => {
            if dropped {
                let _ = save_settings_value(&clean);
            }
            clean
        }
        None => serde_json::json!({}),
    }
}

fn save_settings_value(value: &serde_json::Value) -> bool {
    if DATA_REMOVAL.load(Ordering::SeqCst) {
        return false;
    }
    let Some(clean) = clean_settings(value) else {
        return false;
    };
    let Ok(text) = serde_json::to_string(&clean) else {
        return false;
    };
    std::fs::write(settings_path(), text).is_ok()
}

fn settings_bootstrap_js(settings: &serde_json::Value) -> String {
    let json = serde_json::to_string(settings).unwrap_or_else(|_| "{}".to_string());
    format!(
        r#"(function(){{var incoming={json};window.__redampSettings=incoming;function put(k,v){{try{{if(v==null)return;localStorage.setItem(k,typeof v==="string"?v:JSON.stringify(v));}}catch(e){{}}}}if(incoming&&typeof incoming==="object"){{put("redamp_dsp_prefs_v9",incoming.dsp);put("redamp_custom_presets_v1",incoming.customPresets);put("redamp_viz_prefs_v1",incoming.viz);if(typeof incoming.miniViz==="string")put("redamp_mini_viz_v1",incoming.miniViz);if(typeof incoming.vidPaneLarge==="string")put("redamp_vid_pane_large_v1",incoming.vidPaneLarge);if(typeof incoming.closeToTray==="string")put("redamp_close_to_tray_v1",incoming.closeToTray);}}window.__redampPersistSettings=function(){{try{{var blob={{dsp:JSON.parse(localStorage.getItem("redamp_dsp_prefs_v9")||"null"),customPresets:JSON.parse(localStorage.getItem("redamp_custom_presets_v1")||"null"),viz:JSON.parse(localStorage.getItem("redamp_viz_prefs_v1")||"null"),miniViz:localStorage.getItem("redamp_mini_viz_v1"),vidPaneLarge:localStorage.getItem("redamp_vid_pane_large_v1"),closeToTray:localStorage.getItem("redamp_close_to_tray_v1")}};if(window.ipc)window.ipc.postMessage(JSON.stringify({{cmd:"settings_save",settings:blob}}));}}catch(e){{}}}};}})();"#
    )
}

#[cfg(windows)]
fn is_reparse(meta: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
    meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

#[cfg(not(windows))]
fn is_reparse(meta: &std::fs::Metadata) -> bool {
    meta.file_type().is_symlink()
}

fn path_under(root: &std::path::Path, path: &std::path::Path) -> bool {
    let Ok(canon) = std::fs::canonicalize(path) else {
        return false;
    };
    canon.starts_with(root)
}

/// Cookie store plus the Local State file that holds the os_crypt key.
fn eb_keep_file(rel: &std::path::Path) -> bool {
    if rel == std::path::Path::new("Local State") {
        return true;
    }
    let Some(parent) = rel.parent() else {
        return false;
    };
    if parent != std::path::Path::new("Default").join("Network") {
        return false;
    }
    rel.file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|name| name == "Cookies" || name.starts_with("Cookies-"))
}

fn eb_keep_dir(rel: &std::path::Path) -> bool {
    rel.as_os_str().is_empty()
        || rel == std::path::Path::new("Default")
        || rel == std::path::Path::new("Default").join("Network")
}

fn remove_reparse_link(path: &std::path::Path) {
    let _ = std::fs::remove_file(path);
    let _ = std::fs::remove_dir(path);
}

fn scrub_time_up(deadline: Option<Instant>) -> bool {
    deadline.is_some_and(|d| Instant::now() >= d)
}

fn delete_unkept(path: &std::path::Path, canon_root: &std::path::Path, deadline: Option<Instant>) {
    if scrub_time_up(deadline) {
        return;
    }
    let Ok(meta) = std::fs::symlink_metadata(path) else {
        return;
    };
    if is_reparse(&meta) {
        let lexical_ok = path.starts_with(canon_root);
        if lexical_ok {
            remove_reparse_link(path);
        }
        return;
    }
    if !path_under(canon_root, path) {
        return;
    }
    if meta.is_dir() {
        if let Ok(rd) = std::fs::read_dir(path) {
            for ent in rd.flatten() {
                if scrub_time_up(deadline) {
                    return;
                }
                delete_unkept(&ent.path(), canon_root, deadline);
            }
        }
        if !scrub_time_up(deadline) {
            let _ = std::fs::remove_dir(path);
        }
    } else if meta.is_file() {
        let _ = std::fs::remove_file(path);
    }
}

fn scrub_eb_dir(
    dir: &std::path::Path,
    eb_root: &std::path::Path,
    canon_root: &std::path::Path,
    deadline: Option<Instant>,
) {
    if scrub_time_up(deadline) {
        return;
    }
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for ent in rd.flatten() {
        if scrub_time_up(deadline) {
            return;
        }
        let path = ent.path();
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        let Ok(rel) = path.strip_prefix(eb_root) else {
            continue;
        };
        if is_reparse(&meta) {
            if path.starts_with(canon_root) && !eb_keep_file(rel) && !eb_keep_dir(rel) {
                remove_reparse_link(&path);
            }
            continue;
        }
        if !path_under(canon_root, &path) {
            continue;
        }
        if meta.is_dir() {
            if eb_keep_dir(rel) {
                scrub_eb_dir(&path, eb_root, canon_root, deadline);
            } else {
                delete_unkept(&path, canon_root, deadline);
            }
        } else if meta.is_file() && !eb_keep_file(rel) {
            let _ = std::fs::remove_file(&path);
        }
    }
}

/// Deletes everything under WebView2Profile\EBWebView except the sign-in cookie store
/// and Local State. Refuses to touch anything whose canonical path is outside that
/// profile, and never follows a symlink or junction. Errors are ignored.
/// `deadline` bounds a close-path scrub. Launch passes `None`.
fn scrub_webview_profile_until(deadline: Option<Instant>) {
    if DATA_REMOVAL.load(Ordering::SeqCst) {
        return;
    }
    let Ok(local) = std::env::var("LOCALAPPDATA") else {
        return;
    };
    let root = PathBuf::from(&local).join(APP_DATA_NAME).join("WebView2Profile");
    let Ok(root_meta) = std::fs::symlink_metadata(&root) else {
        return;
    };
    if is_reparse(&root_meta) || !root_meta.is_dir() {
        return;
    }
    let Ok(canon_root) = std::fs::canonicalize(&root) else {
        return;
    };
    if canon_root.file_name().and_then(|s| s.to_str()) != Some("WebView2Profile") {
        return;
    }
    if canon_root.parent().and_then(|p| p.file_name()).and_then(|s| s.to_str()) != Some(APP_DATA_NAME)
    {
        return;
    }
    let expected = PathBuf::from(&local).join(APP_DATA_NAME).join("WebView2Profile");
    let Ok(canon_expected) = std::fs::canonicalize(&expected) else {
        return;
    };
    if canon_root != canon_expected {
        return;
    }
    let eb = canon_root.join("EBWebView");
    let Ok(eb_meta) = std::fs::symlink_metadata(&eb) else {
        return;
    };
    if is_reparse(&eb_meta) || !eb_meta.is_dir() {
        return;
    }
    if !path_under(&canon_root, &eb) {
        return;
    }
    scrub_eb_dir(&eb, &eb, &canon_root, deadline);
    trim_tracker_cookies(&canon_root, deadline);
}

fn scrub_webview_profile() {
    scrub_webview_profile_until(None);
}

/// Close path. File deletes and the cookie trim stop when `limit` elapses.
fn scrub_webview_profile_bounded(limit: Duration) {
    scrub_webview_profile_until(Some(Instant::now() + limit));
}

/// Data removal may only target this build's own data folder.
fn data_removal_app_name_ok(name: &str) -> bool {
    name == APP_DATA_NAME
}

/// Direct children of the data root that Remove my data may delete.
/// Anything else in that folder, including test logs, is left in place.
fn data_removal_entry_allowed(name: &str) -> bool {
    name == "WebView2Profile" || data_removal_root_file(name)
}

fn data_removal_root_file(name: &str) -> bool {
    matches!(
        name,
        "settings.json" | "window_state.json" | "redamp.ico" | "redamp_icon.png"
    )
}

fn path_is_plain(path: &std::path::Path) -> bool {
    path.is_absolute()
        && path.components().all(|component| {
            !matches!(
                component,
                std::path::Component::ParentDir | std::path::Component::CurDir
            )
        })
}

fn strip_verbatim(path: &std::path::Path) -> PathBuf {
    let text = path.as_os_str().to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{rest}"));
    }
    if let Some(rest) = text.strip_prefix(r"\\?\") {
        return PathBuf::from(rest);
    }
    path.to_path_buf()
}

/// `canon_root` is exactly `canon_local/app_name`. Both paths are already canonical.
fn data_removal_canon_ok(
    canon_local: &std::path::Path,
    app_name: &str,
    canon_root: &std::path::Path,
) -> bool {
    if !data_removal_app_name_ok(app_name) || !path_is_plain(canon_local) || !path_is_plain(canon_root)
    {
        return false;
    }
    if canon_root.file_name().and_then(|s| s.to_str()) != Some(app_name) {
        return false;
    }
    canon_root.parent() == Some(canon_local)
}

/// True when `canon_candidate` is the data root or a path inside it.
/// `..` components are refused. `RedAmpExtra` does not match `RedAmp`.
fn data_removal_target_ok(
    canon_local: &std::path::Path,
    app_name: &str,
    canon_candidate: &std::path::Path,
) -> bool {
    if !path_is_plain(canon_candidate) {
        return false;
    }
    let root = canon_local.join(app_name);
    if !data_removal_canon_ok(canon_local, app_name, &root) {
        return false;
    }
    canon_candidate == root || canon_candidate.starts_with(&root)
}

/// The Start Menu shortcut Remove my data may delete. This only compares paths.
fn shipping_shortcut_ok(canon_appdata: &std::path::Path, canon_lnk: &std::path::Path) -> bool {
    if !path_is_plain(canon_appdata) || !path_is_plain(canon_lnk) {
        return false;
    }
    let expected = canon_appdata
        .join("Microsoft")
        .join("Windows")
        .join("Start Menu")
        .join("Programs")
        .join("RedAmp.lnk");
    canon_lnk == expected
}

fn reparse_link_inside(canon_root: &std::path::Path, path: &std::path::Path) -> bool {
    let root = strip_verbatim(canon_root);
    let path = strip_verbatim(path);
    if !path_is_plain(&root) || !path_is_plain(&path) {
        return false;
    }
    path.starts_with(&root) && path != root
}

/// Resolves `<local>/<app_name>` only when that directory is not a reparse point
/// and its canonical path is exactly that child of `local`.
fn confined_data_root(local_app_data: &std::path::Path, app_name: &str) -> Option<PathBuf> {
    if !data_removal_app_name_ok(app_name) {
        return None;
    }
    let local_meta = std::fs::symlink_metadata(local_app_data).ok()?;
    if is_reparse(&local_meta) || !local_meta.is_dir() {
        return None;
    }
    let root = local_app_data.join(app_name);
    let root_meta = std::fs::symlink_metadata(&root).ok()?;
    if is_reparse(&root_meta) || !root_meta.is_dir() {
        return None;
    }
    let canon_local = std::fs::canonicalize(local_app_data).ok()?;
    let canon_root = std::fs::canonicalize(&root).ok()?;
    if !data_removal_canon_ok(&canon_local, app_name, &canon_root) {
        return None;
    }
    if !data_removal_target_ok(&canon_local, app_name, &canon_root) {
        return None;
    }
    Some(canon_root)
}

fn delete_confined_tree(
    dir: &std::path::Path,
    canon_root: &std::path::Path,
    canon_local: &std::path::Path,
    app_name: &str,
) {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return;
    };
    for ent in rd.flatten() {
        let path = ent.path();
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if is_reparse(&meta) {
            if reparse_link_inside(canon_root, &path) {
                remove_reparse_link(&path);
            }
            continue;
        }
        let Ok(canon_child) = std::fs::canonicalize(&path) else {
            continue;
        };
        if !data_removal_target_ok(canon_local, app_name, &canon_child) {
            continue;
        }
        if meta.is_dir() {
            delete_confined_tree(&path, canon_root, canon_local, app_name);
            let _ = std::fs::remove_dir(&canon_child);
        } else if meta.is_file() {
            let _ = std::fs::remove_file(&canon_child);
        }
    }
}

/// Deletes the allowlisted root entries. The WebView2 profile is removed in full,
/// including Local State and Cookies. Other names in the data root are kept.
/// Per-file errors are ignored. The data root is removed only when it is empty.
fn purge_confined_data_root(canon_root: &std::path::Path) {
    let Some(app_name) = canon_root.file_name().and_then(|s| s.to_str()) else {
        return;
    };
    let Some(canon_local) = canon_root.parent() else {
        return;
    };
    if !data_removal_canon_ok(canon_local, app_name, canon_root) {
        return;
    }
    let Ok(rd) = std::fs::read_dir(canon_root) else {
        return;
    };
    for ent in rd.flatten() {
        let path = ent.path();
        let file_name = ent.file_name();
        let Some(name) = file_name.to_str() else {
            continue;
        };
        if !data_removal_entry_allowed(name) {
            continue;
        }
        let Ok(meta) = std::fs::symlink_metadata(&path) else {
            continue;
        };
        if is_reparse(&meta) {
            if reparse_link_inside(canon_root, &path) {
                remove_reparse_link(&path);
            }
            continue;
        }
        let Ok(canon_child) = std::fs::canonicalize(&path) else {
            continue;
        };
        if !data_removal_target_ok(canon_local, app_name, &canon_child) {
            continue;
        }
        if name == "WebView2Profile" && meta.is_dir() {
            delete_confined_tree(&path, canon_root, canon_local, app_name);
            let _ = std::fs::remove_dir(&canon_child);
        } else if meta.is_file() && data_removal_root_file(name) {
            let _ = std::fs::remove_file(&canon_child);
        }
    }
    let _ = std::fs::remove_dir(canon_root);
}

/// Deletes `<local_app_data>/<app_name>` when confinement passes. Does not create
/// the folder, and does not read the process `LOCALAPPDATA` value.
fn remove_my_data_at(local_app_data: &std::path::Path, app_name: &str) -> bool {
    let Some(canon_root) = confined_data_root(local_app_data, app_name) else {
        return false;
    };
    purge_confined_data_root(&canon_root);
    true
}

/// Exit path for Remove my data. Uses this build's data folder only.
/// Tests call `remove_my_data_at` with a scratch directory instead of this.
fn finish_data_removal() {
    if let Some(local) = std::env::var_os("LOCALAPPDATA") {
        let _ = remove_my_data_at(std::path::Path::new(&local), APP_DATA_NAME);
    }
    #[cfg(windows)]
    remove_shipping_identity();
}

/// Sign-in hosts. A cookie row stays when its host is one of these or a subdomain.
const COOKIE_KEEP_ROOTS: &[&str] = &[
    "youtube.com",
    "google.com",
    "youtube-nocookie.com",
    "gstatic.com",
    "googleusercontent.com",
];

#[cfg_attr(not(all(windows, target_arch = "x86_64")), allow(dead_code))]
fn host_is_or_under(host: &str, root: &str) -> bool {
    if host == root {
        return true;
    }
    match host.len().checked_sub(root.len().saturating_add(1)) {
        Some(idx) => host.as_bytes().get(idx) == Some(&b'.') && host.ends_with(root),
        None => false,
    }
}

/// `host_key` from the Chromium cookie table. Leading dots are domain cookies.
/// This decides keep vs delete. It does not read a cookie value.
#[cfg_attr(not(all(windows, target_arch = "x86_64")), allow(dead_code))]
fn cookie_host_kept(host_key: &str) -> bool {
    let mut host = host_key.trim();
    while let Some(rest) = host.strip_prefix('.') {
        host = rest;
    }
    if host.is_empty() || host.len() > 253 {
        return false;
    }
    if host.bytes().any(|b| {
        !matches!(b, b'a'..=b'z' | b'A'..=b'Z' | b'0'..=b'9' | b'.' | b'-')
    }) {
        return false;
    }
    let host = host.to_ascii_lowercase();
    COOKIE_KEEP_ROOTS
        .iter()
        .any(|root| host_is_or_under(&host, root))
}

#[cfg(all(windows, target_arch = "x86_64"))]
fn sqlite_open_text(path: &std::path::Path) -> Option<String> {
    let s = path.to_str()?;
    if let Some(rest) = s.strip_prefix(r"\\?\UNC\") {
        return Some(format!(r"\\{rest}"));
    }
    if let Some(rest) = s.strip_prefix(r"\\?\") {
        return Some(rest.to_string());
    }
    Some(s.to_string())
}

#[cfg(all(windows, target_arch = "x86_64"))]
fn looks_like_sqlite(path: &std::path::Path) -> bool {
    use std::io::Read;
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let mut hdr = [0u8; 16];
    file.read_exact(&mut hdr).is_ok() && &hdr == b"SQLite format 3\0"
}

/// Aborts a long cookie statement once the scrub deadline has passed.
#[cfg(all(windows, target_arch = "x86_64"))]
unsafe extern "system" fn cookie_trim_progress(arg: *mut std::ffi::c_void) -> i32 {
    if arg.is_null() {
        return 1;
    }
    let deadline = unsafe { &*(arg as *const Instant) };
    if Instant::now() >= *deadline {
        1
    } else {
        0
    }
}

/// Deletes ad and tracker rows from the kept Cookies database.
/// Opens the file only after the caller has checked it is the profile's own
/// SQLite DB. Reads `host_key` only, never cookie values. Any error skips.
#[cfg(all(windows, target_arch = "x86_64"))]
fn trim_tracker_cookies(canon_root: &std::path::Path, deadline: Option<Instant>) {
    let cap = Instant::now() + Duration::from_millis(800);
    let cap = match deadline {
        Some(d) if d < cap => d,
        _ => cap,
    };
    if Instant::now() >= cap {
        return;
    }
    let cookies = canon_root
        .join("EBWebView")
        .join("Default")
        .join("Network")
        .join("Cookies");
    let Ok(meta) = std::fs::symlink_metadata(&cookies) else {
        return;
    };
    if is_reparse(&meta) || !meta.is_file() || meta.len() < 100 {
        return;
    }
    if !path_under(canon_root, &cookies) || !looks_like_sqlite(&cookies) {
        return;
    }
    let Some(open_path) = sqlite_open_text(&cookies) else {
        return;
    };
    let Ok(expected) = std::fs::canonicalize(&cookies) else {
        return;
    };
    let Ok(opened) = std::fs::canonicalize(&open_path) else {
        return;
    };
    if opened != expected {
        return;
    }
    let _ = trim_cookies_db(&open_path, cap);
}

#[cfg(not(all(windows, target_arch = "x86_64")))]
fn trim_tracker_cookies(_canon_root: &std::path::Path, _deadline: Option<Instant>) {}

#[cfg(all(windows, target_arch = "x86_64"))]
fn trim_cookies_db(path: &str, deadline: Instant) -> Option<()> {
    use std::ffi::{c_char, c_void, CString};
    use windows::core::PCSTR;
    use windows::Win32::Foundation::{FreeLibrary, HMODULE};
    use windows::Win32::System::LibraryLoader::{
        GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32,
    };

    const SQLITE_OK: i32 = 0;
    const SQLITE_ROW: i32 = 100;
    const SQLITE_DONE: i32 = 101;
    const SQLITE_OPEN_READWRITE: i32 = 2;

    type OpenV2 = unsafe extern "system" fn(*const c_char, *mut *mut c_void, i32, *const c_char) -> i32;
    type BusyTimeout = unsafe extern "system" fn(*mut c_void, i32) -> i32;
    type ExecFn = unsafe extern "system" fn(
        *mut c_void,
        *const c_char,
        *mut c_void,
        *mut c_void,
        *mut *mut c_char,
    ) -> i32;
    type PrepareV2 = unsafe extern "system" fn(
        *mut c_void,
        *const c_char,
        i32,
        *mut *mut c_void,
        *mut *const c_char,
    ) -> i32;
    type BindText = unsafe extern "system" fn(*mut c_void, i32, *const c_char, i32, *mut c_void) -> i32;
    type StepFn = unsafe extern "system" fn(*mut c_void) -> i32;
    type ColText = unsafe extern "system" fn(*mut c_void, i32) -> *const u8;
    type ColBytes = unsafe extern "system" fn(*mut c_void, i32) -> i32;
    type FinalizeFn = unsafe extern "system" fn(*mut c_void) -> i32;
    type ResetFn = unsafe extern "system" fn(*mut c_void) -> i32;
    type CloseFn = unsafe extern "system" fn(*mut c_void) -> i32;
    type ProgressFn = unsafe extern "system" fn(
        *mut c_void,
        i32,
        Option<unsafe extern "system" fn(*mut c_void) -> i32>,
        *mut c_void,
    );

    struct LibGuard(HMODULE);
    impl Drop for LibGuard {
        fn drop(&mut self) {
            unsafe {
                let _ = FreeLibrary(self.0);
            }
        }
    }
    struct DbGuard {
        close: CloseFn,
        db: *mut c_void,
    }
    impl Drop for DbGuard {
        fn drop(&mut self) {
            if !self.db.is_null() {
                unsafe {
                    let _ = (self.close)(self.db);
                }
                self.db = std::ptr::null_mut();
            }
        }
    }
    struct StmtGuard {
        finalize: FinalizeFn,
        stmt: *mut c_void,
    }
    impl Drop for StmtGuard {
        fn drop(&mut self) {
            if !self.stmt.is_null() {
                unsafe {
                    let _ = (self.finalize)(self.stmt);
                }
                self.stmt = std::ptr::null_mut();
            }
        }
    }
    struct TxGuard {
        exec: ExecFn,
        db: *mut c_void,
        commit: bool,
    }
    impl Drop for TxGuard {
        fn drop(&mut self) {
            let sql = if self.commit {
                "COMMIT"
            } else {
                "ROLLBACK"
            };
            if let Ok(c) = CString::new(sql) {
                let rc = unsafe {
                    (self.exec)(
                        self.db,
                        c.as_ptr(),
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                        std::ptr::null_mut(),
                    )
                };
                if self.commit && rc != 0 {
                    if let Ok(back) = CString::new("ROLLBACK") {
                        unsafe {
                            let _ = (self.exec)(
                                self.db,
                                back.as_ptr(),
                                std::ptr::null_mut(),
                                std::ptr::null_mut(),
                                std::ptr::null_mut(),
                            );
                        }
                    }
                }
            }
        }
    }

    fn sym<T>(module: HMODULE, name: &str) -> Option<T> {
        let c = CString::new(name).ok()?;
        let proc = unsafe { GetProcAddress(module, PCSTR(c.as_ptr() as *const u8)) };
        proc.map(|f| unsafe { std::mem::transmute_copy(&f) })
    }

    if Instant::now() >= deadline {
        return None;
    }
    let wide: Vec<u16> = "winsqlite3.dll"
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let lib = unsafe {
        LoadLibraryExW(
            windows::core::PCWSTR(wide.as_ptr()),
            None,
            LOAD_LIBRARY_SEARCH_SYSTEM32,
        )
        .ok()?
    };
    let _lib = LibGuard(lib);
    let open_v2: OpenV2 = sym(lib, "sqlite3_open_v2")?;
    let busy: BusyTimeout = sym(lib, "sqlite3_busy_timeout")?;
    let exec: ExecFn = sym(lib, "sqlite3_exec")?;
    let prepare: PrepareV2 = sym(lib, "sqlite3_prepare_v2")?;
    let bind_text: BindText = sym(lib, "sqlite3_bind_text")?;
    let step: StepFn = sym(lib, "sqlite3_step")?;
    let col_text: ColText = sym(lib, "sqlite3_column_text")?;
    let col_bytes: ColBytes = sym(lib, "sqlite3_column_bytes")?;
    let finalize: FinalizeFn = sym(lib, "sqlite3_finalize")?;
    let reset: ResetFn = sym(lib, "sqlite3_reset")?;
    let close: CloseFn = sym(lib, "sqlite3_close")?;
    let progress: ProgressFn = sym(lib, "sqlite3_progress_handler")?;

    let c_path = CString::new(path).ok()?;
    let mut raw = std::ptr::null_mut();
    let rc = unsafe {
        open_v2(
            c_path.as_ptr(),
            &mut raw,
            SQLITE_OPEN_READWRITE,
            std::ptr::null(),
        )
    };
    if raw.is_null() {
        return None;
    }
    let db = DbGuard { close, db: raw };
    if rc != SQLITE_OK {
        return None;
    }
    if unsafe { busy(db.db, 250) } != SQLITE_OK {
        return None;
    }
    unsafe {
        progress(
            db.db,
            2000,
            Some(cookie_trim_progress),
            &deadline as *const Instant as *mut c_void,
        );
    }
    struct ProgressOff {
        progress: ProgressFn,
        db: *mut c_void,
    }
    impl Drop for ProgressOff {
        fn drop(&mut self) {
            unsafe {
                (self.progress)(self.db, 0, None, std::ptr::null_mut());
            }
        }
    }
    let _progress_off = ProgressOff {
        progress,
        db: db.db,
    };

    let begin = CString::new("BEGIN IMMEDIATE").ok()?;
    if unsafe {
        exec(
            db.db,
            begin.as_ptr(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    } != SQLITE_OK
    {
        return None;
    }
    let mut tx = TxGuard {
        exec,
        db: db.db,
        commit: false,
    };

    let select_sql = CString::new("SELECT DISTINCT host_key FROM cookies").ok()?;
    let mut select_raw = std::ptr::null_mut();
    let rc = unsafe {
        prepare(
            db.db,
            select_sql.as_ptr(),
            -1,
            &mut select_raw,
            std::ptr::null_mut(),
        )
    };
    if rc != SQLITE_OK || select_raw.is_null() {
        if !select_raw.is_null() {
            unsafe {
                let _ = finalize(select_raw);
            }
        }
        return None;
    }
    let select_stmt = StmtGuard {
        finalize,
        stmt: select_raw,
    };
    let mut drop_hosts: Vec<String> = Vec::new();
    loop {
        if Instant::now() >= deadline {
            return None;
        }
        let rc = unsafe { step(select_stmt.stmt) };
        if rc == SQLITE_DONE {
            break;
        }
        if rc != SQLITE_ROW {
            return None;
        }
        let nbytes = unsafe { col_bytes(select_stmt.stmt, 0) };
        let ptr = unsafe { col_text(select_stmt.stmt, 0) };
        if ptr.is_null() || nbytes <= 0 || nbytes > 512 {
            continue;
        }
        let slice = unsafe { std::slice::from_raw_parts(ptr, nbytes as usize) };
        let Ok(text) = std::str::from_utf8(slice) else {
            continue;
        };
        if !cookie_host_kept(text) {
            drop_hosts.push(text.to_string());
        }
        if drop_hosts.len() >= 4096 {
            break;
        }
    }
    drop(select_stmt);
    if drop_hosts.is_empty() {
        return None;
    }

    let delete_sql = CString::new("DELETE FROM cookies WHERE host_key = ?").ok()?;
    let mut delete_raw = std::ptr::null_mut();
    let rc = unsafe {
        prepare(
            db.db,
            delete_sql.as_ptr(),
            -1,
            &mut delete_raw,
            std::ptr::null_mut(),
        )
    };
    if rc != SQLITE_OK || delete_raw.is_null() {
        if !delete_raw.is_null() {
            unsafe {
                let _ = finalize(delete_raw);
            }
        }
        return None;
    }
    let delete_stmt = StmtGuard {
        finalize,
        stmt: delete_raw,
    };
    let transient = -1isize as *mut c_void;
    for host in &drop_hosts {
        if Instant::now() >= deadline {
            return None;
        }
        let Ok(c_host) = CString::new(host.as_str()) else {
            continue;
        };
        let n = c_host.as_bytes().len() as i32;
        if unsafe { bind_text(delete_stmt.stmt, 1, c_host.as_ptr(), n, transient) } != SQLITE_OK {
            return None;
        }
        if unsafe { step(delete_stmt.stmt) } != SQLITE_DONE {
            return None;
        }
        if unsafe { reset(delete_stmt.stmt) } != SQLITE_OK {
            return None;
        }
    }
    drop(delete_stmt);
    tx.commit = true;
    Some(())
}

fn inject_brand(webview: &wry::WebView, logo_uri: &str, wordmark_uri: &str) {
    let brand = format!(
        "window.__redampSetBrandUris&&window.__redampSetBrandUris({},{});",
        js_quote(logo_uri),
        js_quote(wordmark_uri)
    );
    let _ = webview.evaluate_script(&brand);
}

fn inject_lazy_assets(webview: &wry::WebView, logo_uri: &str, wordmark_uri: &str) {
    inject_brand(webview, logo_uri, wordmark_uri);
    let _ = webview.evaluate_script(VISUALIZER_JS);
    let _ = webview.evaluate_script(MINI_VIZ_JS);
    let _ = webview.evaluate_script("window.__redampLazyReady&&window.__redampLazyReady();");
}

fn inject_hq_logo(webview: &wry::WebView, hq_uri: &str) {
    let js = format!(
        "window.__redampSetHqLogo&&window.__redampSetHqLogo({});",
        js_quote(hq_uri)
    );
    let _ = webview.evaluate_script(&js);
}

const NAV_PROBE_JS: &str = r#"(function(){setTimeout(function(){try{var blob=(document.title||"")+" "+((document.body&&document.body.innerText)||"").slice(0,500);if(/ERR_[A-Z0-9_]+|can't reach this page|not connected to the internet|NAME_NOT_RESOLVED|DNS_PROBE/i.test(blob)){window.ipc&&window.ipc.postMessage(JSON.stringify({cmd:"nav_failed"}));}}catch(e){}},300);})();"#;

fn offline_html(logo_uri: &str) -> String {
    format!(
        r#"<!DOCTYPE html><html><head><meta charset="utf-8"><title>RedAmp</title></head><body style="margin:0;background:#040407;color:#f4f4f5;font-family:Segoe UI,sans-serif;height:100vh;display:flex;align-items:center;justify-content:center;">
<div style="width:min(440px,92vw);text-align:center;padding:28px 22px;border:1px solid rgba(255,23,68,0.45);border-radius:18px;background:#0a0a0c;box-shadow:0 0 0 1px rgba(255,255,255,0.06);">
<img alt="" src="{logo}" style="width:72px;height:72px;object-fit:contain;margin-bottom:12px;">
<div style="letter-spacing:0.18em;font-size:12px;font-weight:700;color:#FF1744;">REDAMP</div>
<h1 style="font-size:22px;margin:10px 0 8px;">Can't reach YouTube Music</h1>
<p style="font-size:14px;line-height:1.45;color:#d4d4d8;margin:0 0 18px;">The music page did not load. Check the connection, then try again. Nothing is downloaded from anywhere else.</p>
<div style="display:flex;gap:8px;justify-content:center;">
<button id="retry" type="button" style="border:0;background:#FF1744;color:#fff;border-radius:999px;padding:9px 16px;font-weight:700;cursor:pointer;">Retry</button>
<button id="quit" type="button" style="border:1px solid rgba(255,255,255,0.2);background:transparent;color:#fff;border-radius:999px;padding:9px 16px;font-weight:600;cursor:pointer;">Quit</button>
</div></div>
<script>
function post(cmd){{try{{window.ipc&&window.ipc.postMessage(JSON.stringify({{cmd:cmd}}));}}catch(e){{}}}}
document.getElementById("retry").onclick=function(){{post("offline_retry");}};
document.getElementById("quit").onclick=function(){{post("offline_quit");}};
</script></body></html>"#,
        logo = logo_uri
    )
}

#[cfg(windows)]
fn show_webview_runtime_dialog() {
    use windows::{
        core::w,
        Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK},
    };
    unsafe {
        let _ = MessageBoxW(
            None,
            w!("RedAmp needs the Microsoft WebView2 Runtime.\n\nDownload the Evergreen Runtime from Microsoft and install it, then open RedAmp again:\nhttps://developer.microsoft.com/microsoft-edge/webview2/\n\nRedAmp does not download it for you."),
            w!("RedAmp"),
            MB_OK | MB_ICONERROR,
        );
    }
}

/// After the WebView is closed, wait until the WebView2 browser process is gone,
/// up to 3 seconds. Returns immediately when no msedgewebview2 child is running.
#[cfg(windows)]
fn wait_for_webview_exit(timeout: Duration) {
    use std::time::Instant;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    };
    let root = std::process::id();
    let start = Instant::now();
    loop {
        let alive = unsafe {
            let snap = match CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) {
                Ok(handle) => handle,
                Err(_) => {
                    thread::sleep(Duration::from_millis(400));
                    return;
                }
            };
            let mut rows: Vec<(u32, u32, bool)> = Vec::new();
            let mut ent = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..PROCESSENTRY32W::default()
            };
            if Process32FirstW(snap, &mut ent).is_ok() {
                loop {
                    let end = ent
                        .szExeFile
                        .iter()
                        .position(|c| *c == 0)
                        .unwrap_or(ent.szExeFile.len());
                    let name = String::from_utf16_lossy(&ent.szExeFile[..end]);
                    let web = name.to_ascii_lowercase().starts_with("msedgewebview2");
                    rows.push((ent.th32ProcessID, ent.th32ParentProcessID, web));
                    ent.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
                    if Process32NextW(snap, &mut ent).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);
            rows.iter().any(|(pid, parent, web)| {
                if !web {
                    return false;
                }
                let mut cur = *parent;
                for _ in 0..8 {
                    if cur == root {
                        return true;
                    }
                    if cur == 0 || cur == *pid {
                        break;
                    }
                    cur = rows
                        .iter()
                        .find(|(id, _, _)| *id == cur)
                        .map(|(_, p, _)| *p)
                        .unwrap_or(0);
                }
                false
            })
        };
        if !alive || start.elapsed() >= timeout {
            return;
        }
        thread::sleep(Duration::from_millis(40));
    }
}

fn parse_resize_dir(s: &str) -> Option<ResizeDirection> {
    match s {
        "n" => Some(ResizeDirection::North),
        "s" => Some(ResizeDirection::South),
        "e" => Some(ResizeDirection::East),
        "w" => Some(ResizeDirection::West),
        "ne" => Some(ResizeDirection::NorthEast),
        "nw" => Some(ResizeDirection::NorthWest),
        "se" => Some(ResizeDirection::SouthEast),
        "sw" => Some(ResizeDirection::SouthWest),
        _ => None,
    }
}

fn is_local_page_url(url: &str) -> bool {
    url == "about:blank" || url.starts_with("about:blank?") || url.starts_with("about:blank#")
}

fn begin_local_page() {
    ALLOW_LOCAL_NAV.store(true, Ordering::SeqCst);
}

/// https URL parsed by the `url` crate. Rejects userinfo, backslashes, non-default
/// ports, and IDN / punycode hosts. Exact host match is the caller's job.
fn parse_strict_https(raw: &str) -> Option<Url> {
    if raw.is_empty() || raw.len() > 4096 || raw.contains('\\') || raw.contains('@') {
        return None;
    }
    let parsed = Url::parse(raw).ok()?;
    if parsed.scheme() != "https" {
        return None;
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return None;
    }
    if parsed.port().is_some() {
        return None;
    }
    let host = parsed.host_str()?;
    if host.is_empty() || host.len() > 253 || !host.is_ascii() || host.contains("xn--") {
        return None;
    }
    Some(parsed)
}

/// Lock-screen art is fetched by Windows, so it stays on YouTube and Google image hosts.
fn smtc_art_ok(art: &str) -> bool {
    let Some(parsed) = parse_strict_https(art) else {
        return false;
    };
    let host = parsed.host_str().unwrap_or("");
    const ROOTS: &[&str] = &[
        "googleusercontent.com",
        "ggpht.com",
        "ytimg.com",
        "youtube.com",
        "gstatic.com",
    ];
    ROOTS.iter().any(|root| host_is_or_under(host, root))
}

/// Tray and SMTC commands are fixed literals. Anything else is not interpolated into script.
fn media_cmd_script(cmd: &str) -> Option<String> {
    match cmd {
        "play" | "pause" | "play_pause" | "next" | "prev" | "toggle_mini" => Some(format!(
            "window.__redampMediaCmd && window.__redampMediaCmd('{cmd}');"
        )),
        _ => None,
    }
}

/// Exact hosts only. `accounts.google.com` must not prefix-match `accounts.google.com.evil`.
const AUTH_CHROME_HOSTS: &[&str] = &[
        "accounts.google.com",
        "accounts.google.ae",
        "accounts.google.at",
        "accounts.google.be",
        "accounts.google.ca",
        "accounts.google.ch",
        "accounts.google.cl",
        "accounts.google.co.id",
        "accounts.google.co.il",
        "accounts.google.co.in",
        "accounts.google.co.jp",
        "accounts.google.co.kr",
        "accounts.google.co.nz",
        "accounts.google.co.th",
        "accounts.google.co.uk",
        "accounts.google.co.za",
        "accounts.google.com.ar",
        "accounts.google.com.au",
        "accounts.google.com.bd",
        "accounts.google.com.br",
        "accounts.google.com.co",
        "accounts.google.com.eg",
        "accounts.google.com.hk",
        "accounts.google.com.mx",
        "accounts.google.com.my",
        "accounts.google.com.ng",
        "accounts.google.com.pe",
        "accounts.google.com.ph",
        "accounts.google.com.pk",
        "accounts.google.com.sa",
        "accounts.google.com.sg",
        "accounts.google.com.tr",
        "accounts.google.com.tw",
        "accounts.google.com.ua",
        "accounts.google.com.vn",
        "accounts.google.cz",
        "accounts.google.de",
        "accounts.google.dk",
        "accounts.google.es",
        "accounts.google.fi",
        "accounts.google.fr",
        "accounts.google.gr",
        "accounts.google.hu",
        "accounts.google.ie",
        "accounts.google.it",
        "accounts.google.nl",
        "accounts.google.no",
        "accounts.google.pl",
        "accounts.google.pt",
        "accounts.google.ro",
        "accounts.google.se",
        "accounts.youtube.com",
        "apis.google.com",
        "consent.google.com",
        "consent.youtube.com",
        "contacts.google.com",
        "content-autofill.googleapis.com",
        "gds.google.com",
        "google.com",
        "m.youtube.com",
        "myaccount.google.com",
        "ogs.google.com",
        "play.google.com",
        "ssl.gstatic.com",
        "www.google.com",
        "www.gstatic.com",
        "www.youtube.com",
        "youtube.com",
];

fn is_auth_chrome_host(host: &str) -> bool {
    AUTH_CHROME_HOSTS.contains(&host)
}

/// https only, exact host. Used for top-level documents and in-window sign-in.
/// `file:`, `javascript:`, `data:`, `blob:`, and `ftp:` never match.
/// `about:blank` matches only for the one navigation that shows the offline page.
fn is_allowed_document_url(url: &str) -> bool {
    if is_local_page_url(url) {
        return ALLOW_LOCAL_NAV.swap(false, Ordering::SeqCst);
    }
    let Some(parsed) = parse_strict_https(url) else {
        return false;
    };
    let host = parsed.host_str().unwrap_or("");
    host == "music.youtube.com" || is_auth_chrome_host(host)
}

const IPC_BODY_MAX: usize = 8192;

fn accept_ipc(body: &str) -> Option<IpcMessage> {
    if body.is_empty() || body.len() > 48 * 1024 {
        return None;
    }
    let msg: IpcMessage = serde_json::from_str(body).ok()?;
    if msg.cmd != "settings_save" && body.len() > IPC_BODY_MAX {
        return None;
    }
    if msg.cmd.is_empty() || msg.cmd.len() > 64 {
        return None;
    }
    if msg.dir.as_ref().is_some_and(|d| d.len() > 8) {
        return None;
    }
    if msg.title.as_ref().is_some_and(|s| s.len() > 300) {
        return None;
    }
    if msg.artist.as_ref().is_some_and(|s| s.len() > 300) {
        return None;
    }
    if let Some(art) = &msg.art {
        if art.len() > 2048 {
            return None;
        }
        if !art.is_empty()
            && (!art.starts_with("https://") || art.contains([' ', '\n', '\r', '"']))
        {
            return None;
        }
    }
    if let Some(p) = msg.position {
        if !p.is_finite() || !(0.0..=604_800.0).contains(&p) {
            return None;
        }
    }
    if let Some(d) = msg.duration {
        if !d.is_finite() || !(0.0..=604_800.0).contains(&d) {
            return None;
        }
    }
    if let (Some(p), Some(d)) = (msg.position, msg.duration) {
        if p > d + 2.0 {
            return None;
        }
    }
    Some(msg)
}

/// Main-frame init script. No-op in subframes and on any other host.
fn guarded_init_script(body: &str) -> String {
    let hosts = AUTH_CHROME_HOSTS
        .iter()
        .map(|host| format!("\"{host}\""))
        .collect::<Vec<_>>()
        .join(",");
    format!(
        "(function(){{if(window.top!==window)return;var h=location.hostname||'';if(h!=='music.youtube.com'){{var ok=false;var a=[{0}];for(var i=0;i<a.length;i++)if(a[i]===h){{ok=true;break;}}if(!ok)return;}}\n{1}\n}})();",
        hosts, body
    )
}

fn is_ipc_host(host: Option<&str>) -> bool {
    match host {
        Some("music.youtube.com") => true,
        Some(host) => is_auth_chrome_host(host),
        None => false,
    }
}

/// IPC origin. The `url` crate parses the page URL WebView2 reported.
/// `about:blank` is accepted only for the offline page's Retry and Quit commands.
fn ipc_origin_ok(page_url: &str, cmd: &str) -> bool {
    if is_local_page_url(page_url) {
        return cmd == "offline_retry" || cmd == "offline_quit";
    }
    let Some(parsed) = parse_strict_https(page_url) else {
        return false;
    };
    is_ipc_host(parsed.host_str())
}

fn ipc_command_allowed(cmd: &str) -> bool {
    matches!(
        cmd,
        "win_close"
            | "win_minimize"
            | "win_maximize"
            | "win_drag"
            | "win_resize"
            | "win_fullscreen"
            | "win_mini"
            | "switch_covered"
            | "intro_done"
            | "intro_frame_ready"
            | "mode_ready"
            | "mode_revealed"
            | "win_mini_expand"
            | "win_always_on_top"
            | "win_hide_tray"
            | "smtc_update"
            | "smtc_timeline"
            | "app_reload"
            | "open_ytm_external"
            | "settings_save"
            | "nav_ok"
            | "nav_failed"
            | "offline_retry"
            | "offline_quit"
            | "lazy_assets"
            | "remove_my_data"
    )
}

/// Remove my data accepts `{"cmd":"remove_my_data"}` and nothing else.
fn ipc_cmd_only(body: &str, cmd: &str) -> bool {
    if body.is_empty() || body.len() > IPC_BODY_MAX {
        return false;
    }
    let Ok(value) = serde_json::from_str::<serde_json::Value>(body) else {
        return false;
    };
    let Some(obj) = value.as_object() else {
        return false;
    };
    obj.len() == 1 && obj.get("cmd").and_then(|v| v.as_str()) == Some(cmd)
}

/// After YouTube's own sign-in, Google sometimes stops on the account page or on youtube.com.
/// Those are not the player. The sign-in form itself stays put.
fn should_return_to_player(url: &str) -> bool {
    let Some(parsed) = parse_strict_https(url) else {
        return false;
    };
    let host = parsed.host_str().unwrap_or("");
    match host {
        "myaccount.google.com" | "www.youtube.com" | "youtube.com" | "m.youtube.com" => true,
        "www.google.com" | "google.com" => {
            let path = parsed.path().trim_matches('/');
            path.is_empty() || path == "webhp"
        }
        _ => false,
    }
}

fn looks_like_error_document(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.contains("chrome-error")
        || lower.contains("edge-error")
        || lower.contains("chromewebdata")
        || lower.contains("dns_probe")
}

/// One instance. A second launch only restores and focuses the existing window.
/// It does not forward command-line arguments or any other data.
/// Focuses the existing window when a second launch finds the mutex already taken.
#[cfg(windows)]
fn acquire_single_instance() -> Option<windows::Win32::Foundation::HANDLE> {
    use windows::{
        core::PCWSTR,
        Win32::{
            Foundation::{GetLastError, ERROR_ALREADY_EXISTS},
            System::Threading::CreateMutexW,
            UI::WindowsAndMessaging::{
                FindWindowW, SetForegroundWindow, ShowWindow, SW_RESTORE, SW_SHOW,
            },
        },
    };
    let mutex_name: Vec<u16> = SINGLE_INSTANCE_MUTEX
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let handle = CreateMutexW(None, false, PCWSTR(mutex_name.as_ptr())).ok()?;
        if GetLastError() == ERROR_ALREADY_EXISTS {
            let title: Vec<u16> = WINDOW_TITLE.encode_utf16().chain(std::iter::once(0)).collect();
            if let Ok(hwnd) = FindWindowW(PCWSTR::null(), PCWSTR(title.as_ptr())) {
                if !hwnd.0.is_null() {
                    let _ = ShowWindow(hwnd, SW_SHOW);
                    let _ = ShowWindow(hwnd, SW_RESTORE);
                    let _ = SetForegroundWindow(hwnd);
                }
            }
            return None;
        }
        Some(handle)
    }
}

/// `phys_w` / `phys_h` are the desired client size. SetWindowPos takes the outer size, so the
/// current non-client frame (DWM border on a decoration-less window) is added back. A frameless
/// popup usually has a 0 inset; the cap ignores a bogus measurement.
#[cfg(windows)]
fn outer_size_for_client(hwnd: windows::Win32::Foundation::HWND, client_w: i32, client_h: i32) -> (i32, i32) {
    use windows::Win32::{
        Foundation::RECT,
        UI::WindowsAndMessaging::{GetClientRect, GetWindowRect},
    };
    unsafe {
        let mut window_rect = RECT::default();
        let mut client_rect = RECT::default();
        let win_ok = GetWindowRect(hwnd, std::ptr::addr_of_mut!(window_rect)).is_ok();
        let client_ok = GetClientRect(hwnd, std::ptr::addr_of_mut!(client_rect)).is_ok();
        if win_ok && client_ok {
            let cw = client_rect.right - client_rect.left;
            let ch = client_rect.bottom - client_rect.top;
            if cw > 0 && ch > 0 {
                let extra_w = (window_rect.right - window_rect.left) - cw;
                let extra_h = (window_rect.bottom - window_rect.top) - ch;
                if (0..=64).contains(&extra_w) && (0..=64).contains(&extra_h) {
                    return (client_w.saturating_add(extra_w), client_h.saturating_add(extra_h));
                }
            }
        }
    }
    (client_w, client_h)
}

/// Directly resizes/positions a frameless Win32 HWND via SetWindowPos so shrinking below normal
/// desktop dimensions (or restoring from maximized) always applies cleanly and resizes WebView2.
/// Width and height are client pixels. The outer size passed to SetWindowPos includes the frame.
#[cfg(windows)]
fn win32_set_bounds(
    hwnd_raw: isize,
    pos: Option<(i32, i32)>,
    phys_w: i32,
    phys_h: i32,
    always_on_top: Option<bool>,
    restore_normal: bool,
) {
    use windows::Win32::{
        Foundation::HWND,
        UI::WindowsAndMessaging::{
            SetWindowPos, ShowWindow, HWND_NOTOPMOST, HWND_TOPMOST, SWP_FRAMECHANGED, SWP_NOMOVE,
            SWP_NOZORDER, SWP_SHOWWINDOW, SW_SHOWNORMAL,
        },
    };
    let mut flags = SWP_FRAMECHANGED | SWP_SHOWWINDOW;
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut _);
        if restore_normal {
            let _ = ShowWindow(hwnd, SW_SHOWNORMAL);
        }
        let (x, y) = match pos {
            Some((px, py)) => (px, py),
            None => {
                flags |= SWP_NOMOVE;
                (0, 0)
            }
        };
        let insert_after = match always_on_top {
            Some(true) => HWND_TOPMOST,
            Some(false) => HWND_NOTOPMOST,
            None => {
                flags |= SWP_NOZORDER;
                HWND::default()
            }
        };
        let (outer_w, outer_h) = outer_size_for_client(hwnd, phys_w, phys_h);
        let _ = SetWindowPos(hwnd, insert_after, x, y, outer_w, outer_h, flags);
    }
}

fn mode_resized_script(css_w: f64, css_h: f64) -> String {
    format!(
        "window.__redampMiniResized&&window.__redampMiniResized({:.0},{:.0});",
        css_w, css_h
    )
}

/// Work area of the monitor that contains `hwnd` (`rcWork`, not the full monitor rect).
#[cfg(windows)]
fn monitor_work_area(hwnd: windows::Win32::Foundation::HWND) -> Option<windows::Win32::Foundation::RECT> {
    use std::ffi::c_void;
    use windows::Win32::Foundation::{BOOL, HWND, RECT};

    #[repr(C)]
    struct MonitorInfo {
        cb_size: u32,
        rc_monitor: RECT,
        rc_work: RECT,
        dw_flags: u32,
    }

    #[link(name = "user32")]
    extern "system" {
        fn MonitorFromWindow(hwnd: HWND, flags: u32) -> *mut c_void;
        fn GetMonitorInfoW(monitor: *mut c_void, info: *mut MonitorInfo) -> BOOL;
    }

    const MONITOR_DEFAULTTONEAREST: u32 = 2;
    unsafe {
        let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        if monitor.is_null() {
            return None;
        }
        let mut info = MonitorInfo {
            cb_size: std::mem::size_of::<MonitorInfo>() as u32,
            rc_monitor: RECT::default(),
            rc_work: RECT::default(),
            dw_flags: 0,
        };
        if !GetMonitorInfoW(monitor, &mut info).as_bool() {
            return None;
        }
        let width = info.rc_work.right - info.rc_work.left;
        let height = info.rc_work.bottom - info.rc_work.top;
        if width > 0 && height > 0 {
            Some(info.rc_work)
        } else {
            None
        }
    }
}

/// Screen position of the client origin. `ClientToScreen` is not in the windows
/// features this crate already enables, so it is called directly.
#[cfg(windows)]
fn client_origin(hwnd: windows::Win32::Foundation::HWND) -> Option<(i32, i32)> {
    use windows::Win32::Foundation::{BOOL, HWND, POINT};
    #[link(name = "user32")]
    extern "system" {
        fn ClientToScreen(hwnd: HWND, point: *mut POINT) -> BOOL;
    }
    unsafe {
        let mut origin = POINT { x: 0, y: 0 };
        if !ClientToScreen(hwnd, &mut origin).as_bool() {
            return None;
        }
        Some((origin.x, origin.y))
    }
}

/// Client-area center in physical pixels. This is the point the logo sits on.
#[cfg(windows)]
fn client_center(hwnd_raw: isize) -> Option<(i32, i32)> {
    use windows::Win32::{
        Foundation::{HWND, RECT},
        UI::WindowsAndMessaging::GetClientRect,
    };
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut _);
        let mut client_rect = RECT::default();
        if GetClientRect(hwnd, &mut client_rect).is_err() {
            return None;
        }
        let (ox, oy) = client_origin(hwnd)?;
        let cw = client_rect.right - client_rect.left;
        let ch = client_rect.bottom - client_rect.top;
        if cw <= 0 || ch <= 0 {
            return None;
        }
        Some((ox + cw / 2, oy + ch / 2))
    }
}

/// Resizes the client to `client_w` x `client_h` physical pixels with one SetWindowPos,
/// keeping `center` (the logo / client center) fixed, then clamps the outer rect into
/// the monitor work area. `restore_normal` is ShowWindow(SW_SHOWNORMAL) before that
/// SetWindowPos when leaving maximized. Returns the outer origin that was applied.
#[cfg(windows)]
fn centered_client_resize(
    hwnd_raw: isize,
    client_w: i32,
    client_h: i32,
    center: Option<(i32, i32)>,
    always_on_top: Option<bool>,
    restore_normal: bool,
) -> Option<(i32, i32)> {
    use windows::Win32::{
        Foundation::{HWND, RECT},
        UI::WindowsAndMessaging::{
            GetWindowRect, SetWindowPos, ShowWindow, HWND_NOTOPMOST, HWND_TOPMOST,
            SWP_FRAMECHANGED, SWP_NOMOVE, SWP_NOZORDER, SWP_SHOWWINDOW, SW_SHOWNORMAL,
        },
    };
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut _);
        let saved = center.or_else(|| client_center(hwnd_raw));
        if restore_normal {
            let _ = ShowWindow(hwnd, SW_SHOWNORMAL);
        }
        let (outer_w, outer_h) = outer_size_for_client(hwnd, client_w, client_h);
        let mut window_rect = RECT::default();
        let origin = client_origin(hwnd);
        let have_inset = GetWindowRect(hwnd, &mut window_rect).is_ok();
        let mut flags = SWP_FRAMECHANGED | SWP_SHOWWINDOW;
        let mut x = 0;
        let mut y = 0;
        let mut placed = false;
        if let (Some((cx, cy)), Some((ox, oy))) = (saved, origin) {
            if have_inset && outer_w > 0 && outer_h > 0 && client_w > 0 && client_h > 0 {
                let inset_x = ox - window_rect.left;
                let inset_y = oy - window_rect.top;
                if let Some(work) = monitor_work_area(hwnd) {
                    let placed = place_centered_outer(
                        cx,
                        cy,
                        client_w,
                        client_h,
                        inset_x,
                        inset_y,
                        outer_w,
                        outer_h,
                        WorkArea {
                            left: work.left,
                            top: work.top,
                            right: work.right,
                            bottom: work.bottom,
                        },
                    );
                    x = placed.0;
                    y = placed.1;
                } else {
                    x = cx - client_w / 2 - inset_x;
                    y = cy - client_h / 2 - inset_y;
                }
                placed = true;
            }
        }
        if !placed {
            flags |= SWP_NOMOVE;
        }
        let insert_after = match always_on_top {
            Some(true) => HWND_TOPMOST,
            Some(false) => HWND_NOTOPMOST,
            None => {
                flags |= SWP_NOZORDER;
                HWND::default()
            }
        };
        let _ = SetWindowPos(hwnd, insert_after, x, y, outer_w, outer_h, flags);
        if placed { Some((x, y)) } else { None }
    }
}

/// Applies clean minimal-bezel Windows 11 rounded corners + dark neutral hairline border (zero red frame).
#[cfg(windows)]
fn apply_minimal_dwm_frame(hwnd_raw: isize) {
    use windows::Win32::{
        Foundation::HWND,
        Graphics::Dwm::{
            DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR,
            DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
        },
    };
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut _);
        let dark: i32 = 1;
        let black: u32 = 0x0000_0000;
        let subtle_border: u32 = 0x001E_1E1E; // Ultra-minimal neutral dark hairline bezel
        let round: i32 = DWMWCP_ROUND.0;

        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            (&dark as *const i32).cast(),
            std::mem::size_of::<i32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_CAPTION_COLOR,
            (&black as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            (&subtle_border as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            (&round as *const i32).cast(),
            std::mem::size_of::<i32>() as u32,
        );
    }
}

/// Opens an https URL with ShellExecuteW. `http:`, `file:`, `javascript:`, and `data:` are ignored.
#[cfg(windows)]
fn open_external_url_safely(url: &str) {
    if url.len() > 2048 || parse_strict_https(url).is_none() {
        return;
    }
    use windows::{
        core::PCWSTR,
        Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    };
    let wide_url: Vec<u16> = url.encode_utf16().chain(std::iter::once(0)).collect();
    let verb: Vec<u16> = "open".encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        let _ = ShellExecuteW(
            None,
            PCWSTR(verb.as_ptr()),
            PCWSTR(wide_url.as_ptr()),
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        );
    }
}

/// Native Win32 System Tray Icon + Right-Click Popup Menu (zero extra Cargo crates!).
#[cfg(windows)]
mod tray {
    use super::UserEvent;
    use std::sync::{
        atomic::{AtomicIsize, Ordering},
        OnceLock,
    };
    use tao::event_loop::EventLoopProxy;
    use windows::{
        core::PCWSTR,
        Win32::{
            Foundation::{HINSTANCE, HWND, LPARAM, LRESULT, POINT, WPARAM},
            System::LibraryLoader::GetModuleHandleW,
            UI::{
                Shell::{
                    Shell_NotifyIconW, NIF_ICON, NIF_MESSAGE, NIF_TIP, NIM_ADD, NIM_DELETE,
                    NOTIFYICONDATAW,
                },
                WindowsAndMessaging::{
                    AppendMenuW, CreatePopupMenu, CreateWindowExW, DefWindowProcW, DestroyMenu,
                    DispatchMessageW, GetCursorPos, GetMessageW, LoadIconW, PostMessageW,
                    PostQuitMessage, RegisterClassW, SetForegroundWindow, TrackPopupMenu,
                    TranslateMessage, HWND_MESSAGE, IDI_APPLICATION, MF_SEPARATOR, MF_STRING, MSG,
                    TPM_BOTTOMALIGN, TPM_LEFTALIGN, TPM_NONOTIFY, TPM_RETURNCMD, WM_APP, WM_CLOSE,
                    WM_DESTROY, WM_LBUTTONDBLCLK, WM_LBUTTONUP, WM_RBUTTONUP, WNDCLASSW,
                    WS_OVERLAPPED,
                },
            },
        },
    };

    const WM_TRAY_ICON: u32 = WM_APP + 1;
    const TRAY_UID: u32 = 0x5241;
    const CMD_SHOW: usize = 1001;
    const CMD_PLAY_PAUSE: usize = 1002;
    const CMD_NEXT: usize = 1003;
    const CMD_PREV: usize = 1004;
    const CMD_MINI: usize = 1005;
    const CMD_HIDE: usize = 1006;
    const CMD_QUIT: usize = 1007;

    static TRAY_PROXY: OnceLock<EventLoopProxy<UserEvent>> = OnceLock::new();
    static TRAY_HWND: AtomicIsize = AtomicIsize::new(0);

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub fn spawn(proxy: EventLoopProxy<UserEvent>) {
        let _ = TRAY_PROXY.set(proxy);
        std::thread::spawn(|| unsafe {
            let hmod = match GetModuleHandleW(PCWSTR::null()) {
                Ok(h) => h,
                Err(_) => return,
            };
            let hinst = HINSTANCE(hmod.0);
            let class_name = to_wide("RedAmpTrayMsgClass");

            let wc = WNDCLASSW {
                lpfnWndProc: Some(tray_wnd_proc),
                hInstance: hinst,
                lpszClassName: PCWSTR(class_name.as_ptr()),
                ..Default::default()
            };
            RegisterClassW(&wc);

            let hwnd = match CreateWindowExW(
                Default::default(),
                PCWSTR(class_name.as_ptr()),
                PCWSTR::null(),
                WS_OVERLAPPED,
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                None,
                hinst,
                None,
            ) {
                Ok(h) => h,
                Err(_) => return,
            };

            TRAY_HWND.store(hwnd.0 as isize, Ordering::SeqCst);

            // Load embedded RedAmp exe icon (MAKEINTRESOURCEW(1) from winres), fallback to default app icon
            let icon = LoadIconW(hinst, PCWSTR(std::ptr::without_provenance::<u16>(1)))
                .or_else(|_| LoadIconW(None, IDI_APPLICATION))
                .unwrap_or_default();

            let mut nid = NOTIFYICONDATAW {
                cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
                hWnd: hwnd,
                uID: TRAY_UID,
                uFlags: NIF_ICON | NIF_MESSAGE | NIF_TIP,
                uCallbackMessage: WM_TRAY_ICON,
                hIcon: icon,
                ..Default::default()
            };
            let tip = "RedAmp — YouTube Music player";
            for (dst, src) in nid.szTip.iter_mut().zip(tip.encode_utf16()) {
                *dst = src;
            }
            let _ = Shell_NotifyIconW(NIM_ADD, &nid);

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
    }

    pub fn cleanup() {
        let raw = TRAY_HWND.swap(0, Ordering::SeqCst);
        if raw != 0 {
            unsafe {
                let hwnd = HWND(raw as *mut _);
                let nid = NOTIFYICONDATAW {
                    cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
                    hWnd: hwnd,
                    uID: TRAY_UID,
                    ..Default::default()
                };
                let _ = Shell_NotifyIconW(NIM_DELETE, &nid);
                let _ = PostMessageW(hwnd, WM_CLOSE, WPARAM(0), LPARAM(0));
            }
        }
    }

    unsafe extern "system" fn tray_wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_TRAY_ICON {
            let mouse_evt = (lparam.0 & 0xFFFF) as u32;
            if mouse_evt == WM_LBUTTONUP || mouse_evt == WM_LBUTTONDBLCLK {
                if let Some(proxy) = TRAY_PROXY.get() {
                    let _ = proxy.send_event(UserEvent::TrayShow);
                }
                return LRESULT(0);
            }
            if mouse_evt == WM_RBUTTONUP {
                show_context_menu(hwnd);
                return LRESULT(0);
            }
        } else if msg == WM_DESTROY {
            PostQuitMessage(0);
            return LRESULT(0);
        }
        DefWindowProcW(hwnd, msg, wparam, lparam)
    }

    unsafe fn show_context_menu(hwnd: HWND) {
        let Ok(menu) = CreatePopupMenu() else {
            return;
        };
        let add = |id: usize, label: &str| {
            let w = to_wide(label);
            let _ = AppendMenuW(menu, MF_STRING, id, PCWSTR(w.as_ptr()));
        };
        add(CMD_SHOW, "Show RedAmp");
        add(CMD_MINI, "Toggle Mini Player");
        let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
        add(CMD_PLAY_PAUSE, "Play / Pause");
        add(CMD_NEXT, "Next Track");
        add(CMD_PREV, "Previous Track");
        let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
        add(CMD_HIDE, "Hide to Tray");
        add(CMD_QUIT, "Quit RedAmp");

        let mut pt = POINT::default();
        let _ = GetCursorPos(&mut pt);
        let _ = SetForegroundWindow(hwnd);
        let cmd = TrackPopupMenu(
            menu,
            TPM_LEFTALIGN | TPM_BOTTOMALIGN | TPM_RETURNCMD | TPM_NONOTIFY,
            pt.x,
            pt.y,
            0,
            hwnd,
            None,
        )
        .0 as usize;
        let _ = DestroyMenu(menu);

        if let Some(proxy) = TRAY_PROXY.get() {
            match cmd {
                CMD_SHOW => {
                    let _ = proxy.send_event(UserEvent::TrayShow);
                }
                CMD_PLAY_PAUSE => {
                    let _ = proxy.send_event(UserEvent::TrayMediaCmd("play_pause"));
                }
                CMD_NEXT => {
                    let _ = proxy.send_event(UserEvent::TrayMediaCmd("next"));
                }
                CMD_PREV => {
                    let _ = proxy.send_event(UserEvent::TrayMediaCmd("prev"));
                }
                CMD_MINI => {
                    let _ = proxy.send_event(UserEvent::TrayMediaCmd("toggle_mini"));
                }
                CMD_HIDE => {
                    let _ = proxy.send_event(UserEvent::WinHideToTray);
                }
                CMD_QUIT => {
                    let _ = proxy.send_event(UserEvent::WinClose);
                }
                _ => {}
            }
        }
    }
}

#[cfg(windows)]
const REDAMP_AUMID: &str = "RedAmp.StudioPlayer";

/// Registers RedAmp's AppUserModelID in HKCU, creates/updates the Start Menu shortcut with
/// `PKEY_AppUserModel_ID` (required by Windows 11 Quick Settings SMTC to show "RedAmp" + icon
/// instead of "Unknown app"), and binds the running process to that AUMID.
#[cfg(windows)]
fn register_windows_app_identity() {
    use windows::{core::PCWSTR, Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID};

    let icon_png_path = app_root_dir().join("redamp_icon.png");
    let icon_ico_path = app_root_dir().join("redamp.ico");
    if std::fs::metadata(&icon_png_path).map_or(true, |m| m.len() != ICON_PNG_BYTES.len() as u64) {
        let _ = std::fs::write(&icon_png_path, ICON_PNG_BYTES);
    }
    if std::fs::metadata(&icon_ico_path).map_or(true, |m| m.len() != ICON_ICO_BYTES.len() as u64) {
        let _ = std::fs::write(&icon_ico_path, ICON_ICO_BYTES);
    }

    unsafe {
        let wide_id: Vec<u16> = REDAMP_AUMID
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let _ = SetCurrentProcessExplicitAppUserModelID(PCWSTR(wide_id.as_ptr()));
    }

    use windows::{
            core::{Interface, PROPVARIANT},
            Win32::{
                Storage::EnhancedStorage::PKEY_AppUserModel_ID,
                System::{
                    Com::{
                        CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER,
                        COINIT_APARTMENTTHREADED,
                    },
                    Registry::{
                        RegCloseKey, RegCreateKeyExW, RegOpenKeyExW, RegSetValueExW, HKEY,
                        HKEY_CURRENT_USER, KEY_READ, KEY_WRITE, REG_OPTION_NON_VOLATILE, REG_SZ,
                    },
                },
                UI::Shell::{IShellLinkW, PropertiesSystem::IPropertyStore, ShellLink},
            },
        };

    fn set_reg_sz(hkey: HKEY, name: &str, val: &str) {
        let wname: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
        let wval: Vec<u16> = val.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes =
            unsafe { std::slice::from_raw_parts(wval.as_ptr().cast::<u8>(), wval.len() * 2) };
        unsafe {
            let _ = RegSetValueExW(hkey, PCWSTR(wname.as_ptr()), 0, REG_SZ, Some(bytes));
        }
    }

    let subkey: Vec<u16> = format!("Software\\Classes\\AppUserModelId\\{REDAMP_AUMID}")
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);

        // Only write HKCU AppUserModelId once if not already registered (avoids noisy startup reg writes)
        let mut existing_key = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            0,
            KEY_READ,
            &mut existing_key,
        )
        .is_ok()
        {
            let _ = RegCloseKey(existing_key);
        } else {
            let mut hkey = HKEY::default();
            if RegCreateKeyExW(
                HKEY_CURRENT_USER,
                PCWSTR(subkey.as_ptr()),
                0,
                PCWSTR::null(),
                REG_OPTION_NON_VOLATILE,
                KEY_WRITE,
                None,
                &mut hkey,
                None,
            )
            .is_ok()
            {
                set_reg_sz(hkey, "DisplayName", "RedAmp");
                if let Some(p) = icon_png_path.to_str() {
                    set_reg_sz(hkey, "IconUri", p);
                }
                set_reg_sz(hkey, "IconBackgroundColor", "0");
                let _ = RegCloseKey(hkey);
            }
        }

        // Only create %APPDATA%\Microsoft\Windows\Start Menu\Programs\RedAmp.lnk if missing
        // so normal launches perform zero Start Menu file writes!
        if let (Some(appdata), Ok(exe_path)) =
            (std::env::var_os("APPDATA"), std::env::current_exe())
        {
            let programs_dir = PathBuf::from(appdata)
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs");
            let lnk_path = programs_dir.join("RedAmp.lnk");

            if !lnk_path.exists() {
                let _ = std::fs::create_dir_all(&programs_dir);
                if let Ok(link) =
                    CoCreateInstance::<_, IShellLinkW>(&ShellLink, None, CLSCTX_INPROC_SERVER)
                {
                    let to_w = |s: &str| -> Vec<u16> {
                        s.encode_utf16().chain(std::iter::once(0)).collect()
                    };
                    if let Some(exe_str) = exe_path.to_str() {
                        let w_exe = to_w(exe_str);
                        let _ = link.SetPath(PCWSTR(w_exe.as_ptr()));
                    }
                    if let Some(dir_str) = exe_path.parent().and_then(|p| p.to_str()) {
                        let w_dir = to_w(dir_str);
                        let _ = link.SetWorkingDirectory(PCWSTR(w_dir.as_ptr()));
                    }
                    if let Some(ico_str) = icon_ico_path.to_str() {
                        let w_ico = to_w(ico_str);
                        let _ = link.SetIconLocation(PCWSTR(w_ico.as_ptr()), 0);
                    }
                    let w_desc = to_w("RedAmp — YouTube Music player");
                    let _ = link.SetDescription(PCWSTR(w_desc.as_ptr()));

                    if let Ok(store) = link.cast::<IPropertyStore>() {
                        let pv = PROPVARIANT::from(REDAMP_AUMID);
                        let _ = store.SetValue(&PKEY_AppUserModel_ID, &pv);
                        let _ = store.Commit();
                    }
                    if let (Ok(pf), Some(lnk_str)) =
                        (link.cast::<IPersistFile>(), lnk_path.to_str())
                    {
                        let w_lnk = to_w(lnk_str);
                        let _ = pf.Save(PCWSTR(w_lnk.as_ptr()), true);
                    }
                }
            }
        }

    }
}

/// Removes the Start Menu shortcut and the HKCU AppUserModelId key this build created.
/// Only `%APPDATA%\...\Programs\RedAmp.lnk` and `HKCU\...\RedAmp.StudioPlayer`.
#[cfg(windows)]
fn remove_shipping_identity() {
    use windows::{
        core::PCWSTR,
        Win32::System::Registry::{RegDeleteKeyW, HKEY_CURRENT_USER},
    };
    remove_shipping_shortcut();
    let subkey: Vec<u16> = format!("Software\\Classes\\AppUserModelId\\{REDAMP_AUMID}")
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let _ = RegDeleteKeyW(HKEY_CURRENT_USER, PCWSTR(subkey.as_ptr()));
    }
}

#[cfg(windows)]
fn remove_shipping_shortcut() {
    let Some(appdata) = std::env::var_os("APPDATA") else {
        return;
    };
    let appdata = PathBuf::from(appdata);
    let Ok(app_meta) = std::fs::symlink_metadata(&appdata) else {
        return;
    };
    if is_reparse(&app_meta) || !app_meta.is_dir() {
        return;
    }
    let lnk = appdata
        .join("Microsoft")
        .join("Windows")
        .join("Start Menu")
        .join("Programs")
        .join("RedAmp.lnk");
    let Ok(meta) = std::fs::symlink_metadata(&lnk) else {
        return;
    };
    if is_reparse(&meta) || !meta.is_file() {
        return;
    }
    let Ok(canon_app) = std::fs::canonicalize(&appdata) else {
        return;
    };
    let Ok(canon_lnk) = std::fs::canonicalize(&lnk) else {
        return;
    };
    if shipping_shortcut_ok(&canon_app, &canon_lnk) {
        let _ = std::fs::remove_file(&canon_lnk);
    }
}

/// Stamps RedAmp's AppUserModelID, display name, and icon directly onto the main HWND's PropertyStore.
#[cfg(windows)]
fn apply_window_app_id(hwnd_raw: isize) {
    use windows::{
        core::PROPVARIANT,
        Win32::{
            Foundation::HWND,
            Storage::EnhancedStorage::{
                PKEY_AppUserModel_ID, PKEY_AppUserModel_RelaunchCommand,
                PKEY_AppUserModel_RelaunchDisplayNameResource,
                PKEY_AppUserModel_RelaunchIconResource,
            },
            UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow},
        },
    };
    unsafe {
        if let Ok(store) = SHGetPropertyStoreForWindow::<_, IPropertyStore>(HWND(hwnd_raw as *mut _))
        {
            let _ = store.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from(REDAMP_AUMID));
            let _ = store.SetValue(
                &PKEY_AppUserModel_RelaunchDisplayNameResource,
                &PROPVARIANT::from(WINDOW_TITLE),
            );
            let icon_ico = app_root_dir().join("redamp.ico");
            if let Some(ico_str) = icon_ico.to_str() {
                let _ = store.SetValue(
                    &PKEY_AppUserModel_RelaunchIconResource,
                    &PROPVARIANT::from(ico_str),
                );
            }
            if let Ok(exe) = std::env::current_exe() {
                if let Some(exe_str) = exe.to_str() {
                    let _ = store.SetValue(
                        &PKEY_AppUserModel_RelaunchCommand,
                        &PROPVARIANT::from(exe_str),
                    );
                }
            }
            let _ = store.Commit();
        }
    }
}

/// Native WinRT System Media Transport Controls (SMTC) bound directly to RedAmp's own HWND
/// so Windows 11 Quick Settings, Lock Screen, and hardware media keys show "RedAmp" + live art!
#[cfg(windows)]
mod smtc {
    use super::UserEvent;
    use tao::event_loop::EventLoopProxy;
    use windows::{
        core::{factory, HSTRING},
        Foundation::{TimeSpan, TypedEventHandler, Uri},
        Media::{
            MediaPlaybackStatus, MediaPlaybackType, PlaybackPositionChangeRequestedEventArgs,
            SystemMediaTransportControls, SystemMediaTransportControlsButton,
            SystemMediaTransportControlsButtonPressedEventArgs,
            SystemMediaTransportControlsTimelineProperties,
        },
        Storage::Streams::RandomAccessStreamReference,
        Win32::{
            Foundation::HWND,
            System::{
                Com::{CoInitializeEx, COINIT_APARTMENTTHREADED},
                WinRT::ISystemMediaTransportControlsInterop,
            },
        },
    };

    pub struct SmtcController {
        controls: SystemMediaTransportControls,
        last_art: String,
    }

    impl SmtcController {
        pub fn new(hwnd_raw: isize, proxy: EventLoopProxy<UserEvent>) -> Option<Self> {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            }
            let interop =
                factory::<SystemMediaTransportControls, ISystemMediaTransportControlsInterop>()
                    .ok()?;
            let controls: SystemMediaTransportControls =
                unsafe { interop.GetForWindow(HWND(hwnd_raw as *mut _)).ok()? };

            let _ = controls.SetIsPlayEnabled(true);
            let _ = controls.SetIsPauseEnabled(true);
            let _ = controls.SetIsNextEnabled(true);
            let _ = controls.SetIsPreviousEnabled(true);
            let _ = controls.SetIsEnabled(false);
            let _ = controls.SetPlaybackStatus(MediaPlaybackStatus::Closed);

            let btn_proxy = proxy.clone();
            let handler = TypedEventHandler::<
                SystemMediaTransportControls,
                SystemMediaTransportControlsButtonPressedEventArgs,
            >::new(move |_, args| {
                if let Some(args) = args {
                    if let Ok(btn) = args.Button() {
                        let cmd = match btn {
                            SystemMediaTransportControlsButton::Play => Some("play"),
                            SystemMediaTransportControlsButton::Pause
                            | SystemMediaTransportControlsButton::Stop => Some("pause"),
                            SystemMediaTransportControlsButton::Next => Some("next"),
                            SystemMediaTransportControlsButton::Previous => Some("prev"),
                            _ => None,
                        };
                        if let Some(c) = cmd {
                            let _ = btn_proxy.send_event(UserEvent::TrayMediaCmd(c));
                        }
                    }
                }
                Ok(())
            });
            let _ = controls.ButtonPressed(&handler);

            let seek_handler = TypedEventHandler::<
                SystemMediaTransportControls,
                PlaybackPositionChangeRequestedEventArgs,
            >::new(move |_, args| {
                if let Some(args) = args {
                    if let Ok(ts) = args.RequestedPlaybackPosition() {
                        let secs = (ts.Duration as f64) / 10_000_000.0;
                        if secs.is_finite() && secs >= 0.0 {
                            let _ = proxy.send_event(UserEvent::SmtcSeek(secs));
                        }
                    }
                }
                Ok(())
            });
            let _ = controls.PlaybackPositionChangeRequested(&seek_handler);

            Some(Self {
                controls,
                last_art: String::new(),
            })
        }

        pub fn update_timeline(&self, position_sec: f64, duration_sec: f64) {
            if !duration_sec.is_finite() || duration_sec <= 0.0 || !position_sec.is_finite() {
                return;
            }
            let pos = position_sec.clamp(0.0, duration_sec);
            let to_ts = |s: f64| TimeSpan {
                Duration: (s * 10_000_000.0) as i64,
            };
            if let Ok(props) = SystemMediaTransportControlsTimelineProperties::new() {
                let _ = props.SetStartTime(to_ts(0.0));
                let _ = props.SetMinSeekTime(to_ts(0.0));
                let _ = props.SetEndTime(to_ts(duration_sec));
                let _ = props.SetMaxSeekTime(to_ts(duration_sec));
                let _ = props.SetPosition(to_ts(pos));
                let _ = self.controls.UpdateTimelineProperties(&props);
            }
        }

        pub fn update(&mut self, title: &str, artist: &str, art: &str, playing: bool) {
            if title.is_empty() {
                let _ = self.controls.SetPlaybackStatus(MediaPlaybackStatus::Closed);
                let _ = self.controls.SetIsEnabled(false);
                return;
            }
            let _ = self.controls.SetIsEnabled(true);
            let _ = self.controls.SetPlaybackStatus(if playing {
                MediaPlaybackStatus::Playing
            } else {
                MediaPlaybackStatus::Paused
            });

            if let Ok(updater) = self.controls.DisplayUpdater() {
                let _ = updater.SetType(MediaPlaybackType::Music);
                if let Ok(music) = updater.MusicProperties() {
                    let _ = music.SetTitle(&HSTRING::from(title));
                    let _ = music.SetArtist(&HSTRING::from(artist));
                }
                if !art.is_empty() && art != self.last_art && art.starts_with("https://") {
                    if let Ok(uri) = Uri::CreateUri(&HSTRING::from(art)) {
                        if let Ok(thumb) = RandomAccessStreamReference::CreateFromUri(&uri) {
                            let _ = updater.SetThumbnail(&thumb);
                            self.last_art = art.to_string();
                        }
                    }
                }
                let _ = updater.Update();
            }
        }

        pub fn clear(&self) {
            let _ = self.controls.SetPlaybackStatus(MediaPlaybackStatus::Closed);
            let _ = self.controls.SetIsEnabled(false);
        }
    }
}

/// Fixed text only. The panic payload is not shown and nothing is written to disk.
#[cfg(windows)]
fn install_panic_dialog() {
    std::panic::set_hook(Box::new(|_| {
        force_uncloak();
        use windows::{
            core::w,
            Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK},
        };
        unsafe {
            let _ = MessageBoxW(
                None,
                w!("RedAmp hit an unexpected error and needs to close. Your settings are safe."),
                w!("RedAmp"),
                MB_OK | MB_ICONERROR,
            );
        }
    }));
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct WorkArea {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

/// Outer origin that keeps `center` on the client center, then clamps into the work area.
fn place_centered_outer(
    center_x: i32,
    center_y: i32,
    client_w: i32,
    client_h: i32,
    inset_x: i32,
    inset_y: i32,
    outer_w: i32,
    outer_h: i32,
    work: WorkArea,
) -> (i32, i32) {
    let mut x = center_x - client_w / 2 - inset_x;
    let mut y = center_y - client_h / 2 - inset_y;
    let max_x = work.right - outer_w;
    let max_y = work.bottom - outer_h;
    x = if max_x >= work.left {
        x.clamp(work.left, max_x)
    } else {
        work.left
    };
    y = if max_y >= work.top {
        y.clamp(work.top, max_y)
    } else {
        work.top
    };
    (x, y)
}

/// Pure mini/normal switch. Every terminal state is uncloaked and not busy.
/// `Covering` is the visible phase A: the window stays uncloaked until `Covered`.
/// `cloak_ok` false is the plain resize path (cloak unavailable).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum SwitchPhase {
    Idle,
    Covering,
    Cloaked,
    Plain,
    Revealing,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct SwitchMachine {
    phase: SwitchPhase,
    cloaked: bool,
    busy: bool,
    applied: bool,
    to_mini: bool,
}

impl SwitchMachine {
    fn idle() -> Self {
        Self {
            phase: SwitchPhase::Idle,
            cloaked: false,
            busy: false,
            applied: false,
            to_mini: false,
        }
    }

    fn mark_applied(mut self) -> Self {
        self.applied = true;
        self
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum SwitchEvent {
    Begin { to_mini: bool },
    Covered { cloak_ok: bool },
    ViewportReady,
    RevealDone,
    Fail,
    Timeout,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum SwitchAction {
    Reject,
    /// Ack the page and wait for the cover. Do not cloak.
    WaitCover,
    StartCloaked,
    StartPlain,
    UncloakReveal,
    /// `apply` means the target size was not applied yet and must be applied now.
    ForceSettle { apply: bool },
    Finish,
    Ignore,
}

fn switch_step(machine: SwitchMachine, event: SwitchEvent) -> (SwitchMachine, SwitchAction) {
    match (machine.phase, event) {
        (SwitchPhase::Idle, SwitchEvent::Begin { to_mini }) => (
            SwitchMachine {
                phase: SwitchPhase::Covering,
                cloaked: false,
                busy: true,
                applied: false,
                to_mini,
            },
            SwitchAction::WaitCover,
        ),
        (SwitchPhase::Covering, SwitchEvent::Covered { cloak_ok: true }) => (
            SwitchMachine {
                phase: SwitchPhase::Cloaked,
                cloaked: true,
                busy: true,
                applied: false,
                to_mini: machine.to_mini,
            },
            SwitchAction::StartCloaked,
        ),
        (SwitchPhase::Covering, SwitchEvent::Covered { cloak_ok: false }) => (
            SwitchMachine {
                phase: SwitchPhase::Plain,
                cloaked: false,
                busy: true,
                applied: true,
                to_mini: machine.to_mini,
            },
            SwitchAction::StartPlain,
        ),
        (SwitchPhase::Idle, _) => (machine, SwitchAction::Ignore),
        (_, SwitchEvent::Begin { .. }) => (machine, SwitchAction::Reject),
        (SwitchPhase::Cloaked | SwitchPhase::Plain, SwitchEvent::ViewportReady) => (
            SwitchMachine {
                phase: SwitchPhase::Revealing,
                cloaked: false,
                busy: true,
                applied: true,
                to_mini: machine.to_mini,
            },
            SwitchAction::UncloakReveal,
        ),
        (
            SwitchPhase::Cloaked | SwitchPhase::Plain | SwitchPhase::Revealing,
            SwitchEvent::RevealDone,
        ) => (
            SwitchMachine {
                phase: SwitchPhase::Idle,
                cloaked: false,
                busy: false,
                applied: true,
                to_mini: machine.to_mini,
            },
            SwitchAction::Finish,
        ),
        (_, SwitchEvent::Fail | SwitchEvent::Timeout) => (
            SwitchMachine {
                phase: SwitchPhase::Idle,
                cloaked: false,
                busy: false,
                applied: true,
                to_mini: machine.to_mini,
            },
            SwitchAction::ForceSettle {
                apply: !machine.applied,
            },
        ),
        (
            SwitchPhase::Covering,
            SwitchEvent::ViewportReady | SwitchEvent::RevealDone,
        )
        | (
            SwitchPhase::Cloaked | SwitchPhase::Plain | SwitchPhase::Revealing,
            SwitchEvent::Covered { .. },
        )
        | (SwitchPhase::Revealing, SwitchEvent::ViewportReady) => (machine, SwitchAction::Ignore),
    }
}

struct ModeSwitch {
    gen: u64,
    machine: SwitchMachine,
    had_focus: bool,
    reduced: bool,
    started: std::time::Instant,
    resize_ms: i64,
}

#[cfg(windows)]
static CLOAK_HWND: AtomicIsize = AtomicIsize::new(0);
#[cfg(windows)]
static PREV_MAIN_PROC: AtomicIsize = AtomicIsize::new(0);

#[cfg(windows)]
fn force_uncloak() {
    let raw = CLOAK_HWND.swap(0, Ordering::SeqCst);
    if raw == 0 {
        return;
    }
    unsafe {
        use windows::Win32::{
            Foundation::HWND,
            Graphics::Dwm::{DwmFlush, DwmSetWindowAttribute, DWMWA_CLOAK},
        };
        let hwnd = HWND(raw as *mut _);
        let value: i32 = 0;
        let _ = DwmSetWindowAttribute(hwnd, DWMWA_CLOAK, (&value as *const i32).cast(), 4);
        let _ = DwmFlush();
    }
}

#[cfg(not(windows))]
fn force_uncloak() {}

#[cfg(windows)]
fn set_main_cloak(hwnd_raw: isize, on: bool) -> bool {
    use windows::Win32::{
        Foundation::HWND,
        Graphics::Dwm::{DwmFlush, DwmSetWindowAttribute, DWMWA_CLOAK},
    };
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut _);
        let value: i32 = if on { 1 } else { 0 };
        let result = DwmSetWindowAttribute(hwnd, DWMWA_CLOAK, (&value as *const i32).cast(), 4);
        let ok = result.is_ok();
        if on && ok {
            CLOAK_HWND.store(hwnd_raw, Ordering::SeqCst);
        } else {
            CLOAK_HWND.store(0, Ordering::SeqCst);
        }
        let _ = DwmFlush();
        ok
    }
}

#[cfg(windows)]
unsafe extern "system" fn main_cloak_guard(
    hwnd: windows::Win32::Foundation::HWND,
    msg: u32,
    wparam: windows::Win32::Foundation::WPARAM,
    lparam: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::{
        Foundation::LRESULT,
        UI::WindowsAndMessaging::{
            CallWindowProcW, WM_ENDSESSION, WM_QUERYENDSESSION, WNDPROC,
        },
    };
    if msg == WM_ENDSESSION || msg == WM_QUERYENDSESSION {
        force_uncloak();
    }
    let prev = PREV_MAIN_PROC.load(Ordering::SeqCst);
    if prev == 0 {
        return LRESULT(0);
    }
    let proc: WNDPROC = std::mem::transmute(prev);
    CallWindowProcW(proc, hwnd, msg, wparam, lparam)
}

#[cfg(windows)]
fn install_cloak_guard(hwnd_raw: isize) {
    use windows::Win32::{
        Foundation::HWND,
        UI::WindowsAndMessaging::{GetWindowLongPtrW, SetWindowLongPtrW, GWLP_WNDPROC},
    };
    unsafe {
        let hwnd = HWND(hwnd_raw as *mut _);
        let prev = GetWindowLongPtrW(hwnd, GWLP_WNDPROC);
        PREV_MAIN_PROC.store(prev, Ordering::SeqCst);
        SetWindowLongPtrW(hwnd, GWLP_WNDPROC, main_cloak_guard as *const () as usize as isize);
    }
}

fn apply_player_resize(
    window: &tao::window::Window,
    webview: Option<&wry::WebView>,
    enabled: bool,
    in_mini_mode: &mut bool,
    pre_mini_maximized: &mut bool,
    geometry_lock: &mut bool,
    geometry_lock_for_max: &mut bool,
    chrome_maximized: &mut bool,
    tracked_state: &mut WindowState,
    mini_pre_expand_y: &mut Option<i32>,
    mini_pos: Option<PhysicalPosition<i32>>,
) {
    if window.is_minimized() {
        window.set_minimized(false);
    }
    if enabled && !*in_mini_mode {
        *pre_mini_maximized = window.is_maximized();
        #[cfg(windows)]
        let saved_center = {
            use tao::platform::windows::WindowExtWindows;
            client_center(window.hwnd())
        };
        *in_mini_mode = true;
        if window.fullscreen().is_some() {
            window.set_fullscreen(None);
        }
        if *pre_mini_maximized {
            window.set_maximized(false);
            *chrome_maximized = false;
        }
        window.set_resizable(false);
        window.set_min_inner_size(None::<LogicalSize<f64>>);
        let scale = window.scale_factor();
        let phys_w = (MINI_WIDTH * scale).round() as i32;
        let phys_h = (MINI_HEIGHT * scale).round() as i32;
        #[cfg(windows)]
        {
            use tao::platform::windows::WindowExtWindows;
            if saved_center.is_some() {
                let _ = centered_client_resize(
                    window.hwnd(),
                    phys_w,
                    phys_h,
                    saved_center,
                    None,
                    *pre_mini_maximized,
                );
            } else {
                win32_set_bounds(
                    window.hwnd(),
                    mini_pos.map(|p| (p.x, p.y)),
                    phys_w,
                    phys_h,
                    None,
                    *pre_mini_maximized,
                );
            }
            apply_minimal_dwm_frame(window.hwnd());
        }
        #[cfg(not(windows))]
        {
            window.set_inner_size(LogicalSize::new(MINI_WIDTH, MINI_HEIGHT));
            if let Some(mp) = mini_pos {
                window.set_outer_position(mp);
            }
        }
        if let Some(view) = webview {
            let _ = view.evaluate_script(&mode_resized_script(MINI_WIDTH, MINI_HEIGHT));
        }
    } else if !enabled && *in_mini_mode {
        #[cfg(windows)]
        let saved_center = {
            use tao::platform::windows::WindowExtWindows;
            client_center(window.hwnd())
        };
        *geometry_lock = true;
        *geometry_lock_for_max = *pre_mini_maximized;
        *in_mini_mode = false;
        *mini_pre_expand_y = None;
        window.set_always_on_top(false);
        window.set_resizable(true);
        window.set_min_inner_size(Some(LogicalSize::new(780.0, 520.0)));
        let scale = window.scale_factor();
        let w = tracked_state.width.max(780) as i32;
        let h = tracked_state.height.max(520) as i32;
        #[cfg(windows)]
        {
            use tao::platform::windows::WindowExtWindows;
            let origin = centered_client_resize(
                window.hwnd(),
                w,
                h,
                saved_center,
                Some(false),
                false,
            );
            if !*pre_mini_maximized {
                if let Some((x, y)) = origin {
                    tracked_state.x = x;
                    tracked_state.y = y;
                    tracked_state.width = w as u32;
                    tracked_state.height = h as u32;
                }
            }
        }
        #[cfg(not(windows))]
        {
            window.set_inner_size(PhysicalSize::new(w as u32, h as u32));
            window.set_outer_position(PhysicalPosition::new(tracked_state.x, tracked_state.y));
        }
        if *pre_mini_maximized {
            window.set_maximized(true);
            *chrome_maximized = true;
            if let Some(view) = webview {
                let _ = view.evaluate_script(
                    "window.__redampSetMaximized&&window.__redampSetMaximized(true);",
                );
            }
        }
        let (css_w, css_h) = if *pre_mini_maximized {
            (0.0, 0.0)
        } else {
            ((w as f64 / scale).round(), (h as f64 / scale).round())
        };
        if let Some(view) = webview {
            let _ = view.evaluate_script(&mode_resized_script(css_w, css_h));
        }
    } else if let Some(view) = webview {
        let _ = view.evaluate_script(&mode_resized_script(0.0, 0.0));
    }
}

fn settle_mode_script() -> &'static str {
    "window.__redampModeSettled&&window.__redampModeSettled();"
}

/// Cloak (when DWM allows it), apply the target layout, and do the one centered resize.
/// No-op unless the machine is still in the visible cover phase.
fn begin_covered_resize(
    window: &tao::window::Window,
    webview: Option<&wry::WebView>,
    in_mini_mode: &mut bool,
    pre_mini_maximized: &mut bool,
    geometry_lock: &mut bool,
    geometry_lock_for_max: &mut bool,
    chrome_maximized: &mut bool,
    tracked_state: &mut WindowState,
    mini_pre_expand_y: &mut Option<i32>,
    mini_pos: Option<PhysicalPosition<i32>>,
    job: &mut ModeSwitch,
) {
    if job.machine.phase != SwitchPhase::Covering {
        return;
    }
    let to_mini = job.machine.to_mini;
    #[cfg(windows)]
    let cloak_ok = {
        use tao::platform::windows::WindowExtWindows;
        set_main_cloak(window.hwnd(), true)
    };
    #[cfg(not(windows))]
    let cloak_ok = false;
    let (mut next, action) = switch_step(job.machine, SwitchEvent::Covered { cloak_ok });
    if matches!(action, SwitchAction::StartCloaked | SwitchAction::StartPlain) {
        if let Some(view) = webview {
            let _ = view.evaluate_script(&hidden_mode_script(to_mini));
        }
        let resize_at = std::time::Instant::now();
        apply_player_resize(
            window,
            webview,
            to_mini,
            in_mini_mode,
            pre_mini_maximized,
            geometry_lock,
            geometry_lock_for_max,
            chrome_maximized,
            tracked_state,
            mini_pre_expand_y,
            mini_pos,
        );
        next = next.mark_applied();
        job.machine = next;
        job.resize_ms = resize_at.elapsed().as_millis() as i64;
    } else if cloak_ok {
        #[cfg(windows)]
        {
            use tao::platform::windows::WindowExtWindows;
            let _ = set_main_cloak(window.hwnd(), false);
        }
    }
}

fn hidden_mode_script(enabled: bool) -> String {
    format!(
        "window.__redampApplyHiddenMode&&window.__redampApplyHiddenMode({});",
        if enabled { "true" } else { "false" }
    )
}

/// First show of the main window. Later calls do nothing, so a tray hide is not undone.
fn show_startup_window(window: &tao::window::Window, shown: &mut bool) {
    if *shown {
        return;
    }
    *shown = true;
    window.set_visible(true);
}

fn main() -> wry::Result<()> {
    #[cfg(windows)]
    install_panic_dialog();

    // Command-line arguments are ignored. Nothing in this process reads them.
    // Check single-instance mutex FIRST so duplicate launches exit instantly without disk/registry writes.
    // The profile scrub runs only after the mutex is held, and before WebView2 is created.
    #[cfg(windows)]
    let _single_instance_guard = match acquire_single_instance() {
        Some(h) => h,
        None => return Ok(()),
    };
    #[cfg(windows)]
    scrub_webview_profile();

    #[cfg(windows)]
    if wry::webview_version().is_err() {
        show_webview_runtime_dialog();
        return Ok(());
    }

    // Register AUMID + Start Menu shortcut + Chrome Phoenix icon BEFORE window/WebView2 creation
    #[cfg(windows)]
    register_windows_app_identity();

    let event_loop = EventLoopBuilder::<UserEvent>::with_user_event().build();
    let proxy: EventLoopProxy<UserEvent> = event_loop.create_proxy();

    // Check saved window bounds against connected monitors (never restore off-screen!)
    let saved_state = load_window_state().filter(|st| {
        let cx = st.x + (st.width as i32) / 2;
        let cy = st.y + (st.height as i32) / 2;
        event_loop.available_monitors().any(|m| {
            let pos = m.position();
            let sz = m.size();
            cx >= pos.x - 100
                && cx <= pos.x + sz.width as i32 + 100
                && cy >= pos.y - 100
                && cy <= pos.y + sz.height as i32 + 100
        })
    });

    let mut win_builder = WindowBuilder::new()
        .with_title(WINDOW_TITLE)
        .with_decorations(false)
        .with_background_color((4, 4, 7, 255))
        .with_min_inner_size(LogicalSize::new(780.0, 520.0))
        .with_window_icon(load_window_icon());

    if let Some(ref st) = saved_state {
        win_builder = win_builder
            .with_inner_size(PhysicalSize::new(st.width, st.height))
            .with_position(PhysicalPosition::new(st.x, st.y));
    } else if let Some(mon) = event_loop.primary_monitor() {
        let scale = mon.scale_factor();
        let size = mon.size();
        let log_w = (size.width as f64) / scale;
        let log_h = (size.height as f64) / scale;
        let w = (log_w * 0.86).clamp(900.0, 1320.0);
        let h = ((log_h - 68.0) * 0.90).clamp(580.0, 820.0);
        let x = ((log_w - w) * 0.5).max(16.0);
        let y = ((log_h - 48.0 - h) * 0.5).max(12.0);
        win_builder = win_builder
            .with_inner_size(LogicalSize::new(w, h))
            .with_position(LogicalPosition::new(x, y));
    } else {
        win_builder = win_builder
            .with_inner_size(LogicalSize::new(1180.0, 740.0))
            .with_position(LogicalPosition::new(60.0, 40.0));
    }

    let window = win_builder
        .with_visible(false)
        .build(&event_loop)
        .expect("Failed to create RedAmp window");

    if saved_state.as_ref().is_some_and(|s| s.maximized) {
        window.set_maximized(true);
    }

    #[cfg(windows)]
    let mut smtc_ctrl = {
        use tao::platform::windows::WindowExtWindows;
        apply_minimal_dwm_frame(window.hwnd());
        install_cloak_guard(window.hwnd());
        apply_window_app_id(window.hwnd());
        tray::spawn(proxy.clone());
        smtc::SmtcController::new(window.hwnd(), proxy.clone())
    };

    // Track last non-maximized full-mode window geometry + mini-deck state cleanly
    let mut tracked_state = saved_state.unwrap_or_else(|| {
        let p = window.outer_position().unwrap_or_default();
        let s = window.inner_size();
        WindowState {
            x: p.x,
            y: p.y,
            width: s.width.max(780),
            height: s.height.max(520),
            maximized: window.is_maximized(),
            mini_x: None,
            mini_y: None,
        }
    });
    let mut in_mini_mode = false;
    let mut mini_pos: Option<PhysicalPosition<i32>> = match (tracked_state.mini_x, tracked_state.mini_y) {
        (Some(mx), Some(my)) => {
            let on_screen = event_loop.available_monitors().any(|m| {
                let p = m.position();
                let s = m.size();
                mx >= p.x - 100 && mx <= p.x + s.width as i32 - 80 && my >= p.y - 40 && my <= p.y + s.height as i32 - 80
            });
            if on_screen {
                Some(PhysicalPosition::new(mx, my))
            } else {
                None
            }
        }
        _ => None,
    };
    let mut mini_pre_expand_y: Option<i32> = None;
    let mut pre_mini_maximized = false;
    let mut chrome_maximized = window.is_maximized();
    // While set, Moved/Resized must not store a mini or clamped rect as the big window.
    let mut geometry_lock = false;
    let mut geometry_lock_for_max = false;

    // First paint gets InnerTube, the DSP graph, and the shell. The visualizer scripts
    // and the base64 logos are sent after the document finishes loading.
    let saved_settings = load_settings_value();
    let settings_js = settings_bootstrap_js(&saved_settings);
    let logo_data_uri = format!("data:image/png;base64,{}", base64_encode(ICON_PNG_BYTES));
    let wordmark_data_uri = format!("data:image/png;base64,{}", base64_encode(WORDMARK_PNG_BYTES));
    let hq_logo_uri = format!("data:image/png;base64,{}", base64_encode(LOGO_HQ_PNG_BYTES));
    let offline_page = offline_html(&logo_data_uri);
    // The small logo is in the init script so the intro can paint it before the
    // window is shown. NavReady used to be the first time the page received it.
    let boot_brand = format!(
        "window.__REDAMP_BOOT_LOGO={};window.__REDAMP_BOOT_WORD={};",
        js_quote(&logo_data_uri),
        js_quote(&wordmark_data_uri)
    );
    let init_body = format!(
        "{settings_js}\n{boot_brand}\n{INNERTUBE_JS}\n{DSP_ENGINE_JS}\n{APP_UI_TEMPLATE}"
    );
    let init_script = guarded_init_script(&init_body);

    let profile_dir = app_data_dir("WebView2Profile");
    let mut web_context = WebContext::new(Some(profile_dir));

    let ipc_proxy = proxy.clone();
    let page_proxy = proxy.clone();
    let popup_proxy = proxy.clone();

    let mut builder = WebViewBuilder::with_web_context(&mut web_context)
        .with_url(YTM_HOME_URL)
        .with_background_color((4, 4, 7, 255))
        .with_devtools(false)
        .with_hotkeys_zoom(false)
        .with_initialization_script_for_main_only(&init_script, true)
        .with_download_started_handler(|_url, _path| false)
        .with_download_completed_handler(|_url, _path, _ok| {})
        .with_navigation_handler(|url| is_allowed_document_url(&url))
        .with_drag_drop_handler(|_| true)
        .with_on_page_load_handler(move |event, url| {
            match event {
                PageLoadEvent::Started => {
                    if !is_local_page_url(&url) {
                        let _ = page_proxy.send_event(UserEvent::NavStarted);
                    }
                }
                PageLoadEvent::Finished => {
                    let _ = page_proxy.send_event(UserEvent::PageFinished(url));
                }
            }
        })
        .with_new_window_req_handler(move |url| {
            // Never create a second WebView. Allowed hosts load in this window.
            if is_allowed_document_url(&url) {
                let _ = popup_proxy.send_event(UserEvent::LoadInMain(url));
            } else if parse_strict_https(&url).is_some() {
                #[cfg(windows)]
                open_external_url_safely(&url);
            }
            false
        })
        .with_ipc_handler(move |req| {
            // https + exact host, parsed with the url crate. about:blank is only
            // the offline page, and only for Retry / Quit.
            let page_url = req.uri().to_string();
            if let Some(msg) = accept_ipc(req.body()) {
                if !ipc_origin_ok(&page_url, msg.cmd.as_str()) {
                    return;
                }
                if !ipc_command_allowed(msg.cmd.as_str()) {
                    return;
                }
                match msg.cmd.as_str() {
                    "win_close" => {
                        let _ = ipc_proxy.send_event(UserEvent::WinClose);
                    }
                    "win_minimize" => {
                        let _ = ipc_proxy.send_event(UserEvent::WinMinimize);
                    }
                    "win_maximize" => {
                        let _ = ipc_proxy.send_event(UserEvent::WinMaximizeToggle);
                    }
                    "win_drag" => {
                        let _ = ipc_proxy.send_event(UserEvent::WinDrag);
                    }
                    "win_resize" => {
                        if let Some(d) = msg.dir.as_deref().and_then(parse_resize_dir) {
                            let _ = ipc_proxy.send_event(UserEvent::WinResize(d));
                        }
                    }
                    "win_fullscreen" => {
                        let _ = ipc_proxy
                            .send_event(UserEvent::WinFullscreen(msg.enabled.unwrap_or(false)));
                    }
                    "win_mini" => {
                        let phase_a_ms = msg
                            .phase_a_ms
                            .unwrap_or(SWITCH_PHASE_A_MS)
                            .clamp(120, 1200);
                        let _ = ipc_proxy.send_event(UserEvent::WinMiniMode {
                            enabled: msg.enabled.unwrap_or(false),
                            reduced: msg.reduced.unwrap_or(false),
                            phase_a_ms,
                        });
                    }
                    "switch_covered" => {
                        let _ = ipc_proxy.send_event(UserEvent::SwitchCovered);
                    }
                    "intro_done" => {
                        let _ = ipc_proxy.send_event(UserEvent::IntroDone);
                    }
                    "intro_frame_ready" => {
                        let _ = ipc_proxy.send_event(UserEvent::IntroFrameReady);
                    }
                    "mode_ready" => {
                        let _ = ipc_proxy.send_event(UserEvent::ModeReady);
                    }
                    "mode_revealed" => {
                        let _ = ipc_proxy.send_event(UserEvent::ModeRevealed);
                    }
                    "win_mini_expand" => {
                        let _ = ipc_proxy.send_event(UserEvent::WinMiniExpand(
                            msg.enabled.unwrap_or(false),
                        ));
                    }
                    "win_always_on_top" => {
                        let _ = ipc_proxy
                            .send_event(UserEvent::WinAlwaysOnTop(msg.enabled.unwrap_or(false)));
                    }
                    "win_hide_tray" => {
                        let _ = ipc_proxy.send_event(UserEvent::WinHideToTray);
                    }
                    "smtc_update" => {
                        let art = msg.art.unwrap_or_default();
                        let art = if smtc_art_ok(&art) { art } else { String::new() };
                        let _ = ipc_proxy.send_event(UserEvent::SmtcUpdate {
                            title: msg.title.unwrap_or_default(),
                            artist: msg.artist.unwrap_or_default(),
                            art,
                            playing: msg.playing.unwrap_or(false),
                        });
                    }
                    "smtc_timeline" => {
                        if let (Some(position), Some(duration)) = (msg.position, msg.duration) {
                            let _ = ipc_proxy
                                .send_event(UserEvent::SmtcTimeline { position, duration });
                        }
                    }
                    "app_reload" => {
                        let _ = ipc_proxy.send_event(UserEvent::AppReload);
                    }
                    "open_ytm_external" => {
                        let _ = ipc_proxy.send_event(UserEvent::OpenYtmExternal);
                    }
                    "settings_save" => {
                        if let Some(settings) = msg.settings.as_ref() {
                            let _ = save_settings_value(settings);
                        }
                    }
                    "nav_ok" => {
                        let _ = ipc_proxy.send_event(UserEvent::NavReady);
                    }
                    "nav_failed" => {
                        let _ = ipc_proxy.send_event(UserEvent::ShowOffline);
                    }
                    "offline_retry" => {
                        let _ = ipc_proxy.send_event(UserEvent::AppReload);
                    }
                    "offline_quit" => {
                        let _ = ipc_proxy.send_event(UserEvent::WinClose);
                    }
                    "lazy_assets" => {
                        let _ = ipc_proxy.send_event(UserEvent::LazyAssets);
                    }
                    "remove_my_data" => {
                        if ipc_cmd_only(req.body(), "remove_my_data") {
                            let _ = ipc_proxy.send_event(UserEvent::RemoveMyData);
                        }
                    }
                    _ => {}
                }
            }
        });

    #[cfg(windows)]
    {
        // Stock Edge WebView2. No AutomationControlled, no remote-debugging port,
        // and no custom user agent — Google treats those as an untrusted embedded browser.
        // with_additional_browser_args replaces wry 0.47's defaults, so
        // `--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection` is merged
        // into the one --disable-features switch Chromium keeps.
        // WASAPI period stays native (never --audio-buffer-size). HardwareMediaKeyHandling
        // stays off so RedAmp's SMTC owns media keys. Background throttling stays off
        // so minimized playback does not stall.
        // AutofillServerCommunication is the fallback for password/autofill prompts:
        // wry 0.47 does not expose ICoreWebView2Profile6 (the webview pointer is private).
        // No --disable-web-security, no automation flag, no custom UA.
        builder = builder
            .with_browser_accelerator_keys(false)
            .with_browser_extensions_enabled(false)
            .with_additional_browser_args(
                "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,HardwareMediaKeyHandling,AutofillServerCommunication,PasswordManager,AutofillAddressSavePrompt,AutofillCreditCardAuthentication,AutofillEnableAccountWalletStorage --autoplay-policy=no-user-gesture-required --disable-renderer-backgrounding --disable-background-timer-throttling --disable-backgrounding-occluded-windows --enable-gpu-rasterization",
            );
    }

    let webview = match builder.build(&window) {
        Ok(view) => view,
        Err(_) => {
            #[cfg(windows)]
            show_webview_runtime_dialog();
            return Ok(());
        }
    };
    window.set_visible(false);
    let mut webview = Some(webview);
    let mut doc_ready = false;
    let mut offline_up = false;
    let mut lazy_sent = false;
    let mut nav_gen: u64 = 1;
    let mut intro_done = false;
    let mut intro_fallback_gen: u64 = 0;
    let mut startup_shown = false;
    let mut switch_job: Option<ModeSwitch> = None;
    let mut switch_gen: u64 = 0;
    {
        let gen = nav_gen;
        let boot_proxy = proxy.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_secs(15));
            let _ = boot_proxy.send_event(UserEvent::NavTimeout(gen));
        });
    }
    {
        let show_proxy = proxy.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(2500));
            let _ = show_proxy.send_event(UserEvent::IntroShowFallback);
        });
    }

    event_loop.run(move |event, _target, control_flow| {
        *control_flow = ControlFlow::Wait;

        match event {
            Event::WindowEvent { window_id, .. } if window_id != window.id() => {}
            Event::WindowEvent {
                event: WindowEvent::Moved(pos),
                ..
            } => {
                if pos.x > -10000 && pos.y > -10000 {
                    if geometry_lock {
                        let release = if geometry_lock_for_max {
                            window.is_maximized()
                        } else {
                            !in_mini_mode && window.inner_size().width >= 780
                        };
                        if release {
                            geometry_lock = false;
                            geometry_lock_for_max = false;
                        }
                    } else if in_mini_mode {
                        mini_pos = Some(pos);
                        if mini_pre_expand_y.is_none() {
                            tracked_state.mini_x = Some(pos.x);
                            tracked_state.mini_y = Some(pos.y);
                        }
                    } else if !window.is_maximized()
                        && !window.is_minimized()
                        && window.fullscreen().is_none()
                    {
                        tracked_state.x = pos.x;
                        tracked_state.y = pos.y;
                    }
                }
            }
            Event::WindowEvent {
                event: WindowEvent::Resized(size),
                ..
            } => {
                if geometry_lock {
                    let release = if geometry_lock_for_max {
                        window.is_maximized()
                    } else {
                        !in_mini_mode && size.width >= 780
                    };
                    if release {
                        geometry_lock = false;
                        geometry_lock_for_max = false;
                    }
                } else if !in_mini_mode
                    && !window.is_maximized()
                    && !window.is_minimized()
                    && window.fullscreen().is_none()
                    && size.width >= 780
                    && size.height >= 520
                {
                    tracked_state.width = size.width;
                    tracked_state.height = size.height;
                }
            }
            Event::UserEvent(UserEvent::RemoveMyData) => {
                if DATA_REMOVAL.swap(true, Ordering::SeqCst) {
                    return;
                }
                force_uncloak();
                window.set_visible(false);
                startup_shown = true;
                #[cfg(windows)]
                {
                    if let Some(ref ctrl) = smtc_ctrl {
                        ctrl.clear();
                    }
                    tray::cleanup();
                }
                drop(webview.take());
                #[cfg(windows)]
                wait_for_webview_exit(Duration::from_secs(3));
                finish_data_removal();
                std::process::exit(0);
            }
            Event::UserEvent(UserEvent::WinClose)
            | Event::WindowEvent {
                event: WindowEvent::CloseRequested,
                ..
            } => {
                if DATA_REMOVAL.load(Ordering::SeqCst) {
                    std::process::exit(0);
                }
                if !in_mini_mode {
                    tracked_state.maximized = window.is_maximized();
                }
                save_window_state(&tracked_state);
                #[cfg(windows)]
                {
                    if let Some(ref ctrl) = smtc_ctrl {
                        ctrl.clear();
                    }
                    tray::cleanup();
                }

                // Hide immediately, drop the WebView so it can flush cookies, then wait
                // for the browser process (up to 3s) before exiting.
                force_uncloak();
                window.set_visible(false);
                startup_shown = true;
                let closing = webview.take();
                drop(closing);
                #[cfg(windows)]
                {
                    wait_for_webview_exit(Duration::from_secs(3));
                    // Bound the exit. Locked files are skipped. Launch scrub is the backstop.
                    scrub_webview_profile_bounded(Duration::from_millis(1500));
                }
                std::process::exit(0);
            }
            Event::LoopDestroyed => {
                if DATA_REMOVAL.load(Ordering::SeqCst) {
                    std::process::exit(0);
                }
                force_uncloak();
                let closing = webview.take();
                drop(closing);
                #[cfg(windows)]
                {
                    tray::cleanup();
                    wait_for_webview_exit(Duration::from_secs(3));
                    scrub_webview_profile_bounded(Duration::from_millis(1500));
                }
                std::process::exit(0);
            }
            Event::UserEvent(UserEvent::WinMinimize) => {
                if let Some(job) = switch_job.take() {
                    let to_mini = job.machine.to_mini;
                    let (_next, action) = switch_step(job.machine, SwitchEvent::Fail);
                    if let SwitchAction::ForceSettle { apply: true } = action {
                        if let Some(view) = webview.as_ref() {
                            let _ = view.evaluate_script(&hidden_mode_script(to_mini));
                        }
                        apply_player_resize(
                            &window,
                            webview.as_ref(),
                            to_mini,
                            &mut in_mini_mode,
                            &mut pre_mini_maximized,
                            &mut geometry_lock,
                            &mut geometry_lock_for_max,
                            &mut chrome_maximized,
                            &mut tracked_state,
                            &mut mini_pre_expand_y,
                            mini_pos,
                        );
                    }
                    if let Some(view) = webview.as_ref() {
                        let _ = view.evaluate_script(settle_mode_script());
                    }
                }
                #[cfg(windows)]
                force_uncloak();
                window.set_minimized(true);
            }
            Event::UserEvent(UserEvent::WinMaximizeToggle) => {
                #[cfg(windows)]
                force_uncloak();
                if let Some(job) = switch_job.as_mut() {
                    job.machine.cloaked = false;
                }
                if window.fullscreen().is_some() {
                    window.set_fullscreen(None);
                    let _ = webview.as_ref().unwrap().evaluate_script(
                        "window.__redampSetFullscreen && window.__redampSetFullscreen(false);",
                    );
                } else {
                    let next = !window.is_maximized();
                    window.set_maximized(next);
                    chrome_maximized = next;
                    tracked_state.maximized = next;
                    save_window_state(&tracked_state);
                    let script = format!(
                        "window.__redampSetMaximized&&window.__redampSetMaximized({next});"
                    );
                    let _ = webview.as_ref().unwrap().evaluate_script(&script);
                }
            }
            Event::UserEvent(UserEvent::WinDrag) => {
                if !geometry_lock_for_max {
                    geometry_lock = false;
                }
                if window.fullscreen().is_none() {
                    #[cfg(windows)]
                    force_uncloak();
                    if let Some(job) = switch_job.as_mut() {
                        job.machine.cloaked = false;
                    }
                    let _ = window.drag_window();
                }
            }
            Event::UserEvent(UserEvent::WinResize(dir)) => {
                if !in_mini_mode && !window.is_maximized() && window.fullscreen().is_none() {
                    let _ = window.drag_resize_window(dir);
                }
            }
            Event::UserEvent(UserEvent::WinFullscreen(enabled)) => {
                #[cfg(windows)]
                force_uncloak();
                if let Some(job) = switch_job.as_mut() {
                    job.machine.cloaked = false;
                }
                if enabled {
                    window.set_fullscreen(Some(Fullscreen::Borderless(None)));
                } else {
                    window.set_fullscreen(None);
                }
            }
            Event::UserEvent(UserEvent::WinMiniMode {
                enabled,
                reduced,
                phase_a_ms,
            }) => {
                let current = switch_job
                    .as_ref()
                    .map(|job| job.machine)
                    .unwrap_or_else(SwitchMachine::idle);
                if current.phase != SwitchPhase::Idle {
                    let (_same, action) = switch_step(
                        current,
                        SwitchEvent::Begin { to_mini: enabled },
                    );
                    if action == SwitchAction::Reject {
                        if let Some(view) = webview.as_ref() {
                            let _ = view.evaluate_script(
                                "window.__redampModeAck&&window.__redampModeAck(false);",
                            );
                        }
                    }
                } else {
                    if let Some(view) = webview.as_ref() {
                        let _ = view.evaluate_script(
                            "window.__redampModeAck&&window.__redampModeAck(true);",
                        );
                    }
                    let (next, action) = switch_step(
                        SwitchMachine::idle(),
                        SwitchEvent::Begin { to_mini: enabled },
                    );
                    if action == SwitchAction::WaitCover {
                        switch_gen = switch_gen.wrapping_add(1);
                        let gen = switch_gen;
                        let fallback_ms = phase_a_ms.saturating_add(SWITCH_FALLBACK_PAD_MS);
                        let cover_proxy = proxy.clone();
                        thread::spawn(move || {
                            thread::sleep(Duration::from_millis(fallback_ms));
                            let _ = cover_proxy.send_event(UserEvent::SwitchCoverFallback(gen));
                        });
                        let safety_proxy = proxy.clone();
                        thread::spawn(move || {
                            thread::sleep(Duration::from_millis(SWITCH_SAFETY_MS));
                            let _ = safety_proxy.send_event(UserEvent::SwitchSafety(gen));
                        });
                        switch_job = Some(ModeSwitch {
                            gen,
                            machine: next,
                            had_focus: window.is_focused(),
                            reduced,
                            started: std::time::Instant::now(),
                            resize_ms: -1,
                        });
                    }
                }
            }
            Event::UserEvent(UserEvent::SwitchCovered) => {
                if let Some(job) = switch_job.as_mut() {
                    begin_covered_resize(
                        &window,
                        webview.as_ref(),
                        &mut in_mini_mode,
                        &mut pre_mini_maximized,
                        &mut geometry_lock,
                        &mut geometry_lock_for_max,
                        &mut chrome_maximized,
                        &mut tracked_state,
                        &mut mini_pre_expand_y,
                        mini_pos,
                        job,
                    );
                }
            }
            Event::UserEvent(UserEvent::SwitchCoverFallback(gen)) => {
                let live = switch_job.as_ref().is_some_and(|job| job.gen == gen);
                if live {
                    if let Some(job) = switch_job.as_mut() {
                        begin_covered_resize(
                            &window,
                            webview.as_ref(),
                            &mut in_mini_mode,
                            &mut pre_mini_maximized,
                            &mut geometry_lock,
                            &mut geometry_lock_for_max,
                            &mut chrome_maximized,
                            &mut tracked_state,
                            &mut mini_pre_expand_y,
                            mini_pos,
                            job,
                        );
                    }
                }
            }
            Event::UserEvent(UserEvent::ModeReady) => {
                let current = switch_job
                    .as_ref()
                    .map(|job| job.machine)
                    .unwrap_or_else(SwitchMachine::idle);
                let (next, action) = switch_step(current, SwitchEvent::ViewportReady);
                if let Some(job) = switch_job.as_mut() {
                    job.machine = next;
                }
                if action == SwitchAction::UncloakReveal {
                    #[cfg(windows)]
                    {
                        use tao::platform::windows::WindowExtWindows;
                        let _ = set_main_cloak(window.hwnd(), false);
                    }
                    if let Some(view) = webview.as_ref() {
                        let (reduced, resize_ms, total_ms) = switch_job
                            .as_ref()
                            .map(|job| {
                                (
                                    job.reduced,
                                    job.resize_ms,
                                    job.started.elapsed().as_millis() as i64,
                                )
                            })
                            .unwrap_or((false, -1, -1));
                        let js = format!(
                            "window.__redampBeginReveal&&window.__redampBeginReveal({reduced},{resize_ms},{total_ms});",
                            reduced = if reduced { "true" } else { "false" }
                        );
                        let _ = view.evaluate_script(&js);
                    }
                }
            }
            Event::UserEvent(UserEvent::ModeRevealed) => {
                let current = switch_job
                    .as_ref()
                    .map(|job| job.machine)
                    .unwrap_or_else(SwitchMachine::idle);
                let had_focus = switch_job.as_ref().map(|job| job.had_focus).unwrap_or(false);
                let (_next, action) = switch_step(current, SwitchEvent::RevealDone);
                if action == SwitchAction::Finish {
                    #[cfg(windows)]
                    force_uncloak();
                    switch_job = None;
                    if had_focus {
                        window.set_focus();
                    }
                    if let Some(view) = webview.as_ref() {
                        let _ = view.evaluate_script(settle_mode_script());
                    }
                }
            }
            Event::UserEvent(UserEvent::SwitchSafety(gen)) => {
                let current = switch_job
                    .as_ref()
                    .filter(|job| job.gen == gen)
                    .map(|job| job.machine);
                if let Some(current) = current {
                    let to_mini = current.to_mini;
                    let (_next, action) = switch_step(current, SwitchEvent::Timeout);
                    if let SwitchAction::ForceSettle { apply } = action {
                        if apply {
                            if let Some(view) = webview.as_ref() {
                                let _ = view.evaluate_script(&hidden_mode_script(to_mini));
                            }
                            apply_player_resize(
                                &window,
                                webview.as_ref(),
                                to_mini,
                                &mut in_mini_mode,
                                &mut pre_mini_maximized,
                                &mut geometry_lock,
                                &mut geometry_lock_for_max,
                                &mut chrome_maximized,
                                &mut tracked_state,
                                &mut mini_pre_expand_y,
                                mini_pos,
                            );
                        }
                        #[cfg(windows)]
                        force_uncloak();
                        switch_job = None;
                        if let Some(view) = webview.as_ref() {
                            let _ = view.evaluate_script(settle_mode_script());
                        }
                    }
                }
            }
            Event::UserEvent(UserEvent::WinMiniExpand(expanded)) => {
                if in_mini_mode {
                    let scale = window.scale_factor();
                    let cur_w = (MINI_WIDTH * scale).round() as i32;
                    let target_h = ((if expanded { MINI_EXPANDED_HEIGHT } else { MINI_HEIGHT }) * scale).round() as i32;
                    let mut target_pos: Option<(i32, i32)> = None;

                    if expanded {
                        if let Ok(cur_pos) = window.outer_position() {
                            if let Some(mon) = window.current_monitor() {
                                let mp = mon.position();
                                let ms = mon.size();
                                let taskbar_pad = (54.0 * scale).round() as i32;
                                let max_bottom = mp.y + ms.height as i32 - taskbar_pad;
                                if cur_pos.y + target_h > max_bottom {
                                    mini_pre_expand_y = Some(cur_pos.y);
                                    let clamped_y = (max_bottom - target_h).max(mp.y + 8);
                                    target_pos = Some((cur_pos.x, clamped_y));
                                }
                            }
                        }
                    } else if let Some(orig_y) = mini_pre_expand_y.take() {
                        if let Ok(cur_pos) = window.outer_position() {
                            target_pos = Some((cur_pos.x, orig_y));
                        }
                    }

                    #[cfg(windows)]
                    {
                        use tao::platform::windows::WindowExtWindows;
                        win32_set_bounds(window.hwnd(), target_pos, cur_w, target_h, None, false);
                    }
                    #[cfg(not(windows))]
                    {
                        let h = if expanded { MINI_EXPANDED_HEIGHT } else { MINI_HEIGHT };
                        window.set_inner_size(LogicalSize::new(MINI_WIDTH, h));
                        if let Some((px, py)) = target_pos {
                            window.set_outer_position(PhysicalPosition::new(px, py));
                        }
                    }
                }
            }
            Event::UserEvent(UserEvent::WinAlwaysOnTop(enabled)) => {
                window.set_always_on_top(enabled);
            }
            Event::UserEvent(UserEvent::WinHideToTray) => {
                if let Some(job) = switch_job.take() {
                    let to_mini = job.machine.to_mini;
                    let (_next, action) = switch_step(job.machine, SwitchEvent::Fail);
                    if let SwitchAction::ForceSettle { apply: true } = action {
                        if let Some(view) = webview.as_ref() {
                            let _ = view.evaluate_script(&hidden_mode_script(to_mini));
                        }
                        apply_player_resize(
                            &window,
                            webview.as_ref(),
                            to_mini,
                            &mut in_mini_mode,
                            &mut pre_mini_maximized,
                            &mut geometry_lock,
                            &mut geometry_lock_for_max,
                            &mut chrome_maximized,
                            &mut tracked_state,
                            &mut mini_pre_expand_y,
                            mini_pos,
                        );
                    }
                    if let Some(view) = webview.as_ref() {
                        let _ = view.evaluate_script(settle_mode_script());
                    }
                }
                #[cfg(windows)]
                force_uncloak();
                startup_shown = true;
                window.set_visible(false);
            }
            Event::UserEvent(UserEvent::TrayShow) => {
                #[cfg(windows)]
                force_uncloak();
                startup_shown = true;
                window.set_visible(true);
                window.set_minimized(false);
                window.set_focus();
            }
            Event::UserEvent(UserEvent::TrayMediaCmd(cmd)) => {
                if let Some(script) = media_cmd_script(cmd) {
                    let _ = webview.as_ref().unwrap().evaluate_script(&script);
                }
            }
            Event::UserEvent(UserEvent::SmtcUpdate {
                title,
                artist,
                art,
                playing,
            }) => {
                #[cfg(windows)]
                if let Some(ref mut ctrl) = smtc_ctrl {
                    ctrl.update(&title, &artist, &art, playing);
                }
            }
            Event::UserEvent(UserEvent::SmtcTimeline { position, duration }) => {
                #[cfg(windows)]
                if let Some(ref ctrl) = smtc_ctrl {
                    ctrl.update_timeline(position, duration);
                }
            }
            Event::UserEvent(UserEvent::SmtcSeek(secs)) => {
                let script = format!(
                    "window.__redampSeekTo && window.__redampSeekTo({secs:.3});"
                );
                let _ = webview.as_ref().unwrap().evaluate_script(&script);
            }
            Event::UserEvent(UserEvent::AppReload) => {
                offline_up = false;
                doc_ready = false;
                let _ = webview.as_ref().unwrap().load_url(YTM_HOME_URL);
            }
            Event::UserEvent(UserEvent::LoadInMain(url)) => {
                if is_allowed_document_url(&url) {
                    offline_up = false;
                    let _ = webview.as_ref().unwrap().load_url(&url);
                }
            }
            Event::UserEvent(UserEvent::NavStarted) => {
                doc_ready = false;
                nav_gen = nav_gen.wrapping_add(1);
                let gen = nav_gen;
                let timeout_proxy = proxy.clone();
                thread::spawn(move || {
                    thread::sleep(Duration::from_secs(15));
                    let _ = timeout_proxy.send_event(UserEvent::NavTimeout(gen));
                });
            }
            Event::UserEvent(UserEvent::NavTimeout(gen)) => {
                if gen == nav_gen && !doc_ready && !offline_up {
                    offline_up = true;
                    begin_local_page();
                    let _ = webview.as_ref().unwrap().load_html(&offline_page);
                    show_startup_window(&window, &mut startup_shown);
                }
            }
            Event::UserEvent(UserEvent::NavReady) => {
                doc_ready = true;
                offline_up = false;
                nav_gen = nav_gen.wrapping_add(1);
                if let Some(view) = webview.as_ref() {
                    let on_player = view.url().ok().is_some_and(|u| u.contains("music.youtube.com"));
                    if on_player {
                        inject_brand(view, &logo_data_uri, &wordmark_data_uri);
                        if !intro_done && !lazy_sent {
                            intro_fallback_gen = intro_fallback_gen.wrapping_add(1);
                            let gen = intro_fallback_gen;
                            let fallback_proxy = proxy.clone();
                            thread::spawn(move || {
                                thread::sleep(Duration::from_secs(4));
                                let _ = fallback_proxy.send_event(UserEvent::IntroFallback(gen));
                            });
                        }
                    }
                }
            }
            Event::UserEvent(UserEvent::IntroDone) => {
                intro_done = true;
                if !lazy_sent {
                    if let Some(view) = webview.as_ref() {
                        lazy_sent = true;
                        inject_lazy_assets(view, &logo_data_uri, &wordmark_data_uri);
                        let hq_proxy = proxy.clone();
                        thread::spawn(move || {
                            thread::sleep(Duration::from_millis(450));
                            let _ = hq_proxy.send_event(UserEvent::LazyHq);
                        });
                    }
                }
            }
            Event::UserEvent(UserEvent::IntroFallback(gen)) => {
                if gen == intro_fallback_gen && !intro_done {
                    intro_done = true;
                    if !lazy_sent {
                        if let Some(view) = webview.as_ref() {
                            lazy_sent = true;
                            inject_lazy_assets(view, &logo_data_uri, &wordmark_data_uri);
                            let hq_proxy = proxy.clone();
                            thread::spawn(move || {
                                thread::sleep(Duration::from_millis(450));
                                let _ = hq_proxy.send_event(UserEvent::LazyHq);
                            });
                        }
                    }
                }
            }
            Event::UserEvent(UserEvent::IntroFrameReady)
            | Event::UserEvent(UserEvent::IntroShowFallback) => {
                show_startup_window(&window, &mut startup_shown);
            }
            Event::UserEvent(UserEvent::ShowOffline) => {
                if !offline_up {
                    offline_up = true;
                    doc_ready = false;
                    nav_gen = nav_gen.wrapping_add(1);
                    begin_local_page();
                    let _ = webview.as_ref().unwrap().load_html(&offline_page);
                }
                show_startup_window(&window, &mut startup_shown);
            }
            Event::UserEvent(UserEvent::LazyAssets) => {
                if intro_done && !lazy_sent {
                    if let Some(view) = webview.as_ref() {
                        lazy_sent = true;
                        inject_lazy_assets(view, &logo_data_uri, &wordmark_data_uri);
                        let hq_proxy = proxy.clone();
                        thread::spawn(move || {
                            thread::sleep(Duration::from_millis(450));
                            let _ = hq_proxy.send_event(UserEvent::LazyHq);
                        });
                    }
                }
            }
            Event::UserEvent(UserEvent::LazyHq) => {
                if let Some(view) = webview.as_ref() {
                    inject_hq_logo(view, &hq_logo_uri);
                }
            }
            Event::UserEvent(UserEvent::PageFinished(url)) => {
                if looks_like_error_document(&url) {
                    if !offline_up {
                        offline_up = true;
                        doc_ready = false;
                        nav_gen = nav_gen.wrapping_add(1);
                        begin_local_page();
                        let _ = webview.as_ref().unwrap().load_html(&offline_page);
                    }
                    show_startup_window(&window, &mut startup_shown);
                } else if !is_local_page_url(&url) {
                    let script = format!(
                        "window.__redampSetMaximized&&window.__redampSetMaximized({chrome_maximized});"
                    );
                    let _ = webview.as_ref().unwrap().evaluate_script(&script);
                    if is_allowed_document_url(&url) {
                        let _ = webview.as_ref().unwrap().evaluate_script(NAV_PROBE_JS);
                    }
                    if should_return_to_player(&url) {
                        let _ = webview.as_ref().unwrap().load_url(YTM_HOME_URL);
                    }
                }
            }
            Event::UserEvent(UserEvent::OpenYtmExternal) => {
                // Fixed URL only. Never copy cookies from the system browser.
                #[cfg(windows)]
                open_external_url_safely(YTM_HOME_URL);
            }
            _ => {}
        }
    });
}

#[cfg(test)]
mod allow_tests {
    use super::*;

    #[test]
    fn allows_player_and_sign_in() {
        assert!(is_allowed_document_url("https://music.youtube.com/"));
        assert!(is_allowed_document_url("https://music.youtube.com/watch?v=abc"));
        assert!(is_allowed_document_url("https://accounts.google.com/signin/v2/identifier"));
        assert!(is_allowed_document_url("https://accounts.google.co.uk/"));
    }

    #[test]
    fn rejects_host_tricks() {
        assert!(!is_allowed_document_url("https://music.youtube.com.evil.com/"));
        assert!(!is_allowed_document_url("https://evil.example/music.youtube.com"));
        assert!(!is_allowed_document_url("https://user:pass@music.youtube.com/"));
        assert!(!is_allowed_document_url("https://music.youtube.com:444/"));
        assert!(!is_allowed_document_url("http://music.youtube.com/"));
        assert!(!is_allowed_document_url("https://music.youtube.com\\@evil.test/"));
        assert!(!is_allowed_document_url("javascript:alert(1)"));
        assert!(!is_allowed_document_url("file:///C:/Windows"));
        assert!(!is_allowed_document_url("https://notyoutube.com/"));
        assert!(!is_allowed_document_url("https://xn--music-7ya.youtube.com/"));
    }

    #[test]
    fn smtc_art_stays_on_youtube_image_hosts() {
        assert!(smtc_art_ok(
            "https://lh3.googleusercontent.com/a=w120-h120-l90-rj"
        ));
        assert!(smtc_art_ok(
            "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg"
        ));
        assert!(smtc_art_ok("https://yt3.ggpht.com/abc"));
        assert!(!smtc_art_ok("https://evil.example/a.jpg"));
        assert!(!smtc_art_ok("https://user@i.ytimg.com/a.jpg"));
        assert!(!smtc_art_ok("javascript:alert(1)"));
        assert!(!smtc_art_ok(""));
    }

    #[test]
    fn media_cmd_script_rejects_unknown() {
        assert!(media_cmd_script("next").unwrap().contains("'next'"));
        assert!(media_cmd_script("play_pause").is_some());
        assert!(media_cmd_script("remove_my_data").is_none());
        assert!(media_cmd_script("next';alert(1)//").is_none());
    }

    #[test]
    fn returns_home_only_for_account_landing() {
        assert!(should_return_to_player("https://myaccount.google.com/"));
        assert!(should_return_to_player("https://www.youtube.com/"));
        assert!(should_return_to_player("https://www.google.com/"));
        assert!(should_return_to_player("https://www.google.com/webhp"));
        assert!(!should_return_to_player("https://www.google.com/search?q=redamp"));
        assert!(!should_return_to_player("https://music.youtube.com/"));
        assert!(!should_return_to_player("https://accounts.google.com/signin"));
    }

    #[test]
    fn centered_resize_clamps_to_work_area() {
        let work = WorkArea { left: 0, top: 0, right: 1920, bottom: 1040 };
        assert_eq!(
            place_centered_outer(500, 400, 200, 100, 0, 0, 200, 100, work),
            (400, 350)
        );
        assert_eq!(
            place_centered_outer(10, 10, 400, 300, 0, 0, 400, 300, work),
            (0, 0)
        );
        assert_eq!(
            place_centered_outer(1900, 1000, 400, 300, 0, 0, 400, 300, work),
            (1520, 740)
        );
        let tight = WorkArea { left: 0, top: 0, right: 100, bottom: 80 };
        assert_eq!(
            place_centered_outer(50, 40, 400, 300, 0, 0, 400, 300, tight),
            (0, 0)
        );
    }

    #[test]
    fn offline_ipc_is_only_retry_and_quit() {
        assert!(ipc_origin_ok("about:blank", "offline_retry"));
        assert!(ipc_origin_ok("about:blank", "offline_quit"));
        assert!(!ipc_origin_ok("about:blank", "win_drag"));
        assert!(ipc_origin_ok("https://music.youtube.com/watch?v=1", "win_drag"));
        assert!(!ipc_origin_ok("https://evil.test/", "win_close"));
        assert!(!ipc_origin_ok("https://user@music.youtube.com/", "win_close"));
        assert!(ipc_origin_ok("https://music.youtube.com/", "intro_done"));
        assert!(ipc_origin_ok("https://music.youtube.com/", "intro_frame_ready"));
        assert!(ipc_origin_ok("https://music.youtube.com/", "mode_ready"));
        assert!(ipc_origin_ok("https://music.youtube.com/", "mode_revealed"));
        assert!(ipc_origin_ok("https://music.youtube.com/", "switch_covered"));
        assert!(!ipc_origin_ok("about:blank", "intro_frame_ready"));
        assert!(!ipc_origin_ok("about:blank", "win_mini"));
    }

    #[test]
    fn settings_keep_known_fields_only() {
        let raw = serde_json::json!({
            "dsp": { "volume": 0.4, "muted": false, "eq": [0,0,0,0,0,0,0,0,0,0], "preset": "studio" },
            "vidPaneLarge": "1",
            "recentSearches": ["phoenix"],
            "extra": true
        });
        assert!(clean_settings(&raw).is_none());
        let ok = serde_json::json!({
            "dsp": { "volume": 1.5, "muted": true, "preset": "studio" },
            "closeToTray": "0",
            "miniViz": "phoenix"
        });
        let clean = clean_settings(&ok).expect("settings");
        assert_eq!(clean["dsp"]["volume"], 1.0);
        assert_eq!(clean["dsp"]["muted"], true);
        assert_eq!(clean["miniViz"], "phoenix");
        assert!(clean.get("extra").is_none());
    }

    #[test]
    fn recent_searches_are_not_stored() {
        let mut raw = serde_json::json!({
            "dsp": { "volume": 0.4, "muted": false, "preset": "studio" },
            "recentSearches": ["phoenix"]
        });
        assert!(drop_recent_searches(&mut raw));
        assert!(raw.get("recentSearches").is_none());
        let clean = clean_settings(&raw).expect("settings");
        assert!(clean.get("recentSearches").is_none());
        assert_eq!(clean["dsp"]["volume"], 0.4);
        let mut again = clean.clone();
        assert!(!drop_recent_searches(&mut again));
        let rejected = serde_json::json!({
            "closeToTray": "1",
            "recentSearches": ["left behind"]
        });
        assert!(clean_settings(&rejected).is_none());
    }

    #[test]
    fn tracker_cookie_hosts_are_dropped() {
        assert!(cookie_host_kept("youtube.com"));
        assert!(cookie_host_kept(".youtube.com"));
        assert!(cookie_host_kept("music.youtube.com"));
        assert!(cookie_host_kept(".music.youtube.com"));
        assert!(cookie_host_kept("YouTube.COM"));
        assert!(cookie_host_kept("accounts.google.com"));
        assert!(cookie_host_kept(".google.com"));
        assert!(cookie_host_kept("myaccount.google.com"));
        assert!(cookie_host_kept("www.google.com"));
        assert!(cookie_host_kept("youtube-nocookie.com"));
        assert!(cookie_host_kept("www.youtube-nocookie.com"));
        assert!(cookie_host_kept("fonts.gstatic.com"));
        assert!(cookie_host_kept(".gstatic.com"));
        assert!(cookie_host_kept("lh3.googleusercontent.com"));
        assert!(!cookie_host_kept(".doubleclick.net"));
        assert!(!cookie_host_kept("ad.doubleclick.net"));
        assert!(!cookie_host_kept(".googlesyndication.com"));
        assert!(!cookie_host_kept("www.googleadservices.com"));
        assert!(!cookie_host_kept(".google-analytics.com"));
        assert!(!cookie_host_kept("s0.2mdn.net"));
        assert!(!cookie_host_kept(".2mdn.net"));
        assert!(!cookie_host_kept("notyoutube.com"));
        assert!(!cookie_host_kept("youtube.com.evil.com"));
        assert!(!cookie_host_kept("google.com.attacker.test"));
        assert!(!cookie_host_kept("evilgoogle.com"));
        assert!(!cookie_host_kept("notgstatic.com"));
        assert!(!cookie_host_kept(""));
        assert!(!cookie_host_kept("."));
        assert!(!cookie_host_kept("https://youtube.com"));
        assert!(!cookie_host_kept("youtube.com/path"));
    }

    #[test]
    fn cookie_keep_list_is_narrow() {
        assert!(eb_keep_file(std::path::Path::new("Local State")));
        assert!(eb_keep_file(std::path::Path::new("Default/Network/Cookies")));
        assert!(eb_keep_file(std::path::Path::new("Default/Network/Cookies-journal")));
        assert!(!eb_keep_file(std::path::Path::new("Default/History")));
        assert!(!eb_keep_file(std::path::Path::new("Default/Network/TransportSecurity")));
        assert!(!eb_keep_file(std::path::Path::new("Default/Local Storage/leveldb/000001.log")));
        assert!(eb_keep_dir(std::path::Path::new("Default")));
        assert!(eb_keep_dir(std::path::Path::new("Default/Network")));
        assert!(!eb_keep_dir(std::path::Path::new("Default/Cache")));
    }

    #[test]
    fn this_build_removes_only_its_own_data_name() {
        assert_eq!(APP_DATA_NAME, "RedAmp");
    }

    #[test]
    fn data_removal_confinement_and_allowlist() {
        assert!(data_removal_app_name_ok("RedAmp"));
        assert!(!data_removal_app_name_ok("RedAmpExtra"));
        assert!(!data_removal_app_name_ok("RedAmpOther"));
        assert!(!data_removal_app_name_ok(""));
        assert!(!data_removal_app_name_ok(r"..\RedAmp"));
        assert!(!data_removal_app_name_ok("RedAmp/../Windows"));

        assert!(data_removal_entry_allowed("WebView2Profile"));
        assert!(data_removal_entry_allowed("settings.json"));
        assert!(data_removal_entry_allowed("window_state.json"));
        assert!(data_removal_entry_allowed("redamp.ico"));
        assert!(data_removal_entry_allowed("redamp_icon.png"));
        assert!(!data_removal_entry_allowed("Local State"));
        assert!(!data_removal_entry_allowed("Cookies"));
        assert!(!data_removal_entry_allowed("Cookies-journal"));
        assert!(!data_removal_entry_allowed("notes.jsonl"));
        assert!(!data_removal_entry_allowed("plan.json"));
        assert!(!data_removal_entry_allowed("frame.png"));
        assert!(!data_removal_entry_allowed("RedAmp.lnk"));
        assert!(!data_removal_entry_allowed("settings.json.bak"));
        assert!(!data_removal_entry_allowed(".."));
        assert!(!data_removal_entry_allowed(""));
        // Scrub keeps the sign-in store. Removal does not treat those names as root files.
        assert!(eb_keep_file(std::path::Path::new("Local State")));
        assert!(eb_keep_file(std::path::Path::new("Default/Network/Cookies")));
        assert!(!data_removal_root_file("Local State"));
        assert!(!data_removal_root_file("Cookies"));

        let local = std::path::Path::new(r"C:\AppData\Local");
        let root = local.join("RedAmp");
        assert!(data_removal_canon_ok(local, "RedAmp", &root));
        assert!(data_removal_target_ok(local, "RedAmp", &root));
        assert!(data_removal_target_ok(
            local,
            "RedAmp",
            &root.join("WebView2Profile")
                .join("EBWebView")
                .join("Local State")
        ));
        assert!(data_removal_target_ok(
            local,
            "RedAmp",
            &root
                .join("WebView2Profile")
                .join("EBWebView")
                .join("Default")
                .join("Network")
                .join("Cookies")
        ));
        assert!(data_removal_target_ok(local, "RedAmp", &root.join("settings.json")));
        assert!(!data_removal_target_ok(local, "RedAmp", local));
        assert!(!data_removal_target_ok(local, "RedAmp", &local.join("RedAmpExtra")));
        assert!(!data_removal_target_ok(
            local,
            "RedAmp",
            &local.join("RedAmpExtra").join("settings.json")
        ));
        assert!(!data_removal_target_ok(local, "RedAmp", &local.join("RedAmpOther")));
        assert!(!data_removal_target_ok(
            local,
            "RedAmpOther",
            &local.join("RedAmpOther").join("settings.json")
        ));
        assert!(!data_removal_target_ok(local, "RedAmp", std::path::Path::new(r"C:\Windows")));
        assert!(!data_removal_target_ok(
            local,
            "RedAmp",
            &root.join("..").join("Windows")
        ));
        assert!(!data_removal_canon_ok(local, "RedAmpExtra", &local.join("RedAmpExtra")));
        assert!(!data_removal_target_ok(local, "../RedAmp", &root));

        let appdata = std::path::Path::new(r"C:\AppData\Roaming");
        let lnk = appdata
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join("RedAmp.lnk");
        assert!(shipping_shortcut_ok(appdata, &lnk));
        assert!(!shipping_shortcut_ok(
            appdata,
            &appdata
                .join("Microsoft")
                .join("Windows")
                .join("Start Menu")
                .join("Programs")
                .join("Other.lnk")
        ));
        assert!(!shipping_shortcut_ok(appdata, &root.join("settings.json")));
        assert!(!shipping_shortcut_ok(
            appdata,
            &lnk.join("..").join("RedAmp.lnk")
        ));
    }

    fn wipe_scratch(scratch: &std::path::Path) {
        let _ = std::fs::remove_dir(scratch.join("Local").join("RedAmp").join("WebView2Profile"));
        let _ = std::fs::remove_dir(scratch.join("Local").join("RedAmp"));
        let _ = std::fs::remove_dir_all(scratch);
    }

    fn scratch_local(label: &str) -> (PathBuf, PathBuf) {
        let scratch = std::env::temp_dir().join(format!(
            "redamp-wipe-unit-{}-{}",
            std::process::id(),
            label
        ));
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            for name in ["RedAmp"] {
                let real = PathBuf::from(&local).join(name);
                assert!(
                    !scratch.starts_with(&real),
                    "scratch must not sit inside a real profile"
                );
            }
        }
        wipe_scratch(&scratch);
        let local = scratch.join("Local");
        std::fs::create_dir_all(&local).unwrap();
        (scratch, local)
    }

    #[test]
    fn data_removal_roundtrip_keeps_everything_outside_the_allowlist() {
        let (scratch, local) = scratch_local("files");
        let root = local.join("RedAmp");
        let profile = root.join("WebView2Profile").join("EBWebView");
        let network = profile.join("Default").join("Network");
        std::fs::create_dir_all(&network).unwrap();
        std::fs::write(profile.join("Local State"), b"crypt").unwrap();
        std::fs::write(network.join("Cookies"), b"cookies").unwrap();
        std::fs::write(profile.join("Default").join("History"), b"history").unwrap();
        std::fs::write(root.join("settings.json"), b"settings").unwrap();
        std::fs::write(root.join("window_state.json"), b"window").unwrap();
        std::fs::write(root.join("redamp.ico"), b"ico").unwrap();
        std::fs::write(root.join("redamp_icon.png"), b"png").unwrap();
        std::fs::write(root.join("notes.jsonl"), b"log").unwrap();
        std::fs::create_dir_all(root.join("settings.json.bak")).unwrap();
        let sibling = local.join("RedAmpExtra");
        std::fs::create_dir_all(&sibling).unwrap();
        std::fs::write(sibling.join("settings.json"), b"sibling").unwrap();
        let other = local.join("RedAmpOther");
        std::fs::create_dir_all(&other).unwrap();
        std::fs::write(other.join("settings.json"), b"other").unwrap();
        let outside = scratch.join("secret.txt");
        std::fs::write(&outside, b"secret").unwrap();

        assert!(remove_my_data_at(&local, "RedAmp"));
        assert!(!profile.join("Local State").exists());
        assert!(!network.join("Cookies").exists());
        assert!(!root.join("WebView2Profile").exists());
        assert!(!root.join("settings.json").exists());
        assert!(!root.join("window_state.json").exists());
        assert!(!root.join("redamp.ico").exists());
        assert!(!root.join("redamp_icon.png").exists());
        assert_eq!(std::fs::read(root.join("notes.jsonl")).unwrap(), b"log");
        assert!(root.join("settings.json.bak").is_dir());
        assert!(root.exists(), "stray files keep the data root");
        assert_eq!(std::fs::read(sibling.join("settings.json")).unwrap(), b"sibling");
        assert_eq!(std::fs::read(other.join("settings.json")).unwrap(), b"other");
        assert_eq!(std::fs::read(&outside).unwrap(), b"secret");

        std::fs::remove_file(root.join("notes.jsonl")).unwrap();
        std::fs::remove_dir_all(root.join("settings.json.bak")).unwrap();
        assert!(remove_my_data_at(&local, "RedAmp"));
        assert!(!root.exists(), "empty data root is removed");
        assert!(sibling.join("settings.json").exists());
        assert!(other.join("settings.json").exists());
        assert!(outside.exists());
        wipe_scratch(&scratch);
    }

    #[test]
    fn data_removal_refuses_a_missing_or_disallowed_root() {
        let (scratch, local) = scratch_local("missing");
        assert!(!remove_my_data_at(&local, "RedAmp"));
        assert!(!local.join("RedAmp").exists());
        let extra = local.join("RedAmpExtra");
        std::fs::create_dir_all(&extra).unwrap();
        std::fs::write(extra.join("settings.json"), b"nope").unwrap();
        assert!(!remove_my_data_at(&local, "RedAmpExtra"));
        assert!(!remove_my_data_at(&local, r"..\RedAmp"));
        assert_eq!(std::fs::read(extra.join("settings.json")).unwrap(), b"nope");
        wipe_scratch(&scratch);
    }

    #[cfg(windows)]
    fn make_junction(link: &std::path::Path, target: &std::path::Path) -> bool {
        let status = std::process::Command::new("cmd")
            .arg("/c")
            .arg("mklink")
            .arg("/J")
            .arg(link)
            .arg(target)
            .status();
        status.ok().is_some_and(|code| code.success())
    }

    #[cfg(windows)]
    #[test]
    fn data_removal_does_not_follow_reparse_points() {
        let (scratch, local) = scratch_local("reparse");
        let outside = scratch.join("outside");
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(outside.join("secret.txt"), b"secret").unwrap();
        let link = local.join("RedAmp");
        assert!(make_junction(&link, &outside), "junction");
        assert!(!remove_my_data_at(&local, "RedAmp"));
        assert_eq!(std::fs::read(outside.join("secret.txt")).unwrap(), b"secret");
        let link_meta = std::fs::symlink_metadata(&link).unwrap();
        assert!(is_reparse(&link_meta), "a junction data root is left unfollowed");
        let _ = std::fs::remove_dir(&link);

        let root = local.join("RedAmp");
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("settings.json"), b"settings").unwrap();
        let profile_target = scratch.join("profile-target");
        std::fs::create_dir_all(profile_target.join("EBWebView")).unwrap();
        std::fs::write(profile_target.join("EBWebView").join("Local State"), b"crypt").unwrap();
        std::fs::write(profile_target.join("secret.txt"), b"secret").unwrap();
        let profile = root.join("WebView2Profile");
        assert!(make_junction(&profile, &profile_target), "profile junction");
        assert!(remove_my_data_at(&local, "RedAmp"));
        assert!(!root.join("settings.json").exists());
        assert!(
            !std::fs::symlink_metadata(&profile).is_ok(),
            "the junction link is removed"
        );
        assert_eq!(
            std::fs::read(profile_target.join("secret.txt")).unwrap(),
            b"secret"
        );
        assert_eq!(
            std::fs::read(profile_target.join("EBWebView").join("Local State")).unwrap(),
            b"crypt"
        );
        wipe_scratch(&scratch);
    }

    #[test]
    fn remove_my_data_ipc_has_no_arguments() {
        assert!(ipc_command_allowed("remove_my_data"));
        assert!(ipc_command_allowed("win_close"));
        assert!(!ipc_command_allowed("remove_my_data_now"));
        assert!(!ipc_command_allowed(""));
        assert!(ipc_cmd_only(r#"{"cmd":"remove_my_data"}"#, "remove_my_data"));
        assert!(!ipc_cmd_only(
            r#"{"cmd":"remove_my_data","dir":"n"}"#,
            "remove_my_data"
        ));
        assert!(!ipc_cmd_only(
            r#"{"cmd":"remove_my_data","path":"C:\\Windows"}"#,
            "remove_my_data"
        ));
        assert!(!ipc_cmd_only(r#"{"cmd":"win_close"}"#, "remove_my_data"));
        assert!(!ipc_cmd_only(r#"["remove_my_data"]"#, "remove_my_data"));
        assert!(ipc_origin_ok(
            "https://music.youtube.com/",
            "remove_my_data"
        ));
        assert!(!ipc_origin_ok("about:blank", "remove_my_data"));
        assert!(!ipc_origin_ok("https://evil.test/", "remove_my_data"));
        assert!(!ipc_origin_ok(
            "https://user@music.youtube.com/",
            "remove_my_data"
        ));
    }

    #[test]
    fn switch_paths_end_uncloaked_and_not_busy() {
        let idle = SwitchMachine::idle();
        assert!(!idle.cloaked && !idle.busy);

        let (cover, action) = switch_step(idle, SwitchEvent::Begin { to_mini: true });
        assert_eq!(action, SwitchAction::WaitCover);
        assert!(cover.busy && !cover.cloaked && !cover.applied);
        assert_eq!(cover.phase, SwitchPhase::Covering);

        let (ready, action) = switch_step(cover, SwitchEvent::Covered { cloak_ok: true });
        assert_eq!(action, SwitchAction::StartCloaked);
        assert!(ready.busy && ready.cloaked && !ready.applied);
        let ready = ready.mark_applied();
        let (ready, action) = switch_step(ready, SwitchEvent::ViewportReady);
        assert_eq!(action, SwitchAction::UncloakReveal);
        assert!(!ready.cloaked && ready.busy && ready.applied);
        let (ready, action) = switch_step(ready, SwitchEvent::RevealDone);
        assert_eq!(action, SwitchAction::Finish);
        assert!(!ready.cloaked && !ready.busy && ready.applied);

        let (cover, action) = switch_step(idle, SwitchEvent::Begin { to_mini: false });
        assert_eq!(action, SwitchAction::WaitCover);
        assert!(!cover.cloaked);
        let (plain, action) = switch_step(cover, SwitchEvent::Covered { cloak_ok: false });
        assert_eq!(action, SwitchAction::StartPlain);
        assert!(!plain.cloaked && plain.busy && plain.applied);
        let (plain, _) = switch_step(plain, SwitchEvent::ViewportReady);
        assert!(!plain.cloaked && plain.busy);
        let (plain, action) = switch_step(plain, SwitchEvent::RevealDone);
        assert_eq!(action, SwitchAction::Finish);
        assert!(!plain.cloaked && !plain.busy && plain.applied);

        let (failed, _) = switch_step(idle, SwitchEvent::Begin { to_mini: true });
        let (failed, action) = switch_step(failed, SwitchEvent::Fail);
        assert_eq!(action, SwitchAction::ForceSettle { apply: true });
        assert!(!failed.cloaked && !failed.busy && failed.applied);

        let (timed, _) = switch_step(idle, SwitchEvent::Begin { to_mini: true });
        let (timed, _) = switch_step(timed, SwitchEvent::Covered { cloak_ok: true });
        let timed = timed.mark_applied();
        let (timed, _) = switch_step(timed, SwitchEvent::ViewportReady);
        let (timed, action) = switch_step(timed, SwitchEvent::Timeout);
        assert_eq!(action, SwitchAction::ForceSettle { apply: false });
        assert!(!timed.cloaked && !timed.busy && timed.applied);

        let (live, _) = switch_step(idle, SwitchEvent::Begin { to_mini: true });
        let (rejected, action) = switch_step(live, SwitchEvent::Begin { to_mini: false });
        assert_eq!(action, SwitchAction::Reject);
        assert_eq!(rejected, live);
        assert!(!rejected.cloaked);
        let (late, action) = switch_step(rejected, SwitchEvent::Covered { cloak_ok: true });
        assert_eq!(action, SwitchAction::StartCloaked);
        let (late, action) = switch_step(late, SwitchEvent::Covered { cloak_ok: true });
        assert_eq!(action, SwitchAction::Ignore);
        assert!(late.cloaked && late.busy);
        let (rejected, _) = switch_step(live, SwitchEvent::Timeout);
        assert!(!rejected.cloaked && !rejected.busy && rejected.applied);

        let (idle_covered, action) = switch_step(idle, SwitchEvent::Covered { cloak_ok: true });
        assert_eq!(action, SwitchAction::Ignore);
        assert!(!idle_covered.cloaked && !idle_covered.busy);
    }

    /// Opens a real Cookies-shaped SQLite file with winsqlite3 and checks the
    /// parameterized delete keeps sign-in hosts. Cookie values are not used.
    #[cfg(all(windows, target_arch = "x86_64"))]
    #[test]
    fn cookie_trim_roundtrip_keeps_sign_in_hosts() {
        use std::ffi::{c_char, c_void, CString};
        use windows::core::{PCSTR, PCWSTR};
        use windows::Win32::Foundation::{FreeLibrary, HMODULE};
        use windows::Win32::System::LibraryLoader::{
            GetProcAddress, LoadLibraryExW, LOAD_LIBRARY_SEARCH_SYSTEM32,
        };

        type OpenV2 =
            unsafe extern "system" fn(*const c_char, *mut *mut c_void, i32, *const c_char) -> i32;
        type ExecFn = unsafe extern "system" fn(
            *mut c_void,
            *const c_char,
            *mut c_void,
            *mut c_void,
            *mut *mut c_char,
        ) -> i32;
        type PrepareV2 = unsafe extern "system" fn(
            *mut c_void,
            *const c_char,
            i32,
            *mut *mut c_void,
            *mut *const c_char,
        ) -> i32;
        type StepFn = unsafe extern "system" fn(*mut c_void) -> i32;
        type ColText = unsafe extern "system" fn(*mut c_void, i32) -> *const u8;
        type ColBytes = unsafe extern "system" fn(*mut c_void, i32) -> i32;
        type FinalizeFn = unsafe extern "system" fn(*mut c_void) -> i32;
        type CloseFn = unsafe extern "system" fn(*mut c_void) -> i32;

        fn sym<T>(module: HMODULE, name: &str) -> T {
            let c = CString::new(name).unwrap();
            let proc = unsafe { GetProcAddress(module, PCSTR(c.as_ptr() as *const u8)) };
            unsafe { std::mem::transmute_copy(&proc.expect(name)) }
        }

        let dir = std::env::temp_dir().join(format!("redamp-ck-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("Cookies");
        let path_str = path.to_str().unwrap();
        let wide: Vec<u16> = "winsqlite3.dll"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let lib = unsafe {
            LoadLibraryExW(PCWSTR(wide.as_ptr()), None, LOAD_LIBRARY_SEARCH_SYSTEM32).unwrap()
        };
        let open_v2: OpenV2 = sym(lib, "sqlite3_open_v2");
        let exec: ExecFn = sym(lib, "sqlite3_exec");
        let prepare: PrepareV2 = sym(lib, "sqlite3_prepare_v2");
        let step: StepFn = sym(lib, "sqlite3_step");
        let col_text: ColText = sym(lib, "sqlite3_column_text");
        let col_bytes: ColBytes = sym(lib, "sqlite3_column_bytes");
        let finalize: FinalizeFn = sym(lib, "sqlite3_finalize");
        let close: CloseFn = sym(lib, "sqlite3_close");
        let c_path = CString::new(path_str).unwrap();
        let mut db = std::ptr::null_mut();
        let rc = unsafe { open_v2(c_path.as_ptr(), &mut db, 6, std::ptr::null()) };
        assert_eq!(rc, 0, "open setup db");
        let setup = CString::new(
            "CREATE TABLE cookies(host_key TEXT NOT NULL);\
             INSERT INTO cookies(host_key) VALUES\
             ('.doubleclick.net'),('ad.doubleclick.net'),('.googlesyndication.com'),\
             ('www.googleadservices.com'),('.google-analytics.com'),('.2mdn.net'),\
             ('youtube.com'),('.youtube.com'),('music.youtube.com'),\
             ('accounts.google.com'),('fonts.gstatic.com'),('lh3.googleusercontent.com'),\
             ('notyoutube.com');",
        )
        .unwrap();
        let rc = unsafe {
            exec(
                db,
                setup.as_ptr(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };
        assert_eq!(rc, 0, "seed cookies");
        unsafe {
            let _ = close(db);
        }
        assert!(
            trim_cookies_db(path_str, std::time::Instant::now() + Duration::from_secs(2)).is_some(),
            "trim"
        );
        let mut db = std::ptr::null_mut();
        let rc = unsafe { open_v2(c_path.as_ptr(), &mut db, 2, std::ptr::null()) };
        assert_eq!(rc, 0, "reopen");
        let query = CString::new("SELECT host_key FROM cookies ORDER BY host_key").unwrap();
        let mut stmt = std::ptr::null_mut();
        let rc = unsafe { prepare(db, query.as_ptr(), -1, &mut stmt, std::ptr::null_mut()) };
        assert_eq!(rc, 0, "select");
        let mut left = Vec::new();
        loop {
            let rc = unsafe { step(stmt) };
            if rc == 101 {
                break;
            }
            assert_eq!(rc, 100, "row");
            let n = unsafe { col_bytes(stmt, 0) };
            let ptr = unsafe { col_text(stmt, 0) };
            assert!(!ptr.is_null() && n > 0);
            let slice = unsafe { std::slice::from_raw_parts(ptr, n as usize) };
            left.push(std::str::from_utf8(slice).unwrap().to_string());
        }
        unsafe {
            let _ = finalize(stmt);
            let _ = close(db);
            let _ = FreeLibrary(lib);
        }
        let _ = std::fs::remove_dir_all(&dir);
        assert_eq!(
            left,
            vec![
                ".youtube.com".to_string(),
                "accounts.google.com".to_string(),
                "fonts.gstatic.com".to_string(),
                "lh3.googleusercontent.com".to_string(),
                "music.youtube.com".to_string(),
                "youtube.com".to_string(),
            ]
        );
    }
}
