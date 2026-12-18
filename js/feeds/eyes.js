/* OsNit eyes in orbit: a live feed for every satellite and the space telescopes. Click any satellite and its card keeps
   its position, height, speed and sunlight up to date every second and shows the ground under it now. Satellites and
   telescopes that publish their own pictures (weather and Earth imagers, Sun watchers, space telescopes, the ISS) also
   show their latest images, straight from the operator's public "latest" files and feeds. Nothing is copied: the
   browser loads each picture from its publisher. The Telescopes tab lists them all, including the ones too far out to
   draw on the globe (Webb, SOHO, DSCOVR). Agent: OsNit Orbit Analyst (Jarvis role res_os_orbit). */
(function (OS) {
  'use strict';
  var E = OS.state.eyes = { list: [], byNorad: {}, rss: {}, nasa: {}, epic: null };
  var GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&CRS=EPSG:4326&FORMAT=image/jpeg';
  var STAR = 'https://cdn.star.nesdis.noaa.gov/', SDO = 'https://sdo.gsfc.nasa.gov/assets/img/latest/', SOHO = 'https://soho.nascom.nasa.gov/data/realtime/';
  var EUM = 'https://view.eumetsat.int/geoserver/wms?service=WMS&request=GetMap&version=1.3.0&styles=&format=image/jpeg&crs=EPSG:4326&width=600&height=600&layers=';
  var GROUPS = [['telescope', 'Space telescopes', '#e0c3ff'], ['sun', 'Watching the Sun', '#ffc34d'], ['weather', 'Weather satellites (whole Earth, every 10 minutes)', '#6dff9e'],
    ['imager', 'Earth imagers (yesterday\'s pass, under them now)', '#33e0b8'], ['station', 'Crewed stations', '#ffffff']];
  OS.feed('eyes', { label: 'Telescope and satellite image feeds (NASA, NOAA, ESA, EUMETSAT, JMA)', short: 'Eyes', source: 'https://sdo.gsfc.nasa.gov/data/', license: 'Each picture is credited to its publisher on its card; NASA and NOAA images are public domain, ESA/Hubble and ESA/Webb CC BY 4.0, EUMETSAT and JMA free with credit' });

  // ---- the feeds each kind of source gives ----
  // img: a fixed "latest" file the publisher overwrites; gibs: NASA GIBS daily mosaic around the satellite's ground point;
  // rss: an ESA image feed (Hubble, Webb); nasa: newest matches in the NASA Image and Video Library; epic: DSCOVR EPIC.
  function img(label, url, thumb, credit) { return { type: 'img', label: label, url: url, thumb: thumb || url, credit: credit }; }
  var sdo = function (ch, what) { return img('SDO ' + what, SDO + 'latest_1024_' + ch + '.jpg', SDO + 'latest_512_' + ch + '.jpg', 'NASA/SDO and the AIA, EVE and HMI science teams'); };
  var goes = function (n) { return img('Full disk, GeoColor', STAR + 'GOES' + n + '/ABI/FD/GEOCOLOR/1808x1808.jpg', STAR + 'GOES' + n + '/ABI/FD/GEOCOLOR/678x678.jpg', 'NOAA/NESDIS STAR'); };
  var eum = function (layer, bbox, what) { return img(what, EUM + layer + '&bbox=' + bbox, EUM + layer + '&bbox=' + bbox, 'EUMETSAT'); };
  var jma = { type: 'jma', label: 'Full disk, true colour', credit: 'Japan Meteorological Agency' };
  var gibs = function (layer, what, half) { return { type: 'gibs', label: what, layer: layer, half: half || 6, credit: 'NASA GIBS / Worldview' }; };

  // ---- the catalogue: NORAD id (null = too far out to draw), what it is, who runs it, what it sees, its feeds ----
  var CAT = [
    // space telescopes
    { g: 'telescope', name: 'Hubble Space Telescope', norad: '20580', op: 'NASA and ESA', sees: 'Ultraviolet, visible and near-infrared light', feeds: [{ type: 'rss', label: 'Latest ESA/Hubble images', url: 'https://esahubble.org/images/feed/', credit: 'ESA/Hubble' }],
      links: [['https://spacetelescopelive.org/hubble', 'What Hubble is observing now (STScI)'], ['https://science.nasa.gov/mission/hubble/', 'NASA Hubble'], ['https://mast.stsci.edu/', 'MAST archive']] },
    { g: 'telescope', name: 'James Webb Space Telescope', norad: null, where: 'Sun–Earth L2, 1.5 million km out', op: 'NASA, ESA and CSA', sees: 'Infrared light', feeds: [{ type: 'rss', label: 'Latest ESA/Webb images', url: 'https://esawebb.org/images/feed/', credit: 'ESA/Webb' }],
      links: [['https://spacetelescopelive.org/webb', 'What Webb is observing now (STScI)'], ['https://science.nasa.gov/mission/webb/locationofwebb/', 'Where is Webb?'], ['https://webbtelescope.org/images', 'Webb images (STScI)']] },
    { g: 'telescope', name: 'Chandra X-ray Observatory', norad: '25867', op: 'NASA', sees: 'X-rays from hot gas, black holes and supernova remnants', feeds: [{ type: 'nasa', label: 'Newest Chandra images (NASA library)', q: 'Chandra X-ray' }],
      links: [['https://chandra.harvard.edu/photo/', 'Chandra photo album'], ['https://cxc.harvard.edu/target_lists/stscheds/', 'Chandra observing schedule']] },
    { g: 'telescope', name: 'XMM-Newton', norad: '25989', op: 'ESA', sees: 'X-rays', feeds: [], links: [['https://www.cosmos.esa.int/web/xmm-newton/image-gallery', 'XMM-Newton images'], ['https://www.cosmos.esa.int/web/xmm-newton/short-term-schedule', 'Short-term schedule']] },
    { g: 'telescope', name: 'Fermi Gamma-ray Space Telescope', norad: '33053', op: 'NASA', sees: 'Gamma rays: the whole sky every three hours, gamma-ray bursts', feeds: [{ type: 'nasa', label: 'Newest Fermi images (NASA library)', q: 'Fermi gamma-ray' }],
      links: [['https://gcn.nasa.gov/circulars', 'Burst alerts (GCN circulars)'], ['https://fermi.gsfc.nasa.gov/ssc/observations/timeline/', 'Fermi timeline']] },
    { g: 'telescope', name: 'NuSTAR', norad: '38358', op: 'NASA', sees: 'High-energy X-rays', feeds: [], links: [['https://www.nustar.caltech.edu/', 'NuSTAR (Caltech)'], ['https://nustarsoc.caltech.edu/NuSTAR_Public/NuSTAROperationSite/Schedule.php', 'NuSTAR schedule']] },
    { g: 'telescope', name: 'IXPE', norad: '49954', op: 'NASA and ASI', sees: 'Polarised X-rays', feeds: [], links: [['https://science.nasa.gov/mission/ixpe/', 'NASA IXPE']] },
    { g: 'telescope', name: 'XRISM', norad: '57800', op: 'JAXA and NASA', sees: 'X-ray spectra', feeds: [], links: [['https://xrism.isas.jaxa.jp/en/', 'XRISM (JAXA)']] },
    { g: 'telescope', name: 'Einstein Probe', norad: '58753', op: 'CAS with ESA and MPE', sees: 'X-ray transients across a wide field', feeds: [], links: [['https://ep.bao.ac.cn/ep/', 'Einstein Probe science centre'], ['https://gcn.nasa.gov/circulars', 'Transient alerts (GCN)']] },
    { g: 'telescope', name: 'SVOM', norad: '60089', op: 'CNSA and CNES', sees: 'Gamma-ray bursts', feeds: [], links: [['https://www.svom.eu/en/', 'SVOM'], ['https://gcn.nasa.gov/circulars', 'Burst alerts (GCN)']] },
    { g: 'telescope', name: 'SPHEREx', norad: '63182', op: 'NASA', sees: 'An infrared map of the whole sky in 102 colours', feeds: [{ type: 'nasa', label: 'Newest SPHEREx images (NASA library)', q: 'SPHEREx' }], links: [['https://science.nasa.gov/mission/spherex/', 'NASA SPHEREx']] },
    { g: 'telescope', name: 'CHEOPS', norad: '44874', op: 'ESA', sees: 'Exoplanets passing their stars', feeds: [], links: [['https://www.esa.int/Science_Exploration/Space_Science/Cheops', 'ESA CHEOPS']] },
    { g: 'telescope', name: 'AstroSat', norad: '40930', op: 'ISRO', sees: 'Ultraviolet to X-rays at once', feeds: [], links: [['https://www.isro.gov.in/AstroSat.html', 'ISRO AstroSat']] },
    { g: 'telescope', name: 'Insight-HXMT', norad: '42758', op: 'CNSA and IHEP', sees: 'Hard X-rays', feeds: [], links: [['http://hxmten.ihep.ac.cn/', 'HXMT (IHEP)']] },
    { g: 'telescope', name: 'TESS', norad: '43435', op: 'NASA and MIT', sees: 'Planets passing bright nearby stars', feeds: [{ type: 'nasa', label: 'Newest TESS images (NASA library)', q: 'TESS exoplanet' }], links: [['https://tess.mit.edu/observations/', 'Which part of the sky TESS is watching']] },
    { g: 'telescope', name: 'Swift', norad: '28485', op: 'NASA', sees: 'Gamma-ray bursts, then X-ray and UV follow-up', feeds: [], links: [['https://swift.gsfc.nasa.gov/archive/grb_table/', 'Swift bursts'], ['https://www.swift.psu.edu/operations/obsSchedule.php', 'Swift schedule']] },
    { g: 'telescope', name: 'Pandora', norad: '67395', op: 'NASA', sees: 'Exoplanet atmospheres and their stars', feeds: [], links: [['https://science.nasa.gov/mission/pandora/', 'NASA Pandora']] },
    { g: 'telescope', name: 'NEOSSat', norad: '39089', op: 'Canadian Space Agency', sees: 'Asteroids near the Sun and satellites', feeds: [], links: [['https://www.asc-csa.gc.ca/eng/satellites/neossat/', 'CSA NEOSSat']] },
    // the Sun
    { g: 'sun', name: 'Solar Dynamics Observatory (SDO)', norad: '36395', op: 'NASA', sees: 'The Sun in ten colours of extreme ultraviolet, its magnetic field and surface', feeds: [sdo('0193', '193 Å: corona and flare plasma'), sdo('0171', '171 Å: coronal loops'), sdo('0304', '304 Å: chromosphere and prominences'), sdo('HMIIC', 'HMI: sunspots in visible light'), sdo('HMIB', 'HMI: magnetogram')],
      links: [['https://sdo.gsfc.nasa.gov/data/', 'SDO latest data'], ['https://www.helioviewer.org/', 'Helioviewer']] },
    { g: 'sun', name: 'SOHO', norad: null, where: 'Sun–Earth L1, 1.5 million km sunward', op: 'ESA and NASA', sees: 'The corona and coronal mass ejections (LASCO coronagraphs)', feeds: [img('LASCO C3: outer corona, CMEs', SOHO + 'c3/1024/latest.jpg', SOHO + 'c3/512/latest.jpg', 'ESA/NASA SOHO'), img('LASCO C2: inner corona', SOHO + 'c2/1024/latest.jpg', SOHO + 'c2/512/latest.jpg', 'ESA/NASA SOHO'), img('EIT 195 Å', SOHO + 'eit_195/1024/latest.jpg', SOHO + 'eit_195/512/latest.jpg', 'ESA/NASA SOHO')],
      links: [['https://soho.nascom.nasa.gov/data/realtime-images.html', 'SOHO real-time images'], ['https://soho.nascom.nasa.gov/data/LATEST/current_c3.mp4', 'LASCO C3 movie']] },
    { g: 'sun', name: 'Hinode', norad: '29479', op: 'JAXA, NASA, UKSA and ESA', sees: 'The Sun\'s magnetic field and X-ray corona', feeds: [], links: [['https://hinode.nao.ac.jp/en/', 'Hinode (NAOJ)']] },
    { g: 'sun', name: 'IRIS', norad: '39197', op: 'NASA', sees: 'The layer between the Sun\'s surface and corona', feeds: [], links: [['https://iris.lmsal.com/', 'IRIS (LMSAL)']] },
    { g: 'sun', name: 'ASO-S', norad: '54029', op: 'CAS', sees: 'Solar flares and magnetic fields', feeds: [], links: [['http://aso-s.pmo.ac.cn/', 'ASO-S (PMO)']] },
    { g: 'sun', name: 'DSCOVR (EPIC camera)', norad: null, where: 'Sun–Earth L1, looking back at the whole sunlit Earth', op: 'NOAA and NASA', sees: 'The whole sunlit face of the Earth, several times a day; the solar wind for NOAA', feeds: [{ type: 'epic', label: 'Latest whole-Earth picture (EPIC)', credit: 'NASA EPIC team' }],
      links: [['https://epic.gsfc.nasa.gov/', 'All EPIC images']] },
    // weather satellites (geostationary)
    { g: 'weather', name: 'GOES-19 (GOES East)', norad: '60133', op: 'NOAA', sees: 'The Americas and the Atlantic every 10 minutes; the Sun in ultraviolet (SUVI)', feeds: [goes(19), img('SUVI 195 Å: the Sun now', 'https://services.swpc.noaa.gov/images/animations/suvi/primary/195/latest.png', null, 'NOAA SWPC')],
      links: [['https://www.star.nesdis.noaa.gov/GOES/', 'NOAA GOES image viewer'], ['https://rammb-slider.cira.colostate.edu/?sat=goes-19', 'RAMMB SLIDER']] },
    { g: 'weather', name: 'GOES-18 (GOES West)', norad: '51850', op: 'NOAA', sees: 'The Pacific and western Americas every 10 minutes', feeds: [goes(18)], links: [['https://www.star.nesdis.noaa.gov/GOES/', 'NOAA GOES image viewer'], ['https://rammb-slider.cira.colostate.edu/?sat=goes-18', 'RAMMB SLIDER']] },
    { g: 'weather', name: 'Himawari-9', norad: '41836', op: 'Japan Meteorological Agency', sees: 'East Asia, Australia and the western Pacific every 10 minutes', feeds: [jma], links: [['https://www.data.jma.go.jp/mscweb/data/himawari/index.html', 'JMA Himawari real-time'], ['https://rammb-slider.cira.colostate.edu/?sat=himawari', 'RAMMB SLIDER']] },
    { g: 'weather', name: 'Meteosat 0° (Meteosat-10, -11, -12)', norad: '38552', also: ['40732', '54743'], op: 'EUMETSAT', sees: 'Europe, Africa and the Atlantic', feeds: [eum('msg_fes:rgb_naturalenhncd', '-80,-80,80,80', 'Full disk, natural colour (enhanced)')], links: [['https://view.eumetsat.int/', 'EUMETView'], ['https://rammb-slider.cira.colostate.edu/?sat=meteosat-0deg', 'RAMMB SLIDER']] },
    { g: 'weather', name: 'Meteosat-9 (Indian Ocean)', norad: '28912', op: 'EUMETSAT', sees: 'The Indian Ocean, Middle East and Asia', feeds: [eum('msg_iodc:rgb_naturalenhncd', '-80,-35,80,125', 'Full disk, natural colour (enhanced)')], links: [['https://view.eumetsat.int/', 'EUMETView']] },
    { g: 'weather', name: 'GEO-KOMPSAT-2A', norad: '43823', op: 'Korea Meteorological Administration', sees: 'East Asia and the western Pacific', feeds: [], links: [['https://rammb-slider.cira.colostate.edu/?sat=gk2a', 'RAMMB SLIDER'], ['https://nmsc.kma.go.kr/enhome/html/main/main.do', 'KMA NMSC']] },
    { g: 'weather', name: 'FengYun-4B', norad: '48808', also: ['41882', '67246'], op: 'China Meteorological Administration', sees: 'China, Asia and the western Pacific', feeds: [], links: [['https://www.nsmc.org.cn/nsmc/en/home/index.html', 'NSMC']] },
    { g: 'weather', name: 'INSAT-3DS', norad: '58990', also: ['39216', '41752'], op: 'ISRO and IMD', sees: 'India and the Indian Ocean', feeds: [], links: [['https://mosdac.gov.in/', 'MOSDAC'], ['https://mausam.imd.gov.in/imd_latest/contents/satellite.php', 'IMD satellite images']] },
    { g: 'weather', name: 'Elektro-L', norad: '55506', also: ['41105', '44903', '67756'], op: 'Roscosmos and Roshydromet', sees: 'Russia, the Indian Ocean and Africa', feeds: [], links: [['http://planeta.smislab.ru/', 'NTs OMZ Planeta']] },
    // Earth imagers (polar orbit): NASA GIBS daily mosaics around where the satellite is now
    { g: 'imager', name: 'NOAA-21', norad: '54234', op: 'NOAA and NASA', sees: 'The whole Earth twice a day (VIIRS)', feeds: [gibs('VIIRS_NOAA21_CorrectedReflectance_TrueColor', 'VIIRS true colour')] },
    { g: 'imager', name: 'NOAA-20', norad: '43013', op: 'NOAA and NASA', sees: 'The whole Earth twice a day (VIIRS)', feeds: [gibs('VIIRS_NOAA20_CorrectedReflectance_TrueColor', 'VIIRS true colour')] },
    { g: 'imager', name: 'Suomi NPP', norad: '37849', op: 'NASA and NOAA', sees: 'The whole Earth twice a day (VIIRS)', feeds: [gibs('VIIRS_SNPP_CorrectedReflectance_TrueColor', 'VIIRS true colour')] },
    { g: 'imager', name: 'Aqua', norad: '27424', op: 'NASA', sees: 'The whole Earth every one to two days (MODIS)', feeds: [gibs('MODIS_Aqua_CorrectedReflectance_TrueColor', 'MODIS true colour')] },
    { g: 'imager', name: 'Terra', norad: '25994', op: 'NASA', sees: 'The whole Earth every one to two days (MODIS)', feeds: [gibs('MODIS_Terra_CorrectedReflectance_TrueColor', 'MODIS true colour')] },
    { g: 'imager', name: 'Landsat 8 and 9', norad: '49260', also: ['39084'], op: 'NASA and USGS', sees: '30 m detail, each place every 8 days', feeds: [gibs('HLS_L30_Nadir_BRDF_Adjusted_Reflectance', 'Landsat 30 m (HLS)', 1)], links: [['https://landsatlook.usgs.gov/', 'LandsatLook (USGS)']] },
    { g: 'imager', name: 'Sentinel-2A, 2B and 2C', norad: '60989', also: ['40697', '42063'], op: 'ESA (Copernicus)', sees: '10–30 m detail, each place every 5 days', feeds: [gibs('HLS_S30_Nadir_BRDF_Adjusted_Reflectance', 'Sentinel-2 30 m (HLS)', 1)], links: [['https://browser.dataspace.copernicus.eu/', 'Copernicus Browser']] },
    // crewed
    { g: 'station', name: 'International Space Station', norad: '25544', op: 'NASA, Roscosmos, ESA, JAXA and CSA', sees: 'Crew photographs of the Earth and live video', feeds: [{ type: 'nasa', label: 'Newest ISS pictures (NASA library)', q: 'International Space Station Earth' }],
      links: [['https://www.nasa.gov/live/', 'NASA live video'], ['https://eol.jsc.nasa.gov/', 'Astronaut photography of Earth'], ['https://spotthestation.nasa.gov/', 'Spot the Station']] },
    { g: 'station', name: 'Tiangong (China Space Station)', norad: '48274', op: 'CMSA', sees: 'Crewed research station', feeds: [], links: [['https://en.cmse.gov.cn/', 'China Manned Space']] }];
  CAT.forEach(function (e, k) { e.k = k; E.list.push(e); [e.norad].concat(e.also || []).forEach(function (n) { if (n) E.byNorad[n] = e; }); });
  E.of = function (norad) { return E.byNorad[String(+norad)] || null; };

  // ---- helpers ----
  function S() { return OS.state.sat || {}; }
  function idx(e) { var s = S(); if (!s.byNorad) return null; var ids = [e.norad].concat(e.also || []); for (var j = 0; j < ids.length; j++) if (ids[j] && s.byNorad[ids[j]] != null) return s.byNorad[ids[j]]; return null; }
  function day(offset) { var d = new Date(Date.now() - (offset || 0) * 864e5); return d.toISOString().slice(0, 10); }
  function gibsUrl(layer, lat, lon, half, w) {
    lat = Math.max(-85 + half, Math.min(85 - half, lat)); lon = Math.max(-180 + half, Math.min(180 - half, lon));
    return GIBS + '&LAYERS=' + layer + '&BBOX=' + [(lat - half).toFixed(2), (lon - half).toFixed(2), (lat + half).toFixed(2), (lon + half).toFixed(2)].join(',') + '&WIDTH=' + (w || 512) + '&HEIGHT=' + (w || 512) + '&TIME=' + day(1);
  }
  function worldview(lat, lon, half) { return 'https://worldview.earthdata.nasa.gov/?v=' + [(lon - half * 2).toFixed(2), (lat - half).toFixed(2), (lon + half * 2).toFixed(2), (lat + half).toFixed(2)].join(',') + '&t=' + day(1); }
  // JMA keeps the last 24 h of Himawari full-disk pictures by time of day; take the slot about 40 minutes back.
  function jmaUrl(back) { var d = new Date(Date.now() - (40 + (back || 0) * 10) * 60000); return 'https://www.data.jma.go.jp/mscweb/data/himawari/img/fd_/fd__trm_' + OS.pad(d.getUTCHours()) + OS.pad(Math.floor(d.getUTCMinutes() / 10) * 10) + '.jpg'; }
  function figure(src, full, cap, credit) {
    var s = OS.safeUrl(src), f = OS.safeUrl(full || src); if (!s) return '';
    return '<figure class="eye"><a href="' + f + '" target="_blank" rel="noopener noreferrer"><img loading="lazy" referrerpolicy="no-referrer" alt="' + OS.esc(cap) + '" src="' + s + '"></a>' +
      '<figcaption>' + OS.esc(cap) + (credit ? ' <small>· ' + OS.esc(credit) + '</small>' : '') + '</figcaption></figure>';
  }

  // ---- fetched feeds: ESA image RSS (Hubble, Webb), the NASA library, DSCOVR EPIC. Cached for the page's life. ----
  function rss(url) {
    if (E.rss[url]) return E.rss[url];
    return (E.rss[url] = OS.fetch(url, { text: true, timeout: 20000 }).then(function (t) {
      var x = new DOMParser().parseFromString(t, 'application/xml'), out = [];
      x.querySelectorAll('item').forEach(function (it) {
        var q = function (s) { var n = it.querySelector(s); return n ? n.textContent : ''; }, enc = it.querySelector('enclosure'), src = enc ? enc.getAttribute('url') : '';
        if (!src) { var m = /<img[^>]+src="([^"]+)"/.exec(q('description')); src = m ? m[1] : ''; }
        if (src) out.push({ title: q('title').trim(), link: q('link').trim(), src: src, date: Date.parse(q('pubDate')) });
      });
      return out.slice(0, 6);
    }));
  }
  function nasa(q) {
    if (E.nasa[q]) return E.nasa[q];
    var y = new Date().getUTCFullYear() - 1;
    return (E.nasa[q] = OS.fetch('https://images-api.nasa.gov/search?media_type=image&year_start=' + y + '&q=' + encodeURIComponent(q), { timeout: 20000 }).then(function (d) {
      return ((d.collection || {}).items || []).map(function (it) { var m = (it.data || [])[0] || {}, l = (it.links || [])[0] || {};
        return { title: m.title, date: Date.parse(m.date_created), src: l.href, link: 'https://images.nasa.gov/details/' + encodeURIComponent(m.nasa_id || '') }; })
        .filter(function (r) { return r.src; }).sort(function (a, b) { return b.date - a.date; }).slice(0, 6);
    }));
  }
  function epic() {
    if (E.epic) return E.epic;
    return (E.epic = OS.fetch('https://epic.gsfc.nasa.gov/api/natural', { timeout: 20000 }).then(function (d) {
      var r = (d || [])[d.length - 1]; if (!r) throw new Error('no EPIC images');
      var p = r.date.slice(0, 10).replace(/-/g, '/'), base = 'https://epic.gsfc.nasa.gov/archive/natural/' + p;
      return [{ title: 'Whole Earth from L1, ' + r.date + ' UTC', date: Date.parse(r.date.replace(' ', 'T') + 'Z'), src: base + '/jpg/' + r.image + '.jpg', thumb: base + '/thumbs/' + r.image + '.jpg', link: 'https://epic.gsfc.nasa.gov/' }];
    }));
  }
  function fetched(f) { return f.type === 'rss' ? rss(f.url) : f.type === 'nasa' ? nasa(f.q) : f.type === 'epic' ? epic() : null; }

  // The pictures of one feed, for a satellite now at (lat, lon). Fetched feeds fill their slot when they arrive.
  function feedHtml(f, pos, small, slot) {
    if (f.type === 'img') return figure(f.thumb, f.url, f.label, f.credit);
    if (f.type === 'jma') return figure(jmaUrl(), jmaUrl(), f.label + ', latest', f.credit).replace('<img ', '<img data-jma="0" ');
    if (f.type === 'gibs') { if (!pos) return '<p class="note">' + OS.esc(f.label) + ': shows once its position is known.</p>';
      return figure(gibsUrl(f.layer, pos.lat, pos.lon, f.half, small ? 256 : 512), worldview(pos.lat, pos.lon, f.half), f.label + ' of the ground under it now, ' + day(1), f.credit); }
    var p = fetched(f); if (!p) return '';
    p.then(function (rows) { var el = document.getElementById(slot); if (!el) return;
      el.innerHTML = rows.length ? rows.slice(0, small ? 1 : 3).map(function (r) { return figure(r.thumb || r.src, r.link || r.src, r.title + (r.date ? ' · ' + OS.utc(r.date).slice(0, 10) : ''), f.credit || 'NASA'); }).join('') : '<p class="note">Nothing new in this feed.</p>'; })
      .catch(function (e) { var el = document.getElementById(slot); if (el) el.innerHTML = '<p class="note">' + OS.esc(f.label) + ' could not be read now (' + OS.esc(e.message) + ').</p>'; });
    return '<div id="' + slot + '"><p class="note">Reading ' + OS.esc(f.label) + '…</p></div>';
  }
  var slotN = 0;
  function feedsHtml(e, pos, small) {
    return (e.feeds || []).map(function (f) { return feedHtml(f, pos, small, 'eyeSlot' + (++slotN)); }).join('');
  }
  // a JMA slot not published yet: step back ten minutes, up to an hour
  document.addEventListener('error', function (ev) {
    var t = ev.target; if (!t || t.tagName !== 'IMG' || !t.hasAttribute('data-jma')) return;
    var b = +t.getAttribute('data-jma') + 1; if (b > 6) return; t.setAttribute('data-jma', b); t.src = jmaUrl(b);
  }, true);

  // ---- the live feed under every satellite's card ----
  var live = null;
  function sunlit(c, t) { var s = OS.subsolar(new Date(t)), ang = OS.gc(c.lat, c.lon, s.lat, s.lon) / OS.R_EARTH, r = OS.R_EARTH / (OS.R_EARTH + c.alt);
    return ang < Math.PI / 2 + Math.acos(Math.min(1, r)); }   // in sunlight unless the Earth is between it and the Sun
  function liveRows(i) {
    var s = S(), c = s.geo(s.recOf(i), Date.now()); if (!c) return '<p class="note">No position now.</p>';
    var sl = sunlit(c, Date.now()), gt = OS.here ? OS.gc(OS.here.lat, OS.here.lon, c.lat, c.lon) : null;
    return OS.kv([['Now', OS.utc(Date.now()).slice(11)], ['Over', OS.ll(c.lat, c.lon)], ['Height', OS.num(c.alt) + ' km'], ['Speed', c.v ? OS.num(c.v, 2) + ' km/s · ' + OS.num(c.v * 3600) + ' km/h' : '–'],
      ['Sunlight', sl ? 'in sunlight' : 'in the Earth\'s shadow'], gt != null ? ['From your point', OS.num(gt) + ' km along the ground'] : null]);
  }
  E.attach = function (i) {
    var box = document.getElementById('inspect'), s = S(); if (!box || !s.recOf) return;
    clearInterval(live);
    var nor = s.norad[i], e = E.of(nor), c = s.geo(s.recOf(i), Date.now()), half = c && c.alt > 20000 ? 40 : 6;
    var h = '<div class="eyeFeed"><h5>Live feed</h5><div id="satLive">' + liveRows(i) + '</div>';
    if (e) h += '<h5>' + OS.esc(e.name) + ': its own pictures</h5><p class="note sub">' + OS.esc(e.sees) + ' · ' + OS.esc(e.op) + '</p>' + feedsHtml(e, c, false);
    if (c && (!e || e.g !== 'imager')) h += figure(gibsUrl('VIIRS_NOAA20_CorrectedReflectance_TrueColor', c.lat, c.lon, half, 384), worldview(c.lat, c.lon, half),
      'The ground under it now (NOAA-20 VIIRS mosaic of ' + day(1) + ', not from this satellite)', 'NASA GIBS');
    var links = (e && e.links || []).concat([['https://www.n2yo.com/satellite/?s=' + encodeURIComponent(nor), 'N2YO live tracking'], ['https://www.heavens-above.com/SatInfo.aspx?satid=' + encodeURIComponent(nor), 'Heavens-Above']]);
    h += '<div class="more"><span>Its feeds on other sites</span>' + links.map(function (x) { return OS.link(x[0], x[1]); }).join('') + '</div></div>';
    box.insertAdjacentHTML('beforeend', h);
    live = setInterval(function () { var el = document.getElementById('satLive'); if (!el || box.hidden) { clearInterval(live); return; } el.innerHTML = liveRows(i); }, 1000);
  };
  OS.on('deselect', function () { clearInterval(live); });

  // A catalogue entry: its tracked satellite if there is one, else its own card (Webb, SOHO, DSCOVR).
  E.open = function (k) {
    var e = E.list[k]; if (!e) return; var i = idx(e);
    if (i != null && S().select) { S().select(i); return; }
    clearInterval(live);
    OS.inspect(OS.details({ kind: 'Eyes in space · ' + groupOf(e)[1], color: groupOf(e)[2], title: e.name, sub: e.sees,
      rows: [['Where', e.where || 'not in the tracked list right now'], ['Operated by', e.op]], links: e.links }) + '<div class="eyeFeed"><h5>Its own pictures</h5>' + feedsHtml(e, null, false) + '</div>');
  };
  function groupOf(e) { return GROUPS.filter(function (g) { return g[0] === e.g; })[0]; }

  // ---- the Telescopes tab ----
  OS.tab({ id: 'eyes', label: 'Telescopes', order: 2.5, badge: function () { return String(E.list.length); },
    render: function () {
      var s = S(), tracked = E.list.filter(function (e) { return idx(e) != null; }).length;
      var h = '<div class="card"><h3>Eyes in space</h3><p class="note">' + E.list.length + ' telescopes, Sun watchers, weather and Earth-imaging satellites with public feeds; ' + tracked + ' of them are on the globe now' +
        (s.n ? ' (the rest are at L1 or L2, a million and a half kilometres out, or not in today\'s element sets)' : '') + '. Every one of the ' + (s.n ? OS.num(s.n) : 'tracked') +
        ' satellites has a live feed too: click any of them on the globe for its position, height, speed, sunlight and the ground under it, updated every second.</p>' +
        '<p class="src">Pictures load straight from NASA, NOAA, ESA, EUMETSAT and JMA, newest first. Tap one to open it full size.</p></div>';
      GROUPS.forEach(function (g) {
        var rows = E.list.filter(function (e) { return e.g === g[0]; }); if (!rows.length) return;
        h += '<div class="card"><h3 style="color:' + g[2] + '">' + OS.esc(g[1]) + '</h3><div class="eyeGrid">' + rows.map(function (e) {
          var i = idx(e), pos = i != null && s.lat ? { lat: Math.round(s.lat[i]), lon: Math.round(s.lon[i]) } : null,   // whole degrees: the picture is not fetched again on every redraw
            f = (e.feeds || [])[0];
          return '<div class="eyeTile"><button class="eyeHead" data-eye="' + e.k + '"><b>' + OS.esc(e.name) + '</b><small>' + OS.esc(e.sees) + '</small><small class="w">' + OS.esc(i != null ? 'on the globe · NORAD ' + s.norad[i] : (e.where || 'not tracked now')) + '</small></button>' +
            (f ? feedHtml(f, pos, true, 'eyeTab' + e.k) : '<p class="note">Feeds on its operator\'s site: tap for the links.</p>') + '</div>';
        }).join('') + '</div></div>';
      });
      return h;
    },
    after: function (el) { el.querySelectorAll('[data-eye]').forEach(function (b) { b.onclick = function () { E.open(+b.getAttribute('data-eye')); }; }); } });

  OS.on('sats', function () { OS.feedStatus('eyes', 'ok', { count: E.list.length, from: 'live', note: E.list.filter(function (e) { return idx(e) != null; }).length + ' on the globe; pictures load from each publisher' }); OS.refreshTab(); });
  OS.on('boot', function () { OS.feedStatus('eyes', 'load'); });
})(window.OS);
