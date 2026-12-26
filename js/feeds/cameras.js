/* OsNit street cameras: the traffic cameras that transport agencies publish openly for anyone to watch. North America
   first: New York City, California (Caltrans and ALERTCalifornia), Washington State and Seattle, Oregon, Iowa, Maryland,
   Delaware, Louisiana, Alabama and Austin; British Columbia, Toronto, Calgary and Québec; twelve more 511 systems once
   their free developer keys are set. Then London, Finland, Singapore, Hong Kong and New Zealand. Official public
   programmes only: never private, unsecured or "found" cameras.
   Where the cameras stand comes from the collector's snapshot (data/cameras.json, agent cameras); every picture and
   stream loads straight from its publisher when you open a camera, and pictures keep refreshing while the card is open.
   Live HLS video plays natively where the browser can (Safari, phones) and through hls.js elsewhere, loaded only when
   you press Watch live video. Zoom in to street level and each camera is named on the map. */
(function (OS) {
  'use strict';
  var C = OS.state.cams = { list: [], sources: [], counts: {}, updated: 0, from: '' };
  var COLOR = '#ff5fd2';
  // each network's middle (lon, lat, a zoom that shows it whole), worked out from its cameras: labels and "Fly to"
  var CENTRES = {};
  var SG = 'https://api.data.gov.sg/v1/transport/traffic-images';
  OS.feed('cctv', { label: 'Public street and road cameras (state DOTs, cities and 511 systems in the US and Canada; London, Finland, Singapore, Hong Kong, New Zealand)', short: 'Cameras', source: 'https://webcams.nyctmc.org/',
    license: 'Each picture is its publisher\'s, credited on its card (for example NYC DOT; Caltrans; WSDOT; DriveBC under the Open Government Licence - BC; Powered by TfL Open Data; Fintraffic CC BY 4.0)' });

  function src(c) { return C.sources[c.si] || []; }
  function views(c) { var s = src(c), im = c.img; if (!im) return []; return (typeof im === 'string' ? [im] : im).map(function (x) { return /^https:\/\//.test(x) ? x : s[4] + x; }); }
  function fresh(u) { return u ? u + (u.indexOf('?') >= 0 ? '&' : '?') + 't=' + Math.floor(Date.now() / 5000) : ''; }

  function use(d) {
    C.sources = d.sources || []; C.counts = d.counts || {}; C.needsKey = d.needs_key || []; C.updated = Date.parse(d.built) || Date.now(); C.from = d.stale ? 'stale snapshot' : 'snapshot';
    C.list = (d.cameras || []).map(function (r, i) { return { i: i, id: r[0], lon: r[1], lat: r[2], name: r[3] || ('Camera ' + r[0]), area: r[4] || '', si: r[5], img: r[6], video: r[7] || '', page: r[8] || '' }; });
    centres();
    var n = C.list.length, where = C.sources.filter(function (s) { return C.counts[s[0]]; }).map(function (s) { return s[1]; });
    OS.feedStatus('cctv', 'ok', { count: n, updated: C.updated, from: 'snapshot', note: where.join(', ') + '; pictures load live from each publisher' + (d.stale ? '; positions from the last good run' : '') });
    OS.layerCount('cameras', n, where.join(' · '));
    OS.emit('cams'); OS.emit('redraw'); OS.refreshTab();
  }
  function centres() {
    var acc = {}; CENTRES = {};
    C.list.forEach(function (c) { var a = acc[c.si] = acc[c.si] || { x: 0, y: 0, z: 0, n: 0, lo: 180, hi: -180, la: 90, ha: -90 };
      var r = c.lat * Math.PI / 180, q = c.lon * Math.PI / 180; a.x += Math.cos(r) * Math.cos(q); a.y += Math.cos(r) * Math.sin(q); a.z += Math.sin(r); a.n++;
      a.lo = Math.min(a.lo, c.lon); a.hi = Math.max(a.hi, c.lon); a.la = Math.min(a.la, c.lat); a.ha = Math.max(a.ha, c.lat); });
    Object.keys(acc).forEach(function (k) { var a = acc[k], span = Math.max(.05, a.hi - a.lo, (a.ha - a.la) * 1.5);
      CENTRES[k] = [Math.atan2(a.y, a.x) * 180 / Math.PI, Math.atan2(a.z, Math.hypot(a.x, a.y)) * 180 / Math.PI, Math.max(2, Math.min(4000, Math.round(160 / span))), a.n]; });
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
      var boxes = [];   // biggest networks first; a label that would overlap one already drawn is left out
      Object.keys(CENTRES).sort(function (a, b) { return CENTRES[b][3] - CENTRES[a][3]; }).forEach(function (k) {
        var at = CENTRES[k], s = C.sources[k]; if (!s) return; var p = V.p3(at[0], at[1], 0); if (!p[2] || p[3] <= 0) return;
        var lbl = 'CCTV · ' + s[1] + ' ' + OS.num(at[3]), w = g.measureText(lbl).width, x = p[0] - 12 - w, y = p[1] + 4;
        if (boxes.some(function (b) { return x < b[0] + b[2] + 6 && x + w + 6 > b[0] && Math.abs(y - b[1]) < 14; })) return;
        boxes.push([x, y, w]); g.strokeText(lbl, x, y); g.fillText(lbl, x, y);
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
  var timer = null, openId = null, root = window;
  function figure(u, cap, k) {
    return '<figure class="eye cam"><img id="camImg' + k + '" referrerpolicy="no-referrer" alt="' + OS.esc(cap) + '" src="' + OS.safeUrl(fresh(u)) + '" data-src="' + OS.safeUrl(u) + '">' +
      '<figcaption><span>' + OS.esc(cap) + '</span><span class="camAge" id="camAge' + k + '">loading…</span></figcaption></figure>';
  }
  function vkind(u) { return /\.mp4(\?|$)/i.test(u || '') ? 'clip' : /\.m3u8(\?|$)/i.test(u || '') ? 'hls' : u ? 'video' : ''; }
  var hlsLib = null;
  function loadHls() {   // hls.js only for browsers with no HLS of their own, and only when a stream is asked for
    if (root.Hls) return Promise.resolve(root.Hls);
    return hlsLib = hlsLib || new Promise(function (ok, no) { var sc = document.createElement('script'); sc.src = 'js/vendor/hls.light.min.js'; sc.onload = function () { root.Hls ? ok(root.Hls) : no(new Error('hls.js did not load')); }; sc.onerror = function () { hlsLib = null; no(new Error('hls.js did not load')); }; document.head.appendChild(sc); });
  }
  var player = null;
  function stopVideo() { if (player) { try { player.destroy(); } catch (e) { /* gone */ } player = null; } }
  function play(slot, c) {
    stopVideo();
    var s = src(c), u = OS.safeUrl(c.video).replace(/&amp;/g, '&'), fail = function () {
      slot.innerHTML = '<p class="note warn">The stream did not play here' + (c.page ? '. Try it on ' + OS.link(c.page, s[2] || 'the publisher\'s page') : '') + '. Some publishers only let their own page show it.</p>';
    };
    if (!u) return fail();
    slot.innerHTML = '<video controls autoplay muted playsinline preload="auto"></video>';
    var v = slot.querySelector('video'); v.addEventListener('error', fail);
    if (vkind(u) !== 'hls' || canHls()) { v.src = u; return; }
    loadHls().then(function (Hls) {
      if (!Hls.isSupported()) return fail();
      player = new Hls({ enableWorker: true, lowLatencyMode: false }); player.loadSource(u); player.attachMedia(v);
      player.on(Hls.Events.ERROR, function (ev, d) { if (d && d.fatal) { stopVideo(); fail(); } });
    }).catch(fail);
  }
  function canHls() { var v = document.createElement('video'); return !!(v.canPlayType && v.canPlayType('application/vnd.apple.mpegurl')); }
  function wire(box, c) {
    box.querySelectorAll('img[id^="camImg"]').forEach(function (im) {
      var k = im.id.slice(6), age = document.getElementById('camAge' + k);
      im.addEventListener('load', function () { if (age) { age.textContent = 'picture ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }); age.className = 'camAge ok'; } });
      im.addEventListener('error', function () { if (age) { age.textContent = 'no picture right now'; age.className = 'camAge bad'; } });
    });
    var pv = box.querySelector('[data-camvideo]'), slot = document.getElementById('camVideo');
    if (pv && slot) pv.addEventListener('click', function () { pv.hidden = true; play(slot, c); });
    if (pv && slot && !views(c).length && src(c)[0] !== 'lta') { pv.hidden = true; play(slot, c); }   // a camera with no still: start its stream
  }
  function refresh(c) {
    if (openId !== c.i || document.getElementById('inspect').hidden || !(document.getElementById('camImg0') || document.getElementById('camVideo'))) { clearInterval(timer); timer = null; openId = null; stopVideo(); return; }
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
    stopVideo();
    var s = src(c), vs = views(c), key = s[0], vk = vkind(c.video);
    var pics = key === 'lta' ? figure('', 'Latest picture', 0) : vs.map(function (u, k) { return figure(u, vs.length > 1 ? 'View ' + (k + 1) + ' of ' + vs.length : 'Latest picture', k); }).join('');
    var vid = vk ? '<div id="camVideo" class="camVideo"></div><button class="mini" data-camvideo="1">' + (vk === 'clip' ? 'Play the latest 10-second clip' : 'Watch live video') + '</button>' : '';
    if (!pics && !vid && c.page) pics = '<p class="note">' + OS.esc(s[2] || 'The publisher') + ' shows this camera only on its own page.</p><p>' + OS.link(c.page, 'Open the live view') + '</p>';
    var links = [];
    if (c.page) links.push([c.page, 'This camera on ' + (s[2] || 'the publisher\'s site')]);
    if (key === 'nyc') links.push(['https://webcams.nyctmc.org/cameras/' + encodeURIComponent(c.id), 'This camera on NYC DOT']);
    links.push([s[5], s[2]]);
    if (key === 'caltrans' && c.video) links.push(['https://quickmap.dot.ca.gov/', 'Caltrans QuickMap (live video)']);
    OS.inspect(OS.details({ kind: 'Street camera · ' + (s[1] || ''), color: COLOR, title: c.name, sub: c.area,
      rows: [['Publisher', s[2] || ''], ['Position', OS.ll(c.lat, c.lon)], ['Refreshes', vs.length || key === 'lta' ? 'every ' + Math.max(5, s[6] || 60) + ' s while open' : ''],
        ['Video', vk === 'clip' ? '10-second clip, updated every few minutes' : vk ? 'live stream' : ''], ['Credit', s[3] || '']],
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
      var bySrc = C.sources.map(function (s) { return [s[1] + ' · ' + s[2], C.counts[s[0]] || 0, COLOR]; }).filter(function (r) { return r[1]; }).sort(function (a, b) { return b[1] - a[1]; });
      var nets = Object.keys(CENTRES).map(function (k) { return [C.sources[k] ? C.sources[k][1] : k, CENTRES[k]]; }).sort(function (a, b) { return a[0].localeCompare(b[0]); });
      var fly = '<label class="tog">Fly to <select id="camFly" aria-label="Fly to a camera network"><option value="">a network…</option>' +
        nets.map(function (x) { return '<option value="' + x[1].slice(0, 3).join(',') + '">' + OS.esc(x[0]) + ' (' + OS.num(x[1][3]) + ')</option>'; }).join('') + '</select></label>';
      var waiting = (C.needsKey || []).map(function (k) { var s = C.sources.filter(function (x) { return x[0] === k; })[0]; return s ? s[1] : ''; }).filter(Boolean);
      var video = C.list.filter(function (c) { return c.video; }).length;
      var card = function (x) {
        var c = x[1], u = views(c)[0];
        return '<li onclick="OS.state.cams.showAt(' + c.i + ')"><span class="m" style="color:' + COLOR + '">' + (x[0] < 10 ? OS.num(x[0], 1) : OS.num(x[0])) + '</span><span>' + OS.esc(c.name) + '<small>' + OS.esc(c.area) + '</small>' +
          (u ? '<img class="camThumb" loading="lazy" referrerpolicy="no-referrer" alt="" src="' + OS.safeUrl(fresh(u)) + '">' : '') + '</span><span class="r">km</span></li>';
      };
      return '<div class="card"><h3>Public street cameras</h3><div class="big">' +
        '<div class="stat"><b>' + OS.num(C.list.length) + '</b><span>cameras on the map</span></div><div class="stat cool"><b>' + OS.num(bySrc.length) + '</b><span>public camera networks</span></div>' +
        '<div class="stat"><b>' + OS.num(video) + '</b><span>with video</span></div></div>' + fly +
        '<p class="src">Official traffic cameras that state DOTs, cities, 511 systems and transport agencies publish for anyone to watch. Pictures and streams load straight from each publisher; pictures refresh while a camera is open. Zoom in to street level and each camera is named on the map. Camera list from the collector, ' + OS.ago(C.updated) + '.</p>' +
        (waiting.length ? '<p class="src">Ready once their free developer keys are added: ' + OS.esc(waiting.join(', ')) + '.</p>' : '') + '</div>' +
        '<div class="card"><h3>By network</h3>' + OS.bars(bySrc) + '</div>' +
        '<div class="card"><h3>Nearest the middle of the map</h3>' + (near.length ? '<ul class="list camList">' + near.map(card).join('') + '</ul>' : '<p class="note">No public camera within 400 km of the middle of the map. Fly to a network above.</p>') +
        '<button class="mini" onclick="OS.refreshTab(true)">Update for where the map is now</button></div>';
    },
    after: function (body) { var sel = body.querySelector('#camFly'); if (sel) sel.addEventListener('change', function () { var p = sel.value.split(','); if (p.length === 3) OS.emit('goto', { lon: +p[0], lat: +p[1], zoom: +p[2] }); }); } });

  OS.on('deselect', stopVideo);
  OS.on('boot', function () { load(); setInterval(load, 60 * 60000); });
})(window.OS);
