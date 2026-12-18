/* OsNit Earth: earthquakes (USGS, live), natural events (NASA EONET: wildfires, storms, volcanoes, ice, floods, dust),
   and US severe weather warnings (NOAA National Weather Service). Agent: OsNit Earth Hazards Analyst (res_os_hazards). */
(function (OS) {
  'use strict';
  var USGS = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_week.geojson', USGS_DAY = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson';
  var EONET = 'https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=60';
  var NWS = 'https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe';
  var E = OS.state.earth = { quakes: [], dayCount: 0, events: [], alerts: [] };
  var CAT = { wildfires: ['Wildfires', '#ff9a3c'], severeStorms: ['Severe storms', '#7fb2ff'], volcanoes: ['Volcanoes', '#ff5e5e'], seaLakeIce: ['Sea and lake ice', '#e0f4ff'], floods: ['Floods', '#4fa8ff'],
    earthquakes: ['Earthquakes', '#ff5e5e'], drought: ['Drought', '#d9b26f'], dustHaze: ['Dust and haze', '#c9a36b'], landslides: ['Landslides', '#b08060'], manmade: ['Manmade', '#c6a6ff'],
    snow: ['Snow', '#ffffff'], tempExtremes: ['Temperature extremes', '#ffd166'], waterColor: ['Water colour', '#33e0b8'] };
  E.CAT = CAT;
  OS.feed('usgs', { label: 'USGS earthquakes', short: 'Quakes', source: 'https://earthquake.usgs.gov/earthquakes/feed/', license: 'USGS, public domain' });
  OS.feed('eonet', { label: 'NASA EONET natural events', short: 'Events', source: 'https://eonet.gsfc.nasa.gov/', license: 'NASA, public domain' });
  OS.feed('nws', { label: 'NOAA NWS severe alerts (US)', short: 'NWS', source: 'https://www.weather.gov/documentation/services-web-api', license: 'NOAA, public domain' });

  function depthCol(d) { return d < 35 ? '#ff5e5e' : d < 70 ? '#ff9a3c' : d < 300 ? '#ffd166' : '#7fb2ff'; }
  function loadQuakes() {
    OS.feedStatus('usgs', E.quakes.length ? 'ok' : 'load');
    Promise.all([OS.fetch(USGS, { cache: 'no-store' }), OS.fetch(USGS_DAY, { cache: 'no-store' }).catch(function () { return null; })]).then(function (r) {
      E.quakes = (r[0].features || []).map(function (f) { var p = f.properties, c = f.geometry.coordinates; return { id: f.id, mag: p.mag, place: p.place, t: p.time, url: p.url, tsunami: p.tsunami, alert: p.alert, felt: p.felt, sig: p.sig, lon: c[0], lat: c[1], depth: c[2] }; })
        .filter(function (q) { return q.mag != null; });
      E.dayCount = r[1] ? (r[1].features || []).length : null;
      OS.feedStatus('usgs', 'ok', { count: E.quakes.length, updated: Date.now(), from: 'live', note: 'M2.5+ past 7 days' });
      OS.layerCount('quakes', E.quakes.length, 'M2.5+ past 7 days · ring = magnitude');
      var big = E.quakes.filter(function (q) { return q.mag >= 4.5 && Date.now() - q.t < 86400000; });
      OS.ticker('quakes', big.map(function (q) { return { k: 'M' + q.mag.toFixed(1), text: q.place + ' · ' + OS.ago(q.t) + (q.tsunami ? ' · tsunami flag' : ''), color: 'var(--quake)', w: q.mag * 10 }; }));
      OS.emit('quakes'); OS.emit('redraw'); OS.refreshTab();
    }).catch(function (e) { OS.feedStatus('usgs', E.quakes.length ? 'stale' : 'err', { note: e.message }); });
  }
  function loadEvents() {
    OS.feedStatus('eonet', 'load');
    OS.fetch(EONET, { timeout: 40000 }).then(function (d) {
      E.events = (d.events || []).map(function (ev) {
        var gs = (ev.geometry || []).filter(function (g) { return g.type === 'Point'; }), last = gs[gs.length - 1]; if (!last) return null;
        var cat = (ev.categories && ev.categories[0] && ev.categories[0].id) || 'manmade';
        return { id: ev.id, title: ev.title, cat: cat, lon: last.coordinates[0], lat: last.coordinates[1], t: Date.parse(last.date), mag: last.magnitudeValue, unit: last.magnitudeUnit,
          track: gs.map(function (g) { return g.coordinates; }), src: ev.sources && ev.sources[0] && ev.sources[0].url, link: ev.link };
      }).filter(Boolean);
      OS.feedStatus('eonet', 'ok', { count: E.events.length, updated: Date.now(), from: 'live', note: 'open events, past 60 days' });
      OS.layerCount('events', E.events.length, 'wildfires, storms, volcanoes, ice…');
      OS.ticker('events', E.events.filter(function (e) { return e.cat === 'severeStorms' || e.cat === 'volcanoes'; }).map(function (e) { return { k: (CAT[e.cat] || [e.cat])[0].toUpperCase(), text: e.title, color: (CAT[e.cat] || [0, '#fff'])[1], w: 40 }; }));
      OS.emit('events'); OS.emit('redraw'); OS.refreshTab();
    }).catch(function (e) { OS.feedStatus('eonet', 'err', { note: e.message }); });
  }
  function loadNws() {
    OS.feedStatus('nws', 'load');
    OS.fetch(NWS, { timeout: 30000 }).then(function (d) {
      E.alerts = (d.features || []).map(function (f) { var p = f.properties; return { event: p.event, sev: p.severity, area: p.areaDesc, head: p.headline, sent: p.sent, exp: p.expires, urg: p.urgency }; });
      OS.feedStatus('nws', 'ok', { count: E.alerts.length, updated: Date.now(), from: 'live', note: 'extreme and severe, active' });
      OS.ticker('nws', E.alerts.filter(function (a) { return a.sev === 'Extreme'; }).map(function (a) { return { k: 'NWS', text: a.event + ' · ' + a.area, color: 'var(--warn)', w: 60 }; }));
      OS.refreshTab();
    }).catch(function (e) { OS.feedStatus('nws', 'err', { note: e.message }); });
  }

  var qx = new Float32Array(0), qy = new Float32Array(0), qn = 0;
  OS.layer({ id: 'quakes', label: 'Earthquakes', color: '#ff5e5e', order: 4, z: 40, animated: true,
    draw: function (g, V, now) {
      var Q = E.quakes, n = Q.length; if (qx.length < n) { qx = new Float32Array(n); qy = new Float32Array(n); }
      for (var i = n - 1; i >= 0; i--) {
        var q = Q[i], p = V.p3(q.lon, q.lat, 0); qx[i] = -1e4; if (!p[2] || p[3] <= 0) continue; qx[i] = p[0]; qy[i] = p[1];
        var age = (now - q.t) / 86400000, r = Math.max(1.5, Math.pow(2, q.mag) / 6) * Math.min(1.6, Math.max(.6, V.zoom * .5)), col = depthCol(q.depth);
        g.globalAlpha = Math.max(.25, 1 - age / 8); g.beginPath(); g.arc(p[0], p[1], r, 0, 7); g.fillStyle = col + '55'; g.fill(); g.strokeStyle = col; g.lineWidth = 1; g.stroke();
        if (age < 1 && q.mag >= 4) { var u = ((now / 1600) + i * .13) % 1; g.globalAlpha = (1 - u) * .8; g.beginPath(); g.arc(p[0], p[1], r + u * r * 2.2, 0, 7); g.strokeStyle = col; g.lineWidth = 1.5; g.stroke(); }
      }
      g.globalAlpha = 1; qn = n;
    },
    hits: function () { return { xs: qx, ys: qy, n: qn }; },
    describe: function (i) { var q = E.quakes[i]; if (!q) return null; return { kind: 'Earthquake', color: depthCol(q.depth), title: 'M ' + q.mag.toFixed(1) + ' · ' + q.place, sub: OS.ago(q.t), ll: [q.lon, q.lat, 0], open: function () { E.showQuake(q); } }; } });
  E.showQuake = function (q) {
    OS.inspect('<div class="kind" style="color:var(--quake)">Earthquake</div><h4>M ' + q.mag.toFixed(1) + ' · ' + OS.esc(q.place) + '</h4>' +
      OS.kv([['Time', OS.utc(q.t) + ' (' + OS.ago(q.t) + ')'], ['Depth', OS.num(q.depth, 1) + ' km'], ['Position', OS.ll(q.lat, q.lon)], ['PAGER alert', q.alert || 'none'],
        ['Tsunami flag', q.tsunami ? 'yes · check tsunami.gov' : 'no'], ['Felt reports', q.felt || ''], ['Significance', q.sig], ['USGS page', OS.link(q.url, 'event page'), true]]));
  };
  var ex = new Float32Array(0), ey = new Float32Array(0), en = 0;
  OS.layer({ id: 'events', label: 'Natural events', color: '#ff9a3c', order: 5, z: 35,
    draw: function (g, V) {
      var L = E.events, n = L.length; if (ex.length < n) { ex = new Float32Array(n); ey = new Float32Array(n); }
      for (var i = 0; i < n; i++) {
        var e = L[i], c = (CAT[e.cat] || [0, '#fff'])[1]; ex[i] = -1e4;
        if (e.track.length > 1) { g.beginPath(); var pen = false; e.track.forEach(function (t) { var p = V.p3(t[0], t[1], 0); if (p[2] && p[3] > 0) { if (pen) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); pen = true; } else pen = false; }); g.strokeStyle = c + '99'; g.lineWidth = 1.2; g.stroke(); }
        var p = V.p3(e.lon, e.lat, 0); if (!p[2] || p[3] <= 0) continue; ex[i] = p[0]; ey[i] = p[1];
        g.save(); g.translate(p[0], p[1]); g.rotate(Math.PI / 4); g.fillStyle = c; g.fillRect(-3, -3, 6, 6); g.restore();
      }
      en = n;
    },
    hits: function () { return { xs: ex, ys: ey, n: en }; },
    describe: function (i) { var e = E.events[i]; if (!e) return null; return { kind: 'Natural event · ' + (CAT[e.cat] || [e.cat])[0], color: (CAT[e.cat] || [0, '#fff'])[1], title: e.title, ll: [e.lon, e.lat, 0], open: function () { E.showEvent(e); } }; } });
  E.showEvent = function (e) {
    OS.inspect('<div class="kind" style="color:' + (CAT[e.cat] || [0, '#fff'])[1] + '">Natural event · ' + OS.esc((CAT[e.cat] || [e.cat])[0]) + '</div><h4>' + OS.esc(e.title) + '</h4>' +
      OS.kv([['Last position', OS.ll(e.lat, e.lon)], ['Last update', OS.utc(e.t)], ['Size', e.mag ? OS.num(e.mag) + ' ' + (e.unit || '') : ''], ['Track points', e.track.length], ['Source', OS.link(e.src, 'source record'), true], ['EONET', OS.link(e.link, 'event record'), true]]));
  };

  OS.tab({ id: 'earth', label: 'Earth', order: 5, badge: function () { return E.quakes.length ? String(E.quakes.filter(function (q) { return q.mag >= 4.5 && Date.now() - q.t < 864e5; }).length) : ''; },
    render: function () {
      var Q = E.quakes, day = Q.filter(function (q) { return Date.now() - q.t < 864e5; }), max = Q.reduce(function (m, q) { return q.mag > (m ? m.mag : -9) ? q : m; }, null);
      var ts = Q.filter(function (q) { return q.tsunami; }), top = Q.slice().sort(function (a, b) { return b.mag - a.mag; }).slice(0, 12);
      var cats = {}; E.events.forEach(function (e) { cats[e.cat] = (cats[e.cat] || 0) + 1; });
      var sev = {}; E.alerts.forEach(function (a) { sev[a.event] = (sev[a.event] || 0) + 1; });
      var byDay = []; for (var d = 6; d >= 0; d--) { var t0 = Date.now() - (d + 1) * 864e5, t1 = t0 + 864e5; byDay.push(Q.filter(function (q) { return q.t >= t0 && q.t < t1; }).length); }
      E._byDay = byDay;
      return '<div class="card"><h3>Seismic picture</h3><div class="big"><div class="stat"><b>' + OS.num(E.dayCount) + '</b><span>quakes of any size, last 24 h</span></div>' +
        '<div class="stat"><b>' + day.length + '</b><span>M2.5+ last 24 h</span></div><div class="stat ' + (max && max.mag >= 6 ? 'hot' : 'warm') + '"><b>' + (max ? 'M' + max.mag.toFixed(1) : '–') + '</b><span>largest, 7 days</span></div>' +
        '<div class="stat ' + (ts.length ? 'hot' : 'cool') + '"><b>' + ts.length + '</b><span>tsunami flags, 7 days</span></div></div>' + OS.chart('chQuake', 90) +
        '<p class="src">USGS real-time feeds. Colour: depth (red shallow to blue deep). Bars: M2.5+ per day, the last seven days.</p></div>' +
        '<div class="card"><h3>Strongest this week</h3><ul class="list">' + top.map(function (q) { return '<li data-goto="' + q.lon + ',' + q.lat + ',3"><span class="m" style="color:' + depthCol(q.depth) + '">' + q.mag.toFixed(1) + '</span><span>' + OS.esc(q.place) + '<small>' + OS.num(q.depth) + ' km deep' + (q.tsunami ? ' · tsunami flag' : '') + (q.alert ? ' · PAGER ' + OS.esc(q.alert) : '') + '</small></span><span class="r">' + OS.ago(q.t) + '</span></li>'; }).join('') + '</ul></div>' +
        '<div class="card"><h3>Natural events open now (NASA EONET)</h3>' + OS.bars(Object.keys(cats).map(function (k) { return [(CAT[k] || [k])[0], cats[k], (CAT[k] || [0, '#fff'])[1]]; }).sort(function (a, b) { return b[1] - a[1]; })) +
        '<ul class="list">' + E.events.filter(function (e) { return e.cat !== 'wildfires'; }).slice(0, 10).map(function (e) { return '<li data-goto="' + e.lon + ',' + e.lat + ',3"><span class="m" style="color:' + (CAT[e.cat] || [0, '#fff'])[1] + '">◆</span><span>' + OS.esc(e.title) + '<small>' + OS.esc((CAT[e.cat] || [e.cat])[0]) + '</small></span><span class="r">' + OS.ago(e.t) + '</span></li>'; }).join('') + '</ul></div>' +
        '<div class="card"><h3>US severe weather warnings (NWS)</h3>' + (E.alerts.length ? OS.bars(Object.keys(sev).map(function (k) { return [k, sev[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10)) +
          '<ul class="list">' + E.alerts.filter(function (a) { return a.sev === 'Extreme'; }).concat(E.alerts.filter(function (a) { return a.sev !== 'Extreme'; })).slice(0, 8).map(function (a) { return '<li><span class="m" style="color:' + (a.sev === 'Extreme' ? 'var(--bad)' : 'var(--warn)') + '">' + OS.esc(a.sev[0]) + '</span><span>' + OS.esc(a.event) + '<small>' + OS.esc(String(a.area).slice(0, 120)) + '</small></span><span class="r">until ' + OS.utc(a.exp).slice(11) + '</span></li>'; }).join('') + '</ul>'
          : '<p class="note">No extreme or severe warnings active.</p>') + '</div>';
    },
    after: function () { if (E._byDay) OS.drawChart('chQuake', { type: 'bars', x: ['-7d', '', '', '', '', '', 'today'], y: E._byDay, ymin: 0, colorFn: function () { return '#ff5e5e'; } }); } });

  OS.on('boot', function () { loadQuakes(); loadEvents(); loadNws(); setInterval(loadQuakes, 120000); setInterval(loadEvents, 30 * 60000); setInterval(loadNws, 10 * 60000); });
})(window.OS);
