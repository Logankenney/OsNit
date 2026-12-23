/* OsNit vessels: live AIS positions and voyage data from Fintraffic's open Digitraffic marine API (the Finnish coastal
   AIS network: the Baltic and the Gulf of Finland and Bothnia). Refreshed every minute. Agent: OsNit Maritime Analyst
   (Jarvis role res_os_maritime). Norwegian waters come from Kystverket's AIS through the BarentsWatch API (collector snapshot, needs a free client), and the whole world
   from AISHub (collector agent vessels_world) once an AISHub account is stored as the AISHUB_USERNAME secret. */
(function (OS) {
  'use strict';
  var LOC = 'https://meri.digitraffic.fi/api/ais/v1/locations', VES = 'https://meri.digitraffic.fi/api/ais/v1/vessels';
  var V = OS.state.ships = { list: [], fi: [], no: [], ww: [], meta: {}, updated: 0, noBuilt: 0, wwBuilt: 0, wwNote: '' };
  var TYPES = [['cargo', 'Cargo', '#33e0b8'], ['tanker', 'Tanker', '#ff7b6b'], ['passenger', 'Passenger and ferry', '#ffd166'], ['fishing', 'Fishing', '#7fb2ff'],
    ['tug', 'Tug, pilot, SAR, service', '#c6a6ff'], ['hsc', 'High-speed craft', '#ff9ec4'], ['pleasure', 'Sailing and pleasure', '#9ad8ff'], ['military', 'Military and law enforcement', '#ff5e5e'], ['other', 'Other or unknown', '#8f8ab8']];
  var TI = {}; TYPES.forEach(function (t, i) { TI[t[0]] = i; });
  function typeOf(st) {
    st = +st || 0;
    if (st >= 70 && st <= 79) return TI.cargo; if (st >= 80 && st <= 89) return TI.tanker; if (st >= 60 && st <= 69) return TI.passenger; if (st === 30) return TI.fishing;
    if ([31, 32, 33, 34, 50, 51, 52, 53, 54, 58].indexOf(st) >= 0) return TI.tug; if (st >= 40 && st <= 49) return TI.hsc; if (st === 36 || st === 37) return TI.pleasure;
    if (st === 35 || st === 55) return TI.military; return TI.other;
  }
  var NAV = { 0: 'under way using engine', 1: 'at anchor', 2: 'not under command', 3: 'restricted manoeuvrability', 4: 'constrained by draught', 5: 'moored', 6: 'aground', 7: 'engaged in fishing', 8: 'under way sailing', 14: 'AIS-SART active', 15: 'not defined' };
  V.TYPES = TYPES; V.NAV = NAV;
  OS.feed('aisww', { label: 'AISHub AIS network, worldwide (snapshot; needs an AISHub account)', short: 'Ships world', source: 'https://www.aishub.net/', license: 'AISHub terms' });
  OS.feed('aisno', { label: 'Kystverket open AIS, Norwegian waters (snapshot)', short: 'Ships NO', source: 'https://www.kystverket.no/en/sea-transport-and-ports/ais/access-to-ais-data/', license: 'Norwegian Coastal Administration, NLOD' });
  OS.feed('ais', { label: 'Digitraffic AIS (Fintraffic)', short: 'Ships', source: 'https://www.digitraffic.fi/en/marine-traffic/', license: 'Fintraffic / digitraffic.fi, CC BY 4.0' });

  function loadMeta() {
    return OS.local('vessels-meta.json').then(function (d) { V.meta = d.vessels || {}; })
      .catch(function () { return OS.fetch(VES, { timeout: 30000 }).then(function (arr) { var m = {}; (arr || []).forEach(function (v) { m[v.mmsi] = [v.name, v.shipType, v.destination, v.callSign, v.imo, v.draught]; }); V.meta = m; }); })
      .catch(function () { /* positions still show without names */ });
  }
  function loadPos() {
    OS.feedStatus('ais', V.list.length ? 'ok' : 'load');
    return OS.fetch(LOC, { timeout: 30000, cache: 'no-store' }).then(function (fc) {
      var out = [], now = Date.now();
      (fc.features || []).forEach(function (f) {
        var c = f.geometry && f.geometry.coordinates, p = f.properties || {}; if (!c || Math.abs(c[1]) > 90) return;
        var age = now - (p.timestampExternal || now); if (age > 6 * 3600000) return;
        var m = V.meta[f.mmsi] || V.meta[p.mmsi] || [];
        out.push({ mmsi: f.mmsi || p.mmsi, lon: c[0], lat: c[1], sog: p.sog, cog: p.cog, hdg: p.heading, nav: p.navStat, t: p.timestampExternal, name: m[0] || '', st: m[1], dest: m[2] || '', call: m[3] || '', imo: m[4] || '', draught: m[5], ti: typeOf(m[1]) });
      });
      out.forEach(function (s) { s.src = 'fi'; });
      V.fi = out; V.updated = now; merge();
      OS.feedStatus('ais', 'ok', { count: out.length, updated: now, from: 'live', note: 'Finnish coastal AIS network, refreshed each minute' });
    }).catch(function (e) { OS.feedStatus('ais', V.list.length ? 'stale' : 'err', { note: e.message }); });
  }
  // Norwegian waters: the collector's snapshot of Kystverket's open AIS stream (data/vessels-no.json, agent vessels_no).
  // rows: [mmsi, lon, lat, sog, cog, hdg, nav, name, AIS type, destination, call sign, IMO, draught dm]
  function loadNorway() {
    OS.feedStatus('aisno', 'load');
    return OS.local('vessels-no.json', { timeout: 30000 }).then(function (d) {
      if (!d || !d.vessels) { V.noKey = !!(d && d.status === 'needs_key'); throw new Error(V.noKey ? 'needs a free BarentsWatch AIS client (secrets BARENTSWATCH_CLIENT_ID and BARENTSWATCH_CLIENT_SECRET)' : ((d && d.note) || 'snapshot unavailable')); }
      var t = Date.parse(d.built); V.noKey = false;
      V.no = d.vessels.map(function (r) { return { mmsi: r[0], lon: r[1], lat: r[2], sog: r[3], cog: r[4], hdg: r[5], nav: r[6], name: r[7] || '', st: r[8], dest: r[9] || '', call: r[10] || '', imo: r[11] || '', draught: r[12], t: t, ti: typeOf(r[8]), src: 'no' }; });
      V.noBuilt = t; merge();
      OS.feedStatus('aisno', d.stale ? 'stale' : 'ok', { count: V.no.length, updated: t, from: 'snapshot', note: 'Norwegian waters, snapshot ' + OS.ago(t) });
    }).catch(function (e) { OS.feedStatus('aisno', 'off', { note: 'no snapshot yet: ' + e.message }); OS.refreshTab(); });
  }
  // Worldwide: the collector's snapshot of the AISHub network (data/vessels-world.json, agent vessels_world), same row shape.
  function loadWorld() {
    OS.feedStatus('aisww', 'load');
    return OS.local('vessels-world.json', { timeout: 45000 }).then(function (d) {
      if (!d || !d.vessels) { V.wwNote = (d && d.status === 'needs_key') ? 'key' : ((d && d.note) || 'snapshot unavailable'); throw new Error(V.wwNote === 'key' ? 'needs an AISHub account (secret AISHUB_USERNAME)' : V.wwNote); }
      var t = Date.parse(d.built);
      V.ww = d.vessels.map(function (r) { return { mmsi: r[0], lon: r[1], lat: r[2], sog: r[3], cog: r[4], hdg: r[5], nav: r[6], name: r[7] || '', st: r[8], dest: r[9] || '', call: r[10] || '', imo: r[11] || '', draught: r[12], t: t, ti: typeOf(r[8]), src: 'ww' }; });
      V.wwBuilt = t; V.wwNote = ''; merge();
      OS.feedStatus('aisww', d.stale ? 'stale' : 'ok', { count: V.ww.length, updated: t, from: 'snapshot', note: 'worldwide, snapshot ' + OS.ago(t) });
    }).catch(function (e) { OS.feedStatus('aisww', 'off', { note: e.message }); OS.refreshTab(); });
  }
  function merge() {
    var seen = {}; V.fi.forEach(function (s) { seen[s.mmsi] = 1; });   // a ship in several feeds keeps its live Finnish position
    var no = V.no.filter(function (s) { if (seen[s.mmsi]) return false; seen[s.mmsi] = 1; return true; });
    V.list = V.fi.concat(no, V.ww.filter(function (s) { return !seen[s.mmsi]; }));
    OS.layerCount('ships', V.list.length, 'live Finland (Fintraffic) · Norway (Kystverket)' + (V.ww.length ? ' · worldwide (AISHub)' : '')); OS.emit('ships'); OS.emit('redraw'); OS.refreshTab();
  }

  var xs = new Float32Array(0), ys = new Float32Array(0), drawn = 0;
  // Drawn above the satellites (z 30), each mark outlined so it reads on land, sea and the night side. The open feed covers
  // the Finnish coastal AIS network only, so at whole-globe zoom the cluster is labelled to say where the ships are.
  OS.layer({ id: 'ships', label: 'Vessels (AIS)', color: '#33e0b8', order: 2, z: 32,
    draw: function (g, VW) {
      var L = V.list, n = L.length; if (xs.length < n) { xs = new Float32Array(n); ys = new Float32Array(n); }
      var big = VW.zoom > 3, r = Math.min(8, 3 + VW.zoom * 0.3), z = VW.zoom > 1.6 ? 3.4 : 2.8;
      g.strokeStyle = 'rgba(5,6,20,.85)'; g.lineWidth = 1;
      for (var i = 0; i < n; i++) {
        var s = L[i], p = VW.p3(s.lon, s.lat, 0); xs[i] = -1e4; if (!p[2] || p[3] <= 0) continue; xs[i] = p[0]; ys[i] = p[1];
        g.fillStyle = TYPES[s.ti][2];
        if (big && s.sog > 0.5 && s.cog != null) {
          var a = (s.cog - 90) * Math.PI / 180; g.beginPath(); g.moveTo(p[0] + Math.cos(a) * r * 1.6, p[1] + Math.sin(a) * r * 1.6);
          g.lineTo(p[0] + Math.cos(a + 2.5) * r, p[1] + Math.sin(a + 2.5) * r); g.lineTo(p[0] + Math.cos(a - 2.5) * r, p[1] + Math.sin(a - 2.5) * r); g.closePath(); g.fill(); g.stroke();
        } else { var q = big ? 4.2 : z; g.fillRect(p[0] - q / 2, p[1] - q / 2, q, q); if (big) g.strokeRect(p[0] - q / 2, p[1] - q / 2, q, q); }
      }
      drawn = n;
      if (n && VW.zoom < 2.5 && !V.ww.length) {   // say where the ships are when the whole globe is in view (only the Nordic feeds)
        [[24, 60.5, 'AIS Finland · ' + OS.num(V.fi.length) + ' ships', V.fi.length], [8, 66, 'AIS Norway · ' + OS.num(V.list.length - V.fi.length) + ' ships', V.list.length - V.fi.length]].forEach(function (k) {
          if (!k[3]) return; var c = VW.p3(k[0], k[1], 0); if (!c[2] || c[3] <= 0) return;
          g.font = '600 11px ui-monospace,monospace'; g.fillStyle = '#33e0b8'; g.strokeStyle = 'rgba(5,6,20,.9)'; g.lineWidth = 3;
          g.strokeText(k[2], c[0] + 14, c[1] - 10); g.fillText(k[2], c[0] + 14, c[1] - 10);
          g.beginPath(); g.arc(c[0], c[1], 16, 0, 7); g.strokeStyle = 'rgba(51,224,184,.7)'; g.lineWidth = 1.2; g.stroke(); });
      }
    },
    hits: function () { return { xs: xs, ys: ys, n: drawn }; },
    describe: function (i) { var s = V.list[i]; if (!s) return null;
      return { kind: 'Vessel · ' + TYPES[s.ti][1], color: TYPES[s.ti][2], title: s.name || 'MMSI ' + s.mmsi, sub: (s.sog != null ? OS.num(s.sog, 1) + ' kn' : '') + (s.dest ? ' → ' + s.dest : ''),
        ll: [s.lon, s.lat, 0], open: function () { V.show(s); } }; } });

  V.show = function (s) {
    if (!s) return;
    var m = encodeURIComponent(s.mmsi), flag = OS.flagOf(s.mmsi);
    OS.inspect(OS.details({ kind: 'Vessel · ' + TYPES[s.ti][1], color: TYPES[s.ti][2], title: s.name || 'MMSI ' + s.mmsi,
      sub: [NAV[s.nav], s.dest ? 'bound for ' + s.dest : ''].filter(Boolean).join(' · '),
      rows: [['MMSI', s.mmsi], ['Flag', flag], ['Call sign', s.call], ['IMO', s.imo || ''], ['AIS ship type', s.st != null ? s.st + ' · ' + TYPES[s.ti][1] : ''], ['Position', OS.ll(s.lat, s.lon)],
        ['Speed', s.sog != null ? OS.num(s.sog, 1) + ' kn' : '–'], ['Course', s.cog != null ? OS.num(s.cog) + '°' : '–'], ['Heading', s.hdg != null && s.hdg < 360 ? OS.num(s.hdg) + '°' : ''],
        ['Status', NAV[s.nav] || ''], ['Destination', s.dest], ['Draught', s.draught ? (s.draught / 10).toFixed(1) + ' m' : ''], ['Last report', s.t ? OS.utc(s.t) + ' (' + OS.ago(s.t) + ')' : ''], ['Feed', s.src === 'no' ? 'Kystverket open AIS, collector snapshot' : s.src === 'ww' ? 'AISHub network, collector snapshot' : 'Fintraffic Digitraffic, live']],
      goto: [s.lon, s.lat, 9],
      links: [['https://www.marinetraffic.com/en/ais/details/ships/mmsi:' + m, 'MarineTraffic'], ['https://www.vesselfinder.com/vessels/details/' + (s.imo ? encodeURIComponent(s.imo) : m), 'VesselFinder'],
        ['https://www.myshiptracking.com/vessels/mmsi-' + m, 'MyShipTracking']] }));
    OS.view.select({ draw: function (g, VW) { var p = VW.p3(s.lon, s.lat, 0); if (!p[2]) return; g.beginPath(); g.arc(p[0], p[1], 7 + 3 * Math.sin(Date.now() / 250), 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } });
  };
  V.find = function (q) {
    q = String(q || '').trim().toUpperCase(); if (!q) return null;
    return V.list.filter(function (s) { return String(s.mmsi) === q || (s.name && s.name.toUpperCase().indexOf(q) >= 0); })[0] || null;
  };
  OS.search = OS.search || []; OS.search.push(function (q) { var s = V.find(q); if (s) { V.show(s); OS.view.goto(s.lon, s.lat, 7); return true; } return false; });

  OS.tab({ id: 'sea', label: 'Maritime', order: 3, badge: function () { return V.list.length ? OS.num(V.list.length) : ''; },
    render: function () {
      var L = V.list; if (!L.length) return '<p class="note">Connecting to the Fintraffic and Kystverket AIS feeds…</p>';
      var by = TYPES.map(function () { return 0; }), moving = 0, anch = 0, moored = 0, dest = {};
      L.forEach(function (s) { by[s.ti]++; if (s.sog > 0.5) moving++; if (s.nav === 1) anch++; if (s.nav === 5) moored++; if (s.dest && s.sog > 0.5) { var d = s.dest.trim().toUpperCase(); if (d) dest[d] = (dest[d] || 0) + 1; } });
      var fast = L.filter(function (s) { return s.sog > 0.5 && s.sog < 60; }).sort(function (a, b) { return b.sog - a.sog; }).slice(0, 8);
      var big = L.filter(function (s) { return s.draught; }).sort(function (a, b) { return b.draught - a.draught; }).slice(0, 6);
      var row = function (s) { return '<li data-goto="' + s.lon + ',' + s.lat + ',7" onclick="OS.state.ships.show(OS.state.ships.find(\'' + s.mmsi + '\'))"><span class="m" style="color:' + TYPES[s.ti][2] + '">' + OS.num(s.sog, 1) + '</span><span>' + OS.esc(s.name || 'MMSI ' + s.mmsi) + '<small>' + OS.esc(TYPES[s.ti][1]) + (s.dest ? ' → ' + OS.esc(s.dest) : '') + '</small></span><span class="r">kn</span></li>'; };
      var nww = V.ww.length ? L.filter(function (s) { return s.src === 'ww'; }).length : 0;
      return '<div class="card"><h3>' + (nww ? 'World' : 'Nordic') + ' maritime picture</h3><div class="big">' +
        '<div class="stat"><b>' + OS.num(L.length) + '</b><span>vessels reporting</span></div><div class="stat cool"><b>' + OS.num(moving) + '</b><span>under way</span></div>' +
        '<div class="stat"><b>' + OS.num(anch) + '</b><span>at anchor</span></div><div class="stat"><b>' + OS.num(moored) + '</b><span>moored</span></div></div>' +
        '<button data-goto="24,60.5,6">Gulf of Finland</button> <button data-goto="8,63,4">Norwegian coast</button>' +
        '<p class="src">' + OS.num(V.fi.length) + ' live from Fintraffic\'s Digitraffic (CC BY 4.0), updated ' + OS.ago(V.updated) + '; ' + OS.num(V.list.length - V.fi.length) +
        ' in Norwegian waters from Kystverket\'s open AIS (NLOD)' + (V.noBuilt ? ', snapshot ' + OS.ago(V.noBuilt) : V.noKey ? ' (off: it needs a free BarentsWatch AIS client stored as the secrets BARENTSWATCH_CLIENT_ID and BARENTSWATCH_CLIENT_SECRET)' : ', snapshot not built yet') + '. Kystverket leaves out fishing boats under 15 m and leisure craft under 45 m.' +
        (nww ? ' ' + OS.num(nww) + ' more worldwide from the AISHub network, snapshot ' + OS.ago(V.wwBuilt) + '.' : '') + '</p>' +
        (nww ? '' : '<p class="note">Why only the Nordic seas? Live positions of every ship come from satellite AIS, which is sold commercially; the free, open live feeds are coastal networks run by Finland and Norway. ' +
          'Worldwide positions turn on with a free AISHub account: AISHub shares its members\' coastal receivers worldwide with anyone who feeds it one receiving station (an AIS receiver and antenna). Store the AISHub user name as the GitHub Actions secret AISHUB_USERNAME and the next collector run adds them. ' +
          'Worldwide trade by chokepoint and port is on the Shipping tab now.</p>') + '</div>' +
        '<div class="card"><h3>By vessel type</h3>' + OS.bars(TYPES.map(function (t, i) { return [t[1], by[i], t[2]]; }).filter(function (r) { return r[1]; }).sort(function (a, b) { return b[1] - a[1]; })) + '</div>' +
        '<div class="card"><h3>Fastest now</h3><ul class="list">' + fast.map(row).join('') + '</ul></div>' +
        (big.length ? '<div class="card"><h3>Deepest draught</h3><ul class="list">' + big.map(function (s) { return '<li data-goto="' + s.lon + ',' + s.lat + ',7"><span class="m">' + (s.draught / 10).toFixed(1) + '</span><span>' + OS.esc(s.name || s.mmsi) + '<small>' + OS.esc(TYPES[s.ti][1]) + '</small></span><span class="r">m</span></li>'; }).join('') + '</ul></div>' : '') +
        '<div class="card"><h3>Where they are heading</h3>' + OS.bars(Object.keys(dest).map(function (k) { return [k, dest[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 12)) + '<p class="src">Destinations as typed by the crews (AIS voyage data).</p></div>';
    } });

  OS.on('boot', function () { loadMeta().then(loadPos); loadNorway(); loadWorld(); setInterval(loadPos, 60000); setInterval(loadWorld, 15 * 60000); setInterval(loadMeta, 30 * 60000); setInterval(loadNorway, 15 * 60000); });
})(window.OS);
