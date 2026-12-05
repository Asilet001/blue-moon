'use strict';
/* Apple Music（MusicKit JS v3）桥接层，在 app.js 之后加载。
   没有配置 developerToken、或用户未登录时不做任何改动，继续用 <audio> 播放 30 秒试听。
   登录后，带 Apple Music 曲目 ID 的歌曲改由 MusicKit 播放（完整播放需要订阅）。 */
(() => {
  const cfg = window.BLUEM_APPLE_MUSIC || {};
  const AM = { music: null, active: false };
  window.AppleMusic = AM;

  const appleId = (t) => t && (t.appleId || (String(t.store || '').match(/[?&]i=(\d+)/) || [])[1]);
  AM.appleId = appleId;
  AM.authorized = () => Boolean(AM.music && AM.music.isAuthorized);

  function loadScript() {
    if (window.MusicKit && MusicKit.configure) return Promise.resolve();
    return new Promise((resolve, reject) => {
      document.addEventListener('musickitloaded', resolve, { once: true });
      const s = document.createElement('script');
      s.src = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
      s.async = true;
      s.onload = () => { if (window.MusicKit && MusicKit.configure) resolve(); };
      s.onerror = () => reject(new Error('MusicKit JS 加载失败，请检查网络'));
      document.head.appendChild(s);
    });
  }

  AM.init = async () => {
    if (AM.music) return AM.music;
    if (!cfg.developerToken) throw new Error('还没有配置 Apple Music Developer Token（apple-music.config.js）');
    if (location.protocol === 'file:') throw new Error('Apple Music 需要通过本地服务器打开（运行 start.cmd）');
    await loadScript();
    const options = { developerToken: cfg.developerToken, app: { name: cfg.appName || 'BLUEM', build: '1.0.0' } };
    if (cfg.storefront) options.storefrontId = cfg.storefront;
    AM.music = await MusicKit.configure(options);
    bind(AM.music);
    return AM.music;
  };
  AM.authorize = async () => { const m = await AM.init(); await m.authorize(); renderLogin(); return m.isAuthorized; };
  AM.unauthorize = async () => { if (AM.music) { stopAM(); await AM.music.unauthorize(); } renderLogin(); };
  AM.search = async (term, limit = 25) => {
    const m = await AM.init();
    const sf = m.storefrontId || cfg.storefront || 'us';
    const r = await m.api.music(`/v1/catalog/${sf}/search`, { term, types: 'songs', limit });
    return ((r.data && r.data.results && r.data.results.songs && r.data.results.songs.data) || []).map(toTrack);
  };
  function toTrack(s) {
    const a = s.attributes || {};
    return {
      id: 'am-' + s.id, appleId: s.id, title: a.name, artist: a.artistName, album: a.albumName,
      cover: a.artwork ? a.artwork.url.replace('{w}', '600').replace('{h}', '600') : 'art/reload.jpg',
      uri: (a.previews && a.previews[0] && a.previews[0].url) || '', duration: a.durationInMillis || 30000,
      preview: !AM.authorized(), store: a.url
    };
  }

  function sync() {
    const m = AM.music;
    if (!AM.active || !m) return;
    const S = MusicKit.PlaybackStates;
    window.onPlayback({
      ...playback, track: current,
      position: (m.currentPlaybackTime || 0) * 1000,
      duration: ((m.currentPlaybackDuration || 0) * 1000) || (current && current.duration) || 0,
      playing: m.isPlaying,
      pending: [S.loading, S.waiting, S.stalled, S.seeking].includes(m.playbackState),
      loading: m.playbackState === S.loading,
      history: current ? [current.id, ...playback.history.filter(x => x !== current.id)] : playback.history
    });
  }
  let endedFor = null;
  function ended() {
    if (playback.mode === 'one') { endedFor = null; AM.music.seekToTime(0).then(() => AM.music.play()).catch(() => {}); }
    else if (playback.mode === 'sequence' && playback.index === playback.queue.length - 1) sync();
    else command({ type: 'next' });
  }
  function bind(m) {
    m.addEventListener('playbackStateDidChange', () => {
      sync();
      const S = MusicKit.PlaybackStates;
      if (AM.active && current && [S.ended, S.completed].includes(m.playbackState) && endedFor !== current.id) { endedFor = current.id; ended(); }
    });
    m.addEventListener('playbackTimeDidChange', sync);
    m.addEventListener('authorizationStatusDidChange', renderLogin);
    m.addEventListener('mediaPlaybackError', (e) => notify('Apple Music 播放失败：' + ((e && (e.message || e.name)) || '未知错误')));
  }
  function stopAM() { AM.active = false; try { AM.music && AM.music.stop(); } catch (e) { /* ignore */ } }

  // 接管 app.js 的 command()：登录后，有 Apple Music ID 的曲目走 MusicKit，其它仍走 <audio>。
  const base = command;
  command = function (c) {
    if (c.type === 'queue') {
      const t = c.tracks[c.index], id = appleId(t);
      if (AM.authorized() && id) {
        demoAudio.pause();
        playback.queue = c.tracks; playback.index = c.index; current = t; AM.active = true; endedFor = null;
        setTimeout(sync, 50);
        AM.music.setQueue({ song: id, startPlaying: true }).catch((e) => {
          AM.active = false; notify('Apple Music：' + (e.message || e) + '，改为播放试听'); base(c);
        });
        return;
      }
      if (AM.active) stopAM();
      return base(c);
    }
    if (!AM.active) return base(c);
    const m = AM.music;
    const fail = (e) => notify('Apple Music：' + ((e && e.message) || e));
    switch (c.type) {
      case 'play': m.play().catch(fail); break;
      case 'pause': m.pause(); break;
      case 'toggle': if (m.isPlaying) m.pause(); else m.play().catch(fail); break;
      case 'next': case 'previous': return base(c); // 原逻辑会算好下标再调用 command({type:'queue'})
      case 'seek': m.seekToTime(c.position / 1000).catch(fail); break;
      case 'volume': m.volume = c.value; playback.volume = c.value; break;
      default: base(c); setTimeout(sync, 50); return;
    }
    sync();
  };

  // “我的”页右上角的登录按钮
  const btn = document.createElement('button');
  btn.id = 'am-login'; btn.type = 'button';
  document.getElementById('profile').appendChild(btn);
  function renderLogin() {
    const on = AM.authorized();
    btn.classList.toggle('on', on);
    btn.innerHTML = `<span>${on ? 'Apple Music 已登录' : '登录 Apple Music'}</span>`;
  }
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      if (AM.authorized()) { await AM.unauthorize(); notify('已退出 Apple Music'); }
      else { await AM.authorize(); notify(AM.authorized() ? '已登录 Apple Music，将使用完整音源（需要订阅）' : '已取消登录'); }
    } catch (err) { notify((err && err.message) || String(err)); }
  });
  renderLogin();
  if (cfg.developerToken && location.protocol !== 'file:') AM.init().then(renderLogin).catch(() => {});
})();
