'use strict';
/* 页面转场（复刻「过场斜滑屏」「过场圆圈(蓝)」，按压缩时长）。
   rhFx.run(kind, dir, word, mid)
   - kind 'slash'：斜条盖屏 0.3s → 停 0.02s 时 mid() 换页 → 斜条交错揭开 0.45s，共约 0.8s
   - kind 'circle'：浅蓝圆 → 深靛圆盖屏（0.45s 时 mid() 换页）→ 圆环扩散 + 文字 → 浅蓝粗环开洞揭开，共约 1.4s
   dir 'fwd' 从左往右，'back' 反向。 */
(() => {
  const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const fx = make(`
    <div id="rh-fx" aria-hidden="true">
      <div class="fx-slash"><i class="fx-cover"></i><div class="fx-slats"><i></i><i></i><i></i><i></i></div><b class="fx-word"></b></div>
      <div class="fx-circ"><i class="c1"></i><i class="c2"></i><i class="ring"></i><i class="ring r2"></i><b class="fx-word"></b><i class="hole"></i><i class="edge"></i></div>
    </div>`);
  document.body.append(fx);
  let timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  function reset() { timers.forEach(clearTimeout); timers = []; fx.className = ''; }

  function run(kind, dir, word, mid) {
    reset();
    fx.querySelectorAll('.fx-word').forEach(b => { b.textContent = word || ''; });
    fx.dataset.dir = dir === 'back' ? 'back' : 'fwd';
    void fx.offsetWidth;
    let called = false;
    const swap = () => { if (!called) { called = true; try { mid(); } catch (e) { console.error(e); } } };
    if (kind === 'circle') {
      fx.classList.add('on', 'circ', 'c-cover');
      at(450, swap);
      at(450, () => fx.classList.add('c-wait'));
      at(950, () => { fx.classList.remove('c-cover', 'c-wait'); fx.classList.add('c-reveal'); });
      at(1420, reset);
    } else {
      fx.classList.add('on', 'slash', 's-cover');
      at(320, swap);
      at(330, () => { fx.classList.remove('s-cover'); fx.classList.add('s-reveal'); });
      at(820, reset);
    }
    at(2000, swap);   /* 兜底：无论如何都要换页 */
  }
  window.rhFx = { run };
})();
