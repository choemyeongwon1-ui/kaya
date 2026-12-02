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
      const set = v => { val = clamp(v); ok.disabled = false; };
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
        box.className = 'mg-act mg-mat2'; box.innerHTML = `<div class="ph">${img(q.a.pic)}<span class="top">${img(q.b.pic)}</span></div>`;
        const top = box.querySelector('.top');
        box.append(slider(q.ends, rnd(), (s, user) => { top.style.opacity = s.toFixed(2); if (user) set(1 - 2 * s); }));
      } else if (q.act === 'tap') {   // 돌에서 눈길 가는 곳 3군데 — 눈·입 자리를 누르면 얼굴을 본 것
        box.className = 'mg-act mg-rock'; box.innerHTML = `${img(q.one)}<small data-left>3번 남았어요</small>`;
        const left = box.querySelector('[data-left]'), taps = [];
        box.onpointerdown = e => {
          if (taps.length >= 3) return;
          const r = box.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * ROCK.w, y = (e.clientY - r.top) / r.height * ROCK.h;
          taps.push(ROCK.face.some(([fx, fy, fr]) => Math.hypot(fx - x, fy - y) <= fr));
          const dot = document.createElement('i'); dot.className = 'mg-tapdot'; dot.style.left = `${x / ROCK.w * 100}%`; dot.style.top = `${y / ROCK.h * 100}%`; box.append(dot);
          left.textContent = taps.length < 3 ? `${3 - taps.length}번 남았어요` : '좋아요!';
          if (taps.length === 3) { const hits = taps.filter(Boolean).length; set(hits >= 2 ? 1 : hits === 1 ? .3 : -.8); }
        };
      } else if (q.act === 'split') {   // 한 창에 두 풍경 — 선을 끌어 나눔(왼쪽 = a)
        box.className = 'mg-act mg-split'; box.innerHTML = `${img(q.a.pic)}<span class="r">${img(q.b.pic)}</span><i class="bar"><b>⇆</b></i>`;
        const r = box.querySelector('.r'), bar = box.querySelector('.bar');
        const put = (p, user) => { r.style.clipPath = `inset(0 0 0 ${(p * 100).toFixed(1)}%)`; bar.style.left = `${p * 100}%`; if (user) set(2 * p - 1); };
        put(.5, false);
        let drag = false; const at = e => { const b = box.getBoundingClientRect(); return clamp((e.clientX - b.left) / b.width, .04, .96); };
        box.onpointerdown = e => { e.preventDefault(); drag = true; box.setPointerCapture(e.pointerId); put(at(e), true); };
        box.onpointermove = e => { if (drag) put(at(e), true); };
        box.onpointerup = box.onpointercancel = () => { drag = false; };
      } else if (q.act === 'seat') {   // 잔디밭에 '나' 놓기 — 가장 가까운 돗자리 가장자리까지 거리(m)
        box.className = 'mg-act mg-lawn2'; box.innerHTML = `${img('ill_lawn')}<i class="mg-me" hidden>나</i><small class="mg-tip">잔디밭을 눌러 ‘나’를 놓고, 끌어서 옮겨요</small>`;
        const me = box.querySelector('.mg-me'), tip = box.querySelector('.mg-tip');
        dragIn(box, me, LAWN.w, LAWN.h, (x, y) => {
          tip.hidden = true;
          const d = Math.min(...LAWN.mats.map(([mx, my]) => Math.hypot(Math.max(0, Math.abs(x - mx) - LAWN.mw / 2), Math.max(0, Math.abs(y - my) - LAWN.mh / 2)))) * LAWN.m;
          set((3 - d) / 2.5);   // 거리 3m 보통, 0.5m 이하 +1, 5.5m 이상 −1 (Hall 1966 개인 거리 1.2~3.6m를 참고한 팀 가정)
        });
      } else if (q.act === 'tint') {   // 깃발 색 — 청록 ↔ 노랑·주황
        box.className = 'mg-act mg-flag';
        box.innerHTML = `<svg viewBox="0 0 300 200"><rect x="38" y="20" width="6" height="175" rx="3" fill="#8a6a4a"/><path data-f d="M44 26 C110 6 150 46 260 26 L260 120 C150 140 110 100 44 120Z"/><path d="M44 26 C110 6 150 46 260 26" stroke="#fff" stroke-opacity=".35" stroke-width="3" fill="none"/></svg>`;
        const f = box.querySelector('[data-f]');
        box.append(slider(q.ends, rnd(), (s, user) => { f.setAttribute('fill', s < .5 ? mixHex('#2e6a68', '#efe6c8', s * 2) : mixHex('#efe6c8', '#ff8a05', (s - .5) * 2)); if (user) set(1 - 2 * s); }));
      } else if (q.act === 'place') {   // 그늘 ↔ 언덕 위 — 놓은 가로 위치
        box.className = 'mg-act mg-rest'; box.innerHTML = `${img('ill_rest')}<i class="mg-walker" hidden>🚶</i><small class="mg-tip">그림을 눌러 사람을 놓고, 끌어서 옮겨요</small>`;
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
