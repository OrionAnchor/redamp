<p align="center">
  <img src="docs/banner.jpg" alt="RedAmp banner" width="100%">
</p>

**Got Google AI Ultra? You already have YouTube Premium. RedAmp makes it sound incredible.**

A YouTube player for Windows with real audio enhancement, for YouTube Premium members, including those who have it through Google AI Ultra.

[![Windows](https://img.shields.io/badge/Windows-0078D6?logo=windows&logoColor=white)](https://github.com/OrionAnchor/redamp/releases/latest)
[![Rust](https://img.shields.io/badge/Rust-000000?logo=rust&logoColor=white)](https://github.com/OrionAnchor/redamp)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![Release](https://img.shields.io/github/v/release/OrionAnchor/redamp)](https://github.com/OrionAnchor/redamp/releases/latest)
[![Follow on X](https://img.shields.io/badge/follow-%40OrionAnchor-000?logo=x)](https://x.com/OrionAnchor)

RedAmp is a small native Windows app for [YouTube Music](https://music.youtube.com). It keeps the real YouTube player on screen and shapes the sound on your PC: EQ, bass, space, and a harmonic air shelf called Sound Enhancer. It does not raise YouTube's bitrate, and it does not replace YouTube's player with a copy.

YouTube Premium members get the music without ads. That includes many people who have YouTube Premium through Google AI Ultra. RedAmp also plays if you are not a Premium member. Ads then play normally.

## Features

**Sound, on your PC.** A 10-band graphic EQ from 32 Hz to 16 kHz (±8 dB), a 6-band clarity chain, sub-bass crossover at 60, 80, or 100 Hz, stereo balance, mid/side width, a 6-tap feedforward reverb, and presets you can save. Sound Enhancer is a harmonic air shelf. It is not an AI model, and it does not unlock a higher YouTube stream. Master power is `Alt+P`. A/B bypass is `Alt+B`. Output device and a sleep timer (15–60 minutes, or end of track, with a 4 second fade) are in the sound panel.

**Visualizers.** Fourteen full-stage modes, from MilkDrop Flux and a torus knot to nebula flow and branching lightning, with color palettes and an optional 30 second cycle. `F` opens the visualizer fullscreen. `Esc` leaves it. The bottom dock draws a live meter from the same audio tap. The mini player has eight of its own meters.

**Mini player.** The window shrinks into the phoenix logo and the mini player grows back out of it. Smoke, embers, and lightning play once those sprites are ready. If you switch before they are ready, the logo and a red glow play instead, and later switches use the smoke. The resize happens while the window is covered. Drag and the window buttons work again as soon as the cover is gone.

**Video pane.** The real YouTube player stays visible in the full window, the mini player, and the fullscreen visualizer. It is YouTube's own player element, not a second copy. **Show YouTube** (`Ctrl+Y`) opens the full YouTube Music page. During an ad, that page comes forward and the sound chain steps aside so the ad plays as YouTube sent it.

**Privacy.** No telemetry. Nothing is sent to the authors. Details are below.

<p align="center">
  <img src="docs/screenshot-main.png" alt="RedAmp main window" width="100%">
</p>

<p align="center">
  <img src="docs/screenshot-mini.png" alt="RedAmp mini player" width="48%">
  <img src="docs/screenshot-visualizer.png" alt="RedAmp visualizer" width="48%">
</p>

<p align="center">
  <img src="docs/switch.gif" alt="Switching between the full window and the mini player" width="80%">
</p>

## Download and install

RedAmp 1.0.0 is one portable file. There is no installer.

1. Download `RedAmp-v1.0.0-win64.zip` from the [latest release](https://github.com/OrionAnchor/redamp/releases/latest).
2. Unzip it. Run `RedAmp.exe`.
3. You need the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). It is already installed on current Windows 10 and Windows 11 systems. If it is missing, RedAmp tells you where to get it.

The exe is unsigned, so Windows SmartScreen may say **Windows protected your PC**. Choose **More info**, then **Run anyway**.

Check the file against `SHA256SUMS.txt` from the same release:

```powershell
Get-FileHash .\RedAmp.exe -Algorithm SHA256
```

The hash should match the `RedAmp.exe` line in `SHA256SUMS.txt`.

## How RedAmp plays by YouTube's rules

- Ads are never skipped, hidden, muted, sped up, or blocked.
- Sound shaping steps aside during an ad. The ad follows your volume and mute.
- The real YouTube player stays visible whenever a track is loaded.
- Sign-in happens only on YouTube's own page. RedAmp does not have its own account system.
- RedAmp does not download, record, or export music or video.
- Nothing is modified on YouTube's servers. The page is loaded from `music.youtube.com` the same way a browser loads it.

**Show YouTube** (`Ctrl+Y`) opens the real page any time. **Back to RedAmp** returns to the player. Sign in or out with YouTube's own controls.

## Privacy

RedAmp has no telemetry and sends nothing to its authors. Google and YouTube see the same kind of traffic they would see in a browser, because the page is YouTube Music.

What stays on this PC:

- YouTube and Google sign-in cookies
- WebView2's `Local State`
- RedAmp's settings and window position (`settings.json` and `window_state.json`)

What is wiped when RedAmp opens, and again when it closes: the rest of the web profile (history, cache, and site data), plus ad and tracker cookies. Recent searches stay on screen for that session only. They are not written to `settings.json` or `localStorage`.

The files live in `%LOCALAPPDATA%\RedAmp`. The shipping build also creates, when they are missing, the Start Menu shortcut `%APPDATA%\Microsoft\Windows\Start Menu\Programs\RedAmp.lnk` and the registry key `HKCU\Software\Classes\AppUserModelId\RedAmp.StudioPlayer`.

**Remove my data** is on the About card in the sound panel. It asks you to confirm, then signs you out, deletes the web profile (including cookies and Local State), the settings, the window position, and the icons, removes the shortcut and the registry key, and closes.

## Removing RedAmp

Delete `RedAmp.exe`. That removes the program. There is no uninstaller because there is no installer.

To remove the data as well, use **Remove my data** in the app, or delete these yourself:

- `%LOCALAPPDATA%\RedAmp`
- `%APPDATA%\Microsoft\Windows\Start Menu\Programs\RedAmp.lnk`
- `HKCU\Software\Classes\AppUserModelId\RedAmp.StudioPlayer`

Opening RedAmp again creates a new empty data folder. The shortcut and the registry key are created again if they are missing.

## FAQ

### Does Google AI Ultra include YouTube Premium?

Google AI Ultra plans in many regions include YouTube Premium. Check your Google One membership page at [one.google.com](https://one.google.com) or [youtube.com/paid_memberships](https://www.youtube.com/paid_memberships) to see if it is active on your account. It is not included with every region or every plan.

### Is RedAmp a YouTube Music desktop app for Windows?

Yes. RedAmp is a Windows 10 and Windows 11 player for YouTube Music (`music.youtube.com`). It is one portable exe, built with Rust and the Edge WebView2 runtime. It is not an Electron app.

### Does RedAmp block ads?

No. Ads are never skipped, hidden, muted, sped up, or blocked. Effects are bypassed until the ad ends, and the ad uses the volume you set.

### Is RedAmp safe? Why does SmartScreen warn?

RedAmp is open source under the MIT license. The download is an unsigned portable exe, so SmartScreen does not have a publisher reputation for it yet and may say Windows protected your PC. Choose More info, then Run anyway. Compare `Get-FileHash` with `SHA256SUMS.txt` on the release. RedAmp does not open a server, a remote-debugging port, or DevTools. A second launch only brings the existing window forward.

### Does it work without Premium?

Yes. Without YouTube Premium, ads play the way they do on YouTube Music in a browser. Premium members, including many Google AI Ultra members, get the music without those ads.

### Can I download songs?

No. RedAmp does not download, record, or export audio or video.

### Does it improve audio quality?

It shapes the sound on your PC. The EQ, bass, width, reverb, and Sound Enhancer change what you hear from the stream you already have. RedAmp does not raise YouTube's bitrate and does not unlock a higher-quality stream than the one YouTube sent.

### Is it free and open source?

Yes. RedAmp is free and licensed under the MIT license. The source is at [github.com/OrionAnchor/redamp](https://github.com/OrionAnchor/redamp).

## Building from source

You need Rust stable, Windows 10 or Windows 11, and the WebView2 Runtime.

The release profile sets `debug = 0`, `strip = true`, and `split-debuginfo = "off"`, so the exe does not carry a PDB. Before you build, point Rust's path remapping at generic prefixes so your home directory is not stored in the binary. Do not add a `.cargo/config.toml` that points at a personal folder.

```powershell
cd windows
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $env:USERPROFILE '.cargo' }
$registry = Join-Path $cargoHome 'registry\src'
$rustupHome = if ($env:RUSTUP_HOME) { $env:RUSTUP_HOME } else { Join-Path $env:USERPROFILE '.rustup' }
$root = (Resolve-Path .).Path
$pairs = @(
  @("\\?\$registry", '/vendor'),
  @($registry, '/vendor'),
  @("\\?\$rustupHome", '/rustup'),
  @($rustupHome, '/rustup'),
  @("\\?\$root", '/redamp'),
  @($root, '/redamp')
)
$flags = foreach ($pair in $pairs) {
  "--remap-path-prefix=$($pair[0])=$($pair[1])"
  $fwd = $pair[0].Replace('\', '/')
  if ($fwd -ne $pair[0]) { "--remap-path-prefix=$fwd=$($pair[1])" }
}
$env:RUSTFLAGS = (($flags | Where-Object { $_ }) -join ' ') + ' -C link-arg=/DEBUG:NONE'
cargo build --release
.\target\release\redamp.exe
```

Leave your user-profile folder out of the list. A shorter prefix would match first and keep `.cargo\registry\src` in the exe. `-C link-arg=/DEBUG:NONE` keeps a PDB path out of the binary.

`$root` is the `windows` folder. A manual Windows build is also in `.github/workflows/build-windows.yml`. It runs only when someone starts it with `workflow_dispatch`, and it sets the same kind of remap from the runner's own profile.

## License

[MIT](LICENSE). Copyright (c) 2026 Orion Anchor.

## Contact

<p align="center">
  <a href="https://x.com/OrionAnchor"><img src="docs/follow-on-x.png" alt="Follow @OrionAnchor on X" width="600"></a>
</p>

Bugs and requests: [github.com/OrionAnchor/redamp/issues](https://github.com/OrionAnchor/redamp/issues)

RedAmp is an independent project and is not affiliated with, endorsed by, or sponsored by YouTube or Google. YouTube, YouTube Music, YouTube Premium and Google AI Ultra are trademarks of Google LLC.
