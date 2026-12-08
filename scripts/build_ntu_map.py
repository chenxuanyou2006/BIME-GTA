import base64
import json
import math
import os

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROAD_FILE = os.path.join(BASE_DIR, "public", "data", "ntu_campus.json")
BLDG_FILE = os.path.join(BASE_DIR, "public", "data", "ntu_buildings.json")
OUT_JS = os.path.join(BASE_DIR, "public", "js", "data", "ntuCampusGeo.js")

LAT_MIN, LAT_MAX = 25.0132, 25.0222
LON_MIN, LON_MAX = 121.5325, 121.5442

PIXELS_PER_METER = 3.2
METERS_PER_DEG_LAT = 111132.0
METERS_PER_DEG_LON = 111132.0 * math.cos(math.radians(25.017))
ROAD_GRID_CELL = 8


def project(lat, lon):
    x = (lon - LON_MIN) * METERS_PER_DEG_LON * PIXELS_PER_METER
    y = (LAT_MAX - lat) * METERS_PER_DEG_LAT * PIXELS_PER_METER
    return round(x, 1), round(y, 1)


def main():
    with open(ROAD_FILE, encoding="utf-8") as f:
        road_data = json.load(f)
    with open(BLDG_FILE, encoding="utf-8") as f:
        bldg_data = json.load(f)

    nodes = road_data["nodes"]
    edges = road_data["edges"]
    geom = road_data["geom"]
    places = road_data["places"]

    world_w, world_h = project(LAT_MIN, LON_MAX)
    world_w = int(math.ceil(world_w))
    world_h = int(math.ceil(world_h))

    in_nodes = {
        k: v
        for k, v in nodes.items()
        if LAT_MIN <= v["lat"] <= LAT_MAX and LON_MIN <= v["lon"] <= LON_MAX
    }

    seen = set()
    polylines = []
    for u, adj in edges.items():
        if u not in in_nodes:
            continue
        for v, _length, _flag in adj:
            vs = str(v)
            if vs not in in_nodes:
                continue
            key = (min(int(u), int(v)), max(int(u), int(v)))
            if key in seen:
                continue
            seen.add(key)
            pts = geom.get(f"{u},{vs}") or geom.get(f"{vs},{u}")
            if pts:
                proj_pts = [project(lat, lon) for lat, lon in pts]
            else:
                proj_pts = [
                    project(in_nodes[u]["lat"], in_nodes[u]["lon"]),
                    project(in_nodes[vs]["lat"], in_nodes[vs]["lon"]),
                ]
            flat = []
            for px, py in proj_pts:
                flat.extend([px, py])
            polylines.append(flat)

    # Rasterize roads onto 8px grid for O(1) vehicle road-only collision
    gw = (world_w // ROAD_GRID_CELL) + 2
    gh = (world_h // ROAD_GRID_CELL) + 2
    grid = bytearray(gw * gh)

    def mark_disk(cx_px, cy_px, radius_cells=2):
        gx0 = int(cx_px // ROAD_GRID_CELL)
        gy0 = int(cy_px // ROAD_GRID_CELL)
        for dy in range(-radius_cells, radius_cells + 1):
            for dx in range(-radius_cells, radius_cells + 1):
                if dx * dx + dy * dy <= radius_cells * radius_cells + 1:
                    nx, ny = gx0 + dx, gy0 + dy
                    if 0 <= nx < gw and 0 <= ny < gh:
                        grid[ny * gw + nx] = 1

    for poly in polylines:
        for i in range(0, len(poly) - 2, 2):
            x0, y0, x1, y1 = poly[i], poly[i + 1], poly[i + 2], poly[i + 3]
            dist_px = math.hypot(x1 - x0, y1 - y0)
            steps = max(1, int(dist_px / 4.0))
            for s in range(steps + 1):
                t = s / steps
                mark_disk(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius_cells=2)

    # Pack 1 bit per cell into base64
    packed = bytearray((len(grid) + 7) // 8)
    for idx, val in enumerate(grid):
        if val:
            packed[idx >> 3] |= 1 << (idx & 7)
    road_mask_b64 = base64.b64encode(bytes(packed)).decode("ascii")

    # Parse all real OSM building polygons
    osm_nodes = {
        e["id"]: (e["lat"], e["lon"])
        for e in bldg_data.get("elements", [])
        if e.get("type") == "node"
    }
    buildings = []
    for e in bldg_data.get("elements", []):
        if e.get("type") != "way":
            continue
        tags = e.get("tags", {})
        if "building" not in tags:
            continue
        pts = []
        for nid in e.get("nodes", []):
            if nid in osm_nodes:
                px, py = project(*osm_nodes[nid])
                pts.append((px, py))
        if len(pts) < 3:
            continue
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        min_x, max_x = round(min(xs), 1), round(max(xs), 1)
        min_y, max_y = round(min(ys), 1), round(max(ys), 1)
        if max_x < 0 or min_x > world_w or max_y < 0 or min_y > world_h:
            continue
        flat_pts = []
        for px, py in pts:
            flat_pts.extend([px, py])
        name = tags.get("name", "")
        buildings.append({
            "id": f"osm_{e['id']}",
            "name": name,
            "pts": flat_pts,
            "bbox": [min_x, min_y, max_x, max_y],
            "cx": round((min_x + max_x) / 2, 1),
            "cy": round((min_y + max_y) / 2, 1),
        })

    # Extract Fu Bell (傅鐘)
    fu_bell_xy = project(25.0171283, 121.536774)
    for e in bldg_data.get("elements", []):
        if e.get("type") == "node" and e.get("tags", {}).get("name") == "傅鐘":
            fu_bell_xy = project(e["lat"], e["lon"])
            break

    projected_places = {}
    for name, nid in places.items():
        n = nodes.get(str(nid))
        if n and LAT_MIN <= n["lat"] <= LAT_MAX and LON_MIN <= n["lon"] <= LON_MAX:
            px, py = project(n["lat"], n["lon"])
            projected_places[name] = {"x": px, "y": py, "lat": n["lat"], "lon": n["lon"]}

    extra_coords = {
        "農機館": (25.01768, 121.54225),
        "醉月湖": (25.01995, 121.53755),
        "保健中心": (25.01615, 121.53905),
        "振興草坪": (25.01735, 121.53935),
        "傅鐘": (25.0171283, 121.536774),
    }
    for name, (lat, lon) in extra_coords.items():
        px, py = project(lat, lon)
        projected_places[name] = {"x": px, "y": py, "lat": lat, "lon": lon}

    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("/** 自動產生自台大真實地理圖資 ntu_campus.json + OSM 700+ 不規則建築多邊形 */\n")
        f.write(f"export const NTU_WORLD_SIZE = {{ width: {world_w}, height: {world_h} }};\n")
        f.write(f"export const NTU_ROAD_GRID_META = {{ cell: {ROAD_GRID_CELL}, gw: {gw}, gh: {gh} }};\n")
        f.write(f"export const NTU_ROAD_MASK_B64 = {json.dumps(road_mask_b64)};\n")
        f.write(f"export const FU_BELL_POS = {{ x: {fu_bell_xy[0]}, y: {fu_bell_xy[1]} }};\n")
        f.write("export const NTU_PLACES = " + json.dumps(projected_places, ensure_ascii=False, indent=2) + ";\n")
        f.write("export const NTU_ROAD_POLYLINES = " + json.dumps(polylines) + ";\n")
        f.write("export const NTU_BUILDINGS = " + json.dumps(buildings, ensure_ascii=False) + ";\n")

    print(f"Generated {OUT_JS}: size=({world_w}x{world_h}), roads={len(polylines)}, buildings={len(buildings)}, roadMaskB64Len={len(road_mask_b64)}")
    targets = ["鄭江樓", "知武館", "農機館", "綜合體育館", "資訊工程館", "德田館", "電機一館", "共同教學館", "衛生保健中心", "學生活動中心"]
    for b in buildings:
        if any(t in b["name"] for t in targets):
            print(f"  BLDG {b['name']}: cx={b['cx']}, cy={b['cy']}, bbox={b['bbox']}")
    print(f"  FU_BELL: {fu_bell_xy}")


if __name__ == "__main__":
    main()
