/* Shared animation tools: a tiny keyframe timeline (scrubbable, deterministic) and a mini Ontario map builder. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  function ease(x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }
  function out(x) { return 1 - Math.pow(1 - x, 3); }
  function back(x) { var c = 1.6; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); }
  var EASES = { io: ease, out: out, back: back, lin: function (x) { return x; } };

  // value of a keyframe track [[t, v, easeName?], ...] at time t
  function val(track, t) {
    if (t <= track[0][0]) return track[0][1];
    for (var i = 1; i < track.length; i++) {
      if (t <= track[i][0]) {
        var a = track[i - 1], b = track[i], p = (t - a[0]) / (b[0] - a[0] || 1);
        p = (EASES[b[2] || 'io'])(p);
        return a[1] + (b[1] - a[1]) * p;
      }
    }
    return track[track.length - 1][1];
  }

  /* Timeline: add(el, {o, x, y, s, r, rx, d}) where each is a keyframe track; fn(t) callbacks for anything else. */
  function Timeline(duration) { this.d = duration; this.items = []; this.fns = []; }
  Timeline.prototype.add = function (el, tracks) { if (el) this.items.push({ el: el, t: tracks }); return this; };
  Timeline.prototype.fn = function (f) { this.fns.push(f); return this; };
  Timeline.prototype.render = function (t) {
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i], k = it.t, st = it.el.style, tr = '';
      if (k.o) st.opacity = val(k.o, t).toFixed(3);
      if (k.x || k.y) tr += 'translate(' + (k.x ? val(k.x, t) : 0).toFixed(2) + 'px,' + (k.y ? val(k.y, t) : 0).toFixed(2) + 'px) ';
      if (k.rx) tr += 'rotateX(' + val(k.rx, t).toFixed(2) + 'deg) ';
      if (k.rz) tr += 'rotateZ(' + val(k.rz, t).toFixed(2) + 'deg) ';
      if (k.r) tr += 'rotate(' + val(k.r, t).toFixed(2) + 'deg) ';
      if (k.s) tr += 'scale(' + val(k.s, t).toFixed(4) + ') ';
      if (k.sx) tr += 'scaleX(' + val(k.sx, t).toFixed(4) + ') ';
      if (tr) st.transform = tr;
      if (k.d) st.strokeDashoffset = (1 - val(k.d, t)).toFixed(4);
    }
    for (var j = 0; j < this.fns.length; j++) this.fns[j](t);
  };

  /* Mini map of southern Ontario as an SVG string, sized to a box. Returns { svg, p(lon,lat) -> [x,y] }. */
  function miniMap(opts) {
    var M = RN.data.map, f = opts.frame || [-80.75, 42.98, -78.95, 44.02], w = opts.w, h = opts.h;
    var kx = Math.cos(43.4 * Math.PI / 180), sx = w / ((f[2] - f[0]) * kx), sy = h / (f[3] - f[1]), s = Math.min(sx, sy);
    var ox = (w - (f[2] - f[0]) * kx * s) / 2, oy = (h - (f[3] - f[1]) * s) / 2;
    function p(lon, lat) { return [ox + (lon - f[0]) * kx * s, oy + (f[3] - lat) * s]; }
    function d(pts, close) { return pts.map(function (q, i) { var a = p(q[0], q[1]); return (i ? 'L' : 'M') + a[0].toFixed(1) + ' ' + a[1].toFixed(1); }).join('') + (close ? 'Z' : ''); }
    var o = '<rect class="mm-land" x="0" y="0" width="' + w + '" height="' + h + '" rx="' + (opts.rx || 0) + '"/>';
    o += '<path class="mm-us" d="' + d(M.us, true) + '"/>';
    M.water.forEach(function (wt) { o += '<path class="mm-water" d="' + d(wt.pts, true) + '"/>'; });
    M.roads.forEach(function (r, i) { o += '<path class="mm-road" data-road="' + i + '" pathLength="1" d="' + d(r.pts) + '"/>'; });
    return { svg: o, p: p, scale: s };
  }

  window.RNAnim = { Timeline: Timeline, val: val, ease: ease, out: out, miniMap: miniMap, NS: NS };
})();
