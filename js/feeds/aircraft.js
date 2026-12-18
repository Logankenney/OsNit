/* OsNit aircraft: a worldwide snapshot of ADS-B state vectors from The OpenSky Network, taken by the collector agent at
   each scheduled build (browsers cannot read OpenSky directly). Emergency squawks (7500, 7600, 7700) are flagged.
   Agent: OsNit Air Picture Analyst (Jarvis role res_os_air). */
(function (OS) {
  'use strict';
  var A = OS.state.air = { list: [], time: null };
  var SQ = { '7500': 'unlawful interference', '7600': 'radio failure', '7700': 'general emergency' };
  OS.feed('opensky', { label: 'ADS-B aircraft snapshot (The OpenSky Network, else adsb.lol)', short: 'Aircraft', source: 'https://opensky-network.org/', license: 'OpenSky: non-commercial research use with credit; adsb.lol: ODbL' });

  function load() {
    OS.feedStatus('opensky', 'load');
    OS.local('aircraft.json', { timeout: 30000 }).then(function (d) {
      if (!d || d.status === 'unavailable' || !d.states) throw new Error((d && d.note) || 'snapshot unavailable');
      // compact rows: [icao24, callsign, origin country, lon, lat, baro alt m, on ground, velocity m/s, track deg, vertical rate m/s, squawk]
      A.list = d.states.filter(function (s) { return s[3] != null && s[4] != null; }).map(function (s) {
        return { icao: s[0], cs: (s[1] || '').trim(), country: s[2], lon: s[3], lat: s[4], alt: s[5], ground: !!s[6], v: s[7], trk: s[8], vr: s[9], sq: s[10] };
      });
      A.time = d.time ? d.time * 1000 : Date.parse(d.built); A.source = d.source || 'The OpenSky Network';
      var air = A.list.filter(function (a) { return !a.ground; }).length;
      OS.feedStatus('opensky', 'ok', { count: A.list.length, updated: A.time, from: 'snapshot', note: 'snapshot ' + OS.ago(A.time) + (d.source ? ' · ' + d.source : '') });
      OS.layerCount('air', air, 'airborne · snapshot ' + OS.utc(A.time));
      var em = A.list.filter(function (a) { return SQ[a.sq]; });
      OS.ticker('air', em.map(function (a) { return { k: 'SQUAWK ' + a.sq, text: (a.cs || a.icao) + ' · ' + SQ[a.sq] + ' · ' + OS.ll(a.lat, a.lon), color: 'var(--bad)', w: 90 }; }));
      OS.emit('air'); OS.emit('redraw'); OS.refreshTab();
    }).catch(function (e) { OS.feedStatus('opensky', 'off', { note: 'no snapshot yet: ' + e.message }); OS.layerCount('air', 0, 'waiting for the collector snapshot'); });
  }

  var xs = new Float32Array(0), ys = new Float32Array(0), drawn = 0;
  // Drawn above the satellites (z 30) so the air picture is not buried under 15,000 orbit dots. Aircraft sit at their
  // true altitude (a few km, flush with the surface) and only on the near side of the globe.
  OS.layer({ id: 'air', label: 'Aircraft (ADS-B)', color: '#ffb347', order: 3, z: 34,
    draw: function (g, V) {
      var L = A.list, n = L.length; if (xs.length < n) { xs = new Float32Array(n); ys = new Float32Array(n); }
      var big = V.zoom > 2.2, r = Math.min(7, 2.6 + V.zoom * 0.35), dot = V.zoom > 1.4 ? 2.4 : 2;
      g.globalAlpha = big ? 1 : .85;
      for (var i = 0; i < n; i++) {
        var a = L[i]; xs[i] = -1e4; if (a.ground) continue;
        var p = V.p3(a.lon, a.lat, Math.max(0, (a.alt || 0) / 1000)); if (!p[2] || p[3] <= 0) continue; xs[i] = p[0]; ys[i] = p[1];
        g.fillStyle = SQ[a.sq] ? '#ff5e5e' : '#ffb347';
        if (big && a.trk != null) { var t = (a.trk - 90) * Math.PI / 180; g.beginPath(); g.moveTo(p[0] + Math.cos(t) * r * 1.5, p[1] + Math.sin(t) * r * 1.5);
          g.lineTo(p[0] + Math.cos(t + 2.4) * r, p[1] + Math.sin(t + 2.4) * r); g.lineTo(p[0] + Math.cos(t - 2.4) * r, p[1] + Math.sin(t - 2.4) * r); g.closePath(); g.fill(); }
        else g.fillRect(p[0] - dot / 2, p[1] - dot / 2, dot, dot);
        if (SQ[a.sq]) { g.beginPath(); g.arc(p[0], p[1], 8 + 3 * Math.sin(Date.now() / 200), 0, 7); g.strokeStyle = '#ff5e5e'; g.lineWidth = 1.5; g.stroke(); }
      }
      g.globalAlpha = 1; drawn = n;
    },
    hits: function () { return { xs: xs, ys: ys, n: drawn }; },
    describe: function (i) { var a = A.list[i]; if (!a) return null; var al = OS.airline(a.cs);
      return { kind: 'Aircraft', color: SQ[a.sq] ? '#ff5e5e' : '#ffb347', title: a.cs || a.icao, sub: [al && al.name, a.alt != null ? OS.num(a.alt * 3.28084) + ' ft' : ''].filter(Boolean).join(' · '),
        ll: [a.lon, a.lat, Math.max(0, (a.alt || 0) / 1000)], open: function () { A.show(a); } }; } });
  function phase(a) { if (a.ground) return 'on the ground'; if (a.vr > 2.5) return 'climbing'; if (a.vr < -2.5) return 'descending'; return a.alt > 7000 ? 'cruising' : 'level'; }
  A.show = function (a) {
    var al = OS.airline(a.cs), cs = encodeURIComponent(a.cs || ''), hex = encodeURIComponent(a.icao), age = Date.now() - A.time;
    OS.inspect(OS.details({ kind: 'Aircraft · ADS-B' + (SQ[a.sq] ? ' · squawk ' + a.sq : ''), color: SQ[a.sq] ? '#ff5e5e' : '#ffb347', title: a.cs || a.icao,
      sub: (al ? (al.name || 'Operator code ' + al.code) + ' flight ' + al.flight + ' · ' : '') + phase(a),
      rows: [['ICAO 24-bit', a.icao], ['Registered in', a.country], ['Position', OS.ll(a.lat, a.lon)], ['Altitude', a.alt != null ? OS.num(a.alt * 3.28084) + ' ft (' + OS.num(a.alt) + ' m)' : '–'],
        ['Ground speed', a.v != null ? OS.num(a.v * 1.94384) + ' kn (' + OS.num(a.v * 3.6) + ' km/h)' : '–'], ['Track', a.trk != null ? OS.num(a.trk) + '°' : '–'], ['Vertical rate', a.vr != null ? OS.num(a.vr * 196.85) + ' ft/min' : '–'],
        ['Squawk', a.sq ? a.sq + (SQ[a.sq] ? ' · ' + SQ[a.sq] : '') : ''], ['Seen', OS.utc(A.time) + ' (' + OS.ago(A.time) + ')'],
        ['Note', age > 45 * 60000 ? 'This is where it was at the snapshot; it has moved since.' : '']],
      goto: [a.lon, a.lat, 6],
      links: [['https://globe.adsbexchange.com/?icao=' + hex, 'ADS-B Exchange (live track)'], ['https://adsb.lol/?icao=' + hex, 'adsb.lol'],
        a.cs ? ['https://www.flightaware.com/live/flight/' + cs, 'FlightAware'] : null, ['https://opensky-network.org/aircraft-profile?icao24=' + hex, 'OpenSky profile']] }));
  };
  A.find = function (q) { q = String(q || '').trim().toUpperCase(); if (!q) return null; return A.list.filter(function (a) { return a.cs.toUpperCase() === q || String(a.icao).toUpperCase() === q; })[0] || null; };
  OS.search = OS.search || []; OS.search.push(function (q) { var a = A.find(q); if (a) { A.show(a); OS.view.goto(a.lon, a.lat, 5); return true; } return false; });

  OS.tab({ id: 'air', label: 'Air', order: 4, badge: function () { var n = A.list.filter(function (a) { return !a.ground; }).length; return n ? OS.num(n) : ''; },
    render: function () {
      if (!A.list.length) return '<div class="card"><h3>Air picture</h3><p class="note">The aircraft snapshot appears after the collector\'s first scheduled run (the OpenSky Network does not let browsers read it directly). ' +
        'The Pages workflow refreshes it about every hour.</p><p class="src">Source: The OpenSky Network, opensky-network.org.</p></div>';
      var air = A.list.filter(function (a) { return !a.ground; }), cn = {}, em = A.list.filter(function (a) { return SQ[a.sq]; });
      air.forEach(function (a) { cn[a.country] = (cn[a.country] || 0) + 1; });
      var hi = air.filter(function (a) { return a.alt; }).sort(function (a, b) { return b.alt - a.alt; }).slice(0, 6), fa = air.filter(function (a) { return a.v; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 6);
      var li = function (a, v) { return '<li data-goto="' + a.lon + ',' + a.lat + ',5"><span class="m">' + v + '</span><span>' + OS.esc(a.cs || a.icao) + '<small>' + OS.esc(a.country) + '</small></span><span class="r">' + OS.ll(a.lat, a.lon) + '</span></li>'; };
      return '<div class="card"><h3>Air picture (snapshot ' + OS.ago(A.time) + ')</h3><div class="big"><div class="stat"><b>' + OS.num(air.length) + '</b><span>aircraft airborne</span></div>' +
        '<div class="stat"><b>' + OS.num(A.list.length - air.length) + '</b><span>on the ground</span></div><div class="stat ' + (em.length ? 'hot' : 'cool') + '"><b>' + em.length + '</b><span>emergency squawks</span></div></div>' +
        '<p class="src">The OpenSky Network, state vectors at ' + OS.utc(A.time) + '.</p></div>' +
        (em.length ? '<div class="card"><h3>Emergency squawks</h3><ul class="list">' + em.map(function (a) { return li(a, a.sq) + ''; }).join('') + '</ul><p class="note">A squawk can be set by mistake or for a test; check before acting on it.</p></div>' : '') +
        '<div class="card"><h3>Airborne by country of registration</h3>' + OS.bars(Object.keys(cn).map(function (k) { return [k, cn[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 14)) + '</div>' +
        '<div class="card"><h3>Highest</h3><ul class="list">' + hi.map(function (a) { return li(a, OS.num(a.alt * 3.28084 / 1000, 1) + 'k ft'); }).join('') + '</ul></div>' +
        '<div class="card"><h3>Fastest over the ground</h3><ul class="list">' + fa.map(function (a) { return li(a, OS.num(a.v * 1.94384) + ' kn'); }).join('') + '</ul></div>';
    } });
  OS.on('boot', load);
})(window.OS);
