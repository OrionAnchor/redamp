// RedAmp — 8 Custom Panoramic OLED Mini-Deck Visualizers (Zero-GC, 60 FPS)
(function () {
  if (location.hostname !== 'music.youtube.com') return;

  const REDAMP = (window.__REDAMP__ = window.__REDAMP__ || {});

  const MODES = [
    { id: 'phoenix', label: 'PHOENIX' },
    { id: 'matrix',  label: 'LED MATRIX' },
    { id: 'plasma',  label: 'PLASMA' },
    { id: 'vu',      label: 'DUAL VU' },
    { id: 'fire',    label: 'EMBERS' },
    { id: 'warp',    label: 'HYPER WARP' },
    { id: 'dna',     label: 'HELIX' },
    { id: 'radar',   label: 'EKG PULSE' },
  ];

  // Preallocated typed arrays for zero per-frame garbage collection
  const miniPeaks = new Float32Array(32);
  const miniEmbersX = new Float32Array(28);
  const miniEmbersY = new Float32Array(28);
  const miniEmbersVy = new Float32Array(28);
  const miniEmbersLife = new Float32Array(28);
  const miniStarsX = new Float32Array(42);
  const miniStarsY = new Float32Array(42);
  const miniStarsZ = new Float32Array(42);
  const miniEkgHist = new Float32Array(96);
  const miniSonar = new Float32Array(6);

  for (let i = 0; i < 28; i++) {
    miniEmbersX[i] = Math.random();
    miniEmbersY[i] = Math.random();
    miniEmbersVy[i] = 0.008 + Math.random() * 0.018;
    miniEmbersLife[i] = Math.random();
  }
  for (let i = 0; i < 42; i++) {
    miniStarsX[i] = (Math.random() - 0.5) * 2;
    miniStarsY[i] = (Math.random() - 0.5) * 2;
    miniStarsZ[i] = 0.08 + Math.random() * 0.92;
  }

  let miniVuL = 0, miniVuR = 0, miniPhase = 0, miniBeatPrev = 0, miniSonarIdx = 0;

  function render(canvas, mode, bands, wave, effBypass, playing, ts) {
    if (!canvas || !canvas.isConnected) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w <= 0 || h <= 0) return;
    const tw = Math.floor(w * dpr);
    const th = Math.floor(h * dpr);
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);

    const bass = (bands[0] + bands[1] + bands[2] + bands[3]) * 0.25;
    const mid = (bands[8] + bands[10] + bands[12] + bands[14]) * 0.25;
    const high = (bands[20] + bands[23] + bands[26] + bands[29]) * 0.25;
    miniPhase += playing ? (0.045 + bass * 0.085) : 0.015;
    const beatHit = bass > 0.48 && bass - miniBeatPrev > 0.09;
    miniBeatPrev = bass * 0.65 + miniBeatPrev * 0.35;

    const padX = 5;
    const cy = h * 0.5;
    const maxHalf = h * 0.45;

    if (mode === 'phoenix') {
      const cols = 32;
      const gap = 2;
      const bw = Math.max(2, (w - padX * 2 - gap * (cols - 1)) / cols);
      c.fillStyle = effBypass ? 'rgba(200,200,210,0.28)' : 'rgba(255,40,88,0.45)';
      c.fillRect(padX, cy - 0.6, w - padX * 2, 1.2);
      for (let i = 0; i < cols; i++) {
        const dist = Math.abs((i / (cols - 1)) * 2 - 1);
        const bIdx = Math.min(31, Math.floor(dist * 26));
        const val = Math.min(1, bands[bIdx] * (1.0 - 0.22 * dist));
        miniPeaks[i] = Math.max(val, miniPeaks[i] * 0.93);
        const halfH = Math.max(1.5, val * maxHalf);
        const x = padX + i * (bw + gap);
        c.fillStyle = effBypass ? 'rgba(161,161,170,0.42)' : `rgba(255, 23, 68, ${(0.42 + val * 0.52).toFixed(2)})`;
        c.fillRect(x, cy - halfH, bw, halfH * 2);
        if (!effBypass && val > 0.28) {
          const coreH = halfH * 0.45;
          c.fillStyle = `rgba(255, 195, 210, ${(0.35 + val * 0.55).toFixed(2)})`;
          c.fillRect(x, cy - coreH, bw, coreH * 2);
        }
        const pkH = Math.max(2, miniPeaks[i] * maxHalf);
        c.fillStyle = effBypass ? '#e4e4e7' : '#ffbfd0';
        c.fillRect(x, cy - pkH - 1.5, bw, 1.3);
        c.fillRect(x, cy + pkH + 0.2, bw, 1.3);
      }
      c.beginPath();
      for (let i = 0; i < 64; i++) {
        const x = padX + (i / 63) * (w - padX * 2);
        const y = cy - wave[i] * (maxHalf * 0.85);
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      if (!effBypass) { c.strokeStyle = 'rgba(255,23,68,0.34)'; c.lineWidth = 3.2; c.stroke(); }
      c.strokeStyle = effBypass ? 'rgba(228,228,231,0.65)' : 'rgba(255,230,238,0.92)';
      c.lineWidth = 1.1; c.stroke();
    } else if (mode === 'matrix') {
      const cols = 24, rows = 7, gapX = 2.5, gapY = 2;
      const bw = Math.max(3, (w - padX * 2 - gapX * (cols - 1)) / cols);
      const bh = Math.max(2.5, (h - 6 - gapY * (rows - 1)) / rows);
      for (let i = 0; i < cols; i++) {
        const val = bands[Math.min(31, Math.floor((i / cols) * 28))];
        miniPeaks[i] = Math.max(val, miniPeaks[i] * 0.935);
        const lit = Math.max(1, Math.round(val * rows));
        const pkRow = Math.min(rows - 1, Math.floor(miniPeaks[i] * rows));
        const x = padX + i * (bw + gapX);
        for (let r = 0; r < rows; r++) {
          const y = h - 3 - (r + 1) * bh - r * gapY;
          if (r < lit) {
            if (effBypass) c.fillStyle = r >= rows - 2 ? '#e4e4e7' : 'rgba(161,161,170,0.55)';
            else if (r === rows - 1) c.fillStyle = '#ffffff';
            else if (r >= rows - 2) c.fillStyle = '#ff7a98';
            else c.fillStyle = `rgba(255, 23, 68, ${(0.45 + (r / rows) * 0.55).toFixed(2)})`;
            c.fillRect(x, y, bw, bh);
          } else {
            c.fillStyle = 'rgba(255,255,255,0.035)';
            c.fillRect(x, y, bw, bh);
          }
        }
        const py = h - 3 - (pkRow + 1) * bh - pkRow * gapY;
        c.fillStyle = effBypass ? '#fff' : '#ffd0dc';
        c.fillRect(x, py, bw, Math.max(1.5, bh * 0.55));
      }
    } else if (mode === 'plasma') {
      for (let layer = 0; layer < 2; layer++) {
        c.beginPath();
        for (let i = 0; i < 64; i++) {
          const u = i / 63;
          const x = padX + u * (w - padX * 2);
          const env = Math.sin(u * Math.PI);
          const wv = wave[i] * (layer === 0 ? 1.0 : -0.78);
          const harmonic = Math.sin(u * 14 + miniPhase * (layer === 0 ? 1.4 : -1.9)) * (0.14 + bass * 0.22);
          const y = cy - (wv * 0.85 + harmonic) * maxHalf * (0.35 + env * 0.75);
          if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
        }
        if (!effBypass) {
          c.strokeStyle = layer === 0 ? 'rgba(255,23,68,0.34)' : 'rgba(210,30,255,0.28)';
          c.lineWidth = 6.5; c.stroke();
        }
        c.strokeStyle = effBypass ? 'rgba(220,220,230,0.75)' : (layer === 0 ? '#ff3360' : '#ff85b8');
        c.lineWidth = layer === 0 ? 2.0 : 1.3; c.stroke();
        if (layer === 0 && !effBypass) {
          c.strokeStyle = 'rgba(255,240,245,0.92)';
          c.lineWidth = 0.9; c.stroke();
        }
      }
    } else if (mode === 'vu') {
      const targetL = Math.min(1, bass * 0.65 + mid * 0.45);
      const targetR = Math.min(1, bass * 0.55 + high * 0.58 + mid * 0.12);
      miniVuL = miniVuL * 0.72 + targetL * 0.28;
      miniVuR = miniVuR * 0.72 + targetR * 0.28;
      const halfW = (w - 14) * 0.5;
      for (let ch = 0; ch < 2; ch++) {
        const ox = 5 + ch * (halfW + 4);
        const cx = ox + halfW * 0.5;
        const pivY = h + 8;
        const rad = Math.min(halfW * 0.48, h + 1);
        const lvl = ch === 0 ? miniVuL : miniVuR;

        c.fillStyle = 'rgba(255,255,255,0.03)';
        c.fillRect(ox, 2, halfW, h - 4);

        const aStart = -Math.PI * 0.80;
        const aRed = -Math.PI * 0.36;
        const aEnd = -Math.PI * 0.20;
        c.lineWidth = 1.6;
        c.strokeStyle = 'rgba(255,255,255,0.22)';
        c.beginPath(); c.arc(cx, pivY, rad, aStart, aRed); c.stroke();
        c.strokeStyle = effBypass ? 'rgba(180,180,190,0.5)' : '#FF1744';
        c.lineWidth = 2.2;
        c.beginPath(); c.arc(cx, pivY, rad, aRed, aEnd); c.stroke();

        for (let t = 0; t <= 8; t++) {
          const ang = aStart + (t / 8) * (aEnd - aStart);
          const r0 = rad - 3.5, r1 = rad + 1;
          c.strokeStyle = t >= 6 && !effBypass ? '#FF4569' : 'rgba(255,255,255,0.34)';
          c.lineWidth = 1;
          c.beginPath();
          c.moveTo(cx + Math.cos(ang) * r0, pivY + Math.sin(ang) * r0);
          c.lineTo(cx + Math.cos(ang) * r1, pivY + Math.sin(ang) * r1);
          c.stroke();
        }

        const nAng = aStart + lvl * (aEnd - aStart);
        const nx = cx + Math.cos(nAng) * (rad + 2);
        const ny = pivY + Math.sin(nAng) * (rad + 2);
        if (!effBypass) {
          c.strokeStyle = 'rgba(255,23,68,0.45)';
          c.lineWidth = 4;
          c.beginPath(); c.moveTo(cx, pivY); c.lineTo(nx, ny); c.stroke();
        }
        c.strokeStyle = '#ffffff';
        c.lineWidth = 1.4;
        c.beginPath(); c.moveTo(cx, pivY); c.lineTo(nx, ny); c.stroke();

        c.fillStyle = 'rgba(255,255,255,0.45)';
        c.font = 'bold 8px ui-monospace, Consolas, monospace';
        c.fillText(ch === 0 ? 'VU-L' : 'VU-R', ox + 4, 11);
      }
    } else if (mode === 'fire') {
      for (let pass = 0; pass < 2; pass++) {
        c.beginPath();
        c.moveTo(0, h);
        for (let i = 0; i <= 32; i++) {
          const u = i / 32;
          const x = u * w;
          const b = bands[Math.min(31, Math.floor(Math.abs(u * 2 - 1) * 26))];
          const flicker = Math.sin(u * 18 + miniPhase * (pass === 0 ? 2.4 : -3.2)) * 0.14;
          const fh = Math.max(4, (b * (pass === 0 ? 0.92 : 0.56) + flicker) * (h - 4));
          c.lineTo(x, h - fh);
        }
        c.lineTo(w, h);
        c.closePath();
        c.fillStyle = effBypass
          ? (pass === 0 ? 'rgba(161,161,170,0.28)' : 'rgba(228,228,231,0.25)')
          : (pass === 0 ? 'rgba(255,23,68,0.52)' : 'rgba(255,138,48,0.55)');
        c.fill();
      }
      for (let i = 0; i < 28; i++) {
        miniEmbersY[i] -= miniEmbersVy[i] * (playing ? (1 + bass * 2.4) : 0.35);
        miniEmbersX[i] += Math.sin(miniPhase + i * 1.7) * 0.0018;
        miniEmbersLife[i] -= 0.016;
        if (miniEmbersY[i] < 0 || miniEmbersLife[i] <= 0) {
          miniEmbersX[i] = Math.random();
          miniEmbersY[i] = 0.85 + Math.random() * 0.15;
          miniEmbersVy[i] = 0.01 + Math.random() * 0.022 + (beatHit ? 0.014 : 0);
          miniEmbersLife[i] = 0.65 + Math.random() * 0.35;
        }
        const a = Math.max(0, Math.min(1, miniEmbersLife[i]));
        c.fillStyle = effBypass
          ? `rgba(228,228,231,${a.toFixed(2)})`
          : (i % 3 === 0 ? `rgba(255,230,170,${a.toFixed(2)})` : `rgba(255,55,95,${a.toFixed(2)})`);
        const sz = i % 4 === 0 ? 2.2 : 1.4;
        c.fillRect(miniEmbersX[i] * w, miniEmbersY[i] * h, sz, sz);
      }
    } else if (mode === 'warp') {
      const cx = w * 0.5;
      const speed = playing ? (0.014 + bass * 0.048) : 0.004;
      for (let r = 0; r < 5; r++) {
        const z = ((r / 5 + (ts * 0.00038 * (playing ? (1 + bass) : 0.25))) % 1);
        const sc = 0.15 + z * z * 1.15;
        const rw = w * 0.55 * sc;
        const rh = h * 0.58 * sc;
        const alpha = Math.sin(z * Math.PI) * (0.45 + bass * 0.45);
        c.strokeStyle = effBypass ? `rgba(200,200,210,${alpha.toFixed(2)})` : `rgba(255,23,68,${alpha.toFixed(2)})`;
        c.lineWidth = 1.2 + z * 1.2;
        c.beginPath();
        c.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
        c.stroke();
      }
      for (let i = 0; i < 42; i++) {
        miniStarsZ[i] -= speed;
        if (miniStarsZ[i] <= 0.05) {
          miniStarsX[i] = (Math.random() - 0.5) * 2;
          miniStarsY[i] = (Math.random() - 0.5) * 2;
          miniStarsZ[i] = 1.0;
        }
        const pz = miniStarsZ[i];
        const sx = cx + (miniStarsX[i] / pz) * w * 0.34;
        const sy = cy + (miniStarsY[i] / pz) * h * 0.46;
        if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
        const br = Math.min(1, (1 - pz) * 1.2);
        c.fillStyle = effBypass
          ? `rgba(228,228,231,${br.toFixed(2)})`
          : (i % 3 === 0 ? `rgba(255,255,255,${br.toFixed(2)})` : `rgba(255,65,108,${br.toFixed(2)})`);
        const sz = 1 + (1 - pz) * 1.8;
        c.fillRect(sx, sy, sz, sz);
      }
    } else if (mode === 'dna') {
      const segs = 36;
      const amp = (h * 0.34) * (0.55 + bass * 0.55);
      for (let i = 0; i < segs; i++) {
        const u = i / (segs - 1);
        const x = padX + u * (w - padX * 2);
        const ang = u * Math.PI * 4.2 + miniPhase * 1.2;
        const s = Math.sin(ang);
        const z = Math.cos(ang);
        const b = bands[Math.min(31, Math.floor(u * 28))];
        const y1 = cy + s * amp * (0.75 + b * 0.45);
        const y2 = cy - s * amp * (0.75 + b * 0.45);
        c.strokeStyle = effBypass ? 'rgba(180,180,190,0.28)' : `rgba(255, 65, 108, ${(0.22 + b * 0.45).toFixed(2)})`;
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(x, y1); c.lineTo(x, y2); c.stroke();
        const r1 = 1.6 + (z > 0 ? 1.1 : 0);
        const r2 = 1.6 + (z <= 0 ? 1.1 : 0);
        c.fillStyle = effBypass ? '#e4e4e7' : '#FF1744';
        c.beginPath(); c.arc(x, y1, r1, 0, Math.PI * 2); c.fill();
        c.fillStyle = '#e8e8f0';
        c.beginPath(); c.arc(x, y2, r2, 0, Math.PI * 2); c.fill();
      }
    } else {
      for (let i = 0; i < 95; i++) miniEkgHist[i] = miniEkgHist[i + 1];
      const sample = (wave[0] * 0.55 + (beatHit ? (Math.random() > 0.5 ? 0.95 : -0.95) : 0)) * (0.5 + bass * 0.75);
      miniEkgHist[95] = Math.max(-1, Math.min(1, sample));
      if (beatHit) {
        miniSonar[miniSonarIdx] = 0.05;
        miniSonarIdx = (miniSonarIdx + 1) % miniSonar.length;
      }
      const cx = w * 0.5;
      for (let i = 0; i < miniSonar.length; i++) {
        if (miniSonar[i] > 0) {
          miniSonar[i] += 0.028;
          if (miniSonar[i] >= 1) { miniSonar[i] = 0; continue; }
          const a = (1 - miniSonar[i]) * 0.55;
          c.strokeStyle = effBypass ? `rgba(200,200,210,${a.toFixed(2)})` : `rgba(255,23,68,${a.toFixed(2)})`;
          c.lineWidth = 1.3;
          c.beginPath();
          c.arc(cx, cy, miniSonar[i] * w * 0.42, 0, Math.PI * 2);
          c.stroke();
        }
      }
      c.beginPath();
      for (let i = 0; i < 96; i++) {
        const x = padX + (i / 95) * (w - padX * 2);
        const y = cy - miniEkgHist[i] * maxHalf;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      if (!effBypass) { c.strokeStyle = 'rgba(255,23,68,0.38)'; c.lineWidth = 4; c.stroke(); }
      c.strokeStyle = effBypass ? '#e4e4e7' : '#ff6b8b';
      c.lineWidth = 1.5; c.stroke();
      const leadY = cy - miniEkgHist[95] * maxHalf;
      c.fillStyle = '#ffffff';
      c.beginPath(); c.arc(w - padX, leadY, 2.2, 0, Math.PI * 2); c.fill();
    }
  }

  REDAMP.miniViz = { MODES, render };
})();
