import json
import os
import urllib.parse
import urllib.request

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_FILE = os.path.join(BASE_DIR, "public", "data", "ntu_buildings.json")

query = """[out:json][timeout:30];
(
  way["building"](25.0132,121.5325,25.0222,121.5442);
  node["name"~"傅鐘"](25.0132,121.5325,25.0222,121.5442);
  way["name"~"傅鐘|醉月湖"](25.0132,121.5325,25.0222,121.5442);
);
out body;
>;
out skel qt;"""

endpoints = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
]

for ep in endpoints:
    try:
        url = ep + "?data=" + urllib.parse.quote(query)
        req = urllib.request.Request(url, headers={"User-Agent": "BIME-GTA-Edu/1.0"})
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.loads(r.read().decode("utf-8"))
        with open(OUT_FILE, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
        print(f"Success from {ep}! Downloaded elements:", len(data.get("elements", [])))
        raise SystemExit(0)
    except Exception as e:
        print(f"Failed {ep}: {e}")

raise SystemExit(1)
