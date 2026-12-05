'use strict';
// BLUEM 桌面版主进程：内置本地服务（只监听 127.0.0.1）+ 应用窗口。
const { app, BrowserWindow, shell, Menu, ipcMain } = require('electron');
const platforms = require('./platforms');
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, 'web');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4', '.ttf': 'font/ttf', '.otf': 'font/otf', '.ico': 'image/x-icon'
};

function handler(req, res) {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(root, path.normalize(p));
    if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    const data = fs.readFileSync(file);
    const headers = { 'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, data.length - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), data.length - 1) : data.length - 1;
      if (start >= data.length || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${data.length}` }).end(); return; }
      res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${data.length}`, 'Content-Length': end - start + 1 });
      res.end(data.subarray(start, end + 1));
      return;
    }
    res.writeHead(200, { ...headers, 'Content-Length': data.length });
    res.end(data);
  } catch (e) {
    res.writeHead(e.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(String(e.code || e));
  }
}

// 固定端口优先（让本地设置、收藏保存在同一个来源下），被占用时依次往后试
function listen(port, tries) {
  return new Promise((resolve, reject) => {
    const srv = http.createServer(handler);
    srv.once('error', err => {
      if (err.code === 'EADDRINUSE' && tries > 0) resolve(listen(port + 1, tries - 1)); else reject(err);
    });
    srv.listen(port, '127.0.0.1', () => resolve(port));
  });
}

/* 显卡渲染兜底：GPU 进程崩溃过一次，就记下标记，之后启动改用软件渲染（避免登录窗口等页面空白） */
const GPU_FLAG = require('path').join(app.getPath('userData'), 'bluem-gpu-off');
if (process.argv.includes('--disable-gpu') || require('fs').existsSync(GPU_FLAG)) app.disableHardwareAcceleration();
app.on('child-process-gone', (e, d) => {
  if (d && d.type === 'GPU' && !require('fs').existsSync(GPU_FLAG)) { try { require('fs').writeFileSync(GPU_FLAG, String(Date.now())); } catch {} }
});
if (!app.requestSingleInstanceLock()) { app.quit(); }
let win = null;
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  const port = await listen(51730, 20);
  platforms.register(ipcMain, () => win);
  win = new BrowserWindow({
    width: 1440, height: 860, minWidth: 420, minHeight: 600,
    backgroundColor: '#0342b9', title: 'BLUEM', autoHideMenuBar: true, show: false,
    frame: false, // 隐藏系统标题栏，改用页面里的自定义窗口条（可拖动 / 最小化 / 最大化 / 关闭）
    icon: path.join(root, 'art', 'p3r-logo.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, 'preload.js') }
  });
  win.once('ready-to-show', () => win.show());
  // 自定义窗口条的控制指令
  ipcMain.on('bluem:win', (e, act) => {
    if (!win) return;
    if (act === 'min') win.minimize();
    else if (act === 'max') { if (win.isMaximized()) win.unmaximize(); else win.maximize(); }
    else if (act === 'close') win.close();
  });
  const sendWinState = () => { if (win && !win.isDestroyed()) win.webContents.send('bluem:win-state', { maximized: win.isMaximized(), fullscreen: win.isFullScreen() }); };
  ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'].forEach(ev => win.on(ev, sendWinState));
  win.webContents.on('did-finish-load', sendWinState);
  // 外部链接（例如 Apple Music 授权页）用系统浏览器打开
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(`http://localhost:${port}`)) { shell.openExternal(url); return { action: 'deny' }; }
    return { action: 'allow' };
  });
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (input.type === 'keyDown' && input.key === 'F12') { win.webContents.toggleDevTools(); e.preventDefault(); }
  });
  win.on('closed', () => { win = null; });
  win.loadURL(`http://localhost:${port}/`);
});
app.on('window-all-closed', () => app.quit());
