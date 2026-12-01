/* 대시보드 입장 비밀번호 화면.
   - 한 번 맞히면 그 탭(세션)에서는 다시 묻지 않음 (sessionStorage).
   - 비밀번호는 SHA-256 해시로만 비교. 단, 정적 사이트(GitHub Pages)라 진짜 보안 장치가 아니라 "가림막" 수준임. */
(function () {
  var KEY = "rs_gate_v1";
  var HASH = "e264ef79df035c5fdca411bada273c40139ff966fdaee2c7b092cc54a9da673e";
  try { if (sessionStorage.getItem(KEY) === HASH) return; } catch (e) {}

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
    "#rs-gate .e{min-height:20px;margin-top:10px;font-size:13px;color:#ffd5cc}" +
    "#rs-gate.shake form{animation:rsk .35s}@keyframes rsk{25%{transform:translateX(-8px)}75%{transform:translateX(8px)}}";
  (document.head || root).appendChild(st);

  function sha256(s) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  }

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
    var f = g.querySelector("form"), i = g.querySelector("input"), e = g.querySelector(".e");
    i.focus();
    f.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var v = i.value;
      sha256(v.trim()).then(function (h) {
        if (h === HASH) {
          try { sessionStorage.setItem(KEY, HASH); } catch (x) {}
          root.classList.remove("rs-locked");
          g.remove();
          window.dispatchEvent(new Event("resize"));
        } else {
          e.textContent = "비밀번호가 맞지 않아요";
          if (i.value === v) i.value = "";
          i.focus();
          g.classList.remove("shake"); void g.offsetWidth; g.classList.add("shake");
        }
      });
    });
  }
  if (document.body) show(); else document.addEventListener("DOMContentLoaded", show);
})();
