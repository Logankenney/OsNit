/* OsNit launches: the world's upcoming and recent orbital launches from The Space Devs' Launch Library 2, with a live
   countdown and the launch pads on the globe. Agent: OsNit Launch Watcher (res_os_launch). */
(function (OS) {
  'use strict';
  var LL2 = 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=25&mode=normal&hide_recent_previous=true';
  var L = OS.state.launch = { up: [], prev: [] };
  OS.feed('ll2', { label: 'Launch Library 2 (The Space Devs)', short: 'Launches', source: 'https://thespacedevs.com/llapi', license: 'The Space Devs, free tier with credit' });
  // The same shape the collector writes (collector/agents/launches.py normalise()).
  L.norm = function (r) {
    var pad = r.pad || {}, mis = r.mission || {}, st = r.status || {};
    return { name: r.name, net: r.net, status: st.abbrev || st.name || '', statusName: st.name || '', provider: (r.launch_service_provider || {}).name || '', rocket: ((r.rocket || {}).configuration || {}).full_name || '',
      pad: pad.name || '', site: (pad.location || {}).name || '', lat: +pad.latitude, lon: +pad.longitude, country: (pad.location || {}).country_code || (pad.country || {}).alpha_3_code || '',
      mission: mis.name || '', type: mis.type || '', orbit: (mis.orbit || {}).abbrev || '', desc: mis.description || '', url: r.url || '', webcast: !!r.webcast_live };
  };
  function load() {
    OS.feedStatus('ll2', 'load');
    OS.localOrLive('launches.json', LL2, { timeout: 30000 }).then(function (r) {
      var d = r.data;
      if (d.upcoming) { L.up = d.upcoming; L.prev = d.previous || []; } else { L.up = (d.results || []).map(L.norm); }
      L.up = L.up.filter(function (x) { return Date.parse(x.net) > Date.now() - 3 * 3600000; }).sort(function (a, b) { return Date.parse(a.net) - Date.parse(b.net); });
      OS.feedStatus('ll2', 'ok', { count: L.up.length, updated: Date.now(), from: r.from, note: r.from === 'snapshot' ? 'collector snapshot' : 'live' });
      OS.layerCount('pads', L.up.length, 'next launches, by pad');
      OS.ticker('launch', L.up.slice(0, 4).map(function (x) { return { k: 'LAUNCH', text: x.name + ' · ' + x.provider + ' · ' + OS.utc(x.net) + ' (' + OS.ago(x.net) + ')', color: 'var(--launch)', w: 50 }; }));
      OS.refreshTab(); OS.emit('redraw'); OS.emit('launches');
    }).catch(function (e) { OS.feedStatus('ll2', 'err', { note: e.message }); });
  }
  var px = new Float32Array(64), py = new Float32Array(64), pn = 0;
  OS.layer({ id: 'pads', label: 'Launch pads (next launches)', color: '#ff6ad5', order: 7, z: 45,
    draw: function (g, V) {
      pn = Math.min(64, L.up.length);
      for (var i = 0; i < pn; i++) { var x = L.up[i]; px[i] = -1e4; if (isNaN(x.lat)) continue; var p = V.p3(x.lon, x.lat, 0); if (!p[2] || p[3] <= 0) continue; px[i] = p[0]; py[i] = p[1];
        g.beginPath(); g.moveTo(p[0], p[1] - 7); g.lineTo(p[0] + 5, p[1]); g.lineTo(p[0], p[1] + 7); g.lineTo(p[0] - 5, p[1]); g.closePath(); g.fillStyle = i === 0 ? '#ff6ad5' : 'rgba(255,106,213,.55)'; g.fill();
        if (i === 0) { g.font = '600 11px ui-monospace,monospace'; g.fillStyle = '#ff6ad5'; g.fillText('NEXT: ' + x.name.split('|')[0].trim(), p[0] + 8, p[1] - 8); } }
    },
    hits: function () { return { xs: px, ys: py, n: pn }; },
    describe: function (i) { var x = L.up[i]; if (!x) return null; return { kind: 'Launch', color: '#ff6ad5', title: x.name, sub: OS.utc(x.net), ll: [x.lon, x.lat, 0], open: function () { L.show(x); } }; } });
  L.show = function (x) {
    OS.inspect('<div class="kind" style="color:var(--launch)">Launch · ' + OS.esc(x.statusName || x.status) + '</div><h4>' + OS.esc(x.name) + '</h4>' +
      OS.kv([['Window opens (NET)', OS.utc(x.net) + ' · ' + OS.dur(Date.parse(x.net) - Date.now())], ['Provider', x.provider], ['Rocket', x.rocket], ['Mission', x.mission + (x.type ? ' · ' + x.type : '')], ['Orbit', x.orbit],
        ['Pad', x.pad + (x.site ? ', ' + x.site : '')], ['About', x.desc.slice(0, 400)]]));
  };
  OS.tab({ id: 'launch', label: 'Launches', order: 7, badge: function () { return L.up.length ? String(L.up.filter(function (x) { return Date.parse(x.net) - Date.now() < 7 * 864e5; }).length) : ''; },
    render: function () {
      if (!L.up.length) return '<p class="note">Loading the launch manifest…</p>';
      var n = L.up[0], prov = {}; L.up.forEach(function (x) { prov[x.provider] = (prov[x.provider] || 0) + 1; });
      return '<div class="card"><h3>Next launch</h3><div class="countdown" id="cd">' + OS.dur(Date.parse(n.net) - Date.now()) + '</div><p><b>' + OS.esc(n.name) + '</b><br>' + OS.esc(n.provider) + ' · ' + OS.esc(n.pad) + (n.site ? ', ' + OS.esc(n.site) : '') +
        '<br><span class="note">' + OS.esc(n.statusName || n.status) + ' · NET ' + OS.utc(n.net) + (n.orbit ? ' · to ' + OS.esc(n.orbit) : '') + '</span></p>' + (isNaN(n.lat) ? '' : '<button data-goto="' + n.lon + ',' + n.lat + ',2.5">Show the pad</button>') + '</div>' +
        '<div class="card"><h3>Manifest</h3><ul class="list">' + L.up.slice(0, 20).map(function (x, i) { return '<li' + (isNaN(x.lat) ? '' : ' data-goto="' + x.lon + ',' + x.lat + ',2.5"') + ' onclick="OS.state.launch.show(OS.state.launch.up[' + i + '])"><span class="m" style="color:var(--launch)">' + OS.esc(x.status) + '</span><span>' + OS.esc(x.name) + '<small>' + OS.esc(x.provider) + (x.orbit ? ' · ' + OS.esc(x.orbit) : '') + (x.country ? ' · ' + OS.esc(x.country) : '') + '</small></span><span class="r">' + OS.utc(x.net).slice(5) + '</span></li>'; }).join('') + '</ul></div>' +
        '<div class="card"><h3>Who is launching next</h3>' + OS.bars(Object.keys(prov).map(function (k) { return [k, prov[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10)) + '</div>' +
        (L.prev.length ? '<div class="card"><h3>Recent launches</h3><ul class="list">' + L.prev.slice(0, 10).map(function (x) { return '<li><span class="m" style="color:' + (/success/i.test(x.statusName) ? 'var(--good)' : /fail/i.test(x.statusName) ? 'var(--bad)' : 'var(--dim)') + '">' + OS.esc(x.status) + '</span><span>' + OS.esc(x.name) + '<small>' + OS.esc(x.provider) + '</small></span><span class="r">' + OS.utc(x.net).slice(5, 10) + '</span></li>'; }).join('') + '</ul></div>' : '') +
        '<p class="src">Launch Library 2 by The Space Devs. Times are NET (no earlier than) and move often.</p>';
    } });
  setInterval(function () { var el = document.getElementById('cd'); if (el && L.up[0]) el.textContent = OS.dur(Date.parse(L.up[0].net) - Date.now()); }, 1000);
  OS.on('boot', function () { load(); setInterval(load, 30 * 60000); });
})(window.OS);
