/* OsNit close-up map: once you zoom in far enough, the globe fills with live map tiles (dark, satellite or streets),
   down to street level, under every layer. Tiles are standard Web Mercator (z/x/y); each one is drawn onto the
   orthographic globe by mapping three of its corners, which is exact enough at the zoom levels where tiles show.
   Nothing is sent but the tile requests themselves; the chosen style is kept in this browser (osnit.view.map). */
(function (OS) {
  'use strict';
  // All three styles come from Esri's public ArcGIS Online tile servers: no key, free for non-commercial use with the
  // credit shown, and served from Esri's own CDN. (CARTO's basemaps, used before, began answering keyless requests with
  // an "API KEY REQUIRED" watermark in 2026.) max is the deepest level each has real detail for; past it the sharpest
  // tiles are enlarged. Dark is the street map drawn through a canvas filter, which keeps street-level detail; a browser
  // without canvas filters gets Esri's dark grey canvas instead (detail to level 16).
  var ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  var STREET_CREDIT = 'Esri, HERE, Garmin, USGS, NRCan, METI, © OpenStreetMap contributors and the GIS user community';
  var STYLES = {
    dark: { label: 'Dark', max: 19, url: ESRI + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}', filter: 'invert(1) hue-rotate(180deg) brightness(0.85) contrast(0.92) saturate(0.55)',
      fallback: { max: 16, url: ESRI + 'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}', labels: ESRI + 'Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
        credit: 'Esri, HERE, Garmin, © OpenStreetMap contributors and the GIS user community' },
      credit: STREET_CREDIT },
    satellite: { label: 'Satellite', max: 19, url: ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}',
      labels: ESRI + 'Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      credit: 'Imagery: Esri, Vantor, Earthstar Geographics and the GIS user community' },
    streets: { label: 'Streets', max: 19, url: ESRI + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}', credit: STREET_CREDIT }
  };
  // canvas filters (Chrome, Edge, Firefox, Safari 18+); without them the dark style uses its fallback service
  var canFilter = (function () { try { var c = document.createElement('canvas').getContext('2d'); return c && 'filter' in c; } catch (e) { return false; } })();
  if (!canFilter) { var fb = STYLES.dark.fallback; STYLES.dark = { label: 'Dark', max: fb.max, url: fb.url, labels: fb.labels, credit: fb.credit }; }
  var ORDER = ['dark', 'satellite', 'streets', 'off'];
  var T = OS.tiles = { style: OS.store.get('view.map', 'dark'), STYLES: STYLES, from: 4.5, active: false, z: 0 };
  if (!(T.style in STYLES) && T.style !== 'off') T.style = 'dark';

  var D = Math.PI / 180, cache = new Map(), MAXC = 600, pending = 0, MAXP = 24;
  var hiDpi = (window.devicePixelRatio || 1) > 1.4;
  function lon2x(lon, z) { return (lon + 180) / 360 * Math.pow(2, z); }
  function lat2y(lat, z) { var r = Math.max(-85.05, Math.min(85.05, lat)) * D; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); }
  function x2lon(x, z) { return x / Math.pow(2, z) * 360 - 180; }
  function y2lat(y, z) { var n = Math.PI - 2 * Math.PI * y / Math.pow(2, z); return Math.atan(Math.sinh(n)) / D; }

  function url(tpl, st, z, x, y) {
    var s = st.sub ? st.sub[(x + y) % st.sub.length] : '';
    return tpl.replace('{s}', s).replace('{z}', z).replace('{x}', x).replace('{y}', y).replace('{r}', st.retina && hiDpi ? '@2x' : '');
  }
  // A loaded tile image, or null (and the load is started, a few at a time, newest view first).
  function tile(key, src, want) {
    var t = cache.get(key);
    if (t) { cache.delete(key); cache.set(key, t); return t.ok ? t.img : null; }   // keep recently used ones at the end
    if (!want || pending >= MAXP) return null;
    t = { img: new Image(), ok: false }; pending++;
    t.img.crossOrigin = 'anonymous'; t.img.referrerPolicy = 'no-referrer';
    t.img.onload = function () { t.ok = true; pending--; OS.view.redraw(); };
    t.img.onerror = function () { pending--; t.bad = true; };
    t.img.src = src; cache.set(key, t);
    if (cache.size > MAXC) { var it = cache.keys(); for (var k = 0; k < 60; k++) cache.delete(it.next().value); }
    return null;
  }

  // Draw img (or the part sx, sy, sw, sh of it) onto the globe square of tile x, y at zoom z. Each piece is placed by
  // three projected corners (an affine map); a tile that is large on screen is cut into pieces so the curve of the
  // globe and of the Mercator rows leaves no gaps.
  function pt(V, fx, fy, z) { var p = V.p3(x2lon(fx, z), y2lat(fy, z), 0); return p[2] && p[3] > 0 ? [p[0], p[1]] : null; }
  function place(g, V, img, z, x, y, sx, sy, sw, sh) {
    var a = pt(V, x, y, z), d = pt(V, x + 1, y + 1, z); if (!a || !d) return false;
    var size = Math.hypot(d[0] - a[0], d[1] - a[1]), n = Math.max(1, Math.min(8, Math.ceil(size / 110)));
    for (var j = 0; j < n; j++) for (var i = 0; i < n; i++) {
      var fx = x + i / n, fy = y + j / n, p0 = pt(V, fx, fy, z), p1 = pt(V, fx + 1 / n, fy, z), p2 = pt(V, fx, fy + 1 / n, z);
      if (!p0 || !p1 || !p2) continue;
      var qw = sw / n, qh = sh / n, k = 1 + 1.2 / Math.max(8, size / n);   // about a pixel of overlap hides the seams
      g.setTransform(V.dpr * (p1[0] - p0[0]) * k / qw, V.dpr * (p1[1] - p0[1]) * k / qw, V.dpr * (p2[0] - p0[0]) * k / qh, V.dpr * (p2[1] - p0[1]) * k / qh, V.dpr * p0[0], V.dpr * p0[1]);
      g.drawImage(img, sx + i * qw, sy + j * qh, qw, qh, 0, 0, qw, qh);
    }
    return true;
  }

  // The tile range that covers what is on screen, found by sampling the visible part of the disk.
  function bounds(V, W, H) {
    var lo = 1e9, hi = -1e9, la0 = 90, la1 = -90, n = 0, ref = V.lon;
    for (var i = 0; i <= 8; i++) for (var j = 0; j <= 8; j++) {
      var p = V.invert(W * i / 8, H * j / 8); if (!p || isNaN(p[0])) continue;
      var d = ((p[0] - ref + 540) % 360) - 180; n++;   // longitudes unwrapped around the view centre
      lo = Math.min(lo, ref + d); hi = Math.max(hi, ref + d); la0 = Math.min(la0, p[1]); la1 = Math.max(la1, p[1]);
    }
    return n ? { lo: lo, hi: hi, la0: la0, la1: la1 } : null;
  }

  // Called by the globe after the ocean is drawn; returns true when tiles cover the view (the globe then skips its outline).
  T.draw = function (g, V, W, H) {
    T.active = false; var st = STYLES[T.style];
    // the tile zoom whose pixels match the screen's at the view centre
    var z = Math.log2(2 * Math.PI * V.R * Math.cos(Math.max(-80, Math.min(80, V.lat)) * D) / 256);
    T.z = z;
    if (!st || z < T.from) { credit(''); return false; }
    var zi = Math.max(1, Math.min(st.max, Math.round(z))), bb = bounds(V, W, H); if (!bb) return false;
    var n = Math.pow(2, zi), x0 = Math.floor(lon2x(bb.lo, zi)), x1 = Math.floor(lon2x(bb.hi, zi)), y0 = Math.max(0, Math.floor(lat2y(bb.la1, zi))), y1 = Math.min(n - 1, Math.floor(lat2y(bb.la0, zi)));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > 160) return false;   // a view this wide still shows the plain globe
    g.save(); g.beginPath(); g.arc(V.cx, V.cy, V.R, 0, 7); g.clip();
    var cxT = lon2x(V.lon, zi), cyT = lat2y(V.lat, zi), list = [];
    for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) list.push([x, y, (x + .5 - cxT) * (x + .5 - cxT) + (y + .5 - cyT) * (y + .5 - cyT)]);
    list.sort(function (a, b) { return a[2] - b[2]; });   // the middle of the screen loads first
    var layers = [['b', st.url]]; if (st.labels) layers.push(['l', st.labels]);
    layers.forEach(function (ly) {
      g.filter = ly[0] === 'b' && st.filter ? st.filter : 'none';
      list.forEach(function (t) {
        var x = ((t[0] % n) + n) % n, y = t[1], img = tile(T.style + ly[0] + zi + '/' + x + '/' + y, url(ly[1], st, zi, x, y), true);
        if (img) { place(g, V, img, zi, t[0], y, 0, 0, img.width, img.height); return; }
        if (ly[0] !== 'b') return;
        for (var up = 1; up <= 5 && zi - up >= 1; up++) {   // until it arrives, stretch a cached coarser tile over the gap
          var pz = zi - up, px = x >> up, py = y >> up, pimg = tile(T.style + 'b' + pz + '/' + px + '/' + py, '', false);
          if (!pimg) continue; var f = 1 << up, s = pimg.width / f;
          place(g, V, pimg, zi, t[0], y, (x - px * f) * s, (y - py * f) * s, s, s); break;
        }
      });
    });
    g.filter = 'none'; g.restore(); g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    T.active = true; credit(st.credit + (z > st.max + 0.5 ? ' · enlarged past level ' + st.max : '')); return true;
  };

  var creditEl = null, last = null;
  function credit(text) {
    if (text === last) return; last = text;
    creditEl = creditEl || document.getElementById('mapCredit'); if (!creditEl) return;
    creditEl.textContent = text; creditEl.hidden = !text;
    var b = document.getElementById('mapStyle'); if (b) b.hidden = !text && !(T.style === 'off' && T.z >= T.from);
  }
  T.set = function (s) { T.style = s; OS.store.set('view.map', s); last = null; OS.view.redraw(); syncUI(); };
  function syncUI() {
    var sel = document.getElementById('mapSel'); if (sel) sel.value = T.style;
    var b = document.getElementById('mapStyle'); if (b) b.textContent = 'Map: ' + (STYLES[T.style] ? STYLES[T.style].label : 'Off');
  }
  OS.on('boot', function () {
    var sel = document.getElementById('mapSel'); if (sel) sel.onchange = function () { T.set(sel.value); };
    var b = document.getElementById('mapStyle'); if (b) b.onclick = function () { T.set(ORDER[(ORDER.indexOf(T.style) + 1) % ORDER.length]); };
    syncUI();
  });
})(window.OS);
