/* OsNit patents: newly granted US patents in the technologies OsNit watches (satellites and space, remote sensing,
   maritime and AIS, radar and RF sensing, drones, navigation, AI for imagery), from the USPTO Open Data Portal (PatentsView's
   successor), read by the collector agent with a key held as a GitHub Actions secret (never in this page). Agent: OsNit Patent Analyst
   (res_os_patents), working with the IP department. */
(function (OS) {
  'use strict';
  var P = OS.state.pat = { data: null };
  OS.feed('patents', { label: 'USPTO Open Data Portal (granted patents)', short: 'Patents', source: 'https://data.uspto.gov/apis/getting-started', license: 'USPTO public data' });
  var TOPICS = [['space', 'Satellites and spacecraft', 'satellite constellation OR spacecraft'], ['eo', 'Remote sensing and Earth observation', 'synthetic aperture radar OR hyperspectral imaging satellite'],
    ['sea', 'Maritime and AIS', 'automatic identification system vessel'], ['rf', 'Radar and RF sensing', 'radar signal processing'], ['uav', 'Drones and counter-drone', 'unmanned aerial vehicle detection'],
    ['nav', 'Navigation and timing (GNSS)', 'GNSS spoofing OR satellite navigation receiver'], ['ai', 'AI for imagery and geospatial', 'machine learning satellite imagery']];
  function load() {
    OS.feedStatus('patents', 'load');
    OS.local('patents.json').then(function (d) {
      P.data = d;
      if (d.status !== 'ok') { OS.feedStatus('patents', 'off', { note: d.note || d.status }); return; }
      var n = (d.topics || []).reduce(function (s, t) { return s + (t.items || []).length; }, 0);
      OS.feedStatus('patents', 'ok', { count: n, updated: Date.parse(d.built), from: 'snapshot' });
      OS.ticker('pat', (d.topics || []).map(function (t) { var x = (t.items || [])[0]; return x ? { k: 'PATENT', text: t.label + ': ' + x.title + (x.assignees && x.assignees[0] ? ' (' + x.assignees[0] + ')' : ''), color: '#c6a6ff', w: 20 } : null; }).filter(Boolean));
      OS.refreshTab();
    }).catch(function () { P.data = { status: 'unavailable' }; OS.feedStatus('patents', 'off', { note: 'no snapshot yet' }); OS.refreshTab(); });
  }
  function searchLinks(q) { return OS.link('https://patents.google.com/?q=' + encodeURIComponent('(' + q + ')') + '&sort=new', 'Google Patents') + ' · ' + OS.link('https://worldwide.espacenet.com/patent/search?q=' + encodeURIComponent(q), 'Espacenet'); }
  OS.tab({ id: 'pat', label: 'Patents', order: 9, badge: function () { return P.data && P.data.status === 'ok' ? String(P.data.topics.length) : ''; },
    render: function () {
      var d = P.data;
      if (!d || d.status !== 'ok') {
        return '<div class="card"><h3>Patent watch</h3><p class="note warn">' + (d && d.status === 'needs_key' ? 'The collector needs a free USPTO Open Data Portal API key to read new grants. (The USPTO paused the older PatentsView API in March 2026.)' : 'No patent snapshot yet.') + '</p>' +
          '<p>To turn it on: get a free key at ' + OS.link('https://data.uspto.gov/apis/getting-started', 'the USPTO Open Data Portal') + ' (a USPTO.gov account with ID verification), then add it to the OsNit repository as the Actions secret <code>USPTO_ODP_API_KEY</code> (Settings, Secrets and variables, Actions). The next scheduled build fills this panel. The key never reaches this page.</p></div>' +
          '<div class="card"><h3>Search the watched technologies now</h3><ul class="list">' + TOPICS.map(function (t) { return '<li><span class="m">◇</span><span>' + OS.esc(t[1]) + '<small>' + searchLinks(t[2]) + '</small></span><span></span></li>'; }).join('') + '</ul></div>';
      }
      var asg = {}; d.topics.forEach(function (t) { (t.items || []).forEach(function (x) { (x.assignees || []).forEach(function (a) { asg[a] = (asg[a] || 0) + 1; }); }); });
      return '<div class="card"><h3>New US patent grants in the watched technologies</h3><p class="note">Granted ' + OS.esc(d.window || 'recently') + ' · snapshot ' + OS.ago(d.built) + '</p>' +
        OS.bars(d.topics.map(function (t) { return [t.label, t.total || (t.items || []).length]; })) + '</div>' +
        '<div class="card"><h3>Most active assignees</h3>' + OS.bars(Object.keys(asg).map(function (k) { return [k, asg[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 12)) + '</div>' +
        d.topics.map(function (t) {
          return '<div class="card"><h3>' + OS.esc(t.label) + '</h3><ul class="list">' + (t.items || []).slice(0, 8).map(function (x) {
            return '<li><span class="m">' + OS.esc(String(x.date || '').slice(5)) + '</span><span>' + OS.link('https://patents.google.com/patent/US' + encodeURIComponent(x.number), x.title) + '<small>' + OS.esc((x.assignees || []).join(', ') || 'no assignee listed') + ' · US ' + OS.esc(x.number) + '</small></span><span></span></li>'; }).join('') +
            '</ul><p class="src">' + searchLinks(t.query || t.label) + '</p></div>';
        }).join('') + '<p class="src">' + OS.esc(d.source || 'USPTO') + '. Titles as granted.</p>';
    } });
  OS.on('boot', load);
})(window.OS);
