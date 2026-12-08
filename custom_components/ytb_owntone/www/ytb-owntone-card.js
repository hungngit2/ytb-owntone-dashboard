/* YouTube OwnTone card — matches the web dashboard layout:
 * Hero + Search bar above two tabs: Queue (active results/queue) and Playlist. */
const fmt = (sec) => {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return (h ? h + ':' : '') + mm + ':' + String(s).padStart(2, '0');
};
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isYt = (t) => /(youtube\.com|youtu\.be)\//.test(t);
const vidId = (u) => {
  if (!u) return '';
  const m = String(u).match(/(?:v=|youtu\.be\/|\/shorts\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : String(u);
};
const itemOf = (it) => ({
  webpage_url: it.webpage_url, title: it.title || '', thumbnail: it.thumbnail || '',
  duration_string: it.duration_string || '', channel: it.channel || '',
});

class YtbOwntoneCard extends HTMLElement {
  setConfig(config) {
    this._config = config || {};
    this._tab = this._tab || 'queue';
    this._results = this._results || [];
    this._playlists = this._playlists || [];
    this._openPlaylist = this._openPlaylist || null;
    this._st = this._st || null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this._build();
    }
    const pane = this.shadowRoot.getElementById('pane');
    if (pane) pane.style.maxHeight = (Number(this._config.max_height) || 200) + 'px';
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
    clearTimeout(this._sugTimer); clearTimeout(this._volHideTimer);
    this._poll = this._tick = this._sugTimer = this._volHideTimer = null;
    if (this._dragCleanup) this._dragCleanup();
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
  _toast(t) {
    const el = this.shadowRoot.getElementById('msg');
    if (el) { el.textContent = t; el.hidden = !t; clearTimeout(this._mt); this._mt = setTimeout(() => { el.hidden = true; }, 4000); }
  }

  async _refresh() {
    try {
      this._st = await this._ws('api_state');
      this._stAt = Date.now();
      this._renderPlayer();
      if (this._tab === 'queue') {
        await this._loadLastSearch();
        this._syncCurHighlight();
      }
    } catch (e) { this._toast(e.message || 'Cannot reach backend'); }
  }

  // ---- layout ----------------------------------------------------------
  _build() {
    const maxH = (Number(this._config && this._config.max_height) || 200) + 'px';
    this.shadowRoot.innerHTML = `
<style>
  :host{display:block}
  ha-card{position:relative;overflow:visible}
  .hero{position:relative;padding:8px 12px;display:flex;gap:10px;align-items:center;background:var(--secondary-background-color);border-radius:var(--ha-card-border-radius,12px) var(--ha-card-border-radius,12px) 0 0}
  .hero img{width:auto;height:40px;object-fit:cover;border-radius:8px;background:#000}
  .meta{min-width:0;flex:1}
  .title{font-size:1em;font-weight:600;white-space:nowrap;overflow:hidden}
  .mq{display:inline-block;white-space:nowrap}
  .mq.marquee{animation:marquee-scroll 8s ease-in-out infinite}
  @keyframes marquee-scroll{
    0%,15%{transform:translateX(0)}
    50%,65%{transform:translateX(var(--marquee-distance,0))}
    100%{transform:translateX(0)}
  }
  .sub-row{display:flex;align-items:center;gap:6px;margin-top:2px;min-width:0}
  .sub{opacity:.7;font-size:.84em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .badge{display:inline-block;font-size:.66em;padding:1px 6px;border-radius:8px;background:var(--primary-color);color:#fff;flex:none}
  .bar{padding:2px 12px 0}
  input[type=range]{-webkit-appearance:none;appearance:none;width:100%;margin:0;height:14px;display:block;background:transparent;cursor:pointer}
  input[type=range]::-webkit-slider-runnable-track{height:4px;border-radius:2px;background:linear-gradient(to right,var(--primary-color) var(--pct,0%),var(--divider-color) var(--pct,0%))}
  input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:13px;height:13px;border-radius:50%;background:var(--primary-color);margin-top:-4.5px;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:transform .12s ease}
  input[type=range]:active::-webkit-slider-thumb{transform:scale(1.2)}
  input[type=range]::-moz-range-track{height:4px;border-radius:2px;background:var(--divider-color)}
  input[type=range]::-moz-range-progress{height:4px;border-radius:2px;background:var(--primary-color)}
  input[type=range]::-moz-range-thumb{width:13px;height:13px;border:none;border-radius:50%;background:var(--primary-color);box-shadow:0 1px 3px rgba(0,0,0,.35)}
  .times{display:flex;justify-content:space-between;font-size:.72em;opacity:.7;line-height:1;margin-top:-1px}
  .row{display:flex;align-items:center;justify-content:center;gap:2px;padding:0 10px 4px;margin-top:-4px;flex-wrap:wrap}
  button{cursor:pointer;border:none;background:none;color:var(--primary-text-color);padding:4px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center}
  button:hover{background:var(--divider-color)}
  button.on{color:var(--primary-color)}
  button.pill{border-radius:16px;padding:4px 10px;background:var(--primary-color);color:#fff;font:inherit;font-size:.82em}
  button.pill.sec{background:var(--secondary-background-color);color:var(--primary-text-color)}
  ha-icon{--mdc-icon-size:20px}
  .vol{display:flex;align-items:center;gap:2px;flex:1;min-width:0;padding:2px 6px;border-radius:10px;background:var(--card-background-color)}
  .vol[hidden]{display:none}
  .hero.vol-open .meta{display:none}
  .vol button{padding:3px}
  .vol ha-icon{--mdc-icon-size:18px;opacity:.85}
  .vol .vstep ha-icon{--mdc-icon-size:16px;opacity:.75}
  .vol input[type=range]{flex:1;min-width:0}
  .vol-tog{display:inline-flex;align-items:center;gap:3px;padding:4px 8px;border-radius:14px;background:var(--card-background-color);font-size:.76em;font-variant-numeric:tabular-nums;flex:none;opacity:.85}
  .vol-tog:hover{opacity:1;background:var(--divider-color)}
  .vol-tog.on{color:var(--primary-color);outline:1px solid var(--primary-color);opacity:1}
  .vol-tog ha-icon{--mdc-icon-size:16px}
  .search-wrap{position:relative;padding:0 10px 6px}
  .search{display:flex;gap:6px;align-items:center}
  .search input{flex:1;height:32px;box-sizing:border-box;padding:4px 10px;border-radius:8px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;font-size:.9em}
  .search-btn{width:32px;height:32px;padding:0;border-radius:8px;background:var(--primary-color);color:#fff;flex:none}
  .search-btn:hover{background:var(--primary-color);filter:brightness(1.1)}
  .search-btn ha-icon{--mdc-icon-size:18px}
  .sugs{position:absolute;left:10px;right:48px;top:calc(100% - 4px);background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:8px;box-shadow:0 4px 14px rgba(0,0,0,.35);z-index:20;overflow:hidden}
  .sug{display:flex;align-items:center;gap:8px;padding:6px 10px;cursor:pointer;font-size:.88em}
  .sug:hover,.sug.sel{background:var(--divider-color)}
  .sug ha-icon{--mdc-icon-size:16px;opacity:.6}
  .tabs{display:flex;border-top:1px solid var(--divider-color);border-bottom:1px solid var(--divider-color)}
  .tab{flex:1;text-align:center;padding:6px;cursor:pointer;opacity:.6;border-bottom:2px solid transparent;font-size:.9em}
  .tab.active{opacity:1;border-color:var(--primary-color);color:var(--primary-color)}
  .pane{padding:6px 10px;max-height:${maxH};overflow:auto}
  .item{display:flex;align-items:center;gap:8px;padding:4px;border-radius:8px}
  .item.cur{background:color-mix(in srgb,var(--primary-color) 18%,transparent)}
  .item.dragging{opacity:.3;outline:1px dashed var(--divider-color)}
  .item.ghost{position:fixed;z-index:1000;pointer-events:none;background:var(--card-background-color);border-radius:8px;box-shadow:0 10px 25px -5px rgba(0,0,0,.5);display:flex;align-items:center;gap:8px;padding:4px}
  .play-target{display:flex;align-items:center;gap:8px;flex:1;min-width:0;cursor:pointer;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
  .item img{width:46px;height:34px;object-fit:cover;border-radius:5px;background:#000;flex:none;-webkit-user-drag:none;user-drag:none}
  .item .t{flex:1;min-width:0}
  .item .t b{display:block;font-weight:500;white-space:nowrap;overflow:hidden}
  .item .t span{display:block;font-size:.8em;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .item button.more-btn{flex:none;padding:4px;opacity:.75}
  .item button.more-btn:hover{opacity:1}
  .menu-ov{position:absolute;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:30;border-radius:var(--ha-card-border-radius,12px);padding:16px}
  .menu-ov[hidden]{display:none}
  .menu-box{width:100%;max-width:300px;background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.45);overflow:hidden}
  .menu-hd{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid var(--divider-color);font-weight:600;font-size:.92em}
  .menu-hd span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .menu-hd button{padding:4px}
  .menu-bd{display:flex;flex-direction:column;padding:6px}
  .menu-opt{display:flex;align-items:center;gap:10px;width:100%;padding:10px 12px;border-radius:8px;font:inherit;font-size:.92em;text-align:left;color:var(--primary-text-color)}
  .menu-opt:hover{background:var(--divider-color)}
  .menu-opt.danger{color:var(--error-color)}
  .menu-opt ha-icon{--mdc-icon-size:20px;opacity:.85}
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
  <div class="hero" id="hero">
    <img id="art" alt="">
    <div class="meta"><div class="title" id="title"><span class="mq" id="title-text">No track playing</span></div><div class="sub-row"><span class="badge" id="badge">IDLE</span><div class="sub" id="sub"></div></div></div>
    <div class="vol" id="vol-bar" hidden>
      <button id="mute" title="Mute / Unmute" aria-label="Mute or unmute"><ha-icon id="mute-i" icon="mdi:volume-high"></ha-icon></button>
      <button id="vol-dn" class="vstep" title="Volume down" aria-label="Volume down"><ha-icon icon="mdi:minus"></ha-icon></button>
      <input type="range" id="vol" min="0" max="100" step="1">
      <button id="vol-up" class="vstep" title="Volume up" aria-label="Volume up"><ha-icon icon="mdi:plus"></ha-icon></button>
    </div>
    <button class="vol-tog" id="vol-tog" title="Show/hide volume" aria-label="Show or hide volume"><ha-icon id="volt-i" icon="mdi:volume-high"></ha-icon><span id="volt-pct">0%</span></button>
  </div>
  <div class="bar"><input type="range" id="seek" min="0" max="100" step="1" value="0"><div class="times"><span id="cur">0:00</span><span id="dur">0:00</span></div></div>
  <div class="row">
    <button id="shuffle" title="Shuffle"><ha-icon icon="mdi:shuffle"></ha-icon></button>
    <button id="prev" title="Previous"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
    <button id="pp" title="Play/Pause"><ha-icon id="ppi" icon="mdi:play-circle" style="--mdc-icon-size:32px"></ha-icon></button>
    <button id="next" title="Next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
    <button id="repeat" title="Repeat"><ha-icon id="repi" icon="mdi:repeat"></ha-icon></button>
    <button id="stop" title="Stop"><ha-icon icon="mdi:stop"></ha-icon></button>
    <button id="auto" title="Auto-play next"><ha-icon icon="mdi:skip-next-circle-outline"></ha-icon></button>
  </div>
  <div class="search-wrap">
    <div class="search"><input id="q" placeholder="Search or paste a YouTube link..." autocomplete="off"><button class="search-btn" id="go" title="Search" aria-label="Search"><ha-icon icon="mdi:magnify"></ha-icon></button></div>
    <div class="sugs" id="sugs" hidden></div>
  </div>
  <div class="tabs"><div class="tab active" data-tab="queue">Queue</div><div class="tab" data-tab="playlist">Playlist</div></div>
  <div class="pane" id="pane"></div>
  <div class="menu-ov" id="menu-ov" hidden>
    <div class="menu-box" role="dialog" aria-modal="true">
      <div class="menu-hd"><span id="menu-title"></span><button id="menu-close" title="Close"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="menu-bd" id="menu-bd"></div>
    </div>
  </div>
</ha-card>`;
    const $ = (id) => this.shadowRoot.getElementById(id);
    $('menu-ov').onclick = (e) => { if (e.target === $('menu-ov')) this._closeMenu(); };
    $('menu-close').onclick = () => this._closeMenu();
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
    const setVolBarOpen = (open) => {
      clearTimeout(this._volHideTimer);
      $('vol-bar').hidden = !open;
      $('hero').classList.toggle('vol-open', open);
      $('vol-tog').classList.toggle('on', open);
      $('vol-tog').setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) this._volHideTimer = setTimeout(() => setVolBarOpen(false), 4000);
    };
    const bumpVolHide = () => {
      clearTimeout(this._volHideTimer);
      if (!$('vol-bar').hidden) this._volHideTimer = setTimeout(() => setVolBarOpen(false), 4000);
    };
    setVolBarOpen(!!(this._config && this._config.show_volume));
    $('vol-tog').onclick = () => setVolBarOpen($('vol-bar').hidden);
    const setVol = (v) => {
      const n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
      this._reflectVol(n);
      this._act('owntone_volume', { volume: n });
      bumpVolHide();
    };
    $('vol').oninput = (e) => { this._volDrag = true; clearTimeout(this._volHideTimer); this._reflectVol(e.target.value); };
    $('vol').onchange = (e) => { this._volDrag = false; setVol(e.target.value); };
    $('vol').onpointercancel = () => { this._volDrag = false; bumpVolHide(); };
    $('mute').onclick = () => {
      const cur = Number($('vol').value) || 0;
      setVol(cur > 0 ? 0 : (this._lastVol || 50));
    };
    $('vol-dn').onclick = () => setVol((Number($('vol').value) || 0) - 5);
    $('vol-up').onclick = () => setVol((Number($('vol').value) || 0) + 5);
    $('seek').oninput = () => { this._seeking = true; };
    $('seek').onchange = (e) => { this._seeking = false; this._act('seek', { seconds: e.target.value }); };

    // Search bar (always visible above tabs, matching web dashboard)
    const q = $('q');
    const sugsEl = $('sugs');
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
    $('go').onclick = go;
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
    const titleText = cur ? cur.title : 'No track playing';
    if (titleText !== this._lastTitle) {
      this._lastTitle = titleText;
      $('title-text').textContent = titleText;
      this._measureMarquee($('title'), $('title-text'));
    }
    $('sub').textContent = cur ? cur.channel : '';
    $('art').src = cur && cur.thumbnail ? cur.thumbnail : '';
    $('art').style.visibility = cur && cur.thumbnail ? 'visible' : 'hidden';
    const label = s.state === 'play' ? 'PLAYING' : s.state === 'pause' ? 'PAUSED' : 'IDLE';
    $('badge').textContent = label;
    $('ppi').setAttribute('icon', s.state === 'play' ? 'mdi:pause-circle' : 'mdi:play-circle');
    $('shuffle').classList.toggle('on', !!s.shuffle);
    $('auto').classList.toggle('on', !!s.auto_advance);
    $('repeat').classList.toggle('on', s.repeat !== 'off');
    $('repi').setAttribute('icon', s.repeat === 'one' ? 'mdi:repeat-once' : 'mdi:repeat');
    if (!this._volDrag) this._reflectVol(s.volume);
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
    if (!this._seeking) {
      $('seek').value = pos;
      $('seek').style.setProperty('--pct', (len ? (pos / len) * 100 : 0) + '%');
    }
    $('cur').textContent = fmt(pos);
  }
  _reflectVol(v) {
    const $ = (id) => this.shadowRoot.getElementById(id);
    const n = Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
    if (n > 0) this._lastVol = n;
    const el = $('vol');
    if (el) {
      el.value = n;
      el.style.setProperty('--pct', n + '%');
    }
    const icon = n <= 0 ? 'mdi:volume-off' : n <= 33 ? 'mdi:volume-low' : n <= 66 ? 'mdi:volume-medium' : 'mdi:volume-high';
    const ic = $('mute-i');
    if (ic) ic.setAttribute('icon', icon);
    const tpct = $('volt-pct');
    if (tpct) tpct.textContent = n + '%';
    const tic = $('volt-i');
    if (tic) tic.setAttribute('icon', icon);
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

  // ---- marquee & 3-dot menu ----------------------------------------------
  _measureMarquee(container, textEl) {
    if (!container || !textEl) return;
    textEl.classList.remove('marquee');
    container.style.removeProperty('--marquee-distance');
    requestAnimationFrame(() => {
      const overflow = textEl.scrollWidth - container.clientWidth;
      if (overflow > 4) {
        container.style.setProperty('--marquee-distance', `-${overflow}px`);
        textEl.classList.add('marquee');
      }
    });
  }
  _applyMarquees(root) {
    if (!root) return;
    requestAnimationFrame(() => {
      root.querySelectorAll('.item .t b').forEach((container) => {
        const textEl = container.querySelector('.mq');
        if (textEl) this._measureMarquee(container, textEl);
      });
    });
  }
  _closeMenu() {
    const ov = this.shadowRoot.getElementById('menu-ov');
    if (ov) ov.hidden = true;
  }
  _openMenu(item, actions) {
    const $ = (id) => this.shadowRoot.getElementById(id);
    $('menu-title').textContent = item.title || '';
    const bd = $('menu-bd');
    bd.innerHTML = '';
    actions.forEach(([key, label, icon, danger]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'menu-opt' + (danger ? ' danger' : '');
      btn.innerHTML = `<ha-icon icon="${icon}"></ha-icon><span>${esc(label)}</span>`;
      btn.onclick = () => {
        this._closeMenu();
        key();
      };
      bd.appendChild(btn);
    });
    $('menu-ov').hidden = false;
  }

  // ---- tabs ----------------------------------------------------------------
  _renderTabs() {
    this.shadowRoot.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === this._tab));
    if (this._tab === 'queue') this._renderQueue();
    else this._loadPlaylists();
  }
  _rowHtml(it, i, opts) {
    return `<div class="item ${opts.cur ? 'cur' : ''}" data-i="${i}">
      <div class="play-target">
        <img src="${esc(it.thumbnail)}" loading="lazy" alt="">
        <div class="t"><b><span class="mq">${esc(it.title)}</span></b><span>${esc(it.channel)}${it.duration_string ? ' · ' + esc(it.duration_string) : ''}</span></div>
      </div>
      <button class="more-btn" data-a="more" title="Track options" aria-label="Track options"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>
    </div>`;
  }
  _wireList(list, items, onPlay, onMore, onReorder) {
    const LONG_PRESS_MS = 350, CANCEL_PX = 8;
    list.querySelectorAll('.item').forEach((row) => {
      const idx = Number(row.dataset.i);
      const more = row.querySelector('[data-a="more"]');
      if (more) more.onclick = (ev) => { ev.stopPropagation(); onMore(idx); };
      const target = row.querySelector('.play-target');
      if (!target) return;
      target.addEventListener('pointerdown', (ev) => {
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        const sx = ev.clientX, sy = ev.clientY;
        let fired = false;
        const timer = setTimeout(() => {
          fired = true;
          cleanup();
          this._beginDrag(row, list, items, sy, onReorder);
        }, LONG_PRESS_MS);
        const cleanup = () => {
          clearTimeout(timer);
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          target.removeEventListener('pointercancel', onCancel);
        };
        const onMove = (me) => {
          if (Math.abs(me.clientX - sx) > CANCEL_PX || Math.abs(me.clientY - sy) > CANCEL_PX) cleanup();
        };
        const onUp = () => { const wasLong = fired; cleanup(); if (!wasLong) onPlay(idx); };
        const onCancel = () => cleanup();
        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
        target.addEventListener('pointercancel', onCancel);
      });
    });
  }
  _beginDrag(row, list, items, clientY, onReorder) {
    if (this._dragCleanup) this._dragCleanup();
    const rect = row.getBoundingClientRect();
    const ghost = row.cloneNode(true);
    ghost.className = 'item ghost' + (row.classList.contains('cur') ? ' cur' : '');
    ghost.style.width = `${rect.width}px`;
    ghost.style.top = `${rect.top}px`;
    ghost.style.left = `${rect.left}px`;
    this.shadowRoot.appendChild(ghost);
    row.classList.add('dragging');
    this._dragActive = true;

    const grabOffsetY = clientY - rect.top;
    let lastClientY = clientY;
    let raf = null;
    const pane = this.shadowRoot.getElementById('pane');
    const EDGE = 48, SPEED = 12;

    const autoScroll = () => {
      if (!this._dragActive) { raf = null; return; }
      if (pane) {
        const pr = pane.getBoundingClientRect();
        if (lastClientY < pr.top + EDGE) pane.scrollTop -= SPEED;
        else if (lastClientY > pr.bottom - EDGE) pane.scrollTop += SPEED;
      }
      raf = requestAnimationFrame(autoScroll);
    };
    raf = requestAnimationFrame(autoScroll);

    const onMove = (ev) => {
      lastClientY = ev.clientY;
      ghost.style.top = `${ev.clientY - grabOffsetY}px`;
      const others = [...list.children].filter((r) => r !== row);
      let target = null;
      for (const r of others) {
        const rr = r.getBoundingClientRect();
        if (ev.clientY < rr.top + rr.height / 2) { target = r; break; }
      }
      if (target) {
        if (target !== row.nextElementSibling) list.insertBefore(row, target);
      } else if (row !== list.lastElementChild) {
        list.appendChild(row);
      }
    };
    const cleanup = () => {
      this._dragActive = false;
      this._dragCleanup = null;
      ghost.remove();
      row.classList.remove('dragging');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onEnd);
      document.removeEventListener('pointercancel', onEnd);
      if (raf) { cancelAnimationFrame(raf); raf = null; }
    };
    const onEnd = () => {
      const newOrder = [...list.children].map((r) => items[Number(r.dataset.i)]).filter(Boolean);
      cleanup();
      onReorder(newOrder);
    };
    this._dragCleanup = cleanup;
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onEnd);
    document.addEventListener('pointercancel', onEnd);
  }

  // ---- Queue tab (synced with web dashboard's last_search / active queue) ----
  _activeQueueItems() {
    if (this._results && this._results.length) return this._results;
    return (this._st && this._st.queue) || [];
  }
  _renderQueue() {
    const pane = this.shadowRoot.getElementById('pane');
    if (this._tab !== 'queue' || !pane) return;
    if (this._loading) { pane.innerHTML = '<div class="empty">Loading…</div>'; return; }
    const items = this._activeQueueItems();
    if (!items.length) { pane.innerHTML = '<div class="empty">No search results yet.</div>'; return; }
    const curVid = vidId(this._st && this._st.current && this._st.current.webpage_url);
    pane.innerHTML = `<div id="list">${items.map((it, i) => this._rowHtml(it, i, {
      cur: curVid && vidId(it.webpage_url) === curVid,
    })).join('')}</div>`;
    const list = pane.querySelector('#list');
    this._wireList(
      list,
      items,
      (i) => this._playQueue(items, i),
      (i) => {
        const it = items[i];
        this._openMenu(it, [
          [() => this._act('queue_play_next', { item: JSON.stringify(itemOf(it)) }, () => this._toast('Will play next')), 'Play next', 'mdi:playlist-play', false],
          [() => this._saveToPlaylist([it]), 'Add to playlist', 'mdi:playlist-plus', false],
        ]);
      },
      (newOrder) => {
        this._results = newOrder;
        const payload = newOrder.map(itemOf);
        this._lastSearchSig = JSON.stringify(payload.map((x) => x.webpage_url));
        this._ws('cache_search', { results: JSON.stringify(payload) }).catch(() => {});
        const st = this._st;
        if (st && st.current_index >= 0 && Array.isArray(st.queue) && st.queue.length === payload.length) {
          const curUrl = st.queue[st.current_index] && st.queue[st.current_index].webpage_url;
          const newIndex = payload.findIndex((x) => x.webpage_url === curUrl);
          if (newIndex >= 0) {
            this._ws('queue_reorder', { items: JSON.stringify(payload), current_index: newIndex }).catch(() => {});
          }
        }
        this._renderQueue();
      },
    );
    this._applyMarquees(list);
  }

  async _loadLastSearch() {
    if (this._loading || this._dragActive) return;
    try {
      const r = await this._ws('last_search');
      if (!Array.isArray(r)) return;
      const sig = JSON.stringify(r.map((x) => x && x.webpage_url));
      if (sig === this._lastSearchSig) return;
      this._lastSearchSig = sig;
      this._results = r;
      if (this._tab === 'queue' && !this._dragActive) this._renderQueue();
    } catch (_) {}
  }
  _syncCurHighlight() {
    if (this._dragActive) return;
    const curVid = vidId(this._st && this._st.current && this._st.current.webpage_url);
    if (curVid === this._lastCurVid) return;
    this._lastCurVid = curVid;
    if (this._tab === 'queue') this._renderQueue();
  }

  async _doSearch(q) {
    if (!q) return;
    this._tab = 'queue';
    this._openPlaylist = null;
    this._loading = true;
    this._renderTabs();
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
    if (this._tab === 'queue') this._renderQueue();
  }

  async _saveToPlaylist(items) {
    if (!items.length) return;
    await this._loadPlaylists(true);
    const names = this._playlists.map((p) => p.name);
    const name = prompt('Add to which playlist? Existing: ' + (names.join(', ') || '(none)') + '\nType a name (new names are created):', names[0] || '');
    if (!name) return;
    this._act('playlist_add_items', { name, items: JSON.stringify(items.map(itemOf)) }, () => this._toast('Saved to "' + name + '"'));
  }

  // ---- Playlist tab --------------------------------------------------------
  async _loadPlaylists(silent) {
    try {
      const r = await this._ws('playlists_list');
      this._playlists = Array.isArray(r) ? r : [];
    } catch (e) { this._toast(e.message); }
    if (!silent && this._tab === 'playlist') this._renderPlaylists();
  }
  _renderPlaylists() {
    const pane = this.shadowRoot.getElementById('pane');
    if (this._openPlaylist !== null) {
      const pl = this._playlists.find((p) => p.name === this._openPlaylist);
      if (!pl) { this._openPlaylist = null; return this._renderPlaylists(); }
      const items = pl.items || [];
      const curVid = vidId(this._st && this._st.current && this._st.current.webpage_url);
      pane.innerHTML = `<div class="head"><button id="back"><ha-icon icon="mdi:arrow-left"></ha-icon></button><b>${esc(pl.name)}</b>
        <button class="pill" id="pall">Play all</button><button id="ren" title="Rename"><ha-icon icon="mdi:pencil"></ha-icon></button><button id="del" title="Delete playlist"><ha-icon icon="mdi:delete"></ha-icon></button></div>
        <div id="list">${items.length ? items.map((it, i) => this._rowHtml(it, i, { cur: curVid && vidId(it.webpage_url) === curVid })).join('') : '<div class="empty">Empty playlist</div>'}</div>`;
      pane.querySelector('#back').onclick = () => { this._openPlaylist = null; this._renderPlaylists(); };
      pane.querySelector('#pall').onclick = () => items.length && this._playQueue(items, 0);
      pane.querySelector('#ren').onclick = () => {
        const nn = prompt('New name', pl.name);
        if (nn && nn !== pl.name) this._act('playlist_rename', { old_name: pl.name, new_name: nn }, async () => { this._openPlaylist = nn; await this._loadPlaylists(); });
      };
      pane.querySelector('#del').onclick = () => {
        if (confirm('Delete playlist "' + pl.name + '"?')) this._act('playlist_delete', { name: pl.name }, async () => { this._openPlaylist = null; await this._loadPlaylists(); });
      };
      const list = pane.querySelector('#list');
      this._wireList(
        list,
        items,
        (i) => this._playQueue(items, i),
        (i) => {
          const it = items[i];
          this._openMenu(it, [
            [() => this._act('queue_play_next', { item: JSON.stringify(itemOf(it)) }, () => this._toast('Will play next')), 'Play next', 'mdi:playlist-play', false],
            [() => this._act('playlist_remove_item', { name: pl.name, webpage_url: it.webpage_url }, () => this._loadPlaylists()), 'Remove from playlist', 'mdi:delete', true],
          ]);
        },
        (newOrder) => {
          pl.items = newOrder;
          this._act('playlist_set_items', { name: pl.name, items: JSON.stringify(newOrder.map(itemOf)) }, () => this._loadPlaylists());
          this._renderPlaylists();
        },
      );
      this._applyMarquees(list);
      return;
    }
    pane.innerHTML = `<div class="head"><b>Playlists</b></div>
      ${this._playlists.length ? this._playlists.map((p, i) => `<div class="plrow" data-i="${i}"><ha-icon icon="mdi:playlist-music"></ha-icon><span class="n">${esc(p.name)}</span><span style="opacity:.6">${(p.items || []).length}</span></div>`).join('') : '<div class="empty">No playlists yet — save songs from Queue to create one</div>'}`;
    pane.querySelectorAll('.plrow').forEach((r) => {
      r.onclick = () => { this._openPlaylist = this._playlists[Number(r.dataset.i)].name; this._renderPlaylists(); };
    });
  }
}
customElements.define('ytb-owntone-card', YtbOwntoneCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'ytb-owntone-card', name: 'YouTube OwnTone', description: 'Search, queue, playlists and playback for the YouTube → OwnTone dashboard' });
