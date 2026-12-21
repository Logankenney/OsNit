/* OsNit globe: an orthographic Earth drawn on a canvas with d3-geo (land, borders, graticule, night side), and a 3D
   point projection for every layer, so a satellite can sit at its true altitude (the GEO belt rings the globe).
   Drag to turn, wheel or pinch to zoom, click to inspect. */
(function (OS) {
  'use strict';
  var canvas, ctx, dpr = 1, W = 0, H = 0;
  var V = OS.view = { lon: OS.store.get('view.lon', 10), lat: OS.store.get('view.lat', 25), zoom: OS.store.get('view.zoom', 1), R: 300, cx: 0, cy: 0,
    spin: !OS.reduced && OS.store.get('view.spin', true), night: OS.store.get('view.night', true), trueAlt: OS.store.get('view.trueAlt', true) };
  var proj = d3.geoOrthographic().clipAngle(90).precision(0.4), path, land = null, borders = null, graticule = d3.geoGraticule10();
  var lastInteract = 0, dirty = true, target = null, sel = null;
  var D = Math.PI / 180;

  // Rotation shared with d3 (rotate [-lon, -lat, 0]), written out for speed: returns [X, Y, depth] on the unit sphere.
  var cl, sl, cp, sp;
  function setRot() { cl = Math.cos(-V.lon * D); sl = Math.sin(-V.lon * D); cp = Math.cos(-V.lat * D); sp = Math.sin(-V.lat * D); }
  function rot(lon, lat) {
    var la = lat * D, lo = lon * D, c = Math.cos(la), x0 = c * Math.cos(lo), y0 = c * Math.sin(lo), z = Math.sin(la);
    var x = x0 * cl - y0 * sl, y = x0 * sl + y0 * cl;          // turn by -lon0 about the pole
    return [y, z * cp + x * sp, x * cp - z * sp];               // tilt by -lat0: screen X, screen Y, depth
  }
  // Screen position of a point at altitude altKm; out[2] is 1 when it can be seen (in front, or outside the disk).
  var OUT = [0, 0, 0];
  V.p3 = function (lon, lat, altKm) {
    var r = rot(lon, lat), k = 1 + (V.trueAlt ? (altKm || 0) : Math.min(altKm || 0, 900)) / OS.R_EARTH;
    var X = r[0] * k, Y = r[1] * k;
    OUT[0] = V.cx + V.R * X; OUT[1] = V.cy - V.R * Y; OUT[2] = (r[2] > 0 || X * X + Y * Y > 1) ? 1 : 0; OUT[3] = r[2];
    return OUT;
  };
  V.MAXZ = 60000;   // set from the screen size in resize()
  V.visibleLL = function (lon, lat) { return rot(lon, lat)[2] > 0; };
  V.invert = function (x, y) { return proj.invert([x, y]); };
  V.redraw = function () { dirty = true; };
  V.geo = function (g, geo) { g.beginPath(); path(geo); };   // trace a GeoJSON object on the globe (clipped at the limb)
  V.goto = function (lon, lat, zoom) { target = { lon: lon, lat: Math.max(-89, Math.min(89, lat)), zoom: Math.min(V.MAXZ, zoom || V.zoom), t0: performance.now(), from: { lon: V.lon, lat: V.lat, zoom: V.zoom } }; V.spin = false; syncSpin(); };
  V.select = function (s) { sel = s; dirty = true; };
  V.selected = function () { return sel; };

  function resize() {
    var b = canvas.parentNode.getBoundingClientRect(); dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(200, b.width); H = Math.max(200, b.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); dirty = true;
    // deepest zoom: about map level 21 at the equator (building level), whatever the screen size; past a map style's
    // own deepest level (19 or 20) its sharpest tiles are enlarged (js/tiles.js)
    V.MAXZ = Math.pow(2, 21) * 256 / (2 * Math.PI * 0.42 * Math.min(W, H)); if (V.zoom > V.MAXZ) V.zoom = V.MAXZ;
  }
  function frameSetup() {
    V.cx = W / 2; V.cy = H / 2; V.R = Math.min(W, H) * 0.42 * V.zoom;
    proj.rotate([-V.lon, -V.lat, 0]).scale(V.R).translate([V.cx, V.cy]); setRot(); V.dpr = dpr;
  }
  function drawEarth(now) {
    var g = ctx;
    // atmosphere glow
    var grd = g.createRadialGradient(V.cx, V.cy, V.R * .96, V.cx, V.cy, V.R * 1.18);
    grd.addColorStop(0, 'rgba(120,150,255,.35)'); grd.addColorStop(.4, 'rgba(110,80,255,.12)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.beginPath(); g.arc(V.cx, V.cy, V.R * 1.18, 0, 7); g.fill();
    // ocean
    var oc = g.createRadialGradient(V.cx - V.R * .3, V.cy - V.R * .35, V.R * .1, V.cx, V.cy, V.R);
    oc.addColorStop(0, '#16204a'); oc.addColorStop(1, '#070a1e');
    g.fillStyle = oc; g.beginPath(); g.arc(V.cx, V.cy, V.R, 0, 7); g.fill();
    // close up, the live map tiles (js/tiles.js) replace the outline globe
    var tiled = OS.tiles && OS.tiles.draw(g, V, W, H);
    // graticule
    if (!tiled) { g.beginPath(); path(graticule); g.strokeStyle = 'rgba(160,140,255,.10)'; g.lineWidth = .7; g.stroke(); }
    if (land && !tiled) { g.beginPath(); path(land); g.fillStyle = '#1b1838'; g.fill(); g.strokeStyle = 'rgba(160,120,255,.55)'; g.lineWidth = .8; g.stroke(); }
    if (borders && !tiled) { g.beginPath(); path(borders); g.strokeStyle = 'rgba(200,190,255,.16)'; g.lineWidth = .5; g.stroke(); }
    if (V.night) {
      var s = OS.subsolar(new Date(now)), anti = [s.lon + 180, -s.lat];
      g.beginPath(); path(d3.geoCircle().center(anti).radius(90)()); g.fillStyle = 'rgba(0,0,8,.42)'; g.fill();
      g.beginPath(); path(d3.geoCircle().center(anti).radius(84)()); g.fillStyle = 'rgba(0,0,8,.18)'; g.fill();
      var sp = V.p3(s.lon, s.lat, 0); if (sp[2]) { g.beginPath(); g.arc(sp[0], sp[1], 5, 0, 7); g.fillStyle = 'rgba(255,214,102,.9)'; g.fill();
        g.beginPath(); g.arc(sp[0], sp[1], 11, 0, 7); g.strokeStyle = 'rgba(255,214,102,.35)'; g.lineWidth = 2; g.stroke(); }
    }
    // rim
    g.beginPath(); g.arc(V.cx, V.cy, V.R, 0, 7); g.strokeStyle = 'rgba(160,120,255,.6)'; g.lineWidth = 1.2; g.stroke();
  }
  function draw(now) {
    frameSetup();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    drawEarth(now);
    V.now = now;
    OS.layers.forEach(function (l) { if (l.visible && l.draw) { try { l.draw(ctx, V, now); } catch (e) { console.error('[OsNit layer ' + l.id + ']', e); } } });
    if (sel && sel.draw) { try { sel.draw(ctx, V, now); } catch (e) { console.error(e); } }
    var hc = document.getElementById('hudCounts');
    if (hc) hc.innerHTML = 'centre <b>' + OS.ll(V.lat, V.lon) + '</b> · zoom <b>' + (V.zoom < 100 ? V.zoom.toFixed(1) : OS.num(V.zoom)) + '×</b>' + (OS.tiles && OS.tiles.active ? ' · map level <b>' + Math.round(OS.tiles.z) + '</b>' : '');
  }
  var lastDraw = 0, anim = false;
  function loop(t) {
    requestAnimationFrame(loop);
    if (target) {
      var u = Math.min(1, (t - target.t0) / 1200), e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      var dl = ((target.lon - target.from.lon + 540) % 360) - 180;
      V.lon = target.from.lon + dl * e; V.lat = target.from.lat + (target.lat - target.from.lat) * e; V.zoom = target.from.zoom * Math.pow(target.zoom / target.from.zoom, e);
      dirty = true; if (u >= 1) { target = null; save(); }
    } else if (V.spin && t - lastInteract > 4000) { V.lon = (V.lon + 0.012 * Math.min(50, t - lastDraw) / 16 + 540) % 360 - 180; dirty = true; }
    anim = OS.layers.some(function (l) { return l.visible && l.animated; }) || !!sel;
    // live layers redraw at ~20 fps; a still globe only when something changed
    if (dirty || (anim && t - lastDraw > 50)) { draw(Date.now()); lastDraw = t; dirty = false; }
  }
  function save() { OS.store.set('view.lon', +V.lon.toFixed(2)); OS.store.set('view.lat', +V.lat.toFixed(2)); OS.store.set('view.zoom', +V.zoom.toFixed(2)); }
  function syncSpin() { var el = document.getElementById('spin'); if (el) el.checked = V.spin; OS.store.set('view.spin', V.spin); }

  // ---- interaction ----
  function bind() {
    var down = null, moved = 0, pts = {}, pinch0 = null;
    canvas.addEventListener('pointerdown', function (e) {
      canvas.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY];
      down = { x: e.clientX, y: e.clientY, lon: V.lon, lat: V.lat }; moved = 0; lastInteract = performance.now(); target = null; canvas.classList.add('drag');
      var ids = Object.keys(pts); if (ids.length === 2) { var a = pts[ids[0]], b = pts[ids[1]]; pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: V.zoom }; }
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!down) return; pts[e.pointerId] = [e.clientX, e.clientY]; if (tip) tip.hidden = true;
      var ids = Object.keys(pts);
      if (ids.length === 2 && pinch0) { var a = pts[ids[0]], b = pts[ids[1]]; V.zoom = Math.max(.6, Math.min(V.MAXZ, pinch0.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch0.d)); moved = 99; dirty = true; return; }
      var dx = e.clientX - down.x, dy = e.clientY - down.y; moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
      var k = 180 / Math.PI / V.R;
      V.lon = ((down.lon - dx * k) + 540) % 360 - 180; V.lat = Math.max(-89, Math.min(89, down.lat + dy * k));
      lastInteract = performance.now(); dirty = true;
    });
    function up(e) {
      delete pts[e.pointerId]; if (Object.keys(pts).length < 2) pinch0 = null;
      if (!down) return; canvas.classList.remove('drag');
      if (moved < 5) click(e);
      if (!Object.keys(pts).length) { down = null; save(); }
    }
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('pointermove', hover);
    canvas.addEventListener('pointerleave', function () { hoverQ = null; if (tip) tip.hidden = true; canvas.style.cursor = ''; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault(); var b = canvas.getBoundingClientRect();
      zoomAt(e.clientX - b.left, e.clientY - b.top, V.zoom * Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0025)); lastInteract = performance.now(); target = null; save();
    }, { passive: false });
    // double-click or double-tap: zoom in 2.5 times towards that spot
    canvas.addEventListener('dblclick', function (e) { var b = canvas.getBoundingClientRect(), ll = V.invert(e.clientX - b.left, e.clientY - b.top);
      if (ll && !isNaN(ll[0]) && Math.hypot(e.clientX - b.left - V.cx, e.clientY - b.top - V.cy) <= V.R) V.goto(ll[0], ll[1], Math.min(V.MAXZ, V.zoom * 2.5)); });
    window.addEventListener('resize', resize);
    var sp = document.getElementById('spin'); if (sp) { sp.checked = V.spin; sp.onchange = function () { V.spin = sp.checked; syncSpin(); }; }
    var nt = document.getElementById('night'); if (nt) { nt.checked = V.night; nt.onchange = function () { V.night = nt.checked; OS.store.set('view.night', V.night); dirty = true; }; }
    var ta = document.getElementById('orbits3d'); if (ta) { ta.checked = V.trueAlt; ta.onchange = function () { V.trueAlt = ta.checked; OS.store.set('view.trueAlt', V.trueAlt); dirty = true; }; }
    document.querySelectorAll('[data-look]').forEach(function (b) { b.onclick = function () { var p = b.getAttribute('data-look').split(','); V.goto(+p[0], +p[1], p[1] === '61' ? 6 : 1.2); }; });
    OS.on('goto', function (g) { V.goto(g.lon, g.lat, g.zoom || Math.max(V.zoom, 2.2)); });
    OS.on('redraw', function () { dirty = true; });
    OS.on('deselect', function () { sel = null; dirty = true; });
  }
  // ---- picking: every clickable thing on the map ----
  // A layer opts in with hits() -> {xs, ys, n} (screen positions it filled while drawing; -1e4 = not drawn) and
  // describe(i) -> {kind, color, title, sub, ll: [lon, lat, altKm], open()}. OS.pointLayer (core.js) builds both for a
  // plain point feed. A layer with only the older pick(x, y) still works. Clicking one thing opens its details; where
  // several sit under the pointer (a finger covers many), a short list lets you choose; empty ground gives point
  // intelligence. With a mouse, hovering names what is under the pointer.
  function candidates(x, y, r) {
    var out = [], r2 = r * r;
    OS.layers.forEach(function (l) {
      if (!l.visible) return;
      if (l.hits && l.describe) {
        var h = l.hits(); if (!h || !h.n) return; var w = l.pickWeight || 1;
        for (var i = 0; i < h.n; i++) { var dx = h.xs[i] - x, dy = h.ys[i] - y, d2 = dx * dx + dy * dy; if (d2 <= r2) out.push({ l: l, i: i, d: Math.sqrt(d2) * w }); }
      } else if (l.pick) { var p = l.pick(x, y, V); if (p && p.d <= r) out.push({ l: l, d: p.d, legacy: p }); }
    });
    return out.sort(function (a, b) { return a.d - b.d; });
  }
  function info(c) {
    var o = c.legacy ? { title: c.l.label, open: c.legacy.open } : (c.l.describe(c.i) || {});
    o.kind = o.kind || c.l.label; o.color = o.color || c.l.color; return o;
  }
  function ring(ll, color) {
    return { draw: function (g, V) { var p = V.p3(ll[0], ll[1], ll[2] || 0); if (!p[2] || p[3] <= 0) return;
      g.beginPath(); g.arc(p[0], p[1], 8 + 3 * Math.sin(Date.now() / 250), 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.stroke();
      g.beginPath(); g.arc(p[0], p[1], 13, 0, 7); g.strokeStyle = color || 'rgba(255,255,255,.5)'; g.lineWidth = 1; g.stroke(); } };
  }
  // Open one item: ring it on the map (its own open() may draw a richer selection instead), then show its details.
  OS.openItem = function (o) { if (o.ll) V.select(ring(o.ll, o.color)); o.open(); dirty = true; };
  function chooser(list, ll) {
    var shown = list.slice(0, 10);
    OS.inspect('<div class="kind" style="color:var(--accent2)">' + list.length + ' things here</div><h4>Which one?</h4><ul class="list pickList">' +
      shown.map(function (o, k) { return '<li data-k="' + k + '"><span class="m"><i style="background:' + OS.esc(o.color) + '"></i></span><span>' + OS.esc(o.title) +
        '<small>' + OS.esc(o.kind) + (o.sub ? ' · ' + OS.esc(o.sub) : '') + '</small></span><span class="r">›</span></li>'; }).join('') +
      (ll ? '<li data-k="pt"><span class="m"><i style="background:#fff"></i></span><span>Point intelligence<small>weather, sky and what is near this spot</small></span><span class="r">›</span></li>' : '') +
      '</ul>' + (list.length > shown.length ? '<p class="note">' + (list.length - shown.length) + ' more: zoom in to separate them.</p>' : ''));
    var el = document.getElementById('inspect');
    el.querySelectorAll('.pickList li').forEach(function (li) { li.onclick = function () { var k = li.getAttribute('data-k');
      if (k === 'pt') OS.emit('point', { lon: ll[0], lat: ll[1] }); else OS.openItem(shown[+k]); }; });
  }
  // Zoom to z keeping the place under (x, y) where it is, so you can wheel straight into a street.
  function zoomAt(x, y, z) {
    z = Math.max(.6, Math.min(V.MAXZ, z)); var ll = V.invert(x, y), f = 1 - V.zoom / z;
    if (ll && !isNaN(ll[0]) && Math.hypot(x - V.cx, y - V.cy) <= V.R && z > V.zoom) {
      var dl = ((ll[0] - V.lon + 540) % 360) - 180;
      V.lon = ((V.lon + dl * f) + 540) % 360 - 180; V.lat = Math.max(-89, Math.min(89, V.lat + (ll[1] - V.lat) * f));
    }
    V.zoom = z; dirty = true;
  }
  function click(e) {
    var b = canvas.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    var c = candidates(x, y, touch ? 20 : 10), ll = V.invert(x, y);
    if (!ll || isNaN(ll[0]) || Math.hypot(x - V.cx, y - V.cy) > V.R) ll = null;
    if (c.length) {
      var one = c.length === 1 || (c[0].d <= (touch ? 8 : 4) && c[1].d > c[0].d * 2 + 2);
      if (one) OS.openItem(info(c[0])); else chooser(c.slice(0, 40).map(info), ll);
      dirty = true; return;
    }
    if (!ll) { OS.inspect(null); return; }
    OS.emit('point', { lon: ll[0], lat: ll[1] });
  }
  var tip = null, hoverQ = null;
  function hover(e) {
    if (e.pointerType !== 'mouse' || e.buttons) return;
    hoverQ = e; if (hover.busy) return; hover.busy = true;
    requestAnimationFrame(function () {
      hover.busy = false; var ev = hoverQ; if (!ev) return;
      var b = canvas.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top, c = candidates(x, y, 10);
      if (!tip) { tip = document.createElement('div'); tip.className = 'maptip'; canvas.parentNode.appendChild(tip); }
      if (!c.length) { tip.hidden = true; canvas.style.cursor = ''; return; }
      var o = info(c[0]); canvas.style.cursor = 'pointer';
      tip.innerHTML = '<b style="color:' + OS.esc(o.color) + '">' + OS.esc(o.title) + '</b> <span>' + OS.esc(o.kind) + '</span>' + (c.length > 1 ? ' <em>+' + (c.length - 1) + ' more</em>' : '');
      tip.style.left = Math.min(x + 14, b.width - 220) + 'px'; tip.style.top = (y + 14) + 'px'; tip.hidden = false;
    });
  }
  // Nearest screen point among parallel arrays xs, ys (filled while drawing); returns {i, d}.
  OS.nearest = function (xs, ys, n, x, y) {
    var bi = -1, bd = 1e9; for (var i = 0; i < n; i++) { var dx = xs[i] - x, dy = ys[i] - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; } }
    return bi < 0 ? null : { i: bi, d: Math.sqrt(bd) };
  };

  OS.initGlobe = function () {
    canvas = document.getElementById('globe'); ctx = canvas.getContext('2d'); path = d3.geoPath(proj, ctx);
    resize(); bind(); requestAnimationFrame(loop);
    Promise.all([fetch('data/static/land-50m.json').then(function (r) { return r.json(); }), fetch('data/static/countries-110m.json').then(function (r) { return r.json(); })])
      .then(function (t) { land = topojson.feature(t[0], t[0].objects.land); borders = topojson.mesh(t[1], t[1].objects.countries, function (a, b) { return a !== b; }); dirty = true; })
      .catch(function (e) { console.error('[OsNit] world outline', e); });
  };
})(window.OS);
