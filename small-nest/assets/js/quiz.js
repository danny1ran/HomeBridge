/* Questionnaire: six questions, one per screen, then the loading globe, then the map. */
(function () {
  'use strict';
  var D = RN.data, form = document.querySelector('[data-quiz]');
  if (!form) return;
  var back = document.querySelector('[data-back]'), count = document.querySelector('[data-count]'), bar = document.querySelector('[data-bar]');
  var A = RN.answers() || { from: null, campus: null, month: null, budget: 1500, types: [], view: null };
  if (!A.budget) A.budget = 1500;
  var i = 0;

  function months() {
    var out = [], d = new Date(); d.setDate(1);
    for (var k = 1; k <= 8; k++) {
      var m = new Date(d.getFullYear(), d.getMonth() + k, 1);
      out.push({ v: m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0'), l: m.toLocaleDateString('en-CA', { month: 'long' }), y: m.getFullYear() });
    }
    return out;
  }
  function fits(budget) { return D.listings.filter(function (l) { return l.price <= budget; }).length; }
  var plan = {
    'Private room': '<rect x="4" y="4" width="16" height="16" rx="1.5"/><rect x="6.5" y="9" width="5" height="8"/><path d="M14 7h4"/>',
    'Shared room': '<rect x="4" y="4" width="16" height="16" rx="1.5"/><rect x="6" y="8" width="4.5" height="8"/><rect x="13.5" y="8" width="4.5" height="8"/>',
    Studio: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><rect x="6" y="11" width="5" height="7"/><path d="M13 6.5h5M15 4v16" />',
    'Entire apartment': '<rect x="3.5" y="4" width="17" height="16" rx="1.5"/><path d="M11 4v9M3.5 13H11M11 9h9.5M15 13v7"/>',
  };

  var Q = [
    { key: 'from', title: 'Where are you moving from?', hint: 'We use this to show viewing times in your time zone.', type: 'single',
      options: function () { return ['vn', 'in', 'cn', 'ph', 'ng', 'ca'].map(function (k) { var c = RN.country(k); return { v: c.id, l: c.name, s: c.id === 'ca' ? 'Ontario time' : c.city }; }).concat([{ v: 'other', l: 'Somewhere else', s: 'We use your device time' }]); }, grid: true },
    { key: 'campus', title: 'Which campus will you attend?', hint: 'We look for homes within about 12 km of it.', type: 'single',
      options: function () { return D.campuses.map(function (c) { return { v: c.name, l: c.name, s: c.city }; }).concat([{ v: 'any', l: 'Not sure yet', s: 'Show all of Ontario' }]); } },
    { key: 'month', title: 'When do you want to move in?', hint: 'Homes free by then will show first.', type: 'single', grid: true,
      options: function () { return months().map(function (m) { return { v: m.v, l: m.l, s: String(m.y) }; }); } },
    { key: 'budget', title: 'What is your monthly budget?', hint: 'In Canadian dollars, rent only.', type: 'range' },
    { key: 'types', title: 'What kind of place would suit you?', hint: 'Pick any that work. Leave all off to see everything.', type: 'multi', grid: true,
      options: function () { return ['Private room', 'Shared room', 'Studio', 'Entire apartment'].map(function (t) { return { v: t, l: t, icon: plan[t] }; }); } },
    { key: 'view', title: 'How would you like to see homes?', hint: 'You can change this for each viewing.', type: 'single',
      options: function () { return [{ v: 'virtual', l: 'Virtual viewing', s: 'A live video call with the landlord' }, { v: 'person', l: 'In person', s: 'Visit once you are in Ontario' }, { v: 'either', l: 'Either is fine', s: 'Show me both' }]; } },
  ];

  function render(dir) {
    var q = Q[i];
    count.textContent = 'Question ' + (i + 1) + ' of ' + Q.length;
    bar.style.width = ((i + 1) / Q.length * 100) + '%';
    back.hidden = i === 0;
    var h = '<fieldset class="q' + (dir ? ' q--in-' + dir : '') + '"><legend class="q__title display">' + RN.esc(q.title) + '</legend><p class="q__hint muted">' + RN.esc(q.hint) + '</p>';
    if (q.type === 'range') {
      h += '<div class="q__range"><output class="q__money display num" data-money>' + RN.money(A.budget) + '</output><span class="muted">per month</span>' +
        '<label class="vh" for="budget">Monthly budget in Canadian dollars</label><input id="budget" class="q__slider" type="range" min="600" max="3000" step="50" value="' + A.budget + '">' +
        '<div class="q__scale small muted num"><span>$600</span><span>$3,000</span></div>' +
        '<p class="q__fit" data-fit></p></div>';
    } else {
      var opts = q.options();
      h += '<div class="q__opts' + (q.grid ? ' q__opts--grid' : '') + '">';
      opts.forEach(function (o, k) {
        var sel = q.type === 'multi' ? (A.types || []).indexOf(o.v) !== -1 : A[q.key] === o.v;
        h += '<label class="opt' + (sel ? ' is-sel' : '') + '"><input type="' + (q.type === 'multi' ? 'checkbox' : 'radio') + '" name="' + q.key + '" value="' + RN.esc(o.v) + '"' + (sel ? ' checked' : '') + '>' +
          (o.icon ? '<svg class="ico ico--lg opt__icon" viewBox="0 0 24 24" aria-hidden="true">' + o.icon + '</svg>' : '') +
          '<span class="opt__text"><span class="opt__l">' + RN.esc(o.l) + '</span>' + (o.s ? '<span class="opt__s">' + RN.esc(o.s) + '</span>' : '') + '</span>' +
          '<span class="opt__tick" aria-hidden="true"><svg class="ico ico--sm" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></label>';
      });
      h += '</div>';
    }
    var last = i === Q.length - 1;
    h += '<div class="q__actions"><button type="submit" class="btn' + (last ? ' btn--accent' : '') + '" data-next>' + (last ? 'Show my map' : 'Continue') +
      ' <svg class="ico ico--sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>' +
      '<span class="small muted q__enter">or press Enter</span></div></fieldset>';
    form.innerHTML = h;
    wire(q);
    var first = form.querySelector('input:checked') || form.querySelector('input');
    if (first && dir) first.focus({ preventScroll: true });
  }

  function wire(q) {
    var next = form.querySelector('[data-next]');
    if (q.type === 'range') {
      var s = form.querySelector('#budget'), money = form.querySelector('[data-money]'), fit = form.querySelector('[data-fit]');
      var upd = function () { A.budget = +s.value; money.textContent = RN.money(A.budget); var n = fits(A.budget); fit.textContent = n + ' of ' + D.listings.length + ' sample homes are within this budget.'; s.style.setProperty('--p', ((A.budget - 600) / 2400 * 100) + '%'); };
      s.addEventListener('input', upd); upd();
      return;
    }
    var need = q.type === 'single';
    next.disabled = need && !A[q.key];
    form.querySelectorAll('input').forEach(function (inp) {
      inp.addEventListener('change', function () {
        if (q.type === 'multi') {
          A.types = [].slice.call(form.querySelectorAll('input:checked')).map(function (x) { return x.value; });
          inp.closest('.opt').classList.toggle('is-sel', inp.checked);
        } else {
          A[q.key] = inp.value;
          form.querySelectorAll('.opt').forEach(function (o) { o.classList.toggle('is-sel', o.contains(inp)); });
          next.disabled = false;
          clearTimeout(wire.t); wire.t = setTimeout(go, RN.reduced ? 0 : 380); // a single choice moves on by itself
        }
      });
    });
  }

  function go() {
    var q = Q[i];
    if (q.type === 'single' && !A[q.key]) return;
    if (q.key === 'from') A.tz = A.from === 'other' ? RN.deviceTz() : RN.country(A.from).tz;
    RN.setAnswers(A);
    if (i < Q.length - 1) { i++; render('next'); } else finish();
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); clearTimeout(wire.t); go(); });
  back.addEventListener('click', function () { clearTimeout(wire.t); if (i > 0) { i--; render('back'); } });

  /* finish: a short fade, then the map page plays the arrival flight (that is the loading moment) */
  function finish() {
    RN.setTz(A.tz || RN.deviceTz());
    document.querySelector('.quiz__card').classList.add('is-leaving');
    setTimeout(function () { location.href = 'map.html?from=start'; }, RN.reduced ? 0 : 320);
  }

  render();
})();
