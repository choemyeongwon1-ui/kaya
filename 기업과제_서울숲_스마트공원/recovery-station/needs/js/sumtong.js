// 숨통 알고리즘 (SUMTONG) — 사람마다 '숨통 게이지'를 들고 걷는 길찾기. 숲이팅 버전 전용, 기존 대시보드 코드는 바꾸지 않음.
//
// 보통 길찾기: 구간 비용을 더해 가장 작은 길 (한 사람 = 한 숫자)
// 숨통 알고리즘: 사람이 걸으면서 게이지가 줄고(땡볕·붐빔·계단·비포장·상가 옆), 그늘에서 조금씩, 쉼터에 앉으면 가득 찬다.
//   → 게이지가 한 번도 바닥나지 않는 길 중, '지친 정도를 반영한 거리'가 가장 짧은 길을 찾는다.
//   핵심 규칙: 같은 길도 지친 상태에서 걸으면 더 비싸다(게이지가 낮을수록 구간 비용이 제곱으로 커짐).
//   그래서 앞에서 땡볕을 많이 걸은 사람은 뒤에서 그늘길·쉼터를 찾고, 기운이 남은 사람은 짧은 길로 간다. 같은 출발·도착이어도 사람(동행)마다 다른 길이 나온다.
// 계산: 노드마다 (비용, 남은 게이지) 쌍을 여러 개 들고 가는 라벨 탐색. 더 멀고 게이지도 적은 쌍은 버림(지배 제거).
//   자원 제약 최단경로(Irnich & Desaulniers 2005)의 틀이고, 쉼터에서 다시 차는 구조는 전기차 충전소 경로 문제와 같음.
// 첫날부터 동작: 쌓인 이용 자료 없이 동행(성인·아이 동반·어르신)과 오늘 체감온도만으로 계산한다.
import { MinHeap } from './graph-sooting.js';
import { STEP_PENALTY } from './config.js';

/**
 * 사람 유형별 값. 모두 팀 가정(출처 확정 전) — 최종 확정 때 근거를 남길 것.
 * speed: m/분 (기존 대시보드 SPEED 70·53과 같음) / cap: 게이지 크기
 * heat·crowd·stair·rough·biz: 1분(계단은 1회)당 줄어드는 양의 민감도 / shade: 그늘 1분당 회복 / sit: 쉼터에서 앉는 분
 */
export const PERSONA = {
  adult:  { label: '성인',       speed: 70, cap: 100, heat: 5,  crowd: 1.5, stair: 1,  rough: 0,   biz: 1,   shade: 2,   sit: 3 },
  kids:   { label: '아이 동반',  speed: 53, cap: 70,  heat: 8,  crowd: 3,   stair: 8,  rough: 2.5, biz: 2,   shade: 2.5, sit: 5 },
  senior: { label: '어르신',     speed: 53, cap: 60,  heat: 9,  crowd: 2,   stair: 12, rough: 3,   biz: 1,   shade: 2.5, sit: 5 },
};

const BIN = 10;          // 게이지를 10칸으로 나눠 칸마다 가장 싼 라벨 하나만 남김(라벨 수 폭발 방지)
export const FATIGUE = 1.5;   // 게이지가 바닥에 가까울수록 같은 길이 비싸지는 정도(가정). 비용 = 길이 × (1 + FATIGUE × (1 − 게이지/크기)²)
const SHADE_OK = .3;     // 볕 노출이 이 값 미만이면 그늘 구간(회복)

/** 체감온도 → 더위 세기 0~1 (WARM 26℃에서 시작, 33℃ '위험'에서 최대. 주제서 예시 기준값) */
export const heatLevel = t => Math.max(0, Math.min(1, (t - 26) / 7));

/** 구간 하나를 지날 때 게이지 변화량 (음수 = 줄어듦) */
export function drain(e, P, env) {
  const min = e.len / P.speed, sun = e.sun ?? .5, H = heatLevel(env.feels ?? 20);
  let d = P.heat * H * sun + P.crowd * e.crowd * (env.scale ?? 1) + (e.surface === 2 ? P.rough : 0) + (e.biz >= 3 ? P.biz : 0);
  let gain = sun < SHADE_OK ? P.shade * (1 - sun) * (H > 0 ? 1 : .5) : 0;
  return (gain - d) * min - (e.steps ? P.stair : 0);
}

/**
 * from → to. 반환: {edges, nodes, meters, minutes, sits:[노드], trace:[{at m, g}], minG, ok}
 * restNodes: Set(쉼터 근처 노드) / env: {feels 체감℃, scale 혼잡 배수}
 */
export function sumtongRoute(g, from, to, P, env, restNodes) {
  const labels = new Map();             // node → [label]
  const heap = new MinHeap();
  const start = { node: from, cost: 0, m: 0, gauge: P.cap, prev: null, e: null, sit: false };
  heap.push([0, start]);
  const bin = x => Math.min(BIN - 1, Math.max(0, Math.floor(x / P.cap * BIN)));
  const keep = L => {
    const arr = labels.get(L.node) ?? labels.set(L.node, []).get(L.node);
    const b = bin(L.gauge);
    for (const o of arr) if (o.cost <= L.cost && (o.gauge >= L.gauge || bin(o.gauge) === b)) return false;   // 더 싸고 게이지도 많은(또는 같은 칸) 라벨이 이미 있음
    for (let i = arr.length - 1; i >= 0; i--) if (arr[i].cost >= L.cost && (arr[i].gauge <= L.gauge || bin(arr[i].gauge) === b)) arr[i].dead = true, arr.splice(i, 1);
    arr.push(L); return true;
  };
  keep(start);
  let best = null;
  while (heap.size) {
    const [, L] = heap.pop();
    if (L.dead) continue;
    if (L.node === to) { best = L; break; }
    const nexts = [];
    // 쉼터에 앉기: 게이지 가득, 앉은 시간만큼 비용(걷는 거리로 환산)
    if (restNodes.has(L.node) && !L.sit && L.gauge < P.cap * .8)
      nexts.push({ node: L.node, cost: L.cost + P.sit * P.speed, m: L.m, gauge: P.cap, prev: L, e: null, sit: true });
    for (const { to: v, e } of g.adj[L.node]) {
      const gv = Math.min(P.cap, L.gauge + drain(e, P, env));
      if (gv < 0) continue;              // 숨통이 막히는 길은 못 감
      const tired = 1 - L.gauge / P.cap;
      nexts.push({ node: v, cost: L.cost + (e.len + (e.steps ? STEP_PENALTY : 0)) * (1 + FATIGUE * tired * tired), m: L.m + e.len, gauge: gv, prev: L, e, sit: false });
    }
    for (const N of nexts) if (keep(N)) heap.push([N.cost, N]);
  }
  if (!best) return null;
  const chain = [];
  for (let L = best; L; L = L.prev) chain.push(L);
  chain.reverse();
  const edges = chain.filter(L => L.e).map(L => L.e);
  return {
    edges, nodes: chain.filter(L => !L.sit).map(L => L.node), meters: Math.round(best.m),
    minutes: Math.round(best.m / P.speed + chain.filter(L => L.sit).length * P.sit),
    sits: chain.filter(L => L.sit).map(L => L.node), trace: chain.map(L => ({ at: Math.round(L.m), g: Math.round(L.gauge), node: L.node })),
    minG: Math.round(Math.min(...chain.map(L => L.gauge))), ok: true,
  };
}

/** 이미 정해진 길(예: 가장 짧은 길)을 이 사람이 걸으면 게이지가 어떻게 되는지 — 어디서 바닥나는지 찾음 */
export function walkGauge(path, P, env) {
  let gv = P.cap, at = 0, empty = null; const trace = [{ at: 0, g: P.cap, node: path.nodes[0] }];
  path.edges.forEach((e, i) => {
    gv = Math.min(P.cap, gv + drain(e, P, env)); at += e.len;
    if (gv < 0 && !empty) empty = { at: Math.round(at), node: path.nodes[i + 1] };
    trace.push({ at: Math.round(at), g: Math.round(gv), node: path.nodes[i + 1] });
  });
  return { trace, end: Math.round(gv), minG: Math.round(Math.min(...trace.map(t => t.g))), empty };
}
