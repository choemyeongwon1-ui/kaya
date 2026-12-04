/* 대시보드 입장 비밀번호 화면 (2026-12-02 다시 켬)
   - 비밀번호 원문은 어디에도 없음. PBKDF2-SHA256(소금값 + 30만 번)으로 만든 값만 비교 → 소스를 봐도 바로 알 수 없고, 하나씩 넣어 보기도 느림
   - <head>에서 바로 실행돼 본문을 처음부터 가림(화면이 잠깐 비치지 않게)
   - 5번 틀리면 30초, 그 뒤로 틀릴 때마다 대기 시간이 두 배(이 브라우저에 기록)
   - 맞히면 그 탭(세션)에서는 다시 묻지 않음. 폰 틀(mobile.html) 안의 화면은 바깥에서 풀면 같이 풀림
   - 한계: 정적 사이트(GitHub Pages)라 서버에서 막는 진짜 보안은 아님. 데이터 파일 주소를 직접 알면 열 수 있음 */
(function () {
  return;   // 대회 마감(2026-12-04 17:00) 뒤 공개: 비밀번호 화면 끔. 다시 켜려면 이 줄만 지우면 됨
  var KEY = "rs_gate_v2";
  var SALT = "271467da11b7b338ec98f8d2695dfe92";
  var HASH = "943cb11e8a5ab11a973bf92c640e180741c4ef9f55bdb93199d24302ca5bcb03";
  var ITER = 300000;
  var LOCK = "rs_gate_lock";
  var ok = function () { try { return sessionStorage.getItem(KEY) === HASH; } catch (e) { return false; } };
  if (ok()) return;

  var root = document.documentElement;
  root.classList.add("rs-locked");
  var st = document.createElement("style");
  st.textContent =
    "html.rs-locked,html.rs-locked body{overflow:hidden!important}" +
    "html.rs-locked body>*:not(#rs-gate){display:none!important}" +
    "#rs-gate{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;" +
    "background:radial-gradient(ellipse at 50% 30%,#2b7a5a 0%,#1f5f45 45%,#123a2a 100%);font-family:Pretendard,'Malgun Gothic',sans-serif;color:#fff}" +
    "#rs-gate form{width:min(340px,86vw);text-align:center}" +
    "#rs-gate .t{font-size:13px;letter-spacing:.2em;opacity:.75}" +
    "#rs-gate h1{font-size:30px;margin:10px 0 6px;font-weight:800;letter-spacing:-.02em}" +
    "#rs-gate p{font-size:14px;opacity:.85;margin:0 0 22px}" +
    "#rs-gate input{width:100%;box-sizing:border-box;font-size:22px;letter-spacing:.5em;text-align:center;padding:14px 12px;border-radius:12px;border:0;outline:none;color:#123a2a}" +
    "#rs-gate button{margin-top:12px;width:100%;padding:13px;border:0;border-radius:12px;background:#fff;color:#1f5f45;font-size:16px;font-weight:800;cursor:pointer}" +
    "#rs-gate button:disabled{opacity:.55;cursor:wait}" +
    "#rs-gate .e{min-height:20px;margin-top:10px;font-size:13px;color:#ffd5cc}" +
    "#rs-gate.shake form{animation:rsk .35s}@keyframes rsk{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}";
  (document.head || root).appendChild(st);

  function unlock() {
    root.classList.remove("rs-locked");
    var g = document.getElementById("rs-gate"); if (g) g.remove();
    window.dispatchEvent(new Event("resize"));
  }
  // 폰 틀 안(같은 사이트의 iframe)은 입력 칸 없이 가려 두고, 바깥에서 풀리면 같이 풂
  var framed = false;
  try { framed = window.top !== window.self && window.top.location.origin === location.origin; } catch (e) { framed = false; }
  if (framed) {
    var iv = setInterval(function () { if (ok()) { clearInterval(iv); unlock(); } }, 400);
    return;
  }

  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function derive(pw) {
    var enc = new TextEncoder(), salt = new Uint8Array(SALT.match(/../g).map(function (h) { return parseInt(h, 16); }));
    return crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]).then(function (k) {
      return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: ITER }, k, 256);
    }).then(hex);
  }
  function lockState() { try { return JSON.parse(localStorage.getItem(LOCK) || "{}"); } catch (e) { return {}; } }
  function saveLock(s) { try { localStorage.setItem(LOCK, JSON.stringify(s)); } catch (e) {} }

  function show() {
    if (document.getElementById("rs-gate")) return;
    var g = document.createElement("div");
    g.id = "rs-gate";
    g.innerHTML =
      '<form autocomplete="off"><div class="t">SEOUL FOREST</div><h1>서울숲, 머무는 숲</h1>' +
      "<p>비밀번호를 입력해야 대시보드가 열려요</p>" +
      '<input type="password" inputmode="numeric" maxlength="12" aria-label="비밀번호" autofocus>' +
      '<button type="submit">열기</button><div class="e" role="alert"></div></form>';
    document.body.appendChild(g);
    var f = g.querySelector("form"), i = g.querySelector("input"), e = g.querySelector(".e"), b = g.querySelector("button");
    var timer = null;
    function waitLeft() { var s = lockState(); return Math.max(0, Math.ceil(((s.until || 0) - Date.now()) / 1000)); }
    function tickLock() {
      var left = waitLeft();
      if (left > 0) { b.disabled = true; i.disabled = true; e.textContent = "여러 번 틀려서 " + left + "초 뒤에 다시 넣을 수 있어요"; timer = setTimeout(tickLock, 1000); }
      else { b.disabled = false; i.disabled = false; if (timer) { e.textContent = ""; timer = null; i.focus(); } }
    }
    tickLock(); i.focus();
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      if (waitLeft() > 0 || b.disabled) return;
      var v = i.value.trim(); if (!v) return;
      b.disabled = true; b.textContent = "확인 중…";
      derive(v).then(function (h) {
        b.textContent = "열기";
        if (h === HASH) {
          try { sessionStorage.setItem(KEY, HASH); } catch (x) {}
          saveLock({});
          unlock();
          return;
        }
        var s = lockState(); s.fails = (s.fails || 0) + 1;
        if (s.fails >= 5) { s.until = Date.now() + 30000 * Math.pow(2, Math.min(5, s.fails - 5)); }
        saveLock(s);
        b.disabled = false;
        e.textContent = "비밀번호가 맞지 않아요";
        i.value = ""; i.focus();
        g.classList.remove("shake"); void g.offsetWidth; g.classList.add("shake");
        tickLock();
      }).catch(function () { b.disabled = false; b.textContent = "열기"; e.textContent = "이 브라우저에서는 확인할 수 없어요(https 주소로 열어 주세요)"; });
    });
  }
  if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
})();
