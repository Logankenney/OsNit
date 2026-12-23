# Architecture

```
index.html ── css/osnit.css, css/shell.css
  js/vendor/      d3-geo, d3-array, topojson-client, satellite.js (served from this repository)
  js/core.js      OS namespace: events, fetch with timeout, feeds and their pills, layers, tabs, ticker, helpers
  js/globe.js     orthographic globe on a canvas: land, borders, night, layers by z, drag/zoom/click, picking
  js/tiles.js     the close-up live map: dark, satellite or street tiles once you zoom in, down to street level
  js/charts.js    small bar and line charts on canvas
  js/feeds/*.js   one file per feed: load (snapshot or live), a globe layer, a tab (lookup.js: airline and flag lists)
  js/brief.js     the rule-based brief and the Sources tab
  js/vela.js      Vela's Q&A and animation (drawing: mee/vela.js)
  js/app.js       boot, clock, search, "What is over me?", point intelligence
  js/shell.js     share links (view in the URL hash), place search, priority alerts, shortcuts, phone Layers drawer
  sw.js           service worker: network first, this site's own files kept for offline (manifest.webmanifest, icons/)
collector/        run.py + agents/*.py (stdlib) -> data/*.json, data/tle-active.txt, data/status.json
tests/            offline collector tests
.github/workflows pages.yml (collect + deploy, about hourly), checks.yml, mee-check.yml
```

**Satellites.** ~13,000 element sets are parsed once and propagated with SGP4 in a Web Worker every few seconds
(Float32Array positions), so the page stays smooth. Selecting a satellite draws its ground track (±50 minutes), its
footprint and, when you have chosen a point, its passes.

**Eyes in space.** `js/feeds/eyes.js` is a catalogue of telescopes, Sun watchers, weather and Earth imagers and crewed
stations, keyed by NORAD id (`OS.state.eyes.of(norad)`), each with its feeds: a fixed "latest" picture the publisher
overwrites, a NASA GIBS daily mosaic around the satellite's ground point, an ESA image RSS feed, the NASA Image Library or
DSCOVR EPIC. When a satellite card opens, `satellites.js` calls `OS.state.eyes.attach(i)`, which adds a live feed updated
every second (position, height, speed, sunlight), the satellite's own pictures if it has any, the ground under it and
tracking links. Nothing is copied or collected: the browser loads each picture from its publisher. Objects too far out to
draw (Webb, SOHO, DSCOVR) open their own card from the Telescopes tab.

**Feeds.** Each feed registers with `OS.feed` (status pill and Sources row), draws through `OS.layer` and shows a tab
through `OS.tab`. `OS.localOrLive(name, url)` prefers the collector snapshot in `data/` and falls back to the live API.

**The brief.** `OS.brief.findings()` turns every feed into ranked findings by fixed thresholds (M6+ quakes, tsunami
flags, Kp ≥ 5, M and X flares, NOAA scales ≥ 2, emergency squawks, launches within 24 h, asteroids inside one lunar
distance, storms, volcanoes, extreme warnings). No model writes it.

**Close-up map.** Past map level 4.5 the globe fills with Web Mercator tiles (Esri's no-key ArcGIS Online servers: the
World Street Map, the same map darkened by a canvas filter, or World Imagery with place labels), chosen under View or with the Map button on the globe and kept in this browser. Each
tile is cut into pieces placed by three projected corners, so it follows the curve of the globe. The wheel zooms towards
the pointer, double-click or double-tap zooms in 2.5 times, and the deepest zoom is about map level 21 at the equator (past level 19, where the free tiles stop, the sharpest tiles are enlarged).
The tile credit shows bottom right whenever tiles are on screen.

**Map items you can click.** Every layer whose marks can be clicked gives `hits()` (the screen positions it filled while
drawing) and `describe(i)` (kind, colour, title, a short line, its `[lon, lat, altKm]` and `open()`). `js/globe.js` uses
them for all layers at once: one item under the pointer opens its details card, several (a finger covers many) give a
"Which one?" list with point intelligence at the end, and a mouse hover names what is under it. The card is built with
`OS.details({ kind, color, title, sub, rows, goto, links })`: facts, a "Zoom to it" button and links to other sites.

A new point feed (trucks, for example) needs no picking code: `OS.pointLayer({ id, label, color, z, list, lon, lat,
heading, title, sub, show })` in `js/core.js` draws the marks, makes them clickable and rings the chosen one, and `show(o)`
opens `OS.inspect(OS.details({...}))`. `js/feeds/lookup.js` names the airline behind a call sign and the flag behind an MMSI.

**Adding a feed.** Add `js/feeds/<name>.js` (feed, layer, tab), a script tag in `index.html`, and if the browser cannot
read it, a collector agent in `collector/agents/<name>.py` with an offline test.
