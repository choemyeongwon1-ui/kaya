// 숲이팅(사진 취향 → 길) 계산부. 화면은 taste-swipe.js, 코스 찾기 연결은 tour.js.
//  · 취향: 장면 사진 좋아요/별로 → 베이지안 로지스틱 회귀(라플라스 근사). 출발값은 인터넷 노출 근거(exposure_web.json)의 장면 특징.
//    다음 사진은 지금 취향 추정이 가장 불확실한 장면(능동 학습).
//  · 장면 특징 7개를 보행망 구간·장소마다 GIS로 계산(사진 분석 전 대용값: 수관·물·잔디 구역·명소 근접·혼잡).
//  · 길 쪽 연결: tasteLike(model, taste) → 구간마다 0~1(이 사람 기준 공원 안 구간 순위). graph.js makeCost의 '좋은 노출'로 들어감
//    (비용 = 길이 × (1 + 나쁜 노출) ÷ (1 + 가중 × 취향), Green Paths 2 방식. 가중 = ROUTE_W 2.5, Green Paths 2 권장 범위 1.5~5)
import { toXY, inPolygon } from './geo.js';

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sig = z => 1 / (1 + Math.exp(-z));

export const AXES = [
  { k: 'canopy', label: '숲 그늘' }, { k: 'water', label: '물가' }, { k: 'open', label: '탁 트임' }, { k: 'flower', label: '꽃' },
  { k: 'animal', label: '동물·생태' }, { k: 'quiet', label: '한적함' }, { k: 'lively', label: '볼거리·활기' },
];
const D = AXES.length + 1;   // + 절편
export const LIKED = .7;     // 취향 장면 = 이 사람 기준 구간 순위 상위 30%

// 장소 → 장면 기준점(명소 근접 커널)
const ANCHOR = {
  flower: { 'horse-plaza': 1, 'gallery-garden': 1, butterfly: .8, 'cherry-tree-path': .8 },
  animal: { deer: 1, 'bird-hide': .8, wetland: .8, butterfly: .7, insect: .7 },
  lively: { 'mirror-pond': 1, 'horse-plaza': .8, stage: .8, 'skate-park': .7, 'family-lawn': .6, 'culture-ctr': .5, courts: .5 },
};
const KERNEL_M = 70;

const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const matVec = (M, v) => M.map(r => dot(r, v));
function inv(M) {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => +(i === j))]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    const d = A[c][c]; for (let j = 0; j < 2 * n; j++) A[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c]; if (f) for (let j = 0; j < 2 * n; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map(r => r.slice(n));
}
export const xOf = f => [1, ...AXES.map(a => (f[a.k] ?? 0) - .5)];   // 절편 + 가운데 맞춘 특징

/** 베이지안 로지스틱 회귀(가우스 사전분포, 뉴턴법 + 라플라스 근사) */
export class Taste {
  constructor(mu0, s0 = 1.5) { this.mu0 = mu0; this.P0 = mu0.map((_, i) => i === 0 ? 1 : 1 / (s0 * s0)); this.obs = []; this.fit(); }
  add(x, y) { this.obs.push([x, y]); this.fit(); }
  fit() {
    let w = [...this.mu0], S = null;
    for (let it = 0; it < 25; it++) {
      const g = w.map((wi, i) => -this.P0[i] * (wi - this.mu0[i]));
      const H = w.map((_, i) => w.map((_, j) => i === j ? this.P0[i] : 0));
      for (const [x, y] of this.obs) {
        const p = sig(dot(w, x));
        for (let i = 0; i < D; i++) { g[i] += (y - p) * x[i]; for (let j = 0; j < D; j++) H[i][j] += p * (1 - p) * x[i] * x[j]; }
      }
      S = inv(H); const step = matVec(S, g); w = w.map((v, i) => v + step[i]);
      if (Math.max(...step.map(Math.abs)) < 1e-6) break;
    }
    this.mu = w; this.S = S;
  }
  vr(x) { return dot(x, matVec(this.S, x)); }
  like(x) { return sig(dot(this.mu, x) / Math.sqrt(1 + Math.PI / 8 * this.vr(x))); }   // 사후 예측(프로빗 근사)
}

// ── 장면 특징 (GIS 대용값) ──
const ringsOf = (features, kind) => features.filter(f => f.properties.kind === kind).map(f => ({ geom: f.geometry, xy: f.geometry.coordinates[0].map(([lon, lat]) => toXY(lon, lat)) }));
function distToRing(x, y, ring) {
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? clamp(((x - ax) * dx + (y - ay) * dy) / L2) : 0;
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
function distToKind(lon, lat, rings) {
  const [x, y] = toXY(lon, lat); let best = Infinity;
  for (const r of rings) { if (inPolygon(lon, lat, r.geom)) return 0; best = Math.min(best, distToRing(x, y, r.xy)); }
  return best;
}
function percentileNorm(vals) {
  const idx = vals.map((v, i) => [v, i]).filter(([v]) => v != null).sort((a, b) => a[0] - b[0]);
  const out = vals.map(() => .5); idx.forEach(([, i], r) => { out[i] = idx.length > 1 ? r / (idx.length - 1) : .5; });
  return out;
}

/** 구간(e.scene)·장소(p.scene)에 장면 특징을 붙임. 한 번만 계산 */
export function sceneFeatures(model, gardens) {
  if (model.sceneReady) return;
  const { g, hubById, places } = model;
  const feats = model.data.features.features, water = ringsOf(feats, 'water'), lawn = ringsOf(feats, 'lawn');
  const flower = { ...ANCHOR.flower };   // 정원박람회 정원이 붙은 장소는 꽃 기준점에 약하게 더함(배치도 지점 단위)
  const gcount = {}; for (const it of gardens?.items ?? []) if (it.place) gcount[it.place] = (gcount[it.place] ?? 0) + (it.gardens?.length || 1);
  for (const [pid, n] of Object.entries(gcount)) flower[pid] = Math.max(flower[pid] ?? 0, clamp(n / 10, .2, .6));
  const anchors = { ...ANCHOR, flower };
  const near = (x, y, table) => {
    let v = 0;
    for (const [pid, w] of Object.entries(table)) { const h = hubById[pid]; if (h) v = Math.max(v, w * Math.exp(-Math.hypot(x - h.x, y - h.y) / KERNEL_M)); }
    return v;
  };
  const canopy = percentileNorm(g.edges.map(e => e.sun == null ? null : 1 - e.sun));
  const quiet = percentileNorm(g.edges.map(e => e.inPark ? 1 - e.crowd : null));
  for (const e of g.edges) {
    const lon = (g.nodes[e.a][0] + g.nodes[e.b][0]) / 2, lat = (g.nodes[e.a][1] + g.nodes[e.b][1]) / 2, [x, y] = toXY(lon, lat);
    e.scene = {
      canopy: canopy[e.id], quiet: e.inPark ? quiet[e.id] : .1,
      water: clamp(1 - distToKind(lon, lat, water) / 50), open: clamp(1 - distToKind(lon, lat, lawn) / 30) * ((e.sun ?? .5) > .5 ? 1 : .6),
      flower: near(x, y, anchors.flower), animal: near(x, y, anchors.animal),
      lively: Math.max(near(x, y, anchors.lively), .5 * Math.min(1, (e.biz ?? 0) / 8)),
    };
  }
  for (const p of places) {
    const inc = g.adj[p.node].map(a => a.e.scene);
    p.scene = Object.fromEntries(AXES.map(({ k }) => [k, Math.max(inc.length ? inc.reduce((s, sc) => s + sc[k], 0) / inc.length : 0, anchors[k]?.[p.id] ?? 0)]));
  }
  model.sceneReady = true;
}

/** 인터넷 노출 근거로 사전 평균: 많이 언급·촬영된 장소의 장면 특징이 전체 평균보다 높은 축일수록 +
 *  exposure: exposure_score.json(장소별 score 0~1, 네이버·사진 PUD·인스타·웹을 합친 값) 또는 exposure_web.json(목록에 있으면 1)
 *  노출 점수로 가중 평균한 장면 특징 − 전체 평균, 표준편차로 나눠 ×1.5, ±1.5에서 자름 */
export function priorFromExposure(places, exposure) {
  const sc = new Map((exposure?.items ?? []).filter(i => i.id).map(i => [i.id, i.score ?? 1]));
  const all = places.filter(p => p.scene), pop = all.filter(p => (sc.get(p.id) ?? 0) > 0), mu = [0];
  const wsum = pop.reduce((a, p) => a + sc.get(p.id), 0);
  for (const { k } of AXES) {
    const v = all.map(p => p.scene[k]), m = v.reduce((a, b) => a + b, 0) / v.length;
    const sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1;
    const pm = wsum ? pop.reduce((a, p) => a + sc.get(p.id) * p.scene[k], 0) / wsum : m;
    mu.push(clamp(1.5 * (pm - m) / sd, -1.5, 1.5));
  }
  // '인터넷에 많이 올라온 곳' 표시: 점수 상위 30%(최소 .5)
  const cut = Math.max(.5, [...sc.values()].sort((a, b) => b - a)[Math.floor(sc.size * .3)] ?? 1);
  return { mu, popular: pop.filter(p => sc.get(p.id) >= cut).map(p => p.id) };
}

/** 구간 취향(0~1): 이 사람이 좋아할 확률의 공원 안 구간 순위. 공원 밖은 0 */
export function tasteLike(model, taste) {
  const g = model.g, raw = g.edges.map(e => taste.like(xOf(e.scene)));
  const ids = g.edges.filter(e => e.inPark).map(e => e.id).sort((a, b) => raw[a] - raw[b]);
  const rank = new Float64Array(g.edges.length); ids.forEach((id, r) => { rank[id] = r / Math.max(1, ids.length - 1); });
  return e => (e.inPark ? rank[e.id] : 0);
}
/** 장소 취향(0~1): 공원 안 장소 중 상대 위치 */
export function placeTaste(model, taste) {
  const ps = model.places.filter(p => p.scene), raw = new Map(ps.map(p => [p.id, taste.like(xOf(p.scene))]));
  const lo = Math.min(...raw.values()), hi = Math.max(...raw.values());
  return id => (raw.has(id) ? (hi > lo ? (raw.get(id) - lo) / (hi - lo) : .5) : .5);
}
/** 가장 좋아하는 장면 축(위에서부터) */
export const topAxes = taste => taste.mu.slice(1).map((v, i) => [v, AXES[i].k]).sort((a, b) => b[0] - a[0]);
