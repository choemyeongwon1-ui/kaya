// 마음 놀이 화면 — 대시보드 오른쪽 패널 안에서 진행(유리 카드·민트). 스타일은 tour-maeum.css의 .mg-*
// 시작 → 그림 놀이 6판(고르지 않고 손동작 하나: 섞기·톡톡·창 나누기·자리 잡기·물들이기·데려다 놓기) → 결과(축 3개·고치기) → 코스로
// 무엇을 재는지는 놀이 중에 드러내지 않고, 결과에서 보여 줌(답이 정해진 질문이 되지 않게)
// 계산은 mind-core.js. openMind({show, cards}) → Promise<{mind, raw} | null>
//   show(el): 패널에 el을 올리는 함수(tour-maeum.js의 mount) / cards: data/mind_cards.json의 cards(그림·출처)
import { QUESTIONS, AXIS_INFO, EVID_LABEL, scoreMind, mindType, mindPlan } from './mind-core.js?v=13';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));
const AX_CLASS = { energy: 'e', people: 'p', light: 'l' };
const EV_CLASS = { strong: 's', mid: 'm', weak: 'w' };
const N = QUESTIONS.length;
const rnd = () => .35 + Math.random() * .3;   // 슬라이더 시작 위치(처음 값에 끌리지 않게)

// 그림 좌표(SVG viewBox 기준) — make_ill.py와 맞춤
const ROCK = { w: 600, h: 400, face: [[262, 172, 48], [358, 168, 48], [285, 268, 34], [310, 274, 34], [338, 266, 34]] };   // 눈 2 · 입 선 위 3점(x, y, 반경)
const LAWN = { w: 400, h: 500, m: 24 / 400, mats: [[90, 95], [200, 100], [140, 205], [305, 185], [75, 330], [235, 335]], mw: 76, mh: 52 };
const REST = { w: 600, h: 400, shade: 140, view: 515, ground: x => (x <= 380 ? 250 : x <= 520 ? 250 - (x - 380) / 140 * 36 : 214 + (x - 520) / 80 * 10) };   // 그림의 잔디 윗선(+발 여유)
// 돗자리 무늬 생성기: s(0~1)가 커질수록 리넨+테두리 줄 → 깅엄 체크 → 데이지·잎 무늬가 가운데부터 규칙적으로 피어남(투명도로 섞지 않음)
// 색은 정해 둔 조합 안에서만: 잔잔(세이지·귀리) → 알록달록(코랄·머스터드·틸·핑크)
const MAT_GRID = (() => { const out = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 6; c++) { const x = 62 + c * 55 + (r % 2 ? 27 : 0), y = 70 + r * 54; if (x < 356) out.push({ x, y, k: (r + c) % 2 }); } return out.sort((a, b) => Math.hypot(a.x - 200, a.y - 150) - Math.hypot(b.x - 200, b.y - 150)); })();
function matSVG(s) {
  const W = 400, H = 300, cl = v => Math.max(0, Math.min(1, v)), mix = (a, b, t) => mixHex(a, b, cl(t));
  const base = mix('#efe8d6', '#fff7e8', s), line = mix('#9fb39a', '#2a9d8f', s * 1.2), check = mix('#c4d1ba', '#f28c6b', s * 1.3);
  let g = `<rect width="${W}" height="${H}" fill="${base}"/>`;
  const gv = cl((s - .12) / .45);   // 깅엄 체크
  if (gv > 0) {
    const m = 5 + Math.round(s * 3), bw = W / m, bh = H / Math.round(m * .75);
    for (let k = 0; k < m; k++) g += `<rect x="${(k * bw + bw * .25).toFixed(1)}" width="${(bw * .5).toFixed(1)}" height="${H}" fill="${check}" opacity="${(gv * .42).toFixed(2)}"/>`;
    for (let k = 0; k * bh < H; k++) g += `<rect y="${(k * bh + bh * .25).toFixed(1)}" width="${W}" height="${(bh * .5).toFixed(1)}" fill="${check}" opacity="${(gv * .42).toFixed(2)}"/>`;
  }
  const show = Math.round(cl((s - .42) / .5) * MAT_GRID.length), petal = mix('#fffdf6', '#ffffff', s), core = mix('#d8b85a', '#f2c14e', s), leaf = mix('#7fa36b', '#2a9d8f', s);
  MAT_GRID.slice(0, show).forEach((o, i) => {
    const t = `translate(${o.x} ${o.y}) rotate(${(i * 37) % 360})`;
    if (o.k === 0) g += `<g transform="${t}">${[0, 45, 90, 135, 180, 225, 270, 315].map(a => `<ellipse cx="0" cy="-8" rx="3.6" ry="7.5" fill="${petal}" stroke="#e8dcc4" stroke-width=".6" transform="rotate(${a})"/>`).join('')}<circle r="4.6" fill="${core}"/></g>`;
    else g += `<g transform="${t}"><path d="M0 12 C1 4 -1 -4 0 -12" stroke="${leaf}" stroke-width="1.8" fill="none"/>${[[-1, -6, -35], [1, -1, 35], [-1, 4, -35], [1, 8, 35]].map(([sd, y, r]) => `<ellipse cx="${sd * 5}" cy="${y}" rx="5.5" ry="2.6" fill="${leaf}" transform="rotate(${r} ${sd * 5} ${y})"/>`).join('')}</g>`;
  });
  if (s > .82) MAT_GRID.forEach((o, i) => { if (i % 3 === 0) g += `<circle cx="${o.x + 27}" cy="${o.y + 27}" r="3.2" fill="${['#f28c6b', '#f4a6b8', '#2a9d8f'][i % 3 === 0 ? (i / 3) % 3 : 0]}" opacity="${cl((s - .82) / .18).toFixed(2)}"/>`; });
  // 테두리 두 줄(언제나 있음 → 잔잔한 쪽도 '디자인된' 돗자리)
  g += `<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="${line}" stroke-width="7"/><rect x="27" y="27" width="${W - 54}" height="${H - 54}" fill="none" stroke="${line}" stroke-width="2"/>`;
  const fr = mix('#d9cfb6', '#f2c14e', s);
  const fringe = side => Array.from({ length: 19 }, (_, j) => { const y = 8 + j * 15.5, x = side ? W : 0; return `<path d="M${x} ${y.toFixed(0)} l${side ? 13 : -13} ${(j % 2 ? 2 : -2)}" stroke="${fr}" stroke-width="3" stroke-linecap="round"/>`; }).join('');
  return `<svg viewBox="-24 -14 448 328" aria-hidden="true"><defs><pattern id="weave" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0H4M0 0V4" stroke="#6b5a3e" stroke-opacity=".08" stroke-width="1"/></pattern>
    <clipPath id="matc"><rect width="${W}" height="${H}" rx="5"/></clipPath><filter id="mats" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#0b2a12" flood-opacity=".45"/></filter>
    <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".1"/></linearGradient></defs>
    ${fringe(0)}${fringe(1)}<g filter="url(#mats)"><g clip-path="url(#matc)">${g}<rect width="${W}" height="${H}" fill="url(#weave)"/><rect width="${W}" height="${H}" fill="url(#sheen)"/>
    <path d="M${W - 64} ${H} L${W} ${H - 54} L${W} ${H}Z" fill="#000" opacity=".07"/></g></g></svg>`;
}
const ME_SVG = `<svg viewBox="0 0 64 54"><rect x="6" y="28" width="56" height="25" rx="3.5" fill="#000" opacity=".18"/><g stroke="#e9dcbc" stroke-width="1.4" stroke-linecap="round"><path d="M5 28h-3M59 28h3" /><path d="M5 31h-3M59 31h3" /><path d="M5 34h-3M59 34h3" /><path d="M5 37h-3M59 37h3" /><path d="M5 40h-3M59 40h3" /><path d="M5 43h-3M59 43h3" /><path d="M5 46h-3M59 46h3" /><path d="M5 49h-3M59 49h3" /></g><rect x="4" y="25" width="56" height="25" rx="3" fill="#fff7e8"/><g fill="#6af5b0" opacity=".32"><rect x="8" y="25" width="3.2" height="25" /><rect x="15" y="25" width="3.2" height="25" /><rect x="22" y="25" width="3.2" height="25" /><rect x="29" y="25" width="3.2" height="25" /><rect x="36" y="25" width="3.2" height="25" /><rect x="43" y="25" width="3.2" height="25" /><rect x="50" y="25" width="3.2" height="25" /><rect x="57" y="25" width="3.2" height="25" /><rect x="4" y="28" width="56" height="3" /><rect x="4" y="35" width="56" height="3" /><rect x="4" y="42" width="56" height="3" /><rect x="4" y="49" width="56" height="3" /></g><rect x="5.5" y="26.5" width="53" height="22" rx="2" fill="none" stroke="#2a9d8f" stroke-width="1.8"/><rect x="8.5" y="29.5" width="47" height="16" rx="1" fill="none" stroke="#2a9d8f" stroke-width=".7"/><g transform="translate(12 43) scale(1.0)"><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(0)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(60)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(120)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(180)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(240)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(300)"/><circle r="1.1" fill="#f2c14e"/></g><g transform="translate(52 33) scale(0.85)"><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(0)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(60)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(120)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(180)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(240)"/><ellipse cx="0" cy="-1.9" rx=".9" ry="1.7" fill="#fff" transform="rotate(300)"/><circle r="1.1" fill="#f2c14e"/></g><path d="M48 44.5 c1.5 -2 3.5 -2.5 5 -2" stroke="#5f9a5a" stroke-width=".9" fill="none"/><ellipse cx="51" cy="42.6" rx="1.5" ry=".8" fill="#5f9a5a" transform="rotate(-25 51 42.6)"/><rect x="42" y="35" width="4.2" height="5" rx="1" fill="#fff" stroke="#d9cdb2" stroke-width=".5"/><path d="M46.2 36.4 a1.3 1.3 0 0 1 0 2.4" stroke="#d9cdb2" stroke-width=".7" fill="none"/><rect x="13" y="32" width="8" height="5.5" rx=".8" fill="#f28c6b" transform="rotate(-12 17 34.7)"/><path d="M17 32.2v5.4" stroke="#fff" stroke-width=".6" transform="rotate(-12 17 34.7)"/><g transform="translate(31 41)"><ellipse cx="0" cy="2.5" rx="12" ry="3" fill="#000" opacity=".12"/><path d="M-11 -1 q11 6 22 0 v2.5 q-11 5 -22 0z" fill="#3d5a80"/><ellipse cx="-11.5" cy=".6" rx="2.3" ry="1.6" fill="#fff"/><ellipse cx="11.5" cy=".6" rx="2.3" ry="1.6" fill="#fff"/><path d="M-7.5 -2 C-8 -12 -5 -18 0 -18 C5 -18 8 -12 7.5 -2Z" fill="#4fd69c"/><path d="M-3 -17.6 L0 -14.5 L3 -17.6" stroke="#fff" stroke-width="1.1" fill="none" stroke-linejoin="round"/><path d="M-6.5 -13 C-10 -9 -9 -4 -5 -2.5 M6.5 -13 C10 -9 9 -4 5 -2.5" stroke="#4fd69c" stroke-width="3.6" stroke-linecap="round" fill="none"/><circle cx="-4.6" cy="-2.6" r="1.7" fill="#f1c9a5"/><circle cx="4.6" cy="-2.6" r="1.7" fill="#f1c9a5"/><rect x="-1.6" y="-20.5" width="3.2" height="3" fill="#e8b58f"/><circle cx="0" cy="-25" r="6.3" fill="#f5d6bc"/><path d="M-6.9 -24.5 C-7.6 -33 7.6 -33 6.9 -24.5 C6.5 -28.5 2 -30 -1.5 -28.6 C-3.6 -27.8 -5.6 -26.6 -6.9 -24.5Z" fill="#3a2a20"/><path d="M-6.9 -24.5 C-7.6 -20.5 -7 -18.5 -5.6 -17.6 C-6 -20 -6.2 -22 -5.8 -24Z M6.9 -24.5 C7.6 -20.5 7 -18.5 5.6 -17.6 C6 -20 6.2 -22 5.8 -24Z" fill="#3a2a20"/><path d="M-3.4 -24.6 q1 -.9 2 0 M1.4 -24.6 q1 -.9 2 0" stroke="#2a1d15" stroke-width=".8" fill="none" stroke-linecap="round"/><ellipse cx="-4" cy="-22.4" rx="1.3" ry=".7" fill="#f4a6b8" opacity=".75"/><ellipse cx="4" cy="-22.4" rx="1.3" ry=".7" fill="#f4a6b8" opacity=".75"/><path d="M-1.2 -21.6 q1.2 .9 2.4 0" stroke="#b5654a" stroke-width=".7" fill="none" stroke-linecap="round"/></g></svg>`;
const WALKER_SVG = `<svg viewBox="0 0 30 56"><ellipse cx="15" cy="54" rx="10" ry="2.5" fill="#000" opacity=".25"/><path d="M11 36 L9 52 M19 36 L21 52" stroke="#2f3e46" stroke-width="4.5" stroke-linecap="round"/><rect x="7" y="16" width="16" height="23" rx="7" fill="#6af5b0" stroke="#fff" stroke-width="1.5"/><circle cx="15" cy="10" r="6.5" fill="#3b2a20"/><path d="M8.5 9 a6.5 6.5 0 0 1 13 0" fill="#2a1d15"/></svg>`;
const mixHex = (a, b, t) => '#' + [0, 2, 4].map(i => Math.round(parseInt(a.substr(i + 1, 2), 16) * (1 - t) + parseInt(b.substr(i + 1, 2), 16) * t).toString(16).padStart(2, '0')).join('');

export function openMind({ show, cards }) {
  const root = document.createElement('div'); root.className = 'mg';
  const img = name => `<img src="${esc(cards[name]?.src)}" alt="" draggable="false">`;
  const credit = names => names.map(n => cards[n]).filter(c => c && !c.own).map(c => `${c.page ? `<a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.creator)}</a>` : esc(c.creator)} · ${esc(c.license)}`).join(' / ');
  Object.values(cards).filter(c => c.src).forEach(c => { const i = new Image(); i.src = c.src; });   // 미리 받아 둠
  show(root);
  return new Promise(resolve => {
    const head = (k, label) => `<div class="mg-head"><span class="mg-tag">🧠 마음 놀이</span>${k != null ? `<span class="mg-count"><b>${String(Math.min(k + 1, N)).padStart(2, '0')}</b> / ${String(N).padStart(2, '0')}</span>` : ''}
      <button type="button" class="tr-back mg-close" data-x>${label ?? '그만하기'}</button></div>`
      + (k == null ? '' : `<div class="mg-bars">${QUESTIONS.map((_, i) => `<i class="${i < k ? 'done' : i === k ? 'on' : ''}"></i>`).join('')}</div>`);
    const bindX = () => { root.querySelector('[data-x]').onclick = () => resolve(null); };

    function intro() {
      root.innerHTML = head(null, '이전') + `
        <h2 class="tr-q">서울숲에서<br>잠깐 놀아 볼까요?</h2>
        <p class="mg-sub">돗자리 무늬 만들기, 자리 잡기 같은 <b>짧은 놀이 4개</b>예요. 정답은 없어요, 마음 가는 대로 하면 돼요. 놀이가 끝나면 지금 마음에 맞는 서울숲 길을 짜 드려요.</p>
        <button type="button" class="tr-cta tr-glow-on mg-go" data-go>시작하기 <span class="tr-cta-arrow">→</span></button>
        <p class="mg-fine">심리학 연구에서 많은 사람에게 보인 경향을 쓴 놀이예요. 한 사람을 진단하는 검사가 아니에요.</p>`;
      bindX(); root.querySelector('[data-go]').onclick = () => ask(0, []);
    }

    // 놀이 한 판: 활동마다 val(−1~1, +면 보기 a 쪽)을 만들고 '다음'으로
    function ask(i, answers) {
      const q = QUESTIONS[i], t0 = performance.now();
      root.innerHTML = head(i) + `
        <h2 class="tr-q mg-qt">${esc(q.title)}</h2>
        <p class="mg-hint">${esc(q.hint)}</p>
        <div class="mg-act" data-act></div>
        <button type="button" class="tr-cta mg-go" data-ok disabled>${i + 1 < N ? '다음' : '다 했어요'} <span class="tr-cta-arrow">→</span></button>`;
      bindX();
      const box = root.querySelector('[data-act]'), ok = root.querySelector('[data-ok]');
      let val = 0;
      let buzzed = false;
      const set = v => { val = clamp(v); ok.disabled = false; if (!buzzed) { buzzed = true; navigator.vibrate?.(8); } };
      ok.onclick = () => { const rt = (performance.now() - t0) / 1000, a = [...answers, { q, val, rt, pick: val >= 0 ? 'a' : 'b' }]; i + 1 < N ? ask(i + 1, a) : analyze(a); };
      const slider = (ends, start, on) => {
        const w = document.createElement('div'); w.className = 'mg-slider';
        w.innerHTML = `<span>${esc(ends[0])}</span><input type="range" min="0" max="100" value="${Math.round(start * 100)}" aria-label="${esc(q.title)}"><span>${esc(ends[1])}</span>`;
        const r = w.querySelector('input'); r.oninput = () => on(r.value / 100, true); on(start, false); return w;
      };
      // 끌기 도우미: 그림(stage)을 누르거나 끌면 표시(el)가 따라오고 on(x, y: 그림 좌표)
      const dragIn = (stage, el, W, H, on, fit = (x, y) => [x, y], start = null) => {
        const at = e => { const r = stage.getBoundingClientRect(); return fit(clamp((e.clientX - r.left) / r.width, 0, 1) * W, clamp((e.clientY - r.top) / r.height, 0, 1) * H); };
        if (start) { el.style.left = `${start[0] / W * 100}%`; el.style.top = `${start[1] / H * 100}%`; el.hidden = false; }
        let drag = false;
        const move = e => { const [x, y] = at(e); el.style.left = `${x / W * 100}%`; el.style.top = `${y / H * 100}%`; el.hidden = false; on(x, y); };
        stage.onpointerdown = e => { e.preventDefault(); drag = true; stage.setPointerCapture(e.pointerId); el.classList.add('lift'); move(e); };
        stage.onpointermove = e => { if (drag) move(e); };
        stage.onpointerup = stage.onpointercancel = () => { drag = false; el.classList.remove('lift'); };
      };

      if (q.act === 'mix') {   // 두 무늬를 섞은 돗자리
        box.className = 'mg-act mg-mat2'; box.innerHTML = `<div class="ph"></div>`;
        const ph = box.querySelector('.ph');
        box.append(slider(q.ends, rnd(), (s, user) => { ph.innerHTML = matSVG(s); if (user) set(1 - 2 * s); }));
      } else if (q.act === 'window') {   // 미닫이창: 간유리 두 짝 사이로 열린 틈(창밖 왼쪽 = a 숲, 오른쪽 = b 북적이는 도심)
        box.className = 'mg-act mg-win'; box.innerHTML = `${img('win_view')}<i class="pane l"></i><i class="pane r"></i><small class="mg-tip">창을 눌러 열어 보세요</small>`;
        box.insertAdjacentHTML('afterend', `<div class="mg-sill"></div><p class="mg-credit">사진 ${credit(['win_forest', 'win_meadow'])} (두 장을 이어 붙임)</p>`);
        const L = box.querySelector('.pane.l'), Rr = box.querySelector('.pane.r'), tip = box.querySelector('.mg-tip'), OPEN = .42, LO = OPEN / 2 + .02, HI = 1 - OPEN / 2 - .02;
        let c = .5, w = 0, drag = false, x0 = 0, c0 = 0;
        const draw = () => { L.style.width = `${(c - w / 2) * 100}%`; Rr.style.left = `${(c + w / 2) * 100}%`; };
        draw();
        const fx = e => { const r = box.getBoundingClientRect(); return (e.clientX - r.left) / r.width; };
        box.onpointerdown = e => {
          e.preventDefault(); box.setPointerCapture(e.pointerId); drag = true; x0 = fx(e);
          if (!w) { tip.hidden = true; c = clamp(x0, LO, HI); draw(); requestAnimationFrame(() => { w = OPEN; draw(); }); set((.5 - c) / (.5 - LO)); }
          c0 = c; box.classList.add('drag');
        };
        box.onpointermove = e => { if (!drag || !w) return; c = clamp(c0 + fx(e) - x0, LO, HI); draw(); set((.5 - c) / (.5 - LO)); };
        box.onpointerup = box.onpointercancel = () => { drag = false; box.classList.remove('drag'); };
      } else if (q.act === 'seat') {   // 잔디밭에 '나' 놓기 — 가장 가까운 돗자리 가장자리까지 거리(m)
        box.className = 'mg-act mg-lawn2'; box.innerHTML = `${img('ill_lawn')}<i class="mg-me" hidden>${ME_SVG}<b>나</b></i><small class="mg-tip">잔디밭을 눌러 ‘나’를 놓고, 끌어서 옮겨요</small>`;
        const me = box.querySelector('.mg-me'), tip = box.querySelector('.mg-tip');
        dragIn(box, me, LAWN.w, LAWN.h, (x, y) => {
          tip.hidden = true;
          const d = Math.min(...LAWN.mats.map(([mx, my]) => Math.hypot(Math.max(0, Math.abs(x - mx) - LAWN.mw / 2), Math.max(0, Math.abs(y - my) - LAWN.mh / 2)))) * LAWN.m;
          set((3 - d) / 2.5);   // 거리 3m 보통, 0.5m 이하 +1, 5.5m 이상 −1 (Hall 1966 개인 거리 1.2~3.6m를 참고한 팀 가정)
        });
      } else if (q.act === 'tint') {   // 깃발 색 — 청록 ↔ 노랑·주황
        box.className = 'mg-act mg-flag';
        const P1 = 'M48 30 C112 10 156 50 262 30 L262 124 C156 144 112 104 48 124Z', P2 = 'M48 30 C116 46 176 14 262 40 L262 134 C176 108 116 140 48 124Z', P3 = 'M48 30 C104 20 150 34 262 22 L262 116 C150 128 104 114 48 124Z';
        const anim = `<animate attributeName="d" values="${P1};${P2};${P3};${P1}" dur="3.2s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1;.45 0 .55 1"/>`;
        box.innerHTML = `<svg viewBox="0 0 300 230"><defs><linearGradient id="fold" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".18"/><stop offset=".22" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#000" stop-opacity=".14"/><stop offset=".7" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient>
          <radialGradient id="flagbg" cx=".5" cy=".45" r=".6"><stop offset="0" stop-color="#fff" stop-opacity=".09"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
          <rect width="300" height="230" fill="url(#flagbg)"/><ellipse cx="46" cy="214" rx="46" ry="9" fill="#5e8c4a"/><ellipse cx="46" cy="214" rx="20" ry="4" fill="#000" opacity=".25"/>
          <rect x="41" y="18" width="7" height="198" rx="3.5" fill="#8a6a4a"/><circle cx="44.5" cy="16" r="6" fill="#d9b44a"/>
          <path data-f d="${P1}">${anim}</path><path d="${P1}" fill="url(#fold)">${anim}</path></svg>`;
        const f = box.querySelector('[data-f]');
        box.append(slider(q.ends, rnd(), (s, user) => { f.setAttribute('fill', s < .5 ? mixHex('#2e6a68', '#efe6c8', s * 2) : mixHex('#efe6c8', '#ff8a05', (s - .5) * 2)); if (user) set(1 - 2 * s); }));
      } else if (q.act === 'place') {   // 그늘 ↔ 언덕 위 — 놓은 가로 위치
        box.className = 'mg-act mg-rest'; box.innerHTML = `${img('ill_rest')}<i class="mg-walker" hidden>${WALKER_SVG}<b>나</b></i><small class="mg-tip">‘나’를 끌어서 쉴 곳에 데려다 놓아요</small>`;
        const w = box.querySelector('.mg-walker'), tip = box.querySelector('.mg-tip'), mid = (REST.shade + REST.view) / 2, half = (REST.view - REST.shade) / 2;
        dragIn(box, w, REST.w, REST.h, x => { tip.hidden = true; set((mid - x) / half); }, (x, y) => [clamp(x, 12, REST.w - 12), clamp(y, REST.ground(x), REST.h - 6)], [mid, 340]);   // 땅 위에만(하늘 X), 처음엔 길 가운데
      }
    }

    function analyze(answers) {
      root.innerHTML = head(N) + `<div class="mg-anal"><i></i><b>지금 마음을 읽는 중…</b><small>놀이 4판에서 만든 무늬·창·자리를 함께 봐요</small></div>`;
      bindX();
      setTimeout(() => result(answers, scoreMind(answers)), 1000);
    }

    function result(answers, base) {
      const fix = { energy: null, people: null, light: null };   // null = 놀이 결과 그대로 / 숫자(−1~1) = 점을 끌어 고친 값
      const cur = () => { const m = { ...base, fixed: {} };
        for (const k of Object.keys(fix)) if (fix[k] != null) { m[k] = fix[k]; m.fixed[k] = true; }
        return m; };
      const lean = a => { const p = Math.round(Math.abs(a.val) * 100); return p < 20 ? '가운데쯤' : `${a.q[a.pick].label} 쪽 ${p}%`; };
      const draw = () => {
        const m = cur(), t = mindType(m);
        root.innerHTML = head(null, '처음부터') + `
          <p class="mg-kicker">지금 내 마음은</p>
          <h2 class="tr-q mg-name">${esc(t.name)} <span class="mg-emo">${t.emoji}</span></h2>
          <p class="mg-drag-tip">내 마음과 다르면 <b>점을 끌어서</b> 맞는 자리로 옮겨 주세요. 길도 같이 바뀌어요.</p>
          ${Object.entries(AXIS_INFO).map(([k, a]) => {
            const v = m[k], pos = 50 + v * 46;
            return `<div class="mg-ax"><div class="mg-ax-h"><span class="mg-chip ${AX_CLASS[k]}">${a.label}</span><b>${esc(Math.abs(v) < .2 ? a.mid : v < 0 ? a.neg : a.pos)}</b>
              ${m.fixed[k] ? `<button type="button" class="mg-undo" data-undo="${k}">↺ 놀이 결과로</button>` : `<small>${base.mixed[k] ? '두 놀이 결과가 엇갈려 상관없음' : ''}</small>`}</div>
              <div class="mg-track" data-k="${k}" role="slider" aria-label="${esc(a.label)}" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="${Math.round(v * 100)}"><i class="${m.fixed[k] ? 'fixed' : ''}" style="left:${pos}%"></i></div>
              <div class="mg-ends"><span>${esc(a.neg)}</span><span>${esc(a.pos)}</span></div></div>`;
          }).join('')}
          <div class="mg-box"><b>이 마음으로 이렇게 길을 짜요</b><ul>${mindPlan(m).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
          <details class="mg-box mg-src"><summary>놀이마다 무엇을 봤는지·근거 보기</summary><ul>
            ${answers.map(a => `<li><span class="mg-chip ${AX_CLASS[a.q.axis]}">${AXIS_INFO[a.q.axis].label}</span> <em>${esc(a.q.title)}</em> → ${esc(lean(a))} <span class="mg-ev ${EV_CLASS[a.q.evid]}">${EVID_LABEL[a.q.evid]}</span>
              <small>${esc(Math.abs(a.val) < .2 ? '어느 쪽으로도 치우치지 않았어요' : a.q[a.pick].mean)}</small><small>${esc(a.q.src)}</small></li>`).join('')}
            <li><small>같은 마음을 다른 놀이로 두 번 봐요. 둘이 엇갈리면 ‘상관없음’으로 봐요. 거리 3m 같은 기준값은 팀이 정한 값이라 현장 자료로 다시 맞출 예정이에요.</small></li></ul></details>
          <button type="button" class="tr-cta tr-glow-on mg-go" data-done>이 마음으로 코스 찾기 <span class="tr-cta-arrow">→</span></button>
          <p class="mg-fine">많은 사람의 경향이에요. 한 사람을 진단하는 검사가 아니에요.</p>`;
        root.querySelector('[data-x]').onclick = () => intro();
        root.querySelectorAll('[data-undo]').forEach(b => b.onclick = () => { fix[b.dataset.undo] = null; draw(); });
        root.querySelectorAll('.mg-track').forEach(tr => {   // 점 끌기(막대 아무 데나 눌러도 그 자리로)
          const k = tr.dataset.k, dot = tr.querySelector('i'), lab = tr.parentElement.querySelector('.mg-ax-h b'), a = AXIS_INFO[k];
          const val = e => { const r = tr.getBoundingClientRect(); let v = (((e.clientX - r.left) / r.width) * 100 - 50) / 46; v = Math.max(-1, Math.min(1, v)); return Math.abs(v) < .08 ? 0 : Math.round(v * 100) / 100; };
          const show = v => { dot.style.left = `${50 + v * 46}%`; lab.textContent = Math.abs(v) < .2 ? a.mid : v < 0 ? a.neg : a.pos; };
          let on = false;
          tr.onpointerdown = e => { on = true; tr.setPointerCapture(e.pointerId); dot.classList.add('drag'); show(val(e)); e.preventDefault(); };
          tr.onpointermove = e => { if (on) show(val(e)); };
          tr.onpointerup = e => { if (!on) return; on = false; fix[k] = val(e); if (navigator.vibrate) navigator.vibrate(8); draw(); };
          tr.onpointercancel = () => { on = false; draw(); };
        });
        root.querySelector('[data-done]').onclick = () => resolve({ mind: { ...cur(), type: mindType(cur()) }, raw: answers.map(a => ({ id: a.q.id, val: Math.round(a.val * 100) / 100, rt: Math.round(a.rt * 10) / 10 })) });
      };
      draw();
    }
    intro();
  });
}
