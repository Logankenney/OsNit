/* OsNit core: the shared state, the feed registry (status pills and the Sources tab), safe fetching, layers, tabs,
   the inspector and the ticker. Every feed module registers itself here. Nothing in OsNit writes anywhere: it only reads
   public data, and nothing is stored except this browser's own view settings (localStorage, key "osnit.*"). */
(function (root) {
  'use strict';
  var OS = root.OS = {
    state: {}, feeds: {}, layers: [], tabs: [], tickerItems: {}, here: null,
    reduced: root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches
  };

  // ---- events ----
  var subs = {};
  OS.on = function (ev, fn) { (subs[ev] = subs[ev] || []).push(fn); };
  OS.emit = function (ev, data) { (subs[ev] || []).forEach(function (fn) { try { fn(data); } catch (e) { console.error('[OsNit]', ev, e); } }); };

  // ---- text helpers (every value from a feed is escaped before it touches the page) ----
  OS.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  OS.safeUrl = function (u) { u = String(u || ''); return /^https:\/\//i.test(u) ? OS.esc(u) : ''; };
  OS.link = function (u, label) { var s = OS.safeUrl(u); return s ? '<a href="' + s + '" target="_blank" rel="noopener noreferrer">' + OS.esc(label || u) + '</a>' : OS.esc(label || ''); };
  OS.num = function (n, d) { if (n == null || isNaN(n)) return '–'; return Number(n).toLocaleString('en-US', { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: d || 0 }); };
  OS.pad = function (n) { return (n < 10 ? '0' : '') + n; };
  OS.utc = function (t) { var d = new Date(t); if (isNaN(d)) return '–'; return d.getUTCFullYear() + '-' + OS.pad(d.getUTCMonth() + 1) + '-' + OS.pad(d.getUTCDate()) + ' ' + OS.pad(d.getUTCHours()) + ':' + OS.pad(d.getUTCMinutes()) + 'Z'; };
  OS.ago = function (t) {
    var s = (Date.now() - new Date(t).getTime()) / 1000; if (isNaN(s)) return '–';
    var f = s < 0 ? 'in ' : '', a = Math.abs(s), p = s < 0 ? '' : ' ago';
    if (a < 60) return f + Math.round(a) + 's' + p; if (a < 3600) return f + Math.round(a / 60) + 'm' + p;
    if (a < 172800) return f + Math.round(a / 3600) + 'h' + p; return f + Math.round(a / 86400) + 'd' + p;
  };
  OS.dur = function (ms) {
    if (ms < 0) return 'T+ ' + OS.dur(-ms).replace('T- ', '');
    var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return 'T- ' + (d ? d + 'd ' : '') + OS.pad(h) + ':' + OS.pad(m) + ':' + OS.pad(x);
  };
  OS.ll = function (lat, lon) { return Math.abs(lat).toFixed(2) + '°' + (lat >= 0 ? 'N' : 'S') + ' ' + Math.abs(lon).toFixed(2) + '°' + (lon >= 0 ? 'E' : 'W'); };
  OS.$ = function (s, el) { return (el || document).querySelector(s); };
  OS.store = {
    get: function (k, d) { try { var v = localStorage.getItem('osnit.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem('osnit.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };

  // ---- fetching ----
  OS.fetch = function (url, opts) {
    opts = opts || {};
    var ctl = root.AbortController ? new AbortController() : null, timer = setTimeout(function () { if (ctl) ctl.abort(); }, opts.timeout || 20000);
    return fetch(url, { signal: ctl && ctl.signal, cache: opts.cache || 'default', credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (r) { clearTimeout(timer); if (!r.ok) throw new Error('HTTP ' + r.status); return opts.text ? r.text() : r.json(); },
        function (e) { clearTimeout(timer); throw e; });
  };
  // A collector snapshot (data/<name>, built by the Pages workflow's agents) first, else the live public source.
  OS.local = function (name, opts) { return OS.fetch('data/' + name + '?v=' + Math.floor(Date.now() / 600000), opts); };
  OS.localOrLive = function (name, liveUrl, opts) {
    return OS.local(name, opts).then(function (d) { if (d && d.status === 'unavailable') throw new Error('snapshot unavailable'); return { data: d, from: 'snapshot' }; })
      .catch(function () { if (!liveUrl) throw new Error('no snapshot and no live source'); return OS.fetch(liveUrl, opts).then(function (d) { return { data: d, from: 'live' }; }); });
  };

  // ---- feeds: status pills and the Sources tab ----
  OS.feed = function (id, meta) {
    var f = OS.feeds[id] = Object.assign({ id: id, status: 'off', count: null, updated: null, note: '', from: '' }, meta);
    renderPills(); return f;
  };
  OS.feedStatus = function (id, status, extra) {
    var f = OS.feeds[id]; if (!f) return; f.status = status; Object.assign(f, extra || {});
    if (status === 'ok') f.updated = f.updated || Date.now();
    renderPills(); OS.emit('feed', f);
  };
  function renderPills() {
    var el = document.getElementById('feedPills'); if (!el) return;
    el.innerHTML = Object.keys(OS.feeds).map(function (k) {
      var f = OS.feeds[k];
      var tip = f.label + ' · ' + f.status + (f.count != null ? ' · ' + OS.num(f.count) + ' records' : '') + (f.updated ? ' · updated ' + OS.utc(f.updated) : '') + (f.note ? ' · ' + f.note : '');
      return '<span class="pill ' + f.status + '" title="' + OS.esc(tip) + '">' + OS.esc(f.short || f.label) + '</span>';
    }).join('');
  }

  // ---- layers on the globe ----
  OS.layer = function (spec) {
    spec.visible = OS.store.get('layer.' + spec.id, spec.visible !== false);
    spec.count = spec.count || 0; OS.layers.push(spec); OS.layers.sort(function (a, b) { return (a.z || 0) - (b.z || 0); });
    renderLayers(); return spec;
  };
  OS.layerCount = function (id, n, sub) { var l = OS.layers.filter(function (x) { return x.id === id; })[0]; if (l) { l.count = n; if (sub != null) l.sub = sub; renderLayers(); } };
  // A clickable point layer for a simple feed (trucks, stations, buoys...): give it the list and how to read each item,
  // and it draws the marks, finds them under a click or tap, rings the chosen one and opens its details.
  //   OS.pointLayer({ id, label, color, order, z, list: () => [...], lon: o => .., lat: o => .., title: o => '..',
  //     show: o => OS.inspect(OS.details({...})),   // optional: alt (km), heading (deg), color, sub, kind, size
  //   })
  OS.pointLayer = function (spec) {
    var xs = new Float32Array(0), ys = new Float32Array(0), n = 0, items = [];
    function col(o) { return spec.colorOf ? spec.colorOf(o) || spec.color : spec.color; }
    var l = {};
    Object.keys(spec).forEach(function (k) { l[k] = spec[k]; });
    delete l.sub;   // a layer's own sub is the text under it in the layer list; spec.sub (per item) stays with describe()
    l.draw = function (g, V) {
      items = spec.list() || []; n = items.length; if (xs.length < n) { xs = new Float32Array(n); ys = new Float32Array(n); }
      var big = V.zoom > (spec.arrowZoom || 3), r = Math.min(8, 3 + V.zoom * 0.3), q = spec.size || (V.zoom > 1.6 ? 3.4 : 2.8);
      g.strokeStyle = 'rgba(5,6,20,.85)'; g.lineWidth = 1;
      for (var i = 0; i < n; i++) {
        var o = items[i], p = V.p3(spec.lon(o), spec.lat(o), spec.alt ? spec.alt(o) || 0 : 0); xs[i] = -1e4;
        if (!p[2] || p[3] <= 0) continue; xs[i] = p[0]; ys[i] = p[1]; g.fillStyle = col(o);
        var h = spec.heading ? spec.heading(o) : null;
        if (big && h != null) { var a = (h - 90) * Math.PI / 180; g.beginPath(); g.moveTo(p[0] + Math.cos(a) * r * 1.6, p[1] + Math.sin(a) * r * 1.6);
          g.lineTo(p[0] + Math.cos(a + 2.5) * r, p[1] + Math.sin(a + 2.5) * r); g.lineTo(p[0] + Math.cos(a - 2.5) * r, p[1] + Math.sin(a - 2.5) * r); g.closePath(); g.fill(); g.stroke(); }
        else { g.fillRect(p[0] - q / 2, p[1] - q / 2, q, q); if (big) g.strokeRect(p[0] - q / 2, p[1] - q / 2, q, q); }
      }
    };
    l.hits = function () { return { xs: xs, ys: ys, n: n }; };
    l.describe = function (i) {
      var o = items[i]; if (!o) return null;
      return { kind: spec.kind || spec.label, color: col(o), title: spec.title(o), sub: spec.sub ? spec.sub(o) : '',
        ll: [spec.lon(o), spec.lat(o), spec.alt ? spec.alt(o) || 0 : 0], open: function () { spec.show(o); } };
    };
    return OS.layer(l);
  };
  // The details card every map item uses: a coloured kind line, a title, rows of facts, a "zoom to" button and links.
  //   OS.details({ kind, color, title, sub, rows: [[label, value, isHtml?]], goto: [lon, lat, zoom], links: [[url, label]] })
  OS.details = function (d) {
    var links = (d.links || []).filter(function (x) { return x && OS.safeUrl(x[0]); });
    return '<div class="kind" style="color:' + OS.esc(d.color || 'var(--accent2)') + '">' + OS.esc(d.kind || '') + '</div><h4>' + OS.esc(d.title || '') + '</h4>' +
      (d.sub ? '<p class="note sub">' + OS.esc(d.sub) + '</p>' : '') + OS.kv(d.rows || []) +
      '<div class="acts">' + (d.goto ? '<button class="mini" data-goto="' + d.goto.map(Number).join(',') + '">Zoom to it</button>' : '') + (d.extra || '') + '</div>' +
      (links.length ? '<div class="more"><span>More on other sites</span>' + links.map(function (x) { return OS.link(x[0], x[1]); }).join('') + '</div>' : '');
  };
  function renderLayers() {
    var el = document.getElementById('layerList'); if (!el) return;
    el.innerHTML = OS.layers.slice().sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).map(function (l) {
      return '<label class="layer" style="color:' + l.color + '"><input type="checkbox" data-layer="' + l.id + '"' + (l.visible ? ' checked' : '') + '>' +
        '<span style="color:var(--ink)"><span class="sw"></span>' + OS.esc(l.label) + '</span><span class="n">' + (l.count ? OS.num(l.count) : '') + '</span>' +
        (l.sub ? '<small>' + OS.esc(l.sub) + '</small>' : '') + '</label>';
    }).join('');
  }
  document.addEventListener('change', function (e) {
    var id = e.target && e.target.getAttribute && e.target.getAttribute('data-layer'); if (!id) return;
    OS.layers.forEach(function (l) { if (l.id === id) { l.visible = e.target.checked; OS.store.set('layer.' + id, l.visible); } });
    OS.emit('redraw');
  });

  // ---- tabs ----
  OS.tab = function (spec) { OS.tabs.push(spec); OS.tabs.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }); renderTabs(); return spec; };
  OS.currentTab = OS.store.get('tab', 'brief');
  function renderTabs() {
    var el = document.getElementById('tabs'); if (!el) return;
    el.innerHTML = OS.tabs.map(function (t) {
      var c = t.badge ? t.badge() : '';
      return '<button role="tab" data-tab="' + t.id + '" aria-selected="' + (t.id === OS.currentTab) + '">' + OS.esc(t.label) + (c ? '<span class="c">' + OS.esc(c) + '</span>' : '') + '</button>';
    }).join('');
  }
  OS.showTab = function (id) { OS.currentTab = id; OS.store.set('tab', id); renderTabs(); OS.refreshTab(true); OS.emit('redraw'); };
  var tabTimer = null;
  OS.refreshTab = function (now) {
    if (tabTimer && !now) return;
    tabTimer = setTimeout(function () {
      tabTimer = null; renderTabs();
      var t = OS.tabs.filter(function (x) { return x.id === OS.currentTab; })[0] || OS.tabs[0]; if (!t) return;
      var body = document.getElementById('tabBody'), keep = body.scrollTop;
      try { body.innerHTML = t.render(); } catch (e) { console.error(e); body.innerHTML = '<p class="note warn">This panel could not be drawn: ' + OS.esc(e.message) + '</p>'; }
      body.scrollTop = keep; if (t.after) t.after(body);
    }, now ? 0 : 250);
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-tab]'); if (b) OS.showTab(b.getAttribute('data-tab'));
    var g = e.target.closest && e.target.closest('[data-goto]');
    if (g) { var p = g.getAttribute('data-goto').split(','); OS.emit('goto', { lon: +p[0], lat: +p[1], zoom: p[2] ? +p[2] : null, pick: g.getAttribute('data-pick') }); }
  });
  OS.on('feed', function () { OS.refreshTab(); });

  // ---- inspector ----
  OS.inspect = function (html) {
    var el = document.getElementById('inspect'); if (!el) return;
    if (!html) { el.hidden = true; el.innerHTML = ''; OS.emit('deselect'); return; }
    el.innerHTML = '<button class="x mini" aria-label="Close">×</button>' + html; el.hidden = false;
    el.querySelector('.x').onclick = function () { OS.inspect(null); };
  };
  OS.kv = function (rows) {
    return '<dl class="kv">' + rows.filter(function (r) { return r && r[1] != null && r[1] !== ''; }).map(function (r) { return '<dt>' + OS.esc(r[0]) + '</dt><dd>' + (r[2] ? r[1] : OS.esc(r[1])) + '</dd>'; }).join('') + '</dl>';
  };

  // ---- ticker ----
  OS.ticker = function (key, items) { OS.tickerItems[key] = items || []; renderTicker(); };
  var tickT = null;
  function renderTicker() {
    clearTimeout(tickT);
    tickT = setTimeout(function () {
      var all = []; Object.keys(OS.tickerItems).forEach(function (k) { all = all.concat(OS.tickerItems[k]); });
      all.sort(function (a, b) { return (b.w || 0) - (a.w || 0); });
      var el = document.getElementById('ticker'); if (!el) return;
      el.innerHTML = all.slice(0, 40).map(function (x) { return '<span><span class="k" style="color:' + (x.color || 'var(--accent)') + '">' + OS.esc(x.k) + '</span>' + OS.esc(x.text) + '</span>'; }).join('');
    }, 400);
  }

  // ---- geometry ----
  OS.R_EARTH = 6371.0;
  OS.gc = function (lat1, lon1, lat2, lon2) {   // great-circle distance, km
    var r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * OS.R_EARTH * Math.asin(Math.min(1, Math.sqrt(a)));
  };
  // Subsolar point (lat, lon) for a time: low-precision solar position (NOAA), good to a fraction of a degree.
  OS.subsolar = function (date) {
    var d = (date.getTime() / 86400000) + 2440587.5 - 2451545.0, g = (357.529 + 0.98560028 * d) * Math.PI / 180;
    var q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * Math.PI / 180, e = (23.439 - 0.00000036 * d) * Math.PI / 180;
    var dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    var gmst = (18.697374558 + 24.06570982441908 * d) % 24, lon = (ra * 180 / Math.PI) - gmst * 15;
    lon = ((lon + 540) % 360) - 180; return { lat: dec * 180 / Math.PI, lon: lon };
  };
})(window);
