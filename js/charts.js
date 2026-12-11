/* OsNit charts: small canvas charts and HTML bar lists, no library. */
(function (OS) {
  'use strict';
  // Horizontal bars: rows [[label, value, note?]]
  OS.bars = function (rows, opts) {
    opts = opts || {}; var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([1]));
    return '<div class="bars">' + rows.map(function (r) {
      var w = Math.max(1.5, 100 * r[1] / max);
      return '<div class="row"' + (r[3] ? ' title="' + OS.esc(r[3]) + '"' : '') + '><span class="lab">' + OS.esc(r[0]) + '</span><span><span class="bar" style="display:block;width:' + w.toFixed(1) + '%' +
        (r[2] ? ';background:' + r[2] : '') + '"></span></span><span class="v">' + OS.num(r[1], opts.dp) + (opts.unit || '') + '</span></div>';
    }).join('') + '</div>';
  };
  // A canvas placeholder filled after the tab renders: OS.chart(id) in the html, OS.drawChart(id, spec) in after().
  OS.chart = function (id, h) { return '<canvas class="chart" id="' + id + '" style="height:' + (h || 140) + 'px"></canvas>'; };
  OS.drawChart = function (id, spec) {
    var cv = document.getElementById(id); if (!cv) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1), b = cv.getBoundingClientRect(), W = b.width, H = b.height;
    cv.width = W * dpr; cv.height = H * dpr; var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var pl = 38, pr = 8, pt = 8, pb = 20, iw = W - pl - pr, ih = H - pt - pb;
    var xs = spec.x, ys = spec.y, n = xs.length; if (!n) { g.fillStyle = '#6f6a92'; g.font = '12px sans-serif'; g.fillText('No data yet', pl, H / 2); return; }
    var log = !!spec.log, f = function (v) { return log ? Math.log10(Math.max(v, 1e-12)) : v; };
    var ymin = spec.ymin != null ? f(spec.ymin) : Math.min.apply(null, ys.map(f)), ymax = spec.ymax != null ? f(spec.ymax) : Math.max.apply(null, ys.map(f));
    if (ymax === ymin) ymax = ymin + 1;
    var X = function (i) { return pl + iw * (n === 1 ? .5 : i / (n - 1)); }, Y = function (v) { return pt + ih * (1 - (f(v) - ymin) / (ymax - ymin)); };
    g.font = '10px ui-monospace, monospace'; g.fillStyle = '#6f6a92'; g.strokeStyle = 'rgba(240,236,255,.08)'; g.lineWidth = 1;
    (spec.grid || []).forEach(function (gl) { var y = Y(gl[0]); g.beginPath(); g.moveTo(pl, y); g.lineTo(W - pr, y); g.stroke(); g.fillText(gl[1], 2, y + 3); });
    if (spec.bands) spec.bands.forEach(function (bd) { g.fillStyle = bd[2]; var y1 = Y(bd[1]), y0 = Y(bd[0]); g.fillRect(pl, y1, iw, y0 - y1); });
    if (spec.type === 'bars') {
      var bw = Math.max(1, iw / n - 1.5);
      ys.forEach(function (v, i) { var y = Y(v); g.fillStyle = spec.colorFn ? spec.colorFn(v, i) : '#a078ff'; g.fillRect(pl + iw * i / n, y, bw, pt + ih - y); });
    } else {
      g.beginPath(); ys.forEach(function (v, i) { if (i) g.lineTo(X(i), Y(v)); else g.moveTo(X(i), Y(v)); });
      g.strokeStyle = spec.color || '#6ff0ff'; g.lineWidth = 1.6; g.stroke();
      g.lineTo(X(n - 1), pt + ih); g.lineTo(X(0), pt + ih); g.closePath(); g.fillStyle = (spec.fill || 'rgba(111,240,255,.10)'); g.fill();
    }
    g.fillStyle = '#6f6a92'; var lab = spec.xlab || function (v) { return v; };
    [0, Math.floor(n / 2), n - 1].forEach(function (i, k) { var s = String(lab(xs[i])); var tw = g.measureText(s).width; g.fillText(s, Math.min(W - pr - tw, Math.max(pl, (spec.type === 'bars' ? pl + iw * (i + .5) / n : X(i)) - tw / 2)), H - 5); });
  };
})(window.OS);
