import { makeWorld, createSim, HEROES, WEAPONS, PASSIVES, META, metaCost, MAX_LV, t2w, OX, OY, CELL } from './sim.js';
import { createView, npcModel } from './render.js';
import { LEVELS, ORDER, mapOf } from './levels.js';
import { WHO, STORY, BOSS_LINE, CAST } from './story.js';
import { showFail } from './fail.js';
import { pace, FAST, SLOW } from './pace.js';
import { music, tickMusic, unlock, duck, sfx, vol, nowPlaying } from './audio.js';

const $ = s => document.querySelector(s), el = (t, o = {}, ...c) => { const e = Object.assign(document.createElement(t), o); e.append(...c); return e; };
const show = (id, v = true) => $(id).hidden = !v, fmt = t => `${t / 60 | 0}`.padStart(2, '0') + ':' + `${t % 60 | 0}`.padStart(2, '0');
const save = (() => { try { return { silver: 0, up: {}, best: {}, hero: 'linghu', ...JSON.parse(localStorage.x3d_save || '{}') }; } catch { return { silver: 0, up: {}, best: {}, hero: 'linghu' }; } })();
const persist = () => { try { localStorage.x3d_save = JSON.stringify(save); } catch {} };

const base = await fetch('assets/map.json').then(r => { if (!r.ok) throw new Error('地圖讀取失敗'); return r.json(); }).then(d => d.grid).catch(showFail);
// 通關某關才開下一關；舊存檔的華山通關紀錄在 best[主角].win
const bestKey = (hero, k) => k === 'huashan' ? hero : hero + '@' + k, cleared = k => Object.keys(HEROES).some(h => save.best[bestKey(h, k)]?.win), open = k => !!LEVELS[k] && (k === ORDER[0] || cleared(ORDER[ORDER.indexOf(k) - 1]));
let L = LEVELS[open(save.level) ? save.level : ORDER[0]], world = makeWorld(mapOf(L, base)), T = STORY[L.id].T;
const view = await createView($('#gl'), world, L, HEROES[save.hero] ? save.hero : 'linghu', p => $('#load i').style.width = p * 100 + '%').catch(showFail);
const { fx } = view, K = fx.K;

let S, mode = 'title', flags = {}, dlg = null, cine = null, snap = false, banked = 0, endGen = 0, mapTick = 0;
const texts = [];
function fresh(hero) { S = createSim({ world, hero, meta: save.up, level: L }); flags = { spar: 0, ning: -999 }; texts.length = 0; banked = 0; mapTick = 0; view.reset(); if (mode === 'title') S.p.yaw = .55; }

// ── 對話 ────────────────────────────────────────────────────────────
function talk(lines, then, opts) { dlg = { lines, i: 0, then, opts, at: performance.now() }; show('#dlg'); line(); }
function line() { const [w, t] = dlg.lines[dlg.i]; $('#dlg h4').textContent = w === 'me' ? (view.customHero?.name || HEROES[S.hero].name) : WHO[w]; $('#dlg p').textContent = t; const o = $('#dlg .opts'); o.replaceChildren(); if (dlg.opts && dlg.i === dlg.lines.length - 1) dlg.opts.forEach(([t, f], i) => o.append(el('button', { textContent: t, onclick: e => { e.stopPropagation(); closeDlg(); f(); } }, el('kbd', { textContent: i + 1 })))); }
function nextLine() { if (!dlg || performance.now() - dlg.at < 160) return; sfx.click(); if (dlg.i < dlg.lines.length - 1) { dlg.i++; dlg.at = performance.now(); line(); } else if (!dlg.opts) { const f = dlg.then; closeDlg(); f?.(); } }
function closeDlg() { dlg = null; show('#dlg', false); }
function skipDlg() { if (dlg && !dlg.opts) { const f = dlg.then; closeDlg(); f?.(); } else if (dlg) { dlg.i = dlg.lines.length - 1; line(); } }
$('#dlg').onclick = nextLine;

function nearTalk() {
  const d = (tx, ty) => { const [x, z] = t2w(tx, ty); return Math.hypot(S.p.x - x, S.p.z - z); };
  if (!flags.chest && d(...L.chest) < 1.9) return 'chest';
  for (const k in L.npcs) if (d(L.npcs[k][0], L.npcs[k][1]) < 1.9) return k; return null;
}
const asHealer = l => l.map(([w, t]) => [w === 'yingying' && S.hero === 'yingying' ? 'linghu' : w, S.hero === 'yingying' && w === 'yingying' ? (t.includes('琴弦') ? '內息還沒順過來，等會兒再來。' : '你歇一歇，我替你運氣，保管比喝酒還暖。') : t]); // 主角是盈盈時由令狐沖療傷
function interact() {
  const k = nearTalk(); if (!k || dlg || mode !== 'play') return;
  if (k === 'chest') { flags.chest = true; sfx.levelup(); S.addMaxHp(20); talk(T.chest, () => S.pending++); }
  if (k === 'ning_zhongze' || k === 'yingying') { if (S.t - flags.ning > 90) { flags.ning = S.t; talk(asHealer(T.ning), () => S.heal(S.stats.maxHp * .4)); } else talk(asHealer(T.ningCd)); }
  if (k === 'yue_lingshan') { if (flags.spar === 2) talk(T.lingshan2); else if (S.kills >= 60) { flags.spar = 2; talk(T.lingshan1, () => S.pending++); } else { flags.spar = 1; talk(T.lingshan0); } }
  if (k === 'yue_buqun') { if (flags.report) talk(T.buqun2); else if (flags.letter) { flags.report = true; talk(T.buqun1, () => { S.addMaxHp(20); S.pending++; }); } else talk(T.buqun0); }
  if (k === 'lu_dayou') { if (flags.wine) talk(T.dayou2); else talk(T.dayou, null, [['「好酒！當場痛飲！」　氣血上限 +30，回滿氣血', () => { flags.wine = 1; S.addMaxHp(30); S.heal(999); talk(T.drank); }], ['「留著招待賊人。」　習得或精進【猴兒烈酒】', () => { flags.wine = 1; const w = S.weapons.wine; if (w ? w.lv < MAX_LV : Object.keys(S.weapons).length < 4) { S.choose({ type: 'weapon', k: 'wine' }, { free: true }); hudSlots(); } else S.pending++; talk(T.kept); }]]); }
}

// ── 輸入 ────────────────────────────────────────────────────────────
// 看實體鍵位，開著注音等輸入法也能操作；沒有 code 的鍵盤才看字元
const keyOf = ({ code: c, key }) => /^Key[A-Z]$/.test(c) ? c[3].toLowerCase() : /^(Digit|Numpad)\d$/.test(c) ? c.at(-1) : c === 'Space' ? ' ' : key.toLowerCase();
const keys = {}; let wantDash = false, wantUlt = false, stick = null;
addEventListener('keydown', e => {
  unlock(); const k = keyOf(e); if (e.target.tagName === 'INPUT') return; if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k) && mode !== 'title') e.preventDefault();
  if (e.repeat) return; keys[k] = true;
  if (dlg) { if (k === ' ' || k === 'enter' || k === 'f') { e.preventDefault(); nextLine(); } if (k === 'escape') skipDlg(); $('#dlg .opts').children[+k - 1]?.click(); return; }
  if (cine) { if (k === ' ' || k === 'escape') cine.t = 9; return; }
  if (mode === 'level') { const c = $('#lvl .cards').children[+k - 1]; if (c) c.click(); if (k === 'r') $('#reroll').click(); return; }
  if (mode === 'pause' && (k === 'escape' || k === 'p')) return resume();
  if (mode !== 'play') return;
  if (k === ' ' || k === 'shift') wantDash = true; if (k === 'e' || k === 'q') wantUlt = true; if (k === 'f') interact(); if (k === 'escape' || k === 'p') pause();
});
addEventListener('keyup', e => keys[keyOf(e)] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (mode === 'play' && !dlg && !cine && !window.__x3d?.noblur) pause(); });
addEventListener('contextmenu', e => e.preventDefault());
$('#gl').addEventListener('pointerdown', e => { unlock(); if (cine) return void (cine.t = 9); if (e.pointerType === 'mouse' || mode !== 'play' || dlg || stick) return; stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }; const s = $('#stick'); s.hidden = false; s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.firstChild.style.transform = ''; });
addEventListener('pointermove', e => { if (stick?.id !== e.pointerId) return; let x = e.clientX - stick.x, y = e.clientY - stick.y; const l = Math.hypot(x, y), m = Math.min(1, 48 / (l || 1)); x *= m; y *= m; stick.dx = x / 48; stick.dy = y / 48; $('#stick').firstChild.style.transform = `translate(${x}px,${y}px)`; });
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (stick?.id === e.pointerId) { stick = null; show('#stick', false); } });
$('#bDash').onpointerdown = e => { e.preventDefault(); unlock(); wantDash = true; }; $('#bUlt').onpointerdown = e => { e.preventDefault(); unlock(); wantUlt = true; }; $('#bTalk').onclick = () => { unlock(); interact(); }; $('#bPause').onclick = () => { unlock(); pause(); };
function input() {
  let u = 0, v = 0; if (keys.a || keys.arrowleft) u--; if (keys.d || keys.arrowright) u++; if (keys.w || keys.arrowup) v--; if (keys.s || keys.arrowdown) v++;
  if (stick) { u = stick.dx; v = stick.dy; } const l = Math.hypot(u, v); if (l > 1) { u /= l; v /= l; }
  const o = { x: (u + v) * Math.SQRT1_2, z: (v - u) * Math.SQRT1_2, dash: wantDash, ult: wantUlt }; wantDash = wantUlt = false; return o; // 螢幕方向 → 等角世界方向
}

// ── 事件 → 特效／音效 ───────────────────────────────────────────────
function banner(t, c = '#fff1cf') { const b = $('#banner'); b.textContent = t; b.style.color = c; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
const say = (x, y, z, s, c, size = 17, l = .75) => { if (texts.length < 110) texts.push({ x: x + (Math.random() - .5) * .7, y, z, s, c, size, t: 0, l }); };
function drain() {
  const P = S.p;
  for (const e of S.events) switch (e.type) {
    case 'hit': fx.hit(e); if (e.crit || Math.random() < (S.foes.length > 70 ? .35 : 1)) say(e.x, 1.7 * e.h, e.z, Math.round(e.v), e.crit ? '#ffd24a' : '#fff', e.crit ? 27 : 16); e.crit ? sfx.crit() : sfx.hit(); break;
    case 'death': fx.death(e); sfx.death(); break;
    case 'hurt': say(P.x, 2.1, P.z, '-' + Math.round(e.v), '#ff6a5a', 25, 1); fx.shake(.65); sfx.hurt(); $('#vig').animate([{ opacity: .75 }, { opacity: 0 }], 450); break;
    case 'heal': say(P.x, 2.2, P.z, '+' + Math.round(e.v), '#7df0a8', 21, 1); break;
    case 'perfect': banner('識破！', '#9fe6ff'); fx.ring(P.x, P.z, 3.4, K('#9fe6ff', 2)); sfx.perfect(); break;
    case 'dash': sfx.dash(); fx.burst(P.x, .2, P.z, 9, K('#e8dcc4'), 3, .08, 1.2); break;
    case 'sword': case 'needle': case 'dart': case 'gem': sfx[e.type](); break;
    case 'qin': sfx.qin(); break; case 'throw': sfx.dash(); break;
    case 'burst': sfx.burst(); fx.burst(e.x, .4, e.z, 16, K('#ff8a2a', 2.6), 5, .1, 5); fx.ring(e.x, e.z, 2.4, K('#ff9a3a', 2)); break;
    case 'strike': sfx.boom(); fx.shake(.55); fx.bolt(e.x, e.z, 3.4); fx.burst(e.x, .5, e.z, 26, K('#b98bff', 2.6), 8, .09, 5); break;
    case 'dragon': sfx.dragon(); fx.shake(.6); break;
    case 'boom': sfx.boom(); fx.shake(e.big ? .75 : .3); fx.burst(e.x, .2, e.z, e.big ? 26 : 9, K('#ffb27a', 1.8), 6, .09, 4); if (e.big) fx.ring(e.x, e.z, e.r * 1.4, K('#ffae6a', 2)); break;
    case 'levelup': sfx.levelup(); fx.ring(P.x, P.z, 4.5, K('#8ff0c0', 1.8), .6); fx.burst(P.x, .4, P.z, 24, K('#8ff0c0', 2), 4, .08, 7); break;
    case 'evo': sfx.evo(); banner(WEAPONS[e.k].evo, '#ffd76a'); fx.shake(.7); fx.ring(P.x, P.z, 9, K('#ffd76a', 2.4), .8); for (let i = 0; i < 6; i++) fx.bolt(P.x + Math.sin(i * 1.05) * 3.4, P.z + Math.cos(i * 1.05) * 3.4, 1.8, K('#ffd76a', 1.8)); break;
    case 'item': e.kind === 'coin' ? sfx.coin() : sfx.levelup(); if (e.kind === 'scroll') banner('拾得武學殘卷'); if (e.kind === 'magnet') fx.ring(P.x, P.z, 14, K('#b48cff', 2), .7); break;
    case 'elite': banner('精銳來襲', '#ffc76a'); break; case 'horde': banner('賊眾圍攻！', '#ff9a7a'); sfx.gong(); break;
    case 'cast': if (CAST[e.k]) say(e.e.x, 3.7, e.e.z, CAST[e.k], '#ffb09a', 27, 1.5); break;
    case 'boss': cine = { e: e.e, t: 0 }; $('#banner').classList.remove('on'); $('#cine em').textContent = e.e.def.title; $('#cine b').textContent = e.e.def.name; $('#cine p').textContent = '「' + BOSS_LINE[e.e.type] + '」'; show('#cine'); sfx.gong(); break;
    case 'bossdown': { bank(); const run = S, msgL = L.letter, msgE = L.exitMsg; banner(e.e.def.name + '　敗退', '#ffd76a'); sfx.gong(); sfx.boom(); fx.shake(1); if (e.e.type === L.bosses[0][1] && !flags.letter) { flags.letter = true; setTimeout(() => S === run && mode === 'play' && banner(msgL), 2200); } if (S.exitOpen) setTimeout(() => S === run && mode === 'play' && banner(msgE, '#8ff0c0'), 2400); break; }
    case 'ult': banner(HEROES[e.hero].ult, '#ffd9a0'); fx.shake(.8); sfx.evo(); if (e.hero === 'linghu') fx.bolt(P.x, P.z, 5, K('#8fe0ff', 1.8)); break;
    case 'slash9': sfx.sword(); fx.shake(.4); for (let i = 0; i < 3; i++) fx.arc(P.x, P.z, 8.5, e.n * .7 + i * 2.094, K('#9fe6ff', 1.7)); fx.slash(P.x, P.z, 6, K('#c4f0ff', 1.6), 2); break;
    case 'pull': fx.trail(e.x, e.z, e.x2, e.z2, K('#b06aff', 1.4)); break;
    case 'blink': sfx.crit(); fx.trail(e.x, e.z, e.x2, e.z2, K('#ff3a5e', 2)); fx.slash(e.x2, e.z2, 2.2, K('#ff8aa8', 2), 2); break;
    case 'over': finish(false); break;
  }
  S.events.length = 0;
}

// ── HUD ─────────────────────────────────────────────────────────────
const glyph = (d, cls, lv) => el('div', { className: 'g ' + cls, title: d.name }, d.glyph, el('small', { textContent: lv }));
function hudSlots() { $('#slots').replaceChildren(...Object.entries(S.weapons).map(([k, w]) => glyph(WEAPONS[k], w.evo ? 'evo' : '', w.evo ? '極' : w.lv)), ...Array.from({ length: 4 - Object.keys(S.weapons).length }, () => el('div', { className: 'g', style: 'opacity:.35' })), ...Object.entries(S.passives).map(([k, l]) => glyph(PASSIVES[k], 'p', l))); }
const H = { hud: $('#hud'), hp: $('#hp i'), hps: $('#hp s'), hpt: $('#hp span'), xp: $('#xp i'), xpt: $('#xp b'), clk: $('#clock b'), kl: $('#clock span'), coin: $('#coin'), combo: $('#combo'), dash: $('#bDash i'), ult: $('#bUlt i'), bUlt: $('#bUlt'), bTalk: $('#bTalk'), bb: $('#bossbar'), bn: $('#bossbar b'), bi: $('#bossbar i') };
const set = (e, v) => { if (e._v !== v) { e._v = v; e.textContent = v; } };
const setScale = (e, axis, v) => { const q = Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000; if (e._s !== q) { e._s = q; e.style.transform = `scale${axis}(${q})`; } };
function hud(boss) {
  const P = S.p, h = P.hp / S.stats.maxHp; setScale(H.hp, 'X', h); setScale(H.hps, 'X', h); set(H.hpt, `${Math.ceil(P.hp)} / ${Math.round(S.stats.maxHp)}`);
  setScale(H.xp, 'X', P.xp / S.nextXp()); set(H.xpt, `修為 ${P.lv}`);
  set(H.clk, fmt(S.t)); set(H.kl, `斬敵 ${S.kills}`); set(H.coin, `銀兩 ${S.silver}`);
  const c = S.combo >= 10 ? S.combo : 0; if (H.combo._c !== c) { H.combo._c = c; H.combo.replaceChildren(...(c ? [String(c), el('small', { textContent: '連斬' })] : [])); }
  setScale(H.dash, 'Y', 1 - P.dashCd / S.stats.dashCd); setScale(H.ult, 'Y', S.rage / 100);
  const rdy = S.rage >= 100; if (H.bUlt._r !== rdy) { H.bUlt._r = rdy; H.bUlt.classList.toggle('rdy', rdy); }
  H.bb.hidden = !boss || !!cine; if (boss) { set(H.bn, `${boss.def.title}　${boss.def.name}`); setScale(H.bi, 'X', boss.hp / boss.max); }
  H.bTalk.hidden = !nearTalk();
}
const FONT = getComputedStyle(document.documentElement).getPropertyValue('--font'); // 與介面同一字型
const NPC_NAME = { yue_buqun: '岳不群', ning_zhongze: '寧中則', yue_lingshan: '岳靈珊', lu_dayou: '陸大有' };
const ov = $('#ov'), g = ov.getContext('2d'); let ovClean = true;
function overlay(dt) {
  const W = innerWidth, Ht = innerHeight, d = Math.min(devicePixelRatio, 2), pw = Math.round(W * d), ph = Math.round(Ht * d);
  if (ov.width !== pw || ov.height !== ph) { ov.width = pw; ov.height = ph; ovClean = false; }
  if (mode === 'title' || cine) { if (!ovClean) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pw, ph); ovClean = true; } return; }
  ovClean = false; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, W, Ht);
  g.textAlign = 'center'; g.lineJoin = 'round'; let curSize = 0;
  const label = (x, y, s, c, z, a = 1) => { const rz = Math.round(z); if (rz !== curSize) { curSize = rz; g.font = `700 ${rz}px ${FONT}`; g.lineWidth = rz / 5; } g.globalAlpha = a; g.strokeStyle = 'rgba(10,10,14,.8)'; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y); g.globalAlpha = 1; };
  for (const k in L.npcs) { const [x, z] = t2w(L.npcs[k][0], L.npcs[k][1]), [a, b, v] = view.project(x, 2.35, z); if (v) { const q = (k === 'yue_lingshan' && flags.spar !== 2 && S.kills >= 60) || (k === 'yue_buqun' && flags.letter && !flags.report) || (k === 'lu_dayou' && !flags.wine) || ((k === 'ning_zhongze' || k === 'yingying') && S.p.hp < S.stats.maxHp * .5 && S.t - flags.ning > 90); label(a, b, NPC_NAME[k] || WHO[npcModel(k, S.hero)], q ? '#ffe08a' : '#e9efff', 14); if (q) label(a, b - 18, '！', '#ffcf3a', 25); } }
  if (!flags.chest) { const [x, z] = t2w(...L.chest), [a, b, v] = view.project(x, 1.5, z); if (v) label(a, b, '寶箱', '#ffe08a', 14); }
  for (const e of S.foes) if (e.elite) { const [a, b, v] = view.project(e.x, 2.3 * e.scale, e.z); if (!v) continue; g.fillStyle = 'rgba(10,10,14,.75)'; g.fillRect(a - 27, b, 54, 6); g.fillStyle = '#ffb53a'; g.fillRect(a - 26, b + 1, 52 * Math.max(0, e.hp / e.max), 4); }
  for (const t of texts) { t.t += dt; const k = t.t / t.l, [a, b, v] = view.project(t.x, t.y + k * 1.1, t.z); if (v) label(a, b, t.s, t.c, t.size * (1 + Math.max(0, .18 - t.t) * 3), 1 - k * k * k); }
  for (let i = texts.length; i--;) if (texts[i].t >= texts[i].l) { texts[i] = texts[texts.length - 1]; texts.pop(); }
  const arrow = (x, z, c, s) => { let [a, b, v] = view.project(x, 1, z); const m = 58, cx = W / 2, cy = Ht / 2; if (v && a > m && a < W - m && b > m && b < Ht - m) return; if (!v) { a = 2 * cx - a; b = 2 * cy - b; } const r = Math.atan2(b - cy, a - cx), cs = Math.cos(r), sn = Math.sin(r), f = Math.min((cx - m) / (Math.abs(cs) || 1e-6), (cy - m) / (Math.abs(sn) || 1e-6)); a = cx + cs * f; b = cy + sn * f; g.save(); g.translate(a, b); g.rotate(r); g.fillStyle = c; g.beginPath(); g.moveTo(17, 0); g.lineTo(-7, 11); g.lineTo(-2, 0); g.lineTo(-7, -11); g.fill(); g.restore(); label(a - cs * 27, b - sn * 27 + 5, s, c, 15); };
  for (const e of S.foes) if (e.def.boss) arrow(e.x, e.z, '#ff7a5a', e.def.name); for (const i of S.items) if (i.kind === 'scroll') arrow(i.x, i.z, '#ffd76a', '殘卷'); if (S.exitOpen) arrow(...t2w(...L.exit), '#7df0b0', L.exitName);
}
const mapBg = document.createElement('canvas'); mapBg.width = mapBg.height = 128; function drawMap() { const c = mapBg.getContext('2d'); for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const i = y * 128 + x, t = world.g[i]; c.fillStyle = world.g[i] === 50 ? '#171522' : world.g[i] === 37 ? '#5d4a48' : world.wall[i] ? '#d5dcf0' : world.solid[i] === 2 ? '#a8443a' : !world.reach[i] ? '#22382e' : t === 36 ? '#b08d5c' : t === 2 ? '#5f8a4c' : '#84899a'; c.fillRect(x, y, 1, 1); } }
const mc = $('#map').getContext('2d');
function minimap() {
  const s = 5.4, X = v => v / CELL + OX + .5, Z = v => v / CELL + OY + .5; mc.setTransform(1, 0, 0, 1, 0, 0); mc.fillStyle = '#1a2a24'; mc.fillRect(0, 0, 300, 300); mc.translate(150, 150); mc.rotate(Math.PI / 4); mc.scale(s, s); mc.translate(-X(S.p.x), -Z(S.p.z)); mc.imageSmoothingEnabled = false; mc.drawImage(mapBg, 0, 0);
  const dot = (x, z, r, c) => { mc.fillStyle = c; mc.beginPath(); mc.arc(X(x), Z(z), r, 0, 7); mc.fill(); }; for (const e of S.foes) dot(e.x, e.z, e.def.boss ? 1.9 : e.elite ? 1.2 : .6, e.def.boss ? '#ff3a2a' : e.elite ? '#ffb53a' : '#f0705c'); for (const k in L.npcs) dot(...t2w(L.npcs[k][0], L.npcs[k][1]), .8, '#8fd0ff'); if (!flags.chest) dot(...t2w(...L.chest), .8, '#ffe08a'); for (const i of S.items) if (i.kind === 'scroll') dot(i.x, i.z, 1.1, '#ffe08a'); dot(...t2w(...L.exit), S.exitOpen ? 2 : 1, S.exitOpen ? '#5affa0' : '#c8a064'); dot(S.p.x, S.p.z, 1.1, '#fff');
}

// ── 選單 ────────────────────────────────────────────────────────────
function levelUp() {
  mode = 'level'; const at = performance.now(), cs = S.choices(); show('#lvl'); $('#lvl h2').textContent = cs.some(c => c.type === 'evo') ? '融會貫通' : '領悟武學';
  $('#lvl .cards').replaceChildren(...cs.map((c, i) => {
    const w = WEAPONS[c.k], p = PASSIVES[c.k]; let cls = '', gl, name, tag, desc;
    if (c.type === 'evo') { cls = 'e'; gl = w.glyph; name = w.evo; tag = '絕學大成'; desc = w.evoDesc; }
    else if (c.type === 'weapon') { gl = w.glyph; name = w.name; tag = c.lv === 1 ? '新招式' : `第 ${c.lv} 重`; desc = (c.lv === 1 ? w.desc : '威力、數量與範圍提升') + `。五重後配【${PASSIVES[w.need].name}】可大成`; }
    else if (c.type === 'passive') { cls = 'p'; gl = p.glyph; name = p.name; tag = c.lv === 1 ? '新心法' : `第 ${c.lv} 重`; const f = Object.keys(S.weapons).find(k => WEAPONS[k].need === c.k && !S.weapons[k].evo); desc = p.desc + (f ? `。可助【${WEAPONS[f].name}】大成` : ''); }
    else if (c.type === 'heal') { cls = 'p'; gl = '息'; name = '調息'; tag = ''; desc = '回復三成氣血'; } else { cls = 'p'; gl = '銀'; name = '盤纏'; tag = ''; desc = '獲得 25 兩'; }
    return el('button', { className: 'card ' + cls, onclick: () => { if (mode !== 'level' || performance.now() - at < 260) return; sfx.click(); S.choose(c); hudSlots(); drain(); show('#lvl', false); mode = 'play'; } }, el('div', { className: 'big', textContent: gl }), el('h3', { textContent: name }), el('em', { textContent: tag }), el('p', { textContent: desc }), el('kbd', { textContent: i + 1 }));
  }));
  const r = $('#reroll'); r.textContent = `重新參悟（剩 ${S.rerolls} 次）`; r.disabled = !S.rerolls; r.onclick = () => { if (mode === 'level' && S.rerolls > 0) { sfx.click(); S.rerolls--; levelUp(); } };
}
const slider = (t, k) => el('label', {}, t, el('input', { type: 'range', min: 0, max: 1, step: .05, value: vol[k], oninput: e => { vol[k] = +e.target.value; try { localStorage[k === 'music' ? 'x3d_mv' : 'x3d_sv'] = vol[k]; } catch {} } }));
const btn = (t, f, c = '') => el('button', { textContent: t, onclick: () => { unlock(); sfx.click(); f(); }, className: c });
const ecoBtn = () => { const b = btn('', () => { save.eco = !save.eco; persist(); view.setEco(save.eco); label(); }), label = () => { b.textContent = '省電模式　' + (save.eco ? '開' : '關'); b.title = '降低解析度、光暈、陰影與幀率，電腦或手機比較不燙'; b.setAttribute('aria-pressed', !!save.eco); }; label(); return b; };
function pause() { if (mode !== 'play') return; mode = 'pause'; duck(true); $('#pause').replaceChildren(el('div', { className: 'panel' }, el('h2', { textContent: '暫歇' }), slider('配樂', 'music'), slider('音效', 'sfx'), el('div', { className: 'row' }, ecoBtn()), el('div', { className: 'row' }, btn('繼續', resume, 'main'), btn('放棄此局', () => { show('#pause', false); duck(false); finish(false, true); })))); show('#pause'); }
function resume() { mode = 'play'; duck(false); show('#pause', false); }
function bank() { save.silver += S.silver - banked; banked = S.silver; const b = save.best[bestKey(S.hero, L.id)] ||= {}; b.t = Math.max(b.t || 0, S.t); b.k = Math.max(b.k || 0, S.kills); if (S.won) b.win = true; persist(); }
// 局中關頁、重新整理或切到背景也要入帳（手機切走後可能直接被系統關掉）
const bankAway = () => { if (mode !== 'title') bank(); };
addEventListener('pagehide', bankAway); document.addEventListener('visibilitychange', () => { if (document.hidden) bankAway(); });
function finish(win, immediate = false) {
  const next = ORDER[ORDER.indexOf(L.id) + 1], gen = ++endGen;
  mode = 'end'; bank(); if (win) music('calm'); show('#hud', false); const row = (a, b) => [el('dt', { textContent: a }), el('dd', { textContent: b })];
  const go = () => { if (gen !== endGen || mode !== 'end') return; $('#end').replaceChildren(el('div', { className: 'panel' }, el('h2', { textContent: win ? L.win : '力竭身退' }), el('dl', {}, ...row('撐過', fmt(S.t)), ...row('斬敵', S.kills), ...row('修為', S.p.lv), ...row('最高連斬', S.bestCombo), ...row('所得銀兩', S.silver)), el('div', { className: 'row' }, btn('再戰', () => { show('#end', false); start(); }, win && next ? '' : 'main'), ...(win && next ? [btn('前往' + LEVELS[next].name, () => { show('#end', false); pickLevel(next); start(); }, 'main')] : []), ...(win ? [btn(L.stay, endless)] : []), btn('回標題', toTitle)))); show('#end'); };
  if (win || immediate) go(); else setTimeout(go, 900);
}
function endless() { S.won = false; S.exitOpen = false; S.endless = true; mode = 'play'; show('#end', false); show('#hud'); banner(L.endlessMsg); }
function metaScreen() {
  show('#meta'); $('#meta').replaceChildren(el('div', { className: 'panel' }, el('h2', { textContent: '閉關修練' }), el('p', { textContent: `現有銀兩 ${save.silver}` }), ...Object.entries(META).map(([k, m]) => { const l = save.up[k] || 0, c = metaCost(l), b = btn(l >= m.max ? '圓滿' : `${c} 兩`, () => { save.silver -= c; save.up[k] = l + 1; persist(); fresh(save.hero); metaScreen(); }); b.disabled = l >= m.max || save.silver < c; return el('div', { className: 'up' }, el('div', {}, `${m.name}　${l} / ${m.max}`, el('small', { textContent: '每重' + m.desc })), b); }), el('div', { className: 'row' }, btn('返回', () => show('#meta', false)))));
}
function pickLevel(k) {
  if (k !== L.id) { L = LEVELS[k]; T = STORY[k].T; world = makeWorld(mapOf(L, base)); view.setLevel(world, L); }
  save.level = k; persist(); drawMap(); $('#title .seal').textContent = L.name.slice(0, 2); $('#title .sub').textContent = L.sub;
  $('#levels').replaceChildren(...ORDER.map(q => { const b = btn(open(q) ? LEVELS[q].name : LEVELS[q].name + '　未解鎖', () => pickLevel(q), q === L.id ? 'on' : ''); b.disabled = !open(q); if (!open(q)) b.title = '先通關' + LEVELS[ORDER[ORDER.indexOf(q) - 1]].name; return b; }));
  pickHero(save.hero);
}
function pickHero(k) { save.hero = k; persist(); fresh(k); view.want(k); const h = HEROES[k], b = save.best[bestKey(k, L.id)]; $('#heroes').replaceChildren(...Object.entries(HEROES).map(([q, v]) => btn(v.name, () => pickHero(q), q === k ? 'on' : ''))); $('#hinfo').replaceChildren(el('b', { textContent: h.title }), el('br'), h.desc, el('br'), el('b', { textContent: '絕招 ' + h.ult }), '　' + h.ultDesc, ...(b?.t ? [el('br'), `最佳 ${fmt(b.t)}，斬敵 ${b.k}${b.win ? '，已通關' : ''}`] : []), ...(view.customHero ? [el('br'), el('b', { textContent: `自創外觀：${view.customHero.name || '無名俠客'}` }), '　', btn('還原原版外觀', () => { view.clearCustomHero(); history.replaceState(null, '', 'index.html'); pickHero(k); })] : [])); }
function toTitle() { mode = 'title'; $('#eco').replaceChildren(ecoBtn()); show('#end', false); show('#hud', false); show('#title'); pickLevel(L.id); music('calm'); }
function start() { mode = 'play'; fresh(save.hero); S.p.yaw = Math.PI; S.peace = true; snap = true; show('#title', false); show('#hud'); hudSlots(); music('calm'); talk(STORY[L.id].hero[S.hero], () => { S.peace = false; music(L.music || 'battle'); banner(L.intro); sfx.gong(); }); }
$('#go').onclick = async () => { unlock(); sfx.click(); const b = $('#go'); b.disabled = true; await view.want(save.hero); b.disabled = false; if (mode === 'title') start(); }; // 剛點的主角可能還在下載 $('#bMeta').onclick = () => { unlock(); sfx.click(); metaScreen(); };

// ── 主迴圈 ──────────────────────────────────────────────────────────
let last = performance.now();
const since = now => { const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; return dt; }; // 首幀時間戳可能早於 last
const frameGap = () => !save.eco && (cine || (mode === 'play' && !dlg)) ? FAST : SLOW; // 標題、暫停、對話、選卡時放慢
function tick(dt) {
  tickMusic(dt); let running = mode === 'play' && !dlg;
  if (cine) { cine.t += dt; cine.e.yaw = Math.PI / 4; cine.e.born = 0; cine.e.atk = Math.max(0, 1 - Math.abs(cine.t - .6) * 2); running = false; if (cine.t > 2.6) { cine = null; show('#cine', false); music('boss'); } }
  let boss = null;
  if (running) {
    S.step(dt, input()); drain();
    boss = S.foes.find(e => e.def.boss);
    if (!cine && !S.peace && mode === 'play') music(boss ? 'boss' : L.music || 'battle');
    if (S.exitOpen && !S.won) { const [x, z] = t2w(...L.exit); if (Math.hypot(S.p.x - x, S.p.z - z) < 2.6) { S.won = true; bank(); talk(T.end, () => finish(true)); } }
    if (S.pending > 0 && mode === 'play' && !dlg && !cine) levelUp();
  } else if (mode !== 'title') boss = S.foes.find(e => e.def.boss);
  if (mode !== 'title') { const op = cine ? '0' : '1'; if (H.hud._op !== op) { H.hud._op = op; H.hud.style.opacity = op; } hud(boss); if (mapTick++ % 3 === 0) minimap(); }
  view.draw(S, dt, { title: mode === 'title', paused: !running && !cine, chestOpen: flags.chest, cine: cine?.e, snap }); snap = false; overlay(running ? dt : 0);
}
window.__x3d = { get S() { return S; }, get mode() { return mode; }, tick, nowPlaying, view, get world() { return world; }, get level() { return L; } }; // 除錯／驗證用
if (save.eco) view.setEco(true);
toTitle(); pace(now => tick(since(now)), frameGap, now => tickMusic(since(now))); $('#load').style.opacity = 0; setTimeout(() => $('#load').remove(), 700);
