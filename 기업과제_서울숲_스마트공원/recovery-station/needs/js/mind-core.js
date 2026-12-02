// 40초 마음 게임 계산부. 화면은 mind-game.js, 코스 연결은 tour-maeum.js.
//
// '어느 쪽이 좋아요?'라고 묻지 않고, 행동·반응 속도로 마음을 읽는 암시적 과제 4판
//   ① 정육면체 붙잡기(기운)   네커 큐브가 10초 동안 몇 번 뒤집혀 보였나 — 의식적 주의력이 지칠수록 붙잡기 어려움
//   ③ 내 자리 놓기(사람)      잔디밭 위에서 다른 사람과 둔 거리(m) — 오늘 편한 개인 공간
//   ④ 당기기·밀어내기(사람)   사람 많은 사진 vs 한적한 사진을 당길 때·밀 때 반응 속도 차 — 스스로도 모르는 끌림·꺼림
//   ⑥ 편한 밝기 맞추기(빛)    공원 사진을 눈이 가장 편한 밝기로 맞춘 값
// 마음 축 3개(−1~1)로 바꾼 뒤 → 장면 축 7개(taste-core.js AXES) 가중치 → 숲이팅과 같은 길 비용·장소 점수 연결
// 기준값(뒤집힘 2.5번, 거리 3m, 속도 차 300ms)은 팀 가정. 연구는 방향만 정함 — 현장 표본으로 다시 맞출 것
import { AXES } from './taste-core.js?v=3';

const clamp = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));
const sig = z => 1 / (1 + Math.exp(-z));
export const EVID_LABEL = { strong: '근거 강함', mid: '근거 보통', weak: '근거 약함' };

export const CUBE = { sec: 10, mid: 2.5, span: 2.5 };          // 10초에 2.5번 뒤집히면 보통, 0번이면 여유(+1), 5번 이상이면 지침(−1)
export const SEAT = { sceneM: 24, mid: 3, span: 2.5 };          // 잔디밭 가로 24m로 봄. 3m면 보통, 0.5m 이하 함께(+1), 5.5m 이상 혼자(−1)
export const AAT = { span: 300 };                               // 사람 사진 접근 편향 ±300ms면 끝값
export const PEOPLE_W = { seat: .6, aat: .4 };                  // 사람 축 = 자리 놓기 60% + 당기기·밀어내기 40%

export const TASKS = {
  cube: { axis: 'energy', title: '정육면체 붙잡기', evid: 'strong',
    src: 'Kaplan(1995) 주의 회복 이론, Tennessen & Cimprich(1995) — 네커 큐브를 한 모양으로 붙잡는 힘은 의식적 주의력의 지표로 쓰이고, 지칠수록 더 자주 뒤집혀 보여요.' },
  seat: { axis: 'people', title: '내 자리 놓기', evid: 'strong',
    src: 'Hall(1966) 개인 공간, Hayduk(1978) 편안한 대인 거리 — 사람마다, 그날 마음마다 편하게 느끼는 거리가 달라요. 긴장할수록 멀리 앉아요.' },
  aat: { axis: 'people', title: '당기기·밀어내기', evid: 'strong',
    src: 'Rinck & Becker(2007) 접근-회피 과제 — 끌리는 대상은 당기는 손이, 꺼리는 대상은 미는 손이 더 빨라요. 테두리 색으로만 규칙을 정해 사진 내용은 의식하지 않게 해요.' },
  light: { axis: 'light', title: '편한 밝기 맞추기', evid: 'mid',
    src: 'Valdez & Mehrabian(1994) — 밝고 따뜻한 빛은 기분을 끌어올리고, 어둡고 차분한 빛은 마음을 가라앉혀요. 맞춘 밝기가 지금 원하는 빛이에요.' },
};
export const AXIS_INFO = {
  energy: { label: '기운', neg: '쉬고 싶어요', pos: '여유 있어요', mid: '그때그때' },
  people: { label: '사람', neg: '혼자가 편해요', pos: '함께가 좋아요', mid: '상관없어요' },
  light: { label: '빛', neg: '그늘이 좋아요', pos: '햇볕이 좋아요', mid: '상관없어요' },
};

export const scoreCube = flips => clamp((CUBE.mid - flips) / CUBE.span);
export const scoreSeat = m => clamp((SEAT.mid - m) / SEAT.span);
/** trials: [{kind:'crowd'|'quiet', dir:'pull'|'push', rt(초), ok}] → {bias(ms, +면 사람 사진에 끌림), score, n} */
export function scoreAAT(trials) {
  const ok = trials.filter(t => t.ok), mean = (k, d) => { const v = ok.filter(t => t.kind === k && t.dir === d).map(t => t.rt * 1000); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const cp = mean('crowd', 'pull'), cs = mean('crowd', 'push'), qp = mean('quiet', 'pull'), qs = mean('quiet', 'push');
  if ([cp, cs, qp, qs].some(v => v == null)) return { bias: 0, score: 0, n: ok.length, valid: false };
  const bias = (cs - cp) - (qs - qp);   // 사람 사진을 미는 것보다 당기는 게 빠른 정도 − 한적한 사진의 같은 값
  return { bias: Math.round(bias), score: clamp(bias / AAT.span), n: ok.length, valid: true };
}
export const scoreLight = v => clamp((v - .5) * 2);

/** raw: {flips, seatM, aat(trials), bright 0~1} → 마음 프로필 */
export function scoreMind(raw) {
  const a = scoreAAT(raw.aat), seat = scoreSeat(raw.seatM);
  const people = a.valid ? PEOPLE_W.seat * seat + PEOPLE_W.aat * a.score : seat;
  return {
    energy: scoreCube(raw.flips), people, light: scoreLight(raw.bright),
    mixed: { people: a.valid && Math.abs(seat) >= .2 && Math.abs(a.score) >= .2 && Math.sign(seat) !== Math.sign(a.score) },   // 두 사람 과제가 엇갈림
    raw: { flips: raw.flips, seatM: Math.round(raw.seatM * 10) / 10, bias: a.bias, aatN: a.n, bright: Math.round(raw.bright * 100) },
  };
}

const lv = v => (v <= -.2 ? -1 : v >= .2 ? 1 : 0);
/** 마음 유형 이름: 기운 + (사람 × 빛) */
export function mindType(m) {
  const E = lv(m.energy), S = lv(m.people), L = lv(m.light);
  const adj = E < 0 ? '충전이 필요한' : E > 0 ? '에너지 넘치는' : '잔잔한';
  const noun = S < 0 ? (L < 0 ? '숲속 은신처형' : L > 0 ? '햇살 아래 나 홀로형' : '나 홀로 산책형')
    : S > 0 ? (L < 0 ? '나무 그늘 수다형' : L > 0 ? '햇살 광장형' : '함께 걷기형')
      : (L < 0 ? '그늘 산책형' : L > 0 ? '햇볕 산책형' : '자유 산책형');
  const emoji = (E < 0 ? '🔋' : E > 0 ? '⚡' : '🌿') + (S < 0 ? '🫧' : S > 0 ? '🤝' : '') + (L < 0 ? '🌳' : L > 0 ? '☀️' : '');
  return { name: `${adj} ${noun}`, emoji };
}
/** 코스를 어떻게 짜는지 쉬운 말로 */
export function mindPlan(m) {
  const E = lv(m.energy), S = lv(m.people), L = lv(m.light), out = [];
  if (E < 0) out.push('나뭇잎·물가처럼 은은한 자연이 많은 곳으로, 쉬는 곳을 자주 끼워요');
  if (E > 0) out.push('볼거리가 많고 활기 있는 곳을 넣어요');
  if (S < 0) out.push(`붐비는 곳과 상가 옆 길은 피해 한적하게 가요${m.raw?.seatM ? ` (오늘 편한 거리 약 ${m.raw.seatM}m)` : ''}`);
  if (S > 0) out.push('사람이 모이는 광장·잔디밭을 지나가요');
  if (L < 0) out.push('나무 그늘이 많은 길을 골라요');
  if (L > 0) out.push('햇볕 들고 탁 트인 길을 골라요');
  if (!out.length) out.push('지금은 어느 쪽도 괜찮아 보여서, 평소 추천에 가깝게 짜요');
  return out;
}

/**
 * 마음 → 장면 축 가중치(절편 + AXES 7개). 숲이팅의 취향 모델과 같은 꼴(like(x)·mu)이라 tasteLike·placeTaste에 그대로 넣음
 * 방향 근거: 지침 → 은은한 자연(Kaplan 1995: 숲 그늘·물가·한적), 여유 → 복잡한 자극(Berlyne 1971: 활기·볼거리),
 *           혼자 → 한적·은신(Appleton 1975), 어울림 → 활기·잔디, 그늘 → 숲 그늘, 햇볕 → 탁 트임. 크기는 팀 가정
 */
const DIR = {
  energyNeg: { canopy: .8, water: .8, quiet: 1, lively: -1 },
  energyPos: { lively: 1, open: .5, flower: .3, quiet: -.3 },
  peopleNeg: { quiet: 1, lively: -.8, canopy: .3 },
  peoplePos: { lively: .8, open: .5, quiet: -.5 },
  lightNeg: { canopy: 1, open: -.5 },
  lightPos: { open: 1, canopy: -.5, water: .3 },
};
export const MIND_GAIN = 2;
export function mindTaste(m) {
  const w = Object.fromEntries(AXES.map(a => [a.k, 0]));
  for (const k of ['energy', 'people', 'light']) {
    const v = m[k]; if (!v) continue;
    for (const [ax, d] of Object.entries(DIR[k + (v < 0 ? 'Neg' : 'Pos')])) w[ax] += Math.abs(v) * d;
  }
  const mu = [0, ...AXES.map(a => MIND_GAIN * w[a.k])];
  return { mu, like: x => sig(x.reduce((s, xi, i) => s + xi * mu[i], 0)), flat: mu.every(v => Math.abs(v) < 1e-6) };
}
