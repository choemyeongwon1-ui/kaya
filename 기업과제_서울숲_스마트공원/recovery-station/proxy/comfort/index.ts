// 서울숲 도착 평가(표정 3개) 저장·집계 서버 (Supabase Edge Function · Deno)
// - POST: 표정 한 건 저장. 값을 검사하고, 날짜·시각은 서버(서울 시각)가 정함. 개인 식별 정보(이름·기기·좌표·IP)는 저장하지 않음
// - GET : 최근 N일(기본 90일) 합계만 돌려줌(개별 응답은 내보내지 않음) → 관리자 화면의 거점×시간대·상황별 쾌적도
// - POST {kind:'course'}: 마침 화면의 코스 전체 평가 한 건(들른 곳 순서·까닭) → 관리자 화면 '코스 흐름'
// - onsite: 평가 순간 공원 안이었는지(true/false/null) — 좌표는 받지 않음. 공원 밖(false) 응답은 합계에서 빼고 quality에 건수만 남김
// - byDay: 장소×날짜 합계(전후 비교·이중차분 검증용, 개별 응답 아님)
// - 표 public.comfort_votes · public.course_votes 는 RLS로 외부 접근이 막혀 있고, 이 서버만 service_role로 씀
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type' };
const PLACES = new Set(['family-lawn', 'mirror-pond', 'horse-plaza', 'stage', 'courts', 'visitor', 'forest-play', 'insect', 'butterfly', 'deer', 'lake', 'wetland', 'culture-ctr', 'water-museum']);
const REASONS = new Set(['crowded', 'far', 'boring', 'weather', 'facility', 'unsafe', 'dirty', 'bike', 'pet', 'quiet', 'view', 'rest', 'fun']);
const COMPANY = new Set(['alone', 'couple', 'friends', 'kids', 'elders', 'pet']);
// 코스 전체(kind:'course', 표 public.course_votes): 좋은 점(smooth 동선 자연스러움 · varied 볼거리 다양 · rested 쉬며 걷기 좋음)
// / 아쉬운 점(backtrack 되돌아감 · norest 쉴 곳 없음 · long 김 · short 짧음 · samey 비슷한 곳만)
const COURSE_REASONS = new Set(['smooth', 'varied', 'rested', 'backtrack', 'norest', 'long', 'short', 'samey']);
const NEEDS = new Set(['rest', 'walk', 'play', 'active', 'learn', 'meet']);
const URL_ = Deno.env.get('SUPABASE_URL')!, SR = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const H = { apikey: SR, Authorization: `Bearer ${SR}`, 'Content-Type': 'application/json' };

// 같은 접속지에서 10분에 30건까지(메모리에만, 저장 안 함) — 반복 누르기 완화용
const hits = new Map<string, number[]>();
function limited(ip: string) {
  const now = Date.now(), arr = (hits.get(ip) ?? []).filter(t => now - t < 600e3);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 30;
}
const num = (v: unknown, lo: number, hi: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 10) / 10)) : null; };

let cache: { at: number; key: string; body: string } | null = null;

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  try {
    if (req.method === 'POST') {
      const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'na';
      if (limited(ip)) return json({ error: 'too many' }, 429);
      const b = await req.json().catch(() => null);
      const k = new Date(Date.now() + 9 * 3600e3);
      // 시민 화면 접속 한 건(이용률 추정용) — 날짜·시각·공원 안 여부만
      if (b?.kind === 'visit') {
        const r = await fetch(`${URL_}/rest/v1/comfort_visits`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ day: k.toISOString().slice(0, 10), hour: k.getUTCHours(), onsite: typeof b.onsite === 'boolean' ? b.onsite : null }) });
        if (!r.ok) return json({ error: 'save failed' }, 502);
        cache = null;
        return json({ ok: true });
      }
      // 코스 전체 한 건(마침 화면)
      if (b?.kind === 'course') {
        const stops = Array.isArray(b.stops) ? b.stops.filter((s: unknown) => typeof s === 'string' && PLACES.has(s)).slice(0, 8) : [];
        if (!stops.length || ![1, 3, 5].includes(b.face)) return json({ error: 'bad input' }, 400);
        const int = (v: unknown, lo: number, hi: number) => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? v : null;
        const row = {
          face: b.face, stops, day: k.toISOString().slice(0, 10), hour: k.getUTCHours(),
          reasons: Array.isArray(b.reasons) ? [...new Set(b.reasons.filter((r: unknown) => typeof r === 'string' && COURSE_REASONS.has(r)))].slice(0, 6) : [],
          course: typeof b.course === 'string' && /^[a-z-]{1,20}$/.test(b.course) ? b.course : null,
          need: NEEDS.has(b.need) ? b.need : null, company: COMPANY.has(b.company) ? b.company : null,
          stay: int(b.stay, 10, 600), minutes: int(b.minutes, 0, 600), meters: int(b.meters, 0, 30000),
          feels: num(b.feels, -30, 50), pm25: num(b.pm25, 0, 500), crowd: int(b.crowd, 0, 3),
        };
        const r = await fetch(`${URL_}/rest/v1/course_votes`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(row) });
        if (!r.ok) return json({ error: 'save failed' }, 502);
        cache = null;
        return json({ ok: true });
      }
      if (!b || !PLACES.has(b.place) || ![1, 3, 5].includes(b.face)) return json({ error: 'bad input' }, 400);
      const row = {
        place: b.place, face: b.face,
        day: k.toISOString().slice(0, 10), hour: k.getUTCHours(),
        reasons: Array.isArray(b.reasons) ? [...new Set(b.reasons.filter((r: unknown) => typeof r === 'string' && REASONS.has(r)))].slice(0, 9) : [],
        feels: num(b.feels, -30, 50), pm25: num(b.pm25, 0, 500),
        crowd: Number.isInteger(b.crowd) && b.crowd >= 0 && b.crowd <= 3 ? b.crowd : null,
        company: COMPANY.has(b.company) ? b.company : null,
        onsite: typeof b.onsite === 'boolean' ? b.onsite : null,
      };
      const r = await fetch(`${URL_}/rest/v1/comfort_votes`, { method: 'POST', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify(row) });
      if (!r.ok) return json({ error: 'save failed' }, 502);
      cache = null;
      return json({ ok: true });
    }
    // GET: 합계
    const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get('days')) || 90));
    const key = String(days);
    if (cache && cache.key === key && Date.now() - cache.at < 60e3) return new Response(cache.body, { headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
    const since = new Date(Date.now() + 9 * 3600e3 - days * 864e5).toISOString().slice(0, 10);
    const r = await fetch(`${URL_}/rest/v1/comfort_votes?select=place,day,hour,face,reasons,feels,pm25,crowd,company,onsite&day=gte.${since}&limit=50000`, { headers: H });
    if (!r.ok) return json({ error: 'read failed' }, 502);
    const rows = await r.json() as { place: string; day: string; hour: number; face: number; reasons: string[]; feels: number | null; pm25: number | null; crowd: number | null; company: string | null; onsite: boolean | null }[];
    const quality = { all: rows.length, onsite: rows.filter(v => v.onsite === true).length, offsite: rows.filter(v => v.onsite === false).length, unknown: rows.filter(v => v.onsite == null).length };
    const byDay: Record<string, Record<string, { n: number; good: number; mid: number; bad: number; crowded: number; on: number }>> = {};
    const cell = () => ({ n: 0, good: 0, mid: 0, bad: 0 });
    const add = (c: ReturnType<typeof cell>, f: number) => { c.n++; f >= 4 ? c.good++ : f === 3 ? c.mid++ : c.bad++; };
    const places: Record<string, ReturnType<typeof cell> & { reasons: Record<string, number> }> = {};
    const byHour: Record<string, Record<number, ReturnType<typeof cell>>> = {};
    const cond: Record<string, ReturnType<typeof cell>> = { hot: cell(), notHot: cell(), dust: cell(), clean: cell(), crowded: cell(), calm: cell() };
    const company: Record<string, ReturnType<typeof cell>> = {};
    const all = cell();
    // 까닭 검증용: 평가 당시 실시간 혼잡 단계(0 여유~3 붐빔, 서울시 실시간 도시데이터)·체감온도(5℃ 구간)별로
    // 몇 건이었고 그중 '붐볐어요'·'덥거나 추웠어요'가 몇 건인지(합계만). 공원 전체 + 장소별
    type Bin = { n: number; crowded: number; weather: number };
    type Chk = { crowd: Record<number, Bin>; feels: Record<number, Bin> };
    const chkNew = (): Chk => ({ crowd: {}, feels: {} });
    const check = { total: chkNew(), places: {} as Record<string, Chk> };
    const tally = (c: Chk, v: { crowd: number | null; feels: number | null; reasons: string[] }) => {
      const hit = (b: Bin) => { b.n++; if (v.reasons?.includes('crowded')) b.crowded++; if (v.reasons?.includes('weather')) b.weather++; };
      if (v.crowd != null) hit(c.crowd[v.crowd] ??= { n: 0, crowded: 0, weather: 0 });
      if (v.feels != null) hit(c.feels[Math.floor(v.feels / 5) * 5] ??= { n: 0, crowded: 0, weather: 0 });
    };
    for (const v of rows) {
      if (v.onsite === false) continue;   // 공원 밖에서 누른 평가(시험·원격)는 분석에서 뺌
      const dd = ((byDay[v.place] ??= {})[v.day] ??= { n: 0, good: 0, mid: 0, bad: 0, crowded: 0, on: 0 });
      dd.n++; v.face >= 4 ? dd.good++ : v.face === 3 ? dd.mid++ : dd.bad++; if (v.reasons?.includes('crowded')) dd.crowded++; if (v.onsite) dd.on++;
      tally(check.total, v); tally(check.places[v.place] ??= chkNew(), v);
      add(all, v.face);
      const p = (places[v.place] ??= { ...cell(), reasons: {} });
      add(p, v.face);
      for (const x of v.reasons ?? []) p.reasons[x] = (p.reasons[x] ?? 0) + 1;
      add(((byHour[v.place] ??= {})[v.hour] ??= cell()), v.face);
      if (v.feels != null) add(v.feels >= 31 ? cond.hot : cond.notHot, v.face);
      if (v.pm25 != null) add(v.pm25 >= 36 ? cond.dust : cond.clean, v.face);
      if (v.crowd != null) add(v.crowd >= 2 ? cond.crowded : cond.calm, v.face);
      if (v.company) add((company[v.company] ??= cell()), v.face);
    }
    // 코스 전체 합계: 까닭별, 머문 시간·장소 수·추천 코스별, 이어진 두 곳(구간)별
    const rc = await fetch(`${URL_}/rest/v1/course_votes?select=face,reasons,stops,course,stay&day=gte.${since}&limit=50000`, { headers: H });
    const crows = rc.ok ? await rc.json() as { face: number; reasons: string[]; stops: string[]; course: string | null; stay: number | null }[] : [];
    const courses = { total: cell(), reasons: {} as Record<string, number>, byStay: {} as Record<string, ReturnType<typeof cell>>, byStops: {} as Record<string, ReturnType<typeof cell>>,
      byCourse: {} as Record<string, ReturnType<typeof cell>>, legs: {} as Record<string, ReturnType<typeof cell> & { reasons: Record<string, number> }> };
    for (const v of crows) {
      add(courses.total, v.face);
      for (const x of v.reasons ?? []) courses.reasons[x] = (courses.reasons[x] ?? 0) + 1;
      if (v.stay) add((courses.byStay[v.stay] ??= cell()), v.face);
      add((courses.byStops[v.stops.length] ??= cell()), v.face);
      if (v.course) add((courses.byCourse[v.course] ??= cell()), v.face);
      for (let i = 1; i < v.stops.length; i++) {
        const leg = (courses.legs[`${v.stops[i - 1]}>${v.stops[i]}`] ??= { ...cell(), reasons: {} });
        add(leg, v.face);
        for (const x of v.reasons ?? []) leg.reasons[x] = (leg.reasons[x] ?? 0) + 1;
      }
    }
    // 시민 화면 접속 합계: 시각별 전체·공원 안, 기록이 있는 날 수
    const rv = await fetch(`${URL_}/rest/v1/comfort_visits?select=day,hour,onsite&day=gte.${since}&limit=100000`, { headers: H });
    const vrows = rv.ok ? await rv.json() as { day: string; hour: number; onsite: boolean | null }[] : [];
    const visits = { total: vrows.length, onsite: vrows.filter(v => v.onsite === true).length, days: new Set(vrows.map(v => v.day)).size, byHour: {} as Record<number, { n: number; on: number }> };
    for (const v of vrows) { const c = (visits.byHour[v.hour] ??= { n: 0, on: 0 }); c.n++; if (v.onsite) c.on++; }
    const body = JSON.stringify({ since, days, visits, total: all, places, byHour, cond, company, courses, check, quality, byDay, checked: new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') });
    cache = { at: Date.now(), key, body };
    return new Response(body, { headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

function json(o: unknown, status = 200) {
  return new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
}
