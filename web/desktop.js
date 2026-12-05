'use strict';
/* 桌面端小补丁：
   1. 把「探索你的更多心动歌曲」小标题移到推荐区外面，横屏时它可以放在右栏歌曲列表上方。
      竖屏时它仍然在推荐区和列表之间，视觉上和原版一样。
   2. 鼠标滚轮在歌曲列表上纵向滚动时，改成左右翻页（原版只能手指横滑）。 */
(() => {
  const recs = document.getElementById('recommendations');
  const head = recs && recs.querySelector('.section-heading');
  if (head) recs.after(head);

  const list = document.getElementById('song-list');
  const home = document.getElementById('home');
  let last = 0;
  list.addEventListener('wheel', (e) => {
    if (home.dataset.search !== 'browse') return;
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
    if (list.scrollWidth <= list.clientWidth + 2) return;
    e.preventDefault();
    const now = Date.now();
    if (now - last < 450) return;
    last = now;
    list.scrollBy({ left: Math.sign(e.deltaY) * list.clientWidth, behavior: 'smooth' });
  }, { passive: false });
})();
