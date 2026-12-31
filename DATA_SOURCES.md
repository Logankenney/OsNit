# Data sources

Every feed is public. "Live" feeds are read by your browser directly from the publisher; "collector" feeds are read by
the collector agents in GitHub Actions about every hour and served from `data/`.

| Feed | Publisher | How | Licence and terms |
|---|---|---|---|
| Active satellites (TLE) | CelesTrak GP, `gp.php?GROUP=active` | collector (`tle`), live fallback | Free public data; please cache (CelesTrak asks for no more than one download per update) |
| Satellite catalogue | CelesTrak SATCAT, `satcat.csv` | collector (`satcat`), live fallback | Free public data |
| New in orbit, 30 days | CelesTrak GP, `GROUP=last-30-days` | live, collector fallback (`last30`) | Free public data |
| Vessels (AIS) | Fintraffic Digitraffic Marine | live positions, collector names (`vessels`) | CC BY 4.0, "Source: Fintraffic / digitraffic.fi" |
| Road maintenance trucks | Fintraffic Digitraffic Road, maintenance tracking `routes/latest?domain=all` | live, collector fallback (`trucks`) | CC BY 4.0, "Source: Fintraffic / digitraffic.fi" |
| Street cameras (CCTV) | NYC DOT `webcams.nyctmc.org/api/cameras`; TfL `api.tfl.gov.uk/Place/Type/JamCam`; Caltrans `cwwp2.dot.ca.gov/data/d1..d12/cctv`; Fintraffic `tie.digitraffic.fi/api/weathercam/v1/stations`; LTA `api.data.gov.sg/v1/transport/traffic-images`; state, city and provincial open-data layers and APIs listed under Street cameras below | collector list (`cameras`); pictures live from each publisher | NYC DOT open data with credit; Powered by TfL Open Data (OGL v2); Caltrans public; CC BY 4.0 "Source: Fintraffic / digitraffic.fi"; Singapore Open Data Licence |
| Aircraft (ADS-B) | The OpenSky Network; adsb.lol | collector (`aircraft`) | OpenSky: non-commercial research use with credit; adsb.lol: ODbL |
| Earthquakes | USGS Earthquake Hazards Program | live | US public domain |
| Natural events | NASA EONET v3 | live | US public domain |
| US warnings | NOAA National Weather Service | live | US public domain |
| Space weather | NOAA SWPC (Kp, scales, GOES X-rays, aurora) | live; solar wind collector (`solarwind`) | US public domain |
| Launches | The Space Devs, Launch Library 2 | collector (`launches`), live fallback | Free tier, 15 calls an hour; credit The Space Devs |
| Asteroids | NASA NeoWs | collector (`neo`), live fallback | US public domain; NASA API terms |
| Weather on click | Open-Meteo | live | CC BY 4.0 |
| Place search | Open-Meteo geocoding (GeoNames) | live, only when you search a place | CC BY 4.0 |
| Patents | USPTO Open Data Portal | collector (`patents`), needs `USPTO_ODP_API_KEY` | US public data; USPTO API terms |
| News pulse | The GDELT Project, DOC 2.0 API | collector (`news`) | Free and open with credit; one call every five seconds |
| Map | Natural Earth via world-atlas | bundled | Public domain / ISC |
| Telescope and satellite pictures (Telescopes tab, satellite cards) | NOAA NESDIS STAR (GOES), NOAA SWPC (SUVI), NASA SDO, ESA/NASA SOHO, NASA EPIC (DSCOVR), JMA (Himawari), EUMETSAT (Meteosat), NASA GIBS (VIIRS, MODIS, HLS), ESA/Hubble and ESA/Webb image feeds, NASA Image Library | live: the browser loads each picture from its publisher | NOAA and NASA public domain; ESA/Hubble and ESA/Webb CC BY 4.0; EUMETSAT and JMA free with credit; each picture is credited on its card |

Feeds tried and not used from the browser because they do not allow cross-origin reads: OpenSky, adsb.lol, GDELT,
PatentsView, SWPC solar wind, JPL CAD, GDACS, NASA FIRMS. The collector reads the ones OsNit uses.

## Read by the collector for the integration API

- **USGS earthquakes, M4.5+ in the last day** (`earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson`), public domain. Agent `quakes`.
- **NOAA SWPC planetary K index** (`services.swpc.noaa.gov/products/noaa-planetary-k-index.json`), public domain. Agent `kp`.

## Trucks

There is no open, worldwide feed of commercial freight truck positions: fleet telematics (Samsara, Geotab, Trimble and the
like) are private to each carrier. The open truck fleet OsNit tracks is Finland's road maintenance fleet, whose contractors
must publish their GPS routes through Digitraffic. Truck counts from road sensors (heavy-vehicle classes at TMS stations)
would be a possible later addition. Iowa DOT's snowploughs were added on 2026-12-21; other US state DOTs publish plough
positions the same way and can be added one by one.

## Street cameras

Only official, public traffic camera programmes, published by the agency that runs them for anyone to watch. Private,
unsecured or "found" cameras (Insecam-style lists, default-password devices) are never used. The collector reads each
publisher's camera list; every picture and stream is still loaded by your browser from the publisher, and only https
links are kept.

| Network | List read by the collector | Pictures |
|---|---|---|
| NYC DOT | `webcams.nyctmc.org/api/cameras` | still |
| Transport for London JamCams | `api.tfl.gov.uk/Place/Type/JamCam` | still and 10-second clip |
| Caltrans (12 districts) | `cwwp2.dot.ca.gov/data/dN/cctv/cctvStatusDN.json` | still and HLS |
| ALERTCalifornia (UC San Diego wildfire cameras) | CalOES California Webcams ArcGIS layer | still |
| WSDOT | `data.wsdot.wa.gov` TravelInfoCamerasWeather ArcGIS layer | still |
| Oregon DOT TripCheck | TripCheck_Cameras ArcGIS layer (pictures WSDOT already lists are skipped) | still |
| Seattle DOT | `web.seattle.gov/Travelers/api/Map/Data` | still |
| Iowa DOT | Traffic_Cameras_View ArcGIS layer | still and HLS |
| Maryland SHA CHART | `chartimap1.sha.maryland.gov` Cameras MapServer | HLS |
| DelDOT | `tmc.deldot.gov/json/videocamera.json` | HLS |
| Louisiana DOTD | DOTD_Traffic_Cameras ArcGIS layer | link to 511la.org |
| ALDOT (ALGO Traffic) | `api.algotraffic.com/v4.0/Cameras` (public cameras only) | still and HLS |
| City of Austin | TRANSPORTATION_traffic_cameras ArcGIS layer | still |
| DriveBC | `www.drivebc.ca/api/webcams/` | still |
| City of Toronto | open data CKAN datastore (traffic cameras) | still, with up to 4 directions |
| City of Calgary | `data.calgary.ca` Socrata `k7p9-kppz` | still |
| Québec MTMD | `ws.mapserver.transports.gouv.qc.ca` WFS | link to Québec 511 |
| Fintraffic | `tie.digitraffic.fi/api/weathercam/v1/stations` | still |
| Singapore LTA | `api.data.gov.sg/v1/transport/traffic-images` (links expire, so the page fetches a fresh one) | still |
| Hong Kong Transport Department | `static.data.gov.hk` Traffic_Camera_Locations_En.xml | still |
| NZ Transport Agency | `trafficnz.info/service/traffic/rest/4/cameras/all` | still |
| City of Ottawa (and Ontario MTO cameras in Ottawa) | `traffic.ottawa.ca/service/camera` | still |
| KYTC and TRIMARC (Kentucky) | trafficCamerasCur_Prd ArcGIS layer (https pictures only) | still |
| IDOT (Getting Around Illinois, Travel Midwest, Lake County PASSAGE) | IDOT's camera layer on opendata.arcgis.com | still |
| MoDOT (Missouri) | `traveler.modot.org/timconfig/feed/desktop/StreamingCams2.json` | HLS |
| SDDOT (SD511) | `sd.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson` | still, several views |

Sixteen more 511 systems use the same developer API (`/api/v2/get/cameras`, or `/api/getcameras` for New York) and
need a free developer key from each site. Each turns on when its key is saved as an Actions secret:
`OSNIT_511_GA_KEY` (511ga.org), `_WI_` (511wi.gov), `_AZ_` (az511.com), `_NV_` (nvroads.com), `_ID_` (511.idaho.gov),
`_AK_` (511.alaska.gov), `_NC_` (drivenc.gov), `_AB_` (511.alberta.ca), `_ON_` (511on.ca), `_PE_` (511.gov.pe.ca),
`_YT_` (511yukon.ca), `_NY_` (511ny.org), `_FL_` (fl511.com), `_UT_` (udottraffic.utah.gov), `_NE_` (newengland511.org: Vermont,
New Hampshire, Maine) and `_CT_` (ctroads.org). Two more use their own free keys: `OSNIT_511_TN_KEY` (TDOT SmartWay open data,
tdot.tn.gov) and `OSNIT_511_OH_KEY` (OHGO, publicapi.ohgo.com).

Not included, and why: Hawaii (GoAkamai's camera service answers every request with a server error); Colorado, Indiana,
Kansas, Nebraska and Minnesota (their maps load cameras through a closed site query, not a published list); Taiwan
(its servers refuse connections from outside Taiwan, and its video links are http-only, which an https page cannot play);
Michigan (its old public camera list was taken down); Mexico (no official open camera feed); MoDOT's own CameraStream
links (they refuse other sites; its other 766 streams are included); Kentucky's http-only pictures.

## Close-up map tiles (read by your browser when you zoom in)

| Style | Provider | Terms |
|---|---|---|
| Streets, Dark | Esri World Street Map (Dark is the same map drawn through a canvas filter; browsers without canvas filters get Esri World Dark Gray Canvas, detail to level 16) | No key; Esri, HERE, Garmin, USGS, NRCan, METI, © OpenStreetMap contributors; free for non-commercial use with the credit shown |
| Satellite | Esri World Imagery, with Esri World Boundaries and Places labels | No key; Esri, Vantor, Earthstar Geographics and the GIS user community; credit shown on the map |

All three come from Esri's public ArcGIS Online tile servers (server.arcgisonline.com). Real detail goes to level 19; past that the map enlarges the sharpest tiles. CARTO's basemaps were dropped on 2026-12-21: they now need a key and watermark keyless tiles "API KEY REQUIRED".

## Wider coverage (added 2026-12-21)

| Feed | Provider | How | Terms |
|---|---|---|---|
| Ships, Norwegian waters | Kystverket (Norwegian Coastal Administration) AIS through the BarentsWatch Live AIS API (`live.ais.barentswatch.no/v1/latest/combined`) | collector (agent `vessels_no`), **off until the Actions secrets `BARENTSWATCH_CLIENT_ID` and `BARENTSWATCH_CLIENT_SECRET` hold a free AIS client**. Kystverket's raw TCP stream (153.44.253.27:5631) never answered GitHub Actions; set `KYSTVERKET_TCP=1` to use it from elsewhere | BarentsWatch API terms, Norwegian open data; fishing boats under 15 m and leisure craft under 45 m left out |
| Snowploughs, Iowa (USA) | Iowa DOT AVL feature service (ArcGIS Online) | read live by the page every 2 minutes; agent `trucks_us` keeps a fallback | CC BY 4.0 |

## Worldwide shipping (added 2026-12-21)

| Feed | Provider | How | Terms |
|---|---|---|---|
| Chokepoint transits (daily, about 28 chokepoints) and the busiest ports (about 1,500) | IMF PortWatch public ArcGIS services (`Daily_Chokepoints_Data`, `PortWatch_chokepoints_database`, `PortWatch_ports_database`) | collector (agent `ports`), Shipping tab and two map layers; no key | IMF PortWatch, free with credit. Built from satellite AIS; daily rows are published about weekly and run a few days behind |
| Ships worldwide, latest positions | AISHub data-sharing network (`data.aishub.net/ws.php`) | collector (agent `vessels_world`), **off until the Actions secret `AISHUB_USERNAME` is set** | AISHub terms. Free to members, and membership means feeding AISHub one AIS receiving station |

Why there is no free, keyless live feed of every ship: mid-ocean positions come only from satellite AIS receivers, which
are commercial (Spire, exactEarth/Kpler, ORBCOMM, MarineTraffic, VesselFinder). Open live AIS is published by a few coastal
administrations (Finland and Norway, both used here). aisstream.io, the free worldwide websocket, stops on 31 December
2026 and no longer issues keys, so OsNit does not build on it. Global Fishing Watch (free key, non-commercial) covers
fishing and carrier vessels days behind and is a possible later addition.
