/* Concrete scene timelines, in milliseconds. Reference: 106.7–111.5, 119–123,
   131.1–138.5, 143.03–144.5 and 164.2–166 seconds of BV1USMtzwEpP. */
const motion = (() => {
  const active = new Set();
  const ease = 'cubic-bezier(.18,.64,.28,1)';
  const reduced = () => document.body.classList.contains('reduced') || matchMedia('(prefers-reduced-motion:reduce)').matches;
  const elements = selector => typeof selector === 'string' ? [...document.querySelectorAll(selector)] : [selector];
  function animate(selector, frames, duration, delay=0, options={}) {
    return elements(selector).map(element => {
      const animation = element.animate(frames, {duration:reduced()?1:duration, delay:reduced()?0:delay, easing:ease, fill:'backwards', ...options});
      active.add(animation);
      animation.addEventListener('finish', () => active.delete(animation), {once:true});
      animation.addEventListener('cancel', () => active.delete(animation), {once:true});
      return animation;
    });
  }
  function cancel() { for (const animation of active) animation.cancel(); active.clear(); }
  function fade(selector, duration, delay=0) { return animate(selector, [{opacity:0},{opacity:1}], duration, delay); }
  function slide(selector, from, duration, delay=0) { return animate(selector, [{transform:from},{transform:'none'}], duration, delay); }
  function ink(selector, delay=0, duration=400) {
    return animate(selector, [{clipPath:'inset(0 100% 0 -12px)'},{clipPath:'inset(-12px -12px -12px -12px)'}], duration, delay);
  }
  function rows(selector, delay=0) {
    elements(selector).forEach((row,index) => {
      const at = delay + Math.min(index,11)*95;
      const bar = row.querySelector('.song-text');
      slide(bar, 'translateX(-40px)', 420, at);
      fade(row.querySelector('.song-text strong'), 260, at+140);
      fade(row.querySelector('.song-text small'), 280, at+200);
      const cover = row.querySelector('.row-art');
      if(cover) { slide(cover,'translateX(-40px)',420,at); fade(cover,350,at); }
      fade(row.querySelector('.heart'),360,at+520);
      fade(row.querySelector('.more'),360,at+620);
    });
  }
  function capsule(delay=0) {
    animate('#island rect', [{strokeDasharray:'0 112'},{strokeDasharray:'100 12'}], 1100, delay, {easing:'linear'});
  }
  function navigation(first) {
    slide('#bottom-nav','translateX(-112%)',800,100);
    fade('#bottom-nav button',400,500);
    // The small block at the right stretches left before its cover/text appear.
    ink('#mini-player',first?1250:180,first?950:550);
    animate('#mini-player', [{transform:'translateX(84%)'},{transform:'none'}],first?1100:650,first?1300:200);
    ink('#mini-cover',first?1600:250,450);
    fade('#mini-open span, #mini-play, #mini-player .show-queue',500,first?2050:500);
  }
  function intro() {
    animate('.moon', [
      {transform:'translate(76%,98%) rotate(165deg)'},
      {transform:'translate(0,0) rotate(165deg)'}
    ],1600,200);
    animate('.brand-shutter', [
      {width:'100%',transform:'translateX(110%)',offset:0},
      {width:'100%',transform:'translateX(0)',offset:.47},
      {width:'7.7%',transform:'translateX(0)',offset:1}
    ],1450,80);
    animate('.brand', [{clipPath:'inset(0 0 0 100%)'},{clipPath:'inset(0 0 0 0)'}],900,600);
    ink('.splash-actions button',200,1000);
    fade('.splash-actions button span',800,800);
    fade('.splash-caption',450,1700);
  }
  function home(from) {
    const first = from === 'splash';
    slide('.searchbar','translateX(-112%)',750);
    ink('#search-ribbon',0,700);
    fade('.searchbar input, .searchbar button',450,300);
    document.querySelectorAll('.recommend').forEach((card,i) => {
      slide(card,'translateX(-42px)',600,90+i*80);
      fade(card.querySelector('img'),450,180+i*80);
    });
    fade('.rec-message, .recommend-main small, .recommend > span, .rec-caption',450,600);
    slide('.section-heading','translateX(-32px)',520,200);
    fade('.section-heading b, .section-heading button',400,600);
    if(document.querySelector('#home').dataset.search==='results') {
      ink('#search-heading',100,450); rows('#song-list .song-row',300);
    } else rows('#song-list .song-row',240);
    navigation(first);
    capsule(first?1800:80);
  }
  function player() {
    // The source cuts to the cover and water in one frame; only the label is delayed.
    capsule(30);
    slide('#track-label','translateX(-120%)',650,540);
    fade('#track-title',400,1050);
    fade('#track-artist',400,1120);
    fade('#lyrics',500,1170);
  }
  function profile() {
    ink('.menu-cap-top',120,760);
    animate('.menu-cap-bottom', [{clipPath:'inset(0 0 0 100%)'},{clipPath:'inset(0 0 0 0)'}],850,200);
    slide('.menu-wedge','translate(105%,105%)',1000,80);
    slide('.menu-character','translateX(120%)',800,200);
    animate('.menu-word', [{transform:'translate(120%,90%) rotate(-49deg)',opacity:0},{transform:'rotate(-49deg)',opacity:1}],950,200);
    animate('.profile-top button', [{clipPath:'inset(-40% 0 -50% 100%)'},{clipPath:'inset(-40% 0 -50% 0)'}],750,220);
    fade('.profile-top img',700,450);
    fade('.profile-top strong',450,840);
    fade('.profile-top em',450,1050);
    document.querySelectorAll('.profile-menu button').forEach((button,i) => {
      slide(button,'translateX(-160%)',730,i*130);
      fade(button.querySelector('span'),420,470+i*130);
    });
    fade('#profile-back',300,950);
  }
  function enter(scene, from) {
    if(scene==='splash') intro();
    if(scene==='home') home(from);
    if(scene==='player') player();
    if(scene==='profile') profile();
    if(scene==='library') {
      slide('.library-header','translateX(-115%)',550);
      rows('#library-content .song-row',120);
      document.querySelectorAll('.playlist-card').forEach((card,i)=>slide(card,'translateX(-115%)',600,i*90));
      navigation(false); capsule();
    }
  }
  function searchOpen(onClear, onReady) {
    animate('#home-scroll',[{opacity:1},{opacity:0}],360)[0].onfinish=onClear;
    const frames = [
      {left:'4.7%',top:'9%',width:'84%',height:'2.2%',transform:'rotate(-8deg)',offset:0},
      {left:'-75%',top:'8%',width:'270%',height:'4.5%',transform:'rotate(-48deg)',offset:.35},
      {left:'-75%',top:'42%',width:'270%',height:'5.5%',transform:'rotate(54deg)',offset:.64},
      {left:'-20%',top:'16%',width:'140%',height:'9%',transform:'rotate(13deg)',offset:1}
    ];
    animate('#search-ribbon',frames,1350,0,{easing:'cubic-bezier(.42,0,.3,1)'})[0].onfinish=onReady;
    fade('#search-hints',350,1100);
  }
  function searchResults(first) {
    if(first) animate('#search-ribbon',[
      {left:'-20%',top:'16%',width:'140%',height:'9%',transform:'rotate(13deg)'},
      {left:'4.7%',top:'9%',width:'84%',height:'2.2%',transform:'rotate(-8deg)'}
    ],500);
    const delay=first?400:0;
    slide('#search-heading','translateX(-120%)',550,delay);
    fade('#search-heading span',350,delay+350);
    rows('#song-list .song-row',delay+450);
    fade('#song-list .empty',350,delay+450);
  }
  function trackChange() {
    fade('#cover',250);
    slide('#track-label','translateX(-115%)',450);
    fade('#track-title, #track-artist, #lyrics',300,240);
  }
  return {cancel, enter, searchOpen, searchResults, trackChange, reduced};
})();
