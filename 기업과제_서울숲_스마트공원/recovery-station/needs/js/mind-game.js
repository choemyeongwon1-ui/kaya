// 10초 마음 게임 화면: 시작 → 그림 6판(보기 좌우는 매번 섞음, 고르는 속도는 몰래 잼) → 결과(마음 유형·축 3개·고치기) → 코스로
// 계산은 mind-core.js. openMind() → Promise<{mind, answers} | null>
import { QUESTIONS, AXIS_INFO, EVID_LABEL, RT_SLOW, RT_SURE, scoreMind, mindType, mindPlan } from './mind-core.js?v=1';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const AX_CLASS = { energy: 'e', people: 'p', light: 'l' };
const EV_CLASS = { strong: 's', mid: 'm', weak: 'w' };

// ── 그림 (viewBox 120×100) ──
function rnd(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const PICS = {
  stripe: () => `<rect width="120" height="100" fill="#eef0ea"/><rect y="38" width="120" height="14" fill="#cfdccf"/><rect y="52" width="120" height="12" fill="#b9cdb9"/>`,
  confetti: () => {
    const r = rnd(7), cols = ['#e8452c', '#f6b417', '#2b6cf0', '#18a957', '#a43be0', '#111', '#ff7aa8', '#13b5c9'];
    let s = '<rect width="120" height="100" fill="#fff"/>';
    for (let i = 0; i < 70; i++) {
      const x = r() * 120, y = r() * 100, c = cols[i % cols.length], k = i % 3, z = 2 + r() * 4;
      s += k === 0 ? `<circle cx="${x}" cy="${y}" r="${z}" fill="${c}"/>` : k === 1 ? `<rect x="${x}" y="${y}" width="${z * 1.6}" height="${z * 1.6}" fill="${c}" transform="rotate(${r() * 90} ${x} ${y})"/>`
        : `<path d="M${x},${y}l${z * 2},0l${-z},${-z * 1.8}z" fill="${c}"/>`;
    }
    return s;
  },
  stone: () => {
    const r = rnd(3); let dots = '';
    for (let i = 0; i < 26; i++) dots += `<circle cx="${22 + r() * 76}" cy="${18 + r() * 62}" r="${.8 + r() * 2.2}" fill="#8a6f4c" opacity=".55"/>`;
    return `<rect width="120" height="100" fill="#efe4cf"/><path d="M14,30 C20,8 70,4 98,16 C116,24 112,60 96,78 C78,96 34,96 18,78 C6,64 8,44 14,30Z" fill="#c8ab80"/>${dots}
      <ellipse cx="46" cy="44" rx="4.2" ry="3.2" fill="#7a6040" opacity=".8"/><ellipse cx="72" cy="40" rx="3.6" ry="3" fill="#7a6040" opacity=".75"/>
      <path d="M48,66 Q60,72 72,64" stroke="#7a6040" stroke-width="1.6" fill="none" opacity=".55"/>`;
  },
  leaf: () => `<defs><filter id="mgb" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4"/></filter></defs><rect width="120" height="100" fill="#d6e5c9"/>
    <g filter="url(#mgb)" fill="#8fae7f" opacity=".85"><ellipse cx="28" cy="24" rx="16" ry="8"><animate attributeName="cx" values="28;32;28" dur="4s" repeatCount="indefinite"/></ellipse>
    <ellipse cx="86" cy="34" rx="14" ry="7"/><ellipse cx="48" cy="62" rx="20" ry="10"><animate attributeName="cy" values="62;58;62" dur="5s" repeatCount="indefinite"/></ellipse>
    <ellipse cx="96" cy="78" rx="16" ry="8"/><ellipse cx="18" cy="84" rx="10" ry="6"/></g>`,
  apps: () => {
    const cols = ['#4a62f5', '#f33d8a', '#33b7f0', '#7a2fd0', '#4b2bb8', '#ff8a1f', '#22c2b8', '#e5263b', '#141820'];
    let s = '<rect width="120" height="100" fill="#f1f1f5"/>';
    cols.forEach((c, i) => { const x = 22 + (i % 3) * 27, y = 12 + Math.floor(i / 3) * 27;
      s += `<rect x="${x}" y="${y}" width="21" height="21" rx="5" fill="${c}"/>`;
      if ([0, 2, 4, 8].includes(i)) s += `<circle cx="${x + 20}" cy="${y + 1}" r="4" fill="#ff2a2a"><animate attributeName="opacity" values="1;.2;1" dur="${.7 + i * .07}s" repeatCount="indefinite"/></circle>`; });
    return s;
  },
  crowd: () => {
    let s = '<rect width="120" height="100" fill="#f3eee6"/>';
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, rr = 22 + (i % 3) * 5; s += `<circle cx="${60 + Math.cos(a) * rr}" cy="${50 + Math.sin(a) * rr * .8}" r="3.2" fill="#7a5a44"/>`; }
    return s + '<circle cx="60" cy="50" r="6" fill="none" stroke="#2f7a5a" stroke-width="1.6" stroke-dasharray="2 2"/>';
  },
  wall: () => {
    let s = '<rect width="120" height="100" fill="#f3eee6"/>';
    [[40, 26], [52, 22], [62, 28], [46, 38], [58, 40], [70, 34], [36, 46], [50, 50], [64, 50]].forEach(([x, y]) => { s += `<circle cx="${x}" cy="${y}" r="3.2" fill="#7a5a44"/>`; });
    return s + '<path d="M84,100 V72 H120" fill="none" stroke="#7a5a44" stroke-width="6"/><circle cx="98" cy="86" r="6" fill="none" stroke="#2f7a5a" stroke-width="1.6" stroke-dasharray="2 2"/>';
  },
  teal: () => '<defs><linearGradient id="mgt" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f6b62"/><stop offset="1" stop-color="#8ab8a8"/></linearGradient></defs><rect width="120" height="100" fill="url(#mgt)"/>',
  sun: () => '<defs><radialGradient id="mgs" cx=".5" cy=".5" r=".7"><stop offset="0" stop-color="#ffe95a"/><stop offset=".6" stop-color="#ffb21a"/><stop offset="1" stop-color="#ff6a00"/></radialGradient></defs><rect width="120" height="100" fill="url(#mgs)"/>',
  tree: () => '<rect width="120" height="100" fill="#e9efe4"/><rect y="78" width="120" height="22" fill="#b9c9a6"/><ellipse cx="60" cy="80" rx="34" ry="5" fill="#8fa47f" opacity=".7"/><rect x="56" y="48" width="7" height="32" fill="#6b4a2f"/><ellipse cx="60" cy="38" rx="34" ry="22" fill="#3f6e3c"/><circle cx="74" cy="76" r="3.2" fill="#1d1d1d"/>',
  hill: () => '<rect width="120" height="100" fill="#d9ecfb"/><path d="M0,100 V78 Q60,36 120,78 V100Z" fill="#a9cf86"/><circle cx="60" cy="57" r="3.2" fill="#1d1d1d"/><path d="M60,57 L8,30 M60,57 L112,30" stroke="#1d1d1d" stroke-width=".8" stroke-dasharray="2 2.5"/>',
};
const pic = name => `<svg viewBox="0 0 120 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${PICS[name]()}</svg>`;

const CSS = `
.mg{position:fixed;inset:0;z-index:9000;background:#f6f3ec;color:#1d2420;font-family:inherit;display:flex;flex-direction:column;overflow:auto;-webkit-font-smoothing:antialiased}
.mg *{box-sizing:border-box}
.mg-top{display:flex;align-items:center;gap:10px;padding:14px 18px 6px}
.mg-top b{font-size:15px;letter-spacing:-.02em}
.mg-x{margin-left:auto;border:0;background:#e9e4d9;color:#3a3f3a;width:34px;height:34px;border-radius:50%;font-size:16px;cursor:pointer}
.mg-bars{display:flex;gap:4px;padding:4px 18px 0}
.mg-bars i{flex:1;height:4px;border-radius:2px;background:#e2dccf;transition:background .3s}
.mg-bars i.on{background:#2f6b4f}
.mg-body{flex:1;display:flex;flex-direction:column;padding:12px 18px 24px;max-width:560px;width:100%;margin:0 auto}
.mg-chip{display:inline-block;font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:999px;margin-right:4px}
.mg-chip.e{background:#fde2dc;color:#c2412c}.mg-chip.p{background:#dfe9fb;color:#2c5fc2}.mg-chip.l{background:#fbf0c7;color:#9a7300}
.mg-ev{font-size:11px;font-weight:700;padding:2px 7px;border-radius:6px;white-space:nowrap}
.mg-ev.s{background:#dff3e6;color:#1f7a45}.mg-ev.m{background:#fbf0c7;color:#8a6a00}.mg-ev.w{background:#fde2dc;color:#b33b28}
.mg-h1{font-size:30px;font-weight:800;letter-spacing:-.04em;margin:18px 0 6px}
.mg-sub{font-size:14.5px;line-height:1.55;color:#4a524c;margin:0 0 14px}
.mg-intro-pics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0 18px}
.mg-intro-pics div{aspect-ratio:6/5;border-radius:14px;overflow:hidden;box-shadow:0 1px 0 rgba(0,0,0,.05)}
.mg-intro-pics svg,.mg-card svg,.mg-one svg{display:block;width:100%;height:100%}
.mg-cta{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;border:0;border-radius:16px;background:#1f3d30;color:#fff;font-size:16px;font-weight:700;padding:16px;cursor:pointer;margin-top:auto}
.mg-cta:active{transform:scale(.98)}
.mg-fine{font-size:11.5px;color:#7a807a;text-align:center;margin:10px 0 0;line-height:1.5}
.mg-q{display:flex;align-items:center;gap:10px;margin:14px 0 4px}
.mg-num{flex:none;width:28px;height:28px;border-radius:50%;background:#2f6b4f;color:#fff;font-weight:800;font-size:14px;display:grid;place-items:center}
.mg-q h2{font-size:21px;font-weight:800;letter-spacing:-.03em;margin:0}
.mg-hint{font-size:12.5px;color:#7a807a;margin:2px 0 14px 38px}
.mg-cards{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.mg-card{border:0;padding:0;background:#fff;border-radius:18px;overflow:hidden;cursor:pointer;text-align:center;box-shadow:0 2px 10px rgba(40,40,20,.07);transition:transform .18s,box-shadow .18s,opacity .25s;animation:mgIn .35s both}
.mg-card:nth-child(2){animation-delay:.06s}
.mg-card .ph{aspect-ratio:1/1.05;overflow:hidden}
.mg-card span{display:block;font-size:14px;font-weight:700;padding:11px 6px 13px}
.mg-card:active{transform:scale(.97)}
.mg-card.pick{box-shadow:0 0 0 3px #2f6b4f,0 6px 18px rgba(47,107,79,.25);transform:scale(1.02)}
.mg-card.fade{opacity:.35}
.mg-one{border-radius:18px;overflow:hidden;aspect-ratio:6/4.6;margin-bottom:12px;animation:mgIn .35s both}
.mg-txt{border:0;background:#fff;border-radius:16px;padding:16px 8px;font-size:15px;font-weight:700;cursor:pointer;box-shadow:0 2px 10px rgba(40,40,20,.07);animation:mgIn .35s both}
.mg-txt.pick{box-shadow:0 0 0 3px #2f6b4f}
@keyframes mgIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.mg-anal{flex:1;display:grid;place-items:center;text-align:center;font-size:15px;color:#4a524c}
.mg-anal i{display:block;width:44px;height:44px;margin:0 auto 14px;border-radius:50%;border:4px solid #d9e6dc;border-top-color:#2f6b4f;animation:mgSpin .8s linear infinite}
@keyframes mgSpin{to{transform:rotate(360deg)}}
.mg-type{font-size:13px;color:#6a726c;margin:14px 0 2px}
.mg-name{font-size:27px;font-weight:800;letter-spacing:-.04em;margin:0 0 4px}
.mg-emo{font-size:26px;margin:0 0 10px}
.mg-ax{background:#fff;border-radius:16px;padding:12px 14px;margin-bottom:8px;box-shadow:0 1px 6px rgba(40,40,20,.05)}
.mg-ax-h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.mg-ax-h b{font-size:14px}
.mg-ax-h small{font-size:11.5px;color:#7a807a}
.mg-track{position:relative;height:8px;border-radius:4px;background:linear-gradient(90deg,#cfe0d6,#eee9df 50%,#f6dfb4)}
.mg-track i{position:absolute;top:50%;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;background:#1f3d30;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.25);transition:left .35s}
.mg-ends{display:flex;justify-content:space-between;font-size:11.5px;color:#5a625c;margin-top:6px}
.mg-fix{display:flex;gap:6px;margin-top:9px}
.mg-fix button{flex:1;border:1px solid #e0dacd;background:#faf8f3;border-radius:10px;padding:7px;font-size:12.5px;cursor:pointer;color:#3a3f3a}
.mg-fix button.on{background:#1f3d30;border-color:#1f3d30;color:#fff}
.mg-box{background:#fffdf7;border:1px solid #ece4d2;border-radius:16px;padding:12px 14px;margin:10px 0}
.mg-box b{font-size:13.5px}
.mg-box ul{margin:6px 0 0;padding-left:18px;font-size:13px;line-height:1.6;color:#3a423c}
.mg-sig{font-size:12.5px;color:#4a524c;line-height:1.55;margin:4px 0 0}
.mg-src summary{cursor:pointer;font-size:13px;font-weight:700;list-style:none}
.mg-src summary::-webkit-details-marker{display:none}
.mg-src li{margin-bottom:8px}
.mg-src li em{font-style:normal;font-weight:700}
.mg-src li small{display:block;color:#6a726c;font-size:11.5px;line-height:1.5}
`;

/** 열기. 결과로 {mind(점수·고침 반영), answers} 또는 닫으면 null */
export function openMind() {
  if (!document.getElementById('mg-css')) { const st = document.createElement('style'); st.id = 'mg-css'; st.textContent = CSS; document.head.append(st); }
  const root = document.createElement('div'); root.className = 'mg'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', '10초 마음 게임');
  document.body.append(root);
  return new Promise(resolve => {
    const close = v => { root.remove(); resolve(v); };
    const top = (k) => `<div class="mg-top"><b>10초 마음 게임</b><button class="mg-x" data-x aria-label="닫기">✕</button></div>`
      + (k == null ? '' : `<div class="mg-bars">${QUESTIONS.map((_, i) => `<i class="${i < k ? 'on' : ''}"></i>`).join('')}</div>`);
    const bindX = () => root.querySelector('[data-x]').onclick = () => close(null);

    function intro() {
      root.innerHTML = top(null) + `<div class="mg-body">
        <h1 class="mg-h1">지금 내 마음,<br>10초면 알아요</h1>
        <p class="mg-sub">그림 6개를 보고 <b>먼저 끌리는 쪽</b>을 누르세요. 생각하지 말고 빠르게 누를수록 정확해요. 고른 마음으로 서울숲 길을 짜 드려요.</p>
        <div><span class="mg-chip e">기운</span><span class="mg-chip p">사람</span><span class="mg-chip l">빛(그늘·햇볕)</span></div>
        <div class="mg-intro-pics"><div>${pic('leaf')}</div><div>${pic('wall')}</div><div>${pic('hill')}</div></div>
        <button class="mg-cta" data-go>시작하기 →</button>
        <p class="mg-fine">심리학 연구에서 많은 사람에게 보인 경향을 쓴 게임이에요. 한 사람을 진단하는 검사가 아니에요.</p></div>`;
      bindX(); root.querySelector('[data-go]').onclick = () => ask(0, []);
    }

    function ask(i, answers) {
      const q = QUESTIONS[i], flip = Math.random() < .5, order = flip ? ['b', 'a'] : ['a', 'b'];   // 좌우 위치를 판마다 섞음
      const opts = order.map(k => ({ k, ...q[k] }));
      root.innerHTML = top(i) + `<div class="mg-body">
        <div class="mg-q"><span class="mg-num">${i + 1}</span><h2>${esc(q.title)}</h2></div>
        <p class="mg-hint">${i === 0 ? '먼저 눈이 가는 쪽을 누르세요' : '고민하지 말고 바로!'}</p>
        ${q.one ? `<div class="mg-one">${pic(q.one)}</div><div class="mg-cards">${opts.map(o => `<button class="mg-txt" data-k="${o.k}">${esc(o.label)}</button>`).join('')}</div>`
          : `<div class="mg-cards">${opts.map(o => `<button class="mg-card" data-k="${o.k}"><div class="ph">${pic(o.pic)}</div><span>${esc(o.label)}</span></button>`).join('')}</div>`}
      </div>`;
      bindX();
      let t0 = null, done = false;
      requestAnimationFrame(() => requestAnimationFrame(() => { t0 = performance.now(); }));   // 그림이 실제로 보인 뒤부터 잼
      root.querySelectorAll('[data-k]').forEach(btn => btn.onclick = () => {
        if (done || t0 == null) return; done = true;
        const rt = (performance.now() - t0) / 1000;
        btn.classList.add('pick'); root.querySelectorAll('[data-k]').forEach(b => { if (b !== btn) b.classList.add('fade'); });
        const next = [...answers, { q, pick: btn.dataset.k, rt, side: flip ? 'swapped' : 'normal' }];
        setTimeout(() => (i + 1 < QUESTIONS.length ? ask(i + 1, next) : analyze(next)), 320);
      });
    }

    function analyze(answers) {
      root.innerHTML = top(QUESTIONS.length) + `<div class="mg-body"><div class="mg-anal"><div><i></i>고른 그림과 고르는 속도로<br>지금 마음을 읽는 중…</div></div></div>`;
      bindX();
      setTimeout(() => result(answers, scoreMind(answers)), 1100);
    }

    function result(answers, base) {
      const fix = { energy: null, people: null, light: null };   // null 맞아요 그대로 / 'off' 조금 달라요
      const cur = () => { const m = { ...base, fixed: {} };
        for (const k of Object.keys(fix)) if (fix[k] === 'off') { m[k] = base[k] ? -base[k] * .5 : 0; m.fixed[k] = true; }
        return m; };
      const draw = () => {
        const m = cur(), t = mindType(m);
        root.innerHTML = top(null) + `<div class="mg-body">
          <p class="mg-type">지금 내 마음은</p>
          <h1 class="mg-name">${esc(t.name)}</h1>
          <p class="mg-emo">${t.emoji}</p>
          ${Object.entries(AXIS_INFO).map(([k, a]) => {
            const v = m[k], pos = 50 + v * 46, mixed = base.mixed[k];
            return `<div class="mg-ax"><div class="mg-ax-h"><b><span class="mg-chip ${AX_CLASS[k]}">${a.label}</span>${esc(Math.abs(v) < .2 ? a.mid : v < 0 ? a.neg : a.pos)}</b>
              <small>${mixed ? '두 그림 답이 엇갈려 상관없음으로 봤어요' : m.fixed[k] ? '고친 값' : ''}</small></div>
              <div class="mg-track"><i style="left:${pos}%"></i></div>
              <div class="mg-ends"><span>${esc(a.neg)}</span><span>${esc(a.pos)}</span></div>
              <div class="mg-fix"><button data-fix="${k}" data-v="ok" class="${fix[k] ? '' : 'on'}">맞아요</button><button data-fix="${k}" data-v="off" class="${fix[k] ? 'on' : ''}" ${!base[k] && !mixed ? '' : ''}>조금 달라요</button></div></div>`;
          }).join('')}
          <div class="mg-box"><b>숨은 신호 · 고르는 속도</b>
            <p class="mg-sig">6판 평균 <b>${base.rt.mean.toFixed(1)}초</b>${base.rt.slow ? ` — ${RT_SLOW}초보다 느려서 기운을 ‘쉬고 싶어요’ 쪽으로 조금 기울였어요.` : ` — ${RT_SLOW}초 안이라 그대로 뒀어요.`}
            ${base.sure ? ` ${RT_SURE}초 안에 바로 고른 답 ${base.sure}개는 확신으로 보고 더 크게 반영했어요.` : ''}</p></div>
          <div class="mg-box"><b>이 마음으로 이렇게 길을 짜요</b><ul>${mindPlan(m).map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
          <details class="mg-box mg-src"><summary>내가 고른 그림과 근거 보기 ▾</summary><ul>
            ${answers.map(({ q, pick, rt }) => `<li><span class="mg-chip ${AX_CLASS[q.axis]}">${AXIS_INFO[q.axis].label}</span><em>${esc(q.title)}</em> → ${esc(q[pick].label)} <span class="mg-ev ${EV_CLASS[q.evid]}">${EVID_LABEL[q.evid]}</span>
              <small>${esc(q[pick].mean)} · ${rt.toFixed(1)}초</small><small>${esc(q.src)}</small></li>`).join('')}
            <li><small>같은 마음을 다른 그림으로 두 번 물어요. 답이 엇갈리면 ‘상관없음’으로 봐요. 좌우 위치는 판마다 섞었어요.</small></li></ul></details>
          <button class="mg-cta" data-done>이 마음으로 코스 찾기 →</button>
          <p class="mg-fine">많은 사람의 경향이에요. 한 사람을 진단하는 검사가 아니에요.</p></div>`;
        bindX();
        root.querySelectorAll('[data-fix]').forEach(b => b.onclick = () => { fix[b.dataset.fix] = b.dataset.v === 'off' ? 'off' : null; draw(); });
        root.querySelector('[data-done]').onclick = () => close({ mind: { ...cur(), type: mindType(cur()) }, answers: answers.map(a => ({ id: a.q.id, pick: a.pick, rt: Math.round(a.rt * 100) / 100 })) });
      };
      draw();
    }
    intro();
  });
}
