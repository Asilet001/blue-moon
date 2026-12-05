'use strict';
/* BLUEM 网页端：音乐平台搜索 / 播放 / 歌词 / 账号面板。
   依赖桌面版预加载暴露的 window.BluemDesktop；浏览器预览版里只显示"请在桌面版登录"。
   挂接方式与 musickit-bridge.js 相同：包装 app.js 的全局函数，不改原有逻辑。 */
(function () {
  const D = window.BluemDesktop;
  const SOURCES = [
    { id: 'local', name: '本地' },
    { id: 'netease', name: '网易云' },
    { id: 'qq', name: 'QQ 音乐' },
    { id: 'bodian', name: '波点' },
    { id: 'spotify', name: 'Spotify' }
  ];
  // 桌面版默认检索网易云；浏览器预览版没有平台接口，只能搜本地
  let sel = D ? 'netease' : 'local', results = [], searchSeq = 0, qrTimer = null, daily = [];
  const FALLBACK_COVER = 'art/reload.jpg';

  /* ---------- 曲目查找：平台搜索结果和每日推荐也能被 findTrack 找到 ---------- */
  const baseFind = findTrack;
  findTrack = function (id) { return baseFind(id) || results.find(t => t.id === id) || daily.find(t => t.id === id); };

  function toTrack(t) {
    return {
      ...t, uri: '', cover: t.cover || FALLBACK_COVER, albumName: t.album || '',
      album: [t.sourceName, t.album].filter(Boolean).join(' · '),
      duration: (t.duration || 0) * 1000, platform: true
    };
  }

  window.BluemPlatformTrack = toTrack;

  /* ---------- 检索页：平台切换 ---------- */
  function drawSwitcher() {
    if (!D) return;
    let bar = $('platform-switch');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'platform-switch';
      bar.setAttribute('role', 'tablist');
      $('search-heading').appendChild(bar);
      bar.addEventListener('click', e => {
        const b = e.target.closest('[data-source]'); if (!b) return;
        sel = b.dataset.source; results = []; drawSwitcher();
        if (searchMode === 'results') runSearch(); else renderHome();
      });
    }
    bar.innerHTML = SOURCES.map(s => `<button data-source="${s.id}" role="tab" aria-selected="${s.id === sel}" class="${s.id === sel ? 'on' : ''}">${s.name}</button>`).join('');
  }

  async function runSearch() {
    if (sel === 'local') { renderHome(); return; }
    const kw = $('search').value.trim(); if (!kw) { results = []; renderHome(); return; }
    const seq = ++searchSeq;
    $('song-list').innerHTML = `<div class="empty"><b>正在搜索 ${esc(SOURCES.find(s => s.id === sel).name)}…</b></div>`;
    const r = await D.search(sel, kw);
    if (seq !== searchSeq) return;
    if (r && r.error) { results = []; renderHome(); notify('搜索失败：' + r.error); return; }
    results = (r || []).map(toTrack);
    renderHome();
  }

  /* ---------- 发现页：登录网易云后换成每日推荐 ---------- */
  const cards = [...document.querySelectorAll('#recommendations .recommend')].map(b => ({
    b, img: b.querySelector('img'), span: b.querySelector(':scope>span'), msg: b.querySelector('.rec-message'),
    orig: { src: b.querySelector('img') && b.querySelector('img').getAttribute('src'), span: b.querySelector(':scope>span') && b.querySelector(':scope>span').textContent,
      msg: b.querySelector('.rec-message') && b.querySelector('.rec-message').innerHTML }
  }));
  const capEl = document.querySelector('#recommendations .rec-caption'), headEl = document.querySelector('#recommendations .section-heading b');
  const capOrig = capEl && capEl.innerHTML, headOrig = headEl && headEl.textContent;
  // 捕获阶段拦截推荐卡点击：有每日推荐时播推荐，否则交回 app.js 原逻辑
  cards.forEach((c, i) => c.b.addEventListener('click', e => {
    if (!daily[i]) return; e.stopImmediatePropagation(); e.preventDefault(); playTrack(daily[i], daily);
  }, true));
  function drawDiscover() {
    const on = daily.length > 0;
    cards.forEach((c, i) => {
      const t = on ? daily[i] : null;
      if (c.img) c.img.src = t ? t.cover : c.orig.src;
      if (c.span) c.span.textContent = t ? t.title : c.orig.span;
      if (c.msg) c.msg.innerHTML = t ? `网易云<br>每日推荐<br>${esc(t.artist)}<strong>${esc(t.title)} ▷</strong>` : c.orig.msg;
    });
    if (capEl) capEl.innerHTML = on ? `网易云 · 每日推荐 <small>根据你的口味生成，每天 6:00 更新</small>` : capOrig;
    if (headEl) headEl.textContent = on ? '今日为你推荐的歌曲' : headOrig;
  }
  async function loadDaily() {
    if (!D) return;
    const r = await D.recommend('netease');
    daily = Array.isArray(r) ? r.map(toTrack) : [];
    if (r && r.error) notify('网易云每日推荐加载失败：' + r.error);
    renderHome();
  }

  const baseRender = renderHome;
  renderHome = function () {
    baseRender();
    drawSwitcher();
    drawDiscover();
    if (D && daily.length && searchMode !== 'results') {
      const list = $('song-list'), scroll = list.scrollLeft;
      list.innerHTML = Array.from({ length: Math.ceil(daily.length / 4) }, (_, i) => `<div class="song-page">${rows(daily.slice(i * 4, i * 4 + 4), true, 'daily')}</div>`).join('');
      list.scrollLeft = scroll;
      return;
    }
    if (!D || sel === 'local' || searchMode !== 'results') return;
    const list = $('song-list');
    list.innerHTML = results.length ? rows(results, false, 'platform') : empty('没有找到这首歌', '换个关键词，或者切换到其他平台试试。');
    $('search-heading').firstElementChild.textContent = results.length ? `已在${SOURCES.find(s => s.id === sel).name}找到相关歌曲` : '没有找到相关歌曲';
  };

  const baseSubmit = submitSearch;
  submitSearch = function () { baseSubmit(); if (D && sel !== 'local') runSearch(); };
  // 检索不重置：告诉 app.js 上次的平台结果还在不在，不在就重新搜一次
  window.BluemSearchStale = () => !D || sel === 'local' ? false : !results.length;

  // 平台结果的点击播放：用这组搜索结果作为播放队列（捕获阶段，先于 app.js 的处理）
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-action="play"]'); if (!b) return;
    const row = b.closest('.song-row[data-context="platform"], .song-row[data-context="daily"]'); if (!row) return;
    e.stopPropagation();
    const q = row.dataset.context === 'daily' ? daily : results;
    const t = q.find(x => x.id === row.dataset.id); if (t) playTrack(t, q);
  }, true);

  /* ---------- 播放：平台歌曲开播前才取播放地址 ---------- */
  let skips = 0;
  const baseCommand = command;
  command = function (c) {
    if (!D || c.type !== 'queue') return baseCommand(c);
    const t = c.tracks[c.index];
    if (!t || !t.platform) { skips = 0; return baseCommand(c); }
    if (!current || current.id !== t.id) { current = t; renderCurrent(); }
    D.url(t.source, t.rid).then(r => {
      if (current && current.id !== t.id) return;            // 用户已经切到别的歌
      if (r && r.url) { skips = 0; t.uri = r.url; t.__trial = Boolean(r.trial); t.__down = r.downgraded || ''; if (r.trial) notify('当前为平台试听片段'); else if (r.downgraded) notify(`账号权限不足，已改用「${r.downgraded}」音质`); baseCommand(c); return; }
      if (r && r.external) {
        notify(`${t.sourceName} 不支持在第三方播放器内播放，已用浏览器打开官方页面`);
        window.open(r.external, '_blank'); return;
      }
      notify(r && r.error ? '获取播放地址失败：' + r.error : `「${t.title}」需要会员或付费，已跳过`);
      if (c.tracks.length > 1 && ++skips < Math.min(c.tracks.length, 5)) {
        const i = (c.index + 1) % c.tracks.length;
        current = c.tracks[i]; renderCurrent(); command({ type: 'queue', tracks: c.tracks, index: i });
      } else skips = 0;
    });
  };

  /* ---------- 歌词：平台歌曲自动拉取（含官方翻译） ---------- */
  // 把翻译 LRC 合并到原文行上：优先按时间戳对齐（400ms 内），其次 1.5 秒内就近；
  // 「作词 / 作曲 / 编曲」这类信息行不配翻译；时间完全对不上且句数相同时才按下标兜底。
  window.BluemApplyTrans = function (lines, transText) {
    if (!lines || !lines.length || !transText) return lines;
    const tr = parseLrc(transText); if (!tr.length) return lines;
    const CREDIT = /^\s*(作词|作詞|作曲|编曲|編曲|制作|製作|监制|監製|出品|混音|母带|母帶|录音|錄音|吉他|贝斯|貝斯|鼓|和声|和聲|弦乐|弦樂|制作人|製作人|Producer|Composer|Lyricist|Arranger|OP|ED)(?:\s*[:：]|\s|$)/i;
    const used = new Set();
    const pick = (l, tol) => {
      if (l.tr) return true;
      let bi = -1, bd = tol;
      tr.forEach((x, i) => { if (used.has(i) || !x.text) return; const d = Math.abs(x.time - l.time); if (d < bd) { bd = d; bi = i; } });
      if (bi >= 0) { used.add(bi); l.tr = tr[bi].text; return true; }
      return false;
    };
    lines.forEach(l => { if (l.text && !CREDIT.test(l.text)) pick(l, 400); });
    lines.forEach(l => { if (!l.tr && l.text && !CREDIT.test(l.text)) pick(l, 1500); });
    if (!lines.some(l => l.tr) && tr.length === lines.length) lines.forEach((l, i) => { if (tr[i].text) l.tr = tr[i].text; });
    return lines;
  };
  const baseLyrics = readLyrics;
  // QQ 音乐歌词接口不返回翻译：拿同名歌曲去网易云补一次官方翻译
  const normT = s => String(s || '').toLowerCase().replace(/[\s\-_·・'’"“”()（）\[\]【】!！?？.,，。~～]/g, '');
  async function fillTransFromNetease(t, lines) {
    try {
      const r = await D.search('netease', `${t.title} ${(t.artist || '').split(/[\/,&]/)[0]}`);
      if (!Array.isArray(r) || !r.length) return;
      const nt = normT(t.title);
      const hit = r.find(x => normT(x.title) === nt) || r.find(x => normT(x.title).includes(nt) || nt.includes(normT(x.title)));
      if (!hit || !hit.rid) return;
      const res = await D.lyric('netease', hit.rid);
      const trans = res && typeof res !== 'string' ? (res.trans || '') : '';
      if (!trans || current !== t || lyricLines !== lines) return;
      window.BluemApplyTrans(lines, trans);
      lyricIndex = -1; drawLyrics();
    } catch {}
  }
  readLyrics = function () {
    baseLyrics();
    const t = current;
    if (!D || !t || !t.platform || lyricLines.length) return;
    if (t.source !== 'netease' && t.source !== 'qq') return;
    D.lyric(t.source, t.rid).then(res => {
      if (current !== t || !res) return;
      const text = typeof res === 'string' ? res : (res.lyric || '');
      const trans = typeof res === 'string' ? '' : (res.trans || '');
      if (!text) return;
      lyricLines = window.BluemApplyTrans(parseLrc(text), trans);
      lyricIndex = -1; drawLyrics();
      if (!trans && t.source === 'qq') fillTransFromNetease(t, lyricLines);
    });
  };

  /* ---------- 设置页：账号面板 ---------- */
  function stopQr() { clearInterval(qrTimer); qrTimer = null; }

  /* Apple Music 一行：原来首页右上角的「登录 Apple Music」按钮整合到这里 */
  function appleRow() {
    const AM = window.AppleMusic; if (!AM) return '';
    const amCfg = window.BLUEM_APPLE_MUSIC || {};
    const hasToken = Boolean(String(amCfg.developerToken || '').trim());
    const on = typeof AM.authorized === 'function' && AM.authorized();
    const state = !hasToken ? '试听渠道：网易云 · 匹配不到时用 Apple Music 30 秒试听' : on ? '已登录 · 使用完整音源（需要订阅）' : '未登录 · 当前播放试听片段';
    const btn = !hasToken ? '' : on ? '<button data-acct="apple-logout">退出</button>' : '<button data-acct="apple-login">登录</button>';
    return `<div class="acct" data-plat="apple"><i class="am-icon"></i><span><b>Apple Music</b><small>${state}</small></span>${btn}</div>`;
  }

  async function drawAccounts(box) {
    if (!D) { box.innerHTML = '<strong>音乐平台账号</strong>' + appleRow() + '<p class="sheet-copy">网易云、QQ 音乐、波点、Spotify 的登录请在桌面版 BLUEM 中进行。</p>'; return; }
    const list = await D.platforms();
    const cfg = await D.getConfig();
    if (!box.isConnected || !Array.isArray(list)) return;
    box.innerHTML = '<strong>音乐平台账号</strong>' + appleRow() + list.map(p => `
      <div class="acct" data-plat="${p.id}">
        ${p.user && p.user.avatar ? `<img src="${esc(p.user.avatar)}" alt="">` : `<i>${esc(p.name.slice(0, 1))}</i>`}
        <span><b>${esc(p.name)}${p.experimental ? ' <em>实验性</em>' : ''}</b><small>${p.logged ? '已登录 · ' + esc((p.user && p.user.name) || '') : '未登录'}</small></span>
        ${p.logged && p.canImport ? '<button data-acct="import">导入</button>' : ''}${p.logged ? `<button data-acct="logout">退出</button>` : `${p.qr ? '<button data-acct="qr">扫码</button>' : ''}<button data-acct="login">登录</button>`}
      </div>
      ${p.logged && p.qualities && window.BluemQualRow ? window.BluemQualRow(p) : ''}
      ${p.id === 'spotify' && !p.logged ? `<div class="acct-cfg"><input id="sp-client" placeholder="Spotify Client ID" value="${esc(cfg.spotifyClientId || '')}"><button data-acct="sp-save">保存</button><small>回调地址：${esc(cfg.spotifyRedirect || '')}</small></div>` : ''}
    `).join('')
      + '<div id="acct-qr" hidden></div><p class="sheet-copy">账号密码只在平台官方页面里输入，播放器不会保存密码。只播放你账号本身有权限的歌曲。</p>';
  }

  async function onAcct(btn, box) {
    const row = btn.closest('[data-plat]'), p = row ? row.dataset.plat : 'spotify', act = btn.dataset.acct;
    if (act === 'apple-login' || act === 'apple-logout') {
      const AM = window.AppleMusic; btn.disabled = true;
      try {
        if (act === 'apple-logout') { await AM.unauthorize(); notify('已退出 Apple Music'); }
        else { await AM.authorize(); notify(AM.authorized() ? '已登录 Apple Music，将使用完整音源（需要订阅）' : '已取消登录'); }
      } catch (e) { notify('Apple Music：' + ((e && e.message) || e)); }
      finally { btn.disabled = false; drawAccounts(box); }
      return;
    }
    if (act === 'import') { if (window.BluemImport) window.BluemImport(p); return; }
    if (act === 'sp-save') { await D.setConfig({ spotifyClientId: $('sp-client').value }); notify('已保存 Spotify Client ID'); return; }
    btn.disabled = true;
    try {
      if (act === 'login') {
        const r = await D.login(p);
        notify(r && r.info && r.info.logged ? `${r.info.name} 登录成功` : (r && r.error) || '登录窗口已关闭');
        if (p === 'netease') loadDaily();
      } else if (act === 'logout') {
        await D.logout(p); notify('已退出登录');
        if (p === 'netease') { daily = []; renderHome(); }
      } else if (act === 'qr') {
        const r = await D.qrStart(p);
        if (!r || r.error) { notify('获取二维码失败：' + ((r && r.error) || '')); return; }
        if (!r.img) { notify('二维码图片生成失败，请改用「登录」在官方页面里扫码'); return; }
        const q = $('acct-qr'); q.hidden = false;
        q.innerHTML = `<img src="${esc(r.img)}" alt="登录二维码"><small id="qr-state">请用手机 App 扫码</small>`;
        stopQr();
        qrTimer = setInterval(async () => {
          if (!q.isConnected) { stopQr(); return; }
          const s = await D.qrPoll(p, r.key);
          const label = { waiting: '请用手机 App 扫码', scanned: '已扫码，请在手机上确认', ok: '登录成功', expired: '二维码已过期，请重新获取' }[s && s.state] || (s && s.msg) || '';
          if ($('qr-state')) $('qr-state').textContent = label;
          if (s && (s.state === 'error' || s.error)) { if ($('qr-state')) $('qr-state').textContent = '登录未完成：' + (s.msg || s.error); }
          if (s && (s.state === 'ok' || s.state === 'expired' || s.state === 'error' || s.error)) { stopQr(); if (s.state === 'ok') { notify('登录成功'); drawAccounts(box); if (p === 'netease') loadDaily(); } }
        }, 2000);
        return;
      }
      drawAccounts(box);
    } finally { btn.disabled = false; }
  }

  const baseSettings = showSettings;
  showSettings = function () {
    stopQr();
    baseSettings();
    const anchor = $('volume') && $('volume').closest('.setting-range'); if (!anchor) return;
    const box = document.createElement('div');
    box.id = 'accounts'; box.className = 'accounts';
    anchor.parentNode.insertBefore(box, anchor);
    box.addEventListener('click', e => { const b = e.target.closest('[data-acct]'); if (b) { e.stopPropagation(); onAcct(b, box); } });
    drawAccounts(box);
  };

  drawSwitcher();
  loadDaily();
})();

/* 试听渠道换成网易云：内置曲库（原 Apple Music 30 秒试听）播放前先在网易云匹配同一首歌。
   账号有权限就播整首，没有就播网易云试听；匹配不到或没有播放地址时，退回 Apple Music 试听。 */
(function () {
  const D = window.BluemDesktop; if (!D) return;
  const norm = s => String(s || '').toLowerCase().replace(/[\s\-_·・'’"“”()（）\[\]【】!！?？.,，。~～]/g, '');
  const cache = new Map();
  async function match(t) {
    if (cache.has(t.id)) return cache.get(t.id);
    let hit = null;
    try {
      const r = await D.search('netease', `${t.title} ${(t.artist || '').split(/[\/,&]/)[0]}`);
      if (Array.isArray(r) && r.length) {
        const nt = norm(t.title);
        hit = r.find(x => norm(x.title) === nt) || r.find(x => norm(x.title).includes(nt) || nt.includes(norm(x.title))) || null;
      }
    } catch {}
    cache.set(t.id, hit); return hit;
  }
  const base = command;
  command = function (c) {
    const t = c && c.type === 'queue' ? c.tracks[c.index] : null;
    const am = window.AppleMusic, amOn = am && typeof am.authorized === 'function' && am.authorized();
    if (!t || t.platform || t.local || !t.preview || amOn) return base(c);
    if (!current || current.id !== t.id) { current = t; renderCurrent(); }
    if (t.__amUri === undefined) t.__amUri = t.uri;
    (async () => {
      const hit = await match(t);
      if (current && current.id !== t.id) return;
      let r = null;
      if (hit) { try { r = await D.url('netease', hit.rid); } catch {} }
      if (hit && r && r.url) { t.uri = r.url; t.neRid = hit.rid; t.__trial = Boolean(r.trial); if (r.trial) notify('网易云试听片段'); }
      else { t.uri = t.__amUri; t.neRid = ''; notify('网易云没有可播放的版本，改用 Apple Music 30 秒试听'); }
      base(c);
      if (t.neRid && current && current.id === t.id && !lyricLines.length) readLyrics();
    })();
  };
  const baseLyrics = readLyrics;
  readLyrics = function () {
    baseLyrics();
    const t = current;
    if (!t || !t.neRid || lyricLines.length) return;
    D.lyric('netease', t.neRid).then(res => {
      if (current !== t || !res) return;
      const text = typeof res === 'string' ? res : (res.lyric || '');
      const trans = typeof res === 'string' ? '' : (res.trans || '');
      if (!text) return;
      lyricLines = window.BluemApplyTrans(parseLrc(text), trans); lyricIndex = -1; drawLyrics();
    });
  };
})();

/* 启动恢复的「上次听的歌」如果是平台歌曲、但旧记录里没存 rid，按标题+歌手重新查一次 */
(function () {
  const D = window.BluemDesktop; if (!D) return;
  const norm = s => String(s || '').toLowerCase().replace(/[\s\-_·・'’"“”()（）\[\]【】!！?？.,，。~～]/g, '');
  const t = current;
  if (!t || !t.platform || t.rid) return;
  const src = t.source === 'qq' ? 'qq' : 'netease';
  D.search(src, `${t.title} ${(t.artist || '').split(/[\/,&]/)[0]}`).then(r => {
    if (current !== t || !Array.isArray(r) || !r.length) return;
    const nt = norm(t.title);
    const hit = r.find(x => norm(x.title) === nt) || r[0];
    if (hit && hit.rid) { t.rid = hit.rid; renderCurrent(); }
  }).catch(() => {});
})();

/* 歌词视图：只滚动歌词自身，不连带把播放器页整体往上滚（修复点 iPod 中心键后界面错位） */
(function(){
  const orig = Element.prototype.scrollIntoView;
  const scroller = el => { let p = el.parentElement; while (p && p !== document.body) { const cs = getComputedStyle(p); if (/(auto|scroll)/.test(cs.overflowY) && p.scrollHeight > p.clientHeight) return p; p = p.parentElement; } return null; };
  Element.prototype.scrollIntoView = function(opt){
    const lyr = document.getElementById('lyrics');
    if (lyr && lyr.contains(this)) {
      const box = scroller(this);
      if (box) {
        const top = this.offsetTop - box.offsetTop - (box.clientHeight - this.offsetHeight) / 2;
        const smooth = opt && typeof opt === 'object' && opt.behavior === 'smooth';
        box.scrollTo({ top: Math.max(0, top), behavior: smooth ? 'smooth' : 'auto' });
      }
      const pl = document.getElementById('player');
      if (pl) { pl.scrollTop = 0; pl.scrollLeft = 0; }
      return;
    }
    return orig.apply(this, arguments);
  };
  // 兜底：播放器页本身不应被滚动
  document.addEventListener('scroll', e => { const pl = document.getElementById('player'); if (e.target === pl && (pl.scrollTop || pl.scrollLeft)) { pl.scrollTop = 0; pl.scrollLeft = 0; } }, true);
})();

/* 播放源显示：iPod 屏幕标签、档案区按钮、ORIGIN 字段按实际音源显示 */
(function () {
  const NAME = { netease: '网易云音乐', qq: 'QQ 音乐', bodian: '波点音乐', spotify: 'Spotify' };
  const link = (p, rid) => ({ netease: `https://music.163.com/#/song?id=${rid}`, qq: `https://y.qq.com/n/ryqq/songDetail/${rid}`,
    bodian: `https://www.kuwo.cn/play_detail/${rid}`, spotify: `https://open.spotify.com/track/${rid}` })[p] || '';
  window.BluemSourceOf = function (t) {
    if (!t || t.local) return '';
    if (t.platform) return (t.sourceName || NAME[t.source] || '平台') + ' · ' + (t.__trial ? '试听' : t.__down || '整首');
    if (t.neRid) return '网易云音乐 · ' + (t.__trial ? '试听' : '整首');
    return '';
  };
  window.BluemStoreOf = function (t) {
    if (!t || t.local) return null;
    if (t.platform && t.rid) return { name: t.sourceName || NAME[t.source] || '平台', href: link(t.source, t.rid) };
    if (t.neRid) return { name: '网易云音乐', href: link('netease', t.neRid) };
    return null;
  };
})();

/* 横屏首页：歌曲列表是两列纵向网格，不再把滚轮转成横向翻页（修复滚轮划不动） */
(function () {
  document.addEventListener('wheel', e => {
    if (!document.body.classList.contains('rh-wide')) return;
    const list = document.getElementById('song-list');
    if (list && list.contains(e.target)) e.stopPropagation();
  }, { capture: true, passive: true });
})();

/* 搜索记录（栈）：最近搜索的词排最前、去重、最多 6 个，点标签直接重新搜索 */
(function () {
  const MAXH = 6;
  prefs.searchHistory ??= [];
  const baseSubmitHist = submitSearch;
  submitSearch = function () {
    const kw = String(($('search') && $('search').value) || '').trim();
    baseSubmitHist();
    if (!kw) return;
    const low = kw.toLowerCase();
    prefs.searchHistory = [kw].concat(prefs.searchHistory.filter(x => String(x).toLowerCase() !== low)).slice(0, MAXH);
    save(); drawSearchHistory();
  };
  window.drawSearchHistory = function () {
    const box = document.getElementById('search-hints'); if (!box) return;
    const hist = prefs.searchHistory || [];
    if (!hist.length) return;
    const label = box.querySelector('b'); if (label) label.textContent = '搜索记录：';
    box.querySelectorAll('button').forEach(b => b.remove());
    hist.forEach(kw => {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.query = kw; b.textContent = kw;
      b.onclick = () => { $('search').value = kw; submitSearch(); $('search').blur(); };
      box.appendChild(b);
    });
  };
  drawSearchHistory();
})();

/* 标题页：点击任意位置或按任意键进入（底部按钮已去掉）；并按实际字宽摆放小音符 */
(function () {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const onSplash = () => document.body.dataset.scene === 'splash';
  const go = () => { const b = document.getElementById('enter'); if (b && onSplash()) b.click(); };
  splash.addEventListener('click', e => { if (e.target.closest('#first-import')) return; go(); });
  document.addEventListener('keydown', e => {
    if (!onSplash()) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (/^(F\d+|Tab|Escape|Shift|Control|Alt|Meta|CapsLock|PrintScreen|ContextMenu|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/.test(e.key)) return;
    if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
    e.preventDefault(); go();
  }, true);
  const brand = splash.querySelector('.brand'), line = splash.querySelector('.brand-outline span');
  const place = () => {
    if (!brand || !line) return;
    const bw = brand.getBoundingClientRect().width, pad = parseFloat(getComputedStyle(brand).paddingLeft) || 0;
    if (bw > 0) splash.style.setProperty('--brand-pad', (pad / bw * 100).toFixed(3) + '%');
    const r = document.createRange(); r.selectNodeContents(line);
    const w = r.getBoundingClientRect().width, fs = parseFloat(getComputedStyle(line).fontSize) || 0;
    if (w > 0 && fs > 0) splash.style.setProperty('--spark-x', (w / fs).toFixed(3) + 'em');
  };
  place();
  window.addEventListener('resize', place);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
})();
