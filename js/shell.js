/* OsNit shell: the things around the feeds that make the board easier to live with.
   - Share links: the address bar always holds what you are looking at (#ll=lat,lon,zoom&tab=..&sat=NORAD&pt=lat,lon),
     so a link opens the same view, tab, satellite and point on any device. "Share" sends it (phone share sheet or clipboard).
   - Place search: a town, port, mountain or country typed in the search box is found with Open-Meteo's free geocoder.
   - Priority alerts: opt in with the bell and each new PRIORITY line of the brief raises a notice (and a system
     notification if you allow them) while the page is open. Nothing is sent anywhere: the check runs in this browser.
   - Keyboard shortcuts (press ?), the phone Layers drawer, an offline notice, and the service worker (sw.js) that lets
     OsNit be installed and open with its last data when the network is gone. */
(function (OS) {
  'use strict';
  OS.feed('geocode', { label: 'Open-Meteo geocoding (place search)', short: 'Places', source: 'https://open-meteo.com/en/docs/geocoding-api', license: 'Open-Meteo, CC BY 4.0; GeoNames, CC BY 4.0' });

  // ---- toasts ----
  var toastBox = null;
  OS.toast = function (html, ms, cls) {
    if (!toastBox) { toastBox = document.createElement('div'); toastBox.className = 'toasts'; toastBox.setAttribute('aria-live', 'polite'); document.body.appendChild(toastBox); }
    var t = document.createElement('div'); t.className = 'toast' + (cls ? ' ' + cls : ''); t.innerHTML = html;
    t.onclick = function (e) { if (!e.target.closest('a,button[data-goto],button[data-tab]')) t.remove(); };
    toastBox.appendChild(t); while (toastBox.children.length > 4) toastBox.firstChild.remove();
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 400); }, ms || 4000);
    return t;
  };

  // ---- share links: the view in the address bar ----
  var applied = false;
  function f2(n, d) { return (+n).toFixed(d); }
  function readHash() {
    var o = {}; (location.hash || '').replace(/^#/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) o[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    return o;
  }
  function nums(s, n) { var a = String(s || '').split(',').map(Number); return a.length >= n && a.slice(0, n).every(function (x) { return isFinite(x); }) ? a : null; }
  OS.shareUrl = function () {
    var V = OS.view, p = ['ll=' + f2(V.lat, 3) + ',' + f2(V.lon, 3) + ',' + f2(V.zoom, V.zoom < 10 ? 2 : 0)];
    if (OS.currentTab && OS.currentTab !== 'brief') p.push('tab=' + encodeURIComponent(OS.currentTab));
    var nor = satNorad(); if (nor) p.push('sat=' + encodeURIComponent(nor));
    if (OS.here) p.push('pt=' + f2(OS.here.lat, 3) + ',' + f2(OS.here.lon, 3));
    return location.href.split('#')[0] + '#' + p.join('&');
  };
  function writeHash() {
    if (!applied || !OS.view) return; var u = OS.shareUrl();
    if (u !== location.href && history.replaceState) { try { history.replaceState(null, '', u); } catch (e) { /* file:// */ } }
  }
  function applyHash() {
    var h = readHash(), V = OS.view, ll = nums(h.ll, 3);
    if (ll) { V.spin = false; var sp = document.getElementById('spin'); if (sp) sp.checked = false; V.goto(ll[1], ll[0], Math.max(.6, ll[2])); }
    if (h.tab && OS.tabs.some(function (t) { return t.id === h.tab; })) OS.showTab(h.tab);
    var pt = nums(h.pt, 2); if (pt) OS.emit('point', { lat: pt[0], lon: pt[1] });
    if (h.sat) {
      var go = function () { var S = OS.state.sat, i = S && S.byNorad ? S.byNorad[String(+h.sat)] : null; if (i == null) return false; S.select(i); if (ll) V.goto(ll[1], ll[0], ll[2]); return true; };
      if (!go()) OS.on('sats', function once() { if (h.sat) { go(); h.sat = null; } });
    }
    applied = true;
  }
  function satNorad() {   // the chosen satellite, if the selection on the globe is one (its selection carries i and rec)
    var s = OS.view && OS.view.selected && OS.view.selected(), S = OS.state.sat;
    return s && s.rec && s.i != null && S && S.norad ? S.norad[s.i] || null : null;
  }
  OS.share = function () {
    var url = OS.shareUrl(), title = 'OsNit · ' + ((OS.tabs.filter(function (t) { return t.id === OS.currentTab; })[0] || {}).label || 'live board');
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { navigator.share({ title: title, url: url }).catch(function () {}); return; }
    var done = function () { OS.toast('<b>Link copied.</b> It opens this view' + (satNorad() ? ', this satellite' : '') + (OS.here ? ', this point' : '') + ' and this tab.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { prompt('Copy this link', url); });
    else prompt('Copy this link', url);
  };
  window.addEventListener('hashchange', function () { if (location.href !== OS.shareUrl()) applyHash(); });

  // ---- place search (runs after every other search: satellites, ships, aircraft, trucks) ----
  OS.geocode = function (q) {
    OS.feedStatus('geocode', 'load');
    return OS.fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=' + encodeURIComponent(q), { timeout: 10000 })
      .then(function (d) { var r = d && d.results && d.results[0]; OS.feedStatus('geocode', 'ok', { updated: Date.now(), count: r ? 1 : 0 }); return r || null; },
        function (e) { OS.feedStatus('geocode', 'err', { note: e.message }); throw e; });
  };
  function placeSearch(q) {
    OS.geocode(q).then(function (r) {
      if (!r) { OS.toast('Nothing found for <b>' + OS.esc(q) + '</b>: no satellite, ship, aircraft, truck or place by that name.', 4000, 'warn'); return; }
      var zoom = { PCLI: 3, ADM1: 5, PPLC: 9, PPLA: 9 }[r.feature_code] || (r.population > 1e6 ? 8 : 10);
      OS.view.goto(r.longitude, r.latitude, zoom); OS.emit('point', { lat: r.latitude, lon: r.longitude });
      OS.toast('<b>' + OS.esc(r.name) + '</b> ' + OS.esc([r.admin1, r.country].filter(Boolean).join(', ')) + ' <span class="src">Open-Meteo geocoding</span>', 3500);
    }).catch(function () { OS.toast('Place search is not answering right now.', 3500, 'warn'); });
  }
  OS.search = OS.search || [];
  // "place: Paris" (or "@Paris") goes straight to the places, before any satellite or ship whose name contains the word
  OS.search.unshift(function (q) { var m = q.match(/^(?:place:|@)\s*(.+)$/i); if (!m) return false; placeSearch(m[1]); return true; });
  OS.search.push(function (q) { if (!/[a-z\u00c0-\uffff]{2}/i.test(q) || /^\d+$/.test(q)) return false; placeSearch(q); return true; });

  // ---- priority alerts (opt-in, in this browser only) ----
  var seen = OS.store.get('alerts.seen', {}), notifyOn = OS.store.get('alerts.on', false);
  function keyOf(x) { return x[2] + '|' + x[1].replace(/\d+(\.\d+)?\s?[smhd] ago|in \d+d [\d:]+|in [\d:]+|\(peak [^)]*\)/g, '').slice(0, 90); }
  function checkAlerts() {
    if (!OS.brief) return; var now = Date.now(), fresh = [];
    OS.brief.findings().filter(function (x) { return x[0] === 'hi'; }).forEach(function (x) { var k = keyOf(x); if (!seen[k]) fresh.push(x); seen[k] = now; });
    Object.keys(seen).forEach(function (k) { if (now - seen[k] > 2 * 864e5) delete seen[k]; });
    OS.store.set('alerts.seen', seen);
    if (!notifyOn || !fresh.length) return;
    fresh.slice(0, 3).forEach(function (x) {
      OS.toast('<span class="lvl hi">PRIORITY</span>' + OS.esc(x[1]) + (x[3] ? ' <button class="mini" data-goto="' + x[3].join(',') + '">Show</button>' : ''), 12000, 'hi');
      if (window.Notification && Notification.permission === 'granted' && document.hidden) {
        try { var n = new Notification('OsNit · PRIORITY', { body: x[1], icon: 'icons/icon-192.png', tag: keyOf(x) }); n.onclick = function () { window.focus(); if (x[3]) OS.emit('goto', { lon: x[3][0], lat: x[3][1], zoom: x[3][2] }); }; } catch (e) { /* some phones need the service worker */ }
      }
    });
  }
  var alertT = null; OS.on('feed', function () { clearTimeout(alertT); alertT = setTimeout(checkAlerts, 3000); });
  function bellUi() { var b = document.getElementById('bell'); if (!b) return; b.classList.toggle('on', notifyOn); b.setAttribute('aria-pressed', String(notifyOn));
    b.title = notifyOn ? 'Priority alerts on: new PRIORITY lines of the brief raise a notice while OsNit is open. Click to turn off.' : 'Alert me to new PRIORITY lines of the brief (M6+ quakes, tsunami flags, geomagnetic storms, X flares, extreme warnings)'; }
  OS.toggleAlerts = function () {
    notifyOn = !notifyOn; OS.store.set('alerts.on', notifyOn); bellUi();
    if (notifyOn && window.Notification && Notification.permission === 'default') Notification.requestPermission().catch(function () {});
    OS.toast(notifyOn ? '<b>Priority alerts on.</b> New PRIORITY lines will show here' + (window.Notification ? ', and as a system notification when this tab is in the background' : '') + '. Checked in this browser only.' : 'Priority alerts off.');
  };

  // ---- keyboard ----
  var KEYS = [['/', 'Search'], ['?', 'These shortcuts'], ['Esc', 'Close the card or this help'], ['[ and ]', 'Previous and next tab'], ['1 to 9', 'Jump to a tab'],
    ['+ and −', 'Zoom in and out'], ['R', 'Auto rotate on or off'], ['N', 'Day and night on or off'], ['M', 'Next close-up map style'], ['L', 'What is over me?'],
    ['S', 'Share this view'], ['V', 'Ask Vela'], ['A', 'Priority alerts on or off']];
  function help() {
    var el = document.getElementById('keyHelp');
    if (el) { el.remove(); return; }
    el = document.createElement('div'); el.id = 'keyHelp'; el.className = 'keyHelp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Keyboard shortcuts');
    el.innerHTML = '<div class="kh"><button class="x mini" aria-label="Close">×</button><h3>Keyboard shortcuts</h3><dl class="kv">' + KEYS.map(function (k) { return '<dt><kbd>' + OS.esc(k[0]) + '</kbd></dt><dd>' + OS.esc(k[1]) + '</dd>'; }).join('') + '</dl>' +
      '<p class="note">The address bar always holds this view: copy it, or press S, to share exactly what you see.</p></div>';
    el.onclick = function (e) { if (e.target === el || e.target.closest('.x')) el.remove(); };
    document.body.appendChild(el); el.querySelector('.x').focus();
  }
  function tabStep(d) { var ids = OS.tabs.map(function (t) { return t.id; }), i = ids.indexOf(OS.currentTab); OS.showTab(ids[(i + d + ids.length) % ids.length]); }
  function zoomBy(f) { var V = OS.view; V.goto(V.lon, V.lat, Math.max(.6, V.zoom * f)); }
  function click(id) { var b = document.getElementById(id); if (b) b.click(); }
  function flip(id) { var b = document.getElementById(id); if (b) { b.checked = !b.checked; b.dispatchEvent(new Event('change', { bubbles: true })); } }
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (e.key === 'Escape') { var kh = document.getElementById('keyHelp'); if (kh) { kh.remove(); return; } if (typing) { t.blur(); return; } if (document.body.classList.contains('layersOpen')) { OS.layersDrawer(false); return; } OS.inspect(null); return; }
    if (typing) return;
    var k = e.key, done = true;
    if (k === '/') { var s = document.getElementById('satSearch'); s.focus(); s.select(); }
    else if (k === '?') help();
    else if (k === '[') tabStep(-1); else if (k === ']') tabStep(1);
    else if (/^[1-9]$/.test(k) && OS.tabs[+k - 1]) OS.showTab(OS.tabs[+k - 1].id);
    else if (k === '+' || k === '=') zoomBy(1.6); else if (k === '-' || k === '_') zoomBy(1 / 1.6);
    else if (k === 'r' || k === 'R') flip('spin'); else if (k === 'n' || k === 'N') flip('night');
    else if (k === 'm' || k === 'M') click('mapStyle'); else if (k === 'l' || k === 'L') click('locate');
    else if (k === 's' || k === 'S') OS.share(); else if (k === 'v' || k === 'V') click('velaToggle');
    else if (k === 'a' || k === 'A') OS.toggleAlerts();
    else done = false;
    if (done) e.preventDefault();
  });

  // ---- phone and tablet: the Layers drawer ----
  OS.layersDrawer = function (open) {
    var on = open == null ? !document.body.classList.contains('layersOpen') : open;
    document.body.classList.toggle('layersOpen', on);
    var b = document.getElementById('layersBtn'); if (b) b.setAttribute('aria-expanded', String(on));
  };

  // ---- connection ----
  window.addEventListener('offline', function () { OS.toast('<b>Offline.</b> Showing the last data this device saw; live feeds resume when the connection is back.', 6000, 'warn'); });
  window.addEventListener('online', function () { OS.toast('Back online. Feeds are refreshing.'); });

  document.addEventListener('DOMContentLoaded', function () {
    var bar = document.getElementById('toolbar');
    if (bar) {
      bar.innerHTML = '<button id="layersBtn" class="tb onlySmall" aria-controls="layersPanel" aria-expanded="false" title="Map layers and view">Layers</button>' +
        '<button id="shareBtn" class="tb" title="Share this view (S): the link opens the same place, tab, satellite and point">Share</button>' +
        '<button id="bell" class="tb" aria-pressed="false">Alerts</button>' +
        '<button id="keysBtn" class="tb notSmall" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts">?</button>';
      document.getElementById('layersBtn').onclick = function () { OS.layersDrawer(); };
      document.getElementById('shareBtn').onclick = OS.share;
      document.getElementById('bell').onclick = OS.toggleAlerts;
      document.getElementById('keysBtn').onclick = help;
      bellUi();
    }
    var lay = document.querySelector('.layers'); if (lay) { lay.id = lay.id || 'layersPanel';
      var c = document.createElement('button'); c.className = 'mini drawerClose onlySmall'; c.textContent = 'Done'; c.onclick = function () { OS.layersDrawer(false); }; lay.insertBefore(c, lay.firstChild); }
    document.addEventListener('click', function (e) { if (document.body.classList.contains('layersOpen') && e.target.closest && e.target.closest('[data-look],#locate')) OS.layersDrawer(false); });
    applyHash(); setInterval(writeHash, 1500);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('[OsNit] offline cache', e); });
  });
})(window.OS);
