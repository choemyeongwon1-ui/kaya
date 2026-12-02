// 영수증 다 뽑은 뒤 「숲고리즘 추천받기」 → 큰 창: ① 내 취향 ② 출입구 주변 가게 ③ 맞춰 보기 ④ 추천(사진 먼저·키워드·자세히) ⑤ 가는 길
// 마음 놀이 버전(tour-maeum.js)으로 걸어 영수증 기록에 algo가 있을 때만 켜짐. 원래 대시보드 영수증은 그대로.
// 가게 목록: 팀 중계 서버(kakao-local, 카카오 로컬 API) — 산책이 끝난 곳에서 가까운 서울숲 공식 출입구(카카오 등록 13곳) 주변을 그때그때 물어봄
//   + 상가정보(건물·층·소분류) + OSM(메뉴·영업시간·바깥 자리)을 이름·거리로 짝지어 덧붙임. 중계 서버가 안 되면 OSM 가게로 대신
// 사진: 카카오맵 장소 링크 미리보기(대표 사진) 중계(place-preview). 안 되면 사진 자리에 카카오맵 바로가기
import { AXES } from './taste-core.js?v=3';
import { fitUser, recommend, markShown, choose, LABEL, wantTags, TAG_WORD, topLikes } from './soop-algo-core.js?v=4';

const BASE = new URL('./recovery-station/needs/', document.baseURI);
const RELAY = 'https://muvnxzlpnbcuieswbhnc.supabase.co/functions/v1/kakao-local';
const PREVIEW = ['https://krseuiwyftqbbdsbvycq.supabase.co/functions/v1/place-preview', ...(/^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? ['http://127.0.0.1:8766/place-preview'] : [])];
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const wait = ms => new Promise(r => setTimeout(r, ms));
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
let rec = null;
try { rec = new URLSearchParams(location.search).get('from') ? JSON.parse(localStorage.getItem('sf-receipt') || 'null') : null; } catch { rec = null; }
const CATS = [{ k: 'cafe', g: 'cafe', ico: '☕', label: '카페' }, { k: 'food', g: 'food', ico: '🍽️', label: '음식점' }, { k: 'goods', g: 'shop', ico: '🛍️', label: '소품샵' }];
const WHY = { canopy: '공원 바로 앞', quiet: '한적한 골목', lively: '가게 많은 골목', open: '바깥 자리', flower: '꽃집' };
const WHO = { 혼자: 'alone', 연인: 'couple', 친구: 'friends', 아이와: 'kids', 어르신과: 'elders', 반려견과: 'pet' };
// 팀원 kakao_collect.mjs의 자동 태그(카카오 분류 이름 기준) + 키워드 글자
const AUTO = [[/키즈카페|키즈/, 'kids'], [/전통찻집|차,찻집|티하우스|북카페/, 'quiet'], [/디저트|베이커리|제과/, 'dessert'], [/브런치/, 'brunch'], [/술집|호프|요리주점|바\b|와인/, 'bar'], [/패스트푸드/, 'fast']];
const AUTO_WORD = { dessert: '디저트', brunch: '브런치', bar: '술 한잔', fast: '빠른 한 끼' };
const PACE = 75;   // 걷는 속도 m/분(영수증·코스와 같은 값)
let SHOPS = null, PARK = null, STORES = null, NAMED = null, WALK = null, HUBS = null, GATES = null, CHAINS = [], PTAGS = {};
const KC = {}, PICS = {};

const loadLeaflet = () => window.L ? Promise.resolve() : new Promise((ok, no) => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.append(l);
  const s = document.createElement('script'); s.src = new URL('vendor/leaflet.js', BASE).href; s.onload = ok; s.onerror = no; document.head.append(s);
});
const getJ = (p, set) => fetch(new URL(p, BASE)).then(r => r.ok ? r.json() : null).then(set).catch(() => set(null));

if (rec?.algo && Date.now() - rec.at < 12 * 3600e3) {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('soop-receipt.css?v=4', BASE).href; document.head.append(css);
  const done = $('.view[data-v="done"]');
  const addBtn = () => {
    if ($('.sq-open')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sq-open';
    b.innerHTML = '<span>🌲</span><b>숲고리즘 추천받기</b><small>오늘 산책으로 배운 내 취향에 맞는 성수 가게 · 가는 길까지</small>';
    b.onclick = () => openAlgo(b);
    $('#wallet').after(b);
  };
  new MutationObserver(() => { if (!done.classList.contains('on')) $('.sq-open')?.remove(); else addBtn(); }).observe(done, { attributes: true, attributeFilter: ['class'] });
}

// ── 거리·공원 ──
const XY = (lat, lon) => [(lon - 127.04) * 88200, (lat - 37.545) * 111000];
const dist = (a, b) => { const p = XY(a.lat, a.lon), q = XY(b.lat, b.lon); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
let RINGS = null;
function parkRings() {
  if (RINGS) return RINGS;
  RINGS = [];
  for (const f of PARK?.features ?? []) { const g = f.geometry; if (!g) continue; const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []; for (const p of polys) for (const r of p) RINGS.push(r.map(([lo, la]) => XY(la, lo))); }
  return RINGS;
}
function parkM(lat, lon) {
  const p = XY(lat, lon), R = parkRings(); if (!R.length) return 999;
  let ins = false; for (const r of R) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) ins = !ins; }
  if (ins) return 0;
  let m = Infinity; for (const r of R) for (let i = 1; i < r.length; i++) { const a = r[i - 1], b = r[i], dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)); m = Math.min(m, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)); }
  return Math.round(m);
}
// 반경 100m 안 음식·소매 가게 수(상가정보) — 빌드 때 OSM 가게에 쓴 dense와 같은 정의
function denseAt(lat, lon) {
  if (!STORES) return 0;
  const ok = new Set(['음식', '소매'].map(n => STORES.L.indexOf(n)));
  let n = 0; for (const r of STORES.rows) if (ok.has(r[2]) && Math.abs(r[0] - lat) < .0011 && Math.abs(r[1] - lon) < .0014 && dist({ lat, lon }, { lat: r[0], lon: r[1] }) <= 100) n++;
  return n;
}

// ── 이름 짝짓기 ──
const norm = t => String(t ?? '').toLowerCase().replace(/[\s()[\]·\-_.,&'"!]/g, '');
const core = t => norm(String(t ?? '').replace(/\s\S*점$/, ''));
const bi = t => { const s = new Set(); for (let i = 0; i < t.length - 1; i++) s.add(t.slice(i, i + 2)); return s.size ? s : new Set([t]); };
function sim(a, b) {
  const x = core(a), y = core(b); if (!x || !y) return 0;
  if (x === y || (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x)))) return 1;
  const A = bi(x), B = bi(y); let k = 0; for (const g of A) if (B.has(g)) k++; return 2 * k / (A.size + B.size);
}

// ── 카카오 가게 → 숲고리즘 가게 ──
function fromKakao(k, c) {
  const cat = String(k.category ?? ''), segs = cat.split('>').map(x => x.trim()).filter(Boolean), last = segs[segs.length - 1] ?? '';
  // 프랜차이즈: 팀원 체인 이름 목록(약 44개 브랜드) 또는 카카오 분류 끝이 가게 이름 앞부분과 같을 때
  const brand = CHAINS.some(ch => norm(k.name).startsWith(norm(ch))) || (segs.length >= 3 && last.length >= 2 && norm(k.name).startsWith(norm(last)));
  const s = { id: 'k' + k.id, kid: String(k.id), src: 'kakao', name: k.name, cat: c.k, lat: +k.lat, lon: +k.lon, phone: k.phone || null, addr: k.address || null,
    url: /^https?:\/\/place\.map\.kakao\.com\/\d+$/.test(k.url ?? '') ? k.url.replace(/^http:/, 'https:') : `https://place.map.kakao.com/${encodeURIComponent(k.id)}`,
    segs: segs.slice(1, brand && segs.length >= 3 ? -1 : undefined), brand, kind: c.k === 'cafe' ? 'cafe' : /꽃/.test(cat) ? 'florist' : c.k === 'food' ? 'restaurant' : 'shop', menu: [], outdoor: false };
  s.park_m = parkM(s.lat, s.lon); s.dense = denseAt(s.lat, s.lon);
  const o = (SHOPS?.shops ?? []).filter(x => dist(x, s) <= 80).map(x => [x, sim(x.name, s.name)]).filter(([, v]) => v >= .5).sort((a, b) => b[1] - a[1])[0]?.[0];
  if (o) { for (const f of ['menu', 'cuisine', 'hours', 'web', 'insta', 'takeaway', 'delivery', 'wheelchair', 'vegan', 'vegetarian', 'wifi', 'desc', 'en']) if (o[f] != null && (!Array.isArray(o[f]) || o[f].length)) s[f] = o[f]; s.outdoor = !!o.outdoor; }
  const n = (NAMED?.rows ?? []).filter(r => Math.abs(r[0] - s.lat) < .0007 && Math.abs(r[1] - s.lon) < .0009).map(r => [r, sim(r[2], s.name), dist({ lat: r[0], lon: r[1] }, s)]).filter(([, v, d]) => v >= .5 && d <= 60).sort((a, b) => b[1] - a[1] || a[2] - b[2])[0]?.[0];
  if (n) { s.sname = NAMED.S[n[3]]; s.bld = n[4] || null; s.flr = n[5] || null; }
  else if (o) { s.bld = o.bld ?? null; s.flr = o.flr ?? null; s.sname = o.biz?.S ?? null; }
  const pt = PTAGS[s.kid]; s.tags = [...(pt?.tags ?? [])]; s.partner = !!pt?.partner;
  for (const [re, t] of AUTO) if (re.test(cat) && !s.tags.includes(t)) s.tags.push(t);
  if (/애견|반려|펫/.test(`${cat} ${k.name}`) && !s.tags.includes('pet')) s.tags.push('pet');
  if (s.outdoor && !s.tags.includes('terrace')) s.tags.push('terrace');
  return s;
}
async function kakaoShops(c, G0) {
  if (KC[c.k] !== undefined) return KC[c.k];
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 7000);
  try {
    const r = await fetch(`${RELAY}?${new URLSearchParams({ type: c.g, lat: G0.lat.toFixed(5), lon: G0.lon.toFixed(5), radius: '700' })}`, { signal: ctl.signal });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json(); return KC[c.k] = (d.shops ?? []).filter(k => Number.isFinite(+k.lat)).map(k => fromKakao(k, c));
  } catch { return KC[c.k] = null; } finally { clearTimeout(tm); }
}
// 대표 사진(카카오맵 링크 미리보기). 실패하면 빈 값 → 사진 자리에 카카오맵 바로가기
async function photos(ids) {
  const need = ids.filter(id => /^\d+$/.test(id) && !(id in PICS));
  if (need.length) for (const u of PREVIEW) {
    try {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(`${u}?ids=${need.join(',')}`, { signal: ctl.signal }); clearTimeout(tm);
      if (!r.ok) continue;
      const d = await r.json(); for (const id of need) PICS[id] = d.items?.[id] ?? null; break;
    } catch { /* 다음 주소 */ }
  }
  return Object.fromEntries(ids.map(id => [id, PICS[id] ?? null]));
}

// ── 보행 그래프(OSM 보행 가능한 길) ──
let G = null;
function graph() {
  if (G || !WALK) return G;
  const N = WALK.nodes.length, adj = Array.from({ length: N }, () => []);
  WALK.edges.forEach((e, i) => { adj[e[0]].push([e[1], i]); adj[e[1]].push([e[0], i]); });
  const comp = new Int32Array(N).fill(-1), size = []; let cid = 0;
  for (let s = 0; s < N; s++) { if (comp[s] >= 0) continue; let n = 0; const st = [s]; comp[s] = cid; while (st.length) { const u = st.pop(); n++; for (const [v] of adj[u]) if (comp[v] < 0) { comp[v] = cid; st.push(v); } } size.push(n); cid++; }
  return G = { adj, comp, main: size.indexOf(Math.max(...size)) };
}
function snap(p) { const g = graph(); let b = -1, m = Infinity; WALK.nodes.forEach(([la, lo], i) => { if (g.comp[i] !== g.main) return; const d = dist(p, { lat: la, lon: lo }); if (d < m) { m = d; b = i; } }); return [b, m]; }
function dijkstra(src, wf) {
  const g = graph(), N = WALK.nodes.length, D = new Float64Array(N).fill(Infinity), P = new Int32Array(N).fill(-1), PE = new Int32Array(N).fill(-1), H = [[0, src]]; D[src] = 0;
  const push = x => { H.push(x); let i = H.length - 1; while (i) { const j = (i - 1) >> 1; if (H[j][0] <= H[i][0]) break; [H[i], H[j]] = [H[j], H[i]]; i = j; } };
  const pop = () => { const t = H[0], l = H.pop(); if (H.length) { H[0] = l; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < H.length && H[a][0] < H[m][0]) m = a; if (b < H.length && H[b][0] < H[m][0]) m = b; if (m === i) break; [H[i], H[m]] = [H[m], H[i]]; i = m; } } return t; };
  while (H.length) { const [d, u] = pop(); if (d > D[u]) continue; for (const [v, ei] of g.adj[u]) { const nd = d + wf(WALK.edges[ei]); if (nd < D[v]) { D[v] = nd; P[v] = u; PE[v] = ei; push([nd, v]); } } }
  return { D, P, PE };
}
function pathOf(T, t) {
  const pts = [], es = []; let v = t;
  while (T.P[v] >= 0) { const e = WALK.edges[T.PE[v]], u = T.P[v], sh = e[6]?.length ? e[6] : [WALK.nodes[e[0]], WALK.nodes[e[1]]], seg = e[0] === u ? sh : [...sh].reverse(); pts.unshift(...seg.slice(1)); es.push(e); v = u; }
  pts.unshift(WALK.nodes[v]); return { pts, es };
}

// ── 큰 창 ──
async function openAlgo(btn) {
  const gift = $('#gifts .gift-opt[aria-pressed="true"]')?.dataset.g;
  const best = $('#places .place[aria-pressed="true"]')?.dataset.v ?? '';
  const tags = $$('#chips .chip[aria-pressed="true"]').map(b => b.textContent);
  const r0 = btn.getBoundingClientRect();
  const ov = document.createElement('div'); ov.className = 'sq-ov';
  ov.style.setProperty('--x', `${r0.left}px`); ov.style.setProperty('--y', `${r0.top}px`); ov.style.setProperty('--w', `${r0.width}px`); ov.style.setProperty('--h', `${r0.height}px`);
  ov.innerHTML = `<div class="sq-in">
    <header class="sq-top"><div><small>🌲 숲고리즘</small><b>${esc(rec.algo.type)}</b></div><button type="button" class="sq-skip">바로 결과 보기</button><button type="button" class="sq-x" aria-label="닫기">✕</button></header>
    <div class="sq-steps">${['내 취향', '주변 가게', '맞춰 보기', '추천', '가는 길'].map((t, i) => `<span data-s="${i}"><i>${i + 1}</i>${t}</span>`).join('')}</div>
    <div class="sq-body"><div class="sq-map"></div><div class="sq-hud"></div></div>
    <section class="sq-panel"><h3 class="sq-h"></h3><p class="sq-p"></p><div class="sq-viz"></div></section></div>`;
  document.body.append(ov); document.body.classList.add('sq-lock');
  requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add('on')));
  let skip = false; const W = ms => skip ? Promise.resolve() : wait(ms);
  $('.sq-skip', ov).onclick = () => { skip = true; $('.sq-skip', ov).hidden = true; };
  $('.sq-x', ov).onclick = () => { ov.classList.remove('on'); document.body.classList.remove('sq-lock'); setTimeout(() => ov.remove(), 450); };
  const step = (i, h, p) => { $$('.sq-steps span', ov).forEach(s => { s.classList.toggle('on', +s.dataset.s === i); s.classList.toggle('done', +s.dataset.s < i); }); $('.sq-h', ov).textContent = h; $('.sq-p', ov).innerHTML = p; $('.sq-panel', ov).scrollTop = 0; };
  const viz = $('.sq-viz', ov), hud = $('.sq-hud', ov);

  await Promise.all([loadLeaflet(),
    SHOPS ? 0 : getJ('data/maeum_shops.json?v=3', d => { SHOPS = d; }), PARK ? 0 : getJ('../data/park.geojson', d => { PARK = d; }),
    STORES ? 0 : getJ('data/maeum_stores.json?v=1', d => { STORES = d; }), NAMED ? 0 : getJ('data/maeum_named.json?v=1', d => { NAMED = d; }),
    WALK ? 0 : getJ('data/maeum_walk.json?v=1', d => { WALK = d; }), HUBS ? 0 : getJ('../data/hubs.json', d => { HUBS = d; }),
    GATES ? 0 : getJ('data/maeum_gates.json?v=1', d => { GATES = d; }), getJ('data/maeum_chains.json?v=1', d => { CHAINS = d?.chains ?? []; }),
    getJ('data/shop_tags.json?v=1', d => { PTAGS = d ?? {}; }), wait(500)]);
  const map = L.map($('.sq-map', ov), { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
  const parkL = L.geoJSON(PARK, { style: { color: '#6af5b0', weight: 2.5, fillColor: '#6af5b0', fillOpacity: .12 } });
  map.fitBounds(parkL.getBounds(), { padding: [20, 20] });
  let focus = parkL.getBounds(), focusOpt = { padding: [20, 20] };
  const fly = (b, o) => { focus = b; focusOpt = o; map.invalidateSize({ pan: false }); map.flyToBounds(b, { ...o, duration: skip ? 0 : o.duration }); };
  new ResizeObserver(() => { map.invalidateSize({ pan: false }); map.fitBounds(focus, { ...focusOpt, animate: false }); }).observe($('.sq-map', ov));
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, className: 'sq-tiles', attribution: '위성 © Esri, Maxar · 가게 © 카카오, OpenStreetMap 기여자 · 상가정보 소상공인시장진흥공단' }).addTo(map);
  parkL.addTo(map);

  const lastStop = rec.stops?.[rec.stops.length - 1];
  const center = parkL.getBounds().getCenter();
  const O = Number.isFinite(lastStop?.lat) ? { lat: lastStop.lat, lon: lastStop.lon, name: lastStop.t } : { lat: center.lat, lon: center.lng, name: '서울숲' };

  // ① 내 취향
  const { t: user } = fitUser(rec.algo, best, tags);
  const likes = topLikes(user);
  step(0, '오늘 산책으로 본 내 취향', likes.length ? `<b>${esc(likes.join(' · '))}</b>을 좋아하는 편이에요.` : '오늘 남긴 표정으로 취향을 읽고 있어요.');
  const obs = [{ ico: '🎮', t: '그림 놀이' }];
  for (const o of rec.algo.obs) if (o.y != null) obs.push({ ico: o.y >= .75 ? '😊' : o.y <= .25 ? '☹️' : '😐', t: o.n, o });
  if (best) obs.push({ ico: '⭐', t: best, best: true });
  for (const tg of tags) obs.push({ ico: '🏷️', t: tg, tag: tg });
  viz.innerHTML = `<div class="sq-a"><svg class="sq-radar" viewBox="-138 -122 276 244"></svg><div><p class="sq-legend"><i class="d"></i>놀이로 짐작한 처음 취향 <i class="g"></i>오늘 표정까지 더한 지금 취향</p><ul class="sq-obs"></ul></div></div>`;
  const radar = $('.sq-radar', viz), ul = $('.sq-obs', viz);
  const prior = fitUser({ ...rec.algo, obs: [] }, '', []).t.mu;
  const shown = [];
  for (let i = 0; i < obs.length; i++) {
    shown.push(obs[i]);
    const { t } = fitUser({ ...rec.algo, obs: rec.algo.obs.filter(o => shown.some(s => s.o === o)) }, shown.some(s => s.best) ? best : '', shown.filter(s => s.tag).map(s => s.tag));
    drawRadar(radar, prior, t.mu);
    ul.insertAdjacentHTML('beforeend', `<li>${obs[i].ico} ${esc(obs[i].t)}</li>`);
    await W(i ? 500 : 700);
  }
  drawRadar(radar, prior, user.mu);
  const mu = k => user.mu[AXES.findIndex(a => a.k === k) + 1];
  const LIKE = { canopy: 'shade', water: 'water', quiet: 'quiet', lively: 'lively', open: 'open' };
  const walk = { liked: Object.keys(LIKE).filter(k => mu(k) > .3).map(k => LIKE[k]), company: WHO[rec.who] ?? null, feels: rec.feels ?? undefined };
  const want = wantTags(walk);
  await W(1000);

  // ② 출입구 주변 가게: 산책 끝난 곳에서 걸어서 가까운 공식 출입구(가게가 거의 없는 9~11번 같은 곳은 빼고)
  const [o0, oSnap] = WALK ? snap(O) : [-1, 0];
  const T0 = o0 >= 0 ? dijkstra(o0, e => e[2]) : null;
  const walkM = s => { if (!T0) return Math.round(dist(O, s) * 1.3); const [n, d] = snap(s); return Number.isFinite(T0.D[n]) ? Math.round(T0.D[n] + d + oSnap) : Math.round(dist(O, s) * 1.3); };
  const gates = (GATES?.gates ?? []).map(g => ({ ...g, walk_m: walkM(g) }));
  const sum500 = g => g.c500.cafe + g.c500.food + g.c500.goods;
  const G0 = gates.filter(g => sum500(g) >= 60).sort((a, b) => a.walk_m - b.walk_m)[0] ?? { name: '서울숲', lat: O.lat, lon: O.lon, walk_m: 0, c500: null };
  step(1, '서울숲 출입구 주변 가게', `산책을 마친 <b>${esc(O.name)}</b>에서 걸어서 가까운 <b>${esc(G0.name)}</b>(약 ${Math.max(1, Math.round(G0.walk_m / PACE))}분)로 나가요.`);
  const gateL = L.layerGroup(gates.map(g => L.marker([g.lat, g.lon], { icon: L.divIcon({ className: `sq-gate${g === G0 ? ' on' : ''}`, html: `<b>${g.n}</b>`, iconSize: [0, 0] }) }))).addTo(map);
  const all = SHOPS.shops;
  fly(L.latLngBounds(all.map(s => [s.lat, s.lon])).extend(parkL.getBounds()), { padding: [14, 14], duration: 1.1 });
  await W(1100);
  const dots = all.map(s => ({ s, d: map.distance([G0.lat, G0.lon], [s.lat, s.lon]), m: L.circleMarker([s.lat, s.lon], { radius: 2.8, weight: 0, fillColor: '#e3ece7', fillOpacity: 0 }).addTo(map) }));
  const ring = L.circle([G0.lat, G0.lon], { radius: 10, color: '#ffd166', weight: 1.5, fill: true, fillOpacity: .05, dashArray: '4 6' }).addTo(map);
  const c5 = G0.c500;
  const loc = GATES?.local;
  viz.innerHTML = `<div class="sq-big">${CATS.map(c => `<div><span>${c.ico}</span><b data-n="${c5 ? c5[c.k] : '-'}">0</b><small>${c.label}</small></div>`).join('')}</div>
    <p class="sq-say">${esc(G0.name)}에서 <b>걸어서 7분(500m) 안</b>에 있는 가게예요.${loc ? ` 이 동네 카페 <b>${Math.round(100 * loc.cafe[0] / loc.cafe[1])}%</b>, 음식점 <b>${Math.round(100 * loc.food[0] / loc.food[1])}%</b>가 프랜차이즈가 아닌 동네 가게예요.` : ''}</p>
    <p class="sq-fine">출처: 팀원 카카오맵 가게 분석(2026-12-02, 출입구 13곳 기준 직선거리)</p>`;
  const T = skip ? 1 : 2200, t0 = performance.now(), nums = $$('[data-n]', viz);
  await new Promise(res => { const tick = now => {
    const k = Math.min(1, (now - t0) / T); ring.setRadius(Math.max(10, k * 500));
    for (const x of dots) if (!x.on && x.d <= k * 900) { x.on = true; x.m.setStyle({ fillOpacity: .8 }); }
    for (const b of nums) b.textContent = isNaN(+b.dataset.n) ? '-' : Math.round(+b.dataset.n * k);
    k < 1 ? requestAnimationFrame(tick) : res(); }; requestAnimationFrame(tick); });
  hud.innerHTML = `<span class="sq-dotk"></span>${esc(G0.name)} · 500m`;
  await W(1200);
  map.removeLayer(ring); gateL.remove();
  const g0L = G0.n ? L.marker([G0.lat, G0.lon], { icon: L.divIcon({ className: 'sq-gate on', html: `<b>${G0.n}</b>`, iconSize: [0, 0] }) }).addTo(map) : null;
  const startL = L.marker([O.lat, O.lon], { icon: L.divIcon({ className: 'sq-start', html: `<b>🚩</b><span>${esc(O.name)}</span>`, iconSize: [0, 0] }), zIndexOffset: 900 });

  let pinsL = null, poolL = null, routeL = null, live = false;
  const run = async (c, first) => {
    routeL?.remove(); pinsL?.remove(); poolL?.remove();
    // ③ 불러와서 맞춰 보기
    step(2, `나와 맞는 ${c.label} 찾는 중`, `${esc(G0.name)} 주변 ${c.label}를 카카오맵에서 불러와요…`);
    viz.innerHTML = '<div class="sq-load"><i></i>가게 목록 불러오는 중</div>';
    const kk = await kakaoShops(c, G0);
    live = !!kk?.length;
    const pool = (live ? kk : all.filter(s => s.cat === c.k)).map(s => { s.walk_m ??= walkM(s); return s; });
    const ds = pool.map(s => s.dense).sort((a, b) => a - b);
    const denseRank = v => { let i = 0; while (i < ds.length && ds[i] < v) i++; return i / Math.max(1, ds.length - 1); };
    const { top, n } = recommend(user, pool, c.k, 3, want);
    step(2, `나와 맞는 ${c.label} 찾는 중`, `${live ? `${esc(G0.name)} 주변` : '카카오맵 연결이 안 돼서 지도 자료의'} ${c.label} <b>${n}곳</b>을 내 취향과 하나씩 맞춰 봤어요. 밝고 큰 점일수록 잘 맞아요.`);
    const ranked = pool.map(s => ({ s, p: user.like(shopX(s, denseRank)) })).sort((a, b) => a.p - b.p);
    const lo = ranked[0]?.p ?? 0, hi = ranked[ranked.length - 1]?.p ?? 1, nz = p => (p - lo) / Math.max(1e-6, hi - lo);
    for (const x of dots) x.m.setStyle({ fillOpacity: .06, radius: 2 });
    poolL = L.layerGroup(ranked.map(r => { const k = nz(r.p); return L.circleMarker([r.s.lat, r.s.lon], { radius: 3 + 6 * k, weight: 0, fillColor: ramp(k), fillOpacity: .95 }); })).addTo(map);
    startL.addTo(map);
    if (pool.length) fly(L.latLngBounds(pool.map(s => [s.lat, s.lon])).extend([O.lat, O.lon]), { padding: [16, 16], duration: 1 });
    viz.innerHTML = `<div class="sq-hist">${ranked.map(r => `<i style="--h:${(8 + 92 * nz(r.p)).toFixed(0)}%;--c:${ramp(nz(r.p))}" class="${top.some(t => t.s === r.s) ? 'top' : ''}"></i>`).join('')}</div>
      <div class="sq-hist-k"><span>덜 맞음</span><span>▲ 추천 3곳</span><span>잘 맞음</span></div>`;
    hud.innerHTML = `<span class="k" style="background:linear-gradient(90deg,${ramp(0)},${ramp(1)})"></span>잘 맞는 정도`;
    const picP = live ? photos(top.map(r => r.s.kid)) : Promise.resolve({});
    await W(first ? 1800 : 700);

    if ((rec.feels ?? 0) >= 33) return heat(c);
    // ④ 추천: 사진 먼저
    markShown(top.map(r => r.s.id));
    step(3, `오늘의 추천 ${c.label}`, `<b>${esc(rec.algo.type)}</b>에게 잘 맞는 곳이에요. 사진을 누르면 카카오맵에서 메뉴·사진을 더 볼 수 있어요.`);
    hud.innerHTML = '';
    pinsL = L.layerGroup().addTo(map);
    top.forEach((r, i) => L.marker([r.s.lat, r.s.lon], { icon: L.divIcon({ className: 'sq-pin', html: `<b>${i + 1}</b><span>${esc(r.s.name)}</span>`, iconSize: [0, 0] }), zIndexOffset: 1000 - i }).addTo(pinsL));
    if (top.length) fly(L.latLngBounds(top.map(r => [r.s.lat, r.s.lon])).extend([O.lat, O.lon]).pad(.25), { padding: [30, 30], maxZoom: 17, duration: 1 });
    const pics = await picP;
    viz.innerHTML = `<div class="sq-tabs">${CATS.map(x => `<button type="button" data-k="${x.k}" class="${x.k === c.k ? 'on' : ''}">${x.ico} ${x.label}</button>`).join('')}</div>
      <div class="sq-list">${top.map((r, i) => card(r, i, c, pics[r.s.kid], denseRank)).join('')}</div>
      ${top.length ? '' : `<p class="sq-say">걸어서 16분 안에 ${c.label}가 없어요. 다른 종류를 눌러 보세요.</p>`}
      <details class="sq-how"><summary>어떻게 골랐나요?</summary><p>오늘 표정·좋았던 곳·이유로 고친 내 취향(베이지안 로지스틱 회귀)이 가게의 장면(공원까지 거리, 골목에 모인 가게 수, 바깥 자리)을 좋아할 확률을 내고, 확신이 적은 쪽은 조금씩 흔들어 새 가게도 시험해요(톰슨 샘플링). 걷는 거리가 짧을수록, 동네 가게일수록(성수 지구단위계획 방향·팀 정책), 내 산책에서 나온 태그(팀원 shoppick 규칙)와 겹칠수록 조금 앞에 둬요.</p>
        <p>${live ? '가게 목록·분류·전화: 카카오 로컬 API' : '가게: OpenStreetMap'} · 건물·층·업종: 소상공인시장진흥공단 상가정보(${esc(fmtYm(NAMED?.std ?? STORES?.std))}) · 메뉴·영업시간·바깥 자리: OpenStreetMap(짝지어진 가게만) · 사진: 카카오맵 장소 링크 미리보기 · 할인은 시연용(제휴 미확정)</p></details>`;
    $$('.sq-tabs button', viz).forEach(b => b.onclick = () => run(CATS.find(x => x.k === b.dataset.k), false));
    $$('.sq-ph img', viz).forEach(img => img.onerror = () => { img.closest('.sq-ph').classList.add('none'); img.remove(); });
    $$('.sq-more', viz).forEach(b => b.onclick = () => { const d = $('.sq-det', b.closest('.sq-card')), open = d.hidden; d.hidden = !open; b.textContent = open ? '접기' : '자세히'; b.classList.toggle('on', open); if (open) map.flyTo([top[+b.dataset.i].s.lat, top[+b.dataset.i].s.lon], 18, { duration: skip ? 0 : .8 }); });
    $$('.sq-go', viz).forEach(b => b.onclick = () => {
      $$('.sq-go', viz).forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
      b.textContent = '갈래요 ✓'; const r = top[+b.dataset.i]; choose(user, r);
      setTimeout(() => route(r.s, c, false, pics[r.s.kid]), skip ? 0 : 500);
    });
  };

  // 추천 카드: 사진 → 이름 → 걸어서 몇 분 → 왜 나한테 → 키워드 → 버튼
  const card = (r, i, c, pic, denseRank) => {
    const s = r.s, min = Math.max(1, Math.round(s.walk_m / PACE));
    const why = [...(r.hit ?? []).map(t => TAG_WORD[t]), ...(r.why ?? []).map(k => WHY[k])].filter(Boolean).slice(0, 2);
    const kind = s.segs?.length ? s.segs.slice(-1)[0].replace(/,/g, '·') : s.kindKo ?? c.label;
    const flr = s.flr ? floor(s.flr) : (pic?.desc?.match(/(지하\s?\d+층|\d+층)\s*$/)?.[1] ?? null);
    return `<article class="sq-card" style="--i:${i}">
      <a class="sq-ph${pic?.image ? '' : ' none'}" href="${esc(s.url ?? `https://map.kakao.com/link/search/${encodeURIComponent(s.name)}`)}" target="_blank" rel="noopener">
        ${pic?.image ? `<img src="${esc(pic.image)}" alt="${esc(s.name)} 사진" loading="lazy" referrerpolicy="no-referrer">` : ''}
        <span class="ph0">${c.ico}<small>사진·메뉴는 카카오맵에서 ↗</small></span>
        <span class="n">${i + 1}</span><span class="pct">잘 맞아요 ${Math.round(100 * r.mean)}%</span>${pic?.image ? '<span class="src">사진 카카오맵</span>' : ''}</a>
      <div class="sq-cb"><b class="nm">${esc(s.name)}</b>
        <p class="sub">${esc(kind)} · 🚶 걸어서 ${min}분${flr ? ` · ${esc(flr)}` : ''}</p>
        ${why.length ? `<p class="why">💚 ${esc(why.join(' · '))} — 오늘 좋아한 ${esc(likes.slice(0, 2).join('·') || '느낌')}과 잘 맞아요</p>` : ''}
        <div class="sq-kw">${keywords(r, denseRank).map(([t, hit]) => `<span class="${hit ? 'hit' : ''}">#${esc(t)}</span>`).join('')}</div>
        <div class="sq-btns"><button type="button" class="sq-go" data-i="${i}">여기 갈래요</button><button type="button" class="sq-more" data-i="${i}">자세히</button></div>
        <div class="sq-det" hidden>${detail(s, O, flr)}</div></div></article>`;
  };

  // ⑤ 가는 길: 최단 길(회색 점선) vs 숲고리즘 길(그늘 좋아하면 공원 안 길을 더, 큰길·계단은 덜)
  const route = async (s, c, shelter = false, pic = null) => {
    pinsL?.remove(); poolL?.remove(); routeL?.remove(); g0L?.remove();
    routeL = L.layerGroup().addTo(map); startL.addTo(map); hud.innerHTML = '';
    L.marker([s.lat, s.lon], { icon: L.divIcon({ className: 'sq-pin', html: `<b>${shelter ? '🏠' : '★'}</b><span>${esc(s.name)}</span>`, iconSize: [0, 0] }), zIndexOffset: 1000 }).addTo(routeL);
    const cp = clamp(mu('canopy') / 2) + ((rec.feels ?? 20) >= 28 ? .2 : 0), careful = walk.company === 'elders' || walk.company === 'kids';
    const wf = e => e[2] * (e[3] ? 1 - .35 * Math.min(1, cp) : 1) * (e[4] ? 1.3 : 1) * (e[5] ? (careful ? 3 : 1.4) : 1);
    let A = null, B = null;
    if (T0) { const [t] = snap(s); if (Number.isFinite(T0.D[t])) { A = pathOf(T0, t); B = pathOf(dijkstra(o0, wf), t); } }
    const lenOf = p => p.es.reduce((a, e) => a + e[2], 0), inPark = p => p.es.reduce((a, e) => a + (e[3] ? e[2] : 0), 0), cntOf = (p, i) => p.es.filter(e => e[i]).length;
    const ends = p => [[O.lat, O.lon], ...p.pts, [s.lat, s.lon]];
    const kakaoTo = `https://map.kakao.com/link/from/${encodeURIComponent(O.name)},${O.lat},${O.lon}/to/${encodeURIComponent(s.name)},${s.lat},${s.lon}`;
    const g = gift ? CATS.find(x => x.g === gift) : c;
    const until = new Date(Date.now() + 3 * 864e5), ud = `${until.getMonth() + 1}/${until.getDate()}`;
    // 나가는 출입구: 공원 밖 가게일 때만, 숲고리즘 길이 처음 공원 밖으로 나서는 곳에서 가장 가까운 공식 출입구(150m 안)
    const outAt = B && !shelter && s.park_m > 0 ? B.pts.find(([la, lo]) => parkM(la, lo) > 15) : null;
    const via = outAt ? gates.map(gt => ({ gt, d: dist(gt, { lat: outAt[0], lon: outAt[1] }) })).sort((a, b) => a.d - b.d)[0] : null;
    const exitTxt = via && via.d < 150 ? `<b>${esc(via.gt.name)}</b>로 나가서 ` : '';
    const head = `${pic?.image ? `<img class="sq-rimg" src="${esc(pic.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}`;
    if (!A) {
      step(4, `${s.name} 가는 길`, '길 자료가 이 가게까지 닿지 않아 직선으로 보여 드려요. 정확한 길은 카카오맵 길찾기로 확인해 주세요.');
      L.polyline([[O.lat, O.lon], [s.lat, s.lon]], { color: '#ffd166', weight: 3, dashArray: '6 6' }).addTo(routeL);
      fly(L.latLngBounds([[O.lat, O.lon], [s.lat, s.lon]]).pad(.3), { padding: [30, 30], maxZoom: 17, duration: 1 });
      viz.innerHTML = head;
    } else {
      const la = Math.round(lenOf(A) + oSnap), lb = Math.round(lenOf(B) + oSnap), pb = Math.round(inPark(B)), pa = Math.round(inPark(A));
      const same = Math.abs(lb - la) < 15;
      step(4, `${s.name} 가는 길`, `<b>${esc(O.name)}</b>에서 출발해 ${exitTxt}걸어서 <b>약 ${Math.max(1, Math.round(lb / PACE))}분</b>이에요.`);
      if (!same) L.polyline(ends(A), { color: '#e3ece7', weight: 3, opacity: .6, dashArray: '5 7' }).addTo(routeL);
      const line = L.polyline([], { color: '#ffd166', weight: 5, opacity: .95, lineCap: 'round' }).addTo(routeL);
      if (via && via.d < 150) L.marker([via.gt.lat, via.gt.lon], { icon: L.divIcon({ className: 'sq-gate on', html: `<b>${via.gt.n}</b>`, iconSize: [0, 0] }) }).addTo(routeL);
      hud.innerHTML = `<span class="k" style="background:#ffd166;height:4px"></span>숲고리즘 길${same ? '' : ' <span class="k" style="background:repeating-linear-gradient(90deg,#e3ece7 0 5px,transparent 5px 10px);height:3px;width:30px"></span>가장 짧은 길'}`;
      const P = ends(B);
      fly(L.latLngBounds(P).extend(ends(A)).pad(.15), { padding: [24, 24], maxZoom: 18, duration: 1 });
      await W(900);
      const t1 = performance.now(), D = skip ? 1 : 1600;
      await new Promise(res => { const tick = now => { const k = Math.min(1, (now - t1) / D); line.setLatLngs(P.slice(0, Math.max(2, Math.ceil(P.length * k)))); k < 1 ? requestAnimationFrame(tick) : res(); }; requestAnimationFrame(tick); });
      const why = [];
      if (pb - pa > 20) why.push(`🌳 공원 안 길로 ${pb - pa}m 더 걸어요 (그늘을 좋아하니까)`);
      if (cntOf(B, 4) < cntOf(A, 4)) why.push('🚗 큰길을 덜 지나요');
      if (cntOf(B, 5) < cntOf(A, 5)) why.push(`🪜 계단 ${cntOf(A, 5) - cntOf(B, 5)}곳을 피해요`);
      if ((rec.feels ?? 20) >= 28) why.push(`☀️ 체감 ${rec.feels}℃라 그늘 길을 더 골랐어요`);
      viz.innerHTML = `${head}<div class="sq-big route"><div><span>🚶</span><b>${Math.max(1, Math.round(lb / PACE))}분</b><small>${lb.toLocaleString()}m</small></div>
          <div><span>🌳</span><b>${lb ? Math.round(100 * pb / lb) : 0}%</b><small>공원 안 길</small></div>
          <div><span>📏</span><b>${same ? '최단' : `+${Math.max(0, lb - la)}m`}</b><small>${same ? '가장 짧은 길' : '가장 짧은 길보다'}</small></div></div>
        ${why.length ? `<ul class="sq-why">${why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p class="sq-say">지금 취향으로는 가장 짧은 길이 제일 좋아요.</p>'}`;
    }
    viz.insertAdjacentHTML('beforeend', `<div class="sq-acts"><a class="sq-btn" href="${kakaoTo}" target="_blank" rel="noopener">🧭 카카오맵 길찾기로 이어가기</a></div>
      ${shelter ? '' : `<div class="sq-coupon"><span>${g?.ico ?? '🎟️'}</span><div><b>성수 동네 ${esc(g?.label ?? '가게')} 10% 할인</b><small>가게에서 영수증 화면을 보여 주세요 · ${ud}까지</small></div><em>시연용</em></div>`}
      <button type="button" class="sq-back">← 다른 ${shelter ? '쉼터' : '가게'} 보기</button>
      <details class="sq-how"><summary>길은 어떻게 골랐나요?</summary><p>OpenStreetMap의 걸을 수 있는 길에서, 공원 안 길은 그늘 취향만큼 짧게, 큰길은 1.3배·계단은 1.4배(어르신·아이와 함께면 3배) 길게 셈해 가장 편한 길을 찾았어요(팀 가정). 걷는 속도 분당 ${PACE}m.</p></details>`);
    $('.sq-back', viz).onclick = () => shelter ? heat(c) : run(c, false);
  };

  // 폭염: 쿠폰 가게 추천 대신 가까운 실내 쉼터 + 가는 길
  const heat = c => {
    pinsL?.remove(); poolL?.remove(); routeL?.remove();
    const rooms = (HUBS ?? []).filter(h => h.type === 'indoor').map(h => ({ name: h.name, zone: h.zone, lat: h.lat, lon: h.lon, walk_m: walkM(h) })).sort((a, b) => a.walk_m - b.walk_m).slice(0, 3);
    hud.innerHTML = `🌡️ 체감 <b>${rec.feels}℃</b>`;
    step(3, '지금은 시원한 실내부터', `체감 <b>${rec.feels}℃</b>, 폭염이에요. 성수 골목까지 걷는 가게 추천은 쉬고, 가까운 실내 쉼터를 알려 드려요. 쿠폰은 3일 동안 쓸 수 있어요.`);
    pinsL = L.layerGroup(rooms.map((r, i) => L.marker([r.lat, r.lon], { icon: L.divIcon({ className: 'sq-pin', html: `<b>${i + 1}</b><span>${esc(r.name)}</span>`, iconSize: [0, 0] }), zIndexOffset: 1000 }))).addTo(map);
    if (rooms.length) fly(L.latLngBounds(rooms.map(r => [r.lat, r.lon])).extend([O.lat, O.lon]).pad(.3), { padding: [30, 30], maxZoom: 17, duration: 1 });
    viz.innerHTML = `<div class="sq-list">${rooms.map((r, i) => `<article class="sq-card room" style="--i:${i}"><div class="sq-cb"><b class="nm">${i + 1}. ${esc(r.name)}</b><p class="sub">${esc(r.zone ?? '')} · 🚶 걸어서 ${Math.max(1, Math.round(r.walk_m / PACE))}분</p>
      <div class="sq-btns"><button type="button" class="sq-go" data-i="${i}">가는 길</button></div></div></article>`).join('')}</div>
      <p class="sq-fine">체감 33℃ 이상은 쿠폰 가게 추천 없이 실내 쉼터만 안내해요(팀 규칙) · 위치: OpenStreetMap · 운영 시간은 서울숲 안내에서 확인</p>`;
    $$('.sq-go', viz).forEach(b => b.onclick = () => route(rooms[+b.dataset.i], c, true));
  };

  await run(CATS.find(c => c.g === gift) ?? CATS[0], true);
}

// 카드 키워드(최대 6개): [글자, 내 취향과 겹침]
function keywords(r, denseRank) {
  const s = r.s, out = [], put = (t, hit = false) => { t = String(t ?? '').replace(/\s+/g, ''); if (t && !out.some(([x]) => x === t)) out.push([t, hit]); };
  for (const t of r.hit ?? []) put(TAG_WORD[t], true);
  for (const t of s.tags ?? []) if (AUTO_WORD[t]) put(AUTO_WORD[t]);
  for (const m of (s.menu ?? []).slice(0, 2)) put(m);
  put(s.brand ? '프랜차이즈' : '동네가게', !s.brand);
  if (s.park_m <= 100) put('공원바로앞', r.why?.includes('canopy'));
  const d = denseRank(s.dense); if (d > .66) put('가게많은골목', r.why?.includes('lively')); else if (d < .33) put('한적한골목', r.why?.includes('quiet'));
  if (s.outdoor) put('바깥자리', r.why?.includes('open'));
  if (s.partner) put('제휴가게', true);
  return out.slice(0, 6);
}
const floor = f => /^\d+$/.test(f) ? `${f}층` : /^지/.test(f) ? `지하${f.replace(/\D/g, '') || 1}층` : `${f}층`;
const fmtYm = ym => /^\d{6}$/.test(ym ?? '') ? `${ym.slice(0, 4)}년 ${+ym.slice(4)}월` : '최근';
const DAY = { Mo: '월', Tu: '화', We: '수', Th: '목', Fr: '금', Sa: '토', Su: '일', PH: '공휴일', off: '휴무' };
const hoursKo = h => String(h).replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|off)\b/g, m => DAY[m]).replace(/;\s*/g, ' · ');
const safeUrl = u => /^https?:\/\//.test(u ?? '') ? u : null;
const instaUrl = v => safeUrl(v) ?? (v ? `https://www.instagram.com/${encodeURIComponent(String(v).replace(/^@/, '').trim())}` : null);

// 자세히: 한 줄씩 짧게. 모르는 건 '카카오맵에서 확인'
function detail(s, O, flr) {
  const yes = v => v === 'yes' || v === 'only' || v === 'wlan';
  const what = [s.segs?.length ? s.segs.join(' › ').replace(/,/g, '·') : s.kindKo, s.sname && s.sname !== s.segs?.slice(-1)[0] ? s.sname : null, s.menu?.length ? `메뉴: ${s.menu.join(', ')}` : null].filter(Boolean).join(' · ');
  const where = [s.addr, [s.bld, flr].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  const amen = [s.outdoor && '바깥 자리', yes(s.takeaway) && '포장', yes(s.delivery) && '배달', s.wheelchair === 'yes' && '휠체어 가능', yes(s.wifi) && '와이파이', (s.vegan === 'yes' || s.vegetarian === 'yes') && '채식 메뉴'].filter(Boolean).join(' · ');
  const web = safeUrl(s.web), ig = instaUrl(s.insta), q = encodeURIComponent(s.name);
  const li = (ico, v, mute) => `<li><span>${ico}</span>${v ? v : `<em>${mute}</em>`}</li>`;
  return `<ul class="sq-info">
      ${li('🍴', what && esc(what), '종류 정보 없음')}
      ${li('📍', where && esc(where), '주소 정보 없음')}
      ${li('🕘', s.hours && esc(hoursKo(s.hours)), '영업시간은 카카오맵에서 확인')}
      ${amen ? li('🧩', esc(amen)) : ''}
      ${s.phone ? li('📞', `<a href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">${esc(s.phone)}</a>`) : ''}
      ${ig || web ? li('🔗', [ig && `<a href="${esc(ig)}" target="_blank" rel="noopener">인스타그램</a>`, web && `<a href="${esc(web)}" target="_blank" rel="noopener">누리집</a>`].filter(Boolean).join(' · ')) : ''}
    </ul>
    <div class="sq-links"><a href="${esc(s.url ?? `https://map.kakao.com/link/search/${q}`)}" target="_blank" rel="noopener">📸 사진·메뉴 더 보기</a>
      <a href="https://map.naver.com/p/search/${q}" target="_blank" rel="noopener">🏠 네이버 지도</a>
      <a href="https://map.kakao.com/link/roadview/${s.lat},${s.lon}" target="_blank" rel="noopener">🏢 건물 바깥</a></div>`;
}

// 가게 x(절편 포함) — soop-algo-core shopVec와 같은 7축
function shopX(s, denseRank) {
  const r = denseRank(s.dense), f = { canopy: clamp(1 - s.park_m / 400), quiet: 1 - r, lively: r, open: s.outdoor ? 1 : .5, water: .5, flower: s.kind === 'florist' ? 1 : .5, animal: .5 };
  return [1, ...AXES.map(a => (f[a.k] ?? 0) - .5)];
}
function ramp(k) { const a = [70, 92, 82], b = [106, 245, 176]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; }

function drawRadar(svg, mu0, mu) {
  const n = AXES.length, R = 88, ang = i => -Math.PI / 2 + i * 2 * Math.PI / n;
  const pt = (v, i) => { const r = R * (.5 + .5 * Math.max(-1, Math.min(1, v / 3))); return [r * Math.cos(ang(i)), r * Math.sin(ang(i))]; };
  const poly = m => AXES.map((_, i) => pt(m[i + 1], i).map(v => v.toFixed(1)).join(',')).join(' ');
  if (!svg.dataset.ready) {
    svg.innerHTML = `${[.25, .5, .75, 1].map(k => `<polygon class="ring${k === .5 ? ' mid' : ''}" points="${AXES.map((_, i) => [R * k * Math.cos(ang(i)), R * k * Math.sin(ang(i))].map(v => v.toFixed(1)).join(',')).join(' ')}"/>`).join('')}
      ${AXES.map((a, i) => `<line x1="0" y1="0" x2="${(R * Math.cos(ang(i))).toFixed(1)}" y2="${(R * Math.sin(ang(i))).toFixed(1)}"/><text x="${((R + 18) * Math.cos(ang(i))).toFixed(1)}" y="${((R + 18) * Math.sin(ang(i)) + 4).toFixed(1)}">${LABEL[a.k]}</text>`).join('')}
      <polygon class="p0" points="${poly(mu0)}"/><polygon class="p1" points="${poly(mu0)}"/>`;
    svg.dataset.ready = 1;
  }
  svg.querySelector('.p1').setAttribute('points', poly(mu));
}
