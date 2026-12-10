// RedAmp — real-time sound shaping in WebAudio.
// 6-band musical EQ + 10-band graphic EQ + sub-bass crossover (60/80/100Hz)
// + mid/side width + stereo balance + feedforward reverb + custom presets.
// During ads, adBypass routes the dry path. Volume and mute stay on the
// user's own setting. EQ and playback rate are not changed.
(function () {
  if (location.hostname !== 'music.youtube.com') return;

  const REDAMP = (window.__REDAMP__ = window.__REDAMP__ || {});

  // Disable YouTube's built-in "Stable Volume" (DRC) preference before player initializes
  try {
    localStorage.setItem('yt-player-drc', JSON.stringify({ data: 'false', expiration: Date.now() + 31536000000, creation: Date.now() }));
  } catch (_) {}

  const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
  const EQ_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];
  const ZERO_EQ = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

  const PRESETS = {
    studio:  { label: 'Studio',  aiEnabled: true, aiIntensity: 'high', subBass: 0.42, bassFreq: 80,  spatialWidth: 0.45, reverb: 0.16, balance: 0, eq: [0, 0.5, 0, -0.5, 0, 0, 0.5, 1.0, 1.0, 0.5] },
    bass:    { label: 'Bass',    aiEnabled: true, aiIntensity: 'high', subBass: 0.80, bassFreq: 60,  spatialWidth: 0.50, reverb: 0.14, balance: 0, eq: [3.5, 3.0, 1.5, -1.0, 0, 0, 0.5, 1.0, 1.0, 0.5] },
    concert: { label: 'Concert', aiEnabled: true, aiIntensity: 'high', subBass: 0.46, bassFreq: 80,  spatialWidth: 0.78, reverb: 0.54, balance: 0, eq: [1.5, 1.0, 0, -0.5, 0.5, 1.0, 1.5, 2.0, 2.5, 2.0] },
    vocal:   { label: 'Vocal',   aiEnabled: true, aiIntensity: 'high', subBass: 0.22, bassFreq: 100, spatialWidth: 0.34, reverb: 0.20, balance: 0, eq: [-1.5, -0.5, 0, 0.5, 1.5, 2.5, 3.0, 2.0, 1.0, 0.5] },
  };

  const STORAGE_KEY = 'redamp_dsp_prefs_v9';
  const CUSTOM_PRESETS_KEY = 'redamp_custom_presets_v1';

  let saved = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
  } catch (_) {}

  let customPresets = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(CUSTOM_PRESETS_KEY) || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      let n = 0;
      for (const [key, cfg] of Object.entries(parsed)) {
        if (n >= 40) break;
        if (typeof key !== 'string' || key.length === 0 || key.length > 48) continue;
        const clean = sanitizePreset(cfg);
        if (!clean) continue;
        customPresets[key] = clean;
        n += 1;
      }
    }
  } catch (_) {}

  function normalizeEq(arr) {
    if (!Array.isArray(arr) || arr.length !== 10) return ZERO_EQ.slice();
    return arr.map((v) => {
      const n = Number(v);
      if (!Number.isFinite(n)) return 0;
      return Math.max(-8, Math.min(8, n));
    });
  }

  function clampUnit(v, fallback) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
    if (v < 0) return 0;
    if (v > 1) return 1;
    return v;
  }

  function clampBalance(v, fallback) {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
    if (v < -1) return -1;
    if (v > 1) return 1;
    return v;
  }

  function sanitizePreset(cfg) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return null;
    return {
      label: typeof cfg.label === 'string' ? cfg.label.slice(0, 20) : 'Preset',
      aiEnabled: typeof cfg.aiEnabled === 'boolean' ? cfg.aiEnabled : true,
      aiIntensity: cfg.aiIntensity === 'low' ? 'low' : 'high',
      subBass: clampUnit(cfg.subBass, 0.42),
      bassFreq: [60, 80, 100].includes(cfg.bassFreq) ? cfg.bassFreq : 80,
      spatialWidth: clampUnit(cfg.spatialWidth, 0.45),
      reverb: clampUnit(cfg.reverb, 0.16),
      balance: clampBalance(cfg.balance, 0),
      eq: normalizeEq(cfg.eq),
    };
  }

  const state = {
    powerEnabled: typeof saved.powerEnabled === 'boolean' ? saved.powerEnabled : true,
    aiEnabled: typeof saved.aiEnabled === 'boolean' ? saved.aiEnabled : true,
    aiIntensity: saved.aiIntensity === 'low' ? 'low' : 'high',
    subBass: clampUnit(saved.subBass, 0.42),
    bassFreq: [60, 80, 100].includes(saved.bassFreq) ? saved.bassFreq : 80,
    spatialWidth: clampUnit(saved.spatialWidth, 0.45),
    reverb: clampUnit(saved.reverb, 0.16),
    balance: clampBalance(saved.balance, 0),
    eq: normalizeEq(saved.eq),
    preset: (typeof saved.preset === 'string' && saved.preset.length > 0 && saved.preset.length <= 48) ? saved.preset : 'studio',
    volume: clampUnit(saved.volume, 0.85),
    muted: saved.muted === true,
    sinkId: (typeof saved.sinkId === 'string' && saved.sinkId.length <= 300) ? saved.sinkId : '',
    bypass: false,
    adBypass: false,
  };

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        powerEnabled: state.powerEnabled,
        aiEnabled: state.aiEnabled,
        aiIntensity: state.aiIntensity,
        subBass: state.subBass,
        bassFreq: state.bassFreq,
        spatialWidth: state.spatialWidth,
        reverb: state.reverb,
        balance: state.balance,
        eq: state.eq,
        preset: state.preset,
        volume: state.volume,
        muted: state.muted,
        sinkId: state.sinkId,
      }));
    } catch (_) {}
    try { window.__redampPersistSettings && window.__redampPersistSettings(); } catch (_) {}
  }

  function saveCustomPresets() {
    try { localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(customPresets)); } catch (_) {}
    try { window.__redampPersistSettings && window.__redampPersistSettings(); } catch (_) {}
  }

  function saveCurrentAsPreset(name) {
    const clean = (name || '').trim().slice(0, 20);
    if (!clean) return null;
    const key = 'user_' + clean.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    customPresets[key] = {
      label: clean,
      aiEnabled: state.aiEnabled,
      aiIntensity: state.aiIntensity,
      subBass: state.subBass,
      bassFreq: state.bassFreq,
      spatialWidth: state.spatialWidth,
      reverb: state.reverb,
      balance: state.balance,
      eq: state.eq.slice(),
    };
    state.preset = key;
    saveCustomPresets();
    saveState();
    return key;
  }

  function deleteCustomPreset(key) {
    if (!customPresets[key]) return;
    delete customPresets[key];
    if (state.preset === key) state.preset = 'custom';
    saveCustomPresets();
    saveState();
  }

  function applyPreset(key) {
    const cfg = PRESETS[key] || customPresets[key];
    if (!cfg) return false;
    state.preset = key;
    state.aiEnabled = cfg.aiEnabled;
    state.aiIntensity = cfg.aiIntensity === 'low' ? 'low' : 'high';
    state.subBass = cfg.subBass;
    state.bassFreq = [60, 80, 100].includes(cfg.bassFreq) ? cfg.bassFreq : 80;
    state.spatialWidth = cfg.spatialWidth;
    state.reverb = cfg.reverb;
    state.balance = typeof cfg.balance === 'number' ? cfg.balance : 0;
    state.eq = normalizeEq(cfg.eq);
    state.powerEnabled = true;
    applyAudioParams();
    saveState();
    return true;
  }

  const hookedMedia = new WeakSet();
  const sourceByElement = new WeakMap();
  const audioNodes = {}; // Strong references prevent V8 GC from ever dropping active WebAudio nodes
  let activeVideo = null;
  let ctx = null;
  let dryGain = null, wetGain = null, wetTrimGain = null, masterVolGain = null, pannerNode = null;
  let rumbleHpf = null, mudCut = null, bassShelf = null, bassPunch = null, presencePeak = null, airShelf = null;
  let eqFilters = [];
  let directL = null, directR = null, sideGainL = null, sideGainR = null;
  let revIn = null, reverbWetGain = null;
  let analyser = null;
  let idleSuspendTimer = null;
  let lastDrcCheckedVideoId = '';
  let onStateChangeCallback = null;

  // Odd-length (4097) ZERO-DC-OFFSET soft-clipper used ONLY on the wet DSP bus
  function makeWetSafetyCurve() {
    const n = 4097;
    const curve = new Float32Array(n);
    const knee = 0.72;
    const ceiling = 0.88;
    const range = ceiling - knee;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / (n - 1) - 1;
      const ax = Math.abs(x);
      if (ax <= knee) {
        curve[i] = x;
      } else {
        const excess = (ax - knee) / range;
        curve[i] = Math.sign(x) * Math.min(ceiling, knee + range * Math.tanh(excess));
      }
    }
    curve[(n - 1) / 2] = 0.0;
    return curve;
  }

  function ensureAudioGraph() {
    if (ctx) return true;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      ctx = new AudioCtx({ latencyHint: 'playback' });
      ctx.addEventListener('statechange', () => {
        const el = activeVideo;
        if (ctx.state === 'suspended' && el && el.isConnected && !el.paused && !el.ended) {
          resumeAudio();
          return;
        }
        if (ctx.state === 'running' && onStateChangeCallback) onStateChangeCallback();
      });

      dryGain = ctx.createGain();
      wetGain = ctx.createGain();
      wetTrimGain = ctx.createGain();
      masterVolGain = ctx.createGain();
      const masterMix = ctx.createGain();
      pannerNode = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;

      // 1. Studio 6-Band Musical EQ (SIMD C++ Biquads)
      rumbleHpf = ctx.createBiquadFilter();
      rumbleHpf.type = 'highpass'; rumbleHpf.frequency.value = 28; rumbleHpf.Q.value = 0.707;

      bassShelf = ctx.createBiquadFilter();
      bassShelf.type = 'lowshelf'; bassShelf.frequency.value = state.bassFreq;

      bassPunch = ctx.createBiquadFilter();
      bassPunch.type = 'peaking'; bassPunch.frequency.value = 140; bassPunch.Q.value = 1.1;

      mudCut = ctx.createBiquadFilter();
      mudCut.type = 'peaking'; mudCut.frequency.value = 270; mudCut.Q.value = 1.05;

      presencePeak = ctx.createBiquadFilter();
      presencePeak.type = 'peaking'; presencePeak.frequency.value = 3500; presencePeak.Q.value = 1.0;

      airShelf = ctx.createBiquadFilter();
      airShelf.type = 'highshelf'; airShelf.frequency.value = 11500;

      // 1b. 10-Band Interactive Graphic EQ (SIMD C++ Peaking/Shelf Biquads)
      eqFilters = EQ_FREQS.map((freq, idx) => {
        const f = ctx.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.4;
        f.gain.value = state.eq[idx] || 0;
        return f;
      });

      // 2. Mid/Side Spatial Soundstage Matrix (with vocal-center gain makeup)
      const splitter = ctx.createChannelSplitter(2);
      const merger = ctx.createChannelMerger(2);
      directL = ctx.createGain(); directL.gain.value = 1.0;
      directR = ctx.createGain(); directR.gain.value = 1.0;
      sideGainL = ctx.createGain();
      sideGainR = ctx.createGain();

      // 3. Pure Feedforward 6-Tap Damped Stereo Acoustic Room Reverb (ZERO feedback loops!)
      revIn = ctx.createGain();
      const revPreHp = ctx.createBiquadFilter();
      revPreHp.type = 'highpass'; revPreHp.frequency.value = 220;
      const revDampLp = ctx.createBiquadFilter();
      revDampLp.type = 'lowpass'; revDampLp.frequency.value = 4800;

      const tapL1 = ctx.createDelay(0.15); tapL1.delayTime.value = 0.019;
      const tapL2 = ctx.createDelay(0.15); tapL2.delayTime.value = 0.041;
      const tapL3 = ctx.createDelay(0.15); tapL3.delayTime.value = 0.079;
      const tapR1 = ctx.createDelay(0.15); tapR1.delayTime.value = 0.029;
      const tapR2 = ctx.createDelay(0.15); tapR2.delayTime.value = 0.059;
      const tapR3 = ctx.createDelay(0.15); tapR3.delayTime.value = 0.097;

      const gL1 = ctx.createGain(); gL1.gain.value = 0.42;
      const gL2 = ctx.createGain(); gL2.gain.value = 0.28;
      const gL3 = ctx.createGain(); gL3.gain.value = 0.16;
      const gR1 = ctx.createGain(); gR1.gain.value = 0.38;
      const gR2 = ctx.createGain(); gR2.gain.value = 0.25;
      const gR3 = ctx.createGain(); gR3.gain.value = 0.14;

      const revMerger = ctx.createChannelMerger(2);
      reverbWetGain = ctx.createGain();

      // 4. Wet-Only Zero-DC Soft-Clipper (DSP OFF dry path stays 100% pure linear!)
      const wetClipper = ctx.createWaveShaper();
      wetClipper.oversample = 'none';
      wetClipper.curve = makeWetSafetyCurve();

      analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;

      // Wire Musical EQ -> 10-Band Graphic EQ -> Spatial Matrix
      rumbleHpf.connect(bassShelf);
      bassShelf.connect(bassPunch);
      bassPunch.connect(mudCut);
      mudCut.connect(presencePeak);
      presencePeak.connect(airShelf);

      let prev = airShelf;
      for (const eqNode of eqFilters) {
        prev.connect(eqNode);
        prev = eqNode;
      }

      prev.connect(splitter);
      splitter.connect(directL, 0);
      splitter.connect(directR, 1);
      splitter.connect(sideGainR, 0);
      splitter.connect(sideGainL, 1);
      directL.connect(merger, 0, 0);
      sideGainL.connect(merger, 0, 0);
      directR.connect(merger, 0, 1);
      sideGainR.connect(merger, 0, 1);

      // Wire Wet Bus + Feedforward Reverb -> Wet-Only Soft-Clipper -> Wet Gain
      merger.connect(wetTrimGain);
      merger.connect(revIn);
      revIn.connect(revPreHp);
      revPreHp.connect(revDampLp);
      revDampLp.connect(tapL1); tapL1.connect(gL1); gL1.connect(revMerger, 0, 0);
      revDampLp.connect(tapL2); tapL2.connect(gL2); gL2.connect(revMerger, 0, 0);
      revDampLp.connect(tapL3); tapL3.connect(gL3); gL3.connect(revMerger, 0, 0);
      revDampLp.connect(tapR1); tapR1.connect(gR1); gR1.connect(revMerger, 0, 1);
      revDampLp.connect(tapR2); tapR2.connect(gR2); gR2.connect(revMerger, 0, 1);
      revDampLp.connect(tapR3); tapR3.connect(gR3); gR3.connect(revMerger, 0, 1);
      revMerger.connect(reverbWetGain);
      reverbWetGain.connect(wetTrimGain);

      wetTrimGain.connect(wetClipper);
      wetClipper.connect(wetGain);

      // Dry path is 100% pure linear; Stereo Balance applied cleanly on master bus
      dryGain.connect(masterMix);
      wetGain.connect(masterMix);
      if (pannerNode) {
        masterMix.connect(pannerNode);
        pannerNode.connect(masterVolGain);
      } else {
        masterMix.connect(masterVolGain);
      }
      masterVolGain.connect(analyser);
      analyser.connect(ctx.destination);

      Object.assign(audioNodes, {
        ctx, dryGain, wetGain, wetTrimGain, masterVolGain, masterMix, pannerNode,
        rumbleHpf, bassShelf, bassPunch, mudCut, presencePeak, airShelf, eqFilters,
        splitter, merger, directL, directR, sideGainL, sideGainR,
        revIn, revPreHp, revDampLp,
        tapL1, tapL2, tapL3, tapR1, tapR2, tapR3,
        gL1, gL2, gL3, gR1, gR2, gR3,
        revMerger, reverbWetGain, wetClipper, analyser,
      });

      if (!activeVideo || activeVideo.paused) {
        ctx.suspend().catch(() => {});
      }

      applyAudioParams();
      if (state.sinkId && typeof ctx.setSinkId === 'function') {
        ctx.setSinkId(state.sinkId).catch(() => {});
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function applyAudioParams() {
    if (!ctx || !dryGain || !wetGain) return;
    const now = ctx.currentTime;
    const adBypass = Boolean(state.adBypass);
    const rawBypass = !state.powerEnabled || state.bypass || adBypass;
    const tau = 0.012;

    dryGain.gain.setTargetAtTime(rawBypass ? 1.0 : 0.0, now, tau);
    wetGain.gain.setTargetAtTime(rawBypass ? 0.0 : 1.0, now, tau);

    if (masterVolGain) {
      // Ads stay dry (rawBypass above) and follow the user's volume and mute.
      const targetGain = state.muted ? 0.0 : Math.pow(state.volume, 1.45);
      masterVolGain.gain.setTargetAtTime(targetGain, now, tau);
    }

    if (pannerNode) {
      pannerNode.pan.setTargetAtTime(rawBypass ? 0.0 : state.balance, now, tau);
    }

    // Account for positive 10-band EQ peak boost in unity-matched headroom trim
    let maxEqPos = 0;
    for (let i = 0; i < eqFilters.length; i++) {
      const g = state.eq[i] || 0;
      eqFilters[i].gain.setTargetAtTime(g, now, 0.018);
      if (g > maxEqPos) maxEqPos = g;
    }

    if (wetTrimGain) {
      const boostLoad =
        (state.subBass * 0.24) +
        (state.aiEnabled ? (state.aiIntensity === 'high' ? 0.13 : 0.07) : 0) +
        (state.reverb * 0.14) +
        (maxEqPos * 0.025);
      const trim = Math.max(0.54, 0.94 - boostLoad);
      wetTrimGain.gain.setTargetAtTime(trim, now, 0.02);
    }

    if (bassShelf && bassPunch) {
      bassShelf.frequency.setTargetAtTime(state.bassFreq, now, 0.02);
      bassShelf.gain.setTargetAtTime(state.subBass * 5.8, now, 0.018);
      bassPunch.gain.setTargetAtTime(state.subBass * 2.4, now, 0.018);
    }

    const aiHigh = state.aiIntensity === 'high';
    if (mudCut && presencePeak && airShelf) {
      mudCut.gain.setTargetAtTime(state.aiEnabled ? (aiHigh ? -1.6 : -0.8) : 0.0, now, 0.02);
      presencePeak.gain.setTargetAtTime(state.aiEnabled ? (aiHigh ? 2.1 : 1.0) : 0.0, now, 0.018);
      airShelf.gain.setTargetAtTime(state.aiEnabled ? (aiHigh ? 4.4 : 2.2) : 0.0, now, 0.018);
    }

    if (directL && directR && sideGainL && sideGainR) {
      const directMakeup = 1.0 + state.spatialWidth * 0.16;
      const cross = -(state.spatialWidth * 0.34);
      directL.gain.setTargetAtTime(directMakeup, now, 0.018);
      directR.gain.setTargetAtTime(directMakeup, now, 0.018);
      sideGainL.gain.setTargetAtTime(cross, now, 0.018);
      sideGainR.gain.setTargetAtTime(cross, now, 0.018);
    }

    if (revIn && reverbWetGain) {
      const rev = rawBypass ? 0.0 : state.reverb;
      revIn.gain.setTargetAtTime(rev > 0.005 ? 1.0 : 0.0, now, 0.02);
      reverbWetGain.gain.setTargetAtTime(rev * 0.42, now, 0.02);
    }
  }

  function resumeAudio() {
    clearTimeout(idleSuspendTimer);
    idleSuspendTimer = null;
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function scheduleIdleSuspend() {
    clearTimeout(idleSuspendTimer);
    idleSuspendTimer = setTimeout(() => {
      if (ctx && ctx.state === 'running' && (!activeVideo || activeVideo.paused || activeVideo.ended)) {
        ctx.suspend().catch(() => {});
      }
    }, 1200);
  }

  function isDrcTrack(track) {
    if (!track || typeof track !== 'object') return false;
    if (track.isDrc === true || track.drc === true) return true;
    const fields = [track.id, track.displayName, track.name, track.xtags, track.audioTrackId];
    for (const f of fields) {
      if (typeof f === 'string' && /\bdrc\b|drc=1|-drc|stable/i.test(f)) return true;
    }
    return false;
  }

  let lockingVolume = false;
  function lockFullVideoVolume(el) {
    if (!el || lockingVolume) return;
    lockingVolume = true;
    try {
      const mp = document.getElementById('movie_player');
      if (!state.adBypass) {
        if (el.muted) el.muted = false;
        if (el.volume < 0.999) el.volume = 1.0;
        if (mp) {
          if (typeof mp.isMuted === 'function' && mp.isMuted()) mp.unMute?.();
          if (typeof mp.getVolume === 'function' && mp.getVolume() < 100) mp.setVolume?.(100);
        }
      }
      if (mp) {

        const vid = mp.getVideoData?.()?.video_id || '';
        if (vid && vid !== lastDrcCheckedVideoId) {
          lastDrcCheckedVideoId = vid;
          try { mp.setOption?.('drc', 'enabled', false); } catch (_) {}
          if (typeof mp.getAvailableAudioTracks === 'function' && typeof mp.getAudioTrack === 'function') {
            const cur = mp.getAudioTrack();
            if (isDrcTrack(cur)) {
              const tracks = mp.getAvailableAudioTracks() || [];
              const clean = tracks.find((t) => !isDrcTrack(t));
              if (clean && typeof mp.setAudioTrack === 'function') {
                mp.setAudioTrack(clean);
              }
            }
          }
        }
      }
    } catch (_) {}
    lockingVolume = false;
  }

  function pickLiveMedia() {
    const mp = document.getElementById('movie_player');
    const list = mp
      ? mp.querySelectorAll('video')
      : document.querySelectorAll('video.html5-main-video, video.video-stream, video');
    let fallback = null;
    const n = Math.min(list.length, 8);
    for (let i = 0; i < n; i++) {
      const v = list[i];
      if (!v || !v.isConnected) continue;
      if (!fallback) fallback = v;
      if (!v.paused && !v.ended) return v;
    }
    if (fallback) return fallback;
    if (mp) {
      const any = document.querySelector('video.html5-main-video, video.video-stream');
      if (any && any.isConnected) return any;
    }
    return document.querySelector('audio');
  }

  function connectMediaSource(el) {
    let src = sourceByElement.get(el);
    if (!src) {
      src = ctx.createMediaElementSource(el);
      sourceByElement.set(el, src);
    }
    // Same two taps as before: dry bus and the wet EQ input. The nodes after
    // dryGain / rumbleHpf are not rewired. The previous element is disconnected
    // so a replaced <video> cannot keep feeding a silent analyser.
    if (audioNodes.mediaSource !== src) {
      if (audioNodes.mediaSource) {
        try { audioNodes.mediaSource.disconnect(); } catch (_) {}
      }
      src.connect(dryGain);
      src.connect(rumbleHpf);
      audioNodes.mediaSource = src;
    }
    return src;
  }

  function hookMediaElement(el) {
    if (!el) return;
    activeVideo = el;
    lockFullVideoVolume(el);
    if (!ensureAudioGraph()) return;
    const already = hookedMedia.has(el);
    try {
      const known = sourceByElement.get(el);
      if (already && known && audioNodes.mediaSource === known) {
        if (!el.paused && !el.ended) resumeAudio();
        else scheduleIdleSuspend();
        return;
      }
      connectMediaSource(el);
      if (!already) {
        hookedMedia.add(el);
        const onPlay = () => {
          lockFullVideoVolume(el);
          resumeAudio();
          if (onStateChangeCallback) onStateChangeCallback();
        };
        const onPause = () => {
          scheduleIdleSuspend();
          if (onStateChangeCallback) onStateChangeCallback();
        };
        el.addEventListener('volumechange', () => lockFullVideoVolume(el));
        el.addEventListener('play', onPlay);
        el.addEventListener('playing', onPlay);
        el.addEventListener('pause', onPause);
        el.addEventListener('ended', onPause);
        el.addEventListener('loadedmetadata', () => {
          lockFullVideoVolume(el);
          if (!el.paused) resumeAudio();
          if (onStateChangeCallback) onStateChangeCallback();
        });
        el.addEventListener('loadeddata', () => {
          if (!el.paused) resumeAudio();
          if (onStateChangeCallback) onStateChangeCallback();
        });
        el.addEventListener('emptied', () => {
          if (onStateChangeCallback) onStateChangeCallback();
        });
        el.addEventListener('timeupdate', () => { if (onStateChangeCallback) onStateChangeCallback(); });
      }
      applyAudioParams();
      if (el.paused) scheduleIdleSuspend(); else resumeAudio();
    } catch (_) {}
  }

  function ensureLiveInput() {
    const el = pickLiveMedia();
    if (!el) return false;
    hookMediaElement(el);
    return activeVideo === el;
  }

  function mediaFromEvent(e) {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    for (let i = 0; i < path.length; i++) {
      const node = path[i];
      if (node && (node.tagName === 'VIDEO' || node.tagName === 'AUDIO')) return node;
    }
    return null;
  }

  function onGraphMediaEvent(e) {
    const el = mediaFromEvent(e);
    if (!el) return;
    if (el !== activeVideo || !hookedMedia.has(el)) ensureLiveInput();
    else if (!el.paused && !el.ended && ctx && ctx.state === 'suspended') resumeAudio();
  }

  document.addEventListener('play', onGraphMediaEvent, true);
  document.addEventListener('playing', onGraphMediaEvent, true);
  document.addEventListener('loadeddata', onGraphMediaEvent, true);
  document.addEventListener('emptied', onGraphMediaEvent, true);

  try {
    if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        const el = activeVideo;
        if (el && !el.paused && !el.ended && ctx && ctx.state === 'suspended') resumeAudio();
        if (onStateChangeCallback) onStateChangeCallback();
      });
    }
  } catch (_) {}

  function scanForMedia() {
    ensureLiveInput();
    return activeVideo;
  }

  function setAdBypass(on) {
    const next = Boolean(on);
    if (state.adBypass === next) return;
    state.adBypass = next;
    applyAudioParams();
    if (onStateChangeCallback) onStateChangeCallback();
    ensureLiveInput();
  }

  async function setAudioOutput(deviceId) {
    state.sinkId = typeof deviceId === 'string' ? deviceId : '';
    saveState();
    try {
      if (ctx && typeof ctx.setSinkId === 'function') {
        await ctx.setSinkId(state.sinkId);
        return true;
      }
    } catch (_) {}
    return false;
  }

  async function listAudioOutputs() {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return [];
      const devs = await navigator.mediaDevices.enumerateDevices();
      return devs
        .filter((d) => d.kind === 'audiooutput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || (d.deviceId === 'default' || d.deviceId === '' ? 'System Default Output' : `Audio Output ${i + 1}`),
        }));
    } catch (_) {
      return [];
    }
  }

  REDAMP.dsp = {
    PRESETS,
    EQ_FREQS,
    EQ_LABELS,
    state,
    getCustomPresets: () => customPresets,
    saveCurrentAsPreset,
    deleteCustomPreset,
    applyPreset,
    saveState,
    applyAudioParams,
    setAdBypass,
    resumeAudio,
    scanForMedia,
    ensureLiveInput,
    isContextRunning: () => Boolean(ctx && ctx.state === 'running'),
    setAudioOutput,
    listAudioOutputs,
    lockFullVideoVolume: () => lockFullVideoVolume(activeVideo),
    getActiveVideo: () => activeVideo,
    getAnalyser: () => analyser,
    setOnStateChange: (fn) => { onStateChangeCallback = fn; },
  };
})();
