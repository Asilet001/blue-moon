'use strict';
/* BLUEM 桌面版：音乐平台账号与接口（运行在 Electron 主进程）。
   - 每个平台一个独立的持久会话（persist:bluem-<平台>）。账号密码和扫码都在平台官方页面里完成，
     播放器只读取平台发回的登录 Cookie / 令牌，不接触、不保存密码。
   - 只返回账号本身有权限的播放地址；没有权限时返回 needVip，不做任何绕过。
   - 网易云 weapi 加密、QQ 音乐 musicu 请求格式参考 HeHang0/musiche（Apache-2.0）。 */
const { BrowserWindow, session, safeStorage, app } = require('electron');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const PART = (p) => 'persist:bluem-' + p;
function ses(p) { const s = session.fromPartition(PART(p)); if (!s.__bluemUA) { s.setUserAgent(UA); s.__bluemUA = true; } return s; }

/* ---------- 本机加密保存（Windows 下用 DPAPI） ---------- */
let store = null;
const storeFile = () => path.join(app.getPath('userData'), 'bluem-accounts.dat');
function load() {
  if (store) return store;
  try {
    const b = fs.readFileSync(storeFile());
    store = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(b) : b.toString('utf8'));
  } catch { store = {}; }
  return store;
}
function save() {
  const s = JSON.stringify(store || {});
  fs.writeFileSync(storeFile(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(s) : Buffer.from(s, 'utf8'));
}

async function sfetch(p, url, opt = {}) {
  const r = await ses(p).fetch(url, { ...opt, credentials: 'include', headers: { 'User-Agent': UA, ...(opt.headers || {}) } });
  if (r.status >= 500) throw new Error(`接口返回 ${r.status}`);
  return r;
}
async function cookie(p, name) { const l = await ses(p).cookies.get({ name }); const c = l.find(x => x.value); return c ? c.value : ''; }
async function qrImage(text) {
  try { return await require('qrcode').toDataURL(text, { margin: 1, width: 240 }); } catch { return ''; }
}
const sec = (ms) => Math.round((ms || 0) / 1000);

/* ---------- 网易云音乐 ---------- */
const NE_IV = '0102030405060708', NE_PRESET = '0CoJUm6Qyw8W8jud';
const NE_MOD = '00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7';
function aesB64(text, key) {
  const c = crypto.createCipheriv('aes-128-cbc', Buffer.from(key), Buffer.from(NE_IV));
  return Buffer.concat([c.update(text, 'utf8'), c.final()]).toString('base64');
}
function rsaHex(text) {
  const m = BigInt('0x' + NE_MOD);
  let b = BigInt('0x' + Buffer.from(text.split('').reverse().join('')).toString('hex')) % m, e = 65537n, r = 1n;
  while (e > 0n) { if (e & 1n) r = r * b % m; b = b * b % m; e >>= 1n; }
  return r.toString(16).padStart(256, '0');
}
function weapi(obj) {
  const sk = crypto.randomBytes(8).toString('hex');
  return new URLSearchParams({ params: aesB64(aesB64(JSON.stringify(obj), NE_PRESET), sk), encSecKey: rsaHex(sk) }).toString();
}
async function ne(api, data = {}) {
  const csrf = await cookie('netease', '__csrf');
  const r = await sfetch('netease', `https://music.163.com/weapi/${api}?csrf_token=${csrf}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: 'https://music.163.com/', Origin: 'https://music.163.com' },
    body: weapi({ ...data, csrf_token: csrf })
  });
  return r.json();
}

/* ---------- QQ 音乐 ---------- */
async function qqUin() {
  const v = (await cookie('qq', 'uin')) || (await cookie('qq', 'wxuin')) || (await cookie('qq', 'p_uin'));
  return v.replace(/^o0*/, '').replace(/\D/g, '');
}
async function qqKey() { return (await cookie('qq', 'qqmusic_key')) || (await cookie('qq', 'qm_keyst')); }
function gtk(s) { let h = 5381; for (const ch of String(s || '')) h += (h << 5) + ch.charCodeAt(0); return h & 0x7fffffff; }
async function qqU(reqs) {
  const uin = await qqUin(), key = await qqKey();
  const r = await sfetch('qq', 'https://u.y.qq.com/cgi-bin/musicu.fcg', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Referer: 'https://y.qq.com/', Origin: 'https://y.qq.com' },
    body: JSON.stringify({ comm: { ct: 24, cv: 0, uin: uin || '0', g_tk: gtk(key), format: 'json' }, ...reqs })
  });
  return r.json();
}
const decodeEntities = (s) => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/* ---------- Spotify（OAuth PKCE，不需要密钥） ---------- */
const SP_REDIRECT = 'http://127.0.0.1:51730/callback/spotify';
const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function spToken() {
  const t = load().spotify;
  if (!t || !t.refresh_token) return '';
  if (Date.now() < (t.expires_at || 0) - 60000) return t.access_token;
  const r = await sfetch('spotify', 'https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: load().spotifyClientId || '' }).toString()
  });
  const j = await r.json();
  if (!j.access_token) { delete store.spotify; save(); return ''; }
  store.spotify = { ...t, access_token: j.access_token, refresh_token: j.refresh_token || t.refresh_token, expires_at: Date.now() + j.expires_in * 1000 };
  save();
  return j.access_token;
}
async function sp(api) {
  const tok = await spToken();
  if (!tok) throw new Error('请先登录 Spotify');
  const r = await sfetch('spotify', 'https://api.spotify.com/v1/' + api, { headers: { Authorization: 'Bearer ' + tok } });
  return r.json();
}

/* ---------- 各平台 ---------- */
const P = {
  netease: {
    name: '网易云音乐', loginUrl: 'https://music.163.com/#/my/', hint: '在页面里点「登录」，可扫码，也可用手机号 + 密码或验证码',
    qr: true,
    logged: async () => Boolean(await cookie('netease', 'MUSIC_U')),
    user: async () => { const j = await ne('w/nuser/account/get'); return j.profile ? { name: j.profile.nickname, avatar: j.profile.avatarUrl } : null; },
    search: async (kw) => {
      // weapi 的 cloudsearch/get/web 现在返回 50000005，改用 cloudsearch/pc（同时匹配歌名、歌手、专辑）
      const r = await sfetch('netease', `https://music.163.com/api/cloudsearch/pc?s=${encodeURIComponent(kw)}&type=1&limit=30&offset=0`, {
        method: 'POST', headers: { Referer: 'https://music.163.com/', Origin: 'https://music.163.com' }
      });
      const j = await r.json();
      if (j.code !== 200) throw new Error('网易云返回错误 ' + j.code + (j.message ? '：' + j.message : ''));
      return ((j.result && j.result.songs) || []).map(s => ({
        rid: String(s.id), title: s.name, artist: (s.ar || []).map(a => a.name).join(' / '), album: (s.al && s.al.name) || '',
        cover: s.al && s.al.picUrl ? s.al.picUrl.replace(/^http:/, 'https:') + '?param=400y400' : '', duration: sec(s.dt), vip: s.fee === 1 || s.fee === 4, albumId: s.al && s.al.id ? String(s.al.id) : ''
      }));
    },
    // 完整专辑（不需要登录）
    album: async (id) => {
      const r = await sfetch('netease', `https://music.163.com/api/v1/album/${encodeURIComponent(id)}`, { headers: { Referer: 'https://music.163.com/' } });
      const j = await r.json();
      if (j.code !== 200) throw new Error('网易云返回错误 ' + j.code);
      const al = j.album || {};
      const pic = al.picUrl ? al.picUrl.replace(/^http:/, 'https:') + '?param=400y400' : '';
      return { name: al.name || '', artist: (al.artists || []).map(a => a.name).join(' / ') || ((al.artist && al.artist.name) || ''), cover: pic,
        tracks: (j.songs || []).map(s => ({ rid: String(s.id), title: s.name, artist: (s.ar || s.artists || []).map(a => a.name).join(' / '), album: al.name || '',
          cover: pic, duration: sec(s.dt || s.duration), vip: s.fee === 1 || s.fee === 4, albumId: String(id) })) };
    },
    // 登录后的每日推荐歌曲（需要 MUSIC_U）
    recommend: async () => {
      const j = await ne('v3/discovery/recommend/songs', {});
      return ((j.data && j.data.dailySongs) || []).map(s => ({
        rid: String(s.id), title: s.name, artist: (s.ar || []).map(a => a.name).join(' / '), album: (s.al && s.al.name) || '',
        cover: s.al && s.al.picUrl ? s.al.picUrl.replace(/^http:/, 'https:') + '?param=400y400' : '', duration: sec(s.dt), vip: s.fee === 1 || s.fee === 4, albumId: s.al && s.al.id ? String(s.al.id) : '',
        reason: s.reason || ''
      }));
    },
    url: async (rid) => {
      const j = await ne('song/enhance/player/url/v1', { ids: JSON.stringify([Number(rid)]), level: 'standard', encodeType: 'aac' });
      const d = j.data && j.data[0];
      if (!d || !d.url) return { needVip: true };
      return { url: d.url.replace(/^http:/, 'https:'), trial: Boolean(d.freeTrialInfo) };
    },
    lyric: async (rid) => {
      const r = await sfetch('netease', `https://music.163.com/api/song/lyric?id=${rid}&lv=-1&tv=-1`, { headers: { Referer: 'https://music.163.com/' } });
      const j = await r.json();
      // lrc 原文，tlyric 官方翻译（外语歌才有）
      return { lyric: (j.lrc && j.lrc.lyric) || '', trans: (j.tlyric && j.tlyric.lyric) || '' };
    },
    qrStart: async () => {
      const j = await ne('login/qrcode/unikey', { type: 1 });
      if (!j.unikey) throw new Error('获取二维码失败');
      return { key: j.unikey, img: await qrImage(`https://music.163.com/login?codekey=${j.unikey}`) };
    },
    qrPoll: async (key) => {
      // 直接发请求，拿到 803 时把返回的登录 Cookie 显式写进网易云会话（session.fetch 不一定自动保存）
      const csrf = await cookie('netease', '__csrf');
      const r = await sfetch('netease', `https://music.163.com/weapi/login/qrcode/client/login?csrf_token=${csrf}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: 'https://music.163.com/', Origin: 'https://music.163.com' },
        body: weapi({ key, type: 1, csrf_token: csrf })
      });
      const j = await r.json();
      const map = { 800: 'expired', 801: 'waiting', 802: 'scanned', 803: 'ok' };
      if (j.code === 803) {
        const lines = (typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : [])
          .concat(String(j.cookie || '').split(/;\s*(?=[A-Za-z_][\w-]*=)/).filter(x => /^(MUSIC_U|__csrf|MUSIC_A_T|MUSIC_R_T|NMTID)=/.test(x)));
        const jar = ses('netease').cookies;
        for (const line of lines) {
          const m = String(line).match(/^\s*([^=;\s]+)=([^;]*)/); if (!m) continue;
          try { await jar.set({ url: 'https://music.163.com/', domain: '.music.163.com', path: '/', name: m[1], value: m[2], secure: true, expirationDate: Math.floor(Date.now() / 1000) + 3600 * 24 * 30 }); } catch {}
        }
        try { await jar.flushStore(); } catch {}
        if (!(await P.netease.logged())) return { state: 'error', code: 803, msg: '手机已确认，但没有拿到登录凭证，请改用「登录」在官方页面扫码' };
      }
      return { state: map[j.code] || 'error', code: j.code, msg: j.message || ('网易云返回 ' + j.code) };
    }
  },

  qq: {
    name: 'QQ 音乐', loginUrl: 'https://y.qq.com/', hint: '点页面右上角「登录」，可用 QQ / 微信扫码，也可用 QQ 号 + 密码',
    album: async (mid) => {
      const j = await qqU({ req: { module: 'music.musichallAlbum.AlbumSongList', method: 'GetAlbumSongList', param: { albumMid: mid, albumID: 0, begin: 0, num: 200, order: 2 } } });
      const list = ((((j.req || {}).data || {}).songList) || []).map(x => x.songInfo || x);
      const cover = `https://y.qq.com/music/photo_new/T002R300x300M000${mid}.jpg`;
      const first = list[0] || {};
      return { name: (first.album && first.album.name) || '', artist: (first.singer || []).map(a => a.name).join(' / '), cover,
        tracks: list.map(s => ({ rid: s.mid, title: s.title || s.name, artist: (s.singer || []).map(a => a.name).join(' / '), album: (s.album && s.album.name) || '',
          cover, duration: s.interval || 0, vip: Boolean(s.pay && s.pay.pay_play), albumId: mid })) };
    },
    logged: async () => Boolean(await qqKey()),
    user: async () => {
      const uin = await qqUin(); if (!uin) return null;
      try {
        const r = await sfetch('qq', `https://c.y.qq.com/rsc/fcgi-bin/fcg_get_profile_homepage.fcg?format=json&cid=205360838&reqfrom=1&userid=${uin}`, { headers: { Referer: 'https://y.qq.com/' } });
        const c = ((await r.json()).data || {}).creator || {};
        return { name: c.nick || ('QQ ' + uin), avatar: c.headpic || '' };
      } catch { return { name: 'QQ ' + uin, avatar: '' }; }
    },
    search: async (kw) => {
      const j = await qqU({ req: { module: 'music.search.SearchCgiService', method: 'DoSearchForQQMusicDesktop', param: { query: kw, num_per_page: 30, page_num: 1, search_type: 0 } } });
      const list = (((j.req || {}).data || {}).body || {}).song;
      if (!(list && list.list && list.list.length)) {
        // 桌面搜索接口未登录时常返回空列表，退回到网页版搜索接口
        const r = await sfetch('qq', `https://c.y.qq.com/soso/fcgi-bin/client_search_cp?format=json&p=1&n=30&cr=1&new_json=1&w=${encodeURIComponent(kw)}`, { headers: { Referer: 'https://y.qq.com/' } });
        const t = await r.text();
        let k; try { k = JSON.parse(t.replace(/^[^{]*/, '').replace(/\)?;?\s*$/, '')); } catch { throw new Error('QQ 音乐搜索返回格式异常'); }
        const l2 = (((k.data || {}).song || {}).list) || [];
        return l2.map(s => ({
          rid: s.mid, title: s.title || s.name, artist: (s.singer || []).map(a => a.name).join(' / '), album: (s.album && s.album.name) || '',
          cover: s.album && s.album.mid ? `https://y.qq.com/music/photo_new/T002R300x300M000${s.album.mid}.jpg` : '', duration: s.interval || 0,
          vip: Boolean(s.pay && s.pay.pay_play), albumId: (s.album && s.album.mid) || ''
        }));
      }
      return ((list && list.list) || []).map(s => ({
        rid: s.mid, title: s.title || s.name, artist: (s.singer || []).map(a => a.name).join(' / '), album: (s.album && s.album.name) || '',
        cover: s.album && s.album.mid ? `https://y.qq.com/music/photo_new/T002R300x300M000${s.album.mid}.jpg` : '', duration: s.interval || 0,
        vip: Boolean(s.pay && s.pay.pay_play), albumId: (s.album && s.album.mid) || ''
      }));
    },
    url: async (rid) => {
      const uin = await qqUin();
      const j = await qqU({ req: { module: 'music.vkey.GetVkey', method: 'UrlGetVkey', param: { guid: '10000', songmid: [rid], songtype: [0], uin: uin || '0', loginflag: 1, platform: '20', filename: [`C400${rid}${rid}.m4a`] } } });
      const d = (j.req || {}).data || {};
      const purl = d.midurlinfo && d.midurlinfo[0] && d.midurlinfo[0].purl;
      if (!purl) return { needVip: true };
      const sip = (d.sip && d.sip.find(x => x.startsWith('https'))) || 'https://dl.stream.qqmusic.qq.com/';
      return { url: sip + purl };
    },
    lyric: async (rid) => {
      const r = await sfetch('qq', `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${rid}&format=json&nobase64=1&g_tk=5381`, { headers: { Referer: 'https://y.qq.com/' } });
      const j = await r.json();
      // lyric 原文，trans 官方翻译；个别接口仍返回 base64，按内容判断
      const pick = v => {
        const s = String(v || ''); if (!s) return '';
        if (/\[\d+:\d+/.test(s)) return decodeEntities(s);
        try { const d = Buffer.from(s, 'base64').toString('utf8'); return /\[\d+:\d+/.test(d) ? decodeEntities(d) : ''; } catch { return ''; }
      };
      return { lyric: pick(j.lyric), trans: pick(j.trans) };
    }
  },

  /* 波点音乐（酷我旗下）：网页登录可用；它没有公开的网页播放接口，所以只做登录和检索，播放跳转到官方页面。 */
  bodian: {
    name: '波点音乐', loginUrl: 'https://bodian.kuwo.cn/', hint: '在页面里点「登录」，可扫码，也可用手机号登录（实验性）',
    experimental: true,
    logged: async () => {
      if (!load().bodian) return false;
      const l = await ses('bodian').cookies.get({});
      return l.some(c => /kuwo|bodian/.test(c.domain) && /token|userid|uid|sid/i.test(c.name) && c.value && c.value !== '0');
    },
    user: async () => (load().bodian ? { name: '波点账号', avatar: '' } : null),
    search: async (kw) => {
      const q = new URLSearchParams({ all: kw, ft: 'music', itemset: 'web_2013', client: 'kt', pn: '0', rn: '30', rformat: 'json', encoding: 'utf8' });
      const r = await sfetch('bodian', 'https://search.kuwo.cn/r.s?' + q, { headers: { Referer: 'https://www.kuwo.cn/' } });
      const t = await r.text(); let j;
      try { j = JSON.parse(t); } catch { j = JSON.parse(t.replace(/'/g, '"')); }
      return (j.abslist || []).map(s => {
        const id = String(s.MUSICRID || s.DC_TARGETID || '').replace(/^MUSIC_/, '');
        return { rid: id, title: decodeEntities(s.SONGNAME || s.NAME), artist: decodeEntities(s.ARTIST), album: decodeEntities(s.ALBUM || ''),
          cover: s.web_albumpic_short ? 'https://img4.kuwo.cn/star/albumcover/' + s.web_albumpic_short.replace(/^\d+\//, '500/') : '',
          duration: Number(s.DURATION) || 0, external: `https://www.kuwo.cn/play_detail/${id}` };
      }).filter(s => s.rid);
    },
    url: async (rid) => ({ external: `https://www.kuwo.cn/play_detail/${rid}` }),
    lyric: async () => ({ lyric: '', trans: '' })
  },

  spotify: {
    name: 'Spotify', hint: '在 Spotify 官方页面登录，支持邮箱 + 密码，或用手机 App 授权',
    needsConfig: () => !load().spotifyClientId,
    logged: async () => Boolean(load().spotify && load().spotify.refresh_token),
    user: async () => { const j = await sp('me'); return { name: j.display_name || j.id, avatar: (j.images && j.images[0] && j.images[0].url) || '' }; },
    search: async (kw) => {
      const j = await sp('search?type=track&limit=30&q=' + encodeURIComponent(kw));
      return ((j.tracks && j.tracks.items) || []).map(s => ({
        rid: s.id, title: s.name, artist: (s.artists || []).map(a => a.name).join(' / '), album: (s.album && s.album.name) || '',
        cover: (s.album && s.album.images && s.album.images[0] && s.album.images[0].url) || '', duration: sec(s.duration_ms),
        preview: s.preview_url || '', external: (s.external_urls && s.external_urls.spotify) || `https://open.spotify.com/track/${s.id}`
      }));
    },
    /* 整首播放需要 Spotify 官方客户端（Premium），这里只用官方提供的试听片段 */
    url: async (rid) => {
      const j = await sp('tracks/' + rid);
      return j.preview_url ? { url: j.preview_url, trial: true } : { external: `https://open.spotify.com/track/${rid}` };
    },
    lyric: async () => ({ lyric: '', trans: '' })
  }
};

/* ---------- 登录窗口：在官方页面里完成扫码或账号密码登录 ---------- */
function loginWindow(p, parent) {
  const cfg = P[p];
  return new Promise((resolve) => {
    let done = false, base = null, timer = 0;
    const w = new BrowserWindow({
      width: 1080, height: 760, parent, title: `登录${cfg.name} · ${cfg.hint}`, autoHideMenuBar: true, backgroundColor: '#ffffff',
      webPreferences: { partition: PART(p), contextIsolation: true, sandbox: true, nodeIntegration: false }
    });
    w.on('page-title-updated', (e) => e.preventDefault());
    // 页面加载完后强制重绘一次，避免窗口一直停在白屏
    w.webContents.on('did-finish-load', () => { try { w.webContents.invalidate(); } catch {} });
    w.webContents.on('render-process-gone', () => { try { if (!w.isDestroyed()) w.webContents.reload(); } catch {} });
    w.webContents.setWindowOpenHandler(() => ({ action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences: { partition: PART(p), contextIsolation: true, sandbox: true } } }));
    const finish = (res) => { if (done) return; done = true; clearInterval(timer); resolve(res); if (!w.isDestroyed()) w.close(); };
    w.on('closed', () => finish({ ok: false, cancelled: true }));

    if (p === 'spotify') {
      const clientId = load().spotifyClientId;
      const verifier = b64url(crypto.randomBytes(48));
      const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
      ses('spotify').webRequest.onBeforeRequest({ urls: ['http://127.0.0.1:51730/callback/spotify*'] }, async (d, cb) => {
        cb({ cancel: true });
        const u = new URL(d.url), code = u.searchParams.get('code');
        if (!code) { finish({ ok: false, error: u.searchParams.get('error') || '授权被取消' }); return; }
        try {
          const r = await sfetch('spotify', 'https://accounts.spotify.com/api/token', {
            method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: SP_REDIRECT, client_id: clientId, code_verifier: verifier }).toString()
          });
          const j = await r.json();
          if (!j.refresh_token) throw new Error(j.error_description || j.error || '换取令牌失败');
          load().spotify = { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + j.expires_in * 1000 };
          save(); finish({ ok: true });
        } catch (e) { finish({ ok: false, error: String(e.message || e) }); }
      });
      const q = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: SP_REDIRECT, code_challenge_method: 'S256', code_challenge: challenge,
        scope: 'user-read-private user-read-email user-library-read playlist-read-private', show_dialog: 'true' });
      w.loadURL('https://accounts.spotify.com/authorize?' + q);
      return;
    }

    const check = async () => {
      if (done || w.isDestroyed()) return;
      if (p === 'bodian') {
        const l = await ses('bodian').cookies.get({});
        const sig = l.filter(c => /token|userid|uid|sid/i.test(c.name) && c.value && c.value !== '0').map(c => c.name + '=' + c.value).sort().join(';');
        if (base === null) { base = sig; return; }
        if (sig && sig !== base) { load().bodian = { at: Date.now() }; save(); finish({ ok: true }); }
        return;
      }
      if (await cfg.logged()) finish({ ok: true });
    };
    timer = setInterval(() => check().catch(() => {}), 1500);
    w.loadURL(cfg.loginUrl);
    check().catch(() => {});
  });
}

/* ---------- 音质（登录后解锁）与账号曲库导入 ----------
   音质只是"请求"的档位：账号没有对应权限时平台会自动给更低档，这里如实告知，不做任何绕过。 */
const qual = (p) => ((load().quality || {})[p]) || '';

const NE_Q = [{ id: 'standard', name: '标准' }, { id: 'higher', name: '较高' }, { id: 'exhigh', name: '极高 HQ' }, { id: 'lossless', name: '无损 SQ' }, { id: 'hires', name: 'Hi-Res' }];
P.netease.qualities = NE_Q;
P.netease.url = async (rid) => {
  const logged = await P.netease.logged();
  const want = (logged && qual('netease')) || 'standard';
  const flac = want === 'lossless' || want === 'hires';
  const j = await ne('song/enhance/player/url/v1', { ids: JSON.stringify([Number(rid)]), level: want, encodeType: flac ? 'flac' : 'aac' });
  const d = j.data && j.data[0];
  if (!d || !d.url) return { needVip: true };
  const out = { url: d.url.replace(/^http:/, 'https:'), trial: Boolean(d.freeTrialInfo) };
  const idx = (x) => NE_Q.findIndex(q => q.id === x);
  if (d.level && idx(d.level) >= 0 && idx(d.level) < idx(want)) out.downgraded = NE_Q[idx(d.level)].name;
  return out;
};

const QQ_Q = [
  { id: '128', name: '标准 128k', f: (m) => `M500${m}${m}.mp3` },
  { id: '320', name: 'HQ 320k', f: (m) => `M800${m}${m}.mp3` },
  { id: 'flac', name: 'SQ 无损', f: (m) => `F000${m}${m}.flac` }
];
P.qq.qualities = QQ_Q.map(({ id, name }) => ({ id, name }));
P.qq.url = async (rid) => {
  const uin = await qqUin();
  const logged = await P.qq.logged();
  const want = (logged && qual('qq')) || '128';
  const start = Math.max(0, QQ_Q.findIndex(q => q.id === want));
  const tries = QQ_Q.slice(0, start + 1).reverse().map(q => ({ name: q.name, file: q.f(rid) })).concat([{ name: '标准 128k', file: `C400${rid}${rid}.m4a` }]);
  for (let i = 0; i < tries.length; i++) {
    const j = await qqU({ req: { module: 'music.vkey.GetVkey', method: 'UrlGetVkey', param: { guid: '10000', songmid: [rid], songtype: [0], uin: uin || '0', loginflag: 1, platform: '20', filename: [tries[i].file] } } });
    const d = (j.req || {}).data || {};
    const purl = d.midurlinfo && d.midurlinfo[0] && d.midurlinfo[0].purl;
    if (purl) {
      const sip = (d.sip && d.sip.find(x => x.startsWith('https'))) || 'https://dl.stream.qqmusic.qq.com/';
      const out = { url: sip + purl };
      if (i > 0 && want !== '128') out.downgraded = tries[i].name;
      return out;
    }
  }
  return { needVip: true };
};

/* 网易云：weapi 失败（如 50000005）时退回明文 api，同样带登录 Cookie */
async function nePlain(api, data) {
  const r = await sfetch('netease', 'https://music.163.com/api/' + api, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Referer: 'https://music.163.com/', Origin: 'https://music.163.com' },
    body: new URLSearchParams(data).toString()
  });
  return r.json();
}
async function neBoth(api, data = {}) {
  let j = null;
  try { j = await ne(api, data); } catch {}
  if (j && j.code === 200) return j;
  const k = await nePlain(api, data);
  if (k.code !== 200) throw new Error('网易云返回错误 ' + k.code + (k.message ? '：' + k.message : ''));
  return k;
}
const neSong = (s) => {
  const al = s.al || s.album || {};
  return { rid: String(s.id), title: s.name, artist: (s.ar || s.artists || []).map(a => a.name).join(' / '), album: al.name || '',
    cover: al.picUrl ? al.picUrl.replace(/^http:/, 'https:') + '?param=400y400' : '', duration: sec(s.dt || s.duration),
    vip: s.fee === 1 || s.fee === 4, albumId: al.id ? String(al.id) : '' };
};
P.netease.lib = {
  playlists: async () => {
    const acc = await neBoth('w/nuser/account/get', {}).catch(() => neBoth('nuser/account/get', {}));
    const uid = (acc.account && acc.account.id) || (acc.profile && acc.profile.userId);
    if (!uid) throw new Error('读取网易云账号失败，请重新登录');
    const j = await neBoth('user/playlist', { uid: String(uid), limit: 1000, offset: 0, includeVideo: true });
    const list = (j.playlist || []).map(l => ({ id: String(l.id), name: l.name, count: l.trackCount || 0, own: String(l.userId) === String(uid), liked: l.specialType === 5 }));
    const liked = list.find(l => l.liked) || null;
    return { liked, playlists: list.filter(l => l !== liked) };
  },
  playlist: async (id) => {
    const j = await neBoth('v6/playlist/detail', { id: String(id), n: 100000, s: 8 });
    const pl = j.playlist || {};
    const ids = (pl.trackIds || []).map(x => x.id);
    let songs = pl.tracks || [];
    const have = new Set(songs.map(s => s.id));
    const rest = ids.filter(i => !have.has(i));
    for (let i = 0; i < rest.length; i += 500) {
      const k = await neBoth('v3/song/detail', { c: JSON.stringify(rest.slice(i, i + 500).map(x => ({ id: x }))) });
      songs = songs.concat(k.songs || []);
    }
    const byId = new Map(songs.map(s => [s.id, s]));
    const ordered = ids.length ? ids.map(i => byId.get(i)).filter(Boolean) : songs;
    return { name: pl.name || '', tracks: ordered.map(neSong) };
  },
  liked: async () => {
    const r = await P.netease.lib.playlists();
    if (!r.liked) throw new Error('没有找到「我喜欢的音乐」');
    return P.netease.lib.playlist(r.liked.id);
  }
};

/* QQ 音乐 */
async function qqJson(url) {
  const r = await sfetch('qq', url, { headers: { Referer: 'https://y.qq.com/' } });
  const t = (await r.text()).trim();
  return JSON.parse(t.startsWith('{') ? t : t.replace(/^[^(]*\(/, '').replace(/\)\s*;?\s*$/, ''));
}
const qqSong = (s) => {
  const amid = (s.album && s.album.mid) || s.albummid || '';
  return { rid: s.mid || s.songmid, title: s.title || s.name || s.songname, artist: (s.singer || []).map(a => a.name).join(' / '),
    album: (s.album && (s.album.name || s.album.title)) || s.albumname || '',
    cover: amid ? `https://y.qq.com/music/photo_new/T002R300x300M000${amid}.jpg` : '', duration: s.interval || 0,
    vip: Boolean(s.pay && (s.pay.pay_play || s.pay.payplay)), albumId: amid };
};
P.qq.lib = {
  playlists: async () => {
    const uin = await qqUin();
    if (!uin) throw new Error('读取 QQ 音乐账号失败，请重新登录');
    const tk = gtk(await qqKey());
    const a = await qqJson(`https://c.y.qq.com/rsc/fcgi-bin/fcg_user_created_diss?hostuin=${uin}&sin=0&size=200&g_tk=${tk}&loginUin=${uin}&format=json&inCharset=utf8&outCharset=utf-8`);
    const created = (a.data && a.data.disslist) || [];
    let fav = [];
    try {
      const b = await qqJson(`https://c.y.qq.com/fav/fcgi-bin/fcg_get_profile_order_asset.fcg?ct=20&cid=205360956&userid=${uin}&reqtype=3&sin=0&ein=200&g_tk=${tk}&loginUin=${uin}&format=json`);
      fav = (b.data && b.data.cdlist) || [];
    } catch {}
    const likedRow = created.find(d => Number(d.dirid) === 201);
    return {
      liked: likedRow ? { id: String(likedRow.tid), name: '我喜欢', count: likedRow.song_cnt || 0 } : null,
      playlists: created.filter(d => d !== likedRow && d.tid).map(d => ({ id: String(d.tid), name: decodeEntities(d.diss_name), count: d.song_cnt || 0, own: true }))
        .concat(fav.map(d => ({ id: String(d.dissid), name: decodeEntities(d.dissname), count: d.songnum || 0, own: false })))
    };
  },
  playlist: async (id) => {
    const uin = await qqUin();
    const j = await qqJson(`https://c.y.qq.com/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg?type=1&json=1&utf8=1&onlysong=0&new_format=1&disstid=${encodeURIComponent(id)}&loginUin=${uin || 0}&hostUin=0&format=json&inCharset=utf8&outCharset=utf-8&platform=yqq.json&needNewCode=0`);
    const cd = (j.cdlist || [])[0];
    if (!cd) throw new Error('QQ 音乐没有返回这个歌单（可能是私密歌单）');
    return { name: decodeEntities(cd.dissname || ''), tracks: (cd.songlist || []).map(qqSong).filter(t => t.rid) };
  },
  liked: async () => {
    const r = await P.qq.lib.playlists();
    if (!r.liked) throw new Error('没有找到「我喜欢」歌单');
    return { ...(await P.qq.lib.playlist(r.liked.id)), name: '我喜欢' };
  }
};

/* Spotify（授权范围已含 user-library-read、playlist-read-private） */
async function spAll(api, max = 5000) {
  let out = [], next = api;
  while (next && out.length < max) {
    const j = await sp(next);
    if (j.error) throw new Error('Spotify：' + (j.error.message || j.error.status));
    out = out.concat(j.items || []);
    next = j.next ? j.next.replace('https://api.spotify.com/v1/', '') : null;
  }
  return out;
}
const spSong = (s) => ({ rid: s.id, title: s.name, artist: (s.artists || []).map(a => a.name).join(' / '), album: (s.album && s.album.name) || '',
  cover: (s.album && s.album.images && s.album.images[0] && s.album.images[0].url) || '', duration: sec(s.duration_ms), albumId: (s.album && s.album.id) || '' });
P.spotify.lib = {
  playlists: async () => {
    const me = await sp('me');
    const lk = await sp('me/tracks?limit=1');
    const items = await spAll('me/playlists?limit=50', 1000);
    return { liked: { id: 'liked', name: '已点赞的歌曲', count: lk.total || 0 },
      playlists: items.filter(Boolean).map(l => ({ id: l.id, name: l.name, count: (l.tracks && l.tracks.total) || (l.items && l.items.total) || 0, own: Boolean(l.owner && l.owner.id === me.id) })) };
  },
  playlist: async (id) => {
    if (id === 'liked') return P.spotify.lib.liked();
    const pl = await sp(`playlists/${encodeURIComponent(id)}?fields=name`);
    if (pl.error) throw new Error('Spotify：' + (pl.error.message || pl.error.status));
    const items = await spAll(`playlists/${encodeURIComponent(id)}/tracks?limit=100`);
    return { name: pl.name || '', tracks: items.map(i => i && (i.track || i.item)).filter(t => t && t.id && t.type !== 'episode').map(spSong) };
  },
  liked: async () => ({ name: '已点赞的歌曲', tracks: (await spAll('me/tracks?limit=50')).map(i => i.track).filter(t => t && t.id).map(spSong) })
};

async function info(p) {
  const cfg = P[p];
  let logged = false, user = null;
  try { logged = await cfg.logged(); } catch {}
  if (logged) { try { user = await cfg.user(); } catch {} }
  return { id: p, name: cfg.name, logged, user, qr: Boolean(cfg.qr), canImport: Boolean(cfg.lib), qualities: logged && cfg.qualities ? cfg.qualities : null, quality: logged ? qual(p) : '', experimental: Boolean(cfg.experimental), needsConfig: cfg.needsConfig ? cfg.needsConfig() : false };
}

function register(ipcMain, getWin) {
  const ok = (e) => /^http:\/\/localhost:\d+\//.test((e.senderFrame && e.senderFrame.url) || '');
  const plat = (p) => { if (!Object.prototype.hasOwnProperty.call(P, p)) throw new Error('未知平台：' + p); return P[p]; };
  const handle = (name, fn) => ipcMain.handle('bluem:' + name, async (e, ...a) => {
    if (!ok(e)) return { error: '拒绝访问' };
    try { return await fn(...a); } catch (err) { return { error: String((err && err.message) || err) }; }
  });
  handle('platforms', async () => Promise.all(Object.keys(P).map(info)));
  handle('login', async (p) => {
    plat(p);
    if (p === 'spotify' && !load().spotifyClientId) return { ok: false, error: '请先填写 Spotify Client ID' };
    const r = await loginWindow(p, getWin());
    return { ...r, info: await info(p) };
  });
  handle('logout', async (p) => {
    plat(p);
    const sx = ses(p);
    // 彻底清掉这个平台的登录痕迹：Cookie 逐条删除并落盘，再清本地存储、缓存和认证缓存
    try { const all = await sx.cookies.get({}); for (const c of all) { const host = (c.domain || '').replace(/^\./, ''); const url = (c.secure ? 'https://' : 'http://') + host + (c.path || '/'); try { await sx.cookies.remove(url, c.name); } catch {} } } catch {}
    try { await sx.clearStorageData(); } catch {}
    try { await sx.clearCache(); } catch {}
    try { await sx.clearAuthCache(); } catch {}
    try { await sx.cookies.flushStore(); } catch {}
    const st = load(); delete st[p]; if (st.quality) delete st.quality[p]; save();
    return info(p);
  });
  handle('qrStart', async (p) => { const c = plat(p); if (!c.qrStart) throw new Error('该平台请在登录窗口里扫码'); return c.qrStart(); });
  handle('qrPoll', async (p, key) => { const c = plat(p); const r = await c.qrPoll(String(key)); if (r.state === 'ok') r.info = await info(p); return r; });
  handle('search', async (p, kw) => {
    const c = plat(p); kw = String(kw || '').trim().slice(0, 100); if (!kw) return [];
    return (await c.search(kw)).map(t => ({ ...t, id: p + ':' + t.rid, source: p, sourceName: c.name }));
  });
  handle('recommend', async (p) => {
    const c = plat(p); if (!c.recommend) return [];
    if (!(await c.logged())) return { needLogin: true };
    return (await c.recommend()).map(t => ({ ...t, id: p + ':' + t.rid, source: p, sourceName: c.name }));
  });
  handle('album', async (p, id) => {
    const c = plat(p); if (!c.album) throw new Error('该平台暂不支持专辑页');
    const a = await c.album(String(id));
    return { ...a, tracks: a.tracks.map(t => ({ ...t, id: p + ':' + t.rid, source: p, sourceName: c.name })) };
  });
  handle('url', async (p, rid) => plat(p).url(String(rid)));
  handle('lyric', async (p, rid) => plat(p).lyric(String(rid)));
  handle('setQuality', async (p, q) => {
    const c = plat(p);
    if (!c.qualities) throw new Error('该平台不支持选择音质');
    if (!(await c.logged())) throw new Error('请先登录');
    if (!c.qualities.some(x => x.id === q)) throw new Error('未知音质');
    const s = load(); s.quality = { ...(s.quality || {}), [p]: q }; save();
    return { ok: true };
  });
  const libOf = async (p, needLogin) => { const c = plat(p); if (!c.lib) throw new Error('该平台暂不支持导入'); if (needLogin && !(await c.logged())) throw new Error('请先登录' + c.name); return c; };
  const tagLib = (p, c, r) => ({ ...r, tracks: (r.tracks || []).map(t => ({ ...t, id: p + ':' + t.rid, source: p, sourceName: c.name })) });
  handle('libPlaylists', async (p) => (await libOf(p, true)).lib.playlists());
  // 公开歌单链接：网易云 / QQ 不需要登录；Spotify 需要授权
  handle('libPlaylist', async (p, id) => { const c = await libOf(p, p === 'spotify'); return tagLib(p, c, await c.lib.playlist(String(id).slice(0, 64))); });
  handle('libLiked', async (p) => { const c = await libOf(p, true); return tagLib(p, c, await c.lib.liked()); });
  handle('getConfig', async () => ({ spotifyClientId: load().spotifyClientId || '', spotifyRedirect: SP_REDIRECT }));
  handle('setConfig', async (cfg) => {
    if (cfg && typeof cfg.spotifyClientId === 'string') load().spotifyClientId = cfg.spotifyClientId.trim().replace(/[^0-9a-zA-Z]/g, '').slice(0, 64);
    save(); return { ok: true };
  });
}

module.exports = { register };
