'use strict';
/* BLUEM 专辑页：复用音乐库页面（转场、返回、列表样式不变），libraryKind = 'album'。
   本地 / 内置曲库按专辑名归类；网易云、QQ 音乐从平台拉取完整专辑曲目。 */
(function () {
  const D = window.BluemDesktop;
  let view = null, seq = 0;
  const keyOf = t => (t && (t.albumName || t.album)) || '未知专辑';

  const baseFind = findTrack;
  findTrack = function (id) { return baseFind(id) || (view && view.tracks.find(t => t.id === id)); };

  const baseTracks = libraryTracks;
  libraryTracks = function () { return libraryKind === 'album' ? (view ? view.tracks : []) : baseTracks(); };

  const baseRender = renderLibrary;
  renderLibrary = function () {
    baseRender();
    if (libraryKind !== 'album') return;
    const a = view || { name: '专辑', tracks: [] };
    $('library-title').textContent = a.name || '专辑';
    const box = $('library-content');
    box.querySelector('.list-tools')?.remove();
    if (!a.tracks.length) box.innerHTML = a.loading ? '' : empty('没有找到这张专辑的曲目', esc(a.error || '换一首歌再试试。'));
    box.insertAdjacentHTML('afterbegin', `<div class="album-hero"><img src="${esc(a.cover || 'art/reload.jpg')}" alt="">
      <div class="album-meta"><small>ALBUM · 专辑${a.sourceName ? ' · ' + esc(a.sourceName) : ''}</small><h2>${esc(a.name || '未知专辑')}</h2>
      <p>${esc(a.artist || '')}</p><p class="album-count">${a.loading ? '正在加载完整曲目…' : a.tracks.length + ' 首曲目'}</p>
      ${a.tracks.length ? '<button class="primary" data-action="play-library">▷ 播放全部</button>' : a.retry ? '<button class="primary" id="album-retry">重试</button>' : ''}</div></div>`);
    const rb = $('album-retry'); if (rb) rb.onclick = e => { e.stopPropagation(); openAlbum(a.retry); };
  };

  window.openAlbum = async function (t) {
    if (!t) return;
    const name = keyOf(t);
    if (t.platform && D && D.album && t.albumId) {
      const my = ++seq;
      view = { name, artist: t.artist, cover: t.cover, sourceName: t.sourceName, tracks: [], loading: true };
      openLibrary('album');
      let r;
      try { r = await Promise.race([D.album(t.source, t.albumId), new Promise(res => setTimeout(() => res({ error: '加载超时（15 秒），请检查网络后重试' }), 15000))]); }
      catch (e) { r = { error: String((e && e.message) || e) }; }
      if (my !== seq) return;
      if (r && Array.isArray(r.tracks) && r.tracks.length) {
        const mk = window.BluemPlatformTrack || (x => x);
        view = { name: r.name || name, artist: r.artist || t.artist, cover: r.cover || t.cover, sourceName: t.sourceName, tracks: r.tracks.map(mk) };
      } else view = { ...view, loading: false, retry: t, error: (r && r.error) || '平台没有返回这张专辑的曲目' };
      // 不再判断 scene：切页动画可能还没结束，数据一回来就重画
      if (libraryKind === 'album') { renderLibrary(); setTimeout(() => { if (libraryKind === 'album') renderLibrary(); }, 600); }
      return;
    }
    const tracks = allTracks().filter(x => keyOf(x) === name);
    view = { name, artist: (tracks[0] || t).artist, cover: (tracks[0] || t).cover, sourceName: t.sourceName || '', tracks: tracks.length ? tracks : [t] };
    openLibrary('album');
  };

  // 歌曲选项里的"在 Apple Music 查看完整专辑 ↗"换成 app 内的专辑页
  const baseOptions = trackOptions;
  trackOptions = function (id) {
    baseOptions(id);
    const t = findTrack(id); if (!t) return;
    const link = document.querySelector('#sheet-content .sheet-link');
    const btn = document.createElement('button');
    btn.className = 'sheet-option'; btn.type = 'button'; btn.innerHTML = `查看完整专辑 ${icon('list')}`;
    btn.addEventListener('click', e => { e.stopPropagation(); closeSheet(); openAlbum(t); });
    if (link) link.replaceWith(btn);
    else document.querySelector('#sheet-content .sheet-option[data-action="track-lyrics"]')?.after(btn);
  };

  // 检索页"按专辑浏览"的卡片、播放页档案里的专辑名：打开专辑页（捕获阶段，先于原来的"按专辑名搜索"）
  document.addEventListener('click', e => {
    const card = e.target.closest('.rh-album-card[data-rh-query]');
    if (card) { e.stopPropagation(); e.preventDefault(); const n = card.dataset.rhQuery; openAlbum(allTracks().find(x => keyOf(x) === n) || { album: n, albumName: n }); return; }
    if (e.target.closest('#rh-s-album') && current) { e.stopPropagation(); openAlbum(current); }
  }, true);
})();
