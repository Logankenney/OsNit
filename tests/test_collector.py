"""Offline tests of the OsNit collector agents: every agent runs against recorded-shape answers (no network), writes the
shape the site reads, and a failing agent writes {"status": ...} without stopping the others.

    python3 -m unittest discover -s tests -v      (from the repository root; stdlib only)
"""
import gzip
import json
import sys
import tempfile
import unittest
import urllib.parse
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
    if "maintenance/v1/tracking/routes/latest" in url:
        assert kw["headers"]["Accept-Encoding"] == "gzip"
        line = [[24.9 + i / 100, 60.2 + i / 200, 0.0] for i in range(30)]
        return gzip.compress(json.dumps({"type": "FeatureCollection", "features": [
            {"type": "Feature", "geometry": {"type": "LineString", "coordinates": line},
             "properties": {"id": 901, "time": "2026-12-04T11:58:00Z", "tasks": ["SALTING", "PLOUGHING_AND_SLUSH_REMOVAL"], "direction": 87.4, "domain": "state-roads"}},
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": [25.47, 65.01]},
             "properties": {"id": 902, "time": "2026-12-04T11:40:00Z", "tasks": [], "direction": None, "domain": "autori-oulu"}},
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": []}, "properties": {"id": 903}}]}).encode())
    cam_layers = ("CalOES", "TravelInfoCameras", "TripCheck", "Traffic_Cameras_View", "CHART", "DOTD", "trafficCamerasCur_Prd", "TRANSPORTATION_traffic")
    if "/query?" in url and any(k in url for k in cam_layers):   # the state open-data layers the cameras agent reads
        assert "outSR=4326" in url
        a = {"CalOES": {"Camera_ID": "antelopemtn", "Location": "Antelope Mtn. (Lassen) 1", "County": "lassen", "CameraType": "ALERTCalifornia",
                        "Thumbnail_Url": "https://cameras.alertcalifornia.org/public-camera-data/Axis-AntelopeMtn/latest-frame.jpg", "Webcam_URL": "https://cameras.alertcalifornia.org/?id=Axis-AntelopeMtn"},
             "TravelInfoCameras": {"OBJECTID": 1001, "CameraTitle": "I-5 at Interstate Bridge SB", "ImageURL": "https://www.tripcheck.com/RoadCams/cams/I-5%20Bridge%20SB%20North_pid4676.jpg", "CompassDirection": "S"},
             "TripCheck": {"attributes_title": "I-5 Bridge", "attributes_route": "I-5 ", "attributes_filename": "https://tripcheck.com/RoadCams/cams/I-5 Bridge SB North_pid4676.jpg", "attributes_publishedImageId": 4676},
             "Traffic_Cameras_View": {"COMMON_ID": "AMTV02", "Desc_": "AM - I-35 @ MM 104.3", "REGION": "Ames", "ImageURL": "https://atmsqf.iowadot.gov/SNAPSHOTS/PUBLIC/Metro/amtv02hd.jpeg", "VideoURL": "https://video.iowadot.gov/hls/ames/amtv02lb/playlist.m3u8"},
             "CHART": {"ID": "0000309302", "location": "I-95N AT I-695", "hlsurl": "https://strmr5.sha.maryland.gov/rtplive/0000309302/playlist.m3u8", "CCTVPublicURL": "https://chart.maryland.gov/Video/GetVideo/0000309302"},
             "DOTD": {"Id": "LADOTD--100", "Name": "I-20 at I-220", "RoadwayName": "I-20", "Url": "https://511la.org/map/Cctv/100--1", "VideoUrl": "http://insecure.example/x.m3u8", "Status": "Enabled"},
             "trafficCamerasCur_Prd": {"OBJECTID": 7, "name": "CCTV05161", "status": "Online", "county": "Jefferson", "description": "I-71 at Old Brownsboro Rd", "snapshot": "https://www.trimarc.org/images/milestone/CCTV_05_71_0103.jpg"},
             "TRANSPORTATION_traffic": {"CAMERA_ID": 229, "LOCATION_NAME": " BEN WHITE BLVD  / LAMAR BLVD", "SCREENSHOT_ADDRESS": "https://cctv.austinmobility.io/image/229.jpg", "CAMERA_STATUS": "TURNED_ON"}}
        attrs = next(v for k, v in a.items() if k in url)
        return json.dumps({"features": [{"attributes": attrs, "geometry": {"x": -100.5, "y": 40.25}}], "exceededTransferLimit": False}).encode()
    if "api.algotraffic.com/v4.0/Cameras" in url:
        loc = {"latitude": 33.5, "longitude": -86.8, "city": "Birmingham", "displayRouteDesignator": "I-20", "displayCrossStreet": "17th St"}
        return json.dumps([{"id": 1574, "location": loc, "accessLevel": "Public", "snapshotImageUrl": "https://api.algotraffic.com/v4/Cameras/1574/snapshot.jpg",
                            "playbackUrls": {"hls": "https://cdn3.wowza.com/x/playlist.m3u8"}, "permLink": "https://www.algotraffic.com?cameraId=1574"},
                           {"id": 9, "location": loc, "accessLevel": "FirstResponder", "snapshotImageUrl": "https://api.algotraffic.com/v4/Cameras/9/snapshot.jpg"}]).encode()
    if "traffic.ottawa.ca/service/camera" in url:
        return json.dumps({"cameras": [{"cameraOwner": "MTO", "latitude": 45.349, "longitude": -75.79, "name": "(MTO) Hwy 417 near Pinecrest Rd", "camera_number": 2009, "id": 158}]}).encode()
    if "opendata.arcgis.com/datasets/8a885da23dfb46caaa1827ad920fb5b1_0.geojson" in url:
        f = lambda i, img, old: {"properties": {"OBJECTID": i, "CameraLocation": "I-39 Abe Lincoln Bridge North", "CameraDirection": "N", "SnapShot": img, "TooOld": old,
                                                "ImgPath": "https://travelmidwest.com/showCamera?id=IL-IDOTD4-3001&direction=N"}, "geometry": {"type": "Point", "coordinates": [-89.07, 41.33]}}
        return json.dumps({"features": [f(1, "https://cctv.travelmidwest.com/snapshots/IL-1.jpg", "false"), f(2, "https://cctv.travelmidwest.com/snapshots/IL-2.jpg", "true")]}).encode()
    if "traveler.modot.org/timconfig/feed/desktop/StreamingCams2.json" in url:
        return json.dumps([{"location": "100_@_S_Boyle_Ave", "x": -90.254, "y": 38.6272, "html": "https://6ae605e8ad364.streamlock.net/live/100.stream/playlist.m3u8", "err": False},
                           {"location": "I-29 NB At 64th St", "x": -94.6, "y": 39.2, "html": "https://traveler.modot.org/tisvc/api/Tms/CameraStream/M029", "err": False}]).encode()
    if "sd.cdn.iteris-atis.com/geojson" in url:
        return json.dumps({"features": [{"geometry": {"type": "Point", "coordinates": [-97.06, 44.95]}, "properties": {"mrm": "179", "route": "I-29", "name": "Watertown North",
                           "cameras": [{"image": "https://sd.cdn.iteris-atis.com/camera_images/CSDATY/1/latest.jpg"}, {"image": "https://sd.cdn.iteris-atis.com/camera_images/CSDATY/0/latest.jpg"}]}}]}).encode()
    if "drivebc.ca/api/webcams" in url:
        return json.dumps([{"id": 543, "name": "Campbell River - W", "region_name": "Vancouver Island", "is_on": True, "should_appear": True, "location": {"type": "Point", "coordinates": [-125.282994, 50.013911]}},
                           {"id": 544, "name": "Off", "is_on": False, "should_appear": True, "location": {"coordinates": [-125, 50]}}]).encode()
    if "web.seattle.gov/Travelers" in url:
        return json.dumps({"Features": [{"PointCoordinate": [47.5611, -122.3867], "Cameras": [{"Id": "CMR-0038", "Description": "42nd Ave SW & SW Alaska St", "ImageUrl": "42_SW_Alaska.jpg", "Type": "sdot"},
                                                                                   {"Id": "SR99", "Description": "SR-99", "ImageUrl": "099vc03415.jpg", "Type": "wsdot"}]}]}).encode()
    if "datastore/dump/824d2986" in url:
        return ('_id,REC_ID,IMAGEURL,REFURL1,DIRECTION1,MAINROAD,CROSSROAD,geometry\n'
                '1,8035,https://opendata.toronto.ca/transportation/tmc/rescucameraimages/CameraImages/loc8035.jpg,http://opendata.toronto.ca/transportation/tmc/rescucameraimages/ComparisonImages/loc8035n.jpg,North,CARLTON ST,CHURCH ST,"{""type"": ""Point"", ""coordinates"": [-79.3792, 43.6619]}"\n').encode()
    if "data.calgary.ca/resource/k7p9-kppz" in url:
        return json.dumps([{"camera_url": {"url": "https://trafficcam.calgary.ca/loc0.jpg", "description": "Camera 1"}, "quadrant": "SW/SE", "camera_location": "Glenmore Trail / Macleod Trail S", "point": {"type": "Point", "coordinates": [-114.07, 50.99]}}]).encode()
    if "ws.mapserver.transports.gouv.qc.ca" in url:
        assert "EPSG%3A4326" in url
        return json.dumps({"features": [{"id": 3887, "properties": {"IDEcamera": "3887", "DescriptionLocalisationEn": "Route 289 at chemin du Mont-Bleu", "NomRegionDiffusion": "Bas-Saint-Laurent",
                                                                     "URL_FLUX_DONNEE": "https://www.quebec511.info/Carte/Fenetres/FenetreVideo.html?id=3887"}, "geometry": {"type": "Point", "coordinates": [-69.39384, 47.54148]}}]}).encode()
    if "tmc.deldot.gov/json/videocamera.json" in url:
        return json.dumps({"videoCameras": [{"id": "KCAM001", "title": "DE 1 @ MILFORD NECK RD", "county": "Kent", "lat": 38.99, "lon": -75.45, "enabled": True, "status": "Active",
                                              "urls": {"m3u8": "http://video.deldot.gov:1935/live/KCAM001.stream/playlist.m3u8", "m3u8s": "https://video.deldot.gov:443/live/KCAM001.stream/playlist.m3u8"}}]}).encode()
    if "Traffic_Camera_Locations_En.xml" in url:
        return (b'<?xml version="1.0" encoding="UTF-8"?><image-list><image><key>H429F</key><district>Southern</district><description>Aberdeen Praya Road near Fish Market [H429F]</description>'
                b'<latitude>22.24845</latitude><longitude>114.1505</longitude><url>https://tdcctv.data.one.gov.hk/H429F.JPG</url></image></image-list>')
    if "trafficnz.info/service/traffic/rest/4/cameras/all" in url:
        cam = '<camera><id>{}</id><name>SH1 Tinwald</name><imageUrl>/camera/{}.jpg</imageUrl><viewUrl>/camera/view/{}</viewUrl><latitude>-43.9</latitude><longitude>171.7</longitude><offline>{}</offline><region><id>11</id><name>Canterbury</name></region></camera>'
        return ('<response>' + cam.format(714, 714, 714, "false") + cam.format(715, 715, 715, "true") + '</response>').encode()
    if "511ga.org/api/v2/get/cameras" in url:
        assert "key=ga-key" in url
        return json.dumps([{"Id": 186, "Roadway": "SR154", "Location": "GDOT-0054: SR154 W at Stanton Rd", "Latitude": 33.698067, "Longitude": -84.44784,
                            "Views": [{"Id": 186, "Url": "https://511ga.org/map/Cctv/186", "Status": "Enabled"}, {"Id": 187, "Url": "https://511ga.org/map/Cctv/187", "Status": "Disabled"}]}]).encode()
    if "weathercam/v1/stations" in url:
        assert kw["headers"]["Accept-Encoding"] == "gzip"
        return gzip.compress(json.dumps({"type": "FeatureCollection", "features": [
            {"type": "Feature", "id": "C01503", "geometry": {"type": "Point", "coordinates": [23.99616, 60.05374, 0]},
             "properties": {"id": "C01503", "name": "kt51_Inkoo", "collectionStatus": "GATHERING", "presets": [{"id": "C0150301", "inCollection": True}, {"id": "C0150302", "inCollection": True}]}},
            {"type": "Feature", "id": "C09999", "geometry": {"type": "Point", "coordinates": [25.0, 61.0, 0]},
             "properties": {"id": "C09999", "name": "vt4_Oulu", "collectionStatus": "REMOVED_TEMPORARILY", "presets": [{"id": "C0999901"}]}}]}).encode())
    if "webcams.nyctmc.org/api/cameras" in url:
        return json.dumps([{"id": "4f8c", "name": "Central Park West @ 65 St", "latitude": 40.771797, "longitude": -73.979217, "area": "Manhattan", "isOnline": "true",
                            "imageUrl": "https://webcams.nyctmc.org/api/cameras/4f8c/image"},
                           {"id": "dead", "name": "Offline", "latitude": 40.7, "longitude": -73.9, "area": "Queens", "isOnline": "false", "imageUrl": ""}]).encode()
    if "api.tfl.gov.uk/Place/Type/JamCam" in url:
        props = [{"key": "available", "value": "true"}, {"key": "imageUrl", "value": "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00002.00865.jpg"},
                 {"key": "videoUrl", "value": "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00002.00865.mp4"}, {"key": "view", "value": "West"}]
        return json.dumps([{"id": "JamCams_00002.00865", "commonName": "A406 Billet Upass E", "lat": 51.60067, "lon": -0.01594, "additionalProperties": props}]).encode()
    if "cwwp2.dot.ca.gov/data/d7/" in url:
        c = {"index": "1", "inService": "true", "location": {"district": "7", "locationName": "I-110 : (196) Avenue 26 Off Ramp", "nearbyPlace": "Cypress Park", "longitude": "-118.2215", "latitude": "34.0837"},
             "imageData": {"streamingVideoURL": "https://wzmedia.dot.ca.gov/D7/CCTV-196.stream/playlist.m3u8",
                           "static": {"currentImageURL": "https://cwwp2.dot.ca.gov/data/d7/cctv/image/i110196avenue26offramp/i110196avenue26offramp.jpg"}}}
        return json.dumps({"data": [{"cctv": c}, {"cctv": dict(c, index="2", inService="false")}]}).encode()
    if "cwwp2.dot.ca.gov" in url:
        raise OSError("district file missing")
    if "api.data.gov.sg/v1/transport/traffic-images" in url:
        return json.dumps({"items": [{"timestamp": "2026-12-04T20:00:00+08:00", "cameras": [{"camera_id": "2701", "image": "https://images.data.gov.sg/api/traffic-images/2026/12/x.jpg",
                                                                                                "location": {"latitude": 1.447, "longitude": 103.7716}}]}]}).encode()
    if "AVL_Direct_View" in url:
        assert "f=geojson" in url and "outSR=4326" in url
        return json.dumps({"type": "FeatureCollection", "features": [
            {"type": "Feature", "geometry": {"type": "Point", "coordinates": [-93.61, 41.59]},
             "properties": {"LABEL": "A32541", "HEADING": 271.0, "VELOCITY": 31.0, "LOGDT": 1764849600000, "ACTIVE_MATERIAL": "Salt Brine", "ROUTE_NAME": "I-35 N",
                            "GARAGE_NAME": "Ames", "FRONTPLOWSTATE": 1, "SOLIDRATE": 0, "LIQUIDRATE": 40, "AIRTEMP": 28.0, "ROADTEMP": 30.0}},
            {"type": "Feature", "geometry": None, "properties": {"LABEL": "NOPOS"}}]}).encode()
    if "Daily_Chokepoints_Data" in url:
        assert "year >= 2026" in urllib.parse.unquote_plus(url)
        rows = [{"attributes": {"date": 1700000000000, "portid": "chokepoint1", "n_total": 999}}]   # too old: left out
        for i in range(40):   # Suez: 60 a day, then 30 a day for the last week; Panama: steady 35
            t = 1792454400000 + i * 86400000   # 2026-10-20 onwards
            rows.append({"attributes": {"date": t, "portid": "chokepoint1", "portname": "Suez Canal", "n_total": 30 if i >= 33 else 60, "n_tanker": 10,
                                        "n_container": 8, "n_dry_bulk": 9, "n_cargo": 20, "capacity": 900000.4}})
            rows.append({"attributes": {"date": t, "portid": "chokepoint2", "portname": "Panama Canal", "n_total": 35, "n_tanker": 5, "n_container": 12,
                                        "n_dry_bulk": 8, "n_cargo": 30, "capacity": 1200000}})
        return json.dumps({"features": rows}).encode()
    if "PortWatch_chokepoints_database" in url:
        return json.dumps({"features": [{"attributes": {"portid": "chokepoint1", "portname": "Suez Canal", "lat": 30.6, "lon": 32.3}},
                                        {"attributes": {"portid": "chokepoint2", "portname": "Panama Canal", "lat": 9.1, "lon": -79.7}}]}).encode()
    if "PortWatch_ports_database" in url:
        return json.dumps({"features": [{"attributes": {"portid": "port1", "portname": "Rotterdam", "ISO3": "NLD", "lat": 51.95, "lon": 4.14, "vessel_count_total": 30000,
                                                        "vessel_count_container": 9000, "vessel_count_tanker": 8000, "vessel_count_dry_bulk": 2000}},
                                        {"attributes": {"portid": "port2", "portname": "Singapore", "ISO3": "SGP", "lat": 1.26, "lon": 103.84, "vessel_count_total": 90000}},
                                        {"attributes": {"portid": "port3", "portname": "Nowhere", "lat": None, "lon": None}}]}).encode()
    if "id.barentswatch.no/connect/token" in url:
        form = urllib.parse.parse_qs(kw["data"].decode())
        assert form == {"grant_type": ["client_credentials"], "client_id": ["me@example.org:osnit"], "client_secret": ["bw-secret"], "scope": ["ais"]}, form
        return json.dumps({"access_token": "tok123", "expires_in": 3600, "token_type": "Bearer"}).encode()
    if "live.ais.barentswatch.no/v1/latest/combined" in url:
        assert kw["headers"]["Authorization"] == "Bearer tok123" and "modelType=Full" in url
        return json.dumps([{"mmsi": 257000001, "latitude": 60.39, "longitude": 5.32, "speedOverGround": 11.3, "courseOverGround": 182.5, "trueHeading": 180,
                            "navigationalStatus": 0, "name": "NORDLYS ", "shipType": 60, "destination": "BERGEN", "callSign": "LHAB", "imoNumber": 9000002, "draught": 5.8},
                           {"mmsi": 257000002, "latitude": None, "longitude": 5.0}]).encode()
    if "data.aishub.net" in url:
        assert "username=test-user" in url
        return json.dumps([{"ERROR": False, "FORMAT": "HUMAN", "RECORDS": 2},
                           [{"MMSI": 636019825, "TIME": "2026-12-04 11:59:00 GMT", "LONGITUDE": -79.9, "LATITUDE": 9.3, "COG": 360, "SOG": 12.4, "HEADING": 511,
                             "NAVSTAT": 0, "IMO": 9811000, "NAME": "EVER TEST ", "CALLSIGN": "D5AB", "TYPE": 71, "DRAUGHT": 14.2, "DEST": "BALBOA"},
                            {"MMSI": 1, "LONGITUDE": 181, "LATITUDE": 91}]]).encode()
    if "digitraffic" in url:
        assert kw["headers"]["Accept-Encoding"] == "gzip"
        return gzip.compress(json.dumps([{"mmsi": 230000001, "name": "BALTIC STAR", "shipType": 70, "destination": "HELSINKI", "callSign": "OH1", "imo": 9000001, "draught": 70}]).encode())
    if "earthquake.usgs.gov" in url:
        return json.dumps({"features": [{"id": "us1", "properties": {"mag": 6.24, "place": "100 km S of Somewhere", "time": 1764846000000, "tsunami": 1, "url": "https://earthquake.usgs.gov/earthquakes/eventpage/us1"}, "geometry": {"coordinates": [142.1234, -5.5, 35.02]}},
                                        {"id": "us2", "properties": {"mag": 4.7, "place": "Elsewhere", "time": 1764842000000, "tsunami": 0, "url": ""}, "geometry": {"coordinates": [10.0, 20.0, None]}}]}).encode()
    if "noaa-planetary-k-index" in url:   # the 2026 object rows; the old header-row shape is covered in its own test
        return json.dumps([{"time_tag": "2026-12-04T06:00:00", "Kp": 3.33}, {"time_tag": "2026-12-04T09:00:00", "Kp": 5.67}]).encode()
    if "gdeltproject" in url:
        return json.dumps({"articles": [{"url": "https://example.org/a", "title": "Satellite launched", "domain": "example.org", "sourcecountry": "United States", "language": "English", "seendate": "20261204T101500Z"},
                                        {"url": "https://example.org/b", "title": "Satellite launched", "domain": "example.org"}]}).encode()
    if "api.uspto.gov" in url:
        assert kw["headers"]["X-API-KEY"] == "test-key"
        return json.dumps({"count": 3, "patentFileWrapperDataBag": [{"applicationMetaData": {"patentNumber": "12345678", "inventionTitle": "Satellite thing", "grantDate": "2026-12-01", "applicantBag": [{"applicantNameText": "ACME"}]}}]}).encode()
    raise OSError("no recorded answer for " + url)


# Recorded lines from an open AIS feed: a position (type 1), a two-part voyage report (type 5) for the same ship,
# a class B position (type 18) behind a Kystverket tag block, and noise the decoder must skip.
AIS_LINES = "\r\n".join([
    "!AIVDM,1,1,,B,177KQJ5000G?tO`K>RA1wUbN0TKH,0*5C",
    "!AIVDM,2,1,1,A,55?MbV02;H;s<HtKR20EHE:0@T4@Dn2222222216L961O5Gf0NSQEp6ClRp8,0*1C",
    "!AIVDM,2,2,1,A,88888888880,2*25",
    "\\s:2573345,c:1734567890*0A\\!BSVDM,1,1,,B,B52K>;h00Fc>jpUlNV@ikwpUoP06,0*4C",
    "$GPGGA,garbage", "!AIVDM,1,1,,A,###,0*00"]) + "\r\n"


def ais_stream(host, port, seconds, **kw):
    assert port == 5631 and seconds >= 20
    return AIS_LINES.encode()


def ctx(env=None, get=answers, stream=ais_stream):
    return Ctx(get=get, env=env or {}, now=NOW, sleep=lambda s: None, stream=stream)


class CollectorTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.out = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def load(self, name):
        return json.loads((self.out / name).read_text())

    def test_every_agent_writes_what_the_site_reads(self):
        rep = collector.run(collector.AGENTS, self.out, ctx({"USPTO_ODP_API_KEY": "test-key", "AISHUB_USERNAME": "test-user", "BARENTSWATCH_CLIENT_ID": "me@example.org:osnit", "BARENTSWATCH_CLIENT_SECRET": "bw-secret", "OSNIT_511_GA_KEY": "ga-key"}))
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
        tr = self.load("trucks.json")
        self.assertEqual([t[0] for t in tr["trucks"]], [901, 902])   # newest first; the one with no position is dropped
        first = tr["trucks"][0]
        self.assertEqual(first[1:4], [25.19, 60.345, 87])           # position is the route's last point
        self.assertEqual(first[4], 1796385480000)
        self.assertEqual(first[5], ["PLOUGHING_AND_SLUSH_REMOVAL", "SALTING"])
        self.assertEqual(len(first[7]), 12)                          # the trail is thinned
        self.assertEqual(tr["trucks"][1][5:], [["OTHER"], "autori-oulu", []])
        self.assertEqual(tr["domains"], {"state-roads": 1, "autori-oulu": 1})
        cam = self.load("cameras.json")
        self.assertEqual(cam["errors"], {})
        self.assertEqual({k for k, n in cam["counts"].items() if n != 1}, {"oregon"})    # offline and removed dropped; Oregon duplicates WSDOT
        self.assertEqual(len(cam["counts"]), 27)                                         # 26 open publishers and Georgia's keyed 511
        self.assertNotIn("kga", cam["needs_key"])
        self.assertEqual(len(cam["needs_key"]), 17)
        src = [s[0] for s in cam["sources"]]
        by = {src[c[5]]: c for c in cam["cameras"]}
        self.assertEqual(by["nyc"], ["4f8c", -73.97922, 40.7718, "Central Park West @ 65 St", "Manhattan", 0, "4f8c/image", "", ""])
        self.assertEqual(by["tfl"][6:8], ["00002.00865.jpg", "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00002.00865.mp4"])
        self.assertEqual(by["tfl"][4], "London · looking West")
        self.assertEqual(by["caltrans"][0], "D7-1")
        self.assertEqual(by["caltrans"][6], "d7/cctv/image/i110196avenue26offramp/i110196avenue26offramp.jpg")
        self.assertTrue(by["caltrans"][7].endswith(".m3u8"))
        self.assertEqual(by["digitraffic"][3], "Road 51, Inkoo")
        self.assertEqual(by["digitraffic"][6], ["C0150301.jpg", "C0150302.jpg"])
        self.assertEqual(by["lta"][6], "")                                # Singapore's links expire: the page fetches a fresh one
        self.assertNotIn("oregon", by)                                    # WSDOT already lists that TripCheck picture
        self.assertEqual(by["wsdot"][4], "Washington State · looking S")
        self.assertEqual(by["iowa"][6:8], ["Metro/amtv02hd.jpeg", "https://video.iowadot.gov/hls/ames/amtv02lb/playlist.m3u8"])
        self.assertEqual(by["maryland"][6:], ["", "https://strmr5.sha.maryland.gov/rtplive/0000309302/playlist.m3u8", "https://chart.maryland.gov/Video/GetVideo/0000309302"])
        self.assertEqual(by["louisiana"][6:8], ["100--1", ""])             # an http stream cannot play in an https page
        self.assertEqual(by["delaware"][7], "https://video.deldot.gov:443/live/KCAM001.stream/playlist.m3u8")
        self.assertEqual(by["austin"][3], "BEN WHITE BLVD / LAMAR BLVD")
        self.assertEqual(by["seattle"][0], "CMR-0038")                    # WSDOT's cameras come with WSDOT's own list
        self.assertEqual(by["toronto"][6], ["CameraImages/loc8035.jpg", "ComparisonImages/loc8035n.jpg"])
        self.assertEqual(by["toronto"][3], "Carlton St at Church St")
        self.assertEqual(by["quebec"][6:], ["", "", "https://www.quebec511.info/Carte/Fenetres/FenetreVideo.html?id=3887"])
        self.assertEqual(by["hongkong"][3], "Aberdeen Praya Road near Fish Market")
        self.assertEqual(by["nz"][0], "714")
        self.assertEqual(by["kga"][6], "186")
        self.assertEqual(by["alabama"][6:], ["1574/snapshot.jpg", "https://cdn3.wowza.com/x/playlist.m3u8", "https://www.algotraffic.com?cameraId=1574"])
        self.assertEqual(by["ottawa"][3:7], ["Hwy 417 near Pinecrest Rd", "Ontario MTO, Ottawa", by["ottawa"][5], "2009"])
        self.assertEqual(by["kentucky"][6], "milestone/CCTV_05_71_0103.jpg")
        self.assertEqual(by["illinois"][6], "IL-1.jpg")                          # pictures IDOT marks too old are left out
        self.assertEqual(by["missouri"][7], "https://6ae605e8ad364.streamlock.net/live/100.stream/playlist.m3u8")   # its closed proxy links are not
        self.assertEqual(by["southdakota"][6], ["CSDATY/1/latest.jpg", "CSDATY/0/latest.jpg"])                             # only the enabled view
        for c in cam["cameras"]:                                          # every picture and stream is on its publisher's https host
            self.assertEqual(len(c), 9)
            for im in ([c[6]] if isinstance(c[6], str) else c[6]):
                self.assertTrue((cam["sources"][c[5]][4] + im).startswith("https://") or not im)
            self.assertTrue(c[7] == "" or c[7].startswith("https://"))
        no = self.load("vessels-no.json")
        self.assertIn("BarentsWatch", no["source"])
        self.assertEqual(no["vessels"], [[257000001, 5.32, 60.39, 11.3, 182.5, 180, 0, "NORDLYS", 60, "BERGEN", "LHAB", 9000002, 58]])
        us = self.load("trucks-us.json")["trucks"]
        self.assertEqual(len(us), 1)
        self.assertEqual(us[0][:7], ["A32541", -93.61, 41.59, 271, 1764849600000, ["PLOUGHING_AND_SLUSH_REMOVAL", "SALTING"], "iowa-dot"])
        self.assertEqual(us[0][8]["route"], "I-35 N")
        ww = self.load("vessels-world.json")["vessels"]
        self.assertEqual(ww, [[636019825, -79.9, 9.3, 12.4, None, None, 0, "EVER TEST", 71, "BALBOA", "D5AB", 9811000, 142]])
        po = self.load("ports.json")
        suez = po["chokepoints"][0] if po["chokepoints"][0]["id"] == "chokepoint1" else po["chokepoints"][1]
        self.assertEqual((suez["name"], suez["lat"], suez["avg7"], suez["prev28"], suez["change_pct"]), ("Suez Canal", 30.6, 30.0, 60.0, -50.0))
        self.assertEqual(suez["days"][-1][1:], [30, 10, 8, 9, 20, 900000])
        self.assertEqual([p[1] for p in po["ports"]], ["Singapore", "Rotterdam"])   # busiest first; no position, no row
        pat = self.load("patents.json")
        self.assertEqual(pat["status"], "ok")
        self.assertEqual(pat["topics"][0]["items"][0], {"number": "12345678", "title": "Satellite thing", "date": "2026-12-01", "assignees": ["ACME"]})
        news = self.load("news.json")
        self.assertEqual(len(news["topics"][0]["items"]), 1)   # the duplicate headline is dropped
        st = self.load("status.json")
        self.assertEqual([a["agent"] for a in st["agents"]], collector.AGENTS)

    def test_the_integration_api_is_built_from_the_snapshots(self):
        collector.run(collector.AGENTS, self.out, ctx({"USPTO_ODP_API_KEY": "test-key", "AISHUB_USERNAME": "test-user", "BARENTSWATCH_CLIENT_ID": "me@example.org:osnit", "BARENTSWATCH_CLIENT_SECRET": "bw-secret"}))
        idx = self.load("api/v1/index.json")
        self.assertEqual((idx["api"], idx["version"][:2], idx["read_only"]), ("osnit", "1.", True))
        self.assertEqual({f["status"] for f in idx["feeds"]}, {"ok"})
        self.assertEqual(len(idx["feeds"]), 19)
        self.assertTrue(all(f["url"].startswith("https://logankenney.github.io/OsNit/data/") and f["bytes"] > 0 for f in idx["feeds"]))
        ev = self.load("api/v1/events.json")
        self.assertEqual(ev["count"], len(ev["events"]))
        keys = {"id", "kind", "level", "time", "title", "detail", "lat", "lon", "source", "feed", "url"}
        self.assertTrue(all(set(e) == keys and e["kind"] in idx["kinds"] and e["level"] in idx["levels"] for e in ev["events"]))
        self.assertEqual([e["level"] for e in ev["events"]], sorted((e["level"] for e in ev["events"]), key=idx["levels"].index))
        first = ev["events"][0]
        quake = [e for e in ev["events"] if e["kind"] == "earthquake"][0]
        self.assertEqual((quake["level"], quake["lat"], quake["lon"], quake["time"]), ("hi", -5.5, 142.123, "2025-12-04T11:00:00Z"))
        self.assertIn("Tsunami flag set", quake["detail"])
        kinds = {e["kind"] for e in ev["events"]}
        self.assertTrue({"earthquake", "geomagnetic", "solar_wind", "aircraft_emergency", "launch", "near_earth_object", "patent", "news"} <= kinds)
        ship = [e for e in ev["events"] if e["kind"] == "shipping"]
        self.assertEqual([(e["level"], e["title"]) for e in ship], [("md", "Suez Canal: transits down 50% (30 a day, last 7 days)")])
        storm = [e for e in ev["events"] if e["kind"] == "geomagnetic"][0]
        self.assertEqual((storm["level"], storm["title"]), ("hi", "Geomagnetic storm, Kp 5.7 (G1)"))
        self.assertEqual(len({e["id"] for e in ev["events"]}), len(ev["events"]))
        self.assertTrue(all(len(e["time"]) == 20 and e["time"].endswith("Z") for e in ev["events"]), [e["time"] for e in ev["events"]])
        br = self.load("api/v1/brief.json")
        self.assertEqual(sum(br["counts"].values()), ev["count"])
        self.assertEqual(br["feeds"], {"ok": 19, "stale": 0, "total": 19})
        self.assertEqual(br["lines"][0]["id"], first["id"])

    def test_kp_reads_the_old_header_row_shape_too(self):
        from agents import kp
        r = kp.rows([["time_tag", "Kp", "a_running", "station_count"], ["2026-12-04 09:00:00.000", "4.33", "20", "8"]])
        self.assertEqual(r, [{"time": "2026-12-04 09:00:00.000", "kp": 4.33}])
        self.assertEqual([kp.g_scale(k) for k in (4.9, 5, 6.3, 9)], [0, 1, 2, 5])

    def test_a_failing_agent_keeps_the_last_published_file_marked_stale(self):
        def celestrak_down(url, **kw):
            if "logankenney.github.io/OsNit/data/last30.json" in url:
                return json.dumps({"built": "2026-12-04T09:00:00Z", "objects": [{"OBJECT_ID": "2026-249A"}]}).encode()
            if "logankenney.github.io/OsNit/data/tle-active.txt" in url:
                return ("ISS (ZARYA)\n1 25544U 98067A   26338.5 .0001 0 0 0 0 9990\n2 25544 51.6 0 0 0 0 15.5 0\n" * 5).encode()
            if "celestrak" in url:
                raise TimeoutError("timed out")
            return answers(url, **kw)
        rep = collector.run(["tle", "last30", "neo"], self.out, ctx(get=celestrak_down))
        self.assertEqual([(a["status"], a["ok"]) for a in rep["agents"]], [("stale", False), ("stale", False), ("ok", True)])
        old = self.load("last30.json")
        self.assertEqual((old["stale"], old["built"], old["objects"][0]["OBJECT_ID"]), (True, "2026-12-04T09:00:00Z", "2026-249A"))
        self.assertIn("timed out", old["stale_note"])
        self.assertIn("1 25544U", (self.out / "tle-active.txt").read_text())
        idx = self.load("api/v1/index.json")
        self.assertEqual({f["id"]: (f["status"], f["stale"]) for f in idx["feeds"] if f["id"] in ("tle", "last30", "neo")},
                         {"tle": ("stale", True), "last30": ("stale", True), "neo": ("ok", False)})
        self.assertIn("collector", {e["kind"] for e in self.load("api/v1/events.json")["events"]})

    def test_an_agent_out_of_time_stops_instead_of_holding_the_build(self):
        import time as _t
        from common import Ctx as C, http_get
        c = C(get=answers, env={}, now=NOW, sleep=lambda s: None, deadline=_t.time() - 5)
        with self.assertRaises(TimeoutError):
            c.json("https://api.gdeltproject.org/api/v2/doc/doc?x")
        with self.assertRaises(TimeoutError):   # the real getter makes no request once the deadline has passed
            http_get("https://example.invalid/", deadline=_t.time() - 5)

    def test_cameras_keep_the_other_publishers_when_one_is_down(self):
        def tfl_down(url, **kw):
            if "api.tfl.gov.uk" in url:
                raise OSError("tfl down")
            return answers(url, **kw)
        rep = collector.run(["cameras"], self.out, ctx(get=tfl_down), build_api=False)
        self.assertTrue(rep["agents"][0]["ok"])
        cam = self.load("cameras.json")
        self.assertEqual(cam["counts"]["tfl"], 0)
        self.assertIn("tfl down", cam["errors"]["tfl"])
        self.assertEqual(len(cam["cameras"]), sum(cam["counts"].values()))
        self.assertEqual(cam["counts"]["nyc"], 1)

    def test_patents_without_a_key_says_so(self):
        rep = collector.run(["patents"], self.out, ctx())
        self.assertEqual(rep["agents"][0]["status"], "needs_key")
        self.assertEqual(self.load("patents.json")["status"], "needs_key")

    def test_norway_by_the_kystverket_stream_when_asked(self):
        collector.run(["vessels_no"], self.out, ctx({"KYSTVERKET_TCP": "1"}), build_api=False)
        no = self.load("vessels-no.json")["vessels"]
        self.assertEqual([v[0] for v in no], [338087471, 477553000])
        self.assertEqual(no[1][1:3], [-122.34583, 47.58283])
        self.assertEqual(no[1][3:7], [0.0, 51.0, 181, 5])
        self.assertEqual(no[0][3:5], [0.1, 79.6])   # class B, from behind the tag block
        # the voyage report is for a ship that sent no position, so it adds no row
        self.assertNotIn(351759000, [v[0] for v in no])

    def test_norway_without_a_client_says_so_and_never_logs_the_secret(self):
        rep = collector.run(["vessels_no"], self.out, ctx(), build_api=False)
        self.assertEqual(rep["agents"][0]["status"], "needs_key")
        self.assertIn("BARENTSWATCH_CLIENT_SECRET", self.load("vessels-no.json")["note"])
        def refused(url, **kw):
            if "barentswatch" in url:
                raise OSError("refused " + url + str(kw.get("data")))
            return answers(url, **kw)
        rep = collector.run(["vessels_no"], self.out, ctx({"BARENTSWATCH_CLIENT_ID": "id", "BARENTSWATCH_CLIENT_SECRET": "very-secret"}, get=refused), build_api=False)
        self.assertEqual(rep["agents"][0]["status"], "unavailable")
        self.assertNotIn("very-secret", json.dumps(rep) + (self.out / "vessels-no.json").read_text())

    def test_worldwide_ships_without_an_account_says_so_and_never_logs_the_user_name(self):
        rep = collector.run(["vessels_world"], self.out, ctx())
        self.assertEqual(rep["agents"][0]["status"], "needs_key")
        self.assertIn("AISHUB_USERNAME", self.load("vessels-world.json")["note"])
        def refused(url, **kw):
            if "aishub" in url:
                raise OSError("bad address " + url)
            return answers(url, **kw)
        rep = collector.run(["vessels_world"], self.out, ctx({"AISHUB_USERNAME": "secret-user"}, get=refused), build_api=False)
        self.assertEqual(rep["agents"][0]["status"], "unavailable")
        self.assertNotIn("secret-user", json.dumps(rep) + (self.out / "vessels-world.json").read_text())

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
        collector.run(["patents"], self.out, ctx({"USPTO_ODP_API_KEY": "test-key", "AISHUB_USERNAME": "test-user", "BARENTSWATCH_CLIENT_ID": "me@example.org:osnit", "BARENTSWATCH_CLIENT_SECRET": "bw-secret"}))
        for p in (q for q in self.out.rglob("*") if q.is_file()):
            self.assertNotIn("test-key", p.read_text())


if __name__ == "__main__":
    unittest.main()
