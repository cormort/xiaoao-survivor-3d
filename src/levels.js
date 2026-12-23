// 關卡資料：地圖、波次、首領、同門、場景。不依賴 three / DOM。起點一律是 (OX, OY) = (72, 74)
// 地圖格：0 石板 1 半石 2 草 36 土路 7 牆 26 樹林 37 房屋地基 50 懸崖
const N = 128, blank = t => new Array(N * N).fill(t);
const rect = (g, x0, y0, x1, y1, t) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) g[y * N + x] = t; };
const frame = (g, x0, y0, x1, y1, t) => { rect(g, x0, y0, x1, y0, t); rect(g, x0, y1, x1, y1, t); rect(g, x0, y0, x0, y1, t); rect(g, x1, y0, x1, y1, t); };

function hengshanMap() {
  const g = blank(26);
  rect(g, 25, 53, 89, 95, 37); frame(g, 24, 52, 90, 96, 7);
  rect(g, 30, 57, 84, 60, 0); rect(g, 30, 88, 84, 91, 0);      // 北巷、南巷
  rect(g, 38, 64, 60, 84, 0); rect(g, 26, 70, 38, 77, 0);      // 市集、西街
  rect(g, 30, 60, 33, 70, 0); rect(g, 30, 77, 33, 88, 0);      // 西側南北向小巷
  rect(g, 47, 60, 50, 64, 0); rect(g, 47, 84, 50, 88, 0); rect(g, 81, 60, 84, 64, 0);
  rect(g, 60, 72, 64, 76, 0); frame(g, 64, 65, 82, 83, 7); rect(g, 65, 66, 81, 82, 0); // 劉府
  rect(g, 64, 72, 64, 76, 0); rect(g, 71, 83, 75, 88, 0); rect(g, 81, 61, 84, 64, 0); rect(g, 77, 65, 80, 65, 7);
  return g;
}
// 房屋：在地基上貪心擺 4×3（或 3×4）格，剩下的空地種花木
export function houses(g) {
  const used = new Set(), out = [], free = (x, y, w, h) => { for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) { const i = (y + b) * N + x + a; if (g[i] !== 37 || used.has(i)) return false; } return true; };
  for (const [w, h] of [[4, 3], [3, 4]]) for (let y = 53; y < 96; y++) for (let x = 25; x < 90; x++) if (free(x, y, w, h)) { for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) used.add((y + b) * N + x + a); out.push([x + (w - 1) / 2, y + (h - 1) / 2, w === 3]); }
  const rest = []; g.forEach((t, i) => { if (t === 37 && !used.has(i)) rest.push([i % N, i / N | 0]); });
  return { list: out, rest };
}
function heimuMap() {
  const g = blank(50);
  rect(g, 64, 66, 81, 82, 0);                                   // 迎客台（起點）
  for (let y = 58; y <= 90; y++) for (let x = 28; x <= 60; x++) if (Math.max(Math.abs(x - 44), Math.abs(y - 74)) <= 16 && Math.abs(x - 44) + Math.abs(y - 74) <= 23) g[y * N + x] = 0; // 日月壇
  rect(g, 59, 72, 65, 76, 0); rect(g, 20, 71, 29, 76, 0);       // 東橋、西棧道
  rect(g, 41, 53, 47, 59, 0); rect(g, 34, 42, 56, 54, 0);       // 成德殿前
  rect(g, 41, 89, 47, 93, 0); rect(g, 36, 92, 54, 102, 0);      // 南台
  rect(g, 68, 48, 72, 67, 0); rect(g, 55, 48, 72, 52, 0);       // 北側棧道
  rect(g, 68, 81, 72, 99, 0); rect(g, 53, 95, 72, 99, 0);       // 南側棧道
  return g;
}

const LEVEL_WAVES = {
  huashan: [
    { t: 0, rate: 1.4, cap: 32, mix: { brown: 1 } }, { t: 50, rate: 1.7, cap: 48, mix: { brown: 4, green: 1 } }, { t: 110, rate: 2.2, cap: 70, mix: { brown: 4, green: 2, archer: 1 } }, { t: 200, rate: 2.8, cap: 95, mix: { brown: 4, green: 3, archer: 1.4 } },
    { t: 270, rate: 3.8, cap: 120, mix: { brown: 4, green: 3, archer: 1.5, gray: 1 } }, { t: 390, rate: 5.2, cap: 150, mix: { brown: 3, green: 4, archer: 2, gray: 2 } }, { t: 480, rate: 6.6, cap: 190, mix: { brown: 3, green: 4, archer: 2, gray: 3 } }],
  hengshan: [
    { t: 0, rate: 1.4, cap: 32, mix: { brown: 1 } }, { t: 50, rate: 1.8, cap: 48, mix: { brown: 4, green: 1.5 } }, { t: 110, rate: 2.3, cap: 70, mix: { brown: 4, green: 3, archer: 1 } }, { t: 200, rate: 3.0, cap: 100, mix: { brown: 3, green: 3, archer: 2, gray: .5 } },
    { t: 270, rate: 4.0, cap: 125, mix: { brown: 3, green: 3, archer: 2, gray: 1.2 } }, { t: 390, rate: 5.4, cap: 155, mix: { brown: 2, green: 4, archer: 2, gray: 2 } }, { t: 480, rate: 6.8, cap: 195, mix: { brown: 2, green: 4, archer: 2.5, gray: 3 } }],
  heimu: [
    { t: 0, rate: 1.6, cap: 36, mix: { brown: 4, green: 2 } }, { t: 50, rate: 2.0, cap: 55, mix: { brown: 3, green: 3 } }, { t: 110, rate: 2.5, cap: 78, mix: { brown: 3, green: 3, archer: 1, gray: .5 } }, { t: 200, rate: 3.2, cap: 105, mix: { brown: 2, green: 4, archer: 1.5, gray: 1 } },
    { t: 270, rate: 4.2, cap: 130, mix: { brown: 2, green: 4, archer: 2, gray: 1.6 } }, { t: 390, rate: 5.6, cap: 160, mix: { brown: 1, green: 4, archer: 2, gray: 2.6 } }, { t: 480, rate: 7.0, cap: 200, mix: { brown: 1, green: 4, archer: 2.5, gray: 3.6 } }],
};

// 固定擺設：[模型, 格 x, 格 y, 轉向, 碰撞半徑, 縮放]。畫面與碰撞共用；沒有半徑就不擋人，gate、pavilion、stall 的形狀見 sim.js 的 SHAPES
const at = (n, list, yaw, r, s) => list.map(([x, y]) => [n, x, y, yaw(x), r, s]), still = () => 0, byX = x => x, H = Math.PI / 2;
const PROPS = {
  huashan: [
    ['hall', 73, 64.6, 0], ['pavilion', 68, 61.7, 0], ['gate', 28, 73.5, H],
    ...at('stone_lamp', [[69, 68.1], [77, 68.1], [69, 75], [76.6, 75], [66.6, 72.4], [66.6, 74.7], [69.1, 84], [80, 84]], still, .3),
    ['dummy', 71, 82, .4, .25], ['dummy', 73.5, 83, 1.2, .25], ['dummy', 76, 81.8, 2, .25], ['rack', 72, 79.2, 0, .5], ['rack', 74, 79.2, 0, .5],
    ...at('jar', [[79.9, 77.1], [80.2, 77.6], [79.4, 77]], byX, .3), ['jar', 69.3, 62.6, 0, .3], ['jar', 69.5, 62.1, 1, .3],
  ],
  hengshan: [
    ['hall', 73, 67.3, 0], ['gate', 28, 73.5, H], ['basin', 73, 70.6, 0, .55],
    ...at('table', [[68, 69.5], [78, 69.5], [68, 78.5], [78, 78.5], [73, 80]], byX, .9),
    ...at('lantern_post', [[70, 69.2], [76, 69.2], [66, 82], [80, 82], [70.4, 85], [75.6, 85], [61, 71.6], [61, 76.4], [39, 65], [59, 65], [39, 83], [59, 83], [49, 74], [36, 69.7], [36, 77.4], [31.5, 57], [46, 57], [62, 57], [76, 57], [31.5, 91], [46, 91], [62, 91], [78, 91]], x => x * 2.3, .22),
    ...[[43, 64.6, 0], [46, 64.6, 0], [53, 64.6, 0], [56, 64.6, 0], [38.7, 69, H], [38.7, 80, H], [59.4, 68, -H], [59.4, 80, -H], [43, 83.4, Math.PI], [54, 83.4, Math.PI], [56, 60.4, Math.PI], [68, 60.4, Math.PI], [40, 87.6, 0], [66, 87.6, 0]].map(q => ['stall', ...q]),
    ...at('jar', [[52, 81], [52.6, 81.5], [53.2, 82]], byX, .3),
  ],
  heimu: [
    ['palace', 44.5, 43.2, 0], ['gate', 28.6, 73.5, H, 0, 1.15], ['gate', 62, 74, H, 0, 1.15],
    ...at('pillar', [[36, 66], [52, 66], [36, 82], [52, 82], [38, 48], [51, 48]], still, .75),
    ...at('brazier', [[44, 74], [66, 68], [66, 80], [80, 68], [80, 80], [32, 71], [32, 77], [41, 60.5], [47, 60.5], [41, 87.5], [47, 87.5], [36, 46], [54, 46], [38, 93], [52, 94]], byX, .6),
    ...at('banner', [[69, 67], [77, 67], [39, 60.6], [49, 60.6], [41, 46.2], [48, 46.2], [37, 101], [45, 101.4], [57, 70], [57, 78]], still, .25),
    ...at('deadtree', [[65, 81.6], [81, 74.5], [35, 53], [55.5, 44], [53, 101.4], [30, 80], [58, 66]], byX, .3, 1.2),
  ],
};

export const LEVELS = {
  huashan: {
    name: '華山', sub: '十分鐘，三位強敵，一條下山的路。', intro: '嵩山黨羽殺上華山', exitName: '山門', exitMsg: '前往西側山門下山', win: '拜別華山', stay: '留在華山', letter: '搜得嵩山密函，可回稟師父', endlessMsg: '嵩山餘黨仍源源而來',
    hp: 1, dmg: 1, waves: LEVEL_WAVES.huashan, bosses: [[180, 'boss_yu'], [360, 'boss_tian'], [540, 'boss_zuo']],
    npcs: { yue_buqun: [72, 71, 0], ning_zhongze: [74, 72, -.5], yue_lingshan: [70, 72, .5], lu_dayou: [68, 63, .3] }, chest: [76, 78], exit: [28, 73.5],
    grid: base => { const g = base.slice(); rect(g, 66, 61, 70, 64, 2); return g; }, // 陸大有的涼亭（原版座標在樹林裡，挖一小塊空地）
    blocks: [[71, 64, 75, 65]], lamps: [[73, 66.4, 2.6], [69, 68.1, 1.2], [76.6, 75, 1.2], [68, 62.4, 2]], stone: '#ffffff', hills: '#6d8b8a',
    day: [[0, '#fff0d2', 2.7, '#d4e6ff', '#7d8a5e', 1.45, '#c3d8d8', 0], [250, '#ffe2b0', 2.7, '#d8dcf0', '#7d7a58', 1.35, '#d8d2b8', 0], [360, '#ffa562', 2.6, '#d3a9b9', '#63504c', 1.15, '#d9987a', .45], [470, '#a5b7ff', 2.1, '#7286cc', '#363d5c', 1.6, '#28325a', 1]],
  },
  hengshan: {
    name: '衡山城', music: 'hengshan', sub: '金盆洗手之日，嵩山派封了整座城。', intro: '嵩山弟子湧入衡山城', exitName: '城門', exitMsg: '前往西側城門出城', win: '月夜出城', stay: '留在衡山', letter: '搜得五嶽令旗，可回稟師父', endlessMsg: '城中嵩山弟子越聚越多',
    hp: 1.12, dmg: 1.05, waves: LEVEL_WAVES.hengshan, bosses: [[180, 'boss_tian'], [360, 'boss_ding'], [540, 'boss_fei']], bossHp: { boss_tian: .24 },
    npcs: { yue_buqun: [71, 71, .3], ning_zhongze: [75, 71, -.3], yue_lingshan: [67, 75, .6], lu_dayou: [54, 81, -2.4] }, chest: [82, 58.5], exit: [28, 73.5],
    grid: hengshanMap, blocks: [[70, 66, 76, 67]], lamps: [[73, 69.4, 2.6], [49, 74, 3], [41, 67, 2.6], [57, 81, 2.6]], stone: '#e6dccb', hills: '#3d4a6a', tint: { brown: '#ffe0a0', green: '#ffd27a' },
    day: [[0, '#ffb070', 2.5, '#c9a5c0', '#6a5548', 1.3, '#c98a78', .55], [150, '#c9a0c0', 2.1, '#8f86c4', '#4a4460', 1.45, '#6a5a86', .85], [270, '#a5b7ff', 2.1, '#7286cc', '#3a3d5c', 1.6, '#26305a', 1], [540, '#b8c4ff', 2.2, '#6a7ac8', '#40365a', 1.6, '#221f48', 1]],
  },
  heimu: {
    name: '黑木崖', music: 'heimu', sub: '懸崖之上，千秋萬載，一統江湖。', intro: '日月教眾圍上迎客台', exitName: '下崖', exitMsg: '前往西側棧道下崖', win: '笑傲江湖', stay: '留在黑木崖', letter: '取得黑木令，日月壇守備已亂', endlessMsg: '教眾仍自四面八方而來',
    hp: 1.25, dmg: 1.2, waves: LEVEL_WAVES.heimu, bosses: [[180, 'boss_shangguan'], [360, 'boss_dongfang'], [540, 'boss_ren']],
    npcs: { yingying: [73, 69, -.2], lu_dayou: [40, 99, .4] }, chest: [52, 100], exit: [22.5, 73.5],
    grid: heimuMap, blocks: [[41, 42, 48, 44]], lamps: [[67, 69, 2], [44, 74, 3], [38, 50, 2], [48, 96, 2]], stone: '#94949f', hills: '#4a3f5c', tint: { brown: '#b98a9a', green: '#e08a8a', gray: '#b0a0c0', archer: '#d0a0b8' },
    day: [[0, '#ffd9c8', 2.4, '#b9aed8', '#54485e', 1.35, '#a896ae', .35], [250, '#ffb890', 2.4, '#b094c0', '#54404e', 1.3, '#a87a86', .55], [400, '#ffb08c', 2.3, '#9a90cc', '#3c3450', 1.45, '#6e5070', .85], [540, '#bdb8ff', 2.2, '#7f7cd0', '#38325a', 1.6, '#2e2850', 1]],
  },
};
for (const k in LEVELS) { LEVELS[k].id = k; LEVELS[k].props = PROPS[k]; }
export const ORDER = Object.keys(LEVELS);
export const mapOf = (L, base) => ({ w: N, h: N, grid: L.grid(base), blocks: L.blocks, props: L.props, chest: L.chest, npcs: L.npcs });
