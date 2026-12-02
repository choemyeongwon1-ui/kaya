// 카카오맵 장소 링크 미리보기(대표 사진·한 줄 주소) 중계 — 숲고리즘 추천 카드용 (Supabase Edge Function · Deno, 키 필요 없음)
// 카톡·메신저가 링크를 붙일 때 보여 주는 공개 미리보기(og:image, og:description)만 읽음.
// 사진 파일은 저장하지 않고 주소만 돌려줌(카카오 CDN에서 바로 보이고, 카드에서 카카오맵으로 링크). 운영 전 카카오 약관 확인 필요.
// 요청: GET /place-preview?ids=123,456  (카카오 장소 id, 숫자만, 한 번에 최대 6개)
// 응답: { source, items: { [id]: { image, desc } } }
// 배포: supabase functions deploy place-preview --no-verify-jwt  (또는 대시보드에서 이 코드 붙여넣기)
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' };
const TTL = 24 * 3600 * 1000;
const cache = new Map<string, { at: number; v: { image: string | null; desc: string | null } }>();
const meta = (html: string, p: string) => { const m = html.match(new RegExp(`<meta[^>]+property="${p}"[^>]+content="([^"]*)"`)); return m ? m[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"') : null; };

async function one(id: string) {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const r = await fetch(`https://place.map.kakao.com/${id}`, { headers: { 'User-Agent': 'Mozilla/5.0 (link preview)' } });
  if (!r.ok) return { image: null, desc: null };
  const html = (await r.text()).slice(0, 20000);
  let image = meta(html, 'og:image');
  if (image?.startsWith('//')) image = 'https:' + image;
  if (image && !/^https:\/\/[a-z0-9.-]*kakaocdn\.net\//.test(image)) image = null;
  const v = { image, desc: meta(html, 'og:description') };
  cache.set(id, { at: Date.now(), v });
  if (cache.size > 2000) cache.delete(cache.keys().next().value!);
  return v;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  const ids = (new URL(req.url).searchParams.get('ids') ?? '').split(',').map(s => s.trim()).filter(s => /^\d{3,12}$/.test(s)).slice(0, 6);
  if (!ids.length) return new Response(JSON.stringify({ error: 'ids=숫자,숫자' }), { status: 400, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });
  const items: Record<string, unknown> = {};
  await Promise.all(ids.map(async id => { try { items[id] = await one(id); } catch { items[id] = { image: null, desc: null }; } }));
  return new Response(JSON.stringify({ source: '카카오맵 장소 링크 미리보기', items }), { headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
});
