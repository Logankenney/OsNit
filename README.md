# OsNit

**Open-source observational intelligence: the planet, live, from public data.** https://logankenney.github.io/OsNit/

One board for what can be observed about the Earth right now: every active satellite moving in real time and how space
is used, ships on open AIS, road maintenance trucks, public street cameras, aircraft, earthquakes, storms, wildfires and volcanoes, space weather and the aurora,
the launch manifest, asteroid close approaches, new patents in the technologies that watch the Earth, and the news
pulse. On a 3D globe with a written situation brief, and Vela, an AI watch officer that answers from the page and
names the source of every answer.

> **Quarantined.** OsNit is a quarantined project of Jarvis, Logan's agent system. See [QUARANTINE.md](QUARANTINE.md).

## What it shows

| Tab | What | Source |
|---|---|---|
| Brief | PRIORITY, WATCH and ROUTINE findings from every feed, each naming its feed; what changed since your last visit | all |
| Space | ~13,000 active satellites by class (Starlink, OneWeb, Kuiper, Chinese LEO, stations, navigation, weather, imaging, comms, military, science); orbit regimes, operators, launches per year, launch sites, new objects; ISS | CelesTrak GP and SATCAT, SGP4 (satellite.js) |
| Telescopes | 42 space telescopes, Sun watchers, weather and Earth-imaging satellites and crewed stations with their latest pictures (Hubble, Webb, SDO, SOHO, DSCOVR, GOES, Himawari, Meteosat, VIIRS, MODIS, Landsat, Sentinel-2) and links to what they are observing now. Every satellite's card also has a live feed: position, height, speed and sunlight each second and the ground under it | NOAA, NASA, ESA, EUMETSAT, JMA |
| Maritime | Live ships on the Finnish and Norwegian coastal AIS networks with type, status, speed and destination; worldwide once an AISHub account is added | Fintraffic Digitraffic, Kystverket, AISHub |
| Shipping | Daily transits through about 28 world chokepoints (Suez, Panama, Hormuz, Malacca...) with the change on the month before, and the world's busiest ports | IMF PortWatch |
| Trucks | Live road maintenance trucks in Finland (snowploughs, salting and sanding trucks, graders, inspection vans) with their task, heading and last route | Fintraffic Digitraffic |
| Cameras | About 23,500 public street and road cameras from 26 official networks, most in the US and Canada (state DOTs, cities, 511 systems, ALERTCalifornia wildfire cameras, TfL, Fintraffic, Singapore, Hong Kong, New Zealand): the live picture or live stream of any camera, a fly-to list of camera areas, and camera names on the street-level map. Eighteen more 511 and DOT systems switch on when their free developer keys are added | State DOTs, cities, 511 systems, transport agencies |
| Air | An ADS-B snapshot with emergency squawks flagged | The OpenSky Network, else adsb.lol |
| Earth | M2.5+ earthquakes (7 days), open natural events, US extreme and severe warnings | USGS, NASA EONET, NWS |
| Space weather | Kp, NOAA R/S/G scales, X-ray flares, solar wind, aurora oval | NOAA SWPC |
| Launches | The manifest with a countdown, pads and recent results | Launch Library 2 |
| Asteroids | Close approaches in the next 7 days | NASA NeoWs |
| Patents | New US grants in seven watched technologies | USPTO Open Data Portal (needs a key) |
| News pulse | World coverage of the watched topics, last 24 h | GDELT |
| Sources | Every feed's status, licence and age; each collector agent's last run | all |

Click anywhere on the globe for point intelligence (sun, weather, satellites overhead, the next ISS pass, nearest quake,
vessel and aircraft), or press **What is over me?**

## On your phone, and shared

- **Install it.** OsNit is an installable web app: on a phone use *Add to Home Screen*, on a desktop the install icon in
  the address bar. It opens in its own window, and with no network it opens with the last data your device saw.
- **Share what you see.** The address bar always holds the view (`#ll=lat,lon,zoom&tab=..&sat=NORAD&pt=lat,lon`).
  Press **Share** (or `S`) and the link opens the same place, tab, satellite and point on any device.
- **Search places too.** Type a town, port or country (or `place: Paris`) as well as a satellite, NORAD id, ship, MMSI,
  flight or `lat,lon`. Places come from Open-Meteo's free geocoder.
- **Priority alerts.** Press **Alerts** and every new PRIORITY line of the brief (M6+ quakes, tsunami flags, geomagnetic
  storms, X flares, extreme warnings) raises a notice, and a system notification when the tab is in the background.
  Checked in your browser only.
- **Keyboard.** Press `?` for the shortcuts: `/` search, `[` `]` tabs, `+` `-` zoom, `R` rotate, `M` map style,
  `L` what is over me, `V` Vela.
- **Phones and tablets** get a Layers drawer, one sideways-scrolling row of tabs that stays in reach, and a bigger globe.

## How it works

A static site (no build step, no framework, no tracking) plus **collector agents** (`collector/agents/*.py`, Python
stdlib) that GitHub Actions runs about every hour to read the feeds a browser cannot (no CORS, or a key) and write
snapshots in `data/`. Everything else is read live by your browser. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
[DATA_SOURCES.md](DATA_SOURCES.md) and [AGENTS.md](AGENTS.md).

## Integration API

OsNit also publishes what it knows as data, for other systems to read: `data/api/v1/index.json` (every feed and its
health), `events.json` (one normalized, levelled list of events) and `brief.json`. Static JSON, open to any origin,
read-only, versioned. See [docs/API.md](docs/API.md), or the API tab on the site.

## When a publisher is slow

Every collector agent has a time budget and the whole run stops itself after 13 minutes. An agent that fails keeps the
last published copy of its files, marked `stale`, so one publisher's bad hour does not blank a panel or cancel a build.

```
python3 collector/run.py                  # write data/ (needs the network)
python3 -m http.server 8000               # then open http://localhost:8000
python3 -m unittest discover -s tests     # offline collector tests
```

## Deploying

`main` is published by `.github/workflows/pages.yml` (Settings, Pages, Source: GitHub Actions). Every change comes as a
pull request; `checks.yml` and `mee-check.yml` run on it. Optional Actions secrets: `USPTO_ODP_API_KEY` (patents),
`NASA_API_KEY`, `OPENSKY_CLIENT_ID` and `OPENSKY_CLIENT_SECRET`. See [SECURITY.md](SECURITY.md).

## Use

For information and research. Positions can be late, wrong or spoofed; AIS and ADS-B are self-reported. Not for
navigation, safety-of-life or emergency decisions: use the official services.

Vela's drawing (`mee/vela.js`) is published from Jarvis and checked by `mee-check.yml`; change it in Jarvis, not here.
