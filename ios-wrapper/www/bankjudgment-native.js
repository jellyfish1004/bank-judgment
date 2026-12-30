/*!
 * bankjudgment-native.js — 「통장심판(BANK JUDGMENT)」 iOS(Capacitor) 네이티브 다듬기 브리지 · v1.0.0
 *
 * · github.io 웹앱(브라우저)에서는 아무 일도 하지 않는다 (Capacitor.isNativePlatform() === false).
 * · iOS 앱(com.anna.bankjudgment)에서만 아래를 얹는다. 앱 본체(index.html)는 이 파일이 없어도 동작한다:
 *   1) 상태 표시줄: 검정 배경 위 흰 글자 (StatusBar Style.DARK) · 상단 오버레이
 *   2) 햅틱: 탭·저승사자 선택·문항 선택·칩·버튼(공유 카드·카카오톡 공유·월 이동 포함)에 가벼운 진동
 *   3) 상태 표시줄 탭 → 맨 위로 스크롤
 *   4) 디버그 표시 (window.__bankJudgmentNative)
 *
 * Apple 로그인·클라우드 백업은 bankjudgment-cloud.js(window.BankJudgmentCloud)가 담당한다.
 * 모든 브리지는 플러그인이 없거나 실패하면 조용히 비활성 상태로 남는다(가짜 성공 없음).
 */
(function () {
  'use strict';

  var Cap = window.Capacitor;
  var isNative = !!(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());
  if (!isNative) return; // 일반 브라우저(github.io)에서는 no-op

  var P = Cap.Plugins || {};
  var Haptics = P.Haptics || null;
  var StatusBar = P.StatusBar || null;

  try { document.documentElement.setAttribute('data-bankjudgment-native', '1'); } catch (e) { /* ignore */ }

  /* ---------- 1) 상태 표시줄 ---------- */
  function applyStatusBar() {
    if (!StatusBar) return;
    try { StatusBar.setStyle({ style: 'DARK' }); } catch (e) { /* ignore */ } // DARK = 어두운 배경 위 밝은 글자
    try { StatusBar.setOverlaysWebView({ overlay: true }); } catch (e) { /* ignore */ }
  }
  applyStatusBar();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) applyStatusBar(); });
  window.addEventListener('statusTap', function () {
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { try { window.scrollTo(0, 0); } catch (e2) { /* ignore */ } }
  });

  /* ---------- 2) 햅틱 ---------- */
  function impact(style) { if (Haptics) { try { Haptics.impact({ style: style }); } catch (e) { /* ignore */ } } }
  function tick() { if (Haptics) { try { Haptics.selectionChanged(); } catch (e) { /* ignore */ } } }
  function notify(type) { if (Haptics) { try { Haptics.notification({ type: type }); } catch (e) { /* ignore */ } } }

  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('.tab, .pick-card, .q-opt, .chip, .wc-chip, .seg-btn, .sheet-opt') : null;
    if (el) { tick(); return; }
    var b = e.target && e.target.closest ? e.target.closest('#btn-start, #btn-save, #btn-buy, #welcome-apple, #welcome-local-btn, #btn-select-start, .wc-apply, #btn-share-verdict, #btn-kakao-verdict, #o-share, #o-kakao, #btn-report-share, #rpt-prev, #rpt-next') : null;
    if (!b) return;
    if (b.id === 'btn-save') { impact('MEDIUM'); notify('SUCCESS'); }
    else if (b.id === 'btn-buy') { impact('HEAVY'); }
    else { impact('LIGHT'); }
  }, false);

  /* ---------- 3) 디버그 표시 ---------- */
  try {
    window.__bankJudgmentNative = {
      version: '1.0.0',
      plugins: Object.keys(P),
      haptics: !!Haptics,
      statusBar: !!StatusBar
    };
  } catch (e) { /* ignore */ }
})();
