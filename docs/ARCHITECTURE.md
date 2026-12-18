# Architecture

```
index.html ── css/osnit.css
  js/vendor/      d3-geo, d3-array, topojson-client, satellite.js (served from this repository)
  js/core.js      OS namespace: events, fetch with timeout, feeds and their pills, layers, tabs, ticker, helpers
  js/globe.js     orthographic globe on a canvas: land, borders, night, layers by z, drag/zoom/click, picking
  js/charts.js    small bar and line charts on canvas
  js/feeds/*.js   one file per feed: load (snapshot or live), a globe layer, a tab
  js/brief.js     the rule-based brief and the Sources tab
  js/vela.js      Vela's Q&A and animation (drawing: mee/vela.js)
  js/app.js       boot, clock, search, "What is over me?", point intelligence
collector/        run.py + agents/*.py (stdlib) -> data/*.json, data/tle-active.txt, data/status.json
tests/            offline collector tests
.github/workflows pages.yml (collect + deploy, about hourly), checks.yml, mee-check.yml
```

**Satellites.** ~13,000 element sets are parsed once and propagated with SGP4 in a Web Worker every few seconds
(Float32Array positions), so the page stays smooth. Selecting a satellite draws its ground track (±50 minutes), its
footprint and, when you have chosen a point, its passes.

**Feeds.** Each feed registers with `OS.feed` (status pill and Sources row), draws through `OS.layer` and shows a tab
through `OS.tab`. `OS.localOrLive(name, url)` prefers the collector snapshot in `data/` and falls back to the live API.

**The brief.** `OS.brief.findings()` turns every feed into ranked findings by fixed thresholds (M6+ quakes, tsunami
flags, Kp ≥ 5, M and X flares, NOAA scales ≥ 2, emergency squawks, launches within 24 h, asteroids inside one lunar
distance, storms, volcanoes, extreme warnings). No model writes it.

**Adding a feed.** Add `js/feeds/<name>.js` (feed, layer, tab), a script tag in `index.html`, and if the browser cannot
read it, a collector agent in `collector/agents/<name>.py` with an offline test.
