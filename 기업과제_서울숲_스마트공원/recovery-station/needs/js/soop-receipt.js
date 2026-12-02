// 영수증 다 뽑은 뒤 「숲고리즘 추천받기」 → 큰 창: ① 내 취향 ② 출입구 주변 가게 ③ 맞춰 보기 ④ 추천(사진 먼저·키워드·자세히) ⑤ 가는 길
// 영수증 다 뽑으면 항상 켜짐. 마음 놀이 기록(algo)이 있으면 그 취향에서, 없으면 중립 취향에서 시작
// 가게 목록: 팀 중계 서버(kakao-local, 카카오 로컬 API) — 산책이 끝난 곳에서 가까운 서울숲 공식 출입구(카카오 등록 13곳) 주변을 그때그때 물어봄
//   + 상가정보(건물·층·소분류) + OSM(메뉴·영업시간·바깥 자리)을 이름·거리로 짝지어 덧붙임. 중계 서버가 안 되면 OSM 가게로 대신
// 사진: 카카오맵 장소 링크 미리보기(대표 사진) 중계(place-preview). 안 되면 사진 자리에 카카오맵 바로가기
// 쿠폰 종류(카페·음식점·소품샵)를 골랐으면 그 종류만 보여 줌(쿠폰을 쓸 수 있는 곳만). 주차권이면 세 종류를 고를 수 있게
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
const AUTO = [[/키즈카페|키즈/, 'kids'], [/전통찻집|차,찻집|티하우스|북카페/, 'quiet'], [/디저트|베이커리|제과/, 'dessert'], [/브런치/, 'brunch'], [/술집|호프|요리주점|바\b|와인/, 'bar'], [/패스트푸드/, 'fast']];
const AUTO_WORD = { dessert: '디저트', brunch: '브런치', bar: '술 한잔', fast: '빠른 한 끼' };
const PACE = 75, TOP = 3, MORE = 7;   // 걷는 속도 m/분 · 크게 보여 줄 3곳 + 더 보기 7곳
const C = { forest: '#6af5b0', leaf: '#3fbf85', mist: '#1d3a2c', gold: '#f5d58a', line: 'rgba(241,247,243,.55)' };   // 이용자 화면(코스 찾기) 밤의 숲 톤과 같은 색
let SHOPS = null, PARK = null, STORES = null, NAMED = null, WALK = null, HUBS = null, GATES = null, CHAINS = [], PTAGS = {};
const KC = {}, PICS = {};

// ── 효과음(파일 없이 WebAudio로 합성). 머리글 🔊 단추로 끔·켬, 이 기기에 기억 ──
const SND = (() => {
  let ctx = null, on = true;
  try { on = localStorage.getItem('sf-soop-sound') !== '0'; } catch {}
  const ac = () => { try { ctx ??= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; } catch { return null; } };
  const tone = (f, at = 0, dur = .25, type = 'sine', vol = .05, f2 = null) => {
    if (!on) return; const a = ac(); if (!a) return;
    const t = a.currentTime + at, o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + .02);
  };
  const air = (at = 0, dur = .9, vol = .035, from = 500, to = 2400) => {
    if (!on) return; const a = ac(); if (!a) return;
    const t = a.currentTime + at, n = a.createBufferSource(), b = a.createBuffer(1, a.sampleRate * dur, a.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const f = a.createBiquadFilter(), g = a.createGain(); f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * .35); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    n.buffer = b; n.connect(f).connect(g).connect(a.destination); n.start(t); n.stop(t + dur);
  };
  const PENTA = [523.3, 587.3, 659.3, 784, 880, 1046.5, 1174.7, 1318.5];
  let lastTick = 0;
  return {
    get on() { return on; },
    toggle() { on = !on; try { localStorage.setItem('sf-soop-sound', on ? '1' : '0'); } catch {} if (on) this.step(); return on; },
    open() { air(0, .7, .03, 300, 1800); tone(392, .1, .6, 'sine', .035); tone(587.3, .22, .7, 'sine', .03); },
    step() { tone(784, 0, .35, 'sine', .04); tone(1174.7, .09, .5, 'sine', .028); },
    note(i) { tone(PENTA[i % PENTA.length], 0, .45, 'triangle', .04); },
    tick() { const n = performance.now(); if (n - lastTick < 70) return; lastTick = n; tone(1800, 0, .04, 'square', .008); },
    pop(i = 0) { tone(660 + i * 110, 0, .18, 'triangle', .05, 990 + i * 110); },
    tap() { tone(1200, 0, .06, 'sine', .03); },
    walk() { air(0, 1.8, .025, 400, 1600); [0, .45, .9, 1.35].forEach((t, i) => tone(PENTA[i + 2], t, .3, 'sine', .02)); },
    done() { [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(f, i * .09, .6, 'triangle', .045)); },
    low() { tone(220, 0, .6, 'sine', .05); tone(196, .2, .8, 'sine', .04); },
  };
})();

const loadLeaflet = () => window.L ? Promise.resolve() : new Promise((ok, no) => {
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.append(l);
  const s = document.createElement('script'); s.src = new URL('vendor/leaflet.js', BASE).href; s.onload = ok; s.onerror = no; document.head.append(s);
});
const getJ = (p, set) => fetch(new URL(p, BASE)).then(r => r.ok ? r.json() : null).then(set).catch(() => set(null));

// 마음 놀이 기록이 없거나 오래돼도(다른 화면·다른 기기로 걸었을 때, 링크로 바로 열었을 때) 버튼은 항상 띄움.
// 그때는 취향 사전값을 중립(0)으로 두고, 영수증에서 고른 '제일 좋았던 곳'·쿠폰·키워드로만 맞춰 감
if (!(rec?.algo && Date.now() - rec.at < 12 * 3600e3)) rec = { ...(rec ?? {}), algo: { type: '서울숲 산책형', mu0: Array(AXES.length + 1).fill(0), obs: [] } };
{
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('soop-receipt.css?v=8', BASE).href; document.head.append(css);
  const done = $('.view[data-v="done"]');
  const addBtn = () => {
    if ($('.sq-open')) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sq-open';
    b.innerHTML = '<span class="mk">SOOP·GORITHM</span><b>숲고리즘 추천받기</b><small>오늘 산책으로 배운 취향에 맞는 성수 가게와 가는 길</small><i>→</i>';
    b.onclick = () => openAlgo(b);
    $('#wallet').after(b);
  };
  new MutationObserver(() => { if (!done.classList.contains('on')) $('.sq-open')?.remove(); else addBtn(); }).observe(done, { attributes: true, attributeFilter: ['class'] });
}

// ── 거리·공원 ──
const XY = (lat, lon) => [(lon - 127.04) * 88200, (lat - 37.545) * 111000];
const dist = (a, b) => { const p = XY(a.lat, a.lon), q = XY(b.lat, b.lon); return Math.hypot(p[0] - q[0], p[1] - q[1]); };
const dLL = (a, b) => dist({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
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
// 출입구 주변 가게: 반경 1km로 넓게(최대 45곳) + 산책 끝난 곳 기준으로도 한 번 더 → 합쳐서 후보를 넉넉히
async function kakaoShops(c, pts) {
  if (KC[c.k] !== undefined) return KC[c.k];
  const one = async p => {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 7000);
    try { const r = await fetch(`${RELAY}?${new URLSearchParams({ type: c.g, lat: p.lat.toFixed(5), lon: p.lon.toFixed(5), radius: '1000' })}`, { signal: ctl.signal }); return r.ok ? (await r.json()).shops ?? [] : []; }
    catch { return []; } finally { clearTimeout(tm); }
  };
  const got = (await Promise.all(pts.map(one))).flat(), seen = new Set(), out = [];
  for (const k of got) if (Number.isFinite(+k.lat) && !seen.has(k.id)) { seen.add(k.id); out.push(fromKakao(k, c)); }
  return KC[c.k] = out.length ? out : null;
}
async function photos(ids) {
  const need = ids.filter(id => /^\d+$/.test(id) && !(id in PICS));
  for (let i = 0; i < need.length; i += 6) {
    const part = need.slice(i, i + 6);
    for (const u of PREVIEW) {
      try {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 7000);
        const r = await fetch(`${u}?ids=${part.join(',')}`, { signal: ctl.signal }); clearTimeout(tm);
        if (!r.ok) continue;
        const d = await r.json(); for (const id of part) PICS[id] = d.items?.[id] ?? null; break;
      } catch { /* 다음 주소 */ }
    }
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
// 길 모양 다듬기: 너무 가까운 점 정리 → 차이킨 곡선 3번(모서리를 둥글게, 길에서 몇 m 안쪽으로만 벗어남)
function smooth(P) {
  let a = P.filter((p, i) => i === 0 || i === P.length - 1 || dLL(p, P[i - 1]) > 4);
  for (let k = 0; k < 3; k++) {
    if (a.length < 3) break;
    const b = [a[0]];
    for (let i = 0; i < a.length - 1; i++) { const [p, q] = [a[i], a[i + 1]]; b.push([p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]); }
    b.push(a[a.length - 1]); a = b;
  }
  return a;
}
// 길을 쇼로록 그리기: 길이 기준으로 부드럽게(느리게 시작·끝), 앞에 걷는 점
function drawPath(layer, P, opt, ms, walker) {
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + dLL(P[i - 1], P[i]));
  const total = cum[cum.length - 1] || 1, ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const under = L.polyline([], { color: '#fff', weight: opt.weight + 5, opacity: .95, lineCap: 'round', lineJoin: 'round' }).addTo(layer);
  const line = L.polyline([], { ...opt, lineCap: 'round', lineJoin: 'round' }).addTo(layer);
  const dot = walker ? L.circleMarker(P[0], { radius: 7, color: '#fff', weight: 3, fillColor: opt.color, fillOpacity: 1 }).addTo(layer) : null;
  const at = d => { let i = 1; while (i < cum.length && cum[i] < d) i++; if (i >= cum.length) return { k: P.length, p: P[P.length - 1] }; const t = (d - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return { k: i, p: [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t] }; };
  return new Promise(res => {
    const t0 = performance.now();
    const tick = now => {
      const k = ms <= 1 ? 1 : Math.min(1, (now - t0) / ms), { k: i, p } = at(ease(k) * total), pts = [...P.slice(0, i), p];
      under.setLatLngs(pts); line.setLatLngs(pts); dot?.setLatLng(p);
      if (k < 1) requestAnimationFrame(tick); else { dot?.remove(); res(); }
    };
    requestAnimationFrame(tick);
  });
}

// ── 큰 창 ──
async function openAlgo(btn) {
  const gift = $('#gifts .gift-opt[aria-pressed="true"]')?.dataset.g;
  const best = $('#places .place[aria-pressed="true"]')?.dataset.v ?? '';
  const tags = $$('#chips .chip[aria-pressed="true"]').map(b => b.textContent);
  const fixed = CATS.find(c => c.g === gift) ?? null;   // 쿠폰 종류를 골랐으면 그것만
  const r0 = btn.getBoundingClientRect();
  const ov = document.createElement('div'); ov.className = 'sq-ov';
  ov.style.setProperty('--x', `${r0.left}px`); ov.style.setProperty('--y', `${r0.top}px`); ov.style.setProperty('--w', `${r0.width}px`); ov.style.setProperty('--h', `${r0.height}px`);
  ov.innerHTML = `<div class="sq-in">
    <header class="sq-top"><div class="sq-brand"><small>SOOP·GORITHM · 서울숲</small><b>${esc(rec.algo.type)}</b></div>
      <button type="button" class="sq-ic sq-snd" aria-label="효과음">${SND.on ? '🔊' : '🔇'}</button><button type="button" class="sq-skip">바로 결과 보기</button><button type="button" class="sq-ic sq-x" aria-label="닫기">✕</button></header>
    <nav class="sq-steps">${['내 취향', '주변 가게', '맞춰 보기', '추천', '가는 길'].map((t, i) => `<span data-s="${i}"><i>0${i + 1}</i>${t}</span>`).join('')}</nav>
    <div class="sq-body"><div class="sq-map"></div><div class="sq-hud"></div></div>
    <section class="sq-panel"><p class="sq-eye"></p><h3 class="sq-h"></h3><p class="sq-p"></p><div class="sq-viz"></div></section></div>`;
  document.body.append(ov); document.body.classList.add('sq-lock');
  requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add('on')));
  SND.open();
  let skip = false; const W = ms => skip ? Promise.resolve() : wait(ms);
  $('.sq-skip', ov).onclick = () => { skip = true; $('.sq-skip', ov).hidden = true; };
  $('.sq-snd', ov).onclick = e => { e.currentTarget.textContent = SND.toggle() ? '🔊' : '🔇'; };
  $('.sq-x', ov).onclick = () => { ov.classList.remove('on'); document.body.classList.remove('sq-lock'); setTimeout(() => ov.remove(), 450); };
  const EYE = ['STEP 01 · MY TASTE', 'STEP 02 · NEIGHBORHOOD', 'STEP 03 · MATCHING', 'STEP 04 · RECOMMENDATION', 'STEP 05 · ROUTE'];
  let cur = -1;
  const step = (i, h, p) => {
    if (i !== cur && !skip) SND.step(); cur = i;
    $$('.sq-steps span', ov).forEach(s => { s.classList.toggle('on', +s.dataset.s === i); s.classList.toggle('done', +s.dataset.s < i); });
    $('.sq-eye', ov).textContent = EYE[i]; $('.sq-h', ov).textContent = h; $('.sq-p', ov).innerHTML = p; $('.sq-panel', ov).scrollTop = 0;
  };
  const viz = $('.sq-viz', ov), hud = $('.sq-hud', ov);

  await Promise.all([loadLeaflet(),
    SHOPS ? 0 : getJ('data/maeum_shops.json?v=3', d => { SHOPS = d; }), PARK ? 0 : getJ('../data/park.geojson', d => { PARK = d; }),
    STORES ? 0 : getJ('data/maeum_stores.json?v=1', d => { STORES = d; }), NAMED ? 0 : getJ('data/maeum_named.json?v=1', d => { NAMED = d; }),
    WALK ? 0 : getJ('data/maeum_walk.json?v=1', d => { WALK = d; }), HUBS ? 0 : getJ('../data/hubs.json', d => { HUBS = d; }),
    GATES ? 0 : getJ('data/maeum_gates.json?v=1', d => { GATES = d; }), getJ('data/maeum_chains.json?v=1', d => { CHAINS = d?.chains ?? []; }),
    getJ('data/shop_tags.json?v=1', d => { PTAGS = d ?? {}; }), wait(500)]);
  const map = L.map($('.sq-map', ov), { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
  const parkL = L.geoJSON(PARK, { style: { color: C.leaf, weight: 1.5, fillColor: C.leaf, fillOpacity: .14 } });
  map.fitBounds(parkL.getBounds(), { padding: [20, 20] });
  let focus = parkL.getBounds(), focusOpt = { padding: [20, 20] };
  const fly = (b, o) => { focus = b; focusOpt = o; map.invalidateSize({ pan: false }); map.flyToBounds(b, { ...o, duration: skip ? 0 : o.duration }); };
  new ResizeObserver(() => { map.invalidateSize({ pan: false }); map.fitBounds(focus, { ...focusOpt, animate: false }); }).observe($('.sq-map', ov));
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, className: 'sq-tiles', attribution: '위성 사진 © Esri, Maxar, Earthstar Geographics · 가게 © 카카오 · 상가정보 소상공인시장진흥공단' }).addTo(map);   // 이용자 화면(코스 찾기)과 같은 어둡게 누른 위성 사진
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
    if (!skip) SND.note(i);
    await W(i ? 500 : 700);
  }
  drawRadar(radar, prior, user.mu);
  const mu = k => user.mu[AXES.findIndex(a => a.k === k) + 1];
  const LIKE = { canopy: 'shade', water: 'water', quiet: 'quiet', lively: 'lively', open: 'open' };
  const walk = { liked: Object.keys(LIKE).filter(k => mu(k) > .3).map(k => LIKE[k]), company: WHO[rec.who] ?? null, feels: rec.feels ?? undefined };
  const want = wantTags(walk);
  await W(1000);

  // ② 출입구 주변 가게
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
  const dots = all.map(s => ({ s, d: map.distance([G0.lat, G0.lon], [s.lat, s.lon]), m: L.circleMarker([s.lat, s.lon], { radius: 2.6, weight: 0, fillColor: C.forest, fillOpacity: 0 }).addTo(map) }));
  const ring = L.circle([G0.lat, G0.lon], { radius: 10, color: C.gold, weight: 1.2, fill: true, fillColor: C.gold, fillOpacity: .06, dashArray: '3 5' }).addTo(map);
  const c5 = G0.c500, loc = GATES?.local;
  const showCats = fixed ? [fixed] : CATS;
  viz.innerHTML = `<div class="sq-big n${showCats.length}">${showCats.map(c => `<div><small>${c.label}</small><b data-n="${c5 ? c5[c.k] : '-'}">0</b><span>곳</span></div>`).join('')}</div>
    <p class="sq-say">${esc(G0.name)}에서 <b>걸어서 7분(500m) 안</b>에 있는 ${fixed ? esc(fixed.label) : '가게'}예요.${loc && (!fixed || fixed.k !== 'goods') ? ` 이 동네 ${!fixed || fixed.k === 'cafe' ? `카페 <b>${Math.round(100 * loc.cafe[0] / loc.cafe[1])}%</b>` : ''}${!fixed ? ', ' : ''}${!fixed || fixed.k === 'food' ? `음식점 <b>${Math.round(100 * loc.food[0] / loc.food[1])}%</b>` : ''}가 프랜차이즈가 아닌 동네 가게예요.` : ''}</p>
    <p class="sq-fine">출처 · 팀 카카오맵 가게 분석(2026-12-02, 서울숲 공식 출입구 13곳 기준 직선거리)</p>`;
  const T = skip ? 1 : 2200, t0 = performance.now(), nums = $$('[data-n]', viz);
  await new Promise(res => { const tick = now => {
    const k = Math.min(1, (now - t0) / T); ring.setRadius(Math.max(10, k * 500));
    for (const x of dots) if (!x.on && x.d <= k * 900) { x.on = true; x.m.setStyle({ fillOpacity: .55 }); }
    for (const b of nums) { const v = isNaN(+b.dataset.n) ? '-' : String(Math.round(+b.dataset.n * (1 - Math.pow(1 - k, 3)))); if (b.textContent !== v) { b.textContent = v; if (!skip) SND.tick(); } }
    k < 1 ? requestAnimationFrame(tick) : res(); }; requestAnimationFrame(tick); });
  hud.innerHTML = `<span class="sq-dotk"></span>${esc(G0.name)} · 반경 500m`;
  await W(1200);
  map.removeLayer(ring); gateL.remove();
  const g0L = G0.n ? L.marker([G0.lat, G0.lon], { icon: L.divIcon({ className: 'sq-gate on', html: `<b>${G0.n}</b>`, iconSize: [0, 0] }) }).addTo(map) : null;
  const startL = L.marker([O.lat, O.lon], { icon: L.divIcon({ className: 'sq-start', html: `<b></b><span>${esc(O.name)}</span>`, iconSize: [0, 0] }), zIndexOffset: 900 });

  let pinsL = null, poolL = null, routeL = null, live = false;
  const run = async (c, first) => {
    routeL?.remove(); pinsL?.remove(); poolL?.remove();
    // ③ 불러와서 맞춰 보기
    step(2, `나와 맞는 ${c.label} 찾는 중`, `${esc(G0.name)} 주변 ${c.label}를 카카오맵에서 불러와요…`);
    viz.innerHTML = '<div class="sq-load"><i></i>가게 목록 불러오는 중</div>';
    const kk = await kakaoShops(c, [G0, O]);
    live = !!kk?.length;
    const pool = (live ? kk : all.filter(s => s.cat === c.k)).map(s => { s.walk_m ??= walkM(s); return s; });
    const ds = pool.map(s => s.dense).sort((a, b) => a - b);
    const denseRank = v => { let i = 0; while (i < ds.length && ds[i] < v) i++; return i / Math.max(1, ds.length - 1); };
    const { top, n } = recommend(user, pool, c.k, TOP + MORE, want);
    step(2, `나와 맞는 ${c.label} 찾는 중`, `${live ? `${esc(G0.name)} 주변` : '카카오맵 연결이 안 돼서 지도 자료의'} ${c.label} <b>${n}곳</b>을 내 취향과 하나씩 맞춰 봤어요. 진한 점일수록 잘 맞아요.`);
    const ranked = pool.map(s => ({ s, p: user.like(shopX(s, denseRank)) })).sort((a, b) => a.p - b.p);
    const lo = ranked[0]?.p ?? 0, hi = ranked[ranked.length - 1]?.p ?? 1, nz = p => (p - lo) / Math.max(1e-6, hi - lo);
    for (const x of dots) x.m.setStyle({ fillOpacity: .12, radius: 2 });
    poolL = L.layerGroup(ranked.map(r => { const k = nz(r.p); return L.circleMarker([r.s.lat, r.s.lon], { radius: 3 + 5 * k, weight: 1, color: '#fff', fillColor: ramp(k), fillOpacity: .95 }); })).addTo(map);
    startL.addTo(map);
    if (pool.length) fly(L.latLngBounds(pool.map(s => [s.lat, s.lon])).extend([O.lat, O.lon]), { padding: [16, 16], duration: 1 });
    viz.innerHTML = `<div class="sq-hist">${ranked.map(r => `<i style="--h:${(8 + 92 * nz(r.p)).toFixed(0)}%;--c:${ramp(nz(r.p))}" class="${top.some(t => t.s === r.s) ? 'top' : ''}"></i>`).join('')}</div>
      <div class="sq-hist-k"><span>덜 맞음</span><span>▲ 추천 ${top.length}곳</span><span>잘 맞음</span></div>`;
    hud.innerHTML = `<span class="k" style="background:linear-gradient(90deg,${ramp(0)},${ramp(1)})"></span>잘 맞는 정도`;
    const picP = live ? photos(top.map(r => r.s.kid)) : Promise.resolve({});
    await W(first ? 1800 : 700);

    if ((rec.feels ?? 0) >= 33) return heat(c);
    // ④ 추천: 크게 3곳(사진 먼저) + 더 보기
    markShown(top.map(r => r.s.id));
    step(3, `오늘의 추천 ${c.label}`, `<b>${esc(rec.algo.type)}</b>에게 잘 맞는 ${c.label} ${top.length}곳${fixed ? `이에요. 받은 <b>${esc(fixed.label)} 쿠폰</b>을 쓸 수 있는 종류만 골랐어요.` : '이에요.'}`);
    hud.innerHTML = '';
    pinsL = L.layerGroup().addTo(map);
    const pics = await picP;
    viz.innerHTML = `${fixed ? '' : `<div class="sq-tabs">${CATS.map(x => `<button type="button" data-k="${x.k}" class="${x.k === c.k ? 'on' : ''}">${x.label}</button>`).join('')}</div>`}
      <div class="sq-list">${top.slice(0, TOP).map((r, i) => card(r, i, c, pics[r.s.kid], denseRank, false)).join('')}</div>
      ${top.length > TOP ? `<h4 class="sq-sub">이런 곳도 잘 맞아요 <span>${top.length - TOP}</span></h4><div class="sq-list more">${top.slice(TOP).map((r, i) => card(r, i + TOP, c, pics[r.s.kid], denseRank, true)).join('')}</div>` : ''}
      ${top.length ? '' : `<p class="sq-say">걸어서 16분 안에 ${c.label}가 없어요.</p>`}
      <details class="sq-how"><summary>어떻게 골랐나요?</summary><p>오늘 표정·좋았던 곳·이유로 고친 내 취향(베이지안 로지스틱 회귀)이 가게의 장면(공원까지 거리, 골목에 모인 가게 수, 바깥 자리)을 좋아할 확률을 내고, 확신이 적은 쪽은 조금씩 흔들어 새 가게도 시험해요(톰슨 샘플링). 걷는 거리가 짧을수록, 동네 가게일수록(성수 지구단위계획 방향·팀 정책), 내 산책에서 나온 태그(팀 shoppick 규칙)와 겹칠수록 조금 앞에 둬요.</p>
        <p>${live ? '가게 목록·분류·전화: 카카오 로컬 API' : '가게: OpenStreetMap'} · 건물·층·업종: 소상공인시장진흥공단 상가정보(${esc(fmtYm(NAMED?.std ?? STORES?.std))}) · 메뉴·영업시간·바깥 자리: OpenStreetMap(짝지어진 가게만) · 사진: 카카오맵 장소 링크 미리보기 · 별점은 카카오맵에서 · 할인은 시연용(제휴 미확정)</p></details>`;
    top.forEach((r, i) => { const big = i < TOP; setTimeout(() => { if (!pinsL._map) return; L.marker([r.s.lat, r.s.lon], { icon: L.divIcon({ className: `sq-pin${big ? '' : ' sm'}`, html: `<b>${i + 1}</b>${big ? `<span>${esc(r.s.name)}</span>` : ''}`, iconSize: [0, 0] }), zIndexOffset: 1000 - i }).addTo(pinsL); if (!skip && big) SND.pop(i); }, skip ? 0 : 250 + i * (big ? 220 : 60)); });
    if (top.length) fly(L.latLngBounds(top.slice(0, TOP).map(r => [r.s.lat, r.s.lon])).extend([O.lat, O.lon]).pad(.25), { padding: [30, 30], maxZoom: 17, duration: 1 });
    $$('.sq-tabs button', viz).forEach(b => b.onclick = () => { SND.tap(); run(CATS.find(x => x.k === b.dataset.k), false); });
    $$('.sq-ph img, .sq-th img', viz).forEach(img => img.onerror = () => { img.parentElement.classList.add('none'); img.remove(); });
    $$('.sq-more', viz).forEach(b => b.onclick = () => { SND.tap(); const d = $('.sq-det', b.closest('.sq-card')), open = d.hidden; d.hidden = !open; b.textContent = open ? '접기' : '자세히'; b.classList.toggle('on', open); if (open) map.flyTo([top[+b.dataset.i].s.lat, top[+b.dataset.i].s.lon], 18, { duration: skip ? 0 : .8 }); });
    $$('.sq-go', viz).forEach(b => b.onclick = () => {
      $$('.sq-go', viz).forEach(x => { x.disabled = true; x.classList.toggle('on', x === b); });
      b.textContent = '선택했어요'; SND.done(); const r = top[+b.dataset.i]; choose(user, r);
      setTimeout(() => route(r.s, c, false, pics[r.s.kid]), skip ? 0 : 600);
    });
  };

  // 추천 카드. 큰 카드: 사진 → 이름·별점 → 종류·걸어서 몇 분 → 왜 나한테 → 키워드 → 버튼 / 작은 카드: 사진 작게 옆에
  const card = (r, i, c, pic, denseRank, sm) => {
    const s = r.s, min = Math.max(1, Math.round(s.walk_m / PACE));
    const why = [...(r.hit ?? []).map(t => TAG_WORD[t]), ...(r.why ?? []).map(k => WHY[k])].filter(Boolean).slice(0, 2);
    const kind = s.segs?.length ? s.segs.slice(-1)[0].replace(/,/g, '·') : s.kindKo ?? c.label;
    const flr = s.flr ? floor(s.flr) : (pic?.desc?.match(/(지하\s?\d+층|\d+층)\s*$/)?.[1] ?? null);
    const href = esc(s.url ?? `https://map.kakao.com/link/search/${encodeURIComponent(s.name)}`);
    const star = s.url ? `<a class="sq-star" href="${esc(s.url)}#comment" target="_blank" rel="noopener" title="카카오맵 별점·후기">★ 별점 보기</a>` : '';
    const img = pic?.image ? `<img src="${esc(pic.image)}" alt="${esc(s.name)}" loading="lazy" referrerpolicy="no-referrer">` : '';
    const btns = `<div class="sq-btns"><button type="button" class="sq-go" data-i="${i}">여기 갈래요</button><button type="button" class="sq-more" data-i="${i}">자세히</button></div><div class="sq-det" hidden>${detail(s, O, flr)}</div>`;
    if (sm) return `<article class="sq-card sm" style="--i:${i - TOP}"><div class="sq-row"><a class="sq-th${img ? '' : ' none'}" href="${href}" target="_blank" rel="noopener">${img}<span>${c.ico}</span></a>
      <div class="sq-cb"><p class="rk">No.${i + 1} · 잘 맞아요 ${Math.round(100 * r.mean)}%</p><b class="nm">${esc(s.name)}</b><p class="sub">${esc(kind)} · 걸어서 ${min}분${flr ? ` · ${esc(flr)}` : ''}</p>${star}</div></div>${btns}</article>`;
    return `<article class="sq-card" style="--i:${i}">
      <a class="sq-ph${img ? '' : ' none'}" href="${href}" target="_blank" rel="noopener">${img}
        <span class="ph0">${c.ico}<small>사진·메뉴는 카카오맵에서</small></span>
        <span class="n">No.${i + 1}</span>${img ? '<span class="src">Photo · 카카오맵</span>' : ''}</a>
      <div class="sq-cb"><div class="sq-nmrow"><b class="nm">${esc(s.name)}</b><span class="pct"><em>${Math.round(100 * r.mean)}</em>% 잘 맞아요</span></div>
        <p class="sub">${esc(kind)} · 걸어서 ${min}분${flr ? ` · ${esc(flr)}` : ''} ${star}</p>
        ${why.length ? `<p class="why">${esc(why.join(' · '))} — 오늘 좋아한 ${esc(likes.slice(0, 2).join('·') || '느낌')}과 닮았어요</p>` : ''}
        <div class="sq-kw">${keywords(r, denseRank).map(([t, hit]) => `<span class="${hit ? 'hit' : ''}">${esc(t)}</span>`).join('')}</div>
        ${btns}</div></article>`;
  };

  // ⑤ 가는 길: 최단 길(회색 점선) vs 숲고리즘 길(그늘 좋아하면 공원 안 길을 더, 큰길·계단은 덜), 곡선으로 다듬어 쇼로록
  const route = async (s, c, shelter = false, pic = null) => {
    pinsL?.remove(); poolL?.remove(); routeL?.remove(); g0L?.remove();
    routeL = L.layerGroup().addTo(map); startL.addTo(map); hud.innerHTML = '';
    L.marker([s.lat, s.lon], { icon: L.divIcon({ className: 'sq-pin goal', html: `<b>${shelter ? '⌂' : '★'}</b><span>${esc(s.name)}</span>`, iconSize: [0, 0] }), zIndexOffset: 1000 }).addTo(routeL);
    const cp = clamp(mu('canopy') / 2) + ((rec.feels ?? 20) >= 28 ? .2 : 0), careful = walk.company === 'elders' || walk.company === 'kids';
    const wf = e => e[2] * (e[3] ? 1 - .35 * Math.min(1, cp) : 1) * (e[4] ? 1.3 : 1) * (e[5] ? (careful ? 3 : 1.4) : 1);
    let A = null, B = null;
    if (T0) { const [t] = snap(s); if (Number.isFinite(T0.D[t])) { A = pathOf(T0, t); B = pathOf(dijkstra(o0, wf), t); } }
    const lenOf = p => p.es.reduce((a, e) => a + e[2], 0), inPark = p => p.es.reduce((a, e) => a + (e[3] ? e[2] : 0), 0), cntOf = (p, i) => p.es.filter(e => e[i]).length;
    const ends = p => [[O.lat, O.lon], ...p.pts, [s.lat, s.lon]];
    const kakaoTo = `https://map.kakao.com/link/from/${encodeURIComponent(O.name)},${O.lat},${O.lon}/to/${encodeURIComponent(s.name)},${s.lat},${s.lon}`;
    const g = gift ? CATS.find(x => x.g === gift) : c;
    const until = new Date(Date.now() + 3 * 864e5), ud = `${until.getMonth() + 1}월 ${until.getDate()}일`;
    const outAt = B && !shelter && s.park_m > 0 ? B.pts.find(([la, lo]) => parkM(la, lo) > 15) : null;
    const via = outAt ? gates.map(gt => ({ gt, d: dist(gt, { lat: outAt[0], lon: outAt[1] }) })).sort((a, b) => a.d - b.d)[0] : null;
    const exitTxt = via && via.d < 150 ? `<b>${esc(via.gt.name)}</b>로 나가서 ` : '';
    const head = pic?.image ? `<img class="sq-rimg" src="${esc(pic.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
    if (!A) {
      step(4, `${s.name}까지`, '길 자료가 이 가게까지 닿지 않아 직선으로 보여 드려요. 정확한 길은 카카오맵 길찾기로 확인해 주세요.');
      fly(L.latLngBounds([[O.lat, O.lon], [s.lat, s.lon]]).pad(.3), { padding: [30, 30], maxZoom: 17, duration: 1 });
      await W(900); if (!skip) SND.walk();
      await drawPath(routeL, [[O.lat, O.lon], [s.lat, s.lon]], { color: C.gold, weight: 4, dashArray: '6 8' }, skip ? 1 : 1400, true);
      viz.innerHTML = head;
    } else {
      const la = Math.round(lenOf(A) + oSnap), lb = Math.round(lenOf(B) + oSnap), pb = Math.round(inPark(B)), pa = Math.round(inPark(A));
      const same = Math.abs(lb - la) < 15;
      step(4, `${s.name}까지`, `<b>${esc(O.name)}</b>에서 출발해 ${exitTxt}걸어서 <b>약 ${Math.max(1, Math.round(lb / PACE))}분</b>이에요.`);
      if (via && via.d < 150) L.marker([via.gt.lat, via.gt.lon], { icon: L.divIcon({ className: 'sq-gate on', html: `<b>${via.gt.n}</b>`, iconSize: [0, 0] }) }).addTo(routeL);
      hud.innerHTML = `<span class="k" style="background:${C.forest};height:4px"></span>숲고리즘 길${same ? '' : ` <span class="k" style="background:repeating-linear-gradient(90deg,${C.line} 0 5px,transparent 5px 10px);height:3px;width:30px"></span>가장 짧은 길`}`;
      const PB = smooth(ends(B)), PA = smooth(ends(A));
      fly(L.latLngBounds(PB).extend(PA).pad(.15), { padding: [24, 24], maxZoom: 18, duration: 1 });
      await W(1000);
      if (!same) L.polyline(PA, { color: C.line, weight: 3, opacity: .9, dashArray: '2 7', lineCap: 'round' }).addTo(routeL);
      if (!skip) SND.walk();
      await drawPath(routeL, PB, { color: C.forest, weight: 5, opacity: 1 }, skip ? 1 : Math.min(3200, 1400 + lb * 1.5), true);
      if (!skip) SND.pop(2);
      const why = [];
      if (pb - pa > 20) why.push(`공원 안 길로 ${pb - pa}m 더 걸어요 — 그늘을 좋아하니까요`);
      if (cntOf(B, 4) < cntOf(A, 4)) why.push('차가 많은 큰길을 덜 지나요');
      if (cntOf(B, 5) < cntOf(A, 5)) why.push(`계단 ${cntOf(A, 5) - cntOf(B, 5)}곳을 피해요`);
      if ((rec.feels ?? 20) >= 28) why.push(`체감 ${rec.feels}℃라 그늘 길을 더 골랐어요`);
      viz.innerHTML = `${head}<div class="sq-big route n3"><div><small>걸어서</small><b>${Math.max(1, Math.round(lb / PACE))}</b><span>분 · ${lb.toLocaleString()}m</span></div>
          <div><small>공원 안 길</small><b>${lb ? Math.round(100 * pb / lb) : 0}</b><span>%</span></div>
          <div><small>가장 짧은 길과</small><b>${same ? '같음' : `+${Math.max(0, lb - la)}`}</b><span>${same ? '' : 'm'}</span></div></div>
        ${why.length ? `<ul class="sq-why">${why.map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '<p class="sq-say">지금 취향으로는 가장 짧은 길이 제일 좋아요.</p>'}`;
    }
    viz.insertAdjacentHTML('beforeend', `<a class="sq-btn" href="${kakaoTo}" target="_blank" rel="noopener">카카오맵 길찾기로 이어가기 →</a>
      ${shelter ? '' : `<div class="sq-coupon"><div><small>COUPON</small><b>성수 동네 ${esc(g?.label ?? '가게')} 10% 할인</b><span>가게에서 영수증 화면을 보여 주세요 · ${ud}까지</span></div><em>시연용</em></div>`}
      <button type="button" class="sq-back">← 다른 ${shelter ? '쉼터' : '곳'} 보기</button>
      <details class="sq-how"><summary>길은 어떻게 골랐나요?</summary><p>OpenStreetMap의 걸을 수 있는 길에서, 공원 안 길은 그늘 취향만큼 짧게, 큰길은 1.3배·계단은 1.4배(어르신·아이와 함께면 3배) 길게 셈해 가장 편한 길을 찾았어요(팀 가정). 지도에는 모서리를 둥글게 다듬어 그려요. 걷는 속도 분당 ${PACE}m.</p></details>`);
    $('.sq-back', viz).onclick = () => { SND.tap(); shelter ? heat(c) : run(c, false); };
  };

  // 폭염: 쿠폰 가게 추천 대신 가까운 실내 쉼터 + 가는 길
  const heat = c => {
    pinsL?.remove(); poolL?.remove(); routeL?.remove();
    if (!skip) SND.low();
    const rooms = (HUBS ?? []).filter(h => h.type === 'indoor').map(h => ({ name: h.name, zone: h.zone, lat: h.lat, lon: h.lon, walk_m: walkM(h) })).sort((a, b) => a.walk_m - b.walk_m).slice(0, 3);
    hud.innerHTML = `체감 <b>${rec.feels}℃</b>`;
    step(3, '지금은 시원한 실내부터', `체감 <b>${rec.feels}℃</b>, 폭염이에요. 성수 골목까지 걷는 가게 추천은 쉬고, 가까운 실내 쉼터를 알려 드려요. 쿠폰은 3일 동안 쓸 수 있어요.`);
    pinsL = L.layerGroup(rooms.map((r, i) => L.marker([r.lat, r.lon], { icon: L.divIcon({ className: 'sq-pin', html: `<b>${i + 1}</b><span>${esc(r.name)}</span>`, iconSize: [0, 0] }), zIndexOffset: 1000 }))).addTo(map);
    if (rooms.length) fly(L.latLngBounds(rooms.map(r => [r.lat, r.lon])).extend([O.lat, O.lon]).pad(.3), { padding: [30, 30], maxZoom: 17, duration: 1 });
    viz.innerHTML = `<div class="sq-list">${rooms.map((r, i) => `<article class="sq-card room" style="--i:${i}"><div class="sq-cb"><p class="rk">No.${i + 1}</p><b class="nm">${esc(r.name)}</b><p class="sub">${esc(r.zone ?? '')} · 걸어서 ${Math.max(1, Math.round(r.walk_m / PACE))}분</p>
      <div class="sq-btns"><button type="button" class="sq-go" data-i="${i}">가는 길</button></div></div></article>`).join('')}</div>
      <p class="sq-fine">체감 33℃ 이상은 쿠폰 가게 추천 없이 실내 쉼터만 안내해요(팀 규칙) · 위치: OpenStreetMap · 운영 시간은 서울숲 안내에서 확인</p>`;
    $$('.sq-go', viz).forEach(b => b.onclick = () => { SND.done(); route(rooms[+b.dataset.i], c, true); });
  };

  await run(fixed ?? CATS[0], true);
}

// 카드 키워드(최대 6개): [글자, 내 취향과 겹침]
function keywords(r, denseRank) {
  const s = r.s, out = [], put = (t, hit = false) => { t = String(t ?? '').trim(); if (t && !out.some(([x]) => x === t)) out.push([t, hit]); };
  for (const t of r.hit ?? []) put(TAG_WORD[t], true);
  for (const t of s.tags ?? []) if (AUTO_WORD[t]) put(AUTO_WORD[t]);
  for (const m of (s.menu ?? []).slice(0, 2)) put(m);
  put(s.brand ? '프랜차이즈' : '동네 가게', !s.brand);
  if (s.park_m <= 100) put('공원 바로 앞', r.why?.includes('canopy'));
  const d = denseRank(s.dense); if (d > .66) put('가게 많은 골목', r.why?.includes('lively')); else if (d < .33) put('한적한 골목', r.why?.includes('quiet'));
  if (s.outdoor) put('바깥 자리', r.why?.includes('open'));
  if (s.partner) put('제휴 가게', true);
  return out.slice(0, 6);
}
const floor = f => /^\d+$/.test(f) ? `${f}층` : /^지/.test(f) ? `지하${f.replace(/\D/g, '') || 1}층` : `${f}층`;
const fmtYm = ym => /^\d{6}$/.test(ym ?? '') ? `${ym.slice(0, 4)}년 ${+ym.slice(4)}월` : '최근';
const DAY = { Mo: '월', Tu: '화', We: '수', Th: '목', Fr: '금', Sa: '토', Su: '일', PH: '공휴일', off: '휴무' };
const hoursKo = h => String(h).replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|off)\b/g, m => DAY[m]).replace(/;\s*/g, ' · ');
const safeUrl = u => /^https?:\/\//.test(u ?? '') ? u : null;
const instaUrl = v => safeUrl(v) ?? (v ? `https://www.instagram.com/${encodeURIComponent(String(v).replace(/^@/, '').trim())}` : null);

function detail(s, O, flr) {
  const yes = v => v === 'yes' || v === 'only' || v === 'wlan';
  const what = [s.segs?.length ? s.segs.join(' › ').replace(/,/g, '·') : s.kindKo, s.sname && s.sname !== s.segs?.slice(-1)[0] ? s.sname : null, s.menu?.length ? `메뉴: ${s.menu.join(', ')}` : null].filter(Boolean).join(' · ');
  const where = [s.addr, [s.bld, flr].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
  const amen = [s.outdoor && '바깥 자리', yes(s.takeaway) && '포장', yes(s.delivery) && '배달', s.wheelchair === 'yes' && '휠체어 가능', yes(s.wifi) && '와이파이', (s.vegan === 'yes' || s.vegetarian === 'yes') && '채식 메뉴'].filter(Boolean).join(' · ');
  const web = safeUrl(s.web), ig = instaUrl(s.insta), q = encodeURIComponent(s.name);
  const li = (k, v, mute) => `<li><span>${k}</span>${v ? `<p>${v}</p>` : `<p class="mute">${mute}</p>`}</li>`;
  return `<ul class="sq-info">
      ${li('종류', what && esc(what), '정보 없음')}
      ${li('위치', where && esc(where), '정보 없음')}
      ${li('영업', s.hours && esc(hoursKo(s.hours)), '카카오맵에서 확인')}
      ${amen ? li('편의', esc(amen)) : ''}
      ${s.phone ? li('전화', `<a href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">${esc(s.phone)}</a>`) : ''}
      ${ig || web ? li('링크', [ig && `<a href="${esc(ig)}" target="_blank" rel="noopener">인스타그램</a>`, web && `<a href="${esc(web)}" target="_blank" rel="noopener">누리집</a>`].filter(Boolean).join(' · ')) : ''}
    </ul>
    <div class="sq-links"><a href="${esc(s.url ?? `https://map.kakao.com/link/search/${q}`)}" target="_blank" rel="noopener">사진·메뉴·별점</a>
      <a href="https://map.naver.com/p/search/${q}" target="_blank" rel="noopener">네이버 지도</a>
      <a href="https://map.kakao.com/link/roadview/${s.lat},${s.lon}" target="_blank" rel="noopener">건물 바깥</a></div>`;
}

function shopX(s, denseRank) {
  const r = denseRank(s.dense), f = { canopy: clamp(1 - s.park_m / 400), quiet: 1 - r, lively: r, open: s.outdoor ? 1 : .5, water: .5, flower: s.kind === 'florist' ? 1 : .5, animal: .5 };
  return [1, ...AXES.map(a => (f[a.k] ?? 0) - .5)];
}
// 잘 맞는 정도 색: 옅은 안개 초록 → 깊은 숲 초록(한 가지 색의 밝기 단계)
// 잘 맞는 정도 색: 어두운 숲 → 민트(이용자 화면 톤)
function ramp(k) { const a = [38, 72, 56], b = [106, 245, 176]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(',')})`; }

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
