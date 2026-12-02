// 서울숲 주변 가게 중계 서버 (Supabase Edge Function · Deno)
// - 카카오 로컬 API(https://developers.kakao.com/docs/latest/ko/local/dev-guide)
//   · 카테고리 검색 /v2/local/search/category.json : 카페 CE7, 음식점 FD6
//   · 키워드 검색   /v2/local/search/keyword.json  : 소품샵(카카오에 소품샵 카테고리 코드가 없어 키워드로 찾음)
// - 인증키는 함수 비밀값 KAKAO_REST_API_KEY 또는 DB 비밀 보관함(Vault)의 'kakao_rest_api_key'에만 둡니다(코드·저장소에 없음)
// - 남이 우리 키로 아무 데나 검색하지 못하게: 서울숲 주변(BOX) 좌표·반경 2km 이하만 받음
// - 이용자의 마음 값·걸음 기록은 이 서버로 보내지 않음. 받는 값은 '출구 좌표·업종·반경'뿐(가게 순위 매기기는 기기 안에서)
// - 가게 목록은 자주 바뀌지 않으므로 같은 요청은 30분 캐시
//
// 요청: GET /kakao-local?type=cafe|food|shop&lat=37.544&lon=127.037&radius=500
// 응답: { source, type, center, radius, shops: [{ id, name, category, phone, address, lat, lon, url, distance }] }

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const BASE = 'https://dapi.kakao.com/v2/local/search';
const TTL = 30 * 60 * 1000;
const BOX = { latMin: 37.530, latMax: 37.560, lonMin: 127.025, lonMax: 127.060 };   // 서울숲·성수동 일대(팀 설정)
const TYPES: Record<string, { cat?: string; query?: string; label: string }> = {
  cafe: { cat: 'CE7', label: '카페' },
  food: { cat: 'FD6', label: '음식점' },
  shop: { query: '소품샵', label: '소품샵' },
};
const cache = new Map<string, { at: number; body: string }>();

async function apiKey(): Promise<string | null> {
  const env = Deno.env.get('KAKAO_REST_API_KEY');
  if (env) return env;
  const url = Deno.env.get('SUPABASE_URL'), sr = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !sr) return null;
  const r = await fetch(`${url}/rest/v1/rpc/get_kakao_rest_api_key`, { method: 'POST', headers: { apikey: sr, Authorization: `Bearer ${sr}`, 'Content-Type': 'application/json' }, body: '{}' });
  return r.ok ? await r.json() : null;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const q = new URL(req.url).searchParams;
  const type = q.get('type') ?? 'cafe', T = TYPES[type];
  const lat = Number(q.get('lat')), lon = Number(q.get('lon'));
  const radius = Math.round(Math.min(2000, Math.max(100, Number(q.get('radius') ?? 500) || 500)));
  if (!T) return json(JSON.stringify({ error: 'type must be cafe, food or shop' }), 400);
  if (!(lat >= BOX.latMin && lat <= BOX.latMax && lon >= BOX.lonMin && lon <= BOX.lonMax)) return json(JSON.stringify({ error: 'only around Seoul Forest' }), 400);

  // 캐시 키: 좌표를 약 50m 격자로 묶음
  const key = `${type}:${lat.toFixed(4)}:${lon.toFixed(4)}:${radius}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return json(hit.body);

  try {
    const k = await apiKey();
    if (!k) return json(JSON.stringify({ error: 'KAKAO_REST_API_KEY not set' }), 500);
    const shops: Record<string, unknown>[] = [];
    for (let page = 1; page <= 3; page++) {            // 한 쪽 15곳 × 3쪽 = 최대 45곳
      const p = new URLSearchParams({ x: String(lon), y: String(lat), radius: String(radius), sort: 'distance', page: String(page), size: '15' });
      const path = T.cat ? (p.set('category_group_code', T.cat), 'category.json') : (p.set('query', T.query!), 'keyword.json');
      const r = await fetch(`${BASE}/${path}?${p}`, { headers: { Authorization: `KakaoAK ${k}` } });
      if (!r.ok) return json(JSON.stringify({ error: `kakao ${r.status}` }), 502);
      const d = await r.json();
      for (const x of d.documents ?? []) shops.push({
        id: x.id, name: x.place_name, category: x.category_name, phone: x.phone || null,
        address: x.road_address_name || x.address_name, lat: Number(x.y), lon: Number(x.x), url: x.place_url, distance: Number(x.distance) || null,
      });
      if (d.meta?.is_end) break;
    }
    const body = JSON.stringify({ source: '카카오 로컬 API', type, label: T.label, center: { lat, lon }, radius, shops });
    cache.set(key, { at: Date.now(), body });
    if (cache.size > 500) cache.delete(cache.keys().next().value!);
    return json(body);
  } catch (e) {
    return json(JSON.stringify({ error: String(e) }), 502);
  }
});

function json(body: string, status = 200) {
  return new Response(body, { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=600' } });
}
