# OsNit integration API, version 1

OsNit publishes what it knows as static JSON, rebuilt at every collector run (about every hour, and on every
push to `main`). GitHub Pages serves it to any origin. There is no key, no account and nothing to install, and the API
is read-only by construction: it is files, so nothing can be sent to it.

Base: `https://logankenney.github.io/OsNit/`

| Endpoint | What it holds |
|---|---|
| `data/api/v1/index.json` | What exists: every feed with its file, status, age, rows, publisher and licence |
| `data/api/v1/events.json` | One normalized list of things that happened or are about to, priority first |
| `data/api/v1/brief.json` | Counts by level and kind, feed health, and the lines to read first |
| `data/status.json` | Each collector agent's result at the last run |
| `data/<file>` | The raw snapshot of each feed, listed in the index |

## The contract

1. Inside version 1, fields are only ever **added**. Read the fields you know and ignore the rest.
2. A change that removes or renames a field, or changes what one means, becomes **version 2** in `data/api/v2/`, and
   version 1 stays served.
3. `version` is `major.minor`. Check the major number; the minor number rises when fields are added.
4. Times are ISO 8601 UTC with a `Z`. Coordinates are decimal degrees, WGS 84, and `null` when an event has no place.
5. An event's `id` is stable for the same thing across runs, so a consumer can remember what it has already handled.

## An event (`events.json` → `events[]`)

| Field | Meaning |
|---|---|
| `id` | 16 hex characters, stable across runs for the same thing |
| `kind` | `earthquake`, `geomagnetic`, `solar_wind`, `aircraft_emergency`, `launch`, `near_earth_object`, `orbit`, `patent`, `news`, `shipping`, `collector` |
| `level` | `hi` (priority), `md` (watch), `lo` (routine) |
| `time` | When it happened, or will (launches and close approaches are in the future) |
| `title`, `detail` | Plain text |
| `lat`, `lon` | Numbers, or `null` |
| `source` | The publisher of the fact |
| `feed` | The OsNit feed it came through (an `id` in the index) |
| `url` | An `https` link to the publisher, or empty |

### How levels are set (fixed rules, no model)

| Kind | `hi` | `md` | `lo` |
|---|---|---|---|
| `earthquake` (M4.5+, last 24 h) | M6.0+ or a USGS tsunami flag | M5.0 to M5.9 | below M5.0 |
| `geomagnetic` | Kp 5 or more (G1+) | Kp 4 to 4.9 | below Kp 4 |
| `solar_wind` | 600 km/s or more **and** Bz −10 nT or lower | either one | neither |
| `aircraft_emergency` | | squawk 7500, 7600 or 7700 in the snapshot | |
| `launch` (within 72 h) | | within 24 h | later |
| `near_earth_object` | | inside 1 lunar distance | inside 5, or classed potentially hazardous |
| `shipping` (IMF PortWatch chokepoint, at least 5 transits a day) | | transits down 30% or more (last 7 days against the 28 before) | down or up 15% or more |
| `orbit`, `patent`, `news` | | | always |
| `collector` | | | a feed that is stale or unavailable this run |

## A feed (`index.json` → `feeds[]`)

`id`, `title`, `file`, `url`, `format` (`json` or `text`), `status` (`ok`, `stale`, `unavailable`, `needs_key`,
`missing`), `stale` (true when the file is the last good copy because the publisher did not answer in time), `built`,
`rows`, `bytes`, `publisher`, `licence`, `agent`.

Respect each feed's licence when you reuse its data. Several ask for credit; OpenSky's is research and non-commercial.

## Reading it

```sh
curl -s https://logankenney.github.io/OsNit/data/api/v1/events.json
```

```python
import json, urllib.request
ev = json.load(urllib.request.urlopen("https://logankenney.github.io/OsNit/data/api/v1/events.json"))
for e in ev["events"]:
    if e["level"] == "hi":
        print(e["time"], e["kind"], e["title"])
```

## Jarvis

Inside Jarvis the reader is `tools/osnit_feed.py`. OsNit is a quarantined Jarvis project: the reader only previews
until Logan releases the quarantine in writing, and nothing of Jarvis is ever published here. Data flows one way, out
of OsNit.

## Use

For information and research. AIS and ADS-B positions are self-reported and can be late, wrong or spoofed. Headlines
are leads, not verified facts. Not for navigation, safety-of-life or emergency decisions.
