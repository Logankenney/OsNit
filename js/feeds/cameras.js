/* OsNit street cameras: the traffic cameras that transport agencies publish openly for anyone to watch. New York City's
   intersections (NYC DOT), London's streets (TfL JamCams, with 10-second video clips), California's highways (Caltrans,
   many with live video), Finland's roads (Fintraffic weather cameras) and Singapore's expressways (LTA). Official public
   programmes only: never private, unsecured or "found" cameras.
   Where the cameras stand comes from the collector's snapshot (data/cameras.json, agent cameras); every picture loads
   straight from its publisher when you open a camera, and keeps refreshing while its card is open. Zoom in to street level
   and each camera is named on the map. */
(function (OS) {
  'use strict';
  var C = OS.state.cams = { list: [], sources: [], counts: {}, updated: 0, from: '' };
  var COLOR = '#ff5fd2';
  // where each publisher's cluster is labelled at whole-globe zoom, and where "Fly to" goes
  var PLACES = { nyc: [-73.97, 40.75, 1200], tfl: [-0.12, 51.51, 1200], caltrans: [-119.4, 36.4, 40], digitraffic: [25.5, 63.5, 30, 22, 66.5], lta: [103.82, 1.35, 900] };
  var SG = 'https://api.data.gov.sg/v1/transport/traffic-images';
  OS.feed('cctv', { label: 'Public street and road cameras (NYC DOT, TfL, Caltrans, Fintraffic, LTA)', short: 'Cameras', source: 'https://webcams.nyctmc.org/',
    license: 'Each picture is its publisher\'s: NYC DOT; Powered by TfL Open Data; Caltrans; Fintraffic / digitraffic.fi CC BY 4.0; Singapore Open Data Licence' });

  function src(c) { return C.sources[c.si] || []; }
  function views(c) { var s = src(c), im = c.img; if (!im) return []; return (typeof im === 'string' ? [im] : im).map(function (x) { return /^https:\/\//.test(x) ? x : s[4] + x; }); }
  function fresh(u) { return u ? u + (u.indexOf('?') >= 0 ? '&' : '?') + 't=' + Math.floor(Date.now() / 5000) : ''; }

  function use(d) {
    C.sources = d.sources || []; C.counts = d.counts || {}; C.updated = Date.parse(d.built) || Date.now(); C.from = d.stale ? 'stale snapshot' : 'snapshot';
    C.list = (d.cameras || []).map(function (r, i) { return { i: i, id: r[0], lon: r[1], lat: r[2], name: r[3] || ('Camera ' + r[0]), area: r[4] || '', si: r[5], img: r[6], video: r[7] || '' }; });
    var n = C.list.length, where = C.sources.filter(function (s) { return C.counts[s[0]]; }).map(function (s) { return s[1]; });
    OS.feedStatus('cctv', 'ok', { count: n, updated: C.updated, from: 'snapshot', note: where.join(', ') + '; pictures load live from each publisher' + (d.stale ? '; positions from the last good run' : '') });
    OS.layerCount('cameras', n, where.join(' · '));
    OS.emit('cams'); OS.emit('redraw'); OS.refreshTab();
  }
  function load() {
    if (!C.list.length) OS.feedStatus('cctv', 'load');
    return OS.local('cameras.json', { timeout: 30000 }).then(function (d) {
      if (!d || !d.cameras) throw new Error((d && d.note) || 'snapshot unavailable'); use(d);
    }).catch(function (e) { OS.feedStatus('cctv', C.list.length ? 'stale' : 'err', { note: e.message }); OS.layerCount('cameras', C.list.length, 'camera list not reachable'); });
  }

  // ---- on the map: a pink mark per camera; labelled clusters at globe zoom, camera names at street level ----
  var lay = OS.pointLayer({ id: 'cameras', label: 'Street cameras (CCTV)', kind: 'Street camera', color: COLOR, order: 2.7, z: 31, visible: true,
    list: function () { return C.list; }, lon: function (c) { return c.lon; }, lat: function (c) { return c.lat; },
    title: function (c) { return c.name; }, sub: function (c) { return c.area + ' · ' + (src(c)[2] || ''); }, show: function (c) { C.show(c); } });
  var marks = lay.draw;
  lay.draw = function (g, V) {
    marks(g, V);
    g.font = '600 11px ui-monospace,monospace'; g.strokeStyle = 'rgba(5,6,20,.9)'; g.lineWidth = 3; g.fillStyle = COLOR;
    if (V.zoom < 2.5) {
      C.sources.forEach(function (s) {
        var n = C.counts[s[0]], at = PLACES[s[0]]; if (!n || !at) return; var p = V.p3(at.length > 3 ? at[3] : at[0], at.length > 3 ? at[4] : at[1], 0); if (!p[2] || p[3] <= 0) return;
        var lbl = 'CCTV · ' + s[1] + ' ' + OS.num(n); g.strokeText(lbl, p[0] - 12 - g.measureText(lbl).width, p[1] + 4); g.fillText(lbl, p[0] - 12 - g.measureText(lbl).width, p[1] + 4);
      });
    } else if (OS.tiles && OS.tiles.active && OS.tiles.z >= 14) {   // street level: name the cameras in view
      var shown = 0, h = lay.hits(), W = g.canvas.width / (V.dpr || 1), H = g.canvas.height / (V.dpr || 1);
      g.font = '600 10.5px system-ui,sans-serif';
      for (var i = 0; i < h.n && shown < 60; i++) {
        var x = h.xs[i], y = h.ys[i]; if (x < 0 || y < 0 || x > W || y > H) continue;
        var t = C.list[i].name; if (t.length > 34) t = t.slice(0, 33) + '…';
        g.strokeText(t, x + 7, y + 3.5); g.fillText(t, x + 7, y + 3.5); shown++;
      }
    }
  };

  // ---- the camera card: the live picture, refreshed while it is open, plus video where the publisher offers it ----
  var timer = null, openId = null;
  function figure(u, cap, k) {
    return '<figure class="eye cam"><img id="camImg' + k + '" referrerpolicy="no-referrer" alt="' + OS.esc(cap) + '" src="' + OS.safeUrl(fresh(u)) + '" data-src="' + OS.safeUrl(u) + '">' +
      '<figcaption><span>' + OS.esc(cap) + '</span><span class="camAge" id="camAge' + k + '">loading…</span></figcaption></figure>';
  }
  function canHls() { var v = document.createElement('video'); return !!(v.canPlayType && v.canPlayType('application/vnd.apple.mpegurl')); }
  function wire(box, c) {
    box.querySelectorAll('img[id^="camImg"]').forEach(function (im) {
      var k = im.id.slice(6), age = document.getElementById('camAge' + k);
      im.addEventListener('load', function () { if (age) { age.textContent = 'picture ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); age.className = 'camAge ok'; } });
      im.addEventListener('error', function () { if (age) { age.textContent = 'no picture right now'; age.className = 'camAge bad'; } });
    });
    var pv = box.querySelector('[data-camvideo]');
    if (pv) pv.addEventListener('click', function () {
      var slot = document.getElementById('camVideo'); if (!slot) return;
      slot.innerHTML = '<video controls autoplay muted playsinline preload="auto" src="' + OS.safeUrl(c.video) + '"></video>';
      pv.hidden = true;
      var v = slot.querySelector('video');
      if (v) v.addEventListener('error', function () {   // some browsers say they might play HLS and then cannot
        slot.innerHTML = '<p class="note warn">This browser cannot play the stream here. Try Caltrans QuickMap, or open OsNit in Safari or on a phone.</p>';
      });
    });
  }
  function refresh(c) {
    if (openId !== c.i || !document.getElementById('camImg0')) { clearInterval(timer); timer = null; openId = null; return; }
    if (document.hidden) return;
    if (src(c)[0] === 'lta') { singapore(c); return; }
    document.querySelectorAll('img[id^="camImg"]').forEach(function (im) { var u = im.getAttribute('data-src'); if (u) im.src = fresh(u); });
  }
  function singapore(c) {   // LTA's picture links expire within minutes: ask data.gov.sg for the current one
    return OS.fetch(SG, { timeout: 15000, cache: 'no-store' }).then(function (d) {
      var cam = null; ((d.items || [])[0] || {}).cameras && d.items[0].cameras.forEach(function (x) { if (String(x.camera_id) === String(c.id)) cam = x; });
      var im = document.getElementById('camImg0'), age = document.getElementById('camAge0');
      if (!cam || !im || openId !== c.i) { if (age && !cam) age.textContent = 'not in the current set'; return; }
      if (!/^https:\/\//.test(cam.image || '')) return; im.src = cam.image;
      if (age && cam.timestamp) age.setAttribute('title', 'taken ' + cam.timestamp);
    }).catch(function () { var age = document.getElementById('camAge0'); if (age) { age.textContent = 'data.gov.sg not reachable'; age.className = 'camAge bad'; } });
  }
  C.show = function (c) {
    if (!c) return;
    var s = src(c), vs = views(c), key = s[0], hls = key === 'caltrans' && c.video && canHls(), clip = key === 'tfl' && c.video;
    var pics = key === 'lta' ? figure('', 'Latest picture', 0) : vs.map(function (u, k) { return figure(u, vs.length > 1 ? 'View ' + (k + 1) + ' of ' + vs.length : 'Latest picture', k); }).join('');
    var vid = (clip || hls) ? '<div id="camVideo" class="camVideo"></div><button class="mini" data-camvideo="1">' + (clip ? 'Play the latest 10-second clip' : 'Watch live video') + '</button>' : '';
    var links = [[s[5], s[2]]];
    if (key === 'caltrans' && c.video) links.push(['https://quickmap.dot.ca.gov/', 'Caltrans QuickMap (live video)']);
    if (key === 'nyc') links.push(['https://webcams.nyctmc.org/cameras/' + encodeURIComponent(c.id), 'This camera on NYC DOT']);
    OS.inspect(OS.details({ kind: 'Street camera · ' + (s[1] || ''), color: COLOR, title: c.name, sub: c.area,
      rows: [['Publisher', s[2] || ''], ['Position', OS.ll(c.lat, c.lon)], ['Refreshes', 'every ' + Math.max(5, s[6] || 60) + ' s while open'],
        ['Video', clip ? '10-second clip, updated every few minutes' : c.video ? (hls ? 'live stream' : 'live stream (plays in Safari and on phones; see QuickMap)') : ''], ['Credit', s[3] || '']],
      goto: [c.lon, c.lat, 20000], extra: '', links: links }).replace('<dl class="kv">', pics + vid + '<dl class="kv">'));
    var box = document.getElementById('inspect'); if (box) wire(box, c);
    openId = c.i; clearInterval(timer); timer = setInterval(function () { refresh(c); }, Math.max(5, s[6] || 60) * 1000);
    if (key === 'lta') singapore(c);
    OS.view.select({ draw: function (g, V) { var p = V.p3(c.lon, c.lat, 0); if (!p[2]) return; g.beginPath(); g.arc(p[0], p[1], 7 + 3 * Math.sin(Date.now() / 250), 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } });
  };
  C.showAt = function (i) { var c = C.list[i]; if (c) { C.show(c); OS.view.goto(c.lon, c.lat, Math.max(OS.view.zoom, 6000)); } };
  C.nearest = function (lat, lon, n, km) {
    var out = []; C.list.forEach(function (c) { if (Math.abs(c.lat - lat) > 3) return; var d = OS.gc(lat, lon, c.lat, c.lon); if (!km || d <= km) out.push([d, c]); });
    return out.sort(function (a, b) { return a[0] - b[0]; }).slice(0, n || 1);
  };
  C.find = function (q) {
    q = String(q || '').trim().toLowerCase().replace(/^(camera|cam|cctv)\s+/, ''); if (q.length < 4) return null;
    return C.list.filter(function (c) { return String(c.id).toLowerCase() === q; })[0] || C.list.filter(function (c) { return c.name.toLowerCase().indexOf(q) >= 0; })[0] || null;
  };
  OS.search = OS.search || []; OS.search.push(function (q) { var c = C.find(q); if (c) { C.showAt(c.i); return true; } return false; });

  // ---- the Cameras tab: where they are, and the ones nearest the middle of the map with their pictures ----
  OS.tab({ id: 'cams', label: 'Cameras', order: 3.6, badge: function () { return C.list.length ? OS.num(C.list.length) : ''; },
    render: function () {
      if (!C.list.length) return '<p class="note">Loading the public street camera list…</p>';
      var V = OS.view, near = C.nearest(V.lat, V.lon, 8, 400);
      var bySrc = C.sources.map(function (s) { return [s[1] + ' · ' + s[2], C.counts[s[0]] || 0, COLOR]; }).filter(function (r) { return r[1]; });
      var fly = C.sources.filter(function (s) { return C.counts[s[0]] && PLACES[s[0]]; }).map(function (s) { var p = PLACES[s[0]]; return '<button data-goto="' + p.slice(0, 3).join(',') + '">' + OS.esc(s[1]) + '</button>'; }).join(' ');
      var card = function (x) {
        var c = x[1], u = views(c)[0];
        return '<li onclick="OS.state.cams.showAt(' + c.i + ')"><span class="m" style="color:' + COLOR + '">' + (x[0] < 10 ? OS.num(x[0], 1) : OS.num(x[0])) + '</span><span>' + OS.esc(c.name) + '<small>' + OS.esc(c.area) + '</small>' +
          (u ? '<img class="camThumb" loading="lazy" referrerpolicy="no-referrer" alt="" src="' + OS.safeUrl(fresh(u)) + '">' : '') + '</span><span class="r">km</span></li>';
      };
      return '<div class="card"><h3>Public street cameras</h3><div class="big">' +
        '<div class="stat"><b>' + OS.num(C.list.length) + '</b><span>cameras on the map</span></div><div class="stat cool"><b>' + OS.num(bySrc.length) + '</b><span>public camera networks</span></div>' +
        '<div class="stat"><b>' + OS.num(C.list.filter(function (c) { return c.video; }).length) + '</b><span>with video</span></div></div>' + fly +
        '<p class="src">Official traffic cameras that NYC DOT, Transport for London, Caltrans, Fintraffic and Singapore\'s LTA publish for anyone to watch. Pictures load straight from each publisher and refresh while a camera is open. Zoom in to street level and each camera is named on the map. Camera list from the collector, ' + OS.ago(C.updated) + '.</p></div>' +
        '<div class="card"><h3>By network</h3>' + OS.bars(bySrc) + '</div>' +
        '<div class="card"><h3>Nearest the middle of the map</h3>' + (near.length ? '<ul class="list camList">' + near.map(card).join('') + '</ul>' : '<p class="note">No public camera within 400 km of the middle of the map. Fly to a city above.</p>') +
        '<button class="mini" onclick="OS.refreshTab(true)">Update for where the map is now</button></div>';
    } });

  OS.on('boot', function () { load(); setInterval(load, 60 * 60000); });
})(window.OS);
