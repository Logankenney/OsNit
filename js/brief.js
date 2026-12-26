/* OsNit brief: the situation report Vela writes from every feed on the page (rules, not a model: each line names the
   feed and the figure it comes from), what changed since your last visit, and the Sources tab with every feed's
   status, licence and the quarantine statement. Agent: OsNit Watch Officer (res_os_head) signs off the rules. */
(function (OS) {
  'use strict';
  var B = OS.brief = {};
  // Each finding: [level hi|md|lo, text, feed id, goto?]
  B.findings = function () {
    var f = [], st = OS.state, E = st.earth || {}, W = st.sw || {}, A = st.air || {}, L = st.launch || {}, N = st.neo || {}, S = st.sat || {}, SH = st.ships || {}, TR = st.trucks || {};
    var Q = E.quakes || [], day = Q.filter(function (q) { return Date.now() - q.t < 864e5; });
    var big = day.filter(function (q) { return q.mag >= 6; }), mid = day.filter(function (q) { return q.mag >= 5 && q.mag < 6; });
    big.forEach(function (q) { f.push(['hi', 'M' + q.mag.toFixed(1) + ' earthquake ' + q.place + ', ' + OS.ago(q.t) + (q.tsunami ? ', tsunami flag set' : '') + '.', 'usgs', [q.lon, q.lat, 3]]); });
    if (mid.length) f.push(['md', mid.length + ' earthquake' + (mid.length > 1 ? 's' : '') + ' of M5 to M5.9 in the last 24 h, the largest ' + mid.sort(function (a, b) { return b.mag - a.mag; })[0].place + '.', 'usgs', [mid[0].lon, mid[0].lat, 3]]);
    var ts = Q.filter(function (q) { return q.tsunami && Date.now() - q.t < 864e5; }); if (ts.length && !big.length) f.push(['hi', ts.length + ' event(s) with a USGS tsunami flag in the last 24 h. Check tsunami.gov.', 'usgs']);
    var k = W.kpNow && W.kpNow(); if (k != null) { if (k >= 5) f.push(['hi', 'Geomagnetic storm: planetary Kp ' + k.toFixed(1) + ' (G' + W.gFromKp(k) + '). Aurora may reach lower latitudes; HF radio and GNSS may be degraded.', 'swpc', [-100, 70, 1.6]]);
      else if (k >= 4) f.push(['md', 'Active geomagnetic field, Kp ' + k.toFixed(1) + '.', 'swpc']); else f.push(['lo', 'Geomagnetic field quiet, Kp ' + k.toFixed(1) + '.', 'swpc']); }
    var x = W.xray && W.xray[W.xray.length - 1], xmax = (W.xray || []).reduce(function (m, r) { return r.f > m ? r.f : m; }, 0);
    if (xmax >= 1e-4) f.push(['hi', 'X-class solar flare in the past 6 hours (peak ' + W.flareClass(xmax) + '). Expect HF radio blackouts on the day side.', 'swpc']);
    else if (xmax >= 1e-5) f.push(['md', 'M-class solar flare in the past 6 hours (peak ' + W.flareClass(xmax) + ').', 'swpc']);
    var sc = W.scales && W.scales['0']; if (sc) ['R', 'S', 'G'].forEach(function (s) { var v = +(sc[s] && sc[s].Scale); if (v >= 2) f.push(['hi', 'NOAA ' + s + v + ' conditions in effect.', 'swpc']); });
    var em = (A.list || []).filter(function (a) { return a.sq === '7700' || a.sq === '7600' || a.sq === '7500'; });
    em.forEach(function (a) { f.push(['md', 'Aircraft ' + (a.cs || a.icao) + ' squawking ' + a.sq + ' near ' + OS.ll(a.lat, a.lon) + ' in the ' + OS.utc(A.time) + ' snapshot.', 'opensky', [a.lon, a.lat, 4]]); });
    var nx = (L.up || [])[0]; if (nx) { var dt = Date.parse(nx.net) - Date.now(); f.push([dt < 864e5 ? 'md' : 'lo', 'Next orbital launch: ' + nx.name + ' (' + nx.provider + ') ' + (dt > 0 ? 'in ' + OS.dur(dt).replace('T- ', '') : 'window open now') + '.', 'll2', isNaN(nx.lat) ? null : [nx.lon, nx.lat, 2.5]]);
      var d24 = L.up.filter(function (q) { var t = Date.parse(q.net) - Date.now(); return t > 0 && t < 864e5; }).length; if (d24 > 1) f.push(['lo', d24 + ' launches scheduled in the next 24 hours.', 'll2']); }
    var close = (N.list || []).filter(function (o) { return o.ld < 1; }); close.forEach(function (o) { f.push(['md', 'Asteroid ' + o.name + ' passes inside the Moon\'s distance (' + o.ld.toFixed(2) + ' LD) on ' + OS.utc(o.t) + '.', 'neows']); });
    var ev = (E.events || []), storms = ev.filter(function (e) { return e.cat === 'severeStorms'; }), volc = ev.filter(function (e) { return e.cat === 'volcanoes'; });
    if (storms.length) f.push(['md', storms.length + ' tropical or severe storm system(s) tracked by NASA EONET: ' + storms.slice(0, 3).map(function (s) { return s.title; }).join('; ') + '.', 'eonet', [storms[0].lon, storms[0].lat, 2]]);
    if (volc.length) f.push(['lo', volc.length + ' volcano event(s) open: ' + volc.slice(0, 4).map(function (s) { return s.title.replace(/^Volcano\s*/i, ''); }).join(', ') + '.', 'eonet']);
    var ext = (E.alerts || []).filter(function (a) { return a.sev === 'Extreme'; }); if (ext.length) f.push(['hi', ext.length + ' extreme NWS warning(s) in the US: ' + ext.slice(0, 3).map(function (a) { return a.event; }).join(', ') + '.', 'nws']);
    if (S.n) f.push(['lo', OS.num(S.n) + ' active satellites tracked; ' + OS.num(S.cls.filter(function (c) { return S.CLASSES[c][0] === 'starlink'; }).length) + ' are Starlink.', 'celestrak']);
    if (SH.list && SH.list.length) f.push(['lo', OS.num(SH.list.length) + ' vessels reporting on the Finnish coastal AIS network, ' + OS.num(SH.list.filter(function (s) { return s.sog > .5; }).length) + ' under way.', 'ais', [24, 60.5, 6]]);
    if (TR.list && TR.list.length) f.push(['lo', OS.num(TR.list.length) + ' road maintenance trucks at work in Finland, ' + OS.num(TR.list.filter(function (s) { return s.gi <= 1; }).length) + ' ploughing, salting or sanding.', 'roadtrucks', [25.5, 63.5, 5]]);
    var CM = st.cams || {}; if (CM.list && CM.list.length) f.push(['lo', OS.num(CM.list.length) + ' public street and road cameras on the map from ' + OS.num(Object.keys(CM.counts || {}).filter(function (k) { return CM.counts[k]; }).length) + ' networks, most in the US and Canada; open one for its live picture or stream.', 'cctv']);
    var rank = { hi: 0, md: 1, lo: 2 }; return f.sort(function (a, b) { return rank[a[0]] - rank[b[0]]; });
  };
  B.snapshot = function () { var s = OS.state; return { t: Date.now(), sats: s.sat && s.sat.n, ships: s.ships && s.ships.list.length, trucks: s.trucks && s.trucks.list.length, quakes: s.earth && s.earth.quakes.length, events: s.earth && s.earth.events.length, launches: s.launch && s.launch.up.length }; };
  var last = OS.store.get('lastVisit', null);
  window.addEventListener('beforeunload', function () { OS.store.set('lastVisit', B.snapshot()); });

  OS.tab({ id: 'brief', label: 'Brief', order: 1, badge: function () { var n = B.findings().filter(function (x) { return x[0] === 'hi'; }).length; return n ? '!' + n : ''; },
    render: function () {
      var f = B.findings(), now = B.snapshot(), lv = { hi: 'PRIORITY', md: 'WATCH', lo: 'ROUTINE' };
      var h = '<div class="card brief"><h3>Situation brief · ' + OS.utc(Date.now()) + '</h3>' + (f.length ? f.map(function (x) {
        return '<p' + (x[3] ? ' data-goto="' + x[3].join(',') + '" style="cursor:pointer"' : '') + '><span class="lvl ' + x[0] + '">' + lv[x[0]] + '</span>' + OS.esc(x[1]) + ' <span class="src">(' + OS.esc((OS.feeds[x[2]] || {}).short || x[2]) + ')</span></p>'; }).join('')
        : '<p class="note">Feeds are loading. The brief fills in as each one reports.</p>') + '<p class="src">Written by Vela from the feeds on this page by fixed rules; each line names its feed. Not advice, not an official warning.</p></div>';
      if (last && last.t) {
        var d = function (k, label) { if (now[k] == null || last[k] == null) return ''; var x = now[k] - last[k]; return '<div class="stat"><b>' + (x > 0 ? '+' : '') + OS.num(x) + '</b><span>' + label + '</span></div>'; };
        h += '<div class="card"><h3>Since your last visit (' + OS.ago(last.t) + ')</h3><div class="big">' + d('sats', 'active satellites') + d('ships', 'vessels reporting') + d('trucks', 'road trucks at work') + d('quakes', 'M2.5+ quakes in the 7-day window') + d('events', 'open natural events') + d('launches', 'launches on the manifest') + '</div></div>';
      }
      var ok = Object.keys(OS.feeds).filter(function (k) { return OS.feeds[k].status === 'ok'; }).length;
      h += '<div class="card"><h3>Feeds</h3><p>' + ok + ' of ' + Object.keys(OS.feeds).length + ' feeds reporting. <button data-tab="sources">Open Sources</button></p></div>';
      return h;
    } });

  OS.tab({ id: 'sources', label: 'Sources', order: 20,
    render: function () {
      var rows = Object.keys(OS.feeds).map(function (k) { var f = OS.feeds[k];
        return '<tr><td><span class="pill ' + f.status + '">' + OS.esc(f.status) + '</span></td><td>' + OS.link(f.source, f.label) + '<br><span class="src">' + OS.esc(f.license || '') + (f.note ? ' · ' + OS.esc(f.note) : '') + '</span></td><td class="n">' + (f.count != null ? OS.num(f.count) : '') + '</td><td class="n">' + (f.updated ? OS.ago(f.updated) : '') + '</td></tr>'; }).join('');
      var cs = OS.state.collector;
      return '<div class="card"><h3>Every feed on this page</h3><table class="t"><tr><th></th><th>Source and licence</th><th>Rows</th><th>Age</th></tr>' + rows + '</table>' +
        '<p class="src">Live feeds are read by your browser straight from the publisher. Snapshot feeds are read by OsNit\'s collector agents in GitHub Actions at each scheduled build (about every hour) and served with the page. When a publisher does not answer in time, the last good copy is kept and marked stale.</p></div>' +
        (cs ? '<div class="card"><h3>Collector agents, last run ' + OS.ago(cs.built) + '</h3><table class="t"><tr><th>Agent</th><th>Result</th><th>Rows</th></tr>' + (cs.agents || []).map(function (a) { return '<tr><td>' + OS.esc(a.agent) + '</td><td>' + OS.esc(a.ok ? 'ok' : (a.status === 'stale' ? 'stale, last good copy kept' : (a.status || 'failed')) + (a.error ? ': ' + a.error : '')) + '</td><td class="n">' + OS.num(a.rows) + '</td></tr>'; }).join('') + '</table></div>' : '') +
        '<div class="card"><h3>Quarantine</h3><p>OsNit is a <b>quarantined</b> Jarvis project. It reads public, openly licensed data only. This page holds no keys and no personal data, keeps nothing about you except your view settings in this browser, and nothing here reaches or writes to any other Jarvis system. Other systems may read its public API (see the API tab); nothing can write to it. Its agents in Jarvis work only inside the OsNit team until Logan releases the quarantine in writing.</p></div>' +
        '<div class="card"><h3>Use</h3><p class="note">For information and research. Positions can be late, wrong or spoofed (AIS and ADS-B are self-reported). Not for navigation, safety-of-life or emergency decisions: use the official services (tsunami.gov, your national weather service, NOTAMs and notices to mariners).</p>' +
        '<p class="src">Map: Natural Earth via world-atlas. Orbits: satellite.js (MIT). Globe: d3-geo (ISC).</p></div>';
    } });
  OS.on('boot', function () { OS.local('status.json').then(function (d) { OS.state.collector = d; OS.refreshTab(); }).catch(function () {}); });
})(window.OS);
