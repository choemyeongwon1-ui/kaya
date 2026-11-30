// 「도시 흐름」 기록기 (Supabase Edge Function · Deno)
// 서울시 실시간 도시데이터(citydata)를 10분마다 public.flow_log 에 쌓습니다(pg_cron이 호출).
//  - 장소별 인구 범위·혼잡도, 지하철 승하차(5·10·30분·누적), 날씨(기온·습도·풍속·강수·미세먼지), 연령·거주 비율(extra)
//  - 장소 집계값만 저장 — 개인 식별정보 없음
//  - 같은 장소·같은 서울시 갱신 시각(ppltn_time)은 한 번만 저장(중복 무시)
// 용도: 역 하차 → 서울숲 인구 비율, 날씨 효과를 회귀로 추정(가정값 대체)
// 배포: supabase functions deploy flow-log (JWT 검사 켬 — pg_cron 'flow-log-10min'이 Vault 'anon_key'로 호출)
const AREAS = ['서울숲공원', '뚝섬역', '성수카페거리', '뚝섬한강공원'];
const MIN_GAP = 4 * 60 * 1000;   // 외부에서 연달아 불러도 서울시 API를 과하게 쓰지 않게
let lastRun = 0;

const num = (v: unknown) => (v == null || v === '' || isNaN(Number(v)) ? null : Number(v));
const int = (v: unknown) => { const n = num(v); return n == null ? null : Math.round(n); };

Deno.serve(async () => {
  if (Date.now() - lastRun < MIN_GAP) return out({ skipped: 'too soon' });
  lastRun = Date.now();
  const url = Deno.env.get('SUPABASE_URL'), sr = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !sr) return out({ error: 'no supabase env' }, 500);
  try {
    const key = await apiKey(url, sr);
    if (!key) return out({ error: 'SEOUL_API_KEY not set' }, 500);
    // 장소마다 최대 60초 — 하나가 멈춰도 나머지는 저장(함수 전체 제한 150초)
    const t0 = Date.now(), ms: number[] = [];
    const res = await Promise.allSettled(AREAS.map((a, i) =>
      fetch(`http://openapi.seoul.go.kr:8088/${key}/json/citydata/1/5/${encodeURIComponent(a)}`, { signal: AbortSignal.timeout(60000) })
        .then(r => r.json()).finally(() => { ms[i] = Date.now() - t0; })));
    const rows = res.map((r, i) => {
      const c = r.status === 'fulfilled' ? r.value?.CITYDATA : null;
      if (!c) return null;
      const p = (c.LIVE_PPLTN_STTS ?? [])[0] ?? {}, w = (c.WEATHER_STTS ?? [])[0] ?? {}, s = c.LIVE_SUB_PPLTN ?? {};
      const extra: Record<string, number | null> = {};
      for (const k of Object.keys(p)) if (/RATE/.test(k)) extra[k.toLowerCase()] = num(p[k]);
      return {
        area: c.AREA_NM ?? AREAS[i],
        ppltn_time: p.PPLTN_TIME ? String(p.PPLTN_TIME).replace(' ', 'T') : null,
        congest_lvl: p.AREA_CONGEST_LVL ?? null,
        ppltn_min: int(p.AREA_PPLTN_MIN), ppltn_max: int(p.AREA_PPLTN_MAX),
        sub_time: s.SUB_STN_TIME ?? null,
        sub_off10_min: int(s.SUB_10WTHN_GTOFF_PPLTN_MIN), sub_off10_max: int(s.SUB_10WTHN_GTOFF_PPLTN_MAX),
        sub_off30_min: int(s.SUB_30WTHN_GTOFF_PPLTN_MIN), sub_off30_max: int(s.SUB_30WTHN_GTOFF_PPLTN_MAX),
        sub_on10_min: int(s.SUB_10WTHN_GTON_PPLTN_MIN), sub_on10_max: int(s.SUB_10WTHN_GTON_PPLTN_MAX),
        sub_offday_min: int(s.SUB_ACML_GTOFF_PPLTN_MIN), sub_offday_max: int(s.SUB_ACML_GTOFF_PPLTN_MAX),
        temp: num(w.TEMP), humidity: num(w.HUMIDITY), wind_spd: num(w.WIND_SPD), weather_time: w.WEATHER_TIME ?? null,   // 체감온도 항목은 서울시에 없음 → 분석 때 계산
        rain: w.PRECIPITATION ?? null, precpt_type: w.PRECPT_TYPE ?? null,
        pm25: num(w.PM25), pm10: num(w.PM10), uv_lvl: w.UV_INDEX_LVL ?? null,
        extra: Object.keys(extra).length ? extra : null,
      };
    }).filter(r => r && r.ppltn_time);
    if (!rows.length) return out({ error: 'no data', ms, why: res.map(r => r.status === 'rejected' ? String(r.reason) : 'ok') }, 502);
    const ins = await fetch(`${url}/rest/v1/flow_log?on_conflict=area,ppltn_time`, {
      method: 'POST',
      headers: { apikey: sr, Authorization: `Bearer ${sr}`, 'Content-Type': 'application/json', Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(rows),
    });
    if (!ins.ok) return out({ error: 'insert ' + ins.status, detail: await ins.text() }, 502);
    return out({ ok: true, n: rows.length, areas: rows.map(r => r!.area), time: rows[0]!.ppltn_time, ms });
  } catch (e) {
    return out({ error: String(e) }, 502);
  }
});

let keyCache: string | null = null;
async function apiKey(url: string, sr: string): Promise<string | null> {
  const env = Deno.env.get('SEOUL_API_KEY');
  if (env) return env;
  if (keyCache) return keyCache;
  const r = await fetch(`${url}/rest/v1/rpc/get_seoul_api_key`, { method: 'POST', headers: { apikey: sr, Authorization: `Bearer ${sr}`, 'Content-Type': 'application/json' }, body: '{}' });
  if (!r.ok) return null;
  keyCache = await r.json();
  return keyCache;
}

function out(o: unknown, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
