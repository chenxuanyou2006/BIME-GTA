import json
import math
import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROAD_FILE = os.path.join(BASE_DIR, "public", "data", "ntu_campus.json")
OUT_JS = os.path.join(BASE_DIR, "public", "js", "data", "ntuGraph.js")

LAT_MIN, LAT_MAX = 25.0132, 25.0222
LON_MIN, LON_MAX = 121.5325, 121.5442
PIXELS_PER_METER = 3.2
METERS_PER_DEG_LAT = 111132.0
METERS_PER_DEG_LON = 111132.0 * math.cos(math.radians(25.017))


def project(lat, lon):
    x = (lon - LON_MIN) * METERS_PER_DEG_LON * PIXELS_PER_METER
    y = (LAT_MAX - lat) * METERS_PER_DEG_LAT * PIXELS_PER_METER
    return round(x, 1), round(y, 1)


def main():
    with open(ROAD_FILE, encoding="utf-8") as f:
        data = json.load(f)

    nodes = data["nodes"]
    edges = data["edges"]

    in_nodes = {
        k: project(v["lat"], v["lon"])
        for k, v in nodes.items()
        if LAT_MIN <= v["lat"] <= LAT_MAX and LON_MIN <= v["lon"] <= LON_MAX
    }

    # Re-index nodes to compact integers 0..N-1 for fast JS typed arrays/adjacency
    old_to_new = {k: i for i, k in enumerate(in_nodes.keys())}
    compact_nodes = [in_nodes[k] for k in in_nodes.keys()]

    seen = set()
    compact_edges = []
    for u, adj in edges.items():
        if u not in old_to_new:
            continue
        nu = old_to_new[u]
        for v, length_m, _ in adj:
            vs = str(v)
            if vs not in old_to_new:
                continue
            nv = old_to_new[vs]
            key = (min(nu, nv), max(nu, nv))
            if key in seen:
                continue
            seen.add(key)
            compact_edges.append([nu, nv, round(float(length_m), 1)])

    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("/** 台大校園真實路網最短路徑圖資 (Dijkstra 用) */\n")
        f.write("export const NTU_GRAPH_NODES = " + json.dumps(compact_nodes) + ";\n")
        f.write("export const NTU_GRAPH_EDGES = " + json.dumps(compact_edges) + ";\n")

    print(f"Generated {OUT_JS}: {len(compact_nodes)} nodes, {len(compact_edges)} edges")


if __name__ == "__main__":
    main()
