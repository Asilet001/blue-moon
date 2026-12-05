'use strict';
/* BLUEM 桌面版：隐藏系统标题栏后，用页面顶端的自定义窗口条代替。
   只在桌面版（有 BluemDesktop.win）生效；浏览器预览版不显示。 */
(function () {
  const D = window.BluemDesktop;
  if (!D || typeof D.win !== 'function') return;
  const root = document.documentElement;
  root.classList.add('frameless');

  const bar = document.createElement('div');
  bar.id = 'winbar';
  bar.innerHTML = [
    '<button type="button" id="win-min" aria-label="最小化" title="最小化"><svg viewBox="0 0 12 12"><path d="M2 6h8"/></svg></button>',
    '<button type="button" id="win-max" aria-label="最大化" title="最大化 / 还原"><svg class="i-max" viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8"/></svg><svg class="i-restore" viewBox="0 0 12 12"><rect x="2" y="4" width="6" height="6"/><path d="M4 4V2h6v6H8"/></svg></button>',
    '<button type="button" id="win-close" aria-label="关闭" title="关闭"><svg viewBox="0 0 12 12"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7"/></svg></button>'
  ].join('');
  document.body.appendChild(bar);

  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    D.win(b.id === 'win-min' ? 'min' : b.id === 'win-max' ? 'max' : 'close');
  });
  bar.addEventListener('dblclick', e => { if (!e.target.closest('button')) D.win('max'); });

  const apply = s => {
    root.classList.toggle('is-max', Boolean(s && s.maximized));
    root.classList.toggle('is-full', Boolean(s && s.fullscreen));
  };
  if (typeof D.onWinState === 'function') D.onWinState(apply);
  apply({});
})();
