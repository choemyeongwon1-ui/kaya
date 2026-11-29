"""서울숲 북측 분리부(습지생태원·복합문화센터) 20m 보충 격자
팀 02_vulnerability.py는 주 공원부(PARK)만 칸으로 나눴다. 같은 칸 크기·같은 열(lst_anom, tree, built,
d_rest, d_ent, crowd, air)을 북측 분리부에 대해 만들고, 주 공원부 팀 칸 값으로 보정(선형회귀)한다.
사용: python -I src/north_grid.py <kaya 서울숲 폴더>
입력: data/raw/satellite (Landsat 8 ST_B10 2장, Sentinel-2 B04/B08 1장), data/raw/osm/seoulforest_osm_*.json
      <kaya>/output/vuln.json (북측 경계), <kaya>/output/seoulforest_vulnerability_grid.csv (보정 기준)
출력: data/processed/north_grid.json
"""
import json, sys, math, glob
from pathlib import Path
import numpy as np, pandas as pd, pyproj, rasterio, networkx as nx
from shapely.geometry import Polygon, Point, LineString, box
from shapely.ops import unary_union
from shapely.strtree import STRtree

sys.stdout.reconfigure(encoding="utf-8")
HERE = Path(__file__).resolve().parents[1]; KAYA = Path(sys.argv[1])
RAW = HERE / "data/raw"; OUT = HERE / "data/processed"; OUT.mkdir(exist_ok=True)
CELL = 20
to5186 = pyproj.Transformer.from_crs(4326, 5186, always_xy=True)
toLL = pyproj.Transformer.from_crs(5186, 4326, always_xy=True)
toUTM = pyproj.Transformer.from_crs(5186, 32652, always_xy=True)

geo = json.load(open(KAYA / "output/vuln.json", encoding="utf8"))["geo"]
NORTH = Polygon(geo["north"]).buffer(0); PARK = Polygon(geo["park"]).buffer(0)
T = pd.read_csv(KAYA / "output/seoulforest_vulnerability_grid.csv", encoding="utf-8-sig")
print("북측 분리부 면적", round(NORTH.area), "팀 칸", len(T))

# ---------- OSM ----------
E = json.load(open(sorted(glob.glob(str(RAW / "osm/seoulforest_osm_*.json")))[-1], encoding="utf8"))["elements"]
def geom(e):
    if e["type"] == "node": return Point(*to5186.transform(e["lon"], e["lat"]))
    if e["type"] == "way" and e.get("geometry"):
        c = [to5186.transform(p["lon"], p["lat"]) for p in e["geometry"]]; t = e.get("tags", {})
        if len(c) > 3 and c[0] == c[-1] and "highway" not in t and "barrier" not in t: return Polygon(c).buffer(0)
        return LineString(c) if len(c) > 1 else None
    return None
O = [(e.get("tags", {}), geom(e)) for e in E]; O = [(t, g) for t, g in O if g is not None and not g.is_empty]
WALK = {"footway", "path", "cycleway", "pedestrian", "steps", "service", "unclassified", "living_street", "track"}
ROADW = dict(motorway=1, motorway_link=.6, trunk=1, trunk_link=.6, primary=.7, primary_link=.45, secondary=.4, secondary_link=.25)
walk = [g for t, g in O if t.get("highway") in WALK and g.geom_type == "LineString"]
roads = [(t["highway"], g) for t, g in O if t.get("highway") in ROADW and g.geom_type == "LineString"]
polys = [(t, g) for t, g in O if g.geom_type in ("Polygon", "MultiPolygon")]
water = unary_union([g for t, g in polys if t.get("natural") == "water" or "water" in t] or [Point(0, 0)])
bldg = unary_union([g for t, g in polys if "building" in t] or [Point(0, 0)])

# ---------- 칸(팀과 같은 20m 정렬) ----------
x0, y0, x1, y1 = NORTH.bounds
cells = []
for xi in range(math.floor(x0 / CELL), math.ceil(x1 / CELL)):
    for yi in range(math.floor(y0 / CELL), math.ceil(y1 / CELL)):
        b = box(xi * CELL, yi * CELL, (xi + 1) * CELL, (yi + 1) * CELL)
        if b.intersection(NORTH).area >= .5 * CELL ** 2 and b.intersection(water).area < .5 * CELL ** 2 and b.intersection(bldg).area < .5 * CELL ** 2:
            cells.append(b)
print("북측 칸", len(cells))
NXY = np.array([[b.centroid.x, b.centroid.y] for b in cells]); MXY = T[["x", "y"]].values

# ---------- 위성 표본(칸 안 4×4 점 평균, 쌍선형) ----------
def sampler(path):
    r = rasterio.open(path); a = r.read(1).astype(float); nd = r.nodata
    if nd is not None: a[a == nd] = np.nan
    inv = ~r.transform
    def f(xy):
        out = np.zeros(len(xy))
        offs = [(-7.5 + 5 * i, -7.5 + 5 * j) for i in range(4) for j in range(4)]
        for dx, dy in offs:
            ux, uy = toUTM.transform(xy[:, 0] + dx, xy[:, 1] + dy)
            c, rr = inv * (np.array(ux), np.array(uy)); c -= .5; rr -= .5
            c0 = np.floor(c).astype(int); r0 = np.floor(rr).astype(int); fc = c - c0; fr = rr - r0
            c0 = c0.clip(0, a.shape[1] - 2); r0 = r0.clip(0, a.shape[0] - 2)
            v = a[r0, c0] * (1 - fc) * (1 - fr) + a[r0, c0 + 1] * fc * (1 - fr) + a[r0 + 1, c0] * (1 - fc) * fr + a[r0 + 1, c0 + 1] * fc * fr
            out += v
        return out / len(offs)
    return f
sat = RAW / "satellite"
an_m, an_n = [], []
for p in sorted(sat.glob("LC08_*_ST_B10.tif")):
    s = sampler(p); k = lambda v: v * 0.00341802 + 149 - 273.15
    gm, gn = k(s(MXY)), k(s(NXY)); mu = np.nanmean(gm)
    an_m.append(gm - mu); an_n.append(gn - mu); print(p.name[17:25], "주 공원부 평균", round(mu, 1), "북측 평균", round(np.nanmean(gn), 1))
an_m, an_n = np.nanmean(an_m, 0), np.nanmean(an_n, 0)
b4 = sampler(next(sat.glob("S2*_B04.tif"))); b8 = sampler(next(sat.glob("S2*_B08.tif")))
def ndvi(xy): r, n = b4(xy) - 1000, b8(xy) - 1000; return (n - r) / np.maximum(n + r, 1)
nd_m, nd_n = ndvi(MXY), ndvi(NXY)

CAL = {}
def fit(name, xm, y, xn, lo=None, hi=None):
    ok = np.isfinite(xm) & np.isfinite(y); a, b = np.polyfit(xm[ok], y[ok], 1)
    r2 = float(np.corrcoef(xm[ok], y[ok])[0, 1] ** 2); v = a * xn + b
    if lo is not None: v = v.clip(lo, hi)
    CAL[name] = dict(slope=round(float(a), 4), icpt=round(float(b), 4), r2=round(r2, 3), n=int(ok.sum())); print("보정", name, CAL[name]); return v
lst = fit("lst_anom ~ Landsat 2장 편차", an_m, T.lst_anom.values, an_n)
tree = fit("tree ~ S2 NDVI", nd_m, T.tree.values, nd_n, 0, 1)
built = fit("built ~ S2 NDVI", nd_m, T.built.values, nd_n, 0, 1)

# ---------- 보행망 거리(팀과 같은 방식: 북측 경계 70m 안 보행로) ----------
scope = NORTH.buffer(70); NG = nx.Graph(); key = lambda p: (round(p[0], 1), round(p[1], 1))
for g in walk:
    if not g.intersects(scope): continue
    c = list(g.coords)
    for a, b in zip(c, c[1:]):
        L = math.dist(a, b)
        if L > 0: NG.add_edge(key(a), key(b), length=L)
comps = sorted(nx.connected_components(NG), key=len, reverse=True)
main = set(comps[0]); arr = list(main); tr_ = STRtree([Point(p) for p in arr])
for c in comps[1:]:
    best = min(((math.dist(n, arr[tr_.nearest(Point(n))]), n, arr[tr_.nearest(Point(n))]) for n in c))
    if best[0] <= 30: NG.add_edge(best[1], best[2], length=best[0]); main |= set(c)
NG = NG.subgraph(main).copy(); nodes = list(NG.nodes); nt = STRtree([Point(p) for p in nodes])
nn = lambda p: nodes[nt.nearest(p)]
REST = [g if g.geom_type == "Point" else g.representative_point() for t, g in O
        if (t.get("amenity") in ("toilets", "shelter", "ranger_station", "community_centre", "bench") or t.get("leisure") == "bandstand")]
REST = [p for p in REST if p.within(NORTH.buffer(5))]
bl = NORTH.boundary; entr = []
for a, b in NG.edges:
    s = LineString([a, b])
    if Point(a).within(NORTH) != Point(b).within(NORTH) and s.intersects(bl):
        p = s.intersection(bl).representative_point().coords[0]
        if all(math.dist(p, q) > 50 for q in entr): entr.append(p)
snode = [nn(Point(*xy)) for xy in NXY]; snap = np.array([math.dist(xy, n) for xy, n in zip(NXY, snode)])
def cost(src):
    if not src: return np.full(len(NXY), 2000.0) + snap
    d = nx.multi_source_dijkstra_path_length(NG, set(src), weight="length"); return np.array([d.get(n, 2000) for n in snode]) + snap
d_rest = cost([nn(p) for p in REST]); d_ent = cost([nn(Point(p)) for p in entr])
print("휴게점", len(REST), "출입구", len(entr), "보행망 노드", len(nodes))

# ---------- 대기(도로 노출) · 혼잡 — 팀 식, 팀 칸으로 표준화 범위 보정 ----------
def air_raw(xy):
    v = np.zeros(len(xy))
    for cls, w in ROADW.items():
        gs = [g for h, g in roads if h == cls]
        if gs: u = unary_union(gs); v += w * np.exp(-np.array([u.distance(Point(*p)) for p in xy]) / 120)
    return v
air = fit("air ~ 도로 노출(같은 식)", T.air_raw.values, T.air.values, air_raw(NXY), 0, 100)
# 혼잡: 팀은 출입구→명소 흐름 + 명소 커널. 북측은 커널만 계산하고, 팀 칸에서 crowd~커널 관계로 보정
ATTR = []
for t, g in O:
    p = g if g.geom_type == "Point" else g.representative_point(); n = t.get("name", ""); w = 0
    if t.get("leisure") == "playground": w = 3
    elif t.get("natural") == "water" and n: w = 3
    elif t.get("tourism") in ("zoo", "museum", "viewpoint", "information"): w = 3
    elif t.get("tourism") == "artwork": w = 1
    elif t.get("leisure") in ("garden", "bandstand", "fitness_station"): w = 2
    elif t.get("amenity") in ("toilets", "fountain", "ranger_station", "community_centre", "bicycle_rental", "cafe", "restaurant"): w = 2
    elif t.get("landuse") == "grass" and n: w = 3
    if w and p.within(NORTH.buffer(5)): ATTR.append((p.x, p.y, w))
ax = np.array(ATTR) if ATTR else np.zeros((0, 3))
kern = ((np.exp(-(((NXY[:, None, :] - ax[None, :, :2]) ** 2).sum(2)) / (2 * 40 ** 2))) * ax[None, :, 2]).sum(1) if len(ax) else np.zeros(len(NXY))
crowd = fit("crowd ~ 명소 커널", T.crowd_kern.values, T.crowd.values, kern, 0, 100)

feats = []
for k, b in enumerate(cells):
    ring = [list(map(lambda v: round(v, 6), toLL.transform(*q))) for q in list(b.exterior.coords)]
    feats.append(dict(type="Feature", geometry=dict(type="Polygon", coordinates=[ring]),
                      properties=dict(lst_anom=round(float(lst[k]), 3), tree=round(float(tree[k]), 3), built=round(float(built[k]), 3),
                                      d_rest=round(float(d_rest[k]), 1), d_ent=round(float(d_ent[k]), 1), crowd=round(float(crowd[k]), 2), air=round(float(air[k]), 2))))
meta = dict(note="북측 분리부 보충 격자 — 팀 02_vulnerability.py와 같은 20m 칸·같은 열. 위성·혼잡·대기는 주 공원부 팀 칸으로 선형 보정(cal의 r2 참고)",
            src=["Landsat 8 C2 L2 ST_B10 2026-06-16·2026-09-04", "Sentinel-2 L2A B04/B08 2026-06-15", "OpenStreetMap(Overpass, 2026-11-09)"],
            n=len(feats), rest=len(REST), entr=len(entr), cal=CAL)
json.dump(dict(meta=meta, type="FeatureCollection", features=feats), open(OUT / "north_grid.json", "w", encoding="utf8"), ensure_ascii=False)
print("저장", OUT / "north_grid.json", len(feats))
