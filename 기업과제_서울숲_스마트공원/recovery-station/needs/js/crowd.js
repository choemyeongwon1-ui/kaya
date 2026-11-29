// 거점 혼잡 추정(현장 계수 전 추정값).
// 요일·시각 곡선은 서울숲 보행 계수기 연구(조현민·권태경 2025, 한국조경학회지 53(4), 2022년 자료)가 보고한 모양에 맞췄습니다.
//  - Figure 3(p.56) 2022년 시각별 그림의 점을 픽셀로 읽은 값(data/seoulforest_hourly_2022.json, 24시간 평균이 본문의 평일 298·주말 479명/시와 일치)을 같은 비율로 줄인 곡선입니다.
//  - 평일: 12시가 최대(약 630), 오후~저녁 17~20시는 약 490→455로 평평, 21시 이후 급감
//  - 주말: 15~16시 최대(약 1,280) 후 계속 줄어듦. 본문의 '저녁에 재차 증가'는 그래프에 나타나지 않아 따르지 않음
//  - 토요일·일요일은 Figure 2b 일평균(511 vs 448명/시)으로 나눔. 금요일은 일평균이 화~목과 같아 평일과 같게 둠
// 실시간 인구 기록이 쌓이면 실측으로 바꿉니다.
const HOURS = Array.from({ length: 17 }, (_, i) => i + 6);            // 6~22시
const WEEKDAY  = [.14, .17, .19, .18, .22, .29, .45, .38, .36, .38, .38, .35, .34, .33, .33, .26, .15];
const FRIDAY   = WEEKDAY;
const SATURDAY = [.15, .19, .21, .27, .37, .46, .58, .71, .86, .97, .97, .82, .64, .50, .39, .28, .16];
const SUNDAY   = [.13, .16, .18, .24, .33, .40, .51, .62, .76, .85, .85, .72, .56, .44, .34, .25, .14];
export const CURVE_SRC = '조현민·권태경(2025) 서울숲 보행 계수기 연구의 요일·시간 패턴';

/** 요일·시각별 방문 수준 0~1 */
export function dayCurve(dow, hour) {
  if (hour < 6 || hour > 22) return .02;
  return (dow === 6 ? SATURDAY : dow === 0 ? SUNDAY : dow === 5 ? FRIDAY : WEEKDAY)[hour - 6];
}

/**
 * 날씨에 따른 이용 증감 (야외는 줄고 실내는 늘어남)
 * 비 소식(강수확률 60%↑) 때 야외 ×0.6은 같은 논문의 회귀에서 비가 가장 큰 감소 요인(β −0.587/−0.489 ≈ 약 40% 감소)인 것과 맞음.
 * 더위·미세먼지·호우 배수는 팀 가정(논문은 최적 기온 약 20~22℃, PM10이 늘수록 조금 줄어듦만 보고)
 */
function weatherFactor(type, wx = {}) {
  let k = 1;
  const heat = (wx.feels ?? 20) >= 33 ? 2 : (wx.feels ?? 20) >= 31 ? 1 : 0;
  const dust = (wx.pm25 ?? 0) >= 76 ? 2 : (wx.pm25 ?? 0) >= 36 ? 1 : 0;
  const rain = wx.heavyRain || (wx.precip ?? 0) >= 15 ? 2 : (wx.pop ?? 0) >= 60 ? 1 : 0;
  if (type === 'outdoor') k *= [1, .75, .5][heat] * [1, .8, .5][dust] * [1, .6, .25][rain];
  if (type === 'shade')   k *= [1, 1.1, .85][heat] * [1, .85, .55][dust] * [1, .6, .3][rain];
  if (type === 'indoor')  k *= [1, 1.35, 1.7][heat] * [1, 1.3, 1.6][dust] * [1, 1.4, 1.8][rain];
  return k * [1, .9, .7][Math.max(heat, dust, rain)];
}

/** 거점의 수용 대비 이용 비율과 추정 인원. 입구처럼 수용 인원이 없으면 null */
export function hubLoad(hub, dow, hour, wx) {
  if (hub.type === 'gate' || !hub.capacity) return null;
  const ratio = Math.min(1.35, dayCurve(dow, hour) * (.55 + .6 * hub.pull) * weatherFactor(hub.type, wx) * 1.15);
  return { ratio, people: Math.round(ratio * hub.capacity) };
}

export function crowdLabel(ratio) {
  return ratio >= .9 ? { key: 'very', label: '매우 혼잡', tone: 'critical' }
    : ratio >= .7 ? { key: 'busy', label: '혼잡', tone: 'serious' }
    : ratio >= .4 ? { key: 'normal', label: '보통', tone: 'warning' }
    : { key: 'free', label: '여유', tone: 'good' };
}

/** 길 혼잡을 시각에 맞춰 줄이는 배수 (가장 붐비는 주말 한낮 = 1) */
export const crowdScale = (dow, hour) => Math.max(.15, dayCurve(dow, hour) / .95);
export { HOURS as CROWD_HOURS };
