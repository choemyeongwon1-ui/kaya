// 40초 마음 게임 화면 — 대시보드 오른쪽 패널 안에서 진행(유리 카드·민트). 스타일은 tour-maeum.css의 .mg-*
// 시작 → ① 정육면체 붙잡기 → ③ 내 자리 놓기 → ④ 당기기·밀어내기 → ⑥ 편한 밝기 맞추기 → 결과(축 3개·고치기) → 코스로
// 계산은 mind-core.js. openMind({show, cards}) → Promise<{mind, raw} | null>
//   show(el): 패널에 el을 올리는 함수(tour-maeum.js의 mount) / cards: data/mind_cards.json의 cards(사진·출처)
import { TASKS, AXIS_INFO, EVID_LABEL, CUBE, SEAT, scoreMind, mindType, mindPlan } from './mind-core.js?v=4';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const AX_CLASS = { energy: 'e', people: 'p', light: 'l' };
const EV_CLASS = { strong: 's', mid: 'm', weak: 'w' };
const N = 4;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// 선만 같은 굵기로 그린 정육면체(앞면·뒷면 단서 없음 → 저절로 앞뒤가 바뀌어 보임)
const CUBE_SVG = `<svg viewBox="0 0 230 190" aria-label="정육면체"><g fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round">
  <rect x="30" y="70" width="110" height="110"/><rect x="90" y="10" width="110" height="110"/>
  <path d="M30 70 90 10M140 70 200 10M30 180 90 120M140 180 200 120"/></g></svg>`;

// 내 자리 놓기: 잔디밭 위 무리(가로·세로 0~1 위치, 사람 수). 오른쪽 아래는 비워 멀리 앉을 수도 있게
const GROUPS = [[.12, .2, 2], [.33, .13, 3], [.56, .24, 2], [.2, .5, 3], [.45, .56, 4], [.73, .43, 1], [.14, .86, 2], [.41, .87, 1], [.9, .12, 2]];
const MAT_COLORS = ['#e9a23b', '#d9534f', '#5b8def', '#9b6bd6', '#e07a5f', '#3fa7a0', '#c9a227', '#ef6f9a', '#7a9e4f'];

export function openMind({ show, cards }) {
  const root = document.createElement('div'); root.className = 'mg';
  const img = name => `<img src="${esc(cards[name]?.src)}" alt="" draggable="false">`;
  const credit = names => names.map(n => cards[n]).filter(Boolean)
    .map(c => `<a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.creator)}</a> · ${esc(c.license)}`).join(' / ');
  Object.values(cards).forEach(c => { const i = new Image(); i.src = c.src; });   // 미리 받아 둠
  show(root);
  let alive = true, cleanup = () => {};
  return new Promise(resolve => {
    const done = v => { alive = false; cleanup(); resolve(v); };
    const head = (k, label) => `<div class="mg-head"><span class="mg-tag">🧠 40초 마음 게임</span>${k != null ? `<span class="mg-count"><b>${String(Math.min(k + 1, N)).padStart(2, '0')}</b> / ${String(N).padStart(2, '0')}</span>` : ''}
      <button type="button" class="tr-back mg-close" data-x>${label ?? '그만하기'}</button></div>`
      + (k == null ? '' : `<div class="mg-bars">${Array.from({ length: N }, (_, i) => `<i class="${i < k ? 'done' : i === k ? 'on' : ''}"></i>`).join('')}</div>`);
    const bindX = () => { root.querySelector('[data-x]').onclick = () => done(null); };
    const raw = {};

    function intro() {
      root.innerHTML = head(null, '이전') + `
        <h2 class="tr-q">묻지 않고,<br>손끝으로 마음을 읽어요</h2>
        <p class="mg-sub">어느 쪽이 좋은지 묻는 대신 <b>짧은 놀이 4개</b>를 해요. 무엇을 재는지는 끝나고 알려 드려요. 읽은 마음으로 서울숲 길을 짜 드려요.</p>
        <ol class="mg-steps"><li><b>정육면체 붙잡기</b><span>10초</span></li><li><b>내 자리 놓기</b><span>잔디밭에 앉기</span></li><li><b>당기기·밀어내기</b><span>사진 10장</span></li><li><b>편한 밝기 맞추기</b><span>슬라이더 하나</span></li></ol>
        <button type="button" class="tr-cta tr-glow-on mg-go" data-go>시작하기 <span class="tr-cta-arrow">→</span></button>
        <p class="mg-fine">심리학 연구에서 쓰는 과제를 놀이로 옮겼어요. 많은 사람의 경향을 쓰는 것이고, 한 사람을 진단하는 검사가 아니에요.</p>`;
      bindX(); root.querySelector('[data-go]').onclick = cube;
    }

    // ① 정육면체 붙잡기 — 연습 1번(바뀌어 보이는 걸 알아챘는지) → 10초 동안 뒤집힘 세기
    function cube() {
      root.innerHTML = head(0) + `
        <h2 class="tr-q mg-qt">정육면체 붙잡기</h2>
        <p class="mg-hint" data-msg>정육면체를 가만히 보면 <b>앞면이 바뀌어</b> 보여요. 바뀌어 보이면 정육면체를 <b>톡</b> 눌러 보세요. (연습)</p>
        <button type="button" class="mg-cube" data-cube>${CUBE_SVG}</button>
        <div class="mg-timer" hidden><i></i></div>
        <p class="mg-flips" data-flips hidden></p>
        <button type="button" class="mg-link" data-skip>잘 안 바뀌어 보여요</button>`;
      bindX();
      const pad = root.querySelector('[data-cube]'), msg = root.querySelector('[data-msg]'), timer = root.querySelector('.mg-timer');
      let phase = 'practice', flips = 0, last = 0;
      const ripple = () => { pad.classList.remove('tap'); void pad.offsetWidth; pad.classList.add('tap'); };
      const run = async () => {
        if (phase !== 'practice') return;
        phase = 'run'; root.querySelector('[data-skip]').hidden = true;
        msg.innerHTML = `좋아요! 이제 <b>${CUBE.sec}초 동안 한 모양으로 버텨</b> 보세요. 그래도 바뀌어 보이면 톡.`;
        timer.hidden = false; await sleep(50);
        const bar = timer.firstElementChild; bar.style.transition = `transform ${CUBE.sec}s linear`; bar.style.transform = 'scaleX(0)';
        await sleep(CUBE.sec * 1000);
        if (!alive) return;
        phase = 'end'; raw.flips = flips; seat();
      };
      pad.onpointerdown = e => {
        e.preventDefault(); const t = performance.now(); if (t - last < 250) return; last = t; ripple();
        if (phase === 'practice') run(); else if (phase === 'run') flips++;
      };
      root.querySelector('[data-skip]').onclick = run;
    }

    // ③ 내 자리 놓기 — 돗자리를 끌어 잔디밭에 놓으면 가장 가까운 사람까지 거리(m)
    function seat() {
      root.innerHTML = head(1) + `
        <h2 class="tr-q mg-qt">내 자리 놓기</h2>
        <p class="mg-hint">위에서 내려다본 잔디밭이에요(가로 약 ${SEAT.sceneM}m). <b>지금 앉고 싶은 곳</b>에 내 돗자리를 끌어다 놓으세요.</p>
        <div class="mg-lawn" data-lawn></div>
        <div class="mg-tray" data-tray><span class="mg-mat me" data-mat></span><small>← 끌어서 잔디밭에 놓기 (잔디를 눌러도 돼요)</small></div>
        <button type="button" class="tr-cta mg-go" data-ok disabled>이 자리에 앉을게요 <span class="tr-cta-arrow">→</span></button>`;
      bindX();
      const lawn = root.querySelector('[data-lawn]'), mat = root.querySelector('[data-mat]'), ok = root.querySelector('[data-ok]');
      const W = lawn.clientWidth, H = Math.round(W * .62); lawn.style.height = `${H}px`;
      const pxm = W / SEAT.sceneM, people = [];
      GROUPS.forEach(([gx, gy, n], gi) => {
        const cx = gx * W, cy = gy * H, mw = (1.4 + n * .35) * pxm, mh = 1.6 * pxm;
        const m = document.createElement('span'); m.className = 'mg-mat';
        m.style.cssText = `left:${cx - mw / 2}px;top:${cy - mh / 2}px;width:${mw}px;height:${mh}px;background:${MAT_COLORS[gi % MAT_COLORS.length]}`;
        lawn.append(m);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + gi, px = cx + Math.cos(a) * mw * .3, py = cy + Math.sin(a) * mh * .25;
          const p = document.createElement('i'); p.className = 'mg-person'; p.style.cssText = `left:${px}px;top:${py}px`; lawn.append(p); people.push([px, py]);
        }
      });
      const mw = 2 * pxm, mh = 1.6 * pxm; mat.style.width = `${mw}px`; mat.style.height = `${mh}px`;
      let placed = null, drag = false;
      const put = (cx, cy) => {
        if (mat.parentElement !== lawn) { lawn.append(mat); mat.classList.add('on'); }
        const r = lawn.getBoundingClientRect();
        const x = Math.max(mw / 2, Math.min(W - mw / 2, cx - r.left)), y = Math.max(mh / 2, Math.min(H - mh / 2, cy - r.top));
        mat.style.left = `${x - mw / 2}px`; mat.style.top = `${y - mh / 2}px`; placed = [x, y];
      };
      // 잔디밭으로 옮기는(DOM 이동) 일은 포인터를 붙잡기 전에 해야 끌기가 끊기지 않음
      mat.onpointerdown = e => {
        e.preventDefault(); e.stopPropagation();
        if (mat.parentElement !== lawn) { const r = lawn.getBoundingClientRect(); put(r.left + W * .5, r.top + H - mh / 2); }
        mat.setPointerCapture(e.pointerId); drag = true; mat.classList.add('lift');
      };
      mat.onpointermove = e => { if (drag) put(e.clientX, e.clientY); };
      mat.onpointerup = () => { drag = false; mat.classList.remove('lift'); if (placed) ok.disabled = false; };
      lawn.onpointerdown = e => { if (e.target === mat) return; put(e.clientX, e.clientY); ok.disabled = false; };
      ok.onclick = () => {
        raw.seatM = Math.min(...people.map(([px, py]) => Math.hypot(px - placed[0], py - placed[1]))) / pxm;
        aat();
      };
    }

    // ④ 당기기·밀어내기 — 테두리 색 규칙(초록 당기기, 주황 밀기). 연습 2장 + 본 8장(사람 많은 사진 2 · 한적한 사진 2 × 당기기·밀기)
    function aat() {
      const practice = [{ pic: 'stripe', kind: 'prac', dir: 'pull' }, { pic: 'teal', kind: 'prac', dir: 'push' }];
      const test = shuffle([['crowd', 'crowd'], ['neon', 'crowd'], ['forest', 'quiet'], ['bench', 'quiet']].flatMap(([pic, kind]) => [{ pic, kind, dir: 'pull' }, { pic, kind, dir: 'push' }]));
      const list = [...practice, ...test], trials = [];
      root.innerHTML = head(2) + `
        <h2 class="tr-q mg-qt">당기기·밀어내기</h2>
        <p class="mg-hint"><b class="mg-pull">초록 테두리</b>는 아래로 <b>당기고</b>, <b class="mg-push">주황 테두리</b>는 위로 <b>밀어요</b>. 사진은 신경 쓰지 말고 테두리만 보고 빠르게!</p>
        <div class="mg-aat" data-stage><div class="mg-aat-card" data-card></div><span class="mg-aat-msg" data-msg></span></div>
        <div class="mg-aat-btns"><button type="button" class="tr-opt" data-dir="push">↑ 밀기</button><button type="button" class="tr-opt" data-dir="pull">↓ 당기기</button></div>
        <p class="mg-credit">사진을 끌거나 버튼·방향키(↑↓)로 · 사진 ${credit(['crowd', 'neon', 'forest', 'bench'])}</p>`;
      bindX();
      const stage = root.querySelector('[data-stage]'), card = root.querySelector('[data-card]'), msg = root.querySelector('[data-msg]');
      let i = -1, t0 = 0, wait = true, y0 = null;
      const next = async () => {
        i++;
        if (i >= list.length) { cleanup(); cleanup = () => {}; raw.aat = trials; light(); return; }
        const t = list[i]; wait = true;
        card.className = 'mg-aat-card'; card.innerHTML = ''; card.style.transform = ''; msg.textContent = i < 2 ? '연습' : '+';
        await sleep(i < 2 ? 700 : 380); if (!alive) return;
        msg.textContent = i < 2 ? '연습' : '';
        card.className = `mg-aat-card ${t.dir} show`; card.innerHTML = img(t.pic);
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        t0 = performance.now(); wait = false;
      };
      const answer = async dir => {
        if (wait) return; wait = true;
        const t = list[i], rt = (performance.now() - t0) / 1000, ok = dir === t.dir;
        if (i >= 2) trials.push({ kind: t.kind, dir: t.dir, rt, ok });
        if (!ok) { card.style.transform = ''; card.classList.add('wrong'); msg.textContent = t.dir === 'pull' ? '초록은 당기기예요' : '주황은 밀기예요'; await sleep(700); }
        else { card.style.transform = ''; card.classList.add(dir === 'pull' ? 'gone-pull' : 'gone-push'); await sleep(260); }
        if (alive) next();
      };
      root.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => answer(b.dataset.dir));
      const key = e => { if (e.key === 'ArrowDown') { e.preventDefault(); answer('pull'); } if (e.key === 'ArrowUp') { e.preventDefault(); answer('push'); } };
      addEventListener('keydown', key); cleanup = () => removeEventListener('keydown', key);
      // 끌기: 아래로 끌면 사진이 커지며 다가오고(당기기), 위로 밀면 작아지며 멀어짐
      stage.onpointerdown = e => { if (wait) return; y0 = e.clientY; stage.setPointerCapture(e.pointerId); };
      stage.onpointermove = e => {
        if (y0 == null || wait) return; const dy = e.clientY - y0;
        card.style.transform = `translateY(${dy * .5}px) scale(${Math.max(.6, Math.min(1.35, 1 + dy / 260))})`;
        if (Math.abs(dy) > 60) { y0 = null; answer(dy > 0 ? 'pull' : 'push'); }
      };
      stage.onpointerup = stage.onpointercancel = () => { if (y0 != null) { y0 = null; card.style.transform = ''; } };
      next();
    }

    // ⑥ 편한 밝기 맞추기 — 시작 위치는 30~70% 사이 무작위(처음 값에 끌리지 않게)
    function light() {
      const start = Math.round(30 + Math.random() * 40);
      root.innerHTML = head(3) + `
        <h2 class="tr-q mg-qt">편한 밝기 맞추기</h2>
        <p class="mg-hint">서울숲 사진이에요. 지금 <b>눈이 가장 편한 정도</b>로 맞춰 주세요.</p>
        <div class="mg-light" data-ph>${img('tree')}<i class="shade"></i><i class="sun"></i></div>
        <div class="mg-slider"><span>그늘지게</span><input type="range" min="0" max="100" value="${start}" data-range aria-label="밝기"><span>햇살 가득</span></div>
        <button type="button" class="tr-cta mg-go" data-ok disabled>이 정도가 편해요 <span class="tr-cta-arrow">→</span></button>
        <p class="mg-credit">사진 ${credit(['tree'])}</p>`;
      bindX();
      const ph = root.querySelector('[data-ph]'), range = root.querySelector('[data-range]'), ok = root.querySelector('[data-ok]');
      const paint = () => {
        const v = range.value / 100;
        ph.querySelector('img').style.filter = `brightness(${(.5 + v * .85).toFixed(2)}) saturate(${(.75 + v * .5).toFixed(2)})`;
        ph.querySelector('.shade').style.opacity = ((1 - v) * .45).toFixed(2); ph.querySelector('.sun').style.opacity = (v * .35).toFixed(2);
      };
      range.oninput = () => { paint(); ok.disabled = false; };
      paint();
      ok.onclick = () => { raw.bright = range.value / 100; analyze(); };
    }

    function analyze() {
      root.innerHTML = head(N) + `<div class="mg-anal"><i></i><b>지금 마음을 읽는 중…</b><small>뒤집힘 횟수, 앉은 거리, 손 반응 속도, 고른 밝기를 함께 봐요</small></div>`;
      bindX();
      setTimeout(() => alive && result(scoreMind(raw)), 1000);
    }

    function result(base) {
      const fix = { energy: null, people: null, light: null };   // null 맞아요 그대로 / 'off' 조금 달라요
      const cur = () => { const m = { ...base, fixed: {} };
        for (const k of Object.keys(fix)) if (fix[k] === 'off') { m[k] = base[k] ? -base[k] * .5 : 0; m.fixed[k] = true; }
        return m; };
      const r = base.raw;
      const measured = {
        energy: `정육면체가 ${CUBE.sec}초 동안 <b>${r.flips}번</b> 뒤집혀 보였어요 · 많을수록 머리가 지친 상태예요`,
        people: `가장 가까운 사람과 <b>${r.seatM}m</b> 떨어져 앉았어요${r.aatN >= 4 && r.bias ? ` · 사람 많은 사진을 ${r.bias > 0 ? '당기는' : '밀어내는'} 손이 <b>${Math.abs(r.bias)}ms</b> 더 빨랐어요` : ''}`,
        light: `밝기를 <b>${r.bright}%</b>로 맞췄어요`,
      };
      const draw = () => {
        const m = cur(), t = mindType(m);
        root.innerHTML = head(null, '처음부터') + `
          <p class="mg-kicker">지금 내 마음은</p>
          <h2 class="tr-q mg-name">${esc(t.name)} <span class="mg-emo">${t.emoji}</span></h2>
          ${Object.entries(AXIS_INFO).map(([k, a]) => {
            const v = m[k], pos = 50 + v * 46;
            return `<div class="mg-ax"><div class="mg-ax-h"><span class="mg-chip ${AX_CLASS[k]}">${a.label}</span><b>${esc(Math.abs(v) < .2 ? a.mid : v < 0 ? a.neg : a.pos)}</b>
              <small>${base.mixed[k] ? '두 놀이 결과가 엇갈려 약하게 반영' : m.fixed[k] ? '고친 값' : ''}</small></div>
              <p class="mg-meas">${measured[k]}</p>
              <div class="mg-track"><i style="left:${pos}%"></i></div>
              <div class="mg-ends"><span>${esc(a.neg)}</span><span>${esc(a.pos)}</span></div>
              <div class="mg-fix"><button type="button" data-fix="${k}" data-v="ok" class="${fix[k] ? '' : 'on'}">맞아요</button><button type="button" data-fix="${k}" data-v="off" class="${fix[k] ? 'on' : ''}">조금 달라요</button></div></div>`;
          }).join('')}
          <div class="mg-box"><b>이 마음으로 이렇게 길을 짜요</b><ul>${mindPlan(m).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
          <details class="mg-box mg-src"><summary>무엇을 쟀는지·근거 보기</summary><ul>
            ${Object.values(TASKS).map(x => `<li><span class="mg-chip ${AX_CLASS[x.axis]}">${AXIS_INFO[x.axis].label}</span> <em>${esc(x.title)}</em> <span class="mg-ev ${EV_CLASS[x.evid]}">${EVID_LABEL[x.evid]}</span><small>${esc(x.src)}</small></li>`).join('')}
            <li><small>기준값(뒤집힘 2.5번, 거리 3m, 반응 속도 차 300ms)은 팀이 정한 값이라, 현장 이용자 자료로 다시 맞출 예정이에요.</small></li>
            <li><small>사진 ${credit(['crowd', 'neon', 'forest', 'bench', 'tree', 'stripe', 'teal'])}</small></li></ul></details>
          <button type="button" class="tr-cta tr-glow-on mg-go" data-done>이 마음으로 코스 찾기 <span class="tr-cta-arrow">→</span></button>
          <p class="mg-fine">많은 사람의 경향이에요. 한 사람을 진단하는 검사가 아니에요.</p>`;
        root.querySelector('[data-x]').onclick = () => { for (const k in raw) delete raw[k]; intro(); };
        root.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { fix[b.dataset.fix] = b.dataset.v === 'off' ? 'off' : null; draw(); });
        root.querySelector('[data-done]').onclick = () => done({ mind: { ...cur(), type: mindType(cur()) }, raw: base.raw });
      };
      draw();
    }
    intro();
  });
}
