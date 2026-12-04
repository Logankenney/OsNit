/* OsNit open-source news pulse: what the world's media are reporting on the subjects OsNit watches, from the GDELT
   Project's DOC API, read by the collector agent at each build (GDELT does not let browsers read it directly).
   Headlines link out; nothing is copied beyond the title. Agent: OsNit News Pulse Analyst (res_os_news). */
(function (OS) {
  'use strict';
  var N = OS.state.news = { data: null };
  OS.feed('gdelt', { label: 'GDELT news pulse', short: 'News', source: 'https://www.gdeltproject.org/', license: 'GDELT Project, open with credit; headlines link to the publishers' });
  function load() {
    OS.feedStatus('gdelt', 'load');
    OS.local('news.json').then(function (d) {
      N.data = d; if (d.status !== 'ok') { OS.feedStatus('gdelt', 'off', { note: d.note || d.status }); return; }
      var n = d.topics.reduce(function (s, t) { return s + t.items.length; }, 0);
      OS.feedStatus('gdelt', 'ok', { count: n, updated: Date.parse(d.built), from: 'snapshot' });
      OS.ticker('news', d.topics.map(function (t) { var x = t.items[0]; return x ? { k: t.label.toUpperCase(), text: x.title + ' · ' + x.domain, color: 'var(--accent2)', w: 30 } : null; }).filter(Boolean));
      OS.refreshTab();
    }).catch(function () { N.data = { status: 'unavailable' }; OS.feedStatus('gdelt', 'off', { note: 'no snapshot yet' }); OS.refreshTab(); });
  }
  OS.tab({ id: 'news', label: 'News pulse', order: 10, badge: function () { return N.data && N.data.status === 'ok' ? String(N.data.topics.length) : ''; },
    render: function () {
      var d = N.data; if (!d || d.status !== 'ok') return '<div class="card"><h3>News pulse</h3><p class="note">The news snapshot appears after the collector\'s first scheduled run.</p><p class="src">Source: the GDELT Project DOC 2.0 API.</p></div>';
      var cc = {}; d.topics.forEach(function (t) { t.items.forEach(function (x) { if (x.country) cc[x.country] = (cc[x.country] || 0) + 1; }); });
      return '<div class="card"><h3>Where the coverage comes from</h3>' + OS.bars(Object.keys(cc).map(function (k) { return [k, cc[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 10)) + '<p class="src">GDELT, last ' + OS.esc(d.window || '24 hours') + ', snapshot ' + OS.ago(d.built) + '.</p></div>' +
        d.topics.map(function (t) { return '<div class="card"><h3>' + OS.esc(t.label) + '</h3><ul class="list">' + t.items.slice(0, 8).map(function (x) {
          return '<li><span class="m">' + OS.esc(String(x.seen || '').slice(9, 13).replace(/(\d\d)(\d\d)/, '$1:$2')) + '</span><span>' + OS.link(x.url, x.title) + '<small>' + OS.esc(x.domain) + (x.country ? ' · ' + OS.esc(x.country) : '') + (x.lang && x.lang !== 'English' ? ' · ' + OS.esc(x.lang) : '') + '</small></span><span></span></li>'; }).join('') + '</ul></div>'; }).join('') +
        '<p class="src">Headlines link to the publishers. OsNit shows titles only.</p>';
    } });
  OS.on('boot', load);
})(window.OS);
