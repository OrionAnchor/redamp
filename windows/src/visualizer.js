// RedAmp 1.0.0 visualizer. Fourteen audio-reactive modes.
// Zero per-frame array allocations; pure 2D Canvas 3D projections, Curl-Noise Flow & MilkDrop Feedback!
(function () {
  if (location.hostname !== 'music.youtube.com') return;

  const REDAMP = (window.__REDAMP__ = window.__REDAMP__ || {});

  const MODES = [
    { id: 'milkdrop', name: 'MilkDrop Flux',   desc: 'Infinite Psychedelic Zoom Feedback' },
    { id: 'warp',     name: 'Crimson Warp',    desc: '3D Hyperspace Wormhole Tunnel' },
    { id: 'torus',    name: 'Torus Knot 3D',   desc: '3D (3,5) Parametric Ribbon Sculpture' },
    { id: 'nebula',   name: 'Nebula Flow',     desc: '500-Particle Cosmic Flow Field' },
    { id: 'tesla',    name: 'Tesla Storm',     desc: 'Fractal branching audio lightning' },
    { id: 'plasma',   name: 'Liquid Mandala',  desc: '10-Fold Kaleidoscopic Ribbons' },
    { id: 'skyline',  name: 'Neon Skyline',    desc: '3D Cyber-City Frequency Towers' },
    { id: 'terrain',  name: 'Cyber Terrain',   desc: '3D Synthwave Wireframe Mountains' },
    { id: 'spiro',    name: 'Hyper Spiro',     desc: 'Sacred Spirograph Feedback Bloom' },
    { id: 'orbit',    name: 'Quantum Orbit',   desc: '3D Particle Sphere & Filaments' },
    { id: 'eclipse',  name: 'Solar Eclipse',   desc: 'Radial Audio Black Hole Corona' },
    { id: 'helix',    name: 'Vortex DNA',      desc: '3D Double-Helix Energy Spiral' },
    { id: 'prism',    name: 'Prism Hypercube', desc: 'Nested 3D Sacred Geometry' },
    { id: 'acid',     name: 'Oscillo Acid',    desc: 'CRT Lissajous Laser Show' },
  ];

  const PALETTES = {
    ruby:  { label: 'Ruby',        baseHue: 348, spread: 28,  sat: 96, light: 56 },
    acid:  { label: 'Cyber',       baseHue: 185, spread: 135, sat: 98, light: 58 },
    solar: { label: 'Solar',       baseHue: 12,  spread: 46,  sat: 98, light: 56 },
    toxic: { label: 'Toxic',       baseHue: 132, spread: 68,  sat: 96, light: 54 },
    uv:    { label: 'Ultraviolet', baseHue: 266, spread: 74,  sat: 96, light: 60 },
    prism: { label: 'Prism',       baseHue: 0,   spread: 360, sat: 95, light: 58, cycle: true },
  };

  // ── Pre-Allocated Zero-GC Particle & Geometry Pools ─────────────────────
  const STAR_COUNT = 220;
  const starX = new Float32Array(STAR_COUNT);
  const starY = new Float32Array(STAR_COUNT);
  const starZ = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    starX[i] = (Math.random() - 0.5) * 2.4;
    starY[i] = (Math.random() - 0.5) * 2.4;
    starZ[i] = Math.random();
  }

  // Fibonacci 3D Sphere points for Quantum Orbit
  const ORB_COUNT = 240;
  const orbX = new Float32Array(ORB_COUNT);
  const orbY = new Float32Array(ORB_COUNT);
  const orbZ = new Float32Array(ORB_COUNT);
  const orbPx = new Float32Array(ORB_COUNT);
  const orbPy = new Float32Array(ORB_COUNT);
  const orbPz = new Float32Array(ORB_COUNT);
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < ORB_COUNT; i++) {
    const y = 1 - (i / (ORB_COUNT - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const th = GOLDEN_ANGLE * i;
    orbX[i] = Math.cos(th) * r;
    orbY[i] = y;
    orbZ[i] = Math.sin(th) * r;
  }

  // 500-Particle Curl-Field Pool for Nebula Flow
  const FLOW_COUNT = 500;
  const flowX = new Float32Array(FLOW_COUNT);
  const flowY = new Float32Array(FLOW_COUNT);
  const flowLife = new Float32Array(FLOW_COUNT);
  const flowHue = new Float32Array(FLOW_COUNT);
  for (let i = 0; i < FLOW_COUNT; i++) {
    flowX[i] = Math.random();
    flowY[i] = Math.random();
    flowLife[i] = Math.random();
    flowHue[i] = i / FLOW_COUNT;
  }

  // 3D Terrain history buffer (22 depth rows x 32 frequency cols)
  const TERRAIN_ROWS = 22;
  const TERRAIN_COLS = 32;
  const terrainGrid = new Float32Array(TERRAIN_ROWS * TERRAIN_COLS);
  let terrainHead = 0;
  let terrainTick = 0;

  // 3D Torus Knot preallocated projection buffer (180 segments)
  const KNOT_SEGS = 180;
  const knotPx = new Float32Array(KNOT_SEGS + 1);
  const knotPy = new Float32Array(KNOT_SEGS + 1);
  const knotPz = new Float32Array(KNOT_SEGS + 1);

  // Skyline peak-hold caps
  const skyPeaks = new Float32Array(32);

  // 3D Cube / Octahedron vertices for Prism mode
  const CUBE_VERTS = [
    [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
    [-1,-1, 1],[1,-1, 1],[1,1, 1],[-1,1, 1],
  ];
  const CUBE_EDGES = [
    [0,1],[1,2],[2,3],[3,0],
    [4,5],[5,6],[6,7],[7,4],
    [0,4],[1,5],[2,6],[3,7],
  ];
  const OCTA_VERTS = [
    [0,-1.45,0],[1.15,0,0],[0,0,1.15],[-1.15,0,0],[0,0,-1.15],[0,1.45,0],
  ];
  const OCTA_EDGES = [
    [0,1],[0,2],[0,3],[0,4],[5,1],[5,2],[5,3],[5,4],[1,2],[2,3],[3,4],[4,1],
  ];
  const projX = new Float32Array(16);
  const projY = new Float32Array(16);

  // Reusable Offscreen Feedback Buffer (Powers MilkDrop Flux & Hyper Spiro!)
  let fbCanvas = null;
  let fbCtx = null;

  function ensureFeedbackBuffer(w, h) {
    const bw = Math.max(2, Math.floor(w * 0.75));
    const bh = Math.max(2, Math.floor(h * 0.75));
    if (!fbCanvas) {
      fbCanvas = document.createElement('canvas');
      fbCtx = fbCanvas.getContext('2d', { alpha: false });
    }
    if (fbCanvas.width !== bw || fbCanvas.height !== bh) {
      fbCanvas.width = bw;
      fbCanvas.height = bh;
      fbCtx.fillStyle = '#020204';
      fbCtx.fillRect(0, 0, bw, bh);
    }
    return { fbCanvas, fbCtx, bw, bh };
  }

  // Smooth audio energy trackers
  let phase = 0;
  let smoothBass = 0;
  let smoothMid = 0;
  let smoothHigh = 0;
  let beatPulse = 0;
  let hueShift = 0;

  function colorHsl(pal, tNorm, alpha, lightBoost = 0) {
    const base = pal.cycle ? (hueShift % 360) : pal.baseHue;
    const h = (base + tNorm * pal.spread + 360) % 360;
    const l = Math.min(94, pal.light + lightBoost);
    return `hsla(${h.toFixed(0)}, ${pal.sat}%, ${l.toFixed(0)}%, ${alpha.toFixed(3)})`;
  }

  function updateAudioEnergy(bands, playing, dt) {
    let b = 0, m = 0, hi = 0;
    if (playing) {
      for (let i = 0; i < 6; i++) b += bands[i];
      for (let i = 6; i < 18; i++) m += bands[i];
      for (let i = 18; i < 32; i++) hi += bands[i];
      b /= 6; m /= 12; hi /= 14;
    } else {
      b = 0.08; m = 0.06; hi = 0.05;
    }
    const deltaBass = Math.max(0, b - smoothBass);
    smoothBass = smoothBass * 0.78 + b * 0.22;
    smoothMid = smoothMid * 0.80 + m * 0.20;
    smoothHigh = smoothHigh * 0.80 + hi * 0.20;
    beatPulse = Math.max(beatPulse * 0.86, Math.min(1, deltaBass * 4.5 + smoothBass * 0.45));
    const speed = playing ? (0.85 + smoothBass * 2.2) : 0.22;
    phase += dt * speed;
    hueShift += dt * (playing ? (28 + smoothHigh * 65) : 7);
  }

  // ── 1. MilkDrop Flux (True Offscreen Feedback-Buffer Zoom/Rotate Warp!) ──
  function drawMilkDrop(srcCanvas, c, w, h, bands, wave, pal, playing) {
    const { fbCanvas: fb, fbCtx: fc, bw, bh } = ensureFeedbackBuffer(w, h);

    // Copy current frame into offscreen feedback buffer
    fc.drawImage(srcCanvas, 0, 0, bw, bh);

    // Clear main canvas gently & re-stamp feedback zoomed & subtly rotated!
    c.fillStyle = '#020204';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const zoom = playing ? (1.022 + smoothBass * 0.032 + beatPulse * 0.015) : 1.006;
    const rot = Math.sin(phase * 0.42) * (playing ? (0.014 + smoothMid * 0.018) : 0.004);

    c.save();
    c.translate(cx, cy);
    c.rotate(rot);
    c.scale(zoom, zoom);
    c.globalAlpha = playing ? 0.91 : 0.86;
    c.drawImage(fb, -cx, -cy, w, h);
    c.restore();

    // Paint fresh glowing audio-reactive core ribbons into the feedback tunnel!
    c.save();
    c.translate(cx, cy);
    c.globalCompositeOperation = 'lighter';

    const baseR = Math.min(w, h) * (0.14 + smoothBass * 0.09);
    const lobes = 5;

    // Outer distorted audio wave ring
    c.beginPath();
    for (let i = 0; i <= 64; i++) {
      const f = i / 64;
      const a = f * Math.PI * 2 + phase * 0.65;
      const b = bands[Math.floor((i % 32))];
      const wv = wave[i % 64];
      const mod = Math.sin(a * lobes - phase * 2.1) * (16 + b * 48) + wv * 54;
      const r = baseR + mod;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
    c.strokeStyle = colorHsl(pal, (phase * 0.12) % 1, 0.35, 18);
    c.lineWidth = 6.0;
    c.stroke();
    c.strokeStyle = colorHsl(pal, (phase * 0.12 + 0.12) % 1, 0.95, 36);
    c.lineWidth = 2.0;
    c.stroke();

    // Inner counter-spinning harmonic plasma star
    c.beginPath();
    for (let i = 0; i <= 48; i++) {
      const a = (i / 48) * Math.PI * 2 - phase * 1.1;
      const b = bands[(i * 2) % 32];
      const r = baseR * 0.52 + Math.cos(a * 3 + phase * 2.5) * (12 + b * 36);
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
    c.strokeStyle = colorHsl(pal, (phase * 0.18 + 0.5) % 1, 0.85, 28);
    c.lineWidth = 1.8;
    c.stroke();

    // Bass transient sparks radiating outward
    if (beatPulse > 0.35) {
      for (let s = 0; s < 12; s++) {
        const a = (s / 12) * Math.PI * 2 + phase * 1.3;
        const r = baseR * (0.8 + beatPulse * 0.95);
        c.fillStyle = colorHsl(pal, s / 12, 0.85, 38);
        c.beginPath();
        c.arc(Math.cos(a) * r, Math.sin(a) * r, 2.2 + beatPulse * 3.0, 0, Math.PI * 2);
        c.fill();
      }
    }
    c.restore();
  }

  // ── 2. Crimson Warp (3D Hyperspace Tunnel + Starfield) ──────────────────
  function drawWarp(c, w, h, bands, pal, playing) {
    c.fillStyle = 'rgba(2, 2, 4, 0.22)';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const maxR = Math.hypot(cx, cy);
    const warpSpeed = playing ? (0.012 + smoothBass * 0.048) : 0.003;

    c.lineCap = 'round';
    for (let i = 0; i < STAR_COUNT; i++) {
      const prevZ = starZ[i];
      let z = prevZ - warpSpeed;
      if (z <= 0.02) {
        starX[i] = (Math.random() - 0.5) * 2.4;
        starY[i] = (Math.random() - 0.5) * 2.4;
        z = 1.0;
        starZ[i] = z;
        continue;
      }
      starZ[i] = z;
      const sx = cx + (starX[i] / z) * cx * 0.65;
      const sy = cy + (starY[i] / z) * cy * 0.65;
      const px = cx + (starX[i] / prevZ) * cx * 0.65;
      const py = cy + (starY[i] / prevZ) * cy * 0.65;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;

      const depth = 1 - z;
      c.strokeStyle = colorHsl(pal, (i % 32) / 32, 0.15 + depth * 0.8, depth * 28);
      c.lineWidth = 0.8 + depth * 2.6;
      c.beginPath();
      c.moveTo(px, py);
      c.lineTo(sx, sy);
      c.stroke();
    }

    const RINGS = 14;
    for (let r = 0; r < RINGS; r++) {
      const zNorm = ((r / RINGS) + (phase * 0.28)) % 1;
      const depth = zNorm * zNorm;
      const baseRadius = 18 + depth * maxR * 1.12;
      const bandVal = bands[(r * 2) % 32];
      const wobble = (0.04 + bandVal * 0.16) * baseRadius;
      const twist = phase * 0.55 + r * 0.35;
      const sides = 24;

      c.beginPath();
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2 + twist;
        const mod = Math.sin(a * 3 + phase * 2.2) * wobble * 0.45 + Math.cos(a * 6 - phase * 1.6) * wobble * 0.35;
        const rad = baseRadius + mod;
        const x = cx + Math.cos(a) * rad;
        const y = cy + Math.sin(a) * rad;
        if (s === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      c.strokeStyle = colorHsl(pal, zNorm, 0.08 + depth * 0.68, bandVal * 26);
      c.lineWidth = 1.0 + depth * 3.4;
      c.stroke();
    }
  }

  // ── 3. Torus Knot 3D (Parametric p=3, q=5 Sculptural Audio Ribbon) ──────
  function drawTorusKnot(c, w, h, bands, pal) {
    c.fillStyle = 'rgba(2, 2, 5, 0.18)';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = Math.min(w, h) * (0.145 + smoothBass * 0.032);

    const rotY = phase * 0.55;
    const rotX = phase * 0.37;
    const rotZ = Math.sin(phase * 0.25) * 0.45;
    const cyr = Math.cos(rotY), syr = Math.sin(rotY);
    const cxr = Math.cos(rotX), sxr = Math.sin(rotX);
    const czr = Math.cos(rotZ), szr = Math.sin(rotZ);

    const P = 3, Q = 5;
    for (let i = 0; i <= KNOT_SEGS; i++) {
      const f = i / KNOT_SEGS;
      const t = f * Math.PI * 2;
      const b = bands[Math.floor(f * 31)];
      const rTube = 2.05 + Math.cos(Q * t + phase * 0.6) * (0.78 + b * 0.42);
      let x = rTube * Math.cos(P * t);
      let y = rTube * Math.sin(P * t);
      let z = -Math.sin(Q * t + phase * 0.6) * (0.95 + smoothMid * 0.55);

      // 3-Axis Rotation
      const x1 = x * cyr - z * syr, z1 = x * syr + z * cyr;
      const y2 = y * cxr - z1 * sxr, z2 = y * sxr + z1 * cxr;
      const x3 = x1 * czr - y2 * szr, y3 = x1 * szr + y2 * czr;

      const persp = 6.2 / (6.2 - z2);
      knotPx[i] = cx + x3 * scale * persp;
      knotPy[i] = cy + y3 * scale * persp;
      knotPz[i] = persp;
    }

    c.save();
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';

    for (let i = 0; i < KNOT_SEGS; i++) {
      const f = i / KNOT_SEGS;
      const b = bands[Math.floor(f * 31)];
      const depth = Math.max(0.25, Math.min(1.6, knotPz[i]));
      const lw = (1.8 + b * 7.5) * depth;

      // Soft neon bloom segment
      c.strokeStyle = colorHsl(pal, (f + phase * 0.08) % 1, 0.22 + b * 0.35, 8);
      c.lineWidth = lw * 2.1;
      c.beginPath();
      c.moveTo(knotPx[i], knotPy[i]);
      c.lineTo(knotPx[i + 1], knotPy[i + 1]);
      c.stroke();

      // White-hot glowing core segment
      c.strokeStyle = colorHsl(pal, (f + phase * 0.08) % 1, 0.65 + b * 0.35, 22 + b * 24);
      c.lineWidth = Math.max(1.2, lw * 0.55);
      c.beginPath();
      c.moveTo(knotPx[i], knotPy[i]);
      c.lineTo(knotPx[i + 1], knotPy[i + 1]);
      c.stroke();
    }
    c.restore();
  }

  // ── 4. Nebula Flow (500-Particle Audio Curl-Noise Cosmic Field) ─────────
  function drawNebula(c, w, h, bands, pal, playing) {
    c.fillStyle = 'rgba(2, 2, 5, 0.11)';
    c.fillRect(0, 0, w, h);

    const speed = playing ? (0.0022 + smoothBass * 0.0078 + beatPulse * 0.003) : 0.0008;
    const freq = 3.2 + smoothMid * 2.8;

    c.save();
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';

    for (let i = 0; i < FLOW_COUNT; i++) {
      const px = flowX[i];
      const py = flowY[i];
      const b = bands[i & 31];

      // Smooth curl-like trigonometric vector field
      const ang =
        Math.sin(px * freq * Math.PI + phase * 0.65) * Math.PI +
        Math.cos(py * freq * Math.PI - phase * 0.52) * Math.PI +
        Math.sin((px + py) * 4.5 + phase * 0.3) * 1.4;

      const step = speed * (0.65 + b * 1.35);
      const nx = px + Math.cos(ang) * step;
      const ny = py + Math.sin(ang) * step;

      flowLife[i] -= 0.0045;
      if (nx < 0 || nx > 1 || ny < 0 || ny > 1 || flowLife[i] <= 0) {
        flowX[i] = Math.random();
        flowY[i] = Math.random();
        flowLife[i] = 0.5 + Math.random() * 0.5;
        continue;
      }

      flowX[i] = nx;
      flowY[i] = ny;

      const alpha = Math.min(0.88, flowLife[i] * (0.35 + b * 0.75));
      c.strokeStyle = colorHsl(pal, (flowHue[i] + b * 0.25) % 1, alpha, b * 30);
      c.lineWidth = 1.0 + b * 2.8;
      c.beginPath();
      c.moveTo(px * w, py * h);
      c.lineTo(nx * w, ny * h);
      c.stroke();
    }
    c.restore();
  }

  // ── 5. Tesla Storm (Fractal Midpoint-Displacement Audio Lightning) ──────
  function drawLightningBolt(c, x1, y1, x2, y2, displace, depth) {
    if (depth <= 0) {
      c.lineTo(x2, y2);
      return;
    }
    const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * displace;
    const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * displace;
    drawLightningBolt(c, x1, y1, mx, my, displace * 0.55, depth - 1);
    drawLightningBolt(c, mx, my, x2, y2, displace * 0.55, depth - 1);
  }

  function drawTesla(c, w, h, bands, pal, playing) {
    c.fillStyle = 'rgba(2, 2, 5, 0.26)';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const orbR = Math.min(w, h) * (0.065 + smoothBass * 0.045 + beatPulse * 0.025);
    const reach = Math.min(w, h) * 0.44;

    c.save();
    c.globalCompositeOperation = 'lighter';

    // Central high-voltage plasma sphere
    const coreGrad = c.createRadialGradient(cx, cy, 2, cx, cy, orbR * 3.2);
    coreGrad.addColorStop(0, colorHsl(pal, 0.0, 0.95, 42));
    coreGrad.addColorStop(0.32, colorHsl(pal, 0.15, 0.55, 16));
    coreGrad.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = coreGrad;
    c.beginPath();
    c.arc(cx, cy, orbR * 3.2, 0, Math.PI * 2);
    c.fill();

    // 12 orbiting electrode rings & crackling audio-driven lightning bolts
    const BOLTS = 12;
    for (let i = 0; i < BOLTS; i++) {
      const b = bands[(i * 2) % 32];
      const ang = (i / BOLTS) * Math.PI * 2 + phase * 0.34;
      const dist = reach * (0.48 + b * 0.65);
      const tx = cx + Math.cos(ang) * dist;
      const ty = cy + Math.sin(ang) * dist;

      // Glowing orbiting anchor node
      c.fillStyle = colorHsl(pal, i / BOLTS, 0.45 + b * 0.55, 24);
      c.beginPath();
      c.arc(tx, ty, 2.2 + b * 4.5, 0, Math.PI * 2);
      c.fill();

      // Fire crackling fractal bolt when band energy is active (or gentle idle arcs)
      if ((playing && b > 0.14) || (!playing && i % 3 === 0)) {
        const jitter = 22 + b * 68 + beatPulse * 28;
        c.beginPath();
        c.moveTo(cx, cy);
        drawLightningBolt(c, cx, cy, tx, ty, jitter, 4);

        // Electric outer plasma glow
        c.strokeStyle = colorHsl(pal, i / BOLTS, 0.28 + b * 0.4, 14);
        c.lineWidth = 4.5 + b * 5.0;
        c.stroke();

        // White-hot high-voltage core
        c.strokeStyle = colorHsl(pal, i / BOLTS, 0.85 + b * 0.15, 40);
        c.lineWidth = 1.2 + b * 1.4;
        c.stroke();
      }
    }

    // Ring-to-ring peripheral arc on strong beats
    if (playing && beatPulse > 0.48) {
      const idx = Math.floor(phase * 10) % BOLTS;
      const a1 = (idx / BOLTS) * Math.PI * 2 + phase * 0.34;
      const a2 = ((idx + 1) / BOLTS) * Math.PI * 2 + phase * 0.34;
      const r1 = reach * (0.55 + smoothHigh * 0.5);
      c.beginPath();
      c.moveTo(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1);
      drawLightningBolt(c, cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, cx + Math.cos(a2) * r1, cy + Math.sin(a2) * r1, 45, 4);
      c.strokeStyle = colorHsl(pal, 0.5, 0.9, 42);
      c.lineWidth = 1.8;
      c.stroke();
    }
    c.restore();
  }

  // ── 6. Liquid Mandala (Trippy 10-Fold Kaleidoscopic Audio Ribbons) ──────
  function drawPlasma(c, w, h, bands, wave, pal) {
    c.fillStyle = 'rgba(3, 2, 5, 0.14)';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = Math.min(w, h) * 0.44;
    const petals = 10;

    c.save();
    c.translate(cx, cy);
    c.globalCompositeOperation = 'lighter';

    for (let p = 0; p < petals; p++) {
      const angle = (p / petals) * Math.PI * 2 + phase * 0.24;
      c.save();
      c.rotate(angle);

      c.beginPath();
      for (let i = 0; i < 32; i++) {
        const f = i / 31;
        const b = bands[i];
        const wv = wave[(i * 2) % 64];
        const x = f * scale * (0.75 + smoothBass * 0.42);
        const y = Math.sin(f * 6.5 + phase * 1.9 + p * 0.4) * (24 + b * scale * 0.42) + wv * 42;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = colorHsl(pal, p / petals, 0.36 + smoothMid * 0.42, beatPulse * 24);
      c.lineWidth = 1.6 + beatPulse * 2.2;
      c.stroke();

      c.beginPath();
      for (let i = 0; i < 32; i++) {
        const f = i / 31;
        const b = bands[31 - i];
        const x = f * scale * (0.75 + smoothBass * 0.42);
        const y = -Math.sin(f * 6.5 + phase * 1.9 + p * 0.4) * (24 + b * scale * 0.42);
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = colorHsl(pal, (p + 3) / petals, 0.24 + smoothHigh * 0.35, 14);
      c.lineWidth = 1.1;
      c.stroke();
      c.restore();
    }

    const coreR = 16 + smoothBass * 44 + beatPulse * 18;
    const g = c.createRadialGradient(0, 0, 2, 0, 0, coreR * 2.2);
    g.addColorStop(0, colorHsl(pal, 0.0, 0.72, 34));
    g.addColorStop(0.45, colorHsl(pal, 0.4, 0.24, 6));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, coreR * 2.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  // ── 7. Neon Skyline (3D Cyber-City Frequency Skyscrapers + Reflection) ──
  function drawSkyline(c, w, h, bands, pal) {
    c.fillStyle = '#030207';
    c.fillRect(0, 0, w, h);

    const floorY = h * 0.68;
    const maxTowerH = h * 0.52;
    const padX = w * 0.05;
    const usableW = w - padX * 2;
    const cols = 32;
    const slotW = usableW / cols;
    const towerW = Math.max(8, slotW * 0.72);
    const depthX = Math.max(4, towerW * 0.26);
    const depthY = depthX * 0.55;

    // Atmospheric city horizon glow
    const skyG = c.createRadialGradient(w * 0.5, floorY, 10, w * 0.5, floorY, w * 0.6);
    skyG.addColorStop(0, colorHsl(pal, 0.1, 0.22 + smoothBass * 0.2, 6));
    skyG.addColorStop(1, 'rgba(3,2,7,0)');
    c.fillStyle = skyG;
    c.fillRect(0, 0, w, floorY);

    // Shared vertical shadow/reflection overlays (zero per-bar gradient GC!)
    const facadeShade = c.createLinearGradient(0, floorY - maxTowerH, 0, floorY);
    facadeShade.addColorStop(0, 'rgba(255,255,255,0.14)');
    facadeShade.addColorStop(0.6, 'rgba(0,0,0,0.22)');
    facadeShade.addColorStop(1, 'rgba(3,2,7,0.78)');

    const reflFade = c.createLinearGradient(0, floorY + 2, 0, floorY + maxTowerH * 0.44);
    reflFade.addColorStop(0, 'rgba(3,2,7,0.35)');
    reflFade.addColorStop(1, 'rgba(3,2,7,1)');

    for (let i = 0; i < cols; i++) {
      // Symmetrical cityscape: tall bass skyscrapers in center-mid
      const sym = i < 16 ? 15 - i : i - 16;
      const b = bands[Math.min(31, sym * 2)];
      skyPeaks[i] = Math.max(b, skyPeaks[i] * 0.955);

      const th = Math.max(14, b * maxTowerH);
      const x = padX + i * slotW + (slotW - towerW) * 0.5;
      const y = floorY - th;
      const tNorm = i / (cols - 1);

      // 3D Right side bevel face
      c.fillStyle = colorHsl(pal, tNorm, 0.28 + b * 0.28, -14);
      c.beginPath();
      c.moveTo(x + towerW, y);
      c.lineTo(x + towerW + depthX, y - depthY);
      c.lineTo(x + towerW + depthX, floorY - depthY);
      c.lineTo(x + towerW, floorY);
      c.closePath();
      c.fill();

      // 3D Rooftop face
      c.fillStyle = colorHsl(pal, tNorm, 0.68 + b * 0.3, 24);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + depthX, y - depthY);
      c.lineTo(x + towerW + depthX, y - depthY);
      c.lineTo(x + towerW, y);
      c.closePath();
      c.fill();

      // Front tower glass facade (zero-GC tinted fill + shared vertical depth shade)
      c.fillStyle = colorHsl(pal, tNorm, 0.56 + b * 0.34, 10);
      c.fillRect(x, y, towerW, th);
      c.fillStyle = facadeShade;
      c.fillRect(x, y, towerW, th);

      // Floating peak-hold rooftop laser beacon
      const py = floorY - Math.max(16, skyPeaks[i] * maxTowerH) - 7;
      c.fillStyle = colorHsl(pal, tNorm, 0.92, 38);
      c.fillRect(x, py, towerW, 2.5);

      // Wet-asphalt mirror reflection underneath floorY (zero-GC)
      const refH = th * 0.42;
      c.fillStyle = colorHsl(pal, tNorm, 0.24 + b * 0.16, 4);
      c.fillRect(x, floorY + 2, towerW, refH);
    }
    c.fillStyle = reflFade;
    c.fillRect(0, floorY + 2, w, maxTowerH * 0.44);

    // Glowing wet horizon road line
    c.strokeStyle = colorHsl(pal, 0.0, 0.55 + beatPulse * 0.4, 24);
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(0, floorY + 1);
    c.lineTo(w, floorY + 1);
    c.stroke();
  }

  // ── 8. Cyber Terrain (3D Synthwave Perspective Audio Mountain Grid) ─────
  function drawTerrain(c, w, h, bands, pal, playing) {
    c.fillStyle = '#030206';
    c.fillRect(0, 0, w, h);

    terrainTick += playing ? (0.45 + smoothBass * 0.9) : 0.1;
    if (terrainTick >= 1) {
      terrainTick = 0;
      terrainHead = (terrainHead - 1 + TERRAIN_ROWS) % TERRAIN_ROWS;
      const rowOff = terrainHead * TERRAIN_COLS;
      for (let col = 0; col < TERRAIN_COLS; col++) {
        const centerDist = Math.abs((col / (TERRAIN_COLS - 1)) * 2 - 1);
        const valley = 0.22 + Math.pow(centerDist, 1.4) * 1.15;
        const bIdx = Math.min(31, Math.floor(centerDist * 26));
        terrainGrid[rowOff + col] = bands[bIdx] * valley;
      }
    }

    const horizonY = h * 0.38;
    const cx = w * 0.5;

    const sunR = Math.min(w, h) * (0.16 + beatPulse * 0.035);
    const sunG = c.createLinearGradient(cx, horizonY - sunR, cx, horizonY + sunR * 0.4);
    sunG.addColorStop(0, colorHsl(pal, 0.15, 0.92, 26));
    sunG.addColorStop(0.55, colorHsl(pal, 0.0, 0.75, 4));
    sunG.addColorStop(1, colorHsl(pal, 0.75, 0.0, 0));
    c.fillStyle = sunG;
    c.beginPath();
    c.arc(cx, horizonY - sunR * 0.15, sunR, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = '#030206';
    for (let s = 0; s < 6; s++) {
      const sy = horizonY - sunR * 0.15 + s * (sunR * 0.13);
      c.fillRect(cx - sunR - 4, sy, sunR * 2 + 8, 2 + s * 0.75);
    }

    const fov = w * 0.72;
    const camY = 1.35;
    for (let r = TERRAIN_ROWS - 1; r >= 0; r--) {
      const z = 1.2 + (r / TERRAIN_ROWS) * 9.5;
      const scale = fov / z;
      const rowIdx = ((terrainHead + r) % TERRAIN_ROWS) * TERRAIN_COLS;
      const alpha = Math.max(0.08, 1 - r / TERRAIN_ROWS);

      c.beginPath();
      for (let col = 0; col < TERRAIN_COLS; col++) {
        const wx = ((col / (TERRAIN_COLS - 1)) - 0.5) * 14.0;
        const wy = terrainGrid[rowIdx + col] * 2.55;
        const sx = cx + wx * scale * 0.25;
        const sy = horizonY + (camY - wy) * scale * 0.26;
        if (col === 0) c.moveTo(sx, sy); else c.lineTo(sx, sy);
      }
      c.strokeStyle = colorHsl(pal, r / TERRAIN_ROWS, alpha * 0.92, (1 - r / TERRAIN_ROWS) * 20);
      c.lineWidth = 1.0 + (1 - r / TERRAIN_ROWS) * 1.5;
      c.stroke();
    }

    for (let col = 0; col < TERRAIN_COLS; col += 2) {
      const wx = ((col / (TERRAIN_COLS - 1)) - 0.5) * 14.0;
      c.beginPath();
      for (let r = TERRAIN_ROWS - 1; r >= 0; r--) {
        const z = 1.2 + (r / TERRAIN_ROWS) * 9.5;
        const scale = fov / z;
        const rowIdx = ((terrainHead + r) % TERRAIN_ROWS) * TERRAIN_COLS;
        const wy = terrainGrid[rowIdx + col] * 2.55;
        const sx = cx + wx * scale * 0.25;
        const sy = horizonY + (camY - wy) * scale * 0.26;
        if (r === TERRAIN_ROWS - 1) c.moveTo(sx, sy); else c.lineTo(sx, sy);
      }
      c.strokeStyle = colorHsl(pal, col / TERRAIN_COLS, 0.26, 6);
      c.lineWidth = 0.9;
      c.stroke();
    }
  }

  // ── 9. Hyper Spiro (Sacred Audio Spirograph + Feedback Bloom) ───────────
  function drawSpiro(srcCanvas, c, w, h, bands, pal, playing) {
    const { fbCanvas: fb, fbCtx: fc, bw, bh } = ensureFeedbackBuffer(w, h);
    fc.drawImage(srcCanvas, 0, 0, bw, bh);

    c.fillStyle = '#020204';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;

    // Gentle expanding feedback echo for stained-glass depth
    c.save();
    c.translate(cx, cy);
    c.rotate(playing ? 0.006 : 0.002);
    c.scale(1.012, 1.012);
    c.globalAlpha = 0.88;
    c.drawImage(fb, -cx, -cy, w, h);
    c.restore();

    const maxR = Math.min(w, h) * 0.36;
    const R = maxR * (0.58 + smoothBass * 0.22);
    const r = R * (0.28 + 0.14 * Math.sin(phase * 0.35));
    const d = r * (1.25 + smoothMid * 1.45);
    const k = (R - r) / Math.max(1, r);

    c.save();
    c.translate(cx, cy);
    c.rotate(phase * 0.22);
    c.globalCompositeOperation = 'lighter';

    c.beginPath();
    const STEPS = 180;
    for (let i = 0; i <= STEPS; i++) {
      const f = i / STEPS;
      const t = f * Math.PI * 6;
      const b = bands[Math.floor((i % 32))];
      const radBoost = 1 + b * 0.18;
      const x = ((R - r) * Math.cos(t) + d * Math.cos(k * t)) * radBoost;
      const y = ((R - r) * Math.sin(t) - d * Math.sin(k * t)) * radBoost;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.strokeStyle = colorHsl(pal, (phase * 0.1) % 1, 0.25, 16);
    c.lineWidth = 4.6;
    c.stroke();
    c.strokeStyle = colorHsl(pal, (phase * 0.1 + 0.18) % 1, 0.9, 34);
    c.lineWidth = 1.5;
    c.stroke();
    c.restore();
  }

  // ── 10. Quantum Orbit (3D Rotating Audio Particle Sphere + Filaments) ───
  function drawOrbit(c, w, h, bands, pal) {
    c.fillStyle = 'rgba(2, 2, 5, 0.22)';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const baseR = Math.min(w, h) * 0.29;
    const rotY = phase * 0.55;
    const rotX = Math.sin(phase * 0.38) * 0.7;
    const cyRot = Math.cos(rotY), syRot = Math.sin(rotY);
    const cxRot = Math.cos(rotX), sxRot = Math.sin(rotX);

    c.save();
    c.globalCompositeOperation = 'lighter';

    for (let i = 0; i < ORB_COUNT; i++) {
      const b = bands[i % 32];
      const rad = baseR * (0.78 + b * 0.62 + beatPulse * 0.16);
      const x0 = orbX[i] * rad;
      const y0 = orbY[i] * rad;
      const z0 = orbZ[i] * rad;

      const x1 = x0 * cyRot - z0 * syRot;
      const z1 = x0 * syRot + z0 * cyRot;
      const y2 = y0 * cxRot - z1 * sxRot;
      const z2 = y0 * sxRot + z1 * cxRot;

      const persp = 560 / (560 - z2);
      orbPx[i] = cx + x1 * persp;
      orbPy[i] = cy + y2 * persp;
      orbPz[i] = persp;
    }

    c.lineWidth = 0.9;
    for (let i = 0; i < ORB_COUNT; i++) {
      const j = (i + 13) % ORB_COUNT;
      const dx = orbPx[i] - orbPx[j];
      const dy = orbPy[i] - orbPy[j];
      if (dx * dx + dy * dy < 11000) {
        c.strokeStyle = colorHsl(pal, i / ORB_COUNT, 0.16 + smoothMid * 0.28, 10);
        c.beginPath();
        c.moveTo(orbPx[i], orbPy[i]);
        c.lineTo(orbPx[j], orbPy[j]);
        c.stroke();
      }
    }

    for (let i = 0; i < ORB_COUNT; i++) {
      const p = orbPz[i];
      if (p <= 0.1) continue;
      const b = bands[i % 32];
      const sz = Math.max(1.2, (1.4 + b * 3.8) * p);
      c.fillStyle = colorHsl(pal, (i % 32) / 32, Math.min(1, 0.35 + p * 0.45), b * 32);
      c.beginPath();
      c.arc(orbPx[i], orbPy[i], sz, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // ── 11. Solar Eclipse (Audio Black Hole + Radial Spectrum Corona) ───────
  function drawEclipse(c, w, h, bands, wave, pal) {
    c.fillStyle = 'rgba(2, 2, 4, 0.24)';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const innerR = Math.min(w, h) * (0.16 + smoothBass * 0.055);
    const maxRay = Math.min(w, h) * 0.28;

    const halo = c.createRadialGradient(cx, cy, innerR * 0.85, cx, cy, innerR + maxRay * 1.25);
    halo.addColorStop(0, colorHsl(pal, 0.0, 0.42 + beatPulse * 0.35, 18));
    halo.addColorStop(0.45, colorHsl(pal, 0.25, 0.12, 0));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = halo;
    c.beginPath();
    c.arc(cx, cy, innerR + maxRay * 1.25, 0, Math.PI * 2);
    c.fill();

    const RAYS = 96;
    c.lineCap = 'round';
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * Math.PI * 2 - Math.PI / 2 + phase * 0.18;
      const sym = i < RAYS / 2 ? i : RAYS - 1 - i;
      const b = bands[Math.floor((sym / (RAYS / 2)) * 31)];
      const len = 8 + b * maxRay * (0.85 + beatPulse * 0.4);
      const x1 = cx + Math.cos(a) * innerR;
      const y1 = cy + Math.sin(a) * innerR;
      const x2 = cx + Math.cos(a) * (innerR + len);
      const y2 = cy + Math.sin(a) * (innerR + len);

      c.strokeStyle = colorHsl(pal, b, 0.35 + b * 0.65, b * 32);
      c.lineWidth = 2.2;
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    }

    c.beginPath();
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const r = innerR * 0.72 + wave[i % 64] * (innerR * 0.34);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
    c.strokeStyle = colorHsl(pal, 0.1, 0.85, 32);
    c.lineWidth = 1.8;
    c.stroke();

    c.strokeStyle = colorHsl(pal, 0.0, 0.9, 26);
    c.lineWidth = 2.0;
    c.beginPath();
    c.arc(cx, cy, innerR, 0, Math.PI * 2);
    c.stroke();
  }

  // ── 12. Vortex DNA (3D Double-Helix Audio Spiral) ───────────────────────
  function drawHelix(c, w, h, bands, pal) {
    c.fillStyle = 'rgba(2, 2, 5, 0.20)';
    c.fillRect(0, 0, w, h);

    const cy = h * 0.5;
    const spanX = w * 0.84;
    const ampY = h * (0.24 + smoothBass * 0.11);
    const NODES = 48;

    c.save();
    c.globalCompositeOperation = 'lighter';

    for (let i = 0; i < NODES; i++) {
      const f = i / (NODES - 1);
      const x = (w - spanX) * 0.5 + f * spanX;
      const b = bands[Math.floor(f * 31)];
      const angle = f * Math.PI * 4.5 + phase * 1.45;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const radius = ampY * (0.65 + b * 0.55);

      const y1 = cy + sinA * radius;
      const y2 = cy - sinA * radius;
      const depth1 = (cosA + 1.5) * 0.5;
      const depth2 = (-cosA + 1.5) * 0.5;

      c.strokeStyle = colorHsl(pal, f, 0.16 + b * 0.45, b * 18);
      c.lineWidth = 1.2 + b * 2.2;
      c.beginPath();
      c.moveTo(x, y1);
      c.lineTo(x, y2);
      c.stroke();

      c.fillStyle = colorHsl(pal, f, 0.45 + depth1 * 0.45, 22 + b * 20);
      c.beginPath();
      c.arc(x, y1, 2.5 + depth1 * 3.8 + b * 4.0, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = colorHsl(pal, (f + 0.5) % 1, 0.45 + depth2 * 0.45, 22 + b * 20);
      c.beginPath();
      c.arc(x, y2, 2.5 + depth2 * 3.8 + b * 4.0, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  // ── 13. Prism Hypercube (Nested 3D Rotating Sacred Geometry) ────────────
  function drawPrism(c, w, h, bands, pal) {
    c.fillStyle = 'rgba(2, 2, 5, 0.14)';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const baseScale = Math.min(w, h) * 0.23;

    function renderWireframe(verts, edges, scale, ax, ay, az, color, lw) {
      const sx = Math.sin(ax), cxr = Math.cos(ax);
      const sy = Math.sin(ay), cyr = Math.cos(ay);
      const sz = Math.sin(az), czr = Math.cos(az);

      for (let i = 0; i < verts.length; i++) {
        const [x, y, z] = verts[i];
        const y1 = y * cxr - z * sx, z1 = y * sx + z * cxr;
        const x2 = x * cyr + z1 * sy, z2 = -x * sy + z1 * cyr;
        const x3 = x2 * czr - y1 * sz, y3 = x2 * sz + y1 * czr;
        const p = 4.2 / (4.2 - z2);
        projX[i] = cx + x3 * scale * p;
        projY[i] = cy + y3 * scale * p;
      }

      c.strokeStyle = color;
      c.lineWidth = lw;
      c.beginPath();
      for (let e = 0; e < edges.length; e++) {
        const [a, b] = edges[e];
        c.moveTo(projX[a], projY[a]);
        c.lineTo(projX[b], projY[b]);
      }
      c.stroke();
    }

    c.save();
    c.globalCompositeOperation = 'lighter';

    renderWireframe(
      CUBE_VERTS, CUBE_EDGES,
      baseScale * (0.95 + smoothBass * 0.45),
      phase * 0.52, phase * 0.78, phase * 0.31,
      colorHsl(pal, 0.0, 0.78, beatPulse * 24),
      2.2 + beatPulse * 1.8
    );

    renderWireframe(
      CUBE_VERTS, CUBE_EDGES,
      baseScale * (0.58 + smoothMid * 0.38),
      -phase * 0.85, phase * 0.45, -phase * 0.62,
      colorHsl(pal, 0.45, 0.72, 18),
      1.6 + smoothMid * 1.4
    );

    renderWireframe(
      OCTA_VERTS, OCTA_EDGES,
      baseScale * (0.34 + smoothHigh * 0.35 + beatPulse * 0.14),
      phase * 1.2, -phase * 0.95, phase * 0.5,
      colorHsl(pal, 0.8, 0.9, 30),
      1.8
    );
    c.restore();
  }

  // ── 14. Oscillo Acid (Authentic CRT Lissajous Phase-Space Laser) ────────
  function drawAcid(c, w, h, bands, wave, pal) {
    c.fillStyle = 'rgba(2, 2, 4, 0.12)';
    c.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.5;
    const rx = w * 0.36;
    const ry = h * 0.36;

    c.save();
    c.globalCompositeOperation = 'lighter';

    const drawCurve = (offset, scale, alpha, lw, hueT) => {
      c.beginPath();
      for (let i = 0; i < 64; i++) {
        const t = (i / 63) * Math.PI * 2;
        const w1 = wave[i];
        const w2 = wave[(i + offset) % 64];
        const x = cx + (Math.sin(t * 2 + phase * 0.7) * 0.42 + w1 * 0.75) * rx * scale;
        const y = cy + (Math.cos(t * 3 - phase * 0.55) * 0.42 + w2 * 0.75) * ry * scale;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = colorHsl(pal, hueT, alpha, beatPulse * 25);
      c.lineWidth = lw;
      c.stroke();
    };

    drawCurve(16, 1.0 + smoothBass * 0.25, 0.24, 6.5, 0.0);
    drawCurve(16, 1.0 + smoothBass * 0.25, 0.88, 1.9, 0.1);
    drawCurve(28, 0.78 + smoothMid * 0.28, 0.55, 1.5, 0.55);

    const bw = w / 32;
    for (let i = 0; i < 32; i++) {
      const bh = bands[i] * (h * 0.16);
      c.fillStyle = colorHsl(pal, i / 32, 0.14, 10);
      c.fillRect(i * bw + 2, h - bh, Math.max(2, bw - 4), bh);
    }
    c.restore();
  }

  let lastTs = 0;
  function render(canvas, ctx, w, h, modeId, paletteId, bands, wave, playing, ts) {
    if (!ctx || w <= 0 || h <= 0) return;
    const dt = lastTs ? Math.min(0.05, Math.max(0.004, (ts - lastTs) / 1000)) : 0.016;
    lastTs = ts;

    updateAudioEnergy(bands, playing, dt);
    const pal = PALETTES[paletteId] || PALETTES.ruby;

    switch (modeId) {
      case 'milkdrop': drawMilkDrop(canvas, ctx, w, h, bands, wave, pal, playing); break;
      case 'warp':     drawWarp(ctx, w, h, bands, pal, playing); break;
      case 'torus':    drawTorusKnot(ctx, w, h, bands, pal); break;
      case 'nebula':   drawNebula(ctx, w, h, bands, pal, playing); break;
      case 'tesla':    drawTesla(ctx, w, h, bands, pal, playing); break;
      case 'plasma':   drawPlasma(ctx, w, h, bands, wave, pal); break;
      case 'skyline':  drawSkyline(ctx, w, h, bands, pal); break;
      case 'terrain':  drawTerrain(ctx, w, h, bands, pal, playing); break;
      case 'spiro':    drawSpiro(canvas, ctx, w, h, bands, pal, playing); break;
      case 'orbit':    drawOrbit(ctx, w, h, bands, pal); break;
      case 'eclipse':  drawEclipse(ctx, w, h, bands, wave, pal); break;
      case 'helix':    drawHelix(ctx, w, h, bands, pal); break;
      case 'prism':    drawPrism(ctx, w, h, bands, pal); break;
      case 'acid':     drawAcid(ctx, w, h, bands, wave, pal); break;
      default:         drawMilkDrop(canvas, ctx, w, h, bands, wave, pal, playing); break;
    }
  }

  function resetTrails(ctx, w, h) {
    if (ctx) {
      ctx.fillStyle = '#020204';
      ctx.fillRect(0, 0, w, h);
    }
    if (fbCtx && fbCanvas) {
      fbCtx.fillStyle = '#020204';
      fbCtx.fillRect(0, 0, fbCanvas.width, fbCanvas.height);
    }
    lastTs = 0;
  }

  REDAMP.viz = {
    MODES,
    PALETTES,
    render,
    resetTrails,
  };
})();
