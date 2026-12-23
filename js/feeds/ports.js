/* OsNit world shipping: IMF PortWatch daily transits through the world's maritime chokepoints and the world's busiest
   ports (collector agent `ports`, data/ports.json). PortWatch estimates every port call and chokepoint transit from
   satellite AIS; its daily rows are published about weekly and run a few days behind, so this is the worldwide trend.
   Live ship positions are on the Maritime tab. */
(function (OS) {
  'use strict';
  var P = OS.state.ports = { chokes: [], ports: [], built: 0, latest: '' };
  OS.feed('portwatch', { label: 'IMF PortWatch: chokepoint transits and port calls (worldwide, daily)', short: 'Ports', source: 'https://portwatch.imf.org/', license: 'IMF PortWatch, free with credit' });

  function load() {
    OS.feedStatus('portwatch', P.chokes.length ? 'ok' : 'load');
    return OS.local('ports.json', { timeout: 30000 }).then(function (d) {
      if (!d || !d.chokepoints) throw new Error((d && d.note) || 'snapshot unavailable');
      P.chokes = d.chokepoints.filter(function (c) { return c.lat != null && c.lon != null; }).concat(d.chokepoints.filter(function (c) { return c.lat == null || c.lon == null; }));
      P.ports = d.ports.map(function (r) { return { id: r[0], name: r[1], iso: r[2], lon: r[3], lat: r[4], n: r[5], box: r[6], tank: r[7], bulk: r[8] }; });
      P.built = Date.parse(d.built); P.latest = d.latest || '';
      OS.layerCount('chokes', P.chokes.length, 'IMF PortWatch, daily to ' + P.latest);
      OS.layerCount('ports', P.ports.length, 'busiest ports, IMF PortWatch');
      OS.feedStatus('portwatch', d.stale ? 'stale' : 'ok', { count: P.chokes.length + P.ports.length, updated: P.built, from: 'snapshot', note: 'daily rows to ' + P.latest + ' (PortWatch runs a few days behind)' });
      OS.emit('redraw'); OS.refreshTab();
    }).catch(function (e) { OS.feedStatus('portwatch', 'off', { note: 'no snapshot yet: ' + e.message }); });
  }
  function chColor(c) { var x = c.change_pct; return x == null ? '#9ad8ff' : x <= -30 ? '#ff5e5e' : x <= -15 ? '#ffc34d' : x >= 15 ? '#5fe39a' : '#9ad8ff'; }
  function pct(x) { return x == null ? '–' : (x > 0 ? '+' : '') + OS.num(x, 0) + '%'; }

  P.showChoke = function (c) {
    if (!c) return; var d = c.days[c.days.length - 1] || [];
    OS.inspect(OS.details({ kind: 'Chokepoint · IMF PortWatch', color: chColor(c), title: c.name, sub: OS.num(c.avg7, 0) + ' transits a day, last 7 days (' + pct(c.change_pct) + ' on the 28 days before)',
      rows: [['Latest day', c.latest], ['Ships that day', OS.num(d[1])], ['Tankers', OS.num(d[2])], ['Container ships', OS.num(d[3])], ['Dry bulk', OS.num(d[4])],
        ['All cargo ships', OS.num(d[5])], ['Cargo carried (est.)', d[6] != null ? OS.num(d[6] / 1e6, 2) + ' million t' : '–'], ['7-day average', OS.num(c.avg7, 1)], ['28 days before', OS.num(c.prev28, 1)]],
      goto: c.lon != null ? [c.lon, c.lat, 5] : null, links: [['https://portwatch.imf.org/', 'IMF PortWatch']] }));
  };
  P.showPort = function (p) {
    OS.inspect(OS.details({ kind: 'Port · IMF PortWatch', color: '#ffd166', title: p.name, sub: p.iso,
      rows: [['Ship visits a year', OS.num(p.n)], ['Container ships', OS.num(p.box)], ['Tankers', OS.num(p.tank)], ['Dry bulk', OS.num(p.bulk)], ['Position', OS.ll(p.lat, p.lon)]],
      goto: [p.lon, p.lat, 9], links: [['https://portwatch.imf.org/', 'IMF PortWatch']] }));
  };

  OS.pointLayer({ id: 'ports', label: 'Ports (worldwide)', color: '#ffd166', order: 2.2, z: 30, visible: false, kind: 'Port', size: 3,
    list: function () { return P.ports; }, lon: function (p) { return p.lon; }, lat: function (p) { return p.lat; },
    title: function (p) { return p.name; }, sub: function (p) { return OS.num(p.n) + ' ship visits a year'; }, show: P.showPort });
  OS.pointLayer({ id: 'chokes', label: 'Shipping chokepoints', color: '#9ad8ff', order: 2.1, z: 33, kind: 'Chokepoint', size: 7,
    list: function () { return P.chokes.filter(function (c) { return c.lon != null; }); }, lon: function (c) { return c.lon; }, lat: function (c) { return c.lat; },
    colorOf: chColor, title: function (c) { return c.name; }, sub: function (c) { return OS.num(c.avg7, 0) + ' a day · ' + pct(c.change_pct); }, show: P.showChoke });

  OS.search = OS.search || []; OS.search.push(function (q) {
    q = String(q || '').trim().toUpperCase(); if (!q) return false;
    var c = P.chokes.filter(function (x) { return x.name.toUpperCase().indexOf(q) >= 0; })[0]; if (c && c.lon != null) { P.showChoke(c); OS.view.goto(c.lon, c.lat, 5); return true; }
    var p = P.ports.filter(function (x) { return x.name.toUpperCase() === q; })[0] || P.ports.filter(function (x) { return x.name.toUpperCase().indexOf(q) >= 0; })[0];
    if (p) { P.showPort(p); OS.view.goto(p.lon, p.lat, 8); return true; } return false;
  });

  OS.tab({ id: 'ship', label: 'Shipping', order: 3.2, badge: function () { var n = P.chokes.filter(function (c) { return c.change_pct != null && c.change_pct <= -30; }).length; return n ? n + ' ▼' : P.chokes.length ? String(P.chokes.length) : ''; },
    render: function () {
      if (!P.chokes.length) return '<div class="card"><h3>World shipping</h3><p class="note">The IMF PortWatch snapshot has not been built yet; the collector adds it on its next run.</p></div>';
      var all = P.chokes.reduce(function (s, c) { return s + (c.avg7 || 0); }, 0), down = P.chokes.filter(function (c) { return c.change_pct != null && c.change_pct <= -15; }).length;
      var row = function (c, i) { return '<li' + (c.lon != null ? ' data-goto="' + c.lon + ',' + c.lat + ',5"' : '') + ' onclick="OS.state.ports.showChoke(OS.state.ports.chokes[' + i + '])"><span class="m" style="color:' + chColor(c) + '">' + OS.num(c.avg7, 0) + '</span><span>' + OS.esc(c.name) +
        '<small>' + pct(c.change_pct) + ' on the 28 days before · latest ' + OS.esc(c.latest) + '</small></span><span class="r">/day</span></li>'; };
      return '<div class="card"><h3>World shipping through the chokepoints</h3><div class="big"><div class="stat"><b>' + OS.num(all, 0) + '</b><span>transits a day, all chokepoints (7-day average)</span></div>' +
        '<div class="stat ' + (down ? 'warm' : 'cool') + '"><b>' + down + '</b><span>chokepoints down 15% or more</span></div><div class="stat"><b>' + OS.num(P.ports.length) + '</b><span>ports on the map layer</span></div></div>' +
        '<button data-goto="32.3,30.6,5">Suez</button> <button data-goto="-79.7,9.1,5">Panama</button> <button data-goto="56.3,26.6,5">Hormuz</button> <button data-goto="101,2.5,4">Malacca</button> <button data-goto="43.4,12.6,5">Bab el-Mandeb</button>' +
        '<p class="src">IMF PortWatch estimates every transit from satellite AIS; daily rows to ' + OS.esc(P.latest) + ', published about weekly. Snapshot ' + OS.ago(P.built) + '.</p></div>' +
        '<div class="card"><h3>Ships a day, past 60 days</h3><select id="chSel">' + P.chokes.map(function (c, i) { return '<option value="' + i + '">' + OS.esc(c.name) + '</option>'; }).join('') + '</select>' + OS.chart('chChoke', 130) +
        '<p class="src">All vessel types; the line is the daily count.</p></div>' +
        '<div class="card"><h3>Chokepoints, busiest first</h3><ul class="list">' + P.chokes.map(row).join('') + '</ul></div>' +
        '<div class="card"><h3>Busiest ports (ship visits a year)</h3>' + OS.bars(P.ports.slice(0, 15).map(function (p) { return [p.name + ' · ' + p.iso, p.n, '#ffd166']; })) +
        '<p class="src">Turn on the "Ports (worldwide)" layer to see all ' + OS.num(P.ports.length) + ' on the map.</p></div>' +
        '<div class="card"><h3>Why there are no live positions for every ship</h3><p>Live AIS from every ship on Earth comes from satellite receivers, which are sold commercially. The open feeds OsNit reads live are coastal networks (Finland, Norway). Worldwide positions turn on when an AISHub account is added (see the Maritime tab).</p></div>';
    },
    after: function () {
      var sel = document.getElementById('chSel'); if (!sel) return;
      function draw() { var c = P.chokes[+sel.value] || P.chokes[0]; OS.drawChart('chChoke', { x: c.days.map(function (d) { return d[0]; }), y: c.days.map(function (d) { return d[1] || 0; }), ymin: 0, xlab: function (t) { return String(t).slice(5); }, color: '#9ad8ff', fill: 'rgba(154,216,255,.12)' }); }
      sel.addEventListener('change', draw); draw();
    } });
  OS.on('boot', function () { load(); setInterval(load, 30 * 60000); });
})(window.OS);
