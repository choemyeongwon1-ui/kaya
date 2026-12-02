// 숲고리즘 계산부(화면 없음). 영수증 다음 화면(soop-receipt.js)에서 씀.
//
// ① 사람 모델 u ~ N(μ, Σ): 장면 7축(숲 그늘·물가·탁 트임·꽃·동물·한적함·활기)에 대한 베이지안 로지스틱 회귀(taste-core.js Taste)
//    · 사전 μ0 = 마음 놀이 결과(mind-core.js mindTaste), Σ0 = S0²·I
//    · 관측 1: 코스 장소 표정  x = 그 장소 장면 특징, y = (표정 − 1) / 4   (좋아요 1 · 보통 .5 · 별로 0)
//    · 관측 2: 영수증 '제일 좋았던 곳' → 그 장소를 한 번 더 y = 1
//    · 관측 3: 영수증 '좋았던 이유' 칩 → 그 축 쪽 장면(특징 +.5)을 y = 1  (예: 그늘이 시원해서 → 숲 그늘)
//    · 지난 방문에서 배운 μ가 이 기기에 있으면 그걸 사전으로 이어 씀(다음 방문 때 더 정확해짐)
// ② 가게 모델 x_s: 같은 7축. OSM 태그·좌표로 확인되는 것만 → 서울숲까지 거리(숲 그늘 쪽), 반경 100m 가게 수(활기/한적함),
//    바깥 자리 태그(탁 트임), 꽃집(꽃). 모르는 축은 0.5(가운데 = 영향 없음)
//    + 가게 치우침 b_s: 추천을 본 사람 중 '여기 갈래요'를 누른 비율(모두의 기록, 시연에선 이 기기 기록) → 많이 고른 가게일수록 +
// ③ 고르기: 톰슨 샘플링 — u를 사후분포에서 한 번 뽑아 점수 σ(u·x_s + b_s) − 거리 비용 − 프랜차이즈 감점 → 위 3곳
//    (확신이 적을수록 매번 조금씩 다른 가게를 시험해 봄 = 새 가게 발견, 많이 배울수록 결과가 안정)
// ④ 피드백: '여기 갈래요' → 가게 b_s 갱신(모두) + 사람 모델에 그 가게를 y = 1로 추가(나)
import { Taste, AXES, xOf } from './taste-core.js?v=3';

export const S0 = 1.2;                 // 사전 표준편차(팀 가정)
export const DIST_W = .12, BRAND_W = .08, MAX_M = 700, TAG_W = .04, PARTNER_W = .05, WALK_MAX = 1200;   // WALK_MAX: 산책 끝난 곳에서 걸어서 약 16분까지(팀 가정).   // TAG_W·PARTNER_W: 팀원 shoppick.js(허프 효용)의 태그 일치·제휴 가산을 확률 칸으로 줄인 값(팀 가정)   // 거리 비용(700m에서 −0.12), 프랜차이즈 감점(성수 지구단위계획 고시 2026-503의 동네 가게 방향, 팀 정책)
const ME_KEY = 'sf-soop-me', SHOP_KEY = 'sf-soop-shops';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sig = z => 1 / (1 + Math.exp(-z));
export const LABEL = Object.fromEntries(AXES.map(a => [a.k, a.label]));

export const TAG_AXIS = {
  '그늘이 시원해서': { canopy: 1 }, '조용해서': { quiet: 1 }, '경치가 좋아서': { open: 1, water: .5 },
  '아이가 좋아해서': { animal: .6, lively: .4 }, '쉴 곳이 있어서': { canopy: .5, quiet: .5 },
};
const store = { get: k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

/** 사람 모델: 놀이(사전) + 표정 + 좋았던 곳 + 이유 칩 */
export function fitUser(algo, best, tags, noMemory = false) {
  const mem = noMemory ? null : store.get(ME_KEY), prior = mem?.mu?.length === algo.mu0.length ? mem.mu.map((m, i) => (m + algo.mu0[i]) / 2) : algo.mu0;
  const t = new Taste(prior, S0), used = [];
  for (const o of algo.obs) if (o.y != null) { t.add(o.x, o.y); used.push({ kind: 'face', n: o.n, y: o.y }); }
  const b = algo.obs.find(o => o.n === best); if (b) { t.add(b.x, 1); used.push({ kind: 'best', n: best }); }
  for (const tag of tags) {
    const f = TAG_AXIS[tag]; if (!f) continue;
    t.add(xOf(Object.fromEntries(AXES.map(a => [a.k, .5 + .5 * (f[a.k] ?? 0)]))), 1); used.push({ kind: 'tag', n: tag });
  }
  return { t, used, fromMemory: !!mem };
}

/** 가게 특징(7축). dense 순위는 같은 동네 가게들 안에서 */
export function shopVec(s, denseRank) {
  const r = denseRank(s.dense);
  return { canopy: clamp(1 - s.park_m / 400), quiet: 1 - r, lively: r, open: s.outdoor ? 1 : .5, water: .5, flower: s.kind === 'florist' ? 1 : .5, animal: .5 };
}
const shopBias = (tbl, id) => { const c = tbl[id]; if (!c) return 0; const p = (c.used + 1) / (c.shown + 5); return clamp(Math.log(p / .2), -1, 1); };   // 사전 이용률 20%

// Σ = L·Lᵀ (촐레스키) → 사후에서 한 번 뽑기
function chol(S) { const n = S.length, L = S.map(() => Array(n).fill(0)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = S[i][j]; for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k]; L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-9)) : s / L[j][j]; } return L; }
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
function sampleW(t) { const L = chol(t.S), z = t.mu.map(gauss); return t.mu.map((m, i) => m + L[i].reduce((s, l, k) => s + l * z[k], 0)); }

/** 쿠폰 종류(cat) 안에서 위 k곳. 반환: [{ s, x, mean, why }] + 후보 수 */
export function recommend(t, shops, cat, k = 3, want = new Set()) {
  const ds = shops.map(s => s.dense).sort((a, b) => a - b);
  const denseRank = v => { let i = 0; while (i < ds.length && ds[i] < v) i++; return i / Math.max(1, ds.length - 1); };
  const tbl = store.get(SHOP_KEY) ?? {}, w = sampleW(t), mu = t.mu, idx = key => AXES.findIndex(a => a.k === key) + 1;
  const pool = shops.filter(s => s.cat === cat && (s.walk_m != null ? s.walk_m <= WALK_MAX : s.park_m <= MAX_M)).map(s => {
    // 거리 비용: 산책이 끝난 곳에서 걸어가는 거리(walk_m, 보행 그래프)가 있으면 그것, 없으면 공원까지 거리
    const f = shopVec(s, denseRank), x = xOf(f), b = shopBias(tbl, s.id), cost = DIST_W * (s.walk_m ?? s.park_m) / MAX_M + (s.brand ? BRAND_W : 0);
    const hit = (s.tags ?? []).filter(g => want.has(g)), bonus = TAG_W * hit.length + (s.partner ? PARTNER_W : 0);
    const why = ['canopy', 'quiet', 'lively', 'open', 'flower'].filter(key => mu[idx(key)] > .15 && f[key] > .55).sort((p, q) => mu[idx(q)] * (f[q] - .5) - mu[idx(p)] * (f[p] - .5)).slice(0, 2);
    return { s, x, f, why, hit, pick: sig(w.reduce((a, wi, i) => a + wi * x[i], 0) + b) - cost + bonus, mean: t.like(x), bias: b };
  }).sort((a, b) => b.pick - a.pick);
  return { top: pool.slice(0, k), n: pool.length };
}

/** 추천을 보여 준 기록(모두의 b_s 분모) */
export function markShown(ids) { const tbl = store.get(SHOP_KEY) ?? {}; for (const id of ids) { tbl[id] ??= { shown: 0, used: 0 }; tbl[id].shown++; } store.set(SHOP_KEY, tbl); }
/** '여기 갈래요': 가게 b_s(모두) + 사람 모델(나)에 반영하고 이 기기에 내 μ를 남김 */
export function choose(t, r) {
  const tbl = store.get(SHOP_KEY) ?? {}; tbl[r.s.id] ??= { shown: 1, used: 0 }; tbl[r.s.id].used++; store.set(SHOP_KEY, tbl);
  t.add(r.x, 1); store.set(ME_KEY, { mu: t.mu, at: Date.now() });
}
export const topLikes = t => t.mu.slice(1).map((v, i) => [v, AXES[i].k]).filter(([v]) => v > .3).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([, k]) => LABEL[k]);

// 팀원 shoppick.js wantTags 그대로: 산책 기록 → 이 사람이 좋아할 가게 태그
export function wantTags(walk = {}) {
  const want = new Set(), liked = new Set(walk.liked ?? []), feels = walk.feels ?? 20;
  if (liked.has('quiet') || liked.has('shade') || liked.has('water')) want.add('quiet');
  if (liked.has('lively') || liked.has('open')) want.add('lively');
  if ((walk.tired ?? 0) >= .5) { want.add('seats'); want.add('quiet'); }
  if (walk.company === 'kids') want.add('kids');
  if (walk.company === 'elders') { want.add('seats'); want.add('nostairs'); }
  if (walk.company === 'pet') want.add('pet');
  if (feels >= 28) want.add('aircon'); else if (feels >= 15 && feels < 26 && liked.has('open')) want.add('terrace');
  if (want.has('quiet') && want.has('lively')) { want.delete('quiet'); want.delete('lively'); }
  return want;
}
export const TAG_WORD = { quiet: '조용한', lively: '활기찬', seats: '앉을 자리 넉넉한', kids: '아이와 가기 좋은', nostairs: '계단 없는', pet: '반려견 함께', aircon: '시원한 실내', terrace: '바깥 자리 있는' };
