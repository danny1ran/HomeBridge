/* Homepage choreography (GSAP + ScrollTrigger + SplitText + Lenis). Content is complete without this file. */
(function () {
  'use strict';
  var D = RN.data, reduced = RN.reduced, hasG = !!(window.gsap && window.ScrollTrigger);
  var EASE = 'expo.out';

  /* ── stacked city cards (built here so they use the data) ── */
  var stack = document.querySelector('[data-stack]');
  var photoFor = { 'North York': 'l2', Toronto: 'l3', Mississauga: 'l1', Hamilton: 'bed', Waterloo: 'l4' };
  var PH = { bed: '1505693416388-ac5ce068fe85', l1: '1600210492486-724fe5c67fb0', l2: '1600566753086-00f18fb6b3ea', l3: '1600607687939-ce8a6c25118c', l4: '1616486338812-3dadae4b4ace' };
  if (stack) stack.innerHTML = Object.keys(D.cities).map(function (name, i) {
    var ls = D.listings.filter(function (l) { return l.city === name; }), lo = Math.min.apply(null, ls.map(function (l) { return l.price; }));
    var cs = D.campuses.filter(function (c) { return c.city === name; }).map(function (c) { return c.name; }).join(' · ');
    return '<a class="h-card" style="--i:' + i + '" href="map.html?city=' + encodeURIComponent(name) + '"><img src="' + RN.photo(PH[photoFor[name]], 1800) + '" alt=""' + (i > 1 ? ' loading="lazy"' : '') + '>' +
      '<span class="h-card__in"><span><span class="h-card__k">' + RN.esc(cs) + '</span><span class="h-card__name" style="display:block">' + RN.esc(name) + '</span>' +
      '<span class="h-card__meta" style="display:block">' + ls.length + ' sample homes · from ' + RN.money(lo) + ' a month</span></span>' +
      '<span class="h-card__go">Explore ' + RN.esc(name) + ' ' + RN.icon('right', 'ico--sm') + '</span></span></a>';
  }).join('');

  /* ── product film: four real screens, auto-advancing, click to jump ── */
  var steps = [].slice.call(document.querySelectorAll('.h-step')), shots = [].slice.call(document.querySelectorAll('.h-phone__screen img'));
  var cur = 0, filmTween = null, filmOn = false;
  function show(i) {
    cur = i;
    steps.forEach(function (s, k) { s.classList.toggle('is-on', k === i); s.querySelector('.h-step__bar i').style.transform = k < i ? 'scaleX(1)' : 'scaleX(0)'; });
    shots.forEach(function (im, k) { im.classList.toggle('is-on', k === i); });
    if (filmTween) filmTween.kill();
    if (reduced || !hasG) return;
    var bar = steps[i].querySelector('.h-step__bar i');
    filmTween = gsap.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: 4.6, ease: 'none', paused: !filmOn, onComplete: function () { show((cur + 1) % steps.length); } });
  }
  steps.forEach(function (s, k) { s.querySelector('button').addEventListener('click', function () { show(k); }); });

  // phone leans toward the pointer
  var phone = document.querySelector('[data-phone]'), wrap = document.querySelector('[data-phone-wrap]');
  if (phone && hasG && !reduced && window.matchMedia('(hover: hover)').matches) {
    var rx = gsap.quickTo(phone, 'rotationX', { duration: .8, ease: 'power3' }), ry = gsap.quickTo(phone, 'rotationY', { duration: .8, ease: 'power3' });
    wrap.addEventListener('pointermove', function (e) { var r = wrap.getBoundingClientRect(); ry(((e.clientX - r.left) / r.width - .5) * 14); rx(-((e.clientY - r.top) / r.height - .5) * 10); });
    wrap.addEventListener('pointerleave', function () { rx(0); ry(0); });
  }

  // magnetic closing button
  var mag = document.querySelector('[data-magnet]');
  if (mag && hasG && !reduced && window.matchMedia('(hover: hover)').matches) {
    var mx = gsap.quickTo(mag, 'x', { duration: .6, ease: 'power3' }), my = gsap.quickTo(mag, 'y', { duration: .6, ease: 'power3' });
    mag.parentElement.addEventListener('pointermove', function (e) { var r = mag.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); if (Math.hypot(dx, dy) < 260) { mx(dx * .3); my(dy * .3); } else { mx(0); my(0); } });
    mag.parentElement.addEventListener('pointerleave', function () { mx(0); my(0); });
  }

  if (!hasG || reduced) { show(0); return; }
  gsap.registerPlugin(ScrollTrigger);
  if (window.SplitText) gsap.registerPlugin(SplitText);

  /* ── smooth scroll, synced with ScrollTrigger ── */
  if (window.Lenis) {
    var lenis = window.RN_lenis = new Lenis({ lerp: .1, smoothWheel: true, syncTouch: false });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(function (t) { lenis.raf(t * 1000); });
    gsap.ticker.lagSmoothing(0);
    document.querySelectorAll('a[href^="#"]').forEach(function (a) { a.addEventListener('click', function (e) { var el = document.querySelector(a.getAttribute('href')); if (el) { e.preventDefault(); lenis.scrollTo(el, { offset: -20, duration: 1.4 }); } }); });
  }

  /* ── split headings into masked lines that rise ── */
  function lines(el) {
    if (!window.SplitText) return [el];
    var s = new SplitText(el, { type: 'lines', linesClass: 'line' });
    s.lines.forEach(function (ln) { var m = document.createElement('span'); m.className = 'line-mask'; ln.parentNode.insertBefore(m, ln); m.appendChild(ln); });
    return s.lines;
  }

  /* ── intro: once per session ── */
  var intro = document.querySelector('[data-intro]'), first = true;
  try { first = !sessionStorage.getItem('rn7-intro'); sessionStorage.setItem('rn7-intro', '1'); } catch (e) {}
  var heroTitle = document.querySelector('.h-hero [data-lines]');
  var heroLines = lines(heroTitle);
  var tl = gsap.timeline({ defaults: { ease: EASE } });
  if (first && intro) {
    intro.classList.add('is-on');
    var count = intro.querySelector('[data-intro-count]'), c = { v: 0 };
    tl.to(intro.querySelectorAll('path[pathLength]'), { strokeDashoffset: 0, duration: 1.1, ease: 'power2.inOut', stagger: .12 }, 0)
      .from(intro.querySelector('.intro__door'), { scale: 0, transformOrigin: '50% 100%', duration: .6, ease: 'back.out(2)' }, .7)
      .from(intro.querySelector('.intro__word'), { yPercent: 60, opacity: 0, duration: .8 }, .5)
      .to(c, { v: 100, duration: 1.4, ease: 'power2.inOut', onUpdate: function () { count.textContent = String(Math.round(c.v)).padStart(2, '0'); } }, 0)
      .to(intro, { clipPath: 'inset(0 0 100% 0)', duration: 1, ease: 'expo.inOut' }, 1.55)
      .set(intro, { display: 'none' });
    setTimeout(function () { intro.style.display = 'none'; }, 4000); // never block the page
  }
  var t0 = first ? 1.75 : .1;
  tl.from('.h-hero__film', { scale: 1.12, duration: 2.4, ease: 'expo.out' }, Math.max(0, t0 - .4))
    .from(heroLines, { yPercent: 110, duration: 1.3, stagger: .1 }, t0)
    .from('.h-hero [data-fade]', { y: 24, opacity: 0, duration: 1.1, stagger: .1 }, t0 + .35)
    .from('.h-hero__scroll', { opacity: 0, duration: .8 }, t0 + .8);

  /* ── section headings rise as they enter ── */
  document.querySelectorAll('main [data-lines]').forEach(function (el) {
    if (el === heroTitle) return;
    gsap.from(lines(el), { yPercent: 110, duration: 1.2, ease: EASE, stagger: .08, scrollTrigger: { trigger: el, start: 'top 85%' } });
  });
  document.querySelectorAll('main section:not(.h-hero) [data-fade]').forEach(function (el) {
    gsap.from(el, { y: 30, opacity: 0, duration: 1.1, ease: EASE, scrollTrigger: { trigger: el, start: 'top 88%' } });
  });

  /* ── film: phone rises in, chapters run only while visible ── */
  gsap.from('.h-phone', { y: 120, rotationX: 18, opacity: 0, duration: 1.6, ease: EASE, scrollTrigger: { trigger: '.h-film', start: 'top 70%' } });
  gsap.from('.h-step', { y: 30, opacity: 0, duration: 1, stagger: .08, ease: EASE, scrollTrigger: { trigger: '.h-steps', start: 'top 85%' } });
  show(0);
  ScrollTrigger.create({ trigger: '.h-film', start: 'top 60%', end: 'bottom 30%', onToggle: function (st) { filmOn = st.isActive; if (filmTween) { if (filmOn) filmTween.play(); else filmTween.pause(); } } });

  /* ── statement: words fill in with scroll ── */
  var say = document.querySelector('[data-words]');
  if (say && window.SplitText) {
    var words = new SplitText(say, { type: 'words', wordsClass: 'w' }).words;
    gsap.fromTo(words, { opacity: .14 }, { opacity: 1, stagger: .05, ease: 'none', scrollTrigger: { trigger: say, start: 'top 80%', end: 'bottom 45%', scrub: true } });
  }

  /* ── stacked cards: earlier cards sink as the next one covers them ── */
  var cards = gsap.utils.toArray('.h-card');
  cards.forEach(function (card, i) {
    gsap.from(card.querySelector('img'), { scale: 1.25, ease: 'none', scrollTrigger: { trigger: card, start: 'top bottom', end: 'top 20%', scrub: true } });
    if (i === cards.length - 1) return;
    gsap.to(card, { scale: .93, filter: 'brightness(.72)', ease: 'none', scrollTrigger: { trigger: cards[i + 1], start: 'top 65%', end: 'top ' + (90 + i * 14) + 'px', scrub: true } });
  });

  /* ── marquee speeds up with scroll velocity ── */
  var track = document.querySelector('[data-marquee]');
  if (track) ScrollTrigger.create({ trigger: track, start: 'top bottom', end: 'bottom top', onUpdate: function (st) { track.style.animationDuration = Math.max(12, 38 - Math.abs(st.getVelocity()) / 60) + 's'; } });

  window.addEventListener('load', function () { ScrollTrigger.refresh(); });
})();
