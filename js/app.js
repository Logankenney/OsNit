/* OsNit app: boot, the clock, search, "What is over me?" and point intelligence (weather, the sky, what is overhead and
   what is near any point you click). */
(function (OS) {
  'use strict';
  OS.feed('meteo', { label: 'Open-Meteo weather (on click)', short: 'Weather', source: 'https://open-meteo.com/', license: 'Open-Meteo, CC BY 4.0' });
  var WMO = { 0: 'clear', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'rime fog', 51: 'light drizzle', 53: 'drizzle', 55: 'dense drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain',
    66: 'freezing rain', 67: 'heavy freezing rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 77: 'snow grains', 80: 'rain showers', 81: 'heavy showers', 82: 'violent showers', 85: 'snow showers', 86: 'heavy snow showers',
    95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'severe thunderstorm with hail' };
  function sunElev(lat, lon, d) { var s = OS.subsolar(d), r = Math.PI / 180; var c = Math.sin(lat * r) * Math.sin(s.lat * r) + Math.cos(lat * r) * Math.cos(s.lat * r) * Math.cos((lon - s.lon) * r); return Math.asin(Math.max(-1, Math.min(1, c))) / r; }

  // the point you chose, drawn on the globe
  OS.layer({ id: 'here', label: 'Your point', color: '#ffffff', order: 9, z: 60, animated: false,
    draw: function (g, V) { if (!OS.here) return; var p = V.p3(OS.here.lon, OS.here.lat, 0); if (!p[2] || p[3] <= 0) return;
      g.beginPath(); g.arc(p[0], p[1], 5, 0, 7); g.fillStyle = '#fff'; g.fill(); g.beginPath(); g.arc(p[0], p[1], 11, 0, 7); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1.5; g.stroke();
      // the sky from this point: the horizon for a satellite 550 km up (where Starlink flies)
      V.geo(g, d3.geoCircle().center([OS.here.lon, OS.here.lat]).radius(Math.acos(OS.R_EARTH / (OS.R_EARTH + 550)) * 180 / Math.PI - 3)()); g.strokeStyle = 'rgba(255,255,255,.25)'; g.setLineDash([3, 5]); g.stroke(); g.setLineDash([]); } });

  OS.on('point', function (pt) {
    OS.here = { lat: pt.lat, lon: pt.lon }; OS.emit('redraw');
    var el = sunElev(pt.lat, pt.lon, new Date()), lst = ((new Date().getUTCHours() + new Date().getUTCMinutes() / 60 + pt.lon / 15) % 24 + 24) % 24;
    OS.inspect('<div class="kind" style="color:var(--accent2)">Point intelligence</div><h4>' + OS.ll(pt.lat, pt.lon) + '</h4>' +
      OS.kv([['Local solar time', OS.pad(Math.floor(lst)) + ':' + OS.pad(Math.floor(lst % 1 * 60))], ['Sun', el.toFixed(1) + '° ' + (el > 0 ? 'above' : 'below') + ' the horizon' + (el < -6 && el > -18 ? ' (twilight: satellites catch the sun, good for spotting)' : '')]]) +
      '<div id="ptWx" class="note">Weather…</div><div id="ptSky" class="note">Working out what is overhead…</div><div id="ptNear" class="note"></div>');
    OS.feedStatus('meteo', 'load');
    OS.fetch('https://api.open-meteo.com/v1/forecast?latitude=' + pt.lat.toFixed(3) + '&longitude=' + pt.lon.toFixed(3) + '&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code,cloud_cover,pressure_msl,visibility')
      .then(function (d) { var c = d.current || {}, el2 = document.getElementById('ptWx'); OS.feedStatus('meteo', 'ok', { updated: Date.now(), count: 1 });
        if (el2) el2.innerHTML = '<b>Weather now</b> ' + OS.esc(WMO[c.weather_code] || 'code ' + c.weather_code) + ', ' + OS.num(c.temperature_2m, 1) + ' °C, wind ' + OS.num(c.wind_speed_10m) + ' km/h from ' + OS.num(c.wind_direction_10m) + '°, cloud ' + OS.num(c.cloud_cover) + '%, humidity ' + OS.num(c.relative_humidity_2m) + '%' + (c.visibility != null ? ', visibility ' + OS.num(c.visibility / 1000, 1) + ' km' : '') + '. <span class="src">Open-Meteo</span>'; })
      .catch(function (e) { OS.feedStatus('meteo', 'err', { note: e.message }); var el2 = document.getElementById('ptWx'); if (el2) el2.textContent = 'Weather unavailable.'; });
    var S = OS.state.sat;
    (S && S.n ? S.overhead(pt.lat, pt.lon, 10) : Promise.resolve([])).then(function (r) {
      var box = document.getElementById('ptSky'); if (!box) return;
      var cls = {}; r.forEach(function (x) { var c = S.CLASSES[S.cls[x[0]]][1].split(' (')[0]; cls[c] = (cls[c] || 0) + 1; });
      var iss = S.byNorad && S.byNorad['25544'], pass = iss != null ? S.passes(iss, pt.lat, pt.lon, 24)[0] : null;
      box.innerHTML = '<b>' + OS.num(r.length) + ' satellites above 10° right now</b> · ' + Object.keys(cls).map(function (k) { return OS.esc(k) + ' ' + cls[k]; }).join(' · ') +
        '<ul class="list">' + r.slice(0, 8).map(function (x) { return '<li onclick="OS.state.sat.select(' + x[0] + ')"><span class="m">' + x[1].toFixed(0) + '°</span><span>' + OS.esc(S.names[x[0]]) + '<small>azimuth ' + x[2].toFixed(0) + '° · range ' + OS.num(x[3]) + ' km</small></span><span class="r">' + OS.esc(S.regime[x[0]]) + '</span></li>'; }).join('') + '</ul>' +
        (pass ? '<b>Next ISS pass</b> ' + OS.utc(pass.rise) + ', up to ' + pass.max.toFixed(0) + '°, ' + Math.round((pass.set - pass.rise) / 60000) + ' min.' : (iss != null ? 'No ISS pass above 10° in the next 24 h.' : ''));
    });
    var near = [], E = OS.state.earth, SH = OS.state.ships;
    if (E && E.quakes.length) { var q = E.quakes.map(function (q) { return [OS.gc(pt.lat, pt.lon, q.lat, q.lon), q]; }).sort(function (a, b) { return a[0] - b[0]; })[0]; if (q) near.push('Nearest M2.5+ quake this week: M' + q[1].mag.toFixed(1) + ' ' + OS.esc(q[1].place) + ', ' + OS.num(q[0]) + ' km away, ' + OS.ago(q[1].t) + '.'); }
    if (SH && SH.list.length) { var s = SH.list.map(function (s) { return [OS.gc(pt.lat, pt.lon, s.lat, s.lon), s]; }).sort(function (a, b) { return a[0] - b[0]; })[0]; if (s && s[0] < 500) near.push('Nearest AIS vessel: ' + OS.esc(s[1].name || s[1].mmsi) + ', ' + OS.num(s[0], 1) + ' km away.'); }
    var A = OS.state.air; if (A && A.list.length) { var n100 = A.list.filter(function (a) { return !a.ground && OS.gc(pt.lat, pt.lon, a.lat, a.lon) < 150; }).length; near.push(n100 + ' aircraft within 150 km in the ' + OS.utc(A.time) + ' snapshot.'); }
    var CM = OS.state.cams; if (CM && CM.list.length) { var nc = CM.nearest(pt.lat, pt.lon, 1, 50)[0]; if (nc) near.push('Nearest public street camera: <a href="#" onclick="OS.state.cams.showAt(' + nc[1].i + ');return false">' + OS.esc(nc[1].name) + '</a>, ' + OS.num(nc[0], 1) + ' km away.'); }
    var nb = document.getElementById('ptNear'); if (nb) nb.innerHTML = near.join('<br>');
  });

  function clock() { var d = new Date(), u = document.getElementById('utc'), l = document.getElementById('localt');
    if (u) u.textContent = OS.pad(d.getUTCHours()) + ':' + OS.pad(d.getUTCMinutes()) + ':' + OS.pad(d.getUTCSeconds());
    if (l) l.textContent = 'local ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }

  document.addEventListener('DOMContentLoaded', function () {
    OS.initGlobe(); clock(); setInterval(clock, 1000);
    var s = document.getElementById('satSearch');
    s.addEventListener('keydown', function (e) { if (e.key !== 'Enter') return; var q = s.value.trim(); if (!q) return;
      var m = q.match(/^(-?\d+(\.\d+)?)\s*[, ]\s*(-?\d+(\.\d+)?)$/); if (m) { OS.view.goto(+m[3], +m[1], 3); OS.emit('point', { lat: +m[1], lon: +m[3] }); return; }
      var hit = (OS.search || []).some(function (fn) { return fn(q); }); if (!hit) { s.setCustomValidity('Nothing found for that name, number or MMSI'); s.reportValidity(); setTimeout(function () { s.setCustomValidity(''); }, 1500); } });
    s.addEventListener('change', function () { var q = s.value.trim(); if (q && OS.state.sat && OS.state.sat.find(q) >= 0 && OS.state.sat.names[OS.state.sat.find(q)] === q) OS.state.sat.select(OS.state.sat.find(q)); });
    document.getElementById('locate').onclick = function () {
      if (!navigator.geolocation) { OS.emit('point', { lat: OS.view.lat, lon: OS.view.lon }); return; }
      navigator.geolocation.getCurrentPosition(function (p) { var lat = +p.coords.latitude.toFixed(2), lon = +p.coords.longitude.toFixed(2); OS.view.goto(lon, lat, 2); OS.emit('point', { lat: lat, lon: lon }); },
        function () { OS.emit('point', { lat: OS.view.lat, lon: OS.view.lon }); }, { maximumAge: 600000, timeout: 10000 });
    };
    var leg = document.getElementById('legend');
    if (leg && OS.state.sat) leg.innerHTML = '<h2>Satellite colours</h2>' + OS.state.sat.CLASSES.map(function (c) { return '<div><i style="background:' + c[2] + '"></i>' + OS.esc(c[1].split(' (')[0]) + '</div>'; }).join('') +
      '<h2 style="margin-top:10px">Quake depth</h2><div><i style="background:#ff5e5e"></i>0–35 km</div><div><i style="background:#ff9a3c"></i>35–70 km</div><div><i style="background:#ffd166"></i>70–300 km</div><div><i style="background:#7fb2ff"></i>300 km and deeper</div>';
    OS.emit('boot'); OS.refreshTab(true);
    setInterval(function () { if (['brief', 'space', 'sources'].indexOf(OS.currentTab) >= 0 && !document.hidden) OS.refreshTab(); }, 15000);
  });
})(window.OS);
