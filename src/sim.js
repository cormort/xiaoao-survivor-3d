import { LEVELS } from './levels.js';
// 遊戲邏輯：不依賴 three / DOM，可在 Node 直接模擬（見 check.mjs）。座標單位＝公尺，1 地圖格 = 2m。
export const CELL = 2, OX = 72, OY = 74;
export const t2w = (tx, ty) => [(tx - OX) * CELL, (ty - OY) * CELL];
const w2t = v => Math.round(v / CELL);
const TAU = Math.PI * 2, hyp = (x, z) => Math.sqrt(x * x + z * z), clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const keep = (arr, fn) => { let w = 0; for (let i = 0; i < arr.length; i++) if (fn(arr[i])) arr[w++] = arr[i]; arr.length = w; };

// ── 資料表 ──────────────────────────────────────────────────────────
export const HEROES = {
  linghu: { name: '令狐沖', title: '華山首徒', weapon: 'sword', hp: 110, spd: 5.4, crit: .12, desc: '起手「華山劍法」，會心率 +12%', ult: '總訣式', ultDesc: '九劍齊出，斬盡周身之敵' },
  yingying: { name: '任盈盈', title: '日月神教聖姑', weapon: 'qin', hp: 125, spd: 5.2, crit: .04, area: .15, desc: '起手「清心琴音」，招式範圍 +15%', ult: '清心普善咒', ultDesc: '回復四成氣血，定身群敵' },
  dongfang: { name: '東方不敗', title: '日月神教教主', weapon: 'needle', hp: 95, spd: 6.1, crit: .06, desc: '起手「葵花神針」，身法奇快、氣血偏低', ult: '葵花亂舞', ultDesc: '化作紅影，瞬殺十六名敵人' },
};
export const WEAPONS = {
  sword: { name: '華山劍法', glyph: '劍', desc: '向最近之敵揮出穿透劍氣', evo: '紫霞神劍', evoDesc: '紫霞劍氣貫穿全場，並引天劍轟落', need: 'dmg' },
  array: { name: '萬花劍陣', glyph: '陣', desc: '飛劍環身旋轉，絞殺近敵', evo: '太極萬劍圖', evoDesc: '雙重劍環化作太極，將敵人捲入', need: 'pick' },
  dugu: { name: '獨孤九劍', glyph: '獨', desc: '劍影四散，自動追擊破綻', evo: '水墨黑龍', evoDesc: '墨龍破空而出，貫穿整片戰場', need: 'crit' },
  needle: { name: '葵花神針', glyph: '針', desc: '極速射出繡花針', evo: '天羅地網', evoDesc: '針如暴雨，中者行動遲緩', need: 'spd' },
  qin: { name: '清心琴音', glyph: '琴', desc: '音波向外震盪，擊退敵人', evo: '笑傲江湖曲', evoDesc: '琴簫合鳴，震暈敵人並回復氣血', need: 'area' },
  wine: { name: '猴兒烈酒', glyph: '酒', desc: '擲出酒葫蘆，燃起火海', evo: '醉仙火海', evoDesc: '烈焰連天，灼燒並拖慢敵人', need: 'hp' },
};
export const PASSIVES = {
  dmg: { name: '紫霞神功', glyph: '霞', desc: '所有傷害 +12%' },
  pick: { name: '吸星引氣', glyph: '引', desc: '拾取範圍 +35%，修為 +6%' },
  crit: { name: '洞察破綻', glyph: '破', desc: '會心率 +8%，會心傷害 +10%' },
  spd: { name: '凌波輕功', glyph: '輕', desc: '移動 +7%，輕功冷卻 −8%' },
  area: { name: '內勁外放', glyph: '勁', desc: '招式範圍 +12%，出招加快 4%' },
  hp: { name: '金剛體魄', glyph: '體', desc: '氣血上限 +22，每秒回復 +0.4' },
};
export const META = {
  dmg: { name: '外功根基', desc: '傷害 +5%', max: 5 }, hp: { name: '強身健體', desc: '氣血 +12', max: 5 },
  spd: { name: '身法修練', desc: '移動 +3%', max: 5 }, luck: { name: '財運亨通', desc: '銀兩 +15%', max: 5 }, reroll: { name: '武學悟性', desc: '重擲次數 +1', max: 3 },
};
export const metaCost = lv => Math.round(40 * (lv + 1) ** 1.4);
export const MAX_LV = 5, SLOTS = 4;

export const FOES = {
  brown: { hp: 26, spd: 3.1, r: .42, dmg: 8, xp: 1 },
  green: { hp: 46, spd: 3.3, r: .42, dmg: 12, xp: 2 },
  archer: { hp: 34, spd: 3.0, r: .42, dmg: 9, xp: 2 },
  gray: { hp: 135, spd: 2.3, r: .6, dmg: 18, xp: 4, scale: 1.18, heavy: .35 },
  boss_yu: { name: '余滄海', title: '青城派掌門', hp: 2800, spd: 3.4, r: .8, dmg: 13, xp: 60, scale: 1.7, heavy: 0, boss: ['lunge3', 'rain', 'fan'] },
  boss_tian: { name: '田伯光', title: '萬里獨行', hp: 13000, spd: 4.7, r: .8, dmg: 19, xp: 90, scale: 1.7, heavy: 0, boss: ['lunge3', 'ring', 'spin'] },
  boss_ding: { name: '丁勉', title: '嵩山派托塔手', hp: 15000, spd: 3.3, r: .95, dmg: 21, xp: 90, scale: 1.85, heavy: 0, boss: ['quake', 'lunge3', 'palm'] },
  boss_fei: { name: '費彬', title: '嵩山派大嵩陽手', hp: 50000, spd: 4.0, r: .85, dmg: 25, xp: 150, scale: 1.9, heavy: 0, boss: ['fissure', 'palm', 'radial', 'summon', 'quake'] },
  boss_shangguan: { name: '上官雲', title: '日月教鵰俠', hp: 3000, spd: 4.2, r: .8, dmg: 14, xp: 60, scale: 1.7, heavy: 0, boss: ['lunge3', 'whirl', 'spin'] },
  boss_dongfang: { name: '東方不敗', title: '日月神教教主', model: 'dongfang', hp: 16000, spd: 5.2, r: .75, dmg: 20, xp: 90, scale: 1.7, heavy: 0, boss: ['blink3', 'whirl', 'fan'] },
  boss_ren: { name: '任我行', title: '日月神教前教主', hp: 56000, spd: 4.0, r: .95, dmg: 26, xp: 150, scale: 2.0, heavy: 0, boss: ['absorb', 'fissure', 'cross', 'ring', 'summon'] },
  boss_zuo: { name: '左冷禪', title: '嵩山派掌門', hp: 46000, spd: 3.8, r: .95, dmg: 24, xp: 150, scale: 2.0, heavy: 0, boss: ['palm', 'cross', 'ring', 'summon', 'radial'] },
};

// ── 世界：碰撞與流場 ────────────────────────────────────────────────
const isWall = t => (t >= 7 && t <= 24) || (t >= 27 && t <= 33);
const SHAPES = {
  gate: (yaw, s) => [-3, -1.7, 1.7, 3].map(d => [0, d * s, .4]),
  pavilion: () => [[0, 0, .5], [1, 1, .2], [1, -1, .2], [-1, 1, .2], [-1, -1, .2]],
  stall: yaw => [-.8, 0, .8].map(k => [Math.cos(yaw) * k, -Math.sin(yaw) * k, .5]),
};
export function makeWorld(map) {
  const { w, h } = map, g = map.grid.slice(), I = (x, y) => y * w + x;
  const solid = new Uint8Array(w * h), wall = new Uint8Array(w * h), reach = new Uint8Array(w * h);
  g.forEach((t, i) => { if (isWall(t)) wall[i] = 1; else if (t === 26 || t === 50 || t === 35 || t === 37 || t === 25 || t === 34) solid[i] = 1; });
  const boxes = Array.from({ length: w * h }, () => []), circles = Array.from({ length: w * h }, () => []);
  for (const [x0, y0, x1, y1] of map.blocks || []) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) solid[I(x, y)] = 2; // 大殿
  // 由起點淹沒：到不了的空格視為樹林外（實心）
  const st = [I(OX, OY)]; reach[st[0]] = 1;
  while (st.length) {
    const c = st.pop(), x = c % w, y = c / w | 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = x + a, Y = y + b, n = I(X, Y);
      if (X < 5 || Y < 1 || X >= w - 1 || Y >= h - 1 || reach[n] || solid[n] || wall[n]) continue;
      reach[n] = 1; st.push(n);
    }
  }
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = I(x, y), [cx, cz] = t2w(x, y);
    if (wall[i]) {
      const T = .26;
      boxes[i].push([cx - .3, cz - .3, cx + .3, cz + .3]);
      for (const [a, b] of DIRS) {
        const nx = x + a, ny = y + b;
        if (nx >= 0 && nx < w && ny >= 0 && ny < h && wall[I(nx, ny)])
          boxes[i].push([cx + Math.min(0, a) - (a ? 0 : T), cz + Math.min(0, b) - (b ? 0 : T), cx + Math.max(0, a) + (a ? 0 : T), cz + Math.max(0, b) + (b ? 0 : T)]);
      }
    } else if (!reach[i]) { solid[i] ||= 1; boxes[i].push([cx - 1, cz - 1, cx + 1, cz + 1]); }
  }
  const addCircle = (x, z, r) => {
    const c = [x, z, r], x0 = Math.max(0, w2t(x - r) + OX), x1 = Math.min(w - 1, w2t(x + r) + OX), y0 = Math.max(0, w2t(z - r) + OY), y1 = Math.min(h - 1, w2t(z + r) + OY);
    for (let y = y0; y <= y1; y++) for (let gx = x0; gx <= x1; gx++) circles[I(gx, y)].push(c);
  };
  // 擺設、寶箱、同門的碰撞圓：props 的第五欄是半徑，形狀特別的列在 SHAPES（相對位置與半徑）
  for (const [n, tx, ty, yaw, r, s = 1] of map.props || []) {
    const [x, z] = t2w(tx, ty);
    if (SHAPES[n]) for (const [a, b, q] of SHAPES[n](yaw, s)) addCircle(x + a, z + b, q); else if (r) addCircle(x, z, r);
  }
  if (map.chest) addCircle(...t2w(...map.chest), .45);
  for (const k in map.npcs) addCircle(...t2w(...map.npcs[k]), .35);
  function collide(p, r) {
    let hit = false;
    const r2 = r * r, tx = w2t(p.x) + OX, ty = w2t(p.z) + OY;
    const x0 = Math.max(0, tx - 1), x1 = Math.min(w - 1, tx + 1), y0 = Math.max(0, ty - 1), y1 = Math.min(h - 1, ty + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const idx = I(x, y), bs = boxes[idx];
      for (let i = 0; i < bs.length; i++) {
        const b = bs[i], qx = clamp(p.x, b[0], b[2]), qz = clamp(p.z, b[1], b[3]), dx = p.x - qx, dz = p.z - qz, d2 = dx * dx + dz * dz;
        if (d2 >= r2) continue;
        hit = true;
        if (d2 > 1e-12) { const inv = r / Math.sqrt(d2); p.x = qx + dx * inv; p.z = qz + dz * inv; }
        else { // 圓心陷入：從最近的邊推出
          const l = p.x - b[0], ri = b[2] - p.x, t = p.z - b[1], bo = b[3] - p.z;
          if (l <= ri && l <= t && l <= bo) p.x = b[0] - r;
          else if (ri <= t && ri <= bo) p.x = b[2] + r;
          else if (t <= bo) p.z = b[1] - r;
          else p.z = b[3] + r;
        }
      }
      const cs = circles[idx];
      for (let i = 0; i < cs.length; i++) {
        const c = cs[i], dx = p.x - c[0], dz = p.z - c[1], rr = r + c[2], d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-12) { const inv = rr / Math.sqrt(d2); p.x = c[0] + dx * inv; p.z = c[1] + dz * inv; hit = true; }
      }
    }
    return hit;
  }
  const blockedTile = (x, y) => x < 0 || y < 0 || x >= w || y >= h || !reach[I(x, y)];
  const blockedAt = (x, z) => blockedTile(w2t(x) + OX, w2t(z) + OY);
  function los(ax, az, bx, bz) {
    const n = Math.ceil(hyp(bx - ax, bz - az) / .8);
    for (let i = 1; i < n; i++) { const k = i / n; if (blockedAt(ax + (bx - ax) * k, az + (bz - az) * k)) return false; }
    return true;
  }
  const flow = new Int16Array(w * h).fill(-1), bfsQ = new Int32Array(w * h), ring = [];
  function reflow(px, pz, max = 34) {
    flow.fill(-1); ring.length = 0;
    let tx = w2t(px) + OX, ty = w2t(pz) + OY;
    if (blockedTile(tx, ty)) { // 站在牆格的邊上：取同側的空格
      let bd2 = 1e18, bx = -1, by = -1;
      for (let y = ty - 1; y <= ty + 1; y++) for (let x = tx - 1; x <= tx + 1; x++) {
        if (blockedTile(x, y)) continue;
        const [cx, cz] = t2w(x, y), dx = cx - px, dz = cz - pz, d2 = dx * dx + dz * dz; if (d2 < bd2) { bd2 = d2; bx = x; by = y; }
      }
      if (bx < 0) return; tx = bx; ty = by;
    }
    let head = 0, tail = 0;
    const start = I(tx, ty); flow[start] = 0; bfsQ[tail++] = start;
    while (head < tail) {
      const c = bfsQ[head++], d = flow[c];
      if (d >= max) continue;
      const x = c % w, y = c / w | 0, nd = d + 1;
      for (let k = 0; k < 4; k++) {
        const nx = x + DIRS[k][0], ny = y + DIRS[k][1];
        if (blockedTile(nx, ny)) continue;
        const n = I(nx, ny);
        if (flow[n] < 0) { flow[n] = nd; bfsQ[tail++] = n; if (nd >= 7 && nd <= 15) ring.push(n); }
      }
    }
  }
  function follow(x, z) { // 回傳下一個目標點
    const tx = w2t(x) + OX, ty = w2t(z) + OY; let bx = -1, by = -1, bv = blockedTile(tx, ty) || flow[I(tx, ty)] < 0 ? 1e9 : flow[I(tx, ty)];
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      if ((!a && !b) || blockedTile(tx + a, ty + b)) continue;
      if (a && b && (blockedTile(tx + a, ty) || blockedTile(tx, ty + b))) continue;
      const v = flow[I(tx + a, ty + b)]; if (v >= 0 && v < bv) { bv = v; bx = tx + a; by = ty + b; }
    }
    return bx >= 0 ? t2w(bx, by) : null;
  }
  const flowAt = (x, z) => { const tx = w2t(x) + OX, ty = w2t(z) + OY; return blockedTile(tx, ty) ? -1 : flow[I(tx, ty)]; };
  return { w, h, g, solid, wall, reach, I, addCircle, collide, blockedAt, los, reflow, follow, flowAt, ring: () => ring };
}

// ── 模擬本體 ────────────────────────────────────────────────────────
export function createSim({ world, hero = 'linghu', meta = {}, rng = Math.random, level = LEVELS.huashan }) {
  const WAVES = level.waves, BOSS_AT = level.bosses, LAST = BOSS_AT[BOSS_AT.length - 1];
  const H = HEROES[hero], M = k => meta[k] || 0;
  const rnd = (a = 1, b) => b === undefined ? rng() * a : a + rng() * (b - a), pickOne = a => a[rng() * a.length | 0];
  const S = {
    world, hero, level, t: 0, kills: 0, silver: 0, rage: 0, combo: 0, comboT: 0, bestCombo: 0, over: false, won: false, endless: false, exitOpen: false,
    pending: 0, rerolls: 1 + M('reroll'), slowmo: 0, events: [],
    p: { x: 0, z: 0, yaw: 0, hp: 0, lv: 1, xp: 0, inv: 0, dash: 0, dashCd: 0, dx: 0, dz: 0, moving: false, phase: 0, atk: 0, flash: 0, bonusHp: 0, slow: 0, ult: 0 },
    weapons: { [H.weapon]: { lv: 1, evo: false, t: .4 } }, passives: {},
    foes: [], shots: [], darts: [], zones: [], tele: [], gems: [], items: [], waves: [], dragons: [], strikes: [], orbit: 0, orbs: [],
  };
  const P = S.p, ev = (type, o = {}) => S.events.push({ type, ...o }), pv = k => S.passives[k] || 0;
  const st = S.stats = {};
  function recalc() {
    st.dmg = (1 + .12 * pv('dmg')) * (1 + .05 * M('dmg')); st.pick = 2.6 * (1 + .35 * pv('pick')); st.xp = 1 + .06 * pv('pick');
    st.crit = H.crit + .08 * pv('crit'); st.critDmg = 1.8 + .1 * pv('crit'); st.spd = H.spd * (1 + .07 * pv('spd')) * (1 + .03 * M('spd'));
    st.dashCd = 2.2 * (1 - .08 * pv('spd')); st.area = (1 + (H.area || 0)) * (1 + .12 * pv('area')); st.cd = 1 - .04 * pv('area');
    st.maxHp = H.hp + 22 * pv('hp') + 12 * M('hp') + P.bonusHp; st.regen = .4 * pv('hp');
  }
  recalc(); P.hp = st.maxHp;
  S.nextXp = () => Math.round(2.5 + P.lv * 4.2 + P.lv ** 1.75 * .75);
  const heal = v => { const a = Math.min(v, st.maxHp - P.hp); if (a > 0) { P.hp += a; if (a >= 1) ev('heal', { v: a }); } };
  S.heal = heal; S.addMaxHp = v => { P.bonusHp += v; recalc(); heal(v); };

  // 敵人網格（查詢鄰近，重複使用 bucket 避免每幀大量配置陣列）
  const hash = new Map(), pool = []; let poolN = 0;
  const hk = (x, z) => (Math.floor(x * .5) + 512) * 2048 + Math.floor(z * .5) + 512;
  function rehash() {
    hash.clear(); poolN = 0;
    for (let i = 0; i < S.foes.length; i++) {
      const e = S.foes[i]; if (e.dead) continue;
      const k = hk(e.x, e.z); let a = hash.get(k);
      if (!a) { a = pool[poolN] || (pool[poolN] = []); poolN++; a.length = 0; hash.set(k, a); }
      a.push(e);
    }
  }
  function near(x, z, r, fn) {
    const R = r + 1; // 最大敵人半徑 < 1
    const i0 = Math.floor((x - R) * .5), i1 = Math.floor((x + R) * .5), j0 = Math.floor((z - R) * .5), j1 = Math.floor((z + R) * .5);
    for (let i = i0; i <= i1; i++) {
      const row = (i + 512) * 2048 + 512;
      for (let j = j0; j <= j1; j++) {
        const a = hash.get(row + j);
        if (a) for (let k = 0; k < a.length; k++) {
          const e = a[k]; if (e.dead) continue;
          const dx = e.x - x, dz = e.z - z, rr = r + e.r;
          if (dx * dx + dz * dz < rr * rr) fn(e);
        }
      }
    }
  }
  const nearest = (x, z, max = 16, skip) => {
    let b = null, bd2 = max * max;
    for (let i = 0; i < S.foes.length; i++) {
      const e = S.foes[i]; if (e.dead || skip?.has(e)) continue;
      const dx = e.x - x, dz = e.z - z, d2 = dx * dx + dz * dz;
      if (d2 < bd2) { bd2 = d2; b = e; }
    }
    return b;
  };

  function hurtFoe(e, dmg, { kx = 0, kz = 0, kn = 0, src = '' } = {}) {
    if (e.dead) return;
    const crit = rng() < st.crit; let d = dmg * st.dmg * (crit ? st.critDmg : 1) * rnd(.9, 1.1);
    e.hp -= d; e.flash = 1;
    if (kn && !e.def.boss) { const l = hyp(kx, kz) || 1, m = kn * (e.def.heavy ?? 1) * (e.elite ? .4 : 1); e.kx += kx / l * m; e.kz += kz / l * m; }
    ev('hit', { x: e.x, z: e.z, v: d, crit, src, h: e.scale });
    if (e.hp <= 0) killFoe(e, kx, kz);
  }
  function killFoe(e, kx, kz) {
    e.dead = true; S.kills++; S.combo++; S.comboT = 3.2; S.bestCombo = Math.max(S.bestCombo, S.combo);
    S.rage = Math.min(100, S.rage + (e.def.boss ? 40 : e.elite ? 10 : 1.1));
    ev('death', { e, kx, kz });
    let xp = e.def.xp * (e.elite ? 8 : 1);
    const n = e.def.boss ? 14 : e.elite ? 4 : 1;
    for (let i = 0; i < n; i++) gem(e.x + (n > 1 ? rnd(-1.6, 1.6) : 0), e.z + (n > 1 ? rnd(-1.6, 1.6) : 0), xp / n);
    if (e.def.boss) {
      item('scroll', e.x, e.z); item('potion', e.x + 1, e.z); for (let i = 0; i < 8; i++) item('coin', e.x + rnd(-2, 2), e.z + rnd(-2, 2));
      ev('bossdown', { e }); S.slowmo = 1.2; S.tele.length = 0; S.darts.length = 0;
      if (e.type === LAST[1] && !S.endless) S.exitOpen = true;
    } else if (e.elite) { item('scroll', e.x, e.z); item('coin', e.x + .8, e.z); }
    else { const r = rng(); if (r < .012) item('potion', e.x, e.z); else if (r < .05) item('coin', e.x, e.z); else if (r < .054) item('magnet', e.x, e.z); }
  }
  function gem(x, z, v) { if (S.gems.length > 260) { S.gems[rng() * S.gems.length | 0].v += v; return; } S.gems.push({ x, z, v, pull: 0 }); }
  function item(kind, x, z) { const q = { x, z }; world.collide(q, .4); S.items.push({ kind, x: q.x, z: q.z, t: 0 }); }

  function hurtPlayer(d, from) {
    if (S.over || S.won) return false;
    if (P.dash > 0 || P.ult > 0) { // 輕功閃避：識破
      if (P.dash > 0 && !P.perfect) { P.perfect = true; S.slowmo = Math.max(S.slowmo, .45); S.rage = Math.min(100, S.rage + 12); P.dashCd *= .4; ev('perfect'); }
      return false;
    }
    if (P.inv > 0) return false;
    P.hp -= d; P.inv = .45; P.flash = 1; S.combo = 0; ev('hurt', { v: d });
    if (P.hp <= 0) { P.hp = 0; S.over = true; ev('over'); }
    return true;
  }

  // ── 生成 ──
  const hpScale = () => { const m = S.t / 60; return 1 + m * .34 + m * m * .085; };
  function spawn(type, x, z, elite) {
    const d = FOES[type], k = d.boss ? (level.bossHp?.[type] || 1) * (1 + (S.endless ? (S.t - 540) / 240 : 0)) : hpScale() * level.hp, hp = d.hp * k * (elite ? 7 : 1);
    const e = { type, def: d, x, z, y: 0, yaw: 0, hp, max: hp, r: d.r * (elite ? 1.35 : 1), scale: (d.scale || 1) * (elite ? 1.35 : 1), spd: d.spd * rnd(.92, 1.08) * (elite ? .95 : 1), dmg: d.dmg * (d.boss ? (level.bossHp?.[type] ? .8 : 1) : level.dmg) * (1 + S.t / 60 * .06) * (elite ? 1.4 : 1),
      elite, phase: rnd(9), moving: true, atk: 0, act: null, cd: rnd(.5, 2.5), flash: 0, slow: 0, stun: 0, kx: 0, kz: 0, see: false, seeT: rnd(.3), hitT: 0, born: .35 };
    world.collide(e, e.r); S.foes.push(e); return e;
  }
  function spawnTile() { const r = world.ring(); if (!r.length) return null; for (let i = 0; i < 6; i++) { const c = pickOne(r), [x, z] = t2w(c % world.w, c / world.w | 0); if (hyp(x - P.x, z - P.z) > 11.5) return [x + rnd(-.6, .6), z + rnd(-.6, .6)]; } return null; }
  function rollType(mix) { let s = 0; for (const k in mix) s += mix[k]; let r = rng() * s; for (const k in mix) if ((r -= mix[k]) < 0) return k; return 'brown'; }
  let spawnAcc = 0, bossIdx = 0, eliteT = 75, hordeT = 95, flowKey = '';
  function director(dt) {
    let W = WAVES[0]; for (const w of WAVES) if (S.t >= w.t) W = w;
    const boss = S.foes.some(e => e.def.boss), extra = S.endless ? 1 + (S.t - 540) / 400 : 1;
    spawnAcc += dt * W.rate * extra * (boss ? .55 : 1);
    while (spawnAcc >= 1) { spawnAcc--; if (S.foes.length < Math.min(230, W.cap * extra)) { const p = spawnTile(); if (p) spawn(rollType(W.mix), ...p); } }
    if ((eliteT -= dt) <= 0) { eliteT = 48; const p = spawnTile(); if (p) { spawn(rollType(W.mix), ...p, true); ev('elite'); } }
    if ((hordeT -= dt) <= 0) { hordeT = 75; ev('horde'); for (let i = 0; i < 16 + S.t / 22; i++) { const p = spawnTile(); if (p && S.foes.length < 230) spawn(rng() < .75 ? 'brown' : 'green', ...p); } }
    const nextT = bossIdx < BOSS_AT.length ? BOSS_AT[bossIdx][0] : S.endless ? LAST[0] + (bossIdx - BOSS_AT.length + 1) * 150 : Infinity;
    if (S.t >= nextT && !boss) { const p = spawnTile(); if (p) { const type = bossIdx < BOSS_AT.length ? BOSS_AT[bossIdx][1] : pickOne(BOSS_AT)[1]; bossIdx++; const e = spawn(type, ...p); e.cd = 2; ev('boss', { e }); } }
  }

  // ── 敵人行為 ──
  const tele = o => { S.tele.push({ t: 0, linger: .25, ...o }); };
  const dart = (x, z, a, spd, dmg, kind = 'dart') => S.darts.push({ x, z, a, vx: Math.sin(a) * spd, vz: Math.cos(a) * spd, dmg, life: 4, kind });
  const aim = e => Math.atan2(P.x - e.x, P.z - e.z);
  function bossCast(e, k) {
    const rage = e.hp < e.max * .5 ? .75 : 1; e.act = { k, t: 0, D: rage }; ev('cast', { e, k });
    const D = 1.0 * rage;
    if (k === 'palm') { for (let i = 0; i < 3; i++) tele({ kind: 'circle', follow: i * .55, x: P.x, z: P.z, r: 3.2, delay: D + i * .55, dmg: e.dmg * 1.3, big: true }); e.act.end = D + 1.4; }
    if (k === 'rain') { for (let i = 0; i < 12; i++) tele({ kind: 'circle', x: P.x + (i ? rnd(-6, 6) : 0), z: P.z + (i ? rnd(-6, 6) : 0), r: 1.7, delay: D + i * .1, dmg: e.dmg }); e.act.end = D + 1; }
    if (k === 'fan') { e.act.end = 1.6; e.act.fire = [.6 * rage, 1.1 * rage]; }
    if (k === 'radial') { e.act.end = 2; e.act.fire = [.7 * rage, 1.1 * rage, 1.5 * rage]; }
    if (k === 'ring') { tele({ kind: 'ring', own: e, x: e.x, z: e.z, r: 11, delay: D, dmg: e.dmg, speed: 8.5, linger: 1.4 }); if (rage < 1) tele({ kind: 'ring', own: e, x: e.x, z: e.z, r: 11, delay: D + .7, dmg: e.dmg, speed: 8.5, linger: 1.4 }); e.act.end = D + .8; }
    if (k === 'spin') { tele({ kind: 'circle', own: e, x: e.x, z: e.z, r: 4.2, delay: D, dmg: e.dmg * 1.2, big: true }); e.act.end = D + .5; }
    if (k === 'cross') { const a = aim(e); for (let i = 0; i < 4; i++) tele({ kind: 'line', x: P.x - Math.sin(a + i * Math.PI / 4) * 9, z: P.z - Math.cos(a + i * Math.PI / 4) * 9, yaw: a + i * Math.PI / 4, len: 18, w: 1.5, delay: D + i * .22, dmg: e.dmg, slow: 1.2 }); e.act.end = D + 1; }
    if (k === 'summon') { for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, q = { x: e.x + Math.sin(a) * 2.6, z: e.z + Math.cos(a) * 2.6 }; if (!world.blockedAt(q.x, q.z)) spawn(pickOne(['green', 'gray', 'archer']), q.x, q.z); } e.act.end = .9; }
    if (k === 'quake') { for (let i = 0; i < 3; i++) tele({ kind: 'circle', own: e, x: e.x, z: e.z, r: 3 + i * 2.3, delay: D + i * .7, dmg: e.dmg * 1.15, big: true }); e.act.end = D + 1.8; } // 三重震地，一圈比一圈大
    if (k === 'fissure') { const a = aim(e); for (const o of [-.42, 0, .42]) for (let i = 0; i < 7; i++) tele({ kind: 'circle', x: e.x + Math.sin(a + o) * (2 + i * 2), z: e.z + Math.cos(a + o) * (2 + i * 2), r: 1.25, delay: D * .8 + i * .13, dmg: e.dmg }); e.act.end = D + 1.2; } // 三道掌風裂地而來
    if (k === 'whirl') { e.act.end = 2.6; e.act.fire = Array.from({ length: 22 }, (_, i) => .6 * rage + i * .075); e.act.a0 = rnd(TAU); }
    if (k === 'absorb') { tele({ kind: 'circle', own: e, x: e.x, z: e.z, r: 4.8, delay: 2.1, dmg: e.dmg * 1.5, big: true }); e.act.end = 2.6; }
    if (k === 'blink3') { e.act.left = 3; e.act.end = 99; e.act.next = 0; }
    if (k === 'lunge3') { e.act.left = 3; e.act.end = 99; }
  }
  function startLunge(e, len, delay, w) { e.act.a = e.yaw = aim(e); e.act.from = [e.x, e.z]; e.act.len = len; e.act.delay = delay; e.act.t = 0; e.act.hit = false; tele({ kind: 'line', x: e.x, z: e.z, yaw: e.act.a, len, w, delay, dmg: 0, own2: e }); }
  function stepFoe(e, dt) {
    e.flash = Math.max(0, e.flash - dt * 7); e.atk = Math.max(0, e.atk - dt * 3); e.born = Math.max(0, e.born - dt); e.slow = Math.max(0, e.slow - dt);
    const dx = P.x - e.x, dz = P.z - e.z, d = hyp(dx, dz) || 1e-6, B = e.def.boss;
    e.x += e.kx * dt; e.z += e.kz * dt; const f = Math.exp(-7 * dt); e.kx *= f; e.kz *= f;
    if (e.stun > 0) { e.stun -= dt * (B ? 3 : 1); e.moving = false; world.collide(e, e.r); return; }
    const spd = e.spd * (e.slow > 0 ? (B ? .8 : .5) : 1); let mx = 0, mz = 0; e.cd -= dt;
    if (e.act) {
      const A = e.act; A.t += dt; e.moving = false;
      if (A.k === 'melee') { e.yaw = aim(e); if (A.t > .38 && !A.hit) { A.hit = true; e.atk = 1; if (d < 1.15 + e.r + .35) hurtPlayer(e.dmg, e); } if (A.t > .75) { e.act = null; e.cd = .5; } }
      else if (A.k === 'lunge' || A.k === 'lunge3') {
        if (A.k === 'lunge3' && !A.from) startLunge(e, 8.5, .85, 1.5);
        if (A.t > A.delay) { const v = B ? 24 : 15, n = Math.ceil(v * dt / .25), s = v * dt / n; let stop = false; e.atk = 1;
          for (let i = 0; i < n && !stop; i++) { // 分段前進，低幀率才不會一步跨過牆
            e.x += Math.sin(A.a) * s; e.z += Math.cos(A.a) * s; A.done = (A.done || 0) + s;
            if (!A.hit && hyp(P.x - e.x, P.z - e.z) < e.r + .85) { A.hit = true; hurtPlayer(e.dmg * 1.2, e); }
            const wall = world.collide(e, e.r); stop = A.done >= A.len || (wall && A.done > 1.5);
          }
          if (stop) { if (A.k === 'lunge3' && --A.left > 0) { A.done = 0; startLunge(e, 8.5, .72, 1.5); } else { e.act = null; e.cd = B ? 1.7 : rnd(3, 5); } } }
      } else if (A.k === 'slam') { if (A.t > 1) { e.atk = 1; e.act = null; e.cd = 1.2; } }
      else if (A.k === 'shoot') { e.yaw = aim(e); if (A.t > .5 && !A.hit) { A.hit = true; e.atk = 1; for (const o of e.elite ? [-.25, 0, .25] : [0]) dart(e.x, e.z, aim(e) + o, 8.5, e.dmg); ev('dart'); } if (A.t > .8) { e.act = null; e.cd = rnd(2, 3.2); } }
      else if (A.k === 'blink3') { // 瞬身到主角身旁落針
        if (A.t >= A.next) { if (A.left-- > 0) { const a = rnd(TAU), q = { x: P.x + Math.sin(a) * 1.6, z: P.z + Math.cos(a) * 1.6 }; if (!world.blockedAt(q.x, q.z)) { ev('blink', { x: e.x, z: e.z, x2: q.x, z2: q.z }); e.x = q.x; e.z = q.z; } e.yaw = aim(e); e.atk = 1; tele({ kind: 'circle', own: e, x: e.x, z: e.z, r: 2.7, delay: .72, dmg: e.dmg }); A.next = A.t + 1.05; } else { e.act = null; e.cd = 1.6; } }
      } else { // 首領其餘招式
        if (A.k === 'absorb' && A.t < 2.1 && P.dash <= 0 && d > 1.2 && d < 13) { P.x -= dx / d * 2.9 * dt; P.z -= dz / d * 2.9 * dt; world.collide(P, .35); if (A.t >= (A.next || 0)) { A.next = A.t + .16; ev('pull', { x: P.x, z: P.z, x2: e.x, z2: e.z }); } }
        if (A.k === 'spin' || A.k === 'ring') e.atk = Math.max(e.atk, A.t > .8 ? 1 : 0);
        while (A.fire?.length && A.t > A.fire[0]) { A.fire.shift(); e.atk = 1; ev('dart'); if (A.k === 'whirl') { A.a0 += .47; for (const o of [0, Math.PI]) dart(e.x, e.z, A.a0 + o, 7.5, e.dmg * .7); } else if (A.k === 'fan') { const a = aim(e); for (let i = -3; i <= 3; i++) dart(e.x, e.z, a + i * .17, 9.5, e.dmg * .8); } else { const o = rnd(TAU); for (let i = 0; i < 16; i++) dart(e.x, e.z, o + i / 16 * TAU, 6.5, e.dmg * .8); } }
        if (A.t > A.end) { e.act = null; e.cd = e.hp < e.max * .5 ? .8 : 1.5; }
      }
    } else {
      // 出招判斷
      if (B && e.cd <= 0 && d < 14) { let k; do k = pickOne(B); while (k === e.last && B.length > 1); e.last = k; bossCast(e, k); return; }
      const meleeR = .75 + e.r;
      if (e.type === 'archer') { if (d < 10 && e.cd <= 0 && e.see) { e.act = { k: 'shoot', t: 0 }; return; } }
      else if (e.type === 'green' && e.cd <= 0 && d > 3 && d < 6.5 && e.see) { e.act = { k: 'lunge', t: 0 }; startLunge(e, 6.5, .65, 1); return; }
      else if (e.type === 'gray' && d < 2.4 && e.cd <= 0) { e.act = { k: 'slam', t: 0 }; tele({ kind: 'circle', x: e.x + dx / d * 1.1, z: e.z + dz / d * 1.1, r: 2.1 * (e.elite ? 1.3 : 1), delay: .95, dmg: e.dmg, own2: e }); return; }
      if (e.type !== 'archer' && e.type !== 'gray' && d < meleeR + .25 && e.cd <= (e.type === 'green' ? 9 : 0)) { e.act = { k: 'melee', t: 0 }; return; }
      // 移動：看得到直走，看不到走流場
      if ((e.seeT -= dt) <= 0) { e.seeT = .25 + rnd(.1); e.see = d < 24 && world.los(e.x, e.z, P.x, P.z); }
      let gx = dx, gz = dz;
      if (!e.see) { const n = world.follow(e.x, e.z); if (n) { gx = n[0] - e.x; gz = n[1] - e.z; } else if (d > 40) return recycle(e); }
      const l = hyp(gx, gz) || 1; mx = gx / l; mz = gz / l;
      if (e.type === 'archer' && e.see) { if (d < 5.5) { mx *= -1; mz *= -1; } else if (d < 8.5) { const t = mx; mx = mz * .5; mz = -t * .5; } }
      if (d < meleeR) mx = mz = 0;
      if (d > 46) return recycle(e);
      e.moving = !!(mx || mz); if (e.moving) { e.yaw = Math.atan2(mx, mz); if (e.type === 'archer' && e.see) e.yaw = aim(e); }
      e.x += mx * spd * dt; e.z += mz * spd * dt; e.phase += dt * spd * 2.6;
    }
    if (!B) near(e.x, e.z, e.r * .8, o => { if (o === e) return; const ax = e.x - o.x, az = e.z - o.z, l = hyp(ax, az) || .01, ov = e.r + o.r - l; if (ov > 0) { const k = Math.min(ov, .3) * 5 * dt; e.x += ax / l * k; e.z += az / l * k; } });
    world.collide(e, e.r);
  }
  function recycle(e) { const p = spawnTile(); if (p) { [e.x, e.z] = p; e.act = null; e.see = false; } }

  // ── 武學 ──
  const shot = o => S.shots.push({ life: 1, r: .5, pierce: 1, hit: new Set(), kn: 2, ...o });
  function aoe(x, z, r, dmg, opt = {}) { near(x, z, r, e => { hurtFoe(e, dmg, { kx: e.x - x, kz: e.z - z, kn: opt.kn ?? 5, src: opt.src }); if (opt.stun) e.stun = Math.max(e.stun, opt.stun); }); }
  const fire = {
    sword(w, L) {
      const e = nearest(P.x, P.z, 13); if (!e) return .1; const a = Math.atan2(e.x - P.x, e.z - P.z), n = w.evo ? 3 : [1, 1, 2, 2, 3][L - 1]; P.atk = 1; P.aim = a;
      for (let i = 0; i < n; i++) { const b = a + (i - (n - 1) / 2) * .28; shot({ kind: w.evo ? 'purple' : 'qi', x: P.x + Math.sin(b) * .6, z: P.z + Math.cos(b) * .6, a: b, vx: Math.sin(b) * 16, vz: Math.cos(b) * 16, dmg: (20 + 9 * L) * (w.evo ? 1.6 : 1), pierce: w.evo ? 99 : 2 + L, r: .95 * st.area * (w.evo ? 1.4 : 1), life: .85, kn: 4 }); }
      if (w.evo) S.strikes.push({ x: e.x, z: e.z, t: 0, delay: .35, r: 3 * st.area, dmg: 150 });
      ev('sword'); return .92 * .93 ** L;
    },
    dugu(w, L) {
      if (!nearest(P.x, P.z, 14)) return .2; const n = 4 + L, o = rnd(TAU); P.atk = 1;
      for (let i = 0; i < n; i++) { const a = o + i / n * TAU; shot({ kind: 'fly', x: P.x, z: P.z, a, vx: Math.sin(a) * 11, vz: Math.cos(a) * 11, home: 7, dmg: 17 + 7 * L, pierce: w.evo ? 4 : 1 + (L > 2), r: .45 * st.area, life: 1.7, kn: 2 }); }
      if (w.evo) { const e = nearest(P.x, P.z, 16), a = e ? Math.atan2(e.x - P.x, e.z - P.z) : P.yaw; S.dragons.push({ x: P.x - Math.sin(a) * 9, z: P.z - Math.cos(a) * 9, a, t: 0, life: 1.9, dmg: 190, r: 2 * st.area, hit: new Set() }); ev('dragon'); }
      ev('sword'); return 3.2 - .2 * L;
    },
    needle(w, L) {
      const n = w.evo ? 7 : [1, 2, 2, 3, 4][L - 1], seen = new Set(); let any = false;
      for (let i = 0; i < n; i++) { const e = nearest(P.x, P.z, 11, seen) || nearest(P.x, P.z, 11); if (!e) break; any = true; seen.add(e); const a = Math.atan2(e.x - P.x, e.z - P.z) + rnd(-.05, .05); shot({ kind: 'needle', x: P.x, z: P.z, a, vx: Math.sin(a) * 25, vz: Math.cos(a) * 25, dmg: (11 + 4.2 * L) * (w.evo ? 1.3 : 1), pierce: w.evo ? 4 : 1 + (L > 3), r: .3 * st.area, life: .55, kn: 1.2, slow: w.evo ? 1.5 : 0 }); if (!i) P.aim = a; }
      if (any) { P.atk = 1; ev('needle'); } return any ? .5 * .95 ** L : .1;
    },
    qin(w, L) { S.waves.push({ x: P.x, z: P.z, t: 0, r: 0, max: (3.3 + .3 * L) * st.area * (w.evo ? 1.35 : 1), dmg: (15 + 8 * L) * (w.evo ? 1.7 : 1), hit: new Set(), evo: w.evo, n: 0 }); P.atk = 1; ev('qin', { evo: w.evo }); return (1.95 - .13 * L) * (w.evo ? .75 : 1); },
    wine(w, L) {
      const n = w.evo ? 4 : [1, 1, 2, 2, 3][L - 1], cand = [];
      for (let i = 0; i < S.foes.length; i++) { const f = S.foes[i]; if (f.dead) continue; const dx = f.x - P.x, dz = f.z - P.z; if (dx * dx + dz * dz < 81) cand.push(f); }
      if (!cand.length) return .3;
      const count = Math.min(n, cand.length);
      for (let i = 0; i < count; i++) { const idx = rng() * cand.length | 0, e = cand[idx]; cand[idx] = cand[cand.length - 1]; cand.pop();
        S.zones.push({ x0: P.x, z0: P.z, x: e.x, z: e.z, t: -.55, life: 3.2 + .3 * L, r: (1.5 + .1 * L) * st.area * (w.evo ? 1.5 : 1), dps: (17 + 9 * L) * (w.evo ? 1.6 : 1), evo: w.evo, tick: 0 }); }
      ev('throw'); return 3.1 - .15 * L;
    },
  };
  function stepWeapons(dt) {
    for (const k in S.weapons) { const w = S.weapons[k]; if (k === 'array') continue; if ((w.t -= dt) <= 0) w.t = fire[k](w, w.lv) * st.cd; }
    const A = S.weapons.array; S.orbs.length = 0;
    if (A) {
      S.orbit += dt * (A.evo ? 4.2 : 3.2); const rings = A.evo ? [[6, 2.2, 1], [8, 3.9, -1]] : [[1 + A.lv, 2.1 + .08 * A.lv, 1]];
      for (const [n, R, s] of rings) for (let i = 0; i < n; i++) { const a = S.orbit * s + i / n * TAU, x = P.x + Math.sin(a) * R * st.area, z = P.z + Math.cos(a) * R * st.area; S.orbs.push({ x, z, a: a + s * Math.PI / 2 }); near(x, z, .55 * st.area, e => { if (S.t - (e.orbT ?? -9) > .3) { e.orbT = S.t; hurtFoe(e, (13 + 6 * A.lv) * (A.evo ? 1.7 : 1), { kx: e.x - P.x, kz: e.z - P.z, kn: A.evo ? -2 : 3.5 }); } }); }
      if (A.evo) near(P.x, P.z, 6.5 * st.area, e => { if (!e.def.boss) { const dx = P.x - e.x, dz = P.z - e.z, d2 = dx * dx + dz * dz; if (d2 > 4) { const inv = 1.5 * dt / Math.sqrt(d2); e.x += dx * inv; e.z += dz * inv; world.collide(e, e.r); } } });
    }
    for (const s of S.shots) {
      s.life -= dt;
      if (s.home) { if (!s.tg || s.tg.dead || s.hit.has(s.tg)) s.tg = nearest(s.x, s.z, 9, s.hit); if (s.tg) { let da = Math.atan2(s.tg.x - s.x, s.tg.z - s.z) - s.a; da = Math.atan2(Math.sin(da), Math.cos(da)); s.a += clamp(da, -s.home * dt, s.home * dt); const v = 13; s.vx = Math.sin(s.a) * v; s.vz = Math.cos(s.a) * v; } }
      s.x += s.vx * dt; s.z += s.vz * dt;
      near(s.x, s.z, s.r, e => { if (s.pierce <= 0 || s.hit.has(e)) return; s.hit.add(e); s.pierce--; if (s.slow) e.slow = s.slow; hurtFoe(e, s.dmg, { kx: s.vx, kz: s.vz, kn: s.kn }); });
    }
    keep(S.shots, s => s.life > 0 && s.pierce > 0);
    for (const w of S.waves) { w.t += dt; w.r = w.max * Math.min(1, w.t / .45); near(w.x, w.z, w.r, e => { if (w.hit.has(e)) return; w.hit.add(e); hurtFoe(e, w.dmg, { kx: e.x - w.x, kz: e.z - w.z, kn: 7 }); if (w.evo) { e.stun = Math.max(e.stun, .45); if (w.n++ < 5) heal(.35); } }); }
    keep(S.waves, w => w.t < .6);
    for (const z of S.zones) { const was = z.t; z.t += dt; if (was < 0 && z.t >= 0) { ev('burst', { x: z.x, z: z.z }); aoe(z.x, z.z, z.r, z.dps * .8, { kn: 2 }); } if (z.t >= 0 && (z.tick -= dt) <= 0) { z.tick = .4; near(z.x, z.z, z.r, e => { if (z.evo) e.slow = .6; hurtFoe(e, z.dps * .4); }); } }
    keep(S.zones, z => z.t < z.life);
    for (const s of S.strikes) { s.t += dt; if (s.t >= s.delay && !s.done) { s.done = true; aoe(s.x, s.z, s.r, s.dmg); ev('strike', { x: s.x, z: s.z }); } }
    keep(S.strikes, s => s.t < .8);
    for (const d of S.dragons) { d.t += dt; d.x += Math.sin(d.a) * 17 * dt; d.z += Math.cos(d.a) * 17 * dt; near(d.x, d.z, d.r, e => { if (!d.hit.has(e)) { d.hit.add(e); hurtFoe(e, d.dmg, { kx: Math.cos(d.a), kz: -Math.sin(d.a), kn: 6 }); } }); }
    keep(S.dragons, d => d.t < d.life);
  }
  function ult() {
    if (S.rage < 100 || P.ult > 0) return; S.rage = 0; P.ult = hero === 'yingying' ? .8 : 1.6; P.ultT = 0; P.ultN = 0; P.ultHit = new Set(); ev('ult', { hero });
    if (hero === 'yingying') { heal(st.maxHp * .4); near(P.x, P.z, 15, e => { e.stun = 4; }); aoe(P.x, P.z, 15, 160, { kn: 3 }); }
  }
  function stepUlt(dt) {
    if (P.ult <= 0) return; P.ult -= dt; P.ultT -= dt;
    const base = 90 + P.lv * 12;
    if (hero === 'linghu' && P.ultT <= 0 && P.ultN < 9) { P.ultT = .16; P.ultN++; P.atk = 1; aoe(P.x, P.z, 9.5, base * .55, { kn: 1 }); ev('slash9', { n: P.ultN }); }
    if (hero === 'dongfang' && P.ultT <= 0 && P.ultN < 16) { P.ultT = .09; P.ultN++; const e = nearest(P.x, P.z, 13, P.ultHit) || nearest(P.x, P.z, 13); if (e) { P.ultHit.add(e); const fx = P.x, fz = P.z, a = Math.atan2(e.x - P.x, e.z - P.z); P.x = e.x + Math.sin(a) * .8; P.z = e.z + Math.cos(a) * .8; if (world.blockedAt(P.x, P.z)) { P.x = fx; P.z = fz; } world.collide(P, .35); P.yaw = a; P.atk = 1; aoe(e.x, e.z, 1.6, base * 2, { kn: 3 }); ev('blink', { x: fx, z: fz, x2: P.x, z2: P.z }); } }
    if (P.ult <= 0) P.inv = .8;
  }

  // ── 升級 ──
  S.canEvo = k => { const w = S.weapons[k]; return w && !w.evo && w.lv >= MAX_LV && pv(WEAPONS[k].need) > 0; };
  S.choices = () => {
    const out = [], evo = Object.keys(S.weapons).filter(S.canEvo).map(k => ({ type: 'evo', k })), wn = Object.keys(S.weapons).length, pn = Object.keys(S.passives).length;
    for (const k in WEAPONS) { const w = S.weapons[k]; if (w ? w.lv < MAX_LV : wn < SLOTS) out.push({ type: 'weapon', k, lv: (w?.lv || 0) + 1 }); }
    for (const k in PASSIVES) if (S.passives[k] ? S.passives[k] < MAX_LV : pn < SLOTS) out.push({ type: 'passive', k, lv: pv(k) + 1 });
    for (let i = out.length - 1; i > 0; i--) { const j = rng() * (i + 1) | 0;[out[i], out[j]] = [out[j], out[i]]; }
    const r = [...evo, ...out].slice(0, 3); while (r.length < 3) r.push(r.some(c => c.type === 'heal') ? { type: 'silver' } : { type: 'heal' }); return r;
  };
  S.choose = (c, opt) => {
    if (c.type === 'evo') { S.weapons[c.k].evo = true; ev('evo', { k: c.k }); }
    else if (c.type === 'weapon') { const w = S.weapons[c.k] ||= { lv: 0, evo: false, t: .2 }; w.lv++; }
    else if (c.type === 'passive') { S.passives[c.k] = pv(c.k) + 1; const o = st.maxHp; recalc(); if (st.maxHp > o) heal(st.maxHp - o); }
    else if (c.type === 'heal') heal(st.maxHp * .3); else S.silver += 25;
    if (!opt?.free && S.pending > 0) S.pending--;
  };
  function gainXp(v) { P.xp += v * st.xp; while (P.xp >= S.nextXp()) { P.xp -= S.nextXp(); P.lv++; S.pending++; heal(4); ev('levelup'); } }

  // ── 主步進 ──
  S.step = (dt, inp) => {
    if (S.over || S.won) return;
    if (S.slowmo > 0) { S.slowmo -= dt; dt *= .3; }
    S.t += dt; if ((S.comboT -= dt) <= 0) S.combo = 0;
    P.inv = Math.max(0, P.inv - dt); P.flash = Math.max(0, P.flash - dt * 5); P.atk = Math.max(0, P.atk - dt * 4.5); P.dashCd = Math.max(0, P.dashCd - dt); P.slow = Math.max(0, P.slow - dt);
    if (st.regen) P.hp = Math.min(st.maxHp, P.hp + st.regen * dt);
    const l = hyp(inp.x, inp.z); let mx = l > .1 ? inp.x / Math.max(1, l) : 0, mz = l > .1 ? inp.z / Math.max(1, l) : 0;
    if (inp.dash && P.dashCd <= 0 && P.dash <= 0 && P.ult <= 0) { P.dash = .24; P.dashCd = st.dashCd; P.perfect = false; if (l > .1) { P.dx = inp.x / l; P.dz = inp.z / l; } else { P.dx = Math.sin(P.yaw); P.dz = Math.cos(P.yaw); } ev('dash'); }
    if (inp.ult) ult();
    P.moving = !!(mx || mz) || P.dash > 0; let v = st.spd * (P.slow > 0 ? .55 : 1);
    if (P.dash > 0) { P.dash -= dt; mx = P.dx; mz = P.dz; v = 21; if (P.dash <= 0) P.inv = Math.max(P.inv, .12); }
    if (mx || mz) { P.yaw = Math.atan2(mx, mz); P.phase += dt * v * 2.2; const n = Math.ceil(v * dt / .25); for (let i = 0; i < n; i++) { P.x += mx * v * dt / n; P.z += mz * v * dt / n; world.collide(P, .35); } }
    const key = w2t(P.x) + ',' + w2t(P.z); if (key !== flowKey) { flowKey = key; world.reflow(P.x, P.z); }

    if (!S.peace) director(dt);
    rehash(); for (const e of S.foes) if (!e.dead) stepFoe(e, dt);
    rehash(); stepWeapons(dt); stepUlt(dt);

    for (const a of S.tele) {
      a.t += dt; if (a.own) { if (a.own.dead) { a.t = 99; continue; } if (a.t < a.delay) { a.x = a.own.x; a.z = a.own.z; } }
      if (a.own2?.dead) a.t = 99;
      if (a.follow && a.t < a.follow) { a.x = P.x; a.z = P.z; }
      if (a.t < a.delay || a.hit || a.t > 90) continue;
      if (a.kind === 'ring') { const R = (a.t - a.delay) * a.speed; if (R > a.r) a.hit = true; else if (Math.abs(hyp(P.x - a.x, P.z - a.z) - R) < .55) { if (hurtPlayer(a.dmg) || P.dash > 0) a.hit = true; } continue; }
      a.hit = true; if (!a.dmg) continue; let ins;
      if (a.kind === 'circle') ins = hyp(P.x - a.x, P.z - a.z) < a.r + .1; else { const rx = P.x - a.x, rz = P.z - a.z, f = rx * Math.sin(a.yaw) + rz * Math.cos(a.yaw), s = rx * Math.cos(a.yaw) - rz * Math.sin(a.yaw); ins = f > 0 && f < a.len && Math.abs(s) < a.w / 2 + .2; }
      ev('boom', { x: a.x, z: a.z, r: a.r || 1, big: a.big }); if (ins && hurtPlayer(a.dmg) && a.slow) P.slow = a.slow;
    }
    keep(S.tele, a => a.t < a.delay + a.linger);
    for (const d of S.darts) { d.life -= dt; d.x += d.vx * dt; d.z += d.vz * dt; if (world.blockedAt(d.x, d.z)) d.life = 0; else { const dx = d.x - P.x, dz = d.z - P.z; if (dx * dx + dz * dz < .25 && (hurtPlayer(d.dmg) || P.dash > 0)) d.life = 0; } }
    keep(S.darts, d => d.life > 0);
    keep(S.foes, e => !e.dead);

    const pick2 = st.pick * st.pick;
    for (let i = 0; i < S.gems.length; i++) {
      const g = S.gems[i], dx = P.x - g.x, dz = P.z - g.z, d2 = dx * dx + dz * dz;
      if (g.pull || d2 < pick2) {
        g.pull += dt * 26; const d = Math.sqrt(d2), s = Math.min(d, (4 + g.pull) * dt);
        if (d > .01) { g.x += dx / d * s; g.z += dz / d * s; }
        if (d < .5) { g.dead = true; gainXp(g.v); ev('gem'); }
      }
    }
    keep(S.gems, g => !g.dead);
    const coinR2 = (st.pick * .7) ** 2;
    for (let i = 0; i < S.items.length; i++) {
      const it = S.items[i]; it.t += dt;
      if (it.t <= .4) continue;
      const dx = P.x - it.x, dz = P.z - it.z, r2 = it.kind === 'coin' ? coinR2 : 1.21;
      if (dx * dx + dz * dz < r2) {
        it.dead = true; ev('item', { kind: it.kind });
        if (it.kind === 'potion') heal(st.maxHp * .3);
        else if (it.kind === 'coin') S.silver += Math.round((4 + S.t / 60) * (1 + .15 * M('luck')));
        else if (it.kind === 'magnet') for (const g of S.gems) g.pull ||= .1;
        else if (it.kind === 'scroll') S.pending++;
      }
    }
    keep(S.items, i => !i.dead);
  };
  S.spawn = spawn; S.recalc = recalc; world.reflow(0, 0);
  return S;
}
