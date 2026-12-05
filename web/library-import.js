'use strict';
/* BLUEM：登录后解锁音质选择；导入平台歌单、同步「我喜欢 / 已点赞」到我的收藏。
   导入的曲目保存在本机（localStorage），重启后仍能在收藏和歌单里找到并播放。 */
(function () {
  const D = window.BluemDesktop;
  const toTrack = window.BluemPlatformTrack;
  const KEY = 'bluem-platform-tracks';
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { cache = {}; }
  const keep = (list) => {
    list.forEach(t => { cache[t.id] = { id: t.id, rid: t.rid, source: t.source, sourceName: t.sourceName, title: t.title, artist: t.artist,
      album: t.album, cover: t.cover, duration: t.duration, vip: t.vip, albumId: t.albumId }; });
    try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { notify('本机存储空间不足，部分导入曲目重启后可能找不到'); }
  };
  const made = {};
  const baseFind = findTrack;
  findTrack = function (id) {
    const t = baseFind(id); if (t) return t;
    if (!cache[id] || !toTrack) return undefined;
    return made[id] || (made[id] = toTrack(cache[id]));
  };

  /* ---------- 音质：只在账号已登录时出现 ---------- */
  window.BluemQualRow = function (p) {
    return `<div class="acct-q" data-plat="${esc(p.id)}"><small>音质</small><select data-quality="${esc(p.id)}" aria-label="${esc(p.name)} 音质">${
      p.qualities.map(q => `<option value="${esc(q.id)}" ${q.id === (p.quality || p.qualities[0].id) ? 'selected' : ''}>${esc(q.name)}</option>`).join('')
    }</select><small class="acct-q-tip">实际音质以账号权限为准，没有权限时自动降一档</small></div>`;
  };
  document.addEventListener('change', async e => {
    const s = e.target.closest && e.target.closest('select[data-quality]'); if (!s || !D) return;
    const r = await D.setQuality(s.dataset.quality, s.value);
    notify(r && r.error ? '设置音质失败：' + r.error : '已切换音质，下一首开始生效');
  });

  /* ---------- 导入 ---------- */
  const NAMES = { netease: '网易云音乐', qq: 'QQ 音乐', spotify: 'Spotify' };
  const refresh = () => { if (typeof renderFavorite === 'function') renderFavorite(); if (typeof scene !== 'undefined' && scene === 'library') renderLibrary(); };

  function addPlaylist(p, id, r) {
    keep(r.tracks);
    const ids = r.tracks.map(t => t.id), key = p + ':' + id;
    let pl = prefs.playlists.find(x => x.importKey === key);
    if (pl) { pl.tracks = [...new Set(pl.tracks.concat(ids))]; pl.name = pl.name || r.name; }
    else prefs.playlists.push(pl = { id: crypto.randomUUID(), name: r.name || '导入的歌单', tracks: ids, importKey: key });
    save(); refresh();
    return pl;
  }

  async function run(btn, label, job) {
    const old = btn.textContent; btn.disabled = true; btn.textContent = '导入中…';
    try { const msg = await job(); btn.textContent = '已导入'; notify(msg); }
    catch (err) { btn.disabled = false; btn.textContent = old; notify(label + '失败：' + ((err && err.message) || err)); }
  }
  const must = (r) => { if (!r || r.error) throw new Error((r && r.error) || '没有返回数据'); return r; };

  async function importLiked(p, btn) {
    await run(btn, '同步收藏', async () => {
      const r = must(await D.libLiked(p));
      keep(r.tracks);
      const before = prefs.favorites.length;
      r.tracks.forEach(t => { if (!prefs.favorites.includes(t.id)) prefs.favorites.push(t.id); });
      save(); refresh();
      return `已同步 ${r.tracks.length} 首，新增 ${prefs.favorites.length - before} 首到「我的收藏」`;
    });
  }
  async function importOne(p, id, btn) {
    await run(btn, '导入歌单', async () => {
      const r = must(await D.libPlaylist(p, id));
      const pl = addPlaylist(p, id, r);
      return `已导入「${pl.name}」，共 ${r.tracks.length} 首，可在「我的歌单」里查看`;
    });
  }

  function parseLink(s) {
    s = String(s || '').trim(); if (!s) return null;
    let m;
    if (/163\.com|163cn\.tv/.test(s) && (m = s.match(/playlist(?:\/|\?id=|.*[?&]id=)(\d+)/))) return { p: 'netease', id: m[1] };
    if (/qq\.com/.test(s) && (m = s.match(/playlist\/(\d+)|[?&](?:id|disstid)=(\d+)/))) return { p: 'qq', id: m[1] || m[2] };
    if ((m = s.match(/spotify(?:\.com\/playlist\/|:playlist:)([A-Za-z0-9]+)/))) return { p: 'spotify', id: m[1] };
    return null;
  }

  window.BluemImport = async function (p) {
    if (!D) return;
    const name = NAMES[p] || p;
    sheet('导入 · ' + name, '<p class="sheet-copy" id="imp-state">正在读取账号里的歌单…</p>');
    const box = $('imp-state') && $('imp-state').parentNode; if (!box) return;
    const r = await D.libPlaylists(p);
    if (!box.isConnected) return;
    if (!r || r.error) { $('imp-state').textContent = '读取失败：' + ((r && r.error) || '没有返回数据'); return; }
    const row = (l) => `<div class="imp-row"><span><b>${esc(l.name)}</b><small>${l.count} 首${l.own === false ? ' · 收藏的歌单' : ''}</small></span><button data-imp="pl" data-p="${esc(p)}" data-id="${esc(l.id)}">导入</button></div>`;
    box.innerHTML = `<div class="imp" data-p="${esc(p)}">
      ${r.liked ? `<div class="imp-row imp-liked"><span><b>${esc(r.liked.name)}</b><small>${r.liked.count} 首 · 同步到「我的收藏」</small></span><button data-imp="liked" data-p="${esc(p)}">同步</button></div>` : ''}
      <strong>我的歌单（${r.playlists.length}）</strong>
      ${r.playlists.length ? r.playlists.map(row).join('') : '<p class="sheet-copy">账号里没有歌单</p>'}
      ${r.playlists.length > 1 ? `<button class="sheet-option" data-imp="all" data-p="${esc(p)}">导入全部歌单</button>` : ''}
      <strong>通过链接导入</strong>
      <div class="imp-link"><input id="imp-url" placeholder="粘贴网易云 / QQ 音乐 / Spotify 歌单链接"><button data-imp="url">导入</button></div>
      <p class="sheet-copy">导入的是曲目信息，不下载音频；播放时仍按你账号的权限获取音源。重复导入同一个歌单只会补充新歌，不会重复创建。</p>
    </div>`;
  };

  document.addEventListener('click', async e => {
    const b = e.target.closest && e.target.closest('[data-imp]'); if (!b || !D) return;
    e.stopPropagation(); e.preventDefault();
    const k = b.dataset.imp, p = b.dataset.p;
    if (k === 'liked') return importLiked(p, b);
    if (k === 'pl') return importOne(p, b.dataset.id, b);
    if (k === 'all') {
      const btns = [...document.querySelectorAll('.imp [data-imp="pl"]:not(:disabled)')];
      b.disabled = true; for (const x of btns) await importOne(p, x.dataset.id, x); b.textContent = '已全部导入'; return;
    }
    if (k === 'url') {
      const v = parseLink($('imp-url') && $('imp-url').value);
      if (!v) { notify('没认出这个链接，请粘贴网易云、QQ 音乐或 Spotify 的歌单链接'); return; }
      return importOne(v.p, v.id, b);
    }
  }, true);
})();
