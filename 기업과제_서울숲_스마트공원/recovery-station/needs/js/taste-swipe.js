// 숲이팅 화면: 코스 찾기 위에 폰 화면으로 뜨는 앱 흐름
//   시작 → 사진 5장(능동 학습으로 고름) → 분석 → 취향 결과(레이더·궁합 높은 장소) → 대시보드로 돌아가 누구랑·얼마나
// openSwipe() 는 {taste} 를 돌려줌(닫으면 null)
// 카드 사진: data/taste_cards.json — 이용자가 직접 찍어 Flickr·위키미디어 공용에 CC 라이선스로 올린 서울숲 사진.
//   원래 서버에서 바로 불러오고, 사진 자체는 변형하지 않음(글씨가 읽히도록 아래쪽에만 어두운 그라데이션을 겹침)
import { AXES, Taste, xOf, topAxes } from './taste-core.js?v=3';

const N_CARDS = 5;   // 7개 축 사후분산이 가장 큰 사진부터 보여 주므로 5장이면 상위 취향이 갈림
const NOUN = { water: '물멍러', canopy: '숲속 산책러', open: '잔디 피크닉러', flower: '꽃길 산책러', animal: '동물 친구', quiet: '힐링러', lively: '핫플 탐험가' };
const ADJ = { water: '물가를 사랑하는', canopy: '그늘을 찾는', open: '탁 트인 곳 좋아하는', flower: '꽃에 약한', animal: '동물 좋아하는', quiet: '조용한', lively: '활기찬' };
const SHORT = { canopy: '숲그늘', water: '물가', open: '탁 트임', flower: '꽃', animal: '동물', quiet: '한적함', lively: '활기' };
export const TAG = { canopy: '#숲그늘', water: '#물멍', open: '#탁트임', flower: '#꽃', animal: '#동물', quiet: '#한적', lively: '#핫플' };
export const EMOJI = { canopy: '🌳', water: '💧', open: '🌤️', flower: '🌷', animal: '🦌', quiet: '🍃', lively: '✨' };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const sig = z => 1 / (1 + Math.exp(-z));
const level = (taste, i) => sig(taste.mu[i + 1] * 1.4);   // 축별 취향 정도 0~1(사후 평균)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function persona(taste) {
  const r = topAxes(taste).filter(([v]) => v > .25);
  if (!r.length) return { name: '뭐든 좋은 산책러', keys: [] };
  return { name: r[1] ? `${ADJ[r[1][1]]} ${NOUN[r[0][1]]}` : NOUN[r[0][1]], keys: r.slice(0, 3).map(([, k]) => k) };
}

const EASE = 'cubic-bezier(.65,0,.35,1)';
const CSS = `
.sf-wrap{position:fixed;inset:0;z-index:5000;display:grid;place-items:center;background:rgba(6,12,9,.72);backdrop-filter:blur(10px);font-family:"Pretendard Variable",Pretendard,system-ui,sans-serif;animation:sf-in .4s ease;-webkit-font-smoothing:antialiased}
@keyframes sf-in{from{opacity:0}}
.sf-phone{width:384px;height:min(812px,94vh);border-radius:56px;padding:10px;background:#0b0b0c;box-shadow:0 0 0 1.5px #2a2a2d,inset 0 0 0 1px #000,0 50px 100px -30px rgba(0,0,0,.8);position:relative}
.sf-phone::before{content:"";position:absolute;top:20px;left:50%;transform:translateX(-50%);width:108px;height:31px;border-radius:20px;background:#000;z-index:60}
.sf-app{position:relative;width:100%;height:100%;border-radius:46px;overflow:hidden;background:#0d1511;color:#fff}
.sf-status{position:absolute;top:0;left:0;right:0;height:50px;display:flex;justify-content:space-between;align-items:center;padding:8px 32px 0;font-weight:600;font-size:14px;z-index:50;pointer-events:none;color:#fff;transition:color .4s}
.sf-close{position:absolute;top:58px;right:18px;z-index:55;width:32px;height:32px;border-radius:50%;border:0;background:rgba(255,255,255,.14);backdrop-filter:blur(12px);color:#fff;cursor:pointer;display:grid;place-items:center;transition:background .3s,color .3s}
.sf-close svg{width:14px;height:14px}
.sf-light .sf-status{color:#15201a}.sf-light .sf-close{background:rgba(21,32,26,.07);color:#15201a}
@media (max-width:480px){.sf-wrap{background:#0d1511}.sf-phone{width:100vw;height:100dvh;border-radius:0;padding:0;box-shadow:none}.sf-phone::before,.sf-status{display:none}.sf-app{border-radius:0}.sf-close{top:16px}}
.sf-scr{position:absolute;inset:0;display:flex;flex-direction:column;opacity:0;visibility:hidden;transition:opacity .6s ease,visibility 0s .6s}
.sf-scr.on{opacity:1;visibility:visible;transition:opacity .6s ease .1s}
.sf-eyebrow{font-size:11.5px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;opacity:.75}
.sf-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:56px;border-radius:999px;border:0;font:inherit;font-weight:700;font-size:16px;cursor:pointer;transition:transform .2s,opacity .3s,background .3s}
.sf-btn:active{transform:scale(.97)}.sf-btn:disabled{opacity:.3;cursor:default;transform:none}
.sf-btn.white{background:#fff;color:#0d1511}.sf-btn.dark{background:#15201a;color:#fff}
.sf-btn.ghost{background:transparent;color:inherit;opacity:.6;height:44px;font-weight:600;font-size:14px}
.sf-btn svg{width:16px;height:16px}
/* 사진 무대(시작·스와이프 공통) */
.sf-slide{position:absolute;inset:0;overflow:hidden;background:#0d1511}
.sf-slide img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;user-select:none;pointer-events:none}
.sf-slide::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(180deg,rgba(8,14,11,.45) 0%,transparent 22%,transparent 42%,rgba(8,14,11,.55) 64%,rgba(8,14,11,.94) 100%)}
/* 시작 */
.sf-intro .sf-slide{opacity:0;transition:opacity 1.6s ease}
.sf-intro .sf-slide.on{opacity:1}
.sf-intro .sf-slide img{transform:scale(1.12);transition:transform 7s linear}
.sf-intro .sf-slide.on img{transform:scale(1)}
.sf-intro-body{position:relative;z-index:3;margin-top:auto;padding:0 28px 30px}
.sf-intro h2{font-size:36px;line-height:1.18;letter-spacing:-.045em;font-weight:800;margin:14px 0 14px}
.sf-intro p{margin:0 0 26px;font-size:15px;line-height:1.6;opacity:.82;letter-spacing:-.01em}
.sf-flow{display:flex;gap:0;margin:0 0 26px;font-size:12.5px;font-weight:600;border-top:1px solid rgba(255,255,255,.18);padding-top:14px}
.sf-flow span{flex:1;opacity:.85}.sf-flow b{display:block;font-size:11px;opacity:.55;font-weight:600;margin-bottom:3px;font-variant-numeric:tabular-nums}
.sf-dots{position:absolute;z-index:3;top:66px;left:28px;display:flex;gap:6px}
.sf-dots i{width:18px;height:2px;border-radius:2px;background:rgba(255,255,255,.3);transition:background .4s,width .4s}
.sf-dots i.on{background:#fff;width:30px}
/* 스와이프 */
.sf-stage{position:absolute;inset:0;touch-action:none}
.sf-stage .sf-slide{transition:transform .75s ${EASE},opacity .75s ${EASE};cursor:grab}
.sf-stage .sf-slide img{transition:transform 1.2s ${EASE},filter 1.2s ${EASE}}
.sf-stage .sf-slide.under img{transform:scale(1.1);filter:brightness(.55)}
.sf-stage .sf-slide.under .sf-cap>*{opacity:0;transform:translateY(16px)}
.sf-stage .sf-slide.out-l{transform:translateX(-105%);opacity:.6}
.sf-stage .sf-slide.out-r{transform:translateX(105%);opacity:.6}
.sf-stage .sf-slide.out-u{transform:translateY(-100%);opacity:.6}
.sf-cap{position:absolute;z-index:2;left:0;right:0;bottom:150px;padding:0 26px}
.sf-cap>*{transition:opacity .7s ease,transform .7s ${EASE}}
.sf-cap>*:nth-child(2){transition-delay:.08s}.sf-cap>*:nth-child(3){transition-delay:.16s}
.sf-cap h3{margin:10px 0 12px;font-size:30px;line-height:1.22;font-weight:800;letter-spacing:-.045em;text-wrap:balance}
.sf-tags{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.sf-tags span{font-size:12.5px;font-weight:600;padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.14);backdrop-filter:blur(10px)}
.sf-tags a{margin-left:auto;font-size:10.5px;color:#fff;opacity:.5;text-decoration:none;max-width:48%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sf-hot{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:700;color:#ffd59a;margin-left:6px}
.sf-prog{position:absolute;z-index:6;top:58px;left:22px;right:64px;display:flex;gap:5px;align-items:center}
.sf-prog i{flex:1;height:3px;border-radius:3px;background:rgba(255,255,255,.28);overflow:hidden}
.sf-prog i::after{content:"";display:block;height:100%;width:0;background:#fff;transition:width .6s ${EASE}}
.sf-prog i.done::after{width:100%}
.sf-meta{position:absolute;z-index:6;top:74px;left:22px;right:64px;display:flex;justify-content:space-between;font-size:12px;font-weight:600}
.sf-meta span:first-child{opacity:.75}.sf-meta b{font-variant-numeric:tabular-nums}
.sf-learn{position:absolute;z-index:6;top:104px;left:22px;padding:7px 12px;border-radius:999px;background:rgba(10,18,14,.5);backdrop-filter:blur(14px);font-size:12.5px;font-weight:600;opacity:0;transform:translateY(-6px);transition:opacity .4s,transform .4s ${EASE};pointer-events:none}
.sf-learn.on{opacity:1;transform:none}
.sf-learn em{font-style:normal;color:#7ee2ad}
.sf-judge{position:absolute;z-index:5;top:42%;left:50%;transform:translate(-50%,-50%) scale(.9);padding:12px 22px;border-radius:999px;font-size:18px;font-weight:800;letter-spacing:-.02em;opacity:0;pointer-events:none;backdrop-filter:blur(12px);transition:transform .2s;white-space:nowrap}
.sf-judge.like{background:rgba(255,255,255,.92);color:#15201a}.sf-judge.nope{background:rgba(10,18,14,.6);color:#fff}.sf-judge.super{background:#ffd59a;color:#3b2a10}
.sf-actions{position:absolute;z-index:6;left:0;right:0;bottom:0;padding:0 22px 26px;display:grid;grid-template-columns:1fr 1fr;gap:10px}
.sf-actions .sf-btn{height:58px}
.sf-actions .nope{background:rgba(255,255,255,.12);backdrop-filter:blur(14px);color:#fff;border:1px solid rgba(255,255,255,.18)}
.sf-actions .super{grid-column:1/-1;height:38px;background:transparent;color:#ffd59a;font-size:13.5px;font-weight:700;order:-1}
.sf-undo{position:absolute;z-index:7;bottom:104px;left:22px;border:0;background:none;color:#fff;opacity:.55;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}
.sf-undo:disabled{opacity:0;pointer-events:none}
/* 분석 */
.sf-anal{align-items:center;justify-content:center;text-align:center;padding:30px 30px 60px;background:radial-gradient(90% 60% at 50% 38%,#173226,#0d1511 70%)}
.sf-fan{position:relative;width:200px;height:200px;margin-bottom:36px}
.sf-fan img{position:absolute;left:40px;top:20px;width:120px;height:160px;object-fit:cover;border-radius:14px;box-shadow:0 20px 40px -10px rgba(0,0,0,.6);opacity:0;transition:transform 1s ${EASE},opacity .6s}
.sf-anal.on .sf-fan img{opacity:1}
.sf-anal.on .sf-fan img:nth-child(1){transform:rotate(-12deg) translateX(-34px)}
.sf-anal.on .sf-fan img:nth-child(3){transform:rotate(12deg) translateX(34px)}
.sf-anal.on .sf-fan img:nth-child(2){z-index:2;transform:translateY(-6px)}
.sf-anal h3{font-size:22px;font-weight:800;letter-spacing:-.04em;margin:0 0 22px}
.sf-ticks{list-style:none;padding:0;margin:0;display:grid;gap:12px;text-align:left;font-size:14px;width:100%;max-width:260px}
.sf-ticks li{display:flex;justify-content:space-between;gap:12px;opacity:.3;transition:opacity .4s}
.sf-ticks li.on{opacity:1}.sf-ticks li b{font-variant-numeric:tabular-nums;color:#7ee2ad;font-weight:700}
/* 결과·선택(밝은 화면) */
.sf-paper{background:#f4f1ea;color:#15201a;padding:96px 24px 24px;overflow-y:auto}
.sf-paper .sf-eyebrow{color:#2c6e4b;opacity:1}
.sf-paper h2{font-size:30px;line-height:1.2;letter-spacing:-.045em;font-weight:800;margin:10px 0 6px}
.sf-paper .sub{margin:0;color:#6b746e;font-size:14px;line-height:1.55}
.sf-res-top{display:grid;grid-template-columns:1fr 150px;align-items:center;gap:4px}
.sf-radar{width:150px;height:150px;display:block}
.sf-keys{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}
.sf-keys span{font-size:12.5px;font-weight:700;padding:5px 10px;border-radius:999px;background:#e4ece5;color:#1f5a3c}
.sf-list-h{display:flex;justify-content:space-between;margin:22px 0 10px;font-size:13px;font-weight:700}
.sf-list-h span:last-child{color:#8a918c;font-weight:600}
.sf-top3{display:grid;gap:2px;margin-bottom:22px}
.sf-top3 div{display:grid;grid-template-columns:54px 1fr auto;gap:12px;align-items:center;padding:10px 0;border-top:1px solid #e2ddd2}
.sf-top3 em{width:54px;height:54px;border-radius:12px;background:#dfe7df center/cover;display:grid;place-items:center;font-style:normal;font-size:20px}
.sf-top3 b{display:block;font-size:15px;letter-spacing:-.02em}.sf-top3 small{font-size:12px;color:#8a918c}
.sf-top3 strong{font-size:18px;font-weight:800;color:#2c6e4b;font-variant-numeric:tabular-nums}
.sf-top3 strong small{font-size:11px;color:#2c6e4b;font-weight:700}
.sf-paper .sf-btn.ghost{color:#15201a}
.sf-paper .sf-btn.dark{margin-top:auto;flex-shrink:0}
`;

const X_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const HEART_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z"/></svg>';
const ARROW_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

function radarSvg(taste) {
  const n = AXES.length, c = 75, R = 50, pt = (i, r) => [c + r * Math.sin(2 * Math.PI * i / n), c - r * Math.cos(2 * Math.PI * i / n)];
  const ring = r => AXES.map((_, i) => pt(i, r).map(v => v.toFixed(1)).join(',')).join(' ');
  const poly = AXES.map((_, i) => pt(i, 6 + (R - 6) * level(taste, i)).map(v => v.toFixed(1)).join(',')).join(' ');
  const lab = AXES.map((a, i) => { const [x, y] = pt(i, R + 14); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="600" fill="#6b746e">${SHORT[a.k]}</text>`; }).join('');
  return `<svg class="sf-radar" viewBox="0 0 150 150" role="img" aria-label="7가지 장면 취향">
    ${[1, .5].map(f => `<polygon points="${ring(R * f)}" fill="none" stroke="#d9d3c6" stroke-width="1"/>`).join('')}
    <polygon points="${poly}" fill="rgba(44,110,75,.2)" stroke="#2c6e4b" stroke-width="2" stroke-linejoin="round"/>${lab}</svg>`;
}

/**
 * cards: taste_cards.json의 cards · prior: {mu, popular} · topPlaces(taste) → [{name, match, photo, tags}] ·
 * stats: {edges, places}
 */
export function openSwipe({ cards, prior, topPlaces, stats }) {
  if (!document.getElementById('sf-css')) document.head.append(Object.assign(document.createElement('style'), { id: 'sf-css', textContent: CSS }));
  const wrap = document.createElement('div');
  wrap.className = 'sf-wrap';
  const intro = [/벚꽃/, /겨울 숲/, /물가/, /메타세쿼이아/].map(r => cards.find(c => r.test(c.name))).filter(Boolean);
  wrap.innerHTML = `<div class="sf-phone"><div class="sf-app">
    <div class="sf-status"><span>9:41</span><span>●●● ▮</span></div>
    <button class="sf-close" aria-label="닫기">${X_SVG}</button>
    <section class="sf-scr sf-intro on">
      ${intro.map((c, i) => `<div class="sf-slide${i ? '' : ' on'}"><img src="${esc(c.thumb)}" alt=""></div>`).join('')}
      <div class="sf-dots">${intro.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('')}</div>
      <div class="sf-intro-body">
        <div class="sf-eyebrow">서울숲 · 숲이팅</div>
        <h2>다섯 장면이면<br>당신의 숲을 찾아요</h2>
        <p>끌리는 장면만 고르세요. 서울숲 길 ${stats.edges.toLocaleString()}구간 가운데 당신 취향의 장면이 이어지는 길로 코스를 짜 드려요.</p>
        <div class="sf-flow"><span><b>01</b>사진 5장</span><span><b>02</b>취향 분석</span><span><b>03</b>궁합 장소</span><span><b>→</b>코스 찾기로</span></div>
        <button class="sf-btn white" data-go="swipe">시작하기 ${ARROW_SVG}</button>
      </div>
    </section>
    <section class="sf-scr sf-swipe">
      <div class="sf-stage"></div>
      <div class="sf-prog">${Array.from({ length: N_CARDS }, () => '<i></i>').join('')}</div>
      <div class="sf-meta"><span>여기, 걷고 싶나요?</span><b class="sf-count"></b></div>
      <div class="sf-learn"></div>
      <div class="sf-judge"></div>
      <button class="sf-undo">↺ 되돌리기</button>
      <div class="sf-actions">
        <button class="sf-btn super">★ 완전 내 스타일</button>
        <button class="sf-btn nope">${X_SVG} 별로예요</button>
        <button class="sf-btn white like">${HEART_SVG} 좋아요</button>
      </div>
    </section>
    <section class="sf-scr sf-anal">
      <div class="sf-fan"></div>
      <h3>당신의 숲 취향을 읽는 중</h3>
      <ul class="sf-ticks"><li><span>고른 장면 분석</span><b>7가지 취향</b></li><li><span>서울숲 길과 비교</span><b>${stats.edges.toLocaleString()}구간</b></li><li><span>궁합 높은 장소 찾기</span><b>${stats.places}곳</b></li></ul>
    </section>
    <section class="sf-scr sf-paper sf-result">
      <div class="sf-eyebrow">당신의 숲 취향</div>
      <div class="sf-res-top"><div><h2 class="sf-name"></h2><div class="sf-keys"></div></div><div class="sf-radar-box"></div></div>
      <div class="sf-list-h"><span>궁합 높은 서울숲 장소</span><span>좋아할 확률</span></div>
      <div class="sf-top3"></div>
      <button class="sf-btn dark" data-go="done">이 취향으로 계속하기 ${ARROW_SVG}</button>
      <button class="sf-btn ghost" data-go="again">사진 다시 고르기</button>
    </section>
    </div></div>`;
  document.body.append(wrap);
  // 사진을 미리 받아 둬서 넘길 때 빈 화면이 안 보이게 함(브라우저 캐시에만 둠)
  const preload = cards.map(c => Object.assign(new Image(), { decoding: 'async', src: c.thumb }));
  const $ = s => wrap.querySelector(s);
  let taste, seen, hist, card = null, busy = false, learnT = 0;

  // 시작 화면 사진이 천천히 바뀜
  const islides = [...wrap.querySelectorAll('.sf-intro .sf-slide')], idots = [...wrap.querySelectorAll('.sf-dots i')];
  let ii = 0;
  const introT = setInterval(() => {
    if (!$('.sf-intro').classList.contains('on') || islides.length < 2) return;
    ii = (ii + 1) % islides.length;
    islides.forEach((s, k) => s.classList.toggle('on', k === ii)); idots.forEach((d, k) => d.classList.toggle('on', k === ii));
  }, 4500);

  return new Promise(resolve => {
    const close = v => { clearInterval(introT); removeEventListener('keydown', onKey); wrap.style.transition = 'opacity .3s'; wrap.style.opacity = 0; setTimeout(() => wrap.remove(), 300); resolve(v); };
    const showScr = cls => {
      wrap.querySelectorAll('.sf-scr').forEach(s => s.classList.toggle('on', s.classList.contains(cls)));
      $('.sf-app').classList.toggle('sf-light', cls === 'sf-result');
    };
    const nextCard = () => { const left = cards.filter(c => !seen.includes(c)); return left.length ? left.reduce((a, c) => taste.vr(xOf(c.f)) > taste.vr(xOf(a.f)) ? c : a) : null; };
    const slideEl = (c, n) => {
      const el = document.createElement('div');
      el.className = 'sf-slide under';
      const tags = AXES.filter(a => (c.f[a.k] ?? 0) >= .5).map(a => `<span>${TAG[a.k]}</span>`).join('');
      const hot = c.place && prior.popular.includes(c.place) ? '<span class="sf-hot">● 인터넷에 많이 올라온 곳</span>' : '';
      el.innerHTML = `<img src="${esc(c.thumb)}" alt="${esc(c.name)}" draggable="false">
        <div class="sf-cap"><div class="sf-eyebrow">${String(n).padStart(2, '0')} — ${esc(c.name)}${hot}</div><h3>${esc(c.mood ?? c.name)}</h3>
        <div class="sf-tags">${tags}<a href="${esc(c.page)}" target="_blank" rel="noopener" title="사진 원본·라이선스">📷 ${esc(c.credit)} · ${esc(c.license)}</a></div></div>`;
      el.querySelector('a').addEventListener('pointerdown', e => e.stopPropagation());
      return el;
    };
    const paintProg = () => {
      wrap.querySelectorAll('.sf-prog i').forEach((p, i) => p.classList.toggle('done', i < seen.length));
      $('.sf-count').textContent = `${Math.min(seen.length + 1, N_CARDS)} / ${N_CARDS}`;
      $('.sf-undo').disabled = !hist.length;
    };
    // 다음 사진을 아래에 깔고, 위 사진이 빠지면 아래 사진이 확대→원래 크기로 또렷해짐
    const deal = () => {
      paintProg();
      if (seen.length >= N_CARDS || !(card = nextCard())) { card = null; return analyze(); }
      const stage = $('.sf-stage'), el = slideEl(card, seen.length + 1);
      stage.prepend(el);
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('under')));
      drag(el);
    };
    const learn = msg => { const l = $('.sf-learn'); l.innerHTML = msg; l.classList.add('on'); clearTimeout(learnT); learnT = setTimeout(() => l.classList.remove('on'), 1800); };
    const judge = (k, o) => { const j = $('.sf-judge'); j.className = `sf-judge ${k}`; j.textContent = { like: '♥ 좋아요', nope: '별로예요', super: '★ 완전 내 스타일' }[k]; j.style.opacity = o; j.style.transform = `translate(-50%,-50%) scale(${.9 + .1 * o})`; };
    const answer = (y, el = $('.sf-stage .sf-slide:not(.out-l):not(.out-r):not(.out-u)')) => {
      if (!card || !el || busy) return;
      busy = true;
      el.style.transform = ''; el.style.transition = '';
      el.classList.add(y === 2 ? 'out-u' : y ? 'out-r' : 'out-l');
      judge(y === 2 ? 'super' : y ? 'like' : 'nope', 1); setTimeout(() => judge('like', 0), 420);
      const before = AXES.map((_, i) => level(taste, i)), x = xOf(card.f);
      taste.add(x, y ? 1 : 0); if (y === 2) taste.add(x, 1);   // 완전 내 스타일 = 좋아요 두 번
      hist.push({ card, y, n: y === 2 ? 2 : 1 }); seen.push(card); card = null;
      const d = AXES.map((a, i) => [level(taste, i) - before[i], a]).sort((p, q) => Math.abs(q[0]) - Math.abs(p[0]))[0];
      if (d && Math.abs(d[0]) > .02) learn(`${EMOJI[d[1].k]} ${SHORT[d[1].k]} 취향 <em>${d[0] > 0 ? '▲' : '▼'}</em>`);
      navigator.vibrate?.(10);
      setTimeout(() => { busy = false; }, 380); setTimeout(() => el.remove(), 800);
      setTimeout(deal, 120);
    };
    const undo = () => {
      if (busy) return;
      const h = hist.pop(); if (!h) return;
      taste.obs.splice(-h.n); taste.fit(); seen = seen.filter(c => c !== h.card);
      $('.sf-stage').replaceChildren(); deal();
    };
    const drag = el => {
      let x0 = 0, y0 = 0, dx = 0, dy = 0, on = false;
      el.addEventListener('pointerdown', e => { if (busy) return; on = true; x0 = e.clientX; y0 = e.clientY; dx = dy = 0; el.setPointerCapture(e.pointerId); el.style.transition = 'none'; });
      el.addEventListener('pointermove', e => {
        if (!on) return; dx = e.clientX - x0; dy = e.clientY - y0;
        el.style.transform = `translate(${dx}px,${Math.min(0, dy) * .6}px) rotate(${dx / 40}deg)`;
        if (-dy > Math.abs(dx)) judge('super', clamp(-dy / 120)); else judge(dx > 0 ? 'like' : 'nope', clamp(Math.abs(dx) / 100));
      });
      const up = () => {
        if (!on) return; on = false;
        if (dx > 100) answer(1, el); else if (dx < -100) answer(0, el); else if (dy < -120 && -dy > Math.abs(dx)) answer(2, el);
        else { el.style.transition = ''; el.style.transform = ''; judge('like', 0); }
      };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    };
    const analyze = () => {
      const liked = hist.filter(h => h.y).map(h => h.card), pics = [...liked, ...hist.map(h => h.card)].filter((c, i, a) => a.indexOf(c) === i).slice(0, 3);
      $('.sf-fan').innerHTML = pics.map(c => `<img src="${esc(c.thumb)}" alt="">`).join('');
      showScr('sf-anal');
      const lis = wrap.querySelectorAll('.sf-ticks li');
      lis.forEach(li => li.classList.remove('on'));
      lis.forEach((li, i) => setTimeout(() => li.classList.add('on'), 500 + i * 600));
      setTimeout(result, 500 + lis.length * 600 + 500);
    };
    const result = () => {
      const p = persona(taste);
      $('.sf-name').textContent = p.name;
      $('.sf-keys').innerHTML = p.keys.map(k => `<span>${EMOJI[k]} ${SHORT[k]}</span>`).join('');
      $('.sf-radar-box').innerHTML = radarSvg(taste);
      $('.sf-top3').innerHTML = topPlaces(taste).slice(0, 3).map(t => `<div><em style="${t.photo ? `background-image:url('${esc(t.photo)}')` : ''}">${t.photo ? '' : '🌳'}</em><span><b>${esc(t.name)}</b><small>${esc(t.tags)}</small></span><strong>${t.match}<small>%</small></strong></div>`).join('');
      showScr('sf-result');
    };
    const start = () => {
      taste = new Taste(prior.mu); seen = []; hist = []; card = null; busy = false;
      $('.sf-stage').replaceChildren();
      showScr('sf-swipe'); deal();
    };
    const onKey = e => {
      if (e.key === 'Escape') return close(null);
      if (!$('.sf-swipe').classList.contains('on')) return;
      if (e.key === 'ArrowRight') answer(1); if (e.key === 'ArrowLeft') answer(0); if (e.key === 'ArrowUp') answer(2);
    };
    addEventListener('keydown', onKey);
    $('.sf-close').onclick = () => close(null);
    $('.sf-actions .nope').onclick = () => answer(0); $('.sf-actions .like').onclick = () => answer(1); $('.sf-actions .super').onclick = () => answer(2);
    $('.sf-undo').onclick = undo;
    wrap.addEventListener('click', e => {
      const go = e.target.closest('[data-go]')?.dataset.go;
      if (go === 'swipe' || go === 'again') start();
      if (go === 'done') close({ taste });
    });
  });
}
