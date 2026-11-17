/* The map page: a real vector map (MapLibre + OpenFreeMap), sample homes as price pins, city clusters when zoomed out,
   demand areas as soft red circles. Hover = small preview, click = the home's page.
   Arriving from the questionnaire, the camera flies over Ontario into the campus city: that flight is the loading moment. */
(function () {
  'use strict';
  var D = RN.data, A = RN.answers(), params = new URLSearchParams(location.search);
  var stage = document.querySelector('[data-stage]'), list = document.querySelector('[data-list]'), peek = document.querySelector('[data-peek]');
  if (!stage) return;
  var touch = window.matchMedia('(hover: none)').matches;
  var cityParam = D.cities[params.get('city')] ? params.get('city') : null;
  var tab = params.get('tab') || (cityParam ? 'all' : (A ? 'you' : 'all'));
  var show = { homes: true, demand: true };
  var fromStart = params.get('from') === 'start';
  var campus = A && A.campus && A.campus !== 'any' ? RN.campus(A.campus) : null;
  var hoverId = null, pinned = null, hideT = 0, zoneT = 0, map = null, ready = false, styleReady = false;
  var markers = [], clusters = [], campusMarkers = [];
  var ALL = [[-80.75, 42.95], [-78.95, 44.0]];

  function visibleHomes() {
    return D.listings.filter(function (l) {
      if (tab === 'saved') return RN.isSaved(l.id);
      if (tab === 'you') return RN.match(l, A).ok;
      return true;
    });
  }
  function boxOf(b) { return [[b[0], b[1]], [b[2], b[3]]]; }

  /* ── side list ── */
  function counts() {
    document.querySelector('[data-n-you]').textContent = A ? D.listings.filter(function (l) { return RN.match(l, A).ok; }).length : '';
    document.querySelector('[data-n-all]').textContent = D.listings.length;
    document.querySelector('[data-n-saved]').textContent = RN.saved().length || '';
  }
  function renderList() {
    var shown = visibleHomes();
    if (campus) shown.sort(function (a, b) { return RN.km(a.at, campus.at) - RN.km(b.at, campus.at); });
    else shown.sort(function (a, b) { return a.price - b.price; });
    if (!shown.length) {
      list.innerHTML = '<li class="empty">' + (tab === 'saved'
        ? '<strong>No saved homes yet</strong><p class="small muted">Tap the heart on a home to keep it here.</p>'
        : '<strong>Nothing fits every answer</strong><p class="small muted">Try a higher budget or more room types.</p><div class="empty__a"><button type="button" class="btn btn--sm btn--ghost" data-go-all>Show all homes</button><a class="btn btn--sm btn--ghost" href="start.html">Edit answers</a></div>') + '</li>';
      var ga = list.querySelector('[data-go-all]'); if (ga) ga.addEventListener('click', function () { setTab('all'); });
      return;
    }
    list.innerHTML = shown.map(function (l) {
      var d = RN.distToCampus(l), c = RN.campus(l.campus);
      return '<li class="row" data-row="' + l.id + '"><a class="row__link" href="home.html?id=' + l.id + '">' +
        '<img class="row__img" src="' + RN.photo(l.photos[0], 240) + '" alt="" loading="lazy" width="112" height="84">' +
        '<span class="row__text"><span class="row__title">' + RN.esc(l.title) + '</span>' +
        '<span class="row__price num">' + RN.money(l.price) + '<span class="muted"> / month</span></span>' +
        '<span class="row__sub small muted">' + RN.esc(l.type) + (c ? ' · ' + (d < 1 ? '<1' : d.toFixed(1)) + ' km to ' + RN.esc(c.short) : '') + '</span></span></a>' +
        '<button type="button" class="row__save" data-save="' + l.id + '" aria-pressed="' + RN.isSaved(l.id) + '" aria-label="Save ' + RN.esc(l.title) + '">' + RN.icon('heart') + '</button></li>';
    }).join('');
    list.querySelectorAll('[data-row]').forEach(function (row) {
      var id = +row.getAttribute('data-row');
      row.addEventListener('mouseenter', function () { hoverId = id; paintMarkers(); });
      row.addEventListener('mouseleave', function () { hoverId = null; paintMarkers(); });
    });
  }
  function setTab(t) {
    tab = t;
    document.querySelectorAll('[data-tab]').forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === t)); });
    renderList(); hidePeek(); paintMarkers();
  }
  document.querySelectorAll('[data-tab]').forEach(function (b) {
    b.addEventListener('click', function () { var t = b.getAttribute('data-tab'); if (t === 'you' && !A) { location.href = 'start.html'; return; } setTab(t); });
  });
  document.addEventListener('rn:saved', function () { counts(); if (tab === 'saved') setTab('saved'); });
  function chips() {
    var box = document.querySelector('[data-chips]');
    if (!A) { box.innerHTML = '<a class="panel__ask" href="start.html"><span><strong>See homes that fit you</strong><span class="small muted">Six quick questions</span></span>' + RN.icon('right', 'ico--sm') + '</a>'; return; }
    var out = ['Up to ' + RN.money(A.budget)];
    if (campus) out.push('Near ' + campus.short);
    if (A.types && A.types.length) out.push(A.types.length > 2 ? A.types.length + ' room types' : A.types.join(', '));
    box.innerHTML = out.map(function (t) { return '<span class="tag">' + RN.esc(t) + '</span>'; }).join('') + '<a class="tag tag--link" href="start.html">Edit</a>';
  }

  /* ── the map ── */
  if (!window.maplibregl) { fail(); }
  else {
    try {
      map = new maplibregl.Map({
        container: document.querySelector('[data-map]'),
        style: 'https://tiles.openfreemap.org/styles/liberty',
        bounds: fromStart ? [[-90, 41], [-74, 50]] : cityParam ? boxOf(D.cities[cityParam].box) : (campus && tab !== 'saved' ? boxOf(D.cities[campus.city].box) : ALL),
        fitBoundsOptions: { padding: 40 },
        maxBounds: [[-84, 41.2], [-75.5, 46.5]],
        minZoom: 5, maxZoom: 17, attributionControl: false, dragRotate: true, pitchWithRotate: true,
        cooperativeGestures: false,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'bottom-right');
      map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-left');
      map.on('load', onLoad);
      addMarkers();
      map.on('error', function (e) { if (!ready && e && e.error && /style|Failed to fetch/i.test(String(e.error.message))) fail(); });
    } catch (e) { if (window.console) console.error(e); fail(); }
  }
  function fail() { document.querySelector('[data-fail]').hidden = false; }

  function circle(at, km, n) {
    var pts = [], k = Math.cos(at[1] * Math.PI / 180);
    for (var i = 0; i <= (n || 64); i++) { var a = i / (n || 64) * Math.PI * 2; pts.push([at[0] + Math.cos(a) * km / (111 * k), at[1] + Math.sin(a) * km / 111]); }
    return pts;
  }

  function onLoad() {
    styleReady = true;
    // a calmer base: soften the base map's labels so homes read first
    ['poi_r1', 'poi_r7', 'poi_r20', 'poi_transit'].forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); });
    map.addSource('zones', { type: 'geojson', data: { type: 'FeatureCollection', features: D.zones.map(function (z) {
      return { type: 'Feature', properties: { id: z.id, level: z.level }, geometry: { type: 'Polygon', coordinates: [circle(z.at, z.r)] } };
    }) } });
    map.addLayer({ id: 'zones-fill', type: 'fill', source: 'zones', paint: { 'fill-color': '#B8322A', 'fill-opacity': ['interpolate', ['linear'], ['get', 'level'], 1, 0.05, 3, 0.11] } });
    map.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': '#B8322A', 'line-opacity': 0.55, 'line-width': 1.3, 'line-dasharray': [3, 2] } });
    map.on('mousemove', 'zones-fill', function (e) {
      var tg = e.originalEvent && e.originalEvent.target;
      if (touch || hoverId != null || (tg && tg.closest && tg.closest('.maplibregl-marker'))) { clearTimeout(zoneT); return; }
      map.getCanvas().style.cursor = 'pointer';
      var z = zoneById(e.features[0].properties.id);
      clearTimeout(zoneT); zoneT = setTimeout(function () { if (hoverId == null) showZone(z, e.lngLat); }, 180);
    });
    map.on('mouseleave', 'zones-fill', function () { map.getCanvas().style.cursor = ''; clearTimeout(zoneT); if (peek.dataset.kind === 'zone') hidePeek(); });
    map.on('click', 'zones-fill', function (e) {
      var z = zoneById(e.features[0].properties.id);
      if (touch) { showZone(z, e.lngLat); return; }
      map.flyTo({ center: z.at, zoom: 13.4, speed: 0.9 });
    });
    map.on('click', function (e) { if (!map.queryRenderedFeatures(e.point, { layers: ['zones-fill'] }).length) { pinned = null; hidePeek(); } });
    paintMarkers();
    if (fromStart) flyIn(); else stage.classList.add('is-live');
  }

  // homes, clusters and campuses do not wait for the tiles: they appear as soon as the map exists
  function addMarkers() {
    ready = true;
    // campuses
    D.campuses.forEach(function (c) {
      var el = document.createElement('div'); el.className = 'mk-campus';
      el.innerHTML = '<span class="mk-campus__ic">' + RN.icon('cap', 'ico--sm') + '</span><span class="mk-campus__t">' + RN.esc(c.short) + '</span>';
      campusMarkers.push({ c: c, m: new maplibregl.Marker({ element: el, anchor: 'left', offset: [-13, 0] }).setLngLat(c.at).addTo(map), el: el });
      el.removeAttribute('aria-label'); el.setAttribute('aria-hidden', 'true');
    });
    // homes
    D.listings.forEach(function (l) {
      var el = document.createElement('button'); el.type = 'button'; el.className = 'mk-pin';
      el.innerHTML = '<span class="num">' + RN.money(l.price) + '</span>';
      el.setAttribute('aria-label', l.title + ', ' + RN.money(l.price) + ' a month. Opens the home page.');
      el.addEventListener('mouseenter', function () { if (!touch) showHome(l); });
      el.addEventListener('mouseleave', function () { if (!touch) hideSoon(); });
      el.addEventListener('focus', function () { showHome(l); });
      el.addEventListener('click', function (e) { e.stopPropagation(); if (touch && pinned !== l.id) { pinned = l.id; showHome(l); return; } location.href = 'home.html?id=' + l.id; });
      markers.push({ l: l, el: el, m: new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat(l.at).addTo(map) });
      el.setAttribute('aria-label', l.title + ', ' + RN.money(l.price) + ' a month, ' + l.type + ' in ' + l.city + '. Opens the home page.');
    });
    // city clusters for the zoomed-out view
    Object.keys(D.cities).forEach(function (name) {
      var el = document.createElement('button'); el.type = 'button'; el.className = 'mk-cluster';
      el.addEventListener('click', function (e) { e.stopPropagation(); hidePeek(); map.fitBounds(boxOf(D.cities[name].box), { padding: 60, speed: 1.1 }); });
      clusters.push({ name: name, el: el, m: new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(D.cities[name].at).addTo(map) });
    });
    map.on('zoom', paintMarkers);
    map.on('move', placePeek);
    paintMarkers();
    if (!fromStart) stage.classList.add('is-live');
  }
  function zoneById(id) { return D.zones.filter(function (z) { return z.id === id; })[0]; }

  function paintMarkers() {
    if (!ready) return;
    var z = map.getZoom(), near = z >= (stage.clientWidth < 640 ? 9.5 : 10.4), shown = visibleHomes(), ids = shown.map(function (l) { return l.id; });
    markers.forEach(function (o) {
      var on = show.homes && near && ids.indexOf(o.l.id) !== -1;
      o.el.hidden = !on; o.el.classList.toggle('is-hot', hoverId === o.l.id);
    });
    clusters.forEach(function (o) {
      var inCity = shown.filter(function (l) { return l.city === o.name; });
      var on = show.homes && !near && inCity.length > 0;
      o.el.hidden = !on;
      if (on) {
        var lo = Math.min.apply(null, inCity.map(function (l) { return l.price; }));
        o.el.innerHTML = '<span class="mk-cluster__n num">' + inCity.length + '</span><span class="mk-cluster__t"><strong>' + RN.esc(o.name) + '</strong><span class="num">from ' + RN.money(lo) + '</span></span>';
        o.el.setAttribute('aria-label', o.name + ': ' + inCity.length + ' homes from ' + RN.money(lo) + '. Zoom in.');
        o.el.classList.toggle('is-hot', hoverId != null && inCity.some(function (l) { return l.id === hoverId; }));
      }
    });
    campusMarkers.forEach(function (o) { o.el.hidden = !near; });
    ['zones-fill', 'zones-line'].forEach(function (id) { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', show.demand ? 'visible' : 'none'); });
  }

  /* ── preview cards ── */
  var anchor = null;
  function showHome(l) {
    clearTimeout(hideT); clearTimeout(zoneT); hoverId = l.id; anchor = l.at;
    var d = RN.distToCampus(l), c = RN.campus(l.campus), m = RN.match(l, A);
    peek.dataset.kind = 'home';
    peek.innerHTML = '<a class="peek__media" href="home.html?id=' + l.id + '"><img src="' + RN.photo(l.photos[0], 640) + '" alt="" width="300" height="168"><span class="tag tag--on-img">Sample</span></a>' +
      '<div class="peek__body"><div class="peek__row"><a class="peek__title" href="home.html?id=' + l.id + '">' + RN.esc(l.title) + '</a>' +
      '<button type="button" class="peek__save" data-save="' + l.id + '" aria-pressed="' + RN.isSaved(l.id) + '" aria-label="Save">' + RN.icon('heart') + '</button></div>' +
      '<p class="peek__price"><strong class="num">' + RN.money(l.price) + '</strong> <span class="muted small">/ month</span></p>' +
      '<p class="small muted">' + RN.esc(l.type) + (c ? ' · ' + (d < 1 ? '<1' : d.toFixed(1)) + ' km to ' + RN.esc(c.short) : '') + '</p>' +
      (A && m.ok ? '<p class="peek__fit">' + RN.icon('check', 'ico--sm') + 'Fits your answers</p>' : '') + '<a class="btn btn--sm btn--block peek__go" href="home.html?id=' + l.id + '">View home ' + RN.icon('right', 'ico--sm') + '</a></div>';
    peek.hidden = false; RN.paintSaved(); placePeek(); paintMarkers();
    list.querySelectorAll('[data-row]').forEach(function (r) { r.classList.toggle('is-hot', +r.getAttribute('data-row') === l.id); });
  }
  function showZone(z, at) {
    clearTimeout(hideT); hoverId = null; anchor = [at.lng, at.lat];
    var near = D.listings.filter(function (l) { return RN.km(l.at, z.at) <= z.r + 0.6; }).length;
    peek.dataset.kind = 'zone';
    peek.innerHTML = '<div class="tip"><strong>' + RN.esc(z.name) + '</strong><span><i class="tip__dot"></i>' + ['', 'Busy', 'High demand', 'Very high demand'][z.level] + ' · ' + near + ' home' + (near === 1 ? '' : 's') + '</span><span class="tip__hint">Click to zoom in</span></div>';
    peek.hidden = false; placePeek();
  }
  function placePeek() {
    if (peek.hidden || !anchor || !map) return;
    var W = stage.clientWidth, H = stage.clientHeight;
    if (W < 640 && peek.dataset.kind === 'home') { peek.classList.add('peek--sheet'); peek.style.transform = ''; return; }
    peek.classList.remove('peek--sheet');
    var p = map.project(anchor), pw = peek.offsetWidth, ph = peek.offsetHeight;
    var x = Math.max(10, Math.min(W - pw - 10, p.x - pw / 2)), y = p.y - ph - (peek.dataset.kind === 'home' ? 44 : 16);
    if (y < 60) y = Math.min(H - ph - 10, p.y + 16);
    peek.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  }
  function hideSoon() { clearTimeout(hideT); hideT = setTimeout(function () { if (!pinned) hidePeek(); }, 200); }
  function hidePeek() { peek.hidden = true; delete peek.dataset.kind; hoverId = null; paintMarkers(); list.querySelectorAll('.row.is-hot').forEach(function (r) { r.classList.remove('is-hot'); }); }
  peek.addEventListener('mouseenter', function () { clearTimeout(hideT); });
  peek.addEventListener('mouseleave', function () { if (!touch) hideSoon(); });

  /* ── toolbar ── */
  var cityBar = document.querySelector('[data-cities]');
  cityBar.innerHTML = '<button type="button" class="seg-btn" data-city="">All</button>' + Object.keys(D.cities).map(function (c) { return '<button type="button" class="seg-btn" data-city="' + RN.esc(c) + '">' + RN.esc(c) + '</button>'; }).join('');
  cityBar.addEventListener('click', function (e) {
    var b = e.target.closest('[data-city]'); if (!b || !map) return;
    var c = b.getAttribute('data-city'); hidePeek();
    map.fitBounds(c ? boxOf(D.cities[c].box) : ALL, { padding: 50, speed: 1.1, pitch: 0, bearing: 0 });
  });
  document.querySelectorAll('[data-toggle]').forEach(function (b) {
    b.addEventListener('click', function () { var k = b.getAttribute('data-toggle'); show[k] = !show[k]; b.setAttribute('aria-pressed', String(show[k])); hidePeek(); paintMarkers(); });
  });

  /* ── the arrival flight (only after the questionnaire) ──
     The card appears at once and owns the wait while tiles load; the camera flies when the map is ready. */
  var fly = null;
  function flyCard() {
    var box = document.querySelector('[data-flyin]'), ol = document.querySelector('[data-flyin-list]');
    var n = D.listings.filter(function (l) { return RN.match(l, A).ok; }).length;
    var steps = ['Reading your answers', campus ? 'Flying to ' + campus.city : 'Flying to Ontario', 'Marking busy areas', n ? n + ' home' + (n === 1 ? '' : 's') + ' fit you' : 'Showing every home'];
    ol.innerHTML = steps.map(function (s) { return '<li>' + RN.icon('check', 'ico--sm') + '<span>' + RN.esc(s) + '</span></li>'; }).join('');
    box.hidden = false; stage.classList.add('is-flying');
    var items = ol.querySelectorAll('li');
    items[0].classList.add('is-done');
    fly = { box: box, items: items, done: false };
    setTimeout(land, 12000); // never leave the card up, whatever happens to the flight
    history.replaceState(null, '', 'map.html');
  }
  function flyIn() {
    if (!fly) flyCard();
    var items = fly.items, k = 1;
    var tick = setInterval(function () { if (k < items.length - 1) items[k++].classList.add('is-done'); else clearInterval(tick); }, 1000);
    var target = campus ? D.cities[campus.city] : null;
    fly.target = target; fly.tick = tick;
    if (target) map.flyTo({ center: target.at, zoom: 12.6, pitch: 52, bearing: -16, duration: RN.reduced ? 0 : 4200, curve: 1.5, essential: true });
    else map.fitBounds(ALL, { padding: 40, duration: RN.reduced ? 0 : 3000 });
    map.once('moveend', function () { setTimeout(land, 500); });
    setTimeout(land, (RN.reduced ? 0 : 4200) + 1800); // backstop if moveend is throttled
  }
  function land() {
    if (!fly || fly.done) return;
    fly.done = true; clearInterval(fly.tick);
    [].forEach.call(fly.items, function (i) { i.classList.add('is-done'); });
    setTimeout(function () {
      fly.box.classList.add('is-out'); stage.classList.remove('is-flying'); stage.classList.add('is-live');
      setTimeout(function () { fly.box.hidden = true; }, 500);
      if (fly.target && map) map.easeTo({ pitch: 30, duration: 1400 });
    }, 500);
  }
  if (fromStart && map) flyCard();

  counts(); chips(); setTab(tab);
})();
