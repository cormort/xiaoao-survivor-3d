// node game3d/check.mjs — 邏輯自檢 + 走位機器人測平衡
import fs from 'node:fs'; import assert from 'node:assert';
import { LEVELS, mapOf } from './src/levels.js';
import { makeWorld, createSim, HEROES, t2w, CELL } from './src/sim.js';
const base = JSON.parse(fs.readFileSync(new URL('./assets/map.json', import.meta.url))).grid;
let seed = 1; const rng = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
let L = LEVELS.huashan, W = makeWorld(mapOf(L, base));

// 牆不可穿越：從庭院往北直衝、輕功撞牆，都必須留在 y=67 的牆內側
{ const s = createSim({ world: W, rng }); s.peace = true; for (let i = 0; i < 600; i++) s.step(1 / 60, { x: 0, z: -1, dash: true }); assert(s.p.z > t2w(0, 67)[1] + .5, '穿牆 z=' + s.p.z); }
// 西門可通行
{ const s = createSim({ world: W, rng }); s.peace = true; for (let i = 0; i < 600; i++) s.step(1 / 60, { x: -1, z: 0 }); assert(s.p.x < t2w(66, 0)[0], '西門被擋 x=' + s.p.x); }
// 牆外敵人能繞路進庭院
{ const s = createSim({ world: W, rng }); s.peace = true; s.weapons = {}; const [x, z] = t2w(67, 68), e = s.spawn('brown', x, z); for (let i = 0; i < 60 * 25; i++) s.step(1 / 60, { x: 0, z: 0 }); assert(Math.hypot(e.x - s.p.x, e.z - s.p.z) < 2.5, '敵人卡牆 ' + [e.x, e.z]); }
// 超武條件
{ const s = createSim({ world: W, rng }); s.weapons.sword.lv = 5; assert(!s.canEvo('sword')); s.passives.dmg = 1; assert(s.canEvo('sword')); assert.equal(s.choices()[0].type, 'evo'); }
// 受傷中斷連斬
{ const s = createSim({ world: W, rng }); s.peace = true; s.weapons = {}; s.combo = 50; s.comboT = 99; const e = s.spawn('brown', s.p.x + .8, s.p.z); for (let i = 0; i < 180 && s.p.hp === s.stats.maxHp; i++) s.step(1 / 60, { x: 0, z: 0 }); assert(s.p.hp < s.stats.maxHp); assert.equal(s.combo, 0); }
// 每關：出口、寶箱、同門都走得到，且三位首領都打得到出口開啟
for (const k in LEVELS) { const l = LEVELS[k], w = makeWorld(mapOf(l, base)); for (const [n, [x, y]] of Object.entries({ ...l.npcs, 出口: l.exit, 寶箱: l.chest })) assert(!w.blockedAt(...t2w(x, y)), `${k} 的${n}走不到`);
  const s = createSim({ world: w, level: l, rng }); s.peace = true; for (const [, b] of l.bosses) { const e = s.spawn(b, 4, 4); for (const m of e.def.boss) { e.last = null; e.act = null; s.p.hp = 1e6; for (let i = 0; i < 300; i++) s.step(1 / 60, { x: 0, z: 0 }); } e.hp = .01; s.weapons.sword.t = 0; for (let i = 0; i < 600 && s.foes.includes(e); i++) { s.p.x = e.x + 1.5; s.p.z = e.z; s.step(1 / 60, { x: 0, z: 0 }); } assert(!s.foes.includes(e), k + ' 首領沒倒'); } assert(s.exitOpen, k + ' 出口沒開'); }
console.log('✓ 規則檢查通過');

// 機器人：遠離敵群、躲預警圈、會輕功與絕招
function bot(S) {
  const P = S.p; let bx = 0, bz = 0, best = -1e9;
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2, x = Math.sin(a), z = Math.cos(a), q = { x: P.x + x * 1.6, z: P.z + z * 1.6 }; let v = 0;
    if (W.blockedAt(q.x, q.z) || W.blockedAt(P.x + x * 3.2, P.z + z * 3.2)) v -= 14;
    for (const e of S.foes) { const d = Math.hypot(e.x - q.x, e.z - q.z); if (d < 5) v -= (5 - d) * (e.def.boss ? 3 : 1); }
    for (const t of S.tele) if (t.kind === 'circle' && Math.hypot(t.x - q.x, t.z - q.z) < t.r + .5) v -= 25;
    for (const g of S.gems) { const d = Math.hypot(g.x - q.x, g.z - q.z); if (d < 9) v += .5 / (d + .5) * 2; }
    const [cx, cz] = t2w(...(L.id === 'huashan' ? [44, 72] : [46, 74])); v -= Math.hypot(cx - q.x, cz - q.z) * .12;
    if (v > best) { best = v; bx = x; bz = z; }
  }
  const danger = S.tele.some(t => t.kind === 'circle' && t.delay - t.t < .2 && Math.hypot(t.x - P.x, t.z - P.z) < t.r) || S.foes.filter(e => Math.hypot(e.x - P.x, e.z - P.z) < 1.8).length > 3;
  return { x: bx, z: bz, dash: danger, ult: S.rage >= 100 && S.foes.length > 15 };
}
const only = process.argv[process.argv.indexOf('--bot') + 1], runs = +process.argv[process.argv.indexOf('--bot') + 2] || 4; // --bot [關卡] [每人場數]
if (process.argv.includes('--bot')) for (const k of LEVELS[only] ? [only] : Object.keys(LEVELS)) for (const hero in HEROES) for (let n = 0; n < runs; n++) {
  L = LEVELS[k]; if (!n) W = makeWorld(mapOf(L, base)); seed = 100 + n; const S = createSim({ world: W, hero, rng, level: L }), log = []; let peak = 0, ms = performance.now(), mark = 60;
  [S.p.x, S.p.z] = t2w(44, 72);
  while (!S.over && !S.exitOpen && S.t < 900) {
    S.step(1 / 30, bot(S)); peak = Math.max(peak, S.foes.length); while (S.pending) { const c = S.choices(); S.choose(c.find(c => c.type === 'evo') || c.find(c => c.type === 'weapon') || c[0]); }
    for (const e of S.events) if (e.type === 'bossdown') log.push(e.e.type.slice(5) + '@' + S.t.toFixed(0)); S.events.length = 0;
    if (S.t > mark) { log.push('L' + S.p.lv + '/hp' + (S.p.hp | 0)); mark += 120; }
    assert(Number.isFinite(S.p.x + S.p.hp));
  }
  console.log(k.padEnd(9), hero.padEnd(9), S.exitOpen ? '勝' : '敗', S.t.toFixed(0) + 's', 'kills', S.kills, 'lv', S.p.lv, 'peak', peak, 'silver', S.silver, log.join(' '), Object.entries(S.weapons).map(([k, w]) => k + (w.evo ? '★' : w.lv)).join(','), ((performance.now() - ms) / S.t / 30).toFixed(2) + 'ms/step');
}
