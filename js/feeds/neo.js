/* OsNit near-Earth objects: asteroid close approaches for the coming week from NASA's NeoWs (JPL data). The collector
   takes the snapshot with its own key; a browser without a snapshot uses NASA's shared DEMO_KEY.
   Agent: OsNit Space Weather Analyst (res_os_spacewx) keeps it with the Sun. */
(function (OS) {
  'use strict';
  var N = OS.state.neo = { list: [] };
  OS.feed('neows', { label: 'NASA NeoWs close approaches', short: 'NEO', source: 'https://api.nasa.gov/', license: 'NASA / JPL, public domain' });
  N.norm = function (d) {   // the same shape as collector/agents/neo.py
    var out = []; Object.keys(d.near_earth_objects || {}).forEach(function (day) {
      d.near_earth_objects[day].forEach(function (o) { var ca = (o.close_approach_data || [])[0]; if (!ca) return; var dia = o.estimated_diameter && o.estimated_diameter.meters;
        out.push({ name: o.name, id: o.id, t: ca.epoch_date_close_approach, ld: +ca.miss_distance.lunar, km: +ca.miss_distance.kilometers, v: +ca.relative_velocity.kilometers_per_second,
          dmin: dia ? dia.estimated_diameter_min : null, dmax: dia ? dia.estimated_diameter_max : null, haz: !!o.is_potentially_hazardous_asteroid, url: o.nasa_jpl_url }); }); });
    return out.sort(function (a, b) { return a.ld - b.ld; });
  };
  function load() {
    OS.feedStatus('neows', 'load');
    var d0 = new Date(), d1 = new Date(Date.now() + 6 * 864e5), f = function (d) { return d.toISOString().slice(0, 10); };
    OS.localOrLive('neo.json', 'https://api.nasa.gov/neo/rest/v1/feed?start_date=' + f(d0) + '&end_date=' + f(d1) + '&api_key=DEMO_KEY').then(function (r) {
      N.list = r.data.objects || N.norm(r.data);
      OS.feedStatus('neows', 'ok', { count: N.list.length, updated: Date.now(), from: r.from });
      var close = N.list.filter(function (o) { return o.ld < 1; });
      OS.ticker('neo', close.map(function (o) { return { k: 'NEO', text: o.name + ' passes at ' + o.ld.toFixed(2) + ' lunar distances · ' + OS.utc(o.t), color: '#e0c3ff', w: 55 }; }));
      OS.refreshTab(); OS.emit('neo');
    }).catch(function (e) { OS.feedStatus('neows', 'err', { note: e.message }); });
  }
  OS.tab({ id: 'neo', label: 'Asteroids', order: 8, badge: function () { return N.list.length ? String(N.list.length) : ''; },
    render: function () {
      if (!N.list.length) return '<p class="note">Loading close approaches…</p>';
      var haz = N.list.filter(function (o) { return o.haz; }).length, c = N.list[0];
      return '<div class="card"><h3>Close approaches, next 7 days</h3><div class="big"><div class="stat"><b>' + N.list.length + '</b><span>asteroids passing</span></div><div class="stat ' + (c.ld < 1 ? 'warm' : 'cool') + '"><b>' + c.ld.toFixed(2) + '</b><span>closest, lunar distances</span></div>' +
        '<div class="stat"><b>' + haz + '</b><span>flagged potentially hazardous (a size and orbit class, not a threat)</span></div></div></div>' +
        '<div class="card"><table class="t"><tr><th>Object</th><th>Closest (UTC)</th><th>Miss LD</th><th>Size m</th><th>km/s</th></tr>' + N.list.slice(0, 25).map(function (o) {
          return '<tr><td>' + OS.link(o.url, o.name) + (o.haz ? ' <span class="lvl md">PHA</span>' : '') + '</td><td>' + OS.utc(o.t).slice(5) + '</td><td class="n">' + o.ld.toFixed(2) + '</td><td class="n">' + (o.dmin ? OS.num(o.dmin) + '–' + OS.num(o.dmax) : '–') + '</td><td class="n">' + o.v.toFixed(1) + '</td></tr>'; }).join('') +
        '</table><p class="src">NASA NeoWs (JPL CNEOS data). One lunar distance (LD) is about 384,400 km.</p></div>';
    } });
  OS.on('boot', load);
})(window.OS);
