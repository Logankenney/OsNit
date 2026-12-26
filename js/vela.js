/* Vela, the OsNit Mee agent (vMia): "Vela · AI agent". It says it is an AI first, answers only from the feeds on this
   page and names the feed for each answer, says so when the page does not hold the answer, and never acts outside the
   page. Its drawing is mee/vela.js, a copy published from Jarvis Mee Agents (the control copy). */
(function (OS) {
  'use strict';
  var paused = OS.reduced || OS.store.get('vela.paused', false), t0 = performance.now(), mood = { right: 'down', left: 'down', bubble: false, load: 0, alert: false }, moodUntil = 0;
  function feedLoad() { var f = Object.keys(OS.feeds).map(function (k) { return OS.feeds[k]; }); return f.length ? f.filter(function (x) { return x.status === 'load'; }).length / f.length : 0; }
  function act(pose, secs, bubble) { mood.right = pose; mood.bubble = !!bubble; moodUntil = performance.now() + (secs || 2.4) * 1000; }
  function drawAgent(cv, scale, y) {
    if (!cv || !window.MeeVela) return; var g = cv.getContext('2d'), t = paused ? 3.2 : (performance.now() - t0) / 1000;
    if (performance.now() > moodUntil) { mood.right = 'down'; mood.bubble = false; }
    mood.load = feedLoad(); mood.alert = OS.brief && OS.brief.findings().some(function (x) { return x[0] === 'hi'; });
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.fillStyle = '#160809'; g.fillRect(0, 0, cv.width, cv.height);
    g.translate(cv.width / 2, y); g.scale(scale, scale);
    try { MeeVela.draw(g, t, 1, mood); } catch (e) { /* the drawing is optional for the page */ }
  }
  function loop() {
    drawAgent(document.getElementById('velaPill'), .52, 150);
    var panel = document.getElementById('velaPanel'); if (panel && !panel.hidden) drawAgent(document.getElementById('velaStage'), 1.05, 330);
    if (!paused) requestAnimationFrame(loop);
  }
  function say(q, a, src) {
    var log = document.getElementById('velaLog'); if (!log) return;
    if (q) log.insertAdjacentHTML('beforeend', '<p class="q">' + OS.esc(q) + '</p>');
    log.insertAdjacentHTML('beforeend', '<p class="a">' + OS.esc(a) + (src ? '<span class="s">Source: ' + OS.esc(src) + '</span>' : '') + '</p>'); log.scrollTop = log.scrollHeight;
  }
  var INTENTS = [
    [/over ?(me|head)|above me|overhead|visible/, function () {
      if (!OS.here) return Promise.resolve(['Tell me where you are first: press "What is over me?" (your browser asks to share your location, and it stays in this page) or click a place on the globe.', '']);
      return OS.state.sat.overhead(OS.here.lat, OS.here.lon, 10).then(function (r) {
        var S = OS.state.sat, top = r.slice(0, 6).map(function (x) { return S.names[x[0]] + ' ' + x[1].toFixed(0) + '° up'; });
        act('scope', 3, true);
        return [OS.num(r.length) + ' satellites are more than 10° above the horizon at ' + OS.ll(OS.here.lat, OS.here.lon) + ' right now. Highest: ' + (top.join(', ') || 'none') + '.', 'CelesTrak element sets, SGP4 in this browser'];
      });
    }],
    [/\biss\b|space station/, function () {
      var S = OS.state.sat, i = S.byNorad && S.byNorad['25544']; if (i == null || !S.lat) return ['The ISS is not loaded yet.', ''];
      var a = 'The ISS is over ' + OS.ll(S.lat[i], S.lon[i]) + ' at ' + OS.num(S.alt[i]) + ' km.';
      if (OS.here) { var p = S.passes(i, OS.here.lat, OS.here.lon, 24)[0]; a += p ? ' Next pass over your point: ' + OS.utc(p.rise) + ', up to ' + p.max.toFixed(0) + '°.' : ' No pass above 10° over your point in the next 24 h.'; }
      S.select(i); act('point', 2.5); return [a, 'CelesTrak, SGP4'];
    }],
    [/quake|seism|tremor/, function () {
      var Q = (OS.state.earth || {}).quakes || []; if (!Q.length) return ['The USGS feed has not reported yet.', ''];
      var q = Q.slice().sort(function (a, b) { return b.mag - a.mag; })[0], d = Q.filter(function (x) { return Date.now() - x.t < 864e5; });
      OS.emit('goto', { lon: q.lon, lat: q.lat, zoom: 3 }); act('point', 2.5);
      return ['Largest in the past 7 days: M' + q.mag.toFixed(1) + ', ' + q.place + ', ' + OS.ago(q.t) + ', ' + OS.num(q.depth) + ' km deep' + (q.tsunami ? ', with a tsunami flag' : '') + '. ' + d.length + ' quakes of M2.5 or more in the last 24 h.', 'USGS'];
    }],
    [/kp|aurora|geomag|solar|sun|flare|space weather|storm/, function () {
      var W = OS.state.sw, k = W.kpNow(), x = W.xray[W.xray.length - 1]; if (k == null) return ['The space weather feed has not reported yet.', ''];
      return ['Planetary Kp is ' + k.toFixed(1) + (k >= 5 ? ' (a G' + W.gFromKp(k) + ' geomagnetic storm)' : k >= 4 ? ' (active)' : ' (quiet)') + '. X-ray flux is ' + (x ? W.flareClass(x.f) : 'not loaded') + '. ' + (W.aurora.length ? 'The aurora layer shows where it may be overhead in the next half hour.' : ''), 'NOAA SWPC'];
    }],
    [/launch|rocket/, function () {
      var u = (OS.state.launch || {}).up || []; if (!u.length) return ['The launch manifest has not loaded yet.', ''];
      var n = u[0]; act('present', 2.5, true);
      return ['Next: ' + n.name + ' by ' + n.provider + ' from ' + n.pad + ', NET ' + OS.utc(n.net) + ' (' + OS.dur(Date.parse(n.net) - Date.now()) + '). ' + (u.length - 1) + ' more on the manifest.', 'Launch Library 2'];
    }],
    [/camera|cctv|webcam|jamcam|street ?cam/, function () {
      var C = OS.state.cams || {}, L = C.list || []; if (!L.length) return ['The street camera list has not loaded yet.', ''];
      var near = C.nearest(OS.view.lat, OS.view.lon, 1, 400)[0];
      return [OS.num(L.length) + ' public street and road cameras are on the map: ' + (C.sources || []).filter(function (s) { return C.counts[s[0]]; }).sort(function (a, b) { return C.counts[b[0]] - C.counts[a[0]]; }).slice(0, 8).map(function (s) { return s[1] + ' ' + OS.num(C.counts[s[0]]); }).join(', ') + ' and more' + '. ' + (near ? 'Nearest the middle of the map: ' + near[1].name + ', ' + OS.num(near[0], 1) + ' km. ' : '') + 'Tap a pink mark for its live picture, or open the Cameras tab.', 'state DOTs, cities, 511 systems and transport agencies'];
    }],
    [/truck|lorry|plough|plow|gritter|salting|road/, function () {
      var T = OS.state.trucks || {}, L = T.list || []; if (!L.length) return ['The road maintenance truck feed has not reported yet.', ''];
      var w = L.filter(function (s) { return s.gi <= 1; }).length, f = L.filter(function (s) { return s.t && Date.now() - s.t < 15 * 60000; }).length;
      return [OS.num(L.length) + ' road maintenance trucks are on the map in Finland, ' + OS.num(w) + ' ploughing, salting or sanding; ' + OS.num(f) + ' reported in the last 15 minutes. Open the Trucks tab for tasks and road networks. Commercial freight trucks have no open position feed.', 'Fintraffic Digitraffic road maintenance'];
    }],
    [/ship|vessel|boat|ais|maritime/, function () {
      var L = (OS.state.ships || {}).list || []; if (!L.length) return ['The AIS feed has not reported yet.', ''];
      return [OS.num(L.length) + ' vessels are reporting on the Finnish coastal AIS network, ' + OS.num(L.filter(function (s) { return s.sog > .5; }).length) + ' under way. Open the Maritime tab for types and destinations.', 'Fintraffic Digitraffic AIS'];
    }],
    [/plane|aircraft|flight|squawk|air/, function () {
      var A = OS.state.air || {}; if (!(A.list || []).length) return ['I have no aircraft snapshot yet: it comes with the next scheduled build.', ''];
      var em = A.list.filter(function (a) { return /^7[567]00$/.test(a.sq); });
      return [OS.num(A.list.filter(function (a) { return !a.ground; }).length) + ' aircraft airborne in the ' + OS.utc(A.time) + ' snapshot; ' + em.length + ' emergency squawk(s).', A.source || 'ADS-B snapshot'];
    }],
    [/asteroid|neo|near.earth/, function () {
      var N = (OS.state.neo || {}).list || []; if (!N.length) return ['The asteroid feed has not reported yet.', ''];
      return [N.length + ' asteroids pass Earth in the next 7 days. Closest: ' + N[0].name + ' at ' + N[0].ld.toFixed(2) + ' lunar distances on ' + OS.utc(N[0].t) + '.', 'NASA NeoWs'];
    }],
    [/patent/, function () { var d = (OS.state.pat || {}).data; if (!d || d.status !== 'ok') return ['The patent watch is waiting for its key; see the Patents tab.', '']; OS.showTab('pat'); return ['Opened the Patents tab: ' + d.topics.length + ' watched technologies.', 'USPTO']; }],
    [/news|headline|media/, function () { var d = (OS.state.news || {}).data; if (!d || d.status !== 'ok') return ['No news snapshot yet.', '']; OS.showTab('news'); return ['Opened the News pulse tab.', 'GDELT']; }],
    [/brief|summary|what.?s (up|happening|new)|sitrep|status/, function () {
      var f = OS.brief.findings().slice(0, 5); act('thumb', 2.2, true);
      return [f.length ? f.map(function (x) { return '• ' + x[1]; }).join('\n') : 'The feeds are still loading.', 'every feed on this page'];
    }],
    [/starlink|oneweb|kuiper|satellite|how many|constellation|gps|galileo|beidou/, function (q) {
      var S = OS.state.sat; if (!S.n) return ['The satellites are still loading.', ''];
      var c = {}; S.cls.forEach(function (k) { c[k] = (c[k] || 0) + 1; });
      var named = S.CLASSES.map(function (x, i) { return x[1].split(' (')[0] + ' ' + OS.num(c[i] || 0); }).slice(0, 6).join(', ');
      var w = q.replace(/.*(satellite|find|track|where is)\s+/, '').trim(); var i = w.length > 2 && !/how many|satellite/.test(w) ? S.find(w) : -1;
      if (i >= 0) { S.select(i); return ['Found ' + S.names[i] + ' (NORAD ' + S.norad[i] + '); it is selected on the globe with its ground track.', 'CelesTrak']; }
      return [OS.num(S.n) + ' active satellites tracked: ' + named + '.', 'CelesTrak'];
    }],
    [/who are you|what are you|help|hello|hi\b/, function () { act('wave', 2.4); return ['I am Vela, an AI agent, OsNit\'s watch officer. I read only the public feeds on this page and tell you which one each answer comes from. Ask me what is overhead, about the ISS, quakes, space weather, launches, ships, trucks, street cameras, aircraft, asteroids, or for the brief.', '']; }]
  ];
  function answer(q) {
    var s = q.toLowerCase();
    for (var i = 0; i < INTENTS.length; i++) if (INTENTS[i][0].test(s)) return Promise.resolve(INTENTS[i][1](s));
    var hit = OS.state.sat && OS.state.sat.find(q); if (hit >= 0) { OS.state.sat.select(hit); return Promise.resolve(['Found ' + OS.state.sat.names[hit] + '; it is on the globe now.', 'CelesTrak']); }
    return Promise.resolve(['I do not have that on this page. I can answer about satellites, the ISS, ships, road trucks, street cameras, aircraft, quakes, natural events, space weather, launches, asteroids, patents and the news pulse.', '']);
  }
  OS.on('boot', function () {
    var tog = document.getElementById('velaToggle'), panel = document.getElementById('velaPanel'), pause = document.getElementById('velaPause');
    tog.onclick = function () { panel.hidden = !panel.hidden; tog.setAttribute('aria-expanded', String(!panel.hidden)); if (!panel.hidden) { act('wave', 2.4); document.getElementById('velaQ').focus(); if (paused) loop(); } };
    pause.textContent = paused ? 'Play animation' : 'Pause animation';
    pause.onclick = function () { paused = !paused; OS.store.set('vela.paused', paused); pause.textContent = paused ? 'Play animation' : 'Pause animation'; if (!paused) loop(); else loop(); };
    say('', 'I am Vela, an AI agent, not a person. I answer only from the public feeds on this page and name the source each time. I do not act anywhere else.', '');
    document.getElementById('velaForm').onsubmit = function (e) {
      e.preventDefault(); var inp = document.getElementById('velaQ'), q = inp.value.trim(); if (!q) return; inp.value = ''; act('scope', 1.5, true);
      answer(q).then(function (r) { say(q, r[0], r[1]); }).catch(function (err) { say(q, 'That did not work: ' + err.message, ''); });
    };
    document.getElementById('velaChips').innerHTML = ['Brief', 'What is over me?', 'Where is the ISS?', 'Biggest quake', 'Space weather', 'Next launch', 'Closest asteroid'].map(function (c) { return '<button type="button">' + c + '</button>'; }).join('');
    document.getElementById('velaChips').onclick = function (e) { if (e.target.tagName === 'BUTTON') { document.getElementById('velaQ').value = e.target.textContent; document.getElementById('velaForm').requestSubmit(); } };
    loop();
  });
})(window.OS);
