/* RabbitNest v7 globe: an orthographic globe on canvas with a great-circle route.
   Used by the homepage playback and the loading screen. Needs window.RN_WORLD (land rings). */
(function () {
  'use strict';
  var R2D = 180 / Math.PI, D2R = Math.PI / 180;

  function vec(ll) { var l = ll[0] * D2R, p = ll[1] * D2R; return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)]; }
  function ll(v) { return [Math.atan2(v[1], v[0]) * R2D, Math.asin(Math.max(-1, Math.min(1, v[2]))) * R2D]; }
  // point a fraction t along the great circle from a to b
  function slerp(a, b, t) {
    var va = vec(a), vb = vec(b), d = Math.acos(Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2])));
    if (d < 1e-6) return a.slice();
    var s = Math.sin(d), k1 = Math.sin((1 - t) * d) / s, k2 = Math.sin(t * d) / s;
    return ll([va[0] * k1 + vb[0] * k2, va[1] * k1 + vb[1] * k2, va[2] * k1 + vb[2] * k2]);
  }
  function lerpView(a, b, t) { // ease between two centres along the shortest great circle
    return slerp(a, b, t);
  }

  function Globe(canvas, opt) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.opt = opt || {};
    this.center = [100, 30]; this.zoom = 1; this.route = null; this.progress = 0; this.marks = [];
    this.resize();
    var self = this;
    if (window.ResizeObserver) new ResizeObserver(function () { self.resize(); self.draw(); }).observe(canvas);
  }
  Globe.slerp = slerp; Globe.lerpView = lerpView;
  Globe.prototype.resize = function () {
    var r = this.c.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height); this.dpr = dpr;
    this.c.width = Math.round(this.w * dpr); this.c.height = Math.round(this.h * dpr);
  };
  Globe.prototype.project = function (p) {
    var l0 = this.center[0] * D2R, p0 = this.center[1] * D2R, l = p[0] * D2R, ph = p[1] * D2R;
    var cosc = Math.sin(p0) * Math.sin(ph) + Math.cos(p0) * Math.cos(ph) * Math.cos(l - l0);
    var x = Math.cos(ph) * Math.sin(l - l0), y = Math.cos(p0) * Math.sin(ph) - Math.sin(p0) * Math.cos(ph) * Math.cos(l - l0);
    return [this.cx + x * this.R, this.cy - y * this.R, cosc];
  };
  Globe.prototype.draw = function () {
    var ctx = this.ctx, o = this.opt, self = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.h);
    this.R = Math.min(this.w, this.h) * 0.43 * this.zoom; this.cx = this.w / 2; this.cy = this.h / 2 + (o.offsetY || 0) * this.h;
    var R = this.R, cx = this.cx, cy = this.cy;

    // sphere
    var g = ctx.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(1, '#EEF2F3');
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();

    // graticule
    ctx.strokeStyle = 'rgba(28,35,44,.07)'; ctx.lineWidth = 1;
    for (var lon = -180; lon < 180; lon += 30) this.line(gen(function (t) { return [lon, -90 + t * 180]; }, 60));
    for (var lat = -60; lat <= 60; lat += 30) this.line(gen(function (t) { return [-180 + t * 360, lat]; }, 120));

    // land
    ctx.fillStyle = '#E4E0D6'; ctx.strokeStyle = 'rgba(28,35,44,.22)'; ctx.lineWidth = .8;
    (window.RN_WORLD || []).forEach(function (ring) { self.poly(ring); });
    ctx.restore();

    // limb
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(28,35,44,.28)'; ctx.lineWidth = 1; ctx.stroke();

    // route
    if (this.route) {
      var a = this.route[0], b = this.route[1], N = 120, full = [], i;
      for (i = 0; i <= N; i++) full.push(slerp(a, b, i / N));
      ctx.setLineDash([3, 5]); ctx.strokeStyle = 'rgba(28,35,44,.35)'; ctx.lineWidth = 1.2; this.line(full); ctx.setLineDash([]);
      var k = Math.max(0, Math.min(1, this.progress)), done = full.slice(0, Math.max(1, Math.round(k * N)) + 1);
      ctx.strokeStyle = '#B23A28'; ctx.lineWidth = 2.2; this.line(done);
      this.dot(a, '#1C232C', 4.5); this.dot(b, k >= .999 ? '#B23A28' : '#1C232C', 4.5);
      if (k > 0 && k < 1) this.plane(slerp(a, b, k), slerp(a, b, Math.min(1, k + 0.01)));
    }
    this.marks.forEach(function (m) { self.label(m); });
  };
  function gen(f, n) { var a = []; for (var i = 0; i <= n; i++) a.push(f(i / n)); return a; }
  Globe.prototype.line = function (pts) {
    var ctx = this.ctx, pen = false;
    ctx.beginPath();
    for (var i = 0; i < pts.length; i++) {
      var p = this.project(pts[i]);
      if (p[2] > 0) { if (pen) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); pen = true; } else pen = false;
    }
    ctx.stroke();
  };
  Globe.prototype.poly = function (ring) {
    var ctx = this.ctx, any = false, R = this.R, cx = this.cx, cy = this.cy;
    ctx.beginPath();
    for (var i = 0; i < ring.length; i++) {
      var p = this.project(ring[i]), x = p[0], y = p[1];
      if (p[2] > 0) any = true;
      else { var dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy) || 1; x = cx + dx / d * R; y = cy + dy / d * R; }
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
    if (!any) return;
    ctx.closePath(); ctx.fill(); ctx.stroke();
  };
  Globe.prototype.dot = function (p, col, r) {
    var q = this.project(p); if (q[2] <= 0) return;
    var ctx = this.ctx;
    ctx.beginPath(); ctx.arc(q[0], q[1], r + 3, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fill();
    ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fillStyle = col; ctx.fill();
  };
  Globe.prototype.plane = function (p, ahead) {
    var q = this.project(p), n = this.project(ahead); if (q[2] <= 0) return;
    var ang = Math.atan2(n[1] - q[1], n[0] - q[0]) + Math.PI / 2, ctx = this.ctx;
    ctx.save(); ctx.translate(q[0], q[1]); ctx.rotate(ang); ctx.scale(1.05, 1.05); ctx.translate(-11.2, -12);
    ctx.fillStyle = '#1C232C'; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1.6;
    var path = new Path2D('M21 15.5v-1.8l-8.4-4.9V4.6a1.4 1.4 0 0 0-2.8 0v4.2L1.4 13.7v1.8l8.4-2.5v4.6l-2 1.4v1.4L11.2 19l3.4 1.4V19l-2-1.4V13l8.4 2.5z');
    ctx.stroke(path); ctx.fill(path); ctx.restore();
  };
  Globe.prototype.label = function (m) {
    var q = this.project(m.at); if (q[2] <= 0.05) return;
    var ctx = this.ctx, a = m.alpha == null ? 1 : m.alpha; if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = a;
    if (m.dot) { ctx.beginPath(); ctx.arc(q[0], q[1], 3, 0, Math.PI * 2); ctx.fillStyle = m.color || '#1C232C'; ctx.fill(); }
    ctx.font = (m.bold ? '600 ' : '500 ') + (m.size || 12) + 'px "Public Sans", system-ui, sans-serif';
    var tx = q[0] + (m.dx || 9), ty = q[1] + (m.dy || 4);
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.lineJoin = 'round'; ctx.strokeText(m.text, tx, ty);
    ctx.fillStyle = m.color || '#1C232C'; ctx.fillText(m.text, tx, ty);
    ctx.restore();
  };
  window.RNGlobe = Globe;
})();
