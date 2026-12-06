/* YouTube OwnTone card — Home Assistant port of the web dashboard.
 * Config: type: custom:ytb-owntone-card  (optional: max_height) */
const fmt = (sec) => {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
};
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isYt = (t) => /(youtube\.com|youtu\.be)\//.test(t);
const itemOf = (it) => ({
  webpage_url: it.webpage_url, title: it.title || '', thumbnail: it.thumbnail || '',
  duration_string: it.duration_string || '', channel: it.channel || '',
});

class YtbOwntoneCard extends HTMLElement {
  setConfig(config) {
    this._config = config || {};
    this._tab = this._tab || 'search';
    this._results = this._results || [];
    this._playlists = this._playlists || [];
    this._openPlaylist = this._openPlaylist || null;
    this._st = this._st || null;
    this._msg = '';
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this._build();
    }
    const pane = this.shadowRoot.getElementById('pane');
    if (pane) pane.style.maxHeight = (Number(this._config.max_height) || 240) + 'px';
  }
  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    if (first) this._start();
  }
  getCardSize() { return 6; }
  static getStubConfig() { return {}; }

  connectedCallback() { if (this._hass) this._start(); }
  disconnectedCallback() {
    clearInterval(this._poll); clearInterval(this._tick);
    clearTimeout(this._sugTimer);
    this._poll = this._tick = this._sugTimer = null;
  }

  _start() {
    if (this._poll) return;
    this._refresh();
    this._loadLastSearch();
    this._poll = setInterval(() => this._refresh(), 3000);
    this._tick = setInterval(() => this._ticker(), 1000);
  }

  async _ws(action, params) {
    return this._hass.callWS({ type: 'ytb_owntone/call', action, params: params || {} });
  }
  async _act(action, params, then) {
    try { const r = await this._ws(action, params); if (then) await then(r); } catch (e) { this._toast(e.message || 'Request failed'); }
    this._refresh();
  }
  _toast(t) { this._msg = t; const el = this.shadowRoot.getElementById('msg'); if (el) { el.textContent = t; el.hidden = !t; clearTimeout(this._mt); this._mt = setTimeout(() => { el.hidden = true; }, 4000); } }

  async _refresh() {
    try {
      this._st = await this._ws('api_state');
      this._stAt = Date.now();
      this._renderPlayer();
      if (this._tab === 'queue') this._renderQueue();
      else if (this._tab === 'search') { this._loadLastSearch(); this._syncCurHighlight(); }
    } catch (e) { this._toast(e.message || 'Cannot reach backend'); }
  }

  // ---- layout ----------------------------------------------------------
  _build() {
    const maxH = (Number(this._config && this._config.max_height) || 240) + 'px';
    this.shadowRoot.innerHTML = `
<style>
  :host{display:block}
  ha-card{overflow:hidden}
  .hero{position:relative;padding:14px 16px;display:flex;gap:14px;align-items:center;background:var(--secondary-background-color)}
  .hero img{width:84px;height:84px;object-fit:cover;border-radius:10px;background:#000}
  .meta{min-width:0;flex:1}
  .title{font-size:1.05em;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .sub{opacity:.7;font-size:.88em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .badge{display:inline-block;font-size:.7em;padding:1px 6px;border-radius:8px;background:var(--primary-color);color:#fff;margin-top:4px}
  .bar{padding:0 16px}
  input[type=range]{width:100%;accent-color:var(--primary-color)}
  .times{display:flex;justify-content:space-between;font-size:.75em;opacity:.7}
  .row{display:flex;align-items:center;justify-content:center;gap:6px;padding:4px 12px;flex-wrap:wrap}
  button{cursor:pointer;border:none;background:none;color:var(--primary-text-color);padding:6px;border-radius:50%;display:inline-flex}
  button:hover{background:var(--divider-color)}
  button.on{color:var(--primary-color)}
  button.pill{border-radius:16px;padding:6px 12px;background:var(--primary-color);color:#fff;font:inherit;font-size:.85em}
  button.pill.sec{background:var(--secondary-background-color);color:var(--primary-text-color)}
  ha-icon{--mdc-icon-size:22px}
  .vol{display:flex;align-items:center;gap:8px;padding:0 16px 8px}
  .tabs{display:flex;border-top:1px solid var(--divider-color);border-bottom:1px solid var(--divider-color)}
  .tab{flex:1;text-align:center;padding:9px;cursor:pointer;opacity:.6;border-bottom:2px solid transparent}
  .tab.active{opacity:1;border-color:var(--primary-color);color:var(--primary-color)}
  .pane{padding:10px 12px;max-height:${maxH};overflow:auto}
  .search-wrap{position:relative;margin-bottom:8px}
  .search{display:flex;gap:8px}
  .search input{flex:1;padding:8px 10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font:inherit}
  .sugs{position:absolute;left:0;right:54px;top:100%;margin-top:4px;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.35);z-index:10;overflow:hidden}
  .sug{display:flex;align-items:center;gap:8px;padding:7px 10px;cursor:pointer;font-size:.9em}
  .sug:hover,.sug.sel{background:var(--divider-color)}
  .sug ha-icon{--mdc-icon-size:16px;opacity:.6}
  .item{display:flex;align-items:center;gap:10px;padding:6px 4px;border-radius:8px}
  .item.cur{background:color-mix(in srgb,var(--primary-color) 18%,transparent)}
  .item img{width:52px;height:39px;object-fit:cover;border-radius:6px;background:#000;flex:none}
  .item .t{flex:1;min-width:0;cursor:pointer}
  .item .t b{display:block;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .item .t span{font-size:.8em;opacity:.7}
  .item button{padding:4px}
  .empty{opacity:.6;padding:12px;text-align:center}
  .plrow{display:flex;align-items:center;gap:6px;padding:8px 4px;cursor:pointer;border-radius:8px}
  .plrow:hover{background:var(--divider-color)}
  .plrow .n{flex:1}
  #msg{padding:6px 16px;background:var(--error-color);color:#fff;font-size:.85em}
  .head{display:flex;align-items:center;gap:6px;margin-bottom:6px}
  .head b{flex:1}
</style>
<ha-card>
  <div id="msg" hidden></div>
  <div class="hero">
    <img id="art" alt="">
    <div class="meta"><div class="title" id="title">No track playing</div><div class="sub" id="sub"></div><span class="badge" id="badge">IDLE</span></div>
  </div>
  <div class="bar"><input type="range" id="seek" min="0" max="100" step="1" value="0"><div class="times"><span id="cur">0:00</span><span id="dur">0:00</span></div></div>
  <div class="row">
    <button id="shuffle" title="Shuffle"><ha-icon icon="mdi:shuffle"></ha-icon></button>
    <button id="prev" title="Previous"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
    <button id="pp" title="Play/Pause"><ha-icon id="ppi" icon="mdi:play-circle" style="--mdc-icon-size:40px"></ha-icon></button>
    <button id="next" title="Next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
    <button id="repeat" title="Repeat"><ha-icon id="repi" icon="mdi:repeat"></ha-icon></button>
    <button id="stop" title="Stop"><ha-icon icon="mdi:stop"></ha-icon></button>
    <button id="auto" title="Auto-play next"><ha-icon icon="mdi:skip-next-circle-outline"></ha-icon></button>
  </div>
  <div class="vol"><ha-icon icon="mdi:volume-high"></ha-icon><input type="range" id="vol" min="0" max="100" step="1"></div>
  <div class="tabs"><div class="tab active" data-tab="search">Search</div><div class="tab" data-tab="playlists">Playlists</div><div class="tab" data-tab="queue">Queue</div></div>
  <div class="pane" id="pane"></div>
</ha-card>`;
    const $ = (id) => this.shadowRoot.getElementById(id);
    $('pp').onclick = () => this._act(this._st && this._st.state === 'play' ? 'owntone_pause' : 'owntone_resume');
    $('stop').onclick = () => this._act('stop');
    $('prev').onclick = () => this._step(-1);
    $('next').onclick = () => this._step(1);
    $('shuffle').onclick = () => this._act('set_shuffle', { shuffle: this._st && this._st.shuffle ? 0 : 1 });
    $('repeat').onclick = () => {
      const order = ['off', 'all', 'one'];
      const cur = (this._st && this._st.repeat) || 'off';
      this._act('set_repeat', { repeat: order[(order.indexOf(cur) + 1) % 3] });
    };
    $('auto').onclick = () => this._act('set_auto_advance', { auto_advance: this._st && this._st.auto_advance ? 0 : 1 });
    $('vol').onchange = (e) => this._act('owntone_volume', { volume: e.target.value });
    $('seek').oninput = () => { this._seeking = true; };
    $('seek').onchange = (e) => { this._seeking = false; this._act('seek', { seconds: e.target.value }); };
    this.shadowRoot.querySelectorAll('.tab').forEach((t) => {
      t.onclick = () => { this._tab = t.dataset.tab; this._openPlaylist = null; this._renderTabs(); };
    });
    this._renderTabs();
  }

  // ---- player ------------------------------------------------------------
  _renderPlayer() {
    const s = this._st; if (!s) return;
    const $ = (id) => this.shadowRoot.getElementById(id);
    const cur = s.current;
    $('title').textContent = cur ? cur.title : 'No track playing';
    $('sub').textContent = cur ? cur.channel : '';
    $('art').src = cur && cur.thumbnail ? cur.thumbnail : '';
    $('art').style.visibility = cur && cur.thumbnail ? 'visible' : 'hidden';
    const label = !cur ? 'IDLE' : s.state === 'play' ? 'PLAYING' : s.state === 'pause' ? 'PAUSED' : 'IDLE';
    $('badge').textContent = label;
    $('ppi').setAttribute('icon', s.state === 'play' ? 'mdi:pause-circle' : 'mdi:play-circle');
    $('shuffle').classList.toggle('on', !!s.shuffle);
    $('auto').classList.toggle('on', !!s.auto_advance);
    $('repeat').classList.toggle('on', s.repeat !== 'off');
    $('repi').setAttribute('icon', s.repeat === 'one' ? 'mdi:repeat-once' : 'mdi:repeat');
    if (!this._volDrag) $('vol').value = s.volume;
    const len = (s.length_ms || 0) / 1000;
    $('seek').max = len || 100;
    $('dur').textContent = fmt(len);
    this._ticker();
  }
  _ticker() {
    const s = this._st; if (!s) return;
    const $ = (id) => this.shadowRoot.getElementById(id);
    let pos = (s.progress_ms || 0) / 1000;
    if (s.state === 'play' && this._stAt) pos += (Date.now() - this._stAt) / 1000;
    const len = (s.length_ms || 0) / 1000;
    if (len) pos = Math.min(pos, len);
    if (!this._seeking) $('seek').value = pos;
    $('cur').textContent = fmt(pos);
  }
  async _step(delta) {
    const s = this._st; if (!s || !s.queue || !s.queue.length || s.current_index < 0) return;
    const n = s.queue.length; let idx = s.current_index;
    if (s.shuffle && n > 1 && delta > 0) { do { idx = Math.floor(Math.random() * n); } while (idx === s.current_index); }
    else {
      idx += delta;
      if (idx >= n) { if (s.repeat === 'all') idx = 0; else return this._act('stop'); }
      if (idx < 0) idx = s.repeat === 'all' ? n - 1 : 0;
    }
    this._playQueue(s.queue, idx);
  }
  _playQueue(items, index) {
    const s = this._st || {};
    this._act('play_queue', { items: JSON.stringify(items.map(itemOf)), startIndex: index, shuffle: s.shuffle ? 1 : 0 }, async () => {
      if (s.shuffle) await this._ws('set_shuffle', { shuffle: 1 });
      if (s.repeat && s.repeat !== 'off') await this._ws('set_repeat', { repeat: s.repeat });
    });
  }

  // ---- tabs ----------------------------------------------------------------
  _renderTabs() {
    this.shadowRoot.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === this._tab));
    if (this._tab === 'search') this._renderSearch();
    else if (this._tab === 'playlists') this._loadPlaylists();
    else this._renderQueue();
  }
  _rowHtml(it, i, opts) {
    return `<div class="item ${opts.cur ? 'cur' : ''}" data-i="${i}">
      <img src="${esc(it.thumbnail)}" loading="lazy" alt="">
      <div class="t" data-a="play"><b>${esc(it.title)}</b><span>${esc(it.channel)}${it.duration_string ? ' · ' + esc(it.duration_string) : ''}</span></div>
      ${(opts.buttons || []).map((b) => `<button data-a="${b[0]}" title="${b[1]}"><ha-icon icon="${b[2]}"></ha-icon></button>`).join('')}
    </div>`;
  }
  _wire(pane, handler) {
    pane.querySelectorAll('.item').forEach((row) => {
      row.querySelectorAll('[data-a]').forEach((el) => {
        el.onclick = (ev) => { ev.stopPropagation(); handler(el.dataset.a, Number(row.dataset.i)); };
      });
    });
  }

  _renderSearch() {
    const pane = this.shadowRoot.getElementById('pane');
    pane.innerHTML = `<div class="search-wrap">
        <div class="search"><input id="q" placeholder="Search YouTube or paste a link" value="${esc(this._q || '')}" autocomplete="off"><button class="pill" id="go">Go</button></div>
        <div class="sugs" id="sugs" hidden></div>
      </div>
      <div class="row" style="justify-content:flex-start;padding:0 0 6px"><button class="pill sec" id="playall">Play all</button><button class="pill sec" id="saveall">Save all to playlist</button></div>
      <div id="list"></div>`;
    const q = pane.querySelector('#q');
    const sugsEl = pane.querySelector('#sugs');
    let sel = -1;
    let sugs = [];
    const hideSugs = () => { sugsEl.hidden = true; sugs = []; sel = -1; };
    const showSugs = (list) => {
      sugs = list || [];
      sel = -1;
      if (!sugs.length) { sugsEl.hidden = true; return; }
      sugsEl.innerHTML = sugs.map((t, i) => `<div class="sug" data-i="${i}"><ha-icon icon="mdi:magnify"></ha-icon><span>${esc(t)}</span></div>`).join('');
      sugsEl.hidden = false;
      sugsEl.querySelectorAll('.sug').forEach((el) => {
        el.onmousedown = (ev) => {
          ev.preventDefault();
          q.value = sugs[Number(el.dataset.i)];
          hideSugs();
          this._doSearch(q.value.trim());
        };
      });
    };
    const go = () => { hideSugs(); this._doSearch(q.value.trim()); };
    pane.querySelector('#go').onclick = go;
    q.oninput = () => {
      clearTimeout(this._sugTimer);
      const val = q.value.trim();
      if (!val || isYt(val)) { hideSugs(); return; }
      this._sugTimer = setTimeout(async () => {
        try {
          const list = await this._ws('get_suggestions', { q: val });
          if (q.value.trim() === val) showSugs(Array.isArray(list) ? list : []);
        } catch (_) { hideSugs(); }
      }, 220);
    };
    q.onblur = () => setTimeout(hideSugs, 150);
    q.onkeydown = (e) => {
      if (e.key === 'ArrowDown' && sugs.length) {
        e.preventDefault();
        sel = (sel + 1) % sugs.length;
        sugsEl.querySelectorAll('.sug').forEach((el, i) => el.classList.toggle('sel', i === sel));
        q.value = sugs[sel];
      } else if (e.key === 'ArrowUp' && sugs.length) {
        e.preventDefault();
        sel = sel <= 0 ? sugs.length - 1 : sel - 1;
        sugsEl.querySelectorAll('.sug').forEach((el, i) => el.classList.toggle('sel', i === sel));
        q.value = sugs[sel];
      } else if (e.key === 'Escape') {
        hideSugs();
      } else if (e.key === 'Enter') {
        go();
      }
    };
    pane.querySelector('#playall').onclick = () => this._results.length && this._playQueue(this._results, 0);
    pane.querySelector('#saveall').onclick = () => this._saveToPlaylist(this._results);
    this._renderResults();
  }
  _renderResults() {
    const pane = this.shadowRoot.getElementById('pane');
    const list = pane.querySelector('#list'); if (!list) return;
    if (this._loading) { list.innerHTML = '<div class="empty">Loading…</div>'; return; }
    if (!this._results.length) { list.innerHTML = '<div class="empty">No results yet</div>'; return; }
    const curUrl = this._st && this._st.current && this._st.current.webpage_url;
    list.innerHTML = this._results.map((it, i) => this._rowHtml(it, i, {
      cur: it.webpage_url === curUrl,
      buttons: [['next', 'Play next', 'mdi:playlist-play'], ['save', 'Add to playlist', 'mdi:playlist-plus']],
    })).join('');
    this._wire(list, (a, i) => {
      const it = this._results[i];
      if (a === 'play') this._playQueue(this._results, i);
      else if (a === 'next') this._act('queue_play_next', { item: JSON.stringify(itemOf(it)) }, () => this._toast('Will play next'));
      else if (a === 'save') this._saveToPlaylist([it]);
    });
  }
  async _loadLastSearch() {
    if (this._loading) return;
    try {
      const r = await this._ws('last_search');
      if (!Array.isArray(r)) return;
      const sig = JSON.stringify(r.map((x) => x && x.webpage_url));
      if (sig === this._lastSearchSig) return;
      this._lastSearchSig = sig;
      this._results = r;
      if (this._tab === 'search') this._renderResults();
    } catch (_) {}
  }
  _syncCurHighlight() {
    const curUrl = this._st && this._st.current && this._st.current.webpage_url;
    if (curUrl === this._lastCurUrl) return;
    this._lastCurUrl = curUrl;
    this._renderResults();
  }
  async _doSearch(q) {
    if (!q) return;
    this._q = q; this._loading = true; this._renderResults();
    try {
      if (isYt(q)) {
        const isList = /[?&]list=/.test(q) && !/[?&]v=/.test(q) || /\/playlist\?/.test(q);
        if (isList) {
          const r = await this._ws('resolve_mix_playlist', { url: q });
          this._results = (r && r.items) || [];
        } else {
          const r = await this._ws('resolve_url', { url: q });
          this._results = r && r.webpage_url ? [r] : [];
        }
      } else {
        const r = await this._ws('search', { q });
        this._results = (r && r.items) || [];
      }
    } catch (e) { this._results = []; this._toast(e.message || 'Search failed'); }
    this._loading = false;
    if (this._results.length) {
      const payload = this._results.map(itemOf);
      this._lastSearchSig = JSON.stringify(payload.map((x) => x.webpage_url));
      this._ws('cache_search', { results: JSON.stringify(payload) }).catch(() => {});
    }
    if (this._tab === 'search') this._renderResults();
  }
  async _saveToPlaylist(items) {
    if (!items.length) return;
    await this._loadPlaylists(true);
    const names = this._playlists.map((p) => p.name);
    const name = prompt('Add to which playlist? Existing: ' + (names.join(', ') || '(none)') + '\nType a name (new names are created):', names[0] || '');
    if (!name) return;
    this._act('playlist_add_items', { name, items: JSON.stringify(items.map(itemOf)) }, () => this._toast('Saved to "' + name + '"'));
  }

  async _loadPlaylists(silent) {
    try {
      const r = await this._ws('playlists_list');
      this._playlists = Array.isArray(r) ? r : [];
    } catch (e) { this._toast(e.message); }
    if (!silent && this._tab === 'playlists') this._renderPlaylists();
  }
  _renderPlaylists() {
    const pane = this.shadowRoot.getElementById('pane');
    if (this._openPlaylist !== null) {
      const pl = this._playlists.find((p) => p.name === this._openPlaylist);
      if (!pl) { this._openPlaylist = null; return this._renderPlaylists(); }
      const items = pl.items || [];
      pane.innerHTML = `<div class="head"><button id="back"><ha-icon icon="mdi:arrow-left"></ha-icon></button><b>${esc(pl.name)}</b>
        <button class="pill" id="pall">Play all</button><button id="ren" title="Rename"><ha-icon icon="mdi:pencil"></ha-icon></button><button id="del" title="Delete playlist"><ha-icon icon="mdi:delete"></ha-icon></button></div>
        <div id="list">${items.length ? items.map((it, i) => this._rowHtml(it, i, { cur: false, buttons: [['next', 'Play next', 'mdi:playlist-play'], ['rm', 'Remove', 'mdi:close']] })).join('') : '<div class="empty">Empty playlist</div>'}</div>`;
      pane.querySelector('#back').onclick = () => { this._openPlaylist = null; this._renderPlaylists(); };
      pane.querySelector('#pall').onclick = () => items.length && this._playQueue(items, 0);
      pane.querySelector('#ren').onclick = () => {
        const nn = prompt('New name', pl.name);
        if (nn && nn !== pl.name) this._act('playlist_rename', { old_name: pl.name, new_name: nn }, async () => { this._openPlaylist = nn; await this._loadPlaylists(); });
      };
      pane.querySelector('#del').onclick = () => {
        if (confirm('Delete playlist "' + pl.name + '"?')) this._act('playlist_delete', { name: pl.name }, async () => { this._openPlaylist = null; await this._loadPlaylists(); });
      };
      this._wire(pane, (a, i) => {
        const it = items[i];
        if (a === 'play') this._playQueue(items, i);
        else if (a === 'next') this._act('queue_play_next', { item: JSON.stringify(itemOf(it)) }, () => this._toast('Will play next'));
        else if (a === 'rm') this._act('playlist_remove_item', { name: pl.name, webpage_url: it.webpage_url }, () => this._loadPlaylists());
      });
      return;
    }
    pane.innerHTML = `<div class="head"><b>Playlists</b></div>
      ${this._playlists.length ? this._playlists.map((p, i) => `<div class="plrow" data-i="${i}"><ha-icon icon="mdi:playlist-music"></ha-icon><span class="n">${esc(p.name)}</span><span style="opacity:.6">${(p.items || []).length}</span></div>`).join('') : '<div class="empty">No playlists yet — use “Add to playlist” on a search result to create one</div>'}`;
    pane.querySelectorAll('.plrow').forEach((r) => {
      r.onclick = () => { this._openPlaylist = this._playlists[Number(r.dataset.i)].name; this._renderPlaylists(); };
    });
  }

  _renderQueue() {
    const pane = this.shadowRoot.getElementById('pane');
    if (this._tab !== 'queue' || !pane) return;
    const s = this._st; const q = (s && s.queue) || [];
    if (!q.length) { pane.innerHTML = '<div class="empty">Queue is empty</div>'; return; }
    pane.innerHTML = q.map((it, i) => this._rowHtml(it, i, {
      cur: i === s.current_index,
      buttons: [['up', 'Move up', 'mdi:arrow-up'], ['down', 'Move down', 'mdi:arrow-down'], ['rm', 'Remove', 'mdi:close']],
    })).join('');
    this._wire(pane, (a, i) => {
      if (a === 'play') return this._playQueue(q, i);
      const items = q.slice(); let ci = s.current_index;
      if (a === 'rm') { items.splice(i, 1); if (i < ci) ci--; else if (i === ci) ci = Math.min(ci, items.length - 1); }
      else {
        const j = a === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= items.length) return;
        [items[i], items[j]] = [items[j], items[i]];
        if (ci === i) ci = j; else if (ci === j) ci = i;
      }
      this._act('queue_reorder', { items: JSON.stringify(items.map(itemOf)), current_index: ci });
    });
  }
}
customElements.define('ytb-owntone-card', YtbOwntoneCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'ytb-owntone-card', name: 'YouTube OwnTone', description: 'Search, queue, playlists and playback for the YouTube → OwnTone dashboard' });
