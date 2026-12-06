'use strict';
/* Rhine 横屏重排（结构参考 Rhine Music Database，元素样式沿用 bluem）。
   只在宽屏横向时生效：body 加 .rh-wide，并把进度条、播放按钮、歌词挪进新布局；
   回到竖屏时全部放回原位，保持 bluem 原版手机布局。
   不改 app.js：通过包装全局函数 renderCurrent / transition / rows / favorite / renderLibrary / onPlayback 同步。 */
(() => {
  const mq = matchMedia('(min-width:900px) and (min-aspect-ratio:6/5)');
  const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const use = (n) => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const setText = (id, v) => { const e = $(id); if (e && e.textContent !== v) e.textContent = v; };
  const app = $('app'), player = $('player');
  const modeNames = { all: '列表循环', one: '单曲循环', shuffle: '随机播放', sequence: '顺序播放' };
  const heads = {
    home: ['发现', 'DISCOVER · ENDLESS MUSIC'],
    player: ['正在播放', 'NOW PLAYING · TRACK DOSSIER'],
    profile: ['我的', 'MY BLUEM · PROFILE'],
    library: ['音乐库', 'LIBRARY · TRACK LIST']
  };

  /* ---------- 新增的外框和面板 ---------- */
  app.append(make(`
    <header id="rh-head" class="rh-only">
      <div class="rh-title"><img class="rh-logo" src="art/p3r-logo.png" alt="Persona 3 Reload"><h1 id="rh-h1">发现</h1><small id="rh-sub">DISCOVER</small>
        <button id="rh-back" class="rh-slab rh-small" type="button">← 返回</button></div>
      <nav class="rh-nav" aria-label="主导航">
        <button type="button" data-rh-nav="home">发现</button>
        <button type="button" data-rh-nav="search">检索</button>
        <button type="button" data-rh-nav="profile">我的</button>
        <button type="button" data-rh-nav="settings">设置</button>
      </nav>
    </header>`));
  app.append(make(`
    <footer id="rh-bar" class="rh-only">
      <button id="rh-now" type="button" aria-label="打开正在播放"><img id="rh-bar-cover" src="art/reload.jpg" alt="">
        <span><strong id="rh-bar-title">选择一首音乐</strong><small id="rh-bar-artist">BLUEM AUDIO PLAYER</small></span></button>
      <div id="rh-bar-transport"></div>
      <div id="rh-bar-time"></div>
      <button id="rh-bar-fav" type="button" data-rh="fav" aria-label="收藏歌曲">${use('heart')}</button>
    </footer>`));

  player.append(make(`
    <div id="rh-ipod-wrap" class="rh-only">
      <div id="rh-ipod" role="group" aria-label="MP3 播放器">
        <button id="rh-screen" type="button" data-rh="lyrics" aria-label="切换大字号歌词">
          <span class="rh-status"><b>BLUEM</b><span id="rh-state">‖</span><i class="rh-batt"></i></span>
          <span class="rh-now">
            <span class="rh-cd"><img id="rh-cd-cover" src="art/reload.jpg" alt=""><i></i></span>
            <span class="rh-meta"><strong id="rh-s-title">—</strong><span id="rh-s-artist"></span><span id="rh-s-album"></span><em id="rh-s-source"></em></span>
          </span>
          <span class="rh-s-bar"><i id="rh-s-fill"></i></span>
          <span class="rh-s-time"><span id="rh-s-el">00:00</span><span id="rh-s-pos">1 / 1</span><span id="rh-s-du">-00:00</span></span>
        </button>
        <div class="rh-wheel">
          <button type="button" class="rh-w-menu" data-rh="menu" aria-label="返回">MENU</button>
          <button type="button" class="rh-w-prev" data-rh="prev" aria-label="上一首">${use('prev')}</button>
          <button type="button" class="rh-w-next" data-rh="next" aria-label="下一首">${use('next')}</button>
          <button type="button" class="rh-w-play" data-rh="play" aria-label="播放或暂停">${use('play')}${use('pause')}</button>
          <button type="button" class="rh-w-center" data-rh="lyrics" aria-label="切换歌词"></button>
        </div>
      </div>
    </div>`));
  player.append(make(`
    <section id="rh-dossier" class="rh-only" data-tab="info" aria-label="曲目档案">
      <small class="rh-kicker">TRACK DOSSIER / 曲目档案 · No.<span id="rh-d-no">01</span></small>
      <h2 id="rh-d-title">—</h2>
      <p id="rh-d-artist"></p>
      <div class="rh-actions">
        <button type="button" class="rh-slab" id="rh-d-fav" data-rh="fav">${use('heart')}<span>收藏</span></button>
        <button type="button" class="rh-slab" data-rh="lyrics">${use('lyrics')}<span>歌词</span></button>
        <button type="button" class="rh-slab" data-rh="playlist">${use('plus')}<span>加入歌单</span></button>
        <button type="button" class="rh-slab" data-rh="queue">${use('list')}<span>播放队列</span></button>
        <button type="button" class="rh-slab" data-rh="more">${use('more')}<span>更多选项</span></button>
        <a class="rh-slab" id="rh-d-store" target="_blank" rel="noopener">${use('note')}<span>Apple Music ↗</span></a>
      </div>
      <div class="rh-tabs" role="tablist">
        <button type="button" data-tab="info" class="on">档案</button>
        <button type="button" data-tab="lyrics">歌词</button>
        <button type="button" data-tab="queue">队列</button>
      </div>
      <div class="rh-pane" data-pane="info"><dl id="rh-fields"></dl></div>
      <div class="rh-pane" data-pane="lyrics" id="rh-lyric-slot"></div>
      <div class="rh-pane rh-table" data-pane="queue" id="rh-queue"></div>
    </section>`));

  $('profile').append(make(`
    <section id="rh-profile-panel" class="rh-only" aria-label="曲目表">
      <div class="rh-tabs">
        <button type="button" data-ptab="history" class="on">最近播放</button>
        <button type="button" data-ptab="favorites">我的收藏</button>
        <button type="button" data-ptab="all">全部曲目</button>
      </div>
      <div class="rh-table-head"><span>#</span><span>曲名 / 歌手</span><span>专辑</span><span>时长</span></div>
      <div id="rh-profile-list" class="rh-table"></div>
    </section>`));
  const profileSide = make(`<div id="rh-profile-side" class="rh-only"></div>`);
  $('profile').prepend(profileSide);
  const profileOriginals = [...$('profile').children].filter(n => !n.classList.contains('rh-only'));
  $('library').append(make(`
    <aside id="rh-lib-side" class="rh-only"><img id="rh-lib-cover" src="art/reload.jpg" alt="">
      <b id="rh-lib-count">0</b><small>TRACKS · 首曲目</small></aside>`));

  /* ---------- 检索页（横屏）：专辑浏览 + 全部曲目 ---------- */
  $('home').append(make(`<section id="rh-search-panel" class="rh-only" aria-label="检索浏览">
    <div class="rh-sp-col"><h3 class="rh-sp-h">按专辑浏览<small>ALBUMS</small></h3><div id="rh-sp-albums"></div></div>
    <div class="rh-sp-col"><h3 class="rh-sp-h">全部曲目<small>ALL TRACKS</small></h3>
      <div class="rh-table-head"><span>#</span><span>曲名 / 歌手</span><span>专辑</span><span>时长</span></div>
      <div id="rh-sp-list" class="rh-table"></div></div>
  </section>`));
  let spKey = '';
  function renderSearchPanel() {
    // 用听歌记录填充（栈式：最近听的排最前）；重启后用落盘的记录，仍然没有才用内置曲库兜底
    const hist = typeof recentTracks === 'function' ? recentTracks() : (playback.history || []).map(findTrack).filter(Boolean);
    const all = hist.length ? hist.filter((t, i, arr) => arr.findIndex(x => x.id === t.id) === i) : allTracks();
    const key = all.map(t => t.id).join(',') + '|' + (current ? current.id : '') + '|' + prefs.favorites.join(',');
    if (key === spKey) return; spKey = key;
    const albums = [], seen = new Set();
    all.forEach(t => {
      const a = t.album || '未知专辑';
      if (seen.has(a)) return; seen.add(a);
      albums.push({ name: a, cover: t.cover, n: all.filter(x => (x.album || '未知专辑') === a).length });
    });
    $('rh-sp-albums').innerHTML = albums.map((a, i) => `<button type="button" class="rh-album-card" style="--n:${i}" data-rh-query="${esc(a.name)}"><img src="${esc(a.cover)}" alt=""><span><strong>${esc(a.name)}</strong><small>${a.n} 首曲目</small></span></button>`).join('');
    $('rh-sp-list').innerHTML = rows(all, true, 'search');
  }

  $('splash').append(make('<img id="splash-logo" src="art/p3r-logo.png" alt="Persona 3 Reload">'));

  /* ---------- 挪动原有元素（可还原） ---------- */
  const homes = [];
  function park(node, target) { if (!node || node.parentNode === target) return; homes.push({ node, parent: node.parentNode, next: node.nextSibling }); target.appendChild(node); }
  function unparkAll() {
    while (homes.length) {
      const h = homes.pop();
      h.parent.insertBefore(h.node, h.next && h.next.parentNode === h.parent ? h.next : null);
    }
  }
  function apply(wide) {
    document.body.classList.toggle('rh-wide', wide);
    if (wide) {
      park(player.querySelector('.transport'), $('rh-bar-transport'));
      park(player.querySelector('.timeline'), $('rh-bar-time'));
      park($('lyrics'), $('rh-lyric-slot'));
      profileOriginals.forEach(n => park(n, profileSide));
    } else {
      unparkAll();
      if (player.classList.contains('lyric-view')) { player.classList.remove('lyric-view'); drawLyrics(); }
      setTab('info');
    }
    sync(true);
  }

  /* ---------- Rhine 式滚动文字：变化的字符像转轮一样滚到新值，0.46 秒 ---------- */
  const reducedNow = () => Boolean(prefs.reduced || (window.motion && typeof motion.reduced === 'function' && motion.reduced()));
  function roll(id, v) {
    const el = $(id); if (!el) return;
    v = String(v == null ? '' : v);
    const old = el.dataset.v != null ? el.dataset.v : el.textContent;
    if (old === v) return;
    el.dataset.v = v;
    clearTimeout(el._rollT);
    if (reducedNow() || !old || old === '—' || !document.body.classList.contains('rh-wide')) { el.textContent = v; return; }
    /* 曲名：整行切换（旧行上滑淡出、新行下方滑入），不拆字符，避免 P3R 字体字距和基线错位 */
    if (id === 'rh-s-title' || id === 'rh-d-title') {
      el.classList.remove('rh-swapping');
      el.innerHTML = '<span class="rh-line rh-line-old">' + esc(old) + '</span><span class="rh-line rh-line-new">' + esc(v) + '</span>';
      void el.offsetWidth; el.classList.add('rh-swapping');
      el._rollT = setTimeout(() => { el.classList.remove('rh-swapping'); el.textContent = v; }, 500);
      return;
    }
    const a = Array.from(old), b = Array.from(v), n = Math.max(a.length, b.length);
    let html = '';
    for (let k = 0; k < n; k++) {
      const o = a[k] || '', c = b[k] || '';
      html += o === c ? esc(c) : '<span class="rh-reel" style="--d:' + (Math.min(k, 12) * 18) + 'ms"><span><i>' + esc(o) + '</i><i>' + esc(c) + '</i></span></span>';
    }
    el.innerHTML = html;
    el._rollT = setTimeout(() => { el.textContent = v; }, 520 + Math.min(n, 12) * 18);
  }

  /* ---------- 同步内容 ---------- */
  let lastKey = '';
  function sourceOf(t) { const s = window.BluemSourceOf && window.BluemSourceOf(t); if (s) return s; return t.local ? '本地完整音源' : t.preview ? 'Apple Music 试听 · 30 秒' : 'Apple Music 完整播放'; }
  function sync(force) {
    updateHead();
    const t = current; if (!t) return;
    const pos = playback.position || 0, dur = playback.duration || t.duration || 0;
    roll('rh-s-el', format(pos));
    roll('rh-s-du', '-' + format(Math.max(0, dur - pos)));
    $('rh-s-fill').style.width = (dur ? Math.min(100, 100 * pos / dur) : 0) + '%';
    setText('rh-state', playback.playing ? '▶' : '‖');
    const q = playback.queue || [], all = allTracks();
    const qi = q.findIndex(x => x.id === t.id);
    const no = (qi >= 0 ? qi : all.findIndex(x => x.id === t.id)) + 1;
    const total = q.length || all.length;
    const fav = prefs.favorites.includes(t.id);
    const key = [t.id, playback.mode, fav, q.length, qi, Math.round(dur / 1000)].join('|');
    if (key === lastKey && !force) return;
    lastKey = key;
    ['rh-bar-cover', 'rh-cd-cover'].forEach(id => { if ($(id).getAttribute('src') !== t.cover) $(id).src = t.cover; });
    setText('rh-bar-title', t.title); setText('rh-bar-artist', t.artist);
    roll('rh-s-title', t.title); setText('rh-s-artist', t.artist); setText('rh-s-album', t.album || '');
    setText('rh-s-source', sourceOf(t)); roll('rh-s-pos', `${Math.max(no, 1)} / ${total}`);
    roll('rh-d-title', t.title); setText('rh-d-artist', t.artist); roll('rh-d-no', String(Math.max(no, 1)).padStart(2, '0'));
    [$('rh-d-fav'), $('rh-bar-fav')].forEach(b => b.classList.toggle('on', fav));
    $('rh-d-fav').querySelector('span').textContent = fav ? '已收藏' : '收藏';
    const store = $('rh-d-store');
    const so = window.BluemStoreOf && window.BluemStoreOf(t); const href = (so && so.href) || t.store; const sl = store.querySelector('span'); if (sl) sl.textContent = ((so && so.name) || 'Apple Music') + ' ↗'; if (href) { store.href = href; store.removeAttribute('aria-disabled'); } else { store.removeAttribute('href'); store.setAttribute('aria-disabled', 'true'); }
    const fields = [
      ['ALBUM · 专辑', t.album || '—'], ['ARTIST · 歌手', t.artist],
      ['LENGTH · 时长', format(dur)], ['SOURCE · 音源', sourceOf(t)],
      ['MODE · 播放模式', modeNames[playback.mode] || '列表循环'], ['QUEUE · 队列位置', `${Math.max(no, 1)} / ${total}`],
      ['FAVORITE · 收藏', fav ? '已收藏' : '未收藏'], ['ORIGIN · 来源', t.local ? '本地音乐库' : (((window.BluemStoreOf && window.BluemStoreOf(t)) || {}).name || 'Apple Music')]
    ];
    $('rh-fields').innerHTML = fields.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd title="${esc(v)}">${esc(v)}</dd></div>`).join('');
    document.body.dataset.mode = playback.mode || 'all';
    if ($('rh-dossier').dataset.tab === 'queue') renderQueue();
    if (scene === 'profile') renderProfile();
  }
  let qPage = 1; const QPAGE = 50;
  function renderQueue(page) {
    const q = playback.queue || [];
    if (page !== undefined) qPage = +page || 1;
    const tp = Math.max(1, Math.ceil(q.length / QPAGE));
    if (qPage > tp) qPage = tp; if (qPage < 1) qPage = 1;
    const view = q.slice((qPage - 1) * QPAGE, qPage * QPAGE);
    const pager = q.length ? `<div class="list-tools pager"><button data-qpage="${qPage - 1}"${qPage <= 1 ? ' disabled' : ''}><span>‹ 上一页</span></button><span>第 ${qPage} / ${tp} 页 · 共 ${q.length} 首</span><button data-qpage="${qPage + 1}"${qPage >= tp ? ' disabled' : ''}><span>下一页 ›</span></button></div>` : '';
    $('rh-queue').innerHTML = q.length ? rows(view, true, 'queue') + pager : empty('还没有播放队列', '回到发现页选一首喜欢的音乐。');
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#rh-queue .pager button[data-qpage]');
    if (!b || b.disabled) return;
    e.stopPropagation(); e.preventDefault();
    renderQueue(+b.dataset.qpage);
    $('rh-queue').scrollTop = 0;
  }, true);
  function setTab(name) {
    const d = $('rh-dossier'); d.dataset.tab = name;
    d.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    const want = name === 'lyrics';
    if (player.classList.contains('lyric-view') !== want) { player.classList.toggle('lyric-view', want); lyricIndex = -1; drawLyrics(); }
    if (name === 'queue') { const i = (playback.queue || []).findIndex(t => current && t.id === current.id); qPage = i >= 0 ? Math.floor(i / QPAGE) + 1 : 1; renderQueue(); }
  }

  let ptab = 'history';
  let pprofPage = 1;
  function renderProfile() {
    const all = ptab === 'history' ? (typeof recentTracks === 'function' ? recentTracks() : (playback.history || []).map(findTrack).filter(Boolean))
      : ptab === 'favorites' ? prefs.favorites.map(findTrack).filter(Boolean) : allTracks();
    // 收藏 tab 分页：每页 50 首，与音乐库收藏页一致
    const PAGE = 50;
    if (ptab === 'favorites') { const tp = Math.max(1, Math.ceil(all.length / PAGE)); if (pprofPage > tp) pprofPage = tp; }
    const list = ptab === 'favorites' ? all.slice((pprofPage - 1) * PAGE, pprofPage * PAGE) : all;
    const tp = Math.max(1, Math.ceil(all.length / PAGE));
    const pager = ptab === 'favorites' && all.length ? `<div class="list-tools pager"><button data-ppage="${pprofPage - 1}"${pprofPage <= 1 ? ' disabled' : ''}><span>‹ 上一页</span></button><span>第 ${pprofPage} / ${tp} 页 · 共 ${all.length} 首</span><button data-ppage="${pprofPage + 1}"${pprofPage >= tp ? ' disabled' : ''}><span>下一页 ›</span></button></div>` : '';
    $('rh-profile-list').innerHTML = list.length ? rows(list, true, 'profile') + pager
      : empty(ptab === 'history' ? '还没有播放记录' : '还没有收藏', ptab === 'history' ? '播放过的音乐会出现在这里。' : '点击歌曲旁的爱心，收藏喜欢的音乐。');
    if (ptab === 'favorites' && window.BluemSyncState && window.BluemSyncState.fav) $('rh-profile-list').innerHTML += '<div class="list-tools sync-status">正在同步账号收藏…</div>';
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#rh-profile-list .pager button');
    if (!b || b.disabled) return;
    e.stopPropagation(); e.preventDefault();
    pprofPage = +b.dataset.ppage || 1;
    renderProfile();
  }, true);
  function renderLibSide() {
    let n, cover = 'art/reload.jpg';
    if (libraryKind === 'playlists') { n = prefs.playlists.length; $('rh-lib-side').querySelector('small').textContent = 'PLAYLISTS · 个歌单'; }
    else { const tr = libraryTracks(); n = tr.length; if (tr[0]) cover = tr[0].cover; $('rh-lib-side').querySelector('small').textContent = 'TRACKS · 首曲目'; }
    $('rh-lib-count').textContent = String(n).padStart(2, '0');
    $('rh-lib-cover').src = cover;
  }
  function updateHead() {
    const searching = scene === 'home' && searchMode !== 'browse';
    const h = searching ? ['检索', 'SEARCH · FIND YOUR MUSIC'] : heads[scene]; if (!h) return;
    if (searching) renderSearchPanel();
    const h1 = searching ? h[0] : scene === 'library' ? ($('library-title').textContent || h[0]) : h[0];
    setText('rh-h1', h1); $('rh-h1').title = h1;
    setText('rh-sub', h[1]);
    $('rh-back').hidden = scene === 'home' && searchMode === 'browse';
    document.querySelectorAll('[data-rh-nav]').forEach(b => {
      const n = b.dataset.rhNav;
      b.classList.toggle('on', n === 'home' ? scene === 'home' && searchMode === 'browse'
        : n === 'search' ? scene === 'home' && searchMode !== 'browse'
        : n === 'profile' ? ['profile', 'library'].includes(scene) : false);
    });
  }

  /* ---------- 包装原有函数 ---------- */
  const baseRows = rows;
  rows = function (tracks, cover = true, context = 'list') {
    const t = document.createElement('template');
    t.innerHTML = baseRows(tracks, cover, context);
    t.content.querySelectorAll('.song-row').forEach((r, i) => {
      const tr = tracks[i]; if (!tr) return;
      r.insertAdjacentHTML('afterbegin', `<span class="rh-no">${String(i + 1).padStart(2, '0')}</span>`);
      r.querySelector('.heart')?.insertAdjacentHTML('beforebegin', `<span class="rh-album">${esc(tr.album || '')}</span><span class="rh-time">${format(tr.duration)}</span>`);
    });
    return t.innerHTML;
  };
  const baseRenderCurrent = renderCurrent;
  renderCurrent = function () { baseRenderCurrent(); sync(true); };
  /* ---------- 页面转场：深蓝 / 红色斜切块扫过（横竖屏通用） ---------- */
  const wipe = make(`<div id="rh-wipe" aria-hidden="true"><i class="rh-w-c"></i><i class="rh-w-b"></i><i class="rh-w-r"><b></b></i></div>`);
  app.append(wipe);
  const depth = { splash: 0, home: 1, profile: 2, library: 3, player: 4 };
  const wipeWords = { home: 'DISCOVER', player: 'NOW PLAYING', profile: 'MY BLUEM', library: 'LIBRARY' };
  let wipeTimer;
  function playWipe(from, to) {
    if (from === to || from === 'splash' || to === 'splash') return;
    if (prefs.reduced || (window.motion && typeof motion.reduced === 'function' && motion.reduced())) return;
    wipe.querySelector('b').textContent = wipeWords[to] || '';
    wipe.dataset.dir = (depth[to] ?? 0) < (depth[from] ?? 0) ? 'back' : 'fwd';
    wipe.classList.remove('run'); void wipe.offsetWidth; wipe.classList.add('run');
    clearTimeout(wipeTimer); wipeTimer = setTimeout(() => wipe.classList.remove('run'), 1250);
  }

  /* 页面切换：进入播放页用斜切色块；其余页面按 Rhine 的 0.46 秒平移 + 淡入淡出 */
  const slideTimers = {};
  function pageMotion(from, to) {
    if (from === 'splash' || to === 'splash' || reducedNow()) return;
    if (to === 'player') return;
    const dir = (depth[to] || 0) < (depth[from] || 0) ? 'back' : 'fwd';
    const els = [$(to), $(from)];
    els.forEach(el => { clearTimeout(slideTimers[el.id]); el.classList.remove('rh-in', 'rh-out'); el.dataset.rhDir = dir; });
    void els[0].offsetWidth;
    els[0].classList.add('rh-in'); els[1].classList.add('rh-out');
    els.forEach(el => { slideTimers[el.id] = setTimeout(() => { el.classList.remove('rh-in', 'rh-out'); delete el.dataset.rhDir; }, 480); });
  }

  /* NOW PLAYING v3：色块先扫入盖住旧页 → 盖满时换页 → 再扫出露出播放页 */
  let wipePending = false;
  function coverWipe(from, to, mid) {
    clearTimeout(wipeTimer);
    wipe.querySelector('b').textContent = wipeWords[to] || '';
    wipe.dataset.dir = (depth[to] || 0) < (depth[from] || 0) ? 'back' : 'fwd';
    wipe.classList.remove('run', 'rh-cover', 'rh-reveal'); void wipe.offsetWidth;
    wipe.classList.add('run', 'rh-cover');
    wipeTimer = setTimeout(() => {
      mid();
      wipe.classList.remove('rh-cover'); void wipe.offsetWidth; wipe.classList.add('rh-reveal');
      wipeTimer = setTimeout(() => wipe.classList.remove('run', 'rh-reveal'), 900);
    }, 400);
  }

  const baseTransition = transition;
  let fxSwap = false;
  transition = function (to) {
    const from = scene;
    if (from === to || to === 'splash' || reducedNow() || !window.rhFx) { finishTransition(from, to); return; }
    if (wipePending) return;
    wipePending = true;
    const dir = (depth[to] || 0) < (depth[from] || 0) ? 'back' : 'fwd';
    rhFx.run(to === 'player' ? 'circle' : 'slash', dir, wipeWords[to] || '', () => {
      wipePending = false; fxSwap = true;
      try { finishTransition(from, to); } finally { fxSwap = false; }
    });
  };
  function finishTransition(from, to) {
    baseTransition(to);
    if (scene === to && from !== to && !fxSwap) pageMotion(from, to);
    if (to === 'profile') renderProfile();
    if (to === 'library') renderLibSide();
    updateHead();
  };
  const baseFavorite = favorite;
  favorite = function (id) { baseFavorite(id); sync(true); if (scene === 'profile') renderProfile(); };
  const baseRenderLibrary = renderLibrary;
  renderLibrary = function () { baseRenderLibrary(); renderLibSide(); updateHead(); };
  const baseOnPlayback = window.onPlayback;
  window.onPlayback = function (state) { baseOnPlayback(state); sync(false); };
  /* 浮层：横屏时按 Rhine 的出现 0.3 秒、消失 0.2 秒 */
  const baseCloseSheet = closeSheet, baseSheet = sheet;
  let sheetCloseTimer = 0;
  closeSheet = function () {
    const bd = $('sheet-backdrop');
    if (bd.hidden || bd.classList.contains('rh-closing')) return;
    if (!document.body.classList.contains('rh-wide') || reducedNow()) { baseCloseSheet(); return; }
    bd.classList.add('rh-closing');
    sheetCloseTimer = setTimeout(() => { bd.classList.remove('rh-closing'); baseCloseSheet(); }, 200);
  };
  sheet = function (title, html) {
    clearTimeout(sheetCloseTimer); $('sheet-backdrop').classList.remove('rh-closing');
    baseSheet(title, html);
  };


  /* ---------- 交互 ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-rh],[data-rh-nav],[data-tab],[data-ptab],[data-rh-query],#rh-back,#rh-now');
    setTimeout(updateHead, 0);
    if (!b) return;
    if (b.id === 'rh-back') { window.goBack(); return; }
    if (b.id === 'rh-now') { showPlayer(); return; }
    if (b.dataset.rhQuery) { $('search').value = b.dataset.rhQuery; submitSearch(); $('search').blur(); return; }
    if (b.dataset.tab) { setTab(b.dataset.tab); return; }
    if (b.dataset.ptab) {
      ptab = b.dataset.ptab; pprofPage = 1;
      b.parentNode.querySelectorAll('[data-ptab]').forEach(x => x.classList.toggle('on', x === b));
      // 切到「我的收藏」tab 时同步账号收藏（先启动，渲染时才能显示同步状态）
      if (ptab === 'favorites' && window.BluemSyncFavorites) window.BluemSyncFavorites(() => { if (ptab === 'favorites') renderProfile(); });
      renderProfile(); return;
    }
    const nav = b.dataset.rhNav;
    if (nav === 'home') { if (scene === 'home' && searchMode !== 'browse') leaveSearch(); else transition('home'); return; }
    if (nav === 'search') { transition('home'); setTimeout(() => $('search').focus(), 60); return; }
    if (nav === 'profile') { transition('profile'); return; }
    if (nav === 'settings') { showSettings(); return; }
    switch (b.dataset.rh) {
      case 'menu': window.goBack(); break;
      case 'prev': command({ type: 'previous' }); break;
      case 'next': command({ type: 'next' }); break;
      case 'play': toggle(); break;
      case 'lyrics': setTab($('rh-dossier').dataset.tab === 'lyrics' ? 'info' : 'lyrics'); break;
      case 'fav': if (current) favorite(current.id); break;
      case 'playlist': if (current) choosePlaylist(current.id); break;
      case 'queue': showQueue(); break;
      case 'more': if (current) trackOptions(current.id); break;
    }
  });
  ['focus', 'blur', 'input'].forEach(ev => $('search').addEventListener(ev, () => setTimeout(updateHead, 320)));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') setTimeout(updateHead, 0); });

  apply(mq.matches);
  mq.addEventListener('change', e => apply(e.matches));
})();
