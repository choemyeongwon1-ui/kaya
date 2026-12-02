/* 대시보드 입장 비밀번호 화면 — 2026-12-02 팀 요청으로 껐음(누구나 바로 열림).
   다시 켜려면 git 기록에서 이전 gate.js를 되살리면 됨. 페이지마다 이 파일을 부르는 <script>는 그대로 둠(원래 대시보드 HTML을 건드리지 않으려고). */
(function () {
  try { sessionStorage.removeItem("rs_gate_v1"); } catch (e) {}
  document.documentElement.classList.remove("rs-locked");
})();
