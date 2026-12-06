'use strict';
const $ = (id) => document.getElementById(id);
const esc = (text) => String(text ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = (name) => `<svg aria-hidden="true"><use href="#i-${name}"/></svg>`;
const native = window.Bluem;
let prefs = JSON.parse(native ? native.preferences() : localStorage.getItem('bluem-ui') || '{}');
prefs.favorites ??= []; prefs.playlists ??= []; prefs.nickname ??= 'Yuki Makoto';
let local = native ? JSON.parse(native.library()) : [];
let catalog = [], current = null, scene = 'splash', lastScene = 'home', libraryKind = '', libraryPlaylist = null;
let playback = {playing:false,position:0,duration:0,mode:'all',volume:1,queue:[],history:[],index:0};
let lyricLines = [], lyricIndex = -1, dragging = false, lastError = 0, toastTimer, sheetReturn;
const demoAudio = new Audio();
demoAudio.preload = 'metadata';
function save() { const data = JSON.stringify(prefs); if(native) native.savePreferences(data); else localStorage.setItem('bluem-ui',data); }
function allTracks() { return [...local, ...catalog]; }
function findTrack(id) { return allTracks().find(t => t.id === id) || playback.queue.find(t => t.id === id); }
function format(ms) { const s = Math.floor((ms || 0)/1000); return `${String(Math.floor(s/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`; }
window.notify = (text) => { $('toast').textContent = text; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(()=>$('toast').classList.remove('show'),4300); };
function updateMotionMedia() {
  const moving = !document.hidden && !motion.reduced();
  if(moving && scene==='player') $('water').play(); else $('water').pause();
  const backdrop=moving && ['splash','home','library'].includes(scene)?'art/bubbles.webp':'art/bubbles-poster.jpg';
  if($('ambient').getAttribute('src')!==backdrop) $('ambient').src=backdrop;
}
function transition(to) {
  if(scene === to) return;
  closeSheet();
  motion.cancel();
  clearTimeout(searchTimer);
  const old = scene;
  lastScene = old === 'splash' ? 'home' : old;
  scene = to;
  $(old).classList.remove('active');
  if(searchMode==='opening') {
    searchMode=$('search').value.trim()?'results':'browse';
    $('home').dataset.search=searchMode;
  }
  if(to==='home') renderHome();
  $(to).classList.add('active');
  document.body.dataset.scene = to;
  if(native) native.appearance(to);
  const navigation = ['home','library'].includes(to);
  $('mini-player').hidden = !navigation; $('bottom-nav').hidden = !navigation;
  updateMotionMedia();
  motion.enter(to,old);
}
window.goBack = () => {
  if(!$('sheet-backdrop').hidden) { closeSheet(); return true; }
  if(scene==='player') { transition(['profile','library'].includes(lastScene) ? lastScene : 'home'); return true; }
  if(scene==='library') { transition('profile'); return true; }
  if(scene==='profile') { transition('home'); return true; }
  if(scene==='home' && searchMode!=='browse') { leaveSearch(); return true; }
  return false;
};
function command(c) {
  if(native) { native.command(JSON.stringify(c)); return; }
  // Browser preview uses the same real audio sources. Android uses the foreground service.
  switch(c.type) {
    case 'queue': playback.queue=c.tracks; playback.index=c.index; current=c.tracks[c.index]; demoAudio.src=current.uri; demoAudio.play().catch(e=>{if(!/interrupted by a call/i.test(e.message||""))notify(e.message)}); break;
    case 'play': demoAudio.play().catch(e=>{if(!/interrupted by a call/i.test(e.message||""))notify(e.message)}); break;
    case 'pause': demoAudio.pause(); break;
    case 'toggle': if(demoAudio.paused) demoAudio.play().catch(e=>{if(!/interrupted by a call/i.test(e.message||""))notify(e.message)}); else demoAudio.pause(); break;
    case 'next': case 'previous': {
      const q=playback.queue; if(!q.length) return;
      const i=(playback.index+(c.type==='next'?1:-1)+q.length)%q.length;
      command({type:'queue',tracks:q,index:i}); return;
    }
    case 'seek': demoAudio.currentTime=c.position/1000; break;
    case 'mode': playback.mode=c.mode; break;
    case 'volume': demoAudio.volume=c.value; playback.volume=c.value; break;
    case 'sleep': notify('定时关闭请在 Android 应用内使用'); break;
  }
  syncBrowser();
}
function syncBrowser() { if(!native) window.onPlayback({...playback,track:current,position:demoAudio.currentTime*1000,duration:(Number.isFinite(demoAudio.duration)?demoAudio.duration*1000:current?.duration)||0,playing:!demoAudio.paused,history:current?[current.id,...playback.history.filter(x=>x!==current.id)]:playback.history}); }
['play','pause','timeupdate','loadedmetadata'].forEach(event=>demoAudio.addEventListener(event,syncBrowser));
demoAudio.addEventListener('ended',()=>{if(playback.mode==='one'){demoAudio.currentTime=0;command({type:'play'});}else if(playback.mode==='sequence'&&playback.index===playback.queue.length-1)syncBrowser();else command({type:'next'});});
demoAudio.addEventListener('error',()=>notify('试听加载失败，请检查网络，或在 Android 应用中导入本地歌曲。'));

function playTrack(track, queue=allTracks(), open=true) {
  if(!track) return;
  current=track; renderCurrent();
  let __idx=queue.findIndex(t=>t.id===track.id);if(__idx<0){queue=[track].concat(queue.filter(t=>t&&t.id!==track.id));__idx=0;}command({type:'queue',tracks:queue,index:__idx});
  if(open) transition('player');
}
function showPlayer() { if(!current) { current=allTracks()[0]; renderCurrent(); } transition('player'); }
function toggle() { if(!playback.queue.length) playTrack(current || allTracks()[0],allTracks(),false); else command({type:'toggle'}); }
function rows(tracks, cover=true, context='list') {
  return tracks.map((t,i)=>`<article class="song-row ${current?.id===t.id?'current':''}" style="--n:${Math.min(i,9)}" data-id="${esc(t.id)}" data-context="${context}">${cover?`<button class="row-art" data-action="play" aria-label="播放 ${esc(t.title)}"><img class="song-cover" src="${esc(t.cover)}" alt=""></button>`:''}<button class="song-text" data-action="play"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}${t.preview?' · 试听':''}</small></button><button class="heart ${prefs.favorites.includes(t.id)?'on':''}" data-action="favorite" aria-label="${prefs.favorites.includes(t.id)?'取消收藏':'收藏'} ${esc(t.title)}">${icon('heart')}</button><button class="more" data-action="more" aria-label="${esc(t.title)} 的选项">${icon('more')}</button></article>`).join('');
}
let searchMode='browse', searchTimer, lastQuery='';
function renderHome() {
  // 离开检索后不重置：浏览态忽略输入框里保留的关键词，列表仍是完整曲库
  const q=searchMode==='browse'?'':$('search').value.trim().toLowerCase();
  const searching=searchMode==='results';
  const tracks=allTracks().filter(t=>`${t.title} ${t.artist} ${t.album} ${t.preview?'女神异闻录 persona':''}`.toLowerCase().includes(q));
  const list=$('song-list'), scroll=list.scrollLeft;
  list.innerHTML=tracks.length?(searching?rows(tracks,false,'home'):Array.from({length:Math.ceil(tracks.length/4)},(_,i)=>`<div class="song-page">${rows(tracks.slice(i*4,i*4+4),true,'home')}</div>`).join('')):empty('没有找到这首歌','试试歌手或专辑名，也可以导入手机里的音乐。','导入音乐','import');
  list.scrollLeft=scroll;
  $('search-heading').firstElementChild.textContent=tracks.length?'已为你搜索到相关歌曲':'没有找到相关歌曲';
}
function focusSearch() {
  if(searchMode!=='browse') return;
  motion.cancel();
  const q=$('search').value.trim();
  // 上次的检索还在：直接回到结果，不回到推荐面板，也不重新发请求
  if(q && q===lastQuery && !(window.BluemSearchStale && window.BluemSearchStale())) {
    searchMode='results'; $('home').dataset.search='results';
    $('home-scroll').scrollTop=0;
    renderHome(); motion.searchResults(true);
    return;
  }
  searchMode='opening';
  $('home').dataset.search='opening';
  motion.searchOpen(
    ()=>{$('home').dataset.search='suggest';},
    ()=>{searchMode='suggest';if($('search').value.trim()) submitSearch();}
  );
}
function submitSearch() {
  clearTimeout(searchTimer);
  if(searchMode==='opening') return;
  const first=searchMode!=='results';
  motion.cancel();
  lastQuery=$('search').value.trim();
  searchMode='results'; $('home').dataset.search='results';
  $('home-scroll').scrollTop=0;
  renderHome();
  motion.searchResults(first);
}
function leaveSearch() {
  clearTimeout(searchTimer);motion.cancel();
  lastQuery=$('search').value.trim();
  $('search').blur();
  searchMode='browse';$('home').dataset.search='browse';
  renderHome();motion.enter('home','search');
}
function empty(title,description,label,action) { return `<div class="empty"><b>${title}</b><p>${description}</p>${label?`<button class="primary" data-action="${action}">${label}</button>`:''}</div>`; }
function favorite(id) {
  const i=prefs.favorites.indexOf(id);
  if(i<0) prefs.favorites.push(id); else prefs.favorites.splice(i,1);
  save(); renderHome(); if(scene==='library') renderLibrary(); renderFavorite();
  document.querySelectorAll(`.song-row[data-id="${CSS.escape(id)}"] .heart`).forEach(b=>b.classList.toggle('on',i<0));
  notify(i<0?'已添加到我的收藏':'已取消收藏');
}
function renderFavorite() { const on=Boolean(current && prefs.favorites.includes(current.id)); $('favorite-current').classList.toggle('on',on); $('favorite-current').setAttribute('aria-label',on?'取消收藏':'收藏歌曲'); }
function renderCurrent() {
  if(!current) return;
  $('cover').src=current.cover; $('mini-cover').src=current.cover;
  $('track-title').textContent=current.title; $('track-artist').textContent=current.artist;
  $('mini-title').textContent=current.title; $('mini-artist').textContent=current.artist;
  $('lyric-line')?.replaceChildren(document.createTextNode(`${current.title} - ${current.artist}`));
  readLyrics(); renderFavorite();
}
/* 听歌记录落盘：重启后「检索」面板的专辑 / 歌曲列表和历史记录都保持上次的内容 */
let histKey='';
function recentTracks() {
  const live=(playback.history||[]).map(findTrack).filter(Boolean);
  const saved=(prefs.recentTracks||[]).filter(t=>t&&t.id);
  const out=[], seen=new Set();
  [...live,...saved].forEach(t=>{ if(!seen.has(t.id)){ seen.add(t.id); out.push(t); } });
  return out;
}
function rememberHistory(state) {
  const ids=(state.history||[]).slice(0,60); if(!ids.length) return;
  const key=ids.join('|'); if(key===histKey) return; histKey=key;
  const list=ids.map(id=>{
    const t=(state.track&&state.track.id===id?state.track:null)||findTrack(id); if(!t) return null;
    return {id:t.id,title:t.title,artist:t.artist,album:t.album,albumName:t.albumName,cover:t.cover,duration:t.duration,uri:t.uri||'',preview:t.preview,platform:t.platform,source:t.source,sourceName:t.sourceName,local:t.local,rid:t.rid,neRid:t.neRid};
  }).filter(Boolean);
  if(!list.length) return;
  prefs.recentTracks=list; save();
}
window.onPlayback = (state) => {
  const changed=state.track?.id && state.track.id!==current?.id;
  playback=state;
  if(state.track) current=state.track;
  rememberHistory(state);
  if(changed) { renderCurrent(); if(scene==='home') renderHome(); if(scene==='player') motion.trackChange(); }
  const busy=Boolean(state.playing || state.pending);
  document.body.classList.toggle('playing',state.playing);
  [$('play'),$('mini-play')].forEach(b=>{b.querySelector('use').setAttribute('href',`#i-${busy?'pause':'play'}`);b.setAttribute('aria-label',busy?'暂停':'播放');});
  $('play').style.opacity=state.loading?'.5':'1';
  if(!dragging) { $('seek').max=state.duration||1; $('seek').value=state.position||0; updateSeek(); }
  $('duration').textContent=format(state.duration); $('elapsed').textContent=format(dragging?+$('seek').value:state.position);
  const modes={all:'列表循环',one:'单曲循环',shuffle:'随机播放',sequence:'顺序播放'};
  $('mode').setAttribute('aria-label',modes[state.mode]); $('mode').querySelector('use').setAttribute('href',state.mode==='shuffle'?'#i-shuffle':'#i-loop');
  $('mode').querySelector('small').textContent=state.mode==='one'?'1':state.mode==='sequence'?'→':'';
  if(state.error && state.errorId!==lastError) {lastError=state.errorId;notify(state.error);}
  updateLyrics();
};
function updateSeek() { $('seek').style.setProperty('--progress',`${100*+$('seek').value/(+$('seek').max||1)}%`); }
window.onLibrary = (tracks) => { local=tracks; if(current?.local&&!local.some(t=>t.id===current.id)){current=allTracks()[0];renderCurrent();} renderHome(); if(scene==='library')renderLibrary(); };
window.onLyrics = (id) => { if(id===current?.id) readLyrics(); notify('歌词已导入'); };
function importAudio() { if(native) native.importAudio(); else notify('请安装 Android APK，从手机文件中导入音乐。'); }
function parseLrc(text) {
  const offset=Number(text.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0);
  const lines=[];
  for(const line of text.split(/\r?\n/)) {
    const tags=[...line.matchAll(/\[(\d+):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const content=line.replace(/\[[^\]]*\]/g,'').trim();
    for(const m of tags) lines.push({time:((+m[1]*60)+(+m[2]))*1000+Number((m[3]||'').padEnd(3,'0'))+offset,text:content});
  }
  return lines.sort((a,b)=>a.time-b.time);
}
function readLyrics() {
  lyricLines=parseLrc(current && native?native.lyrics(current.id):''); lyricIndex=-1;
  drawLyrics();
}
/* 歌词翻译：原文没有中文（或含假名）且有官方翻译时显示 */
const LYRIC_HAN=/[\u3400-\u9FFF\uF900-\uFAFF]/, LYRIC_KANA=/[\u3040-\u30FF]/;
function showTrans(line) {
  if(!line || !line.tr || prefs.noTrans) return false;
  const t=line.text||'';
  return !LYRIC_HAN.test(t) || LYRIC_KANA.test(t);
}
function drawLyrics() {
  if($('player').classList.contains('lyric-view') && lyricLines.length) {
    $('lyrics').innerHTML=lyricLines.map((l,i)=>`<p data-lyric="${i}" role="button" title="跳到 ${format(l.time)}">${esc(l.text)||'♪'}${showTrans(l)?`<small class="lyric-tr">${esc(l.tr)}</small>`:''}</p>`).join('');
    updateLyrics();
  } else {
    $('lyrics').innerHTML=`<p id="lyric-line">${esc(current?`${current.title} - ${current.artist}`:'选择一首音乐开始聆听')}</p><small id="preview-label">${current?.preview?'官方试听 · 完整歌曲可从本地导入':lyricLines.length?'点击封面查看滚动歌词':'点击右下歌词图标导入 LRC 歌词'}</small>`;
  }
}
function updateLyrics() {
  if(!lyricLines.length) return;
  let next=-1;
  for(let i=0;i<lyricLines.length;i++){if(lyricLines[i].time<=playback.position)next=i;else break;}
  if(next===lyricIndex) return; lyricIndex=next;
  if($('player').classList.contains('lyric-view')) {
    $('lyrics').querySelectorAll('p').forEach((p,i)=>p.classList.toggle('active',i===next));
    $('lyrics').querySelector(`[data-lyric="${next}"]`)?.scrollIntoView({block:'center',behavior:prefs.reduced?'instant':'smooth'});
  } else if(next>=0) { const l=lyricLines[next]; $('lyric-line').innerHTML=esc(l.text)+(showTrans(l)?`<small class="lyric-tr">${esc(l.tr)}</small>`:''); }
}
/* 点击某一句歌词：跳到这句开始的时间；暂停状态下点击也会开始播放 */
function seekToLyric(index) {
  const line=lyricLines[index]; if(!line) return;
  const dur=Number(playback.duration)||0;
  const pos=Math.max(0,dur?Math.min(line.time,dur):line.time);
  command({type:'seek',position:pos});
  if(!playback.playing) command({type:'play'});
  playback.position=pos; lyricIndex=-1; updateLyrics();
}
$('lyrics').addEventListener('click',e=>{const p=e.target.closest('p[data-lyric]'); if(p) seekToLyric(Number(p.dataset.lyric));});
function lyricsAction() {
  if(lyricLines.length) {$('player').classList.toggle('lyric-view');lyricIndex=-1;drawLyrics();}
  else sheet('歌词',`<p class="sheet-copy">为「${esc(current?.title||'当前歌曲')}」导入 LRC 文件，歌词会跟随播放进度滚动。支持 UTF-8 和 GB18030。</p><button class="sheet-option" data-action="import-lyrics">导入 LRC 歌词 ${icon('plus')}</button>`);
}
function sheet(title,html) {
  sheetReturn=document.activeElement;
  $('sheet-title').textContent=title; $('sheet-content').innerHTML=html; $('sheet-backdrop').hidden=false;
  $('close-sheet').focus({preventScroll:true});
}
function closeSheet() {
  if($('sheet-backdrop').hidden)return;
  $('sheet-backdrop').hidden=true;
  if(sheetReturn?.isConnected)sheetReturn.focus({preventScroll:true});
}
let queuePage=1;
function showQueue(page) {
  const q=playback.queue, PAGE=50;
  const tp=Math.max(1,Math.ceil(q.length/PAGE));
  if(typeof page==='number')queuePage=page||1;else{const i=q.findIndex(t=>current&&t.id===current.id);queuePage=i>=0?Math.floor(i/PAGE)+1:1;}
  if(queuePage>tp)queuePage=tp; if(queuePage<1)queuePage=1;
  const view=q.slice((queuePage-1)*PAGE,queuePage*PAGE);
  const pager=q.length?`<div class="list-tools pager"><button data-action="queue-page" data-page="${queuePage-1}"${queuePage<=1?' disabled':''}><span>‹ 上一页</span></button><span>第 ${queuePage} / ${tp} 页 · 共 ${q.length} 首</span><button data-action="queue-page" data-page="${queuePage+1}"${queuePage>=tp?' disabled':''}><span>下一页 ›</span></button></div>`:'';
  sheet(`播放队列 · ${q.length}`,q.length?rows(view,true,'queue')+pager:empty('还没有正在播放的歌曲','回到首页选一首喜欢的音乐。'));
  $('sheet-content').scrollTop=0;
}
function trackOptions(id) {
  const t=findTrack(id); if(!t)return;
  sheet('歌曲选项',`<div class="sheet-track-info"><img src="${esc(t.cover)}" alt=""><span><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></span></div>
    <button class="sheet-option" data-action="play-option" data-id="${esc(id)}">立即播放 ${icon('play')}</button>
    <button class="sheet-option" data-action="add-playlist" data-id="${esc(id)}">添加到歌单 ${icon('plus')}</button>
    <button class="sheet-option" data-action="option-favorite" data-id="${esc(id)}">${prefs.favorites.includes(id)?'取消收藏':'收藏歌曲'} ${icon('heart')}</button>
    <button class="sheet-option" data-action="track-lyrics" data-id="${esc(id)}">导入歌词 ${icon('lyrics')}</button>
    ${t.local?`<button class="sheet-option danger" data-action="remove-track" data-id="${esc(id)}">从音乐库移除（保留原文件）</button>`:`<a class="sheet-option sheet-link" href="${esc(t.store)}" target="_blank" rel="noopener">在 Apple Music 查看完整专辑 ↗</a>`}
    ${libraryPlaylist?`<button class="sheet-option danger" data-action="remove-from-playlist" data-id="${esc(id)}">从当前歌单移除</button>`:''}
    <p class="sheet-copy">${esc(t.album)}${t.preview?' · Apple Music 官方试听，非完整音源':''}</p>`);
}
function openLibrary(kind,playlist=null) {libraryKind=kind;if(kind==='favorites')favPage=1;libraryPlaylist=playlist;
  // 先启动同步再渲染，页面才能显示「正在同步」状态行
  if(kind==='favorites'&&window.BluemSyncFavorites)BluemSyncFavorites();
  if(kind==='playlists'&&window.BluemSyncPlaylists)BluemSyncPlaylists();
  renderLibrary();transition('library');}
let favPage=1;
function libraryTracks() {
  if(libraryKind==='history')return recentTracks();
  if(libraryKind==='favorites')return prefs.favorites.map(findTrack).filter(Boolean);
  if(libraryKind==='playlist')return libraryPlaylist.tracks.map(findTrack).filter(Boolean);
  return local;
}
function renderLibrary() {
  const names={history:'历史记录',favorites:'我的收藏',local:'本地音乐',playlists:'我的歌单',playlist:libraryPlaylist?.name};
  $('library-title').textContent=names[libraryKind];
  if(libraryKind==='playlists') {
    $('library-content').innerHTML=prefs.playlists.length?prefs.playlists.map(p=>`<button class="playlist-card" data-action="open-playlist" data-id="${p.id}"><img src="${esc(findTrack(p.tracks[0])?.cover||'art/reload.jpg')}" alt=""><span><strong>${esc(p.name)}</strong><small>${p.tracks.length?p.tracks.length+' 首歌曲':p.remote?`${p.remote.count||0} 首歌曲 · 点击加载曲目`:'空歌单'}</small></span>${icon('play')}</button>`).join('')+(window.BluemSyncState&&window.BluemSyncState.pl?'<div class="list-tools sync-status">正在同步账号歌单…</div>':''):empty('为喜欢的音乐建一个歌单','把不同心情，放进不同歌单。','新建歌单','new-playlist');
    return;
  }
  const tracks=libraryTracks();
  // 收藏页分页：每页 50 首，避免导入大量歌曲后一次渲染全部导致卡顿
  const PAGE=50;
  if(libraryKind==='favorites'){const tp=Math.max(1,Math.ceil(tracks.length/PAGE));if(favPage>tp)favPage=tp;}
  const view=libraryKind==='favorites'?tracks.slice((favPage-1)*PAGE,favPage*PAGE):tracks;
  const tools=tracks.length?'<div class="list-tools"><button data-action="play-library">▷ 播放全部</button>'+(libraryPlaylist?'<button data-action="rename-playlist">重命名歌单</button><button data-action="delete-playlist">删除歌单</button>':'')+'</div>':'';
  $('library-content').innerHTML=tools+(tracks.length?rows(view,true,'library'):empty('这里还很安静',libraryKind==='local'?'导入手机音乐，离线也能随时聆听。':libraryKind==='history'?'播放过的音乐会出现在这里。':libraryPlaylist?'点击右上角 +，把喜欢的歌曲放进来。':'点击歌曲旁的爱心，收藏喜欢的音乐。',libraryKind==='local'?'导入音乐':libraryPlaylist?'添加歌曲':null,libraryKind==='local'?'import':'edit-playlist'));
  if(libraryKind==='favorites'&&tracks.length){
    const tp=Math.max(1,Math.ceil(tracks.length/PAGE));
    $('library-content').innerHTML+=`<div class="list-tools pager"><button data-action="fav-page" data-page="${favPage-1}"${favPage<=1?' disabled':''}><span>‹ 上一页</span></button><span>第 ${favPage} / ${tp} 页 · 共 ${tracks.length} 首</span><button data-action="fav-page" data-page="${favPage+1}"${favPage>=tp?' disabled':''}><span>下一页 ›</span></button></div>`;
  }
  if(libraryKind==='favorites'&&window.BluemSyncState&&window.BluemSyncState.fav)$('library-content').innerHTML+='<div class="list-tools sync-status">正在同步账号收藏…</div>';
  if(libraryPlaylist&&!tracks.length)$('library-content').innerHTML+='<div class="list-tools"><button data-action="rename-playlist">重命名歌单</button><button data-action="delete-playlist">删除歌单</button></div>';
}
function playlistForm(existing=null,trackId=null) {
  sheet(existing?'重命名歌单':'新建歌单',`<form id="playlist-form" class="sheet-form"><input id="playlist-name" maxlength="40" placeholder="歌单名称" aria-label="歌单名称" value="${esc(existing?.name||'')}" required><button type="submit">保存</button></form>`);
  $('playlist-form').onsubmit=e=>{
    e.preventDefault();const name=$('playlist-name').value.trim();if(!name)return;
    if(existing){existing.name=name;existing.renamed=true;}else prefs.playlists.push({id:crypto.randomUUID(),name,tracks:trackId?[trackId]:[]});
    save();closeSheet();if(scene==='library')renderLibrary();notify('歌单已保存');
  };
  $('playlist-name').focus();
}
function choosePlaylist(id) {
  sheet('添加到歌单',`<button class="sheet-option" data-action="new-with-track" data-id="${esc(id)}">新建歌单 ${icon('plus')}</button>`+prefs.playlists.map(p=>`<button class="sheet-option" data-action="add-to-playlist" data-id="${esc(id)}" data-playlist="${p.id}">${esc(p.name)}<small>${p.tracks.includes(id)?'已添加':`${p.tracks.length} 首`}</small></button>`).join(''));
}
function editPlaylist() {
  sheet('添加歌曲',`<div id="playlist-selection">${allTracks().map(t=>`<label class="sheet-check"><input type="checkbox" value="${esc(t.id)}" ${libraryPlaylist.tracks.includes(t.id)?'checked':''}><span>${esc(t.title)}<small>${esc(t.artist)}</small></span></label>`).join('')}</div><button class="primary" id="save-playlist-tracks">保存歌单</button>`);
  $('save-playlist-tracks').onclick=()=>{libraryPlaylist.tracks=[...$('playlist-selection').querySelectorAll(':checked')].map(e=>e.value);save();closeSheet();renderLibrary();};
}
function showSettings() {
  sheet('更多设置',`<div class="setting-range"><label for="volume">播放器音量 · <span id="volume-value">${Math.round(playback.volume*100)}%</span></label><input id="volume" type="range" min="0" max="100" value="${Math.round(playback.volume*100)}" aria-label="音量"></div>
    <strong>定时关闭 ${playback.sleepUntil?`· 剩余 ${Math.max(1,Math.ceil((playback.sleepUntil-Date.now())/60000))} 分钟`:''}</strong><div class="timer-options">${[0,15,30,60,90].map(m=>`<button data-action="sleep" data-minutes="${m}">${m?m+' 分钟':'关闭'}</button>`).join('')}</div>
    <button class="sheet-option" data-action="reduced">减少动态效果 <span>${prefs.reduced?'已开启':'已关闭'}</span></button>
    <button class="sheet-option" data-action="trans">外语歌词显示中文翻译 <span>${prefs.noTrans?'已关闭':'已开启'}</span></button>
    <button class="sheet-option" data-action="notification">开启播放通知 / 锁屏控制 ↗</button>
    <button class="sheet-option" data-action="replay-intro">重看启动动画 ↗</button>
    <button class="sheet-option" data-action="about">关于蓝音 ↗</button>`);
  $('volume').oninput=e=>{$('volume-value').textContent=e.target.value+'%';command({type:'volume',value:+e.target.value/100});};
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');if(!b)return;
  const action=b.dataset.action,row=b.closest('.song-row'),id=b.dataset.id||row?.dataset.id;
  switch(action){
    case 'play': {
      const q=row.dataset.context==='queue'?playback.queue:row.dataset.context==='library'?libraryTracks():row.dataset.context==='profile'?prefs.favorites.map(findTrack).filter(Boolean):allTracks().filter(t=>`${t.title} ${t.artist} ${t.album} ${t.preview?'女神异闻录 persona':''}`.toLowerCase().includes($('search').value.toLowerCase().trim()));
      closeSheet();playTrack(findTrack(id),q);break;
    }
    case 'favorite': case 'option-favorite':favorite(id);if(action==='option-favorite')closeSheet();break;
    case 'more':trackOptions(id);break;
    case 'play-option':closeSheet();playTrack(findTrack(id));break;
    case 'import':importAudio();break;
    case 'import-lyrics':closeSheet();if(current&&native)native.importLyrics(current.id);else notify('在 Android 应用内导入歌词');break;
    case 'track-lyrics':closeSheet();if(native)native.importLyrics(id);break;
    case 'remove-track':closeSheet();if(native)native.removeTrack(id);prefs.favorites=prefs.favorites.filter(x=>x!==id);prefs.playlists.forEach(p=>p.tracks=p.tracks.filter(x=>x!==id));save();break;
    case 'new-playlist':playlistForm();break;
    case 'new-with-track':playlistForm(null,id);break;
    case 'open-playlist':{const pl=prefs.playlists.find(p=>p.id===id);
      // 账号导入的歌单：还没加载曲目，或账号上多了新歌时，点开先拉曲目再进入
      if(pl&&pl.remote&&(!pl.tracks.length||(pl.remote.count||0)>pl.tracks.length)){window.BluemLoadPlaylist(pl).then(ok=>{if(ok)openLibrary('playlist',pl);});break;}
      openLibrary('playlist',pl);break;}
    case 'add-playlist':choosePlaylist(id);break;
    case 'add-to-playlist':{const p=prefs.playlists.find(p=>p.id===b.dataset.playlist);if(!p.tracks.includes(id))p.tracks.push(id);save();closeSheet();notify('已添加到 '+p.name);if(scene==='library')renderLibrary();break;}
    case 'rename-playlist':playlistForm(libraryPlaylist);break;
    case 'edit-playlist':editPlaylist();break;
    case 'remove-from-playlist':libraryPlaylist.tracks=libraryPlaylist.tracks.filter(x=>x!==id);save();closeSheet();renderLibrary();break;
    case 'delete-playlist':{if(libraryPlaylist.importKey){(prefs.plRemoved??=[]).push(libraryPlaylist.importKey);}prefs.playlists=prefs.playlists.filter(p=>p.id!==libraryPlaylist.id);save();libraryKind='playlists';libraryPlaylist=null;renderLibrary();notify('歌单已删除，音乐仍在音乐库中');break;}
    case 'play-library':{const tracks=libraryTracks();playTrack(tracks[0],tracks);break;}
    case 'fav-page':favPage=+b.dataset.page||1;if(scene==='library')renderLibrary();break;
    case 'queue-page':showQueue(+b.dataset.page);break;
    case 'sleep':command({type:'sleep',minutes:+b.dataset.minutes});closeSheet();notify(+b.dataset.minutes?`${b.dataset.minutes} 分钟后暂停播放`:'定时关闭已取消');break;
    case 'reduced':prefs.reduced=!prefs.reduced;save();document.body.classList.toggle('reduced',prefs.reduced);motion.cancel();updateMotionMedia();showSettings();break;
    case 'trans':prefs.noTrans=!prefs.noTrans;save();lyricIndex=-1;drawLyrics();showSettings();break;
    case 'notification':if(native)native.notificationPermission();break;
    case 'replay-intro':closeSheet();transition('splash');break;
    case 'about':sheet('BLUEM · 蓝音 1.0.2',`<p>聆听「清澈」的音乐。</p><p class="sheet-copy">根据「坑货老施」的 P3R 风格 AE 音乐播放器动画制作的独立 Android 播放器。支持本地音乐、歌单、收藏、LRC 歌词与后台播放。</p><p class="sheet-copy">动画设计：坑货老施<br>Persona 系列游戏美术：© ATLUS © SEGA<br>头像、菜单剪影和紫色推荐图：按视频参考进行 AI 修复重绘，并非原始高清素材。<br>曲库提供 Apple Music 官方试听链接，完整音乐请导入本地文件。本应用为非官方同人复刻。</p><p><a class="sheet-link" href="https://www.bilibili.com/video/BV1USMtzwEpP/">查看原视频 ↗</a></p><p><a class="sheet-link" href="https://p3re.jp/">Persona 3 Reload 官网 ↗</a></p>`);break;
  }
});
$('enter').onclick=()=>transition('home');
$('first-import').onclick=()=>{transition('home');importAudio();};
$('import-home').onclick=importAudio;
$('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(submitSearch,280);};
$('search').onfocus=focusSearch;
$('search').onkeydown=e=>{if(e.key==='Enter'){submitSearch();$('search').blur();}};
$('search-button').onclick=()=>{if(searchMode==='browse'){$('search').focus();}else{submitSearch();$('search').blur();}};
document.querySelectorAll('[data-query]').forEach(b=>b.onclick=()=>{$('search').value=b.dataset.query;submitSearch();$('search').blur();});
document.querySelectorAll('[data-feature]').forEach(b=>b.onclick=()=>playTrack(catalog.find(t=>b.dataset.feature==='memories'?/Memories|キミ/.test(t.title):b.dataset.feature==='fullmoon'?/Full Moon/.test(t.title):/Color Your Night/.test(t.title))));
$('nav-home').onclick=()=>{if(scene==='home'&&searchMode!=='browse')leaveSearch();else transition('home');};$('nav-profile').onclick=()=>transition('profile');$('nav-player').onclick=showPlayer;
$('mini-open').onclick=showPlayer;$('mini-play').onclick=toggle;$('play').onclick=toggle;
$('close-player').onclick=()=>window.goBack();$('player-more').onclick=()=>current&&trackOptions(current.id);
$('previous').onclick=()=>command({type:'previous'});$('next').onclick=()=>command({type:'next'});
$('mode').onclick=()=>{const modes=['all','one','shuffle','sequence'];const mode=modes[(modes.indexOf(playback.mode)+1)%4];command({type:'mode',mode});notify({all:'列表循环',one:'单曲循环',shuffle:'随机播放',sequence:'顺序播放'}[mode]);};
$('seek').oninput=()=>{dragging=true;updateSeek();$('elapsed').textContent=format(+$('seek').value);};
$('seek').onchange=()=>{command({type:'seek',position:+$('seek').value});dragging=false;};
$('seek').addEventListener('pointercancel',()=>{dragging=false;});
$('favorite-current').onclick=()=>current&&favorite(current.id);
$('lyrics-toggle').onclick=lyricsAction;$('record').onclick=lyricsAction;
document.querySelectorAll('.show-queue').forEach(b=>b.onclick=showQueue);
$('close-sheet').onclick=closeSheet;$('sheet-backdrop').onclick=e=>{if(e.target===$('sheet-backdrop'))closeSheet();};
$('profile-back').onclick=()=>transition('home');
document.querySelectorAll('[data-library]').forEach(b=>b.onclick=()=>openLibrary(b.dataset.library));
$('my-playlists').onclick=()=>openLibrary('playlists');$('settings').onclick=showSettings;
$('library-back').onclick=()=>{if(libraryPlaylist)openLibrary('playlists');else transition('profile');};
$('library-add').onclick=()=>{if(libraryKind==='playlists')playlistForm();else if(libraryPlaylist)editPlaylist();else importAudio();};
$('edit-profile').onclick=()=>{
  sheet('我的昵称',`<form id="nickname-form" class="sheet-form"><input id="nickname-input" aria-label="昵称" maxlength="18" value="${esc(prefs.nickname)}" required><button type="submit">保存</button></form>`);
  $('nickname-form').onsubmit=e=>{e.preventDefault();const name=$('nickname-input').value.trim();if(!name)return;prefs.nickname=name;save();$('nickname').textContent=name;closeSheet();};
};
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){window.goBack();return;}
  if(['INPUT','TEXTAREA'].includes(e.target.tagName))return;
  if(e.code==='Space'){e.preventDefault();toggle();}
  if(e.key==='ArrowRight')command({type:'seek',position:playback.position+5000});
  if(e.key==='ArrowLeft')command({type:'seek',position:Math.max(0,playback.position-5000)});
  if(e.key==='Tab'&&!$('sheet-backdrop').hidden){const focusable=[...$('sheet').querySelectorAll('button,a,input')];const first=focusable[0],last=focusable.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
});
document.addEventListener('visibilitychange',updateMotionMedia);
$('water').addEventListener('playing',()=>$('water').classList.add('ready'));

document.body.classList.toggle('reduced',Boolean(prefs.reduced));document.body.dataset.scene='splash';$('nickname').textContent=prefs.nickname;
if(native) native.appearance('splash');
updateMotionMedia();
motion.enter('splash');
document.body.classList.remove('booting');
/* 启动默认：播放栏先显示上次听的歌（没有记录就等曲库加载后用第一首），不自动播放 */
{ const list=(prefs.recentTracks||[]).filter(t=>t&&t.id&&t.title);
  const saved=list.find(t=>!t.platform||t.rid||t.neRid)||list[0];
  if(saved){ current=saved; renderCurrent(); } }
fetch('catalog.json').then(r=>{if(!r.ok)throw Error('曲库加载失败');return r.json();}).then(tracks=>{catalog=tracks;if(!current){current=catalog[0];renderCurrent();}renderHome();}).catch(e=>notify(e.message));
