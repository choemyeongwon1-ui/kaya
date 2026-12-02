// 마음 놀이 화면 — 대시보드 오른쪽 패널 안에서 진행(유리 카드·민트). 스타일은 tour-maeum.css의 .mg-*
// 시작 → 그림 놀이 6판(고르지 않고 손동작 하나: 섞기·톡톡·창 나누기·자리 잡기·물들이기·데려다 놓기) → 결과(축 3개·고치기) → 코스로
// 무엇을 재는지는 놀이 중에 드러내지 않고, 결과에서 보여 줌(답이 정해진 질문이 되지 않게)
// 계산은 mind-core.js. openMind({show, cards}) → Promise<{mind, raw} | null>
//   show(el): 패널에 el을 올리는 함수(tour-maeum.js의 mount) / cards: data/mind_cards.json의 cards(그림·출처)
import { QUESTIONS, AXIS_INFO, EVID_LABEL, scoreMind, mindType, mindPlan } from './mind-core.js?v=8';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const clamp = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));
const AX_CLASS = { energy: 'e', people: 'p', light: 'l' };
const EV_CLASS = { strong: 's', mid: 'm', weak: 'w' };
const N = QUESTIONS.length;
const rnd = () => .35 + Math.random() * .3;   // 슬라이더 시작 위치(처음 값에 끌리지 않게)

// 그림 좌표(SVG viewBox 기준) — make_ill.py와 맞춤
const ROCK = { w: 600, h: 400, face: [[262, 172, 48], [358, 168, 48], [285, 268, 34], [310, 274, 34], [338, 266, 34]] };   // 눈 2 · 입 선 위 3점(x, y, 반경)
const LAWN = { w: 400, h: 500, m: 24 / 400, mats: [[70, 70], [190, 60], [300, 90], [60, 190], [170, 170], [280, 210], [90, 310], [200, 290], [60, 420], [170, 410]], mw: 66, mh: 47 };
const REST = { w: 600, h: 400, shade: 140, view: 515 };
// 돗자리 무늬 생성기: s(0~1)가 커질수록 줄 수·체크·작은 무늬·색이 늘어남(투명도로 섞지 않고 무늬 자체가 바뀜)
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const VIVID = ['#e63946', '#2a9d8f', '#f4a261', '#3a86ff', '#e9c46a', '#9b5de5', '#ef476f'];
const MOTIFS = (() => { const r = rng(11), out = []; for (let i = 0; i < 70; i++) out.push({ x: 20 + r() * 360, y: 20 + r() * 260, k: Math.floor(r() * 5), c: Math.floor(r() * VIVID.length), th: r(), rot: r() * 360, sz: .7 + r() * .6 }); return out; })();
function matSVG(s) {
  const W = 400, H = 300, mix = (a, b, t) => mixHex(a, b, Math.max(0, Math.min(1, t)));
  const base = mix('#eee8d8', '#fffaf1', s), n = 2 + Math.round(s * 7), band = H / n, sw = band * (.5 - .22 * s);
  let g = `<rect width="${W}" height="${H}" fill="${base}"/>`;
  for (let k = 0; k < n; k++) g += `<rect y="${(k * band + (band - sw) / 2).toFixed(1)}" width="${W}" height="${sw.toFixed(1)}" fill="${mix(k % 2 ? '#c8d3bf' : '#b4c4ac', VIVID[k % VIVID.length], (s - .15) * 1.25)}"/>`;
  const gv = Math.max(0, Math.min(1, (s - .25) / .45));
  if (gv > 0) { const m = 2 + Math.round(s * 9), bw = W / m, vw = bw * (.45 - .2 * s); for (let k = 0; k < m; k++) g += `<rect x="${(k * bw + (bw - vw) / 2).toFixed(1)}" width="${vw.toFixed(1)}" height="${H}" fill="${VIVID[(k + 2) % VIVID.length]}" opacity="${(gv * .45).toFixed(2)}"/>`; }
  const show = (s - .4) / .6;
  for (const o of MOTIFS) {
    if (o.th >= show) continue;
    const c = VIVID[o.c], z = o.sz * (7 + s * 7), t = `translate(${o.x.toFixed(0)} ${o.y.toFixed(0)}) rotate(${o.rot.toFixed(0)})`;
    if (o.k === 0) g += `<g transform="${t}">${[0, 72, 144, 216, 288].map(a => `<circle cx="${(Math.cos(a * Math.PI / 180) * z * .6).toFixed(1)}" cy="${(Math.sin(a * Math.PI / 180) * z * .6).toFixed(1)}" r="${(z * .45).toFixed(1)}" fill="${c}"/>`).join('')}<circle r="${(z * .35).toFixed(1)}" fill="#fff3c4"/></g>`;
    else if (o.k === 1) g += `<circle cx="${o.x.toFixed(0)}" cy="${o.y.toFixed(0)}" r="${(z * .55).toFixed(1)}" fill="${c}"/>`;
    else if (o.k === 2) g += `<polygon transform="${t}" points="${Array.from({ length: 10 }, (_, j) => { const a = j * Math.PI / 5, rr = j % 2 ? z * .45 : z; return `${(Math.cos(a) * rr).toFixed(1)},${(Math.sin(a) * rr).toFixed(1)}`; }).join(' ')}" fill="${c}"/>`;
    else if (o.k === 3) g += `<polygon transform="${t}" points="0,${-z} ${z * .9},${z * .6} ${-z * .9},${z * .6}" fill="${c}"/>`;
    else g += `<path transform="${t}" d="M${-z * 1.4} 0 q${z * .7} ${-z} ${z * 1.4} 0 t${z * 1.4} 0" stroke="${c}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  }
  const fr = mix('#d9cfb6', VIVID[0], s * .6);
  const fringe = side => Array.from({ length: 19 }, (_, j) => { const y = 8 + j * 15.5, x = side ? W : 0; return `<path d="M${x} ${y.toFixed(0)} l${side ? 13 : -13} ${(j % 2 ? 2 : -2)}" stroke="${fr}" stroke-width="3" stroke-linecap="round"/>`; }).join('');
  return `<svg viewBox="-24 -14 448 328" aria-hidden="true"><defs><pattern id="weave" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M0 0H5M0 0V5" stroke="#000" stroke-opacity=".07" stroke-width="1"/></pattern>
    <clipPath id="matc"><rect width="${W}" height="${H}" rx="6"/></clipPath><filter id="mats" x="-10%" y="-10%" width="120%" height="130%"><feDropShadow dx="0" dy="8" stdDeviation="8" flood-color="#0b2a12" flood-opacity=".45"/></filter></defs>
    ${fringe(0)}${fringe(1)}<g filter="url(#mats)"><g clip-path="url(#matc)">${g}<rect width="${W}" height="${H}" fill="url(#weave)"/>
    <path d="M${W - 70} ${H} L${W} ${H - 60} L${W} ${H}Z" fill="#000" opacity=".08"/><rect width="${W}" height="${H}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="10" rx="6"/></g></g></svg>`;
}
const ME_SVG = `<svg viewBox="0 0 48 40"><rect x="3" y="12" width="42" height="26" rx="4" fill="#6af5b0" stroke="#fff" stroke-width="2.5"/><path d="M3 20h42M3 30h42" stroke="#2fbf7f" stroke-width="3"/><ellipse cx="24" cy="25" rx="9" ry="6" fill="#457b9d"/><circle cx="24" cy="23" r="5" fill="#3b2a20"/></svg>`;
const WALKER_SVG = `<svg viewBox="0 0 30 56"><ellipse cx="15" cy="54" rx="10" ry="2.5" fill="#000" opacity=".25"/><path d="M11 36 L9 52 M19 36 L21 52" stroke="#2f3e46" stroke-width="4.5" stroke-linecap="round"/><rect x="7" y="16" width="16" height="23" rx="7" fill="#6af5b0" stroke="#fff" stroke-width="1.5"/><circle cx="15" cy="10" r="6.5" fill="#3b2a20"/><path d="M8.5 9 a6.5 6.5 0 0 1 13 0" fill="#2a1d15"/></svg>`;
const mixHex = (a, b, t) => '#' + [0, 2, 4].map(i => Math.round(parseInt(a.substr(i + 1, 2), 16) * (1 - t) + parseInt(b.substr(i + 1, 2), 16) * t).toString(16).padStart(2, '0')).join('');

export function openMind({ show, cards }) {
  const root = document.createElement('div'); root.className = 'mg';
  const img = name => `<img src="${esc(cards[name]?.src)}" alt="" draggable="false">`;
  Object.values(cards).forEach(c => { const i = new Image(); i.src = c.src; });   // 미리 받아 둠
  show(root);
  return new Promise(resolve => {
    const head = (k, label) => `<div class="mg-head"><span class="mg-tag">🧠 마음 놀이</span>${k != null ? `<span class="mg-count"><b>${String(Math.min(k + 1, N)).padStart(2, '0')}</b> / ${String(N).padStart(2, '0')}</span>` : ''}
      <button type="button" class="tr-back mg-close" data-x>${label ?? '그만하기'}</button></div>`
      + (k == null ? '' : `<div class="mg-bars">${QUESTIONS.map((_, i) => `<i class="${i < k ? 'done' : i === k ? 'on' : ''}"></i>`).join('')}</div>`);
    const bindX = () => { root.querySelector('[data-x]').onclick = () => resolve(null); };

    function intro() {
      root.innerHTML = head(null, '이전') + `
        <h2 class="tr-q">서울숲에서<br>잠깐 놀아 볼까요?</h2>
        <p class="mg-sub">돗자리 무늬 만들기, 자리 잡기 같은 <b>짧은 놀이 6개</b>예요. 정답은 없어요, 마음 가는 대로 하면 돼요. 놀이가 끝나면 지금 마음에 맞는 서울숲 길을 짜 드려요.</p>
        <div class="mg-strip">${['ill_leaves', 'ill_lawn', 'ill_festival'].map(n => `<div>${img(n)}</div>`).join('')}</div>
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
      const dragIn = (stage, el, W, H, on) => {
        const at = e => { const r = stage.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width, 0, 1) * W, clamp((e.clientY - r.top) / r.height, 0, 1) * H]; };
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
      } else if (q.act === 'tap') {   // 돌에서 눈길 가는 곳 3군데 — 눈·입 자리를 누르면 얼굴을 본 것
        box.className = 'mg-act mg-rock'; box.innerHTML = `${img(q.one)}<small data-left>3번 남았어요</small>`;
        const left = box.querySelector('[data-left]'), taps = [];
        box.onpointerdown = e => {
          if (taps.length >= 3) return;
          const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * ROCK.w, y = (e.clientY - r.top) / r.height * ROCK.h;
          taps.push(ROCK.face.some(([fx, fy, fr]) => Math.hypot(fx - x, fy - y) <= fr));
          navigator.vibrate?.(10); const dot = document.createElement('i'); dot.className = 'mg-tapdot'; dot.style.left = `${x / ROCK.w * 100}%`; dot.style.top = `${y / ROCK.h * 100}%`; box.append(dot);
          left.textContent = taps.length < 3 ? `${3 - taps.length}번 남았어요` : '좋아요!';
          if (taps.length === 3) { const hits = taps.filter(Boolean).length; set(hits >= 2 ? 1 : hits === 1 ? .3 : -.8); }
        };
      } else if (q.act === 'split') {   // 한 창에 두 풍경 — 선을 끌어 나눔(왼쪽 = a)
        box.className = 'mg-act mg-split'; box.innerHTML = `${img(q.a.pic)}<span class="r">${img(q.b.pic)}</span><i class="glass"></i><i class="bar"><b>⇆</b></i>`;
        box.insertAdjacentHTML('afterend', '<div class="mg-sill"></div>');
        const r = box.querySelector('.r'), bar = box.querySelector('.bar');
        const put = (p, user) => { r.style.clipPath = `inset(0 0 0 ${(p * 100).toFixed(1)}%)`; bar.style.left = `${p * 100}%`; if (user) set(2 * p - 1); };
        put(.5, false);
        let drag = false; const at = e => { const b = box.getBoundingClientRect(); return clamp((e.clientX - b.left) / b.width, .04, .96); };
        box.onpointerdown = e => { e.preventDefault(); drag = true; box.setPointerCapture(e.pointerId); put(at(e), true); };
        box.onpointermove = e => { if (drag) put(at(e), true); };
        box.onpointerup = box.onpointercancel = () => { drag = false; };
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
        box.className = 'mg-act mg-rest'; box.innerHTML = `${img('ill_rest')}<i class="mg-walker" hidden>${WALKER_SVG}</i><small class="mg-tip">그림을 눌러 사람을 놓고, 끌어서 옮겨요</small>`;
        const w = box.querySelector('.mg-walker'), tip = box.querySelector('.mg-tip'), mid = (REST.shade + REST.view) / 2, half = (REST.view - REST.shade) / 2;
        dragIn(box, w, REST.w, REST.h, x => { tip.hidden = true; set((mid - x) / half); });
      }
    }

    function analyze(answers) {
      root.innerHTML = head(N) + `<div class="mg-anal"><i></i><b>지금 마음을 읽는 중…</b><small>놀이 6판에서 만든 무늬·자리·색을 함께 봐요</small></div>`;
      bindX();
      setTimeout(() => result(answers, scoreMind(answers)), 1000);
    }

    function result(answers, base) {
      const fix = { energy: null, people: null, light: null };   // null 맞아요 그대로 / 'off' 조금 달라요
      const cur = () => { const m = { ...base, fixed: {} };
        for (const k of Object.keys(fix)) if (fix[k] === 'off') { m[k] = base[k] ? -base[k] * .5 : 0; m.fixed[k] = true; }
        return m; };
      const lean = a => { const p = Math.round(Math.abs(a.val) * 100); return p < 20 ? '가운데쯤' : `${a.q[a.pick].label} 쪽 ${p}%`; };
      const draw = () => {
        const m = cur(), t = mindType(m);
        root.innerHTML = head(null, '처음부터') + `
          <p class="mg-kicker">지금 내 마음은</p>
          <h2 class="tr-q mg-name">${esc(t.name)} <span class="mg-emo">${t.emoji}</span></h2>
          ${Object.entries(AXIS_INFO).map(([k, a]) => {
            const v = m[k], pos = 50 + v * 46;
            return `<div class="mg-ax"><div class="mg-ax-h"><span class="mg-chip ${AX_CLASS[k]}">${a.label}</span><b>${esc(Math.abs(v) < .2 ? a.mid : v < 0 ? a.neg : a.pos)}</b>
              <small>${base.mixed[k] ? '두 놀이 결과가 엇갈려 상관없음' : m.fixed[k] ? '고친 값' : ''}</small></div>
              <div class="mg-track"><i style="left:${pos}%"></i></div>
              <div class="mg-ends"><span>${esc(a.neg)}</span><span>${esc(a.pos)}</span></div>
              <div class="mg-fix"><button type="button" data-fix="${k}" data-v="ok" class="${fix[k] ? '' : 'on'}">맞아요</button><button type="button" data-fix="${k}" data-v="off" class="${fix[k] ? 'on' : ''}">조금 달라요</button></div></div>`;
          }).join('')}
          <div class="mg-box"><b>이 마음으로 이렇게 길을 짜요</b><ul>${mindPlan(m).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
          <details class="mg-box mg-src"><summary>놀이마다 무엇을 봤는지·근거 보기</summary><ul>
            ${answers.map(a => `<li><span class="mg-chip ${AX_CLASS[a.q.axis]}">${AXIS_INFO[a.q.axis].label}</span> <em>${esc(a.q.title)}</em> → ${esc(lean(a))} <span class="mg-ev ${EV_CLASS[a.q.evid]}">${EVID_LABEL[a.q.evid]}</span>
              <small>${esc(Math.abs(a.val) < .2 ? '어느 쪽으로도 치우치지 않았어요' : a.q[a.pick].mean)}</small><small>${esc(a.q.src)}</small></li>`).join('')}
            <li><small>같은 마음을 다른 놀이로 두 번 봐요. 둘이 엇갈리면 ‘상관없음’으로 봐요. 거리 3m 같은 기준값은 팀이 정한 값이라 현장 자료로 다시 맞출 예정이에요.</small></li></ul></details>
          <button type="button" class="tr-cta tr-glow-on mg-go" data-done>이 마음으로 코스 찾기 <span class="tr-cta-arrow">→</span></button>
          <p class="mg-fine">많은 사람의 경향이에요. 한 사람을 진단하는 검사가 아니에요.</p>`;
        root.querySelector('[data-x]').onclick = () => intro();
        root.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { fix[b.dataset.fix] = b.dataset.v === 'off' ? 'off' : null; draw(); });
        root.querySelector('[data-done]').onclick = () => resolve({ mind: { ...cur(), type: mindType(cur()) }, raw: answers.map(a => ({ id: a.q.id, val: Math.round(a.val * 100) / 100, rt: Math.round(a.rt * 10) / 10 })) });
      };
      draw();
    }
    intro();
  });
}
