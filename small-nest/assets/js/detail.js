/* Home detail page: drawings, facts, location, reviews and the three-step viewing booking. */
(function () {
  'use strict';
  var root = document.querySelector('[data-detail]');
  if (!root) return;
  var id = new URLSearchParams(location.search).get('id');
  var l = RN.byId(id) || RN.byId(1);
  var $ = function (s) { return root.querySelector(s); };
  var c = RN.campus(l.campus), dist = RN.distToCampus(l), A = RN.answers();
  document.title = l.title + ' · RabbitNest';

  /* head */
  $('[data-kicker]').textContent = l.type + ' · ' + l.city;
  $('[data-title]').textContent = l.title;
  var m = RN.match(l, A);
  $('[data-meta]').innerHTML = '<span class="tag">Sample</span>' +
    (c ? '<span class="tag">' + RN.icon('cap', 'ico--sm') + (dist < 1 ? 'Under 1 km' : dist.toFixed(1) + ' km') + ' to ' + RN.esc(c.name) + '</span>' : '') +
    (A && m.ok ? '<span class="tag tag--navy">' + RN.icon('check', 'ico--sm') + 'Fits your answers</span>' : '');
  var saveBtn = document.querySelector('[data-save-btn]'); saveBtn.setAttribute('data-save', l.id); RN.paintSaved();
  document.querySelector('[data-share]').addEventListener('click', function () {
    var url = location.href;
    if (navigator.share) navigator.share({ title: l.title, url: url }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { RN.toast('Link copied'); }, function () { RN.toast('Copy the address bar to share'); });
  });

  /* photo gallery (illustrative) + lightbox */
  var gal = document.querySelector('[data-gallery]');
  gal.innerHTML = l.photos.map(function (pid, i) { return '<button type="button"' + (i === 0 ? ' class="gallery__main"' : '') + ' data-photo="' + pid + '" aria-label="Open photo ' + (i + 1) + '"><img src="' + RN.photo(pid, i ? 800 : 1600) + '" alt=""' + (i ? ' loading="lazy"' : ' fetchpriority="high"') + '></button>'; }).join('') +
    '<span class="tag tag--on-img gallery__note" style="top:auto">Illustrative photos</span>';
  gal.addEventListener('click', function (e) {
    var b = e.target.closest('[data-photo]'); if (!b) return;
    var box = document.createElement('div'); box.className = 'lightbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Photo');
    box.innerHTML = '<img src="' + RN.photo(b.getAttribute('data-photo'), 2000) + '" alt=""><button type="button" class="icon-btn" aria-label="Close">' + RN.icon('x') + '</button>';
    document.body.appendChild(box); box.querySelector('button').focus();
    function close() { box.remove(); b.focus(); document.removeEventListener('keydown', esc); }
    function esc(ev) { if (ev.key === 'Escape') close(); }
    box.addEventListener('click', function (ev) { if (ev.target === box || ev.target.closest('button')) close(); });
    document.addEventListener('keydown', esc);
  });
  $('[data-plan]').innerHTML = RN.plan(l, 640, 440);

  /* facts */
  var avail = new Date(l.available + 'T12:00:00').toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' });
  var facts = [['home', 'Rent', RN.money(l.price) + ' / month'], ['bed', 'Space', l.type === 'Studio' ? 'Studio' : RN.beds(l) + (l.type === 'Shared room' ? ', shared' : '')], ['bath', 'Bathroom', RN.baths(l)], ['calendar', 'Available', avail]];
  $('[data-facts]').innerHTML = facts.map(function (f) { return '<div class="fact"><span class="disc disc--sm">' + RN.icon(f[0], 'ico--sm') + '</span><span><span class="fact__k small muted">' + f[1] + '</span><strong class="fact__v">' + RN.esc(f[2]) + '</strong></span></div>'; }).join('');
  $('[data-about]').textContent = l.about;
  $('[data-host]').innerHTML = RN.icon('user', 'ico--sm') + '<span>' + RN.esc(l.host) + ' · <span class="muted">not verified by RabbitNest</span></span>';
  $('[data-amen]').innerHTML = l.amenities.map(function (k) { var a = RN.AMEN[k]; return a ? '<li>' + RN.icon(a[0]) + '<span>' + RN.esc(a[1]) + '</span></li>' : ''; }).join('');

  /* location: a real map of the area, the campus and nearby demand */
  var note = (c ? 'About ' + (dist < 1 ? 'under 1' : dist.toFixed(1)) + ' km from ' + c.name + ' in a straight line. ' : '') + 'The circle shows the area, not the address.';
  $('[data-loc-note]').textContent = note;
  if (window.maplibregl) {
    try {
      var lm = new maplibregl.Map({ container: $('[data-loc]'), style: 'https://tiles.openfreemap.org/styles/liberty', center: l.at, zoom: 13.2, attributionControl: false, cooperativeGestures: true });
      lm.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      lm.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
      lm.on('load', function () {
        var ring = function (at, km) { var pts = [], k = Math.cos(at[1] * Math.PI / 180); for (var i = 0; i <= 64; i++) { var a = i / 64 * Math.PI * 2; pts.push([at[0] + Math.cos(a) * km / (111 * k), at[1] + Math.sin(a) * km / 111]); } return pts; };
        lm.addSource('area', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring(l.at, 0.5)] } } });
        lm.addLayer({ id: 'area-f', type: 'fill', source: 'area', paint: { 'fill-color': '#18304B', 'fill-opacity': 0.14 } });
        lm.addLayer({ id: 'area-l', type: 'line', source: 'area', paint: { 'line-color': '#18304B', 'line-width': 1.5 } });
        var el = document.createElement('div'); el.className = 'mk-pin'; el.style.pointerEvents = 'none'; el.innerHTML = '<span class="num">' + RN.money(l.price) + '</span>';
        new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(l.at).addTo(lm); el.setAttribute('aria-hidden', 'true'); el.removeAttribute('aria-label');
        if (c) {
          var ce = document.createElement('div'); ce.className = 'mk-campus'; ce.innerHTML = '<span class="mk-campus__ic">' + RN.icon('cap', 'ico--sm') + '</span><span class="mk-campus__t">' + RN.esc(c.short) + '</span>';
          new maplibregl.Marker({ element: ce, anchor: 'left', offset: [-13, 0] }).setLngLat(c.at).addTo(lm); ce.setAttribute('aria-hidden', 'true'); ce.removeAttribute('aria-label');
          lm.fitBounds([[Math.min(l.at[0], c.at[0]), Math.min(l.at[1], c.at[1])], [Math.max(l.at[0], c.at[0]), Math.max(l.at[1], c.at[1])]], { padding: 80, maxZoom: 14.5, duration: 0 });
        }
      });
    } catch (e) {}
  }

  /* reviews */
  var R = l.reviews, rev = $('[data-reviews]');
  function stars(n) { var s = ''; for (var k = 1; k <= 5; k++) s += '<svg class="ico ico--sm star' + (k <= Math.round(n) ? ' on' : '') + '" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.5z"/></svg>'; return s; }
  if (R) {
    $('[data-rev-score]').innerHTML = '<span class="score"><strong class="num">' + R.rating.toFixed(1) + '</strong><span class="stars" aria-label="' + R.rating + ' out of 5">' + stars(R.rating) + '</span><span class="small muted">' + R.count + ' reviews</span></span>';
    rev.innerHTML = '<p class="small muted rev__note">' + RN.icon('info', 'ico--sm') + 'Sample reviews for this preview. In the live product this shows the address’s real Google reviews.</p><ul class="revs">' +
      R.items.map(function (r) { return '<li class="rev"><div class="rev__top"><span class="rev__av">' + RN.esc(r[0].charAt(0)) + '</span><strong>' + RN.esc(r[0]) + '</strong><span class="stars" aria-label="' + r[1] + ' out of 5">' + stars(r[1]) + '</span></div><p>' + RN.esc(r[2]) + '</p></li>'; }).join('') + '</ul>';
  } else {
    rev.innerHTML = '<div class="rev-empty">' + RN.icon('star') + '<div><strong>No Google reviews found for this home yet</strong><p class="small muted">New listings often have none. Ask the landlord for a reference from a past tenant, and see the home live before you decide.</p></div></div>';
  }

  /* booking: choose → review → done */
  document.querySelector('[data-price]').textContent = RN.money(l.price);
  document.querySelector('[data-bar-price]').textContent = RN.money(l.price);
  var body = document.querySelector('[data-book-body]');
  var tz = RN.tz(), mode = A && A.view === 'person' ? 'person' : 'virtual', pick = null, day = null;
  var slots = l.slots.map(function (s) { return RN.torontoTime(s[0], s[1]); }).filter(function (d) { return d > new Date(); });
  var mine = RN.read('rn7-viewings', []).filter(function (v) { return v.id === l.id; })[0];

  function tzLabel(z) { var f = RN.ZONES.filter(function (x) { return x[0] === z; })[0]; return f ? f[1] : z.replace(/_/g, ' '); }
  function zoneOptions() {
    var list = RN.ZONES.slice(); if (!list.some(function (z) { return z[0] === tz; })) list.unshift([tz, tz.replace(/_/g, ' ')]);
    return list.map(function (z) { return '<option value="' + z[0] + '"' + (z[0] === tz ? ' selected' : '') + '>' + RN.esc(z[1]) + ' time</option>'; }).join('');
  }
  function stepChoose() {
    if (mine) return stepDone(true);
    var days = [], seen = {};
    slots.forEach(function (d) { var k = RN.dayIn(d, tz); if (!seen[k]) { seen[k] = 1; days.push(k); } });
    if (!day || days.indexOf(day) === -1) day = days[0];
    var times = slots.filter(function (d) { return RN.dayIn(d, tz) === day; });
    body.innerHTML =
      '<div class="seg2" role="radiogroup" aria-label="Viewing type">' +
      '<button type="button" role="radio" data-mode="virtual" aria-checked="' + (mode === 'virtual') + '">' + RN.icon('video', 'ico--sm') + ' Virtual</button>' +
      '<button type="button" role="radio" data-mode="person" aria-checked="' + (mode === 'person') + '">' + RN.icon('door', 'ico--sm') + ' In person</button></div>' +
      '<label class="book__tz"><span class="small muted">Times shown in</span><select class="select" data-tz>' + zoneOptions() + '</select></label>' +
      (days.length ? '<div class="days" role="tablist" aria-label="Day">' + days.map(function (d) { var p = d.split(', '); return '<button type="button" role="tab" class="day" data-day="' + RN.esc(d) + '" aria-selected="' + (d === day) + '"><span>' + RN.esc(p[0]) + '</span><strong>' + RN.esc(p[1] || '') + '</strong></button>'; }).join('') + '</div>' +
        '<div class="times">' + times.map(function (d) { var k = d.getTime(); return '<button type="button" class="time" data-time="' + k + '" aria-pressed="' + (pick === k) + '"><strong class="num">' + RN.timeIn(d, tz) + '</strong>' + (tz !== 'America/Toronto' ? '<span class="small muted num">' + RN.timeIn(d, 'America/Toronto') + ' in Toronto</span>' : '') + '</button>'; }).join('') + '</div>'
        : '<p class="small muted">No times this week. Check back soon.</p>') +
      '<button type="button" class="btn btn--block" data-next' + (pick ? '' : ' disabled') + '>Continue</button>' +
      '<p class="small muted book__fine">No payment. Nothing is sent in this preview.</p>';
    body.querySelectorAll('[data-mode]').forEach(function (b) { b.addEventListener('click', function () { mode = b.getAttribute('data-mode'); stepChoose(); }); });
    body.querySelector('[data-tz]').addEventListener('change', function (e) { tz = e.target.value; RN.setTz(tz); stepChoose(); });
    body.querySelectorAll('[data-day]').forEach(function (b) { b.addEventListener('click', function () { day = b.getAttribute('data-day'); pick = null; stepChoose(); }); });
    body.querySelectorAll('[data-time]').forEach(function (b) { b.addEventListener('click', function () { pick = +b.getAttribute('data-time'); stepChoose(); body.querySelector('[data-next]').focus(); }); });
    body.querySelector('[data-next]').addEventListener('click', stepReview);
  }
  function stepReview() {
    var d = new Date(pick);
    body.innerHTML = '<div class="sum">' +
      '<div class="sum__row">' + RN.icon(mode === 'virtual' ? 'video' : 'door', 'ico--sm') + '<span>' + (mode === 'virtual' ? 'Virtual viewing (video call)' : 'In-person viewing') + '</span></div>' +
      '<div class="sum__row">' + RN.icon('clock', 'ico--sm') + '<span><strong>' + RN.dayIn(d, tz) + ', ' + RN.timeIn(d, tz) + '</strong><span class="small muted"> ' + RN.esc(tzLabel(tz)) + ' time</span>' + (tz !== 'America/Toronto' ? '<br><span class="small muted">' + RN.dayIn(d, 'America/Toronto') + ', ' + RN.timeIn(d, 'America/Toronto') + ' for the landlord in Toronto</span>' : '') + '</span></div>' +
      '<div class="sum__row">' + RN.icon('home', 'ico--sm') + '<span>' + RN.esc(l.title) + '</span></div></div>' +
      '<label class="agree"><input type="checkbox" data-agree> <span class="small">I understand RabbitNest does not verify landlords and I will not pay before reading the lease.</span></label>' +
      '<button type="button" class="btn btn--accent btn--block" data-confirm disabled>Request this viewing</button>' +
      '<button type="button" class="btn btn--ghost btn--block" data-back>Change time</button>';
    var ag = body.querySelector('[data-agree]'), cf = body.querySelector('[data-confirm]');
    ag.addEventListener('change', function () { cf.disabled = !ag.checked; });
    cf.addEventListener('click', function () {
      var v = RN.read('rn7-viewings', []).filter(function (x) { return x.id !== l.id; });
      mine = { id: l.id, at: pick, mode: mode, tz: tz }; v.push(mine); RN.write('rn7-viewings', v); stepDone(false);
    });
    body.querySelector('[data-back]').addEventListener('click', stepChoose);
  }
  function stepDone(existing) {
    var d = new Date(mine.at);
    body.innerHTML = '<div class="done' + (existing ? '' : ' done--new') + '"><span class="done__mark">' + RN.icon('check', 'ico--lg') + '</span>' +
      '<strong>' + (existing ? 'You have a viewing here' : 'Viewing requested') + '</strong>' +
      '<p class="small">' + RN.dayIn(d, mine.tz) + ', ' + RN.timeIn(d, mine.tz) + ' · ' + (mine.mode === 'virtual' ? 'Virtual' : 'In person') + '</p>' +
      '<p class="small muted">This is a preview, so nothing was sent to a landlord.</p></div>' +
      '<a class="btn btn--block" href="map.html">Back to the map</a>' +
      '<button type="button" class="btn btn--ghost btn--block" data-cancel>Cancel this viewing</button>';
    body.querySelector('[data-cancel]').addEventListener('click', function () {
      RN.write('rn7-viewings', RN.read('rn7-viewings', []).filter(function (x) { return x.id !== l.id; }));
      mine = null; pick = null; stepChoose(); RN.toast('Viewing cancelled. The time is free again.');
    });
  }
  stepChoose();

  /* phone: a bottom bar until the booking card is on screen */
  var bar = document.querySelector('[data-bookbar]');
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { bar.classList.toggle('is-off', es[0].isIntersecting); }).observe(document.querySelector('[data-book]'));
})();
