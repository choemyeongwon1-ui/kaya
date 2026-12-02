// 10초 마음 게임 계산부. 화면은 mind-game.js, 코스 연결은 tour-maeum.js.
//
// ① 마음 축 3개를 그림 활동 6판으로 잼 — 고르지 않고 손동작 하나(섞기·톡톡·경계 끌기·앉히기·물들이기·데려다 놓기)로 '얼마나'(−1~1)를 받음
//    축마다 다른 그림으로 두 번 → 둘 다 뚜렷한데 방향이 엇갈리면 '상관없음'
//    energy(기운): − 지쳐서 회복이 필요 / + 여유가 있어 자극을 원함
//    people(사람): − 혼자·경계 / + 사람과 어울리고 싶음
//    light(빛):    − 그늘·보호 / + 햇볕·탁 트인 전망
// ② 활동 시간은 기록만 함(활동마다 길이가 달라 고르는 속도처럼 쓰지 않음)
// ③ 마음 축 → 장면 축 7개(taste-core.js AXES) 가중치 → 숲이팅과 같은 길 비용·장소 점수 연결(tasteLike·placeTaste)에 넣음
//    즉 길찾기 코드는 그대로 두고 '이 사람이 좋아할 장면'만 마음으로 정함
import { AXES } from './taste-core.js?v=3';

const clamp = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));
const sig = z => 1 / (1 + Math.exp(-z));
export const EVID = { strong: 1, mid: .75, weak: .5 };   // 근거 세기 → 반영 비중
export const EVID_LABEL = { strong: '근거 강함', mid: '근거 보통', weak: '근거 약함' };

/**
 * 질문 6개. a·b = 두 보기, v = a를 고르면 축에 더하는 방향(b는 반대). pic: mind-game.js 그림 이름.
 * 문구·근거는 팀 '10초 마음 게임' 기획안을 따름
 */
export const QUESTIONS = [
  { id: 'q1', act: 'mix', hint: '오늘 서울숲에 깔고 싶은 돗자리 무늬를 섞어서 만들어요', ends: ['잔잔하게', '알록달록'], axis: 'energy', title: '돗자리 무늬 만들기', evid: 'mid', v: -1,
    a: { pic: 'ill_stripe', label: '잔잔한 줄무늬', mean: '머리가 이미 바빠 자극을 줄이고 싶음' },
    b: { pic: 'ill_busy', label: '알록달록 무늬', mean: '여유가 있어 자극을 더 원함' },
    src: 'Berlyne(1971) 각성-복잡도 이론 — 이미 긴장한 사람은 단순한 자극을, 지루한 사람은 복잡한 자극을 더 좋아해요.' },
  { id: 'q2', act: 'tap', hint: '산책길에서 주운 돌이에요. 눈길이 가는 곳 3군데를 톡톡 눌러 보세요', axis: 'people', title: '돌 들여다보기', evid: 'weak', v: 1, one: 'ill_rock',
    a: { label: '얼굴이 보였어요', mean: '사람과 이어지고 싶은 마음이 큼' },
    b: { label: '그냥 돌 무늬예요', mean: '지금은 사람에게 쓸 여유가 적음' },
    src: 'Epley 외(2008) — 외로운 사람은 사물도 사람처럼 보는 경향이 커져요. 얼굴 찾기와 바로 연결한 연구는 아직 적어요.' },
  { id: 'q3', act: 'split', hint: '쉼터에 큰 창을 낸다면? 가운데 선을 끌어 두 풍경을 원하는 만큼 나눠요', axis: 'energy', title: '창문 풍경 나누기', evid: 'strong', v: -1,
    a: { pic: 'ill_leaves', label: '흔들리는 나뭇잎 그림자', mean: '집중하느라 지친 머리 쉬고 싶음' },
    b: { pic: 'ill_festival', label: '축제 불빛 거리', mean: '머리에 아직 여유가 있어 북적임을 즐길 수 있음' },
    src: 'Kaplan(1989) 주의 회복 이론, Staats 외(2003) — 머리가 지치면 은은하게 눈길을 끄는 자연 장면을 더 원하고, 그걸 보면 회복돼요.' },
  { id: 'q4', act: 'seat', hint: '주말 오후 잔디밭이에요. ‘나’를 끌어 돗자리 펼 곳에 놓아요', axis: 'people', title: '자리 잡기', evid: 'mid', v: 1,
    a: { pic: 'ill_crowd', label: '무리 한가운데', mean: '남과 가까워도 편한 날' },
    b: { pic: 'ill_corner', label: '벽 등진 구석', mean: '나는 숨고 남은 보고 싶은 경계 모드' },
    src: 'Hall(1966) 개인 공간, Sommer(1969) 자리 고르기, Appleton(1975) 조망-은신 — 긴장할수록 등을 가리고 앞을 볼 수 있는 자리를 찾아요.' },
  { id: 'q5', act: 'tint', hint: '오늘 우리 코스에 꽂을 깃발이에요. 마음에 드는 색으로 물들여요', ends: ['청록', '노랑·주황'], axis: 'light', title: '깃발 물들이기', evid: 'strong', v: -1,
    a: { pic: 'ill_teal', label: '차분한 청록', mean: '마음을 가라앉히고 싶음 → 그늘' },
    b: { pic: 'ill_sun', label: '쨍한 노랑·주황', mean: '기분을 끌어올리고 싶음 → 햇볕' },
    src: 'Valdez & Mehrabian(1994) — 밝고 진한 색일수록 사람을 들뜨게 하고, 초록·청록 계열은 편안하게 느껴져요.' },
  { id: 'q6', act: 'place', hint: '한참 걸었어요. 사람을 끌어 잠깐 쉴 곳에 데려다 놓아요', axis: 'light', title: '쉴 곳 정하기', evid: 'mid', v: -1,
    a: { pic: 'ill_tree', label: '큰 나무 그늘 아래', mean: '쉬면서 보호받고 싶음' },
    b: { pic: 'ill_hill', label: '멀리 보이는 언덕 위', mean: '시야를 넓히고 바깥으로 나가고 싶음' },
    src: 'Appleton(1975) 조망-은신 이론 — 사람은 숨을 곳과 내다볼 곳을 함께 찾고, 어느 쪽을 더 원하는지는 그때 마음에 따라 달라요.' },
];
export const AXIS_INFO = {
  energy: { label: '기운', neg: '쉬고 싶어요', pos: '여유 있어요', mid: '그때그때' },
  people: { label: '사람', neg: '혼자가 편해요', pos: '함께가 좋아요', mid: '상관없어요' },
  light: { label: '빛', neg: '그늘이 좋아요', pos: '햇볕·전망이 좋아요', mid: '상관없어요' },
};

/**
 * answers: [{q(질문), val(−1~1, +면 보기 a 쪽), rt: 초}] → 마음 프로필 {energy, people, light (−1~1), mixed{축: bool}}
 * 축 값 = Σ(근거 비중 × val × 방향) / Σ근거 비중. 같은 축 두 활동이 모두 ±0.25 넘게 뚜렷한데 방향이 다르면 '상관없음'(0)
 */
export function scoreMind(answers) {
  const sum = { energy: 0, people: 0, light: 0 }, max = { energy: 0, people: 0, light: 0 }, signs = { energy: [], people: [], light: [] };
  for (const { q, val } of answers) {
    const s = clamp(val) * q.v;
    sum[q.axis] += EVID[q.evid] * s; max[q.axis] += EVID[q.evid];
    if (Math.abs(s) >= .25) signs[q.axis].push(Math.sign(s));
  }
  const mixed = {}, out = {};
  for (const k of Object.keys(sum)) {
    mixed[k] = new Set(signs[k]).size > 1;
    out[k] = mixed[k] ? 0 : max[k] ? clamp(sum[k] / max[k] * 1.3) : 0;   // 중간값으로 몰리는 활동 특성 보정(×1.3, 팀 가정)
  }
  return { ...out, mixed, secs: Math.round(answers.reduce((a, x) => a + x.rt, 0)) };
}

const lv = v => (v <= -.2 ? -1 : v >= .2 ? 1 : 0);
/** 마음 유형 이름: 기운 + (사람 × 빛) */
export function mindType(m) {
  const E = lv(m.energy), S = lv(m.people), L = lv(m.light);
  const adj = E < 0 ? '충전이 필요한' : E > 0 ? '에너지 넘치는' : '잔잔한';
  const noun = S < 0 ? (L < 0 ? '숲속 은신처형' : L > 0 ? '언덕 위 관망형' : '나 홀로 산책형')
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
  if (S < 0) out.push('붐비는 곳과 상가 옆 길은 피해 한적하게 가요');
  if (S > 0) out.push('사람이 모이는 광장·잔디밭을 지나가요');
  if (L < 0) out.push('나무 그늘이 많은 길을 골라요');
  if (L > 0) out.push('햇볕 들고 탁 트인 길을 골라요');
  if (!out.length) out.push('지금은 어느 쪽도 괜찮아 보여서, 평소 추천에 가깝게 짜요');
  return out;
}

/**
 * 마음 → 장면 축 가중치(절편 + AXES 7개). 숲이팅의 취향 모델과 같은 꼴(like(x)·mu)이라 tasteLike·placeTaste에 그대로 넣음
 * 방향 근거: 지침 → 은은한 자연(Kaplan 1989: 숲 그늘·물가·한적), 여유 → 복잡한 자극(Berlyne 1971: 활기·볼거리),
 *           혼자·경계 → 한적·은신(Appleton 1975), 어울림 → 활기·잔디, 그늘 → 숲 그늘, 햇볕·전망 → 탁 트임. 크기는 팀 가정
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
