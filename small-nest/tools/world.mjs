// Builds public/rn-world.js (land rings for the globe) from world-atlas land-110m (Natural Earth, public domain).
// Usage: node tools/world.mjs <path to land-110m.json>
import fs from 'node:fs';
import path from 'node:path';
const src = process.argv[2];
const topo = JSON.parse(fs.readFileSync(src, 'utf8'));
const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
const arcs = topo.arcs.map((arc) => { let x = 0, y = 0; return arc.map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty]; }); });
const arcPts = (i) => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());
const rings = [];
for (const g of topo.objects.land.geometries) {
  const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs;
  for (const poly of polys) for (const ring of poly) {
    let pts = [];
    for (const a of ring) { const p = arcPts(a); pts = pts.concat(pts.length ? p.slice(1) : p); }
    if (pts.length < 4) continue;
    rings.push(pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]));
  }
}
const out = 'window.RN_WORLD=' + JSON.stringify(rings) + ';\n';
fs.writeFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'assets', 'js', 'world.js'), '// Land outlines: Natural Earth 1:110m via world-atlas (public domain).\n' + out);
console.log('rings', rings.length, 'bytes', out.length);
