// Inline SVG instead of emoji for anything set dynamically — emoji render
// as a different glyph per OS/browser (Windows vs Android vs iOS emoji
// sets); SVG paths look identical everywhere.
const ICONS = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg>',
  volume:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>',
  muted:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  starFilled:
    '<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>',
  pencil:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  moreVertical:
    '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>',
  playNext:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6v12l8-6z" fill="currentColor" stroke="none"/><line x1="16" y1="6" x2="16" y2="12"/><line x1="13" y1="9" x2="19" y2="9"/></svg>',
  check:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  copy:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  cloud:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a5 5 0 0 1-1-9.9A6 6 0 0 1 19 8.5a4.5 4.5 0 0 1-1.5 10.5z"/></svg>',
};

// Server playlists get a cloud icon (local ones stay plain text) — the
// only visible cue distinguishing two playlists that share a name.
// Built via DOM nodes rather than innerHTML string interpolation so a
// playlist name containing HTML-special characters can't inject markup.
function appendPlaylistSourceIcon(el, source) {
  if (source !== 'server') {
    return;
  }
  const icon = document.createElement('span');
  icon.className = 'playlist-source-icon';
  icon.innerHTML = ICONS.cloud;
  icon.title = 'Stored on the server';
  el.appendChild(icon);
}

// iOS Safari silently ignores HTMLMediaElement.volume — it's a WebKit
// platform restriction (volume can only be changed via the hardware
// buttons/Control Center), not a bug in our code, confirmed live on an
// iPhone SE. No feature-detection is possible (the setter doesn't throw,
// it just has no audible effect), so this is a UA sniff to at least tell
// the user why the slider does nothing in Local mode, rather than let it
// look broken. iPadOS 13+ disguises itself as "MacIntel" in the UA, hence
// the maxTouchPoints check.
function isIOS(userAgent, platform, maxTouchPoints) {
  if (/iPad|iPhone|iPod/.test(userAgent)) {
    return true;
  }
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

function isYoutubeUrl(input) {
  return /^https?:\/\/(?:(www|music|m)\.)?(?:youtube\.com\/(?:watch\?|playlist\?|shorts\/)|youtu\.be\/)/i.test(
    input.trim()
  );
}

function extractYoutubePlaylistId(url) {
  const match = /[?&]list=([a-zA-Z0-9_-]+)/.exec(url || '');
  return match ? match[1] : null;
}

// Auto-generated "Mix"/Radio lists (list id starts with RD) aren't real
// playlists — the YouTube Data API's playlistItems endpoint can't look
// them up — so they're routed to a separate yt-dlp-backed resolver
// instead of the Data-API-based playlist import below.
function isYoutubeMixPlaylistId(id) {
  return /^RD/i.test(id || '');
}

// Any URL carrying a `list=` param is treated as "import the whole
// playlist" — whether it's a dedicated playlist page
// (youtube.com/playlist?list=X) or a video played within a playlist
// context (watch?v=X&list=Y). Mix/Radio lists are excluded here since
// they need the separate resolver above.
function isYoutubePlaylistUrl(input) {
  const id = extractYoutubePlaylistId(input);
  return !!id && !isYoutubeMixPlaylistId(id);
}

function isYoutubeMixPlaylistUrl(input) {
  return isYoutubeMixPlaylistId(extractYoutubePlaylistId(input));
}

// The same video can appear as youtube.com/watch?v=X, youtu.be/X, or with
// extra query params depending on whether the URL came from a search
// result or a pasted link — matching by raw URL string can miss the same
// video. Extract the actual 11-char video id and match on that instead.
function extractYoutubeVideoId(url) {
  if (!url) {
    return null;
  }
  const patterns = [
    /[?&]v=([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{11})/,
    /[?&]list=RD([a-zA-Z0-9_-]{11})/i
  ];
  for (const pattern of patterns) {
    const match = pattern.exec(url);
    if (match) {
      return match[1];
    }
  }
  return null;
}

// OwnTone has been observed returning a garbage volume (e.g. 773094144)
// when no output is actively selected (notably right after /api/player/stop)
// — a quirk in OwnTone's own state, not something we can fix from here.
// Treat anything outside 0-100 as "unknown" rather than displaying it raw.
function sanitizeVolume(rawVolume) {
  return typeof rawVolume === 'number' && Number.isFinite(rawVolume) && rawVolume >= 0 && rawVolume <= 100
    ? rawVolume
    : null;
}

function mapPlayerResponse(player) {
  return {
    isPlaying: player.state === 'play',
    progressSeconds: Math.floor((player.item_progress_ms || 0) / 1000),
    durationSeconds: Math.floor((player.item_length_ms || 0) / 1000),
    volume: sanitizeVolume(player.volume),
    currentItemId: player.item_id,
  };
}

function mapQueueResponse(queue, currentItemId) {
  const items = queue.items || [];
  const current = items.find((item) => item.id === currentItemId) || items[0];
  return { title: current ? current.title : '', isFifo: Boolean(current) && current.data_kind === 'pipe' };
}

function parseDurationStringToSeconds(str) {
  if (!str || typeof str !== 'string') {
    return 0;
  }
  const parts = str.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some((p) => isNaN(p) || p < 0)) {
    return 0;
  }
  if (parts.length === 1) {
    return parts[0];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return 0;
}

function getTrackDurationSeconds() {
  const item = typeof currentQueueItem === 'function' ? currentQueueItem() : null;
  if (item) {
    if (item.duration_string) {
      const fromStr = parseDurationStringToSeconds(item.duration_string);
      if (fromStr > 0) {
        return fromStr;
      }
    }
    if (Number.isFinite(item.duration_seconds) && item.duration_seconds > 0) {
      return item.duration_seconds;
    }
    if (Number.isFinite(item.item_length_ms) && item.item_length_ms > 0) {
      return Math.floor(item.item_length_ms / 1000);
    }
  }
  if (typeof currentTrackInfo !== 'undefined' && currentTrackInfo) {
    if (currentTrackInfo.durationString) {
      const fromStr = parseDurationStringToSeconds(currentTrackInfo.durationString);
      if (fromStr > 0) {
        return fromStr;
      }
    }
    if (Number.isFinite(currentTrackInfo.durationSeconds) && currentTrackInfo.durationSeconds > 0) {
      return currentTrackInfo.durationSeconds;
    }
  }
  if (typeof nowPlayingVideoId === 'function') {
    const playingId = nowPlayingVideoId();
    if (playingId) {
      const queue = (typeof isLocalMode === 'function' && isLocalMode()) ? localQueue : serverQueue;
      const foundInQueue = (queue && Array.isArray(queue.items) ? queue.items : []).find(
        (i) => typeof extractYoutubeVideoId === 'function' && extractYoutubeVideoId(i.webpage_url) === playingId
      );
      if (foundInQueue && foundInQueue.duration_string) {
        const fromStr = parseDurationStringToSeconds(foundInQueue.duration_string);
        if (fromStr > 0) {
          return fromStr;
        }
      }
      if (typeof activeItems === 'function') {
        const foundInActive = activeItems().find(
          (i) => typeof extractYoutubeVideoId === 'function' && extractYoutubeVideoId(i.webpage_url) === playingId
        );
        if (foundInActive && foundInActive.duration_string) {
          const fromStr = parseDurationStringToSeconds(foundInActive.duration_string);
          if (fromStr > 0) {
            return fromStr;
          }
        }
      }
    }
  }
  if (typeof isLocalMode === 'function' && isLocalMode() && typeof document !== 'undefined') {
    const audio = document.getElementById('browser-stream-audio');
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      return audio.duration;
    }
  }
  return 0;
}

function getLocalTrackDurationSeconds() {
  return getTrackDurationSeconds();
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    isIOS,
    isYoutubeUrl,
    extractYoutubeVideoId,
    extractYoutubePlaylistId,
    isYoutubePlaylistUrl,
    isYoutubeMixPlaylistUrl,
    mapPlayerResponse,
    mapQueueResponse,
    sanitizeVolume,
    insertAfterIndex,
    nextLocalQueueIndex,
    clearSearchResults,
    getSearchResults: () => searchResults,
    parseDurationStringToSeconds,
    getTrackDurationSeconds,
    getLocalTrackDurationSeconds,
    formatTime,
  };
}

let searchResults = [];
// Playlists live in two independent stores regardless of the current
// playback mode — localPlaylists/serverPlaylists are the raw per-store
// arrays (no source tag), `playlists` is the merged, source-tagged view
// everything else reads from. mergePlaylists() rebuilds it after either
// store changes — never assign to `playlists` directly.
let localPlaylists = [];
let serverPlaylists = [];
let playlists = [];
let currentPlaylistName = null;
let currentPlaylistSource = null; // 'local' | 'server'
let currentView = 'search';

const LS_KEYS = {
  playMode: 'ytb-tone-play-mode',
  searchResults: 'ytb-tone-local-search',
  playlists: 'ytb-tone-local-playlists',
  currentPlaylist: 'ytb-tone-local-current-playlist',
  currentPlaylistSource: 'ytb-tone-local-current-playlist-source',
  volume: 'ytb-tone-local-volume',
  shuffle: 'ytb-tone-local-shuffle',
  repeat: 'ytb-tone-local-repeat',
  autoAdvance: 'ytb-tone-local-auto-advance',
  queue: 'ytb-tone-local-queue',
};

function mergePlaylists() {
  playlists = [
    ...localPlaylists.map((p) => ({ ...p, source: 'local' })),
    ...serverPlaylists.map((p) => ({ ...p, source: 'server' })),
  ];
}

// The single place currentPlaylistName/currentPlaylistSource change, so
// the selection always persists together (a name alone is ambiguous now
// that a local and a server playlist can share it).
function selectPlaylist(name, source) {
  currentPlaylistName = name;
  currentPlaylistSource = source;
  if (name && source) {
    localStorage.setItem(LS_KEYS.currentPlaylist, name);
    localStorage.setItem(LS_KEYS.currentPlaylistSource, source);
  }
}

// Restores the last-selected playlist after (re)loading both stores —
// keeps the current selection if it's still around, else falls back to
// whatever was persisted, else the first playlist, else nothing.
function restoreCurrentPlaylistSelection() {
  const stillValid = playlists.some((p) => p.name === currentPlaylistName && p.source === currentPlaylistSource);
  if (stillValid) {
    return;
  }
  const storedName = localStorage.getItem(LS_KEYS.currentPlaylist);
  const storedSource = localStorage.getItem(LS_KEYS.currentPlaylistSource);
  const stored = playlists.find((p) => p.name === storedName && p.source === storedSource);
  if (stored) {
    selectPlaylist(stored.name, stored.source);
  } else if (playlists.length > 0) {
    selectPlaylist(playlists[0].name, playlists[0].source);
  } else {
    selectPlaylist(null, null);
  }
}

function saveLocalQueue() {
  writeLocalStorageJson(LS_KEYS.queue, localQueue);
}

function backfillMissingDurations(items) {
  if (!Array.isArray(items) || items.length === 0 || typeof YOUTUBE_API_KEY === 'undefined' || !YOUTUBE_API_KEY) {
    return;
  }
  const missing = items.filter((item) => !item.duration_string && item.webpage_url);
  if (missing.length === 0) {
    return;
  }
  const videoIds = missing.map((item) => extractYoutubeVideoId(item.webpage_url)).filter(Boolean);
  if (videoIds.length === 0) {
    return;
  }
  fetchDurationsById(videoIds).then((durationById) => {
    let changed = false;
    items.forEach((item) => {
      if (!item.duration_string && item.webpage_url) {
        const id = extractYoutubeVideoId(item.webpage_url);
        if (id && durationById[id]) {
          item.duration_string = durationById[id];
          changed = true;
        }
      }
    });
    if (changed) {
      if (isLocalMode()) {
        saveLocalQueue();
        if (currentView === 'search') {
          renderResults();
        }
      }
    }
  }).catch(() => {});
}

function loadLocalQueue() {
  const stored = readLocalStorageJson(LS_KEYS.queue, null);
  if (stored && Array.isArray(stored.items) && Number.isInteger(stored.current_index)) {
    localQueue = stored;
    if (!Number.isFinite(localQueue.progress_seconds)) {
      localQueue.progress_seconds = 0;
    }
    backfillMissingDurations(localQueue.items);
  }
}

let playMode = 'owntone';
let localQueue = { items: [], current_index: -1 };
let wsConnection = null;
let playerStatePollTimer = null;

function isLocalMode() {
  return playMode === 'local';
}

function readLocalStorageJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return fallback;
  }
}

function writeLocalStorageJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // Storage full or unavailable — ignore.
  }
}

function saveLocalSearchResults() {
  writeLocalStorageJson(LS_KEYS.searchResults, searchResults);
}

function loadLocalSearchResults() {
  searchResults = readLocalStorageJson(LS_KEYS.searchResults, []);
  backfillMissingDurations(searchResults);
  if (currentView === 'search') {
    renderResults();
  }
}

function saveLocalPlaylists() {
  writeLocalStorageJson(LS_KEYS.playlists, localPlaylists);
}

function loadLocalPlaylistsFromStorage() {
  localPlaylists = readLocalStorageJson(LS_KEYS.playlists, []);
  if (Array.isArray(localPlaylists)) {
    localPlaylists.forEach((p) => {
      if (Array.isArray(p.items)) {
        backfillMissingDurations(p.items);
      }
    });
  }
}

function saveLocalPlaybackPrefs() {
  localStorage.setItem(LS_KEYS.shuffle, shuffleEnabled ? '1' : '');
  localStorage.setItem(LS_KEYS.repeat, repeatMode);
  localStorage.setItem(LS_KEYS.autoAdvance, autoAdvanceEnabled ? '1' : '0');
}

function loadLocalPlaybackPrefs() {
  shuffleEnabled = localStorage.getItem(LS_KEYS.shuffle) === '1';
  repeatMode = localStorage.getItem(LS_KEYS.repeat) || 'off';
  autoAdvanceEnabled = localStorage.getItem(LS_KEYS.autoAdvance) !== '0';
  const storedVolume = Number(localStorage.getItem(LS_KEYS.volume));
  if (Number.isFinite(storedVolume) && storedVolume >= 0 && storedVolume <= 100) {
    reflectVolumeUI(storedVolume);
    document.getElementById('browser-stream-audio').volume = storedVolume / 100;
  }
  document.getElementById('shuffle-btn').classList.toggle('active', shuffleEnabled);
  reflectRepeatUI();
  reflectAutoAdvanceUI();
  loadLocalQueue();
}

function applyPlayModeUI() {
  const local = isLocalMode();
  // Local mode: always hidden. OwnTone mode: hidden until the next player
  // poll confirms actual playback, rather than flashing visible right away
  // on switching back to OwnTone (applyPlayerState is what shows it once
  // player.isPlaying is actually true).
  document.getElementById('stream-btn').hidden = local || !lastKnownIsPlaying;
  document.getElementById('ws-status').hidden = local;
  document.getElementById('play-mode-toggle').dataset.mode = playMode;
  document.getElementById('progress-track').classList.toggle('seekable', local || Boolean(serverQueue.seekable));
  // iOS Safari silently ignores HTMLMediaElement.volume (see isIOS) — the
  // slider would just look broken in Local mode there, so hide it entirely.
  document.getElementById('volume-row').hidden = local && isIOS(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
  if (local) {
    loadLocalPlaybackPrefs();
  }
}

async function stopLocalPlayback() {
  const audio = document.getElementById('browser-stream-audio');
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  currentTrackInfo = { title: null, thumbnail: null, channel: null, webpageUrl: null };
  localQueue = { items: [], current_index: -1 };
  saveLocalQueue();
  lastKnownIsPlaying = false;
  renderNowPlaying();
  applyLocalPlayerState(false, 0, 0);
}

function disconnectOwnToneLiveUpdates() {
  if (wsConnection) {
    wsConnection.close();
    wsConnection = null;
  }
  clearInterval(playerStatePollTimer);
  playerStatePollTimer = null;
  document.getElementById('ws-status').classList.remove('ws-connected');
}

// Shared POST helper for backend.php: checks HTTP status, parses JSON safely,
// and forwards an optional AbortSignal so stale requests can be cancelled.
async function postBackend(action, params = {}, { signal } = {}) {
  const body = new URLSearchParams({ action, ...params });
  const res = await fetch('backend.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal,
  });
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch (_) {
    throw new Error('Invalid JSON response from server');
  }
}

function connectOwnToneLiveUpdates() {
  if (wsConnection || playerStatePollTimer) {
    return;
  }
  connectWebSocket();
  playerStatePollTimer = setInterval(refreshPlayerState, 15000);
}

async function setPlayMode(mode) {
  if (mode !== 'owntone' && mode !== 'local') {
    return;
  }
  if (mode === playMode) {
    return;
  }

  const toggleBtn = document.getElementById('play-mode-toggle');
  toggleBtn.classList.add('loading');
  toggleBtn.disabled = true;

  try {
    if (playMode === 'local') {
      await stopLocalPlayback();
    } else {
      disconnectOwnToneLiveUpdates();
      try {
        await fetch('backend.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'action=stop',
        });
      } catch (err) {
        // Best-effort — switching modes should still continue.
      }
    }

    playMode = mode;
    localStorage.setItem(LS_KEYS.playMode, playMode);
    applyPlayModeUI();
  } finally {
    toggleBtn.classList.remove('loading');
    toggleBtn.disabled = false;
  }

  // Playlists (local + server) don't depend on play mode — no reload
  // needed here, unlike search results, which local mode keeps separate.
  if (isLocalMode()) {
    disconnectOwnToneLiveUpdates();
    loadLocalSearchResults();
  } else {
    await loadLastSearch();
    connectOwnToneLiveUpdates();
    refreshPlayerState();
  }
}

function activeItems() {
  if (currentView === 'search') {
    return searchResults;
  }
  const playlist = playlists.find((p) => p.name === currentPlaylistName && p.source === currentPlaylistSource);
  return playlist ? playlist.items : [];
}

function renderResults() {
  const items = activeItems();

  const list = document.getElementById('results-list');
  list.innerHTML = '';

  if (items.length === 0) {
    const emptyEl = document.createElement('div');
    emptyEl.className = 'results-empty';
    emptyEl.textContent =
      currentView === 'search' ? 'No search results yet.' : 'Playlist is empty — save songs from search results.';
    list.appendChild(emptyEl);
    return;
  }

  items.forEach((item, index) => {
    const row = document.createElement('div');
    row.className = 'result-row';
    row.dataset.url = item.webpage_url;
    row.dataset.videoId = extractYoutubeVideoId(item.webpage_url) || '';
    if (row.dataset.videoId && row.dataset.videoId === nowPlayingVideoId()) {
      row.classList.add('playing');
    }

    // Thumb + title are the play target now (no separate Play button) —
    // everything else lives behind the "more" modal, mirroring how a
    // playlist pill's label plays/selects while its own "..." button
    // opens a menu for the rest. No dedicated drag handle either — a
    // quick tap plays, holding it down starts a drag (see
    // attachRowDragOrTap), same distinction most mobile reorderable
    // lists use.
    const playTarget = document.createElement('div');
    playTarget.className = 'result-play-target';
    attachRowDragOrTap(playTarget, row, items, () => playQueueItem(items, index));

    const thumb = document.createElement('img');
    thumb.src = item.thumbnail || '';
    thumb.alt = item.title;
    thumb.className = 'result-thumb';

    const meta = document.createElement('div');
    meta.className = 'result-meta';

    const titleEl = document.createElement('div');
    titleEl.className = 'result-title';
    titleEl.textContent = item.title;

    const channelEl = document.createElement('div');
    channelEl.className = 'result-channel';
    channelEl.textContent = item.channel || '';

    const durationEl = document.createElement('div');
    durationEl.className = 'result-duration';
    durationEl.textContent = item.duration_string || '';

    meta.append(titleEl, channelEl, durationEl);
    playTarget.append(thumb, meta);

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'result-more-btn';
    moreBtn.innerHTML = ICONS.moreVertical;
    moreBtn.title = 'Track options';
    moreBtn.setAttribute('aria-label', 'Track options');
    moreBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openRowActionsModal(item, items);
    });

    row.append(playTarget, moreBtn);
    list.appendChild(row);
  });

  // Rows are brand new DOM elements (list.innerHTML was cleared above),
  // so re-run the highlight/auto-scroll against them even if the playing
  // video id itself hasn't changed — e.g. switching to the Playlist tab
  // should still scroll to the playing item there on its own first render.
  lastAutoScrolledVideoId = null;
  updatePlayingHighlight();
}

let rowActionsItem = null;
let rowActionsItems = null;

function closeRowActionsModal() {
  document.getElementById('row-actions-modal-overlay').hidden = true;
  rowActionsItem = null;
  rowActionsItems = null;
}

// The "more" button on a Queue/Playlist row opens this — Play itself
// isn't listed here since the row's own thumb/title click already does
// that (see renderResults); this only holds the actions that don't have
// another trigger. No trigger-button icon to flash on success (there's
// no persistent per-row icon anymore), so playNext/openPlaylistModal/
// removeFromPlaylist are all called with a null triggerBtn.
function openRowActionsModal(item, items) {
  rowActionsItem = item;
  rowActionsItems = items;
  document.getElementById('row-actions-modal-title').textContent = item.title || '';

  const body = document.getElementById('row-actions-modal-body');
  body.innerHTML = '';

  const playNextBtn = document.createElement('button');
  playNextBtn.type = 'button';
  playNextBtn.className = 'modal-option-flat';
  playNextBtn.innerHTML = `${ICONS.playNext} Play next`;
  playNextBtn.addEventListener('click', () => {
    const target = rowActionsItem;
    closeRowActionsModal();
    playNext(target, null);
  });
  body.appendChild(playNextBtn);

  if (currentView === 'search') {
    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'modal-option-flat';
    saveBtn.innerHTML = `${ICONS.star} Save to playlist`;
    saveBtn.addEventListener('click', () => {
      const target = rowActionsItem;
      closeRowActionsModal();
      openPlaylistModal(target, null);
    });
    body.appendChild(saveBtn);
  } else {
    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'modal-option-flat modal-option-danger';
    removeBtn.innerHTML = `${ICONS.trash} Remove from playlist`;
    removeBtn.addEventListener('click', () => {
      const target = rowActionsItem;
      closeRowActionsModal();
      removeFromPlaylist(target.webpage_url, null);
    });
    body.appendChild(removeBtn);
  }

  document.getElementById('row-actions-modal-overlay').hidden = false;
}

// --- Drag-to-reorder (Queue and Playlist rows) ---
//
// Pointer Events (not native HTML5 drag-and-drop, which most mobile
// browsers don't support for touch) so the same code handles mouse and
// touch. A floating "ghost" clone follows the pointer directly (so it
// reads as an actual drag, not just rows silently swapping under your
// finger), while the real row — now just a placeholder — gets live-
// reordered in the DOM as the pointer crosses other rows, and the list
// auto-scrolls near its top/bottom edge so you can drop anywhere in a
// long list, not just whatever's currently on screen. On release, the
// final DOM order is read back and spliced into the SAME array
// reference activeItems() handed out (searchResults, or a playlist's
// own items array) — so the underlying data is already correct, and
// persistReorder just saves it.
let rowDragState = null;
let rowDragAutoScrollFrame = null;

const ROW_DRAG_EDGE_PX = 48;
const ROW_DRAG_SCROLL_SPEED = 12;
const ROW_LONG_PRESS_MS = 350;
const ROW_LONG_PRESS_CANCEL_PX = 8;

// No dedicated drag handle (it ate too much width on narrow screens) —
// the whole play target is both the tap-to-play and the press-to-drag
// surface, distinguished by hold duration: released quickly → play;
// held past ROW_LONG_PRESS_MS without much movement → drag starts.
// Deliberately doesn't preventDefault/touch-action:none the target, so
// a normal scroll swipe still works — if the browser decides a touch
// is a scroll, it fires pointercancel here, which aborts the pending
// long-press instead of fighting the scroll.
function attachRowDragOrTap(target, row, items, onTap) {
  target.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    const startX = event.clientX;
    const startY = event.clientY;
    let longPressFired = false;

    const timer = setTimeout(() => {
      longPressFired = true;
      cleanup();
      beginRowDrag(row, items, startX, startY);
    }, ROW_LONG_PRESS_MS);

    function cleanup() {
      clearTimeout(timer);
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onCancel);
    }
    function onMove(moveEvent) {
      const dx = Math.abs(moveEvent.clientX - startX);
      const dy = Math.abs(moveEvent.clientY - startY);
      if (dx > ROW_LONG_PRESS_CANCEL_PX || dy > ROW_LONG_PRESS_CANCEL_PX) {
        cleanup();
      }
    }
    function onUp() {
      const wasLongPress = longPressFired;
      cleanup();
      if (!wasLongPress) {
        onTap();
      }
    }
    function onCancel() {
      cleanup();
    }

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onCancel);
  });
}

function beginRowDrag(row, items, clientX, clientY) {
  const rowRect = row.getBoundingClientRect();
  const ghost = row.cloneNode(true);
  ghost.className = 'result-row result-row-ghost';
  ghost.style.width = `${rowRect.width}px`;
  ghost.style.top = `${rowRect.top}px`;
  ghost.style.left = `${rowRect.left}px`;
  document.body.appendChild(ghost);

  rowDragState = {
    row,
    items,
    ghost,
    grabOffsetY: clientY - rowRect.top,
    lastClientY: clientY,
  };
  row.classList.add('dragging');
  document.addEventListener('pointermove', onRowDragMove);
  document.addEventListener('pointerup', onRowDragEnd);
  document.addEventListener('pointercancel', onRowDragEnd);
  startRowDragAutoScroll();
}

function onRowDragMove(event) {
  if (!rowDragState) {
    return;
  }
  rowDragState.lastClientY = event.clientY;
  rowDragState.ghost.style.top = `${event.clientY - rowDragState.grabOffsetY}px`;

  const list = document.getElementById('results-list');
  const draggingRow = rowDragState.row;
  const y = event.clientY;

  // Recomputes the target slot from the cursor's current position among
  // ALL other rows on every move, rather than only checking immediately
  // adjacent siblings — a step-based "swap with whichever row you just
  // crossed" approach only works if a pointermove event fires for every
  // row boundary crossed, which a fast or coarse drag doesn't guarantee
  // (confirmed live: it silently stalled after one swap on a quick
  // drag). This way a single large jump still lands in the right place.
  const others = [...list.children].filter((row) => row !== draggingRow);
  let target = null;
  for (const row of others) {
    const rect = row.getBoundingClientRect();
    if (y < rect.top + rect.height / 2) {
      target = row;
      break;
    }
  }

  if (target) {
    if (target !== draggingRow.nextElementSibling) {
      list.insertBefore(draggingRow, target);
    }
  } else if (draggingRow !== list.lastElementChild) {
    list.appendChild(draggingRow);
  }
}

// Keeps scrolling #results-list while the pointer sits near its top/
// bottom edge during a drag (checked every frame, not just on move, so
// holding still near an edge keeps scrolling) — without this, you can't
// reorder something into or past whatever's currently off-screen.
function startRowDragAutoScroll() {
  const tick = () => {
    if (!rowDragState) {
      rowDragAutoScrollFrame = null;
      return;
    }
    const list = document.getElementById('results-list');
    const rect = list.getBoundingClientRect();
    const y = rowDragState.lastClientY;

    if (y < rect.top + ROW_DRAG_EDGE_PX) {
      list.scrollTop -= ROW_DRAG_SCROLL_SPEED;
    } else if (y > rect.bottom - ROW_DRAG_EDGE_PX) {
      list.scrollTop += ROW_DRAG_SCROLL_SPEED;
    }
    rowDragAutoScrollFrame = requestAnimationFrame(tick);
  };
  rowDragAutoScrollFrame = requestAnimationFrame(tick);
}

function onRowDragEnd() {
  if (!rowDragState) {
    return;
  }
  const { row, items, ghost } = rowDragState;
  ghost.remove();
  row.classList.remove('dragging');
  document.removeEventListener('pointermove', onRowDragMove);
  document.removeEventListener('pointerup', onRowDragEnd);
  document.removeEventListener('pointercancel', onRowDragEnd);
  if (rowDragAutoScrollFrame) {
    cancelAnimationFrame(rowDragAutoScrollFrame);
    rowDragAutoScrollFrame = null;
  }
  rowDragState = null;

  const list = document.getElementById('results-list');
  const newOrder = [...list.children]
    .map((r) => items.find((entry) => entry.webpage_url === r.dataset.url))
    .filter(Boolean);
  items.length = 0;
  items.push(...newOrder);
  persistReorder(items);
}

// `items` is already the live searchResults/playlist.items reference
// (see the comment above enableRowDrag) — this only needs to persist
// it, plus keep the actual playback queue's order in sync when it's the
// same list that's currently playing.
function persistReorder(items) {
  if (currentView === 'playlist') {
    if (currentPlaylistSource === 'local') {
      saveLocalPlaylists();
    } else {
      persistServerPlaylistOrder(currentPlaylistName, items);
    }
    return;
  }

  cacheLastSearch(items);

  const queue = isLocalMode() ? localQueue : serverQueue;
  if (queue.current_index >= 0 && queue.items.length === items.length) {
    const currentUrl = queue.items[queue.current_index] && queue.items[queue.current_index].webpage_url;
    queue.items = items;
    const newIndex = items.findIndex((entry) => entry.webpage_url === currentUrl);
    if (newIndex >= 0) {
      queue.current_index = newIndex;
    }
    if (isLocalMode()) {
      saveLocalQueue();
    } else {
      persistServerQueueOrder(queue.items, queue.current_index);
    }
    prefetchNextQueueTracks();
  }
}

async function persistServerPlaylistOrder(name, items) {
  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=playlist_set_items&name=${encodeURIComponent(name)}&items=${encodeURIComponent(JSON.stringify(items))}`,
    });
    const data = await res.json();
    if (data.status === 'ok') {
      serverPlaylists = data.playlists;
      mergePlaylists();
    } else {
      showError(data.message || 'Reorder failed');
    }
  } catch (err) {
    showError('Reorder request failed');
  }
}

async function persistServerQueueOrder(items, currentIndex) {
  try {
    await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=queue_reorder&items=${encodeURIComponent(JSON.stringify(items))}&current_index=${currentIndex}`,
    });
  } catch (err) {
    // Best-effort — this tab's own in-memory order is already correct
    // either way; only the daemon's view (for auto-advance) would lag.
  }
}

function parseIso8601Duration(iso) {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || '') || [];
  const hours = parseInt(match[1] || '0', 10);
  const minutes = parseInt(match[2] || '0', 10);
  const seconds = parseInt(match[3] || '0', 10);
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

// Batches videos.list calls in groups of 50 (the API's per-request cap on
// comma-separated ids) — search results never exceed 30 so this never
// mattered there, but a playlist commonly has more than 50 items.
async function fetchDurationsById(videoIds) {
  const durationById = {};
  for (let i = 0; i < videoIds.length; i += 50) {
    const batch = videoIds.slice(i, i + 50);
    if (batch.length === 0) {
      continue;
    }
    const detailsUrl =
      'https://www.googleapis.com/youtube/v3/videos' +
      `?key=${encodeURIComponent(YOUTUBE_API_KEY)}` +
      `&part=contentDetails&id=${batch.join(',')}`;
    const detailsRes = await fetch(detailsUrl);
    const detailsData = await detailsRes.json();
    (detailsData.items || []).forEach((v) => {
      durationById[v.id] = parseIso8601Duration(v.contentDetails.duration);
    });
  }
  return durationById;
}

// Runs entirely in the browser against YouTube's official Data API v3 —
// deliberately NOT routed through the backend, since the previous
// yt-dlp-based server-side search was heavy enough to freeze the host
// under normal use (30 videos of full metadata extraction per search).
async function searchYouTube(query) {
  if (typeof YOUTUBE_API_KEY === 'undefined' || !YOUTUBE_API_KEY) {
    throw new Error('YouTube API key not configured — copy config.example.js to config.js');
  }

  const searchUrl =
    'https://www.googleapis.com/youtube/v3/search' +
    `?key=${encodeURIComponent(YOUTUBE_API_KEY)}` +
    '&part=snippet&type=video&maxResults=30' +
    `&q=${encodeURIComponent(query)}`;

  const searchRes = await fetch(searchUrl);
  const searchData = await searchRes.json();

  if (searchData.error) {
    throw new Error(searchData.error.message || 'YouTube search failed');
  }

  const items = searchData.items || [];
  const videoIds = items.map((item) => item.id.videoId).filter(Boolean);
  const durationById = await fetchDurationsById(videoIds);

  return items.map((item) => ({
    title: item.snippet.title,
    webpage_url: `https://www.youtube.com/watch?v=${item.id.videoId}`,
    duration_string: durationById[item.id.videoId] || '',
    thumbnail: (item.snippet.thumbnails.medium || item.snippet.thumbnails.default || {}).url || '',
    channel: item.snippet.channelTitle,
  }));
}

// Same client-side approach as search (never touches the backend/yt-dlp).
// Paginates via nextPageToken, capped at 5 pages (250 videos) so a
// pathological giant playlist can't hang the tab fetching indefinitely.
async function fetchYoutubePlaylistItems(playlistId) {
  if (typeof YOUTUBE_API_KEY === 'undefined' || !YOUTUBE_API_KEY) {
    throw new Error('YouTube API key not configured — copy config.example.js to config.js');
  }

  let items = [];
  let pageToken = '';
  for (let page = 0; page < 5; page++) {
    const url =
      'https://www.googleapis.com/youtube/v3/playlistItems' +
      `?key=${encodeURIComponent(YOUTUBE_API_KEY)}` +
      '&part=snippet&maxResults=50' +
      `&playlistId=${encodeURIComponent(playlistId)}` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const res = await fetch(url);
    const data = await res.json();

    if (data.error) {
      throw new Error(data.error.message || 'YouTube playlist lookup failed');
    }

    items = items.concat(data.items || []);
    pageToken = data.nextPageToken || '';
    if (!pageToken) {
      break;
    }
  }

  // Deleted/private videos still occupy a slot in the playlist listing
  // but have no real video behind them — nothing to play, so skip them.
  items = items.filter(
    (item) =>
      item.snippet &&
      item.snippet.resourceId &&
      item.snippet.resourceId.videoId &&
      item.snippet.title !== 'Deleted video' &&
      item.snippet.title !== 'Private video'
  );

  const videoIds = items.map((item) => item.snippet.resourceId.videoId);
  const durationById = await fetchDurationsById(videoIds);

  return items.map((item) => {
    const videoId = item.snippet.resourceId.videoId;
    return {
      title: item.snippet.title,
      webpage_url: `https://www.youtube.com/watch?v=${videoId}`,
      duration_string: durationById[videoId] || '',
      thumbnail: (item.snippet.thumbnails.medium || item.snippet.thumbnails.default || {}).url || '',
      // videoOwnerChannelTitle is the video's own uploader; a playlistItem's
      // plain channelTitle is the PLAYLIST owner instead, wrong for videos
      // added to the playlist from other channels.
      channel: item.snippet.videoOwnerChannelTitle || item.snippet.channelTitle || '',
    };
  });
}

function cacheLastSearch(results) {
  if (isLocalMode()) {
    searchResults = results;
    saveLocalSearchResults();
    return;
  }

  fetch('backend.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `action=cache_search&results=${encodeURIComponent(JSON.stringify(results))}`,
  }).catch(() => {
    // Best-effort only — losing the cross-device cache isn't worth surfacing an error for.
  });
}

function clearSearchResults() {
  searchResults = [];
  cacheLastSearch(searchResults);
  if (typeof document !== 'undefined') {
    switchView('search');
  }
}

async function runSearch(query) {
  setActiveTab('search');
  showLoading('Searching...');

  try {
    searchResults = await searchYouTube(query);
    renderResults();
    cacheLastSearch(searchResults);
  } catch (err) {
    renderResults();
    showError(err.message || 'Search request failed');
  }
}

// Resolves every video in a pasted playlist link into the search results
// list — same list you'd get from a text search, so Play/Save/Play-all
// all work on it unchanged.
async function runPlaylistImport(url) {
  setActiveTab('search');
  showLoading('Loading playlist...');

  const playlistId = extractYoutubePlaylistId(url);
  if (!playlistId) {
    renderResults();
    showError('Could not find a playlist in that link');
    return;
  }

  try {
    searchResults = await fetchYoutubePlaylistItems(playlistId);
    if (searchResults.length === 0) {
      renderResults();
      showError('Playlist is empty, or none of its videos are available');
      return;
    }
    renderResults();
    cacheLastSearch(searchResults);
    document.getElementById('search-input').value = '';
  } catch (err) {
    try {
      const res = await fetch('backend.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `action=resolve_mix_playlist&url=${encodeURIComponent(url)}`,
      });
      const data = await res.json();
      if (data && data.status === 'ok' && Array.isArray(data.items) && data.items.length > 0) {
        searchResults = data.items;
        renderResults();
        cacheLastSearch(searchResults);
        document.getElementById('search-input').value = '';
        return;
      }
    } catch (_) {}
    renderResults();
    showError(err.message || 'Playlist request failed');
  }
}

async function resolveUrlToResult(url) {
  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=resolve_url&url=${encodeURIComponent(url)}`,
    });
    const data = await res.json();

    if (data && data.webpage_url) {
      if (!data.duration_string && typeof YOUTUBE_API_KEY !== 'undefined' && YOUTUBE_API_KEY) {
        const videoId = extractYoutubeVideoId(data.webpage_url);
        if (videoId) {
          try {
            const durationById = await fetchDurationsById([videoId]);
            if (durationById[videoId]) {
              data.duration_string = durationById[videoId];
            }
          } catch (_) {}
        }
      }
      searchResults = [data];
      document.getElementById('search-input').value = '';
      if (currentView !== 'search') {
        switchView('search');
      } else {
        renderResults();
      }
      cacheLastSearch(searchResults);
    } else {
      showError((data && data.message) || 'Could not resolve URL');
    }
  } catch (err) {
    showError('Resolve request failed');
  }
}

// Mix/Radio lists are dynamically generated and not retrievable via the
// YouTube Data API, so this goes through the backend's yt-dlp-based
// flat-playlist resolver instead of fetchYoutubePlaylistItems.
async function resolveYoutubeMixPlaylist(url) {
  setActiveTab('search');
  showLoading('Loading mix...');

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=resolve_mix_playlist&url=${encodeURIComponent(url)}`,
    });
    const data = await res.json();

    if (data && data.status === 'ok' && Array.isArray(data.items) && data.items.length > 0) {
      searchResults = data.items;
      renderResults();
      cacheLastSearch(searchResults);
      document.getElementById('search-input').value = '';
    } else {
      const seedVideoId = extractYoutubeVideoId(url);
      if (seedVideoId) {
        const seedUrl = `https://www.youtube.com/watch?v=${seedVideoId}`;
        await resolveUrlToResult(seedUrl);
        return;
      }
      renderResults();
      showError((data && data.message) || 'Could not resolve this mix/radio playlist');
    }
  } catch (err) {
    const seedVideoId = extractYoutubeVideoId(url);
    if (seedVideoId) {
      const seedUrl = `https://www.youtube.com/watch?v=${seedVideoId}`;
      await resolveUrlToResult(seedUrl);
      return;
    }
    renderResults();
    showError('Mix playlist request failed');
  }
}

function setActiveTab(view) {
  currentView = view;
  document.getElementById('tab-search').classList.toggle('active', view === 'search');
  document.getElementById('tab-playlist').classList.toggle('active', view === 'playlist');
}

function switchView(view) {
  setActiveTab(view);
  document.getElementById('playlist-controls').style.display = view === 'playlist' ? 'flex' : 'none';

  if (view === 'playlist') {
    loadPlaylists();
  } else {
    renderResults();
  }
}

function playAll() {
  const items = activeItems();
  if (items.length > 0) {
    playQueueItem(items, 0);
  }
}

// Pure so it's testable without a DOM/queue global — clamps so it still
// works with an empty queue or a stale/negative afterIndex (nothing
// currently playing).
function insertAfterIndex(items, afterIndex, item) {
  const insertAt = Math.max(0, Math.min(afterIndex + 1, items.length));
  return [...items.slice(0, insertAt), item, ...items.slice(insertAt)];
}

function toPlaylistEntry(item) {
  return {
    webpage_url: item.webpage_url || '',
    title: item.title || '',
    thumbnail: item.thumbnail || '',
    duration_string: item.duration_string || '',
    channel: item.channel || '',
  };
}

async function playNext(item, triggerBtn) {
  if (triggerBtn) {
    triggerBtn.disabled = true;
  }

  const flashSuccess = () => {
    if (!triggerBtn) {
      return;
    }
    triggerBtn.innerHTML = ICONS.check;
    setTimeout(() => {
      triggerBtn.innerHTML = ICONS.playNext;
    }, 1200);
  };

  if (isLocalMode()) {
    localQueue.items = insertAfterIndex(localQueue.items, localQueue.current_index, toPlaylistEntry(item));
    saveLocalQueue();
    flashSuccess();
    // It's about to play right after the current track, possibly well
    // before the normal near-end-of-track prefetch window would ever
    // trigger for it (e.g. the current track is long) — warm it now.
    prefetchStreamUrl(item.webpage_url);
    if (triggerBtn) {
      triggerBtn.disabled = false;
    }
    return;
  }

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=queue_play_next&item=${encodeURIComponent(JSON.stringify(toPlaylistEntry(item)))}`,
    });
    const data = await res.json();
    if (data.status === 'ok') {
      serverQueue.items = data.items;
      flashSuccess();
      prefetchStreamUrl(item.webpage_url);
    } else {
      showError(data.message || 'Play Next failed');
    }
  } catch (err) {
    showError('Play Next request failed');
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
    }
  }
}

async function loadLastSearch() {
  if (isLocalMode()) {
    loadLocalSearchResults();
    return;
  }

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'action=last_search',
    });
    const data = await res.json();

    if (Array.isArray(data) && data.length > 0) {
      searchResults = data;
      if (currentView === 'search') {
        renderResults();
      }
    }
  } catch (err) {
    // No cached search yet, or request failed — leave the results list empty.
  }
}

// Always loads BOTH stores regardless of the current play mode — local
// playlists live in this browser only, server playlists live on
// chainedbox, and either can be browsed/played/cloned no matter which
// engine (OwnTone or the in-browser <audio>) is actually playing.
async function loadPlaylists() {
  loadLocalPlaylistsFromStorage();

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'action=playlists_list',
    });
    const data = await res.json();
    serverPlaylists = Array.isArray(data) ? data : [];
  } catch (err) {
    // Server unreachable — local playlists still work fine on their own.
    serverPlaylists = [];
  }

  mergePlaylists();
  restoreCurrentPlaylistSelection();
  renderPlaylistSelector();
  renderResults();
}

function renderPlaylistSelector() {
  const selector = document.getElementById('playlist-selector');
  selector.innerHTML = '';

  playlists.forEach((playlist) => {
    const pill = document.createElement('div');
    pill.className = 'playlist-pill';
    pill.classList.toggle('active', playlist.name === currentPlaylistName && playlist.source === currentPlaylistSource);

    // A separate label button (selects/browses the playlist, the common
    // case) and a "more" button (opens the play/rename/delete/copy modal)
    // — the modal used to open on every single click here, which made
    // just switching which playlist you're browsing require an extra
    // dismiss every time.
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'playlist-pill-label';
    label.textContent = `${playlist.name} (${playlist.items.length})`;
    label.addEventListener('click', () => {
      selectPlaylist(playlist.name, playlist.source);
      renderPlaylistSelector();
      renderResults();
    });

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'playlist-pill-more';
    moreBtn.setAttribute('aria-label', 'Playlist options');
    moreBtn.innerHTML = ICONS.moreVertical;
    moreBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openPlaylistActionsModal(playlist.name, playlist.source);
    });

    pill.appendChild(label);
    // Server playlists get a cloud icon — the only visible cue telling
    // apart two playlists that share a name. Local playlists get none.
    if (playlist.source === 'server') {
      const badge = document.createElement('span');
      badge.className = 'playlist-pill-badge playlist-pill-badge-server';
      badge.innerHTML = ICONS.cloud;
      badge.title = 'Stored on the server';
      pill.appendChild(badge);
    }
    pill.appendChild(moreBtn);
    selector.appendChild(pill);
  });
}

let playlistActionsTargetName = null;
let playlistActionsTargetSource = null;

function closePlaylistActionsModal() {
  document.getElementById('playlist-actions-modal-overlay').hidden = true;
  playlistActionsTargetName = null;
  playlistActionsTargetSource = null;
}

function openPlaylistActionsModal(name, source) {
  playlistActionsTargetName = name;
  playlistActionsTargetSource = source;
  const titleEl = document.getElementById('playlist-actions-modal-title');
  titleEl.textContent = '';
  appendPlaylistSourceIcon(titleEl, source);
  titleEl.appendChild(document.createTextNode(name));
  renderPlaylistActionsMenu();
  document.getElementById('playlist-actions-modal-overlay').hidden = false;
}

// The modal's default screen: Play/Rename/Copy/Delete. Rename and Delete
// swap the body for an inline form/confirm (renderPlaylistActionsRename,
// renderPlaylistActionsDeleteConfirm) instead of a native prompt()/
// confirm() — those look jarringly out of place against the app's own
// modal styling.
function renderPlaylistActionsMenu() {
  const name = playlistActionsTargetName;
  const source = playlistActionsTargetSource;
  const body = document.getElementById('playlist-actions-modal-body');
  body.innerHTML = '';

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'modal-option';
  playBtn.innerHTML = `${ICONS.play} Play`;
  playBtn.addEventListener('click', () => {
    // Explicitly plays THIS target's items, not activeItems() — the
    // "more" button opens this modal independently of which pill is
    // currently selected/shown below, so relying on the current
    // selection here would sometimes play the wrong playlist.
    const target = playlists.find((p) => p.name === name && p.source === source);
    closePlaylistActionsModal();
    if (target && target.items.length > 0) {
      playQueueItem(target.items, 0);
    }
  });

  const renameBtn = document.createElement('button');
  renameBtn.type = 'button';
  renameBtn.className = 'modal-option';
  renameBtn.innerHTML = `${ICONS.pencil} Rename`;
  renameBtn.addEventListener('click', renderPlaylistActionsRename);

  const cloneBtn = document.createElement('button');
  cloneBtn.type = 'button';
  cloneBtn.className = 'modal-option';
  cloneBtn.innerHTML = source === 'local' ? `${ICONS.copy} Copy to Server` : `${ICONS.copy} Copy to Local`;
  cloneBtn.addEventListener('click', () => {
    closePlaylistActionsModal();
    clonePlaylist(name, source);
  });

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'modal-option modal-option-danger';
  deleteBtn.innerHTML = `${ICONS.trash} Delete`;
  deleteBtn.addEventListener('click', renderPlaylistActionsDeleteConfirm);

  body.append(playBtn, renameBtn, cloneBtn, deleteBtn);
}

function renderPlaylistActionsRename() {
  const oldName = playlistActionsTargetName;
  const source = playlistActionsTargetSource;
  const body = document.getElementById('playlist-actions-modal-body');
  body.innerHTML = '';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'modal-inline-input';
  input.value = oldName;
  body.appendChild(input);

  const actions = document.createElement('div');
  actions.className = 'modal-inline-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'modal-inline-btn';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', renderPlaylistActionsMenu);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'modal-inline-btn modal-inline-btn-primary';
  saveBtn.textContent = 'Save';
  saveBtn.addEventListener('click', () => {
    const newName = input.value.trim();
    closePlaylistActionsModal();
    if (newName) {
      renamePlaylist(oldName, source, newName);
    }
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      saveBtn.click();
    }
  });

  actions.append(cancelBtn, saveBtn);
  body.appendChild(actions);
  input.focus();
  input.select();
}

function renderPlaylistActionsDeleteConfirm() {
  const name = playlistActionsTargetName;
  const source = playlistActionsTargetSource;
  const body = document.getElementById('playlist-actions-modal-body');
  body.innerHTML = '';

  const text = document.createElement('div');
  text.className = 'modal-confirm-text';
  appendPlaylistSourceIcon(text, source);
  text.appendChild(document.createTextNode(`Delete "${name}"? This cannot be undone.`));
  body.appendChild(text);

  const actions = document.createElement('div');
  actions.className = 'modal-inline-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'modal-inline-btn';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', renderPlaylistActionsMenu);

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'modal-inline-btn modal-inline-btn-danger';
  confirmBtn.textContent = 'Delete';
  confirmBtn.addEventListener('click', () => {
    closePlaylistActionsModal();
    deletePlaylist(name, source);
  });

  actions.append(cancelBtn, confirmBtn);
  body.appendChild(actions);
}

function selectPlaylistFallback() {
  const fallback = playlists[0];
  selectPlaylist(fallback ? fallback.name : null, fallback ? fallback.source : null);
}

async function renamePlaylist(oldName, source, newName) {
  if (!newName || newName === oldName) {
    return;
  }
  if (playlists.some((p) => p.name === newName && p.source === source)) {
    showError('A playlist with that name already exists');
    return;
  }

  if (source === 'local') {
    const playlist = localPlaylists.find((p) => p.name === oldName);
    if (playlist) {
      playlist.name = newName;
    }
    saveLocalPlaylists();
    mergePlaylists();
    if (currentPlaylistName === oldName && currentPlaylistSource === 'local') {
      selectPlaylist(newName, 'local');
    }
    renderPlaylistSelector();
    renderResults();
    return;
  }

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=playlist_rename&old_name=${encodeURIComponent(oldName)}&new_name=${encodeURIComponent(newName)}`,
    });
    const data = await res.json();

    if (data.status === 'ok') {
      serverPlaylists = data.playlists;
      mergePlaylists();
      if (currentPlaylistName === oldName && currentPlaylistSource === 'server') {
        selectPlaylist(newName, 'server');
      }
      renderPlaylistSelector();
      renderResults();
    } else {
      showError(data.message || 'Rename failed');
    }
  } catch (err) {
    showError('Rename request failed');
  }
}

async function deletePlaylist(name, source) {
  if (source === 'local') {
    localPlaylists = localPlaylists.filter((p) => p.name !== name);
    saveLocalPlaylists();
    mergePlaylists();
    if (currentPlaylistName === name && currentPlaylistSource === 'local') {
      selectPlaylistFallback();
    }
    renderPlaylistSelector();
    renderResults();
    return;
  }

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=playlist_delete&name=${encodeURIComponent(name)}`,
    });
    const data = await res.json();

    if (data.status === 'ok') {
      serverPlaylists = data.playlists;
      mergePlaylists();
      if (currentPlaylistName === name && currentPlaylistSource === 'server') {
        selectPlaylistFallback();
      }
      renderPlaylistSelector();
      renderResults();
    } else {
      showError(data.message || 'Delete failed');
    }
  } catch (err) {
    showError('Delete request failed');
  }
}

// Duplicates a whole playlist into the OTHER store, merging into an
// existing same-named playlist there (same dedupe-by-video-id as the
// single-item Save flow) rather than overwriting it — so cloning twice,
// or cloning into a playlist that already has some overlapping tracks,
// is safe and never loses data.
async function clonePlaylist(name, fromSource) {
  const playlist = playlists.find((p) => p.name === name && p.source === fromSource);
  if (!playlist || playlist.items.length === 0) {
    return;
  }

  if (fromSource === 'local') {
    try {
      const res = await fetch('backend.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `action=playlist_add_items&name=${encodeURIComponent(name)}&items=${encodeURIComponent(JSON.stringify(playlist.items))}`,
      });
      const data = await res.json();
      if (data.status === 'ok') {
        serverPlaylists = data.playlists;
        mergePlaylists();
        renderPlaylistSelector();
        renderResults();
      } else {
        showError(data.message || 'Copy failed');
      }
    } catch (err) {
      showError('Copy request failed');
    }
    return;
  }

  let destination = localPlaylists.find((p) => p.name === name);
  if (!destination) {
    destination = { name, items: [] };
    localPlaylists.push(destination);
  }
  playlist.items.forEach((item) => {
    if (!destination.items.some((entry) => extractYoutubeVideoId(entry.webpage_url) === extractYoutubeVideoId(item.webpage_url))) {
      destination.items.push(toPlaylistEntry(item));
    }
  });
  saveLocalPlaylists();
  mergePlaylists();
  renderPlaylistSelector();
  renderResults();
}

let playlistModalItem = null;
let playlistModalTriggerBtn = null;

function closePlaylistModal() {
  document.getElementById('playlist-modal-overlay').hidden = true;
  playlistModalItem = null;
  playlistModalTriggerBtn = null;
}

// Search results' save-btn opens this: a searchable combobox over
// existing playlists (type to filter) that also offers "+ Create" for
// whatever you typed the moment it doesn't exactly match an existing
// name — so adding to an existing playlist and creating a new one are
// the same single action instead of two separate UIs to choose between.
function openPlaylistModal(item, triggerBtn) {
  playlistModalItem = item;
  playlistModalTriggerBtn = triggerBtn;

  const searchInput = document.getElementById('playlist-modal-search');
  searchInput.value = '';
  renderPlaylistModalOptions('');

  document.getElementById('playlist-modal-overlay').hidden = false;
  searchInput.focus();
}

function renderPlaylistModalOptions(query) {
  const body = document.getElementById('playlist-modal-body');
  body.innerHTML = '';

  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();
  const matches = playlists.filter((playlist) => playlist.name.toLowerCase().includes(normalizedQuery));

  matches.forEach((playlist) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'modal-option modal-option-row';

    // Built via DOM nodes (not an innerHTML template) so a playlist name
    // containing HTML-special characters can't inject markup here.
    const label = document.createElement('span');
    label.textContent = `${playlist.name} (${playlist.items.length})`;
    btn.appendChild(label);
    // Server playlists get a cloud icon; local ones get no badge at all.
    if (playlist.source === 'server') {
      const badge = document.createElement('span');
      badge.className = 'playlist-pill-badge playlist-pill-badge-server';
      badge.innerHTML = ICONS.cloud;
      btn.appendChild(badge);
    }

    btn.addEventListener('click', () => {
      const item = playlistModalItem;
      const triggerBtn = playlistModalTriggerBtn;
      closePlaylistModal();
      saveToPlaylist(playlist.name, playlist.source, item, triggerBtn);
    });
    body.appendChild(btn);
  });

  // "+ Create" always targets whichever store matches the current play
  // mode — the least surprising default when both stores are visible at
  // once, without adding a separate control just to pick one.
  const createSource = isLocalMode() ? 'local' : 'server';
  const exactMatch = playlists.some((playlist) => playlist.name.toLowerCase() === normalizedQuery && playlist.source === createSource);
  if (trimmedQuery && !exactMatch) {
    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'modal-option modal-option-create';
    createBtn.textContent = `+ Create "${trimmedQuery}"`;
    createBtn.addEventListener('click', () => {
      const item = playlistModalItem;
      const triggerBtn = playlistModalTriggerBtn;
      closePlaylistModal();
      saveToPlaylist(trimmedQuery, createSource, item, triggerBtn);
    });
    body.appendChild(createBtn);
  } else if (matches.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'modal-empty';
    empty.textContent = 'No playlists yet — type a name above to create one.';
    body.appendChild(empty);
  }
}

async function saveToPlaylist(name, source, item, triggerBtn) {
  if (triggerBtn) {
    triggerBtn.disabled = true;
  }

  if (source === 'local') {
    try {
      let playlist = localPlaylists.find((p) => p.name === name);
      if (!playlist) {
        playlist = { name, items: [] };
        localPlaylists.push(playlist);
      }
      if (!playlist.items.some((entry) => extractYoutubeVideoId(entry.webpage_url) === extractYoutubeVideoId(item.webpage_url))) {
        playlist.items.push(toPlaylistEntry(item));
      }
      saveLocalPlaylists();
      mergePlaylists();
      selectPlaylist(name, 'local');
      if (triggerBtn) {
        triggerBtn.innerHTML = ICONS.starFilled;
      }
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    }
    return;
  }

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body:
        'action=playlist_add_item' +
        `&name=${encodeURIComponent(name)}` +
        `&webpage_url=${encodeURIComponent(item.webpage_url || '')}` +
        `&title=${encodeURIComponent(item.title || '')}` +
        `&thumbnail=${encodeURIComponent(item.thumbnail || '')}` +
        `&duration_string=${encodeURIComponent(item.duration_string || '')}` +
        `&channel=${encodeURIComponent(item.channel || '')}`,
    });
    const data = await res.json();

    if (data.status === 'ok') {
      serverPlaylists = data.playlists;
      mergePlaylists();
      selectPlaylist(name, 'server');
      if (triggerBtn) {
        triggerBtn.innerHTML = ICONS.starFilled;
      }
    } else {
      showError(data.message || 'Save failed');
    }
  } catch (err) {
    showError('Save request failed');
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
    }
  }
}

async function removeFromPlaylist(webpageUrl, triggerBtn) {
  if (triggerBtn) {
    triggerBtn.disabled = true;
  }

  if (currentPlaylistSource === 'local') {
    try {
      const playlist = localPlaylists.find((p) => p.name === currentPlaylistName);
      if (playlist) {
        const targetId = extractYoutubeVideoId(webpageUrl);
        playlist.items = playlist.items.filter((entry) => extractYoutubeVideoId(entry.webpage_url) !== targetId);
        saveLocalPlaylists();
        mergePlaylists();
        renderPlaylistSelector();
        renderResults();
      }
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = false;
      }
    }
    return;
  }

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body:
        'action=playlist_remove_item' +
        `&name=${encodeURIComponent(currentPlaylistName || '')}` +
        `&webpage_url=${encodeURIComponent(webpageUrl)}`,
    });
    const data = await res.json();

    if (data.status === 'ok') {
      serverPlaylists = data.playlists;
      mergePlaylists();
      renderPlaylistSelector();
      renderResults();
    } else {
      showError(data.message || 'Remove failed');
    }
  } catch (err) {
    showError('Remove request failed');
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
    }
  }
}

function showToast(message, type = 'error') {
  if (typeof document === 'undefined') {
    return;
  }
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const iconSpan = document.createElement('span');
  iconSpan.className = 'toast-icon';
  iconSpan.innerHTML =
    type === 'error'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';

  const textSpan = document.createElement('span');
  textSpan.className = 'toast-text';
  textSpan.textContent = message;

  toast.append(iconSpan, textSpan);
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.classList.add('visible');
  });

  const removeToast = () => {
    toast.classList.remove('visible');
    toast.addEventListener('transitionend', () => toast.remove(), { once: true });
    setTimeout(() => toast.remove(), 400);
  };

  const timer = setTimeout(removeToast, 3500);
  toast.addEventListener('click', () => {
    clearTimeout(timer);
    removeToast();
  });
}

function showError(message) {
  showToast(message, 'error');
}

function showLoading(message) {
  const list = document.getElementById('results-list');
  list.innerHTML = '';
  const wrap = document.createElement('div');
  wrap.className = 'results-loading';
  const spinner = document.createElement('div');
  spinner.className = 'spinner';
  const text = document.createElement('span');
  text.textContent = message;
  wrap.append(spinner, text);
  list.appendChild(wrap);
}

// The browser never talks to OwnTone directly — backend.php proxies
// everything, holding real OwnTone credentials server-side only (see
// backend.php's OWNTONE_AUTH_USERNAME/PASSWORD). Anything shipped to the
// browser (config.js is a plain static file, gitignored or not) is
// readable by anyone who can load the page, so credentials can never live
// here — this is why owntoneBase()/direct-fetch got replaced with these
// same-origin backend.php calls instead.
function owntoneApiPost(action, params = {}) {
  const body = new URLSearchParams({ action, ...params });
  return fetch('backend.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  }).then((r) => r.json());
}

let currentTrackInfo = { title: null, thumbnail: null, channel: null, webpageUrl: null };

// The authoritative "what's playing" record, mirrored from
// QUEUE_STATE_FILE on the server. Local-only state (currentTrackInfo) goes
// stale the moment the page is refreshed or bin/queue-daemon.php advances
// the track on its own (no browser involved) — this is what keeps
// highlight/prev/next correct in both cases.
let serverQueue = { items: [], current_index: -1, shuffle: false };

// renderNowPlaying's own OwnTone-reported title, cached so syncServerQueue
// can re-render once serverQueue actually arrives (it resolves after
// applyPlayerState's own renderNowPlaying call, which ran against a still-
// empty/stale serverQueue) — without this, a page load could get stuck
// showing "Nothing playing" until the next unrelated websocket event.
let lastKnownQueueTitle = '';

async function syncServerQueue() {
  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'action=queue_state',
    });
    serverQueue = await res.json();
    shuffleEnabled = Boolean(serverQueue.shuffle);
    document.getElementById('shuffle-btn').classList.toggle('active', shuffleEnabled);
    repeatMode = serverQueue.repeat || 'off';
    reflectRepeatUI();
    autoAdvanceEnabled = serverQueue.auto_advance !== false;
    reflectAutoAdvanceUI();
    document.getElementById('progress-track').classList.toggle('seekable', Boolean(serverQueue.seekable));
    renderNowPlaying(lastKnownQueueTitle);
    updateCookingIndicator();
  } catch (err) {
    // Non-fatal: local currentTrackInfo still covers this tab's own plays.
  }
}

// OwnTone's queue title is the raw pipe filename ("youtube.fifo") whenever
// our metadata hasn't (yet, or ever) reached it — e.g. right after a fresh
// page load before any play action in this session. Not something to show
// a user, so it's treated the same as "nothing playing".
function isRawFifoFilename(title) {
  return /\.fifo$/i.test(title || '');
}

// The queue item persisted server-side (queue_state.json, mirrored into
// serverQueue) for "what's currently playing" — available immediately
// after a page reload, unlike currentTrackInfo (only set by this tab's
// own play calls) or OwnTone's own queue title (lags until its pipe
// reader actually receives our metadata write). Without this, a reload
// during that gap showed a misleading "Nothing playing" for something
// that was, in fact, already in progress.
function currentQueueItem() {
  const queue = isLocalMode() ? localQueue : serverQueue;
  return queue.items[queue.current_index] || null;
}

// Scrolls the now-playing title back and forth if it doesn't fit — plain
// truncation with an ellipsis hides information a marquee can instead
// reveal over time. Skips the reset+re-measure when the text hasn't
// actually changed, so the (frequent, every websocket sync) re-render of
// the same still-playing title doesn't keep restarting the animation.
let lastRenderedTitleText = null;

function setNowTitleText(text) {
  if (text === lastRenderedTitleText) {
    return;
  }
  lastRenderedTitleText = text;

  const titleEl = document.getElementById('now-title');
  const textEl = document.getElementById('now-title-text');
  textEl.textContent = text;
  textEl.classList.remove('marquee');
  titleEl.style.removeProperty('--marquee-distance');

  // Measured on the next frame so layout reflects the new text first.
  requestAnimationFrame(() => {
    const overflow = textEl.scrollWidth - titleEl.clientWidth;
    if (overflow > 4) {
      titleEl.style.setProperty('--marquee-distance', `-${overflow}px`);
      textEl.classList.add('marquee');
    }
  });
}

// Mirrors "now playing" into the OS-level media session (lock screen /
// control center widget). Without this, mobile OSes fall back to
// whatever they can infer from the <audio> element alone — which never
// includes next/previous, only play/pause, no matter what the element
// itself supports (confirmed live: Local mode's lock-screen widget had
// no next/previous until these handlers were registered).
function updateMediaSessionMetadata(title, artist, artworkUrl) {
  if (!('mediaSession' in navigator)) {
    return;
  }
  if (!title || title === 'Nothing playing') {
    navigator.mediaSession.metadata = null;
    return;
  }
  const artwork = artworkUrl
    ? [
        { src: artworkUrl, sizes: '96x96', type: 'image/jpeg' },
        { src: artworkUrl, sizes: '128x128', type: 'image/jpeg' },
        { src: artworkUrl, sizes: '192x192', type: 'image/jpeg' },
        { src: artworkUrl, sizes: '256x256', type: 'image/jpeg' },
        { src: artworkUrl, sizes: '512x512', type: 'image/jpeg' },
      ]
    : [];
  navigator.mediaSession.metadata = new MediaMetadata({
    title,
    artist: artist || '',
    album: 'YouTube',
    artwork,
  });
}

function updateMediaSessionPositionState(position, duration) {
  if (!('mediaSession' in navigator) || typeof navigator.mediaSession.setPositionState !== 'function') {
    return;
  }
  if (Number.isFinite(duration) && duration > 0 && Number.isFinite(position) && position >= 0) {
    try {
      navigator.mediaSession.setPositionState({
        duration: Math.max(duration, position),
        playbackRate: 1,
        position: Math.min(position, duration),
      });
    } catch (err) {
      // Ignore if out of range or not supported
    }
  }
}

function syncMediaSessionPlaybackState(isPlaying) {
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }
}

// playRelative already reads whichever queue (local or server) is
// actually active, and play-pause-btn/stop-btn's own click handlers
// already branch on play mode internally — reusing them here means
// these action handlers work correctly in both modes for free.
// setActionHandler() throws a TypeError for any action the current
// platform doesn't support — calling all five back-to-back with no
// per-call handling meant one throw (previoustrack/nexttrack support is
// inconsistent across mobile browsers) aborted the rest of this function,
// silently skipping every handler after it, including play/pause/stop.
// That's exactly why play/pause still worked (the browser infers that
// much on its own from the <audio> element) while next/previous never
// registered at all.
function setMediaSessionAction(action, handler) {
  try {
    navigator.mediaSession.setActionHandler(action, handler);
  } catch (err) {
    // Not supported on this platform — leave it unset rather than take
    // down every handler registered after it.
  }
}

function setupMediaSessionHandlers() {
  if (!('mediaSession' in navigator)) {
    return;
  }
  setMediaSessionAction('previoustrack', () => playRelative(-1));
  setMediaSessionAction('nexttrack', () => playRelative(1));
  setMediaSessionAction('play', () => {
    if (isLocalMode()) {
      const audio = document.getElementById('browser-stream-audio');
      if (audio.src && audio.paused) {
        audio.play().then(() => {
          applyLocalPlayerState(true, audio.currentTime || 0, getLocalTrackDurationSeconds());
        }).catch(() => {});
        return;
      }
    }
    document.getElementById('play-pause-btn').click();
  });
  setMediaSessionAction('pause', () => {
    if (isLocalMode()) {
      const audio = document.getElementById('browser-stream-audio');
      if (audio.src && !audio.paused) {
        audio.pause();
        applyLocalPlayerState(false, audio.currentTime || 0, getLocalTrackDurationSeconds());
        return;
      }
    }
    document.getElementById('play-pause-btn').click();
  });
  setMediaSessionAction('stop', () => document.getElementById('stop-btn').click());
  setMediaSessionAction('seekto', (details) => {
    if (details.seekTime !== undefined) {
      seekTo(details.seekTime);
    }
  });
  setMediaSessionAction('seekbackward', (details) => {
    const skipTime = details.seekOffset || 10;
    const current = isLocalMode()
      ? (document.getElementById('browser-stream-audio').currentTime || 0)
      : syncedProgressSeconds;
    seekTo(Math.max(0, current - skipTime));
  });
  setMediaSessionAction('seekforward', (details) => {
    const skipTime = details.seekOffset || 10;
    const current = isLocalMode()
      ? (document.getElementById('browser-stream-audio').currentTime || 0)
      : syncedProgressSeconds;
    seekTo(current + skipTime);
  });
}

function renderNowPlaying(fallbackTitle) {
  const titleEl = document.getElementById('now-title');
  titleEl.classList.remove('loading');
  const queueItem = currentQueueItem();

  // Priority: this tab's own freshly-resolved info (set immediately after
  // this tab's own play call) > the persisted queue item (queue_state.json,
  // mirrored into serverQueue — reflects what SHOULD be current right
  // away, before OwnTone necessarily has) > OwnTone's own reported title,
  // used only as an absolute last resort. OwnTone's title is deliberately
  // ranked below queueItem: right after a new play request it can still
  // show the *previous* track (or the raw fifo filename) for a beat,
  // until its pipe reader processes our metadata write — trusting it over
  // our own queue item caused a stale/mismatched title+channel pairing to
  // flash on reload (the exact bug this function exists to avoid).
  const ownToneReportedTitle = !isRawFifoFilename(fallbackTitle) ? fallbackTitle : '';

  const effectiveTitle = currentTrackInfo.title || (queueItem && queueItem.title) || ownToneReportedTitle || 'Nothing playing';
  setNowTitleText(effectiveTitle);

  const effectiveChannel = currentTrackInfo.channel || (queueItem && queueItem.channel) || '';
  document.getElementById('now-subtitle').textContent = effectiveChannel;

  const thumbEl = document.getElementById('disc-thumb');
  const heroBgImg = document.getElementById('hero-bg-img');

  // Same priority as the title: this tab's own thumbnail, then the
  // persisted queue item's thumbnail, then OwnTone's own artwork endpoint
  // — only tried when we have no queue item at all to fall back on
  // (OwnTone 404s it if no artwork was ever sent, and it can't be trusted
  // to correspond to the current item for the same reason as the title above).
  const thumbnailUrl =
    currentTrackInfo.thumbnail ||
    (queueItem && queueItem.thumbnail) ||
    (!queueItem && ownToneReportedTitle ? 'backend.php?action=owntone_artwork' : '');

  if (thumbnailUrl) {
    thumbEl.onerror = () => thumbEl.classList.remove('visible');
    thumbEl.src = thumbnailUrl;
    thumbEl.classList.add('visible');
    heroBgImg.onerror = () => heroBgImg.removeAttribute('src');
    heroBgImg.src = thumbnailUrl;
  } else {
    thumbEl.classList.remove('visible');
    heroBgImg.removeAttribute('src');
  }

  updateMediaSessionMetadata(effectiveTitle, effectiveChannel, thumbnailUrl);
  updatePlayingHighlight();
}

// The video actually playing right now, per the server's queue state — not
// per this tab's own memory, so it stays correct across refreshes and
// daemon-driven auto-advances.
function nowPlayingVideoId() {
  const item = currentQueueItem();
  return item ? extractYoutubeVideoId(item.webpage_url) : null;
}

// Scrolls the playing row into view, but only when the playing video id
// actually CHANGES — otherwise this runs on every periodic sync (every
// few seconds) and would keep yanking the list back even while the user
// is deliberately scrolled elsewhere browsing other results.
let lastAutoScrolledVideoId = null;

function updatePlayingHighlight() {
  const playingVideoId = nowPlayingVideoId();
  document.querySelectorAll('.result-row').forEach((row) => {
    row.classList.toggle('playing', Boolean(playingVideoId) && row.dataset.videoId === playingVideoId);
  });

  if (playingVideoId && playingVideoId !== lastAutoScrolledVideoId) {
    const playingRow = document.querySelector(`.result-row[data-video-id="${playingVideoId}"]`);
    if (playingRow) {
      playingRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      lastAutoScrolledVideoId = playingVideoId;
    }
  }
}

function currentPlayingIndex() {
  const playingVideoId = nowPlayingVideoId();
  if (!playingVideoId) {
    return -1;
  }
  return activeItems().findIndex((item) => extractYoutubeVideoId(item.webpage_url) === playingVideoId);
}

// Prev/Next step through the server's queue directly (not the currently
// displayed search/playlist view) — that's the actual list bin/queue-daemon.php
// is advancing through, so this is what stays consistent with it.
function playRelative(offset) {
  const queue = isLocalMode() ? localQueue : serverQueue;
  const items = queue.items;
  const index = queue.current_index;
  if (index < 0 || items.length === 0) {
    return;
  }

  let targetIndex = null;
  if (offset > 0) {
    targetIndex = nextLocalQueueIndex(index, items.length, shuffleEnabled, repeatMode === 'one' ? 'off' : repeatMode);
    if (targetIndex === null) {
      if (repeatMode === 'all' || offset === 1) {
        targetIndex = (index + offset) % items.length;
      }
    }
  } else {
    targetIndex = index + offset;
    if (targetIndex < 0) {
      targetIndex = repeatMode === 'all' ? items.length - 1 : 0;
    }
  }

  if (targetIndex === null || targetIndex < 0 || targetIndex >= items.length) {
    return;
  }

  playQueueItem(items, targetIndex);
}

function nextLocalQueueIndex(currentIndex, itemCount, shuffle, repeat) {
  if (itemCount <= 0 || currentIndex < 0) {
    return null;
  }
  if (repeat === 'one') {
    return currentIndex;
  }
  if (!shuffle) {
    const next = currentIndex + 1;
    if (next < itemCount) {
      return next;
    }
    return repeat === 'all' ? 0 : null;
  }
  if (itemCount === 1) {
    return repeat === 'all' ? 0 : null;
  }
  let candidate = currentIndex;
  while (candidate === currentIndex) {
    candidate = Math.floor(Math.random() * itemCount);
  }
  return candidate;
}

function applyLocalPlayerState(isPlaying, progressSeconds, durationSeconds) {
  lastKnownIsPlaying = isPlaying;
  syncMediaSessionPlaybackState(isPlaying);
  document.getElementById('play-pause-btn').innerHTML = isPlaying ? ICONS.pause : ICONS.play;
  document.getElementById('disc').classList.toggle('spinning', isPlaying);
  const badgeEl = document.getElementById('status-badge');
  badgeEl.textContent = isPlaying ? 'PLAYING' : 'IDLE';
  badgeEl.classList.toggle('playing', isPlaying);
  document.getElementById('fifo-badge').hidden = true;
  document.getElementById('progress-track').classList.add('seekable');
  startProgressTicker(isPlaying, progressSeconds, durationSeconds);
}

// Throttled so a reload/crash loses at most ~3s of resume position — saving
// on every 'timeupdate' (fires several times/sec) would hammer localStorage
// for no real benefit.
let lastLocalProgressSaveMs = 0;

function saveLocalProgress(currentTime) {
  if (localQueue.current_index < 0) {
    return;
  }
  localQueue.progress_seconds = currentTime;
  saveLocalQueue();
}

function updateLocalProgressFromAudio() {
  if (!isLocalMode()) {
    return;
  }
  const audio = document.getElementById('browser-stream-audio');
  if (!audio.src) {
    return;
  }
  syncedProgressSeconds = audio.currentTime || 0;
  const trackDuration = getLocalTrackDurationSeconds();
  if (trackDuration > 0) {
    syncedDurationSeconds = trackDuration;
  } else if (Number.isFinite(audio.duration) && audio.duration > 0) {
    syncedDurationSeconds = audio.duration;
  }
  progressSyncedAtMs = Date.now();
  updateProgressDisplay(syncedProgressSeconds, syncedDurationSeconds);

  const now = Date.now();
  if (now - lastLocalProgressSaveMs >= 3000) {
    lastLocalProgressSaveMs = now;
    saveLocalProgress(syncedProgressSeconds);
  }
}

function handleLocalTrackEnded() {
  if (!isLocalMode() || !autoAdvanceEnabled) {
    return;
  }
  const nextIndex = nextLocalQueueIndex(localQueue.current_index, localQueue.items.length, shuffleEnabled, repeatMode);
  if (nextIndex === null) {
    applyLocalPlayerState(false, 0, 0);
    return;
  }
  playQueueItem(localQueue.items, nextIndex);
}

function playLocalQueueItem(items, index, triggerBtn) {
  if (checkPlayRequestInFlight()) {
    return;
  }
  playRequestInFlight = true;
  playRequestStartedAt = Date.now();
  if (triggerBtn) {
    triggerBtn.innerHTML = '<span class="spinner"></span>';
  }

  const titleEl = document.getElementById('now-title');
  if (titleEl) {
    titleEl.classList.add('loading');
    setNowTitleText('Loading...');
  }
  const discEl = document.getElementById('disc');
  if (discEl) {
    discEl.classList.add('loading');
  }

  const item = items[index];
  const audio = document.getElementById('browser-stream-audio');
  const itemDuration = parseDurationStringToSeconds(item.duration_string);

  currentTrackInfo = {
    title: item.title || null,
    thumbnail: item.thumbnail || null,
    channel: item.channel || null,
    webpageUrl: item.webpage_url,
    durationString: item.duration_string || null,
    durationSeconds: itemDuration || null,
  };
  localQueue = { items, current_index: index, progress_seconds: 0 };
  saveLocalQueue();

  updateMediaSessionMetadata(item.title, item.channel, item.thumbnail);
  syncMediaSessionPlaybackState(true);

  clearInterval(progressTickTimer);
  updateProgressDisplay(0, itemDuration);

  audio.src = `backend.php?action=stream_redirect&url=${encodeURIComponent(item.webpage_url)}`;
  audio.volume = Number(document.getElementById('volume-slider').value) / 100;
  audio.muted = false;

  audio.play().then(() => {
    if (titleEl) titleEl.classList.remove('loading');
    if (discEl) discEl.classList.remove('loading');
    renderNowPlaying();
    applyLocalPlayerState(true, audio.currentTime || 0, getLocalTrackDurationSeconds());
    const searchInput = document.getElementById('search-input');
    if (searchInput) searchInput.value = '';
    prefetchNextQueueTracks();
  }).catch((err) => {
    if (err && err.name === 'AbortError') {
      return;
    }
    if (titleEl) titleEl.classList.remove('loading');
    if (discEl) discEl.classList.remove('loading');
    showError('Could not play direct stream');
    renderNowPlaying();
    applyLocalPlayerState(false, 0, 0);
  }).finally(() => {
    playRequestInFlight = false;
    if (triggerBtn) {
      triggerBtn.innerHTML = ICONS.play;
    }
  });

  fillQueueTabFromPlaylist(items);
}

let shuffleEnabled = false;
let repeatMode = 'off'; // 'off' | 'all' | 'one' — mirrors serverQueue.repeat
let autoAdvanceEnabled = true; // mirrors serverQueue.auto_advance

function reflectRepeatUI() {
  const btn = document.getElementById('repeat-btn');
  btn.classList.toggle('active', repeatMode !== 'off');
  btn.classList.toggle('repeat-one', repeatMode === 'one');
}

function reflectAutoAdvanceUI() {
  document.getElementById('auto-advance-btn').classList.toggle('active', autoAdvanceEnabled);
}

// Only one play/seek/stop request in flight at a time from this tab.
// Clicking Play on one row previously only disabled THAT row's button —
// nothing stopped clicking Play on several other rows while the first
// request was still in flight, firing many concurrent backend requests.
// The backend now has its own defenses (a cross-process lock plus a hard
// cap on concurrent yt-dlp processes), but stopping the burst at the
// source is what actually prevents it, rather than relying on the
// backend to absorb it after the fact.
let playRequestInFlight = false;
let playRequestStartedAt = 0;

function checkPlayRequestInFlight() {
  if (playRequestInFlight && Date.now() - playRequestStartedAt > 8000) {
    playRequestInFlight = false;
  }
  return playRequestInFlight;
}

// Playing a whole playlist should make the Queue tab reflect exactly
// what's now playing — otherwise switching to Queue afterwards would
// still show whatever unrelated search was last run instead of the
// playlist's tracks. Routes through cacheLastSearch so persistence
// follows the current play mode (localStorage vs the server-side
// cache), same as an actual search would.
function fillQueueTabFromPlaylist(items) {
  if (items === searchResults) {
    return; // already playing from the Queue tab's own list
  }
  searchResults = [...items];
  cacheLastSearch(searchResults);
  if (currentView === 'search') {
    renderResults();
  }
}

// Persists the whole list + starting index server-side (not just a single
// URL) so bin/queue-daemon.php can advance through it on its own — that's
// what makes auto-play-next survive the browser being closed, since the
// daemon (not this tab) is what decides and acts on "did it finish".
async function playQueueItem(items, index, triggerBtn) {
  fillQueueTabFromPlaylist(items);

  if (isLocalMode()) {
    return playLocalQueueItem(items, index, triggerBtn);
  }

  if (checkPlayRequestInFlight()) {
    return;
  }
  playRequestInFlight = true;
  playRequestStartedAt = Date.now();
  if (triggerBtn) {
    triggerBtn.innerHTML = '<span class="spinner"></span>';
  }

  const titleEl = document.getElementById('now-title');
  titleEl.classList.add('loading');
  setNowTitleText('Loading...');

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body:
        'action=play_queue' +
        `&items=${encodeURIComponent(JSON.stringify(items))}` +
        `&index=${index}` +
        `&shuffle=${shuffleEnabled ? '1' : ''}` +
        `&repeat=${repeatMode}`,
    });
    const data = await res.json();

    if (data.status !== 'ok') {
      titleEl.classList.remove('loading');
      showError(data.message || 'Play failed');
      renderNowPlaying();
      return;
    }

    const itemDuration = parseDurationStringToSeconds(items[index].duration_string);
    currentTrackInfo = {
      title: data.title || null,
      thumbnail: data.thumbnail || null,
      channel: data.channel || null,
      webpageUrl: items[index].webpage_url,
      durationString: items[index].duration_string || null,
      durationSeconds: itemDuration || null,
    };
    // Set immediately rather than waiting for the next websocket sync, so
    // highlight/prev/next reflect this play right away.
    serverQueue = { items, current_index: index, shuffle: shuffleEnabled };
    renderNowPlaying();
    document.getElementById('search-input').value = '';
    prefetchNextQueueTracks();
  } catch (err) {
    titleEl.classList.remove('loading');
    showError('Play request failed');
    renderNowPlaying();
  } finally {
    // Reflects "cooking" status from OwnTone's own confirmation rather
    // than clearing it just because this HTTP round-trip finished — the
    // pipeline can still be spinning up in the background well after the
    // play request itself returns "ok".
    updateCookingIndicator();
    playRequestInFlight = false;
    if (triggerBtn) {
      triggerBtn.innerHTML = ICONS.play;
    }
  }
}

// Stops playback and clears the server-side queue (not just an OwnTone
// pause) so bin/queue-daemon.php has nothing left to auto-advance — a
// plain pause would leave the queue state in place for the daemon to
// resume/advance the moment it next polls.
async function stopPlayback() {
  if (isLocalMode()) {
    await stopLocalPlayback();
    return;
  }

  currentTrackInfo = { title: null, thumbnail: null, channel: null, webpageUrl: null };
  serverQueue = { items: [], current_index: -1, shuffle: shuffleEnabled };
  renderNowPlaying();
  updateCookingIndicator();

  try {
    await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'action=stop',
    });
  } catch (err) {
    showError('Stop request failed');
  }

  refreshPlayerState();
}

let lastKnownIsPlaying = false;

// Tracks whether OwnTone's CURRENT item (by its own numeric item id) has
// ever actually been confirmed producing audio, so the "cooking" spinner
// can be item-specific rather than trusting stale data. Duration alone
// doesn't work for this: OwnTone keeps reporting the PREVIOUS track's
// item_length_ms until the new pipe's metadata write lands, so right
// after a queue swap it can show a real-looking-but-wrong nonzero
// duration for the new item — confirmed live (a 19s video briefly showed
// the prior track's ~4min duration). isPlaying or real progress (> 0) for
// the CURRENT item id is what actually means "this item has audio flowing
// right now or has before" — reached at least once means no longer cooking,
// so a later legitimate pause of an already-loaded track doesn't re-trigger it.
let lastSeenItemId = null;
let hasConfirmedPlaybackForItemId = false;

// Corrects for a confirmed OwnTone quirk: pausing/resuming a pipe-based
// track (a live yt-dlp|ffmpeg stream, not a real seekable file) resets
// OwnTone's own item_progress_ms to ~0 on resume and it never catches
// back up — verified live by PID: the same ffmpeg/yt-dlp process kept
// running unchanged across pause/resume (so the actual audio itself isn't
// restarting), only OwnTone's reported position is wrong. Without this,
// our own progress bar/time display looked like the track had restarted
// from the beginning, matching exactly what was reported. Recalculated
// on every pause→resume cycle (see the play-pause-btn handler) and reset
// to 0 whenever the item id changes (a real new track, where OwnTone's
// own progress is correct from the start).
let progressOffsetSeconds = 0;
let pausedAtSeconds = 0;

// Shows the thumbnail spinner while a track is queued but OwnTone hasn't
// actually confirmed it's playing yet — the "cooking" window between
// launching the yt-dlp/ffmpeg pipeline into the fifo and OwnTone's own
// state catching up (which can take a while: oEmbed + yt-dlp's duration
// lookup have been observed taking 15-20s on this host). Driven by
// OwnTone's own confirmed state (not this tab's local optimism) so it's
// correct whether the play was started by this tab, another tab, or the
// daemon, and correct across a reload mid-preparation.
function updateCookingIndicator() {
  if (isLocalMode()) {
    return;
  }

  const isCooking = Boolean(currentQueueItem()) && !hasConfirmedPlaybackForItemId;
  document.getElementById('disc').classList.toggle('loading', isCooking);
}

function applyPlayerState(player, queue) {
  if (isLocalMode()) {
    return;
  }

  lastKnownIsPlaying = player.isPlaying;
  syncMediaSessionPlaybackState(player.isPlaying);

  if (player.currentItemId !== lastSeenItemId) {
    lastSeenItemId = player.currentItemId;
    hasConfirmedPlaybackForItemId = false;
    progressOffsetSeconds = 0;
  }
  if (player.isPlaying || player.progressSeconds > 0) {
    hasConfirmedPlaybackForItemId = true;
  }

  document.getElementById('play-pause-btn').innerHTML = player.isPlaying ? ICONS.pause : ICONS.play;
  document.getElementById('disc').classList.toggle('spinning', player.isPlaying);
  document.getElementById('stream-btn').hidden = !player.isPlaying;

  const badgeEl = document.getElementById('status-badge');
  badgeEl.textContent = player.isPlaying ? 'PLAYING' : 'IDLE';
  badgeEl.classList.toggle('playing', player.isPlaying);

  document.getElementById('fifo-badge').hidden = !queue.isFifo;

  lastKnownQueueTitle = queue.title;
  renderNowPlaying(queue.title);
  updateCookingIndicator();

  // player.volume is null when OwnTone reported a garbage value (see
  // sanitizeVolume) — leave the slider/label showing the last known-good
  // reading rather than a nonsense number.
  if (player.volume !== null) {
    reflectVolumeUI(player.volume);
  }

  const metaDuration = getTrackDurationSeconds();
  const effectiveDuration = metaDuration > 0 ? metaDuration : player.durationSeconds;
  startProgressTicker(player.isPlaying, player.progressSeconds + progressOffsetSeconds, effectiveDuration);
}

// Single place that keeps the slider, label, and mute icon in sync,
// whichever path changed the volume (websocket sync, dragging the
// slider, or the mute button) — and remembers the last nonzero level so
// unmuting restores it instead of guessing a default.
let lastNonZeroVolume = 50;

function reflectVolumeUI(volume) {
  document.getElementById('volume-slider').value = volume;
  document.getElementById('volume-value').textContent = `${volume}%`;
  document.getElementById('volume-mute-btn').innerHTML = volume > 0 ? ICONS.volume : ICONS.muted;
  if (volume > 0) {
    lastNonZeroVolume = volume;
  }
}

function setVolume(volume) {
  reflectVolumeUI(volume);
  if (isLocalMode()) {
    localStorage.setItem(LS_KEYS.volume, String(volume));
    const audio = document.getElementById('browser-stream-audio');
    audio.volume = volume / 100;
    audio.muted = false; // stream-btn can leave this stuck true — see playLocalQueueItem
    return;
  }

  owntoneApiPost('owntone_volume', { volume }).catch(() =>
    document.getElementById('ws-status').classList.remove('ws-connected')
  );
}

let progressTickTimer = null;
let progressSyncedAtMs = 0;
let syncedProgressSeconds = 0;
let syncedDurationSeconds = 0;

// OwnTone's WebSocket only pushes on discrete state changes (play/pause,
// track change, volume) — not a per-second heartbeat — so relying on it
// alone leaves the progress bar frozen between events. This interpolates
// locally between syncs (no extra server polling) and gets corrected back
// to the authoritative value every time a real sync arrives.
function startProgressTicker(isPlaying, progressSeconds, durationSeconds) {
  clearInterval(progressTickTimer);
  syncedProgressSeconds = progressSeconds;
  syncedDurationSeconds = durationSeconds;
  progressSyncedAtMs = Date.now();

  updateProgressDisplay(syncedProgressSeconds, syncedDurationSeconds);

  if (!isPlaying) {
    return;
  }

  progressTickTimer = setInterval(() => {
    const elapsed = (Date.now() - progressSyncedAtMs) / 1000;
    const displaySeconds =
      syncedDurationSeconds > 0
        ? Math.min(syncedProgressSeconds + elapsed, syncedDurationSeconds)
        : syncedProgressSeconds + elapsed;
    updateProgressDisplay(displaySeconds, syncedDurationSeconds);
  }, 1000);
}

// Only draggable when serverQueue.seekable is true — either the track is
// playing directly over HTTP (OwnTone can seek that natively) or it's a
// fifo/pipe track that's now fully cached server-side (OwnTone can't seek a
// live pipe stream, only a real file on disk). Otherwise dragging is a
// no-op (and #progress-track lacks the .seekable class, so it isn't even
// clickable).
function updateProgressDisplay(progressSeconds, durationSeconds) {
  const pct = durationSeconds > 0 ? (progressSeconds / durationSeconds) * 100 : 0;
  document.getElementById('progress-fill').style.width = `${pct}%`;
  document.getElementById('time-current').textContent = formatTime(Math.floor(progressSeconds));
  document.getElementById('time-total').textContent = formatTime(Math.floor(durationSeconds));
  updateMediaSessionPositionState(progressSeconds, durationSeconds);
  maybePrefetchNextStream(progressSeconds, durationSeconds);
}

// How far ahead of a track ending to warm the next track's direct-stream
// URL cache — long enough to hide a yt-dlp resolve behind still-playing
// audio, short enough not to burn a prefetch on a track the user skips
// past. Single spot (called from updateProgressDisplay, which both the
// OwnTone progress ticker and Local mode's 'timeupdate' feed into) so
// both playback modes get this for free.
const STREAM_PREFETCH_LEAD_SECONDS = 90;
const prefetchedStreamUrls = new Set();

function prefetchStreamUrl(webpageUrl) {
  if (!webpageUrl || prefetchedStreamUrls.has(webpageUrl)) {
    return;
  }
  prefetchedStreamUrls.add(webpageUrl);
  fetch('backend.php', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `action=prefetch_stream_url&url=${encodeURIComponent(webpageUrl)}`,
  }).then(() => {
    // Allow re-prefetching after 10 minutes (in case cache expires during long sessions)
    setTimeout(() => {
      prefetchedStreamUrls.delete(webpageUrl);
    }, 600000);
  }).catch(() => {
    prefetchedStreamUrls.delete(webpageUrl);
  });
}

function prefetchNextQueueTracks() {
  if (!autoAdvanceEnabled) {
    return;
  }
  const queue = isLocalMode() ? localQueue : serverQueue;
  if (!queue || !Array.isArray(queue.items) || queue.items.length === 0) {
    return;
  }
  const queueCount = typeof STREAM_PREFETCH_QUEUE_COUNT === 'number' && STREAM_PREFETCH_QUEUE_COUNT > 0
    ? STREAM_PREFETCH_QUEUE_COUNT
    : 2;

  let currentIndex = queue.current_index;
  for (let i = 0; i < queueCount; i++) {
    const nextIndex = nextLocalQueueIndex(currentIndex, queue.items.length, shuffleEnabled, repeatMode);
    if (nextIndex === null || nextIndex === currentIndex) {
      break;
    }
    currentIndex = nextIndex;
    const item = queue.items[currentIndex];
    if (item && item.webpage_url) {
      const delay = i * 1500;
      setTimeout(() => {
        prefetchStreamUrl(item.webpage_url);
      }, delay);
    }
  }
}

function maybePrefetchNextStream(progressSeconds, durationSeconds) {
  if (!autoAdvanceEnabled || durationSeconds <= 0) {
    return;
  }
  const remaining = durationSeconds - progressSeconds;
  if (remaining <= 0 || remaining > STREAM_PREFETCH_LEAD_SECONDS) {
    return;
  }
  prefetchNextQueueTracks();
}

async function seekTo(targetSeconds) {
  if (isLocalMode()) {
    const audio = document.getElementById('browser-stream-audio');
    const duration = getLocalTrackDurationSeconds();
    if (!audio.src || (duration <= 0 && (!Number.isFinite(audio.duration) || audio.duration <= 0))) {
      return;
    }
    const maxDuration = duration > 0 ? duration : audio.duration;
    const clamped = Math.max(0, Math.min(targetSeconds, maxDuration));
    audio.currentTime = clamped;
    applyLocalPlayerState(!audio.paused, clamped, maxDuration);
    saveLocalProgress(clamped);
    return;
  }

  const duration = getTrackDurationSeconds() || syncedDurationSeconds;
  if (!serverQueue.seekable || duration <= 0) {
    return;
  }
  const clamped = Math.max(0, Math.min(targetSeconds, duration));

  // Reflect the drag immediately rather than waiting for the backend
  // round-trip (which restarts the pipe from the seeked offset).
  startProgressTicker(lastKnownIsPlaying, clamped, duration);

  try {
    const res = await fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=seek&seconds=${Math.floor(clamped)}`,
    });
    const data = await res.json();
    if (data.status !== 'ok') {
      showError(data.message || 'Seek failed');
    }
  } catch (err) {
    showError('Seek request failed');
  }

  refreshPlayerState();
}

function formatTime(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) {
    return '0:00';
  }
  const totalSec = Math.floor(totalSeconds);
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

let refreshPlayerInFlight = false;

async function refreshPlayerState({ force = false } = {}) {
  if (isLocalMode() || refreshPlayerInFlight) {
    return;
  }
  if (!force && typeof document !== 'undefined' && document.hidden) {
    return;
  }

  refreshPlayerInFlight = true;
  try {
    const [player, queue] = await Promise.all([
      owntoneApiPost('owntone_player'),
      owntoneApiPost('owntone_queue'),
    ]);
    applyPlayerState(mapPlayerResponse(player), mapQueueResponse(queue, player.item_id));
    syncServerQueue();
  } catch (err) {
    document.getElementById('ws-status').classList.remove('ws-connected');
  } finally {
    refreshPlayerInFlight = false;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !isLocalMode()) {
      refreshPlayerState({ force: true });
    }
  });
}

let wsReconnectTimer = null;
let wsReconnectDelayMs = 2000;
let wsHeartbeatTimer = null;

function startWsHeartbeat() {
  clearInterval(wsHeartbeatTimer);
  wsHeartbeatTimer = setInterval(() => {
    if (wsConnection && wsConnection.readyState === WebSocket.OPEN) {
      try {
        wsConnection.send(JSON.stringify({ ping: true }));
      } catch (err) {}
    }
  }, 25000);
}

// The websocket only pushes on OwnTone's own state changes — if the
// connection ever drops (network blip, OwnTone restart, proxy timeout)
// and is never retried, "live" updates silently stop until the page is
// manually reloaded (the exact "doesn't live-update" bug this fixes).
// Backs off up to 30s between attempts rather than hammering OwnTone.
function scheduleWebSocketReconnect() {
  clearTimeout(wsReconnectTimer);
  wsReconnectTimer = setTimeout(() => {
    wsReconnectDelayMs = Math.min(wsReconnectDelayMs * 2, 30000);
    connectWebSocket();
  }, wsReconnectDelayMs);
}

function connectWebSocket() {
  const statusEl = document.getElementById('ws-status');
  clearTimeout(wsReconnectTimer);

  const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${wsProtocol}//${window.location.host}/owntone-ws/`;
  const ws = new WebSocket(wsUrl, 'notify');
  wsConnection = ws;

  ws.addEventListener('open', () => {
    statusEl.classList.add('ws-connected');
    wsReconnectDelayMs = 2000;
    ws.send(JSON.stringify({ notify: ['player', 'queue', 'volume'] }));
    refreshPlayerState();
    startWsHeartbeat();
  });

  ws.addEventListener('message', () => {
    refreshPlayerState();
  });

  ws.addEventListener('close', () => {
    wsConnection = null;
    statusEl.classList.remove('ws-connected');
    clearInterval(wsHeartbeatTimer);
    scheduleWebSocketReconnect();
  });

  ws.addEventListener('error', () => {
    statusEl.classList.remove('ws-connected');
  });
}

let suggestionSelectedIdx = -1;
let suggestionAbortController = null;

async function fetchSuggestions(query) {
  if (suggestionAbortController) {
    suggestionAbortController.abort();
  }
  suggestionAbortController = new AbortController();
  const { signal } = suggestionAbortController;
  try {
    const res = await fetch(`backend.php?action=get_suggestions&q=${encodeURIComponent(query)}`, { signal });
    if (!res.ok) {
      return [];
    }
    const data = await res.json();
    return Array.isArray(data) && Array.isArray(data[1]) ? data[1] : [];
  } catch (err) {
    return [];
  }
}

function positionSuggestions() {
  const input = document.getElementById('search-input');
  const container = document.getElementById('search-suggestions');
  if (!input || !container) return;
  const rect = input.getBoundingClientRect();
  container.style.top = (rect.bottom + 4) + 'px';
  container.style.left = rect.left + 'px';
  container.style.width = rect.width + 'px';
}

function renderSuggestions(suggestions) {
  const container = document.getElementById('search-suggestions');
  container.innerHTML = '';
  suggestionSelectedIdx = -1;
  if (suggestions.length === 0) {
    container.hidden = true;
    return;
  }
  suggestions.slice(0, 8).forEach((text, i) => {
    const div = document.createElement('div');
    div.className = 'suggestion-item';
    div.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><span></span>`;
    div.querySelector('span').textContent = text;
    div.addEventListener('click', () => {
      document.getElementById('search-input').value = text;
      submitSearch(text);
      container.hidden = true;
    });
    container.appendChild(div);
  });
  positionSuggestions();
  container.hidden = false;
}

function submitSearch(value) {
  const trimmed = value.trim();
  if (!trimmed) {
    clearSearchResults();
    return;
  }
  if (isYoutubeMixPlaylistUrl(trimmed)) {
    resolveYoutubeMixPlaylist(trimmed);
  } else if (isYoutubePlaylistUrl(trimmed)) {
    runPlaylistImport(trimmed);
  } else if (isYoutubeUrl(trimmed)) {
    resolveUrlToResult(trimmed);
  } else {
    runSearch(trimmed);
  }
}

if (typeof document !== 'undefined') {
  const searchInput = document.getElementById('search-input');
  const searchSuggestions = document.getElementById('search-suggestions');
  let debounceTimer;

  searchInput.addEventListener('input', (e) => {
    clearTimeout(debounceTimer);
    const val = e.target.value.trim();
    if (!val) {
      searchSuggestions.hidden = true;
      return;
    }
    debounceTimer = setTimeout(async () => {
      const suggestions = await fetchSuggestions(val);
      renderSuggestions(suggestions);
    }, 300);
  });

  searchInput.addEventListener('keydown', (e) => {
    const items = searchSuggestions.querySelectorAll('.suggestion-item');
    if (searchSuggestions.hidden) return;
    if (e.key === 'ArrowDown') {
      suggestionSelectedIdx = Math.min(suggestionSelectedIdx + 1, items.length - 1);
      items.forEach((it, i) => it.classList.toggle('selected', i === suggestionSelectedIdx));
    } else if (e.key === 'ArrowUp') {
      suggestionSelectedIdx = Math.max(suggestionSelectedIdx - 1, -1);
      items.forEach((it, i) => it.classList.toggle('selected', i === suggestionSelectedIdx));
    } else if (e.key === 'Enter' && suggestionSelectedIdx >= 0) {
      e.preventDefault();
      const selected = items[suggestionSelectedIdx].querySelector('span').textContent;
      searchInput.value = selected;
      submitSearch(selected);
      searchSuggestions.hidden = true;
    } else if (e.key === 'Escape') {
      searchSuggestions.hidden = true;
    }
  });

  document.addEventListener('click', (e) => {
    if (!searchInput.contains(e.target) && !searchSuggestions.contains(e.target)) {
      searchSuggestions.hidden = true;
    }
  });

  window.addEventListener('resize', () => {
    if (!searchSuggestions.hidden) positionSuggestions();
  });
  window.addEventListener('scroll', () => {
    if (!searchSuggestions.hidden) positionSuggestions();
  }, true);

  document.getElementById('search-form').addEventListener('submit', (event) => {
    event.preventDefault();
    submitSearch(searchInput.value);
    searchSuggestions.hidden = true;
  });


  document.getElementById('tab-search').addEventListener('click', () => switchView('search'));
  document.getElementById('tab-playlist').addEventListener('click', () => switchView('playlist'));

  document.getElementById('shuffle-btn').addEventListener('click', () => {
    shuffleEnabled = !shuffleEnabled;
    document.getElementById('shuffle-btn').classList.toggle('active', shuffleEnabled);
    if (isLocalMode()) {
      saveLocalPlaybackPrefs();
      return;
    }
    fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=set_shuffle&shuffle=${shuffleEnabled ? '1' : ''}`,
    }).catch(() => {});
  });

  document.getElementById('auto-advance-btn').addEventListener('click', () => {
    autoAdvanceEnabled = !autoAdvanceEnabled;
    reflectAutoAdvanceUI();
    if (isLocalMode()) {
      saveLocalPlaybackPrefs();
      return;
    }
    fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=set_auto_advance&auto_advance=${autoAdvanceEnabled ? '1' : ''}`,
    }).catch(() => {});
  });

  document.getElementById('repeat-btn').addEventListener('click', () => {
    repeatMode = repeatMode === 'off' ? 'all' : repeatMode === 'all' ? 'one' : 'off';
    reflectRepeatUI();
    if (isLocalMode()) {
      saveLocalPlaybackPrefs();
      return;
    }
    fetch('backend.php', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `action=set_repeat&repeat=${repeatMode}`,
    }).catch(() => {});
  });

  document.getElementById('play-pause-btn').addEventListener('click', () => {
    if (isLocalMode()) {
      const audio = document.getElementById('browser-stream-audio');
      if (!audio.src) {
        return;
      }
      if (lastKnownIsPlaying) {
        audio.pause();
        applyLocalPlayerState(false, audio.currentTime || 0, getLocalTrackDurationSeconds());
      } else {
        audio.play()
          .then(() => {
            applyLocalPlayerState(true, audio.currentTime || 0, getLocalTrackDurationSeconds());
          })
          .catch(() => showError('Could not resume playback'));
      }
      return;
    }

    if (lastKnownIsPlaying) {
      // Applied immediately, not just on resume — OwnTone resets its own
      // progress counter to ~0 the instant it pauses (confirmed live), so
      // without this the display would jump to 0:00 for the whole time
      // it's sitting paused, not just misreport after resuming.
      pausedAtSeconds = syncedProgressSeconds + (Date.now() - progressSyncedAtMs) / 1000;
      progressOffsetSeconds = pausedAtSeconds;
      owntoneApiPost('owntone_pause')
        .then(refreshPlayerState)
        .catch(() => document.getElementById('ws-status').classList.remove('ws-connected'));
      return;
    }

    // progressOffsetSeconds is already set from the pause step above, and
    // OwnTone starts counting up from ~0 again on resume, so raw + offset
    // continues to read correctly with no further adjustment needed here.
    owntoneApiPost('owntone_resume')
      .then(refreshPlayerState)
      .catch(() => document.getElementById('ws-status').classList.remove('ws-connected'));
  });

  document.getElementById('prev-btn').addEventListener('click', () => playRelative(-1));
  document.getElementById('next-btn').addEventListener('click', () => playRelative(1));
  document.getElementById('stop-btn').addEventListener('click', stopPlayback);

  document.getElementById('progress-track').addEventListener('click', (event) => {
    const track = event.currentTarget;
    if (!track.classList.contains('seekable')) {
      return;
    }
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min((event.clientX - rect.left) / rect.width, 1));
    const duration = getTrackDurationSeconds() || syncedDurationSeconds;
    if (duration <= 0) {
      return;
    }
    seekTo(ratio * duration);
  });

  document.getElementById('volume-slider').addEventListener('input', (event) => {
    const volume = Number(event.target.value);
    document.getElementById('volume-value').textContent = `${volume}%`;
    document.getElementById('volume-mute-btn').innerHTML = volume > 0 ? ICONS.volume : ICONS.muted;
    if (isLocalMode()) {
      const audio = document.getElementById('browser-stream-audio');
      audio.volume = volume / 100;
      audio.muted = false;
    }
  });

  document.getElementById('volume-slider').addEventListener('change', (event) => {
    setVolume(Number(event.target.value));
  });

  document.getElementById('volume-mute-btn').addEventListener('click', () => {
    const current = Number(document.getElementById('volume-slider').value);
    setVolume(current > 0 ? 0 : lastNonZeroVolume || 50);
  });

  // Plays OwnTone's own mixed output (http://<host>:3689/stream.mp3)
  // straight in the browser tab — a separate listening path from whatever
  // physical outputs OwnTone is configured with, independent of the
  // pipe/queue playback this app otherwise controls.
  let streamStarted = false;
  document.getElementById('stream-btn').addEventListener('click', () => {
    const audio = document.getElementById('browser-stream-audio');
    const btn = document.getElementById('stream-btn');

    if (!streamStarted) {
      // Starts muted by default — the stream connects (so unmuting is
      // instant with no re-buffering delay) but stays silent until a
      // second click explicitly opts in to actually hearing it.
      audio.src = 'backend.php?action=owntone_stream';
      audio.muted = true;
      audio.play().catch(() => showError('Could not start browser audio stream'));
      streamStarted = true;
      btn.innerHTML = ICONS.muted;
      btn.classList.remove('active');
      return;
    }

    audio.muted = !audio.muted;
    btn.innerHTML = audio.muted ? ICONS.muted : ICONS.volume;
    btn.classList.toggle('active', !audio.muted);
  });

  function currentWebpageUrl() {
    const queueItem = currentQueueItem();
    return currentTrackInfo.webpageUrl || (queueItem && queueItem.webpage_url) || null;
  }

  document.getElementById('now-title-text').addEventListener('click', () => {
    const webpageUrl = currentWebpageUrl();
    if (webpageUrl) {
      window.open(webpageUrl, '_blank', 'noopener');
    }
  });

  // Opens the raw CDN audio URL directly, bypassing OwnTone entirely.
  // window.open() here targets backend.php's stream_redirect route (a real
  // GET, server-side yt-dlp resolve + 302) rather than fetching the url in
  // JS and setting .location on a pre-opened tab — that async round-trip
  // looked fine locally but confirmed live: browsers increasingly block
  // navigating a window opened earlier in the same click handler once real
  // async time (the fetch) has passed, treating it as an untrusted delayed
  // navigation. A synchronous window.open() of a real URL isn't subject to
  // that at all — the resolve delay just becomes normal page-load time in
  // the new tab.
  document.getElementById('disc').addEventListener('click', () => {
    openQualityModal();
  });

  document.getElementById('play-mode-toggle').addEventListener('click', () => {
    setPlayMode(isLocalMode() ? 'owntone' : 'local');
  });

  function closeQualityModal() {
    document.getElementById('quality-modal-overlay').hidden = true;
  }

  function openStreamVariant(webpageUrl, height) {
    const heightParam = height ? `&height=${height}` : '';
    window.open(`backend.php?action=stream_redirect${heightParam}&url=${encodeURIComponent(webpageUrl)}`, '_blank');
    closeQualityModal();
  }

  // Lists exactly the qualities backend.php actually resolved a working
  // direct link for — never a resolution that only exists as a separate
  // video-only/audio-only pair (see resolve_all_stream_variants: YouTube
  // rarely offers progressive, single-url streams above ~720p).
  async function openQualityModal() {
    const webpageUrl = currentWebpageUrl();
    if (!webpageUrl || !lastKnownIsPlaying) {
      return;
    }

    const body = document.getElementById('quality-modal-body');
    body.innerHTML = '<div class="modal-empty">Loading available qualities…</div>';
    document.getElementById('quality-modal-overlay').hidden = false;

    let qualities = [];
    try {
      const res = await fetch('backend.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `action=list_video_qualities&url=${encodeURIComponent(webpageUrl)}`,
      });
      const data = await res.json();
      qualities = data.status === 'ok' && Array.isArray(data.qualities) ? data.qualities : [];
    } catch (err) {
      // Falls through to the empty-state below.
    }

    body.innerHTML = '';
    const audioBtn = document.createElement('button');
    audioBtn.type = 'button';
    audioBtn.className = 'modal-option';
    audioBtn.textContent = 'Audio only';
    audioBtn.addEventListener('click', () => openStreamVariant(webpageUrl, 0));
    body.appendChild(audioBtn);

    if (qualities.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'modal-empty';
      empty.textContent = 'No direct video link available for this track (only its audio-only rendition resolved).';
      body.appendChild(empty);
      return;
    }

    qualities.forEach((quality) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modal-option';
      btn.textContent = `Video — ${quality.label}`;
      btn.addEventListener('click', () => openStreamVariant(webpageUrl, quality.height));
      body.appendChild(btn);
    });
  }

  document.getElementById('quality-modal-close').addEventListener('click', closeQualityModal);
  document.getElementById('quality-modal-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'quality-modal-overlay') {
      closeQualityModal();
    }
  });

  document.getElementById('playlist-modal-close').addEventListener('click', closePlaylistModal);
  document.getElementById('playlist-modal-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'playlist-modal-overlay') {
      closePlaylistModal();
    }
  });
  document.getElementById('playlist-modal-search').addEventListener('input', (event) => {
    renderPlaylistModalOptions(event.target.value);
  });
  document.getElementById('playlist-modal-search').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') {
      return;
    }
    const trimmedQuery = event.target.value.trim();
    if (!trimmedQuery) {
      return;
    }
    const createSource = isLocalMode() ? 'local' : 'server';
    const exact = playlists.find((playlist) => playlist.name.toLowerCase() === trimmedQuery.toLowerCase() && playlist.source === createSource);
    const item = playlistModalItem;
    const triggerBtn = playlistModalTriggerBtn;
    closePlaylistModal();
    saveToPlaylist(exact ? exact.name : trimmedQuery, createSource, item, triggerBtn);
  });

  document.getElementById('playlist-actions-modal-close').addEventListener('click', closePlaylistActionsModal);
  document.getElementById('playlist-actions-modal-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'playlist-actions-modal-overlay') {
      closePlaylistActionsModal();
    }
  });

  document.getElementById('row-actions-modal-close').addEventListener('click', closeRowActionsModal);
  document.getElementById('row-actions-modal-overlay').addEventListener('click', (event) => {
    if (event.target.id === 'row-actions-modal-overlay') {
      closeRowActionsModal();
    }
  });

  const localAudio = document.getElementById('browser-stream-audio');
  localAudio.addEventListener('timeupdate', updateLocalProgressFromAudio);
  localAudio.addEventListener('loadedmetadata', updateLocalProgressFromAudio);
  localAudio.addEventListener('ended', handleLocalTrackEnded);
  localAudio.addEventListener('waiting', () => {
    if (isLocalMode()) {
      document.getElementById('disc').classList.add('loading');
    }
  });
  localAudio.addEventListener('playing', () => {
    if (isLocalMode()) {
      document.getElementById('disc').classList.remove('loading');
    }
  });
  localAudio.addEventListener('stalled', () => {
    if (isLocalMode() && lastKnownIsPlaying) {
      document.getElementById('disc').classList.add('loading');
    }
  });
  localAudio.addEventListener('error', () => {
    if (!isLocalMode() || !localAudio.src) {
      return;
    }
    document.getElementById('disc').classList.remove('loading');
    document.getElementById('now-title').classList.remove('loading');
    if (autoAdvanceEnabled && localQueue.items.length > 1) {
      handleLocalTrackEnded();
    } else {
      applyLocalPlayerState(false, 0, 0);
    }
  });
  // Immediate saves at the two moments most likely to precede a reload —
  // the throttled save in updateLocalProgressFromAudio alone could lose up
  // to ~3s of position otherwise.
  localAudio.addEventListener('pause', () => {
    if (isLocalMode() && localAudio.src) {
      saveLocalProgress(localAudio.currentTime || 0);
    }
  });
  window.addEventListener('beforeunload', () => {
    if (isLocalMode() && localAudio.src) {
      saveLocalProgress(localAudio.currentTime || 0);
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key === 'MediaTrackNext' || event.code === 'MediaTrackNext') {
      event.preventDefault();
      playRelative(1);
    } else if (event.key === 'MediaTrackPrevious' || event.code === 'MediaTrackPrevious') {
      event.preventDefault();
      playRelative(-1);
    } else if (event.key === 'MediaPlayPause' || event.code === 'MediaPlayPause') {
      event.preventDefault();
      document.getElementById('play-pause-btn').click();
    } else if (event.key === 'MediaStop' || event.code === 'MediaStop') {
      event.preventDefault();
      document.getElementById('stop-btn').click();
    }
  });

  playMode = localStorage.getItem(LS_KEYS.playMode) || 'owntone';
  if (playMode !== 'local' && playMode !== 'owntone') {
    playMode = 'owntone';
  }
  applyPlayModeUI();
  setupMediaSessionHandlers();
  loadLastSearch();
  loadPlaylists();

  if (isLocalMode()) {
    disconnectOwnToneLiveUpdates();
    resumeLocalPlaybackFromStorage();
  } else {
    connectOwnToneLiveUpdates();
  }
}

// Restores whatever localQueue (loaded from localStorage by
// loadLocalPlaybackPrefs -> loadLocalQueue, above) says was playing, cued
// up at its saved position — a reload otherwise loses this entirely, since
// Local mode has no server-side daemon/state the way OwnTone mode does.
// Doesn't force-start playback: most browsers block unmuted autoplay
// without a user gesture anyway, so this leaves it paused and ready —
// pressing Play resumes exactly where it left off.
function resumeLocalPlaybackFromStorage() {
  const item = localQueue.items[localQueue.current_index];
  if (!item || !isYoutubeUrl(item.webpage_url)) {
    return;
  }

  const resumeAt = Number(localQueue.progress_seconds) || 0;
  const itemDuration = parseDurationStringToSeconds(item.duration_string);
  currentTrackInfo = {
    title: item.title || null,
    thumbnail: item.thumbnail || null,
    channel: item.channel || null,
    webpageUrl: item.webpage_url,
    durationString: item.duration_string || null,
    durationSeconds: itemDuration || null,
  };

  const audio = document.getElementById('browser-stream-audio');
  audio.src = `backend.php?action=stream_redirect&url=${encodeURIComponent(item.webpage_url)}`;
  audio.volume = Number(document.getElementById('volume-slider').value) / 100;
  audio.muted = false;

  const onReady = () => {
    audio.removeEventListener('loadedmetadata', onReady);
    const duration = getLocalTrackDurationSeconds();
    if (resumeAt > 0 && resumeAt < (duration || audio.duration || Infinity)) {
      audio.currentTime = resumeAt;
    }
    applyLocalPlayerState(false, audio.currentTime || 0, duration);
    // Best-effort — browsers routinely block this without a user gesture,
    // which just leaves it paused at the right position, exactly as intended.
    audio.play().catch(() => {});
  };
  audio.addEventListener('loadedmetadata', onReady);

  renderNowPlaying();
  updateProgressDisplay(resumeAt, itemDuration);
}
