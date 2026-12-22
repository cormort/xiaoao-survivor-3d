// 載入失敗時畫面上的說明。遊戲（game.js）與捏人頁面（maker.js）共用
export function showFail(e) {
  const t = document.querySelector('#load > :first-child');
  if (t) { t.style.cssText = 'white-space: pre-line; padding: 0 24px; line-height: 1.6;'; t.textContent = /WebGL/i.test(e.message) ? '瀏覽器的 3D 功能被關閉了\n請完全結束瀏覽器，再重新打開（Mac 按 Cmd + Q）\n還是不行，就到瀏覽器設定打開「圖形加速」' : '載入失敗：' + e.message; }
  throw e;
}
