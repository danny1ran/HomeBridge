/* RabbitNest v7 core: data helpers, icons, saved homes, answers, time zones, toast. Loaded on every page. */
(function () {
  'use strict';
  document.documentElement.classList.add('js');
  // ?demo seeds sample answers (used to capture product screens and for client demos); nothing personal
  if (/[?&]demo\b/.test(location.search)) {
    try { localStorage.setItem('rn7-answers', JSON.stringify({ from: 'vn', campus: 'McMaster University', month: '2027-01', budget: 1500, types: [], view: 'virtual', tz: 'Asia/Ho_Chi_Minh' })); localStorage.setItem('rn7-tz', JSON.stringify('Asia/Ho_Chi_Minh')); } catch (e) {}
  }
  var D = window.RN_DATA || { listings: [] };

  var P = {
    plane: '<path d="M21 15.5v-1.8l-8.4-4.9V4.6a1.4 1.4 0 0 0-2.8 0v4.2L1.4 13.7v1.8l8.4-2.5v4.6l-2 1.4v1.4L11.2 19l3.4 1.4V19l-2-1.4V13l8.4 2.5z"/>',
    user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1.2-3.6 4-5.5 7-5.5s5.8 1.9 7 5.5"/>',
    map: '<path d="M9 4L3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5L9 4zM9 4v13.5M15 6.5V20"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="M15.5 10.5l5.5-3v9l-5.5-3"/>',
    door: '<path d="M6 21V4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21M4 21h16M14.5 12h.01"/>',
    wifi: '<path d="M4.5 9.5a11 11 0 0 1 15 0M7.5 12.8a6.6 6.6 0 0 1 9 0M10.5 16a2.2 2.2 0 0 1 3 0M12 19h.01"/>',
    laundry: '<rect x="4.5" y="3" width="15" height="18" rx="2"/><circle cx="12" cy="13.5" r="4"/><path d="M8 6.5h.01M11 6.5h3"/>',
    utilities: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6L13 3z"/>',
    desk: '<path d="M3 9h18M5 9v11M19 9v11M14 9v6h5"/>',
    kitchen: '<path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4v-6zM2 10h2M20 10h2M9 6.5c0-1 .8-1.5.8-2.5M13 6.5c0-1 .8-1.5.8-2.5"/>',
    bath: '<path d="M3 12h18v2.5A4.5 4.5 0 0 1 16.5 19h-9A4.5 4.5 0 0 1 3 14.5V12zM6 12V6a2 2 0 0 1 3.7-1.1M7 19l-1 2M17 19l1 2"/>',
    parking: '<path d="M5 16.5h14M6.5 16.5v2M17.5 16.5v2M4 16.5V13l1.8-4.6A2 2 0 0 1 7.7 7h8.6a2 2 0 0 1 1.9 1.4L20 13v3.5M4 13h16"/>',
    bike: '<circle cx="6" cy="16" r="3.5"/><circle cx="18" cy="16" r="3.5"/><path d="M6 16l4-7h5l3 7M10 9l2.5 7M9 6.5h2.5"/>',
    heat: '<path d="M12 21a6 6 0 0 0 6-6c0-3.5-2.5-5.5-3.5-8-1 1.5-1.5 2.5-3 3 0-2.5-1-4.5-2.5-6C8.5 7 6 10 6 15a6 6 0 0 0 6 6z"/>',
    ac: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5L4.2 16.5M9.5 4.5L12 6.5l2.5-2M9.5 19.5L12 17.5l2.5 2"/>',
    quiet: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"/>',
    shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6L12 3zM9 12l2 2 4-4"/>',
    heart: '<path d="M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z"/>',
    right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    left: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    play: '<path d="M8 5.5v13l10.5-6.5L8 5.5z"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>',
    replay: '<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8L12 3.5z"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
    pin: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    home: '<path d="M4 11l8-6.5 8 6.5M6 9.5V20h12V9.5M10 20v-5h4v5"/>',
    layers: '<path d="M12 4l8.5 4.5L12 13 3.5 8.5 12 4zM3.5 12.5L12 17l8.5-4.5"/>',
    list: '<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>',
    bed: '<path d="M3 18V7M3 13h18v5M21 13.5a3 3 0 0 0-3-3h-7v2.5"/><circle cx="7" cy="10.5" r="1.6"/>',
    chat: '<path d="M5 18.5V6.5A1.5 1.5 0 0 1 6.5 5h11A1.5 1.5 0 0 1 19 6.5v8a1.5 1.5 0 0 1-1.5 1.5H8L5 18.5z"/>',
    target: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    cap: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14 2.5 9.5zM6.5 11.5v4c1.5 1.5 3.5 2.2 5.5 2.2s4-.7 5.5-2.2v-4M21.5 9.5v5"/>',
    share: '<path d="M12 4v11M7.5 8.5L12 4l4.5 4.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>',
  };
  var AMEN = {
    wifi: ['wifi', 'Wi-Fi'], laundry: ['laundry', 'Laundry in building'], utilities: ['utilities', 'Utilities included'],
    desk: ['desk', 'Study desk and chair'], kitchen: ['kitchen', 'Shared kitchen'], ownKitchen: ['kitchen', 'Own kitchen'],
    bath: ['bath', 'Private bathroom'], parking: ['parking', 'Parking spot'], quiet: ['quiet', 'Quiet hours'],
    bike: ['bike', 'Bike storage'], heat: ['heat', 'Heating included'], ac: ['ac', 'Air conditioning'],
  };

  function icon(name, cls) {
    return '<svg class="ico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (P[name] || '') + '</svg>';
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function read(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // distance in km between [lon, lat] points
  function km(a, b) {
    var R = 6371, r = Math.PI / 180, dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  /* time zones */
  function tzOffset(tz, date) {
    var parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(date);
    var o = {}; parts.forEach(function (p) { o[p.type] = p.value; });
    var asUTC = Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute, +o.second);
    return (asUTC - date.getTime()) / 60000;
  }
  // A Toronto wall-clock time `days` from today → Date
  function torontoTime(days, hhmm) {
    var now = new Date();
    var t = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).split('-');
    var hm = hhmm.split(':');
    var guess = new Date(Date.UTC(+t[0], +t[1] - 1, +t[2] + days, +hm[0], +hm[1]));
    return new Date(guess.getTime() - tzOffset('America/Toronto', guess) * 60000);
  }
  function fmt(date, tz, opts) { return new Intl.DateTimeFormat('en-CA', Object.assign({ timeZone: tz }, opts)).format(date); }
  function timeIn(date, tz) { return fmt(date, tz, { hour: 'numeric', minute: '2-digit' }).replace('a.m.', 'AM').replace('p.m.', 'PM'); }
  function dayIn(date, tz) { return fmt(date, tz, { weekday: 'short', month: 'short', day: 'numeric' }); }
  function deviceTz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Toronto'; } catch (e) { return 'America/Toronto'; } }

  var ZONES = [
    ['Asia/Ho_Chi_Minh', 'Vietnam'], ['America/Toronto', 'Ontario'], ['Asia/Kolkata', 'India'], ['Asia/Shanghai', 'China'],
    ['Asia/Manila', 'Philippines'], ['Asia/Seoul', 'South Korea'], ['Asia/Kathmandu', 'Nepal'], ['Asia/Dhaka', 'Bangladesh'],
    ['Asia/Karachi', 'Pakistan'], ['Africa/Lagos', 'Nigeria'], ['America/Sao_Paulo', 'Brazil'], ['America/Mexico_City', 'Mexico'],
    ['Europe/London', 'United Kingdom'], ['America/Vancouver', 'British Columbia'],
  ];

  var RN = window.RN = {
    data: D, icon: icon, esc: esc, read: read, write: write, reduced: reduced, km: km, AMEN: AMEN, ZONES: ZONES,
    torontoTime: torontoTime, timeIn: timeIn, dayIn: dayIn, deviceTz: deviceTz,
    photo: function (pid, w) { return 'https://images.unsplash.com/photo-' + pid + '?w=' + (w || 800) + '&q=75&auto=format&fit=crop'; },
    byId: function (id) { id = Number(id); return D.listings.filter(function (l) { return l.id === id; })[0] || null; },
    money: function (n) { return '$' + Number(n).toLocaleString('en-CA'); },
    campus: function (name) { return D.campuses.filter(function (c) { return c.name === name; })[0] || null; },
    country: function (id) { return D.countries.filter(function (c) { return c.id === id; })[0] || D.countries[0]; },
    answers: function () { return read('rn7-answers', null); },
    setAnswers: function (a) { write('rn7-answers', a); },
    tz: function () { var a = read('rn7-answers', null); return read('rn7-tz', null) || (a && a.tz) || deviceTz(); },
    setTz: function (tz) { write('rn7-tz', tz); },
    beds: function (l) { return l.beds === 0 ? 'Studio' : l.beds + (l.beds === 1 ? ' bed' : ' beds'); },
    baths: function (l) { return l.baths + (l.baths === 1 ? ' bath' : ' baths'); },
    distToCampus: function (l) { var c = RN.campus(l.campus); return c ? km(l.at, c.at) : null; },
    // How well a home fits the answers: returns reasons it fits (empty = no answers yet)
    match: function (l, a) {
      a = a || RN.answers();
      if (!a) return { ok: true, why: [] };
      var why = [], ok = true;
      if (a.budget) { if (l.price <= a.budget) why.push('Within budget'); else ok = false; }
      if (a.types && a.types.length) { if (a.types.indexOf(l.type) !== -1) why.push(l.type); else ok = false; }
      if (a.campus && a.campus !== 'any') {
        var c = RN.campus(a.campus);
        if (c) { var d = km(l.at, c.at); if (d <= 12) why.push(d < 1 ? 'Next to ' + c.short : d.toFixed(1) + ' km to ' + c.short); else ok = false; }
      }
      if (a.month && l.available.slice(0, 7) <= a.month) why.push('Free by your move-in');
      return { ok: ok, why: why };
    },
  };

  /* saved homes */
  RN.saved = function () { return read('rn7-saved', []); };
  RN.isSaved = function (id) { return RN.saved().indexOf(Number(id)) !== -1; };
  RN.toggleSaved = function (id) {
    id = Number(id);
    var s = RN.saved(), on = s.indexOf(id) === -1;
    s = s.filter(function (x) { return x !== id; }); if (on) s.unshift(id);
    write('rn7-saved', s); paint();
    document.dispatchEvent(new CustomEvent('rn:saved', { detail: { id: id, on: on } }));
    var l = RN.byId(id);
    RN.toast(on ? 'Saved ' + (l ? l.title : 'home') : 'Removed from saved', function () { RN.toggleSaved(id); });
    return on;
  };
  function paint() {
    var s = RN.saved();
    document.querySelectorAll('[data-saved-count]').forEach(function (c) { c.textContent = s.length; c.hidden = !s.length; });
    document.querySelectorAll('[data-save]').forEach(function (b) {
      var on = s.indexOf(Number(b.getAttribute('data-save'))) !== -1;
      b.setAttribute('aria-pressed', String(on));
      var lab = b.querySelector('[data-save-label]'); if (lab) lab.textContent = on ? 'Saved' : 'Save';
    });
  }
  RN.paintSaved = paint;
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-save]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    RN.toggleSaved(b.getAttribute('data-save'));
  });

  /* toast */
  var toast, tmsg, tbtn, timer, undoFn;
  RN.toast = function (msg, undo) {
    if (!toast) {
      toast = document.createElement('div'); toast.className = 'toast'; toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite');
      toast.innerHTML = '<span></span><button type="button">Undo</button>';
      document.body.appendChild(toast); tmsg = toast.firstChild; tbtn = toast.lastChild;
      tbtn.addEventListener('click', function () { var f = undoFn; undoFn = null; hide(); if (f) f(); });
    }
    clearTimeout(timer); tmsg.textContent = msg; undoFn = undo || null; tbtn.hidden = !undo;
    toast.classList.add('is-on'); timer = setTimeout(hide, 5000);
  };
  function hide() { if (toast) toast.classList.remove('is-on'); }

  /* building and floor-plan drawings (line art, one accent at most) */
  RN.building = function (kind, w, h) {
    var s = '#1C232C', f = '#FFFFFF', g = '#ECE9E1';
    var head = '<svg viewBox="0 0 320 200" width="' + (w || 320) + '" height="' + (h || 200) + '" role="img" aria-label="Drawing of the building (illustrative)" fill="none" stroke="' + s + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">';
    var ground = '<path d="M14 176h292" />' + '<path d="M40 182h60M150 182h120" stroke="#CCC8BE"/>';
    var win = function (x, y, ww, hh) { return '<rect x="' + x + '" y="' + y + '" width="' + ww + '" height="' + hh + '" fill="' + f + '"/><path d="M' + (x + ww / 2) + ' ' + y + 'v' + hh + '" stroke="#CCC8BE"/>'; };
    var tree = '<path d="M268 176v-34" /><circle cx="268" cy="128" r="20" fill="' + g + '"/>';
    var body = '';
    if (kind === 'house' || kind === 'victorian') {
      body = '<path d="M92 176V96l58-46 58 46v80z" fill="' + f + '"/><path d="M80 104l70-58 70 58"/>' + win(110, 108, 26, 30) + win(164, 108, 26, 30) +
        '<rect x="136" y="142" width="28" height="34" fill="' + g + '"/>' + (kind === 'victorian' ? '<circle cx="150" cy="80" r="9" fill="' + f + '"/><path d="M196 62v-18h12v28"/>' : '<path d="M184 66V48h12v28"/>') + tree;
    } else if (kind === 'townhouse') {
      body = '<path d="M60 176V92l40-34 40 34 40-34 40 34v84z" fill="' + f + '"/><path d="M140 92v84M180 92v84" stroke="#CCC8BE"/>' +
        win(78, 104, 22, 26) + win(118, 104, 0.01, 0.01) + win(150, 104, 22, 26) + win(190, 104, 22, 26) + '<rect x="84" y="146" width="22" height="30" fill="' + g + '"/><rect x="152" y="146" width="22" height="30" fill="' + g + '"/><rect x="192" y="146" width="22" height="30" fill="' + g + '"/>' + tree;
    } else if (kind === 'tower') {
      body = '<rect x="118" y="26" width="84" height="150" fill="' + f + '"/>';
      for (var r = 0; r < 7; r++) for (var c = 0; c < 3; c++) body += '<rect x="' + (128 + c * 24) + '" y="' + (36 + r * 18) + '" width="16" height="10" fill="' + (r === 3 && c === 1 ? '#F7E6E1' : g) + '" stroke="none"/>';
      body += '<rect x="148" y="158" width="24" height="18" fill="' + g + '"/><path d="M60 176v-40h40v40M220 176v-56h46v56" stroke="#CCC8BE"/>';
    } else if (kind === 'shopfront') {
      body = '<rect x="96" y="56" width="128" height="120" fill="' + f + '"/><path d="M96 120h128"/><path d="M104 120l8-14h96l8 14" fill="' + g + '"/>' +
        win(112, 72, 28, 26) + win(180, 72, 28, 26) + '<rect x="108" y="132" width="62" height="44" fill="' + g + '"/><rect x="184" y="132" width="26" height="44" fill="' + f + '"/>' + tree;
    } else { // lowrise
      body = '<rect x="84" y="62" width="152" height="114" fill="' + f + '"/><path d="M78 62h164"/>';
      for (var rr = 0; rr < 3; rr++) for (var cc = 0; cc < 4; cc++) body += win(98 + cc * 34, 76 + rr * 30, 22, 18);
      body += '<rect x="146" y="150" width="28" height="26" fill="' + g + '"/>' + tree;
    }
    return head + ground + body + '</svg>';
  };
  RN.plan = function (l, w, h) {
    var s = '#1C232C', thin = '#CCC8BE', fill = '#FFFFFF', soft = '#F7E6E1';
    var o = '<svg viewBox="0 0 320 220" width="' + (w || 320) + '" height="' + (h || 220) + '" role="img" aria-label="Floor plan (illustrative)" fill="none" stroke="' + s + '" stroke-linecap="round" stroke-linejoin="round" font-family="Public Sans, sans-serif" font-size="10">';
    var room = function (x, y, ww, hh, name, hi) { return '<rect x="' + x + '" y="' + y + '" width="' + ww + '" height="' + hh + '" fill="' + (hi ? soft : fill) + '" stroke-width="2.2"/><text x="' + (x + 8) + '" y="' + (y + 16) + '" fill="#57606A" stroke="none">' + name + '</text>'; };
    var bed = function (x, y) { return '<rect x="' + x + '" y="' + y + '" width="34" height="50" stroke-width="1.2"/><rect x="' + (x + 4) + '" y="' + (y + 4) + '" width="26" height="10" stroke="' + thin + '" stroke-width="1.2"/>'; };
    var desk = function (x, y) { return '<rect x="' + x + '" y="' + y + '" width="40" height="16" stroke-width="1.2"/><circle cx="' + (x + 20) + '" cy="' + (y + 26) + '" r="6" stroke-width="1.2"/>'; };
    var door = function (x, y) { return '<path d="M' + x + ' ' + y + 'h18M' + x + ' ' + y + 'a18 18 0 0 1 18-18" stroke-width="1.2"/>'; };
    var win = function (x, y, len) { return '<path d="M' + x + ' ' + y + 'h' + len + '" stroke="#FFFFFF" stroke-width="3"/><path d="M' + x + ' ' + y + 'h' + len + '" stroke="' + s + '" stroke-width="1" stroke-dasharray="2 2"/>'; };
    if (l.type === 'Private room') {
      o += room(30, 24, 150, 172, 'Your room', true) + bed(44, 56) + desk(120, 40) + '<rect x="132" y="150" width="40" height="40" stroke-width="1.2"/>' + door(180, 196) + win(70, 24, 60);
      o += room(180, 24, 110, 100, 'Kitchen (shared)') + room(180, 124, 110, 72, 'Bath') + '<circle cx="270" cy="150" r="9" stroke-width="1.2"/>';
    } else if (l.type === 'Shared room') {
      o += room(30, 24, 170, 172, 'Shared room', true) + bed(44, 50) + bed(146, 50) + desk(44, 150) + desk(140, 150) + win(80, 24, 70);
      o += room(200, 24, 90, 110, 'Kitchen') + room(200, 134, 90, 62, 'Bath') + door(200, 196);
    } else if (l.type === 'Studio') {
      o += room(30, 24, 260, 172, 'Studio', true) + bed(46, 120) + '<rect x="110" y="40" width="80" height="18" stroke-width="1.2"/><text x="118" y="53" fill="#57606A" stroke="none">kitchenette</text>' +
        '<rect x="214" y="24" width="76" height="80" stroke-width="2.2" fill="#FFFFFF"/><text x="222" y="40" fill="#57606A" stroke="none">Bath</text>' + desk(130, 150) + door(230, 196) + win(60, 196, 50);
    } else {
      o += room(24, 24, 120, 96, 'Bedroom 1', true) + room(24, 120, 120, 76, 'Bedroom 2', true) + room(144, 24, 152, 112, 'Living') + room(144, 136, 90, 60, 'Kitchen') + room(234, 136, 62, 60, 'Bath') +
        bed(36, 50) + bed(36, 138) + '<rect x="190" y="70" width="70" height="26" rx="6" stroke-width="1.2"/>' + door(160, 196) + win(170, 24, 80);
    }
    o += '<text x="30" y="214" fill="#8A9099" stroke="none">Illustrative layout, not to scale</text>';
    return o + '</svg>';
  };

  /* header nav state */
  document.addEventListener('DOMContentLoaded', function () {
    paint();
    var here = (location.pathname.split('/').pop() || 'index.html').replace('.html', '') || 'index';
    document.querySelectorAll('.nav a[data-page]').forEach(function (a) { if (a.getAttribute('data-page') === here) a.setAttribute('aria-current', 'page'); });
  });
})();
/* header: solid once the page scrolls (the home hero starts transparent) */
(function () {
  var top = document.querySelector('[data-top]');
  if (!top || !top.classList.contains('top--over')) return;
  function f() { top.classList.toggle('is-solid', window.scrollY > 40); }
  f(); window.addEventListener('scroll', f, { passive: true });
})();
/* Grail-style scroll reveals: each [data-reveal] / [data-wipe] gets --r from 0 to 1 as it enters the viewport. */
(function () {
  var els = [].slice.call(document.querySelectorAll('[data-reveal], [data-wipe]'));
  if (!els.length || (window.RN && RN.reduced)) return;
  var on = false;
  function run() {
    on = false;
    var h = window.innerHeight;
    els.forEach(function (el) {
      var r = el.getBoundingClientRect(), d = +(el.getAttribute('data-delay') || 0);
      var p = Math.max(0, Math.min(1, (h - r.top) / (h * 0.32) - d));
      el.style.setProperty('--r', (1 - Math.pow(1 - p, 3)).toFixed(3));
    });
  }
  run();
  window.addEventListener('scroll', function () { if (!on) { on = true; requestAnimationFrame(run); } }, { passive: true });
  window.addEventListener('resize', run);
})();
