// RedAmp 1.0.0 studio UI. TrustedHTML-safe: no innerHTML or outerHTML.
(function () {
  // Cancel the browser menu, media drag-out, file drops, and <a download> saves.
  // RedAmp's own contextmenu handlers still run: this does not stop propagation.
  function installSurfaceLocks() {
    const blockMenu = (e) => { e.preventDefault(); };
    document.addEventListener('contextmenu', blockMenu, true);
    window.addEventListener('contextmenu', blockMenu, true);
    document.addEventListener('dragstart', (e) => {
      const tag = e.target && e.target.tagName;
      if (tag === 'VIDEO' || tag === 'AUDIO' || tag === 'IMG' || tag === 'A') e.preventDefault();
    }, true);
    document.addEventListener('dragover', (e) => { e.preventDefault(); }, true);
    document.addEventListener('drop', (e) => { e.preventDefault(); }, true);
    document.addEventListener('click', (e) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
      for (const el of path) {
        if (el && el.tagName === 'A' && el.hasAttribute && el.hasAttribute('download')) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }
    }, true);
    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey) e.preventDefault();
    }, { capture: true, passive: false });
    if (!document.getElementById('redamp-lock-media')) {
      const style = document.createElement('style');
      style.id = 'redamp-lock-media';
      style.textContent = 'video,audio,img,a{-webkit-user-drag:none;}';
      (document.head || document.documentElement).appendChild(style);
    }
  }
  installSurfaceLocks();

  let LOGO_URI = '';
  let WORDMARK_URI = '';
  let HQ_LOGO_URI = '';
  let hqLogoReady = false;

  function postRustIpc(payload) {
    try { window.ipc?.postMessage(JSON.stringify(payload)); } catch (_) {}
  }

  let errToastAt = 0;
  function showRuntimeToast(text) {
    const now = Date.now();
    if (now - errToastAt < 10000) return;
    errToastAt = now;
    let host = document.getElementById('redamp-runtime-toast');
    if (!host) {
      host = document.createElement('div');
      host.id = 'redamp-runtime-toast';
      host.setAttribute('role', 'status');
      host.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:2147483647;max-width:min(420px,92vw);padding:10px 14px;border-radius:999px;background:#14080c;color:#fff;border:1px solid rgba(255,23,68,0.65);font:600 12.5px/1.35 Segoe UI,sans-serif;pointer-events:none;box-shadow:0 10px 28px rgba(0,0,0,0.45);';
      (document.body || document.documentElement).appendChild(host);
    }
    host.textContent = text;
    host.style.display = 'block';
    clearTimeout(host._hide);
    host._hide = setTimeout(() => { host.style.display = 'none'; }, 2800);
  }
  window.addEventListener('error', () => {
    showRuntimeToast('RedAmp hit a snag. Playback keeps going.');
  });
  window.addEventListener('unhandledrejection', (e) => {
    e.preventDefault();
    showRuntimeToast('RedAmp hit a snag. Playback keeps going.');
  });

  function brandNode(img) {
    if (!img || !img.classList) return '';
    if (img.classList.contains('brand-crest') || img.classList.contains('mini-crest') || img.classList.contains('boot-crest')) return 'word';
    if (img.classList.contains('crest') || img.classList.contains('pop-logo') || img.classList.contains('empty-logo') || img.dataset.redampAsset === 'logo') return 'logo';
    return '';
  }
  function applyBrandUris() {
    const nodes = [];
    const pushRoot = (root) => {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('img').forEach((img) => nodes.push(img));
    };
    pushRoot(document);
    const studio = document.getElementById('redamp-studio-host');
    if (studio && studio.shadowRoot) pushRoot(studio.shadowRoot);
    document.querySelectorAll('*').forEach((el) => { if (el.shadowRoot) pushRoot(el.shadowRoot); });
    nodes.forEach((img) => {
      const kind = brandNode(img);
      if (kind === 'word' && WORDMARK_URI) img.src = WORDMARK_URI;
      else if (kind === 'logo' && LOGO_URI) {
        const src = img.getAttribute('src') || '';
        if (!src || src.indexOf('data:') === 0 || src === LOGO_URI) img.src = LOGO_URI;
      }
    });
  }
  window.__redampSetBrandUris = function (logo, word) {
    if (typeof logo === 'string' && logo.indexOf('data:image/') === 0) LOGO_URI = logo;
    if (typeof word === 'string' && word.indexOf('data:image/') === 0) WORDMARK_URI = word;
    applyBrandUris();
  };
  window.__redampSetHqLogo = function (uri) {
    if (typeof uri !== 'string' || uri.indexOf('data:image/') !== 0) return;
    HQ_LOGO_URI = uri;
    const img = new Image();
    img.decoding = 'async';
    img.src = uri;
    const done = () => {
      hqLogoReady = true;
      try { window.__redampOnHqLogo && window.__redampOnHqLogo(); } catch (_) {}
    };
    if (typeof img.decode === 'function') img.decode().then(done).catch(done);
    else done();
  };
  function hqLogoIsReady() { return hqLogoReady && !!HQ_LOGO_URI; }
  try {
    const bootLogo = window.__REDAMP_BOOT_LOGO;
    const bootWord = window.__REDAMP_BOOT_WORD;
    if ((typeof bootLogo === 'string' && bootLogo.indexOf('data:image/') === 0)
      || (typeof bootWord === 'string' && bootWord.indexOf('data:image/') === 0)) {
      window.__redampSetBrandUris(
        typeof bootLogo === 'string' ? bootLogo : '',
        typeof bootWord === 'string' ? bootWord : ''
      );
    }
  } catch (_) {}

  // ── Trusted-Types-Safe DOM & SVG Builders ───────────────────────────────
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function h(tag, props, children) {
    const node = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null) continue;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'style' && typeof v === 'string') node.style.cssText = v;
        else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
        else node.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const child of Array.isArray(children) ? children : [children]) {
        if (child == null) continue;
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      }
    }
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) node.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const child of Array.isArray(children) ? children : [children]) {
        if (child) node.appendChild(child);
      }
    }
    return node;
  }

  function makeIcon(size, children, stroke = 'currentColor', fill = 'none', sw = 2) {
    return svgEl('svg', {
      width: size, height: size, viewBox: '0 0 24 24',
      fill, stroke, 'stroke-width': sw, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
    }, children);
  }

  function globeGlyph(kind) {
    const stroke = 'currentColor';
    if (kind === 'min') {
      return makeIcon(12, [svgEl('line', { x1: 5, y1: 12, x2: 19, y2: 12 })], stroke, 'none', 2);
    }
    if (kind === 'close') {
      return makeIcon(12, [
        svgEl('line', { x1: 7, y1: 7, x2: 17, y2: 17 }),
        svgEl('line', { x1: 17, y1: 7, x2: 7, y2: 17 }),
      ], stroke, 'none', 2);
    }
    if (kind === 'restore') {
      return makeIcon(12, [
        svgEl('rect', { x: 8, y: 9, width: 8, height: 8, rx: 1 }),
        svgEl('path', { d: 'M10 9V6.5h8.5V15H16' }),
      ], stroke, 'none', 2);
    }
    return makeIcon(12, [svgEl('rect', { x: 6.5, y: 6.5, width: 11, height: 11, rx: 1.5 })], stroke, 'none', 2);
  }

  function clearEl(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function setSliderFill(inputEl, frac, dimmed = false) {
    const pct = Math.max(0, Math.min(100, frac * 100));
    const color = dimmed ? '#71717a' : '#FF1744';
    inputEl.style.background = `linear-gradient(90deg, ${color} 0%, ${color} ${pct.toFixed(1)}%, rgba(255,255,255,0.14) ${pct.toFixed(1)}%, rgba(255,255,255,0.14) 100%)`;
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const total = Math.floor(sec);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  }

  // ── Lightweight Sign-In Window Chrome on Google / YouTube Auth & Consent Pages ──
  // Exact hosts. Kept in step with is_auth_chrome_host in main.rs.
  const AUTH_HOSTS = new Set([
    'accounts.google.com',
    'accounts.google.ae',
    'accounts.google.at',
    'accounts.google.be',
    'accounts.google.ca',
    'accounts.google.ch',
    'accounts.google.cl',
    'accounts.google.co.id',
    'accounts.google.co.il',
    'accounts.google.co.in',
    'accounts.google.co.jp',
    'accounts.google.co.kr',
    'accounts.google.co.nz',
    'accounts.google.co.th',
    'accounts.google.co.uk',
    'accounts.google.co.za',
    'accounts.google.com.ar',
    'accounts.google.com.au',
    'accounts.google.com.bd',
    'accounts.google.com.br',
    'accounts.google.com.co',
    'accounts.google.com.eg',
    'accounts.google.com.hk',
    'accounts.google.com.mx',
    'accounts.google.com.my',
    'accounts.google.com.ng',
    'accounts.google.com.pe',
    'accounts.google.com.ph',
    'accounts.google.com.pk',
    'accounts.google.com.sa',
    'accounts.google.com.sg',
    'accounts.google.com.tr',
    'accounts.google.com.tw',
    'accounts.google.com.ua',
    'accounts.google.com.vn',
    'accounts.google.cz',
    'accounts.google.de',
    'accounts.google.dk',
    'accounts.google.es',
    'accounts.google.fi',
    'accounts.google.fr',
    'accounts.google.gr',
    'accounts.google.hu',
    'accounts.google.ie',
    'accounts.google.it',
    'accounts.google.nl',
    'accounts.google.no',
    'accounts.google.pl',
    'accounts.google.pt',
    'accounts.google.ro',
    'accounts.google.se',
    'accounts.youtube.com',
    'apis.google.com',
    'consent.google.com',
    'consent.youtube.com',
    'contacts.google.com',
    'content-autofill.googleapis.com',
    'gds.google.com',
    'google.com',
    'm.youtube.com',
    'myaccount.google.com',
    'ogs.google.com',
    'play.google.com',
    'ssl.gstatic.com',
    'www.google.com',
    'www.gstatic.com',
    'www.youtube.com',
    'youtube.com',
  ]);
  if (AUTH_HOSTS.has(location.hostname)) {
    function mountAuthBar() {
      if (!document.body || document.getElementById('redamp-auth-host')) return;
      document.documentElement.style.paddingTop = '42px';
      const host = document.createElement('div');
      host.id = 'redamp-auth-host';
      host.style.cssText = 'position:fixed;top:0;left:0;right:0;height:42px;z-index:2147483647;';
      document.body.appendChild(host);
      const shadow = host.attachShadow({ mode: 'open' });
      const st = document.createElement('style');
      st.textContent = `
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; user-select: none; }
        .bar {
          height: 42px; width: 100%; background: #000; border-bottom: 1px solid rgba(255,255,255,0.1);
          display: flex; align-items: center; justify-content: space-between; padding: 0 14px; color: #fff;
        }
        .back {
          border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.06); color: #fff;
          border-radius: 999px; padding: 5px 12px; font-size: 11.5px; font-weight: 600; cursor: pointer;
        }
        .back:hover { background: rgba(255,23,68,0.22); border-color: rgba(255,23,68,0.6); }
        .title { font-size: 11.5px; color: #a1a1aa; font-weight: 600; letter-spacing: 0.04em; }
        .dots { display: flex; align-items: center; gap: 8px; }
        .dot {
          width: 16px; height: 16px; border-radius: 50%; border: none; padding: 0; cursor: pointer;
          position: relative; display: inline-flex; align-items: center; justify-content: center;
          transition: transform 120ms ease, box-shadow 120ms ease;
        }
        .dot { isolation: isolate; overflow: hidden; }
        .dot svg { position: relative; z-index: 2; display: block; pointer-events: none; }
        .dot::before {
          content: ''; position: absolute; z-index: 0; left: 1px; top: 1px; width: 5px; height: 2.5px;
          border-radius: 50%; background: rgba(255,255,255,0.92); transform: rotate(-28deg); pointer-events: none;
        }
        .dot::after {
          content: ''; position: absolute; z-index: 1; inset: 0; border-radius: 50%; pointer-events: none;
          box-shadow: inset 0 1px 1px rgba(255,255,255,0.45), inset 0 -2px 3px rgba(0,0,0,0.28);
        }
        .dot.cls {
          color: #ffffff;
          background:
            radial-gradient(circle at 22% 14%, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0) 16%),
            radial-gradient(circle at 50% 120%, rgba(255,190,200,0.35) 0%, transparent 42%),
            radial-gradient(circle at 50% 58%, #ff4d6d 0%, #ff1744 46%, #8d0622 100%);
          box-shadow: 0 2px 3px rgba(0,0,0,0.45), 0 0 0 0.5px rgba(255,120,140,0.5);
        }
        .dot.max {
          color: #141418;
          background:
            radial-gradient(circle at 22% 12%, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0) 14%),
            radial-gradient(circle at 50% 120%, rgba(255,255,255,0.55) 0%, transparent 46%),
            radial-gradient(circle at 50% 58%, #ffffff 0%, #e6e6ec 50%, #b7b7c2 100%);
          box-shadow: 0 2px 3px rgba(0,0,0,0.35), 0 0 0 0.5px rgba(255,255,255,0.7);
        }
        .dot.min {
          color: #f7f7f8;
          background:
            radial-gradient(circle at 22% 12%, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0) 14%),
            radial-gradient(circle at 50% 120%, rgba(190,190,198,0.22) 0%, transparent 42%),
            radial-gradient(circle at 50% 58%, #6a6a74 0%, #3a3a42 52%, #1a1a20 100%);
          box-shadow: 0 2px 3px rgba(0,0,0,0.45), 0 0 0 0.5px rgba(255,255,255,0.28);
        }
        .dot:hover { transform: translateY(-0.5px); }
        .dot.cls:hover { box-shadow: 0 0 8px rgba(255,23,68,0.72), 0 2px 3px rgba(0,0,0,0.45); }
        .dot.max:hover { box-shadow: 0 0 8px rgba(255,255,255,0.55), 0 2px 3px rgba(0,0,0,0.35); }
        .dot.min:hover { box-shadow: 0 0 8px rgba(180,180,190,0.55), 0 2px 3px rgba(0,0,0,0.45); }
        .dot:active { transform: scale(0.94); }
        .dot:active::before { opacity: 0.35; }
        .dot:focus-visible { outline: 2px solid rgba(255,255,255,0.9); outline-offset: 2px; }
      `;
      shadow.appendChild(st);
      const authMaxBtn = h('button', {
        className: 'dot max', type: 'button', title: 'Maximize',
        onClick: () => postRustIpc({ cmd: 'win_maximize' }),
      }, [globeGlyph('max')]);
      window.__redampSetMaximized = (on) => {
        const maxed = Boolean(on);
        clearEl(authMaxBtn);
        authMaxBtn.appendChild(globeGlyph(maxed ? 'restore' : 'max'));
        authMaxBtn.title = maxed ? 'Restore' : 'Maximize';
      };
      const bar = h('div', { className: 'bar' }, [
        h('button', { className: 'back', type: 'button', text: '← Back to RedAmp', onClick: () => postRustIpc({ cmd: 'app_reload' }) }),
        h('span', { className: 'title', text: 'GOOGLE SIGN-IN · RETURNS TO REDAMP DSP' }),
        h('div', { className: 'dots' }, [
          h('button', { className: 'dot min', type: 'button', title: 'Minimize', onClick: () => postRustIpc({ cmd: 'win_minimize' }) }, [globeGlyph('min')]),
          authMaxBtn,
          h('button', { className: 'dot cls', type: 'button', title: 'Close', onClick: () => postRustIpc({ cmd: 'win_close' }) }, [globeGlyph('close')]),
        ]),
      ]);
      bar.addEventListener('pointerdown', (e) => {
        if (e.button === 0 && !e.target.closest('button')) postRustIpc({ cmd: 'win_drag' });
      });
      shadow.appendChild(bar);
    }
    function signInPageBlocked() {
      try {
        const host = location.hostname || '';
        if (host !== 'accounts.google.com' && host.indexOf('accounts.google.') !== 0) return false;
        const href = String(location.href || '');
        if (href.indexOf('/signin/rejected') !== -1) return true;
        // A real sign-in form has an identifier field. Never cover that page.
        if (document.querySelector('input[type="email"], input[type="password"], input[name="identifier"], #identifierId, input[type="tel"]')) {
          return false;
        }
        const root = document.body;
        if (!root) return false;
        const text = String(root.innerText || '').slice(0, 2000);
        return text.indexOf('This browser or app may not be secure') !== -1;
      } catch (_) {}
      return false;
    }

    let signInHelpDismissedHref = '';
    function mountSignInHelp() {
      if (signInHelpDismissedHref === location.href) return;
      if (!document.body || document.getElementById('redamp-signin-help')) return;
      const host = document.createElement('div');
      host.id = 'redamp-signin-help';
      host.style.cssText = 'position:fixed;top:42px;left:0;right:0;bottom:0;z-index:2147483646;';
      document.body.appendChild(host);
      const shadow = host.attachShadow({ mode: 'open' });
      const st = document.createElement('style');
      st.textContent = `
        * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
        .wrap {
          height: 100%; background: #000; color: #fff;
          display: flex; align-items: center; justify-content: center;
          padding: 28px 22px; overflow: auto;
        }
        .card {
          width: min(520px, 100%);
          border: 1px solid rgba(255,255,255,0.10);
          border-radius: 18px;
          padding: 26px 24px 22px;
          background: #0A0A0C;
          box-shadow: 0 0 0 1px rgba(255,23,68,0.28), 0 18px 50px rgba(0,0,0,0.45);
        }
        .kicker-row { display: flex; align-items: center; gap: 8px; }
        .mark {
          width: 8px; height: 8px; border-radius: 50%; background: #FF1744;
          box-shadow: 0 0 12px rgba(255,23,68,0.85);
        }
        .kicker { font-size: 11px; letter-spacing: 0.16em; font-weight: 700; color: #FF1744; }
        .title { font-size: 22px; font-weight: 700; letter-spacing: -0.02em; margin: 12px 0 10px; }
        .body { font-size: 13.5px; line-height: 1.5; color: #d4d4d8; margin: 0 0 12px; }
        ol { margin: 0 0 16px; padding-left: 18px; color: #e4e4e7; font-size: 13px; line-height: 1.45; }
        li { margin: 0 0 8px; }
        .row { display: flex; flex-wrap: wrap; gap: 8px; }
        button { cursor: pointer; }
        .primary {
          border: none; background: #FF1744; color: #fff;
          border-radius: 999px; padding: 9px 16px; font-size: 13px; font-weight: 700;
        }
        .primary:hover { filter: brightness(1.08); }
        .ghost {
          border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.06); color: #fff;
          border-radius: 999px; padding: 9px 16px; font-size: 13px; font-weight: 600;
        }
        .ghost:hover { background: rgba(255,23,68,0.18); border-color: rgba(255,23,68,0.55); }
        .note { font-size: 12px; line-height: 1.45; color: #a1a1aa; margin: 14px 0 0; }
      `;
      shadow.appendChild(st);
      const card = h('div', { className: 'card' }, [
        h('div', { className: 'kicker-row' }, [
          h('span', { className: 'mark' }),
          h('span', { className: 'kicker', text: 'REDAMP' }),
        ]),
        h('div', { className: 'title', text: 'Google blocked sign-in in this window' }),
        h('p', { className: 'body', text: 'This window is the stock Microsoft Edge WebView2. RedAmp does not pretend to be Chrome or Safari. Google sometimes refuses that embedded window and shows "This browser or app may not be secure."' }),
        h('p', { className: 'body', text: 'Sign in with your browser cannot log RedAmp in. There is no supported way to move that login into this window, and RedAmp will not read cookies from Edge, Chrome, or any other browser.' }),
        h('ol', {}, [
          h('li', { text: 'Try again. If a passkey or 2-step prompt appears, finish it in this window. That prompt is not the same as this security block.' }),
          h('li', { text: 'Or use Switch to YouTube to sign in. That opens the real YouTube Music page, where you sign in with YouTube\'s own controls.' }),
        ]),
        h('div', { className: 'row' }, [
          h('button', {
            className: 'primary', type: 'button', text: 'Try again',
            onClick: () => { window.location.reload(); },
          }),
          h('button', {
            className: 'ghost', type: 'button', text: 'Switch to YouTube to sign in',
            onClick: () => postRustIpc({ cmd: 'app_reload' }),
          }),
        ]),
        h('p', { className: 'note', text: 'Signing in on YouTube\'s page in this window is what keeps you signed in here.' }),
      ]);
      shadow.appendChild(h('div', { className: 'wrap' }, [card]));
    }

    function syncSignInHelp() {
      if (!document.body) return;
      if (signInPageBlocked()) mountSignInHelp();
      else {
        const el = document.getElementById('redamp-signin-help');
        if (el) el.remove();
      }
    }

    function bootAuthChrome() {
      mountAuthBar();
      syncSignInHelp();
      postRustIpc({ cmd: 'nav_ok' });
    }
    if (!window.__redampSignInWatch) {
      window.__redampSignInWatch = true;
      window.addEventListener('focus', bootAuthChrome);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) bootAuthChrome();
      });
      // Sign-in pages swap the form without a focus event. 2.5s is only the fallback.
      window.setInterval(bootAuthChrome, 2500);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootAuthChrome);
    else bootAuthChrome();
    return;
  }

  if (location.hostname !== 'music.youtube.com') return;
  if (window.__redampStudioMounted) return;
  window.__redampStudioMounted = true;

  const REDAMP = (window.__REDAMP__ = window.__REDAMP__ || {});
  const api = REDAMP.api;
  const dsp = REDAMP.dsp;
  let viz = REDAMP.viz || null;
  let miniViz = REDAMP.miniViz || null;
  window.__redampLazyReady = function () {
    viz = REDAMP.viz || viz;
    miniViz = REDAMP.miniViz || miniViz;
  };
  if (!api || !dsp) return;

  // Normal view keeps the real YouTube player on screen inside the pane.
  // Show YouTube and the ad pop-out reveal the full page under a 44px strip
  // and stop parking the player in the pane (one player, never a copy).
  let layoutVidPane = function () {};
  let invalidatePinCache = function () {};
  let finishAppViewReturn = function () {};
  let disconnectPinWatch = function () {};
  let armPinWatch = function () {};
  function installYouTubeFrameCss() {
    if (document.getElementById('redamp-hide-ytm')) return;
    const style = document.createElement('style');
    style.id = 'redamp-hide-ytm';
    style.textContent = `
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        width: 100vw !important;
        height: 100vh !important;
        overflow: hidden !important;
        background: #040407 !important;
      }
      /* Full app stays in the viewport. Everything except the player is
         visibility:hidden (descendants may turn visible again). */
      html.redamp-yt-hidden ytmusic-app {
        position: fixed !important;
        left: 0 !important;
        top: 0 !important;
        width: 100vw !important;
        height: 100vh !important;
        margin: 0 !important;
        opacity: 1 !important;
        visibility: visible !important;
        pointer-events: none !important;
        overflow: visible !important;
        transform: none !important;
        translate: none !important;
        scale: none !important;
        rotate: none !important;
        filter: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        perspective: none !important;
        will-change: auto !important;
        background: transparent !important;
        z-index: 2 !important;
        contain: none !important;
        content-visibility: visible !important;
        container-type: normal !important;
        clip-path: none !important;
        -webkit-clip-path: none !important;
        mask: none !important;
        -webkit-mask: none !important;
      }
      html.redamp-yt-hidden ytmusic-app * {
        visibility: hidden !important;
      }
      html.redamp-yt-hidden ytmusic-player,
      html.redamp-yt-hidden #player,
      html.redamp-yt-hidden #movie_player,
      html.redamp-yt-hidden .html5-video-player,
      html.redamp-yt-hidden .html5-video-container,
      html.redamp-yt-hidden .html5-video-container *,
      html.redamp-yt-hidden video.html5-main-video,
      html.redamp-yt-hidden video.video-stream,
      html.redamp-yt-hidden ytmusic-player img,
      html.redamp-yt-hidden #player img,
      html.redamp-yt-hidden #song-image,
      html.redamp-yt-hidden #song-image *,
      html.redamp-yt-hidden .song-media-controls,
      html.redamp-yt-hidden .song-media-controls *,
      html.redamp-yt-hidden #movie_player .ytp-chrome-bottom,
      html.redamp-yt-hidden #movie_player .ytp-chrome-bottom *,
      html.redamp-yt-hidden #movie_player .ytp-chrome-top,
      html.redamp-yt-hidden #movie_player .ytp-chrome-top *,
      html.redamp-yt-hidden #movie_player .ytp-chrome-controls,
      html.redamp-yt-hidden #movie_player .ytp-chrome-controls *,
      html.redamp-yt-hidden #movie_player .ytp-gradient-bottom,
      html.redamp-yt-hidden #movie_player .ytp-gradient-top,
      html.redamp-yt-hidden #movie_player .ytp-progress-bar-container,
      html.redamp-yt-hidden #movie_player .ytp-progress-bar-container *,
      html.redamp-yt-hidden #movie_player .ytp-ad-player-overlay,
      html.redamp-yt-hidden #movie_player .ytp-ad-player-overlay *,
      html.redamp-yt-hidden #movie_player .ytp-ad-module,
      html.redamp-yt-hidden #movie_player .ytp-ad-module *,
      html.redamp-yt-hidden #movie_player .video-ads,
      html.redamp-yt-hidden #movie_player .video-ads *,
      html.redamp-yt-hidden #movie_player .ytp-ad-badge,
      html.redamp-yt-hidden #movie_player .ytp-ad-badge *,
      html.redamp-yt-hidden #movie_player .ytp-ad-badge-text,
      html.redamp-yt-hidden #movie_player .ytp-ad-simple-ad-badge,
      html.redamp-yt-hidden #movie_player .ytp-ad-text,
      html.redamp-yt-hidden #movie_player .ytp-ad-text * {
        visibility: visible !important;
      }
      html.redamp-yt-hidden ytmusic-player,
      html.redamp-yt-hidden #player,
      html.redamp-yt-hidden #movie_player,
      html.redamp-yt-hidden video.html5-main-video,
      html.redamp-yt-hidden video.video-stream,
      html.redamp-yt-hidden #movie_player .ytp-chrome-bottom,
      html.redamp-yt-hidden #movie_player .ytp-chrome-controls {
        pointer-events: auto !important;
      }
      html.redamp-yt-hidden ytmusic-player#player,
      html.redamp-yt-hidden #player {
        position: fixed !important;
        left: var(--redamp-pane-x, 80px) !important;
        top: var(--redamp-pane-y, 80px) !important;
        width: var(--redamp-pane-w, 320px) !important;
        height: var(--redamp-pane-h, 180px) !important;
        min-width: 200px !important;
        min-height: 113px !important;
        max-width: none !important;
        max-height: none !important;
        margin: 0 !important;
        padding: 0 !important;
        right: auto !important;
        bottom: auto !important;
        box-sizing: border-box !important;
        aspect-ratio: auto !important;
        visibility: visible !important;
        pointer-events: auto !important;
        overflow: hidden !important;
        filter: none !important;
        backdrop-filter: none !important;
        background: #000000 !important;
        border-radius: 8px !important;
        z-index: 3 !important;
        contain: none !important;
      }
      /* Locked until the switch marks this one element free. The class sits on the
         player, not on html, so the unlock does not restyle the YouTube document. */
      html.redamp-yt-hidden ytmusic-player#player:not(.redamp-pane-free),
      html.redamp-yt-hidden #player:not(.redamp-pane-free) {
        opacity: 1 !important;
        transform: none !important;
        translate: none !important;
        scale: none !important;
        rotate: none !important;
      }
      html.redamp-yt-hidden #player-wrapper,
      html.redamp-yt-hidden #movie_player,
      html.redamp-yt-hidden .html5-video-player {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        right: auto !important;
        bottom: auto !important;
        width: var(--redamp-pane-w, 320px) !important;
        height: var(--redamp-pane-h, 180px) !important;
        min-width: 0 !important;
        min-height: 0 !important;
        max-width: none !important;
        max-height: none !important;
        margin: 0 !important;
        padding: 0 !important;
        box-sizing: border-box !important;
        aspect-ratio: auto !important;
        opacity: 1 !important;
        visibility: visible !important;
        overflow: hidden !important;
        transform: none !important;
        filter: none !important;
        background: #000000 !important;
        border-radius: 8px !important;
      }
      html.redamp-yt-hidden .html5-video-container {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        right: auto !important;
        bottom: auto !important;
        width: var(--redamp-pane-w, 320px) !important;
        height: var(--redamp-pane-h, 180px) !important;
        min-width: 0 !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        box-sizing: border-box !important;
        aspect-ratio: auto !important;
        transform: none !important;
      }
      html.redamp-yt-hidden video.html5-main-video,
      html.redamp-yt-hidden video.video-stream {
        display: block !important;
        visibility: visible !important;
        opacity: 1 !important;
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        right: auto !important;
        bottom: auto !important;
        width: var(--redamp-pane-w, 320px) !important;
        height: var(--redamp-pane-h, 180px) !important;
        min-width: 0 !important;
        min-height: 0 !important;
        margin: 0 !important;
        padding: 0 !important;
        box-sizing: border-box !important;
        aspect-ratio: auto !important;
        object-fit: contain !important;
        object-position: center center !important;
        transform: none !important;
      }
      html.redamp-yt-hidden #song-image,
      html.redamp-yt-hidden #thumbnail,
      html.redamp-yt-hidden #song-video {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        right: auto !important;
        bottom: auto !important;
        width: var(--redamp-pane-w, 320px) !important;
        height: var(--redamp-pane-h, 180px) !important;
        min-width: 0 !important;
        min-height: 0 !important;
        max-width: none !important;
        max-height: none !important;
        margin: 0 !important;
        padding: 0 !important;
        box-sizing: border-box !important;
        aspect-ratio: auto !important;
        transform: none !important;
        overflow: hidden !important;
      }
      html.redamp-yt-hidden #song-image img,
      html.redamp-yt-hidden #song-image yt-img-shadow,
      html.redamp-yt-hidden #thumbnail img,
      html.redamp-yt-hidden #song-video img {
        position: absolute !important;
        left: 0 !important;
        top: 0 !important;
        right: auto !important;
        bottom: auto !important;
        width: var(--redamp-pane-w, 320px) !important;
        height: var(--redamp-pane-h, 180px) !important;
        max-width: none !important;
        max-height: none !important;
        margin: 0 !important;
        padding: 0 !important;
        object-fit: cover !important;
        object-position: center center !important;
        transform: none !important;
      }
      html.redamp-yt-hidden ytmusic-player-page,
      html.redamp-yt-hidden ytmusic-player-page #content,
      html.redamp-yt-hidden ytmusic-player-page #main-panel,
      html.redamp-yt-hidden #player-page,
      html.redamp-yt-hidden #player-page #content,
      html.redamp-yt-hidden #player-page #main-panel,
      html.redamp-yt-hidden .song-media-controls {
        transform: none !important;
        translate: none !important;
        scale: none !important;
        rotate: none !important;
        filter: none !important;
        backdrop-filter: none !important;
        -webkit-backdrop-filter: none !important;
        perspective: none !important;
        will-change: auto !important;
        contain: none !important;
        content-visibility: visible !important;
        container-type: normal !important;
        clip-path: none !important;
        -webkit-clip-path: none !important;
        mask: none !important;
        -webkit-mask: none !important;
      }
      html.redamp-yt-hidden #movie_player .ytp-chrome-bottom,
      html.redamp-yt-hidden #movie_player .ytp-chrome-top,
      html.redamp-yt-hidden #movie_player .ytp-chrome-controls,
      html.redamp-yt-hidden #movie_player .ytp-gradient-bottom,
      html.redamp-yt-hidden #movie_player .ytp-gradient-top {
        opacity: 1 !important;
      }
      html.redamp-yt-hidden #movie_player .ytp-chrome-bottom {
        bottom: 0 !important;
      }
      html.redamp-yt-hidden tp-yt-iron-overlay-backdrop,
      html.redamp-yt-hidden tp-yt-paper-dialog,
      html.redamp-yt-hidden ytmusic-popup-container {
        visibility: hidden !important;
        pointer-events: none !important;
      }
      /* YouTube Premium offline/download controls. The download handler also cancels any save. */
      ytmusic-download-button-renderer,
      ytd-download-button-renderer,
      ytmusic-menu-service-item-download-renderer,
      button[aria-label="Download"],
      a[aria-label="Download"],
      a[download] {
        display: none !important;
        visibility: hidden !important;
        pointer-events: none !important;
      }
      #redamp-studio-host.redamp-switch-hold,
      #redamp-yt-bar.redamp-switch-hold {
        transition: none !important;
      }
      html.redamp-yt-open ytmusic-app {
        position: fixed !important;
        left: 0 !important;
        top: 44px !important;
        width: 100vw !important;
        height: calc(100vh - 44px) !important;
        visibility: visible !important;
        pointer-events: auto !important;
        overflow: auto !important;
        z-index: 1 !important;
      }
      html.redamp-yt-open ytmusic-app:not(.redamp-app-free) {
        opacity: 1 !important;
        transform: translateZ(0) !important;
      }
      #redamp-studio-host {
        transition: transform 0.42s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease;
      }
      html.redamp-yt-open #redamp-studio-host {
        transform: translateY(110%);
        opacity: 0;
        pointer-events: none;
      }
      #redamp-yt-bar {
        position: fixed;
        top: 0; left: 0; right: 0;
        height: 44px;
        z-index: 2147483647;
        transform: translateY(-110%);
        opacity: 0;
        pointer-events: none;
        transition: transform 0.38s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease;
      }
      html.redamp-yt-open #redamp-yt-bar {
        transform: translateY(0);
        opacity: 1;
        pointer-events: auto;
      }
      /* Phoenix cover for the mini/big window switch. Outside #redamp-studio-host so the
         video-pane clip-path cannot punch a hole through it. Layers are compositor-only:
         transform and opacity, no per-frame layout. The solid cover is the guarantee. */
      #redamp-mode-overlay {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 2147483647;
        background: transparent;
        pointer-events: none;
        overflow: hidden;
        visibility: hidden;
        opacity: 1;
      }
      #redamp-mode-overlay .mode-cover {
        position: absolute;
        inset: 0;
        background: #040407;
        opacity: 0;
        pointer-events: none;
        z-index: 1;
      }
      #redamp-mode-overlay .mode-smoke,
      #redamp-mode-overlay .mode-ember,
      #redamp-mode-overlay .mode-bloom,
      #redamp-mode-overlay .mode-bolt,
      #redamp-mode-overlay .mode-spark,
      #redamp-mode-overlay .mode-logo,
      #redamp-mode-overlay .mode-flash {
        position: absolute;
        left: 50%;
        top: 50%;
        margin: 0;
        padding: 0;
        border: 0;
        opacity: 0;
        pointer-events: none;
        transform: translate(-50%, -50%);
      }
      #redamp-mode-overlay .mode-smoke,
      #redamp-mode-overlay .mode-ember,
      #redamp-mode-overlay .mode-bloom,
      #redamp-mode-overlay .mode-bolt,
      #redamp-mode-overlay .mode-spark,
      #redamp-mode-overlay .mode-flash {
        pointer-events: none;
        image-rendering: auto;
      }
      #redamp-mode-overlay .mode-smoke { z-index: 2; }
      #redamp-mode-overlay .mode-ember { z-index: 3; }
      #redamp-mode-overlay .mode-bolt { z-index: 4; }
      #redamp-mode-overlay .mode-spark { z-index: 5; width: 18px; height: 18px; }
      #redamp-mode-overlay .mode-bloom { z-index: 6; }
      #redamp-mode-overlay .mode-logo {
        object-fit: contain;
        image-rendering: auto;
        z-index: 7;
      }
      #redamp-mode-overlay .mode-flash {
        left: 0; top: 0; width: 100%; height: 100%;
        transform: none;
        background: #fff;
        z-index: 8;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }
  installYouTubeFrameCss();
  document.addEventListener('DOMContentLoaded', installYouTubeFrameCss);
  document.documentElement.classList.add('redamp-yt-hidden');

  const ytGate = {
    adLatched: false,
    manual: false,
    clearTimer: null,
    resumeMini: false,
    modeSwitching: false,
  };
  let syncYtUi = function () {};
  let notifyUser = function () {};
  let ytToggleBtn = null;
  let miniYtBtn = null;
  let ytBarMsg = null;

  function ytPageOpen() {
    return ytGate.adLatched || ytGate.manual;
  }

  function applyYtGate() {
    const wasOpen = document.documentElement.classList.contains('redamp-yt-open');
    const open = ytPageOpen();
    document.documentElement.classList.toggle('redamp-yt-hidden', !open);
    document.documentElement.classList.toggle('redamp-yt-open', open);
    // Drop every pin latch before syncYtUi, which may start the mini restore
    // and pin the live player. Measuring happens after that, at rest.
    if (!open && wasOpen) {
      try { invalidatePinCache(); } catch (_) {}
    }
    try { syncYtUi(); } catch (_) {}
    if (!open && wasOpen) {
      try { finishAppViewReturn(); } catch (_) {}
    } else {
      try { layoutVidPane(); } catch (_) {}
    }
  }

  function toggleManualYouTube() {
    ytGate.manual = !ytGate.manual;
    applyYtGate();
  }

  function backToRedAmpFromBar() {
    const ad = ytGate.adLatched;
    ytGate.manual = false;
    applyYtGate();
    if (ad) notifyUser('Ad stays on screen until it ends');
  }

  function badgeTextIsAd(text) {
    const t = (text || '').replace(/\s+/g, ' ').trim();
    if (!t || t.length > 32) return false;
    return /^(ad|ads|sponsored|advertisement)$/i.test(t);
  }

  function elementShown(el) {
    if (!el || !el.isConnected) return false;
    const style = window.getComputedStyle(el);
    return style.display !== 'none' && style.visibility !== 'hidden';
  }

  function detectAdNow() {
    const player = document.querySelector('#movie_player, .html5-video-player');
    if (player && (player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting'))) {
      return true;
    }
    const overlay = document.querySelector('.ytp-ad-player-overlay');
    if (overlay && elementShown(overlay)) return true;
    const adModule = document.querySelector('.ytp-ad-module');
    if (adModule && elementShown(adModule) && adModule.childElementCount > 0) return true;
    const videoAds = document.querySelector('.video-ads');
    if (videoAds && elementShown(videoAds) && videoAds.childElementCount > 0) return true;
    const badges = document.querySelectorAll([
      '.ytp-ad-badge',
      '.ytp-ad-badge-text',
      '.ytp-ad-simple-ad-badge',
      '.ytp-ad-text',
      'ytmusic-player-bar .badge-shape-wiz__text',
      'ytmusic-player-bar .yt-spec-badge-shape__text',
      'ytmusic-player .badge-shape-wiz__text',
      'ytmusic-player-page .badge-shape-wiz__text',
    ].join(', '));
    for (const node of badges) {
      if (badgeTextIsAd(node.textContent)) return true;
    }
    return false;
  }

  function evaluateAd() {
    if (ytGate.modeSwitching) return;
    const raw = detectAdNow();
    if (raw) {
      if (ytGate.clearTimer) {
        clearTimeout(ytGate.clearTimer);
        ytGate.clearTimer = null;
      }
      if (!ytGate.adLatched) {
        ytGate.adLatched = true;
        try { dsp.setAdBypass(true); } catch (_) {}
        applyYtGate();
      }
    } else if (ytGate.adLatched && !ytGate.clearTimer) {
      const armLeave = () => {
        ytGate.clearTimer = setTimeout(() => {
          if (ytGate.modeSwitching) {
            armLeave();
            return;
          }
          ytGate.clearTimer = null;
          if (!detectAdNow()) {
            ytGate.adLatched = false;
            try { dsp.setAdBypass(false); } catch (_) {}
            applyYtGate();
          }
        }, 700);
      };
      armLeave();
    }
  }

  function startAdWatch() {
    if (window.__redampAdWatch) return;
    window.__redampAdWatch = true;
    let observed = null;
    let playerObserver = null;
    let adQueued = false;
    const queueEval = () => {
      if (ytGate.modeSwitching || adQueued) return;
      adQueued = true;
      requestAnimationFrame(() => {
        adQueued = false;
        if (!ytGate.modeSwitching) evaluateAd();
      });
    };
    const ensurePlayerWatch = () => {
      const player = document.querySelector('#movie_player, .html5-video-player');
      if (!player || player === observed) return;
      if (playerObserver) playerObserver.disconnect();
      observed = player;
      playerObserver = new MutationObserver(queueEval);
      playerObserver.observe(player, { attributes: true, attributeFilter: ['class'] });
      queueEval();
    };
    ensurePlayerWatch();
    // Class flips (ad-showing) are immediate. Badge text is not a class, so it is
    // rechecked slowly, and the player node is attached here if it was not in the DOM yet.
    setInterval(() => {
      if (!observed || !observed.isConnected) ensurePlayerWatch();
      else if (!ytGate.modeSwitching) evaluateAd();
    }, 2000);
  }

  function mountYouTubeBar() {
    if (!document.body || document.getElementById('redamp-yt-bar')) return;
    const barHost = document.createElement('div');
    barHost.id = 'redamp-yt-bar';
    document.body.appendChild(barHost);
    const barShadow = barHost.attachShadow({ mode: 'open' });
    const barStyle = document.createElement('style');
    barStyle.textContent = `
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
      .strip {
        height: 44px; width: 100%;
        display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 0 12px 0 12px;
        background: #000000;
        border-bottom: 1px solid rgba(255,23,68,0.5);
        box-shadow: 0 10px 28px rgba(0,0,0,0.55);
        color: #fff;
      }
      .left { display: flex; align-items: center; gap: 10px; min-width: 0; }
      .crest { width: 22px; height: 22px; border-radius: 6px; object-fit: cover; flex-shrink: 0; }
      .msg {
        font-size: 12.5px; font-weight: 650; letter-spacing: 0.01em;
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      }
      .back {
        flex-shrink: 0; border: 1px solid rgba(255,255,255,0.16);
        background: rgba(255,255,255,0.06); color: #fff; border-radius: 999px;
        padding: 6px 12px; font-size: 11.5px; font-weight: 700; cursor: pointer;
      }
      .back:hover { background: rgba(255,23,68,0.28); border-color: rgba(255,23,68,0.7); }
    `;
    barShadow.appendChild(barStyle);
    ytBarMsg = h('span', { className: 'msg', text: 'YouTube Music' });
    const backBtn = h('button', {
      className: 'back', type: 'button', text: 'Back to RedAmp',
      title: 'Back to RedAmp',
      onClick: () => backToRedAmpFromBar(),
    });
    barShadow.appendChild(h('div', { className: 'strip' }, [
      h('div', { className: 'left' }, [
        h('img', { className: 'crest', src: LOGO_URI, alt: '', draggable: 'false' }),
        ytBarMsg,
      ]),
      backBtn,
    ]));
  }

  // ── Immediate Capture-Phase Typing Guard (Registered at document_start BEFORE YouTube Music!) ──
  // Guarantees typing Space, K, M, J, L, etc. in RedAmp inputs NEVER reaches YouTube's global hotkeys!
  function isTypingTarget(e) {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    for (const el of path) {
      if (!el || !el.tagName) continue;
      const tag = el.tagName.toUpperCase();
      if (tag === 'TEXTAREA' || el.isContentEditable) return el;
      if (tag === 'INPUT') {
        const t = (el.type || 'text').toLowerCase();
        if (t !== 'range' && t !== 'button' && t !== 'checkbox' && t !== 'radio' && t !== 'submit') return el;
      }
    }
    return null;
  }

  ['keydown', 'keypress', 'keyup'].forEach((evtName) => {
    window.addEventListener(evtName, (e) => {
      if (document.documentElement.classList.contains('redamp-yt-open')) return;
      const typingEl = isTypingTarget(e);
      if (!typingEl) return;
      if (evtName === 'keydown' && e.key === 'Escape') {
        typingEl.blur?.();
      }
      // Block YouTube Music's capture & bubble listeners completely while allowing native typing & Enter submit!
      e.stopImmediatePropagation();
    }, true);
  });

  // ── Full Studio UI Stylesheet (Shadow DOM Isolated) ─────────────────────
  const uiCss = `
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', sans-serif; user-select: none; }

    /* Frameless Window Resize Handles */
    .rz { pointer-events: auto; position: fixed; z-index: 999; }
    .rz-n { top: 0; left: 8px; right: 8px; height: 5px; cursor: ns-resize; }
    .rz-s { bottom: 0; left: 8px; right: 8px; height: 5px; cursor: ns-resize; }
    .rz-w { left: 0; top: 8px; bottom: 8px; width: 5px; cursor: ew-resize; }
    .rz-e { right: 0; top: 8px; bottom: 8px; width: 5px; cursor: ew-resize; }
    .rz-nw { top: 0; left: 0; width: 10px; height: 10px; cursor: nwse-resize; }
    .rz-ne { top: 0; right: 0; width: 10px; height: 10px; cursor: nesw-resize; }
    .rz-sw { bottom: 0; left: 0; width: 10px; height: 10px; cursor: nesw-resize; }
    .rz-se { bottom: 0; right: 0; width: 10px; height: 10px; cursor: nwse-resize; }

    /* Root App Shell */
    .shell {
      position: fixed; inset: 0; background: #000000; color: #ffffff;
      display: grid;
      grid-template-rows: 54px 1fr auto;
      grid-template-columns: 68px 1fr;
      overflow: hidden;
    }
    .shell.viz-fullscreen .topbar,
    .shell.viz-fullscreen .rail,
    .shell.viz-fullscreen .dock { display: none !important; }
    .shell.viz-fullscreen .stage-wrap { grid-column: 1 / -1; grid-row: 1 / -1; }
    .shell.viz-fullscreen .viz-stage.hud-idle,
    .shell.viz-fullscreen .viz-stage.hud-idle * { cursor: none !important; }
    .shell.mini-mode .topbar,
    .shell.mini-mode .rail,
    .shell.mini-mode .stage-wrap,
    .shell.mini-mode .dock { display: none !important; }
    .shell.mini-mode { display: block; background: #040407; }
    .shell.mode-switching,
    .shell.mode-switching * { transition: none !important; }
    .mode-switch-mask {
      display: none; position: fixed; inset: 0; z-index: 420;
      background: #040407; background-image: none; pointer-events: none;
    }
    .mode-switch-mask.on { display: block; }

    /* Chrome Phoenix Pulse OLED Cyber-Deck (528x324 / 528x574 with search) */
    .mini-deck {
      display: none; position: fixed; inset: 0; flex-direction: column;
      background:
        radial-gradient(ellipse 90% 60% at 18% 45%, rgba(255,23,68,0.18) 0%, rgba(0,0,0,0) 64%),
        radial-gradient(ellipse 70% 55% at 88% 15%, rgba(255,80,120,0.1) 0%, rgba(0,0,0,0) 60%),
        linear-gradient(155deg, #1b1b24 0%, #0b0b10 30%, #110d14 58%, #040406 100%);
      border: 1px solid rgba(255,255,255,0.12);
      border-top: 1.5px solid rgba(255,48,92,0.75);
      box-shadow:
        inset 0 1px 0 rgba(255,255,255,0.18),
        inset 0 0 36px rgba(0,0,0,0.9),
        inset 0 -1px 0 rgba(255,23,68,0.22);
      overflow: hidden; z-index: 90;
    }
    .mini-deck::before {
      content: ''; position: absolute; top: 0; left: 10%; right: 10%; height: 2px; pointer-events: none; z-index: 5;
      background: linear-gradient(90deg, transparent 0%, #FF1744 25%, #ff99b0 50%, #FF1744 75%, transparent 100%);
      box-shadow: 0 0 14px rgba(255,23,68,0.9), 0 0 28px rgba(255,23,68,0.5);
    }
    .mini-deck.bypassed::before {
      background: linear-gradient(90deg, transparent, #a1a1aa, transparent);
      box-shadow: none;
    }
    .mini-ambient {
      position: absolute; inset: -16px; background-size: cover; background-position: center;
      filter: blur(28px) saturate(1.5) brightness(0.28); opacity: 0.55; pointer-events: none; z-index: 0;
      transition: background-image 0.5s ease;
    }
    .mini-chrome-slash {
      position: absolute; top: 62px; right: -24px; width: 170px; height: 2px; pointer-events: none; z-index: 1;
      transform: rotate(-18deg);
      background: linear-gradient(90deg, transparent, rgba(255,255,255,0.26) 45%, rgba(255,23,68,0.65) 75%, transparent);
    }
    .shell.mini-mode .mini-deck { display: flex; }
    .mini-head, .mini-body, .mini-seek-wrap, .mini-controls, .mini-search-panel { position: relative; z-index: 2; }

    .mini-drag-strip {
      height: 16px; flex: 0 0 16px; display: flex; align-items: center; justify-content: center;
      cursor: grab; position: relative; z-index: 6; user-select: none;
      background: linear-gradient(180deg, rgba(255,255,255,0.07) 0%, rgba(8,8,12,0.28) 100%);
      border-bottom: 1px solid rgba(255,255,255,0.06);
    }
    .mini-drag-strip:hover {
      background: linear-gradient(180deg, rgba(255,23,68,0.28) 0%, rgba(70,0,16,0.34) 100%);
    }
    .mini-drag-strip:active { cursor: grabbing; }
    .mini-drag-grip {
      width: 46px; height: 8px; pointer-events: none;
      background-image: radial-gradient(circle, rgba(255,255,255,0.62) 1px, transparent 1.25px);
      background-size: 8px 4px; background-position: center; background-repeat: repeat;
    }
    .mini-drag-strip:hover .mini-drag-grip {
      background-image: radial-gradient(circle, #ffffff 1.25px, transparent 1.45px);
    }
    .mini-head {
      height: 38px; flex: 0 0 38px; display: flex; align-items: center; justify-content: space-between;
      padding: 0 10px 0 8px; gap: 6px; cursor: default;
      background: linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(16,16,22,0.55) 55%, rgba(0,0,0,0.55) 100%);
      border-bottom: 1px solid rgba(255,255,255,0.09);
      box-shadow: 0 2px 10px rgba(0,0,0,0.55);
    }
    .mini-head button { cursor: pointer; }
    .mini-brand {
      display: flex; align-items: center; gap: 7px; cursor: pointer; padding: 2px 6px 2px 2px; border-radius: 8px;
      border: 0; background: transparent; color: inherit; font: inherit; text-align: left;
      transition: background 0.14s;
    }
    .mini-brand:hover { background: rgba(255,255,255,0.1); }
    .mini-brand:focus-visible { outline: 2px solid rgba(255,255,255,0.9); outline-offset: 2px; }
    .mini-crest {
      height: 28px; width: auto; display: block;
      filter: drop-shadow(0 0 9px rgba(255,23,68,0.65));
    }
    .mini-word {
      font-size: 12px; font-weight: 900; letter-spacing: 0.13em; text-transform: uppercase;
      display: inline-flex; align-items: center; gap: 6px;
    }
    .mini-led-tag {
      font-family: ui-monospace, Consolas, monospace; font-size: 8px; font-weight: 800;
      padding: 2px 6px; border-radius: 4px; letter-spacing: 0.1em;
      background: linear-gradient(180deg, rgba(255,23,68,0.28), rgba(140,0,30,0.28));
      border: 1px solid rgba(255,75,112,0.52); color: #ff9cb0;
      box-shadow: 0 0 10px rgba(255,23,68,0.28);
    }
    .mini-head-tools { display: flex; align-items: center; gap: 5px; }
    .mini-tool-btn {
      height: 24px; min-width: 24px; padding: 0 7px; border-radius: 7px;
      border: 1px solid rgba(255,255,255,0.12);
      background: linear-gradient(180deg, rgba(255,255,255,0.09) 0%, rgba(255,255,255,0.025) 100%);
      color: #c4c4cc; font-size: 9.5px; font-weight: 800; letter-spacing: 0.06em;
      cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 4px;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.12), 0 2px 5px rgba(0,0,0,0.55);
      transition: all 0.14s;
    }
    .mini-tool-btn:hover { background: rgba(255,255,255,0.16); color: #fff; border-color: rgba(255,255,255,0.24); }
    .mini-tool-btn.active {
      background: linear-gradient(180deg, rgba(255,35,78,0.38), rgba(175,8,40,0.35));
      border-color: rgba(255,85,120,0.75); color: #fff;
      box-shadow: 0 0 12px rgba(255,23,68,0.45), inset 0 1px 0 rgba(255,255,255,0.25);
    }
    .mini-dsp-dot { width: 5.5px; height: 5.5px; border-radius: 50%; background: #FF1744; box-shadow: 0 0 7px #FF1744, 0 0 12px #FF1744; }
    .mini-deck.bypassed .mini-dsp-dot { background: #71717a; box-shadow: none; }
    .mini-dots { display: flex; align-items: center; gap: 6px; margin-left: 4px; }
    .mini-dots .mac-dot { width: 14px; height: 14px; }

    /* Chamfered Chrome & Molten Ruby OLED Stereo Display Bay */
    .mini-body {
      flex: 1; min-height: 0; display: flex; align-items: center; gap: 10px;
      padding: 8px 10px 4px; cursor: default;
    }
    .mini-body button, .mini-body .mini-meter-wrap, .mini-body .mini-viz-switch { cursor: pointer; }
    .mini-vid-slot { flex: 0 0 auto; pointer-events: none; }
    .mini-art-frame {
      position: relative; width: 88px; height: 88px; flex-shrink: 0; padding: 2.5px;
      clip-path: polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px);
      background: linear-gradient(135deg, #ffffff 0%, #8a8a98 22%, #FF1744 55%, #3a0815 80%, #c8c8d4 100%);
      filter: drop-shadow(0 6px 18px rgba(0,0,0,0.9)) drop-shadow(0 0 14px rgba(255,23,68,0.38));
    }
    .mini-deck.bypassed .mini-art-frame {
      background: linear-gradient(135deg, #a1a1aa 0%, #3f3f46 50%, #71717a 100%);
      filter: drop-shadow(0 6px 14px rgba(0,0,0,0.85));
    }
    .mini-art,
    .mini-art[hidden] {
      display: none !important; position: absolute !important; width: 0 !important; height: 0 !important;
      overflow: hidden !important; pointer-events: none !important; visibility: hidden !important;
    }
    .mini-lcd {
      position: relative; flex: 1; min-width: 0; height: 96px; padding: 7px 10px 6px;
      clip-path: polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 10px 100%, 0 calc(100% - 10px));
      background:
        repeating-linear-gradient(0deg, rgba(255,255,255,0.022) 0px, rgba(255,255,255,0.022) 1px, transparent 1px, transparent 3px),
        radial-gradient(ellipse 90% 80% at 50% 70%, rgba(255,23,68,0.14) 0%, rgba(6,5,10,0.96) 72%);
      border: 1px solid rgba(255,255,255,0.12);
      box-shadow: inset 0 4px 16px rgba(0,0,0,0.96), inset 0 0 22px rgba(255,23,68,0.1);
      display: flex; flex-direction: column; justify-content: space-between; overflow: hidden;
    }
    .mini-lcd-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
    .mini-lcd-meta { min-width: 0; flex: 1; }
    .mini-lcd-right { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; flex-shrink: 0; }
    .mini-title {
      font-size: 13px; font-weight: 850; color: #ffffff; line-height: 1.2;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      text-shadow: 0 0 12px rgba(255,255,255,0.3);
    }
    .mini-artist {
      font-size: 10.5px; font-weight: 600; color: #b4b4c0; margin-top: 2px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .mini-clock {
      font-family: ui-monospace, Consolas, monospace; font-size: 9.5px; font-weight: 800;
      color: #ff6b8a; letter-spacing: 0.04em; font-variant-numeric: tabular-nums; flex-shrink: 0;
      text-shadow: 0 0 10px rgba(255,23,68,0.8);
      background: rgba(255,23,68,0.14);
      border: 1px solid rgba(255,55,95,0.38); border-radius: 5px; padding: 1.5px 5px; line-height: 1.15;
    }
    .mini-deck.bypassed .mini-clock { color: #a1a1aa; text-shadow: none; background: rgba(255,255,255,0.05); border-color: rgba(255,255,255,0.12); }
    .mini-meter-wrap {
      position: relative; height: 42px; width: 100%; border-radius: 6px; overflow: hidden; cursor: pointer;
      background: linear-gradient(180deg, rgba(0,0,0,0.78) 0%, rgba(16,4,9,0.74) 50%, rgba(0,0,0,0.84) 100%);
      border: 1px solid rgba(255,255,255,0.07); transition: border-color 0.14s;
    }
    .mini-meter-wrap:hover { border-color: rgba(255,55,95,0.42); }
    .mini-lcd-canvas { width: 100%; height: 100%; display: block; }
    .mini-viz-switch {
      display: inline-flex; align-items: center; gap: 1px;
      padding: 1px 2.5px; border-radius: 5px;
      background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.11);
      transition: border-color 0.14s, background 0.14s;
    }
    .mini-viz-switch:hover {
      background: rgba(255,23,68,0.14); border-color: rgba(255,55,95,0.48);
    }
    .mini-viz-nav {
      width: 13px; height: 13px; border-radius: 4px; border: none; background: transparent;
      color: #c4c4cc; font-size: 10.5px; line-height: 1; font-weight: 800; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center; padding: 0;
    }
    .mini-viz-nav:hover { color: #fff; background: rgba(255,23,68,0.42); }
    .mini-viz-label {
      font-family: ui-monospace, Consolas, monospace; font-size: 7.5px; font-weight: 800;
      letter-spacing: 0.07em; color: #ff9cb0; padding: 0 3px; user-select: none; line-height: 1.1;
    }
    .mini-deck.bypassed .mini-viz-label { color: #a1a1aa; }

    /* White-Hot Plasma Laser Seek Track */
    .mini-seek-wrap {
      height: 12px; flex-shrink: 0; padding: 0 13px; display: flex; align-items: center; cursor: pointer;
    }
    .mini-seek-track {
      position: relative; width: 100%; height: 3.5px; border-radius: 99px;
      background: rgba(255,255,255,0.13); transition: height 0.14s;
    }
    .mini-seek-wrap:hover .mini-seek-track { height: 5px; }
    .mini-seek-fill {
      position: relative; height: 100%; width: 0%; border-radius: 99px;
      background: linear-gradient(90deg, #b80028 0%, #FF1744 55%, #ff6b8b 85%, #ffffff 100%);
      box-shadow: 0 0 12px rgba(255,23,68,0.95), 0 0 26px rgba(255,23,68,0.52);
    }
    .mini-deck.bypassed .mini-seek-fill { background: linear-gradient(90deg, #52525b, #a1a1aa); box-shadow: none; }
    .mini-seek-dot {
      position: absolute; right: -5px; top: 50%; transform: translateY(-50%) scale(0);
      width: 11px; height: 11px; border-radius: 50%; background: #fff; border: 2px solid #FF1744;
      box-shadow: 0 0 12px #FF1744, 0 0 22px rgba(255,23,68,0.8); transition: transform 0.12s;
    }
    .mini-seek-wrap:hover .mini-seek-dot, .mini-seek-wrap.dragging .mini-seek-dot { transform: translateY(-50%) scale(1); }

    /* Machined Recessed Chrome Hardware Transport Bay */
    .mini-controls {
      height: 54px; flex-shrink: 0; margin: 0 10px 6px; padding: 0 10px; border-radius: 13px;
      background: linear-gradient(180deg, rgba(255,255,255,0.05) 0%, rgba(8,8,12,0.88) 45%, rgba(4,4,7,0.95) 100%);
      border: 1px solid rgba(255,255,255,0.09);
      box-shadow: inset 0 2px 8px rgba(0,0,0,0.82), 0 1px 0 rgba(255,255,255,0.06);
      display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px;
    }
    .mini-ctl-left { display: flex; align-items: center; gap: 4px; }
    .mini-ctl-center { display: flex; align-items: center; justify-content: center; gap: 9px; }
    .mini-ctl-right { display: flex; align-items: center; justify-content: flex-end; gap: 5px; }
    .mini-btn {
      width: 27px; height: 27px; border-radius: 50%;
      border: 1px solid rgba(255,255,255,0.09);
      background: linear-gradient(180deg, rgba(255,255,255,0.07), rgba(255,255,255,0.015));
      color: #a1a1aa; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.09);
      transition: all 0.14s;
    }
    .mini-btn:hover { background: rgba(255,255,255,0.16); color: #fff; border-color: rgba(255,255,255,0.22); }
    .mini-btn.active {
      color: #FF2E58; border-color: rgba(255,45,88,0.58); background: rgba(255,23,68,0.18);
      box-shadow: 0 0 10px rgba(255,23,68,0.32);
    }
    .mini-skip {
      width: 32px; height: 32px; border-radius: 50%;
      border: 1px solid rgba(255,255,255,0.16);
      background: linear-gradient(180deg, #2a2a34 0%, #15151c 55%, #0c0c10 100%);
      color: #f4f4f5; cursor: pointer; display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.72), inset 0 1px 0 rgba(255,255,255,0.22);
      transition: all 0.14s;
    }
    .mini-skip:hover {
      background: linear-gradient(180deg, #3a3a48 0%, #1f1f29 100%);
      border-color: rgba(255,255,255,0.3); color: #fff; transform: scale(1.07);
    }
    .mini-play {
      width: 42px; height: 42px; border-radius: 50%; border: 1.2px solid rgba(255,155,178,0.72);
      background:
        radial-gradient(circle at 35% 20%, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0) 46%),
        linear-gradient(180deg, #FF3B66 0%, #E01138 52%, #990420 100%);
      color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center;
      box-shadow:
        0 0 0 3px rgba(255,23,68,0.22),
        0 6px 22px rgba(255,23,68,0.7),
        inset 0 1.2px 1.2px rgba(255,255,255,0.52),
        inset 0 -2px 4px rgba(95,0,18,0.72);
      transition: transform 0.14s, filter 0.14s, box-shadow 0.14s;
    }
    .mini-play:hover {
      transform: scale(1.08); filter: brightness(1.1);
      box-shadow: 0 0 0 4px rgba(255,23,68,0.32), 0 8px 28px rgba(255,23,68,0.88), inset 0 1.2px 1.2px rgba(255,255,255,0.6);
    }
    .mini-play:active { transform: scale(0.95); }
    .mini-vol { width: 66px !important; }
    .mini-vol-pct { font-family: ui-monospace, Consolas, monospace; font-size: 9.5px; color: #9a9aa6; width: 26px; text-align: right; }

    /* Mini Slide-Down 3-Tab Drawer (Search | Up Next | Lyrics) */
    .mini-search-panel {
      display: none; flex: 1; min-height: 0; flex-direction: column;
      border-top: 1px solid rgba(255,45,88,0.25);
      background: linear-gradient(180deg, rgba(10,10,16,0.96) 0%, rgba(4,4,7,0.99) 100%);
      padding: 8px 11px 10px; gap: 7px;
    }
    .mini-deck.search-open .mini-search-panel { display: flex; }
    .mini-drawer-tabs {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; flex-shrink: 0;
    }
    .mini-tab-btn {
      height: 24px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.09);
      background: rgba(255,255,255,0.035); color: #a1a1aa; font-size: 10px; font-weight: 800;
      letter-spacing: 0.05em; text-transform: uppercase; cursor: pointer; transition: all 0.14s;
    }
    .mini-tab-btn:hover { background: rgba(255,255,255,0.1); color: #fff; }
    .mini-tab-btn.active {
      background: linear-gradient(180deg, rgba(255,35,78,0.34), rgba(165,8,40,0.3));
      border-color: rgba(255,75,112,0.65); color: #fff;
      box-shadow: 0 0 10px rgba(255,23,68,0.28);
    }
    .mini-res-row.playing {
      background: rgba(255,23,68,0.16); border-color: rgba(255,45,88,0.38);
    }
    .mini-res-row.playing .mini-res-title { color: #ff6b8b; }
    .mini-lyrics-box {
      padding: 6px 8px; font-size: 12px; line-height: 1.65; color: #e4e4e7;
      white-space: pre-wrap; user-select: text;
    }
    .mini-lyrics-src {
      margin-top: 10px; font-size: 10px; color: #71717a; border-top: 1px solid rgba(255,255,255,0.07); padding-top: 6px;
    }
    .mini-search-form { position: relative; display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .mini-search-input {
      flex: 1; height: 32px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.14);
      background: #0d0d14; color: #fff; font-size: 12px; padding: 0 32px 0 32px; outline: none; user-select: text;
      box-shadow: inset 0 2px 6px rgba(0,0,0,0.75);
    }
    .mini-search-input:focus { border-color: rgba(255,23,68,0.75); box-shadow: 0 0 0 3px rgba(255,23,68,0.18), inset 0 2px 6px rgba(0,0,0,0.75); }
    .mini-search-results {
      flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 2px;
      padding-right: 2px;
    }
    .mini-search-results::-webkit-scrollbar { width: 4px; }
    .mini-search-results::-webkit-scrollbar-thumb { background: rgba(255,23,68,0.35); border-radius: 99px; }
    .mini-res-row {
      display: flex; align-items: center; gap: 9px; padding: 6px 8px; border-radius: 10px;
      border: 1px solid transparent; background: transparent; color: #f4f4f5; cursor: pointer; text-align: left;
      width: 100%; transition: background 0.12s, border-color 0.12s;
    }
    .mini-res-row:hover { background: rgba(255,23,68,0.18); border-color: rgba(255,45,88,0.32); }
    .mini-res-art { width: 34px; height: 34px; border-radius: 7px; object-fit: cover; flex-shrink: 0; background: #141418; }
    .mini-res-meta { min-width: 0; flex: 1; }
    .mini-res-title { font-size: 12px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mini-res-sub { font-size: 10px; color: #8e8e93; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mini-res-dur { font-family: ui-monospace, monospace; font-size: 9.5px; color: #71717a; flex-shrink: 0; }
    .mini-res-empty { padding: 26px 12px; text-align: center; font-size: 11.5px; color: #71717a; }

    /* ── Void-Black Top Bar ── */
    .topbar {
      grid-column: 1 / -1; grid-row: 1;
      background: #000000;
      border-bottom: 1px solid rgba(255,255,255,0.06);
      display: grid; grid-template-columns: 200px 1fr auto;
      align-items: center; padding: 0 16px 0 12px; gap: 12px; z-index: 60;
    }
    .brand-lockup {
      display: flex; align-items: center; gap: 9px; cursor: pointer; width: fit-content;
      padding: 2px 6px 2px 2px; border-radius: 10px; border: 0; background: transparent; color: inherit;
      font: inherit; text-align: left;
      transition: transform 0.16s ease, filter 0.16s ease;
    }
    .brand-lockup:hover { transform: scale(1.03); filter: brightness(1.08); }
    .brand-lockup:focus-visible { outline: 2px solid rgba(255,255,255,0.9); outline-offset: 2px; }
    .brand-crest {
      height: 42px; width: auto; object-fit: contain; display: block;
      background: transparent; filter: drop-shadow(0 0 10px rgba(255,23,68,0.42));
    }
    .brand-name {
      display: inline-flex; align-items: baseline; font-size: 16px; font-weight: 900;
      letter-spacing: 0.11em; line-height: 1; text-transform: uppercase;
    }
    .brand-red {
      background: linear-gradient(180deg, #FF5577 0%, #FF1744 52%, #C40029 100%);
      -webkit-background-clip: text; background-clip: text; color: transparent;
      filter: drop-shadow(0 0 8px rgba(255,23,68,0.45));
    }
    .brand-amp {
      background: linear-gradient(180deg, #FFFFFF 0%, #D4D4DC 55%, #8E8E9A 100%);
      -webkit-background-clip: text; background-clip: text; color: transparent;
    }

    .top-center { display: flex; align-items: center; justify-content: center; gap: 8px; min-width: 0; }
    .nav-arrow {
      width: 28px; height: 28px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.07);
      background: rgba(255,255,255,0.03); color: #8e8e93; cursor: pointer; flex-shrink: 0;
      display: flex; align-items: center; justify-content: center; transition: all 0.14s;
    }
    .nav-arrow:hover:not(:disabled) { background: rgba(255,255,255,0.1); color: #fff; }
    .nav-arrow:disabled { opacity: 0.28; cursor: default; }

    .search-form { flex: 1; max-width: 440px; position: relative; display: flex; align-items: center; }
    .search-icon { position: absolute; left: 12px; color: #636366; pointer-events: none; display: flex; }
    .search-input {
      width: 100%; height: 34px; padding: 0 34px 0 36px; border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.09); background: #0c0c0f;
      color: #fff; font-size: 12.5px; outline: none; user-select: text;
      transition: border-color 0.16s, background 0.16s, box-shadow 0.16s;
    }
    .search-input::placeholder { color: #636366; }
    .search-input:focus { background: #141418; border-color: rgba(255,23,68,0.58); box-shadow: 0 0 0 3px rgba(255,23,68,0.14); }
    .search-clear {
      position: absolute; right: 8px; width: 20px; height: 20px; border-radius: 50%; border: none;
      background: rgba(255,255,255,0.1); color: #a1a1aa; cursor: pointer;
      display: none; align-items: center; justify-content: center; font-size: 11px;
    }
    .search-clear.show { display: flex; }
    .search-clear:hover { background: rgba(255,23,68,0.3); color: #fff; }
    .search-dropdown {
      position: absolute; top: calc(100% + 7px); left: 0; right: 0; z-index: 110;
      background: rgba(12,12,16,0.98); border: 1px solid rgba(255,255,255,0.12);
      border-radius: 15px; padding: 6px; display: none; flex-direction: column; gap: 2px;
      box-shadow: 0 20px 50px rgba(0,0,0,0.92), 0 0 24px rgba(255,23,68,0.12);
      max-height: 360px; overflow-y: auto;
    }
    .search-dropdown.open { display: flex; }
    .sdrop-head {
      display: flex; align-items: center; justify-content: space-between;
      padding: 4px 10px 4px; font-size: 10px; font-weight: 700; letter-spacing: 0.06em;
      text-transform: uppercase; color: #71717a;
    }
    .sdrop-clear {
      border: none; background: transparent; color: #8e8e93; font-size: 10px; font-weight: 600;
      cursor: pointer; padding: 2px 5px; border-radius: 5px;
    }
    .sdrop-clear:hover { color: #FF4569; background: rgba(255,23,68,0.12); }
    .sdrop-item {
      display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 10px;
      border: none; background: transparent; color: #e4e4e7; cursor: pointer; text-align: left;
      font-size: 12.5px; transition: background 0.12s; width: 100%;
    }
    .sdrop-item:hover, .sdrop-item.active { background: rgba(255,23,68,0.18); color: #fff; }
    .sdrop-thumb { width: 32px; height: 32px; border-radius: 6px; object-fit: cover; flex-shrink: 0; background: #141418; }
    .sdrop-thumb.round { border-radius: 50%; }
    .sdrop-text { flex: 1; min-width: 0; }
    .sdrop-title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sdrop-sub { font-size: 11px; color: #8e8e93; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sdrop-del {
      border: none; background: transparent; color: #71717a; cursor: pointer;
      width: 20px; height: 20px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      font-size: 13px; flex-shrink: 0;
    }
    .sdrop-del:hover { background: rgba(255,255,255,0.12); color: #fff; }

    .top-right { display: flex; align-items: center; justify-content: flex-end; gap: 14px; }
    .yt-switch {
      display: flex; align-items: center; height: 28px;
      border: 1px solid rgba(255,23,68,0.5);
      background: linear-gradient(180deg, rgba(255,23,68,0.36), rgba(150,8,36,0.3));
      color: #fff; border-radius: 999px; padding: 0 12px;
      font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap;
      box-shadow: 0 0 14px rgba(255,23,68,0.22);
      transition: filter 0.14s, border-color 0.14s;
    }
    .yt-switch:hover { filter: brightness(1.08); border-color: rgba(255,23,68,0.8); }
    .yt-switch[hidden] { display: none !important; }
    .yt-switch-short { display: none; }
    @media (max-width: 1180px) {
      .yt-switch-long { display: none; }
      .yt-switch-short { display: inline; }
    }
    .yt-toggle {
      display: flex; align-items: center; gap: 6px; height: 28px;
      border: 1px solid rgba(255,255,255,0.11); background: rgba(255,255,255,0.04);
      color: #e4e4e7; border-radius: 999px; padding: 0 10px 0 8px;
      font-size: 11px; font-weight: 700; letter-spacing: 0.03em; cursor: pointer;
      transition: border-color 0.14s, background 0.14s, color 0.14s, box-shadow 0.14s;
      white-space: nowrap;
    }
    .yt-toggle:hover { border-color: rgba(255,23,68,0.55); background: rgba(224,17,56,0.18); color: #fff; }
    .yt-toggle.on {
      border-color: rgba(255,23,68,0.72);
      background: linear-gradient(180deg, rgba(255,23,68,0.4), rgba(150,8,36,0.34));
      color: #fff;
      box-shadow: 0 0 14px rgba(255,23,68,0.35);
    }
    .empty-actions { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }

    .mac-controls { display: flex; align-items: center; gap: 8px; padding-right: 2px; }
    .mac-dot {
      width: 16px; height: 16px; border-radius: 50%; border: none; cursor: pointer; padding: 0;
      position: relative; isolation: isolate; overflow: hidden;
      display: inline-flex; align-items: center; justify-content: center;
      transition: transform 120ms ease, box-shadow 120ms ease;
    }
    .mac-dot svg { position: relative; z-index: 2; display: block; opacity: 1; pointer-events: none; }
    .mac-dot::before {
      content: ''; position: absolute; z-index: 0; left: 1px; top: 1px; width: 5px; height: 2.5px;
      border-radius: 50%; background: rgba(255,255,255,0.92); transform: rotate(-28deg); pointer-events: none;
    }
    .mac-dot::after {
      content: ''; position: absolute; z-index: 1; inset: 0; border-radius: 50%; pointer-events: none;
      box-shadow: inset 0 1px 1px rgba(255,255,255,0.45), inset 0 -2px 3px rgba(0,0,0,0.28);
    }
    .mac-dot.mac-cls {
      color: #ffffff;
      background:
        radial-gradient(circle at 22% 14%, rgba(255,255,255,0.5) 0%, rgba(255,255,255,0) 16%),
        radial-gradient(circle at 50% 120%, rgba(255,190,200,0.35) 0%, transparent 42%),
        radial-gradient(circle at 50% 58%, #ff4d6d 0%, #ff1744 46%, #8d0622 100%);
      box-shadow: 0 2px 3px rgba(0,0,0,0.45), 0 0 0 0.5px rgba(255,120,140,0.5);
    }
    .mac-dot.mac-max {
      color: #141418;
      background:
        radial-gradient(circle at 22% 12%, rgba(255,255,255,0.98) 0%, rgba(255,255,255,0) 14%),
        radial-gradient(circle at 50% 120%, rgba(255,255,255,0.55) 0%, transparent 46%),
        radial-gradient(circle at 50% 58%, #ffffff 0%, #e6e6ec 50%, #b7b7c2 100%);
      box-shadow: 0 2px 3px rgba(0,0,0,0.35), 0 0 0 0.5px rgba(255,255,255,0.7);
    }
    .mac-dot.mac-min {
      color: #f7f7f8;
      background:
        radial-gradient(circle at 22% 12%, rgba(255,255,255,0.32) 0%, rgba(255,255,255,0) 14%),
        radial-gradient(circle at 50% 120%, rgba(190,190,198,0.22) 0%, transparent 42%),
        radial-gradient(circle at 50% 58%, #6a6a74 0%, #3a3a42 52%, #1a1a20 100%);
      box-shadow: 0 2px 3px rgba(0,0,0,0.45), 0 0 0 0.5px rgba(255,255,255,0.28);
    }
    .mac-dot:hover { transform: translateY(-0.5px); }
    .mac-dot.mac-cls:hover { box-shadow: 0 0 8px rgba(255,23,68,0.72), 0 2px 3px rgba(0,0,0,0.45); }
    .mac-dot.mac-max:hover { box-shadow: 0 0 8px rgba(255,255,255,0.55), 0 2px 3px rgba(0,0,0,0.35); }
    .mac-dot.mac-min:hover { box-shadow: 0 0 8px rgba(180,180,190,0.55), 0 2px 3px rgba(0,0,0,0.45); }
    .mac-dot:active { transform: scale(0.94); }
    .mac-dot:active::before { opacity: 0.35; }
    .mac-dot:focus-visible { outline: 2px solid rgba(255,255,255,0.9); outline-offset: 2px; }

    /* ── Void-Black Left Rail ── */
    .rail {
      grid-column: 1; grid-row: 2;
      background: #000000;
      border-right: 1px solid rgba(255,255,255,0.06);
      display: flex; flex-direction: column; align-items: center;
      padding: 14px 0 12px; gap: 6px; z-index: 55;
    }
    .rail-btn {
      position: relative; width: 42px; height: 42px; border-radius: 12px; border: none;
      background: transparent; color: #71717a; cursor: pointer;
      display: flex; align-items: center; justify-content: center; transition: all 0.14s;
    }
    .rail-btn:hover { background: rgba(255,255,255,0.07); color: #f4f4f5; }
    .rail-btn.active {
      background: rgba(224,17,56,0.18); color: #FF1744;
      box-shadow: inset 0 0 0 1px rgba(255,23,68,0.32);
    }
    .rail-btn.active::before {
      content: ''; position: absolute; left: -13px; top: 9px; bottom: 9px; width: 3px;
      border-radius: 0 4px 4px 0; background: #FF1744; box-shadow: 0 0 10px #FF1744;
    }
    .rail-tip {
      position: absolute; left: 54px; top: 50%; transform: translateY(-50%) translateX(-4px);
      background: #141418; color: #fff; border: 1px solid rgba(255,255,255,0.12);
      font-size: 11px; font-weight: 600; padding: 5px 10px; border-radius: 8px;
      white-space: nowrap; opacity: 0; pointer-events: none; z-index: 120;
      box-shadow: 0 8px 24px rgba(0,0,0,0.8); transition: opacity 0.14s, transform 0.14s;
    }
    .rail-btn:hover .rail-tip, .rail-refresh-btn:hover .rail-tip { opacity: 1; transform: translateY(-50%) translateX(0); }
    .rail-spacer { flex: 1; }
    .rail-bottom { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 6px; }
    .rail-refresh-btn {
      position: relative; width: 42px; height: 42px; border-radius: 12px; border: none;
      background: transparent; color: #71717a; cursor: pointer;
      display: flex; align-items: center; justify-content: center; transition: all 0.16s;
    }
    .rail-refresh-btn:hover { background: rgba(224,17,56,0.18); color: #FF1744; }
    .rail-refresh-btn svg { transition: transform 0.24s ease; }
    .rail-refresh-btn:hover svg { transform: rotate(90deg); }

    /* ── Main Custom Studio Canvas ── */
    .stage-wrap {
      grid-column: 2; grid-row: 2; position: relative; overflow: hidden;
      background: #040406;
    }
    .ambient-bg {
      position: absolute; inset: 0; pointer-events: none; z-index: 0; overflow: hidden;
    }
    .ambient-art {
      position: absolute; top: -60px; left: -40px; right: -40px; height: 420px;
      background-size: cover; background-position: center;
      filter: blur(44px) saturate(1.4) brightness(0.44);
      transform: scale(1.12) translateZ(0); contain: paint;
      opacity: 0.36; transition: background-image 0.8s ease, opacity 0.6s ease;
    }
    .ambient-vignette {
      position: absolute; inset: 0;
      background:
        radial-gradient(ellipse 75% 45% at 25% 0%, rgba(255,23,68,0.12), transparent 70%),
        linear-gradient(180deg, rgba(4,4,6,0.25) 0%, rgba(4,4,6,0.88) 48%, #040406 100%);
    }

    .stage {
      position: relative; z-index: 2; height: 100%; overflow-y: auto; overflow-x: hidden;
      padding: 24px 30px 42px; scroll-behavior: smooth;
    }
    .stage.viz-mode { padding: 0; overflow: hidden; }
    .stage::-webkit-scrollbar { width: 7px; }
    .stage::-webkit-scrollbar-track { background: transparent; }
    .stage::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.14); border-radius: 999px; }
    .stage::-webkit-scrollbar-thumb:hover { background: #FF1744; }

    /* Page Header & Filter Chips */
    .page-head { display: flex; align-items: flex-end; justify-content: space-between; margin-bottom: 18px; gap: 16px; }
    .page-eyebrow {
      font-family: ui-monospace, Consolas, monospace; font-size: 10px; font-weight: 700;
      letter-spacing: 0.14em; text-transform: uppercase; color: #FF1744; margin-bottom: 4px;
    }
    .page-title { font-size: 28px; font-weight: 800; letter-spacing: -0.025em; color: #fff; line-height: 1.1; }
    .head-actions { display: flex; align-items: center; gap: 8px; }
    .ghost-btn {
      height: 32px; padding: 0 13px; border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.11); background: rgba(255,255,255,0.04);
      color: #d4d4d8; font-size: 11.5px; font-weight: 600; cursor: pointer;
      display: inline-flex; align-items: center; gap: 6px; transition: all 0.15s;
    }
    .ghost-btn:hover { background: rgba(255,255,255,0.1); color: #fff; border-color: rgba(255,255,255,0.22); }
    .primary-btn {
      height: 38px; padding: 0 20px; border-radius: 999px; border: none;
      background: linear-gradient(135deg, #FF2A55, #D90D34); color: #fff;
      font-size: 12.5px; font-weight: 700; cursor: pointer; letter-spacing: 0.01em;
      display: inline-flex; align-items: center; gap: 8px;
      box-shadow: 0 6px 22px rgba(255,23,68,0.42); transition: transform 0.14s, filter 0.14s;
    }
    .primary-btn:hover { filter: brightness(1.08); transform: translateY(-1px); }
    .primary-btn:active { transform: scale(0.97); }

    .chips-row { display: flex; flex-wrap: nowrap; overflow-x: auto; gap: 8px; margin-bottom: 24px; padding-bottom: 4px; }
    .chips-row::-webkit-scrollbar { height: 0; }
    .chip {
      flex-shrink: 0; height: 32px; padding: 0 14px; border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.1); background: rgba(255,255,255,0.045);
      color: #d4d4d8; font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.14s;
    }
    .chip:hover { background: rgba(255,255,255,0.11); color: #fff; }
    .chip.active {
      background: #FF1744; border-color: #FF1744; color: #fff;
      box-shadow: 0 0 16px rgba(255,23,68,0.42);
    }

    /* Section Shelves */
    .shelf { margin-bottom: 30px; contain: layout style; }
    .shelf-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 13px; }
    .shelf-title { font-size: 18px; font-weight: 800; letter-spacing: -0.015em; color: #fafafa; }
    .shelf-sub { font-size: 11px; color: #8e8e93; margin-bottom: 2px; text-transform: uppercase; letter-spacing: 0.08em; font-weight: 700; }
    .shelf-arrows { display: flex; gap: 6px; }
    .shelf-arrow {
      width: 28px; height: 28px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.1);
      background: rgba(255,255,255,0.04); color: #a1a1aa; cursor: pointer;
      display: flex; align-items: center; justify-content: center; transition: all 0.14s;
    }
    .shelf-arrow:hover { background: rgba(255,255,255,0.12); color: #fff; }

    /* Quick Picks 2-Column Compact Track Grid */
    .qp-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 8px 14px;
    }

    /* Dense Track Row (Quick Picks, Search Songs, Playlists, Queue) */
    .track-row {
      display: flex; align-items: center; gap: 12px; padding: 7px 10px;
      border-radius: 12px; cursor: pointer; border: 1px solid transparent;
      background: rgba(255,255,255,0.02); transition: background 0.13s, border-color 0.13s;
      min-width: 0; contain: layout style;
    }
    .track-row:hover { background: rgba(255,255,255,0.075); border-color: rgba(255,255,255,0.07); }
    .track-row.playing {
      background: rgba(224,17,56,0.14); border-color: rgba(255,23,68,0.34);
    }
    .track-idx {
      width: 22px; text-align: center; font-family: ui-monospace, monospace; font-size: 11.5px;
      color: #71717a; flex-shrink: 0;
    }
    .track-row.playing .track-idx { color: #FF1744; font-weight: 800; }
    .row-art {
      position: relative; width: 46px; height: 46px; border-radius: 9px; overflow: hidden;
      flex-shrink: 0; background: #121216; border: 1px solid rgba(255,255,255,0.08);
    }
    .row-art.round { border-radius: 50%; }
    .row-art img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .row-play-badge {
      position: absolute; inset: 0; background: rgba(0,0,0,0.42);
      display: flex; align-items: center; justify-content: center;
      opacity: 0; transition: opacity 0.16s ease;
    }
    .row-play-orb {
      width: 30px; height: 30px; border-radius: 50%;
      border: 1px solid rgba(255,130,155,0.58);
      background:
        radial-gradient(circle at 35% 22%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0) 48%),
        linear-gradient(180deg, #FF335C 0%, #E01138 55%, #A60826 100%);
      color: #fff;
      display: flex; align-items: center; justify-content: center;
      box-shadow:
        0 0 0 2px rgba(255,23,68,0.18),
        0 4px 14px rgba(255,23,68,0.58),
        0 2px 5px rgba(0,0,0,0.7),
        inset 0 1px 1px rgba(255,255,255,0.45),
        inset 0 -1.5px 3px rgba(105,0,22,0.65);
      transform: scale(0.82); transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1), filter 0.14s;
    }
    .row-play-orb svg { margin-left: 1.5px; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.45)); }
    .track-row:hover .row-play-badge, .track-row.playing .row-play-badge { opacity: 1; }
    .track-row:hover .row-play-orb, .track-row.playing .row-play-orb { transform: scale(1); }
    .track-row:active .row-play-orb { transform: scale(0.92); }
    .row-meta { min-width: 0; flex: 1; }
    .row-title {
      font-size: 13px; font-weight: 650; color: #f4f4f5;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.3;
    }
    .track-row.playing .row-title { color: #FF4569; }
    .row-sub {
      font-size: 11.5px; color: #8e8e93; margin-top: 2px;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .row-dur {
      font-family: ui-monospace, Consolas, monospace; font-size: 11px; color: #71717a;
      flex-shrink: 0; padding-left: 6px; font-variant-numeric: tabular-nums;
    }
    .row-more-btn {
      width: 26px; height: 26px; border-radius: 50%; border: none; background: transparent;
      color: #8e8e93; cursor: pointer; flex-shrink: 0; opacity: 0;
      display: flex; align-items: center; justify-content: center; transition: opacity 0.14s, background 0.14s, color 0.14s;
    }
    .track-row:hover .row-more-btn, .row-more-btn:focus-visible { opacity: 1; }
    .row-more-btn:hover { background: rgba(255,255,255,0.12); color: #fff; }

    /* Context Menu & Floating Toast */
    .ctx-menu {
      position: fixed; z-index: 125; min-width: 196px; padding: 5px;
      background: rgba(14,14,18,0.98); border: 1px solid rgba(255,255,255,0.13);
      border-radius: 13px; box-shadow: 0 18px 46px rgba(0,0,0,0.94), 0 0 20px rgba(255,23,68,0.14);
      display: none; flex-direction: column; gap: 2px;
    }
    .ctx-menu.open { display: flex; }
    .ctx-header {
      padding: 6px 10px 5px; border-bottom: 1px solid rgba(255,255,255,0.08); margin-bottom: 3px;
      font-size: 11px; font-weight: 700; color: #a1a1aa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px;
    }
    .ctx-item {
      display: flex; align-items: center; gap: 9px; padding: 7px 10px; border-radius: 8px;
      border: none; background: transparent; color: #f4f4f5; font-size: 12px; font-weight: 600;
      cursor: pointer; text-align: left; transition: background 0.12s, color 0.12s;
    }
    .ctx-item:hover { background: rgba(255,23,68,0.24); color: #fff; }
    .toast {
      position: fixed; bottom: calc(var(--redamp-dock-block, 96px) + 16px); left: 50%; transform: translateX(-50%) translateY(10px);
      z-index: 135; padding: 8px 16px; border-radius: 999px; pointer-events: none;
      background: rgba(18,18,24,0.96); border: 1px solid rgba(255,23,68,0.45);
      color: #fff; font-size: 12px; font-weight: 650; letter-spacing: 0.01em;
      box-shadow: 0 10px 30px rgba(0,0,0,0.85), 0 0 18px rgba(255,23,68,0.28);
      opacity: 0; transition: opacity 0.2s ease, transform 0.2s ease;
    }
    .toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
    .shell.mini-mode ~ .toast { bottom: 14px; font-size: 11px; padding: 6px 13px; }

    /* ── Cinematic Chrome Phoenix Pulse Boot Intro (GPU Transform/Opacity Only) ── */
    .boot-intro {
      position: fixed; inset: 0; z-index: 260;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      background:
        radial-gradient(ellipse 56% 48% at 50% 48%, rgba(255,23,68,0.16) 0%, rgba(10,3,8,0.96) 54%, #000000 100%);
      overflow: hidden; cursor: pointer;
      transition: opacity 0.55s cubic-bezier(0.22, 1, 0.36, 1), transform 0.62s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .boot-intro.exit {
      opacity: 0; transform: scale(1.055); pointer-events: none;
    }
    .boot-stage {
      position: relative; width: 380px; height: 260px;
      display: flex; flex-direction: column; align-items: center; justify-content: center;
    }
    .boot-laser {
      position: absolute; top: 44%; left: 50%; width: 340px; height: 2px;
      transform: translate(-50%, -50%) scaleX(0); opacity: 0;
      background: linear-gradient(90deg, transparent 0%, #FF1744 20%, #ffffff 50%, #FF1744 80%, transparent 100%);
      box-shadow: 0 0 18px 3px rgba(255,23,68,0.95), 0 0 42px 8px rgba(255,23,68,0.45);
      animation: bootLaser 1.35s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    .boot-ring {
      position: absolute; top: 44%; left: 50%; width: 170px; height: 170px; border-radius: 50%;
      border: 1.5px solid rgba(255,35,82,0.72);
      box-shadow: 0 0 24px rgba(255,23,68,0.5), inset 0 0 20px rgba(255,23,68,0.22);
      transform: translate(-50%, -50%) scale(0.35); opacity: 0;
      animation: bootRing 1.25s cubic-bezier(0.16, 1, 0.3, 1) 0.14s forwards;
    }
    .boot-ring.r2 {
      border-color: rgba(255,140,168,0.42);
      animation-delay: 0.32s;
    }
    .boot-eq {
      position: absolute; top: 44%; left: 50%; transform: translate(-50%, -50%);
      display: flex; align-items: center; gap: 5px; height: 64px; opacity: 0;
      animation: bootEqFade 1.4s ease 0.16s forwards;
    }
    .boot-eq-bar {
      width: 3px; border-radius: 99px;
      background: linear-gradient(180deg, rgba(255,23,68,0.15) 0%, #FF1744 35%, #ffc4d2 50%, #FF1744 65%, rgba(255,23,68,0.15) 100%);
      box-shadow: 0 0 10px rgba(255,23,68,0.75);
      transform-origin: center;
      animation: bootEqBar 0.72s cubic-bezier(0.36, 0, 0.24, 1) infinite alternate;
    }
    .boot-crest-wrap {
      position: relative; width: 186px; height: 158px; z-index: 3;
      display: flex; align-items: center; justify-content: center;
      transform: scale(0.72) translateY(8px); opacity: 0;
      animation: bootCrestIn 0.85s cubic-bezier(0.16, 1, 0.3, 1) 0.12s forwards;
    }
    .boot-crest-glow {
      position: absolute; inset: 12px; border-radius: 50%;
      background: radial-gradient(circle, rgba(255,23,68,0.52) 0%, rgba(255,23,68,0.14) 50%, transparent 74%);
      animation: bootGlowPulse 1.5s ease-in-out infinite alternate;
    }
    .boot-crest {
      position: relative; z-index: 2; height: 146px; width: auto; object-fit: contain; display: block;
      filter: drop-shadow(0 0 22px rgba(255,23,68,0.72)) drop-shadow(0 12px 26px rgba(0,0,0,0.9));
    }
    .boot-sheen {
      position: absolute; inset: 0; z-index: 4; pointer-events: none; overflow: hidden;
      mask-image: radial-gradient(circle at 50% 50%, #000 54%, transparent 74%);
      -webkit-mask-image: radial-gradient(circle at 50% 50%, #000 54%, transparent 74%);
    }
    .boot-sheen::after {
      content: ''; position: absolute; top: -30%; bottom: -30%; left: -60%; width: 46%;
      transform: rotate(22deg);
      background: linear-gradient(90deg, transparent, rgba(255,255,255,0.42) 50%, transparent);
      animation: bootSheen 0.9s cubic-bezier(0.22, 1, 0.36, 1) 0.42s forwards;
    }
    .boot-title {
      margin-top: 12px; z-index: 3; display: inline-flex; align-items: baseline;
      font-size: 28px; font-weight: 900; text-transform: uppercase; line-height: 1;
      opacity: 0; letter-spacing: 0.44em; transform: translateY(10px);
      animation: bootTitleIn 0.72s cubic-bezier(0.16, 1, 0.3, 1) 0.38s forwards;
    }
    .boot-sub {
      margin-top: 9px; z-index: 3; display: inline-flex; align-items: center; gap: 7px;
      font-family: ui-monospace, Consolas, monospace; font-size: 10px; font-weight: 700;
      letter-spacing: 0.24em; color: rgba(212,212,222,0.72); text-transform: uppercase;
      opacity: 0; transform: translateY(6px);
      animation: bootSubIn 0.55s ease 0.62s forwards;
    }
    .boot-sub-dot {
      width: 6px; height: 6px; border-radius: 50%; background: #FF1744;
      box-shadow: 0 0 10px #FF1744, 0 0 18px rgba(255,23,68,0.8);
    }

    @keyframes bootLaser {
      0%   { transform: translate(-50%, -50%) scaleX(0); opacity: 0; }
      22%  { transform: translate(-50%, -50%) scaleX(1.08); opacity: 1; }
      65%  { transform: translate(-50%, -50%) scaleX(0.95); opacity: 0.85; }
      100% { transform: translate(-50%, -50%) scaleX(1.15); opacity: 0; }
    }
    @keyframes bootRing {
      0%   { transform: translate(-50%, -50%) scale(0.32); opacity: 0; }
      25%  { opacity: 0.9; }
      100% { transform: translate(-50%, -50%) scale(2.05); opacity: 0; }
    }
    @keyframes bootEqFade {
      0%   { opacity: 0; }
      28%  { opacity: 0.85; }
      85%  { opacity: 0.65; }
      100% { opacity: 0.35; }
    }
    @keyframes bootEqBar {
      0%   { transform: scaleY(0.28); }
      100% { transform: scaleY(1); }
    }
    @keyframes bootCrestIn {
      0%   { transform: scale(0.70) translateY(10px); opacity: 0; }
      68%  { transform: scale(1.03) translateY(-1px); opacity: 1; }
      100% { transform: scale(1) translateY(0); opacity: 1; }
    }
    @keyframes bootGlowPulse {
      0%   { transform: scale(0.92); opacity: 0.72; }
      100% { transform: scale(1.12); opacity: 1; }
    }
    @keyframes bootSheen {
      0%   { left: -65%; }
      100% { left: 135%; }
    }
    @keyframes bootTitleIn {
      0%   { opacity: 0; letter-spacing: 0.44em; transform: translateY(10px); }
      100% { opacity: 1; letter-spacing: 0.22em; transform: translateY(0); }
    }
    @keyframes bootSubIn {
      0%   { opacity: 0; transform: translateY(6px); }
      100% { opacity: 1; transform: translateY(0); }
    }
    /* Motion is WAAPI transform/opacity only. These overrides stop the layout
       animations (letter-spacing, left) from running during the hold. */
    .boot-intro { background: #040407; transition: none; }
    .boot-laser, .boot-ring, .boot-eq, .boot-title, .boot-sub { animation: none; opacity: 0; }
    .boot-sheen::after { animation: none; }
    .boot-crest-wrap { animation: none; opacity: 1; transform: none; }
    .boot-crest-glow { animation: none; }

    /* Horizontal Card Carousel & Grid */
    .cards-scroller {
      display: flex; gap: 16px; overflow-x: auto; padding: 4px 2px 10px;
      scroll-snap-type: x proximity;
    }
    .cards-scroller::-webkit-scrollbar { height: 5px; }
    .cards-scroller::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 99px; }
    .cards-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(168px, 1fr)); gap: 18px 16px;
    }

    .card-item {
      width: 168px; flex-shrink: 0; scroll-snap-align: start; cursor: pointer;
      background: rgba(255,255,255,0.025); border: 1px solid rgba(255,255,255,0.055);
      border-radius: 16px; padding: 11px; transition: transform 0.18s ease, background 0.16s, border-color 0.16s;
    }
    .cards-grid .card-item { width: auto; }
    .card-item.wide { width: 244px; }
    .card-item:hover {
      background: rgba(255,255,255,0.07); border-color: rgba(255,255,255,0.14);
      transform: translateY(-3px);
    }
    .card-art-wrap {
      position: relative; width: 100%; aspect-ratio: 1 / 1; border-radius: 11px;
      overflow: hidden; background: #121216; margin-bottom: 10px;
      box-shadow: 0 8px 20px rgba(0,0,0,0.45);
    }
    .card-item.wide .card-art-wrap { aspect-ratio: 16 / 9; }
    .card-art-wrap.round { border-radius: 50%; }
    .card-art-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform 0.25s ease; }
    .card-item:hover .card-art-wrap img { transform: scale(1.04); }
    .card-fab {
      position: absolute; right: 10px; bottom: 10px; width: 36px; height: 36px; border-radius: 50%;
      border: 1px solid rgba(255,130,155,0.58); cursor: pointer;
      background:
        radial-gradient(circle at 35% 22%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0) 48%),
        linear-gradient(180deg, #FF335C 0%, #E01138 55%, #A60826 100%);
      color: #fff; display: flex; align-items: center; justify-content: center;
      box-shadow:
        0 0 0 2.5px rgba(255,23,68,0.18),
        0 6px 18px rgba(255,23,68,0.55),
        0 2px 6px rgba(0,0,0,0.72),
        inset 0 1.2px 1px rgba(255,255,255,0.45),
        inset 0 -2px 3.5px rgba(105,0,22,0.65);
      opacity: 0; transform: translateY(6px) scale(0.92);
      transition: opacity 0.16s ease, transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), filter 0.14s, box-shadow 0.16s;
    }
    .card-fab svg { filter: drop-shadow(0 1px 2.5px rgba(0,0,0,0.45)); }
    .card-item:hover .card-fab { opacity: 1; transform: translateY(0) scale(1); }
    .card-fab:hover {
      filter: brightness(1.08);
      transform: translateY(-1px) scale(1.07);
      box-shadow:
        0 0 0 3.5px rgba(255,23,68,0.26),
        0 8px 24px rgba(255,23,68,0.75),
        0 2px 8px rgba(0,0,0,0.75),
        inset 0 1.2px 1.2px rgba(255,255,255,0.55),
        inset 0 -2px 3.5px rgba(105,0,22,0.65);
    }
    .card-fab:active { transform: scale(0.94); }
    .card-title {
      font-size: 13px; font-weight: 700; color: #f4f4f5;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.3;
    }
    .card-sub {
      font-size: 11.5px; color: #8e8e93; margin-top: 3px;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.35;
    }

    /* Mood / Genre Neon Tiles */
    .moods-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 10px; }
    .mood-tile {
      height: 46px; border-radius: 11px; border: 1px solid rgba(255,255,255,0.08);
      background: rgba(255,255,255,0.04); color: #f4f4f5; padding: 0 14px 0 16px;
      display: flex; align-items: center; font-size: 13px; font-weight: 700; cursor: pointer;
      position: relative; overflow: hidden; transition: all 0.15s; text-align: left;
    }
    .mood-tile:hover { background: rgba(255,255,255,0.09); transform: translateY(-1px); }
    .mood-stripe { position: absolute; left: 0; top: 0; bottom: 0; width: 5px; }

    /* Search Top Result Hero Card */
    .hero-card {
      display: flex; align-items: center; gap: 18px; padding: 18px 20px; border-radius: 20px;
      background: linear-gradient(135deg, rgba(255,23,68,0.14) 0%, rgba(255,255,255,0.04) 65%);
      border: 1px solid rgba(255,255,255,0.11); margin-bottom: 24px; cursor: pointer;
      transition: border-color 0.16s, background 0.16s;
    }
    .hero-card:hover { border-color: rgba(255,23,68,0.5); background: linear-gradient(135deg, rgba(255,23,68,0.2) 0%, rgba(255,255,255,0.06) 65%); }
    .hero-art { width: 92px; height: 92px; border-radius: 14px; overflow: hidden; flex-shrink: 0; background: #121216; box-shadow: 0 10px 26px rgba(0,0,0,0.65); }
    .hero-art.round { border-radius: 50%; }
    .hero-art img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .hero-meta { flex: 1; min-width: 0; }
    .hero-kicker { font-family: ui-monospace, monospace; font-size: 10px; font-weight: 800; color: #FF1744; letter-spacing: 0.1em; text-transform: uppercase; margin-bottom: 4px; }
    .hero-title { font-size: 22px; font-weight: 800; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .hero-sub { font-size: 13px; color: #a1a1aa; margin-top: 4px; }

    /* Album / Playlist / Artist Detail Hero */
    .detail-hero {
      display: flex; align-items: flex-end; gap: 24px; padding: 22px 24px; border-radius: 22px;
      background: linear-gradient(135deg, rgba(255,255,255,0.065) 0%, rgba(12,12,16,0.85) 100%);
      border: 1px solid rgba(255,255,255,0.09); margin-bottom: 24px;
    }
    .detail-cover {
      width: 174px; height: 174px; border-radius: 16px; overflow: hidden; flex-shrink: 0;
      background: #121216; box-shadow: 0 16px 40px rgba(0,0,0,0.75);
      border: 1px solid rgba(255,255,255,0.12);
    }
    .detail-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .detail-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 8px; }
    .detail-title { font-size: 30px; font-weight: 900; letter-spacing: -0.025em; line-height: 1.1; }
    .detail-sub { font-size: 13px; color: #a1a1aa; }
    .detail-desc { font-size: 12px; color: #71717a; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; max-width: 640px; }
    .detail-actions { display: flex; align-items: center; gap: 10px; margin-top: 6px; }

    /* Now Playing Studio Stage */
    .np-layout {
      display: grid; grid-template-columns: minmax(290px, 390px) 1fr; gap: 28px;
      min-height: calc(100% - 12px); align-items: start;
    }
    @media (max-width: 880px) { .np-layout { grid-template-columns: 1fr; } }
    .np-left {
      display: flex; flex-direction: column; align-items: center; text-align: center;
      background: rgba(255,255,255,0.025); border: 1px solid rgba(255,255,255,0.07);
      border-radius: 24px; padding: 26px 22px; gap: 16px;
    }
    .np-cover-wrap {
      width: 268px; height: 268px; border-radius: 20px; overflow: hidden;
      background: #0d0d10; border: 1px solid rgba(255,255,255,0.14);
      box-shadow: 0 22px 54px rgba(0,0,0,0.85), 0 0 42px rgba(255,23,68,0.22);
    }
    .np-cover-wrap img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .np-title { font-size: 20px; font-weight: 800; color: #fff; line-height: 1.2; max-width: 100%; }
    .np-artist { font-size: 13.5px; color: #a1a1aa; margin-top: 3px; }
    .np-viz-box {
      width: 100%; height: 74px; border-radius: 14px; overflow: hidden;
      background: #000; border: 1px solid rgba(255,255,255,0.08);
    }
    .np-viz-canvas { width: 100%; height: 100%; display: block; }

    .np-right {
      background: rgba(255,255,255,0.025); border: 1px solid rgba(255,255,255,0.07);
      border-radius: 24px; padding: 18px; display: flex; flex-direction: column; min-height: 460px;
    }
    .np-tabs { display: flex; gap: 8px; margin-bottom: 14px; border-bottom: 1px solid rgba(255,255,255,0.07); padding-bottom: 12px; }
    .np-tab {
      border: none; border-radius: 10px; padding: 8px 16px; font-size: 12px; font-weight: 700;
      background: transparent; color: #8e8e93; cursor: pointer; transition: all 0.14s;
    }
    .np-tab:hover { color: #fff; background: rgba(255,255,255,0.06); }
    .np-tab.active { background: rgba(224,17,56,0.2); color: #FF1744; box-shadow: inset 0 0 0 1px rgba(255,23,68,0.38); }
    .np-panel { flex: 1; display: flex; flex-direction: column; gap: 5px; }
    .lyrics-body {
      white-space: pre-wrap; font-size: 15px; line-height: 1.75; color: #e4e4e7;
      padding: 8px 10px; user-select: text;
    }
    .lyrics-source { font-size: 11px; color: #71717a; margin-top: 14px; padding: 0 10px; }

    /* Full-Screen Visualizer Studio Stage (Classic WMP Reborn in 3D!) */
    .viz-stage {
      position: relative; width: 100%; height: 100%; background: #020204; overflow: hidden;
    }
    .viz-full-canvas {
      position: absolute; inset: 0; width: 100%; height: 100%; display: block; contain: strict;
    }
    .viz-hud-top {
      position: absolute; top: 14px; left: 18px; right: 18px; z-index: 14;
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      pointer-events: none; transition: opacity 0.45s ease, transform 0.35s ease;
    }
    .viz-stage.hud-idle .viz-hud-top { opacity: 0; transform: translateY(-8px); }
    .viz-pill-group {
      pointer-events: auto; display: flex; align-items: center; gap: 6px;
      padding: 5px 8px; border-radius: 999px;
      background: rgba(8,8,12,0.78); border: 1px solid rgba(255,255,255,0.12);
      box-shadow: 0 10px 30px rgba(0,0,0,0.72);
    }
    .viz-cycle-btn {
      width: 26px; height: 26px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.1);
      background: rgba(255,255,255,0.05); color: #e4e4e7; cursor: pointer;
      display: flex; align-items: center; justify-content: center; transition: all 0.14s;
    }
    .viz-cycle-btn:hover { background: rgba(255,23,68,0.28); border-color: rgba(255,23,68,0.6); color: #fff; }
    .viz-picker-trigger {
      display: inline-flex; align-items: center; gap: 8px; border: none; border-radius: 999px;
      background: transparent; color: #fff; padding: 4px 10px; cursor: pointer;
      font-size: 12px; font-weight: 800; letter-spacing: 0.01em; transition: background 0.14s;
    }
    .viz-picker-trigger:hover { background: rgba(255,255,255,0.08); }
    .viz-count-badge {
      font-family: ui-monospace, Consolas, monospace; font-size: 10px; font-weight: 800;
      color: #FF4569; background: rgba(255,23,68,0.18); border: 1px solid rgba(255,23,68,0.38);
      padding: 2px 7px; border-radius: 999px;
    }
    .viz-picker-drawer {
      position: absolute; top: 60px; left: 18px; width: min(640px, calc(100% - 36px));
      z-index: 20; padding: 12px; border-radius: 18px;
      background: rgba(9,9,13,0.92); border: 1px solid rgba(255,255,255,0.13);
      box-shadow: 0 22px 54px rgba(0,0,0,0.88), 0 0 24px rgba(255,23,68,0.16);
      display: none; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 7px;
    }
    .viz-picker-drawer.open { display: grid; }
    .viz-card-opt {
      text-align: left; border: 1px solid rgba(255,255,255,0.08); border-radius: 12px;
      background: rgba(255,255,255,0.035); padding: 9px 11px; cursor: pointer;
      display: flex; flex-direction: column; gap: 2px; transition: all 0.14s;
    }
    .viz-card-opt:hover { background: rgba(255,255,255,0.09); border-color: rgba(255,255,255,0.2); transform: translateY(-1px); }
    .viz-card-opt.active {
      background: linear-gradient(135deg, rgba(255,23,68,0.26), rgba(160,10,40,0.18));
      border-color: rgba(255,50,90,0.68); box-shadow: 0 0 16px rgba(255,23,68,0.24);
    }
    .viz-card-name { font-size: 12px; font-weight: 800; color: #fff; }
    .viz-card-desc { font-size: 10px; color: #9a9aa6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .viz-mode-pill {
      border: 1px solid transparent; border-radius: 999px; padding: 5px 11px;
      background: transparent; color: #b4b4be; font-size: 11px; font-weight: 700;
      cursor: pointer; transition: all 0.15s; white-space: nowrap;
    }
    .viz-mode-pill:hover { background: rgba(255,255,255,0.1); color: #fff; }
    .viz-mode-pill.active {
      background: linear-gradient(180deg, rgba(255,35,78,0.34), rgba(180,10,45,0.32));
      border-color: rgba(255,55,95,0.62); color: #fff;
      box-shadow: 0 0 14px rgba(255,23,68,0.34);
    }
    .viz-pal-dot {
      width: 18px; height: 18px; border-radius: 50%; border: 2px solid transparent;
      cursor: pointer; transition: transform 0.14s, border-color 0.14s; padding: 0;
    }
    .viz-pal-dot:hover { transform: scale(1.15); }
    .viz-pal-dot.active { border-color: #fff; transform: scale(1.12); box-shadow: 0 0 10px rgba(255,255,255,0.45); }
    .viz-hud-bottom {
      position: absolute; left: 18px; bottom: 16px; z-index: 12; pointer-events: none;
      display: flex; align-items: center; gap: 11px; padding: 8px 14px 8px 9px;
      border-radius: 14px; background: rgba(8,8,12,0.68); border: 1px solid rgba(255,255,255,0.1);
      box-shadow: 0 10px 28px rgba(0,0,0,0.65); max-width: 360px;
      transition: opacity 0.45s ease;
    }
    .shell.viz-fullscreen .viz-hud-bottom {
      max-width: min(360px, calc(100vw - var(--redamp-pane-w, 320px) - 56px));
    }
    .viz-stage.hud-idle .viz-hud-bottom { opacity: 0.22; }
    .viz-hud-art { width: 38px; height: 38px; border-radius: 8px; object-fit: cover; flex-shrink: 0; }
    .viz-hud-title { font-size: 12.5px; font-weight: 750; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .viz-hud-sub { font-size: 11px; color: #9a9aa6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

    /* Empty / Sign-In / Error / Skeleton States */
    .empty-card {
      max-width: 440px; margin: 56px auto; padding: 34px 28px; text-align: center;
      background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.09);
      border-radius: 24px; display: flex; flex-direction: column; align-items: center; gap: 12px;
    }
    .empty-logo { width: 52px; height: 52px; border-radius: 14px; object-fit: cover; margin-bottom: 4px; }
    .empty-title { font-size: 19px; font-weight: 800; color: #fff; }
    .empty-sub { font-size: 12.5px; color: #9a9aa2; line-height: 1.5; margin-bottom: 6px; }

    @keyframes shimmer { 0% { background-position: -300px 0; } 100% { background-position: 300px 0; } }
    .skel-row {
      height: 58px; border-radius: 12px;
      background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.03) 75%);
      background-size: 600px 100%; animation: shimmer 1.2s infinite linear;
    }
    .skel-card {
      width: 168px; height: 222px; border-radius: 16px; flex-shrink: 0;
      background: linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0.03) 75%);
      background-size: 600px 100%; animation: shimmer 1.2s infinite linear;
    }
    :host-context(html.redamp-cosmetic-off) .boot-eq-bar,
    :host-context(html.redamp-cosmetic-off) .boot-crest-glow,
    :host-context(html.redamp-cosmetic-off) .skel-row,
    :host-context(html.redamp-cosmetic-off) .skel-card {
      animation-play-state: paused !important;
    }

    /* ── Studio DSP Popover (zero backdrop-filter over live 60 FPS canvas!) ── */
    .popover {
      position: fixed; right: 16px; bottom: calc(var(--redamp-dock-block, 96px) + 12px); width: 396px; max-width: calc(100vw - 32px);
      max-height: calc(100vh - 154px); overflow-y: auto;
      background: linear-gradient(180deg, rgba(16,16,22,0.985) 0%, rgba(10,10,13,0.99) 100%);
      border: 1px solid rgba(255,255,255,0.13); border-radius: 20px;
      box-shadow: 0 22px 60px rgba(0,0,0,0.95), 0 0 28px rgba(224,17,56,0.16), inset 0 1px 0 rgba(255,255,255,0.08);
      color: #fff; padding: 14px; display: none; flex-direction: column; gap: 10px; z-index: 95;
    }
    .dsp-select {
      width: 100%; height: 30px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12);
      background: #0a0a0e; color: #f4f4f5; font-size: 11.5px; font-weight: 600;
      padding: 0 8px; outline: none; cursor: pointer;
    }
    .dsp-select:focus { border-color: rgba(255,23,68,0.6); }
    .sleep-pills { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; }
    .popover.open { display: flex; }
    .pop-head { display: flex; align-items: center; justify-content: space-between; }
    .pop-title { display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 700; }
    .pop-logo { width: 19px; height: 19px; border-radius: 5px; object-fit: cover; }
    .badge {
      font-family: ui-monospace, Consolas, monospace; font-size: 9.5px; font-weight: 800;
      padding: 2px 7px; border-radius: 99px; background: #E01138; color: #fff; letter-spacing: 0.05em;
    }
    .bypassed .badge { background: #52525b; }
    .preset-row { display: flex; flex-wrap: wrap; gap: 6px; }
    .preset-btn {
      position: relative; flex: 1 1 76px; min-width: 68px;
      border: 1px solid rgba(255,255,255,0.09); border-radius: 9px; padding: 6px 8px;
      background: rgba(255,255,255,0.04); color: #a1a1aa; font-size: 11px; font-weight: 700;
      cursor: pointer; transition: all 0.14s; display: inline-flex; align-items: center; justify-content: center; gap: 4px;
    }
    .preset-btn:hover { background: rgba(255,255,255,0.1); color: #fff; }
    .preset-btn.active { border-color: rgba(255,23,68,0.65); background: rgba(224,17,56,0.24); color: #fff; }
    .preset-add { flex: 0 0 auto; border-style: dashed; color: #FF7597; }
    .preset-del {
      font-size: 12px; line-height: 1; color: #a1a1aa; margin-left: 2px;
      padding: 0 3px; border-radius: 4px;
    }
    .preset-del:hover { color: #fff; background: rgba(255,23,68,0.45); }
    .preset-save-row { display: none; gap: 6px; align-items: center; }
    .preset-save-row.open { display: flex; }
    .preset-name-input {
      flex: 1; height: 29px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.14);
      background: #09090c; color: #fff; font-size: 11.5px; padding: 0 10px; outline: none; user-select: text;
    }
    .preset-name-input:focus { border-color: rgba(255,23,68,0.65); }
    .mini-btn {
      height: 29px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.12);
      background: rgba(255,255,255,0.06); color: #f4f4f5; font-size: 11px; font-weight: 700;
      padding: 0 10px; cursor: pointer; transition: all 0.14s;
    }
    .mini-btn:hover { background: rgba(255,255,255,0.14); color: #fff; }
    .mini-btn.accent { background: #E01138; border-color: rgba(255,100,130,0.4); }
    .mini-btn.accent:hover { background: #FF1744; }
    .xover-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 4px; }
    .xover-pills { display: flex; gap: 4px; }
    .xover-pill {
      border: 1px solid rgba(255,255,255,0.1); border-radius: 7px; padding: 3px 7px;
      background: rgba(255,255,255,0.04); color: #a1a1aa; font-family: ui-monospace, monospace;
      font-size: 10px; font-weight: 700; cursor: pointer; transition: all 0.14s;
    }
    .xover-pill:hover { color: #fff; background: rgba(255,255,255,0.1); }
    .xover-pill.active { background: rgba(255,23,68,0.28); border-color: rgba(255,55,95,0.65); color: #fff; }
    .eq-head-btn {
      display: flex; align-items: center; justify-content: space-between; width: 100%;
      border: none; background: transparent; color: #f4f4f5; cursor: pointer; padding: 0;
    }
    .eq-grid {
      display: none; grid-template-columns: repeat(10, 1fr); gap: 3px;
      padding-top: 8px; align-items: center;
    }
    .eq-grid.open { display: grid; }
    .eq-col { display: flex; flex-direction: column; align-items: center; gap: 4px; }
    .eq-db {
      font-family: ui-monospace, monospace; font-size: 8.5px; color: #a1a1aa;
      font-variant-numeric: tabular-nums; height: 12px;
    }
    .eq-col.boosted .eq-db { color: #FF4569; }
    .eq-slider {
      writing-mode: vertical-lr; direction: rtl;
      width: 18px !important; height: 82px !important; margin: 0;
      -webkit-appearance: slider-vertical; accent-color: #FF1744;
      background: transparent !important; cursor: pointer;
    }
    .eq-freq { font-family: ui-monospace, monospace; font-size: 8.5px; color: #71717a; font-weight: 700; }
    .viz-box { position: relative; background: #000; border: 1px solid rgba(255,255,255,0.08); border-radius: 13px; overflow: hidden; height: 68px; }
    .viz-canvas { width: 100%; height: 100%; display: block; }
    .viz-tag {
      position: absolute; top: 5px; right: 8px; font-family: ui-monospace, monospace; font-size: 9px;
      color: #a1a1aa; background: rgba(0,0,0,0.8); padding: 2px 6px; border-radius: 99px;
    }
    .card { background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 10px 12px; display: flex; flex-direction: column; gap: 9px; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .label-main { font-size: 12px; font-weight: 600; color: #f4f4f5; }
    .label-sub { font-size: 10px; color: #a1a1aa; }
    .about-note { margin: 0; font-size: 10.5px; line-height: 1.45; color: #a1a1aa; }
    .wipe-back {
      position: fixed; inset: 0; z-index: 900000; background: rgba(0,0,0,0.72);
      display: flex; align-items: center; justify-content: center; padding: 18px;
    }
    .wipe-card {
      width: min(420px, 92vw); background: #0a0a0c; color: #f4f4f5;
      border: 1px solid rgba(255,23,68,0.45); border-radius: 16px; padding: 18px 16px;
      box-shadow: 0 0 0 1px rgba(255,255,255,0.06), 0 16px 40px rgba(0,0,0,0.45);
    }
    .wipe-title { font-size: 14px; font-weight: 700; color: #fff; margin: 0 0 8px; }
    .wipe-copy { margin: 0 0 14px; font-size: 12.5px; line-height: 1.45; color: #d4d4d8; }
    .wipe-actions { display: flex; gap: 8px; justify-content: flex-end; }
    .switch { position: relative; width: 40px; height: 22px; border-radius: 99px; border: none; background: #3f3f46; cursor: pointer; transition: background 0.16s; padding: 0; }
    .switch.on { background: #FF1744; }
    .switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: transform 0.16s; }
    .switch.on::after { transform: translateX(18px); }
    .seg { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .seg-btn { border: none; border-radius: 8px; padding: 6px; font-size: 11px; font-weight: 600; cursor: pointer; background: rgba(255,255,255,0.06); color: #a1a1aa; transition: all 0.14s; }
    .seg-btn.active { background: #E01138; color: #fff; box-shadow: 0 0 12px rgba(255,23,68,0.4); }
    .seg-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .slider-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 5px; }
    .slider-val { font-family: ui-monospace, monospace; font-size: 11px; font-weight: 700; color: #FF1744; }
    .bypassed .slider-val { color: #a1a1aa; }
    input[type=range] {
      -webkit-appearance: none; appearance: none; width: 100%; height: 4px; border-radius: 99px;
      background: rgba(255,255,255,0.14); outline: none; cursor: pointer;
    }
    input[type=range]::-webkit-slider-thumb {
      -webkit-appearance: none; width: 13px; height: 13px; border-radius: 50%;
      background: #ffffff; border: 2px solid #FF1744;
      box-shadow: 0 0 8px rgba(255,23,68,0.75); transition: transform 0.12s;
    }
    input[type=range]:hover::-webkit-slider-thumb { transform: scale(1.15); }
    .divider { height: 1px; background: rgba(255,255,255,0.08); }
    .btn-ab { width: 100%; border: none; border-radius: 12px; padding: 10px; font-size: 11px; font-weight: 800; letter-spacing: 0.04em; cursor: pointer; background: linear-gradient(90deg, #E01138, #FF1744); color: #fff; box-shadow: 0 4px 18px rgba(224,17,56,0.38); transition: all 0.12s; }
    .btn-ab.holding { background: #fff; color: #000; box-shadow: 0 0 18px rgba(255,255,255,0.35); }

    /* Bottom player dock. The left slot reserves the always-visible YouTube pane. */
    .dock {
      grid-column: 1 / -1; grid-row: 3; position: relative;
      background: linear-gradient(180deg, #09090d 0%, #040406 100%);
      border-top: 1px solid rgba(255,255,255,0.07);
      display: flex; align-items: stretch; gap: 10px;
      padding: 8px 14px 8px 10px; color: #fff; z-index: 70;
      overflow: visible;
    }
    .dock-video-slot { flex: 0 0 auto; align-self: center; pointer-events: none; }
    .dock-main {
      position: relative; flex: 1; min-width: 0;
      display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      align-items: center; gap: 12px; padding-top: 4px;
    }
    .vid-dock {
      position: fixed; z-index: 400; display: flex; flex-direction: column;
      pointer-events: none;
    }
    .vid-hole {
      width: 100%; pointer-events: none; border-radius: 8px; background: transparent;
      box-shadow:
        0 0 0 1px rgba(255,23,68,0.78),
        0 0 14px rgba(255,23,68,0.32);
    }
    .vid-strip {
      pointer-events: auto; height: 28px; display: flex; align-items: center; gap: 4px;
      padding: 0 6px; background: #050508;
      border: 1px solid rgba(255,23,68,0.5); border-top: none;
      border-radius: 0 0 8px 8px;
    }
    .vid-caption {
      flex: 1; min-width: 0; font-size: 10px; font-weight: 750; letter-spacing: 0.04em;
      text-transform: uppercase; color: #ff8aa3;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    }
    .vid-btn {
      flex-shrink: 0; height: 20px; padding: 0 7px; border-radius: 999px;
      border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.06);
      color: #fff; font-size: 10px; font-weight: 750; cursor: pointer;
    }
    .vid-btn:hover { background: rgba(255,23,68,0.32); border-color: rgba(255,23,68,0.7); }
    .dock-bg-viz {
      position: absolute; inset: 0; width: 100%; height: 100%;
      pointer-events: none; z-index: 0; display: block; contain: strict;
    }
    .dock-readability-scrim {
      position: absolute; inset: 0; pointer-events: none; z-index: 1;
      background: linear-gradient(180deg, rgba(5,5,8,0.56) 0%, rgba(5,5,8,0.28) 55%, rgba(5,5,8,0.45) 100%);
    }
    .dock-fg { position: relative; z-index: 3; }

    /* Intense Neon Laser Glowing Seek Progress Line */
    .seek-wrap {
      position: absolute; top: -9px; left: 0; right: 0; height: 18px;
      cursor: pointer; display: flex; align-items: center; z-index: 10;
    }
    .seek-track {
      width: 100%; height: 3.5px; background: rgba(255,255,255,0.11);
      position: relative; transition: height 0.15s ease;
    }
    .seek-wrap:hover .seek-track, .seek-wrap.dragging .seek-track { height: 5px; }
    .seek-fill {
      height: 100%; width: 0%; position: relative;
      background: linear-gradient(90deg, #990823 0%, #E01138 35%, #FF1744 75%, #FF6B8B 96%, #FFE3E9 100%);
      box-shadow:
        0 0 6px rgba(255,23,68,0.95),
        0 0 16px rgba(255,23,68,0.78),
        0 0 32px rgba(255,23,68,0.48),
        0 3px 22px rgba(255,23,68,0.45);
    }
    .dock.bypassed .seek-fill {
      background: linear-gradient(90deg, #52525b 0%, #a1a1aa 85%, #f4f4f5 100%);
      box-shadow: 0 0 10px rgba(212,212,216,0.55);
    }
    .seek-tip-flare {
      position: absolute; right: -3px; top: 50%; transform: translateY(-50%);
      width: 10px; height: 10px; border-radius: 50%; pointer-events: none;
      background: radial-gradient(circle, #ffffff 0%, #ff5c7c 45%, rgba(255,23,68,0) 75%);
      box-shadow: 0 0 14px 4px rgba(255,23,68,0.92), 0 0 28px 8px rgba(255,23,68,0.5);
    }
    .dock.bypassed .seek-tip-flare {
      background: radial-gradient(circle, #ffffff 0%, #a1a1aa 50%, rgba(161,161,170,0) 75%);
      box-shadow: 0 0 10px 2px rgba(228,228,231,0.65);
    }
    .seek-knob {
      position: absolute; right: -7px; top: 50%; transform: translateY(-50%) scale(0);
      width: 14px; height: 14px; border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #ffffff 0%, #ffe4ea 55%, #ff8da5 100%);
      border: 2px solid #FF1744;
      box-shadow: 0 0 14px rgba(255,23,68,1), 0 0 28px rgba(255,23,68,0.65);
      transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .seek-wrap:hover .seek-knob, .seek-wrap.dragging .seek-knob { transform: translateY(-50%) scale(1); }

    .now-playing { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .now-playing-click { display: flex; align-items: center; gap: 12px; min-width: 0; flex: 1; cursor: pointer; }
    .art-box {
      width: 50px; height: 50px; border-radius: 11px; overflow: hidden; flex-shrink: 0;
      background: #000; border: 1px solid rgba(255,255,255,0.16);
      box-shadow: 0 6px 18px rgba(0,0,0,0.72), inset 0 1px 0 rgba(255,255,255,0.2);
    }
    .art-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .track-meta { min-width: 0; flex: 1; }
    .track-title {
      font-size: 13.5px; font-weight: 750; color: #fff;
      text-shadow: 0 1px 8px rgba(0,0,0,0.85);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; line-height: 1.25;
    }
    .track-artist {
      font-size: 11.5px; color: #b4b4be; margin-top: 2px; width: fit-content; max-width: 100%;
      text-shadow: 0 1px 6px rgba(0,0,0,0.85);
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      transition: color 0.14s;
    }
    .track-artist:hover { color: #FF7597; text-decoration: underline; }

    /* Upgraded Sculpted Hardware Transport Controls (zero backdrop-filter over live canvas!) */
    .transport-col { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; }
    .transport {
      display: flex; align-items: center; justify-content: center; gap: 10px;
      padding: 4px 10px; border-radius: 999px;
      background: rgba(8,8,12,0.74);
      border: 1px solid rgba(255,255,255,0.08);
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.07), 0 6px 20px rgba(0,0,0,0.48);
    }
    .ctrl-btn {
      position: relative; width: 34px; height: 34px; border-radius: 50%;
      border: 1px solid transparent; cursor: pointer;
      background: transparent; color: #c4c4cc;
      display: flex; align-items: center; justify-content: center;
      transition: all 0.16s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .ctrl-btn:hover {
      background: linear-gradient(180deg, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.04) 100%);
      border-color: rgba(255,255,255,0.14); color: #fff;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.18), 0 4px 12px rgba(0,0,0,0.45);
      transform: translateY(-0.5px);
    }
    .ctrl-btn:active { transform: scale(0.92); }
    .ctrl-btn.active {
      color: #FF2952; background: rgba(255,23,68,0.12); border-color: rgba(255,23,68,0.28);
    }
    .ctrl-btn.active::after {
      content: ''; position: absolute; bottom: 2px; left: 50%; transform: translateX(-50%);
      width: 4px; height: 4px; border-radius: 50%; background: #FF1744; box-shadow: 0 0 8px #FF1744;
    }
    .skip-btn {
      width: 38px; height: 38px; border-radius: 50%;
      border: 1px solid rgba(255,255,255,0.13);
      background: linear-gradient(180deg, rgba(44,44,52,0.88) 0%, rgba(16,16,21,0.94) 100%);
      color: #f4f4f5; cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.22), inset 0 -1px 2px rgba(0,0,0,0.7), 0 4px 14px rgba(0,0,0,0.6);
      transition: all 0.16s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .skip-btn:hover {
      border-color: rgba(255,23,68,0.55);
      background: linear-gradient(180deg, rgba(64,30,40,0.92) 0%, rgba(22,14,18,0.96) 100%);
      color: #fff;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.28), 0 0 16px rgba(255,23,68,0.32), 0 6px 16px rgba(0,0,0,0.65);
      transform: translateY(-1px);
    }
    .skip-btn:active { transform: scale(0.93); }
    .play-btn {
      position: relative; width: 46px; height: 46px; border-radius: 50%;
      border: 1px solid rgba(255,130,155,0.55); cursor: pointer;
      background:
        radial-gradient(circle at 35% 22%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0) 48%),
        linear-gradient(180deg, #FF335C 0%, #E01138 55%, #A60826 100%);
      color: #fff; display: flex; align-items: center; justify-content: center;
      box-shadow:
        0 0 0 3px rgba(255,23,68,0.16),
        0 6px 22px rgba(255,23,68,0.58),
        0 2px 6px rgba(0,0,0,0.7),
        inset 0 1.5px 1px rgba(255,255,255,0.45),
        inset 0 -2px 4px rgba(105,0,22,0.65);
      transition: all 0.15s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .play-btn:hover {
      transform: scale(1.06) translateY(-1px); filter: brightness(1.08);
      box-shadow:
        0 0 0 4px rgba(255,23,68,0.24),
        0 8px 28px rgba(255,23,68,0.78),
        0 2px 8px rgba(0,0,0,0.75),
        inset 0 1.5px 1.5px rgba(255,255,255,0.55),
        inset 0 -2px 4px rgba(105,0,22,0.65);
    }
    .play-btn:active { transform: scale(0.95); }
    .play-btn svg { filter: drop-shadow(0 1px 3px rgba(0,0,0,0.45)); }
    .play-tri { margin-left: 2.5px; }
    .time-readout {
      font-family: ui-monospace, Consolas, monospace; font-size: 10.5px; font-weight: 600;
      color: #9a9aa6; letter-spacing: 0.05em; line-height: 1;
      text-shadow: 0 1px 6px rgba(0,0,0,0.9); font-variant-numeric: tabular-nums;
    }

    .right-col { display: flex; align-items: center; justify-content: flex-end; gap: 10px; }
    .vol-wrap {
      display: flex; align-items: center; gap: 7px; width: 134px;
      padding: 3px 8px 3px 4px; border-radius: 999px;
      background: rgba(8,8,12,0.45); border: 1px solid rgba(255,255,255,0.06);
    }
    .vol-pct { font-family: ui-monospace, monospace; font-size: 10px; font-weight: 600; color: #a1a1aa; width: 30px; text-align: right; font-variant-numeric: tabular-nums; }
    .v-sep { width: 1px; height: 24px; background: rgba(255,255,255,0.1); flex-shrink: 0; }
    .power-pill {
      height: 36px; border-radius: 11px; cursor: pointer; padding: 0 13px;
      display: flex; align-items: center; gap: 8px;
      border: 1px solid rgba(255,50,90,0.58);
      background: linear-gradient(180deg, rgba(255,23,68,0.28) 0%, rgba(168,10,42,0.26) 100%);
      color: #fff; font-size: 11px; font-weight: 800; letter-spacing: 0.05em;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.24), 0 0 18px rgba(255,23,68,0.28), 0 4px 12px rgba(0,0,0,0.5);
      transition: all 0.15s; white-space: nowrap;
    }
    .power-pill:hover {
      background: linear-gradient(180deg, rgba(255,23,68,0.42) 0%, rgba(190,12,48,0.36) 100%);
      transform: translateY(-0.5px);
    }
    .power-pill.off {
      border-color: rgba(255,255,255,0.14);
      background: linear-gradient(180deg, rgba(38,38,44,0.72) 0%, rgba(18,18,22,0.84) 100%);
      color: #a1a1aa; box-shadow: inset 0 1px 0 rgba(255,255,255,0.1);
    }
    .power-dot { width: 7px; height: 7px; border-radius: 50%; background: #FF2952; box-shadow: 0 0 10px #FF1744; }
    .power-pill.off .power-dot { background: #52525b; box-shadow: none; }
    .dsp-btn {
      width: 36px; height: 36px; border-radius: 11px; cursor: pointer;
      border: 1px solid rgba(255,255,255,0.14);
      background: linear-gradient(180deg, rgba(40,40,48,0.82) 0%, rgba(18,18,23,0.92) 100%);
      color: #f4f4f5;
      display: flex; align-items: center; justify-content: center;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.2), 0 4px 12px rgba(0,0,0,0.5);
      transition: all 0.15s;
    }
    .dsp-btn:hover, .dsp-btn.open {
      border-color: rgba(255,23,68,0.62);
      background: linear-gradient(180deg, rgba(255,23,68,0.28) 0%, rgba(160,10,42,0.24) 100%);
      color: #fff;
      box-shadow: inset 0 1px 0 rgba(255,255,255,0.24), 0 0 16px rgba(255,23,68,0.3);
      transform: translateY(-0.5px);
    }
  `;

  // ── Mount Complete Custom Studio App ────────────────────────────────────
  let mounted = false;

  function mountApp() {
    if (mounted || !document.body || document.getElementById('redamp-studio-host')) return;
    mounted = true;

    const host = document.createElement('div');
    host.id = 'redamp-studio-host';
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000;';
    mountYouTubeBar();
    document.body.appendChild(host);

    const shadow = host.attachShadow({ mode: 'open' });
    const styleEl = document.createElement('style');
    styleEl.textContent = uiCss;
    shadow.appendChild(styleEl);

    // Frameless resize grips (hidden automatically while in locked Mini-Deck mode)
    const rzNodes = [];
    ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'].forEach((dir) => {
      const node = h('div', {
        className: `rz rz-${dir}`,
        onPointerdown: (e) => { if (e.button === 0 && !uiState.miniMode) postRustIpc({ cmd: 'win_resize', dir }); },
      });
      rzNodes.push(node);
      shadow.appendChild(node);
    });

    // ── App Navigation & State ──
    let savedViz = {};
    try {
      const parsed = JSON.parse(localStorage.getItem('redamp_viz_prefs_v1') || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) savedViz = parsed;
    } catch (_) {}
    const vizModeOk = Boolean(viz && Array.isArray(viz.MODES) && viz.MODES.some((m) => m.id === savedViz.mode));
    const vizPaletteOk = Boolean(viz && viz.PALETTES && Object.prototype.hasOwnProperty.call(viz.PALETTES, savedViz.palette));
    let miniVizSaved = 'phoenix';
    try {
      const raw = localStorage.getItem('redamp_mini_viz_v1');
      if (typeof raw === 'string' && raw.length > 0 && raw.length <= 32) miniVizSaved = raw;
    } catch (_) {}
    let vidPaneLargeSaved = true;
    try { vidPaneLargeSaved = localStorage.getItem('redamp_vid_pane_large_v1') !== '0'; } catch (_) {}
    let closeToTraySaved = false;
    try { closeToTraySaved = localStorage.getItem('redamp_close_to_tray_v1') === '1'; } catch (_) {}

    const uiState = {
      dspOpen: false,
      isSeeking: false,
      history: [],
      histIdx: -1,
      currentView: { type: 'home', browseId: 'FEmusic_home', params: '', title: 'Home' },
      currentVideoId: '',
      currentArt: '',
      npTab: 'queue',
      queueData: [],
      lyricsBrowseId: '',
      lyricsCacheVid: '',
      lyricsResult: null,
      vizMode: vizModeOk ? savedViz.mode : 'milkdrop',
      vizPalette: vizPaletteOk ? savedViz.palette : 'ruby',
      vizAutoCycle: savedViz.autoCycle === true,
      vizFullscreen: false,
      miniMode: false,
      modeSwitching: false,
      miniSearchOpen: false,
      miniDrawerTab: 'search',
      miniAlwaysOnTop: false,
      miniVizMode: miniVizSaved,
      vidPaneLarge: vidPaneLargeSaved,
      eqOpen: false,
      closeToTray: closeToTraySaved,
      sleepEndMs: 0,
      sleepEndOfTrack: false,
      sleepLabel: 'Off',
      renderToken: 0,
    };

    function saveVizPrefs() {
      try {
        localStorage.setItem('redamp_viz_prefs_v1', JSON.stringify({
          mode: uiState.vizMode,
          palette: uiState.vizPalette,
          autoCycle: uiState.vizAutoCycle,
        }));
      } catch (_) {}
      try { window.__redampPersistSettings && window.__redampPersistSettings(); } catch (_) {}
    }

    const navButtons = {};
    let npVizCanvas = null;
    let npArtEl = null;
    let npTitleEl = null;
    let npArtistEl = null;
    let fullVizCanvas = null;
    let fullVizCtx = null;
    let fullVizW = 0;
    let fullVizH = 0;
    let fullVizArtEl = null;
    let fullVizTitleEl = null;
    let fullVizSubEl = null;
    let fullVizCycleTimer = null;
    let fullVizResizeObs = null;
    let fullVizFsBtn = null;

    function setVizFullscreen(enabled) {
      const next = Boolean(enabled);
      if (uiState.vizFullscreen === next) return;
      uiState.vizFullscreen = next;
      shell.classList.toggle('viz-fullscreen', next);
      postRustIpc({ cmd: 'win_fullscreen', enabled: next });
      relayoutPaneSoon();
      if (fullVizFsBtn && fullVizFsBtn.isConnected) {
        fullVizFsBtn.classList.toggle('active', next);
        fullVizFsBtn.textContent = next ? 'Exit Fullscreen (Esc)' : 'Fullscreen (F)';
      }
    }

    function resetStageRefs() {
      if (uiState.vizFullscreen) setVizFullscreen(false);
      stage.classList.remove('viz-mode');
      npVizCanvas = null;
      npArtEl = null;
      npTitleEl = null;
      npArtistEl = null;
      fullVizCanvas = null;
      fullVizCtx = null;
      fullVizArtEl = null;
      fullVizTitleEl = null;
      fullVizSubEl = null;
      fullVizFsBtn = null;
      if (fullVizCycleTimer) { clearInterval(fullVizCycleTimer); fullVizCycleTimer = null; }
      if (fullVizResizeObs) { fullVizResizeObs.disconnect(); fullVizResizeObs = null; }
    }

    // ── Top Bar ──
    const backBtn = h('button', { className: 'nav-arrow', type: 'button', title: 'Back', disabled: 'true' }, [
      makeIcon(14, [svgEl('polyline', { points: '15 18 9 12 15 6' })], 'currentColor', 'none', 2.2),
    ]);
    const fwdBtn = h('button', { className: 'nav-arrow', type: 'button', title: 'Forward', disabled: 'true' }, [
      makeIcon(14, [svgEl('polyline', { points: '9 18 15 12 9 6' })], 'currentColor', 'none', 2.2),
    ]);

    // ── Live Search Suggestions + Recent Searches ──
    // Session memory only. Not written to localStorage or settings.json.
    let recentSearches = [];
    try { localStorage.removeItem('redamp_recent_searches_v1'); } catch (_) {}

    function saveRecentSearches() {}
    function pushRecentSearch(q) {
      const clean = (q || '').trim().slice(0, 200);
      if (!clean) return;
      recentSearches = [clean, ...recentSearches.filter((x) => x.toLowerCase() !== clean.toLowerCase())].slice(0, 8);
      saveRecentSearches();
    }

    const searchInput = h('input', {
      className: 'search-input', type: 'text', placeholder: 'Search songs, artists, albums... (/)', autocomplete: 'off',
    });
    const searchDropdown = h('div', { className: 'search-dropdown' });
    let sdropItems = [];
    let sdropIdx = -1;
    let sugTimer = null;
    let sugToken = 0;

    function closeSearchDropdown() {
      searchDropdown.classList.remove('open');
      sdropItems = [];
      sdropIdx = -1;
    }

    function submitSearchQuery(q) {
      const clean = (q || '').trim();
      if (!clean) return;
      searchInput.value = clean;
      searchClear.classList.add('show');
      pushRecentSearch(clean);
      closeSearchDropdown();
      searchInput.blur();
      navigateTo({ type: 'search', query: clean, params: '', title: clean });
    }

    function highlightSdrop(idx) {
      sdropIdx = idx;
      searchDropdown.querySelectorAll('.sdrop-item').forEach((el, i) => {
        el.classList.toggle('active', i === idx);
      });
    }

    function renderRecentDropdown() {
      clearEl(searchDropdown);
      sdropItems = [];
      sdropIdx = -1;
      if (recentSearches.length === 0) {
        searchDropdown.classList.remove('open');
        return;
      }
      searchDropdown.appendChild(h('div', { className: 'sdrop-head' }, [
        h('span', { text: 'Recent Searches' }),
        h('button', {
          className: 'sdrop-clear', type: 'button', text: 'Clear all',
          onMousedown: (e) => e.preventDefault(),
          onClick: () => { recentSearches = []; saveRecentSearches(); closeSearchDropdown(); },
        }),
      ]));
      recentSearches.forEach((q) => {
        sdropItems.push({ type: 'query', text: q });
        const delBtn = h('button', {
          className: 'sdrop-del', type: 'button', title: 'Remove', text: '×',
          onMousedown: (e) => e.preventDefault(),
          onClick: (e) => {
            e.stopPropagation();
            recentSearches = recentSearches.filter((x) => x !== q);
            saveRecentSearches();
            renderRecentDropdown();
          },
        });
        searchDropdown.appendChild(h('button', {
          className: 'sdrop-item', type: 'button',
          onMousedown: (e) => e.preventDefault(),
          onClick: () => submitSearchQuery(q),
        }, [
          makeIcon(13, [svgEl('circle', { cx: 12, cy: 12, r: 9 }), svgEl('polyline', { points: '12 7 12 12 15 14' })], '#71717a', 'none', 2),
          h('div', { className: 'sdrop-text' }, [h('div', { className: 'sdrop-title', text: q })]),
          delBtn,
        ]));
      });
      searchDropdown.classList.add('open');
    }

    function renderSuggestionsDropdown(list) {
      clearEl(searchDropdown);
      sdropItems = list;
      sdropIdx = -1;
      if (!list || list.length === 0) {
        searchDropdown.classList.remove('open');
        return;
      }
      list.forEach((entry) => {
        if (entry.type === 'item' && entry.item) {
          const it = entry.item;
          const img = h('img', {
            className: 'sdrop-thumb' + (it.isRound ? ' round' : ''),
            src: it.thumbnail || LOGO_URI, alt: '', draggable: 'false',
          });
          img.addEventListener('error', () => { if (img.src !== LOGO_URI) img.src = LOGO_URI; });
          searchDropdown.appendChild(h('button', {
            className: 'sdrop-item', type: 'button',
            onMousedown: (e) => e.preventDefault(),
            onClick: () => {
              pushRecentSearch(it.title);
              closeSearchDropdown();
              searchInput.blur();
              handleOpenItem(it);
            },
          }, [
            img,
            h('div', { className: 'sdrop-text' }, [
              h('div', { className: 'sdrop-title', text: it.title }),
              it.subtitle ? h('div', { className: 'sdrop-sub', text: it.subtitle }) : null,
            ]),
          ]));
        } else {
          searchDropdown.appendChild(h('button', {
            className: 'sdrop-item', type: 'button',
            onMousedown: (e) => e.preventDefault(),
            onClick: () => submitSearchQuery(entry.text),
          }, [
            makeIcon(13, [svgEl('circle', { cx: 11, cy: 11, r: 8 }), svgEl('line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 })], '#71717a', 'none', 2),
            h('div', { className: 'sdrop-text' }, [h('div', { className: 'sdrop-title', text: entry.text })]),
          ]));
        }
      });
      searchDropdown.classList.add('open');
    }

    const searchClear = h('button', {
      className: 'search-clear', type: 'button', title: 'Clear', text: '×',
      onClick: () => {
        searchInput.value = '';
        searchClear.classList.remove('show');
        searchInput.focus();
        renderRecentDropdown();
      },
    });
    searchInput.addEventListener('focus', () => {
      const q = searchInput.value.trim();
      if (!q) renderRecentDropdown();
      else {
        clearTimeout(sugTimer);
        const tok = ++sugToken;
        api.fetchSearchSuggestions(q).then((list) => {
          if (tok === sugToken && shadow.activeElement === searchInput) renderSuggestionsDropdown(list);
        }).catch(() => {});
      }
    });
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim();
      searchClear.classList.toggle('show', searchInput.value.length > 0);
      clearTimeout(sugTimer);
      if (!q) { renderRecentDropdown(); return; }
      const tok = ++sugToken;
      sugTimer = setTimeout(() => {
        api.fetchSearchSuggestions(q).then((list) => {
          if (tok === sugToken && searchInput.value.trim() === q) renderSuggestionsDropdown(list);
        }).catch(() => {});
      }, 180);
    });
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeSearchDropdown();
        searchInput.blur();
        return;
      }
      if (!searchDropdown.classList.contains('open') || sdropItems.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlightSdrop((sdropIdx + 1) % sdropItems.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlightSdrop(sdropIdx <= 0 ? sdropItems.length - 1 : sdropIdx - 1);
      } else if (e.key === 'Enter' && sdropIdx >= 0 && sdropItems[sdropIdx]) {
        e.preventDefault();
        const chosen = sdropItems[sdropIdx];
        if (chosen.type === 'item' && chosen.item) {
          pushRecentSearch(chosen.item.title);
          closeSearchDropdown();
          searchInput.blur();
          handleOpenItem(chosen.item);
        } else {
          submitSearchQuery(chosen.text);
        }
      }
    });

    const searchForm = h('form', {
      className: 'search-form',
      onSubmit: (e) => {
        e.preventDefault();
        submitSearchQuery(searchInput.value);
      },
    }, [
      h('span', { className: 'search-icon' }, [makeIcon(14, [
        svgEl('circle', { cx: 11, cy: 11, r: 8 }),
        svgEl('line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 }),
      ])]),
      searchInput,
      searchClear,
      searchDropdown,
    ]);

    const continueAsGuest = () => {
      showToast("You're using RedAmp as a guest.");
      const viewType = uiState.currentView && uiState.currentView.type;
      if (viewType === 'library' || viewType === 'liked') {
        navigateTo({ type: 'home', browseId: 'FEmusic_home', params: '', title: 'Home' });
      }
    };
    const openYouTubeToSignIn = () => {
      if (!ytGate.manual) toggleManualYouTube();
    };
    ytToggleBtn = h('button', {
      className: 'yt-toggle', type: 'button', title: 'Show YouTube (Ctrl+Y)',
      onClick: () => toggleManualYouTube(),
    }, [
      makeIcon(13, [
        svgEl('rect', { x: 3, y: 5, width: 18, height: 14, rx: 3 }),
        svgEl('polygon', { points: '10 9 15 12 10 15' }),
      ], 'currentColor', 'none', 1.8),
      h('span', { text: 'YouTube' }),
    ]);
    const ytSwitchBtn = h('button', {
      className: 'yt-switch', type: 'button',
      title: 'Opens the real YouTube Music page, where you sign in or out with YouTube\'s own controls.',
      onClick: openYouTubeToSignIn,
    }, [
      h('span', { className: 'yt-switch-long', text: 'Switch to YouTube to sign in' }),
      h('span', { className: 'yt-switch-short', text: 'YouTube sign-in' }),
    ]);

    const macMaxBtn = h('button', {
      className: 'mac-dot mac-max', type: 'button', title: 'Maximize',
      onClick: () => postRustIpc({ cmd: 'win_maximize' }),
    }, [globeGlyph('max')]);
    function paintMaximized(maxed) {
      const on = Boolean(maxed);
      clearEl(macMaxBtn);
      macMaxBtn.appendChild(globeGlyph(on ? 'restore' : 'max'));
      macMaxBtn.title = on ? 'Restore' : 'Maximize';
    }
    window.__redampSetMaximized = (on) => paintMaximized(on);
    const macControls = h('div', { className: 'mac-controls' }, [
      h('button', { className: 'mac-dot mac-min', type: 'button', title: 'Minimize', onClick: () => postRustIpc({ cmd: 'win_minimize' }) }, [
        globeGlyph('min'),
      ]),
      macMaxBtn,
      h('button', {
        className: 'mac-dot mac-cls', type: 'button', title: 'Close',
        onClick: () => postRustIpc({ cmd: uiState.closeToTray ? 'win_hide_tray' : 'win_close' }),
      }, [
        globeGlyph('close'),
      ]),
    ]);

    const topbar = h('header', { className: 'topbar' }, [
      h('button', {
        className: 'brand-lockup', type: 'button', title: 'Toggle RedAmp Mini Player (Alt+M)',
        onClick: () => setMiniMode(!uiState.miniMode),
      }, [
        h('img', { src: WORDMARK_URI, alt: 'RedAmp', className: 'brand-crest', draggable: 'false' }),
        h('span', { className: 'brand-name' }, [
          h('span', { className: 'brand-red', text: 'RED' }),
          h('span', { className: 'brand-amp', text: 'AMP' }),
        ]),
      ]),
      h('div', { className: 'top-center' }, [backBtn, fwdBtn, searchForm]),
      h('div', { className: 'top-right' }, [ytToggleBtn, ytSwitchBtn, macControls]),
    ]);
    topbar.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && !e.target.closest('button, input, form, .brand-lockup')) postRustIpc({ cmd: 'win_drag' });
    });
    topbar.addEventListener('dblclick', (e) => {
      if (!e.target.closest('button, input, form, .brand-lockup')) postRustIpc({ cmd: 'win_maximize' });
    });

    // ── Left Rail ──
    function makeRailBtn(key, label, iconNode, onClick) {
      const btn = h('button', {
        className: 'rail-btn' + (key === 'home' ? ' active' : ''),
        type: 'button',
        onClick,
      }, [iconNode, h('span', { className: 'rail-tip', text: label })]);
      navButtons[key] = btn;
      return btn;
    }

    const rail = h('aside', { className: 'rail' }, [
      makeRailBtn('home', 'Home', makeIcon(19, [
        svgEl('path', { d: 'M3 10.5L12 3l9 7.5' }),
        svgEl('path', { d: 'M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5' }),
      ]), () => navigateTo({ type: 'home', browseId: 'FEmusic_home', params: '', title: 'Home' })),
      makeRailBtn('explore', 'Explore', makeIcon(19, [
        svgEl('circle', { cx: 12, cy: 12, r: 9 }),
        svgEl('polygon', { points: '16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76' }),
      ]), () => navigateTo({ type: 'explore', browseId: 'FEmusic_explore', params: '', title: 'Explore' })),
      makeRailBtn('library', 'Library', makeIcon(19, [
        svgEl('path', { d: 'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20' }),
      ]), () => navigateTo({ type: 'library', browseId: 'FEmusic_library_landing', params: '', title: 'Library' })),
      makeRailBtn('liked', 'Liked Songs', makeIcon(19, [
        svgEl('path', { d: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z' }),
      ]), () => navigateTo({ type: 'liked', browseId: 'VLLM', params: '', title: 'Liked Songs' })),
      makeRailBtn('nowplaying', 'Now Playing', makeIcon(19, [
        svgEl('line', { x1: 8, y1: 6, x2: 21, y2: 6 }),
        svgEl('line', { x1: 8, y1: 12, x2: 21, y2: 12 }),
        svgEl('line', { x1: 8, y1: 18, x2: 21, y2: 18 }),
        svgEl('line', { x1: 3, y1: 6, x2: 3.01, y2: 6 }),
        svgEl('line', { x1: 3, y1: 12, x2: 3.01, y2: 12 }),
        svgEl('line', { x1: 3, y1: 18, x2: 3.01, y2: 18 }),
      ]), () => navigateTo({ type: 'nowplaying', title: 'Now Playing' })),
      makeRailBtn('visualizer', 'Visualizer (14 Modes)', makeIcon(19, [
        svgEl('path', { d: 'M2 12h2.5l2-6 3 12 3-15 2.5 11 2-4 2 2H22' }),
      ]), () => navigateTo({ type: 'visualizer', title: 'Visualizer' })),
      h('div', { className: 'rail-spacer' }),
      h('div', { className: 'rail-bottom' }, [
        h('button', {
          className: 'rail-btn', type: 'button',
          title: 'Hide window to the system tray (Alt+H). Does not download.',
          'aria-label': 'Hide window to the system tray. Does not download.',
          onClick: () => postRustIpc({ cmd: 'win_hide_tray' }),
        }, [
          makeIcon(18, [
            svgEl('path', { d: 'M12 3v12' }),
            svgEl('polyline', { points: '7 10 12 15 17 10' }),
            svgEl('path', { d: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2' }),
          ]),
          h('span', { className: 'rail-tip', text: 'Hide window to the system tray (Alt+H). Does not download.' }),
        ]),
        h('button', {
          className: 'rail-refresh-btn', type: 'button', title: 'Full Refresh RedAmp (Ctrl+R)',
          onClick: () => postRustIpc({ cmd: 'app_reload' }),
        }, [
          makeIcon(18, [
            svgEl('path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }),
            svgEl('polyline', { points: '21 3 21 9 15 9' }),
          ], 'currentColor', 'none', 2.0),
          h('span', { className: 'rail-tip', text: 'Refresh App (Ctrl+R)' }),
        ]),
      ]),
    ]);

    // ── Main Stage Container ──
    const ambientArt = h('div', { className: 'ambient-art' });
    const stage = h('main', { className: 'stage' });
    const stageWrap = h('div', { className: 'stage-wrap' }, [
      h('div', { className: 'ambient-bg' }, [ambientArt, h('div', { className: 'ambient-vignette' })]),
      stage,
    ]);

    // ── Studio DSP Popover (Presets + Custom Save + 10-Band EQ + Crossover + Stereo Balance) ──
    const dspBadge = h('span', { className: 'badge', text: 'STUDIO' });
    const vizCanvas = h('canvas', { className: 'viz-canvas' });
    const vizTag = h('div', { className: 'viz-tag', text: 'VOL LOCK · ZERO-DC' });
    const aiToggle = h('button', { className: 'switch on', type: 'button', 'aria-label': 'Toggle Sound Enhancer' });
    const lowBtn = h('button', { className: 'seg-btn', type: 'button', text: 'Low' });
    const highBtn = h('button', { className: 'seg-btn active', type: 'button', text: 'High' });
    const bassVal = h('span', { className: 'slider-val', text: '+2.4 dB' });
    const bassSlider = h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(dsp.state.subBass) });
    const xoverBtns = {};
    const xoverPills = h('div', { className: 'xover-pills' }, [60, 80, 100].map((hz) => {
      const b = h('button', {
        className: 'xover-pill' + (dsp.state.bassFreq === hz ? ' active' : ''),
        type: 'button', text: `${hz}Hz`,
        onClick: () => {
          dsp.state.preset = 'custom';
          dsp.state.bassFreq = hz;
          dsp.applyAudioParams();
          dsp.saveState();
          renderDspUI();
        },
      });
      xoverBtns[hz] = b;
      return b;
    }));
    const widthVal = h('span', { className: 'slider-val', text: '45%' });
    const widthSlider = h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(dsp.state.spatialWidth) });
    const reverbVal = h('span', { className: 'slider-val', text: '16%' });
    const reverbSlider = h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(dsp.state.reverb) });
    const balVal = h('span', {
      className: 'slider-val', text: 'Center', style: 'cursor:pointer;', title: 'Click to center balance',
      onClick: () => {
        dsp.state.preset = 'custom';
        dsp.state.balance = 0;
        dsp.applyAudioParams();
        dsp.saveState();
        renderDspUI();
      },
    });
    const balSlider = h('input', { type: 'range', min: '-1', max: '1', step: '0.02', value: String(dsp.state.balance) });
    balSlider.addEventListener('dblclick', () => {
      dsp.state.preset = 'custom';
      dsp.state.balance = 0;
      dsp.applyAudioParams();
      dsp.saveState();
      renderDspUI();
    });

    // Collapsible 10-Band Graphic EQ
    const eqSliders = [];
    const eqDbLabels = [];
    const eqCols = [];
    const eqGrid = h('div', { className: 'eq-grid' }, (dsp.EQ_LABELS || []).map((lbl, idx) => {
      const dbEl = h('span', { className: 'eq-db', text: '0' });
      const sl = h('input', {
        className: 'eq-slider', type: 'range', min: '-8', max: '8', step: '0.5',
        value: String(dsp.state.eq[idx] || 0),
        title: `${lbl} Hz (double-click to reset)`,
      });
      sl.addEventListener('input', (e) => {
        dsp.state.preset = 'custom';
        dsp.state.eq[idx] = parseFloat(e.target.value);
        dsp.applyAudioParams();
        dsp.saveState();
        renderDspUI();
      });
      sl.addEventListener('dblclick', () => {
        dsp.state.preset = 'custom';
        dsp.state.eq[idx] = 0;
        dsp.applyAudioParams();
        dsp.saveState();
        renderDspUI();
      });
      const col = h('div', { className: 'eq-col' }, [dbEl, sl, h('span', { className: 'eq-freq', text: lbl })]);
      eqSliders.push(sl);
      eqDbLabels.push(dbEl);
      eqCols.push(col);
      return col;
    }));
    const eqToggleLabel = h('span', { className: 'label-sub', text: 'Expand ▾' });
    const eqFlatBtn = h('button', {
      className: 'xover-pill', type: 'button', text: 'Flat',
      onClick: (e) => {
        e.stopPropagation();
        dsp.state.preset = 'custom';
        dsp.state.eq = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        dsp.applyAudioParams();
        dsp.saveState();
        renderDspUI();
      },
    });
    const eqHeadBtn = h('button', {
      className: 'eq-head-btn', type: 'button',
      onClick: () => {
        uiState.eqOpen = !uiState.eqOpen;
        eqGrid.classList.toggle('open', uiState.eqOpen);
        eqToggleLabel.textContent = uiState.eqOpen ? 'Hide ▴' : 'Expand ▾';
      },
    }, [
      h('span', { className: 'label-main', text: '10-Band Graphic EQ' }),
      h('span', { style: 'display:flex;align-items:center;gap:8px;' }, [eqFlatBtn, eqToggleLabel]),
    ]);

    const abBtn = h('button', { className: 'btn-ab', type: 'button', text: 'HOLD TO COMPARE (A/B · ALT+B)' });

    const presetRow = h('div', { className: 'preset-row' });
    const presetNameInput = h('input', {
      className: 'preset-name-input', type: 'text', placeholder: 'Custom preset name...', maxlength: '20', autocomplete: 'off',
    });
    const presetSaveRow = h('div', { className: 'preset-save-row' }, [
      presetNameInput,
      h('button', {
        className: 'mini-btn accent', type: 'button', text: 'Save',
        onClick: () => commitSavePreset(),
      }),
      h('button', {
        className: 'mini-btn', type: 'button', text: 'Cancel',
        onClick: () => { presetSaveRow.classList.remove('open'); presetNameInput.value = ''; },
      }),
    ]);
    presetNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitSavePreset(); }
      if (e.key === 'Escape') { presetSaveRow.classList.remove('open'); presetNameInput.blur(); }
    });

    function commitSavePreset() {
      const name = presetNameInput.value.trim();
      if (!name) return;
      dsp.saveCurrentAsPreset(name);
      presetNameInput.value = '';
      presetSaveRow.classList.remove('open');
      rebuildPresetBar();
      renderDspUI();
      showToast(`Saved preset "${name}"`);
    }

    let presetButtons = {};
    function rebuildPresetBar() {
      clearEl(presetRow);
      presetButtons = {};
      const builtIn = Object.entries(dsp.PRESETS);
      const custom = Object.entries(dsp.getCustomPresets());

      for (const [key, cfg] of builtIn) {
        const btn = h('button', {
          className: 'preset-btn' + (dsp.state.preset === key ? ' active' : ''),
          type: 'button', text: cfg.label,
          onClick: () => { dsp.applyPreset(key); renderDspUI(); },
        });
        presetButtons[key] = btn;
        presetRow.appendChild(btn);
      }
      for (const [key, cfg] of custom) {
        const del = h('span', {
          className: 'preset-del', title: 'Delete preset', text: '×',
          onClick: (e) => {
            e.stopPropagation();
            dsp.deleteCustomPreset(key);
            rebuildPresetBar();
            renderDspUI();
            showToast(`Deleted "${cfg.label}"`);
          },
        });
        const btn = h('button', {
          className: 'preset-btn' + (dsp.state.preset === key ? ' active' : ''),
          type: 'button',
          onClick: () => { dsp.applyPreset(key); renderDspUI(); },
        }, [h('span', { text: cfg.label }), del]);
        presetButtons[key] = btn;
        presetRow.appendChild(btn);
      }
      presetRow.appendChild(h('button', {
        className: 'preset-btn preset-add', type: 'button', title: 'Save current DSP & EQ as custom preset', text: '+ Save',
        onClick: () => {
          const open = presetSaveRow.classList.toggle('open');
          if (open) setTimeout(() => presetNameInput.focus(), 20);
        },
      }));
    }
    rebuildPresetBar();

    // Output Device Selector, Sleep Timer & Close-to-Tray Card
    const outputSelect = h('select', { className: 'dsp-select', title: 'Audio Output Device' }, [
      h('option', { value: '', text: 'System Default Output' }),
    ]);
    outputSelect.addEventListener('change', async () => {
      const ok = await dsp.setAudioOutput(outputSelect.value);
      const label = outputSelect.options[outputSelect.selectedIndex]?.textContent || 'Audio Output';
      showToast(ok ? `Output: ${label}` : 'Using system default output');
    });
    async function refreshAudioOutputs() {
      const list = await dsp.listAudioOutputs();
      clearEl(outputSelect);
      if (!list || list.length === 0) {
        outputSelect.appendChild(h('option', { value: '', text: 'System Default Output' }));
        return;
      }
      for (const dev of list) {
        const opt = h('option', { value: dev.deviceId, text: dev.label });
        if (dev.deviceId === dsp.state.sinkId) opt.selected = true;
        outputSelect.appendChild(opt);
      }
    }

    const sleepStatusEl = h('span', { className: 'slider-val', text: 'Off' });
    const sleepBtns = {};
    let sleepTickTimer = null;
    let sleepFadeTimer = null;

    function clearSleepTimer(silent = false) {
      if (sleepTickTimer) { clearInterval(sleepTickTimer); sleepTickTimer = null; }
      if (sleepFadeTimer) { clearInterval(sleepFadeTimer); sleepFadeTimer = null; }
      uiState.sleepEndMs = 0;
      uiState.sleepEndOfTrack = false;
      uiState.sleepLabel = 'Off';
      sleepStatusEl.textContent = 'Off';
      Object.entries(sleepBtns).forEach(([k, b]) => b.classList.toggle('active', k === 'off'));
      if (!silent) showToast('Sleep timer cancelled');
    }

    function executeSleepFadePause() {
      const startVol = dsp.state.volume;
      const v = dsp.getActiveVideo();
      if (!v || v.paused) { clearSleepTimer(true); return; }
      let step = 0;
      const steps = 16;
      if (sleepFadeTimer) clearInterval(sleepFadeTimer);
      sleepFadeTimer = setInterval(() => {
        step++;
        const frac = Math.max(0, 1 - step / steps);
        dsp.state.volume = startVol * frac;
        dsp.applyAudioParams();
        if (step >= steps) {
          clearInterval(sleepFadeTimer);
          sleepFadeTimer = null;
          if (!v.paused) v.pause();
          dsp.state.volume = startVol;
          dsp.applyAudioParams();
          renderVolumeUI();
          clearSleepTimer(true);
          showToast('Sleep timer paused playback');
        }
      }, 250);
    }

    function setSleepPreset(key, mins) {
      if (sleepTickTimer) { clearInterval(sleepTickTimer); sleepTickTimer = null; }
      if (sleepFadeTimer) { clearInterval(sleepFadeTimer); sleepFadeTimer = null; }
      Object.entries(sleepBtns).forEach(([k, b]) => b.classList.toggle('active', k === key));
      if (key === 'off') { clearSleepTimer(false); return; }
      if (key === 'track') {
        uiState.sleepEndMs = 0;
        uiState.sleepEndOfTrack = true;
        uiState.sleepLabel = 'End of Track';
        sleepStatusEl.textContent = 'End of Track';
        showToast('Sleep timer: End of current track');
        return;
      }
      uiState.sleepEndOfTrack = false;
      uiState.sleepEndMs = Date.now() + mins * 60_000;
      uiState.sleepLabel = `${mins}m`;
      const updateCountdown = () => {
        const rem = Math.max(0, uiState.sleepEndMs - Date.now());
        if (rem <= 0) {
          clearInterval(sleepTickTimer);
          sleepTickTimer = null;
          executeSleepFadePause();
          return;
        }
        const sec = Math.ceil(rem / 1000);
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        sleepStatusEl.textContent = `${m}:${s < 10 ? '0' : ''}${s}`;
      };
      updateCountdown();
      sleepTickTimer = setInterval(updateCountdown, 1000);
      showToast(`Sleep timer set for ${mins} min`);
    }

    const sleepRow = h('div', { className: 'sleep-pills' }, [
      ['off', 'Off', 0],
      ['15', '15m', 15],
      ['30', '30m', 30],
      ['45', '45m', 45],
      ['60', '60m', 60],
      ['track', 'Track', -1],
    ].map(([k, lbl, mins]) => {
      const b = h('button', {
        className: 'xover-pill' + (k === 'off' ? ' active' : ''),
        type: 'button', text: lbl,
        onClick: () => setSleepPreset(k, mins),
      });
      sleepBtns[k] = b;
      return b;
    }));

    const trayCloseSwitch = h('button', {
      className: 'switch' + (uiState.closeToTray ? ' on' : ''),
      type: 'button', 'aria-label': 'Close button hides to system tray',
      onClick: () => {
        uiState.closeToTray = !uiState.closeToTray;
        trayCloseSwitch.classList.toggle('on', uiState.closeToTray);
        try { localStorage.setItem('redamp_close_to_tray_v1', uiState.closeToTray ? '1' : '0'); } catch (_) {}
        try { window.__redampPersistSettings && window.__redampPersistSettings(); } catch (_) {}
        showToast(uiState.closeToTray ? 'Close button now hides to System Tray' : 'Close button exits RedAmp');
      },
    });

    function openRemoveDataDialog() {
      if (document.getElementById('redamp-remove-data')) return;
      let back;
      const cancelBtn = h('button', {
        className: 'mini-btn', type: 'button', text: 'Cancel',
        onClick: () => back.remove(),
      });
      const confirmBtn = h('button', {
        className: 'mini-btn accent', type: 'button', text: 'Remove my data',
        onClick: () => {
          confirmBtn.disabled = true;
          cancelBtn.disabled = true;
          postRustIpc({ cmd: 'remove_my_data' });
        },
      });
      back = h('div', { id: 'redamp-remove-data', className: 'wipe-back' }, [
        h('div', {
          className: 'wipe-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Remove my data',
        }, [
          h('div', { className: 'wipe-title', text: 'Remove my data' }),
          h('p', {
            className: 'wipe-copy',
            text: 'This signs you out and deletes RedAmp\'s saved settings. RedAmp will close.',
          }),
          h('div', { className: 'wipe-actions' }, [cancelBtn, confirmBtn]),
        ]),
      ]);
      back.addEventListener('click', (e) => { if (e.target === back) back.remove(); });
      (document.body || document.documentElement).appendChild(back);
    }

    const dspPopover = h('div', { className: 'popover' }, [
      h('div', { className: 'pop-head' }, [
        h('div', { className: 'pop-title' }, [
          h('img', { src: LOGO_URI, alt: '', className: 'pop-logo', draggable: 'false' }),
          h('span', { text: 'RedAmp DSP' }),
          dspBadge,
        ]),
        h('button', {
          className: 'ctrl-btn', type: 'button', style: 'width:26px;height:26px;', title: 'Close',
          onClick: () => { uiState.dspOpen = false; renderDspUI(); },
        }, [makeIcon(14, [
          svgEl('line', { x1: 18, y1: 6, x2: 6, y2: 18 }),
          svgEl('line', { x1: 6, y1: 6, x2: 18, y2: 18 }),
        ], 'currentColor', 'none', 2.4)]),
      ]),
      presetRow,
      presetSaveRow,
      h('div', { className: 'viz-box' }, [vizCanvas, vizTag]),
      h('div', { className: 'card' }, [
        h('div', { className: 'row' }, [
          h('div', {}, [
            h('div', { className: 'label-main', text: 'Sound Enhancer' }),
            h('div', { className: 'label-sub', text: 'Harmonic air shelf. Shapes sound on this device.' }),
          ]),
          aiToggle,
        ]),
        h('div', { className: 'seg' }, [lowBtn, highBtn]),
      ]),
      h('div', { className: 'card' }, [
        h('div', {}, [
          h('div', { className: 'slider-head' }, [h('span', { className: 'label-main', text: 'Sub-Bass Warmth & Punch' }), bassVal]),
          bassSlider,
          h('div', { className: 'xover-row' }, [
            h('span', { className: 'label-sub', text: 'Crossover Frequency' }),
            xoverPills,
          ]),
        ]),
        h('div', { className: 'divider' }),
        h('div', {}, [
          h('div', { className: 'slider-head' }, [h('span', { className: 'label-main', text: 'Spatial Soundstage Width' }), widthVal]),
          widthSlider,
        ]),
        h('div', { className: 'divider' }),
        h('div', {}, [
          h('div', { className: 'slider-head' }, [h('span', { className: 'label-main', text: 'Room Reverb' }), reverbVal]),
          reverbSlider,
        ]),
        h('div', { className: 'divider' }),
        h('div', {}, [
          h('div', { className: 'slider-head' }, [h('span', { className: 'label-main', text: 'Stereo L / R Balance' }), balVal]),
          balSlider,
        ]),
      ]),
      h('div', { className: 'card' }, [eqHeadBtn, eqGrid]),
      h('div', { className: 'card' }, [
        h('div', {}, [
          h('div', { className: 'slider-head' }, [h('span', { className: 'label-main', text: 'Audio Output Device' })]),
          outputSelect,
        ]),
        h('div', { className: 'divider' }),
        h('div', {}, [
          h('div', { className: 'slider-head' }, [h('span', { className: 'label-main', text: 'Sleep Timer (4s Fade-Out)' }), sleepStatusEl]),
          sleepRow,
        ]),
        h('div', { className: 'divider' }),
        h('div', { className: 'row' }, [
          h('div', {}, [
            h('div', { className: 'label-main', text: 'Close Button Hides to Tray' }),
            h('div', { className: 'label-sub', text: 'Keep music playing in background' }),
          ]),
          trayCloseSwitch,
        ]),
      ]),
      h('div', { className: 'card' }, [
        h('div', { className: 'label-main', text: 'About RedAmp 1.0.0' }),
        h('p', { className: 'about-note', text: 'RedAmp shapes the sound on your device. It does not raise YouTube\'s bitrate or unlock higher-quality streams.' }),
        h('p', { className: 'about-note', text: 'The real YouTube player stays visible while music is loaded. Show YouTube opens the full page.' }),
        h('p', { className: 'about-note', text: 'RedAmp has no telemetry or analytics and sends nothing to its authors. The page loads from music.youtube.com, and Google and YouTube see that traffic the same way they would in a browser. Sign-in is on YouTube\'s own page. RedAmp keeps your sign-in cookies and its own settings on this PC. Each start, and again on close, it clears the rest of the web profile (history, cache, and site data) and removes ad and tracker cookies. Remove my data deletes the cookies, the saved settings, and the local profile, then closes. Nothing is uploaded by RedAmp.' }),
        h('p', { className: 'about-note', text: 'Copyright (c) 2026 Orion Anchor. Questions or issues: orion@orionanchor.com' }),
        h('p', { className: 'about-note', text: 'Not affiliated with Google or YouTube. YouTube and YouTube Music are trademarks of Google LLC.' }),
        h('div', { className: 'divider' }),
        h('button', {
          className: 'mini-btn', type: 'button', text: 'Remove my data',
          onClick: () => openRemoveDataDialog(),
        }),
      ]),
      abBtn,
    ]);

    // ── Bottom Player Dock (Full-Width Silk Bars + Wave Background Visualizer) ──
    const dockBgCanvas = h('canvas', { className: 'dock-bg-viz' });
    const seekFill = h('div', { className: 'seek-fill' }, [
      h('div', { className: 'seek-tip-flare' }),
      h('div', { className: 'seek-knob' }),
    ]);
    const seekWrap = h('div', { className: 'seek-wrap' }, [h('div', { className: 'seek-track' }, [seekFill])]);

    const artImg = h('img', { src: LOGO_URI, alt: '', 'data-redamp-asset': 'logo' });
    artImg.addEventListener('error', () => { if (artImg.src !== LOGO_URI) artImg.src = LOGO_URI; });
    const trackTitle = h('div', { className: 'track-title', text: 'Ready to Play' });
    const trackArtist = h('div', {
      className: 'track-artist', text: 'Pick any track to start', title: 'Search artist',
      onClick: (e) => {
        const raw = (trackArtist.textContent || '').trim();
        if (!raw || raw === 'Pick any track to start') return;
        e.stopPropagation();
        const primary = raw.split(/[•·,]/)[0].trim();
        if (primary) navigateTo({ type: 'search', query: primary, params: '', title: primary });
      },
    });

    const likeBtn = h('button', {
      className: 'ctrl-btn', type: 'button', title: 'Like song',
      onClick: () => {
        api.clickYtmSelector(['ytmusic-like-button-renderer #button-shape-like button', '.like button']);
        api.invalidateCachePrefix('browse:VLLM:');
      },
    }, [makeIcon(16, [svgEl('path', { d: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z' })], 'currentColor', 'none', 1.9)]);

    const shuffleBtn = h('button', {
      className: 'ctrl-btn', type: 'button', title: 'Shuffle',
      onClick: () => api.clickYtmSelector(['.shuffle button', 'tp-yt-paper-icon-button.shuffle']),
    }, [makeIcon(16, [
      svgEl('polyline', { points: '16 3 21 3 21 8' }),
      svgEl('line', { x1: 4, y1: 20, x2: 21, y2: 3 }),
      svgEl('polyline', { points: '21 16 21 21 16 21' }),
      svgEl('line', { x1: 15, y1: 15, x2: 21, y2: 21 }),
      svgEl('line', { x1: 4, y1: 4, x2: 9, y2: 9 }),
    ], 'currentColor', 'none', 1.9)]);

    const prevBtn = h('button', {
      className: 'skip-btn', type: 'button', title: 'Previous Track',
      onClick: () => api.clickYtmSelector(['.previous-button', 'tp-yt-paper-icon-button.previous-button']),
    }, [svgEl('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'currentColor' }, [
      svgEl('rect', { x: 4.5, y: 5.5, width: 2.6, height: 13, rx: 1.3 }),
      svgEl('path', { d: 'M18.2 6.2a1.2 1.2 0 0 1 1.8 1.04v9.52a1.2 1.2 0 0 1-1.8 1.04l-8.1-4.76a1.2 1.2 0 0 1 0-2.08l8.1-4.76z' }),
    ])]);

    const nextBtn = h('button', {
      className: 'skip-btn', type: 'button', title: 'Next Track',
      onClick: () => api.clickYtmSelector(['.next-button', 'tp-yt-paper-icon-button.next-button']),
    }, [svgEl('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'currentColor' }, [
      svgEl('rect', { x: 16.9, y: 5.5, width: 2.6, height: 13, rx: 1.3 }),
      svgEl('path', { d: 'M5.8 6.2a1.2 1.2 0 0 0-1.8 1.04v9.52a1.2 1.2 0 0 0 1.8 1.04l8.1-4.76a1.2 1.2 0 0 0 0-2.08L5.8 6.2z' }),
    ])]);

    const playSvg = svgEl('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'currentColor', class: 'play-tri' }, [
      svgEl('path', { d: 'M7 5.2a1.4 1.4 0 0 1 2.13-1.2l11.2 6.8a1.4 1.4 0 0 1 0 2.4l-11.2 6.8A1.4 1.4 0 0 1 7 18.8V5.2z' }),
    ]);
    const pauseSvg = svgEl('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'currentColor', style: 'display:none' }, [
      svgEl('rect', { x: 6, y: 4.5, width: 4.2, height: 15, rx: 1.8 }),
      svgEl('rect', { x: 13.8, y: 4.5, width: 4.2, height: 15, rx: 1.8 }),
    ]);

    function togglePlayPause() {
      dsp.resumeAudio();
      const v = dsp.getActiveVideo();
      if (!api.clickYtmSelector(['#play-pause-button', 'tp-yt-paper-icon-button.play-pause-button'])) {
        if (v) v.paused ? v.play().catch(() => {}) : v.pause();
      }
    }

    const playBtn = h('button', { className: 'play-btn', type: 'button', title: 'Play / Pause (Space)', onClick: togglePlayPause }, [playSvg, pauseSvg]);

    const repeatBtn = h('button', {
      className: 'ctrl-btn', type: 'button', title: 'Repeat',
      onClick: () => api.clickYtmSelector(['.repeat button', 'tp-yt-paper-icon-button.repeat']),
    }, [makeIcon(16, [
      svgEl('polyline', { points: '17 1 21 5 17 9' }),
      svgEl('path', { d: 'M3 11V9a4 4 0 0 1 4-4h14' }),
      svgEl('polyline', { points: '7 23 3 19 7 15' }),
      svgEl('path', { d: 'M21 13v2a4 4 0 0 1-4 4H3' }),
    ], 'currentColor', 'none', 1.9)]);

    const timeReadout = h('div', { className: 'time-readout', text: '0:00 / 0:00' });

    const volIcon = makeIcon(16, [
      svgEl('polygon', { points: '11 5 6 9 2 9 2 15 6 15 11 19 11 5' }),
      svgEl('path', { d: 'M15.54 8.46a5 5 0 0 1 0 7.07' }),
      svgEl('path', { d: 'M19.07 4.93a10 10 0 0 1 0 14.14' }),
    ], 'currentColor', 'none', 1.9);
    const volSlider = h('input', { type: 'range', min: '0', max: '1', step: '0.01', value: String(dsp.state.muted ? 0 : dsp.state.volume) });
    const volPct = h('span', { className: 'vol-pct', text: `${dsp.state.muted ? 0 : Math.round(dsp.state.volume * 100)}%` });
    const powerLabel = h('span', { text: 'DSP ON' });
    const powerPill = h('button', { className: 'power-pill', type: 'button', title: 'Toggle RedAmp DSP ON / OFF (Alt+P)' }, [
      h('span', { className: 'power-dot' }), powerLabel,
    ]);
    const dspBtn = h('button', { className: 'dsp-btn', type: 'button', title: 'RedAmp DSP settings' }, [
      makeIcon(16, [
        svgEl('line', { x1: 4, y1: 21, x2: 4, y2: 14 }), svgEl('line', { x1: 4, y1: 10, x2: 4, y2: 3 }),
        svgEl('line', { x1: 12, y1: 21, x2: 12, y2: 12 }), svgEl('line', { x1: 12, y1: 8, x2: 12, y2: 3 }),
        svgEl('line', { x1: 20, y1: 21, x2: 20, y2: 16 }), svgEl('line', { x1: 20, y1: 12, x2: 20, y2: 3 }),
        svgEl('line', { x1: 1, y1: 14, x2: 7, y2: 14 }), svgEl('line', { x1: 9, y1: 8, x2: 15, y2: 8 }),
        svgEl('line', { x1: 17, y1: 16, x2: 23, y2: 16 }),
      ], 'currentColor', 'none', 2.0),
    ]);

    const dockVolWrap = h('div', { className: 'vol-wrap' }, [
      h('button', {
        className: 'ctrl-btn', type: 'button', style: 'width:26px;height:26px;', title: 'Mute / Unmute (M)',
        onClick: toggleMute,
      }, [volIcon]),
      volSlider,
      volPct,
    ]);
    dockVolWrap.addEventListener('wheel', (e) => {
      e.preventDefault();
      setVolume(dsp.state.volume + (e.deltaY < 0 ? 0.05 : -0.05));
    }, { passive: false });

    const dockVideoSlot = h('div', { className: 'dock-video-slot' });
    const dock = h('footer', { className: 'dock' }, [
      dockVideoSlot,
      h('div', { className: 'dock-main' }, [
      dockBgCanvas,
      h('div', { className: 'dock-readability-scrim' }),
      seekWrap,
      h('div', { className: 'now-playing dock-fg' }, [
        h('div', {
          className: 'now-playing-click', title: 'Open Now Playing',
          onClick: () => {
            if (uiState.currentView.type === 'nowplaying' && uiState.histIdx > 0) goBack();
            else navigateTo({ type: 'nowplaying', title: 'Now Playing' });
          },
        }, [
          h('div', { className: 'art-box' }, [artImg]),
          h('div', { className: 'track-meta' }, [trackTitle, trackArtist]),
        ]),
        likeBtn,
      ]),
      h('div', { className: 'transport-col dock-fg' }, [
        h('div', { className: 'transport' }, [shuffleBtn, prevBtn, playBtn, nextBtn, repeatBtn]),
        timeReadout,
      ]),
      h('div', { className: 'right-col dock-fg' }, [
        dockVolWrap,
        h('div', { className: 'v-sep' }),
        powerPill,
        dspBtn,
      ]),
      ]),
    ]);

    // ── Retro-Futuristic OLED Hardware Mini-Deck (Click Top-Left Logo or Alt+M) ──
    const miniArt = h('img', { className: 'mini-art', src: LOGO_URI, alt: '', draggable: 'false', 'data-redamp-asset': 'logo' });
    miniArt.addEventListener('error', () => { if (miniArt.src !== LOGO_URI) miniArt.src = LOGO_URI; });
    const miniTitle = h('div', { className: 'mini-title', text: 'Ready to Play' });
    const miniArtist = h('div', { className: 'mini-artist', text: 'Pick any track to start' });
    const miniClock = h('div', { className: 'mini-clock', text: '0:00 / 0:00' });
    const MINI_VIZ_MODES = (miniViz && miniViz.MODES) || [{ id: 'phoenix', label: 'PHOENIX' }];
    if (!MINI_VIZ_MODES.some((m) => m.id === uiState.miniVizMode)) uiState.miniVizMode = 'phoenix';

    const miniLcdCanvas = h('canvas', { className: 'mini-lcd-canvas' });
    const miniVizLabel = h('span', {
      className: 'mini-viz-label',
      text: (MINI_VIZ_MODES.find((m) => m.id === uiState.miniVizMode) || MINI_VIZ_MODES[0]).label,
    });
    function miniModes() {
      return (miniViz && miniViz.MODES) || [{ id: 'phoenix', label: 'PHOENIX' }];
    }
    function cycleMiniViz(delta = 1) {
      const modes = miniModes();
      const idx = Math.max(0, modes.findIndex((m) => m.id === uiState.miniVizMode));
      const next = modes[(idx + delta + modes.length) % modes.length];
      uiState.miniVizMode = next.id;
      miniVizLabel.textContent = next.label;
      try { localStorage.setItem('redamp_mini_viz_v1', next.id); } catch (_) {}
      try { window.__redampPersistSettings && window.__redampPersistSettings(); } catch (_) {}
      wakeVisualizer();
    }
    const prevLazy = window.__redampLazyReady;
    window.__redampLazyReady = function () {
      if (prevLazy) prevLazy();
      const modes = miniModes();
      if (!modes.some((m) => m.id === uiState.miniVizMode)) uiState.miniVizMode = modes[0].id;
      const cur = modes.find((m) => m.id === uiState.miniVizMode) || modes[0];
      miniVizLabel.textContent = cur.label;
      try { wakeVisualizer(); } catch (_) {}
    };
    const miniVizSwitch = h('div', {
      className: 'mini-viz-switch',
      title: 'Switch Mini Visualizer ([ / ] or click LCD)',
      onClick: (e) => e.stopPropagation(),
    }, [
      h('button', { className: 'mini-viz-nav', type: 'button', text: '\u2039', onClick: () => cycleMiniViz(-1) }),
      miniVizLabel,
      h('button', { className: 'mini-viz-nav', type: 'button', text: '\u203A', onClick: () => cycleMiniViz(1) }),
    ]);

    const miniSeekFill = h('div', { className: 'mini-seek-fill' }, [h('div', { className: 'mini-seek-dot' })]);
    const miniSeekTrack = h('div', { className: 'mini-seek-track' }, [miniSeekFill]);
    const miniSeekWrap = h('div', { className: 'mini-seek-wrap' }, [miniSeekTrack]);

    function miniSeekToX(clientX) {
      const r = miniSeekTrack.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
      miniSeekFill.style.width = `${(frac * 100).toFixed(2)}%`;
      const v = dsp.getActiveVideo();
      if (v && Number.isFinite(v.duration) && v.duration > 0) v.currentTime = frac * v.duration;
    }
    miniSeekWrap.addEventListener('pointerdown', (e) => {
      uiState.isSeeking = true;
      miniSeekWrap.classList.add('dragging');
      miniSeekWrap.setPointerCapture(e.pointerId);
      miniSeekToX(e.clientX);
    });
    miniSeekWrap.addEventListener('pointermove', (e) => { if (uiState.isSeeking) miniSeekToX(e.clientX); });
    const endMiniSeek = () => {
      uiState.isSeeking = false;
      miniSeekWrap.classList.remove('dragging');
      const v = dsp.getActiveVideo();
      if (v && Number.isFinite(v.duration) && v.duration > 0) pushSmtcTimeline(v.currentTime, v.duration, true);
    };
    miniSeekWrap.addEventListener('pointerup', endMiniSeek);
    miniSeekWrap.addEventListener('pointercancel', endMiniSeek);

    const miniLikeBtn = h('button', {
      className: 'mini-btn', type: 'button', title: 'Like song',
      onClick: () => {
        api.clickYtmSelector(['ytmusic-like-button-renderer #button-shape-like button', '.like button']);
        api.invalidateCachePrefix('browse:VLLM:');
      },
    }, [makeIcon(13, [svgEl('path', { d: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z' })], 'currentColor', 'none', 2)]);
    const miniShuffleBtn = h('button', {
      className: 'mini-btn', type: 'button', title: 'Shuffle',
      onClick: () => api.clickYtmSelector(['.shuffle button', 'tp-yt-paper-icon-button.shuffle']),
    }, [makeIcon(12, [
      svgEl('polyline', { points: '16 3 21 3 21 8' }),
      svgEl('line', { x1: 4, y1: 20, x2: 21, y2: 3 }),
      svgEl('polyline', { points: '21 16 21 21 16 21' }),
      svgEl('line', { x1: 15, y1: 15, x2: 21, y2: 21 }),
      svgEl('line', { x1: 4, y1: 4, x2: 9, y2: 9 }),
    ], 'currentColor', 'none', 2)]);
    const miniRepeatBtn = h('button', {
      className: 'mini-btn', type: 'button', title: 'Repeat',
      onClick: () => api.clickYtmSelector(['.repeat button', 'tp-yt-paper-icon-button.repeat']),
    }, [makeIcon(12, [
      svgEl('polyline', { points: '17 1 21 5 17 9' }),
      svgEl('path', { d: 'M3 11V9a4 4 0 0 1 4-4h14' }),
      svgEl('polyline', { points: '7 23 3 19 7 15' }),
      svgEl('path', { d: 'M21 13v2a4 4 0 0 1-4 4H3' }),
    ], 'currentColor', 'none', 2)]);

    const miniPlaySvg = svgEl('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'currentColor', style: 'margin-left:2px;' }, [
      svgEl('path', { d: 'M7 5.2a1.4 1.4 0 0 1 2.13-1.2l11.2 6.8a1.4 1.4 0 0 1 0 2.4l-11.2 6.8A1.4 1.4 0 0 1 7 18.8V5.2z' }),
    ]);
    const miniPauseSvg = svgEl('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'currentColor', style: 'display:none;' }, [
      svgEl('rect', { x: 6, y: 4.5, width: 4.2, height: 15, rx: 1.8 }),
      svgEl('rect', { x: 13.8, y: 4.5, width: 4.2, height: 15, rx: 1.8 }),
    ]);
    const miniPlayBtn = h('button', {
      className: 'mini-play', type: 'button', title: 'Play / Pause (Space)',
      onClick: togglePlayPause,
    }, [miniPlaySvg, miniPauseSvg]);
    const miniPrevBtn = h('button', {
      className: 'mini-skip', type: 'button', title: 'Previous Track',
      onClick: () => api.clickYtmSelector(['.previous-button', 'tp-yt-paper-icon-button.previous-button']),
    }, [svgEl('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'currentColor' }, [
      svgEl('rect', { x: 4.5, y: 5.5, width: 2.6, height: 13, rx: 1.3 }),
      svgEl('path', { d: 'M18.2 6.2a1.2 1.2 0 0 1 1.8 1.04v9.52a1.2 1.2 0 0 1-1.8 1.04l-8.1-4.76a1.2 1.2 0 0 1 0-2.08l8.1-4.76z' }),
    ])]);
    const miniNextBtn = h('button', {
      className: 'mini-skip', type: 'button', title: 'Next Track',
      onClick: () => api.clickYtmSelector(['.next-button', 'tp-yt-paper-icon-button.next-button']),
    }, [svgEl('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'currentColor' }, [
      svgEl('path', { d: 'M5.8 6.2A1.2 1.2 0 0 0 4 7.24v9.52a1.2 1.2 0 0 0 1.8 1.04l8.1-4.76a1.2 1.2 0 0 0 0-2.08L5.8 6.2z' }),
      svgEl('rect', { x: 16.9, y: 5.5, width: 2.6, height: 13, rx: 1.3 }),
    ])]);

    const miniVolIcon = makeIcon(13, [
      svgEl('polygon', { points: '11 5 6 9 2 9 2 15 6 15 11 19 11 5' }),
      svgEl('path', { d: 'M15.54 8.46a5 5 0 0 1 0 7.07' }),
    ], 'currentColor', 'none', 2);
    const miniVolSlider = h('input', {
      className: 'mini-vol', type: 'range', min: '0', max: '1', step: '0.01',
      value: String(dsp.state.muted ? 0 : dsp.state.volume),
      title: 'Volume',
    });
    const miniVolPct = h('span', { className: 'mini-vol-pct', text: `${Math.round(dsp.state.volume * 100)}%` });
    miniVolSlider.addEventListener('input', (e) => {
      const v = Math.max(0, Math.min(1, parseFloat(e.target.value)));
      dsp.state.volume = v;
      dsp.state.muted = v <= 0.001;
      dsp.applyAudioParams();
      renderVolumeUI();
    });
    miniVolSlider.addEventListener('change', dsp.saveState);

    // Mini Search Drawer (Live Suggestions + Full Search Results right inside Mini-Deck!)
    const miniSearchInput = h('input', {
      className: 'mini-search-input', type: 'text', placeholder: 'Search songs, artists, albums...', autocomplete: 'off',
    });
    const miniSearchClear = h('button', {
      className: 'search-clear', type: 'button', title: 'Clear', text: '×',
      onClick: () => {
        miniSearchInput.value = '';
        miniSearchClear.classList.remove('show');
        miniSearchInput.focus();
        renderMiniRecent();
      },
    });
    const miniSearchResults = h('div', { className: 'mini-search-results' });
    let miniSugTimer = null;
    let miniSearchToken = 0;

    function renderMiniRecent() {
      clearEl(miniSearchResults);
      if (recentSearches.length === 0) {
        miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Type any song, artist, or album to play instantly' }));
        return;
      }
      miniSearchResults.appendChild(h('div', { className: 'sdrop-head' }, [
        h('span', { text: 'Recent Searches' }),
        h('button', {
          className: 'sdrop-clear', type: 'button', text: 'Clear',
          onClick: () => { recentSearches = []; saveRecentSearches(); renderMiniRecent(); },
        }),
      ]));
      recentSearches.forEach((q) => {
        miniSearchResults.appendChild(h('button', {
          className: 'mini-res-row', type: 'button',
          onClick: () => runMiniSearch(q),
        }, [
          makeIcon(13, [svgEl('circle', { cx: 12, cy: 12, r: 9 }), svgEl('polyline', { points: '12 7 12 12 15 14' })], '#71717a', 'none', 2),
          h('div', { className: 'mini-res-meta' }, [h('div', { className: 'mini-res-title', text: q })]),
        ]));
      });
    }

    function renderMiniTrackList(items) {
      clearEl(miniSearchResults);
      if (!items || items.length === 0) {
        miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'No matching tracks found' }));
        return;
      }
      items.slice(0, 14).forEach((it) => {
        const img = h('img', { className: 'mini-res-art', src: it.thumbnail || LOGO_URI, alt: '', draggable: 'false' });
        img.addEventListener('error', () => { if (img.src !== LOGO_URI) img.src = LOGO_URI; });
        miniSearchResults.appendChild(h('button', {
          className: 'mini-res-row', type: 'button',
          onClick: () => {
            if (it.videoId || it.playlistId) {
              handlePlayItem(it);
              showToast(`Playing: ${it.title}`);
            } else {
              setMiniMode(false);
              handleOpenItem(it);
            }
          },
        }, [
          img,
          h('div', { className: 'mini-res-meta' }, [
            h('div', { className: 'mini-res-title', text: it.title }),
            it.subtitle ? h('div', { className: 'mini-res-sub', text: it.subtitle }) : null,
          ]),
          it.duration ? h('span', { className: 'mini-res-dur', text: it.duration }) : null,
        ]));
      });
    }

    async function runMiniSearch(q) {
      const clean = (q || '').trim();
      if (!clean) return;
      clearTimeout(miniSugTimer);
      miniSearchInput.value = clean;
      miniSearchClear.classList.add('show');
      pushRecentSearch(clean);
      const tok = ++miniSearchToken;
      clearEl(miniSearchResults);
      miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: `Searching "${clean}"...` }));
      try {
        const res = await api.fetchSearch(clean, '');
        if (tok !== miniSearchToken) return;
        const tracks = [];
        const seen = new Set();
        for (const s of (res.shelves || [])) {
          for (const it of (s.items || [])) {
            const key = it.videoId || it.browseId || it.title;
            if (key && !seen.has(key)) {
              seen.add(key);
              tracks.push(it);
            }
          }
        }
        // Sort direct playable songs/videos first for instant mini-deck playback!
        tracks.sort((a, b) => (b.videoId ? 1 : 0) - (a.videoId ? 1 : 0));
        renderMiniTrackList(tracks);
      } catch (_) {
        if (tok === miniSearchToken) {
          clearEl(miniSearchResults);
          miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Search failed — try again' }));
        }
      }
    }

    miniSearchInput.addEventListener('input', () => {
      const q = miniSearchInput.value.trim();
      miniSearchClear.classList.toggle('show', miniSearchInput.value.length > 0);
      clearTimeout(miniSugTimer);
      if (!q) { renderMiniRecent(); return; }
      const tok = ++miniSearchToken;
      miniSugTimer = setTimeout(() => {
        api.fetchSearchSuggestions(q).then((list) => {
          if (tok !== miniSearchToken || miniSearchInput.value.trim() !== q) return;
          clearEl(miniSearchResults);
          if (!list || list.length === 0) {
            miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Press Enter to search' }));
            return;
          }
          list.forEach((entry) => {
            if (entry.type === 'item' && entry.item) {
              const it = entry.item;
              const img = h('img', { className: 'mini-res-art', src: it.thumbnail || LOGO_URI, alt: '', draggable: 'false' });
              img.addEventListener('error', () => { if (img.src !== LOGO_URI) img.src = LOGO_URI; });
              miniSearchResults.appendChild(h('button', {
                className: 'mini-res-row', type: 'button',
                onClick: () => {
                  pushRecentSearch(it.title);
                  if (it.videoId || it.playlistId) {
                    handlePlayItem(it);
                    showToast(`Playing: ${it.title}`);
                  } else {
                    runMiniSearch(it.title);
                  }
                },
              }, [
                img,
                h('div', { className: 'mini-res-meta' }, [
                  h('div', { className: 'mini-res-title', text: it.title }),
                  it.subtitle ? h('div', { className: 'mini-res-sub', text: it.subtitle }) : null,
                ]),
              ]));
            } else {
              miniSearchResults.appendChild(h('button', {
                className: 'mini-res-row', type: 'button',
                onClick: () => runMiniSearch(entry.text),
              }, [
                makeIcon(13, [svgEl('circle', { cx: 11, cy: 11, r: 8 }), svgEl('line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 })], '#71717a', 'none', 2),
                h('div', { className: 'mini-res-meta' }, [h('div', { className: 'mini-res-title', text: entry.text })]),
              ]));
            }
          });
        }).catch(() => {});
      }, 180);
    });
    miniSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        miniSearchInput.blur();
        setMiniSearchOpen(false);
      }
    });

    const miniSearchForm = h('form', {
      className: 'mini-search-form',
      onSubmit: (e) => {
        e.preventDefault();
        runMiniSearch(miniSearchInput.value);
      },
    }, [
      h('span', { className: 'search-icon', style: 'left:10px;' }, [makeIcon(13, [
        svgEl('circle', { cx: 11, cy: 11, r: 8 }),
        svgEl('line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 }),
      ])]),
      miniSearchInput,
      miniSearchClear,
    ]);

    miniYtBtn = h('button', {
      className: 'mini-tool-btn', type: 'button', title: 'Show YouTube (Ctrl+Y)',
      onClick: () => toggleManualYouTube(),
    }, [h('span', { text: 'YT', style: 'font-size:10px;font-weight:800;letter-spacing:0.04em;' })]);

    const miniSearchBtn = h('button', {
      className: 'mini-tool-btn', type: 'button', title: 'Search Songs (/)',
      onClick: () => setMiniSearchOpen(!uiState.miniSearchOpen),
    }, [makeIcon(12, [
      svgEl('circle', { cx: 11, cy: 11, r: 8 }),
      svgEl('line', { x1: 21, y1: 21, x2: 16.65, y2: 16.65 }),
    ], 'currentColor', 'none', 2.2)]);

    const miniPinBtn = h('button', {
      className: 'mini-tool-btn', type: 'button', title: 'Pin Always on Top',
      onClick: () => {
        uiState.miniAlwaysOnTop = !uiState.miniAlwaysOnTop;
        miniPinBtn.classList.toggle('active', uiState.miniAlwaysOnTop);
        postRustIpc({ cmd: 'win_always_on_top', enabled: uiState.miniAlwaysOnTop });
      },
    }, [makeIcon(11, [
      svgEl('path', { d: 'M12 17v5' }),
      svgEl('path', { d: 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z' }),
    ], 'currentColor', 'none', 2)]);

    const miniDspLabel = h('span', { text: 'DSP' });
    const miniDspBtn = h('button', {
      className: 'mini-tool-btn active', type: 'button',
      title: 'Left-click: Toggle DSP (Alt+P) · Right-click: Cycle Presets',
      onClick: () => togglePower(),
      onContextmenu: (e) => {
        e.preventDefault();
        e.stopPropagation();
        const allKeys = [...Object.keys(dsp.PRESETS), ...Object.keys(dsp.getCustomPresets())];
        if (allKeys.length === 0) return;
        const curIdx = allKeys.indexOf(dsp.state.preset);
        const nextKey = allKeys[(curIdx + 1) % allKeys.length];
        dsp.applyPreset(nextKey);
        renderDspUI();
        const cfg = dsp.PRESETS[nextKey] || dsp.getCustomPresets()[nextKey];
        showToast(`DSP Preset: ${cfg?.label || nextKey}`);
      },
    }, [h('span', { className: 'mini-dsp-dot' }), miniDspLabel]);

    const miniExpandBtn = h('button', {
      className: 'mini-tool-btn', type: 'button', title: 'Return to full player (Alt+M)',
      onClick: () => setMiniMode(false),
    }, [makeIcon(11, [
      svgEl('polyline', { points: '15 3 21 3 21 9' }),
      svgEl('polyline', { points: '9 21 3 21 3 15' }),
      svgEl('line', { x1: 21, y1: 3, x2: 14, y2: 10 }),
      svgEl('line', { x1: 3, y1: 21, x2: 10, y2: 14 }),
    ], 'currentColor', 'none', 2.2)]);

    const miniDragStrip = h('div', { className: 'mini-drag-strip', title: 'Drag to move' }, [
      h('span', { className: 'mini-drag-grip' }),
    ]);
    miniDragStrip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      postRustIpc({ cmd: 'win_drag' });
    });
    const miniHead = h('div', { className: 'mini-head' }, [
      h('button', {
        className: 'mini-brand', type: 'button', title: 'Return to full player (Alt+M)',
        onClick: (e) => {
          e.stopPropagation();
          setMiniMode(false);
        },
      }, [
        h('img', { src: WORDMARK_URI, alt: 'RedAmp', className: 'mini-crest', draggable: 'false' }),
        h('span', { className: 'mini-word' }, [
          h('span', { className: 'brand-red', text: 'RED' }),
          h('span', { className: 'brand-amp', text: 'AMP' }),
          h('span', { className: 'mini-led-tag', text: 'MINI' }),
        ]),
      ]),
      h('div', { className: 'mini-head-tools' }, [
        miniYtBtn,
        miniSearchBtn,
        miniPinBtn,
        miniDspBtn,
        miniExpandBtn,
        h('div', { className: 'mini-dots' }, [
          h('button', { className: 'mac-dot mac-min', type: 'button', title: 'Minimize', onClick: () => postRustIpc({ cmd: 'win_minimize' }) }, [
            globeGlyph('min'),
          ]),
          h('button', {
            className: 'mac-dot mac-cls', type: 'button', title: 'Close',
            onClick: () => postRustIpc({ cmd: uiState.closeToTray ? 'win_hide_tray' : 'win_close' }),
          }, [
            globeGlyph('close'),
          ]),
        ]),
      ]),
    ]);

    // Mini-Deck 3-Tab Drawer (Search | Up Next | Lyrics)
    const miniTabBtns = {};
    let miniDrawerToken = 0;

    async function renderMiniQueueTab() {
      const tok = ++miniDrawerToken;
      clearEl(miniSearchResults);
      const np = api.readNowPlaying();
      const vid = np.videoId || uiState.currentVideoId;
      if (!vid) {
        miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Play a song to view your live Up Next queue' }));
        return;
      }
      miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Loading Up Next queue...' }));
      try {
        const res = await api.fetchQueueAndLyricsTab(vid, np.playlistId || '');
        if (tok !== miniDrawerToken || uiState.miniDrawerTab !== 'queue') return;
        uiState.queueData = res.queue || [];
        if (res.lyricsBrowseId) uiState.lyricsBrowseId = res.lyricsBrowseId;
        clearEl(miniSearchResults);
        if (uiState.queueData.length === 0) {
          miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'No upcoming tracks in queue' }));
          return;
        }
        uiState.queueData.slice(0, 35).forEach((it) => {
          const isCur = Boolean(it.videoId && it.videoId === (uiState.currentVideoId || vid));
          const img = h('img', { className: 'mini-res-art', src: it.thumbnail || LOGO_URI, alt: '', draggable: 'false' });
          img.addEventListener('error', () => { if (img.src !== LOGO_URI) img.src = LOGO_URI; });
          miniSearchResults.appendChild(h('button', {
            className: 'mini-res-row' + (isCur ? ' playing' : ''), type: 'button',
            onClick: () => handlePlayItem(it),
          }, [
            img,
            h('div', { className: 'mini-res-meta' }, [
              h('div', { className: 'mini-res-title', text: it.title }),
              it.subtitle ? h('div', { className: 'mini-res-sub', text: it.subtitle }) : null,
            ]),
            it.duration ? h('span', { className: 'mini-res-dur', text: it.duration }) : null,
          ]));
        });
      } catch (_) {
        if (tok === miniDrawerToken) {
          clearEl(miniSearchResults);
          miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Could not load queue' }));
        }
      }
    }

    async function renderMiniLyricsTab() {
      const tok = ++miniDrawerToken;
      clearEl(miniSearchResults);
      const np = api.readNowPlaying();
      const vid = np.videoId || uiState.currentVideoId;
      if (!vid) {
        miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Play a song to view live lyrics' }));
        return;
      }
      miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Fetching lyrics...' }));
      try {
        let lyricsData = (uiState.lyricsCacheVid === vid) ? uiState.lyricsResult : null;
        if (!lyricsData) {
          const qRes = await api.fetchQueueAndLyricsTab(vid, np.playlistId || '');
          if (tok !== miniDrawerToken || uiState.miniDrawerTab !== 'lyrics') return;
          if (qRes.lyricsBrowseId) {
            lyricsData = await api.fetchLyrics(qRes.lyricsBrowseId);
            uiState.lyricsCacheVid = vid;
            uiState.lyricsResult = lyricsData;
          }
        }
        if (tok !== miniDrawerToken || uiState.miniDrawerTab !== 'lyrics') return;
        clearEl(miniSearchResults);
        if (!lyricsData || !lyricsData.text) {
          miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'No lyrics available for this track' }));
          return;
        }
        miniSearchResults.appendChild(h('div', { className: 'mini-lyrics-box' }, [
          h('div', { text: lyricsData.text }),
          lyricsData.source ? h('div', { className: 'mini-lyrics-src', text: lyricsData.source }) : null,
        ]));
      } catch (_) {
        if (tok === miniDrawerToken) {
          clearEl(miniSearchResults);
          miniSearchResults.appendChild(h('div', { className: 'mini-res-empty', text: 'Could not load lyrics' }));
        }
      }
    }

    function setMiniDrawerTab(tab) {
      uiState.miniDrawerTab = tab;
      Object.entries(miniTabBtns).forEach(([k, b]) => b.classList.toggle('active', k === tab));
      miniSearchForm.style.display = tab === 'search' ? 'flex' : 'none';
      if (tab === 'search') {
        if (!miniSearchInput.value.trim()) renderMiniRecent();
        setTimeout(() => miniSearchInput.focus(), 40);
      } else if (tab === 'queue') {
        renderMiniQueueTab();
      } else if (tab === 'lyrics') {
        renderMiniLyricsTab();
      }
    }

    const miniDrawerTabs = h('div', { className: 'mini-drawer-tabs' }, [
      ['search', 'Search'],
      ['queue', 'Up Next'],
      ['lyrics', 'Lyrics'],
    ].map(([id, label]) => {
      const b = h('button', {
        className: 'mini-tab-btn' + (id === 'search' ? ' active' : ''),
        type: 'button', text: label,
        onClick: () => setMiniDrawerTab(id),
      });
      miniTabBtns[id] = b;
      return b;
    }));

    const miniCtlRight = h('div', { className: 'mini-ctl-right' }, [
      h('button', {
        className: 'mini-btn', type: 'button', style: 'width:22px;height:22px;border:none;background:transparent;',
        title: 'Mute / Unmute (M)', onClick: toggleMute,
      }, [miniVolIcon]),
      miniVolSlider,
      miniVolPct,
    ]);
    miniCtlRight.addEventListener('wheel', (e) => {
      e.preventDefault();
      setVolume(dsp.state.volume + (e.deltaY < 0 ? 0.05 : -0.05));
    }, { passive: false });

    const miniAmbient = h('div', { className: 'mini-ambient' });
    const miniVidSlot = h('div', { className: 'mini-vid-slot' });
    miniArt.hidden = true;
    const miniDeck = h('section', { className: 'mini-deck' }, [
      miniArt,
      miniAmbient,
      h('div', { className: 'mini-chrome-slash' }),
      miniDragStrip,
      miniHead,
      h('div', { className: 'mini-body' }, [
        miniVidSlot,
        h('div', { className: 'mini-lcd' }, [
          h('div', { className: 'mini-lcd-top' }, [
            h('div', { className: 'mini-lcd-meta' }, [miniTitle, miniArtist]),
            h('div', { className: 'mini-lcd-right' }, [miniClock, miniVizSwitch]),
          ]),
          h('div', {
            className: 'mini-meter-wrap', title: 'Click to switch Mini Visualizer (8 Modes)',
            onClick: () => cycleMiniViz(1),
          }, [miniLcdCanvas]),
        ]),
      ]),
      miniSeekWrap,
      h('div', { className: 'mini-controls' }, [
        h('div', { className: 'mini-ctl-left' }, [miniLikeBtn, miniShuffleBtn, miniRepeatBtn]),
        h('div', { className: 'mini-ctl-center' }, [miniPrevBtn, miniPlayBtn, miniNextBtn]),
        miniCtlRight,
      ]),
      h('div', { className: 'mini-search-panel' }, [miniDrawerTabs, miniSearchForm, miniSearchResults]),
    ]);

    function setMiniSearchOpen(open, tab = null) {
      const next = Boolean(open);
      uiState.miniSearchOpen = next;
      miniDeck.classList.toggle('search-open', next);
      miniSearchBtn.classList.toggle('active', next);
      if (uiState.miniMode) {
        postRustIpc({ cmd: 'win_mini_expand', enabled: next });
        relayoutPaneSoon();
      }
      if (next) {
        setMiniDrawerTab(tab || uiState.miniDrawerTab || 'search');
      }
    }

    // ── Mode switch timings. This is the only block. Rust mirrors phase A,
    // the fallback pad, and uses its own safety timer (SWITCH_SAFETY_MS 3000).
    // SWITCH_PHASE_A_MS 480, SWITCH_FALLBACK_PAD_MS 300, SWITCH_BUSY_MS 3400.
    // win_mini sends phaseAMs (the phase A value actually used). Rust's cover
    // fallback is phaseAMs + SWITCH_FALLBACK_PAD_MS. The page busy timer is
    // longer than Rust's safety timer, so Rust settles first and clears it.
    // Phase A and phase C are transform and opacity only.
    const SWITCH_PHASE_A_MS = 480;
    const SWITCH_PHASE_C_MS = 480;
    const SWITCH_REDUCED_MS = 220;
    const SWITCH_VIEW_CAP_MS = 250;
    const SWITCH_BUSY_MS = 3400;
    const SWITCH_FALLBACK_PAD_MS = 300;
    const SWITCH_CONTENT_SCALE = 0.62;
    const SWITCH_REDUCED_SCALE = 0.9;
    const SWITCH_DROP_FRAME_MS = 25;
    const MODE_STAT_CAP = 512;
    const MINI_DRAG_H = 16;
    const MINI_HEAD_H = 38;
    const MINI_CLIENT_W = 528;
    const MINI_CLIENT_H = 324;
    const MODE_WILL = 'transform, opacity';
    const SMOKE_N = 6;
    const SMOKE_PX = 1024;
    const BOLT_N = 12;
    const BOLT_W = 512;
    const BOLT_H = 640;
    const EMBER_PX = 1024;
    const BLOOM_PX = 512;
    const SPARK_PX = 64;
    const SPARK_N = 12;
    const SPRITE_BYTES = (SMOKE_N * SMOKE_PX * SMOKE_PX + EMBER_PX * EMBER_PX + BLOOM_PX * BLOOM_PX + BOLT_N * BOLT_W * BOLT_H + SPARK_PX * SPARK_PX) * 4;

    let modeBusy = false;
    let modePhaseAMs = 0;
    let modePhaseBMs = 0;
    let modePhaseCMs = 0;
    let modePhaseBStart = 0;
    let modePhaseCStart = 0;
    let modeSmokeUsed = false;
    let modeReduced = false;
    let modeScale = SWITCH_CONTENT_SCALE;
    let switchToken = 0;
    let phaseCoverPosted = false;
    let modeBusyTimer = 0;
    let modePhase = 'idle';
    let modeResizeNoted = false;
    let modeExpectW = 0;
    let modeExpectH = 0;
    let modeBuilt = false;
    let modeResizeMs = -1;
    let modeResizeT0 = 0;
    let modeStartedAt = 0;
    let modeDirection = 'to-mini';
    let modeStatsOpen = false;
    let modeStatRaf = 0;
    let modeStatLast = 0;
    let modeStatN = 0;
    const modeDts = new Float32Array(MODE_STAT_CAP);
    const modeAnims = [];
    const modeWarmAnims = [];
    let coverEl = null;
    let logoEl = null;
    let flashEl = null;
    let bloomEl = null;
    let emberEl = null;
    let brandOverlay = null;
    let modeToMini = false;
    let spritesPainted = false;
    let warmFinished = false;
    let smokeReady = false;
    let warmAfterIdle = false;
    let warmGen = 0;
    let warmTimer = 0;
    let modeVisualsReady = false;
    let modeSmokeUsedA = false;
    let modeSmokeUsedC = false;
    let modeSmokeSkip = '';
    let spritePumpT0 = 0;
    const modeHitches = [];
    const modeDtPhase = new Uint8Array(MODE_STAT_CAP);
    let modeStatPending = null;
    let lastBigW = 1180;
    let lastBigH = 740;
    const modeSmokes = [];
    const modeBolts = [];
    const modeSparks = [];
    const spriteJobs = [];
    let spriteJobAt = 0;
    let spriteCursor = null;
    let spritePumpOn = false;

    window.__redampSpriteBytes = SPRITE_BYTES;
    if (!Array.isArray(window.__redampTransitionStats)) window.__redampTransitionStats = [];

    function noteBigWindow() {
      if (!uiState.miniMode) {
        lastBigW = window.innerWidth || lastBigW;
        lastBigH = window.innerHeight || lastBigH;
      }
    }
    noteBigWindow();
    window.addEventListener('resize', noteBigWindow);

    function setPinnedShellVisible(on) {
      const el = playerShell();
      if (!el) return;
      el.style.setProperty('visibility', on ? 'visible' : 'hidden', 'important');
    }
    function mulberry(seed) {
      let s = seed >>> 0;
      return function rand() {
        s = (Math.imul(1664525, s) + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }
    function makeNoise(seed) {
      const rand = mulberry(seed);
      const perm = new Uint8Array(512);
      const base = new Uint8Array(256);
      for (let i = 0; i < 256; i++) base[i] = i;
      for (let i = 255; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const t = base[i]; base[i] = base[j]; base[j] = t;
      }
      for (let i = 0; i < 512; i++) perm[i] = base[i & 255];
      function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
      function grad(h, x, y) {
        const u = (h & 1) ? x : -x;
        const v = (h & 2) ? y : -y;
        return u + v;
      }
      function noise(x, y) {
        const xi = Math.floor(x) & 255;
        const yi = Math.floor(y) & 255;
        const xf = x - Math.floor(x);
        const yf = y - Math.floor(y);
        const u = fade(xf);
        const v = fade(yf);
        const aa = perm[perm[xi] + yi];
        const ab = perm[perm[xi] + yi + 1];
        const ba = perm[perm[xi + 1] + yi];
        const bb = perm[perm[xi + 1] + yi + 1];
        const x1 = grad(aa, xf, yf) + (grad(ba, xf - 1, yf) - grad(aa, xf, yf)) * u;
        const x2 = grad(ab, xf, yf - 1) + (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1)) * u;
        return x1 + (x2 - x1) * v;
      }
      function fbm(x, y) {
        let a = 0;
        let amp = 0.5;
        let f = 1;
        for (let o = 0; o < 4; o++) {
          a += amp * noise(x * f, y * f);
          f *= 2.03;
          amp *= 0.5;
        }
        return a;
      }
      return fbm;
    }
    function targetBox() {
      if (modeToMini) return { w: MINI_CLIENT_W, h: MINI_CLIENT_H };
      return { w: Math.max(320, lastBigW), h: Math.max(320, lastBigH) };
    }
    function peakLogoPx() {
      const box = targetBox();
      const dpr = window.devicePixelRatio || 1;
      // About 46% of the shorter window side, never larger than the 1024 source.
      const side = 0.46 * Math.min(box.w, box.h);
      const crisp = (hqLogoIsReady() ? 1024 : 128) / dpr;
      return Math.max(48, Math.min(side, crisp));
    }
    function smokeScale() {
      const box = targetBox();
      return Math.max(1.15, Math.hypot(box.w, box.h) / SMOKE_PX * 1.12);
    }
    function xform(scale, rot, drift) {
      return 'translate(-50%, -50%) ' + (drift || 'translate(0px, 0px)') + ' scale(' + scale.toFixed(3) + ') rotate(' + rot + 'deg)';
    }
    function cancelList(list) {
      for (let i = 0; i < list.length; i++) {
        try { list[i].cancel(); } catch (_) {}
      }
      list.length = 0;
    }
    function hideArtOpacity() {
      const nodes = modeSmokes.concat(modeBolts, modeSparks);
      if (emberEl) nodes.push(emberEl);
      if (bloomEl) nodes.push(bloomEl);
      if (logoEl) nodes.push(logoEl);
      if (flashEl) nodes.push(flashEl);
      for (let i = 0; i < nodes.length; i++) nodes[i].style.opacity = '0';
    }
    function layoutLogo() {
      if (!logoEl) return;
      const px = peakLogoPx();
      logoEl.style.width = px + 'px';
      logoEl.style.height = px + 'px';
      if (bloomEl) {
        const b = Math.round(px * 1.45);
        bloomEl.style.width = b + 'px';
        bloomEl.style.height = b + 'px';
      }
    }
    function markVisuals() {
      if (smokeReady && hqLogoIsReady()) modeVisualsReady = true;
    }
    function useHqLogo() {
      if (!logoEl) return;
      const src = (hqLogoIsReady() && HQ_LOGO_URI) ? HQ_LOGO_URI : (LOGO_URI || '');
      if (src && logoEl.getAttribute('src') !== src) logoEl.src = src;
      layoutLogo();
    }
    window.__redampOnHqLogo = function () {
      try { useHqLogo(); } catch (_) {}
      markVisuals();
    };

    function paintSmokeJob(canvas, seed, wispy) {
      const fbm = makeNoise(seed);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const img = ctx.createImageData(SMOKE_PX, SMOKE_PX);
      const data = img.data;
      const freq = wispy ? 3.4 : 1.7;
      const warp = wispy ? 1.6 : 2.8;
      let y = 0;
      return {
        step() {
          const y0 = y;
          const y1 = Math.min(SMOKE_PX, y + 4);
          for (; y < y1; y++) {
            const ny = y / SMOKE_PX;
            for (let x = 0; x < SMOKE_PX; x++) {
              const nx = x / SMOKE_PX;
              const dx = nx - 0.5;
              const dy = ny - 0.5;
              const r = Math.hypot(dx, dy) / 0.72;
              const qx = fbm(nx * freq + 4.1, ny * freq + 1.7);
              const qy = fbm(nx * freq + 8.3, ny * freq + 2.9);
              const v = fbm(nx * freq + warp * qx, ny * freq + warp * qy);
              const n = Math.max(0, Math.min(1, v * 0.5 + 0.5));
              const edge = Math.max(0, 1 - r * r);
              let R = 58, G = 0, B = 8, A = 0.16;
              if (n > 0.84) { R = 255; G = 214; B = 224; A = 0.42; }
              else if (n > 0.7) { R = 255; G = 90; B = 42; A = 0.5; }
              else if (n > 0.52) { R = 255; G = 42; B = 58; A = 0.46; }
              else if (n > 0.34) { R = 122; G = 0; B = 16; A = 0.36; }
              A *= edge * (wispy ? 0.72 : 1);
              const i = (y * SMOKE_PX + x) * 4;
              data[i] = R; data[i + 1] = G; data[i + 2] = B; data[i + 3] = Math.max(0, Math.min(255, A * 255));
            }
          }
          ctx.putImageData(img, 0, 0, 0, y0, SMOKE_PX, y - y0);
          return y >= SMOKE_PX;
        },
      };
    }
    function radialJob(canvas, px, stops) {
      return {
        step() {
          const g = canvas.getContext('2d');
          const rad = g.createRadialGradient(px / 2, px / 2, px * 0.02, px / 2, px / 2, px * 0.5);
          for (let i = 0; i < stops.length; i++) rad.addColorStop(stops[i][0], stops[i][1]);
          g.clearRect(0, 0, px, px);
          g.fillStyle = rad;
          g.fillRect(0, 0, px, px);
          return true;
        },
      };
    }
    function boltJob(canvas, seed) {
      return {
        step() {
          const rand = mulberry(seed);
          const g = canvas.getContext('2d');
          g.clearRect(0, 0, BOLT_W, BOLT_H);
          g.lineCap = 'round';
          g.lineJoin = 'round';
          const chains = [];
          function branch(x0, y0, x1, y1, spread, depth) {
            let pts = [{ x: x0, y: y0 }, { x: x1, y: y1 }];
            for (let d = 0; d < depth; d++) {
              const next = [pts[0]];
              const forks = [];
              for (let i = 0; i < pts.length - 1; i++) {
                const a = pts[i];
                const b = pts[i + 1];
                const mx = (a.x + b.x) / 2;
                const my = (a.y + b.y) / 2;
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const len = Math.hypot(dx, dy) || 1;
                const off = (rand() - 0.5) * spread;
                const p = { x: mx + (-dy / len) * off, y: my + (dx / len) * off };
                next.push(p, b);
                if (d === 1 && rand() < 0.35) {
                  const ang = Math.atan2(dy, dx) + (rand() - 0.5) * 1.3;
                  const fl = len * (0.4 + rand() * 0.35);
                  forks.push([p.x, p.y, p.x + Math.cos(ang) * fl, p.y + Math.sin(ang) * fl]);
                }
              }
              pts = next;
              spread *= 0.55;
              for (let f = 0; f < forks.length; f++) {
                branch(forks[f][0], forks[f][1], forks[f][2], forks[f][3], spread, 3);
              }
            }
            chains.push(pts);
          }
          const ang = (rand() - 0.5) * 0.9;
          const len = BOLT_H * (0.72 + rand() * 0.2);
          const x0 = BOLT_W * (0.32 + rand() * 0.36);
          branch(x0, 24, x0 + Math.sin(ang) * (BOLT_W * 0.2), 24 + len, 64, 5);
          function stroke(pts, color, width) {
            if (!pts || pts.length < 2) return;
            g.strokeStyle = color;
            g.lineWidth = width;
            g.beginPath();
            g.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
            g.stroke();
          }
          for (let pass = 0; pass < 3; pass++) {
            const color = pass === 0 ? 'rgba(255,42,58,0.28)' : (pass === 1 ? 'rgba(255,42,58,0.9)' : '#fff');
            const width = pass === 0 ? 16 : (pass === 1 ? 4.5 : 1.6);
            for (let i = 0; i < chains.length; i++) stroke(chains[i], color, width);
          }
          return true;
        },
      };
    }
    function sparkJob(canvas) {
      return radialJob(canvas, SPARK_PX, [[0, 'rgba(255,236,240,0.95)'], [0.25, 'rgba(255,90,42,0.8)'], [1, 'rgba(255,42,58,0)']]);
    }
    function queueSprites() {
      if (spriteJobs.length) return;
      for (let i = 0; i < SMOKE_N; i++) spriteJobs.push(() => paintSmokeJob(modeSmokes[i], 1100 + i * 7919, i % 2 === 0));
      spriteJobs.push(() => radialJob(emberEl, EMBER_PX, [[0, 'rgba(255,236,240,0.85)'], [0.18, 'rgba(255,90,42,0.55)'], [0.45, 'rgba(255,42,58,0.28)'], [1, 'rgba(58,0,8,0)']]));
      spriteJobs.push(() => radialJob(bloomEl, BLOOM_PX, [[0, 'rgba(255,210,214,0.75)'], [0.35, 'rgba(255,42,58,0.35)'], [1, 'rgba(255,42,58,0)']]));
      for (let i = 0; i < BOLT_N; i++) spriteJobs.push(() => boltJob(modeBolts[i], 4200 + i * 9176));
      spriteJobs.push(() => sparkJob(modeSparks[0]));
    }
    function onSpritesDone() {
      if (spritesPainted) return;
      spritesPainted = true;
      spritePumpOn = false;
      const url = modeSparks[0].toDataURL('image/png');
      for (let i = 0; i < modeSparks.length; i++) {
        modeSparks[i].style.backgroundImage = 'url("' + url + '")';
        modeSparks[i].style.backgroundSize = 'contain';
        modeSparks[i].style.backgroundRepeat = 'no-repeat';
      }
      warmModeLayers();
    }
    function schedulePump() {
      if (spritesPainted || spritePumpOn) return;
      spritePumpOn = true;
      const fire = () => {
        spritePumpOn = false;
        pumpSprites();
      };
      // rAF keeps each slice off the next paint. After a few seconds, setTimeout
      // keeps going even if the page stops requesting frames.
      const late = spritePumpT0 > 0 && (performance.now() - spritePumpT0) > 4500;
      if (late) setTimeout(fire, 0);
      else if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fire);
      else setTimeout(fire, 16);
    }
    function pumpSprites() {
      if (spritesPainted) return;
      if (modePhase !== 'idle' || modeBusy) {
        schedulePump();
        return;
      }
      const t0 = performance.now();
      try {
        while (performance.now() - t0 < 4) {
          if (!spriteCursor) {
            if (spriteJobAt >= spriteJobs.length) {
              onSpritesDone();
              return;
            }
            spriteCursor = spriteJobs[spriteJobAt++]();
          }
          if (spriteCursor.step()) spriteCursor = null;
        }
      } catch (_) {
        spriteCursor = null;
      }
      if (!spritesPainted) schedulePump();
    }
    function ensureModeOverlay() {
      if (modeBuilt) return;
      modeBuilt = true;
      brandOverlay = document.createElement('div');
      brandOverlay.id = 'redamp-mode-overlay';
      brandOverlay.setAttribute('aria-hidden', 'true');
      coverEl = document.createElement('div');
      coverEl.className = 'mode-cover';
      emberEl = document.createElement('canvas');
      emberEl.className = 'mode-ember';
      emberEl.width = EMBER_PX;
      emberEl.height = EMBER_PX;
      bloomEl = document.createElement('canvas');
      bloomEl.className = 'mode-bloom';
      bloomEl.width = BLOOM_PX;
      bloomEl.height = BLOOM_PX;
      logoEl = document.createElement('img');
      logoEl.className = 'mode-logo';
      logoEl.alt = '';
      logoEl.draggable = false;
      logoEl.decoding = 'async';
      flashEl = document.createElement('div');
      flashEl.className = 'mode-flash';
      brandOverlay.appendChild(coverEl);
      for (let i = 0; i < SMOKE_N; i++) {
        const smoke = document.createElement('canvas');
        smoke.className = 'mode-smoke';
        smoke.width = SMOKE_PX;
        smoke.height = SMOKE_PX;
        smoke.style.width = SMOKE_PX + 'px';
        smoke.style.height = SMOKE_PX + 'px';
        modeSmokes.push(smoke);
        brandOverlay.appendChild(smoke);
      }
      brandOverlay.appendChild(emberEl);
      for (let i = 0; i < BOLT_N; i++) {
        const bolt = document.createElement('canvas');
        bolt.className = 'mode-bolt';
        bolt.width = BOLT_W;
        bolt.height = BOLT_H;
        bolt.style.width = BOLT_W + 'px';
        bolt.style.height = BOLT_H + 'px';
        bolt.style.display = 'none';
        modeBolts.push(bolt);
        brandOverlay.appendChild(bolt);
      }
      for (let i = 0; i < SPARK_N; i++) {
        const spark = i === 0 ? document.createElement('canvas') : document.createElement('div');
        spark.className = 'mode-spark';
        if (i === 0) {
          spark.width = SPARK_PX;
          spark.height = SPARK_PX;
        }
        modeSparks.push(spark);
        brandOverlay.appendChild(spark);
      }
      brandOverlay.appendChild(bloomEl);
      brandOverlay.appendChild(logoEl);
      brandOverlay.appendChild(flashEl);
      (document.body || document.documentElement).appendChild(brandOverlay);
      layoutLogo();
      queueSprites();
      if (!spritePumpT0) spritePumpT0 = performance.now();
      schedulePump();
    }
    function armLayers(nodes) {
      for (let i = 0; i < nodes.length; i++) nodes[i].style.willChange = MODE_WILL;
    }
    function presentWarmNodes(nodes) {
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (!el || !el.style) continue;
        el.style.display = 'block';
        el.style.opacity = '0.04';
        el.style.pointerEvents = 'none';
      }
    }
    function hideWarmOverlay() {
      if (!brandOverlay) return;
      brandOverlay.style.visibility = 'hidden';
      brandOverlay.style.pointerEvents = 'none';
      const kids = brandOverlay.children;
      for (let i = 0; i < kids.length; i++) kids[i].style.pointerEvents = 'none';
    }
    function finishPresented(gen) {
      if (gen !== warmGen || smokeReady) return;
      if (modePhase !== 'idle' || modeBusy) {
        warmAfterIdle = true;
        hideWarmOverlay();
        return;
      }
      warmGen += 1;
      if (warmTimer) {
        clearTimeout(warmTimer);
        warmTimer = 0;
      }
      // One-way latch. A later warm must not clear this.
      smokeReady = true;
      warmFinished = true;
      modeVisualsReady = true;
      cancelList(modeWarmAnims);
      if (coverEl) coverEl.style.opacity = '0';
      hideArtOpacity();
      for (let i = 0; i < modeBolts.length; i++) modeBolts[i].style.display = i < 2 ? 'block' : 'none';
      armLayers(modeSmokes.concat(modeSparks, [emberEl, bloomEl, logoEl, flashEl], modeBolts.slice(0, 2)));
      hideWarmOverlay();
      try { useHqLogo(); } catch (_) {}
      markVisuals();
    }
    function warmModeLayers() {
      if (!brandOverlay || !spritesPainted || smokeReady) return;
      if (modePhase !== 'idle' || modeBusy) {
        warmAfterIdle = true;
        return;
      }
      warmAfterIdle = false;
      const gen = ++warmGen;
      if (warmTimer) clearTimeout(warmTimer);
      cancelList(modeWarmAnims);
      layoutLogo();
      brandOverlay.style.visibility = 'visible';
      brandOverlay.style.pointerEvents = 'none';
      if (coverEl) {
        coverEl.style.opacity = '0.04';
        coverEl.style.pointerEvents = 'none';
      }
      // Two presented passes stay under the layer cap. Opacity is high enough
      // to rasterize, and the overlay is hidden again once a frame has landed.
      for (let i = 0; i < modeBolts.length; i++) modeBolts[i].style.display = i < 6 ? 'block' : 'none';
      presentWarmNodes(modeSmokes.concat([emberEl, bloomEl, logoEl], modeBolts.slice(0, 6)));
      const pass2 = () => {
        if (gen !== warmGen || smokeReady) return;
        if (modePhase !== 'idle' || modeBusy) {
          warmAfterIdle = true;
          hideWarmOverlay();
          return;
        }
        for (let i = 0; i < modeBolts.length; i++) modeBolts[i].style.display = i >= 6 ? 'block' : 'none';
        presentWarmNodes(modeBolts.slice(6).concat(modeSparks));
        requestAnimationFrame(() => requestAnimationFrame(() => finishPresented(gen)));
      };
      requestAnimationFrame(() => requestAnimationFrame(pass2));
      warmTimer = setTimeout(() => finishPresented(gen), 420);
    }
    function cancelWarmPresent() {
      warmGen += 1;
      if (warmTimer) {
        clearTimeout(warmTimer);
        warmTimer = 0;
      }
      if (spritesPainted && !smokeReady) warmAfterIdle = true;
      if (!smokeReady) hideWarmOverlay();
    }
    function scheduleModeBuild() {
      const run = () => {
        if (modePhase !== 'idle' || modeBusy) {
          setTimeout(run, 48);
          return;
        }
        try { ensureModeOverlay(); } catch (_) {}
        try { prepromoteSwitchLayers(); } catch (_) {}
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
      else setTimeout(run, 16);
    }
    // Sprites paint in 4 ms slices after intro_done. Phase A uses them only when smokeReady is already latched.

    function raiseOverlay() {
      if (!brandOverlay) return;
      brandOverlay.style.visibility = 'visible';
      brandOverlay.style.pointerEvents = 'auto';
      if (brandOverlay.parentNode) brandOverlay.parentNode.appendChild(brandOverlay);
    }
    function silenceTree(el) {
      if (!el || !el.style) return;
      el.style.pointerEvents = 'none';
      const kids = el.children;
      for (let i = 0; i < kids.length; i++) {
        if (kids[i] && kids[i].style) kids[i].style.pointerEvents = 'none';
      }
    }
    function releaseGlowCover() {
      if (!switchCover) return;
      cancelElementAnims(switchCover);
      if (switchGlow) cancelElementAnims(switchGlow);
      if (switchLogo) cancelElementAnims(switchLogo);
      switchCover.style.display = 'none';
      switchCover.style.visibility = 'hidden';
      switchCover.style.opacity = '1';
      silenceTree(switchCover);
      if (switchLogo) {
        switchLogo.style.opacity = '1';
        switchLogo.style.transform = 'scale(1)';
      }
    }
    function releaseSmokeOverlay() {
      if (!brandOverlay) return;
      brandOverlay.style.visibility = 'hidden';
      silenceTree(brandOverlay);
    }
    function releaseSwitchHits() {
      releaseGlowCover();
      releaseSmokeOverlay();
    }
    function stopBoltFlicker() {
      for (let i = 0; i < modeBolts.length; i++) {
        const anims = modeBolts[i].getAnimations ? modeBolts[i].getAnimations() : [];
        for (let a = 0; a < anims.length; a++) anims[a].cancel();
      }
    }
    function sparkAnims(outward, opts) {
      for (let i = 0; i < modeSparks.length; i++) {
        const ang = (i / modeSparks.length) * Math.PI * 2;
        const dist = 40 + (i % 5) * 28;
        const x = Math.cos(ang) * dist;
        const y = Math.sin(ang) * dist;
        const from = outward ? 'translate(0px, 0px)' : 'translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px)';
        const to = outward ? 'translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px)' : 'translate(0px, 0px)';
        modeAnims.push(modeSparks[i].animate([
          { opacity: 0, transform: xform(0.4, 0, from), offset: 0 },
          { opacity: 0.9, transform: xform(1, i * 12, outward ? to : from), offset: 0.45 },
          { opacity: 0, transform: xform(0.3, i * 20, to), offset: 1 },
        ], opts));
      }
    }
    function startGrowAnims(ms) {
      cancelList(modeAnims);
      modeToMini = !uiState.miniMode;
      layoutLogo();
      const smokeS = smokeScale();
      const appear = Math.min(0.22, 90 / ms);
      const opts = { duration: ms, easing: 'cubic-bezier(0.16, 0.84, 0.22, 1)', fill: 'forwards' };
      modeAnims.push(coverEl.animate([
        { opacity: 0, offset: 0 },
        { opacity: 0.72, offset: appear },
        { opacity: 1, offset: 1 },
      ], opts));
      for (let i = 0; i < modeSmokes.length; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        const drift = 'translate(' + (8 + i * 6) * dir + 'px, ' + (i % 3 === 0 ? -10 : 8) + 'px)';
        modeAnims.push(modeSmokes[i].animate([
          { opacity: 0.15, transform: xform(0.18, dir * -8, 'translate(0px, 0px)'), offset: 0 },
          { opacity: 0.55, transform: xform(smokeS * (0.55 + i * 0.04), dir * 4, drift), offset: 0.45 },
          { opacity: 0.78, transform: xform(smokeS * (0.82 + (i % 3) * 0.06), dir * 11, drift), offset: 0.75 },
          { opacity: 0.9, transform: xform(smokeS * (0.92 + (i % 2) * 0.08), dir * 16, drift), offset: 1 },
        ], opts));
      }
      modeAnims.push(emberEl.animate([
        { opacity: 0.1, transform: xform(smokeS * 0.2, 0, 'translate(0px, 0px)') },
        { opacity: 0.85, transform: xform(smokeS * 0.72, 8, 'translate(0px, -6px)') },
      ], opts));
      modeAnims.push(bloomEl.animate([
        { opacity: 0, transform: xform(0.2, 0, 'translate(0px, 0px)') },
        { opacity: 0.9, transform: xform(1, 0, 'translate(0px, 0px)') },
      ], opts));
      modeAnims.push(logoEl.animate([
        { opacity: 1, transform: xform(0.18, 0, 'translate(0px, 0px)'), offset: 0 },
        { opacity: 1, transform: xform(0.72, 0, 'translate(0px, 0px)'), offset: appear },
        { opacity: 1, transform: xform(1, 0, 'translate(0px, 0px)'), offset: 1 },
      ], opts));
      modeAnims.push(flashEl.animate([
        { opacity: 0, offset: 0 },
        { opacity: 0, offset: 0.82 },
        { opacity: 0.28, offset: 0.93 },
        { opacity: 0, offset: 1 },
      ], opts));
      sparkAnims(true, opts);
      for (let i = 0; i < 2 && i < modeBolts.length; i++) {
        const bolt = modeBolts[i];
        bolt.style.display = 'block';
        const rot = i === 0 ? -18 : 24;
        modeAnims.push(bolt.animate([
          { opacity: 0, transform: xform(0.4, rot, 'translate(0px, 0px)'), offset: 0 },
          { opacity: 0.9, transform: xform(smokeS * 0.4, rot + 8, 'translate(0px, 0px)'), offset: 0.45 },
          { opacity: 0.2, transform: xform(smokeS * 0.48, rot, 'translate(0px, 0px)'), offset: 1 },
        ], opts));
      }
    }
    function startRevealAnims(ms) {
      cancelList(modeAnims);
      const smokeS = smokeScale();
      const opts = { duration: ms, easing: 'cubic-bezier(0.4, 0, 0.85, 1)', fill: 'forwards' };
      modeAnims.push(coverEl.animate([
        { opacity: 1, offset: 0 },
        { opacity: 1, offset: 0.22 },
        { opacity: 0, offset: 1 },
      ], opts));
      for (let i = 0; i < modeSmokes.length; i++) {
        const dir = i % 2 === 0 ? 1 : -1;
        modeAnims.push(modeSmokes[i].animate([
          { opacity: 0.85, transform: xform(smokeS, dir * 12, 'translate(0px, 0px)'), offset: 0 },
          { opacity: 0.4, transform: xform(smokeS * 1.08, dir * 20, 'translate(' + (dir * 24) + 'px, ' + (i * 3 - 8) + 'px)'), offset: 0.55 },
          { opacity: 0, transform: xform(0.2, dir * -6, 'translate(0px, 0px)'), offset: 1 },
        ], opts));
      }
      modeAnims.push(emberEl.animate([
        { opacity: 0.8, transform: xform(smokeS * 0.7, 0, 'translate(0px, 0px)') },
        { opacity: 0, transform: xform(0.2, 0, 'translate(0px, 0px)') },
      ], opts));
      modeAnims.push(bloomEl.animate([
        { opacity: 0.85, transform: xform(1, 0, 'translate(0px, 0px)') },
        { opacity: 0, transform: xform(0.25, 0, 'translate(0px, 0px)') },
      ], opts));
      modeAnims.push(logoEl.animate([
        { opacity: 1, transform: xform(1, 0, 'translate(0px, 0px)'), offset: 0 },
        { opacity: 0, transform: xform(0.2, 0, 'translate(0px, 0px)'), offset: 1 },
      ], opts));
      modeAnims.push(flashEl.animate([
        { opacity: 0.22, offset: 0 },
        { opacity: 0, offset: 0.25 },
      ], { duration: ms, easing: 'linear', fill: 'forwards' }));
      sparkAnims(false, opts);
      for (let i = 0; i < 2 && i < modeBolts.length; i++) {
        const bolt = modeBolts[i];
        const rot = i === 0 ? -18 : 24;
        modeAnims.push(bolt.animate([
          { opacity: 0.7, transform: xform(smokeS * 0.45, rot, 'translate(0px, 0px)') },
          { opacity: 0, transform: xform(0.2, rot, 'translate(0px, 0px)') },
        ], opts));
      }
    }
    function framePhaseCode() {
      if (modePhaseCStart) return 3;
      if (modePhaseBStart) return 2;
      return 1;
    }
    function phaseName(code) {
      if (code === 3) return 'C';
      if (code === 2) return 'B';
      return 'A';
    }
    function statFrame(now) {
      if (modeStatLast !== 0 && modeStatN < MODE_STAT_CAP) {
        const dt = now - modeStatLast;
        const code = framePhaseCode();
        modeDts[modeStatN] = dt;
        modeDtPhase[modeStatN] = code;
        if (dt > SWITCH_DROP_FRAME_MS && modeHitches.length < 12) {
          modeHitches.push({
            atMs: Math.round(now - modeStartedAt),
            dtMs: Math.round(dt * 10) / 10,
            phase: phaseName(code),
          });
        }
        modeStatN += 1;
      }
      modeStatLast = now;
      if (modePhase === 'idle') {
        modeStatRaf = 0;
        return;
      }
      modeStatRaf = requestAnimationFrame(statFrame);
    }
    function beginStats(direction) {
      modeDirection = direction;
      modeStartedAt = performance.now();
      modeResizeMs = -1;
      modePhaseAMs = 0;
      modePhaseBMs = 0;
      modePhaseCMs = 0;
      modePhaseBStart = 0;
      modePhaseCStart = 0;
      modeStatN = 0;
      modeStatLast = 0;
      modeHitches.length = 0;
      modeSmokeUsedA = false;
      modeSmokeUsedC = false;
      modeSmokeSkip = '';
      modeStatsOpen = true;
      modeStatPending = null;
      if (modeStatRaf) cancelAnimationFrame(modeStatRaf);
      modeStatRaf = requestAnimationFrame(statFrame);
    }
    function phaseFrameSummary(code) {
      let worst = 0;
      let sum = 0;
      let n = 0;
      let dropped = 0;
      for (let i = 0; i < modeStatN; i++) {
        if (modeDtPhase[i] !== code) continue;
        const dt = modeDts[i];
        n += 1;
        sum += dt;
        if (dt > worst) worst = dt;
        if (dt > SWITCH_DROP_FRAME_MS) dropped += 1;
      }
      return {
        worst: Math.round(worst * 10) / 10,
        avg: n ? Math.round((sum / n) * 10) / 10 : 0,
        dropped,
      };
    }
    function finishStats() {
      if (!modeStatsOpen) return;
      modeStatsOpen = false;
      if (modeStatRaf) {
        cancelAnimationFrame(modeStatRaf);
        modeStatRaf = 0;
      }
      let worst = 0;
      let sum = 0;
      let over20 = 0;
      let over33 = 0;
      const n = modeStatN;
      for (let i = 0; i < n; i++) {
        const dt = modeDts[i];
        sum += dt;
        if (dt > worst) worst = dt;
        if (dt > 20) over20 += 1;
        if (dt > 33) over33 += 1;
      }
      let dropped = 0;
      for (let i = 0; i < n; i++) if (modeDts[i] > SWITCH_DROP_FRAME_MS) dropped += 1;
      const visible = {
        worst: 0,
        avgSum: 0,
        avgN: 0,
        dropped: 0,
      };
      for (let i = 0; i < n; i++) {
        const code = modeDtPhase[i];
        if (code !== 1 && code !== 3) continue;
        const dt = modeDts[i];
        visible.avgN += 1;
        visible.avgSum += dt;
        if (dt > visible.worst) visible.worst = dt;
        if (dt > SWITCH_DROP_FRAME_MS) visible.dropped += 1;
      }
      const cloak = phaseFrameSummary(2);
      const usedSmoke = Boolean(modeSmokeUsedA || modeSmokeUsedC);
      const stats = {
        phaseAMs: Math.round(modePhaseAMs),
        phaseBMs: Math.round(modePhaseBMs),
        phaseCMs: Math.round(modePhaseCMs),
        totalMs: Math.round(performance.now() - modeStartedAt),
        avgFrameMs: n ? Math.round((sum / n) * 10) / 10 : 0,
        worstFrameMs: Math.round(worst * 10) / 10,
        droppedFrames: dropped,
        direction: modeDirection,
        smokeUsed: usedSmoke,
        avgFps: sum > 0 ? Math.round((n * 1000 / sum) * 10) / 10 : 0,
        framesOver20: over20,
        framesOver33: over33,
        frames: n > 0 ? n + 1 : 0,
        resizeMs: modeResizeMs < 0 ? -1 : Math.round(modeResizeMs),
        smokeReady,
        spritesPainted,
        warmFinished,
        modeBuilt,
        spriteJobAt,
        spriteJobs: spriteJobs.length,
        smokeSkip: usedSmoke ? '' : modeSmokeSkip,
        hitches: modeHitches.slice(),
        visibleWorstFrameMs: Math.round(visible.worst * 10) / 10,
        visibleAvgFrameMs: visible.avgN ? Math.round((visible.avgSum / visible.avgN) * 10) / 10 : 0,
        visibleDroppedFrames: visible.dropped,
        cloakWorstFrameMs: cloak.worst,
        cloakAvgFrameMs: cloak.avg,
        cloakDroppedFrames: cloak.dropped,
      };
      modeStatPending = stats;
      const bucket = window.__redampTransitionStats;
      bucket.push(stats);
      if (bucket.length > 8) bucket.splice(0, bucket.length - 8);
    }
    function publishTransitionLog() {
      modeStatPending = null;
    }
    function stopModeOverlay() {
      modePhase = 'idle';
      stopBoltFlicker();
      cancelList(modeAnims);
      cancelList(modeWarmAnims);
      if (coverEl) coverEl.style.opacity = '0';
      hideArtOpacity();
      for (let i = 0; i < modeBolts.length; i++) modeBolts[i].style.display = i < 2 ? 'block' : 'none';
      releaseSmokeOverlay();
    }

    let modePending = null;
    let switchCover = null;
    let switchLogo = null;
    let switchGlow = null;
    function prefersReducedMotion() {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }
    function smokeIsWarm() {
      return Boolean(smokeReady && brandOverlay && coverEl && logoEl && modeSmokes.length);
    }
    function smokeSkipReason() {
      if (modeReduced) return 'reduced-motion';
      if (!modeBuilt || !brandOverlay) return 'overlay-not-built';
      if (!spritesPainted) return 'sprites-pending';
      if (!smokeReady || !warmFinished) return 'warm-pending';
      if (!coverEl || !logoEl || !modeSmokes.length) return 'missing-nodes';
      return '';
    }
    function contentSwitchNodes() {
      const nodes = [];
      if (shell) nodes.push(shell);
      if (ytPageOpen()) {
        const app = document.querySelector('ytmusic-app');
        if (app) nodes.push(app);
        const bar = document.getElementById('redamp-yt-bar');
        if (bar) nodes.push(bar);
      } else {
        try {
          const pane = playerShell();
          if (pane) nodes.push(pane);
        } catch (_) {}
      }
      return nodes;
    }
    function originFor(el) {
      if (!el || el === shell) return 'center center';
      const tag = el.tagName || '';
      if (tag === 'YTMUSIC-APP') {
        const top = ytPageOpen() ? 44 : 0;
        const ox = window.innerWidth / 2;
        const oy = (window.innerHeight / 2) - top;
        return ox.toFixed(1) + 'px ' + oy.toFixed(1) + 'px';
      }
      if (el.id === 'redamp-yt-bar') return (window.innerWidth / 2).toFixed(1) + 'px 22px';
      if (lastPaneRect && (el.id === 'player' || tag === 'YTMUSIC-PLAYER')) {
        const ox = (window.innerWidth / 2) - lastPaneRect.left;
        const oy = (window.innerHeight / 2) - lastPaneRect.top;
        return ox.toFixed(1) + 'px ' + oy.toFixed(1) + 'px';
      }
      return 'center center';
    }
    function unlockMotion(el) {
      if (!el || !el.style) return;
      el.style.removeProperty('transform');
      el.style.removeProperty('opacity');
      el.style.removeProperty('translate');
      el.style.removeProperty('scale');
      el.style.removeProperty('rotate');
      if (el.style.willChange !== 'transform, opacity') el.style.willChange = 'transform, opacity';
      const tag = el.tagName || '';
      if (tag === 'YTMUSIC-PLAYER' || el.id === 'player') el.classList.add('redamp-pane-free');
      if (tag === 'YTMUSIC-APP') el.classList.add('redamp-app-free');
    }
    function prepromoteSwitchLayers() {
      const nodes = [];
      if (shell) nodes.push(shell);
      try {
        const pane = playerShell();
        if (pane) nodes.push(pane);
      } catch (_) {}
      const app = document.querySelector('ytmusic-app');
      if (app && !document.documentElement.classList.contains('redamp-yt-hidden')) nodes.push(app);
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (el && el.style && el.style.willChange !== 'transform, opacity') {
          el.style.willChange = 'transform, opacity';
        }
      }
    }
    function holdChromeTransitions(on) {
      const host = document.getElementById('redamp-studio-host');
      const bar = document.getElementById('redamp-yt-bar');
      if (host) host.classList.toggle('redamp-switch-hold', on);
      if (bar) bar.classList.toggle('redamp-switch-hold', on);
    }
    function cancelElementAnims(el) {
      if (!el || !el.getAnimations) return;
      const anims = el.getAnimations();
      for (let i = 0; i < anims.length; i++) {
        try { anims[i].cancel(); } catch (_) {}
      }
    }
    function clearContentMotion() {
      const nodes = contentSwitchNodes();
      const host = document.getElementById('redamp-studio-host');
      if (host) nodes.push(host);
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        cancelElementAnims(el);
        if (!el || !el.style) continue;
        el.style.transform = '';
        el.style.transformOrigin = '';
        el.style.opacity = '';
        el.classList.remove('redamp-pane-free');
        el.classList.remove('redamp-app-free');
      }
    }
    function animateContent(fromScale, toScale, fromOp, toOp, ms) {
      const nodes = contentSwitchNodes();
      const easing = 'cubic-bezier(0.4, 0, 0.2, 1)';
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        cancelElementAnims(el);
        unlockMotion(el);
        el.style.transformOrigin = originFor(el);
        const anim = el.animate([
          { transform: 'scale(' + fromScale + ')', opacity: fromOp },
          { transform: 'scale(' + toScale + ')', opacity: toOp },
        ], { duration: ms, easing, fill: 'forwards' });
        modeAnims.push(anim);
      }
    }
    function ensureGlowCover() {
      if (switchCover) return;
      switchCover = document.createElement('div');
      switchCover.id = 'redamp-switch-cover';
      switchCover.setAttribute('aria-hidden', 'true');
      switchCover.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:none;align-items:center;justify-content:center;background:#040407;pointer-events:none;';
      switchGlow = document.createElement('div');
      switchGlow.style.cssText = 'position:absolute;left:50%;top:50%;width:320px;height:320px;margin:0;border-radius:50%;background:radial-gradient(circle, rgba(255,42,58,0.62) 0%, rgba(255,23,68,0.28) 42%, rgba(4,4,7,0) 72%);opacity:0;pointer-events:none;transform:translate(-50%, -50%) scale(0.4);';
      switchLogo = document.createElement('img');
      switchLogo.alt = '';
      switchLogo.draggable = false;
      switchLogo.style.cssText = 'position:relative;width:168px;height:auto;object-fit:contain;opacity:0;transform:scale(0.35);';
      switchCover.appendChild(switchGlow);
      switchCover.appendChild(switchLogo);
      (document.body || document.documentElement).appendChild(switchCover);
    }
    function hideSwitchCover() {
      releaseGlowCover();
    }
    function snapCoverSolid() {
      if (modeSmokeUsed && coverEl && brandOverlay) {
        cancelElementAnims(coverEl);
        coverEl.style.opacity = '1';
        brandOverlay.style.visibility = 'visible';
        brandOverlay.style.pointerEvents = 'auto';
      }
      if (switchCover && switchCover.style.display !== 'none') {
        cancelElementAnims(switchCover);
        switchCover.style.opacity = '1';
        switchCover.style.display = 'flex';
        switchCover.style.visibility = 'visible';
        switchCover.style.pointerEvents = 'auto';
      }
    }
    function notePhaseAEnd() {
      if (!modePhaseAMs && modeStartedAt) modePhaseAMs = performance.now() - modeStartedAt;
      if (!modePhaseBStart) modePhaseBStart = performance.now();
    }
    function armSwitchMotion() {
      cancelWarmPresent();
      modePhase = 'cover';
      uiState.modeSwitching = true;
      ytGate.modeSwitching = true;
      holdChromeTransitions(true);
      try { disconnectPinWatch(); } catch (_) {}
    }
    function runPhaseA(ms, token) {
      armSwitchMotion();
      modeSmokeUsedA = !modeReduced && smokeIsWarm();
      modeSmokeUsed = modeSmokeUsedA;
      modeSmokeSkip = modeSmokeUsedA ? '' : smokeSkipReason();
      let coverDone = null;
      if (modeSmokeUsedA) {
        hideSwitchCover();
        raiseOverlay();
        try { useHqLogo(); } catch (_) {}
        startGrowAnims(ms);
        coverDone = coverEl ? coverEl.getAnimations().slice(-1)[0] : null;
      } else {
        ensureGlowCover();
        const src = LOGO_URI || WORDMARK_URI || '';
        if (src && switchLogo && switchLogo.getAttribute('src') !== src) switchLogo.src = src;
        switchCover.style.display = 'flex';
        switchCover.style.visibility = 'visible';
        switchCover.style.opacity = '0';
        switchCover.style.pointerEvents = 'auto';
        const easing = 'cubic-bezier(0.16, 0.84, 0.22, 1)';
        coverDone = switchCover.animate([
          { opacity: 0 },
          { opacity: 1 },
        ], { duration: ms, easing, fill: 'forwards' });
        modeAnims.push(coverDone);
        if (switchGlow) {
          modeAnims.push(switchGlow.animate([
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.35)' },
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
          ], { duration: ms, easing, fill: 'forwards' }));
        }
        if (switchLogo) {
          modeAnims.push(switchLogo.animate([
            { opacity: 0, transform: 'scale(0.3)' },
            { opacity: 1, transform: 'scale(1)' },
          ], { duration: ms, easing, fill: 'forwards' }));
        }
      }
      animateContent(1, modeScale, 1, 0, ms);
      let posted = false;
      const finish = () => {
        if (posted || token !== switchToken) return;
        posted = true;
        phaseCoverPosted = true;
        snapCoverSolid();
        notePhaseAEnd();
        postRustIpc({ cmd: 'switch_covered' });
      };
      if (coverDone && coverDone.finished) coverDone.finished.then(finish).catch(finish);
      setTimeout(finish, ms + 60);
    }
    function runPhaseC(ms) {
      modePhase = 'reveal';
      modePhaseCStart = performance.now();
      modeSmokeUsedC = !modeReduced && smokeIsWarm();
      modeSmokeUsed = modeSmokeUsedA || modeSmokeUsedC;
      if (modeSmokeUsedC) modeSmokeSkip = '';
      if (modeSmokeUsedC) hideSwitchCover();
      snapCoverSolid();
      const easing = 'cubic-bezier(0.4, 0, 0.85, 1)';
      let coverDone = null;
      if (modeSmokeUsedC) {
        try { useHqLogo(); } catch (_) {}
        if (brandOverlay && brandOverlay.style.visibility !== 'visible') raiseOverlay();
        startRevealAnims(ms);
        coverDone = coverEl ? coverEl.getAnimations().slice(-1)[0] : null;
      } else if (switchCover) {
        switchCover.style.display = 'flex';
        switchCover.style.visibility = 'visible';
        switchCover.style.opacity = '1';
        switchCover.style.pointerEvents = 'auto';
        coverDone = switchCover.animate([
          { opacity: 1, offset: 0 },
          { opacity: 1, offset: 0.18 },
          { opacity: 0, offset: 1 },
        ], { duration: ms, easing, fill: 'forwards' });
        modeAnims.push(coverDone);
        if (switchLogo) {
          modeAnims.push(switchLogo.animate([
            { opacity: 1, transform: 'scale(1)' },
            { opacity: 0, transform: 'scale(0.25)' },
          ], { duration: ms, easing, fill: 'forwards' }));
        }
        if (switchGlow) {
          modeAnims.push(switchGlow.animate([
            { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.3)' },
          ], { duration: ms, easing, fill: 'forwards' }));
        }
      }
      animateContent(modeScale, 1, 0, 1, ms);
      const token = switchToken;
      let posted = false;
      const done = () => {
        if (posted || token !== switchToken) return;
        posted = true;
        modePhaseCMs = modePhaseCStart ? performance.now() - modePhaseCStart : ms;
        clearContentMotion();
        releaseSwitchHits();
        finishStats();
        postRustIpc({ cmd: 'mode_revealed' });
      };
      if (coverDone && coverDone.finished) coverDone.finished.then(done).catch(done);
      setTimeout(done, ms + 80);
    }
    function primeRevealPose() {
      const nodes = contentSwitchNodes();
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        cancelElementAnims(el);
        unlockMotion(el);
        el.style.transformOrigin = originFor(el);
        el.animate([
          { transform: 'scale(' + modeScale + ')', opacity: 0 },
          { transform: 'scale(' + modeScale + ')', opacity: 0 },
        ], { duration: 16, fill: 'forwards' });
      }
      snapCoverSolid();
    }
    function setMiniMode(enabled) {
      const next = Boolean(enabled);
      if (uiState.miniMode === next) return;
      if (modeBusy || modePending !== null) return;
      modePending = next;
      const reduced = prefersReducedMotion();
      const phaseAMs = reduced ? SWITCH_REDUCED_MS : SWITCH_PHASE_A_MS;
      clearTimeout(modeBusyTimer);
      modeBusyTimer = setTimeout(() => {
        try { window.__redampModeSettled && window.__redampModeSettled(); } catch (_) {}
      }, SWITCH_BUSY_MS);
      postRustIpc({ cmd: 'win_mini', enabled: next, reduced, phaseAMs });
    }
    window.__redampModeAck = (accepted) => {
      if (!accepted) {
        clearTimeout(modeBusyTimer);
        modePending = null;
        modeBusy = false;
        return;
      }
      const goingMini = modePending === null ? !uiState.miniMode : Boolean(modePending);
      modeBusy = true;
      modePending = null;
      modeReduced = prefersReducedMotion();
      modeScale = modeReduced ? SWITCH_REDUCED_SCALE : SWITCH_CONTENT_SCALE;
      phaseCoverPosted = false;
      const token = ++switchToken;
      clearTimeout(modeBusyTimer);
      modeBusyTimer = setTimeout(() => {
        try { window.__redampModeSettled && window.__redampModeSettled(); } catch (_) {}
      }, SWITCH_BUSY_MS);
      beginStats(goingMini ? 'to-mini' : 'to-big');
      const ms = modeReduced ? SWITCH_REDUCED_MS : SWITCH_PHASE_A_MS;
      try { runPhaseA(ms, token); } catch (_) {
        phaseCoverPosted = true;
        notePhaseAEnd();
        postRustIpc({ cmd: 'switch_covered' });
      }
    };
    window.__redampBeginReveal = (reduced, resizeMs, totalMs) => {
      const slow = reduced === true || (reduced !== false && (modeReduced || prefersReducedMotion()));
      modeReduced = slow;
      modeScale = slow ? SWITCH_REDUCED_SCALE : SWITCH_CONTENT_SCALE;
      const ms = slow ? SWITCH_REDUCED_MS : SWITCH_PHASE_C_MS;
      const rustResize = Number(resizeMs);
      if (modeResizeMs < 0 && Number.isFinite(rustResize) && rustResize >= 0) modeResizeMs = rustResize;
      if (!modePhaseAMs && modeStartedAt) modePhaseAMs = Math.max(0, performance.now() - modeStartedAt - ms);
      if (modePhaseBStart) modePhaseBMs = performance.now() - modePhaseBStart;
      else modePhaseBMs = 0;
      try { runPhaseC(ms); } catch (_) {
        modePhaseCMs = 0;
        clearContentMotion();
        releaseSwitchHits();
        finishStats();
        postRustIpc({ cmd: 'mode_revealed' });
      }
    };

    let modeReadyPosted = false;
    window.__redampApplyHiddenMode = (enabled) => {
      const next = Boolean(enabled);
      modeReadyPosted = false;
      modePhase = 'hold';
      notePhaseAEnd();
      try { clearContentMotion(); } catch (_) {}
      try { snapCoverSolid(); } catch (_) {}
      uiState.modeSwitching = true;
      ytGate.modeSwitching = true;
      if (shell) shell.classList.add('mode-switching');
      try { disconnectPinWatch(); } catch (_) {}
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
        vizLoopOn = false;
      }
      if (next && uiState.vizFullscreen) setVizFullscreen(false);
      if (next && uiState.dspOpen) {
        uiState.dspOpen = false;
        dspPopover.classList.remove('open');
        if (dspBtn) dspBtn.classList.remove('open');
      }
      uiState.miniMode = next;
      if (!next) {
        uiState.miniSearchOpen = false;
        uiState.miniAlwaysOnTop = false;
        miniDeck.classList.remove('search-open');
        miniSearchBtn.classList.remove('active');
        miniPinBtn.classList.remove('active');
      }
      rzNodes.forEach((el) => { el.style.display = next ? 'none' : ''; });
      shell.classList.toggle('mini-mode', next);
      if (!ytPageOpen()) applyModeSwitchPane(next);
      modeResizeNoted = false;
      modeExpectW = 0;
      modeExpectH = 0;
      modeResizeT0 = performance.now();
      try { layoutVidPane(true); } catch (_) {}
    };
    window.__redampModeSettled = () => {
      switchToken += 1;
      try { finishStats(); } catch (_) {}
      try { clearContentMotion(); } catch (_) {}
      try { holdChromeTransitions(false); } catch (_) {}
      try { releaseSwitchHits(); } catch (_) {}
      clearTimeout(modeBusyTimer);
      modePending = null;
      try { setPinnedShellVisible(true); } catch (_) {}
      stopModeOverlay();
      uiState.modeSwitching = false;
      ytGate.modeSwitching = false;
      if (shell) shell.classList.remove('mode-switching');
      clearTimeout(modeBusyTimer);
      modeBusy = false;
      try { layoutVidPane(true); } catch (_) {}
      try { prepromoteSwitchLayers(); } catch (_) {}
      try { wakeVisualizer(); } catch (_) {}
      try { if (dsp.ensureLiveInput) dsp.ensureLiveInput(); } catch (_) {}
      try { armPinWatch(); } catch (_) {}
      try { publishTransitionLog(); } catch (_) {}
      if (spritesPainted && !smokeReady) {
        try { warmModeLayers(); } catch (_) {}
      }
    };
    const vidCaption = h('span', { className: 'vid-caption', text: 'No track yet' });
    const vidSizeBtn = h('button', {
      className: 'vid-btn', type: 'button', title: 'Smaller video (stays on screen)', text: 'Smaller',
      onClick: () => {
        uiState.vidPaneLarge = !uiState.vidPaneLarge;
        try { localStorage.setItem('redamp_vid_pane_large_v1', uiState.vidPaneLarge ? '1' : '0'); } catch (_) {}
        try { window.__redampPersistSettings && window.__redampPersistSettings(); } catch (_) {}
        syncPaneSizeBtn();
        layoutVidPane();
      },
    });
    const vidExpandBtn = h('button', {
      className: 'vid-btn', type: 'button', title: 'Show YouTube', text: 'Show YouTube',
      onClick: () => {
        if (!ytPageOpen()) toggleManualYouTube();
      },
    });
    const vidHole = h('div', { className: 'vid-hole' });
    const vidDock = h('div', { className: 'vid-dock' }, [
      vidHole,
      h('div', { className: 'vid-strip' }, [vidCaption, vidSizeBtn, vidExpandBtn]),
    ]);
    function syncPaneSizeBtn() {
      const large = uiState.vidPaneLarge !== false;
      vidSizeBtn.textContent = large ? 'Smaller' : 'Larger';
      vidSizeBtn.title = large ? 'Smaller video (stays on screen)' : 'Larger video';
    }
    syncPaneSizeBtn();

    const shell = h('div', { className: 'shell' }, [topbar, rail, stageWrap, dock, miniDeck, vidDock]);
    const ctxMenu = h('div', { className: 'ctx-menu' });
    const toastEl = h('div', { className: 'toast' });
    let toastTimer = null;
    function showToast(msg) {
      toastEl.textContent = msg;
      toastEl.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
    }

    function closeCtxMenu() {
      ctxMenu.classList.remove('open');
    }

    function openTrackMenu(item, clientX, clientY) {
      if (!item) return;
      clearEl(ctxMenu);
      ctxMenu.appendChild(h('div', { className: 'ctx-header', text: item.title || 'Track' }));

      const actions = [];
      if (item.videoId || item.playlistId) {
        actions.push({
          label: 'Play Now',
          icon: [svgEl('polygon', { points: '6 4 20 12 6 20 6 4' })],
          run: () => handlePlayItem(item),
        });
      }
      if (item.artistBrowseId) {
        actions.push({
          label: `Go to Artist${item.artistName ? ` · ${item.artistName}` : ''}`,
          icon: [svgEl('path', { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }), svgEl('circle', { cx: 12, cy: 7, r: 4 })],
          run: () => navigateTo({ type: 'detail', browseId: item.artistBrowseId, params: '', title: item.artistName || 'Artist' }),
        });
      }
      if (item.albumBrowseId) {
        actions.push({
          label: `Go to Album${item.albumName ? ` · ${item.albumName}` : ''}`,
          icon: [svgEl('circle', { cx: 12, cy: 12, r: 9 }), svgEl('circle', { cx: 12, cy: 12, r: 3 })],
          run: () => navigateTo({ type: 'detail', browseId: item.albumBrowseId, params: '', title: item.albumName || 'Album' }),
        });
      }
      if (item.browseId && item.kind !== 'song') {
        actions.push({
          label: 'Open Page',
          icon: [svgEl('path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }), svgEl('polyline', { points: '15 3 21 3 21 9' }), svgEl('line', { x1: 10, y1: 14, x2: 21, y2: 3 })],
          run: () => navigateTo({ type: 'detail', browseId: item.browseId, params: item.browseParams || '', title: item.title }),
        });
      }
      if (item.videoId) {
        actions.push({
          label: 'Copy Song Link',
          icon: [svgEl('path', { d: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71' }), svgEl('path', { d: 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71' })],
          run: () => {
            const url = `https://music.youtube.com/watch?v=${item.videoId}`;
            if (navigator.clipboard?.writeText) {
              navigator.clipboard.writeText(url).then(() => showToast('Song link copied')).catch(() => showToast(url));
            } else {
              showToast(url);
            }
          },
        });
      }
      if (actions.length === 0) return;

      actions.forEach((act) => {
        ctxMenu.appendChild(h('button', {
          className: 'ctx-item', type: 'button',
          onClick: () => { closeCtxMenu(); act.run(); },
        }, [makeIcon(14, act.icon, 'currentColor', 'none', 2), h('span', { text: act.label })]));
      });

      ctxMenu.classList.add('open');
      const mw = Math.max(210, ctxMenu.offsetWidth || 210);
      const mh = Math.max(120, ctxMenu.offsetHeight || 160);
      const x = Math.min(window.innerWidth - mw - 12, Math.max(10, clientX));
      const y = Math.min(window.innerHeight - mh - 12, Math.max(10, clientY));
      ctxMenu.style.left = `${x}px`;
      ctxMenu.style.top = `${y}px`;
    }

    shadow.appendChild(shell);
    shadow.appendChild(dspPopover);
    shadow.appendChild(ctxMenu);
    shadow.appendChild(toastEl);

    // Boot intro stays a static black frame until YouTube's boot yields, then
    // one WAAPI pass (transform and opacity only). Heavy scripts wait for intro_done.
    let shouldPlayIntro = true;
    try {
      if (sessionStorage.getItem('redamp_boot_intro_done') === '1') shouldPlayIntro = false;
      else sessionStorage.setItem('redamp_boot_intro_done', '1');
    } catch (_) {}

    const introMarks = { firstPaint: 0, introStart: 0, introEnd: 0, appInteractive: 0 };
    let armBootIntro = () => {
      requestAnimationFrame(() => {
        postRustIpc({ cmd: 'intro_frame_ready' });
        postRustIpc({ cmd: 'intro_done' });
        scheduleModeBuild();
      });
    };
    if (shouldPlayIntro) {
      const eqHeights = [14, 24, 34, 46, 56, 42, 60, 48, 32, 22, 16, 26, 40, 58, 48, 36, 52, 42, 28, 18];
      const eqBars = eqHeights.map((ht) => h('span', {
        className: 'boot-eq-bar',
        style: `height:${ht}px;transform-origin:center;`,
      }));
      const bootIntro = h('div', { className: 'boot-intro', title: 'Click to skip intro' }, [
        h('div', { className: 'boot-stage' }, [
          h('div', { className: 'boot-laser' }),
          h('div', { className: 'boot-ring' }),
          h('div', { className: 'boot-ring r2' }),
          h('div', { className: 'boot-eq' }, eqBars),
          h('div', { className: 'boot-crest-wrap' }, [
            h('div', { className: 'boot-crest-glow' }),
            h('img', { alt: 'RedAmp', className: 'boot-crest', draggable: 'false', src: WORDMARK_URI || LOGO_URI || undefined }),
            h('div', { className: 'boot-sheen' }),
          ]),
          h('div', { className: 'boot-title' }, [
            h('span', { className: 'brand-red', text: 'RED' }),
            h('span', { className: 'brand-amp', text: 'AMP' }),
          ]),
          h('div', { className: 'boot-sub' }, [
            h('span', { className: 'boot-sub-dot' }),
            h('span', { text: 'SOUND SHAPING' }),
          ]),
        ]),
      ]);
      shadow.appendChild(bootIntro);
      introMarks.firstPaint = performance.now();
      try {
        const paints = performance.getEntriesByType('paint');
        for (let i = 0; i < paints.length; i++) {
          if (paints[i].name === 'first-contentful-paint') introMarks.firstPaint = paints[i].startTime;
        }
      } catch (_) {}

      const INTRO_CAP = 512;
      const introDts = new Float32Array(INTRO_CAP);
      let introN = 0;
      let introLast = 0;
      let introRaf = 0;
      let introPlaying = false;
      let introClosed = false;
      const introAnims = [];
      const crestImg = bootIntro.querySelector('.boot-crest');

      function introTick(now) {
        if (introLast !== 0 && introN < INTRO_CAP) introDts[introN++] = now - introLast;
        introLast = now;
        if (introPlaying) introRaf = requestAnimationFrame(introTick);
      }
      function introSummary() {
        let worst = 0;
        let sum = 0;
        let over20 = 0;
        let over33 = 0;
        const ordered = [];
        for (let i = 0; i < introN; i++) {
          const dt = introDts[i];
          ordered.push(dt);
          sum += dt;
          if (dt > worst) worst = dt;
          if (dt > 20) over20 += 1;
          if (dt > 33) over33 += 1;
        }
        ordered.sort((a, b) => a - b);
        const median = introN ? ordered[(introN - 1) >> 1] : 0;
        const dropAt = median * 1.5;
        let dropped = 0;
        for (let i = 0; i < introN; i++) if (introDts[i] > dropAt) dropped += 1;
        return {
          avgFps: sum > 0 ? Math.round((introN * 1000 / sum) * 10) / 10 : 0,
          worstFrameMs: Math.round(worst * 10) / 10,
          framesOver20: over20,
          framesOver33: over33,
          dropped,
          frames: introN > 0 ? introN + 1 : 0,
          totalMs: introMarks.introStart ? Math.round(performance.now() - introMarks.introStart) : 0,
          firstPaint: Math.round(introMarks.firstPaint),
          introStart: Math.round(introMarks.introStart),
          introEnd: Math.round(introMarks.introEnd),
          appInteractive: Math.round(introMarks.appInteractive),
        };
      }
      function closeIntro() {
        if (introClosed) return;
        introClosed = true;
        introPlaying = false;
        if (introRaf) cancelAnimationFrame(introRaf);
        introMarks.introEnd = performance.now();
        introMarks.appInteractive = introMarks.introEnd;
        const stats = introSummary();
        window.__redampIntroStats = stats;
        if (bootIntro.isConnected) bootIntro.remove();
        const kick = () => postRustIpc({ cmd: 'intro_done' });
        scheduleModeBuild();
        if (typeof requestIdleCallback === 'function') requestIdleCallback(kick, { timeout: 800 });
        else setTimeout(kick, 48);
      }
      function playIntro() {
        if (introPlaying || introClosed) return;
        introPlaying = true;
        introMarks.introStart = performance.now();
        introRaf = requestAnimationFrame(introTick);
        const laser = bootIntro.querySelector('.boot-laser');
        const rings = bootIntro.querySelectorAll('.boot-ring');
        const eq = bootIntro.querySelector('.boot-eq');
        const bars = bootIntro.querySelectorAll('.boot-eq-bar');
        const crest = bootIntro.querySelector('.boot-crest-wrap');
        const glow = bootIntro.querySelector('.boot-crest-glow');
        const sheen = bootIntro.querySelector('.boot-sheen');
        const title = bootIntro.querySelector('.boot-title');
        const sub = bootIntro.querySelector('.boot-sub');
        const ease = 'cubic-bezier(0.16, 1, 0.3, 1)';
        if (laser) introAnims.push(laser.animate([
          { opacity: 0, transform: 'translate(-50%, -50%) scaleX(0)' },
          { opacity: 1, transform: 'translate(-50%, -50%) scaleX(1)', offset: 0.22 },
          { opacity: 0, transform: 'translate(-50%, -50%) scaleX(1.15)' },
        ], { duration: 1350, easing: ease, fill: 'forwards' }));
        rings.forEach((ring, i) => {
          introAnims.push(ring.animate([
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.32)' },
            { opacity: 0.9, transform: 'translate(-50%, -50%) scale(1.1)', offset: 0.25 },
            { opacity: 0, transform: 'translate(-50%, -50%) scale(2.05)' },
          ], { duration: 1250, delay: 140 + i * 180, easing: ease, fill: 'forwards' }));
        });
        if (eq) introAnims.push(eq.animate([
          { opacity: 0 }, { opacity: 0.85, offset: 0.28 }, { opacity: 0.35 },
        ], { duration: 1400, delay: 160, easing: 'ease', fill: 'forwards' }));
        bars.forEach((bar, i) => {
          introAnims.push(bar.animate([
            { transform: 'scaleY(0.28)' },
            { transform: 'scaleY(1)' },
          ], { duration: 720, delay: i * 45, easing: 'cubic-bezier(0.36, 0, 0.24, 1)', direction: 'alternate', iterations: 3, fill: 'forwards' }));
        });
        if (crest) introAnims.push(crest.animate([
          { transform: 'scale(1)' },
          { transform: 'scale(1.04)', offset: 0.5 },
          { transform: 'scale(1)' },
        ], { duration: 1500, easing: ease, fill: 'forwards' }));
        if (glow) introAnims.push(glow.animate([
          { opacity: 0.72, transform: 'scale(0.92)' },
          { opacity: 1, transform: 'scale(1.12)' },
        ], { duration: 1500, easing: 'ease-in-out', direction: 'alternate', iterations: 2, fill: 'forwards' }));
        if (sheen) introAnims.push(sheen.animate([
          { opacity: 0, transform: 'translateX(-40%)' },
          { opacity: 1, transform: 'translateX(0%)', offset: 0.2 },
          { opacity: 0, transform: 'translateX(80%)' },
        ], { duration: 900, delay: 420, easing: ease, fill: 'forwards' }));
        if (title) introAnims.push(title.animate([
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ], { duration: 720, delay: 380, easing: ease, fill: 'forwards' }));
        if (sub) introAnims.push(sub.animate([
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ], { duration: 550, delay: 620, easing: 'ease', fill: 'forwards' }));
        const fadeOut = bootIntro.animate([
          { opacity: 1, transform: 'scale(1)' },
          { opacity: 0, transform: 'scale(1.04)' },
        ], { duration: 420, delay: 1180, easing: ease, fill: 'forwards' });
        introAnims.push(fadeOut);
        fadeOut.finished.then(closeIntro).catch(closeIntro);
      }
      function tryPlay() {
        if (introPlaying || introClosed) return;
        playIntro();
      }
      bootIntro.addEventListener('pointerdown', () => {
        if (introClosed) return;
        introAnims.forEach((a) => { try { a.cancel(); } catch (_) {} });
        const fade = bootIntro.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' });
        fade.finished.then(closeIntro).catch(closeIntro);
        setTimeout(closeIntro, 240);
      });
      let wordmarkReady = false;
      const prevBrand = window.__redampSetBrandUris;
      window.__redampSetBrandUris = function (logo, word) {
        if (prevBrand) prevBrand(logo, word);
        if (!crestImg || wordmarkReady) return;
        if (typeof word === 'string' && word.indexOf('data:image/') === 0) {
          const go = () => { wordmarkReady = true; };
          if (crestImg.decode) crestImg.decode().then(go).catch(go);
          else go();
        }
      };
      armBootIntro = () => {
        let posted = false;
        const fire = () => {
          if (posted) return;
          posted = true;
          requestAnimationFrame(() => {
            postRustIpc({ cmd: 'intro_frame_ready' });
            requestAnimationFrame(() => { tryPlay(); });
          });
        };
        if (crestImg && typeof crestImg.decode === 'function') crestImg.decode().then(fire).catch(fire);
        else fire();
        setTimeout(fire, 400);
      };
    }

    shadow.addEventListener('pointerdown', (e) => {
      if (ctxMenu.classList.contains('open') && !e.target.closest?.('.ctx-menu')) closeCtxMenu();
      if (searchDropdown.classList.contains('open') && !e.target.closest?.('.search-form')) closeSearchDropdown();
    });
    stage.addEventListener('scroll', closeCtxMenu, { passive: true });

    // Blur Shadow DOM buttons & range sliders on interaction so Spacebar always controls Play/Pause cleanly
    shadow.addEventListener('click', (e) => {
      const btn = e.target?.closest?.('button');
      if (btn) btn.blur();
    });
    shadow.addEventListener('pointerup', (e) => {
      const el = e.target;
      if (el && el.tagName === 'INPUT' && el.type === 'range') el.blur();
    });

    // ── Volume & DSP Controls ──
    function renderVolumeUI() {
      const eff = dsp.state.muted ? 0 : dsp.state.volume;
      volSlider.value = String(eff);
      setSliderFill(volSlider, eff, eff <= 0.001);
      volPct.textContent = `${Math.round(eff * 100)}%`;
      volIcon.style.opacity = eff <= 0.001 ? '0.40' : '1';
      miniVolSlider.value = String(eff);
      setSliderFill(miniVolSlider, eff, eff <= 0.001);
      miniVolPct.textContent = `${Math.round(eff * 100)}%`;
      miniVolIcon.style.opacity = eff <= 0.001 ? '0.40' : '1';
    }

    function setVolume(v) {
      const clamped = Math.max(0, Math.min(1, v));
      dsp.state.volume = clamped;
      dsp.state.muted = clamped <= 0.001;
      dsp.applyAudioParams();
      renderVolumeUI();
      dsp.saveState();
    }

    function toggleMute() {
      dsp.state.muted = !dsp.state.muted;
      if (!dsp.state.muted && dsp.state.volume < 0.05) dsp.state.volume = 0.70;
      dsp.applyAudioParams();
      renderVolumeUI();
      dsp.saveState();
    }

    function renderDspUI() {
      const adRaw = Boolean(dsp.state.adBypass);
      const effBypass = !dsp.state.powerEnabled || dsp.state.bypass || adRaw;
      dock.classList.toggle('bypassed', effBypass);
      miniDeck.classList.toggle('bypassed', effBypass);
      miniDspBtn.classList.toggle('active', !effBypass);
      miniDspLabel.textContent = adRaw ? 'AD' : (!dsp.state.powerEnabled ? 'OFF' : (dsp.state.bypass ? 'RAW' : 'DSP'));
      dspPopover.classList.toggle('open', uiState.dspOpen);
      dspPopover.classList.toggle('bypassed', effBypass);
      dspBtn.classList.toggle('open', uiState.dspOpen);

      powerPill.classList.toggle('off', effBypass);
      powerLabel.textContent = adRaw ? 'AD RAW' : (!dsp.state.powerEnabled ? 'DSP OFF' : (dsp.state.bypass ? 'RAW A/B' : 'DSP ON'));
      dspBadge.textContent = adRaw ? 'AD' : (!dsp.state.powerEnabled ? 'OFF' : (dsp.state.bypass ? 'RAW' : (dsp.state.aiEnabled ? 'ENH' : 'DSP')));

      Object.entries(presetButtons).forEach(([k, btn]) => btn.classList.toggle('active', dsp.state.preset === k));
      aiToggle.classList.toggle('on', dsp.state.aiEnabled);
      lowBtn.classList.toggle('active', dsp.state.aiIntensity === 'low');
      highBtn.classList.toggle('active', dsp.state.aiIntensity === 'high');
      lowBtn.disabled = !dsp.state.aiEnabled;
      highBtn.disabled = !dsp.state.aiEnabled;

      bassSlider.value = String(dsp.state.subBass);
      widthSlider.value = String(dsp.state.spatialWidth);
      reverbSlider.value = String(dsp.state.reverb);
      balSlider.value = String(dsp.state.balance);
      setSliderFill(bassSlider, dsp.state.subBass, effBypass);
      setSliderFill(widthSlider, dsp.state.spatialWidth, effBypass);
      setSliderFill(reverbSlider, dsp.state.reverb, effBypass);
      setSliderFill(balSlider, (dsp.state.balance + 1) * 0.5, effBypass);

      bassVal.textContent = `+${(dsp.state.subBass * 5.8).toFixed(1)} dB`;
      widthVal.textContent = `${Math.round(dsp.state.spatialWidth * 100)}%`;
      reverbVal.textContent = `${Math.round(dsp.state.reverb * 100)}%`;
      const bPct = Math.round(Math.abs(dsp.state.balance) * 100);
      balVal.textContent = bPct < 2 ? 'Center' : (dsp.state.balance < 0 ? `L ${bPct}%` : `R ${bPct}%`);

      Object.entries(xoverBtns).forEach(([hz, el]) => el.classList.toggle('active', Number(hz) === dsp.state.bassFreq));

      for (let i = 0; i < eqSliders.length; i++) {
        const g = dsp.state.eq[i] || 0;
        eqSliders[i].value = String(g);
        eqDbLabels[i].textContent = g > 0 ? `+${g.toFixed(g % 1 ? 1 : 0)}` : g.toFixed(g % 1 ? 1 : 0);
        eqCols[i].classList.toggle('boosted', Math.abs(g) >= 0.5);
      }

      abBtn.classList.toggle('holding', dsp.state.bypass);
      abBtn.textContent = dsp.state.bypass ? 'RAW AUDIO (A/B BYPASSED)' : 'HOLD TO COMPARE (A/B · ALT+B)';
    }

    const togglePower = () => {
      dsp.state.powerEnabled = !dsp.state.powerEnabled;
      dsp.applyAudioParams();
      dsp.saveState();
      renderDspUI();
      wakeVisualizer();
    };
    powerPill.addEventListener('click', togglePower);
    dspBtn.addEventListener('click', () => {
      uiState.dspOpen = !uiState.dspOpen;
      if (uiState.dspOpen) refreshAudioOutputs();
      renderDspUI();
      wakeVisualizer();
    });

    aiToggle.addEventListener('click', () => { dsp.state.preset = 'custom'; dsp.state.aiEnabled = !dsp.state.aiEnabled; dsp.applyAudioParams(); dsp.saveState(); renderDspUI(); });
    lowBtn.addEventListener('click', () => { dsp.state.preset = 'custom'; dsp.state.aiIntensity = 'low'; dsp.applyAudioParams(); dsp.saveState(); renderDspUI(); });
    highBtn.addEventListener('click', () => { dsp.state.preset = 'custom'; dsp.state.aiIntensity = 'high'; dsp.applyAudioParams(); dsp.saveState(); renderDspUI(); });
    bassSlider.addEventListener('input', (e) => { dsp.state.preset = 'custom'; dsp.state.subBass = parseFloat(e.target.value); dsp.applyAudioParams(); dsp.saveState(); renderDspUI(); });
    widthSlider.addEventListener('input', (e) => { dsp.state.preset = 'custom'; dsp.state.spatialWidth = parseFloat(e.target.value); dsp.applyAudioParams(); dsp.saveState(); renderDspUI(); });
    reverbSlider.addEventListener('input', (e) => { dsp.state.preset = 'custom'; dsp.state.reverb = parseFloat(e.target.value); dsp.applyAudioParams(); dsp.saveState(); renderDspUI(); });
    balSlider.addEventListener('input', (e) => { dsp.state.preset = 'custom'; dsp.state.balance = parseFloat(e.target.value); dsp.applyAudioParams(); dsp.saveState(); renderDspUI(); });

    volSlider.addEventListener('input', (e) => {
      const v = Math.max(0, Math.min(1, parseFloat(e.target.value)));
      dsp.state.volume = v;
      dsp.state.muted = v <= 0.001;
      dsp.applyAudioParams();
      renderVolumeUI();
    });
    volSlider.addEventListener('change', dsp.saveState);

    const setBypass = (val) => {
      if (dsp.state.bypass === val) return;
      dsp.state.bypass = val;
      dsp.applyAudioParams();
      renderDspUI();
      wakeVisualizer();
    };
    abBtn.addEventListener('pointerdown', () => setBypass(true));
    abBtn.addEventListener('pointerup', () => setBypass(false));
    abBtn.addEventListener('pointerleave', () => setBypass(false));
    abBtn.addEventListener('pointercancel', () => setBypass(false));

    // Seek bar
    function seekToClientX(clientX) {
      const rect = seekWrap.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      seekFill.style.width = `${(frac * 100).toFixed(2)}%`;
      const v = dsp.getActiveVideo();
      if (v && Number.isFinite(v.duration) && v.duration > 0) v.currentTime = frac * v.duration;
    }
    seekWrap.addEventListener('pointerdown', (e) => {
      uiState.isSeeking = true;
      seekWrap.classList.add('dragging');
      seekWrap.setPointerCapture(e.pointerId);
      seekToClientX(e.clientX);
    });
    seekWrap.addEventListener('pointermove', (e) => { if (uiState.isSeeking) seekToClientX(e.clientX); });
    const endSeek = () => {
      uiState.isSeeking = false;
      seekWrap.classList.remove('dragging');
      const v = dsp.getActiveVideo();
      if (v && Number.isFinite(v.duration) && v.duration > 0) pushSmtcTimeline(v.currentTime, v.duration, true);
    };
    seekWrap.addEventListener('pointerup', endSeek);
    seekWrap.addEventListener('pointercancel', endSeek);

    // ── Item Click Actions (Play Song or Open Album/Playlist/Artist) ──
    function handlePlayItem(item) {
      dsp.resumeAudio();
      api.playItem(item);
      if (item.videoId) {
        uiState.currentVideoId = item.videoId;
        highlightPlayingRows();
      }
    }

    function handleOpenItem(item) {
      if (!item) return;
      if (item.kind === 'mood' && item.browseId) {
        navigateTo({ type: 'detail', browseId: item.browseId, params: item.browseParams || '', title: item.title });
      } else if (item.kind === 'song' || (item.videoId && !item.browseId)) {
        handlePlayItem(item);
      } else if (item.browseId) {
        navigateTo({ type: 'detail', browseId: item.browseId, params: item.browseParams || '', title: item.title });
      } else if (item.playlistId) {
        handlePlayItem(item);
      }
    }

    function highlightPlayingRows() {
      const vid = uiState.currentVideoId;
      stage.querySelectorAll('.track-row[data-vid]').forEach((row) => {
        row.classList.toggle('playing', Boolean(vid && row.getAttribute('data-vid') === vid));
      });
    }

    // ── Reusable View Component Builders ──
    function makeTrackRow(item, idx = null) {
      const isPlaying = Boolean(uiState.currentVideoId && item.videoId === uiState.currentVideoId);
      const img = h('img', { src: item.thumbnail || LOGO_URI, alt: '', loading: 'lazy', draggable: 'false' });
      img.addEventListener('error', () => { if (img.src !== LOGO_URI) img.src = LOGO_URI; });

      const children = [];
      if (idx !== null) children.push(h('span', { className: 'track-idx', text: String(idx + 1) }));
      children.push(
        h('div', { className: 'row-art' + (item.isRound ? ' round' : '') }, [
          img,
          h('div', { className: 'row-play-badge' }, [
            h('span', { className: 'row-play-orb' }, [
              svgEl('svg', { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'currentColor' }, [
                svgEl('path', { d: 'M7 5.2a1.4 1.4 0 0 1 2.13-1.2l11.2 6.8a1.4 1.4 0 0 1 0 2.4l-11.2 6.8A1.4 1.4 0 0 1 7 18.8V5.2z' }),
              ]),
            ]),
          ]),
        ]),
        h('div', { className: 'row-meta' }, [
          h('div', { className: 'row-title', text: item.title }),
          h('div', { className: 'row-sub', text: item.subtitle || (item.kind === 'artist' ? 'Artist' : '') }),
        ]),
      );
      if (item.duration) children.push(h('span', { className: 'row-dur', text: item.duration }));
      if (item.videoId || item.artistBrowseId || item.albumBrowseId || item.browseId) {
        children.push(h('button', {
          className: 'row-more-btn', type: 'button', title: 'Track options',
          onClick: (e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            openTrackMenu(item, r.right - 190, r.bottom + 4);
          },
        }, [makeIcon(14, [
          svgEl('circle', { cx: 5, cy: 12, r: 1.5, fill: 'currentColor' }),
          svgEl('circle', { cx: 12, cy: 12, r: 1.5, fill: 'currentColor' }),
          svgEl('circle', { cx: 19, cy: 12, r: 1.5, fill: 'currentColor' }),
        ], 'none', 'currentColor', 0)]));
      }

      return h('div', {
        className: 'track-row' + (isPlaying ? ' playing' : ''),
        'data-vid': item.videoId || '',
        onClick: () => handleOpenItem(item),
        onContextmenu: (e) => {
          e.preventDefault();
          e.stopPropagation();
          openTrackMenu(item, e.clientX, e.clientY);
        },
      }, children);
    }

    function makeCard(item) {
      const img = h('img', { src: item.thumbnail || LOGO_URI, alt: '', loading: 'lazy', draggable: 'false' });
      img.addEventListener('error', () => { if (img.src !== LOGO_URI) img.src = LOGO_URI; });

      const fab = h('button', {
        className: 'card-fab', type: 'button', title: 'Play',
        onClick: (e) => {
          e.stopPropagation();
          if (item.videoId || item.playlistId) handlePlayItem(item);
          else handleOpenItem(item);
        },
      }, [svgEl('svg', { width: 14, height: 14, viewBox: '0 0 24 24', fill: 'currentColor', class: 'play-tri' }, [
        svgEl('path', { d: 'M7 5.2a1.4 1.4 0 0 1 2.13-1.2l11.2 6.8a1.4 1.4 0 0 1 0 2.4l-11.2 6.8A1.4 1.4 0 0 1 7 18.8V5.2z' }),
      ])]);

      return h('div', {
        className: 'card-item' + (item.isWide ? ' wide' : ''),
        onClick: () => handleOpenItem(item),
        onContextmenu: (e) => {
          e.preventDefault();
          e.stopPropagation();
          openTrackMenu(item, e.clientX, e.clientY);
        },
      }, [
        h('div', { className: 'card-art-wrap' + (item.isRound ? ' round' : '') }, [img, fab]),
        h('div', { className: 'card-title', text: item.title }),
        item.subtitle ? h('div', { className: 'card-sub', text: item.subtitle }) : null,
      ]);
    }

    function renderShelves(shelves, container, numberedLists = false, startIndex = 0) {
      let runningIdx = startIndex;
      for (const shelf of shelves) {
        if (!shelf.items || shelf.items.length === 0) continue;
        const sec = h('section', { className: 'shelf' });

        if (shelf.layout === 'moods') {
          sec.appendChild(h('div', { className: 'shelf-head' }, [
            h('div', {}, [h('div', { className: 'shelf-title', text: shelf.title })]),
          ]));
          const grid = h('div', { className: 'moods-grid' }, shelf.items.map((m) =>
            h('button', {
              className: 'mood-tile', type: 'button',
              onClick: () => handleOpenItem(m),
            }, [
              h('span', { className: 'mood-stripe', style: `background:${m.color || '#FF1744'};` }),
              h('span', { text: m.title }),
            ])
          ));
          sec.appendChild(grid);
        } else if (shelf.layout === 'quickpicks') {
          sec.appendChild(h('div', { className: 'shelf-head' }, [
            h('div', {}, [
              shelf.strapline ? h('div', { className: 'shelf-sub', text: shelf.strapline }) : null,
              h('div', { className: 'shelf-title', text: shelf.title }),
            ]),
          ]));
          sec.appendChild(h('div', { className: 'qp-grid' }, shelf.items.slice(0, 16).map((it) => makeTrackRow(it))));
        } else if (shelf.layout === 'list') {
          if (startIndex === 0) {
            sec.appendChild(h('div', { className: 'shelf-head' }, [
              h('div', {}, [h('div', { className: 'shelf-title', text: shelf.title })]),
            ]));
          }
          const listWrap = h('div', { style: 'display:flex;flex-direction:column;gap:4px;' },
            shelf.items.map((it) => {
              const row = makeTrackRow(it, numberedLists ? runningIdx : null);
              runningIdx++;
              return row;
            })
          );
          sec.appendChild(listWrap);
        } else if (shelf.layout === 'grid') {
          sec.appendChild(h('div', { className: 'shelf-head' }, [
            h('div', {}, [h('div', { className: 'shelf-title', text: shelf.title })]),
          ]));
          sec.appendChild(h('div', { className: 'cards-grid' }, shelf.items.map((it) => makeCard(it))));
        } else {
          // Horizontal carousel with smooth scroll buttons
          const scroller = h('div', { className: 'cards-scroller' }, shelf.items.map((it) => makeCard(it)));
          sec.appendChild(h('div', { className: 'shelf-head' }, [
            h('div', {}, [
              shelf.strapline ? h('div', { className: 'shelf-sub', text: shelf.strapline }) : null,
              h('div', { className: 'shelf-title', text: shelf.title }),
            ]),
            h('div', { className: 'shelf-arrows' }, [
              h('button', {
                className: 'shelf-arrow', type: 'button', title: 'Scroll Left',
                onClick: () => scroller.scrollBy({ left: -540, behavior: 'smooth' }),
              }, [makeIcon(14, [svgEl('polyline', { points: '15 18 9 12 15 6' })], 'currentColor', 'none', 2.2)]),
              h('button', {
                className: 'shelf-arrow', type: 'button', title: 'Scroll Right',
                onClick: () => scroller.scrollBy({ left: 540, behavior: 'smooth' }),
              }, [makeIcon(14, [svgEl('polyline', { points: '9 18 15 12 9 6' })], 'currentColor', 'none', 2.2)]),
            ]),
          ]));
          sec.appendChild(scroller);
        }
        container.appendChild(sec);
      }
      return runningIdx;
    }

    function appendLoadMore(endpoint, continuation, fallbackPid, numberedLists, nextIndex, renderToken) {
      if (!continuation) return;
      const wrap = h('div', { style: 'display:flex;justify-content:center;padding:8px 0 18px;' });
      const btn = h('button', {
        className: 'ghost-btn', type: 'button', text: 'Load More Tracks',
        onClick: async () => {
          btn.disabled = true;
          btn.textContent = 'Loading...';
          try {
            const more = await api.fetchContinuation(endpoint, continuation, fallbackPid);
            if (renderToken !== uiState.renderToken) return;
            wrap.remove();
            if (more.shelves && more.shelves.length) {
              const afterIdx = renderShelves(more.shelves, stage, numberedLists, nextIndex);
              if (more.continuation) {
                appendLoadMore(endpoint, more.continuation, fallbackPid, numberedLists, afterIdx, renderToken);
              }
            }
          } catch (_) {
            if (renderToken !== uiState.renderToken) return;
            btn.disabled = false;
            btn.textContent = 'Retry Load More';
          }
        },
      });
      wrap.appendChild(btn);
      stage.appendChild(wrap);
    }

    function renderSkeleton(title, eyebrow) {
      clearEl(stage);
      resetStageRefs();
      stage.appendChild(h('div', { className: 'page-head' }, [
        h('div', {}, [
          h('div', { className: 'page-eyebrow', text: eyebrow }),
          h('div', { className: 'page-title', text: title }),
        ]),
      ]));
      stage.appendChild(h('div', { className: 'qp-grid', style: 'margin-bottom:28px;' }, Array.from({ length: 6 }, () => h('div', { className: 'skel-row' }))));
      stage.appendChild(h('div', { className: 'cards-scroller' }, Array.from({ length: 6 }, () => h('div', { className: 'skel-card' }))));
    }

    function renderSignInCard(heading, message) {
      clearEl(stage);
      resetStageRefs();
      stage.appendChild(h('div', { className: 'empty-card' }, [
        h('img', { src: LOGO_URI, alt: 'RedAmp', className: 'empty-logo', draggable: 'false' }),
        h('div', { className: 'empty-title', text: heading }),
        h('div', { className: 'empty-sub', text: message }),
        h('div', { className: 'empty-actions' }, [
          h('button', {
            className: 'primary-btn', type: 'button', text: 'Switch to YouTube to sign in',
            title: 'Opens the real YouTube Music page, where you sign in or out with YouTube\'s own controls.',
            onClick: openYouTubeToSignIn,
          }),
          h('button', { className: 'ghost-btn', type: 'button', text: 'Continue as guest', onClick: continueAsGuest }),
        ]),
      ]));
    }

    function renderErrorCard(errMsg, onRetry) {
      clearEl(stage);
      resetStageRefs();
      stage.appendChild(h('div', { className: 'empty-card' }, [
        h('img', { src: LOGO_URI, alt: 'RedAmp', className: 'empty-logo', draggable: 'false' }),
        h('div', { className: 'empty-title', text: 'Could not load feed' }),
        h('div', { className: 'empty-sub', text: errMsg || 'Check your connection or refresh RedAmp.' }),
        h('button', { className: 'primary-btn', type: 'button', text: 'Retry', onClick: onRetry }),
      ]));
    }

    // ── View Renderers ──
    async function renderBrowseView(view, forceRefresh = false) {
      const token = ++uiState.renderToken;
      const isPrivate = view.type === 'library' || view.type === 'liked';
      if (isPrivate && !api.isSignedIn()) {
        renderSignInCard(
          view.type === 'liked' ? 'Your Liked Songs' : 'Your Music Library',
          'Switch to YouTube to sign in and see your library. Search, playback, the queue, the visualizer, and sound shaping work without an account.'
        );
        return;
      }

      const greeting = () => {
        const hr = new Date().getHours();
        return hr < 12 ? 'Good Morning' : hr < 18 ? 'Good Afternoon' : 'Good Evening';
      };

      const heading = view.type === 'home' ? greeting() : view.title;
      const eyebrow = view.type === 'home' ? 'REDAMP' : view.type.toUpperCase();
      renderSkeleton(heading, eyebrow);

      try {
        const data = await api.fetchBrowse(view.browseId, view.params || '', forceRefresh);
        if (token !== uiState.renderToken) return;
        clearEl(stage);
        resetStageRefs();
        stage.scrollTop = 0;

        if (view.type === 'detail' && data.header) {
          const hd = data.header;
          const coverImg = h('img', { src: hd.thumbnail || LOGO_URI, alt: '', draggable: 'false' });
          coverImg.addEventListener('error', () => { if (coverImg.src !== LOGO_URI) coverImg.src = LOGO_URI; });

          const firstPlayable = data.shelves.flatMap((s) => s.items || []).find((i) => i.videoId || i.playlistId);
          const playAllAction = () => {
            if (hd.playlistId || hd.videoId) handlePlayItem({ videoId: hd.videoId, playlistId: hd.playlistId });
            else if (firstPlayable) handlePlayItem(firstPlayable);
          };

          stage.appendChild(h('div', { className: 'detail-hero' }, [
            h('div', { className: 'detail-cover' }, [coverImg]),
            h('div', { className: 'detail-info' }, [
              h('div', { className: 'page-eyebrow', text: 'COLLECTION' }),
              h('div', { className: 'detail-title', text: hd.title || view.title }),
              hd.subtitle ? h('div', { className: 'detail-sub', text: hd.subtitle }) : null,
              hd.description ? h('div', { className: 'detail-desc', text: hd.description }) : null,
              h('div', { className: 'detail-actions' }, [
                h('button', { className: 'primary-btn', type: 'button', onClick: playAllAction }, [
                  svgEl('svg', { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'currentColor' }, [
                    svgEl('path', { d: 'M7 5.2a1.4 1.4 0 0 1 2.13-1.2l11.2 6.8a1.4 1.4 0 0 1 0 2.4l-11.2 6.8A1.4 1.4 0 0 1 7 18.8V5.2z' }),
                  ]),
                  h('span', { text: 'Play All' }),
                ]),
                uiState.histIdx > 0 ? h('button', { className: 'ghost-btn', type: 'button', text: '← Back', onClick: goBack }) : null,
              ]),
            ]),
          ]));
        } else {
          stage.appendChild(h('div', { className: 'page-head' }, [
            h('div', {}, [
              h('div', { className: 'page-eyebrow', text: eyebrow }),
              h('div', { className: 'page-title', text: heading }),
            ]),
            h('div', { className: 'head-actions' }, [
              view.type === 'liked' ? h('button', {
                className: 'primary-btn', type: 'button', text: 'Play Liked',
                onClick: () => {
                  const first = data.shelves.flatMap((s) => s.items || []).find((i) => i.videoId);
                  handlePlayItem(first ? { videoId: first.videoId, playlistId: 'LM' } : { playlistId: 'LM' });
                },
              }) : null,
              h('button', {
                className: 'ghost-btn', type: 'button', text: 'Refresh',
                onClick: () => renderBrowseView(view, true),
              }),
            ]),
          ]));
        }

        if (data.chips && data.chips.length > 0 && view.type !== 'detail') {
          const chipsRow = h('div', { className: 'chips-row' }, [
            view.params ? h('button', {
              className: 'chip', type: 'button', text: 'All',
              onClick: () => navigateTo({ ...view, params: '' }),
            }) : null,
            ...data.chips.map((c) => h('button', {
              className: 'chip' + (c.selected || (view.params && view.params === c.params) ? ' active' : ''),
              type: 'button', text: c.label,
              onClick: () => navigateTo({
                ...view,
                browseId: c.browseId || view.browseId,
                params: c.selected ? '' : (c.params || ''),
              }),
            })),
          ]);
          stage.appendChild(chipsRow);
        }

        if (!data.shelves || data.shelves.length === 0) {
          stage.appendChild(h('div', { className: 'empty-card' }, [
            h('div', { className: 'empty-title', text: 'Nothing here yet' }),
            h('div', { className: 'empty-sub', text: 'Try searching for a song or artist in the bar above.' }),
          ]));
          return;
        }

        const numbered = view.type === 'detail' || view.type === 'liked';
        const nextIdx = renderShelves(data.shelves, stage, numbered, 0);
        if (data.continuation) {
          appendLoadMore('browse', data.continuation, data.playlistId || '', numbered, nextIdx, token);
        }
      } catch (err) {
        if (token !== uiState.renderToken) return;
        renderErrorCard(err?.message, () => renderBrowseView(view, true));
      }
    }

    async function renderSearchView(view) {
      const token = ++uiState.renderToken;
      renderSkeleton(`"${view.query}"`, 'SEARCH RESULTS');

      try {
        const data = await api.fetchSearch(view.query, view.params || '');
        if (token !== uiState.renderToken) return;
        clearEl(stage);
        resetStageRefs();
        stage.scrollTop = 0;

        stage.appendChild(h('div', { className: 'page-head' }, [
          h('div', {}, [
            h('div', { className: 'page-eyebrow', text: 'SEARCH RESULTS' }),
            h('div', { className: 'page-title', text: view.query }),
          ]),
        ]));

        if (data.chips && data.chips.length > 0) {
          stage.appendChild(h('div', { className: 'chips-row' }, [
            h('button', {
              className: 'chip' + (!view.params ? ' active' : ''),
              type: 'button', text: 'All',
              onClick: () => navigateTo({ type: 'search', query: view.query, params: '', title: view.query }),
            }),
            ...data.chips.map((c) => h('button', {
              className: 'chip' + (c.selected || (view.params && view.params === c.params) ? ' active' : ''),
              type: 'button', text: c.label,
              onClick: () => navigateTo({ type: 'search', query: view.query, params: c.params || '', title: view.query }),
            })),
          ]));
        }

        if (data.heroCard) {
          const hr = data.heroCard;
          const img = h('img', { src: hr.thumbnail || LOGO_URI, alt: '', draggable: 'false' });
          img.addEventListener('error', () => { if (img.src !== LOGO_URI) img.src = LOGO_URI; });
          stage.appendChild(h('div', { className: 'hero-card', onClick: () => handleOpenItem(hr) }, [
            h('div', { className: 'hero-art' + (hr.isRound ? ' round' : '') }, [img]),
            h('div', { className: 'hero-meta' }, [
              h('div', { className: 'hero-kicker', text: 'TOP RESULT' }),
              h('div', { className: 'hero-title', text: hr.title }),
              hr.subtitle ? h('div', { className: 'hero-sub', text: hr.subtitle }) : null,
            ]),
            h('button', {
              className: 'primary-btn', type: 'button', text: 'Play',
              onClick: (e) => {
                e.stopPropagation();
                if (hr.videoId || hr.playlistId) handlePlayItem(hr);
                else handleOpenItem(hr);
              },
            }),
          ]));
        }

        const nextIdx = renderShelves(data.shelves || [], stage, false, 0);
        if (data.continuation) {
          appendLoadMore('search', data.continuation, '', false, nextIdx, token);
        }
      } catch (err) {
        if (token !== uiState.renderToken) return;
        renderErrorCard(err?.message, () => renderSearchView(view));
      }
    }

    async function renderNowPlayingView() {
      const token = ++uiState.renderToken;
      clearEl(stage);
      resetStageRefs();
      stage.scrollTop = 0;

      const np = api.readNowPlaying();
      const bigArt = h('img', { src: np.art || LOGO_URI, alt: '', draggable: 'false' });
      bigArt.addEventListener('error', () => { if (bigArt.src !== LOGO_URI) bigArt.src = LOGO_URI; });
      const bigTitle = h('div', { className: 'np-title', text: np.title });
      const bigArtist = h('div', { className: 'np-artist', text: np.artist });
      npArtEl = bigArt;
      npTitleEl = bigTitle;
      npArtistEl = bigArtist;
      npVizCanvas = h('canvas', { className: 'np-viz-canvas' });

      const panel = h('div', { className: 'np-panel' });
      const queueTabBtn = h('button', {
        className: 'np-tab' + (uiState.npTab === 'queue' ? ' active' : ''),
        type: 'button', text: 'Up Next Queue',
      });
      const lyricsTabBtn = h('button', {
        className: 'np-tab' + (uiState.npTab === 'lyrics' ? ' active' : ''),
        type: 'button', text: 'Lyrics',
      });

      // Zero-flicker tab switcher: swaps only right-hand panel contents without rebuilding cover or canvas!
      async function renderNpTabPanel() {
        queueTabBtn.classList.toggle('active', uiState.npTab === 'queue');
        lyricsTabBtn.classList.toggle('active', uiState.npTab === 'lyrics');
        clearEl(panel);
        if (uiState.npTab === 'queue') {
          if (!uiState.queueData.length) {
            panel.appendChild(h('div', { className: 'empty-sub', style: 'padding:20px;', text: 'Queue will populate as tracks play.' }));
          } else {
            uiState.queueData.forEach((it, idx) => panel.appendChild(makeTrackRow(it, idx)));
          }
          return;
        }
        if (!uiState.lyricsBrowseId) {
          panel.appendChild(h('div', { className: 'empty-sub', style: 'padding:20px;', text: 'Lyrics are not available for this track.' }));
          return;
        }
        if (uiState.lyricsCacheVid !== np.videoId) {
          panel.appendChild(h('div', { className: 'skel-row' }));
          panel.appendChild(h('div', { className: 'skel-row' }));
          try {
            uiState.lyricsResult = await api.fetchLyrics(uiState.lyricsBrowseId);
            uiState.lyricsCacheVid = np.videoId;
          } catch (_) {
            uiState.lyricsResult = { text: '', source: '' };
          }
          if (token !== uiState.renderToken || uiState.npTab !== 'lyrics') return;
          clearEl(panel);
        }
        const lr = uiState.lyricsResult;
        if (!lr?.text) {
          panel.appendChild(h('div', { className: 'empty-sub', style: 'padding:20px;', text: 'Lyrics are not available for this track.' }));
        } else {
          panel.appendChild(h('div', { className: 'lyrics-body', text: lr.text }));
          if (lr.source) panel.appendChild(h('div', { className: 'lyrics-source', text: lr.source }));
        }
      }

      queueTabBtn.addEventListener('click', () => { if (uiState.npTab !== 'queue') { uiState.npTab = 'queue'; renderNpTabPanel(); } });
      lyricsTabBtn.addEventListener('click', () => { if (uiState.npTab !== 'lyrics') { uiState.npTab = 'lyrics'; renderNpTabPanel(); } });

      const layout = h('div', { className: 'np-layout' }, [
        h('div', { className: 'np-left' }, [
          h('div', { className: 'page-eyebrow', text: 'NOW PLAYING · STUDIO DSP' }),
          h('div', { className: 'np-cover-wrap' }, [bigArt]),
          h('div', { style: 'width:100%;min-width:0;' }, [bigTitle, bigArtist]),
          h('div', { className: 'np-viz-box' }, [npVizCanvas]),
        ]),
        h('div', { className: 'np-right' }, [
          h('div', { className: 'np-tabs' }, [queueTabBtn, lyricsTabBtn]),
          panel,
        ]),
      ]);
      stage.appendChild(layout);
      wakeVisualizer();

      if (!np.videoId) {
        panel.appendChild(h('div', { className: 'empty-card', style: 'margin:40px auto;' }, [
          h('div', { className: 'empty-title', text: 'No track playing' }),
          h('div', { className: 'empty-sub', text: 'Pick any song from Home, Explore, or Search to launch the live queue and lyrics.' }),
        ]));
        return;
      }

      panel.appendChild(h('div', { className: 'skel-row' }));
      panel.appendChild(h('div', { className: 'skel-row' }));
      panel.appendChild(h('div', { className: 'skel-row' }));

      try {
        const { queue, lyricsBrowseId } = await api.fetchQueueAndLyricsTab(np.videoId, np.playlistId);
        if (token !== uiState.renderToken) return;
        uiState.queueData = queue;
        uiState.lyricsBrowseId = lyricsBrowseId;
        await renderNpTabPanel();
      } catch (_) {
        if (token !== uiState.renderToken) return;
        clearEl(panel);
        panel.appendChild(h('div', { className: 'empty-sub', style: 'padding:20px;', text: 'Unable to load queue right now.' }));
      }
    }

    // ── Immersive Full-Stage 3D/Trippy Visualizer Studio View ──
    let cycleVizMode = () => {};

    function renderVisualizerView() {
      ++uiState.renderToken;
      clearEl(stage);
      resetStageRefs();
      stage.classList.add('viz-mode');

      const vizWrap = h('div', { className: 'viz-stage' });
      const canvas = h('canvas', { className: 'viz-full-canvas' });
      fullVizCanvas = canvas;
      fullVizCtx = canvas.getContext('2d', { alpha: false });

      const syncCanvasSize = () => {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const r = vizWrap.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        fullVizW = r.width;
        fullVizH = r.height;
        canvas.width = Math.floor(r.width * dpr);
        canvas.height = Math.floor(r.height * dpr);
        fullVizCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        viz?.resetTrails(fullVizCtx, fullVizW, fullVizH);
      };

      const modeBtns = {};
      const modes = viz?.MODES || [];
      let pickerOpen = false;
      const activeNameEl = h('span', { text: 'MilkDrop Flux' });
      const activeCountEl = h('span', { className: 'viz-count-badge', text: `1 / ${modes.length || 14}` });
      const pickerDrawer = h('div', { className: 'viz-picker-drawer' });

      const syncModeHeader = () => {
        const idx = Math.max(0, modes.findIndex((m) => m.id === uiState.vizMode));
        const cur = modes[idx];
        if (cur) {
          activeNameEl.textContent = cur.name;
          activeCountEl.textContent = `${idx + 1} / ${modes.length}`;
        }
      };

      const setMode = (id) => {
        uiState.vizMode = id;
        saveVizPrefs();
        Object.entries(modeBtns).forEach(([k, b]) => b.classList.toggle('active', k === id));
        syncModeHeader();
        if (fullVizCtx && fullVizW > 0) viz?.resetTrails(fullVizCtx, fullVizW, fullVizH);
        wakeVisualizer();
      };

      cycleVizMode = (dir = 1) => {
        if (!modes.length) return;
        const idx = Math.max(0, modes.findIndex((m) => m.id === uiState.vizMode));
        const next = modes[(idx + dir + modes.length) % modes.length];
        setMode(next.id);
      };

      modes.forEach((m) => {
        const card = h('button', {
          className: 'viz-card-opt' + (uiState.vizMode === m.id ? ' active' : ''),
          type: 'button',
          onClick: () => {
            setMode(m.id);
            pickerOpen = false;
            pickerDrawer.classList.remove('open');
          },
        }, [
          h('span', { className: 'viz-card-name', text: m.name }),
          h('span', { className: 'viz-card-desc', text: m.desc }),
        ]);
        modeBtns[m.id] = card;
        pickerDrawer.appendChild(card);
      });
      syncModeHeader();

      const modeBar = h('div', { className: 'viz-pill-group' }, [
        h('button', {
          className: 'viz-cycle-btn', type: 'button', title: 'Previous Visualizer ([)',
          onClick: () => cycleVizMode(-1),
        }, [makeIcon(13, [svgEl('polyline', { points: '15 18 9 12 15 6' })], 'currentColor', 'none', 2.4)]),
        h('button', {
          className: 'viz-picker-trigger', type: 'button', title: 'Browse all 14 Visualizers',
          onClick: () => {
            pickerOpen = !pickerOpen;
            pickerDrawer.classList.toggle('open', pickerOpen);
          },
        }, [
          activeNameEl,
          activeCountEl,
          makeIcon(12, [svgEl('polyline', { points: '6 9 12 15 18 9' })], 'currentColor', 'none', 2.4),
        ]),
        h('button', {
          className: 'viz-cycle-btn', type: 'button', title: 'Next Visualizer (])',
          onClick: () => cycleVizMode(1),
        }, [makeIcon(13, [svgEl('polyline', { points: '9 18 15 12 9 6' })], 'currentColor', 'none', 2.4)]),
      ]);

      const palSwatches = {
        ruby:  'linear-gradient(135deg, #FF1744, #FF7597)',
        acid:  'linear-gradient(135deg, #00F0FF, #C400FF)',
        solar: 'linear-gradient(135deg, #FF3D00, #FFD600)',
        toxic: 'linear-gradient(135deg, #00FF88, #00E5FF)',
        uv:    'linear-gradient(135deg, #7C3AED, #F43F5E)',
        prism: 'conic-gradient(#FF1744, #FFD600, #00E676, #00B0FF, #D500F9, #FF1744)',
      };
      const palBtns = {};
      const palControls = Object.entries(palSwatches).map(([id, bg]) => {
        const b = h('button', {
          className: 'viz-pal-dot' + (uiState.vizPalette === id ? ' active' : ''),
          type: 'button',
          title: `Palette: ${viz?.PALETTES?.[id]?.label || id}`,
          style: `background:${bg};`,
          onClick: () => {
            uiState.vizPalette = id;
            saveVizPrefs();
            Object.entries(palBtns).forEach(([k, el]) => el.classList.toggle('active', k === id));
          },
        });
        palBtns[id] = b;
        return b;
      });

      const autoBtn = h('button', {
        className: 'viz-mode-pill' + (uiState.vizAutoCycle ? ' active' : ''),
        type: 'button', text: 'Auto 30s', title: 'Automatically switch visualizers every 30 seconds',
        onClick: () => {
          uiState.vizAutoCycle = !uiState.vizAutoCycle;
          autoBtn.classList.toggle('active', uiState.vizAutoCycle);
          saveVizPrefs();
          setupAutoCycle();
        },
      });

      function setupAutoCycle() {
        if (fullVizCycleTimer) { clearInterval(fullVizCycleTimer); fullVizCycleTimer = null; }
        if (uiState.vizAutoCycle) {
          fullVizCycleTimer = setInterval(() => {
            if (!document.hidden && uiState.currentView.type === 'visualizer') cycleVizMode(1);
          }, 30_000);
        }
      }
      setupAutoCycle();

      const fsBtn = h('button', {
        className: 'viz-mode-pill' + (uiState.vizFullscreen ? ' active' : ''),
        type: 'button',
        text: uiState.vizFullscreen ? 'Exit Fullscreen (Esc)' : 'Fullscreen (F)',
        title: 'Toggle True Fullscreen Visualizer (F / Esc)',
        onClick: () => setVizFullscreen(!uiState.vizFullscreen),
      });
      fullVizFsBtn = fsBtn;

      const rightControls = h('div', { className: 'viz-pill-group' }, [...palControls, autoBtn, fsBtn]);

      const np = api.readNowPlaying();
      const hudArt = h('img', { className: 'viz-hud-art', src: np.art || LOGO_URI, alt: '', draggable: 'false' });
      hudArt.addEventListener('error', () => { if (hudArt.src !== LOGO_URI) hudArt.src = LOGO_URI; });
      const hudTitle = h('div', { className: 'viz-hud-title', text: np.title });
      const hudSub = h('div', { className: 'viz-hud-sub', text: np.artist });
      fullVizArtEl = hudArt;
      fullVizTitleEl = hudTitle;
      fullVizSubEl = hudSub;

      // Auto-fade HUD when mouse is still (stay visible while picker drawer is open!)
      let idleHudTimer = null;
      const bumpHud = () => {
        vizWrap.classList.remove('hud-idle');
        clearTimeout(idleHudTimer);
        idleHudTimer = setTimeout(() => {
          if (vizWrap.isConnected && !pickerOpen) vizWrap.classList.add('hud-idle');
        }, 3200);
      };
      vizWrap.addEventListener('pointermove', bumpHud, { passive: true });
      vizWrap.addEventListener('pointerdown', (e) => {
        bumpHud();
        if (pickerOpen && !e.target.closest('.viz-picker-drawer, .viz-picker-trigger')) {
          pickerOpen = false;
          pickerDrawer.classList.remove('open');
        }
      }, { passive: true });
      bumpHud();

      vizWrap.appendChild(canvas);
      vizWrap.appendChild(h('div', { className: 'viz-hud-top' }, [modeBar, rightControls]));
      vizWrap.appendChild(pickerDrawer);
      vizWrap.appendChild(h('div', { className: 'viz-hud-bottom' }, [
        hudArt,
        h('div', { style: 'min-width:0;' }, [hudTitle, hudSub]),
      ]));
      stage.appendChild(vizWrap);

      if (typeof ResizeObserver !== 'undefined') {
        fullVizResizeObs = new ResizeObserver(syncCanvasSize);
        fullVizResizeObs.observe(vizWrap);
      }
      requestAnimationFrame(() => {
        syncCanvasSize();
        wakeVisualizer();
      });
    }

    // ── View Router & History ──
    function updateHistoryButtons() {
      backBtn.disabled = uiState.histIdx <= 0;
      fwdBtn.disabled = uiState.histIdx >= uiState.history.length - 1;
    }

    function updateActiveRail() {
      const t = uiState.currentView.type;
      Object.entries(navButtons).forEach(([k, b]) => b.classList.toggle('active', k === t));
    }

    function renderCurrentView(forceRefresh = false) {
      updateActiveRail();
      updateHistoryButtons();
      const v = uiState.currentView;
      if (v.type === 'search') renderSearchView(v);
      else if (v.type === 'nowplaying') renderNowPlayingView();
      else if (v.type === 'visualizer') renderVisualizerView();
      else renderBrowseView(v, forceRefresh);
    }

    function navigateTo(view, pushHistory = true) {
      uiState.currentView = view;
      if (pushHistory) {
        uiState.history = uiState.history.slice(0, uiState.histIdx + 1);
        uiState.history.push(view);
        uiState.histIdx = uiState.history.length - 1;
      }
      renderCurrentView(false);
    }

    function goBack() {
      if (uiState.histIdx > 0) {
        uiState.histIdx--;
        uiState.currentView = uiState.history[uiState.histIdx];
        renderCurrentView(false);
      }
    }

    function goForward() {
      if (uiState.histIdx < uiState.history.length - 1) {
        uiState.histIdx++;
        uiState.currentView = uiState.history[uiState.histIdx];
        renderCurrentView(false);
      }
    }

    backBtn.addEventListener('click', goBack);
    fwdBtn.addEventListener('click', goForward);

    // ── Keyboard Shortcuts (100% Isolated from Hidden YouTube Chrome!) ──
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'y' && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) toggleManualYouTube();
        return;
      }
      if (document.documentElement.classList.contains('redamp-yt-open')) return;
      if (isTypingTarget(e)) return;

      if (e.key === '/' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault(); e.stopPropagation();
        if (uiState.miniMode) {
          setMiniSearchOpen(true, 'search');
        } else {
          searchInput.focus(); searchInput.select();
        }
        return;
      }
      if ((e.ctrlKey && k === 'r') || e.key === 'F5') {
        e.preventDefault(); e.stopPropagation();
        postRustIpc({ cmd: 'app_reload' });
        return;
      }
      if (e.key === ' ' || k === 'k') {
        e.preventDefault(); e.stopPropagation();
        if (!e.repeat) togglePlayPause();
        return;
      }
      // Route volume hotkeys strictly to RedAmp (never let YouTube's hidden slider lower video.volume!)
      if (e.key === 'ArrowUp' && !e.altKey && !e.ctrlKey) {
        e.preventDefault(); e.stopPropagation();
        setVolume(dsp.state.volume + 0.05);
        return;
      }
      if (e.key === 'ArrowDown' && !e.altKey && !e.ctrlKey) {
        e.preventDefault(); e.stopPropagation();
        setVolume(dsp.state.volume - 0.05);
        return;
      }
      if (k === 'm' && !e.ctrlKey && !e.altKey) {
        e.preventDefault(); e.stopPropagation();
        if (!e.repeat) toggleMute();
        return;
      }
      if (e.key === 'ArrowRight' && !e.altKey && !e.ctrlKey) {
        e.preventDefault(); e.stopPropagation();
        const v = dsp.getActiveVideo();
        if (v && Number.isFinite(v.duration)) v.currentTime = Math.min(v.duration, v.currentTime + 5);
        return;
      }
      if (e.key === 'ArrowLeft' && !e.altKey && !e.ctrlKey) {
        e.preventDefault(); e.stopPropagation();
        const v = dsp.getActiveVideo();
        if (v) v.currentTime = Math.max(0, v.currentTime - 5);
        return;
      }
      if (e.repeat) return;
      if (e.key === 'Escape') {
        if (ctxMenu.classList.contains('open')) { closeCtxMenu(); return; }
        if (uiState.miniMode && uiState.miniSearchOpen) { e.preventDefault(); e.stopPropagation(); setMiniSearchOpen(false); return; }
        if (uiState.vizFullscreen) { e.preventDefault(); e.stopPropagation(); setVizFullscreen(false); return; }
      }
      if (e.altKey && k === 'm') { e.preventDefault(); e.stopPropagation(); setMiniMode(!uiState.miniMode); return; }
      if (uiState.miniMode && (e.key === '[' || e.key === ']')) {
        e.preventDefault(); e.stopPropagation();
        cycleMiniViz(e.key === ']' ? 1 : -1);
        return;
      }
      if (uiState.currentView.type === 'visualizer' && (e.key === '[' || e.key === ']')) {
        e.preventDefault(); e.stopPropagation();
        cycleVizMode(e.key === ']' ? 1 : -1);
        return;
      }
      if (uiState.currentView.type === 'visualizer' && k === 'f' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        e.preventDefault(); e.stopPropagation();
        setVizFullscreen(!uiState.vizFullscreen);
        return;
      }
      if (e.altKey && k === 'h') { e.preventDefault(); e.stopPropagation(); postRustIpc({ cmd: 'win_hide_tray' }); return; }
      if (e.altKey && k === 'p') { e.preventDefault(); e.stopPropagation(); togglePower(); }
      if (e.altKey && k === 'b') { e.preventDefault(); e.stopPropagation(); setBypass(true); }
    }, true);

    // Bridge for Native Win32 System Tray, Fullscreen Sync & Windows 11 SMTC Media Controls
    window.__redampMediaCmd = (cmd) => {
      const v = dsp.getActiveVideo();
      if (cmd === 'play_pause') togglePlayPause();
      else if (cmd === 'play') { if (!v || v.paused) togglePlayPause(); }
      else if (cmd === 'pause') { if (v && !v.paused) togglePlayPause(); }
      else if (cmd === 'next') api.clickYtmSelector(['.next-button', 'tp-yt-paper-icon-button.next-button']);
      else if (cmd === 'prev') api.clickYtmSelector(['.previous-button', 'tp-yt-paper-icon-button.previous-button']);
      else if (cmd === 'toggle_mini') setMiniMode(!uiState.miniMode);
    };
    window.__redampSetFullscreen = (enabled) => {
      const next = Boolean(enabled);
      uiState.vizFullscreen = next;
      shell.classList.toggle('viz-fullscreen', next);
      if (fullVizFsBtn && fullVizFsBtn.isConnected) {
        fullVizFsBtn.classList.toggle('active', next);
        fullVizFsBtn.textContent = next ? 'Exit Fullscreen (Esc)' : 'Fullscreen (F)';
      }
    };
    window.__redampMiniResized = (w, h) => {
      const nw = Number(w);
      const nh = Number(h);
      modeExpectW = Number.isFinite(nw) ? nw : 0;
      modeExpectH = Number.isFinite(nh) ? nh : 0;
      modeResizeNoted = true;
      if (modeResizeT0) modeResizeMs = performance.now() - modeResizeT0;
      if (uiState.modeSwitching) {
        try { layoutVidPane(true); } catch (_) {}
        if (shell) shell.classList.remove('mode-switching');
        if (!modeReadyPosted) {
          modeReadyPosted = true;
          const t0 = performance.now();
          const waitView = () => {
            if (!uiState.modeSwitching) return;
            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const sized = modeExpectW > 0 && modeExpectH > 0;
            const matched = !sized || (Math.abs(vw - modeExpectW) <= 2 && Math.abs(vh - modeExpectH) <= 2);
            if (matched || performance.now() - t0 >= SWITCH_VIEW_CAP_MS) {
              requestAnimationFrame(() => requestAnimationFrame(() => {
                if (!uiState.modeSwitching) return;
                try { primeRevealPose(); } catch (_) {}
                postRustIpc({ cmd: 'mode_ready' });
              }));
              return;
            }
            requestAnimationFrame(waitView);
          };
          requestAnimationFrame(waitView);
        }
      }
    };
    window.__redampSeekTo = (sec) => {
      const v = dsp.getActiveVideo();
      if (v && Number.isFinite(v.duration) && v.duration > 0) {
        v.currentTime = Math.max(0, Math.min(v.duration, Number(sec) || 0));
        pushSmtcTimeline(v.currentTime, v.duration, true);
      }
    };

    window.addEventListener('keyup', (e) => {
      if (e.key.toLowerCase() === 'b') setBypass(false);
    }, true);

    // ── Live Playback & Metadata Sync (Zero Redundant DOM Writes + Native Windows 11 SMTC) ──
    let lastPausedState = null;
    let lastSeekPct = '';
    let lastTimeStr = '';
    let lastSmtcSig = '';
    let lastTimelinePushMs = 0;
    let lastTimelineDur = 0;

    function pushSmtcTimeline(pos, dur, force = false) {
      if (!Number.isFinite(dur) || dur <= 0 || !Number.isFinite(pos)) return;
      const now = Date.now();
      if (!force && Math.abs(dur - lastTimelineDur) < 0.5 && now - lastTimelinePushMs < 5000) return;
      lastTimelinePushMs = now;
      lastTimelineDur = dur;
      postRustIpc({ cmd: 'smtc_timeline', position: pos, duration: dur });
    }

    function pushSmtcMetadata(np, playing) {
      const title = (np && np.title && np.title !== 'Ready to Play') ? np.title : '';
      const artist = title ? (np.artist || 'YouTube Music') : '';
      const art = (np && np.art && np.art.startsWith('https://')) ? np.art : '';
      const sig = `${title}|${artist}|${art}|${playing ? 1 : 0}`;
      if (sig === lastSmtcSig) return;
      lastSmtcSig = sig;
      postRustIpc({ cmd: 'smtc_update', title, artist, art, playing: Boolean(playing) });
    }

    function syncPlaybackUI() {
      const v = dsp.getActiveVideo();
      if (!v) return;
      const paused = v.paused;
      if (paused !== lastPausedState) {
        lastPausedState = paused;
        playSvg.style.display = paused ? 'block' : 'none';
        pauseSvg.style.display = paused ? 'none' : 'block';
        miniPlaySvg.style.display = paused ? 'block' : 'none';
        miniPauseSvg.style.display = paused ? 'none' : 'block';
        if (!paused) wakeVisualizer();
        pushSmtcMetadata(api.readNowPlaying(), !paused);
        pushSmtcTimeline(v.currentTime, v.duration, true);
      }

      const dur = v.duration;
      const cur = v.currentTime;
      if (!uiState.isSeeking && Number.isFinite(dur) && dur > 0) {
        if (uiState.sleepEndOfTrack && !paused && dur - cur <= 4.5 && !sleepFadeTimer) {
          executeSleepFadePause();
        }
        pushSmtcTimeline(cur, dur, false);
        if (!document.hidden) {
          const pct = `${Math.min(100, (cur / dur) * 100).toFixed(2)}%`;
          if (pct !== lastSeekPct) {
            lastSeekPct = pct;
            seekFill.style.width = pct;
            miniSeekFill.style.width = pct;
          }
          const tStr = `${formatTime(cur)} / ${formatTime(dur)}`;
          if (tStr !== lastTimeStr) {
            lastTimeStr = tStr;
            timeReadout.textContent = tStr;
            miniClock.textContent = tStr;
          }
        }
      }
    }
    dsp.setOnStateChange(syncPlaybackUI);

    let lastArtUrl = '';
    let lastSigned = null;
    let lastLiked = null, lastShuffle = null, lastRepeat = null;

    function syncLoginState() {
      if (uiState.modeSwitching) return;
      const signed = Boolean(api.isSignedIn());
      ytSwitchBtn.hidden = signed;
      if (signed === lastSigned) return;
      const changed = lastSigned !== null;
      lastSigned = signed;
      if (!changed) return;
      try { api.clearCache(); } catch (_) {}
      const view = uiState.currentView;
      if (view && (view.type === 'home' || view.type === 'library' || view.type === 'liked')) {
        renderBrowseView(view, true);
      }
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) syncLoginState();
    });
    window.addEventListener('pageshow', syncLoginState);
    window.addEventListener('focus', () => {
      if (!document.hidden) syncLoginState();
    });
    syncLoginState();

    function syncChrome() {
      try { if (dsp.ensureLiveInput) dsp.ensureLiveInput(); } catch (_) {}
      const activeVid = dsp.getActiveVideo();
      const isPlaying = Boolean(activeVid && !activeVid.paused && !activeVid.ended);
      if (isPlaying) {
        try { wakeVisualizer(); } catch (_) {}
      }

      // Title, art, and SMTC. Hidden and paused skips the DOM read.
      if (document.hidden && !isPlaying) return;

      const np = api.readNowPlaying();
      pushSmtcMetadata(np, isPlaying);

      if (document.hidden) return;

      if (trackTitle.textContent !== np.title) { trackTitle.textContent = np.title; miniTitle.textContent = np.title; }
      if (trackArtist.textContent !== np.artist) { trackArtist.textContent = np.artist; miniArtist.textContent = np.artist; }
      if (npTitleEl && npTitleEl.isConnected && npTitleEl.textContent !== np.title) npTitleEl.textContent = np.title;
      if (npArtistEl && npArtistEl.isConnected && npArtistEl.textContent !== np.artist) npArtistEl.textContent = np.artist;
      if (fullVizTitleEl && fullVizTitleEl.isConnected && fullVizTitleEl.textContent !== np.title) fullVizTitleEl.textContent = np.title;
      if (fullVizSubEl && fullVizSubEl.isConnected && fullVizSubEl.textContent !== np.artist) fullVizSubEl.textContent = np.artist;

      if (np.art && np.art !== lastArtUrl) {
        lastArtUrl = np.art;
        artImg.src = np.art;
        miniArt.src = np.art;
        uiState.currentArt = np.art;
        if (/^https:\/\/[A-Za-z0-9.-]+(?:\/[A-Za-z0-9._~!$&*+,;=:@%/?#-]*)?$/.test(np.art) && np.art.length <= 2048) {
          const safeBg = 'url("' + np.art + '")';
          ambientArt.style.backgroundImage = safeBg;
          miniAmbient.style.backgroundImage = safeBg;
        }
      }
      if (npArtEl && npArtEl.isConnected && np.art && npArtEl.src !== np.art) npArtEl.src = np.art;
      if (fullVizArtEl && fullVizArtEl.isConnected && np.art && fullVizArtEl.src !== np.art) fullVizArtEl.src = np.art;

      if (np.videoId && np.videoId !== uiState.currentVideoId) {
        uiState.currentVideoId = np.videoId;
        highlightPlayingRows();
        if (uiState.currentView.type === 'nowplaying') renderNowPlayingView();
        if (uiState.miniMode && uiState.miniSearchOpen) {
          if (uiState.miniDrawerTab === 'queue') renderMiniQueueTab();
          else if (uiState.miniDrawerTab === 'lyrics') renderMiniLyricsTab();
        }
      }
      if (np.liked !== lastLiked) { lastLiked = np.liked; likeBtn.classList.toggle('active', np.liked); miniLikeBtn.classList.toggle('active', np.liked); }
      if (np.shuffleOn !== lastShuffle) { lastShuffle = np.shuffleOn; shuffleBtn.classList.toggle('active', np.shuffleOn); miniShuffleBtn.classList.toggle('active', np.shuffleOn); }
      if (np.repeatOn !== lastRepeat) { lastRepeat = np.repeatOn; repeatBtn.classList.toggle('active', np.repeatOn); miniRepeatBtn.classList.toggle('active', np.repeatOn); }
      syncPlaybackUI();
    }
    function chromeOnMedia(e) {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      for (let i = 0; i < path.length; i++) {
        if (path[i] && path[i].tagName === 'VIDEO') {
          syncChrome();
          return;
        }
      }
    }
    document.addEventListener('playing', chromeOnMedia, true);
    document.addEventListener('loadeddata', chromeOnMedia, true);
    // Backup for a title change that does not fire a media event.
    setInterval(syncChrome, 1200);

    // ── High-Performance Zero-GC Visualizers (ResizeObserver + Precomputed FFT + 0.0% Idle CPU!) ──
    const freqBuf = new Uint8Array(256);
    const timeBuf = new Float32Array(512);
    const bands = new Float32Array(32);
    const DOCK_BARS = 64;
    const dockSmooth = new Float32Array(DOCK_BARS);
    const wave = new Float32Array(64);

    // Precompute 32 logarithmic FFT bin ranges ONCE at boot (zero Math.pow per frame!)
    const fftStart = new Int32Array(32);
    const fftEnd = new Int32Array(32);
    const fftNorm = new Float32Array(32);
    for (let b = 0; b < 32; b++) {
      const s = Math.floor(Math.pow(255, b / 32));
      const e = Math.max(s + 1, Math.floor(Math.pow(255, (b + 1) / 32)));
      fftStart[b] = s;
      fftEnd[b] = e;
      fftNorm[b] = 1 / ((e - s) * 255);
    }

    // Cached dock canvas geometry & gradients (zero getBoundingClientRect or gradient allocs per frame!)
    const dockCtx = dockBgCanvas.getContext('2d');
    let dockW = 0, dockH = 0, dockGradBypass = null;
    let dockBarGrad = null, dockAreaGrad = null;

    function updateDockSize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = dock.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      dockW = r.width;
      dockH = r.height;
      dockBgCanvas.width = Math.floor(dockW * dpr);
      dockBgCanvas.height = Math.floor(dockH * dpr);
      dockCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dockGradBypass = null; // Force gradient rebuild on next draw
    }
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => { updateDockSize(); wakeVisualizer(); }).observe(dock);
    }

    function drawDockSilkBars(effBypass) {
      if (dockW <= 0 || dockH <= 0) updateDockSize();
      if (dockW <= 0 || dockH <= 0) return;
      const c = dockCtx;
      const w = dockW, h = dockH;
      c.clearRect(0, 0, w, h);

      const rgb = effBypass ? '161, 161, 170' : '255, 23, 68';
      const rgbSoft = effBypass ? '113, 113, 122' : '224, 17, 56';

      if (dockGradBypass !== effBypass) {
        dockGradBypass = effBypass;
        dockBarGrad = c.createLinearGradient(0, h * 0.12, 0, h);
        dockBarGrad.addColorStop(0, `rgba(${rgb}, 0.25)`);
        dockBarGrad.addColorStop(0.6, `rgba(${rgbSoft}, 0.13)`);
        dockBarGrad.addColorStop(1, `rgba(${rgbSoft}, 0.025)`);

        dockAreaGrad = c.createLinearGradient(0, h * 0.18, 0, h);
        dockAreaGrad.addColorStop(0, `rgba(${rgb}, 0.15)`);
        dockAreaGrad.addColorStop(1, `rgba(${rgb}, 0.0)`);
      }

      // 1. Subtle ambient full-width vertical frequency bars (fast fillRect, zero path overhead)
      const gap = 3;
      const bw = Math.max(2, (w - gap * (DOCK_BARS - 1)) / DOCK_BARS);
      c.fillStyle = dockBarGrad;
      for (let i = 0; i < DOCK_BARS; i++) {
        const bh = Math.max(3, dockSmooth[i] * (h * 0.78));
        c.fillRect(i * (bw + gap), h - bh, bw, bh);
      }

      // 2. Silky translucent glowing wave ribbon + zero-shadowBlur dual-stroke luminous crest
      c.beginPath();
      c.moveTo(0, h);
      for (let i = 0; i < DOCK_BARS; i++) {
        const x = (i / (DOCK_BARS - 1)) * w;
        const y = h - Math.max(4, dockSmooth[i] * (h * 0.72));
        if (i === 0) c.lineTo(x, y);
        else {
          const px = ((i - 1) / (DOCK_BARS - 1)) * w;
          const py = h - Math.max(4, dockSmooth[i - 1] * (h * 0.72));
          c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
        }
      }
      c.lineTo(w, h);
      c.closePath();
      c.fillStyle = dockAreaGrad;
      c.fill();

      c.beginPath();
      for (let i = 0; i < DOCK_BARS; i++) {
        const x = (i / (DOCK_BARS - 1)) * w;
        const y = h - Math.max(4, dockSmooth[i] * (h * 0.72));
        if (i === 0) c.moveTo(x, y);
        else {
          const px = ((i - 1) / (DOCK_BARS - 1)) * w;
          const py = h - Math.max(4, dockSmooth[i - 1] * (h * 0.72));
          c.quadraticCurveTo(px, py, (px + x) / 2, (py + y) / 2);
        }
      }
      if (!effBypass) {
        c.strokeStyle = `rgba(${rgb}, 0.16)`;
        c.lineWidth = 4.5;
        c.stroke();
      }
      c.strokeStyle = `rgba(${rgb}, 0.44)`;
      c.lineWidth = 1.4;
      c.stroke();
    }

    function drawSpectrumInto(canvas, accent, effBypass) {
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
      c.fillStyle = '#000';
      c.fillRect(0, 0, w, h);

      const grad = c.createLinearGradient(0, 8, 0, h - 6);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, effBypass ? 'rgba(142,142,147,0.14)' : 'rgba(224,17,56,0.16)');
      c.fillStyle = grad;

      const padX = 10, gap = 3, bw = Math.max(2.5, (w - padX * 2 - gap * 31) / 32);
      for (let i = 0; i < 32; i++) {
        const bh = Math.max(3, bands[i] * (h - 14));
        const x = padX + i * (bw + gap);
        const y = h - 6 - bh;
        c.beginPath(); c.roundRect(x, y, bw, bh, bw / 2); c.fill();
      }

      c.beginPath();
      for (let i = 0; i < 64; i++) {
        const x = padX + (i / 63) * (w - padX * 2);
        const y = h * 0.44 - wave[i] * (h * 0.28);
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      if (!effBypass) {
        c.strokeStyle = 'rgba(255,23,68,0.22)';
        c.lineWidth = 4.2;
        c.stroke();
      }
      c.strokeStyle = accent;
      c.lineWidth = 1.6;
      c.stroke();
    }

    let rafId = 0;
    let vizLoopOn = false;
    let vizHoldUntil = 0;
    let lastPeakUpdate = 0;
    const vizClients = [];

    function registerVisualizer(active, draw) {
      const rec = { active, draw };
      vizClients.push(rec);
      return function unregisterVisualizer() {
        const i = vizClients.indexOf(rec);
        if (i >= 0) vizClients.splice(i, 1);
      };
    }

    function wakeVisualizer() {
      if (vizLoopOn || document.hidden) return;
      vizLoopOn = true;
      rafId = requestAnimationFrame(drawFrame);
    }

    document.addEventListener('visibilitychange', () => {
      document.documentElement.classList.toggle('redamp-cosmetic-off', document.hidden);
      if (document.hidden) {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        vizLoopOn = false;
      } else {
        try { if (dsp.ensureLiveInput) dsp.ensureLiveInput(); } catch (_) {}
        wakeVisualizer();
      }
    });

    function livePlayerVideo() {
      const mp = document.getElementById('movie_player');
      if (mp && mp.querySelector) {
        const found = mp.querySelector('video.html5-main-video, video.video-stream, video');
        if (found) return found;
      }
      return document.querySelector('video.html5-main-video, video.video-stream');
    }

    function drawFrame(ts) {
      if (document.hidden) {
        vizLoopOn = false;
        rafId = 0;
        return;
      }
      if (uiState.modeSwitching) {
        vizLoopOn = false;
        rafId = 0;
        return;
      }

      const probed = livePlayerVideo();
      if (probed && probed !== dsp.getActiveVideo()) {
        try { if (dsp.ensureLiveInput) dsp.ensureLiveInput(); } catch (_) {}
      }

      const analyser = dsp.getAnalyser();
      const v = dsp.getActiveVideo();
      const ctxLive = typeof dsp.isContextRunning === 'function' ? dsp.isContextRunning() : true;
      if (v && !v.paused && !v.ended && !ctxLive) {
        try { dsp.resumeAudio(); } catch (_) {}
      }
      const playing = Boolean(analyser && v && !v.paused && !v.ended);
      const inFullViz = !uiState.miniMode && Boolean(fullVizCanvas && fullVizCanvas.isConnected && fullVizCtx && fullVizW > 0);
      const needWave = uiState.miniMode || uiState.dspOpen || inFullViz || Boolean(npVizCanvas && npVizCanvas.isConnected);
      const effBypass = !dsp.state.powerEnabled || dsp.state.bypass;
      const accent = effBypass ? '#8E8E93' : '#FF1744';

      if (playing) {
        vizHoldUntil = ts + 700;
        analyser.getByteFrequencyData(freqBuf);
        if (needWave) analyser.getFloatTimeDomainData(timeBuf);
        for (let b = 0; b < 32; b++) {
          let sum = 0;
          const s = fftStart[b], e = fftEnd[b];
          for (let k = s; k < e; k++) sum += freqBuf[k];
          bands[b] = Math.max(0.05, Math.min(1, sum * fftNorm[b]));
        }
        if (!uiState.miniMode) {
          for (let i = 0; i < DOCK_BARS; i++) {
            const distFromCenter = Math.abs((i / (DOCK_BARS - 1)) * 2 - 1);
            const bandIdx = Math.min(31, Math.floor(distFromCenter * 28));
            const arch = 1.0 - 0.25 * distFromCenter;
            const target = Math.min(1, Math.max(0.05, bands[bandIdx] * arch));
            dockSmooth[i] = dockSmooth[i] * 0.76 + target * 0.24;
          }
        }
        if (needWave) {
          for (let i = 0; i < 64; i++) wave[i] = Math.max(-1, Math.min(1, timeBuf[i << 3] * 1.45));
        }
        if (uiState.dspOpen && ts - lastPeakUpdate > 240) {
          lastPeakUpdate = ts;
          let peak = 0;
          for (let i = 0; i < timeBuf.length; i++) {
            const a = Math.abs(timeBuf[i]);
            if (a > peak) peak = a;
          }
          const db = peak > 1e-5 ? (20 * Math.log10(peak)).toFixed(1) : '-∞';
          const vPct = v ? Math.round(v.volume * 100) : 100;
          vizTag.textContent = `OUT ${db} dB · SRC ${vPct}%`;
        }
      } else {
        let hot = false;
        for (let b = 0; b < 32; b++) {
          const next = bands[b] * 0.7;
          if (next > 0.06) hot = true;
          bands[b] = next > 0.06 ? next : 0.05;
        }
        for (let i = 0; i < DOCK_BARS; i++) {
          const next = dockSmooth[i] * 0.7;
          if (next > 0.05) hot = true;
          dockSmooth[i] = next > 0.05 ? next : 0.04;
        }
        for (let i = 0; i < 64; i++) wave[i] *= 0.6;
        if (uiState.dspOpen) vizTag.textContent = 'IDLE · AUDIO SUSPENDED';
        if (!hot && ts > vizHoldUntil && !inFullViz) {
          for (let i = 0; i < vizClients.length; i++) {
            if (vizClients[i].active()) vizClients[i].draw(ts, { bands, wave, playing: false, effBypass, accent });
          }
          vizLoopOn = false;
          rafId = 0;
          return;
        }
      }

      for (let i = 0; i < vizClients.length; i++) {
        if (vizClients[i].active()) vizClients[i].draw(ts, { bands, wave, playing, effBypass, accent });
      }

      if (document.hidden) {
        vizLoopOn = false;
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(drawFrame);
    }

    registerVisualizer(
      () => uiState.miniMode && !document.hidden,
      (ts, frame) => {
        if (miniViz) miniViz.render(miniLcdCanvas, uiState.miniVizMode, frame.bands, frame.wave, frame.effBypass, frame.playing, ts);
      },
    );
    registerVisualizer(
      () => !uiState.miniMode && !document.hidden,
      (_ts, frame) => { drawDockSilkBars(frame.effBypass); },
    );
    registerVisualizer(
      () => !uiState.miniMode && uiState.dspOpen,
      (_ts, frame) => { drawSpectrumInto(vizCanvas, frame.accent, frame.effBypass); },
    );
    registerVisualizer(
      () => !uiState.miniMode && Boolean(npVizCanvas && npVizCanvas.isConnected),
      (_ts, frame) => { drawSpectrumInto(npVizCanvas, frame.accent, frame.effBypass); },
    );
    registerVisualizer(
      () => !uiState.miniMode && Boolean(fullVizCanvas && fullVizCanvas.isConnected && fullVizCtx && fullVizW > 0),
      (ts, frame) => {
        if (viz) viz.render(fullVizCanvas, fullVizCtx, fullVizW, fullVizH, uiState.vizMode, uiState.vizPalette, frame.bands, frame.wave, frame.playing, ts);
      },
    );

    const PANE_STRIP = 28;
    const paneTouched = new Set();
    let paneActive = false;
    let lastFitKey = '';
    let lastLayoutSig = '';
    let lastPaneRect = null;
    let lastViewKey = '';
    let pinShift = { dx: 0, dy: 0 };
    let pinShiftMode = '';
    let paneGuardToken = 0;
    let pinObserveCheck = false;
    let sizeFixCount = 0;
    let sizeFixKey = '';

    function pinStyle(el, prop, value) {
      if (!el) return;
      paneTouched.add(el);
      el.style.setProperty(prop, value, 'important');
    }

    function clearPaneInline() {
      for (const el of paneTouched) {
        if (!el || !el.style) continue;
        [
          'position', 'left', 'top', 'width', 'height', 'right', 'bottom',
          'opacity', 'visibility', 'transform', 'filter', 'contain', 'display',
          'z-index', 'pointer-events', 'overflow', 'margin', 'max-width', 'max-height',
          'background', 'border-radius', 'min-width', 'min-height', 'padding',
          'box-sizing', 'aspect-ratio', 'backdrop-filter', '-webkit-backdrop-filter',
          'will-change', 'perspective', 'content-visibility', 'container-type',
          'translate', 'scale', 'rotate', 'clip-path', '-webkit-clip-path',
          'mask', 'mask-image', '-webkit-mask', '-webkit-mask-image',
          'object-fit', 'object-position',
        ].forEach((prop) => el.style.removeProperty(prop));
      }
      paneTouched.clear();
    }

    function desiredPane() {
      const large = uiState.vidPaneLarge !== false;
      let w = 320;
      if (uiState.miniMode) w = large ? 240 : 200;
      else if (uiState.vizFullscreen) w = large ? 320 : 240;
      else w = large ? 320 : 240;
      if (w < 200) w = 200;
      let h = Math.round((w * 9) / 16);
      if (h < 113) {
        h = 113;
        w = Math.round((h * 16) / 9);
      }
      return { w, h };
    }

    function roundedHolePoints(x, y, w, h, radius) {
      const r = Math.min(radius, w / 4, h / 4);
      const pts = [];
      const corners = [
        [x + w - r, y + r, -Math.PI / 2, 0],
        [x + w - r, y + h - r, 0, Math.PI / 2],
        [x + r, y + h - r, Math.PI / 2, Math.PI],
        [x + r, y + r, Math.PI, Math.PI * 1.5],
      ];
      const steps = 5;
      for (const [cx, cy, a0, a1] of corners) {
        for (let i = 0; i <= steps; i++) {
          const t = a0 + ((a1 - a0) * i) / steps;
          pts.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
        }
      }
      return pts;
    }

    function applyPaneClip(rect) {
      if (!rect) {
        host.style.clipPath = '';
        host.style.webkitClipPath = '';
        return;
      }
      const vw = Math.max(window.innerWidth || 0, document.documentElement.clientWidth || 0);
      const vh = Math.max(window.innerHeight || 0, document.documentElement.clientHeight || 0);
      const pts = roundedHolePoints(rect.left, rect.top, rect.width, rect.height, 8);
      const start = pts[0];
      const rest = pts.slice(1).map((p) => `L ${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ');
      // Two closed subpaths. evenodd cuts the rounded hole without a seam back to the corner.
      const d = `M 0 0 H ${vw} V ${vh} H 0 Z M ${start[0].toFixed(2)} ${start[1].toFixed(2)} ${rest} Z`;
      const value = `path(evenodd, "${d}")`;
      host.style.clipPath = value;
      host.style.webkitClipPath = value;
    }

    const PLAYER_FILL_CSS = [
      '#player-wrapper,#song-video,#song-image,#thumbnail,#movie_player,.html5-video-player,.html5-video-container{position:absolute!important;left:0!important;top:0!important;right:auto!important;bottom:auto!important;width:var(--redamp-pane-w,320px)!important;height:var(--redamp-pane-h,180px)!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;box-sizing:border-box!important;aspect-ratio:auto!important;transform:none!important;overflow:hidden!important;}',
      'video.html5-main-video,video.video-stream{position:absolute!important;left:0!important;top:0!important;right:auto!important;bottom:auto!important;width:var(--redamp-pane-w,320px)!important;height:var(--redamp-pane-h,180px)!important;min-width:0!important;min-height:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;box-sizing:border-box!important;aspect-ratio:auto!important;object-fit:contain!important;object-position:center center!important;transform:none!important;}',
      '#song-image img,#song-image yt-img-shadow,#song-image yt-img-shadow img,#thumbnail img,#song-video img{position:absolute!important;left:0!important;top:0!important;right:auto!important;bottom:auto!important;width:var(--redamp-pane-w,320px)!important;height:var(--redamp-pane-h,180px)!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;object-fit:cover!important;object-position:center center!important;transform:none!important;}',
    ].join('');

    function eachOpenRoot(start, fn) {
      const seen = new Set();
      function visit(root) {
        if (!root || seen.has(root)) return;
        seen.add(root);
        if (root.shadowRoot) visit(root.shadowRoot);
        if (!root.querySelectorAll) return;
        fn(root);
        root.querySelectorAll('*').forEach((node) => {
          if (node.shadowRoot) visit(node.shadowRoot);
        });
      }
      visit(start);
    }

    function ancestorNode(node) {
      if (!node) return null;
      if (node.parentElement) return node.parentElement;
      const root = node.parentNode;
      if (root && root.host) return root.host;
      return null;
    }

    function insideNode(el, shell) {
      let n = el;
      while (n) {
        if (n === shell) return true;
        n = ancestorNode(n);
      }
      return false;
    }

    function findMoviePlayer(shellEl) {
      const direct = document.getElementById('movie_player')
        || document.querySelector('.html5-video-player');
      if (direct) return direct;
      let found = null;
      const starts = [shellEl, document.querySelector('ytmusic-player'), document.getElementById('player')];
      starts.forEach((start) => {
        if (!start || found) return;
        eachOpenRoot(start, (root) => {
          if (found || !root.querySelector) return;
          found = root.querySelector('#movie_player, .html5-video-player');
        });
      });
      return found;
    }

    function playerShell() {
      const mp = findMoviePlayer();
      if (mp) {
        let n = mp;
        while (n) {
          if (n.nodeType === 1 && (n.tagName === 'YTMUSIC-PLAYER' || n.id === 'player')) return n;
          n = ancestorNode(n);
        }
        return mp;
      }
      return document.querySelector('ytmusic-player#player, ytmusic-player, #player');
    }

    function px(n) {
      const v = Math.round(n * 100) / 100;
      return `${v}px`;
    }

    function readPlayerSize(mp) {
      if (!mp || typeof mp.getPlayerSize !== 'function') return null;
      try {
        const s = mp.getPlayerSize();
        if (!s) return null;
        const w = Array.isArray(s) ? s[0] : s.width;
        const h = Array.isArray(s) ? s[1] : s.height;
        const nw = Number(w);
        const nh = Number(h);
        if (!Number.isFinite(nw) || !Number.isFinite(nh)) return null;
        return { w: nw, h: nh };
      } catch (_) {
        return null;
      }
    }

    function playerBoxDrifted(w, h) {
      const mp = findMoviePlayer();
      if (!mp) return false;
      const got = readPlayerSize(mp);
      if (got && (Math.abs(got.w - w) > 1 || Math.abs(got.h - h) > 1)) return true;
      const sw = parseFloat(mp.style.width);
      const sh = parseFloat(mp.style.height);
      if (Number.isFinite(sw) && Math.abs(sw - w) > 1) return true;
      if (Number.isFinite(sh) && Math.abs(sh - h) > 1) return true;
      return false;
    }

    function maskLayerOn(v) {
      if (!v || v === 'none') return false;
      if (v.indexOf('url(') !== -1 || v.indexOf('gradient(') !== -1) return true;
      return v.indexOf('none') !== 0;
    }

    function containingBlockFixes(cs) {
      const fix = {};
      const transform = cs.getPropertyValue('transform').trim();
      if (transform && transform !== 'none') fix.transform = 'none';
      const filter = cs.getPropertyValue('filter').trim();
      if (filter && filter !== 'none') fix.filter = 'none';
      const backdrop = (cs.getPropertyValue('backdrop-filter') || cs.getPropertyValue('-webkit-backdrop-filter')).trim();
      if (backdrop && backdrop !== 'none') {
        fix['backdrop-filter'] = 'none';
        fix['-webkit-backdrop-filter'] = 'none';
      }
      const perspective = cs.getPropertyValue('perspective').trim();
      if (perspective && perspective !== 'none') fix.perspective = 'none';
      const willChange = cs.getPropertyValue('will-change').trim().toLowerCase();
      if (willChange && willChange !== 'auto' && /(transform|perspective|filter|backdrop-filter|contain|translate|scale|rotate)/.test(willChange)) {
        fix['will-change'] = 'auto';
      }
      const contain = cs.getPropertyValue('contain').trim();
      if (contain && contain !== 'none') fix.contain = 'none';
      const contentVisibility = cs.getPropertyValue('content-visibility').trim();
      if (contentVisibility === 'auto' || contentVisibility === 'hidden') fix['content-visibility'] = 'visible';
      const containerType = cs.getPropertyValue('container-type').trim();
      if (containerType && containerType !== 'normal') fix['container-type'] = 'normal';
      const translate = cs.getPropertyValue('translate').trim();
      if (translate && translate !== 'none') fix.translate = 'none';
      const scale = cs.getPropertyValue('scale').trim();
      if (scale && scale !== 'none') fix.scale = 'none';
      const rotate = cs.getPropertyValue('rotate').trim();
      if (rotate && rotate !== 'none') fix.rotate = 'none';
      const clip = (cs.getPropertyValue('clip-path') || cs.getPropertyValue('-webkit-clip-path')).trim();
      if (clip && clip !== 'none') {
        fix['clip-path'] = 'none';
        fix['-webkit-clip-path'] = 'none';
      }
      const maskImage = (cs.getPropertyValue('mask-image') || cs.getPropertyValue('-webkit-mask-image')).trim();
      const mask = (cs.getPropertyValue('mask') || cs.getPropertyValue('-webkit-mask')).trim();
      if (maskLayerOn(mask) || maskLayerOn(maskImage)) {
        fix.mask = 'none';
        fix['mask-image'] = 'none';
        fix['-webkit-mask'] = 'none';
        fix['-webkit-mask-image'] = 'none';
      }
      if (cs.display === 'none') fix.display = 'block';
      const op = parseFloat(cs.opacity);
      if (Number.isFinite(op) && op < 0.99) fix.opacity = '1';
      return fix;
    }

    function releaseAncestors(el) {
      const fixes = [];
      let node = ancestorNode(el);
      while (node && node !== document.documentElement) {
        if (node.nodeType === 1) {
          const fix = containingBlockFixes(getComputedStyle(node));
          if (Object.keys(fix).length) fixes.push([node, fix]);
          if (node.tagName === 'YTMUSIC-APP') break;
        }
        node = ancestorNode(node);
      }
      for (let i = 0; i < fixes.length; i++) {
        const target = fixes[i][0];
        const fix = fixes[i][1];
        const keys = Object.keys(fix);
        for (let k = 0; k < keys.length; k++) pinStyle(target, keys[k], fix[keys[k]]);
      }
    }

    function applyFixedPositions(wanted) {
      const left = px(wanted.left + pinShift.dx);
      const top = px(wanted.top + pinShift.dy);
      paneTouched.forEach((el) => {
        if (!el || !el.style) return;
        if (el.style.getPropertyValue('position') !== 'fixed') return;
        if (el.style.left !== left) pinStyle(el, 'left', left);
        if (el.style.top !== top) pinStyle(el, 'top', top);
      });
    }

    function correctPanePosition(shellEl, wanted, triesLeft, threshold, token) {
      if (uiState.modeSwitching || ytGate.modeSwitching) return;
      if (!token || token !== paneGuardToken) return;
      if (!paneActive || ytPageOpen() || !shellEl || !shellEl.isConnected) return;
      const live = shellEl.getBoundingClientRect();
      if (Math.abs(live.width - wanted.width) > 1) pinStyle(shellEl, 'width', px(wanted.width));
      if (Math.abs(live.height - wanted.height) > 1) pinStyle(shellEl, 'height', px(wanted.height));
      const dx = wanted.left - live.left;
      const dy = wanted.top - live.top;
      if (Math.abs(dx) <= threshold && Math.abs(dy) <= threshold) return;
      if (triesLeft <= 0) return;
      pinShift.dx += dx;
      pinShift.dy += dy;
      applyFixedPositions(wanted);
      requestAnimationFrame(() => correctPanePosition(shellEl, wanted, triesLeft - 1, threshold, token));
    }

    function innerChainOff(shellEl, wanted) {
      const mp = findMoviePlayer(shellEl);
      const got = readPlayerSize(mp);
      if (got && (Math.abs(got.w - wanted.width) > 1 || Math.abs(got.h - wanted.height) > 1)) return true;
      const shellRect = shellEl.getBoundingClientRect();
      let off = false;
      const selector = '#player-wrapper, #song-video, #song-image, #movie_player, .html5-video-player, .html5-video-container, video';
      eachOpenRoot(shellEl, (root) => {
        if (off || !root.querySelectorAll) return;
        root.querySelectorAll(selector).forEach((el) => {
          if (off || !insideNode(el, shellEl)) return;
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2) return;
          if (Math.abs(r.width - wanted.width) > 1 || Math.abs(r.height - wanted.height) > 1) off = true;
          else if (Math.abs(r.left - shellRect.left) > 1 || Math.abs(r.top - shellRect.top) > 1) off = true;
        });
      });
      return off;
    }

    function schedulePaneGuard(shellEl, rect) {
      const token = ++paneGuardToken;
      const wanted = {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      };
      requestAnimationFrame(() => correctPanePosition(shellEl, wanted, 2, 0.5, token));
      setTimeout(() => {
        if (uiState.modeSwitching || ytGate.modeSwitching) return;
        if (token !== paneGuardToken || !paneActive || ytPageOpen() || !shellEl || !shellEl.isConnected) return;
        correctPanePosition(shellEl, wanted, 3, 1, token);
        if (!innerChainOff(shellEl, wanted)) return;
        sizeFixCount = 0;
        fillPlayerContents(shellEl, wanted);
        fitMoviePlayer(wanted.width, wanted.height);
      }, 600);
    }

    function ensurePlayerFillStyle(root) {
      if (!root || !root.host || root.__redampFillStyle) return;
      const style = document.createElement('style');
      style.setAttribute('data-redamp-fill', '1');
      style.textContent = PLAYER_FILL_CSS;
      root.appendChild(style);
      root.__redampFillStyle = true;
    }

    function fillPlayerContents(shellEl, rect) {
      if (!rect) return;
      const videos = [];
      const artBoxes = [];
      const artImgs = [];
      const containers = [];
      const wrappers = [];
      const starts = [
        shellEl,
        document.getElementById('movie_player'),
        document.getElementById('player'),
        document.querySelector('ytmusic-player'),
        document.querySelector('ytmusic-player-page'),
        document.getElementById('player-page'),
      ];
      starts.forEach((start) => {
        if (!start) return;
        eachOpenRoot(start, (root) => {
          ensurePlayerFillStyle(root);
          root.querySelectorAll('#player-wrapper, video, .html5-video-container, #song-image, #thumbnail, #song-video, img').forEach((el) => {
            if (el.tagName === 'VIDEO' || el.classList.contains('html5-main-video') || el.classList.contains('video-stream')) {
              if (!videos.includes(el)) videos.push(el);
            } else if (el.classList.contains('html5-video-container')) {
              if (!containers.includes(el)) containers.push(el);
            } else if (el.id === 'player-wrapper') {
              if (!wrappers.includes(el)) wrappers.push(el);
            } else if (el.id === 'song-image' || el.id === 'thumbnail' || el.id === 'song-video') {
              if (!artBoxes.includes(el)) artBoxes.push(el);
            } else if (el.tagName === 'IMG') {
              let n = el;
              let art = false;
              while (n) {
                if (n.id === 'song-image' || n.id === 'thumbnail' || n.id === 'song-video') { art = true; break; }
                n = ancestorNode(n);
              }
              if (art && !artImgs.includes(el)) artImgs.push(el);
            }
          });
        });
      });

      function pinBox(el) {
        pinStyle(el, 'position', 'absolute');
        pinStyle(el, 'left', '0');
        pinStyle(el, 'top', '0');
        pinStyle(el, 'right', 'auto');
        pinStyle(el, 'bottom', 'auto');
        pinStyle(el, 'width', px(rect.width));
        pinStyle(el, 'height', px(rect.height));
        pinStyle(el, 'min-width', '0');
        pinStyle(el, 'min-height', '0');
        pinStyle(el, 'max-width', 'none');
        pinStyle(el, 'max-height', 'none');
        pinStyle(el, 'margin', '0');
        pinStyle(el, 'padding', '0');
        pinStyle(el, 'box-sizing', 'border-box');
        pinStyle(el, 'aspect-ratio', 'auto');
        pinStyle(el, 'transform', 'none');
        pinStyle(el, 'translate', 'none');
        pinStyle(el, 'scale', 'none');
        pinStyle(el, 'rotate', 'none');
      }

      function pinChainUp(el) {
        if (!shellEl || !insideNode(el, shellEl)) {
          pinBox(el);
          return;
        }
        let n = el;
        while (n && n !== shellEl) {
          if (n.nodeType === 1) pinBox(n);
          n = ancestorNode(n);
        }
      }

      function parkInPane(el) {
        pinStyle(el, 'position', 'fixed');
        pinStyle(el, 'left', px(rect.left + pinShift.dx));
        pinStyle(el, 'top', px(rect.top + pinShift.dy));
        pinStyle(el, 'width', px(rect.width));
        pinStyle(el, 'height', px(rect.height));
        pinStyle(el, 'right', 'auto');
        pinStyle(el, 'bottom', 'auto');
        pinStyle(el, 'margin', '0');
        pinStyle(el, 'padding', '0');
        pinStyle(el, 'box-sizing', 'border-box');
        pinStyle(el, 'aspect-ratio', 'auto');
        pinStyle(el, 'max-width', 'none');
        pinStyle(el, 'max-height', 'none');
        pinStyle(el, 'transform', 'none');
        pinStyle(el, 'opacity', '1');
        pinStyle(el, 'visibility', 'visible');
      }

      const mp = findMoviePlayer(shellEl);
      if (mp && mp !== shellEl && insideNode(mp, shellEl)) pinChainUp(mp);
      wrappers.forEach((el) => {
        if (insideNode(el, shellEl)) pinChainUp(el);
      });
      containers.forEach((el) => pinChainUp(el));
      videos.forEach((el) => {
        pinChainUp(el);
        pinStyle(el, 'object-fit', 'contain');
        pinStyle(el, 'object-position', 'center center');
        pinStyle(el, 'display', 'block');
        pinStyle(el, 'visibility', 'visible');
        pinStyle(el, 'opacity', '1');
      });
      const frames = videos.some((v) => v.videoWidth > 0);
      containers.forEach((el) => pinStyle(el, 'z-index', frames ? '1' : '0'));
      artBoxes.forEach((el) => {
        if (insideNode(el, shellEl)) {
          pinChainUp(el);
          pinStyle(el, 'z-index', frames ? '0' : '1');
        } else {
          parkInPane(el);
          pinStyle(el, 'z-index', '2');
          pinStyle(el, 'pointer-events', 'none');
        }
      });
      artImgs.forEach((el) => {
        if (insideNode(el, shellEl)) {
          pinBox(el);
          pinStyle(el, 'object-fit', 'cover');
          pinStyle(el, 'object-position', 'center center');
        } else {
          parkInPane(el);
          pinStyle(el, 'object-fit', 'cover');
          pinStyle(el, 'object-position', 'center center');
          pinStyle(el, 'z-index', '2');
          pinStyle(el, 'pointer-events', 'none');
        }
      });
      if (mp && mp !== shellEl) {
        if (insideNode(mp, shellEl)) pinBox(mp);
        pinStyle(mp, 'opacity', '1');
        pinStyle(mp, 'visibility', 'visible');
        pinStyle(mp, 'overflow', 'hidden');
      }
    }

    function pinPlayerShell(shellEl, rect) {
      const mode = uiState.miniMode ? 'mini' : 'big';
      if (pinShiftMode !== mode) {
        pinShiftMode = mode;
        pinShift = { dx: 0, dy: 0 };
      }
      pinStyle(shellEl, 'position', 'fixed');
      pinStyle(shellEl, 'left', px(rect.left + pinShift.dx));
      pinStyle(shellEl, 'top', px(rect.top + pinShift.dy));
      pinStyle(shellEl, 'width', px(rect.width));
      pinStyle(shellEl, 'height', px(rect.height));
      pinStyle(shellEl, 'min-width', '200px');
      pinStyle(shellEl, 'min-height', '113px');
      pinStyle(shellEl, 'max-width', 'none');
      pinStyle(shellEl, 'max-height', 'none');
      pinStyle(shellEl, 'margin', '0');
      pinStyle(shellEl, 'padding', '0');
      pinStyle(shellEl, 'box-sizing', 'border-box');
      pinStyle(shellEl, 'aspect-ratio', 'auto');
      pinStyle(shellEl, 'opacity', '1');
      pinStyle(shellEl, 'visibility', 'visible');
      pinStyle(shellEl, 'transform', 'none');
      pinStyle(shellEl, 'translate', 'none');
      pinStyle(shellEl, 'scale', 'none');
      pinStyle(shellEl, 'rotate', 'none');
      pinStyle(shellEl, 'filter', 'none');
      pinStyle(shellEl, 'backdrop-filter', 'none');
      pinStyle(shellEl, 'contain', 'none');
      pinStyle(shellEl, 'clip-path', 'none');
      pinStyle(shellEl, 'pointer-events', 'auto');
      pinStyle(shellEl, 'overflow', 'hidden');
      pinStyle(shellEl, 'z-index', '3');
      pinStyle(shellEl, 'background', '#000000');
      pinStyle(shellEl, 'border-radius', '8px');
      sizeFixCount = 0;
      fillPlayerContents(shellEl, rect);
      fitMoviePlayer(rect.width, rect.height);
      schedulePaneGuard(shellEl, rect);
    }

    function fitMoviePlayer(w, h) {
      const mp = findMoviePlayer();
      if (!mp) return;
      const W = Math.round(w);
      const H = Math.round(h);
      const key = `${W}x${H}`;
      const got = readPlayerSize(mp);
      if (got && Math.abs(got.w - W) <= 1 && Math.abs(got.h - H) <= 1) {
        lastFitKey = key;
        return;
      }
      if (got) {
        if (sizeFixKey !== key) {
          sizeFixKey = key;
          sizeFixCount = 0;
        }
        if (sizeFixCount >= 3) return;
        sizeFixCount += 1;
      } else if (lastFitKey === key) {
        return;
      }
      lastFitKey = key;
      if (typeof mp.setSize === 'function') {
        try { mp.setSize(W, H); } catch (_) {}
      }
    }

    function placeVidDock(left, top, w, h) {
      vidDock.style.visibility = 'visible';
      vidDock.style.left = `${left}px`;
      vidDock.style.top = `${top}px`;
      vidDock.style.width = `${w}px`;
      vidHole.style.height = `${h}px`;
    }

    function commitPaneRect(rect, miniFlag) {
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--redamp-pane-x', `${rect.left}px`);
      rootStyle.setProperty('--redamp-pane-y', `${rect.top}px`);
      rootStyle.setProperty('--redamp-pane-w', `${rect.width}px`);
      rootStyle.setProperty('--redamp-pane-h', `${rect.height}px`);
      lastLayoutSig = `${rect.left},${rect.top},${rect.width},${rect.height},${miniFlag ? 1 : 0},${uiState.vizFullscreen ? 1 : 0}`;
      lastPaneRect = rect;
      lastViewKey = `${window.innerWidth}x${window.innerHeight}`;
      applyPaneClip(rect);
      const shellEl = playerShell();
      if (shellEl) {
        releaseAncestors(shellEl);
        pinPlayerShell(shellEl, rect);
      }
    }

    function applyModeSwitchPane(mini) {
      if (ytPageOpen()) return;
      const { w, h } = desiredPane();
      if (mini) {
        const slotH = h + PANE_STRIP;
        miniVidSlot.style.width = `${w}px`;
        miniVidSlot.style.height = `${slotH}px`;
        const fixed = MINI_DRAG_H + MINI_HEAD_H + 12 + 54 + 6;
        // MINI_CLIENT_H is the mini client height. Rust adds any DWM frame on top of this.
        const inner = (MINI_CLIENT_H - fixed) - 8 - 4;
        const extra = Math.max(0, inner - slotH);
        const top = MINI_DRAG_H + MINI_HEAD_H + 8 + Math.round(extra / 2);
        const left = 10;
        const rect = { left, top, width: w, height: h };
        placeVidDock(left, top, w, h);
        paneActive = true;
        commitPaneRect(rect, true);
        return;
      }
      if (!lastPaneRect) return;
      placeVidDock(lastPaneRect.left, lastPaneRect.top, lastPaneRect.width, lastPaneRect.height);
      commitPaneRect({
        left: lastPaneRect.left,
        top: lastPaneRect.top,
        width: lastPaneRect.width,
        height: lastPaneRect.height,
      }, false);
    }

    function settleStudioHost() {
      const hostEl = document.getElementById('redamp-studio-host');
      if (!hostEl) return;
      let transform = 'none';
      try { transform = getComputedStyle(hostEl).transform || 'none'; } catch (_) { return; }
      if (!transform || transform === 'none') return;
      // The YouTube-open slide leaves the host at translateY(110%). Measuring the
      // hole then parks the fixed player off-screen, and a size-only ResizeObserver
      // never hears the slide finish. Snap to the resting box before any pin.
      hostEl.style.transition = 'none';
      hostEl.style.transform = 'none';
      void hostEl.offsetWidth;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!hostEl.isConnected) return;
          if (document.documentElement.classList.contains('redamp-yt-open')) return;
          hostEl.style.transition = '';
          hostEl.style.transform = '';
        });
      });
    }

    let pinWatch = null;
    let pinWatchNodes = [];
    let pinWatchQueued = false;
    let pinMutSuspend = 0;

    function sameNodeList(a, b) {
      if (!a || !b || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    }
    function pinWatchTargets() {
      const nodes = [];
      const push = (n) => { if (n && nodes.indexOf(n) < 0) nodes.push(n); };
      push(document.getElementById('player'));
      push(document.querySelector('ytmusic-player'));
      push(document.getElementById('song-video'));
      const page = document.querySelector('ytmusic-player-page') || document.getElementById('player-page');
      if (page) push(page.querySelector('#content') || page);
      push(document.getElementById('movie_player'));
      const playerHost = document.querySelector('ytmusic-player#player, ytmusic-player, #player');
      if (playerHost && playerHost.shadowRoot) push(playerHost.shadowRoot);
      const movie = document.getElementById('movie_player');
      if (movie && movie.shadowRoot) push(movie.shadowRoot);
      return nodes;
    }
    function onPinTreeChanged() {
      if (pinMutSuspend || uiState.modeSwitching || ytGate.modeSwitching || ytPageOpen()) return;
      if (pinWatchQueued) return;
      pinWatchQueued = true;
      lastFitKey = '';
      sizeFixCount = 0;
      sizeFixKey = '';
      pinShift = { dx: 0, dy: 0 };
      pinShiftMode = '';
      requestAnimationFrame(() => {
        pinWatchQueued = false;
        if (pinMutSuspend || uiState.modeSwitching || ytGate.modeSwitching || ytPageOpen()) return;
        schedulePin(true);
        try { if (dsp.ensureLiveInput) dsp.ensureLiveInput(); } catch (_) {}
        try { armPinWatch(); } catch (_) {}
      });
    }
    disconnectPinWatch = function () {
      if (pinWatch) {
        try { pinWatch.disconnect(); } catch (_) {}
        pinWatch = null;
      }
      pinWatchNodes = [];
      pinWatchQueued = false;
    };
    armPinWatch = function () {
      if (uiState.modeSwitching || ytGate.modeSwitching) return;
      if (typeof MutationObserver !== 'function') return;
      const targets = pinWatchTargets();
      if (pinWatch && sameNodeList(pinWatchNodes, targets)) return;
      if (pinWatch) {
        try { pinWatch.disconnect(); } catch (_) {}
      }
      pinWatchNodes = targets;
      if (!targets.length) {
        pinWatch = null;
        return;
      }
      pinWatch = new MutationObserver(onPinTreeChanged);
      for (let i = 0; i < targets.length; i++) {
        try { pinWatch.observe(targets[i], { childList: true }); } catch (_) {}
      }
    };
    invalidatePinCache = function () {
      paneGuardToken += 1;
      pinShift = { dx: 0, dy: 0 };
      pinShiftMode = '';
      sizeFixCount = 0;
      sizeFixKey = '';
      pinObserveCheck = false;
      lastFitKey = '';
      lastLayoutSig = '';
      lastPaneRect = null;
      lastViewKey = '';
      paneTouched.forEach((el) => {
        if (!el) return;
        el.__redampBoxWatch = false;
        if (el.__redampBoxRo) {
          try { el.__redampBoxRo.disconnect(); } catch (_) {}
          el.__redampBoxRo = null;
        }
      });
    };
    finishAppViewReturn = function () {
      try { settleStudioHost(); } catch (_) {}
      if (!(uiState.modeSwitching || ytGate.modeSwitching)) schedulePin(true);
      try { if (dsp.ensureLiveInput) dsp.ensureLiveInput(); } catch (_) {}
    };

    layoutVidPane = function layoutVidPaneNow(force) {
      if (modePhase === 'cover' || modePhase === 'reveal') return;
      if ((uiState.modeSwitching || ytGate.modeSwitching) && force !== true && !ytPageOpen()) return;
      const open = ytPageOpen();
      if (open) {
        if (paneActive) {
          paneActive = false;
          paneGuardToken += 1;
          pinShift = { dx: 0, dy: 0 };
          pinShiftMode = '';
          sizeFixCount = 0;
          sizeFixKey = '';
          pinObserveCheck = false;
          clearPaneInline();
          applyPaneClip(null);
          lastFitKey = '';
          lastLayoutSig = '';
          lastPaneRect = null;
          lastViewKey = '';
          vidDock.style.visibility = 'hidden';
          try { window.dispatchEvent(new Event('resize')); } catch (_) {}
        }
        return;
      }
      if (force) {
        lastFitKey = '';
        sizeFixCount = 0;
        sizeFixKey = '';
      }
      try { settleStudioHost(); } catch (_) {}
      paneActive = true;
      const { w, h } = desiredPane();
      const viewKey = `${window.innerWidth}x${window.innerHeight}`;
      if (!force && lastPaneRect && lastViewKey === viewKey && lastPaneRect.width === w && lastPaneRect.height === h) {
        const pinned = playerShell();
        const originLeft = px(lastPaneRect.left + pinShift.dx);
        const originTop = px(lastPaneRect.top + pinShift.dy);
        if (pinned
          && pinned.style.left === originLeft
          && pinned.style.top === originTop
          && pinned.style.width === px(lastPaneRect.width)
          && pinned.style.height === px(lastPaneRect.height)
          && pinned.style.visibility !== 'hidden'
          && pinned.style.getPropertyPriority('left') === 'important') {
          if (playerBoxDrifted(lastPaneRect.width, lastPaneRect.height) && sizeFixCount < 3) {
            fillPlayerContents(pinned, lastPaneRect);
            fitMoviePlayer(lastPaneRect.width, lastPaneRect.height);
          }
          if (pinObserveCheck) {
            pinObserveCheck = false;
            correctPanePosition(pinned, lastPaneRect, 2, 0.5, paneGuardToken);
          }
          let vid = '';
          try { vid = api.readNowPlaying().videoId || ''; } catch (_) {}
          const caption = vid ? 'YouTube' : 'No track yet';
          if (vidCaption.textContent !== caption) vidCaption.textContent = caption;
          watchPinnedPlayer(pinned);
          return;
        }
      }
      const rootStyle = document.documentElement.style;
      rootStyle.setProperty('--redamp-pane-w', `${w}px`);
      rootStyle.setProperty('--redamp-pane-h', `${h}px`);
      let left = 12;
      let top = 12;
      if (uiState.miniMode) {
        miniVidSlot.style.width = `${w}px`;
        miniVidSlot.style.height = `${h + PANE_STRIP}px`;
        document.documentElement.style.setProperty('--redamp-dock-block', '16px');
        const slot = miniVidSlot.getBoundingClientRect();
        if (slot.width < 8 || slot.height < 8) return;
        left = Math.round(slot.left);
        top = Math.round(slot.top);
      } else if (uiState.vizFullscreen) {
        document.documentElement.style.setProperty('--redamp-dock-block', '16px');
        left = Math.max(8, Math.round(window.innerWidth - w - 16));
        top = Math.max(8, Math.round(window.innerHeight - h - PANE_STRIP - 16));
      } else {
        dockVideoSlot.style.width = `${w}px`;
        dockVideoSlot.style.height = `${h + PANE_STRIP}px`;
        const slot = dockVideoSlot.getBoundingClientRect();
        if (slot.width < 8 || slot.height < 8) return;
        left = Math.round(slot.left);
        top = Math.round(slot.top);
        const dockH = Math.round(dock.getBoundingClientRect().height) || (h + PANE_STRIP + 16);
        document.documentElement.style.setProperty('--redamp-dock-block', `${dockH}px`);
      }
      const layoutSig = `${left},${top},${w},${h},${uiState.miniMode ? 1 : 0},${uiState.vizFullscreen ? 1 : 0}`;
      if (!force && layoutSig === lastLayoutSig && lastPaneRect) {
        const shellEl = playerShell();
        const originLeft = px(lastPaneRect.left + pinShift.dx);
        const originTop = px(lastPaneRect.top + pinShift.dy);
        const drifted = !shellEl
          || shellEl.style.left !== originLeft
          || shellEl.style.top !== originTop
          || shellEl.style.width !== px(lastPaneRect.width)
          || shellEl.style.height !== px(lastPaneRect.height)
          || shellEl.style.visibility === 'hidden';
        if (drifted && shellEl) {
          releaseAncestors(shellEl);
          pinPlayerShell(shellEl, lastPaneRect);
        } else if (shellEl && playerBoxDrifted(lastPaneRect.width, lastPaneRect.height) && sizeFixCount < 3) {
          fillPlayerContents(shellEl, lastPaneRect);
          fitMoviePlayer(lastPaneRect.width, lastPaneRect.height);
        }
        if (shellEl && pinObserveCheck) {
          pinObserveCheck = false;
          correctPanePosition(shellEl, lastPaneRect, 2, 0.5, paneGuardToken);
        }
        lastViewKey = viewKey;
        if (shellEl) watchPinnedPlayer(shellEl);
        let vid = '';
        try { vid = api.readNowPlaying().videoId || ''; } catch (_) {}
        const caption = vid ? 'YouTube' : 'No track yet';
        if (vidCaption.textContent !== caption) vidCaption.textContent = caption;
        return;
      }
      placeVidDock(left, top, w, h);
      const hole = vidHole.getBoundingClientRect();
      const rect = {
        left: Math.round(hole.left),
        top: Math.round(hole.top),
        width: Math.round(hole.width),
        height: Math.round(hole.height),
      };
      if (rect.width < 8 || rect.height < 8) return;
      rootStyle.setProperty('--redamp-pane-x', `${rect.left}px`);
      rootStyle.setProperty('--redamp-pane-y', `${rect.top}px`);
      rootStyle.setProperty('--redamp-pane-w', `${rect.width}px`);
      rootStyle.setProperty('--redamp-pane-h', `${rect.height}px`);
      lastLayoutSig = layoutSig;
      lastPaneRect = rect;
      lastViewKey = viewKey;
      applyPaneClip(rect);
      const shellEl = playerShell();
      if (shellEl) {
        releaseAncestors(shellEl);
        pinPlayerShell(shellEl, rect);
      }
      let vid = '';
      try { vid = api.readNowPlaying().videoId || ''; } catch (_) {}
      const caption = vid ? 'YouTube' : 'No track yet';
      if (vidCaption.textContent !== caption) vidCaption.textContent = caption;
    };

    let pinRaf = 0;
    let pinForce = false;
    function schedulePin(force) {
      if ((uiState.modeSwitching || ytGate.modeSwitching) && force !== true) return;
      if (force === true) pinForce = true;
      if (pinRaf) return;
      pinRaf = requestAnimationFrame(() => {
        pinRaf = 0;
        const useForce = pinForce;
        pinForce = false;
        pinMutSuspend += 1;
        try { layoutVidPane(useForce); } catch (_) {}
        try { armPinWatch(); } catch (_) {}
        if (useForce) {
          try { if (dsp.ensureLiveInput) dsp.ensureLiveInput(); } catch (_) {}
        }
        requestAnimationFrame(() => { pinMutSuspend = Math.max(0, pinMutSuspend - 1); });
      });
    }
    function watchPinnedPlayer(shellEl) {
      if (!shellEl || typeof ResizeObserver !== 'function') return;
      if (!shellEl.__redampBoxWatch) {
        shellEl.__redampBoxWatch = true;
        const ro = new ResizeObserver(() => {
          pinObserveCheck = true;
          schedulePin();
        });
        shellEl.__redampBoxRo = ro;
        ro.observe(shellEl);
      }
      const mp = findMoviePlayer(shellEl);
      if (mp && mp !== shellEl && !mp.__redampBoxWatch && shellEl.__redampBoxRo) {
        mp.__redampBoxWatch = true;
        shellEl.__redampBoxRo.observe(mp);
      }
    }
    function pinOnMediaEvent(e) {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      let video = null;
      for (let i = 0; i < path.length; i++) {
        if (path[i] && path[i].tagName === 'VIDEO') { video = path[i]; break; }
      }
      if (!video) return;
      if (e.type === 'loadstart' || e.type === 'emptied') {
        lastFitKey = '';
        sizeFixCount = 0;
        sizeFixKey = '';
        pinShift = { dx: 0, dy: 0 };
        pinShiftMode = '';
        schedulePin(true);
        try { armPinWatch(); } catch (_) {}
        return;
      }
      pinObserveCheck = true;
      schedulePin();
    }
    ['loadstart', 'loadeddata', 'playing', 'emptied'].forEach((name) => {
      document.addEventListener(name, pinOnMediaEvent, true);
    });
    window.addEventListener('resize', () => schedulePin(true));
    if (typeof ResizeObserver === 'function') {
      const holeObserver = new ResizeObserver(() => schedulePin(true));
      holeObserver.observe(vidHole);
      holeObserver.observe(dockVideoSlot);
      holeObserver.observe(miniVidSlot);
    }

    function relayoutPaneSoon() {
      schedulePin();
    }

    notifyUser = (msg) => showToast(msg);
    syncYtUi = () => {
      const open = ytPageOpen();
      if (ytToggleBtn) ytToggleBtn.classList.toggle('on', ytGate.manual);
      if (miniYtBtn) miniYtBtn.classList.toggle('active', ytGate.manual);
      if (ytBarMsg) {
        ytBarMsg.textContent = ytGate.adLatched
          ? 'Ad playing - back to RedAmp when it ends'
          : 'YouTube Music';
      }
      if (!open) syncLoginState();
      if (open && uiState.miniMode) {
        ytGate.resumeMini = true;
        ytGate.resumePin = uiState.miniAlwaysOnTop;
        setMiniMode(false);
      } else if (!open && ytGate.resumeMini) {
        ytGate.resumeMini = false;
        const pin = Boolean(ytGate.resumePin);
        ytGate.resumePin = false;
        setMiniMode(true);
        if (pin && miniPinBtn) {
          uiState.miniAlwaysOnTop = true;
          miniPinBtn.classList.add('active');
          postRustIpc({ cmd: 'win_always_on_top', enabled: true });
        }
      }
      renderDspUI();
    };

    renderDspUI();
    renderVolumeUI();
    navigateTo({ type: 'home', browseId: 'FEmusic_home', params: '', title: 'Home' });
    wakeVisualizer();
    schedulePin(true);
    try { armPinWatch(); } catch (_) {}
    applyYtGate();
    startAdWatch();
    postRustIpc({ cmd: 'nav_ok' });
    armBootIntro();
  }

  function boot() {
    try { dsp.scanForMedia(); } catch (_) {}
    try { mountApp(); } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
