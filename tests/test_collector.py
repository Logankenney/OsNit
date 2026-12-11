"""Offline tests of the OsNit collector agents: every agent runs against recorded-shape answers (no network), writes the
shape the site reads, and a failing agent writes {"status": ...} without stopping the others.

    python3 -m unittest discover -s tests -v      (from the repository root; stdlib only)
"""
import gzip
import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "collector"))
import run as collector  # noqa: E402
from common import Ctx  # noqa: E402

NOW = datetime(2026, 12, 4, 12, 0, tzinfo=timezone.utc)
L1 = "1 25544U 98067A   26338.50000000  .00016717  00000-0  10270-3 0  9005"
L2 = "2 25544  51.6416 247.4627 0006703 130.5360 325.0288 15.72125391563537"
SATCAT_HEAD = "OBJECT_NAME,OBJECT_ID,NORAD_CAT_ID,OBJECT_TYPE,OPS_STATUS_CODE,OWNER,LAUNCH_DATE,LAUNCH_SITE,DECAY_DATE,PERIOD,INCLINATION,APOGEE,PERIGEE,RCS,DATA_STATUS_CODE,ORBIT_CENTER,ORBIT_TYPE"


def satcat_csv(n=1200):
    rows = [SATCAT_HEAD]
    for i in range(n):
        typ = ["PAY", "DEB", "R/B"][i % 3]
        piece = "A" if i % 3 == 0 else "B"
        rows.append(f"SAT {i},2026-{i % 900 + 1:03d}{piece},{10000 + i},{typ},{'+' if typ == 'PAY' else ''},{'US' if i % 2 else 'PRC'},"
                    f"2026-0{i % 9 + 1}-15,AFETR,{'' if i % 10 else '2026-05-01'},{95 if i % 4 else 1436},53,"
                    f"{550 if i % 4 else 35790},{540 if i % 4 else 35780},,,EA,ORB")
    rows.append('"STARLINK, TEST",2026-200A,99999,PAY,+,US,2026-11-01,AFETR,,95,53,550,540,,,EA,ORB')   # a quoted comma
    return "\n".join(rows) + "\n"


def answers(url, **kw):
    if "GROUP=active" in url:
        return ("\n".join(f"SAT {i}\n{L1}\n{L2}" for i in range(150)) + "\n").encode()
    if "satcat.csv" in url:
        return satcat_csv().encode()
    if "last-30-days" in url:
        return json.dumps([{"OBJECT_NAME": "NEW 1", "OBJECT_ID": "2026-250A", "NORAD_CAT_ID": 66000, "EPOCH": "2026-12-03", "MEAN_MOTION": 15.1}]).encode()
    if "thespacedevs" in url:
        r = {"name": "Falcon 9 | Starlink", "net": "2026-12-05T10:00:00Z", "status": {"abbrev": "Go", "name": "Go for Launch"},
             "launch_service_provider": {"name": "SpaceX"}, "rocket": {"configuration": {"full_name": "Falcon 9 Block 5"}},
             "pad": {"name": "SLC-40", "latitude": "28.56", "longitude": "-80.57", "location": {"name": "Cape Canaveral", "country_code": "USA"}},
             "mission": {"name": "Starlink", "type": "Communications", "orbit": {"abbrev": "LEO"}, "description": "x"}}
        return json.dumps({"results": [r, dict(r, pad={})]}).encode()
    if "neo/rest" in url:
        o = {"name": "(2026 AB)", "id": "1", "is_potentially_hazardous_asteroid": False, "nasa_jpl_url": "https://ssd.jpl.nasa.gov/",
             "estimated_diameter": {"meters": {"estimated_diameter_min": 10, "estimated_diameter_max": 20}},
             "close_approach_data": [{"epoch_date_close_approach": 1764950000000, "miss_distance": {"lunar": "0.8", "kilometers": "300000"}, "relative_velocity": {"kilometers_per_second": "9.1"}}]}
        return json.dumps({"near_earth_objects": {"2026-12-05": [o, dict(o, name="(2026 CD)", close_approach_data=[dict(o["close_approach_data"][0], miss_distance={"lunar": "12", "kilometers": "4600000"})])]}}).encode()
    if "opensky-network.org/api" in url:
        st = [["abc123", "DAL1  ", "United States", 1764850000, 1764850000, -84.4, 33.6, 10000.0, False, 230.0, 90.0, 0.0, None, 10100.0, "7700", False, 0]] * 120
        return json.dumps({"time": 1764850000, "states": st}).encode()
    if "rtsw_wind_1m" in url:   # newest first, several spacecraft per minute; only the active one is live
        return (json.dumps([{"time_tag": "2026-12-04T11:00:30", "active": False, "source": "ACE", "proton_speed": 377.7, "proton_density": 1.0, "proton_temperature": 50000},
                            {"time_tag": "2026-12-04T11:00:00", "active": True, "source": "SOLAR1", "proton_speed": 450.0, "proton_density": 6.0, "proton_temperature": 95000},
                            {"time_tag": "2026-12-04T10:00:00", "active": True, "source": "SOLAR1", "proton_speed": 420.5, "proton_density": 5.1, "proton_temperature": 90000}]) + "\x00\x00").encode()
    if "rtsw_mag_1m" in url:
        return json.dumps([{"time_tag": "2026-12-04T11:00:40", "active": False, "source": "ACE", "bz_gsm": 3.0, "bt": 4.0},
                           {"time_tag": "2026-12-04T11:00:00", "active": True, "source": "SOLAR1", "bz_gsm": -7.5, "bt": 8.0}]).encode()
    if "digitraffic" in url:
        assert kw["headers"]["Accept-Encoding"] == "gzip"
        return gzip.compress(json.dumps([{"mmsi": 230000001, "name": "BALTIC STAR", "shipType": 70, "destination": "HELSINKI", "callSign": "OH1", "imo": 9000001, "draught": 70}]).encode())
    if "gdeltproject" in url:
        return json.dumps({"articles": [{"url": "https://example.org/a", "title": "Satellite launched", "domain": "example.org", "sourcecountry": "United States", "language": "English", "seendate": "20261204T101500Z"},
                                        {"url": "https://example.org/b", "title": "Satellite launched", "domain": "example.org"}]}).encode()
    if "api.uspto.gov" in url:
        assert kw["headers"]["X-API-KEY"] == "test-key"
        return json.dumps({"count": 3, "patentFileWrapperDataBag": [{"applicationMetaData": {"patentNumber": "12345678", "inventionTitle": "Satellite thing", "grantDate": "2026-12-01", "applicantBag": [{"applicantNameText": "ACME"}]}}]}).encode()
    raise OSError("no recorded answer for " + url)


def ctx(env=None, get=answers):
    return Ctx(get=get, env=env or {}, now=NOW, sleep=lambda s: None)


class CollectorTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def load(self, name):
        return json.loads((self.out / name).read_text())

    def test_every_agent_writes_what_the_site_reads(self):
        rep = collector.run(collector.AGENTS, self.out, ctx({"USPTO_ODP_API_KEY": "test-key"}))
        bad = [a for a in rep["agents"] if not a["ok"]]
        self.assertEqual(bad, [])
        self.assertIn("1 25544U", (self.out / "tle-active.txt").read_text())
        s = self.load("satcat-summary.json")
        self.assertEqual(s["totals"]["catalogued"], 1201)
        self.assertIn("99999", self.load("satcat-meta.json")["objects"])
        self.assertEqual(len(s["launches_by_year"]), 30)
        self.assertTrue(all(len(r) == 3 for r in s["launches_by_year"]))
        self.assertTrue(self.load("satcat-meta.json")["objects"])
        self.assertEqual(self.load("last30.json")["objects"][0]["OBJECT_ID"], "2026-250A")
        la = self.load("launches.json")
        self.assertEqual(la["upcoming"][0]["provider"], "SpaceX")
        self.assertIsNone(la["upcoming"][1]["lat"])
        neo = self.load("neo.json")["objects"]
        self.assertEqual([o["ld"] for o in neo], [0.8, 12.0])
        air = self.load("aircraft.json")
        self.assertEqual(len(air["states"][0]), 11)
        self.assertEqual(air["states"][0][10], "7700")
        self.assertEqual(self.load("solarwind.json")["latest"], {"time": "2026-12-04T11:00:00", "speed": 450.0, "density": 6.0, "temperature": 95000.0, "bz": -7.5, "bt": 8.0, "spacecraft": "SOLAR1"})
        self.assertEqual(self.load("vessels-meta.json")["vessels"]["230000001"][0], "BALTIC STAR")
        pat = self.load("patents.json")
        self.assertEqual(pat["status"], "ok")
        self.assertEqual(pat["topics"][0]["items"][0], {"number": "12345678", "title": "Satellite thing", "date": "2026-12-01", "assignees": ["ACME"]})
        news = self.load("news.json")
        self.assertEqual(len(news["topics"][0]["items"]), 1)   # the duplicate headline is dropped
        st = self.load("status.json")
        self.assertEqual([a["agent"] for a in st["agents"]], collector.AGENTS)

    def test_patents_without_a_key_says_so(self):
        rep = collector.run(["patents"], self.out, ctx())
        self.assertEqual(rep["agents"][0]["status"], "needs_key")
        self.assertEqual(self.load("patents.json")["status"], "needs_key")

    def test_a_failing_agent_does_not_stop_the_others(self):
        def broken(url, **kw):
            if "thespacedevs" in url:
                raise OSError("down")
            return answers(url, **kw)
        rep = collector.run(["launches", "neo"], self.out, ctx(get=broken))
        self.assertEqual([a["status"] for a in rep["agents"]], ["unavailable", "ok"])
        self.assertEqual(self.load("launches.json")["status"], "unavailable")

    def test_aircraft_falls_back_to_adsb_lol(self):
        def no_opensky(url, **kw):
            if "opensky" in url:
                raise OSError("403")
            if "adsb.lol" in url:
                return json.dumps({"ac": [{"hex": "a1b2c3", "flight": "UAL1 ", "lat": 40.6, "lon": -73.8, "alt_baro": 3000, "gs": 200, "track": 45, "baro_rate": -500, "squawk": "1200"},
                                          {"hex": "ffffff", "lat": 40.7, "lon": -73.9, "alt_baro": "ground"}]}).encode()
            return answers(url, **kw)
        collector.run(["aircraft"], self.out, ctx(get=no_opensky))
        air = self.load("aircraft.json")
        self.assertIn("adsb.lol", air["source"])
        rows = {r[0]: r for r in air["states"]}
        self.assertEqual(rows["a1b2c3"][5], 914)
        self.assertTrue(rows["ffffff"][6])

    def test_no_secret_is_written(self):
        collector.run(["patents"], self.out, ctx({"USPTO_ODP_API_KEY": "test-key"}))
        for p in self.out.iterdir():
            self.assertNotIn("test-key", p.read_text())


if __name__ == "__main__":
    unittest.main()
