// 10초 마음 게임 화면 — 대시보드 오른쪽 패널 안에서 진행(대시보드와 같은 유리 카드·민트). 스타일은 tour-maeum.css의 .mg-*
// 시작 → 사진 6판(보기 좌우는 매번 섞음, 고르는 속도는 몰래 잼) → 결과(마음 유형·축 3개·고치기) → 코스로(누구와 왔나요? 단계)
// 계산은 mind-core.js. openMind({show, cards}) → Promise<{mind, raw} | null>
//   show(el): 패널에 el을 올리는 함수(tour-maeum.js의 mount) / cards: data/mind_cards.json의 cards(사진·출처)
import { QUESTIONS, AXIS_INFO, EVID_LABEL, RT_SLOW, RT_SURE, scoreMind, mindType, mindPlan } from './mind-core.js?v=7';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const AX_CLASS = { energy: 'e', people: 'p', light: 'l' };
const EV_CLASS = { strong: 's', mid: 'm', weak: 'w' };
const N = QUESTIONS.length;

export function openMind({ show, cards }) {
  const root = document.createElement('div'); root.className = 'mg';
  const img = name => `<img src="${esc(cards[name]?.src)}" alt="" draggable="false">`;
  const credit = names => names.map(n => cards[n]).filter(c => c && !c.own)
    .map(c => `<a href="${esc(c.page)}" target="_blank" rel="noopener">${esc(c.creator)}</a> · ${esc(c.license)}`).join(' / ');
  // 사진을 미리 받아 둠(판이 바뀔 때 빈 칸이 보이지 않게)
  Object.values(cards).forEach(c => { const i = new Image(); i.src = c.src; });
  show(root);
  return new Promise(resolve => {
    const head = (k, label) => `<div class="mg-head"><span class="mg-tag">🧠 10초 마음 게임</span>${k != null ? `<span class="mg-count"><b>${String(Math.min(k + 1, N)).padStart(2, '0')}</b> / ${String(N).padStart(2, '0')}</span>` : ''}
      <button type="button" class="tr-back mg-close" data-x>${label ?? '그만하기'}</button></div>`
      + (k == null ? '' : `<div class="mg-bars">${QUESTIONS.map((_, i) => `<i class="${i < k ? 'done' : i === k ? 'on' : ''}"></i>`).join('')}</div>`);
    const bindX = () => { root.querySelector('[data-x]').onclick = () => resolve(null); };

    function intro() {
      root.innerHTML = head(null, '이전') + `
        <h2 class="tr-q">지금 내 마음,<br>10초면 알아요</h2>
        <p class="mg-sub">그림 6장을 보고 <b>먼저 끌리는 쪽</b>을 누르세요. 깊이 생각하지 않아도 돼요. 읽은 마음으로 서울숲 길을 짜 드려요.</p>
        <div class="mg-strip">${['ill_leaves', 'ill_corner', 'ill_hill'].map(n => `<div>${img(n)}</div>`).join('')}</div>
        <div class="mg-axes"><span class="mg-chip e">기운</span><span class="mg-chip p">사람</span><span class="mg-chip l">빛(그늘·햇볕)</span></div>
        <button type="button" class="tr-cta tr-glow-on mg-go" data-go>시작하기 <span class="tr-cta-arrow">→</span></button>
        <p class="mg-fine">심리학 연구에서 많은 사람에게 보인 경향을 쓴 게임이에요. 한 사람을 진단하는 검사가 아니에요.</p>`;
      bindX(); root.querySelector('[data-go]').onclick = () => ask(0, []);
    }

    function ask(i, answers) {
      const q = QUESTIONS[i], flip = Math.random() < .5, order = flip ? ['b', 'a'] : ['a', 'b'];   // 좌우 위치를 판마다 섞음
      const opts = order.map(k => ({ k, ...q[k] }));
      const pics = q.one ? [q.one] : opts.map(o => o.pic);
      root.innerHTML = head(i) + `
        <h2 class="tr-q mg-qt">${esc(q.title)}</h2>
        <p class="mg-hint">${i === 0 ? '먼저 눈이 가는 쪽을 누르세요' : '끌리는 쪽을 편하게 누르세요'}</p>
        ${q.one ? `<div class="mg-one">${img(q.one)}</div><div class="mg-cards">${opts.map((o, j) => `<button type="button" class="tr-opt mg-txt" style="--i:${j}" data-k="${o.k}"><b>${esc(o.label)}</b></button>`).join('')}</div>`
          : `<div class="mg-cards">${opts.map((o, j) => `<button type="button" class="mg-card" style="--i:${j}" data-k="${o.k}"><span class="ph">${img(o.pic)}</span><b>${esc(o.label)}</b></button>`).join('')}</div>`}
        ${credit(pics) ? `<p class="mg-credit">사진 ${credit(pics)}</p>` : ''}`;
      bindX();
      let t0 = null, done = false;
      requestAnimationFrame(() => requestAnimationFrame(() => { t0 = performance.now(); }));   // 사진이 실제로 보인 뒤부터 잼
      root.querySelectorAll('[data-k]').forEach(btn => btn.onclick = () => {
        if (done || t0 == null) return; done = true;
        const rt = (performance.now() - t0) / 1000;
        btn.classList.add('pick'); root.querySelectorAll('[data-k]').forEach(b => { if (b !== btn) b.classList.add('fade'); });
        const next = [...answers, { q, pick: btn.dataset.k, rt }];
        setTimeout(() => (i + 1 < N ? ask(i + 1, next) : analyze(next)), 300);
      });
    }

    function analyze(answers) {
      root.innerHTML = head(N) + `<div class="mg-anal"><i></i><b>지금 마음을 읽는 중…</b><small>고른 그림 6장과 고르는 속도를 함께 봐요</small></div>`;
      bindX();
      setTimeout(() => result(answers, scoreMind(answers)), 1000);
    }

    function result(answers, base) {
      const fix = { energy: null, people: null, light: null };   // null 맞아요 그대로 / 'off' 조금 달라요
      const cur = () => { const m = { ...base, fixed: {} };
        for (const k of Object.keys(fix)) if (fix[k] === 'off') { m[k] = base[k] ? -base[k] * .5 : 0; m.fixed[k] = true; }
        return m; };
      const draw = () => {
        const m = cur(), t = mindType(m);
        root.innerHTML = head(null, '처음부터') + `
          <p class="mg-kicker">지금 내 마음은</p>
          <h2 class="tr-q mg-name">${esc(t.name)} <span class="mg-emo">${t.emoji}</span></h2>
          ${Object.entries(AXIS_INFO).map(([k, a]) => {
            const v = m[k], pos = 50 + v * 46, mixed = base.mixed[k];
            return `<div class="mg-ax"><div class="mg-ax-h"><span class="mg-chip ${AX_CLASS[k]}">${a.label}</span><b>${esc(Math.abs(v) < .2 ? a.mid : v < 0 ? a.neg : a.pos)}</b>
              <small>${mixed ? '두 그림 답이 엇갈려 상관없음' : m.fixed[k] ? '고친 값' : ''}</small></div>
              <div class="mg-track"><i style="left:${pos}%"></i></div>
              <div class="mg-ends"><span>${esc(a.neg)}</span><span>${esc(a.pos)}</span></div>
              <div class="mg-fix"><button type="button" data-fix="${k}" data-v="ok" class="${fix[k] ? '' : 'on'}">맞아요</button><button type="button" data-fix="${k}" data-v="off" class="${fix[k] ? 'on' : ''}">조금 달라요</button></div></div>`;
          }).join('')}
          <div class="mg-box"><b>이 마음으로 이렇게 길을 짜요</b><ul>${mindPlan(m).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
          <div class="mg-box"><b>숨은 신호 · 고르는 속도</b>
            <p>6판 평균 <b>${base.rt.mean.toFixed(1)}초</b>${base.rt.slow ? ` — ${RT_SLOW}초보다 느려서 기운을 ‘쉬고 싶어요’ 쪽으로 조금 기울였어요.` : ` — ${RT_SLOW}초 안이라 그대로 뒀어요.`}${base.sure ? ` ${RT_SURE}초 안에 바로 고른 답 ${base.sure}개는 확신으로 보고 더 크게 반영했어요.` : ''}</p></div>
          <details class="mg-box mg-src"><summary>내가 고른 그림과 근거 보기</summary><ul>
            ${answers.map(({ q, pick, rt }) => `<li><span class="mg-chip ${AX_CLASS[q.axis]}">${AXIS_INFO[q.axis].label}</span> <em>${esc(q.title)}</em> → ${esc(q[pick].label)} <span class="mg-ev ${EV_CLASS[q.evid]}">${EVID_LABEL[q.evid]}</span>
              <small>${esc(q[pick].mean)} · ${rt.toFixed(1)}초</small><small>${esc(q.src)}</small></li>`).join('')}
            <li><small>같은 마음을 다른 그림으로 두 번 물어요. 답이 엇갈리면 ‘상관없음’으로 봐요. 좌우 위치는 판마다 섞었어요.</small></li></ul></details>
          <button type="button" class="tr-cta tr-glow-on mg-go" data-done>이 마음으로 코스 찾기 <span class="tr-cta-arrow">→</span></button>
          <p class="mg-fine">많은 사람의 경향이에요. 한 사람을 진단하는 검사가 아니에요.</p>`;
        root.querySelector('[data-x]').onclick = () => intro();
        root.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { fix[b.dataset.fix] = b.dataset.v === 'off' ? 'off' : null; draw(); });
        root.querySelector('[data-done]').onclick = () => resolve({ mind: { ...cur(), type: mindType(cur()) }, raw: answers.map(a => ({ id: a.q.id, pick: a.pick, rt: Math.round(a.rt * 100) / 100 })) });
      };
      draw();
    }
    intro();
  });
}
