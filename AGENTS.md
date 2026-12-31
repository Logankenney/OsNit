# OsNit agents

## Collector agents (this repository, GitHub Actions)

`collector/run.py` runs each agent in `collector/agents/`; each writes its snapshot in `data/` and its result in
`data/status.json` (shown on the Sources tab). An agent that fails writes `{"status": "unavailable"}` and the others go on.

| Agent | Writes | Reads |
|---|---|---|
| `tle` | `tle-active.txt` | CelesTrak active element sets |
| `satcat` | `satcat-summary.json`, `satcat-meta.json` | CelesTrak SATCAT (totals, operators, regimes, launches per year, sites) |
| `last30` | `last30.json` | CelesTrak, objects launched in the last 30 days |
| `launches` | `launches.json` | Launch Library 2, upcoming and previous |
| `neo` | `neo.json` | NASA NeoWs, 7 days |
| `aircraft` | `aircraft.json` | OpenSky state vectors (worldwide), else adsb.lol within 250 nm of 52 points on every continent |
| `solarwind` | `solarwind.json` | NOAA SWPC real-time solar wind |
| `vessels` | `vessels-meta.json` | Digitraffic vessel metadata |
| `vessels_no` | `vessels-no.json` | Kystverket open AIS stream (Norwegian waters), about 110 s of NMEA decoded by `collector/ais.py` |
| `trucks` | `trucks.json` | Digitraffic road maintenance tracking, latest truck positions |
| `trucks_us` | `trucks-us.json` | Iowa DOT snowplough AVL (public ArcGIS feature service) |
| `cameras` | `cameras.json` | Public street and road cameras from 26 official networks: US state DOTs (CA, WA, OR, IA, MD, DE, LA, AL, KY, IL, MO, SD), ALERTCalifornia, NYC, Seattle, Austin, BC, Toronto, Ottawa, Calgary, Québec, TfL, Fintraffic, Singapore, Hong Kong, New Zealand; 18 more 511 and DOT systems once their free keys are added (`OSNIT_511_<XX>_KEY`) |
| `patents` | `patents.json` | USPTO Open Data Portal (key) |
| `news` | `news.json` | GDELT DOC 2.0 |

## Vela, the AI watch officer (in the page)

`js/vela.js` answers questions from the feeds on the page by fixed rules and names the feed for every answer. It is
labelled "Vela · AI agent", says it is an AI first, and never acts outside the page. Its drawing is `mee/vela.js`.

## The OsNit team in Jarvis

In Jarvis, OsNit is a quarantined sub-department of the Researcher department: a Watch Officer (lead), Orbital,
Maritime, Air Traffic, Natural Hazards, Space Weather, Launch and Near-Earth, Patent and News Pulse analysts, and a
Web Developer who prepares pull requests to this repository. Logan merges every change.
