// 幀率控制：遊戲與捏人頁共用，免得靜止畫面也全速重畫、電腦發燙
// gap() 回傳兩幀最少隔幾毫秒；視窗不在前景時停畫，只呼叫 rest（有滑過或改大小會短暫恢復）
export const FAST = 9.5, SLOW = 28; // 120Hz 螢幕約 60 與 30 幀；60～100Hz 螢幕的 FAST 照原速，免得忽快忽慢
export function pace(draw, gap, rest) {
  let away = false, until = 0, drawn = -1e9;
  const wake = () => until = performance.now() + 1500;
  addEventListener('blur', () => away = true); addEventListener('focus', () => away = false);
  document.addEventListener('visibilitychange', wake);
  for (const t of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'resize']) addEventListener(t, wake, { passive: true });
  const loop = now => {
    requestAnimationFrame(loop);
    if (away && now > until) return void rest?.(now);
    if (now - drawn < gap(now < until)) return;
    drawn = now; draw(now);
  };
  requestAnimationFrame(loop);
}
