# Small Nest — RabbitNest frontend redesign (v7)

Static, frontend-only redesign of RabbitNest. Sample data only, no backend.

- Live preview: https://rabbitnest-v7.vercel.app
- Pages: `index.html` (home), `start.html` (questionnaire), `map.html` (Ontario map), `home.html?id=N` (home details + booking), `safety.html`, `landlords.html`, `404.html`
- Edit `src/*.html` and `assets/`, then run `node tools/build.mjs` to rebuild the pages. Sample data: `tools/data.mjs` → `assets/js/data.js`.
- Run locally: `python3 -m http.server 4780` inside this folder.
- Deploy: `vercel deploy --prod` from this folder (`vercel.json` sets security headers).
- Libraries (vendored in `assets/vendor`): MapLibre GL 4.7.1 (map tiles from OpenFreeMap), GSAP 3.13 + ScrollTrigger + SplitText, Lenis.
- Photos are Unsplash images (illustrative); all homes, reviews and demand data are fictional samples.
