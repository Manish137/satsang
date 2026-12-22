/* ==========================================================================
   Satsang — Official Art of Living Prayers, Chants & Bhajans
   Zero ads · Zero login · Zero running cost · Official YouTube Embed Player
   ========================================================================== */
(() => {
  'use strict';

  const STORAGE = {
    DAILY: 'satsang.dailyList.v1',
    LAST_PLAYED: 'satsang.lastPlayed.v1',
    PREFS: 'satsang.prefs.v1',
    EXTRA_ITEMS: 'satsang.extraItems.v1',
    OFFLINE_MAP: 'satsang.offlineMap.v1',
    BASE_CATALOG: 'satsang.baseCatalog.v1',
  };

  const REMOTE_CATALOG_URL = 'https://manish137.github.io/satsang/data/catalog.json';
  const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
  const AUDIO_CACHE_NAME = 'satsang-official-audio-v1';

  const DEFAULT_PREFS = {
    theme: 'morning',
    loopOne: false,
    playerMode: 'video',
    weeklyAutoUpdate: true,
    youtubeApiKey: '',
    lastUpdateCheckAt: 0,
  };

  const state = {
    catalog: null,
    items: [],
    itemById: new Map(),
    sections: [],
    dailyList: [],
    lastPlayed: null,
    prefs: { ...DEFAULT_PREFS },
    offlineMap: {}, // { [id]: { url, savedAt } }

    activeSection: 'all', // 'all' | 'daily' | section.id
    searchQuery: '',

    // Playback state
    currentItem: null,
    isPlaying: false,
    queueIds: [],
    queueIndex: -1,
    usingOfflineAudio: false,
    ytApiReady: false,
    ytPlayer: null,
    ytPlayerReady: false,
    pendingVideo: null,
    progressTimer: null,
    lastSavedSecond: -1,

    // Sleep timer
    sleepMode: null, // null | 'minutes' | 'end'
    sleepEndsAt: 0,
    sleepInterval: null,

    // Toast
    toastTimer: null,
  };

  // DOM references
  const $ = (id) => document.getElementById(id);
  const el = {
    brandHome: $('brand-home'),
    btnTheme: $('btn-theme-toggle'),
    btnSettings: $('btn-settings'),
    metaTheme: $('meta-theme-color'),
    searchInput: $('search-input'),
    searchClear: $('search-clear'),
    sectionChips: $('section-chips'),
    resumeBanner: $('resume-banner'),
    resumeThumb: $('resume-thumb'),
    resumeTitle: $('resume-title'),
    resumeMeta: $('resume-meta'),
    btnResumePlay: $('btn-resume-play'),
    libraryRoot: $('library-root'),

    miniPlayer: $('mini-player'),
    miniExpand: $('mini-expand'),
    miniThumb: $('mini-thumb'),
    miniTitle: $('mini-title'),
    miniSub: $('mini-sub'),
    miniPlayPause: $('mini-play-pause'),
    miniPlayIcon: $('mini-play-icon'),
    miniClose: $('mini-close'),

    playerOverlay: $('player-overlay'),
    playerMinimize: $('player-minimize'),
    playerClose: $('player-close'),
    modeWatch: $('mode-watch'),
    modeListen: $('mode-listen'),
    queueBanner: $('queue-banner'),
    queueStatusText: $('queue-status-text'),
    queueStop: $('queue-stop'),
    playerStage: $('player-stage'),
    ytFrameBox: $('yt-frame-box'),
    listenArtCard: $('listen-art-card'),
    listenArtImg: $('listen-art-img'),
    listenSourceBadge: $('listen-source-badge'),
    sleepBadgeLive: $('sleep-badge-live'),
    offlineAudio: $('offline-audio'),
    playerTitle: $('player-track-title'),
    playerMeta: $('player-track-meta'),
    seekSlider: $('seek-slider'),
    timeCurrent: $('time-current'),
    timeTotal: $('time-total'),
    btnPrev: $('btn-prev'),
    btnBack15: $('btn-back-15'),
    btnPlayPause: $('btn-play-pause'),
    playPauseGlyph: $('play-pause-glyph'),
    btnFwd15: $('btn-fwd-15'),
    btnNext: $('btn-next'),
    btnLoop: $('btn-loop'),
    loopLabel: $('loop-label'),
    btnSleep: $('btn-sleep'),
    sleepLabel: $('sleep-label'),
    btnPlayerFav: $('btn-player-fav'),
    playerFavLabel: $('player-fav-label'),
    btnPlayerDownload: $('btn-player-download'),
    playerDownloadLabel: $('player-download-label'),
    btnDimScreen: $('btn-dim-screen'),
    playerFootnote: $('player-footnote'),

    dimCurtain: $('dim-curtain'),
    dimTrackTitle: $('dim-track-title'),
    dimTimerText: $('dim-timer-text'),
    btnWakeDim: $('btn-wake-dim'),

    sleepDialog: $('sleep-dialog'),
    downloadDialog: $('download-dialog'),
    downloadDialogBody: $('download-dialog-body'),
    settingsDialog: $('settings-dialog'),
    statTotalItems: $('stat-total-items'),
    statDailyCount: $('stat-daily-count'),
    statOfflineCount: $('stat-offline-count'),
    settingsLastUpdated: $('settings-last-updated'),
    toggleWeeklyAuto: $('toggle-weekly-auto'),
    inputYtKey: $('input-yt-key'),
    btnSaveKey: $('btn-save-key'),
    btnCheckUpdates: $('btn-check-updates'),
    updateStatusMsg: $('update-status-msg'),

    toast: $('toast'),
  };

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota errors
    }
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, durationMs = 2800) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, durationMs);
  }

  function getSectionName(secId) {
    const found = state.sections.find((s) => s.id === secId);
    return found ? found.name : secId;
  }

  function isAndroidNative() {
    return Boolean(window.SatsangAndroid);
  }

  function setKeepScreenOn(enable) {
    if (isAndroidNative() && typeof window.SatsangAndroid.setKeepScreenOn === 'function') {
      try {
        window.SatsangAndroid.setKeepScreenOn(Boolean(enable));
      } catch {
        // Ignore bridge error
      }
    }
  }

  /* ------------------------------------------------------------------------
     Theme & Preferences
     ------------------------------------------------------------------------ */
  function loadPersistedState() {
    const savedPrefs = readJson(STORAGE.PREFS, {});
    state.prefs = { ...DEFAULT_PREFS, ...savedPrefs };
    state.dailyList = readJson(STORAGE.DAILY, []);
    if (!Array.isArray(state.dailyList)) state.dailyList = [];
    state.lastPlayed = readJson(STORAGE.LAST_PLAYED, null);
    state.offlineMap = readJson(STORAGE.OFFLINE_MAP, {});
    if (!state.offlineMap || typeof state.offlineMap !== 'object') state.offlineMap = {};

    // Sync offline audio list from Android private storage if available
    if (isAndroidNative() && typeof window.SatsangAndroid.listOfflineAudio === 'function') {
      try {
        const nativeList = JSON.parse(window.SatsangAndroid.listOfflineAudio() || '{}');
        if (nativeList && typeof nativeList === 'object') {
          state.offlineMap = { ...state.offlineMap, ...nativeList };
          writeJson(STORAGE.OFFLINE_MAP, state.offlineMap);
        }
      } catch {
        // Ignore
      }
    }

    applyTheme(state.prefs.theme);
    updateLoopButtonUI();
  }

  function savePrefs() {
    writeJson(STORAGE.PREFS, state.prefs);
  }

  function applyTheme(theme) {
    const t = theme === 'evening' ? 'evening' : 'morning';
    state.prefs.theme = t;
    document.documentElement.setAttribute('data-theme', t);
    el.metaTheme.setAttribute('content', t === 'evening' ? '#14100D' : '#FAF6F0');
    if (isAndroidNative() && typeof window.SatsangAndroid.setStatusBarTheme === 'function') {
      try {
        window.SatsangAndroid.setStatusBarTheme(t);
      } catch {
        // Ignore
      }
    }
    savePrefs();
  }

  /* ------------------------------------------------------------------------
     Catalog Loading & Merging
     ------------------------------------------------------------------------ */
  async function loadCatalog() {
    let baseCatalog = null;
    try {
      const resp = await fetch('./data/catalog.json');
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      baseCatalog = await resp.json();
      writeJson(STORAGE.BASE_CATALOG, baseCatalog);
    } catch (err) {
      baseCatalog = readJson(STORAGE.BASE_CATALOG, null);
      if (!baseCatalog) {
        el.libraryRoot.innerHTML = `
          <div class="empty-state">
            <p>Could not open the built-in library. Please refresh or reopen Satsang.</p>
            <p style="font-size:0.8rem;opacity:0.75">${escapeHtml(err.message)}</p>
          </div>
        `;
        return;
      }
    }

    state.catalog = baseCatalog;
    state.sections = baseCatalog.sections || [];

    // Seed initial check timestamp from the freshly built catalog so day-1 startup stays instant & quiet
    if (!state.prefs.lastUpdateCheckAt && baseCatalog.updatedAt) {
      const parsed = Date.parse(baseCatalog.updatedAt);
      if (Number.isFinite(parsed)) {
        state.prefs.lastUpdateCheckAt = parsed;
        savePrefs();
      }
    }

    const extra = readJson(STORAGE.EXTRA_ITEMS, []);
    mergeCatalogItems(baseCatalog.items || [], Array.isArray(extra) ? extra : []);

    // Remove any stale IDs in dailyList no longer in catalog
    const validDaily = state.dailyList.filter((id) => state.itemById.has(id));
    if (validDaily.length !== state.dailyList.length) {
      state.dailyList = validDaily;
      writeJson(STORAGE.DAILY, state.dailyList);
    }

    renderAll();
    maybeRunWeeklyAutoUpdate();
  }

  function mergeCatalogItems(baseItems, extraItems) {
    const map = new Map();
    const list = [];

    // Extra newly discovered items first (if not already in base)
    const baseIds = new Set(baseItems.map((it) => it.id));
    for (const it of extraItems) {
      if (it && it.id && !baseIds.has(it.id) && !map.has(it.id)) {
        map.set(it.id, it);
        list.push(it);
      }
    }
    for (const it of baseItems) {
      if (it && it.id && !map.has(it.id)) {
        map.set(it.id, it);
        list.push(it);
      }
    }

    state.items = list;
    state.itemById = map;
  }

  /* ------------------------------------------------------------------------
     Rendering: Chips, Resume Banner, Daily List, Sections & Cards
     ------------------------------------------------------------------------ */
  function renderAll() {
    renderSectionChips();
    renderResumeBanner();
    renderLibrary();
    updateSettingsStats();
  }

  function renderSectionChips() {
    const chips = [
      { id: 'all', label: 'All', count: null },
      { id: 'daily', label: '★ My Daily List', count: state.dailyList.length },
      ...state.sections.map((s) => ({
        id: s.id,
        label: s.shortName || s.name,
        count: state.items.filter((it) => it.section === s.id).length,
      })),
    ];

    el.sectionChips.innerHTML = chips
      .map((c) => {
        const active = state.activeSection === c.id;
        const badge = c.count !== null ? `<span class="chip-badge">${c.count}</span>` : '';
        return `
          <button
            type="button"
            role="tab"
            aria-selected="${active ? 'true' : 'false'}"
            class="section-chip ${active ? 'is-active' : ''}"
            data-section-chip="${escapeHtml(c.id)}"
          >${escapeHtml(c.label)}${badge}</button>
        `;
      })
      .join('');
  }

  function renderResumeBanner() {
    if (!state.lastPlayed || !state.lastPlayed.id || !state.itemById.has(state.lastPlayed.id)) {
      el.resumeBanner.hidden = true;
      return;
    }
    // Hide when searching so search results stay front and center
    if (state.searchQuery.trim()) {
      el.resumeBanner.hidden = true;
      return;
    }
    const item = state.itemById.get(state.lastPlayed.id);
    const pos = Math.floor(state.lastPlayed.positionSec || 0);
    el.resumeThumb.src = item.thumbnail;
    el.resumeTitle.textContent = item.title;
    el.resumeMeta.textContent = pos > 10
      ? `${item.channel} · Resume at ${formatTime(pos)} of ${item.duration}`
      : `${item.channel} · ${item.duration}`;
    el.resumeBanner.hidden = false;
  }

  function renderLibrary() {
    const q = state.searchQuery.trim().toLowerCase();

    // 1. Search Results View
    if (q) {
      const tokens = q.split(/\s+/).filter(Boolean);
      const matches = state.items.filter((it) => {
        const hay = `${it.title} ${it.channel} ${getSectionName(it.section)}`.toLowerCase();
        return tokens.every((tk) => hay.includes(tk));
      });

      if (!matches.length) {
        el.libraryRoot.innerHTML = `
          <div class="empty-state">
            <p>No prayers, chants, or bhajans matched “${escapeHtml(state.searchQuery)}”.</p>
            <button type="button" class="btn-secondary" id="btn-clear-empty-search">Show all ${state.items.length} items</button>
          </div>
        `;
        const clearBtn = $('btn-clear-empty-search');
        if (clearBtn) {
          clearBtn.addEventListener('click', () => {
            el.searchInput.value = '';
            state.searchQuery = '';
            el.searchClear.hidden = true;
            renderAll();
          });
        }
        return;
      }

      el.libraryRoot.innerHTML = `
        <section class="library-section" aria-label="Search results">
          <div class="section-header">
            <div>
              <h2 class="section-title">Search Results (${matches.length})</h2>
              <p class="section-desc">Showing official Art of Living uploads matching “${escapeHtml(state.searchQuery)}”</p>
            </div>
          </div>
          <div class="card-grid">
            ${matches.map((it, idx) => renderTrackCard(it, idx < 2)).join('')}
          </div>
        </section>
      `;
      return;
    }

    // 2. Dedicated "My Daily List" View (with Reorder Controls + Play in Order)
    if (state.activeSection === 'daily') {
      el.libraryRoot.innerHTML = renderDailyListFullView();
      return;
    }

    // 3. Dedicated Single Section View
    if (state.activeSection !== 'all') {
      const sec = state.sections.find((s) => s.id === state.activeSection);
      const secItems = state.items.filter((it) => it.section === state.activeSection);
      el.libraryRoot.innerHTML = `
        <section class="library-section" aria-label="${escapeHtml(sec ? sec.name : '')}">
          <div class="section-header">
            <div>
              <h2 class="section-title">${escapeHtml(sec ? sec.name : '')} (${secItems.length})</h2>
              <p class="section-desc">${escapeHtml(sec ? sec.description : '')}</p>
            </div>
            <button type="button" class="section-see-all" data-section-chip="all">← All sections</button>
          </div>
          <div class="card-grid">
            ${secItems.map((it, idx) => renderTrackCard(it, idx < 2)).join('')}
          </div>
        </section>
      `;
      return;
    }

    // 4. Home Overview: My Daily List Strip + All 6 Sections
    const htmlParts = [renderDailyListHomePanel()];

    state.sections.forEach((sec, secIdx) => {
      const secItems = state.items.filter((it) => it.section === sec.id);
      if (!secItems.length) return;
      const preview = secItems.slice(0, 8);
      htmlParts.push(`
        <section class="library-section" aria-label="${escapeHtml(sec.name)}">
          <div class="section-header">
            <div>
              <h2 class="section-title">${escapeHtml(sec.name)}</h2>
              <p class="section-desc">${escapeHtml(sec.description)}</p>
            </div>
            <button type="button" class="section-see-all" data-section-chip="${escapeHtml(sec.id)}">
              See all ${secItems.length} →
            </button>
          </div>
          <div class="card-shelf">
            ${preview.map((it, i) => renderTrackCard(it, secIdx === 0 && i < 2)).join('')}
          </div>
        </section>
      `);
    });

    el.libraryRoot.innerHTML = htmlParts.join('');
  }

  function renderDailyListHomePanel() {
    const dailyItems = state.dailyList
      .map((id) => state.itemById.get(id))
      .filter(Boolean);

    if (!dailyItems.length) {
      return `
        <section class="daily-panel" aria-label="My daily list">
          <div class="daily-header">
            <div class="daily-title-group">
              <h2>★ My Daily List</h2>
              <p>Your personal morning or evening prayers in the exact order you like</p>
            </div>
          </div>
          <div class="daily-empty">
            <p>Tap <strong>Add to List</strong> on any prayer, chant, or bhajan to keep it here — or start with a gentle 4-item morning sadhana.</p>
            <button type="button" class="btn-primary" data-action="load-starter-daily">
              Add Starter Morning List
            </button>
          </div>
        </section>
      `;
    }

    return `
      <section class="daily-panel" aria-label="My daily list">
        <div class="daily-header">
          <div class="daily-title-group">
            <h2>★ My Daily List (${dailyItems.length})</h2>
            <p>Plays in your custom order · saved on your device</p>
          </div>
          <div class="daily-actions">
            <button type="button" class="btn-primary" data-action="play-daily-list">
              ▶ Play My List in Order
            </button>
            <button type="button" class="btn-secondary" data-section-chip="daily">
              Reorder List
            </button>
          </div>
        </div>
        <div class="card-shelf">
          ${dailyItems.map((it, i) => renderTrackCard(it, i === 0, i + 1)).join('')}
        </div>
      </section>
    `;
  }

  function renderDailyListFullView() {
    const dailyItems = state.dailyList
      .map((id) => state.itemById.get(id))
      .filter(Boolean);

    if (!dailyItems.length) {
      return `
        <section class="daily-panel" aria-label="My daily list">
          <div class="daily-header">
            <div class="daily-title-group">
              <h2>★ My Daily List</h2>
              <p>Your personal daily sequence of prayers, chants, and meditations</p>
            </div>
          </div>
          <div class="daily-empty">
            <p>Your daily list is empty right now. Tap <strong>Add to List</strong> on any item in the library, or begin with our 4-item Art of Living morning starter list.</p>
            <div class="daily-actions">
              <button type="button" class="btn-primary" data-action="load-starter-daily">Add Starter Morning List</button>
              <button type="button" class="btn-secondary" data-section-chip="all">Browse Library</button>
            </div>
          </div>
        </section>
      `;
    }

    const totalSec = dailyItems.reduce((acc, it) => acc + (it.durationSec || 0), 0);

    return `
      <section class="daily-panel" aria-label="My daily list">
        <div class="daily-header">
          <div class="daily-title-group">
            <h2>★ My Daily List (${dailyItems.length})</h2>
            <p>Total length: ${formatTime(totalSec)} · Use the arrows to arrange your exact order</p>
          </div>
          <div class="daily-actions">
            <button type="button" class="btn-primary" data-action="play-daily-list">
              ▶ Play My List in Order
            </button>
            <button type="button" class="btn-secondary" data-section-chip="all">
              + Add More
            </button>
          </div>
        </div>

        <div class="daily-list-stack">
          ${dailyItems
            .map((it, idx) => {
              const isSavedOffline = Boolean(state.offlineMap[it.id]);
              return `
                <article class="daily-row" data-item-id="${escapeHtml(it.id)}">
                  <span class="daily-index" aria-label="Position ${idx + 1}">${idx + 1}</span>
                  <button type="button" class="daily-thumb-btn" data-action="play-from-daily" data-index="${idx}" aria-label="Play ${escapeHtml(it.title)}">
                    <img src="${escapeHtml(it.thumbnail)}" alt="" loading="lazy" width="160" height="90">
                  </button>
                  <button type="button" class="daily-row-body" data-action="play-from-daily" data-index="${idx}">
                    <span class="daily-row-title">${escapeHtml(it.title)}</span>
                    <span class="daily-row-meta">${escapeHtml(it.channel)} · ${escapeHtml(it.duration)}${isSavedOffline ? ' · Saved Offline' : ''}</span>
                  </button>
                  <div class="daily-row-controls">
                    <button type="button" class="order-btn" data-action="move-daily-up" data-index="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Move ${escapeHtml(it.title)} up" title="Move up">▲</button>
                    <button type="button" class="order-btn" data-action="move-daily-down" data-index="${idx}" ${idx === dailyItems.length - 1 ? 'disabled' : ''} aria-label="Move ${escapeHtml(it.title)} down" title="Move down">▼</button>
                    <button type="button" class="order-btn" data-action="open-download" data-id="${escapeHtml(it.id)}" aria-label="Download ${escapeHtml(it.title)}" title="Download">⤓</button>
                    <button type="button" class="order-btn" data-action="toggle-fav" data-id="${escapeHtml(it.id)}" aria-label="Remove ${escapeHtml(it.title)} from My Daily List" title="Remove">✕</button>
                  </div>
                </article>
              `;
            })
            .join('')}
        </div>
      </section>
    `;
  }

  function renderTrackCard(item, isLcpCandidate = false, dailyPos = null) {
    const isFaved = state.dailyList.includes(item.id);
    const isSavedOffline = Boolean(state.offlineMap[item.id]);
    const isActive = state.currentItem && state.currentItem.id === item.id;
    const imgAttrs = isLcpCandidate
      ? 'fetchpriority="high"'
      : 'loading="lazy"';

    return `
      <article class="track-card ${isActive ? 'is-playing' : ''}" data-item-id="${escapeHtml(item.id)}">
        <button type="button" class="card-play-area" data-action="play-item" data-id="${escapeHtml(item.id)}" aria-label="Play ${escapeHtml(item.title)} (${escapeHtml(item.duration)})">
          <div class="card-thumb-wrap">
            <img class="card-thumb" src="${escapeHtml(item.thumbnail)}" alt="${escapeHtml(item.title)}" width="480" height="360" ${imgAttrs}>
            ${isSavedOffline ? '<span class="card-offline-badge">Saved Offline</span>' : ''}
            ${dailyPos ? `<span class="card-offline-badge" style="background:var(--accent)">#${dailyPos} in Daily List</span>` : ''}
            <span class="card-play-pill" aria-hidden="true">▶</span>
            <span class="card-duration">${escapeHtml(item.duration)}</span>
          </div>
          <div class="card-text">
            <h3 class="card-title">${escapeHtml(item.title)}</h3>
            <p class="card-meta">
              <span class="card-official-dot" aria-hidden="true">●</span>
              <span>${escapeHtml(item.channel)}</span>
              <span aria-hidden="true">·</span>
              <span>${escapeHtml(getSectionName(item.section))}</span>
            </p>
          </div>
        </button>
        <footer class="card-footer">
          <button
            type="button"
            class="card-action-btn ${isFaved ? 'is-faved' : ''}"
            data-action="toggle-fav"
            data-id="${escapeHtml(item.id)}"
            aria-pressed="${isFaved ? 'true' : 'false'}"
          >
            <span aria-hidden="true">${isFaved ? '★' : '☆'}</span>
            <span>${isFaved ? 'In Daily List' : 'Add to List'}</span>
          </button>
          <button
            type="button"
            class="card-action-btn ${isSavedOffline ? 'is-saved' : ''}"
            data-action="open-download"
            data-id="${escapeHtml(item.id)}"
          >
            <span aria-hidden="true">${isSavedOffline ? '✓' : '⤓'}</span>
            <span>${isSavedOffline ? 'Offline' : 'Download'}</span>
          </button>
        </footer>
      </article>
    `;
  }

  /* ------------------------------------------------------------------------
     My Daily List (Favourites + Custom Order)
     ------------------------------------------------------------------------ */
  function toggleFavorite(id) {
    if (!state.itemById.has(id)) return;
    const idx = state.dailyList.indexOf(id);
    if (idx >= 0) {
      state.dailyList.splice(idx, 1);
      showToast('Removed from My Daily List');
    } else {
      state.dailyList.push(id);
      showToast('Added to My Daily List');
    }
    writeJson(STORAGE.DAILY, state.dailyList);
    renderSectionChips();
    renderLibrary();
    updatePlayerFavButton();
    updateSettingsStats();
  }

  function moveDailyItem(index, delta) {
    const next = index + delta;
    if (index < 0 || next < 0 || index >= state.dailyList.length || next >= state.dailyList.length) return;
    const arr = state.dailyList;
    [arr[index], arr[next]] = [arr[next], arr[index]];
    writeJson(STORAGE.DAILY, arr);
    renderLibrary();
    showToast(`Moved to #${next + 1} in My Daily List`);
  }

  function loadStarterDailyList() {
    const starter = (state.catalog && state.catalog.starterDailyIds) || [];
    const valid = starter.filter((id) => state.itemById.has(id));
    if (!valid.length) return;
    state.dailyList = [...valid];
    writeJson(STORAGE.DAILY, state.dailyList);
    renderAll();
    showToast(`Added ${valid.length} morning prayers to My Daily List`);
  }

  /* ------------------------------------------------------------------------
     Official YouTube IFrame Player + Official Offline Audio Player
     ------------------------------------------------------------------------ */
  function ensureYouTubeApiLoaded() {
    if (window.YT && window.YT.Player) {
      state.ytApiReady = true;
      return;
    }
    if (document.getElementById('yt-iframe-api-script')) return;
    window.onYouTubeIframeAPIReady = () => {
      state.ytApiReady = true;
      if (state.pendingVideo) {
        const pv = state.pendingVideo;
        state.pendingVideo = null;
        startYouTubePlayback(pv.id, pv.startSec);
      }
    };
    const script = document.createElement('script');
    script.id = 'yt-iframe-api-script';
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  }

  function playItem(id, opts = {}) {
    const item = state.itemById.get(id);
    if (!item) return;

    const startSec = Math.max(0, Math.floor(opts.startSec || 0));
    if (!opts.keepQueue) {
      state.queueIds = [];
      state.queueIndex = -1;
    }

    state.currentItem = item;
    saveLastPlayed(item.id, startSec);
    openPlayerOverlay();
    updatePlayerMetadata(item);
    updateQueueBanner();
    renderLibrary();

    // If this item has an official free Art of Living file already downloaded locally, play offline!
    const offlineEntry = state.offlineMap[item.id];
    if (offlineEntry && offlineEntry.url) {
      startOfflineAudioPlayback(offlineEntry.url, startSec);
      return;
    }

    // Otherwise play legally in the official YouTube embed player
    stopOfflineAudio();
    state.usingOfflineAudio = false;
    el.listenSourceBadge.textContent = 'Official YouTube Player';
    el.playerFootnote.textContent = 'Playing via the official YouTube embed player. Keep screen on (or tap Night Dim) while meditating.';
    startYouTubePlayback(item.id, startSec);
  }

  function playDailyListInOrder(startIndex = 0) {
    const valid = state.dailyList.filter((id) => state.itemById.has(id));
    if (!valid.length) {
      showToast('Add items to My Daily List first');
      return;
    }
    state.queueIds = [...valid];
    state.queueIndex = Math.max(0, Math.min(startIndex, valid.length - 1));
    playItem(state.queueIds[state.queueIndex], { keepQueue: true, startSec: 0 });
  }

  function startOfflineAudioPlayback(localUrl, startSec) {
    state.usingOfflineAudio = true;
    if (state.ytPlayer && state.ytPlayerReady) {
      try { state.ytPlayer.stopVideo(); } catch {}
    }
    setPlayerMode('listen', false);
    el.listenSourceBadge.textContent = 'Playing Official Offline File';
    el.playerFootnote.textContent = 'Playing official Art of Living audio saved on your device — works completely offline.';

    el.offlineAudio.src = localUrl;
    el.offlineAudio.currentTime = startSec || 0;
    el.offlineAudio.play().then(() => {
      state.isPlaying = true;
      updatePlayPauseUI();
      setKeepScreenOn(true);
    }).catch(() => {
      state.isPlaying = false;
      updatePlayPauseUI();
    });
    startProgressTicker();
  }

  function stopOfflineAudio() {
    try {
      el.offlineAudio.pause();
      el.offlineAudio.removeAttribute('src');
      el.offlineAudio.load();
    } catch {}
  }

  function startYouTubePlayback(videoId, startSec) {
    ensureYouTubeApiLoaded();
    if (!state.ytApiReady || !window.YT || !window.YT.Player) {
      state.pendingVideo = { id: videoId, startSec };
      return;
    }

    if (state.ytPlayer && state.ytPlayerReady) {
      try {
        state.ytPlayer.loadVideoById({ videoId, startSeconds: startSec || 0 });
        state.isPlaying = true;
        updatePlayPauseUI();
        setKeepScreenOn(true);
        startProgressTicker();
        return;
      } catch {
        // Recreate player if needed
      }
    }

    const origin = window.location.origin && window.location.origin.startsWith('http')
      ? window.location.origin
      : undefined;

    const playerVars = {
      autoplay: 1,
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
      iv_load_policy: 3,
      enablejsapi: 1,
      start: startSec || 0,
    };
    if (origin) playerVars.origin = origin;

    el.ytFrameBox.innerHTML = '<div id="yt-player-mount"></div>';
    state.ytPlayerReady = false;
    state.ytPlayer = new window.YT.Player('yt-player-mount', {
      videoId,
      playerVars,
      events: {
        onReady: (evt) => {
          state.ytPlayerReady = true;
          try {
            const iframe = evt.target.getIframe && evt.target.getIframe();
            if (iframe) iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
            if (startSec > 0) evt.target.seekTo(startSec, true);
            evt.target.playVideo();
          } catch {}
          state.isPlaying = true;
          updatePlayPauseUI();
          setKeepScreenOn(true);
          startProgressTicker();
        },
        onStateChange: onYouTubeStateChange,
        onError: () => {
          showToast('YouTube player had a brief issue. Tap Download → Open in YouTube if needed.');
          state.isPlaying = false;
          updatePlayPauseUI();
        },
      },
    });
  }

  function onYouTubeStateChange(evt) {
    const YTState = window.YT ? window.YT.PlayerState : null;
    if (!YTState) return;

    if (evt.data === YTState.PLAYING) {
      state.isPlaying = true;
      updatePlayPauseUI();
      setKeepScreenOn(true);
      startProgressTicker();
    } else if (evt.data === YTState.PAUSED) {
      state.isPlaying = false;
      updatePlayPauseUI();
      setKeepScreenOn(false);
    } else if (evt.data === YTState.ENDED) {
      handleTrackEnded();
    }
  }

  function handleTrackEnded() {
    if (state.sleepMode === 'end') {
      clearSleepTimer();
      pausePlayback();
      exitDimMode();
      showToast('Sleep timer finished — paused peacefully.');
      return;
    }

    if (state.prefs.loopOne && state.currentItem) {
      seekToSeconds(0);
      resumePlayback();
      return;
    }

    // Play next in My Daily List queue
    if (state.queueIds.length > 0 && state.queueIndex + 1 < state.queueIds.length) {
      state.queueIndex += 1;
      playItem(state.queueIds[state.queueIndex], { keepQueue: true, startSec: 0 });
      return;
    }

    state.isPlaying = false;
    updatePlayPauseUI();
    setKeepScreenOn(false);
  }

  function pausePlayback() {
    if (state.usingOfflineAudio) {
      el.offlineAudio.pause();
    } else if (state.ytPlayer && state.ytPlayerReady) {
      try { state.ytPlayer.pauseVideo(); } catch {}
    }
    state.isPlaying = false;
    updatePlayPauseUI();
    setKeepScreenOn(false);
  }

  function resumePlayback() {
    if (state.usingOfflineAudio) {
      el.offlineAudio.play().catch(() => {});
    } else if (state.ytPlayer && state.ytPlayerReady) {
      try { state.ytPlayer.playVideo(); } catch {}
    }
    state.isPlaying = true;
    updatePlayPauseUI();
    setKeepScreenOn(true);
  }

  function togglePlayPause() {
    if (!state.currentItem) return;
    if (state.isPlaying) pausePlayback();
    else resumePlayback();
  }

  function getCurrentPositionSec() {
    if (state.usingOfflineAudio) return el.offlineAudio.currentTime || 0;
    if (state.ytPlayer && state.ytPlayerReady && typeof state.ytPlayer.getCurrentTime === 'function') {
      try { return state.ytPlayer.getCurrentTime() || 0; } catch {}
    }
    return 0;
  }

  function getCurrentDurationSec() {
    if (state.usingOfflineAudio && Number.isFinite(el.offlineAudio.duration)) {
      return el.offlineAudio.duration;
    }
    if (state.ytPlayer && state.ytPlayerReady && typeof state.ytPlayer.getDuration === 'function') {
      try {
        const d = state.ytPlayer.getDuration();
        if (d > 0) return d;
      } catch {}
    }
    return state.currentItem ? state.currentItem.durationSec || 0 : 0;
  }

  function seekToSeconds(target) {
    const dur = getCurrentDurationSec();
    const clamped = Math.max(0, dur > 0 ? Math.min(target, dur) : Math.max(0, target));
    if (state.usingOfflineAudio) {
      el.offlineAudio.currentTime = clamped;
    } else if (state.ytPlayer && state.ytPlayerReady) {
      try { state.ytPlayer.seekTo(clamped, true); } catch {}
    }
    updateSeekUI(clamped, dur);
  }

  function skipBy(deltaSec) {
    seekToSeconds(getCurrentPositionSec() + deltaSec);
  }

  function startProgressTicker() {
    clearInterval(state.progressTimer);
    state.progressTimer = setInterval(() => {
      if (!state.currentItem) return;
      const pos = getCurrentPositionSec();
      const dur = getCurrentDurationSec();
      updateSeekUI(pos, dur);

      const whole = Math.floor(pos);
      if (whole > 0 && Math.abs(whole - state.lastSavedSecond) >= 5) {
        state.lastSavedSecond = whole;
        saveLastPlayed(state.currentItem.id, whole);
      }
    }, 1000);
  }

  function updateSeekUI(pos, dur) {
    const max = Math.max(1, Math.floor(dur || 1));
    el.seekSlider.max = String(max);
    el.seekSlider.value = String(Math.min(max, Math.floor(pos || 0)));
    el.timeCurrent.textContent = formatTime(pos);
    el.timeTotal.textContent = formatTime(dur);
  }

  function saveLastPlayed(id, positionSec) {
    state.lastPlayed = {
      id,
      positionSec: Math.floor(positionSec || 0),
      updatedAt: Date.now(),
    };
    writeJson(STORAGE.LAST_PLAYED, state.lastPlayed);
    renderResumeBanner();
  }

  function openPlayerOverlay() {
    el.playerOverlay.hidden = false;
    el.miniPlayer.hidden = true;
    document.body.style.overflow = 'hidden';
  }

  function minimizePlayer() {
    if (!state.currentItem) return;
    exitDimMode();
    el.playerOverlay.hidden = true;
    document.body.style.overflow = '';
    el.miniThumb.src = state.currentItem.thumbnail;
    el.miniTitle.textContent = state.currentItem.title;
    el.miniSub.textContent = state.queueIds.length
      ? `My Daily List · ${state.queueIndex + 1} of ${state.queueIds.length}`
      : state.currentItem.channel;
    el.miniPlayer.hidden = false;
  }

  function closePlayerCompletely() {
    pausePlayback();
    stopOfflineAudio();
    clearInterval(state.progressTimer);
    clearSleepTimer();
    exitDimMode();
    state.currentItem = null;
    state.queueIds = [];
    state.queueIndex = -1;
    el.playerOverlay.hidden = true;
    el.miniPlayer.hidden = true;
    document.body.style.overflow = '';
    renderLibrary();
  }

  function setPlayerMode(mode, save = true) {
    const isListen = mode === 'listen';
    if (save) {
      state.prefs.playerMode = isListen ? 'listen' : 'video';
      savePrefs();
    }
    el.playerStage.classList.toggle('is-listen-mode', isListen);
    el.listenArtCard.hidden = !isListen;
    el.modeWatch.classList.toggle('is-active', !isListen);
    el.modeWatch.setAttribute('aria-pressed', String(!isListen));
    el.modeListen.classList.toggle('is-active', isListen);
    el.modeListen.setAttribute('aria-pressed', String(isListen));
  }

  function updatePlayerMetadata(item) {
    el.playerTitle.textContent = item.title;
    el.playerMeta.textContent = `${item.channel} · ${getSectionName(item.section)} · ${item.duration}`;
    el.listenArtImg.src = item.thumbnail;
    el.dimTrackTitle.textContent = item.title;
    el.timeTotal.textContent = item.duration;
    updatePlayerFavButton();
    updatePlayerDownloadButton();
    setPlayerMode(state.prefs.playerMode, false);
  }

  function updatePlayPauseUI() {
    const glyph = state.isPlaying ? '❚❚' : '▶';
    el.playPauseGlyph.textContent = glyph;
    el.miniPlayIcon.textContent = glyph;
  }

  function updateQueueBanner() {
    const inQueue = state.queueIds.length > 0 && state.queueIndex >= 0;
    el.queueBanner.hidden = !inQueue;
    if (inQueue) {
      el.queueStatusText.textContent = `Playing ${state.queueIndex + 1} of ${state.queueIds.length} · My Daily List`;
    }
    el.btnPrev.disabled = !inQueue || state.queueIndex <= 0;
    el.btnNext.disabled = !inQueue || state.queueIndex >= state.queueIds.length - 1;
  }

  function updateLoopButtonUI() {
    const on = Boolean(state.prefs.loopOne);
    el.btnLoop.classList.toggle('is-active', on);
    el.btnLoop.setAttribute('aria-pressed', String(on));
    el.loopLabel.textContent = on ? 'Looping One' : 'Loop One';
  }

  function updatePlayerFavButton() {
    if (!state.currentItem) return;
    const faved = state.dailyList.includes(state.currentItem.id);
    el.btnPlayerFav.classList.toggle('is-active', faved);
    el.btnPlayerFav.setAttribute('aria-pressed', String(faved));
    el.playerFavLabel.textContent = faved ? 'In Daily List' : 'Add to List';
  }

  function updatePlayerDownloadButton() {
    if (!state.currentItem) return;
    const saved = Boolean(state.offlineMap[state.currentItem.id]);
    el.btnPlayerDownload.classList.toggle('is-active', saved);
    el.playerDownloadLabel.textContent = saved ? 'Saved Offline' : 'Download';
  }

  /* ------------------------------------------------------------------------
     Sleep Timer & OLED Night Dimmer
     ------------------------------------------------------------------------ */
  function setSleepTimer(option) {
    clearSleepTimer();
    if (option === '0' || option === 0) {
      showToast('Sleep timer turned off');
      return;
    }
    if (option === 'end') {
      state.sleepMode = 'end';
      updateSleepUI();
      showToast('Will pause at the end of this item');
      return;
    }
    const mins = parseInt(option, 10);
    if (!Number.isFinite(mins) || mins <= 0) return;

    state.sleepMode = 'minutes';
    state.sleepEndsAt = Date.now() + mins * 60 * 1000;
    updateSleepUI();
    showToast(`Sleep timer set for ${mins} minutes`);

    state.sleepInterval = setInterval(() => {
      const remaining = state.sleepEndsAt - Date.now();
      if (remaining <= 0) {
        clearSleepTimer();
        pausePlayback();
        exitDimMode();
        showToast('Sleep timer finished — paused peacefully.');
      } else {
        updateSleepUI();
      }
    }, 1000);
  }

  function clearSleepTimer() {
    clearInterval(state.sleepInterval);
    state.sleepInterval = null;
    state.sleepMode = null;
    state.sleepEndsAt = 0;
    updateSleepUI();
  }

  function updateSleepUI() {
    const active = Boolean(state.sleepMode);
    el.btnSleep.classList.toggle('is-active', active);
    el.btnSleep.setAttribute('aria-pressed', String(active));

    if (!active) {
      el.sleepLabel.textContent = 'Sleep Timer';
      el.sleepBadgeLive.hidden = true;
      el.dimTimerText.textContent = 'Screen dimmed · Audio stays awake';
      return;
    }

    let label = 'End of item';
    if (state.sleepMode === 'minutes') {
      const remSec = Math.max(0, Math.ceil((state.sleepEndsAt - Date.now()) / 1000));
      label = `${formatTime(remSec)} left`;
    }
    el.sleepLabel.textContent = label;
    el.sleepBadgeLive.textContent = `Sleep: ${label}`;
    el.sleepBadgeLive.hidden = false;
    el.dimTimerText.textContent = `Screen dimmed · Sleep timer: ${label}`;
  }

  function enterDimMode() {
    el.dimCurtain.hidden = false;
    el.btnDimScreen.classList.add('is-active');
    el.btnDimScreen.setAttribute('aria-pressed', 'true');
    setKeepScreenOn(true);
  }

  function exitDimMode() {
    el.dimCurtain.hidden = true;
    el.btnDimScreen.classList.remove('is-active');
    el.btnDimScreen.setAttribute('aria-pressed', 'false');
  }

  /* ------------------------------------------------------------------------
     Official Download Flow (Direct AOL Audio OR Official YouTube App Handoff)
     ------------------------------------------------------------------------ */
  function openDownloadDialog(id) {
    const item = state.itemById.get(id);
    if (!item) return;

    const alreadySaved = state.offlineMap[item.id];
    const hasOfficialDirectFile = Boolean(item.officialAudioUrl);

    let actionHtml = '';
    if (alreadySaved) {
      actionHtml = `
        <p class="download-explain">
          <strong>Saved offline on this device.</strong> This official Art of Living audio file plays right inside Satsang even in Airplane Mode.
        </p>
        <div class="download-actions">
          <button type="button" class="btn-primary" id="dl-play-offline">▶ Play Offline Now</button>
          <button type="button" class="btn-secondary" id="dl-remove-offline">Remove Offline Copy</button>
        </div>
      `;
    } else if (hasOfficialDirectFile) {
      actionHtml = `
        <p class="download-explain">
          Art of Living offers an official free audio download for this item. Save it directly into Satsang for offline listening anytime.
        </p>
        <div class="download-actions">
          <button type="button" class="btn-primary" id="dl-save-official">⤓ Download Official Audio</button>
          <button type="button" class="btn-secondary" id="dl-open-yt">Open in YouTube App Instead</button>
        </div>
      `;
    } else {
      actionHtml = `
        <p class="download-explain">
          Art of Living shares this recording officially on YouTube (no direct MP3 is offered). To respect YouTube's terms, Satsang never rips or converts YouTube audio.
        </p>
        <p class="download-explain">
          Tap below to open it straight in the <strong>official YouTube app</strong>, where you can tap YouTube's built-in <strong>Download</strong> button (YouTube Premium) for offline listening.
        </p>
        <div class="download-actions">
          <button type="button" class="btn-primary" id="dl-open-yt">Open in YouTube App</button>
          <button type="button" class="btn-secondary" data-close-dialog="download-dialog">Cancel</button>
        </div>
      `;
    }

    el.downloadDialogBody.innerHTML = `
      <div class="download-item-preview">
        <img src="${escapeHtml(item.thumbnail)}" alt="" width="120" height="68">
        <div>
          <strong>${escapeHtml(item.title)}</strong>
          <span>${escapeHtml(item.channel)} · ${escapeHtml(item.duration)}</span>
        </div>
      </div>
      ${actionHtml}
    `;

    const btnOpenYt = $('dl-open-yt');
    if (btnOpenYt) {
      btnOpenYt.addEventListener('click', () => {
        el.downloadDialog.close();
        openInYouTubeApp(item.id);
      });
    }

    const btnSaveOfficial = $('dl-save-official');
    if (btnSaveOfficial) {
      btnSaveOfficial.addEventListener('click', () => downloadOfficialAudioFile(item));
    }

    const btnPlayOffline = $('dl-play-offline');
    if (btnPlayOffline) {
      btnPlayOffline.addEventListener('click', () => {
        el.downloadDialog.close();
        playItem(item.id);
      });
    }

    const btnRemoveOffline = $('dl-remove-offline');
    if (btnRemoveOffline) {
      btnRemoveOffline.addEventListener('click', () => removeOfflineAudioFile(item));
    }

    el.downloadDialog.showModal();
  }

  function openInYouTubeApp(videoId) {
    if (isAndroidNative() && typeof window.SatsangAndroid.openInYouTube === 'function') {
      try {
        window.SatsangAndroid.openInYouTube(videoId);
        showToast('Opening in YouTube app for official download…');
        return;
      } catch {
        // Fallback below
      }
    }
    const url = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    showToast('Opened on YouTube — tap Download in YouTube app');
  }

  async function downloadOfficialAudioFile(item) {
    if (!item.officialAudioUrl) return;
    showToast('Downloading official Art of Living audio…');

    // Android native private storage download
    if (isAndroidNative() && typeof window.SatsangAndroid.downloadOfficialAudio === 'function') {
      window.__satsangOnDownloadResult = (id, ok, localUrlOrErr) => {
        if (ok) {
          state.offlineMap[id] = { url: localUrlOrErr, savedAt: Date.now() };
          writeJson(STORAGE.OFFLINE_MAP, state.offlineMap);
          renderAll();
          updatePlayerDownloadButton();
          if (el.downloadDialog.open) el.downloadDialog.close();
          showToast('Saved for offline play!');
        } else {
          showToast(`Could not download: ${localUrlOrErr}`);
        }
      };
      try {
        window.SatsangAndroid.downloadOfficialAudio(item.id, item.officialAudioUrl, item.title);
      } catch (e) {
        showToast('Download could not start');
      }
      return;
    }

    // Web PWA Cache Storage download
    try {
      const cache = await caches.open(AUDIO_CACHE_NAME);
      const res = await fetch(item.officialAudioUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await cache.put(item.officialAudioUrl, res);
      state.offlineMap[item.id] = { url: item.officialAudioUrl, savedAt: Date.now() };
      writeJson(STORAGE.OFFLINE_MAP, state.offlineMap);
      renderAll();
      updatePlayerDownloadButton();
      if (el.downloadDialog.open) el.downloadDialog.close();
      showToast('Saved offline in browser cache!');
    } catch {
      showToast('Direct download unavailable in browser — opening YouTube instead');
      openInYouTubeApp(item.id);
    }
  }

  async function removeOfflineAudioFile(item) {
    const entry = state.offlineMap[item.id];
    if (isAndroidNative() && typeof window.SatsangAndroid.deleteOfficialAudio === 'function') {
      try { window.SatsangAndroid.deleteOfficialAudio(item.id); } catch {}
    } else if (entry && entry.url && 'caches' in window) {
      try {
        const cache = await caches.open(AUDIO_CACHE_NAME);
        await cache.delete(entry.url);
      } catch {}
    }
    delete state.offlineMap[item.id];
    writeJson(STORAGE.OFFLINE_MAP, state.offlineMap);
    renderAll();
    updatePlayerDownloadButton();
    if (el.downloadDialog.open) el.downloadDialog.close();
    showToast('Removed offline file');
  }

  /* ------------------------------------------------------------------------
     Weekly Auto-Update (GitHub Pages Mirror + Optional YouTube Data API v3)
     ------------------------------------------------------------------------ */
  function maybeRunWeeklyAutoUpdate() {
    if (!state.prefs.weeklyAutoUpdate) return;
    const elapsed = Date.now() - (state.prefs.lastUpdateCheckAt || 0);
    if (elapsed >= WEEK_MS) {
      runLibraryUpdate(true);
    }
  }

  function classifyUploadedTitle(title, channelId) {
    const t = (title || '').toLowerCase();
    if (/(shorts|promo|teaser|trailer|interview|podcast|press|speech|q&a|how to|why |talk by|message by|benefits of|explained)/.test(t)) {
      if (!/(guided meditation|guru puja|stotram|ashtakam|bhajan|chant|mantra|flute|instrumental)/.test(t)) {
        return null;
      }
    }
    if (/guru\s*p(u|oo)ja/.test(t)) return 'guru-puja';
    if (/(guru stotram|guru paduka|guru ashtakam|guru gita|guru vandana|guru om|guru meri|guru bhajan|sadguru|satguru)/.test(t)) return 'guru-prayers';
    if (/(instrumental|flute|bansuri|sitar|veena|meditation music|relaxing music|soothing music|healing music|raga|raag)/.test(t) && !/guided meditation|bhajan/.test(t)) return 'sky-music';
    if (channelId === 'UCbB-ZFJDnWCndDepuoa9_HQ' || /guided meditation|panchakosha|aura meditation|sleep meditation|morning meditation/.test(t)) return 'guided-meditations';
    if (/(om namah shivay|chant|mantra|stotram|ashtakam|chalisa|gayatri|mahamrityunjaya|rudram|kavach|sahasranam|shiva om)/.test(t)) return 'chants';
    if (/(bhajan|satsang|krishna|radhe|shiva|shambho|devi|durga|ram |hanuman|ganesh|govind|narayan|kirtan)/.test(t)) return 'satsang-bhajans';
    return null;
  }

  async function runLibraryUpdate(silent = false) {
    if (!silent) {
      el.updateStatusMsg.textContent = 'Checking official Art of Living channels…';
    }

    let addedCount = 0;
    const existingExtra = readJson(STORAGE.EXTRA_ITEMS, []);
    const extraMap = new Map((Array.isArray(existingExtra) ? existingExtra : []).map((x) => [x.id, x]));

    // 1. Pull latest verified weekly catalog from GitHub Pages (zero API key needed!)
    try {
      const resp = await fetch(`${REMOTE_CATALOG_URL}?t=${Date.now()}`, { cache: 'no-store' });
      if (resp.ok) {
        const remote = await resp.json();
        if (remote && Array.isArray(remote.items)) {
          for (const it of remote.items) {
            if (it && it.id && !state.itemById.has(it.id) && !extraMap.has(it.id)) {
              extraMap.set(it.id, it);
              addedCount += 1;
            }
          }
        }
      }
    } catch {
      // Offline or remote mirror not reachable yet — continue cleanly
    }

    // 2. If user supplied an optional YouTube Data API v3 free-tier key, query official channels directly!
    const apiKey = (state.prefs.youtubeApiKey || '').trim();
    const channels = (state.catalog && state.catalog.officialChannels) || [];
    if (apiKey && channels.length) {
      for (const ch of channels) {
        try {
          const uploadsId = ch.id.startsWith('UC') ? 'UU' + ch.id.slice(2) : ch.id;
          const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=10&playlistId=${encodeURIComponent(uploadsId)}&key=${encodeURIComponent(apiKey)}`;
          const r = await fetch(url);
          if (!r.ok) continue;
          const data = await r.json();
          for (const entry of data.items || []) {
            const sn = entry.snippet || {};
            const vid = sn.resourceId && sn.resourceId.videoId;
            const title = (sn.title || '').trim();
            if (!vid || state.itemById.has(vid) || extraMap.has(vid)) continue;
            const sec = classifyUploadedTitle(title, ch.id);
            if (!sec) continue;
            extraMap.set(vid, {
              id: vid,
              title,
              section: sec,
              durationSec: 420,
              duration: 'New',
              channel: ch.name,
              channelId: ch.id,
              thumbnail: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
              officialAudioUrl: null,
              isNew: true,
            });
            addedCount += 1;
          }
        } catch {
          // Skip transient channel fetch errors
        }
      }
    }

    const updatedExtra = Array.from(extraMap.values());
    writeJson(STORAGE.EXTRA_ITEMS, updatedExtra);
    state.prefs.lastUpdateCheckAt = Date.now();
    savePrefs();

    if (addedCount > 0 && state.catalog) {
      mergeCatalogItems(state.catalog.items || [], updatedExtra);
      renderAll();
      const msg = `Added ${addedCount} new official Art of Living ${addedCount === 1 ? 'upload' : 'uploads'}!`;
      el.updateStatusMsg.textContent = msg;
      showToast(msg, 3600);
    } else {
      updateSettingsStats();
      if (!silent) {
        el.updateStatusMsg.textContent = `Your library is up to date (${state.items.length} official items).`;
      }
    }
  }

  function updateSettingsStats() {
    el.statTotalItems.textContent = String(state.items.length);
    el.statDailyCount.textContent = String(state.dailyList.length);
    el.statOfflineCount.textContent = String(Object.keys(state.offlineMap).length);
    el.toggleWeeklyAuto.checked = Boolean(state.prefs.weeklyAutoUpdate);
    el.inputYtKey.value = state.prefs.youtubeApiKey || '';

    if (state.prefs.lastUpdateCheckAt) {
      const dt = new Date(state.prefs.lastUpdateCheckAt);
      el.settingsLastUpdated.textContent = `Last checked: ${dt.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}`;
    } else if (state.catalog && state.catalog.updatedAt) {
      el.settingsLastUpdated.textContent = `Built-in verified library (${state.catalog.updatedAt.slice(0, 10)})`;
    }
  }

  /* ------------------------------------------------------------------------
     Event Wiring
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Brand returns home
    const goHome = () => {
      state.activeSection = 'all';
      state.searchQuery = '';
      el.searchInput.value = '';
      el.searchClear.hidden = true;
      renderAll();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    el.brandHome.addEventListener('click', goHome);
    el.brandHome.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        goHome();
      }
    });

    // Theme toggle
    el.btnTheme.addEventListener('click', () => {
      const next = state.prefs.theme === 'morning' ? 'evening' : 'morning';
      applyTheme(next);
      showToast(next === 'evening' ? 'Switched to Evening Calm theme' : 'Switched to Morning Calm theme');
    });

    // Settings dialog
    el.btnSettings.addEventListener('click', () => {
      updateSettingsStats();
      el.updateStatusMsg.textContent = '';
      el.settingsDialog.showModal();
    });

    el.toggleWeeklyAuto.addEventListener('change', () => {
      state.prefs.weeklyAutoUpdate = el.toggleWeeklyAuto.checked;
      savePrefs();
    });

    el.btnSaveKey.addEventListener('click', () => {
      state.prefs.youtubeApiKey = el.inputYtKey.value.trim();
      state.prefs.weeklyAutoUpdate = el.toggleWeeklyAuto.checked;
      savePrefs();
      el.updateStatusMsg.textContent = 'Settings saved on this device.';
      showToast('Update settings saved');
    });

    el.btnCheckUpdates.addEventListener('click', () => {
      state.prefs.youtubeApiKey = el.inputYtKey.value.trim();
      savePrefs();
      runLibraryUpdate(false);
    });

    // Search
    el.searchInput.addEventListener('input', () => {
      state.searchQuery = el.searchInput.value;
      el.searchClear.hidden = !state.searchQuery.length;
      renderResumeBanner();
      renderLibrary();
    });

    el.searchClear.addEventListener('click', () => {
      el.searchInput.value = '';
      state.searchQuery = '';
      el.searchClear.hidden = true;
      renderAll();
      el.searchInput.focus();
    });

    // Resume last played
    el.btnResumePlay.addEventListener('click', () => {
      if (!state.lastPlayed || !state.lastPlayed.id) return;
      playItem(state.lastPlayed.id, { startSec: state.lastPlayed.positionSec || 0 });
    });

    // Delegated clicks for chips & library cards & daily list actions
    document.addEventListener('click', (e) => {
      const closeTarget = e.target.closest('[data-close-dialog]');
      if (closeTarget) {
        const dlg = $(closeTarget.getAttribute('data-close-dialog'));
        if (dlg && dlg.open) dlg.close();
        return;
      }

      const chip = e.target.closest('[data-section-chip]');
      if (chip) {
        state.activeSection = chip.getAttribute('data-section-chip');
        state.searchQuery = '';
        el.searchInput.value = '';
        el.searchClear.hidden = true;
        renderAll();
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const act = e.target.closest('[data-action]');
      if (!act) return;
      const action = act.getAttribute('data-action');
      const id = act.getAttribute('data-id');
      const idx = parseInt(act.getAttribute('data-index') || '0', 10);

      if (action === 'play-item' && id) {
        playItem(id);
      } else if (action === 'toggle-fav' && id) {
        toggleFavorite(id);
      } else if (action === 'open-download' && id) {
        openDownloadDialog(id);
      } else if (action === 'play-daily-list') {
        playDailyListInOrder(0);
      } else if (action === 'play-from-daily') {
        playDailyListInOrder(idx);
      } else if (action === 'move-daily-up') {
        moveDailyItem(idx, -1);
      } else if (action === 'move-daily-down') {
        moveDailyItem(idx, 1);
      } else if (action === 'load-starter-daily') {
        loadStarterDailyList();
      }
    });

    // Light dismiss for native <dialog> backdrop clicks
    [el.sleepDialog, el.downloadDialog, el.settingsDialog].forEach((dlg) => {
      dlg.addEventListener('click', (e) => {
        if (e.target === dlg) dlg.close();
      });
    });

    // Sleep timer options
    el.sleepDialog.addEventListener('click', (e) => {
      const opt = e.target.closest('[data-sleep-min]');
      if (!opt) return;
      setSleepTimer(opt.getAttribute('data-sleep-min'));
      el.sleepDialog.close();
    });

    // Player controls
    el.playerMinimize.addEventListener('click', minimizePlayer);
    el.playerClose.addEventListener('click', closePlayerCompletely);
    el.miniExpand.addEventListener('click', openPlayerOverlay);
    el.miniPlayPause.addEventListener('click', togglePlayPause);
    el.miniClose.addEventListener('click', closePlayerCompletely);

    el.modeWatch.addEventListener('click', () => setPlayerMode('video', true));
    el.modeListen.addEventListener('click', () => setPlayerMode('listen', true));
    el.queueStop.addEventListener('click', () => {
      state.queueIds = [];
      state.queueIndex = -1;
      updateQueueBanner();
      showToast('Exited daily list queue');
    });

    el.btnPlayPause.addEventListener('click', togglePlayPause);
    el.btnBack15.addEventListener('click', () => skipBy(-15));
    el.btnFwd15.addEventListener('click', () => skipBy(15));
    el.btnPrev.addEventListener('click', () => {
      if (state.queueIds.length && state.queueIndex > 0) {
        state.queueIndex -= 1;
        playItem(state.queueIds[state.queueIndex], { keepQueue: true, startSec: 0 });
      }
    });
    el.btnNext.addEventListener('click', () => {
      if (state.queueIds.length && state.queueIndex + 1 < state.queueIds.length) {
        state.queueIndex += 1;
        playItem(state.queueIds[state.queueIndex], { keepQueue: true, startSec: 0 });
      }
    });

    el.seekSlider.addEventListener('input', () => {
      el.timeCurrent.textContent = formatTime(Number(el.seekSlider.value));
    });
    el.seekSlider.addEventListener('change', () => {
      seekToSeconds(Number(el.seekSlider.value));
    });

    el.btnLoop.addEventListener('click', () => {
      state.prefs.loopOne = !state.prefs.loopOne;
      savePrefs();
      updateLoopButtonUI();
      showToast(state.prefs.loopOne ? 'Loop One enabled' : 'Loop One turned off');
    });

    el.btnSleep.addEventListener('click', () => {
      el.sleepDialog.showModal();
    });

    el.btnPlayerFav.addEventListener('click', () => {
      if (state.currentItem) toggleFavorite(state.currentItem.id);
    });

    el.btnPlayerDownload.addEventListener('click', () => {
      if (state.currentItem) openDownloadDialog(state.currentItem.id);
    });

    el.btnDimScreen.addEventListener('click', enterDimMode);
    el.btnWakeDim.addEventListener('click', exitDimMode);
    el.dimCurtain.addEventListener('click', exitDimMode);

    // Offline HTML5 Audio ended handler
    el.offlineAudio.addEventListener('ended', handleTrackEnded);

    // Android Pixel back-button handler
    window.__satsangHandleBack = () => {
      if (!el.dimCurtain.hidden) {
        exitDimMode();
        return true;
      }
      if (el.downloadDialog.open) {
        el.downloadDialog.close();
        return true;
      }
      if (el.sleepDialog.open) {
        el.sleepDialog.close();
        return true;
      }
      if (el.settingsDialog.open) {
        el.settingsDialog.close();
        return true;
      }
      if (!el.playerOverlay.hidden) {
        minimizePlayer();
        return true;
      }
      if (state.searchQuery) {
        el.searchInput.value = '';
        state.searchQuery = '';
        el.searchClear.hidden = true;
        renderAll();
        return true;
      }
      if (state.activeSection !== 'all') {
        state.activeSection = 'all';
        renderAll();
        return true;
      }
      return false;
    };
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && !isAndroidNative()) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  /* ------------------------------------------------------------------------
     Bootstrap
     ------------------------------------------------------------------------ */
  loadPersistedState();
  bindEvents();
  registerServiceWorker();
  ensureYouTubeApiLoaded();
  loadCatalog();
})();
