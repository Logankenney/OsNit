/* OsNit alerts and integration API: the Alerts tab reads the same normalized event list other systems read
   (data/api/v1/events.json, built by collector/api.py), and the API tab shows the contract: every endpoint, every
   feed with its status, age and licence, and how to read it. Read-only: nothing here accepts input from outside.
   Agents: OsNit Watch Officer (res_os_head) for the levels, OsNit Web Engineer (res_os_web) for the contract. */
(function (OS) {
  'use strict';
  var A = OS.state.api = { index: null, events: null, brief: null, kind: OS.store.get('alertKind', '') };
  var LV = { hi: 'PRIORITY', md: 'WATCH', lo: 'ROUTINE' };
  var KIND = { earthquake: 'Earthquakes', geomagnetic: 'Geomagnetic', solar_wind: 'Solar wind', aircraft_emergency: 'Aircraft', launch: 'Launches',
    near_earth_object: 'Asteroids', orbit: 'Orbit', patent: 'Patents', news: 'News', collector: 'Feed health' };
  OS.feed('api', { label: 'OsNit integration API v1', short: 'API', source: 'https://logankenney.github.io/OsNit/data/api/v1/index.json', license: 'Built by OsNit from the feeds below; each event names its publisher' });

  function load() {
    OS.feedStatus('api', 'load');
    Promise.all([OS.local('api/v1/index.json'), OS.local('api/v1/events.json'), OS.local('api/v1/brief.json')]).then(function (r) {
      A.index = r[0]; A.events = r[1]; A.brief = r[2];
      var stale = (A.index.feeds || []).filter(function (f) { return f.stale; }).length;
      OS.feedStatus('api', stale ? 'stale' : 'ok', { count: A.events.count, updated: Date.parse(A.index.built), from: 'snapshot', note: stale ? stale + ' feed(s) served from the last good copy' : '' });
      OS.ticker('alerts', (A.events.events || []).filter(function (e) { return e.level !== 'lo'; }).slice(0, 12).map(function (e) {
        return { k: LV[e.level], text: e.title, color: e.level === 'hi' ? 'var(--bad)' : 'var(--warn)', w: e.level === 'hi' ? 90 : 60 }; }));
      OS.refreshTab();
    }).catch(function (e) { OS.feedStatus('api', 'off', { note: 'built at the next collector run' }); });
  }
  A.stale = function () { return ((A.index && A.index.feeds) || []).filter(function (f) { return f.stale || (f.status !== 'ok' && f.status !== 'needs_key'); }); };

  OS.tab({ id: 'alerts', label: 'Alerts', order: 2,
    badge: function () { var n = A.events ? A.events.events.filter(function (e) { return e.level === 'hi'; }).length : 0; return n ? '!' + n : ''; },
    render: function () {
      if (!A.events) return '<div class="card"><h3>Alerts</h3><p class="note">The alert list is built at each collector run and appears after the next one.</p></div>';
      var all = A.events.events, kinds = {}; all.forEach(function (e) { kinds[e.kind] = (kinds[e.kind] || 0) + 1; });
      var shown = A.kind ? all.filter(function (e) { return e.kind === A.kind; }) : all;
      var chips = '<p class="chips"><button class="mini' + (A.kind ? '' : ' on') + '" data-kind="">All ' + all.length + '</button>' + Object.keys(kinds).map(function (k) {
        return '<button class="mini' + (A.kind === k ? ' on' : '') + '" data-kind="' + OS.esc(k) + '">' + OS.esc(KIND[k] || k) + ' ' + kinds[k] + '</button>'; }).join('') + '</p>';
      var b = A.brief, st = A.stale();
      return '<div class="card brief"><h3>Alerts · built ' + OS.ago(A.events.built) + '</h3>' + (b ? '<p>' + OS.esc(b.headline) + '</p>' : '') +
        (st.length ? '<p class="note warn">' + st.map(function (f) { return OS.esc(f.id) + ' (' + OS.esc(f.status) + ')'; }).join(', ') + ': shown from the last good copy or missing this run.</p>' : '') + chips +
        (shown.length ? shown.map(function (e) {
          var go = e.lat != null && e.lon != null ? ' data-goto="' + (+e.lon) + ',' + (+e.lat) + ',3" style="cursor:pointer"' : '';
          return '<p' + go + '><span class="lvl ' + OS.esc(e.level) + '">' + LV[e.level] + '</span>' + (e.url ? OS.link(e.url, e.title) : OS.esc(e.title)) +
            ' <span class="src">' + OS.esc(OS.ago(e.time)) + ' · ' + OS.esc(e.source) + (e.detail ? ' · ' + OS.esc(e.detail) : '') + '</span></p>'; }).join('') : '<p class="note">Nothing of this kind right now.</p>') +
        '<p class="src">The same list other systems read at data/api/v1/events.json. Levels follow fixed rules (see the API tab). Not advice, not an official warning.</p></div>';
    },
    after: function (body) { body.querySelectorAll('[data-kind]').forEach(function (el) { el.onclick = function () { A.kind = el.getAttribute('data-kind'); OS.store.set('alertKind', A.kind); OS.refreshTab(true); }; }); } });

  OS.tab({ id: 'api', label: 'API', order: 21,
    render: function () {
      var ix = A.index, base = 'https://logankenney.github.io/OsNit/';
      var ep = [['index.json', 'What exists: every feed, its status, age, rows, publisher and licence'], ['events.json', 'One normalized list of events, priority first'], ['brief.json', 'Counts and the lines to read first']];
      var h = '<div class="card"><h3>Integration API, version ' + OS.esc(ix ? ix.version : '1') + '</h3><p>Static JSON, rebuilt at every collector run and open to any origin. No key, no account, read-only.</p><ul class="list">' +
        ep.map(function (e) { return '<li><span>' + OS.link(base + 'data/api/v1/' + e[0], 'data/api/v1/' + e[0]) + '<small>' + OS.esc(e[1]) + '</small></span></li>'; }).join('') + '</ul>' +
        '<pre class="code">curl -s ' + base + 'data/api/v1/events.json\n\n# Python, standard library only\nimport json, urllib.request\nev = json.load(urllib.request.urlopen("' + base + 'data/api/v1/events.json"))\nfor e in ev["events"]:\n    if e["level"] == "hi": print(e["time"], e["kind"], e["title"])</pre>' +
        '<p class="src">Contract: inside version 1 fields are only added. A change that removes or renames one becomes version 2 in its own folder, and version 1 stays served. Full reference: ' + OS.link('https://github.com/Logankenney/OsNit/blob/main/docs/API.md', 'docs/API.md') + '.</p></div>';
      h += '<div class="card"><h3>An event</h3>' + OS.kv([['id', 'stable for the same thing across runs'], ['kind', ix ? ix.kinds.join(', ') : ''], ['level', 'hi (priority), md (watch), lo (routine)'], ['time', 'ISO 8601 UTC: when it happened or will'],
        ['title, detail', 'plain text'], ['lat, lon', 'numbers, or null when the event has no place'], ['source, feed', 'the publisher, and the OsNit feed it came through'], ['url', 'https link to the publisher, or empty']]) + '</div>';
      if (ix) h += '<div class="card"><h3>Feeds, built ' + OS.ago(ix.built) + '</h3><table class="t"><tr><th></th><th>Feed and licence</th><th>Rows</th><th>Age</th></tr>' + ix.feeds.map(function (f) {
        var s = f.stale ? 'stale' : f.status === 'ok' ? 'ok' : f.status === 'needs_key' ? 'off' : 'err';
        return '<tr><td><span class="pill ' + s + '">' + OS.esc(f.stale ? 'stale' : f.status) + '</span></td><td>' + OS.link(f.url, f.title) + '<br><span class="src">' + OS.esc(f.publisher) + ' · ' + OS.esc(f.licence) + '</span></td><td class="n">' + OS.num(f.rows) + '</td><td class="n">' + (f.built ? OS.ago(f.built) : '') + '</td></tr>'; }).join('') + '</table>' +
        '<p class="src">A feed marked stale is the last good copy: its publisher did not answer in time at this run.</p></div>';
      h += '<div class="card"><h3>Jarvis</h3><p>Inside Jarvis the reader for this API is <code>tools/osnit_feed.py</code>. OsNit stays quarantined: the reader only previews until Logan releases the quarantine in writing, and nothing of Jarvis is ever published here.</p></div>';
      return h;
    } });
  OS.on('boot', load);
})(window.OS);
