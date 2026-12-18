/* OsNit satellites: every active satellite CelesTrak tracks, propagated live with SGP4 (satellite.js) in a Web Worker,
   drawn at its true altitude; who operates them and what they do from the CelesTrak SATCAT; constellations, orbit
   regimes, launches per year, new objects, the ISS and passes over any point. Agent: OsNit Orbit Analyst and
   Space Operators Analyst (Jarvis roles res_os_orbit, res_os_operators). */
(function (OS) {
  'use strict';
  var CELESTRAK = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle';
  var LAST30 = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=last-30-days&FORMAT=json';
  var SATCAT = 'https://celestrak.org/pub/satcat.csv';
  var S = OS.state.sat = { n: 0, names: [], norad: [], intl: [], cls: [], regime: [], mm: [], inc: [], ecc: [], lat: null, lon: null, alt: null, tles: [], meta: {}, summary: null, last30: [], filter: OS.store.get('sat.filter', 'all'), byNorad: {} };
  var CLASSES = [
    ['starlink', 'Starlink', '#9ad8ff', /^STARLINK/],
    ['oneweb', 'OneWeb', '#7fb2ff', /^ONEWEB/],
    ['kuiper', 'Kuiper', '#c6a6ff', /^KUIPER/],
    ['chinaleo', 'Qianfan · Guowang', '#ff9ec4', /^(QIANFAN|G60|GUOWANG|HULIANWANG|SATNET)/],
    ['station', 'Crewed stations', '#ffffff', /^(ISS|TIANHE|WENTIAN|MENGTIAN|CSS|TIANGONG|SHENZHOU|SOYUZ|PROGRESS|CREW DRAGON|DRAGON|CYGNUS|TIANZHOU|HTV)/],
    ['nav', 'Navigation (GPS, GLONASS, Galileo, BeiDou, QZSS, NavIC)', '#ffd166', /^(NAVSTAR|GPS|COSMOS 2[45]\d\d|GLONASS|GSAT0|GALILEO|BEIDOU|QZS|IRNSS|NVS)/],
    ['weather', 'Weather and Earth observation', '#6dff9e', /^(NOAA|GOES|METEOSAT|METOP|HIMAWARI|FENGYUN|FY-|DMSP|SUOMI|JPSS|ELEKTRO|METEOR|LANDSAT|SENTINEL|TERRA|AQUA|GCOM|WORLDVIEW|PLEIADES|SPOT|CBERS|GAOFEN|RESURS|KOMPSAT|RADARSAT|ICEYE|CAPELLA|UMBRA)/],
    ['imaging', 'Commercial imaging and data (Planet, Spire, Satellogic, BlackSky)', '#33e0b8', /^(FLOCK|SKYSAT|PELICAN|TANAGER|LEMUR|NEWSAT|BLACKSKY|DOVE|SUPERDOVE|JILIN)/],
    ['comms', 'Other communications (Iridium, Globalstar, Orbcomm, GEO comsats)', '#ff9a3c', /^(IRIDIUM|GLOBALSTAR|ORBCOMM|INTELSAT|SES|EUTELSAT|ASTRA|INMARSAT|VIASAT|ECHOSTAR|SIRIUS|XM-|TELSTAR|AMAZONAS|HISPASAT|ARABSAT|NILESAT|YAMAL|EXPRESS|CHINASAT|APSTAR|ASIASAT|JCSAT|SKYNET|WGS|MUOS|AEHF|TDRS|O3B)/],
    ['military', 'Military and government (named)', '#ff5e5e', /^(USA |YAOGAN|COSMOS|KOSMOS|SHIJIAN|TJS|NROL|OFEQ|HELIOS|CSO|SAR-LUPE|SARAH|IGS|LACROSSE|TOPAZ)/],
    ['science', 'Science', '#e0c3ff', /^(HST|HUBBLE|TESS|SWIFT|FERMI|FGRST|CXO|NUSTAR|CHANDRA|XMM|INTEGRAL|GAIA|JWST|CHEOPS|IXPE|XRISM|EINSTEIN PROBE|SVOM|ASTROSAT|HXMT|NEOSSAT|ASO-S|SPHEREX|PANDORA|ICESAT|GRACE|SMAP|CALIPSO|CLOUDSAT|HINODE|IRIS|SDO|PROBA|SWARM|CRYOSAT)/],
    ['other', 'Everything else', '#8f8ab8', /.*/]];
  var CLS_IDX = {}; CLASSES.forEach(function (c, i) { CLS_IDX[c[0]] = i; });
  S.CLASSES = CLASSES;
  var OWNERS = { US: 'United States', PRC: 'China', CIS: 'Russia (CIS)', UK: 'United Kingdom', ESA: 'European Space Agency', JPN: 'Japan', IND: 'India', FR: 'France', GER: 'Germany', CA: 'Canada',
    ISS: 'International Space Station', GLOB: 'Globalstar', O3B: 'O3b (SES)', SES: 'SES', ITSO: 'Intelsat', EUME: 'EUMETSAT', ORB: 'Orbcomm', IRID: 'Iridium', SKOR: 'South Korea', KOR: 'South Korea', ISRA: 'Israel',
    SPN: 'Spain', IT: 'Italy', LUXE: 'Luxembourg', UAE: 'United Arab Emirates', ARGN: 'Argentina', BRAZ: 'Brazil', AUS: 'Australia', NOR: 'Norway', FIN: 'Finland', SAFR: 'South Africa', TURK: 'Turkey',
    SING: 'Singapore', TWN: 'Taiwan', NZ: 'New Zealand', INDO: 'Indonesia', MEX: 'Mexico', KAZ: 'Kazakhstan', PAKI: 'Pakistan', IRAN: 'Iran', NKOR: 'North Korea', AB: 'Arabsat', EUTE: 'Eutelsat', NATO: 'NATO',
    SWTZ: 'Switzerland', NETH: 'Netherlands', POL: 'Poland', SWED: 'Sweden', DEN: 'Denmark', BEL: 'Belgium', AUT: 'Austria', CZE: 'Czechia', THAI: 'Thailand', VTNM: 'Vietnam', PHIL: 'Philippines', MALA: 'Malaysia',
    EGYP: 'Egypt', NIG: 'Nigeria', ALG: 'Algeria', SAUD: 'Saudi Arabia', QAT: 'Qatar', CHLE: 'Chile', PER: 'Peru', COL: 'Colombia', VENZ: 'Venezuela', BOL: 'Bolivia', UKR: 'Ukraine', BELA: 'Belarus', LTU: 'Lithuania',
    EST: 'Estonia', LAT: 'Latvia', GREC: 'Greece', POR: 'Portugal', HUN: 'Hungary', ROM: 'Romania', BGR: 'Bulgaria', SVN: 'Slovenia', TBD: 'To be determined', UNK: 'Unknown', FRIT: 'France and Italy', ESRO: 'ESRO',
    RWA: 'Rwanda', KEN: 'Kenya', ETH: 'Ethiopia', GHA: 'Ghana', NPL: 'Nepal', BGD: 'Bangladesh', LKA: 'Sri Lanka', MNG: 'Mongolia', ASRA: 'Asia Satellite', APTC: 'APT Satellite', IM: 'Inmarsat', CHBZ: 'China and Brazil' };
  S.ownerName = function (c) { return OWNERS[c] || c || 'Unknown'; };
  function classify(name) { for (var i = 0; i < CLASSES.length; i++) if (CLASSES[i][3].test(name)) return i; return CLASSES.length - 1; }
  function regimeOf(mm, ecc) { if (ecc > 0.25) return 'HEO'; if (mm > 11.25) return 'LEO'; if (mm > 0.9 && mm < 1.1) return 'GEO'; if (mm >= 1.8) return 'MEO'; return 'Other'; }

  OS.feed('celestrak', { label: 'CelesTrak orbits (GP/TLE)', short: 'Orbits', source: 'https://celestrak.org/', license: 'CelesTrak GP data, free use with credit (Dr T.S. Kelso)' });
  OS.feed('satcat', { label: 'CelesTrak SATCAT (operators)', short: 'SATCAT', source: 'https://celestrak.org/satcat/', license: 'CelesTrak SATCAT, free use with credit' });

  // ---- the worker: SGP4 for every satellite, and "who is overhead" ----
  var worker = null, busy = false, workerSrc = [
    'importScripts(SATJS);',
    'var recs=[];',
    'onmessage=function(e){var m=e.data;',
    ' if(m.type==="init"){recs=m.tles.map(function(t){try{return satellite.twoline2satrec(t[1],t[2]);}catch(x){return null;}});postMessage({type:"ready",n:recs.length});return;}',
    ' if(m.type==="tick"){var d=new Date(m.t),g=satellite.gstime(d),n=recs.length,out=new Float32Array(n*3);',
    '  for(var i=0;i<n;i++){var r=recs[i],p=null;if(r){try{p=satellite.propagate(r,d).position;}catch(x){p=null;}}',
    '   if(!p||isNaN(p.x)){out[i*3]=NaN;continue;}var gd=satellite.eciToGeodetic(p,g);out[i*3]=gd.latitude*57.29578;out[i*3+1]=gd.longitude*57.29578;out[i*3+2]=gd.height;}',
    '  postMessage({type:"pos",t:m.t,buf:out},[out.buffer]);return;}',
    ' if(m.type==="over"){var d2=new Date(m.t),g2=satellite.gstime(d2),obs={latitude:m.lat/57.29578,longitude:m.lon/57.29578,height:0},res=[];',
    '  for(var j=0;j<recs.length;j++){var q=recs[j];if(!q)continue;var pv;try{pv=satellite.propagate(q,d2).position;}catch(x){pv=null;}if(!pv||isNaN(pv.x))continue;',
    '   var la=satellite.ecfToLookAngles(obs,satellite.eciToEcf(pv,g2));var el=la.elevation*57.29578;if(el>=m.min)res.push([j,el,la.azimuth*57.29578,la.rangeSat]);}',
    '  res.sort(function(a,b){return b[1]-a[1];});postMessage({type:"over",id:m.id,res:res});}',
    '};'].join('\n');
  var overCb = {}, overId = 0;
  function startWorker(tles) {
    var url = new URL('js/vendor/satellite.min.js', location.href).href;
    var blob = new Blob(['var SATJS=' + JSON.stringify(url) + ';\n' + workerSrc], { type: 'text/javascript' });
    worker = new Worker(URL.createObjectURL(blob));
    worker.onmessage = function (e) {
      var m = e.data;
      if (m.type === 'ready') { tick(); setInterval(tick, 1000); }
      else if (m.type === 'pos') { busy = false; var b = m.buf, n = S.n; S.lat = new Float32Array(n); S.lon = new Float32Array(n); S.alt = new Float32Array(n);
        for (var i = 0; i < n; i++) { S.lat[i] = b[i * 3]; S.lon[i] = b[i * 3 + 1]; S.alt[i] = b[i * 3 + 2]; } S.t = m.t; OS.emit('satpos'); }
      else if (m.type === 'over' && overCb[m.id]) { overCb[m.id](m.res); delete overCb[m.id]; }
    };
    worker.postMessage({ type: 'init', tles: tles });
  }
  function tick() { if (busy || !worker) return; busy = true; worker.postMessage({ type: 'tick', t: Date.now() }); }
  S.overhead = function (lat, lon, minEl) {
    return new Promise(function (res) { if (!worker) return res([]); var id = ++overId; overCb[id] = res; worker.postMessage({ type: 'over', id: id, t: Date.now(), lat: lat, lon: lon, min: minEl == null ? 10 : minEl }); });
  };

  function parseTle(txt) {
    var L = txt.split(/\r?\n/).map(function (s) { return s.replace(/\s+$/, ''); }).filter(Boolean), out = [];
    for (var i = 0; i + 2 < L.length + 1; i++) {
      if (L[i] && L[i + 1] && L[i + 2] && L[i + 1][0] === '1' && L[i + 2][0] === '2') { out.push([L[i].trim(), L[i + 1], L[i + 2]]); i += 2; }
    }
    return out;
  }
  function load() {
    OS.feedStatus('celestrak', 'load');
    OS.local('tle-active.txt', { text: true, timeout: 30000 }).then(function (t) { return { t: t, from: 'snapshot' }; })
      .catch(function () { return OS.fetch(CELESTRAK, { text: true, timeout: 60000 }).then(function (t) { return { t: t, from: 'live' }; }); })
      .then(function (r) {
        var tles = parseTle(r.t); if (!tles.length) throw new Error('no element sets');
        S.tles = tles; S.n = tles.length;
        tles.forEach(function (t, i) {
          var l1 = t[1], l2 = t[2], mm = parseFloat(l2.substr(52, 11)), ecc = parseFloat('0.' + l2.substr(26, 7)), inc = parseFloat(l2.substr(8, 8));
          var nor = l1.substr(2, 5).trim(), intl = l1.substr(9, 8).trim();
          S.names[i] = t[0]; S.norad[i] = nor; S.intl[i] = intl; S.mm[i] = mm; S.ecc[i] = ecc; S.inc[i] = inc;
          S.cls[i] = classify(t[0].toUpperCase()); S.regime[i] = regimeOf(mm, ecc); S.byNorad[nor] = i;
        });
        OS.feedStatus('celestrak', 'ok', { count: tles.length, from: r.from, updated: Date.now(), note: r.from === 'snapshot' ? 'collector snapshot' : 'live' });
        OS.layerCount('sats', tles.length, 'propagated live (SGP4), true altitude');
        fillSearch(); startWorker(tles); OS.emit('sats'); OS.refreshTab();
      })
      .catch(function (e) { OS.feedStatus('celestrak', 'err', { note: e.message }); });
    OS.localOrLive('satcat-summary.json', null).then(function (r) { S.summary = r.data; OS.feedStatus('satcat', 'ok', { count: r.data.totals && r.data.totals.catalogued, from: r.from, updated: Date.parse(r.data.built) || Date.now(), note: 'collector snapshot' }); OS.refreshTab(); })
      .catch(function () { liveSatcat(); });
    OS.local('satcat-meta.json').then(function (m) { S.meta = m.objects || {}; }).catch(function () { /* filled by liveSatcat */ });
    OS.fetch(LAST30, { timeout: 30000 }).then(function (d) { S.last30 = Array.isArray(d) ? d : []; OS.refreshTab(); }).catch(function () {
      OS.local('last30.json').then(function (d) { S.last30 = d.objects || []; OS.refreshTab(); }).catch(function () {});
    });
  }
  // No collector snapshot (a local preview, or before the first scheduled run): read the SATCAT live and summarise it here.
  function liveSatcat() {
    OS.feedStatus('satcat', 'load');
    OS.fetch(SATCAT, { text: true, timeout: 60000 }).then(function (csv) {
      var r = S.summarise(csv); S.summary = r.summary; if (!Object.keys(S.meta).length) S.meta = r.meta;
      OS.feedStatus('satcat', 'ok', { count: r.summary.totals.catalogued, from: 'live', updated: Date.now(), note: 'live, summarised in this browser' }); OS.refreshTab();
    }).catch(function (e) { OS.feedStatus('satcat', 'err', { note: e.message }); });
  }
  var ACTIVE = { '+': 1, 'P': 1, 'B': 1, 'S': 1, 'X': 1 };
  S.summarise = function (csv) {   // mirrors collector/agents/satcat.py
    var lines = csv.split(/\r?\n/), head = lines[0].split(','), ix = {}; head.forEach(function (h, i) { ix[h.trim()] = i; });
    var T = { catalogued: 0, on_orbit: 0, payloads_on_orbit: 0, active_payloads: 0, debris_on_orbit: 0, rocket_bodies_on_orbit: 0, decayed: 0 };
    var owners = {}, regimes = {}, years = {}, payYears = {}, sites = {}, meta = {}, yearNow = new Date().getUTCFullYear(), cut = Date.now() - 365 * 864e5;
    for (var k = 1; k < lines.length; k++) {
      var c = lines[k].split(","); if (c.length !== head.length) continue;   // a quoted comma in a name: the collector (csv module) reads it, this quick path skips it T.catalogued++;
      var type = c[ix.OBJECT_TYPE], st = c[ix.OPS_STATUS_CODE], own = c[ix.OWNER], ld = c[ix.LAUNCH_DATE], dd = c[ix.DECAY_DATE], id = c[ix.OBJECT_ID] || '';
      if (dd) { T.decayed++; } else { T.on_orbit++; if (type === 'PAY') T.payloads_on_orbit++; if (type === 'DEB') T.debris_on_orbit++; if (type === 'R/B') T.rocket_bodies_on_orbit++; }
      var y = +String(ld).slice(0, 4); if (y && /^\d{4}-\d{3}A$/.test(id)) years[y] = (years[y] || 0) + 1;
      if (y && type === 'PAY') payYears[y] = (payYears[y] || 0) + 1;
      if (type === 'PAY' && ld && Date.parse(ld) > cut) { var s = c[ix.LAUNCH_SITE]; sites[s] = (sites[s] || 0) + 1; }
      if (!dd && type === 'PAY' && ACTIVE[st]) {
        T.active_payloads++; owners[own] = (owners[own] || 0) + 1;
        var per = +c[ix.PERIOD], apo = +c[ix.APOGEE], peri = +c[ix.PERIGEE], rg = apo && apo < 2000 ? 'LEO' : (per > 1400 && per < 1480 && apo - peri < 2000 ? 'GEO' : (apo - peri > 10000 ? 'HEO' : (apo ? 'MEO' : 'Other')));
        regimes[rg] = (regimes[rg] || 0) + 1;
        meta[c[ix.NORAD_CAT_ID]] = [c[ix.OBJECT_NAME], id, own, ld, c[ix.LAUNCH_SITE], type, st];
      }
    }
    var top = function (o, n) { return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, n); };
    var yl = []; for (var yy = yearNow - 29; yy <= yearNow; yy++) yl.push([yy, years[yy] || 0, payYears[yy] || 0]);
    return { summary: { built: new Date().toISOString(), totals: T, owners_active: top(owners, 30), regimes_active: top(regimes, 6), launches_by_year: yl, sites_last_365: top(sites, 12) }, meta: meta };
  };

  function fillSearch() {
    var dl = document.getElementById('satNames'); if (!dl) return;
    var pick = []; S.names.forEach(function (n, i) { if (S.cls[i] !== CLS_IDX.starlink || pick.length < 4000) pick.push(n); });
    dl.innerHTML = pick.slice(0, 6000).map(function (n) { return '<option value="' + OS.esc(n) + '">'; }).join('');
  }

  // ---- the layer ----
  var xs = new Float32Array(0), ys = new Float32Array(0), drawn = 0;
  function shown(i) { var f = S.filter; if (f === 'all') return true; if (f === 'geo') return S.regime[i] === 'GEO'; return CLASSES[S.cls[i]][0] === f; }
  OS.layer({ id: 'sats', label: 'Satellites', color: '#9ad8ff', order: 1, z: 30, animated: true,
    draw: function (g, V) {
      if (!S.lat) return; var n = S.n; if (xs.length !== n) { xs = new Float32Array(n); ys = new Float32Array(n); }
      var groups = CLASSES.map(function () { return []; }), sz = V.zoom > 3 ? 2.4 : 1.6;
      for (var i = 0; i < n; i++) {
        xs[i] = -1e4; var la = S.lat[i]; if (la !== la || !shown(i)) continue;
        var p = V.p3(S.lon[i], la, S.alt[i]); if (!p[2]) continue; xs[i] = p[0]; ys[i] = p[1]; groups[S.cls[i]].push(i);
      }
      // with the Maritime or Air tab open the orbits step back, so the ships and aircraft are not lost under them
      var dim = OS.currentTab === 'sea' || OS.currentTab === 'air' ? .3 : 1;
      groups.forEach(function (gr, ci) {
        if (!gr.length) return; g.fillStyle = CLASSES[ci][2]; g.globalAlpha = (ci === CLS_IDX.starlink ? .7 : .95) * dim;
        for (var k = 0; k < gr.length; k++) { var j = gr[k], s = ci === CLS_IDX.station ? 4 : sz; g.fillRect(xs[j] - s / 2, ys[j] - s / 2, s, s); }
      });
      g.globalAlpha = 1; drawn = n;
      var iss = S.byNorad['25544']; if (iss != null && xs[iss] > -1e3) { g.font = '600 11px ui-monospace,monospace'; g.fillStyle = '#fff'; g.fillText('ISS', xs[iss] + 6, ys[iss] - 6); }
    },
    pickWeight: 1.5,   // dense: a ship, plane or quake at the same spot is offered first
    hits: function () { return { xs: xs, ys: ys, n: drawn }; },
    describe: function (i) { return { kind: 'Satellite · ' + CLASSES[S.cls[i]][1].split(' (')[0], color: CLASSES[S.cls[i]][2], title: S.names[i] || 'NORAD ' + i, sub: S.alt && S.alt[i] ? OS.num(S.alt[i]) + ' km up' : '', open: function () { S.select(i); } }; } });

  // ---- selection: ground track, footprint, details ----
  S.select = function (i) {
    var tle = S.tles[i]; if (!tle) return; var rec = satellite.twoline2satrec(tle[1], tle[2]);
    var sel = { i: i, rec: rec, draw: function (g, V) {
      var now = Date.now(), per = 1440 / (S.mm[i] || 15), span = Math.min(per, 200) * 60000, pts = [];
      for (var t = now - span * .5; t <= now + span; t += span / 120) { var q = geo(rec, t); if (q) pts.push(q); }
      g.setLineDash([4, 4]); g.lineWidth = 1.4; g.strokeStyle = CLASSES[S.cls[i]][2];
      g.beginPath(); var pen = false; pts.forEach(function (q) { var p = V.p3(q.lon, q.lat, 0); if (p[2] && p[3] > 0) { if (pen) g.lineTo(p[0], p[1]); else g.moveTo(p[0], p[1]); pen = true; } else pen = false; }); g.stroke(); g.setLineDash([]);
      var c = geo(rec, now); if (!c) return;
      var fp = Math.acos(OS.R_EARTH / (OS.R_EARTH + c.alt)) * 180 / Math.PI;
      V.geo(g, d3.geoCircle().center([c.lon, c.lat]).radius(fp)()); g.fillStyle = 'rgba(154,216,255,.08)'; g.fill(); g.strokeStyle = 'rgba(154,216,255,.5)'; g.lineWidth = 1; g.stroke();
      var p = V.p3(c.lon, c.lat, c.alt), px = p[0], py = p[1]; if (p[2]) { var pulse = 6 + 4 * Math.sin(now / 250); g.beginPath(); g.arc(px, py, pulse, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke();
        var sp = V.p3(c.lon, c.lat, 0); if (sp[2]) { g.beginPath(); g.moveTo(px, py); g.lineTo(sp[0], sp[1]); g.strokeStyle = 'rgba(255,255,255,.35)'; g.stroke(); } }
    } };
    OS.view.select(sel); showSat(i, rec); var c = geo(rec, Date.now()); if (c) OS.view.goto(c.lon, c.lat, Math.max(OS.view.zoom, c.alt > 20000 ? .8 : 1.4));
  };
  function geo(rec, t) {
    var d = new Date(t), pv; try { pv = satellite.propagate(rec, d); } catch (e) { return null; } if (!pv || !pv.position || isNaN(pv.position.x)) return null;
    var g = satellite.eciToGeodetic(pv.position, satellite.gstime(d)), v = pv.velocity;
    return { lat: satellite.degreesLat(g.latitude), lon: satellite.degreesLong(g.longitude), alt: g.height, v: v ? Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) : null };
  }
  S.geo = geo;
  var recs = {};   // satrecs made on demand (cards, live feeds), kept for the page's life
  S.recOf = function (i) { return recs[i] || (recs[i] = satellite.twoline2satrec(S.tles[i][1], S.tles[i][2])); };
  function showSat(i, rec) {
    var c = geo(rec, Date.now()) || {}, m = S.meta[S.norad[i]] || S.meta[+S.norad[i]] || null, per = 1440 / S.mm[i];
    var html = '<div class="kind" style="color:' + CLASSES[S.cls[i]][2] + '">Satellite · ' + OS.esc(CLASSES[S.cls[i]][1]) + '</div><h4>' + OS.esc(S.names[i]) + '</h4>' +
      OS.kv([['NORAD id', S.norad[i]], ['Int. designator', S.intl[i]], ['Position', c.lat != null ? OS.ll(c.lat, c.lon) : '–'], ['Altitude', c.alt != null ? OS.num(c.alt) + ' km' : '–'],
        ['Speed', c.v ? OS.num(c.v, 2) + ' km/s' : '–'], ['Orbit', S.regime[i] + ' · ' + OS.num(per, 1) + ' min · ' + OS.num(S.inc[i], 1) + '° incl · e ' + S.ecc[i].toFixed(4)],
        m ? ['Operator / owner', S.ownerName(m[2])] : null, m ? ['Launched', m[3] + (m[4] ? ' · site ' + m[4] : '')] : null, m ? ['Status', { '+': 'operational', P: 'partly operational', B: 'backup', S: 'spare', X: 'extended mission' }[m[6]] || m[6]] : null,
        ['Catalogue', OS.link('https://celestrak.org/satcat/table-satcat.php?CATNR=' + encodeURIComponent(S.norad[i]), 'CelesTrak SATCAT entry'), true]]) +
      '<div id="passBox" class="note">Passes: click "What is over me?" or click a place on the globe to set a point, then reopen.</div>';
    OS.inspect(html);
    if (OS.state.eyes) OS.state.eyes.attach(i);   // eyes.js: the live feed, its own pictures and the ground under it
    if (OS.here) { var ps = S.passes(i, OS.here.lat, OS.here.lon, 24); var pb = document.getElementById('passBox');
      if (pb) pb.innerHTML = '<b>Next passes over ' + OS.ll(OS.here.lat, OS.here.lon) + '</b> (above 10°)<br>' + (ps.length ? ps.slice(0, 5).map(function (p) { return OS.utc(p.rise) + ' · max ' + p.max.toFixed(0) + '° · ' + Math.round((p.set - p.rise) / 60000) + ' min'; }).join('<br>') : 'None in the next 24 h.'); }
  }
  // Passes of satellite i over a point in the next `hours` (elevation above 10°), stepping 30 s.
  S.passes = function (i, lat, lon, hours) {
    var rec = satellite.twoline2satrec(S.tles[i][1], S.tles[i][2]), obs = { latitude: lat * Math.PI / 180, longitude: lon * Math.PI / 180, height: 0 }, out = [], cur = null, t0 = Date.now();
    for (var t = t0; t < t0 + hours * 3600000; t += 30000) {
      var d = new Date(t), pv; try { pv = satellite.propagate(rec, d).position; } catch (e) { continue; } if (!pv || isNaN(pv.x)) continue;
      var el = satellite.ecfToLookAngles(obs, satellite.eciToEcf(pv, satellite.gstime(d))).elevation * 180 / Math.PI;
      if (el >= 10) { if (!cur) cur = { rise: t, max: el, set: t }; cur.max = Math.max(cur.max, el); cur.set = t; } else if (cur) { out.push(cur); cur = null; }
    }
    if (cur) out.push(cur); return out;
  };
  S.find = function (q) {
    q = String(q || '').trim().toUpperCase(); if (!q) return -1;
    if (/^\d{1,6}$/.test(q) && S.byNorad[String(+q)] != null) return S.byNorad[String(+q)];
    for (var i = 0; i < S.n; i++) if (S.names[i].toUpperCase() === q) return i;
    for (var j = 0; j < S.n; j++) if (S.names[j].toUpperCase().indexOf(q) >= 0) return j;
    return -1;
  };

  // ---- the Space tab ----
  function counts() { var c = CLASSES.map(function () { return 0; }), r = {}; for (var i = 0; i < S.n; i++) { c[S.cls[i]]++; r[S.regime[i]] = (r[S.regime[i]] || 0) + 1; } return { cls: c, reg: r }; }
  OS.tab({ id: 'space', label: 'Space', order: 2, badge: function () { return S.n ? OS.num(S.n) : ''; },
    render: function () {
      if (!S.n) return '<p class="note">Loading every active satellite from CelesTrak…</p>';
      var c = counts(), sm = S.summary, T = sm && sm.totals, issI = S.byNorad['25544'], iss = issI != null && S.lat ? { lat: S.lat[issI], lon: S.lon[issI], alt: S.alt[issI] } : null;
      var h = '<div class="card"><h3>Orbital picture</h3><div class="big">' +
        '<div class="stat"><b>' + OS.num(S.n) + '</b><span>active satellites tracked live</span></div>' +
        '<div class="stat"><b>' + OS.num(c.cls[CLS_IDX.starlink]) + '</b><span>Starlink (' + (S.n ? Math.round(100 * c.cls[CLS_IDX.starlink] / S.n) : 0) + '% of all)</span></div>' +
        (T ? '<div class="stat"><b>' + OS.num(T.on_orbit) + '</b><span>objects on orbit (catalogued)</span></div><div class="stat warm"><b>' + OS.num(T.debris_on_orbit) + '</b><span>debris pieces on orbit</span></div>' +
          '<div class="stat"><b>' + OS.num(T.rocket_bodies_on_orbit) + '</b><span>spent rocket bodies</span></div><div class="stat"><b>' + OS.num(T.decayed) + '</b><span>objects re-entered, all time</span></div>' : '') +
        '</div><p class="src">Orbits: CelesTrak GP element sets, propagated in this browser with SGP4 every second. Catalogue: CelesTrak SATCAT.</p></div>';
      h += '<div class="card"><h3>Show on the globe</h3><div class="seg" id="satFilter">' + [['all', 'All']].concat(CLASSES.map(function (x) { return [x[0], x[1].split(' (')[0]]; })).concat([['geo', 'Geostationary belt']])
        .map(function (b) { return '<button data-sf="' + b[0] + '" class="' + (S.filter === b[0] ? 'on' : '') + '">' + OS.esc(b[1]) + '</button>'; }).join('') + '</div></div>';
      if (iss) h += '<div class="card"><h3>International Space Station, now</h3>' + OS.kv([['Position', OS.ll(iss.lat, iss.lon)], ['Altitude', OS.num(iss.alt) + ' km'], ['Crew aboard', 'see NASA / Roscosmos']]) +
        '<button data-goto="' + iss.lon.toFixed(2) + ',' + iss.lat.toFixed(2) + ',1.6" onclick="OS.state.sat.select(' + issI + ')">Track the ISS</button></div>';
      h += '<div class="card"><h3>What they are for (by name family)</h3>' + OS.bars(CLASSES.map(function (x, k) { return [x[1].split(' (')[0], c.cls[k], x[2], x[1]]; }).filter(function (r) { return r[1]; }).sort(function (a, b) { return b[1] - a[1]; })) + '</div>';
      h += '<div class="card"><h3>Orbit regimes</h3>' + OS.bars(['LEO', 'MEO', 'GEO', 'HEO', 'Other'].map(function (k) { return [{ LEO: 'Low Earth orbit', MEO: 'Medium Earth orbit', GEO: 'Geostationary', HEO: 'Highly elliptical', Other: 'Other' }[k], c.reg[k] || 0]; }).filter(function (r) { return r[1]; })) + '</div>';
      if (sm) {
        h += '<div class="card"><h3>Who operates them: active payloads by owner</h3>' + OS.bars(sm.owners_active.slice(0, 18).map(function (o) { return [S.ownerName(o[0]), o[1]]; })) +
          '<p class="src">' + OS.num(T.active_payloads) + ' active payloads in the SATCAT (operational, partial, backup, spare or extended).</p></div>';
        h += '<div class="card"><h3>Launches per year (catalogued launches)</h3>' + OS.chart('chYears', 150) + '<p class="src">Bars: launches with a catalogued primary object; the last bar is the year so far.</p></div>';
        if (sm.sites_last_365 && sm.sites_last_365.length) h += '<div class="card"><h3>Busiest launch sites, last 365 days (payloads)</h3>' + OS.bars(sm.sites_last_365.slice(0, 10).map(function (s) { return [s[0], s[1]]; })) + '<p class="src">CelesTrak launch site codes (for example AFETR Cape Canaveral, AFWTR Vandenberg, TTMTR Baikonur, JSC Jiuquan).</p></div>';
      } else h += '<p class="note">Reading the SATCAT for operators…</p>';
      if (S.last30.length) {
        var by = {}; S.last30.forEach(function (o) { var k = (o.OBJECT_ID || '').slice(0, 8); (by[k] = by[k] || []).push(o); });
        h += '<div class="card"><h3>New in orbit, last 30 days</h3><p class="note">' + OS.num(S.last30.length) + ' new objects from ' + Object.keys(by).length + ' launches.</p><ul class="list">' +
          Object.keys(by).sort().reverse().slice(0, 14).map(function (k) { var g = by[k], i = S.byNorad[String(g[0].NORAD_CAT_ID)];
            return '<li' + (i != null ? ' onclick="OS.state.sat.select(' + i + ')"' : '') + '><span class="m">' + OS.esc(k) + '</span><span>' + OS.esc(g[0].OBJECT_NAME) + (g.length > 1 ? ' <small>+' + (g.length - 1) + ' more objects</small>' : '') + '</span><span class="r">' + OS.esc(String(g[0].EPOCH || '').slice(0, 10)) + '</span></li>'; }).join('') + '</ul></div>';
      }
      return h;
    },
    after: function (el) {
      el.querySelectorAll('[data-sf]').forEach(function (b) { b.onclick = function () { S.filter = b.getAttribute('data-sf'); OS.store.set('sat.filter', S.filter); OS.emit('redraw'); OS.refreshTab(true); }; });
      if (S.summary) { var y = S.summary.launches_by_year; OS.drawChart('chYears', { type: 'bars', x: y.map(function (r) { return r[0]; }), y: y.map(function (r) { return r[1]; }), ymin: 0, grid: [[0, '0'], [Math.max.apply(null, y.map(function (r) { return r[1]; })), String(Math.max.apply(null, y.map(function (r) { return r[1]; })))]] }); }
    } });

  OS.search = OS.search || []; OS.search.push(function (q) { var i = S.find(q); if (i >= 0) { S.select(i); return true; } return false; });
  OS.on('boot', load);
})(window.OS);
