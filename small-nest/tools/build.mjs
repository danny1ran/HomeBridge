// Assembles the static pages: src/<page>.html (main content + front matter) wrapped in the shared shell.
// Run: node tools/build.mjs   → writes <page>.html in the site root.
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const V = Date.now().toString(36);
const FOX = fs.readFileSync(path.join(root, 'tools', 'fox.svg'), 'utf8').trim();

const MARK = `<svg class="brand__mark" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="10" fill="#18304B"/><path d="M17.2 19.5c-2.4-3.6-3.1-9.4-1.4-11.2 1.9-2 5.2 3.4 6.3 9.4M30.8 19.5c2.4-3.6 3.1-9.4 1.4-11.2-1.9-2-5.2 3.4-6.3 9.4" fill="none" stroke="#EDE6D8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 26.5L24 17l13 9.5V38H11z" fill="none" stroke="#EDE6D8" stroke-width="2.4" stroke-linejoin="round"/><path d="M20.5 38v-6.2a3.5 3.5 0 0 1 7 0V38z" fill="#D6493E"/></svg>`;

function shell({ title, desc, body, scripts = [], css = [], page, bodyClass = '', over = false }) {
  const nav = [
    ['map', 'map.html', 'Map', ''],
    ['safety', 'safety.html', 'Safety', 'nav__hide'],
    ['landlords', 'landlords.html', 'For landlords', 'nav__hide'],
  ].map(([p, href, label, cls]) => `<a href="${href}" data-page="${p}"${cls ? ` class="${cls}"` : ''}>${label}</a>`).join('');
  return `<!doctype html>
<html lang="en-CA">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#F1ECE3">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght,SOFT,WONK@0,9..144,300..600,0..100,0..1;1,9..144,300..600,0..100,0..1&family=IBM+Plex+Mono:wght@500&family=Instrument+Sans:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="assets/css/app.css?v=${V}">
<link rel="stylesheet" href="assets/css/pages.css?v=${V}">
${css.map((c) => `<link rel="stylesheet" href="assets/${c}">`).join('\n')}
</head>
<body class="${bodyClass}">
<a class="skip" href="#main">Skip to content</a>
<header class="top${over ? ' top--over' : ''}" data-top>
  <div class="wrap top__in">
    <a class="brand" href="index.html" aria-label="RabbitNest home">${MARK}<span class="brand__word">Rabbit<b>Nest</b></span></a>
    <nav class="nav" aria-label="Main">${nav}<a href="map.html?tab=saved" data-page="saved" aria-label="Saved homes"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.5-7.5 10-7.5 10z"/></svg><span class="nav__hide">Saved</span><span class="count" data-saved-count hidden>0</span></a><a class="btn btn--sm" href="start.html">Start</a></nav>
  </div>
</header>
<main id="main" tabindex="-1">
${body}
</main>
${page === 'map' ? '' : `<footer class="foot navy">
  <div class="wrap">
    <div class="foot__in">
      <div class="foot__brand"><a class="brand" href="index.html" aria-label="RabbitNest home">${MARK}<span class="brand__word">Rabbit<b>Nest</b></span></a><p class="muted small">Rooms near Ontario campuses, viewed before you land. A design preview with sample homes.</p></div>
      <nav class="foot__links" aria-label="Footer"><span class="label">Explore</span><a href="map.html">Map of homes</a><a href="start.html">Find homes for you</a><a href="map.html?tab=saved">Saved homes</a></nav>
      <nav class="foot__links" aria-label="More"><span class="label">RabbitNest</span><a href="safety.html">Rent safely</a><a href="landlords.html">For landlords</a></nav>
    </div>
    <div class="foot__base"><span>© ${new Date().getFullYear()} RabbitNest · We never take rent or deposits · Listings are not verified</span><a class="credit" href="https://annontrix.vercel.app" target="_blank" rel="noopener noreferrer">${FOX}<span>Made by Annontrix</span><span class="vh"> (opens in a new tab)</span></a></div>
  </div>
</footer>`}
<script src="assets/js/data.js?v=${V}"></script>
<script src="assets/js/core.js?v=${V}"></script>
${scripts.map((s) => `<script src="assets/${s.startsWith('vendor/') ? s : 'js/' + s}?v=${V}"></script>`).join('\n')}
</body>
</html>
`;
}

const src = path.join(root, 'src');
for (const f of fs.readdirSync(src).filter((n) => n.endsWith('.html'))) {
  const raw = fs.readFileSync(path.join(src, f), 'utf8');
  const m = raw.match(/^<!--([\s\S]*?)-->\n/);
  const meta = m ? JSON.parse(m[1]) : {};
  const body = m ? raw.slice(m[0].length) : raw;
  fs.writeFileSync(path.join(root, f), shell({ ...meta, body, page: f.replace('.html', '') }));
  console.log('built', f);
}
