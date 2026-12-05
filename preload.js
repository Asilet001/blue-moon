'use strict';
// BLUEM 桌面版预加载：只向页面暴露平台账号接口，不暴露 Node 能力。
const { contextBridge, ipcRenderer } = require('electron');
const call = (name) => (...a) => ipcRenderer.invoke('bluem:' + name, ...a);
contextBridge.exposeInMainWorld('BluemDesktop', {
  platforms: call('platforms'),
  login: call('login'),
  logout: call('logout'),
  qrStart: call('qrStart'),
  qrPoll: call('qrPoll'),
  search: call('search'),
  recommend: call('recommend'),
  album: call('album'),
  url: call('url'),
  lyric: call('lyric'),
  getConfig: call('getConfig'),
  setConfig: call('setConfig'),
  setQuality: call('setQuality'),
  libPlaylists: call('libPlaylists'),
  libPlaylist: call('libPlaylist'),
  libLiked: call('libLiked'),
  // 自定义窗口条（隐藏系统标题栏后使用）
  win: (act) => ipcRenderer.send('bluem:win', act),
  onWinState: (cb) => ipcRenderer.on('bluem:win-state', (e, state) => cb(state || {}))
});
