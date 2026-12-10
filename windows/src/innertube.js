// RedAmp 1.0.0 InnerTube bridge. Runs on music.youtube.com so playback stays on YouTube's origin.
// Runs inside https://music.youtube.com so Google cookies, DRM, Premium quality & anti-bot tokens work 100% natively.
(function () {
  if (location.hostname !== 'music.youtube.com') return;

  const REDAMP = (window.__REDAMP__ = window.__REDAMP__ || {});

  // ── Cookie & SAPISIDHASH Signer (Web Crypto SHA-1) ──────────────────────
  function getCookie(name) {
    const parts = (document.cookie || '').split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx === -1) continue;
      if (part.slice(0, idx).trim() === name) {
        return decodeURIComponent(part.slice(idx + 1).trim());
      }
    }
    return '';
  }

  async function buildSapisidHash() {
    const sapisid = getCookie('SAPISID') || getCookie('__Secure-3PAPISID') || getCookie('__Secure-1PAPISID');
    if (!sapisid || !window.crypto?.subtle) return null;
    const ts = Math.floor(Date.now() / 1000);
    const origin = 'https://music.youtube.com';
    const raw = `${ts} ${sapisid} ${origin}`;
    const hashBuf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(raw));
    const hex = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `SAPISIDHASH ${ts}_${hex}`;
  }

  function getYtConfig() {
    try {
      const cfg = window.ytcfg;
      if (!cfg || typeof cfg.get !== 'function') return null;
      const apiKey = cfg.get('INNERTUBE_API_KEY');
      const context = cfg.get('INNERTUBE_CONTEXT');
      if (!apiKey || !context) return null;
      return {
        apiKey,
        context,
        authUser: String(cfg.get('SESSION_INDEX') ?? '0'),
        visitorData: cfg.get('VISITOR_DATA') || context?.client?.visitorData || '',
        loggedIn: Boolean(cfg.get('LOGGED_IN')) || Boolean(getCookie('SAPISID') || getCookie('__Secure-3PAPISID')),
      };
    } catch (_) {
      return null;
    }
  }

  async function waitForYtConfig(timeoutMs = 7000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const cfg = getYtConfig();
      if (cfg) return cfg;
      await new Promise((r) => setTimeout(r, 80));
    }
    return getYtConfig();
  }

  // ── Core InnerTube JSON POST (Bounded 60-Entry Cache) ─────────────────
  const responseCache = new Map();
  const CACHE_TTL_MS = 120_000;
  const MAX_CACHE_ENTRIES = 60;

  function cacheSet(key, data) {
    if (responseCache.has(key)) responseCache.delete(key);
    responseCache.set(key, { ts: Date.now(), data });
    while (responseCache.size > MAX_CACHE_ENTRIES) {
      const oldest = responseCache.keys().next().value;
      responseCache.delete(oldest);
    }
  }

  function invalidateCachePrefix(prefix) {
    for (const k of Array.from(responseCache.keys())) {
      if (k.startsWith(prefix)) responseCache.delete(k);
    }
  }

  async function callInnerTube(endpoint, body, cacheKey = null, forceRefresh = false) {
    if (cacheKey && !forceRefresh) {
      const hit = responseCache.get(cacheKey);
      if (hit && Date.now() - hit.ts < CACHE_TTL_MS) return hit.data;
    }

    const cfg = await waitForYtConfig();
    if (!cfg) throw new Error('YouTube Music session is still initializing');

    const headers = {
      'Content-Type': 'application/json',
      'X-Origin': 'https://music.youtube.com',
      'X-Goog-AuthUser': cfg.authUser,
      'X-Youtube-Client-Name': '67',
      'X-Youtube-Client-Version': cfg.context?.client?.clientVersion || '1.20250101.01.00',
    };
    if (cfg.visitorData) headers['X-Goog-Visitor-Id'] = cfg.visitorData;

    const auth = await buildSapisidHash();
    // No SAPISID (guest) means no Authorization header. The call still goes out with the page cookies.
    if (auth) headers['Authorization'] = auth;

    const fetchOpts = {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({ context: cfg.context, ...body }),
    };
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      fetchOpts.signal = AbortSignal.timeout(15_000);
    }
    const res = await fetch(`/youtubei/v1/${endpoint}?key=${encodeURIComponent(cfg.apiKey)}&prettyPrint=false`, fetchOpts);
    if (!res.ok) throw new Error(`InnerTube ${endpoint} failed (${res.status})`);
    const data = await res.json();

    if (cacheKey) cacheSet(cacheKey, data);
    return data;
  }

  // ── Resilient JSON Extraction Helpers ───────────────────────────────────
  function runsText(obj) {
    if (!obj) return '';
    if (typeof obj === 'string') return obj;
    if (typeof obj.simpleText === 'string') return obj.simpleText;
    if (Array.isArray(obj.runs)) return obj.runs.map((r) => r.text || '').join('');
    return '';
  }

  function bestThumb(thumbObj) {
    const arr =
      thumbObj?.musicThumbnailRenderer?.thumbnail?.thumbnails ||
      thumbObj?.thumbnail?.thumbnails ||
      thumbObj?.thumbnails ||
      (Array.isArray(thumbObj) ? thumbObj : []);
    if (!arr || arr.length === 0) return '';
    const last = arr[arr.length - 1];
    return last?.url || arr[0]?.url || '';
  }

  function isDurationStr(s) {
    return /^\d{1,2}:\d{2}(:\d{2})?$/.test((s || '').trim());
  }

  function extractWatchEndpoint(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (Array.isArray(obj)) {
      for (const el of obj) {
        const hit = extractWatchEndpoint(el);
        if (hit) return hit;
      }
      return null;
    }
    if (obj.watchEndpoint?.videoId) return obj.watchEndpoint;
    if (obj.watchPlaylistEndpoint?.playlistId) return obj.watchPlaylistEndpoint;
    if (obj.navigationEndpoint?.watchEndpoint?.videoId) return obj.navigationEndpoint.watchEndpoint;
    if (obj.navigationEndpoint?.watchPlaylistEndpoint?.playlistId) return obj.navigationEndpoint.watchPlaylistEndpoint;
    if (obj.playNavigationEndpoint?.watchEndpoint?.videoId) return obj.playNavigationEndpoint.watchEndpoint;
    if (obj.playNavigationEndpoint?.watchPlaylistEndpoint?.playlistId) return obj.playNavigationEndpoint.watchPlaylistEndpoint;
    if (obj.musicPlayButtonRenderer?.playNavigationEndpoint) {
      const hit = extractWatchEndpoint(obj.musicPlayButtonRenderer.playNavigationEndpoint);
      if (hit) return hit;
    }
    if (obj.buttonRenderer) {
      const hit = extractWatchEndpoint(obj.buttonRenderer.navigationEndpoint || obj.buttonRenderer.command);
      if (hit) return hit;
    }
    if (obj.playButton) {
      const hit = extractWatchEndpoint(obj.playButton);
      if (hit) return hit;
    }
    if (obj.startRadioButton) {
      const hit = extractWatchEndpoint(obj.startRadioButton);
      if (hit) return hit;
    }
    const overlayBtn = obj.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint;
    if (overlayBtn?.watchEndpoint?.videoId) return overlayBtn.watchEndpoint;
    if (overlayBtn?.watchPlaylistEndpoint?.playlistId) return overlayBtn.watchPlaylistEndpoint;
    return null;
  }

  function extractBrowseEndpoint(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (obj.browseEndpoint?.browseId) return obj.browseEndpoint;
    if (obj.navigationEndpoint?.browseEndpoint?.browseId) return obj.navigationEndpoint.browseEndpoint;
    return null;
  }

  function parseResponsiveListItem(r) {
    if (!r) return null;
    const cols = r.flexColumns || [];
    const titleRuns = cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text;
    const subRuns = cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text;
    const thirdRuns = cols[2]?.musicResponsiveListItemFlexColumnRenderer?.text;

    const title = runsText(titleRuns).trim();
    if (!title) return null;

    let subtitle = runsText(subRuns).trim();
    let duration = '';

    // Check fixed columns for duration
    for (const fc of r.fixedColumns || []) {
      const txt = runsText(fc?.musicResponsiveListItemFixedColumnRenderer?.text).trim();
      if (isDurationStr(txt)) {
        duration = txt;
        break;
      }
    }
    // Check subtitle segments for trailing duration (e.g. "Artist • Album • 3:42")
    if (!duration && subtitle) {
      const segs = subtitle.split(' • ').map((s) => s.trim()).filter(Boolean);
      if (segs.length > 1 && isDurationStr(segs[segs.length - 1])) {
        duration = segs.pop();
        subtitle = segs.join(' • ');
      }
    }
    if (!subtitle && thirdRuns) subtitle = runsText(thirdRuns).trim();

    // Extract videoId / playlistId / browseId
    const playEp =
      extractWatchEndpoint(r) ||
      extractWatchEndpoint(titleRuns?.runs?.[0]) ||
      extractWatchEndpoint(r.playlistItemData ? { watchEndpoint: { videoId: r.playlistItemData.videoId } } : null);

    const browseEp =
      extractBrowseEndpoint(r) ||
      extractBrowseEndpoint(titleRuns?.runs?.[0]);

    const videoId = playEp?.videoId || r.playlistItemData?.videoId || '';
    const playlistId = playEp?.playlistId || '';
    const browseId = browseEp?.browseId || '';
    const browseParams = browseEp?.params || '';

    const pageType =
      browseEp?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';

    let kind = 'song';
    if (!videoId && browseId) {
      if (pageType.includes('ARTIST') || browseId.startsWith('UC')) kind = 'artist';
      else if (pageType.includes('ALBUM') || browseId.startsWith('MPRE')) kind = 'album';
      else kind = 'playlist';
    } else if (!videoId && playlistId) {
      kind = 'playlist';
    }

    // Extract Artist & Album links from flex columns for right-click / context menu navigation
    let artistBrowseId = '', artistName = '';
    let albumBrowseId = '', albumName = '';
    for (const runGroup of [subRuns?.runs, thirdRuns?.runs]) {
      if (!Array.isArray(runGroup)) continue;
      for (const run of runGroup) {
        const ep = run?.navigationEndpoint?.browseEndpoint;
        if (!ep?.browseId) continue;
        const pt = ep.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';
        if (!artistBrowseId && (pt.includes('ARTIST') || ep.browseId.startsWith('UC'))) {
          artistBrowseId = ep.browseId;
          artistName = (run.text || '').trim();
        } else if (!albumBrowseId && (pt.includes('ALBUM') || ep.browseId.startsWith('MPRE'))) {
          albumBrowseId = ep.browseId;
          albumName = (run.text || '').trim();
        }
      }
    }

    const thumb = bestThumb(r.thumbnail);
    const indexText = runsText(r.index).trim();

    return {
      id: videoId || browseId || playlistId || title,
      kind,
      title,
      subtitle,
      duration,
      indexText,
      thumbnail: thumb,
      videoId,
      playlistId,
      browseId,
      browseParams,
      artistBrowseId,
      artistName,
      albumBrowseId,
      albumName,
      isRound: kind === 'artist',
    };
  }

  function parseTwoRowItem(r) {
    if (!r) return null;
    const title = runsText(r.title).trim();
    if (!title) return null;
    const subtitle = runsText(r.subtitle).trim();
    const thumb = bestThumb(r.thumbnailRenderer || r.thumbnail);

    const playEp = extractWatchEndpoint(r);
    const browseEp = extractBrowseEndpoint(r);

    const videoId = playEp?.videoId || '';
    const playlistId = playEp?.playlistId || '';
    const browseId = browseEp?.browseId || '';
    const browseParams = browseEp?.params || '';
    const pageType =
      browseEp?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || '';

    let kind = 'playlist';
    if (pageType.includes('ARTIST') || browseId.startsWith('UC')) kind = 'artist';
    else if (pageType.includes('ALBUM') || browseId.startsWith('MPRE')) kind = 'album';
    else if (videoId && !browseId) kind = 'song';

    const aspect = r.aspectRatio || '';
    return {
      id: videoId || browseId || playlistId || title,
      kind,
      title,
      subtitle,
      duration: '',
      thumbnail: thumb,
      videoId,
      playlistId,
      browseId,
      browseParams,
      isRound: kind === 'artist',
      isWide: aspect.includes('16_9'),
    };
  }

  function parseCardShelf(r) {
    if (!r) return null;
    const title = runsText(r.title).trim();
    if (!title) return null;
    const subtitle = runsText(r.subtitle).trim();
    const thumb = bestThumb(r.thumbnail);
    const playEp =
      extractWatchEndpoint(r.buttons?.[0]?.buttonRenderer?.command) ||
      extractWatchEndpoint(r.onTap) ||
      extractWatchEndpoint(r);
    const browseEp = extractBrowseEndpoint(r.onTap) || extractBrowseEndpoint(r.title?.runs?.[0]);

    const videoId = playEp?.videoId || '';
    const playlistId = playEp?.playlistId || '';
    const browseId = browseEp?.browseId || '';
    const kind = videoId ? 'song' : browseId.startsWith('UC') ? 'artist' : browseId.startsWith('MPRE') ? 'album' : 'playlist';

    const subItems = [];
    for (const c of r.contents || []) {
      if (c.musicResponsiveListItemRenderer) {
        const it = parseResponsiveListItem(c.musicResponsiveListItemRenderer);
        if (it) subItems.push(it);
      }
    }

    return {
      hero: {
        id: videoId || browseId || playlistId || title,
        kind,
        title,
        subtitle,
        thumbnail: thumb,
        videoId,
        playlistId,
        browseId,
        isRound: kind === 'artist',
      },
      subItems,
    };
  }

  function parseNavigationButton(r) {
    if (!r) return null;
    const title = runsText(r.buttonText).trim();
    const browseEp = r.clickCommand?.browseEndpoint;
    if (!title || !browseEp?.browseId) return null;
    const stripeInt = r.solid?.leftStripeColor;
    let color = '#FF1744';
    if (typeof stripeInt === 'number') {
      const hex = (stripeInt >>> 0).toString(16).padStart(8, '0').slice(2);
      color = `#${hex}`;
    }
    return {
      id: browseEp.browseId + (browseEp.params || ''),
      kind: 'mood',
      title,
      color,
      browseId: browseEp.browseId,
      browseParams: browseEp.params || '',
    };
  }

  function collectChips(root) {
    const chips = [];
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== 'object') continue;
      if (node.chipCloudChipRenderer) {
        const c = node.chipCloudChipRenderer;
        const label = runsText(c.text).trim();
        const ep = c.navigationEndpoint?.browseEndpoint || c.navigationEndpoint?.searchEndpoint;
        if (label && ep) {
          chips.push({
            label,
            selected: Boolean(c.isSelected),
            browseId: ep.browseId || '',
            params: ep.params || '',
            query: ep.query || '',
          });
        }
        continue;
      }
      if (Array.isArray(node)) {
        for (let i = node.length - 1; i >= 0; i--) stack.push(node[i]);
      } else {
        for (const k of Object.keys(node)) {
          if (k === 'responseContext' || k === 'trackingParams') continue;
          stack.push(node[k]);
        }
      }
    }
    return chips;
  }

  function parseShelvesFromResponse(data) {
    const shelves = [];
    const seenKeys = new Set();
    let heroCard = null;
    let continuation = '';

    function captureContinuation(node) {
      if (continuation || !node || typeof node !== 'object') return;
      const nextTok =
        node.continuations?.[0]?.nextContinuationData?.continuation ||
        node.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token ||
        '';
      if (nextTok) continuation = nextTok;
    }

    function visit(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const item of node) visit(item);
        return;
      }

      captureContinuation(node);

      if (node.musicCardShelfRenderer) {
        const parsed = parseCardShelf(node.musicCardShelfRenderer);
        if (parsed) {
          heroCard = parsed.hero;
          if (parsed.subItems.length) {
            shelves.push({ title: 'Top Related', layout: 'list', items: parsed.subItems });
          }
        }
        return;
      }

      if (node.musicCarouselShelfRenderer) {
        const r = node.musicCarouselShelfRenderer;
        const header = r.header?.musicCarouselShelfBasicHeaderRenderer;
        const title = runsText(header?.title).trim() || 'Featured';
        const strapline = runsText(header?.strapline).trim();
        const items = [];
        let hasListItems = false;
        let hasMoods = false;

        for (const c of r.contents || []) {
          if (c.musicResponsiveListItemRenderer) {
            const it = parseResponsiveListItem(c.musicResponsiveListItemRenderer);
            if (it) { items.push(it); hasListItems = true; }
          } else if (c.musicTwoRowItemRenderer) {
            const it = parseTwoRowItem(c.musicTwoRowItemRenderer);
            if (it) items.push(it);
          } else if (c.musicNavigationButtonRenderer) {
            const it = parseNavigationButton(c.musicNavigationButtonRenderer);
            if (it) { items.push(it); hasMoods = true; }
          }
        }
        if (items.length) {
          const key = `car:${title}:${items.length}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            shelves.push({
              title,
              strapline,
              layout: hasMoods ? 'moods' : hasListItems ? 'quickpicks' : 'cards',
              items,
            });
          }
        }
        return;
      }

      if (node.musicShelfRenderer || node.musicShelfContinuation) {
        const r = node.musicShelfRenderer || node.musicShelfContinuation;
        captureContinuation(r);
        const title = runsText(r.title).trim() || 'Tracks';
        const items = [];
        for (const c of r.contents || []) {
          captureContinuation(c);
          if (c.musicResponsiveListItemRenderer) {
            const it = parseResponsiveListItem(c.musicResponsiveListItemRenderer);
            if (it) items.push(it);
          } else if (c.musicTwoRowItemRenderer) {
            const it = parseTwoRowItem(c.musicTwoRowItemRenderer);
            if (it) items.push(it);
          }
        }
        if (items.length) {
          shelves.push({ title, layout: 'list', items });
        }
        return;
      }

      if (node.musicPlaylistShelfRenderer || node.musicPlaylistShelfContinuation) {
        const r = node.musicPlaylistShelfRenderer || node.musicPlaylistShelfContinuation;
        captureContinuation(r);
        const shelfPid = r.playlistId || '';
        const items = [];
        for (const c of r.contents || []) {
          captureContinuation(c);
          if (c.musicResponsiveListItemRenderer) {
            const it = parseResponsiveListItem(c.musicResponsiveListItemRenderer);
            if (it) {
              if (!it.playlistId && shelfPid) it.playlistId = shelfPid;
              items.push(it);
            }
          }
        }
        if (items.length) {
          shelves.push({ title: 'Tracks', layout: 'list', playlistId: shelfPid, items });
        }
        return;
      }

      if (node.gridRenderer || node.gridContinuation) {
        const r = node.gridRenderer || node.gridContinuation;
        captureContinuation(r);
        const title = runsText(r.header?.gridHeaderRenderer?.title).trim() || 'Collection';
        const items = [];
        let hasMoods = false;
        for (const c of r.items || []) {
          captureContinuation(c);
          if (c.musicTwoRowItemRenderer) {
            const it = parseTwoRowItem(c.musicTwoRowItemRenderer);
            if (it) items.push(it);
          } else if (c.musicNavigationButtonRenderer) {
            const it = parseNavigationButton(c.musicNavigationButtonRenderer);
            if (it) { items.push(it); hasMoods = true; }
          }
        }
        if (items.length) {
          shelves.push({ title, layout: hasMoods ? 'moods' : 'grid', items });
        }
        return;
      }

      for (const k of Object.keys(node)) {
        if (k === 'responseContext' || k === 'trackingParams' || k === 'microformat') continue;
        visit(node[k]);
      }
    }

    visit(data);
    return { heroCard, shelves, chips: collectChips(data), continuation };
  }

  function parseDetailHeader(data) {
    let header = null;
    function visit(node) {
      if (header || !node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const x of node) visit(x);
        return;
      }
      const r =
        node.musicResponsiveHeaderRenderer ||
        node.musicDetailHeaderRenderer ||
        node.musicImmersiveHeaderRenderer ||
        node.musicVisualHeaderRenderer;
      if (r) {
        const title = runsText(r.title).trim();
        const subtitle = [runsText(r.straplineTextOne), runsText(r.subtitle), runsText(r.secondSubtitle)]
          .map((s) => s.trim())
          .filter(Boolean)
          .join(' · ');
        const desc = runsText(r.description?.musicDescriptionShelfRenderer?.description || r.description).trim();
        const thumb = bestThumb(r.thumbnail || r.foregroundThumbnail);
        const playEp =
          extractWatchEndpoint(r.playButton?.buttonRenderer?.navigationEndpoint) ||
          extractWatchEndpoint(r.buttons) ||
          extractWatchEndpoint(r);
        header = {
          title: title || 'Playlist',
          subtitle,
          description: desc,
          thumbnail: thumb,
          playlistId: playEp?.playlistId || '',
          videoId: playEp?.videoId || '',
        };
        return;
      }
      for (const k of Object.keys(node)) {
        if (k === 'responseContext' || k === 'trackingParams') continue;
        visit(node[k]);
      }
    }
    visit(data);
    return header;
  }

  function attachPlaylistContext(shelves, playlistId) {
    if (!playlistId) return;
    for (const shelf of shelves || []) {
      for (const it of shelf.items || []) {
        if (it.videoId && !it.playlistId) it.playlistId = playlistId;
      }
    }
  }

  // ── High-Level Data APIs ────────────────────────────────────────────────
  async function fetchBrowse(browseId, params = '', forceRefresh = false) {
    const body = { browseId };
    if (params) body.params = params;
    const cacheKey = `browse:${browseId}:${params}`;
    const data = await callInnerTube('browse', body, cacheKey, forceRefresh);
    const parsed = parseShelvesFromResponse(data);
    const header = parseDetailHeader(data);

    // Propagate album/playlist context so Next/Prev stays inside the album or playlist!
    const fallbackPid =
      header?.playlistId ||
      parsed.shelves.find((s) => s.playlistId)?.playlistId ||
      (browseId.startsWith('VL') ? browseId.slice(2) : '');
    attachPlaylistContext(parsed.shelves, fallbackPid);

    return { ...parsed, header, browseId, params, playlistId: fallbackPid };
  }

  async function fetchContinuation(endpoint, continuation, fallbackPlaylistId = '') {
    if (!continuation) return { shelves: [], continuation: '' };
    const data = await callInnerTube(endpoint, { continuation }, null, true);
    const parsed = parseShelvesFromResponse(data);
    attachPlaylistContext(parsed.shelves, fallbackPlaylistId);
    return parsed;
  }

  async function fetchSearch(query, params = '') {
    const body = { query };
    if (params) body.params = params;
    const data = await callInnerTube('search', body, `search:${query}:${params}`, false);
    return parseShelvesFromResponse(data);
  }

  async function fetchSearchSuggestions(input) {
    const q = (input || '').trim();
    if (!q) return [];
    const data = await callInnerTube('music/get_search_suggestions', { input: q }, `sug:${q.toLowerCase()}`, false);
    const suggestions = [];
    const seen = new Set();

    function visit(node) {
      if (!node || typeof node !== 'object' || suggestions.length >= 8) return;
      if (Array.isArray(node)) {
        for (const x of node) visit(x);
        return;
      }
      if (node.searchSuggestionRenderer) {
        const txt = runsText(node.searchSuggestionRenderer.suggestion).trim();
        if (txt && !seen.has(txt.toLowerCase())) {
          seen.add(txt.toLowerCase());
          suggestions.push({ type: 'query', text: txt });
        }
        return;
      }
      if (node.musicResponsiveListItemRenderer) {
        const it = parseResponsiveListItem(node.musicResponsiveListItemRenderer);
        if (it && !seen.has(it.title.toLowerCase())) {
          seen.add(it.title.toLowerCase());
          suggestions.push({ type: 'item', text: it.title, item: it });
        }
        return;
      }
      for (const k of Object.keys(node)) {
        if (k === 'responseContext' || k === 'trackingParams') continue;
        visit(node[k]);
      }
    }
    visit(data);
    return suggestions;
  }

  async function fetchQueueAndLyricsTab(videoId, playlistId = '') {
    if (!videoId) return { queue: [], lyricsBrowseId: '' };
    const body = { videoId, isAudioOnly: true, enablePersistentPlaylistPanel: true };
    if (playlistId) body.playlistId = playlistId;
    const data = await callInnerTube('next', body, `next:${videoId}:${playlistId}`, false);

    const queue = [];
    let lyricsBrowseId = '';

    function visit(node) {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const x of node) visit(x);
        return;
      }
      if (node.playlistPanelVideoRenderer) {
        const p = node.playlistPanelVideoRenderer;
        const vid = p.videoId || p.navigationEndpoint?.watchEndpoint?.videoId || '';
        const title = runsText(p.title).trim();
        if (vid && title) {
          queue.push({
            id: vid,
            kind: 'song',
            videoId: vid,
            playlistId: p.navigationEndpoint?.watchEndpoint?.playlistId || playlistId,
            title,
            subtitle: runsText(p.shortBylineText || p.longBylineText).trim(),
            duration: runsText(p.lengthText).trim(),
            thumbnail: bestThumb(p.thumbnail),
            selected: Boolean(p.selected),
          });
        }
        return;
      }
      if (node.tabRenderer?.endpoint?.browseEndpoint?.browseId) {
        const t = (node.tabRenderer.title || '').toLowerCase();
        if (t.includes('lyric')) {
          lyricsBrowseId = node.tabRenderer.endpoint.browseEndpoint.browseId;
        }
      }
      for (const k of Object.keys(node)) {
        if (k === 'responseContext' || k === 'trackingParams') continue;
        visit(node[k]);
      }
    }
    visit(data);
    return { queue, lyricsBrowseId };
  }

  async function fetchLyrics(lyricsBrowseId) {
    if (!lyricsBrowseId) return { text: '', source: '' };
    const data = await callInnerTube('browse', { browseId: lyricsBrowseId }, `lyrics:${lyricsBrowseId}`, false);
    let text = '';
    let source = '';
    function visit(node) {
      if (text || !node || typeof node !== 'object') return;
      if (Array.isArray(node)) {
        for (const x of node) visit(x);
        return;
      }
      if (node.musicDescriptionShelfRenderer) {
        text = runsText(node.musicDescriptionShelfRenderer.description).trim();
        source = runsText(node.musicDescriptionShelfRenderer.footer).trim();
        return;
      }
      for (const k of Object.keys(node)) visit(node[k]);
    }
    visit(data);
    return { text, source };
  }

  // ── Official Hidden Player Playback & Account Bridge ────────────────────
  function getYtmBar() { return document.querySelector('ytmusic-player-bar'); }

  function clickYtmSelector(selectors) {
    const bar = getYtmBar() || document;
    for (const sel of selectors) {
      const el = bar.querySelector(sel);
      if (el) { el.click(); return true; }
    }
    return false;
  }

  function playItem(item) {
    if (!item) return false;
    const app = document.querySelector('ytmusic-app');
    let endpoint = null;

    if (item.videoId) {
      const watchEndpoint = { videoId: item.videoId };
      if (item.playlistId) watchEndpoint.playlistId = item.playlistId;
      endpoint = { watchEndpoint };
    } else if (item.playlistId) {
      endpoint = { watchPlaylistEndpoint: { playlistId: item.playlistId } };
    }

    if (endpoint && app) {
      app.dispatchEvent(new CustomEvent('yt-navigate', {
        bubbles: true,
        composed: true,
        detail: { endpoint },
      }));
      return true;
    }

    // Fallback: direct player API
    const mp = document.getElementById('movie_player');
    if (mp && item.videoId && typeof mp.loadVideoById === 'function') {
      mp.loadVideoById(item.videoId);
      return true;
    }
    return false;
  }

  function getCurrentVideoId() {
    try {
      const mp = document.getElementById('movie_player');
      const vd = mp?.getVideoData?.();
      if (vd?.video_id) return vd.video_id;
    } catch (_) {}
    const params = new URLSearchParams(location.search);
    return params.get('v') || '';
  }

  function getCurrentPlaylistId() {
    try {
      const mp = document.getElementById('movie_player');
      if (typeof mp?.getPlaylistId === 'function') {
        const id = mp.getPlaylistId();
        if (id) return id;
      }
    } catch (_) {}
    const params = new URLSearchParams(location.search);
    return params.get('list') || '';
  }

  function readNowPlaying() {
    const ms = navigator.mediaSession?.metadata;
    const bar = getYtmBar();
    const domTitle = bar?.querySelector('.title.ytmusic-player-bar')?.textContent?.trim() || '';
    const domArtist = bar?.querySelector('.byline.ytmusic-player-bar')?.textContent?.trim() || '';
    const domArt = bar?.querySelector('img.image.ytmusic-player-bar')?.src || '';

    let mpTitle = '', mpAuthor = '';
    try {
      const vd = document.getElementById('movie_player')?.getVideoData?.();
      mpTitle = vd?.title || '';
      mpAuthor = vd?.author || '';
    } catch (_) {}

    const title = (ms?.title || domTitle || mpTitle || 'Ready to Play').trim();
    const artist = (ms?.artist || domArtist || mpAuthor || 'Pick any track to start').trim();
    const art =
      (ms?.artwork && ms.artwork.length > 0 ? ms.artwork[ms.artwork.length - 1].src : '') ||
      domArt ||
      '';

    const likeBtn = bar?.querySelector('ytmusic-like-button-renderer #button-shape-like button, .like button');
    const liked = likeBtn?.getAttribute('aria-pressed') === 'true';

    const shuffleBtn = bar?.querySelector('.shuffle button, tp-yt-paper-icon-button.shuffle');
    const shuffleOn = shuffleBtn?.getAttribute('aria-pressed') === 'true';

    const repeatBtn = bar?.querySelector('.repeat button, tp-yt-paper-icon-button.repeat');
    const repeatTitle = (repeatBtn?.getAttribute('title') || repeatBtn?.getAttribute('aria-label') || '').toLowerCase();
    const repeatOn = repeatTitle.includes('one') || repeatTitle.includes('all') || repeatBtn?.getAttribute('aria-pressed') === 'true';

    return {
      title,
      artist,
      art,
      liked,
      shuffleOn,
      repeatOn,
      videoId: getCurrentVideoId(),
      playlistId: getCurrentPlaylistId(),
    };
  }

  function isSignedIn() {
    const cfg = getYtConfig();
    if (cfg) return cfg.loggedIn;
    return Boolean(getCookie('SAPISID') || getCookie('__Secure-3PAPISID'));
  }

  function clearCache() {
    responseCache.clear();
  }

  REDAMP.api = {
    fetchBrowse,
    fetchContinuation,
    fetchSearch,
    fetchSearchSuggestions,
    fetchQueueAndLyricsTab,
    fetchLyrics,
    playItem,
    clickYtmSelector,
    readNowPlaying,
    isSignedIn,
    clearCache,
    invalidateCachePrefix,
  };
})();
