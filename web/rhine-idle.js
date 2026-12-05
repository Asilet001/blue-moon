'use strict';
/* 待机画面 + 页面水印（参考 UI3 / UI_2~1 两段待机录屏，用 CSS 复刻，不播放视频）。
   - 45 秒无操作进入待机：蓝色圆圈转场盖屏 → 待机画面；
     两种待机样式每 20 秒交替：EQUIP 风格（白底、灰色斜体大字、斜切青蓝色带）
     和 夜间风格（深海军蓝底、白色剪影、青色光效与扩散圆环）。
   - 任意按键 / 点击 / 明显移动鼠标退出：斜条交错揭开回到原页面。
   - 横屏各页面加 EQUIP 式灰色斜体大字水印（DISCOVER / LIBRARY / MY BLUEM / NOW PLAYING）。
   不改 app.js 和 rhine-layout.js。 */
(() => {
  const IDLE_MS = 45000, SWAP_MS = 20000;
  const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const reduced = () => (typeof prefs !== 'undefined' && prefs.reduced) || document.body.classList.contains('reduced')
    || (window.motion && typeof motion.reduced === 'function' && motion.reduced());
  const app = document.getElementById('app');

  /* ---------- 页面水印 ---------- */
  const marks = { home: 'DISCOVER', player: 'NOW PLAYING', profile: 'MY BLUEM', library: 'LIBRARY' };
  const mark = make('<div id="rh-mark" class="rh-only" aria-hidden="true"><b></b><i class="m-band m1"></i><i class="m-band m2"></i></div>');
  app.prepend(mark);
  function updateMark() {
    const s = document.body.dataset.scene || (typeof scene !== 'undefined' ? scene : '');
    const word = marks[s] || '';
    const b = mark.querySelector('b');
    if (b.textContent === word) return;
    b.textContent = word;
    mark.dataset.scene = s;
    if (!reduced()) { mark.classList.remove('m-in'); void mark.offsetWidth; mark.classList.add('m-in'); }
  }
  new MutationObserver(updateMark).observe(document.body, { attributes: true, attributeFilter: ['data-scene'] });
  setInterval(updateMark, 1000);
  updateMark();

  /* ---------- 待机画面 ---------- */
  const idle = make(`
    <div id="rh-idle" hidden aria-hidden="true" data-style="equip">
      <section class="ri-equip">
        <i class="ri-band b1"></i><i class="ri-band b2"></i><i class="ri-band b3"></i>
        <b class="ri-mark">STANDBY</b>
        <img class="ri-logo" src="art/p3r-logo.png" alt="">
        <div class="ri-clock"><strong class="ri-time"></strong><span class="ri-date"></span></div>
        <div class="ri-card"><img class="ri-cover" alt=""><div class="ri-meta"><small>NOW PLAYING</small><strong class="ri-title"></strong><span class="ri-artist"></span></div></div>
      </section>
      <section class="ri-night">
        <i class="ri-ring"></i><i class="ri-ring r2"></i><i class="ri-ring r3"></i>
        <i class="ri-glow"></i>
        <img class="ri-sil" src="art/protagonist.webp" alt="">
        <b class="ri-word">DARK HOUR</b>
        <div class="ri-clock"><strong class="ri-time"></strong><span class="ri-date"></span></div>
        <div class="ri-meta ri-meta-n"><small>NOW PLAYING</small><strong class="ri-title"></strong><span class="ri-artist"></span></div>
      </section>
      <small class="ri-hint">按任意键或点击屏幕继续</small>
      <div class="ri-in"><i class="c1"></i><i class="c2"></i></div>
      <div class="ri-out"><i></i><i></i><i></i><i></i></div>
    </div>`);
  document.body.append(idle);

  const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  function fill() {
    const d = new Date();
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const date = `${d.getMonth() + 1}/${d.getDate()} ${days[d.getDay()]}`;
    idle.querySelectorAll('.ri-time').forEach(e => { if (e.textContent !== time) e.textContent = time; });
    idle.querySelectorAll('.ri-date').forEach(e => { if (e.textContent !== date) e.textContent = date; });
    const t = (typeof current !== 'undefined' && current) || null;
    const title = t ? (t.title || t.name || '未知曲目') : '尚未播放';
    const artist = t ? (t.artist || t.artistName || t.album || '') : 'BLUEM · ENDLESS MUSIC';
    idle.querySelectorAll('.ri-title').forEach(e => { e.textContent = title; });
    idle.querySelectorAll('.ri-artist').forEach(e => { e.textContent = artist; });
    const cover = document.getElementById('cover');
    const img = idle.querySelector('.ri-cover');
    if (cover && cover.src && img.src !== cover.src) img.src = cover.src;
  }

  let state = 'off', idleTimer = 0, swapTimer = 0, clockTimer = 0, phaseTimer = 0, lastX = null, lastY = null;
  const canIdle = () => document.body.dataset.scene !== 'splash' && !document.body.classList.contains('booting')
    && document.visibilityState === 'visible';

  function arm() { clearTimeout(idleTimer); idleTimer = setTimeout(enter, IDLE_MS); }

  function enter() {
    if (state !== 'off') return;
    if (!canIdle()) { arm(); return; }
    state = 'entering';
    fill();
    idle.dataset.style = 'equip';
    idle.hidden = false;
    idle.className = '';
    clockTimer = setInterval(fill, 1000);
    if (reduced()) { idle.classList.add('on'); state = 'on'; startSwap(); return; }
    void idle.offsetWidth;
    idle.classList.add('entering');           /* 浅蓝圆 → 深靛圆从中心放大盖屏 */
    phaseTimer = setTimeout(() => {
      idle.classList.remove('entering');
      idle.classList.add('on', 'reveal');     /* 深靛色退去，露出待机画面 */
      state = 'on';
      startSwap();
      phaseTimer = setTimeout(() => idle.classList.remove('reveal'), 700);
    }, 620);
  }

  function startSwap() {
    clearInterval(swapTimer);
    swapTimer = setInterval(() => {
      if (state !== 'on') return;
      const next = idle.dataset.style === 'equip' ? 'night' : 'equip';
      if (reduced()) { idle.dataset.style = next; return; }
      idle.classList.remove('swap'); void idle.offsetWidth; idle.classList.add('swap');
      setTimeout(() => { idle.dataset.style = next; }, 380);   /* 斜条盖满时切换样式 */
      setTimeout(() => idle.classList.remove('swap'), 900);
    }, SWAP_MS);
  }

  function leave() {
    if (state === 'off' || state === 'leaving') return;
    clearTimeout(phaseTimer); clearInterval(swapTimer); clearInterval(clockTimer);
    const done = () => { idle.hidden = true; idle.className = ''; state = 'off'; arm(); };
    if (reduced()) { done(); return; }
    state = 'leaving';
    idle.classList.remove('entering', 'reveal', 'swap');
    void idle.offsetWidth;
    idle.classList.add('leaving');            /* 斜条交错盖屏，再整体淡出露出原页面 */
    phaseTimer = setTimeout(done, 820);
  }

  function activity(e) {
    if (e.type === 'pointermove') {
      if (lastX !== null && Math.abs(e.clientX - lastX) + Math.abs(e.clientY - lastY) < 10 && state !== 'off') return;
      lastX = e.clientX; lastY = e.clientY;
    }
    if (state === 'off') { arm(); return; }
    if (state === 'entering' || state === 'on') {
      if (e.type === 'pointerdown' || e.type === 'keydown') { e.preventDefault(); e.stopPropagation(); }
      leave();
    }
  }
  ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(ev =>
    window.addEventListener(ev, activity, { capture: true, passive: ev !== 'pointerdown' && ev !== 'keydown' }));
  /* 唤醒时吞掉那一次点击，避免误点到下面的按钮 */
  idle.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') clearTimeout(idleTimer); else if (state === 'off') arm(); });

  window.rhIdle = { enter, leave };   /* 调试用：控制台输入 rhIdle.enter() 可立即预览 */
  arm();
})();
