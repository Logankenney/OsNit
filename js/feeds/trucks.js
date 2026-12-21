/* OsNit trucks: live GPS positions of the road maintenance trucks working Finland's state roads and city streets
   (snowploughs, salting and sanding trucks, graders, sweepers, road inspection vans), from Fintraffic's open Digitraffic
   road maintenance tracking (CC BY 4.0). Read live each minute; the collector's snapshot (data/trucks.json, agent
   trucks) is the fallback. Each truck shows the work it is doing and the trail of its last reported route.
   Commercial freight trucks have no open position feed (fleet telematics are private), so this is the open fleet. */
(function (OS) {
  'use strict';
  var LIVE = 'https://tie.digitraffic.fi/api/maintenance/v1/tracking/routes/latest?domain=all';
  var T = OS.state.trucks = { list: [], fi: [], us: [], updated: 0, from: '', usFrom: '', usUpdated: 0 };
  // Iowa DOT snowplough AVL (public ArcGIS feature service, CC BY 4.0): positions every two minutes, trucks above 3 mph.
  var IOWA = 'https://services.arcgis.com/8lRhdTsQyJpO52F1/arcgis/rest/services/AVL_Direct_View/FeatureServer/0/query?where=1%3D1&outFields=' +
    'LABEL,HEADING,VELOCITY,LOGDT,ACTIVE_MATERIAL,ROUTE_NAME,GARAGE_NAME,FRONTPLOWSTATE,RIGHTWINGPLOWSTATE,LEFTWINGPLOWSTATE,UNDERBELLYPLOWSTATE,SOLIDRATE,LIQUIDRATE,AIRTEMP,ROADTEMP' +
    '&outSR=4326&f=geojson&resultRecordCount=2000';
  // work groups: id, label, colour
  var GROUPS = [['plough', 'Ploughing and snow', '#e8f1ff'], ['grit', 'Salting and sanding', '#ffcf5a'], ['surface', 'Surface, gravel and paving', '#c98bff'],
    ['inspect', 'Inspection and checking', '#5ad1ff'], ['clean', 'Cleaning and roadside', '#7dff9a'], ['other', 'Other work', '#ff8c5a']];
  var GI = {}; GROUPS.forEach(function (g, i) { GI[g[0]] = i; });
  var TASKS = {
    PLOUGHING_AND_SLUSH_REMOVAL: ['Ploughing and slush removal', 'plough'], LOWERING_OF_SNOWBANKS: ['Lowering of snowbanks', 'plough'], TRANSFER_OF_SNOW: ['Transfer of snow', 'plough'],
    REMOVAL_OF_BULGE_ICE: ['Removal of bulge ice', 'plough'], SNOW_PLOUGHING_STICKS_AND_SNOW_FENCES: ['Snow-ploughing sticks and snow fences', 'plough'], PREVENTING_MELTING_WATER_PROBLEMS: ['Preventing melt-water problems', 'plough'],
    SALTING: ['Salting', 'grit'], LINE_SANDING: ['Line sanding', 'grit'], SPOT_SANDING: ['Spot sanding', 'grit'],
    LEVELLING_GRAVEL_ROAD_SURFACE: ['Levelling gravel road surface', 'surface'], RESHAPING_GRAVEL_ROAD_SURFACE: ['Reshaping gravel road surface', 'surface'], LEVELLING_OF_ROAD_SURFACE: ['Levelling of road surface', 'surface'],
    LEVELLING_OF_ROAD_SHOULDERS: ['Levelling of road shoulders', 'surface'], FILLING_OF_GRAVEL_ROAD_SHOULDERS: ['Filling gravel road shoulders', 'surface'], FILLING_OF_ROAD_SHOULDERS: ['Filling paved road shoulders', 'surface'],
    SPREADING_OF_CRUSH: ['Spreading of crush', 'surface'], DUST_BINDING_OF_GRAVEL_ROAD_SURFACE: ['Dust binding of gravel roads', 'surface'], PAVING: ['Paving', 'surface'], PATCHING: ['Patching', 'surface'],
    CRACK_FILLING: ['Crack filling', 'surface'], HEATING: ['Heating', 'surface'], COMPACTION_BY_ROLLING: ['Compaction by rolling', 'surface'], MIXING_OR_STABILIZATION: ['Mixing or stabilisation', 'surface'],
    ROAD_MARKINGS: ['Road markings', 'surface'], ENSURING_TRAFFIC_IN_RASPUTITSA: ['Keeping traffic moving on frost-damaged road', 'surface'],
    ROAD_INSPECTIONS: ['Road inspections', 'inspect'], ROAD_STATE_CHECKING: ['Road condition checking', 'inspect'], CLIENTS_QUALITY_CONTROL: ['Client quality control', 'inspect'],
    BRUSHING: ['Brushing', 'clean'], BRUSH_CLEARING: ['Brush clearing', 'clean'], MECHANICAL_CUT: ['Mechanical mowing', 'clean'], DITCHING: ['Ditching', 'clean'],
    CLEANSING_OF_BRIDGES: ['Cleaning bridges', 'clean'], CLEANSING_OF_REST_AREAS: ['Cleaning rest areas', 'clean'], CLEANSING_OF_TRAFFIC_SIGNS: ['Cleaning traffic signs', 'clean'],
    MAINTENANCE_OF_GUIDE_SIGNS_AND_REFLECTOR_POSTS: ['Signs and reflector posts', 'clean'], SAFETY_EQUIPMENT: ['Safety equipment', 'other'], SERVICE_ROUND: ['Service round', 'other'],
    OTHER_OPERATIONS_OF_LIGHTING_CONTRACTS: ['Street lighting work', 'other'], OTHER: ['Other', 'other']
  };
  // the group a truck is drawn in: the first of its tasks in this order of priority
  var PRI = ['plough', 'grit', 'surface', 'clean', 'inspect', 'other'];
  function taskName(t) { return (TASKS[t] || [String(t).toLowerCase().replace(/_/g, ' ')])[0]; }
  function groupOf(tasks) { var gs = tasks.map(function (t) { return (TASKS[t] || [0, 'other'])[1]; }); for (var i = 0; i < PRI.length; i++) if (gs.indexOf(PRI[i]) >= 0) return GI[PRI[i]]; return GI.other; }
  function domainName(d) {
    if (!d || d === 'state-roads') return 'State roads (Fintraffic / Väylävirasto)';
    if (d === 'iowa-dot') return 'Iowa DOT state highways (USA)';
    var m = /^[a-z]+-(.+)$/.exec(d); var city = m ? m[1] : d; return 'City of ' + city.charAt(0).toUpperCase() + city.slice(1).replace(/-/g, ' ');
  }
  T.GROUPS = GROUPS; T.taskName = taskName;
  OS.feed('iowaplows', { label: 'Iowa DOT snowplough AVL (USA)', short: 'Plows IA', source: 'https://iowadot.gov/', license: 'Iowa DOT, CC BY 4.0' });
  OS.feed('roadtrucks', { label: 'Road maintenance trucks (Fintraffic Digitraffic)', short: 'Trucks', source: 'https://www.digitraffic.fi/en/road-traffic/', license: 'Fintraffic / digitraffic.fi, CC BY 4.0' });

  function ms(t) { return typeof t === 'number' ? (t > 1e11 ? t : t * 1000) : (Date.parse(t) || null); }
  function pts(g) {
    if (!g) return []; var c = g.coordinates || [];
    if (g.type === 'Point') c = [c]; else if (g.type === 'MultiLineString') c = [].concat.apply([], c);
    return c.filter(function (p) { return p && p.length >= 2 && p[0] != null && Math.abs(p[1]) <= 90; }).map(function (p) { return [p[0], p[1]]; });
  }
  function fromLive(fc) {
    return (fc.features || []).map(function (f) {
      var p = f.properties || {}, c = pts(f.geometry); if (!c.length) return null;
      var last = c[c.length - 1], tasks = (p.tasks && p.tasks.length) ? p.tasks.slice().sort() : ['OTHER'];
      return [p.id, last[0], last[1], p.direction == null ? null : Math.round(p.direction), ms(p.time), tasks, p.domain || 'state-roads', c.length > 1 ? c : []];
    }).filter(Boolean);
  }
  function rowsTo(rows, src, from) {
    return rows.map(function (r) { return { id: r[0], lon: r[1], lat: r[2], dir: r[3], t: r[4], tasks: r[5] || ['OTHER'], dom: r[6], trail: r[7] || [], x: r[8] || null, src: src, from: from, gi: groupOf(r[5] || ['OTHER']) }; });
  }
  function combine() {
    var now = Date.now();
    T.list = T.fi.concat(T.us).sort(function (a, b) { return (b.t || 0) - (a.t || 0); });
    var fresh = T.list.filter(function (x) { return x.t && now - x.t < 15 * 60000; }).length;
    OS.layerCount('trucks', T.list.length, 'Finland ' + OS.num(T.fi.length) + ' · Iowa ' + OS.num(T.us.length) + ' · ' + OS.num(fresh) + ' reported in 15 min');
    OS.emit('trucks'); OS.emit('redraw'); OS.refreshTab();
  }
  function use(rows, from, built) {
    T.fi = rowsTo(rows, 'fi', from); T.updated = built || Date.now(); T.from = from;
    OS.feedStatus('roadtrucks', 'ok', { count: T.fi.length, updated: T.updated, from: from, note: from === 'live' ? 'live, refreshed each minute' : 'collector snapshot ' + OS.ago(T.updated) });
    combine();
  }
  // ArcGIS GeoJSON features -> the trucks.json row shape (the collector's agent trucks_us makes the same rows)
  function fromIowa(fc) {
    return (fc.features || []).map(function (f) {
      var p = f.properties || {}, c = (f.geometry || {}).coordinates; if (!c || c[0] == null || Math.abs(c[1]) > 90) return null;
      var t = [];
      if (['FRONTPLOWSTATE', 'RIGHTWINGPLOWSTATE', 'LEFTWINGPLOWSTATE', 'UNDERBELLYPLOWSTATE'].some(function (k) { return (p[k] || 0) > 0; })) t.push('PLOUGHING_AND_SLUSH_REMOVAL');
      if ((p.SOLIDRATE || 0) > 0 || (p.LIQUIDRATE || 0) > 0) t.push('SALTING');
      return [p.LABEL || '', c[0], c[1], p.HEADING == null ? null : Math.round(p.HEADING), p.LOGDT, t.length ? t.sort() : ['OTHER'], 'iowa-dot', [],
        { route: p.ROUTE_NAME || '', garage: p.GARAGE_NAME || '', material: p.ACTIVE_MATERIAL || '', speed_mph: p.VELOCITY, air_f: p.AIRTEMP, road_f: p.ROADTEMP }];
    }).filter(Boolean);
  }
  function loadIowa() {
    return OS.fetch(IOWA, { timeout: 30000, cache: 'no-store' }).then(function (fc) { if (fc && fc.error) throw new Error(fc.error.message || 'ArcGIS error'); return [fromIowa(fc), 'live', Date.now()]; })
      .catch(function () { return OS.local('trucks-us.json', { timeout: 30000 }).then(function (d) { if (!d || !d.trucks) throw new Error('no Iowa snapshot'); return [d.trucks, 'snapshot', Date.parse(d.built)]; }); })
      .then(function (r) { T.us = rowsTo(r[0], 'us', r[1]); T.usFrom = r[1]; T.usUpdated = r[2];
        OS.feedStatus('iowaplows', 'ok', { count: T.us.length, updated: r[2], from: r[1], note: r[1] === 'live' ? 'live, refreshed every two minutes' : 'collector snapshot ' + OS.ago(r[2]) }); combine(); })
      .catch(function (e) { OS.feedStatus('iowaplows', T.us.length ? 'stale' : 'err', { note: e.message }); });
  }
  function load() {
    if (!T.list.length) OS.feedStatus('roadtrucks', 'load');
    return OS.fetch(LIVE, { timeout: 30000, cache: 'no-store' }).then(function (fc) { use(fromLive(fc), 'live'); })
      .catch(function (e) {
        return OS.local('trucks.json', { timeout: 30000 }).then(function (d) {
          if (!d || !d.trucks) throw new Error((d && d.note) || 'snapshot unavailable');
          use(d.trucks, 'snapshot', Date.parse(d.built));
        }).catch(function (e2) { OS.feedStatus('roadtrucks', T.fi.length ? 'stale' : 'err', { note: e.message + '; ' + e2.message }); });
      });
  }

  // Built on OS.pointLayer (clickable marks, hover names, the ringed selection), drawn just above the ships (z 32) and below
  // aircraft (z 34). Zoomed in, each truck's last route is drawn under it; at whole-globe zoom the cluster is labelled.
  var lay = OS.pointLayer({ id: 'trucks', label: 'Trucks (road maintenance)', kind: 'Truck', color: '#ffcf5a', order: 2.5, z: 33,
    list: function () { return T.list; }, lon: function (s) { return s.lon; }, lat: function (s) { return s.lat; }, heading: function (s) { return s.dir; },
    colorOf: function (s) { return GROUPS[s.gi][2]; }, title: function (s) { return (s.src === 'us' ? 'Iowa DOT truck ' : 'Maintenance truck ') + s.id; },
    sub: function (s) { return s.tasks.map(taskName).join(', ') + (s.t ? ' · ' + OS.ago(s.t) : ''); }, show: function (s) { T.show(s); } });
  var marks = lay.draw;
  lay.draw = function (g, V) {
    var L = T.list, n = L.length;
    if (V.zoom > 3) {   // trails first, under the marks
      g.lineWidth = 1.4; g.globalAlpha = .55;
      for (var j = 0; j < n; j++) {
        var tr = L[j].trail; if (tr.length < 2) continue; g.strokeStyle = GROUPS[L[j].gi][2]; g.beginPath(); var on = false;
        for (var k = 0; k < tr.length; k++) { var pp = V.p3(tr[k][0], tr[k][1], 0); if (!pp[2] || pp[3] <= 0) { on = false; continue; } if (on) g.lineTo(pp[0], pp[1]); else { g.moveTo(pp[0], pp[1]); on = true; } }
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    marks(g, V);
    if (n && V.zoom < 2.5) {
      [[26, 64, 'Road Finland · ' + OS.num(T.fi.length) + ' trucks', T.fi.length], [-93.5, 42, 'Iowa plows · ' + OS.num(T.us.length), T.us.length]].forEach(function (k) {
        if (!k[3]) return; var c = V.p3(k[0], k[1], 0); if (!c[2] || c[3] <= 0) return;
        g.font = '600 11px ui-monospace,monospace'; g.fillStyle = '#ffcf5a'; g.strokeStyle = 'rgba(5,6,20,.9)'; g.lineWidth = 3;
        g.strokeText(k[2], c[0] + 16, c[1] + 18); g.fillText(k[2], c[0] + 16, c[1] + 18); });
    }
  };

  var COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  T.show = function (s) {
    if (!s) return;
    var km = 0; for (var i = 1; i < s.trail.length; i++) km += OS.gc(s.trail[i - 1][1], s.trail[i - 1][0], s.trail[i][1], s.trail[i][0]);
    if (s.src === 'us') return showIowa(s);
    OS.inspect(OS.details({ kind: 'Truck · ' + GROUPS[s.gi][1], color: GROUPS[s.gi][2], title: 'Maintenance truck ' + s.id,
      sub: s.tasks.map(taskName).join(', '),
      rows: [['Network', domainName(s.dom)], ['Position', OS.ll(s.lat, s.lon)],
        ['Heading', s.dir != null ? OS.num(s.dir) + '° ' + COMPASS[Math.round(((s.dir % 360) + 360) % 360 / 45) % 8] : ''], ['Last route', km ? OS.num(km, 1) + ' km' : ''],
        ['Last report', s.t ? OS.utc(s.t) + ' (' + OS.ago(s.t) + ')' : ''], ['Feed', T.from === 'live' ? 'live, Fintraffic Digitraffic' : 'collector snapshot']],
      goto: [s.lon, s.lat, 9],
      links: [['https://liikennetilanne.fintraffic.fi/', 'Fintraffic traffic situation'], ['https://www.digitraffic.fi/en/road-traffic/', 'Digitraffic road data']] }));
    OS.view.select({ draw: function (g, V) { var p = V.p3(s.lon, s.lat, 0); if (!p[2]) return; g.beginPath(); g.arc(p[0], p[1], 7 + 3 * Math.sin(Date.now() / 250), 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } });
  };
  function showIowa(s) {
    var x = s.x || {};
    OS.inspect(OS.details({ kind: 'Snowplough · ' + GROUPS[s.gi][1], color: GROUPS[s.gi][2], title: 'Iowa DOT truck ' + s.id,
      sub: s.tasks.map(taskName).join(', ') + (x.material ? ' · ' + x.material : ''),
      rows: [['Network', domainName(s.dom)], ['Route', x.route], ['Garage', x.garage], ['Position', OS.ll(s.lat, s.lon)],
        ['Speed', x.speed_mph != null ? OS.num(x.speed_mph) + ' mph (' + OS.num(x.speed_mph * 1.609) + ' km/h)' : ''],
        ['Heading', s.dir != null ? OS.num(s.dir) + '° ' + COMPASS[Math.round(((s.dir % 360) + 360) % 360 / 45) % 8] : ''],
        ['Air / road', x.air_f != null ? OS.num((x.air_f - 32) * 5 / 9, 1) + ' °C air' + (x.road_f != null ? ', ' + OS.num((x.road_f - 32) * 5 / 9, 1) + ' °C road' : '') : ''],
        ['Last report', s.t ? OS.utc(s.t) + ' (' + OS.ago(s.t) + ')' : ''], ['Feed', s.from === 'live' ? 'live, Iowa DOT AVL' : 'collector snapshot']],
      goto: [s.lon, s.lat, 11],
      links: [['https://www.511ia.org/', 'Iowa 511 road conditions'], ['https://iowadot.gov/', 'Iowa DOT']] }));
    OS.view.select({ draw: function (g, V) { var p = V.p3(s.lon, s.lat, 0); if (!p[2]) return; g.beginPath(); g.arc(p[0], p[1], 7 + 3 * Math.sin(Date.now() / 250), 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } });
  }
  T.find = function (q) { q = String(q || '').trim().replace(/^truck\s*/i, ''); if (!q) return null; return T.list.filter(function (s) { return String(s.id) === q; })[0] || null; };
  OS.search = OS.search || []; OS.search.push(function (q) { var s = T.find(q); if (s) { T.show(s); OS.view.goto(s.lon, s.lat, 8); return true; } return false; });

  OS.tab({ id: 'road', label: 'Trucks', order: 3.5, badge: function () { return T.list.length ? OS.num(T.list.length) : ''; },
    render: function () {
      var L = T.list; if (!L.length) return '<p class="note">Connecting to the Fintraffic and Iowa DOT road maintenance feeds…</p>';
      var now = Date.now(), by = GROUPS.map(function () { return 0; }), task = {}, dom = {}, fresh = 0;
      L.forEach(function (s) { by[s.gi]++; if (s.t && now - s.t < 15 * 60000) fresh++; s.tasks.forEach(function (t) { task[t] = (task[t] || 0) + 1; }); var d = domainName(s.dom); dom[d] = (dom[d] || 0) + 1; });
      var winter = by[GI.plough] + by[GI.grit];
      var row = function (s) { return '<li data-goto="' + s.lon + ',' + s.lat + ',8" onclick="OS.state.trucks.show(OS.state.trucks.find(\'' + String(s.id).replace(/[^\w-]/g, '') + '\'))"><span class="m" style="color:' + GROUPS[s.gi][2] + '">' + (s.t ? OS.esc(OS.ago(s.t)) : '–') + '</span><span>Truck ' + OS.esc(s.id) + '<small>' + OS.esc(s.tasks.map(taskName).join(', ')) + ' · ' + OS.esc(domainName(s.dom)) + '</small></span><span class="r">' + OS.ll(s.lat, s.lon) + '</span></li>'; };
      return '<div class="card"><h3>Road maintenance fleets: Finland and Iowa</h3><div class="big">' +
        '<div class="stat"><b>' + OS.num(L.length) + '</b><span>trucks on the map</span></div><div class="stat cool"><b>' + OS.num(fresh) + '</b><span>reported in 15 min</span></div>' +
        '<div class="stat"><b>' + OS.num(winter) + '</b><span>ploughing, salting or sanding</span></div><div class="stat"><b>' + OS.num(Object.keys(dom).length) + '</b><span>road networks</span></div></div>' +
        '<button data-goto="25.5,63.5,5">Finland</button> <button data-goto="24.94,60.19,9">Helsinki</button> <button data-goto="-93.5,42,6">Iowa</button>' +
        '<p class="src">' + (T.from === 'live' ? 'Live' : 'Collector snapshot') + ' from Fintraffic\'s Digitraffic road maintenance tracking (CC BY 4.0), updated ' + OS.ago(T.updated) +
        '. Each Finnish truck is the latest point of a route finished in the last hour. Iowa DOT\'s ' + OS.num(T.us.length) + ' snowploughs come from its public AVL feed (' + (T.usFrom || 'not loaded') + ', trucks moving above 3 mph). Commercial freight trucks have no open position feed, so this tracks the public road fleet.</p></div>' +
        '<div class="card"><h3>What they are doing</h3>' + OS.bars(GROUPS.map(function (g, i) { return [g[1], by[i], g[2]]; }).filter(function (r) { return r[1]; }).sort(function (a, b) { return b[1] - a[1]; })) + '</div>' +
        '<div class="card"><h3>By task</h3>' + OS.bars(Object.keys(task).map(function (k) { return [taskName(k), task[k], GROUPS[GI[(TASKS[k] || [0, 'other'])[1]]][2]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 12)) + '</div>' +
        '<div class="card"><h3>By road network</h3>' + OS.bars(Object.keys(dom).map(function (k) { return [k, dom[k]]; }).sort(function (a, b) { return b[1] - a[1]; })) + '</div>' +
        '<div class="card"><h3>Latest reports</h3><ul class="list">' + L.slice(0, 12).map(row).join('') + '</ul></div>';
    } });

  OS.on('boot', function () { load(); loadIowa(); setInterval(load, 60000); setInterval(loadIowa, 120000); });
})(window.OS);
