/* OsNit space weather: NOAA SWPC's scales (R radio blackouts, S solar radiation, G geomagnetic storms), the planetary
   Kp index, GOES X-ray flux (solar flares), the solar wind (collector snapshot) and the OVATION aurora forecast drawn
   on the globe. Agent: OsNit Space Weather Analyst (res_os_spacewx). */
(function (OS) {
  'use strict';
  var B = 'https://services.swpc.noaa.gov/';
  var W = OS.state.sw = { kp: [], scales: null, xray: [], aurora: [], wind: null };
  OS.feed('swpc', { label: 'NOAA SWPC space weather', short: 'Sun', source: 'https://www.swpc.noaa.gov/', license: 'NOAA, public domain' });
  OS.feed('aurora', { label: 'NOAA OVATION aurora forecast', short: 'Aurora', source: 'https://www.swpc.noaa.gov/products/aurora-30-minute-forecast', license: 'NOAA, public domain' });

  W.flareClass = function (f) { if (!f) return '–'; var c = f >= 1e-4 ? 'X' : f >= 1e-5 ? 'M' : f >= 1e-6 ? 'C' : f >= 1e-7 ? 'B' : 'A', b = { X: 1e-4, M: 1e-5, C: 1e-6, B: 1e-7, A: 1e-8 }[c]; return c + (f / b).toFixed(1); };
  W.kpNow = function () { var k = W.kp[W.kp.length - 1]; return k ? k.kp : null; };
  W.gFromKp = function (k) { return k >= 9 ? 5 : k >= 8 ? 4 : k >= 7 ? 3 : k >= 6 ? 2 : k >= 5 ? 1 : 0; };

  function load() {
    OS.feedStatus('swpc', 'load');
    Promise.all([
      OS.fetch(B + 'products/noaa-planetary-k-index.json').then(function (d) {
        // Two shapes are served over time: a header row of arrays, or objects with time_tag and Kp.
        W.kp = (d || []).map(function (r) { return Array.isArray(r) ? (isNaN(+r[1]) ? null : { t: Date.parse(r[0] + 'Z'), kp: +r[1] }) : { t: Date.parse(r.time_tag + 'Z'), kp: +r.Kp }; }).filter(function (r) { return r && !isNaN(r.kp); });
      }),
      OS.fetch(B + 'products/noaa-scales.json').then(function (d) { W.scales = d; }),
      OS.fetch(B + 'json/goes/primary/xrays-6-hour.json').then(function (d) { W.xray = (d || []).filter(function (r) { return r.energy === '0.1-0.8nm'; }).map(function (r) { return { t: Date.parse(r.time_tag), f: r.flux }; }); })
    ].map(function (p) { return p.catch(function (e) { return e; }); })).then(function (r) {
      var errs = r.filter(function (x) { return x instanceof Error; });
      OS.feedStatus('swpc', errs.length === 3 ? 'err' : 'ok', { count: W.kp.length + W.xray.length, updated: Date.now(), from: 'live', note: errs.length ? errs.length + ' of 3 products failed' : 'Kp, scales, X-ray' });
      var k = W.kpNow(), x = W.xray[W.xray.length - 1];
      var items = []; if (k != null && k >= 5) items.push({ k: 'G' + W.gFromKp(k) + ' STORM', text: 'planetary Kp ' + k.toFixed(1) + ' · aurora may be seen at lower latitudes', color: 'var(--aurora)', w: 80 });
      if (x && x.f >= 1e-5) items.push({ k: 'FLARE', text: W.flareClass(x.f) + ' X-ray flux now', color: 'var(--warn)', w: 75 });
      OS.ticker('sw', items); OS.refreshTab(); OS.emit('sw');
    });
    OS.local('solarwind.json').then(function (d) { if (d && d.status !== 'unavailable') { W.wind = d; OS.refreshTab(); } }).catch(function () {});
  }
  function loadAurora() {
    OS.feedStatus('aurora', 'load');
    OS.fetch(B + 'json/ovation_aurora_latest.json', { timeout: 40000 }).then(function (d) {
      var pts = []; (d.coordinates || []).forEach(function (c) { if (c[2] >= 8) pts.push([c[0] > 180 ? c[0] - 360 : c[0], c[1], c[2]]); });
      W.aurora = pts; W.auroraTime = d['Observation Time']; W.auroraFc = d['Forecast Time'];
      OS.feedStatus('aurora', 'ok', { count: pts.length, updated: Date.now(), from: 'live', note: 'forecast for ' + (W.auroraFc || '') });
      OS.layerCount('aurora', pts.length, 'chance of aurora overhead, next ~30 min'); OS.emit('redraw');
    }).catch(function (e) { OS.feedStatus('aurora', 'err', { note: e.message }); });
  }
  OS.layer({ id: 'aurora', label: 'Aurora forecast', color: '#6dff9e', order: 6, z: 10,
    draw: function (g, V) {
      var A = W.aurora; if (!A.length) return; var s = Math.max(2, V.R / 90);
      for (var i = 0; i < A.length; i++) { var a = A[i], p = V.p3(a[0], a[1], 110); if (!p[2] || p[3] <= 0) continue;
        g.fillStyle = 'rgba(109,255,158,' + Math.min(.55, a[2] / 120).toFixed(3) + ')'; g.fillRect(p[0] - s / 2, p[1] - s / 2, s, s); }
    } });

  function scaleRow(sc) { return sc ? ['R', 'S', 'G'].map(function (k) { var v = sc[k] && sc[k].Scale; return '<div class="stat ' + (+v >= 3 ? 'hot' : +v >= 1 ? 'warm' : 'cool') + '"><b>' + k + (v == null ? '–' : v) + '</b><span>' + { R: 'radio blackouts', S: 'solar radiation storm', G: 'geomagnetic storm' }[k] + ' · ' + OS.esc((sc[k] && sc[k].Text) || 'none') + '</span></div>'; }).join('') : ''; }
  OS.tab({ id: 'sun', label: 'Space weather', order: 6, badge: function () { var k = W.kpNow(); return k != null ? 'Kp ' + k.toFixed(0) : ''; },
    render: function () {
      var sc = W.scales, now = sc && sc['0'], k = W.kpNow(), x = W.xray[W.xray.length - 1], xmax = W.xray.reduce(function (m, r) { return r.f > m ? r.f : m; }, 0);
      var fc = sc ? [1, 2, 3].map(function (i) { var d = sc[String(i)]; return d ? '<tr><td>' + OS.esc(d.DateStamp) + '</td><td class="n">' + OS.esc(d.R.MinorProb || '–') + '% / ' + OS.esc(d.R.MajorProb || '–') + '%</td><td class="n">' + OS.esc(d.S.Prob || '–') + '%</td><td class="n">G' + OS.esc(d.G.Scale || '0') + '</td></tr>' : ''; }).join('') : '';
      var w = W.wind && W.wind.latest;
      return '<div class="card"><h3>NOAA space weather scales, now</h3><div class="big">' + scaleRow(now) + '<div class="stat ' + (k >= 5 ? 'hot' : k >= 4 ? 'warm' : 'cool') + '"><b>' + (k != null ? k.toFixed(2) : '–') + '</b><span>planetary Kp (3-hourly)</span></div>' +
        '<div class="stat ' + (x && x.f >= 1e-5 ? 'hot' : 'cool') + '"><b>' + (x ? W.flareClass(x.f) : '–') + '</b><span>X-ray flux now · peak 6 h ' + W.flareClass(xmax) + '</span></div></div>' +
        (fc ? '<table class="t" style="margin-top:8px"><tr><th>Forecast</th><th>R1-2 / R3+</th><th>S1+</th><th>G</th></tr>' + fc + '</table>' : '') + '</div>' +
        '<div class="card"><h3>Planetary K index, past week</h3>' + OS.chart('chKp', 110) + '<p class="src">Kp 5 and above is a geomagnetic storm (G1 to G5).</p></div>' +
        '<div class="card"><h3>GOES X-ray flux, 0.1–0.8 nm, past 6 hours</h3>' + OS.chart('chX', 120) + '<p class="src">Log scale; flare classes A, B, C, M, X are each ten times the last.</p></div>' +
        (w ? '<div class="card"><h3>Solar wind at L1</h3><div class="big"><div class="stat"><b>' + OS.num(w.speed) + '</b><span>km/s speed</span></div><div class="stat"><b>' + OS.num(w.density, 1) + '</b><span>protons /cm³</span></div>' +
          (w.bz != null ? '<div class="stat ' + (w.bz < -10 ? 'hot' : w.bz < -5 ? 'warm' : 'cool') + '"><b>' + OS.num(w.bz, 1) + '</b><span>Bz nT (south is negative)</span></div>' : '') + '</div><p class="src">NOAA real-time solar wind, collector snapshot ' + OS.ago(W.wind.built) + '.</p></div>' : '') +
        '<div class="card"><h3>Aurora</h3><p>' + (W.aurora.length ? OS.num(W.aurora.length) + ' grid cells with an 8% or better chance of aurora overhead. Turn on the aurora layer and look at the poles.' : 'Loading the OVATION forecast…') + '</p>' +
        '<button data-goto="-100,70,1.6">North polar view</button> <button data-goto="140,-70,1.6">South polar view</button><p class="src">NOAA SWPC OVATION model.</p></div>';
    },
    after: function () {
      var kp = W.kp.slice(-56);
      OS.drawChart('chKp', { type: 'bars', x: kp.map(function (r) { return r.t; }), y: kp.map(function (r) { return r.kp; }), ymin: 0, ymax: 9, grid: [[0, '0'], [5, '5'], [9, '9']], xlab: function (t) { return OS.utc(t).slice(5, 10); },
        colorFn: function (v) { return v >= 5 ? '#ff5e5e' : v >= 4 ? '#ffc34d' : '#5fe39a'; } });
      var xr = W.xray; OS.drawChart('chX', { x: xr.map(function (r) { return r.t; }), y: xr.map(function (r) { return r.f; }), log: true, ymin: 1e-8, ymax: 1e-3, grid: [[1e-7, 'B'], [1e-6, 'C'], [1e-5, 'M'], [1e-4, 'X']],
        xlab: function (t) { return OS.utc(t).slice(11); }, color: '#ffc34d', fill: 'rgba(255,195,77,.12)' });
    } });
  OS.on('boot', function () { load(); loadAurora(); setInterval(load, 5 * 60000); setInterval(loadAurora, 15 * 60000); });
})(window.OS);
