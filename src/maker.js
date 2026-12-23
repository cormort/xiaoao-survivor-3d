// 捏人：把 parts/ 裡的頭與身體、程序生成的兵器組成一個人，調體型與顏色，輸出遊戲用的 .glb
// 配方存在網址 # 後面，也寫進輸出的模型，之後可以打開再改
import * as THREE from 'three';
import { GLTFLoader } from './../vendor/jsm/loaders/GLTFLoader.js';
import { bendPatch, bendUniforms } from './bend.js';
import { showFail } from './fail.js';
import { pace, FAST, SLOW } from './pace.js';
import { FACE, FACE_KEYS, FACE_SETS, landmarks, refine, warp } from './face.js';

export const NAMES = {
  linghu: '令狐沖', yingying: '任盈盈', dongfang: '東方不敗',
  yue_buqun: '岳不群', ning_zhongze: '寧中則', yue_lingshan: '岳靈珊', lu_dayou: '陸大有',
  boss_yu: '余滄海', boss_tian: '田伯光', boss_zuo: '左冷禪', boss_ding: '丁勉', boss_fei: '費彬', boss_shangguan: '上官雲', boss_ren: '任我行',
  brown: '蒙面客', green: '青衫客', gray: '頭巾客', archer: '斗笠客',
  npc_granny: '老婆婆', npc_strongman: '鐵匠', npc_boy: '小學徒', npc_maiden: '少女俠',
};
const CAT = {
  linghu: 'sect', yingying: 'sect', dongfang: 'sect', yue_buqun: 'sect', ning_zhongze: 'sect', yue_lingshan: 'sect', lu_dayou: 'sect',
  boss_yu: 'boss', boss_tian: 'boss', boss_zuo: 'boss', boss_ding: 'boss', boss_fei: 'boss', boss_shangguan: 'boss', boss_ren: 'boss',
  brown: 'folk', green: 'folk', gray: 'folk', archer: 'folk', npc_granny: 'folk', npc_strongman: 'folk', npc_boy: 'folk', npc_maiden: 'folk',
};
export const WEAPONS = {
  none: '空手', sword: '劍', blade: '刀', dual: '雙劍', bow: '弓',
  greatsword: '重劍', spear: '長槍', staff: '齊眉棍', fan: '折扇', daggers: '雙匕',
};
const BLADES = {
  steel: ['鋼', '#a4b0bd'], jade: ['玉', '#5fa285'], ember: ['赤', '#ad4a38'],
  gold: ['金', '#c79a45'], obsidian: ['玄', '#3d4556'], amethyst: ['紫', '#7a5fa6'],
};
const STRIP = .03, SW = ['blade', 'gold', 'wood', 'dark', 'tassel', 'paper']; // 貼圖最下緣的兵器材質：每格橫向沿著兵器、縱向由脊到刃
const SHAPE = {
  h: ['身高', .6, 1.3], fat: ['胖瘦', .8, 1.5], sh: ['肩寬', .85, 1.25],
  hs: ['頭大小', .8, 1.45], fw: ['臉寬', .85, 1.2], ws: ['兵器', .7, 1.4],
};
const TALL = { npc_boy: .7, npc_granny: .9, npc_strongman: 1.06, npc_maiden: .95 }; // 模型都是同一高度，換上這些身體時帶出合適的身高
const SLOTS = ['hero', 'yue_buqun', 'ning_zhongze', 'yue_lingshan', 'lu_dayou', 'boss_yu', 'boss_tian', 'boss_zuo', 'boss_fei', 'boss_ding', 'boss_shangguan', 'boss_ren'];
const SLOT_LABEL = k => k === 'hero' ? '主角（直接操作）' : NAMES[k];
const SWATCHES = {
  hair: ['#1c1d24', '#3b2b23', '#6b4531', '#bdb7ab', '#d8d5cc', '#26344a', '#7c2424', '#5b3a66'],
  skin: ['#eccbb6', '#e0b498', '#d29e7c', '#be845f', '#986444', '#e3d2c4'],
  cloth: ['#dcd6c8', '#222630', '#8d2622', '#2b5848', '#29446e', '#6e4c2d', '#b88b3a', '#55366b', '#4d6b53', '#a64d36'],
  acc: ['#d0a650', '#c8ced8', '#b8322a', '#4ea885', '#344c7a', '#23242c', '#9b64b8'],
};
const fresh = () => ({ name: '', head: 'linghu', body: 'boss_fei', weapon: 'sword', blade: 'steel', h: 1, fat: 1, sh: 1, hs: 1, fw: 1, ws: 1, f: {}, col: {} });
const $ = s => document.querySelector(s), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = c => '#' + c.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join(''), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const handsOf = w => w === 'none' ? [] : (w === 'dual' || w === 'daggers') ? [1, -1] : w === 'bow' ? [1] : [-1];
const hasBlade = w => w !== 'none' && w !== 'bow';
const bladeCol = r => r.col.blade || BLADES[r.blade][1];

// 配方可能來自網址或別人的檔案，只收認得的值
export function clean(o) {
  const r = fresh(); if (!o || typeof o !== 'object') return r;
  r.name = String(o.name || '').slice(0, 24);
  for (const k of ['head', 'body']) if (Object.hasOwn(NAMES, o[k])) r[k] = o[k];
  if (Object.hasOwn(WEAPONS, o.weapon)) r.weapon = o.weapon;
  if (Object.hasOwn(BLADES, o.blade)) r.blade = o.blade;
  for (const k in SHAPE) if (Number.isFinite(o[k])) r[k] = clamp(o[k], SHAPE[k][1], SHAPE[k][2]);
  for (const k of FACE_KEYS) if (Number.isFinite(o.f?.[k]) && o.f[k]) r.f[k] = clamp(o.f[k], -1, 1);
  for (const k in o.col || {}) if (/^(hair|skin|blade|acc\d|cloth\d)$/.test(k) && /^#[0-9a-f]{6}$/i.test(o.col[k])) r.col[k] = o.col[k].toLowerCase();
  return r;
}

// ── 換色：貼圖上每個顏色看它靠近色盤哪幾色，跟著一起移動 ──
const luma = c => c[0] * .3 + c[1] * .59 + c[2] * .11;
const tone = c => { const y = luma(c); return [.6 * y, c[2] - y, c[0] - y]; };
const dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
function recolor(img, pairs, rows = Math.floor(img.height * (1 - STRIP))) {
  const d = img.data, w = img.width, T = pairs.map(p => tone(p[0])), memo = new Map(), n = pairs.length;
  for (let i = 0; i < rows * w * 4; i += 4) {
    const k = d[i] >> 2 << 12 | d[i + 1] >> 2 << 6 | d[i + 2] >> 2; let m = memo.get(k);
    if (!m) {
      const c0 = ((k >> 12) * 4 + 2) / 255, c1 = ((k >> 6 & 63) * 4 + 2) / 255, c2 = ((k & 63) * 4 + 2) / 255, c = [c0, c1, c2], t = tone(c);
      let lo = Infinity; const D = new Array(n);
      for (let j = 0; j < n; j++) { const q = dist2(T[j], t); D[j] = q; if (q < lo) lo = q; }
      let sum = 0; const W = new Array(n);
      for (let j = 0; j < n; j++) { const wj = Math.exp((lo - D[j]) / .003); W[j] = wj; sum += wj; }
      m = [0, 0, 0]; const lc = luma(c);
      for (let j = 0; j < n; j++) {
        const [a, b] = pairs[j]; if (a === b) continue;
        const la = luma(a) + .02, g = clamp((lc + .02) / la, .35, 1.7), s = clamp(luma(b) / la, .5, 1), wj = W[j] / sum;
        for (let x = 0; x < 3; x++) m[x] += wj * (clamp(b[x] * g + (c[x] - a[x] * g) * s * .6, 0, 1) - c[x]) * 255;
      }
      memo.set(k, m);
    }
    d[i] += m[0]; d[i + 1] += m[1]; d[i + 2] += m[2];
  }
}

// 每個零件可換的顏色：{鍵: 原色}
export function palette(P, r) {
  const h = P[r.head].ex, b = P[r.body].ex, out = { hair: h.hair, skin: h.skin };
  h.acc.forEach((c, i) => out['acc' + i] = c);
  b.cloth.forEach((c, i) => { if (dist2(tone(c), tone(b.hand)) > .006) out['cloth' + i] = c; });
  return out;
}

// 分區重繪貼圖（支援 512 快速預覽 / 1024 全解析，頭、身、兵器色條互不干擾）
let patchCv;
function paintBladeStrip(x, S, r) {
  const W = S / 8, y0 = Math.floor(S * (1 - STRIP)), H = S - y0, blade = rgb(bladeCol(r));
  const mix = (a, b, k) => hex(a.map((v, i) => v + (b[i] - v) * k)), dk = (c, k) => mix(c, [.05, .05, .09], k), lt = (c, k) => mix(c, [1, 1, .97], k);
  const slot = (n, stops, more) => { // stops：由脊（0）到刃（1）的顏色
    const x0 = S + SW.indexOf(n) * W, g = x.createLinearGradient(0, y0 + H * .15, 0, y0 + H * .85);
    for (const [t, c] of stops) g.addColorStop(t, c);
    x.fillStyle = g; x.fillRect(x0, y0, W, H); more?.(x0);
  };
  const bands = (x0, n, w, c) => { x.fillStyle = c; for (let i = 0; i < n; i++) x.fillRect(x0 + (i + .5 - w / 2) * W / n, y0, W / n * w, H); };
  slot('blade', [[0, dk(blade, .5)], [.12, dk(blade, .28)], [.5, dk(blade, .06)], [.6, dk(blade, .34)], [.68, lt(blade, .16)], [1, lt(blade, .5)]], x0 => {
    const g = x.createLinearGradient(x0, 0, x0 + W, 0); // 沿刃身的冷暖反光
    for (const [t, c] of [[0, 'rgba(10,12,24,.4)'], [.18, 'rgba(10,12,24,0)'], [.3, 'rgba(255,255,255,.3)'], [.4, 'rgba(255,255,255,0)'], [.62, 'rgba(10,12,24,.22)'], [.76, 'rgba(255,255,255,.24)'], [.88, 'rgba(255,255,255,0)']]) g.addColorStop(t, c);
    x.fillStyle = g; x.fillRect(x0, y0, W, H);
  });
  const gold = [.72, .52, .22], wood = [.36, .2, .11], dark = [.17, .13, .15], red = [.6, .13, .1], paper = [.9, .85, .74];
  slot('gold', [[0, dk(gold, .45)], [.6, hex(gold)], [1, lt(gold, .45)]]);
  slot('wood', [[0, dk(wood, .35)], [.6, hex(wood)], [1, lt(wood, .18)]], x0 => bands(x0, 5, .06, 'rgba(20,10,6,.45)'));
  slot('dark', [[0, dk(dark, .4)], [1, lt(dark, .14)]], x0 => bands(x0, 6, .35, 'rgba(150,120,90,.4)')); // 柄上纏繩
  slot('tassel', [[0, dk(red, .5)], [1, lt(red, .12)]], x0 => bands(x0, 4, .3, 'rgba(40,0,0,.3)'));
  slot('paper', [[0, mix(paper, blade, .12)], [.72, mix(paper, blade, .3)], [.76, dk(blade, .15)], [1, hex(blade)]], x0 => bands(x0, 7, .1, 'rgba(60,36,20,.55)')); // 扇面、扇骨
}
export function paintRegion(P, r, cv, S, dirty) {
  const pal = palette(P, r), h = P[r.head], b = P[r.body], maxRow = Math.floor(S * (1 - STRIP));
  const x = cv.getContext('2d', { willReadFrequently: true }), to = k => r.col[k] ? rgb(r.col[k]) : pal[k];
  if (cv.width !== S * 2 || cv.height !== S) { cv.width = S * 2; cv.height = S; dirty.head = dirty.body = dirty.blade = true; }
  const run = (ox, keys, more = []) => {
    const pairs = [...keys.map(k => [pal[k], to(k)]), ...more];
    if (pairs.some(p => p[0] !== p[1])) { const im = x.getImageData(ox, 0, S, S); recolor(im, pairs); x.putImageData(im, ox, 0); }
  };
  const has = q => Object.keys(pal).filter(k => k.startsWith(q));
  if (dirty.head) {
    x.drawImage(h.img, 0, 0, S, S);
    run(0, ['hair', 'skin', ...has('acc')]);
    // 臉上不吃頭飾色（嘴唇會跟著變），眼睛再加上不吃頭髮色：僅針對該區 UV 包圍盒重繪並蓋回
    const { pos, uv, index } = h.head, e = h.ex.eye, [, ny, nz] = h.ex.neck;
    const patch = (skip, inside) => {
      if (!Object.keys(r.col).some(k => skip.test(k))) return;
      const tris = []; let u0 = S, v0 = S, u1 = 0, v1 = 0;
      for (let i = 0; i < index.length; i += 3) {
        const a = index[i], b0 = index[i + 1], c = index[i + 2];
        const mz = (pos[a * 3 + 2] + pos[b0 * 3 + 2] + pos[c * 3 + 2]) / 3;
        if (mz <= nz + .03) continue;
        const mx = Math.abs((pos[a * 3] + pos[b0 * 3] + pos[c * 3]) / 3), my = (pos[a * 3 + 1] + pos[b0 * 3 + 1] + pos[c * 3 + 1]) / 3;
        if (!inside(mx, my)) continue;
        tris.push(a, b0, c);
        for (const q of [a, b0, c]) { const px = uv[q * 2] * S, py = uv[q * 2 + 1] * S; if (px < u0) u0 = px; if (px > u1) u1 = px; if (py < v0) v0 = py; if (py > v1) v1 = py; }
      }
      if (!tris.length) return;
      const x0 = Math.max(0, Math.floor(u0) - 2), y0 = Math.max(0, Math.floor(v0) - 2), x1 = Math.min(S, Math.ceil(u1) + 2), y1 = Math.min(maxRow, Math.ceil(v1) + 2), bw = x1 - x0, bh = y1 - y0;
      if (bw <= 0 || bh <= 0) return;
      if (!patchCv) patchCv = document.createElement('canvas');
      if (patchCv.width !== S || patchCv.height !== S) { patchCv.width = patchCv.height = S; }
      const y = patchCv.getContext('2d', { willReadFrequently: true }), sx = h.img.width / S, sy = h.img.height / S;
      y.drawImage(h.img, x0 * sx, y0 * sy, bw * sx, bh * sy, x0, y0, bw, bh);
      const im = y.getImageData(x0, y0, bw, bh);
      recolor(im, Object.keys(pal).filter(k => !k.startsWith('cloth')).map(k => [pal[k], skip.test(k) ? pal[k] : to(k)]), bh);
      y.putImageData(im, x0, y0);
      x.save(); x.beginPath();
      for (let i = 0; i < tris.length; i += 3) {
        x.moveTo(uv[tris[i] * 2] * S, uv[tris[i] * 2 + 1] * S);
        x.lineTo(uv[tris[i + 1] * 2] * S, uv[tris[i + 1] * 2 + 1] * S);
        x.lineTo(uv[tris[i + 2] * 2] * S, uv[tris[i + 2] * 2 + 1] * S);
        x.closePath();
      }
      x.clip(); x.drawImage(patchCv, x0, y0, bw, bh, x0, y0, bw, bh); x.restore();
    };
    patch(/^acc/, (ax, y) => ax < .08 && y > ny - .03 && y < e + .03);
    patch(/^(hair|acc)/, (ax, y) => ax < .055 && Math.abs(y - e) < .012);
  }
  if (dirty.body) {
    x.drawImage(b.img, S, 0, S, S);
    run(S, has('cloth'), [[b.ex.hand, to('skin')]]); // 手的膚色跟著臉
    dirty.blade = true;
  }
  if (dirty.blade) paintBladeStrip(x, S, r);
}

// ── 兵器：程序幾何生成，單位為身高 2，ws 控制縮放 ──
function weapon(kind, g, ws = 1) {
  const V = [], F = [], C = [], Q = []; // Q：每個頂點在材質格裡的位置 [沿長度, 由脊到刃]
  const quad = (n, m, seg, c) => { for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; F.push([n + i, n + j, m + j], [n + i, m + j, m + i]); C.push(c, c); } };
  const fan = (ids, c) => { for (let i = 1; i + 1 < ids.length; i++) { F.push([ids[0], ids[i], ids[i + 1]]); C.push(c); } };
  const rod = (r, z0, z1, c, flat = 1, seg = 6, r1 = r) => {
    const n = V.length;
    for (const [z, q] of [[z0, r], [z1, r1]]) for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; V.push([Math.cos(a) * q, Math.sin(a) * q * flat, z]); Q.push([z === z0 ? 0 : 1, Math.abs(Math.cos(a))]); }
    quad(n, n + seg, seg, c); fan([...Array(seg).keys()].map(i => n + i), c); fan([...Array(seg).keys()].map(i => n + seg + i), c);
  };
  if (kind === 'bow') {
    const [, , , dx, dy, nx, ny] = g, ux = nx * .3 - dx * .95, uy = ny * .3 - dy * .95;
    const q = [...Array(9)].map((_, i) => { const a = -1.35 + i * .3375, k = (1 - Math.cos(a)) * .22; return [ux * k, uy * k, -Math.sin(a) * .62]; });
    const seg = (a, b, w, h, c) => { const n = V.length; for (const p of [a, b]) for (const [s, t] of [[-w, 0], [w, 0], [0, -h]]) { V.push([p[0] + nx * s + ux * t, p[1] + ny * s + uy * t, p[2]]); Q.push([p === a ? 0 : 1, s ? 1 : 0]); } quad(n, n + 3, 3, c); };
    for (let i = 0; i < 8; i++) seg(q[i], q[i + 1], .016, .03, 'wood'); seg(q[0], q[8], .005, .008, 'paper');
  } else if (kind === 'spear') {
    rod(.016, -.62, 1.06, 'wood', 1, 6);
    rod(.021, -.62, -.69, 'gold', 1, 6);
    rod(.024, 1.02, 1.09, 'gold', 1, 6);
    rod(.048, .93, 1.05, 'tassel', 1, 6, .02);
    rod(.038, 1.09, 1.24, 'blade', .28, 4, .052);
    rod(.052, 1.24, 1.52, 'blade', .28, 4, .003);
  } else if (kind === 'staff') {
    rod(.022, -.68, 1.15, 'wood', 1, 8);
    rod(.026, 1.0, 1.18, 'blade', 1, 8);
    rod(.026, -.54, -.71, 'blade', 1, 8);
    rod(.025, .16, .22, 'gold', 1, 8);
  } else if (kind === 'fan') {
    rod(.016, -.03, .035, 'gold', 1, 6);
    const N = 7, rIn = .17, rOut = .46, span = .98;
    const baseIdx = V.length;
    V.push([0, 0, .01]); Q.push([0, 0]);
    for (let i = 0; i <= N; i++) {
      const a = -span + (i / N) * span * 2, flip = (i % 2 ? 1 : -1) * .011;
      V.push([flip * .4, Math.sin(a) * rIn, .01 + Math.cos(a) * rIn]); Q.push([i / N, 0]);
      V.push([flip, Math.sin(a) * rOut, .01 + Math.cos(a) * rOut]); Q.push([i / N, 1]);
    }
    for (let i = 0; i < N; i++) {
      const i0 = baseIdx + 1 + i * 2, i1 = i0 + 2;
      F.push([baseIdx, i0, i1]); C.push(i === 0 || i === N - 1 ? 'dark' : 'wood');
      F.push([i0, i0 + 1, i1 + 1], [i0, i1 + 1, i1]); C.push('paper', 'paper');
    }
  } else if (kind === 'greatsword') {
    rod(.022, -.20, .07, 'dark'); rod(.032, -.20, -.25, 'gold'); rod(.088, .07, .11, 'gold', .42, 8);
    rod(.068, .11, 1.04, 'blade', .24, 4); rod(.068, 1.04, 1.24, 'blade', .24, 4, .004);
  } else if (kind === 'daggers') {
    rod(.016, -.10, .06, 'dark'); rod(.023, -.10, -.13, 'gold'); rod(.044, .06, .085, 'gold', .45, 6);
    rod(.028, .085, .36, 'blade', .26, 4); rod(.028, .36, .48, 'blade', .26, 4, .002);
  } else {
    const L = kind === 'dual' ? .62 : .95;
    rod(.018, -.13, .07, 'dark'); rod(.026, -.13, -.165, 'gold'); rod(.06, .07, .095, 'gold', .45, 8);
    if (kind === 'blade') {
      const o = [[-.03, .09], [-.035, .5], [-.02, .78], [.055, L + .12], [.09, .78], [.075, .45], [.035, .09]], n = V.length; // 前三點是刀背，後四點是刃
      for (const s of [-1, 1]) o.forEach(([a, z], i) => { V.push([s * .012, -a, z]); Q.push([z / (L + .12), i < 3 ? 0 : 1]); });
      const ids = o.map((_, i) => n + i); fan(ids, 'blade'); fan(ids.map(i => i + 7), 'blade'); quad(n, n + 7, 7, 'blade');
    } else {
      rod(.034, .095, L, 'blade', .22, 4); rod(.034, L, L + .12, 'blade', .22, 4, .002);
    }
  }
  const pos = [], uv = [], nor = [], zOff = kind === 'bow' ? .045 : .066;
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
  F.forEach((t, i) => {
    const u = SW.indexOf(C[i]);
    for (const T of [t, [t[0], t[2], t[1]]]) {
      va.set(V[T[0]][0], V[T[0]][1], V[T[0]][2]); vb.set(V[T[1]][0], V[T[1]][1], V[T[1]][2]); vc.set(V[T[2]][0], V[T[2]][1], V[T[2]][2]);
      vb.sub(va).cross(vc.sub(va)).normalize();
      for (const v of T) {
        nor.push(vb.x, vb.y, vb.z);
        const p = V[v];
        pos.push(p[0] * ws + g[0], p[1] * ws + g[1], p[2] * ws + g[2] - zOff);
        uv.push((u + .06 + Q[v][0] * .88) / 8, 1 - STRIP * (.85 - .7 * Q[v][1]));
      }
    }
  });
  return { pos, uv, nor };
}

// 法線焊點快取：同拓樸拉滑桿零字串、零 Map、零 GC
const weldCache = new Map();
function getWeld(key, pos, bodyHeadVerts) {
  let entry = weldCache.get(key);
  if (entry && entry.w.length === bodyHeadVerts) return entry;
  const id = new Map(), w = new Int32Array(bodyHeadVerts);
  for (let i = 0; i < bodyHeadVerts; i++) {
    const k = `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`;
    let n = id.get(k); if (n === undefined) { n = id.size; id.set(k, n); }
    w[i] = n;
  }
  entry = { w, acc: new Float32Array(id.size * 3) };
  weldCache.set(key, entry);
  return entry;
}
function computeNormals(pos, index, smoothVerts, smoothIdxLen, weld, out) {
  const { w, acc } = weld; acc.fill(0);
  for (let i = 0; i < smoothIdxLen; i += 3) {
    const ia = index[i], ib = index[i + 1], ic = index[i + 2];
    const a = ia * 3, b = ib * 3, c = ic * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const wa = w[ia] * 3, wb = w[ib] * 3, wc = w[ic] * 3;
    acc[wa] += nx; acc[wa + 1] += ny; acc[wa + 2] += nz;
    acc[wb] += nx; acc[wb + 1] += ny; acc[wb + 2] += nz;
    acc[wc] += nx; acc[wc + 1] += ny; acc[wc + 2] += nz;
  }
  for (let i = 0; i < smoothVerts; i++) {
    const n = w[i] * 3, x = acc[n], y = acc[n + 1], z = acc[n + 2], l = Math.sqrt(x * x + y * y + z * z) || 1;
    out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l;
  }
}

// 讀一個零件檔，順便量脖子的輪廓、修手上的黑斑
const LINER = 14; // 頭的最後 28 個頂點是脖子內襯（split_part.py）：下圈 14、上圈 14
export function readPart(g, name) {
  const p = {};
  g.scene.traverse(o => {
    if (!o.isMesh) return;
    const a = o.geometry.attributes; p.ex = o.userData; p.img = o.material.map.image;
    p[o.name] = { pos: a.position.array, uv: a.uv.array, bend: a._bend.array, soft: a._soft.array, fist: a._fist?.array, index: o.geometry.index.array };
  });
  p.mark = landmarks(name, p.head, p.ex.eye); refine(p.head, p.mark, LINER * 2);
  const [nx, ny, nz] = p.ex.neck, ray = new THREE.Raycaster(), from = new THREE.Vector3(), dir = new THREE.Vector3();
  const around = (part, count, heights) => { // 從外面往脖子中心打，量每個方向的半徑
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.BufferAttribute(part.pos, 3)); q.setIndex(new THREE.BufferAttribute(part.index.slice(0, count), 1));
    const m = new THREE.Mesh(q, new THREE.MeshBasicMaterial());
    return Array.from({ length: LINER }, (_, i) => {
      const a = i / LINER * Math.PI * 2; dir.set(-Math.sin(a), 0, -Math.cos(a)); let r = .078;
      for (const h of heights) { ray.set(from.set(nx, ny + h, nz).addScaledVector(dir, -.4), dir); const hit = ray.intersectObject(m)[0]; if (hit && hit.distance < .4) r = Math.min(r, .4 - hit.distance); }
      return Math.max(.03, r - .004);
    });
  };
  p.top = around(p.head, p.head.index.length - LINER * 6, [.004, .015, .028]); p.rim = around(p.body, p.body.index.length, [-.024, -.036, -.05, -.065, -.08, -.1]);
  // 手：比膚色暗很多的點往膚色拉（原圖的指甲、指縫是黑的）
  const { pos, uv, index } = p.body, W = p.img.width, H = p.img.height, cv = document.createElement('canvas'), x = cv.getContext('2d', { willReadFrequently: true }), G = p.ex.grip, hand = p.ex.hand; cv.width = W; cv.height = H; x.drawImage(p.img, 0, 0);
  const mask = document.createElement('canvas'), y = mask.getContext('2d', { willReadFrequently: true }); mask.width = W; mask.height = H; y.lineWidth = 3; y.beginPath();
  for (let i = 0; i < index.length; i += 3) {
    const t = [index[i], index[i + 1], index[i + 2]], c = k => (pos[t[0] * 3 + k] + pos[t[1] * 3 + k] + pos[t[2] * 3 + k]) / 3, o = c(0) > 0 ? 0 : 7;
    if (Math.hypot(c(0) - G[o], c(1) - G[o + 1], c(2) - G[o + 2]) > .14) continue;
    t.forEach((v, k) => y[k ? 'lineTo' : 'moveTo'](uv[v * 2] * W, uv[v * 2 + 1] * H)); y.closePath();
  }
  y.fill(); y.stroke();
  const im = x.getImageData(0, 0, W, H), d = im.data, on = y.getImageData(0, 0, W, H).data, lh = luma(hand);
  for (let i = 0; i < d.length; i += 4) if (on[i + 3]) {
    const l = luma([d[i], d[i + 1], d[i + 2]]) / 255 / lh, k = 1 - ss(.6, .85, l); if (k <= 0) continue;
    for (let j = 0; j < 3; j++) d[i + j] += (hand[j] * 255 * .8 - d[i + j]) * k;
  }
  x.putImageData(im, 0, 0); p.img = cv; return p;
}

// 依配方組出一個人：支援傳入 reuse 在原地更新 position/normal（零 GC）
export function assemble(P, r, reuse = null) {
  const B = P[r.body], H = P[r.head], b = B.body, h = H.head, bn = B.ex.neck, hn = H.ex.neck, [sx, sy, ex, ey, az] = B.ex.joint;
  const hands = handsOf(r.weapon), ws = r.ws ?? 1;
  const topoKey = `${r.head}|${r.body}|${r.weapon}`;
  const wide = y => { const w = 1 - ss(bn[1] - .16, bn[1] - .03, y); return [1 + (r.fat - 1) * w, (1 + (r.fat - 1) * w) * (1 + (r.sh - 1) * ss(1, 1.35, y) * w)]; };
  const dx = sx * (wide(Math.min(sy, bn[1] - .16))[1] - 1), L = Math.hypot(ex - sx, ey - sy), ax0 = (ex - sx) / L, ax1 = (ey - sy) / L;
  const bVerts = b.pos.length / 3, hVerts = h.pos.length / 3, smoothVerts = bVerts + hVerts, smoothIdxLen = b.index.length + h.index.length;

  const weaps = hands.map(s => {
    const g = B.ex.grip.slice(s > 0 ? 0 : 7, s > 0 ? 7 : 14);
    g[0] += s * dx;
    return weapon(r.weapon, g, ws);
  });
  let wVerts = 0; for (const w of weaps) wVerts += w.pos.length / 3;
  const totalVerts = smoothVerts + wVerts;

  const canReuse = reuse && reuse.topoKey === topoKey && reuse.attr.POSITION.length === totalVerts * 3;
  const p = canReuse ? reuse.attr.POSITION : new Float32Array(totalVerts * 3);
  const N = canReuse ? reuse.attr.NORMAL : new Float32Array(totalVerts * 3);
  const uv = canReuse ? reuse.attr.TEXCOORD_0 : new Float32Array(totalVerts * 2);
  const bend = canReuse ? reuse.attr._BEND : new Float32Array(totalVerts * 4);
  const soft = canReuse ? reuse.attr._SOFT : new Float32Array(totalVerts * 4);
  const idx = canReuse ? reuse.index : new Uint16Array(smoothIdxLen + wVerts);

  const hasL = hands.includes(1), hasR = hands.includes(-1);
  for (let i = 0; i < bVerts; i++) {
    let x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2];
    const s = x > 0 ? 1 : -1, a = b.bend[i * 4 + 2];
    if ((s > 0 ? hasL : hasR) && b.fist) { x += b.fist[i * 3]; y += b.fist[i * 3 + 1]; z += b.fist[i * 3 + 2]; }
    const [k, kx] = wide(y), up = ss(.35, .95, y), leg = .175 - .06 * clamp(y, 0, 1), lk = 1 + (r.fat - 1) * ss(.02, .3, y), X = Math.abs(x);
    const tx = X * kx * up + (leg + (X - leg) * lk) * (1 - up), tz = z * (k * up + lk * (1 - up));
    const t = (X - sx) * ax0 + (y - sy) * ax1, px = sx + ax0 * t, py = sy + ax1 * t, q = 1 + (r.fat - 1) * .6 * (1 - ss(L * 1.2, L * 1.7, t));
    const mx = px + (X - px) * q + dx, my = py + (y - py) * q, mz = -az + (z + az) * q;
    p[i * 3] = s * (tx + (mx - tx) * a); p[i * 3 + 1] = y + (my - y) * a; p[i * 3 + 2] = tz + (mz - tz) * a;
  }
  const push = warp(r.f, H.mark, hn), q = [0, 0, 0];
  for (let i = 0; i < hVerts; i++) {
    const o = (bVerts + i) * 3; q[0] = h.pos[i * 3]; q[1] = h.pos[i * 3 + 1]; q[2] = h.pos[i * 3 + 2]; push?.(q[0], q[1], q[2], q);
    p[o] = (q[0] - hn[0]) * r.hs * r.fw + bn[0];
    p[o + 1] = (q[1] - hn[1]) * r.hs + bn[1];
    p[o + 2] = (q[2] - hn[2]) * r.hs + bn[2];
  }
  for (let i = 0; i < LINER; i++) { // 內襯撐到剛好貼著領口和下巴的內側，接縫才不會凹一圈
    const a = i / LINER * Math.PI * 2, o = (bVerts + hVerts - LINER * 2 + i) * 3, u = o + LINER * 3;
    p[o] = bn[0] + Math.sin(a) * B.rim[i]; p[o + 2] = bn[2] + Math.cos(a) * B.rim[i];
    p[u] = bn[0] + Math.sin(a) * H.top[i] * r.hs * r.fw; p[u + 2] = bn[2] + Math.cos(a) * H.top[i] * r.hs;
  }
  if (!canReuse) {
    for (let i = 0; i < bVerts; i++) { uv[i * 2] = .5 + b.uv[i * 2] / 2; uv[i * 2 + 1] = b.uv[i * 2 + 1]; }
    for (let i = 0; i < hVerts; i++) { const o = (bVerts + i) * 2; uv[o] = h.uv[i * 2] / 2; uv[o + 1] = h.uv[i * 2 + 1]; }
    bend.set(b.bend, 0); bend.set(h.bend, bVerts * 4);
    soft.set(b.soft, 0); soft.set(h.soft, bVerts * 4);
    idx.set(b.index, 0);
    for (let i = 0; i < h.index.length; i++) idx[b.index.length + i] = h.index[i] + bVerts;
  }
  let vOff = smoothVerts, iOff = smoothIdxLen;
  for (const w of weaps) {
    const cnt = w.pos.length / 3;
    p.set(w.pos, vOff * 3); N.set(w.nor, vOff * 3);
    if (!canReuse) {
      for (let i = 0; i < cnt; i++) {
        uv[(vOff + i) * 2] = .5 + w.uv[i * 2] / 2; uv[(vOff + i) * 2 + 1] = w.uv[i * 2 + 1];
        bend.set([0, 0, 1, 1], (vOff + i) * 4); soft.set([0, 0, 0, 1], (vOff + i) * 4);
        idx[iOff + i] = vOff + i;
      }
    }
    vOff += cnt; iOff += cnt;
  }
  const weldKey = `${r.head}|${r.body}|${hasL ? 1 : 0}${hasR ? 1 : 0}`;
  const weld = getWeld(weldKey, p, smoothVerts);
  computeNormals(p, idx, smoothVerts, smoothIdxLen, weld, N);
  const extras = { joint: [sx + dx, sy, ex + dx, ey, az], scale: r.h, ...(r.weapon === 'bow' && { bow: true }), recipe: r };
  if (canReuse) { reuse.extras = extras; return reuse; }
  return { topoKey, attr: { POSITION: p, NORMAL: N, TEXCOORD_0: uv, _BEND: bend, _SOFT: soft }, index: idx, extras };
}

export function toGLB({ attr, index, extras }, jpg) {
  const parts = [], views = [], accessors = []; let len = 0;
  const pad = n => (4 - n % 4) % 4;
  const add = u8 => { views.push({ buffer: 0, byteOffset: len, byteLength: u8.length }); parts.push(u8, new Uint8Array(pad(u8.length))); len += u8.length + pad(u8.length); return views.length - 1; };
  const bytes = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const acc = (a, n, type, more) => accessors.push({ bufferView: add(bytes(a)), componentType: a instanceof Uint16Array ? 5123 : 5126, count: a.length / n, type, ...more }) - 1;
  const N = { POSITION: 3, NORMAL: 3, TEXCOORD_0: 2, _BEND: 4, _SOFT: 4 }, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < attr.POSITION.length; i++) { const k = i % 3, v = attr.POSITION[i]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const attributes = Object.fromEntries(Object.entries(attr).map(([k, a]) => [k, acc(a, N[k], 'VEC' + N[k], k === 'POSITION' ? { min: lo, max: hi } : {})]));
  const indices = acc(index, 1, 'SCALAR'), image = add(jpg);
  const J = new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0', generator: 'xiaoao maker' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: 'person', mesh: 0, scale: [extras.scale, extras.scale, extras.scale], extras }],
    meshes: [{ primitives: [{ attributes, indices, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
    textures: [{ source: 0 }], images: [{ bufferView: image, mimeType: 'image/jpeg' }], accessors, bufferViews: views, buffers: [{ byteLength: len }],
  })), jp = pad(J.length), u32 = (...v) => new Uint8Array(new Uint32Array(v).buffer);
  return new Blob([u32(0x46546C67, 2, 28 + J.length + jp + len), u32(J.length + jp, 0x4E4F534A), J, new Uint8Array(jp).fill(32), u32(len, 0x004E4942), ...parts], { type: 'model/gltf-binary' });
}

// ── 頁面 ──
async function main() {
  const P = {}, inflight = {}, loader = new GLTFLoader(), allNames = Object.keys(NAMES);
  const say = t => $('#msg').textContent = t;

  let r; try { r = clean(JSON.parse(decodeURIComponent(location.hash.slice(1)))); } catch { try { r = clean(JSON.parse(localStorage.x3d_draft)); } catch { r = fresh(); } } // 網址沒帶配方就接著上次捏的
  function loadPart(n) {
    if (P[n]) return Promise.resolve(P[n]);
    if (inflight[n]) return inflight[n];
    return inflight[n] = loader.loadAsync(`parts/${n}.glb`).then(g => {
      P[n] = readPart(g, n); delete inflight[n]; return P[n];
    }).catch(() => { delete inflight[n]; return null; });
  }

  // 首屏只載入當前配方需要的 1~2 個零件，立刻開放操作
  const initList = [...new Set([r.head, r.body])]; let initDone = 0;
  await Promise.all(initList.map(n => loadPart(n).finally(() => $('#load i').style.width = ++initDone / initList.length * 100 + '%')));
  if (!P[r.head]) { await loadPart('linghu'); r.head = P.linghu ? 'linghu' : Object.keys(P)[0]; }
  if (!P[r.body]) { await loadPart('boss_fei'); r.body = P.boss_fei ? 'boss_fei' : Object.keys(P)[0]; }

  // ── 3D 舞台 ──
  const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, preserveDrawingBuffer: true });
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, .1, 60);
  const sun = new THREE.DirectionalLight(), rim = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight(), lantern = new THREE.PointLight('#ffb060', 0, 9, 1.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = .02; sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, far: 16 });
  rim.position.set(-3, 3.2, -4); lantern.position.set(-2.4, 2, -5.4); scene.add(sun, rim, hemi, lantern); scene.fog = new THREE.Fog('#fff', 6.5, 24);
  // 兩種天色：[天頂, 天邊, 遠山, 日光色, 日光, 逆光色, 逆光, 天光, 地光, 環境, 燈籠, 日光位置]
  const SKY = {
    dusk: ['#56688a', '#f0c9a2', '#6d6f86', '#fff0de', 1.9, '#ffd2a0', 1.5, '#dbe2f7', '#7d7068', 1.05, 5, [2.6, 4.2, 4.4]],
    night: ['#0e1630', '#40527f', '#1c2748', '#a9c2ff', 1.25, '#8fb0ff', 1.7, '#7f95cf', '#3a3448', 1.05, 14, [2.2, 4.8, 3.6]],
  };
  const skyCv = document.createElement('canvas'), sky = new THREE.CanvasTexture(skyCv), glow = { value: 0 }; sky.colorSpace = THREE.SRGBColorSpace; scene.background = sky;
  function paintSky() { // 水墨遠山：一層層山稜往天邊的顏色淡出
    const [top, low, ink, ...L] = SKY[nightMode ? 'night' : 'dusk'], W = skyCv.width = 1024, H = skyCv.height = Math.max(256, Math.round(1024 / cam.aspect)), x = skyCv.getContext('2d');
    const fill = (y0, y1, stops) => { const g = x.createLinearGradient(0, y0, 0, y1); stops.forEach(([t, c]) => g.addColorStop(t, c)); x.fillStyle = g; };
    fill(0, H * .46, [[0, top], [1, low]]); x.fillRect(0, 0, W, H);
    if (nightMode) { x.fillStyle = '#f3efdc'; x.shadowColor = '#cfdcff'; x.shadowBlur = 60; x.beginPath(); x.arc(W * .73, H * .13, 34, 0, 7); x.fill(); x.shadowBlur = 0; }
    for (let k = 0; k < 4; k++) {
      const base = H * (.27 + k * .045), amp = H * (.12 - k * .018), at = i => base - amp * Math.abs(Math.sin(i * (.0042 + k * .0013) + k * 2.1)) ** 1.6 - amp * .16 * Math.sin(i * .021 + k * 5) - amp * .06 * Math.sin(i * .067 + k);
      x.globalAlpha = .3 + k * .17; fill(base - amp, base + H * .07, [[0, ink], [1, low]]);
      x.beginPath(); x.moveTo(0, H); for (let i = 0; i <= W; i += 4) x.lineTo(i, at(i)); x.lineTo(W, H); x.fill();
    }
    x.globalAlpha = 1; sky.dispose(); sky.needsUpdate = true;
    sun.color.set(L[0]); sun.intensity = L[1]; rim.color.set(L[2]); rim.intensity = L[3]; hemi.color.set(L[4]); hemi.groundColor.set(L[5]); hemi.intensity = L[6]; lantern.intensity = L[7]; sun.position.set(...L[8]);
    scene.fog.color.set(low).lerp(new THREE.Color(ink), .22); glow.value = nightMode ? 1.1 : .45;
  }
  const hard = new THREE.DataTexture(new Uint8Array([95, 150, 215, 255]), 4, 1, THREE.RedFormat); hard.minFilter = hard.magFilter = THREE.NearestFilter; hard.needsUpdate = true;
  const ramp = new THREE.DataTexture(new Uint8Array([105, 125, 160, 200, 228, 244, 252, 255]), 8, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.LinearFilter; ramp.needsUpdate = true; // 人物湊近看，明暗交界要比遊戲裡柔
  async function scenery() { // 院子用遊戲裡的模型搭；人物轉身、背景不動，所以只需要顧正面
    const tile = document.createElement('canvas'); tile.width = tile.height = 512; const x = tile.getContext('2d'); x.fillStyle = '#5f5a5c'; x.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const v = 148 + (i * 7 + j * 13) % 5 * 7; x.fillStyle = `rgb(${v},${v - 5},${v - 9})`; x.fillRect(i * 128 + 2, j * 128 + 2, 124, 124); for (let n = 0; n < 26; n++) { x.fillStyle = n % 2 ? 'rgba(255,250,240,.05)' : 'rgba(30,24,30,.07)'; x.fillRect(i * 128 + 4 + (n * 47 + i * 31) % 104, j * 128 + 4 + (n * 29 + j * 53) % 108, 6 + n % 5 * 3, 3 + n % 3 * 2); } }
    const t = new THREE.CanvasTexture(tile); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(12, 12); t.anisotropy = 8;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(48, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: t })); floor.rotation.y = Math.PI / 4; floor.receiveShadow = true; scene.add(floor);
    const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: hard });
    m.onBeforeCompile = s => { s.uniforms.uGlow = glow; s.fragmentShader = 'uniform float uGlow;\n' + s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += vColor.rgb * smoothstep(.84, .92, vColor.r) * step(vColor.b, vColor.r * .5) * uGlow;\n#include <opaque_fragment>'); }; // 燈籠自己發亮（同 render.js）
    const SET = { // 模型: [[x, z, 轉向, 大小], …]
      wall: [...Array(32)].map((_, i) => [i - 16, -9, 0, 1]), post: [-9, -5, -1, 3, 7].map(x => [x, -9, 0, 1]), pavilion: [[-5.6, -14.5, .5, 1.25]],
      peach: [[4.3, -7.6, .6, 1.25], [-4.9, -7.9, 2.4, 1.1], [2.5, -10.6, 4, 1.2]], pine0: [[7.6, -12, 0, 1.2], [-1.6, -15, 1, 1.1]], pine1: [[5.4, -14, 2, 1.3], [-9, -13, 1, 1.3]],
      lantern_post: [[-2.75, -6.4, .3, 1]], stone_lamp: [[2.9, -4.2, 0, 1]], rock: [[4.6, -6.4, .7, .9]], bush: [[-4.4, -6.9, 1, 1], [5.6, -7, 2, 1.1]], grass: [[3.7, -5.6, 0, 1], [-3.8, -5.8, 1, 1]],
    };
    await Promise.all(Object.entries(SET).map(([n, L]) => loader.loadAsync(`assets/${n}.glb?v=8`).then(g => g.scene.traverse(o => {
      if (!o.isMesh) return; const im = new THREE.InstancedMesh(o.geometry, m, L.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
      L.forEach(([a, b, r, k], i) => im.setMatrixAt(i, new THREE.Matrix4().makeRotationY(r).scale(new THREE.Vector3(k, k, k)).setPosition(a, 0, b))); scene.add(im);
    })).catch(() => {}))); // 少了哪樣擺設都不影響捏人
  }

  const cv = document.createElement('canvas'), prevCv = document.createElement('canvas');
  const makeTex = c => { const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const map = makeTex(cv), prevMap = makeTex(prevCv);
  const act = new THREE.InstancedBufferAttribute(new Float32Array(4), 4), M = new THREE.Matrix4();
  const bendU = bendUniforms([0, 0, 0, 0, 0], false), patch = bendPatch([0, 0, 0, 0, 0], false, bendU);
  const rimFrag = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.); outgoingLight += diffuseColor.rgb * rim * .4;\n#include <opaque_fragment>'); };
  const mat = new THREE.MeshToonMaterial({ map, gradientMap: ramp }), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = s => { patch(s); rimFrag(s); }; depth.onBeforeCompile = patch;
  mat.customProgramCacheKey = () => 'maker_toon_rim'; depth.customProgramCacheKey = () => 'maker_depth';

  // ── 狀態與貼圖快取 ──
  let body, cur, move = 'idle', yaw = .4, pitch = .04, zoom = 1, autoSpin = false, nightMode = false, T = 0, last = performance.now();
  const texState = { full: { h: '', b: '', w: '' }, fast: { h: '', b: '', w: '' } };
  let isPreviewTex = false;
  const headKey = () => JSON.stringify([r.head, r.col.hair, r.col.skin, ...Object.entries(r.col).filter(([k]) => k.startsWith('acc')).sort()]);
  const bodyKey = () => JSON.stringify([r.body, r.col.skin, ...Object.entries(r.col).filter(([k]) => k.startsWith('cloth')).sort()]);
  const bladeKey = () => bladeCol(r);
  function paintTex(fast = false) {
    const st = fast ? texState.fast : texState.full, targetCv = fast ? prevCv : cv, targetMap = fast ? prevMap : map, S = fast ? 512 : 1024;
    const hk = headKey(), bk = bodyKey(), wk = bladeKey();
    const dirty = { head: st.h !== hk, body: st.b !== bk, blade: st.w !== wk };
    if (dirty.head || dirty.body || dirty.blade) {
      paintRegion(P, r, targetCv, S, dirty);
      targetMap.needsUpdate = true; st.h = hk; st.b = bk; st.w = wk;
    }
    if (mat.map !== targetMap) { mat.map = targetMap; mat.needsUpdate = true; }
    isPreviewTex = fast;
  }
  function ensureFullTex() { if (isPreviewTex || texState.full.h !== headKey() || texState.full.b !== bodyKey() || texState.full.w !== bladeKey()) paintTex(false); }

  const syncHash = () => history.replaceState(null, '', '#' + encodeURIComponent(JSON.stringify(r)));
  function syncJoints() {
    const [sx, sy, ex, ey, az] = cur.extras.joint;
    Object.assign(bendU.uJointA.value, { x: sx, y: sy, z: ex, w: ey });
    Object.assign(bendU.uJointB.value, { x: -az, y: cur.extras.bow ? 1 : 0 });
  }
  function rebuild(mode = 'full', fastTex = false) {
    if (mode === 'scale' && body && cur) {
      cur.extras.scale = r.h;
      body.setMatrixAt(0, M.makeScale(r.h, r.h, r.h)); body.instanceMatrix.needsUpdate = true;
      syncHash(); return;
    }
    if (mode === 'color' && body && cur) {
      paintTex(fastTex);
      syncHash(); return;
    }
    paintTex(fastTex);
    const prev = cur;
    cur = assemble(P, r, mode === 'shape' ? cur : null);
    syncJoints();
    if (cur === prev && body) {
      body.geometry.attributes.position.needsUpdate = true;
      body.geometry.attributes.normal.needsUpdate = true;
      body.setMatrixAt(0, M.makeScale(r.h, r.h, r.h)); body.instanceMatrix.needsUpdate = true;
    } else {
      const g = new THREE.BufferGeometry(), a = cur.attr, setA = (n, v, k) => g.setAttribute(n, new THREE.BufferAttribute(v, k));
      setA('position', a.POSITION, 3); setA('normal', a.NORMAL, 3); setA('uv', a.TEXCOORD_0, 2); setA('_bend', a._BEND, 4); setA('_soft', a._SOFT, 4);
      g.setIndex(new THREE.BufferAttribute(cur.index, 1)); g.setAttribute('aAct', act);
      if (body) { scene.remove(body); body.geometry.dispose(); body.dispose(); }
      body = new THREE.InstancedMesh(g, mat, 1); body.customDepthMaterial = depth; body.frustumCulled = false;
      body.castShadow = body.receiveShadow = true; body.setMatrixAt(0, M.makeScale(r.h, r.h, r.h)); scene.add(body);
    }
    syncHash();
  }

  // ── 動畫與渲染 ──
  function pose(dt) {
    T += dt; const c = T % 1.1;
    const hit = move === 'hit' ? (c < .3 ? -c / .3 * .35 : c < .45 ? (c - .3) / .15 * 1.35 - .35 : Math.max(0, 1 - (c - .45) / .4)) : 0;
    act.setXYZW(0, T * 9, move === 'walk' ? 1 : 0, r.weapon === 'bow' ? 0 : hit, move === 'hit' && r.weapon === 'bow' ? Math.min(1, c * 3) : 0);
    act.needsUpdate = true;
  }
  const ECO = (() => { try { return !!JSON.parse(localStorage.x3d_save).eco; } catch { return false; } })(); // 跟著遊戲的省電模式
  function renderFrame(dt = 0) {
    pose(dt);
    if (autoSpin) yaw += dt * .55;
    const w = innerWidth, h = innerHeight, side = w > 820 ? $('#panel').offsetWidth : 0, vh = side ? h : Math.ceil(h * .46);
    renderer.setPixelRatio(Math.min(ECO ? 1 : 2, devicePixelRatio));
    if (cam.userData.w !== w - side || cam.userData.h !== vh) {
      renderer.setSize(w - side, vh); cam.aspect = (w - side) / vh; cam.userData.w = w - side; cam.userData.h = vh; cam.updateProjectionMatrix(); paintSky();
    }
    const near = clamp((zoom - 1) / .9, 0, 1), d = 5.7 * Math.max(1, r.h * .95) / zoom, y = (.98 + (1.62 - .98) * near + .15 * clamp((zoom - 2.5) / .9, 0, 1)) * r.h; // 拉近時鏡頭移到臉
    cam.position.set(0, Math.max(.12, y + Math.sin(pitch) * d), Math.cos(pitch) * d); cam.lookAt(0, y, 0); body.rotation.y = -yaw;
    renderer.render(scene, cam);
  }
  function draw(now) { renderFrame(Math.max(0, Math.min(.05, (now - last) / 1000))); last = now; }

  // ── 歷史（Undo / Redo）──
  const hist = []; let histIdx = -1;
  const saveDraft = () => { try { localStorage.x3d_draft = JSON.stringify(r); } catch {} };
  function updateHistBtns() { $('#undo').disabled = histIdx <= 0; $('#redo').disabled = histIdx >= hist.length - 1; }
  function pushHist() {
    const snap = JSON.stringify(r);
    if (hist[histIdx] === snap) return;
    hist.splice(histIdx + 1); hist.push(snap);
    if (hist.length > 50) hist.shift();
    histIdx = hist.length - 1; updateHistBtns();
    if (histIdx) saveDraft(); // 只是打開別人的連結，不蓋掉自己的草稿
  }
  async function jumpHist(dir) {
    const next = histIdx + dir; if (next < 0 || next >= hist.length) return;
    histIdx = next; updateHistBtns();
    const target = clean(JSON.parse(hist[histIdx]));
    await Promise.all([loadPart(target.head), loadPart(target.body)]);
    r = target; rebuild('full'); syncUI(); saveDraft();
  }
  $('#undo').onclick = () => jumpHist(-1);
  $('#redo').onclick = () => jumpHist(1);
  addEventListener('keydown', e => {
    if (e.target.id === 'name') return; // 打字時留給瀏覽器自己的復原
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); jumpHist(e.shiftKey ? 1 : -1); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); jumpHist(1); }
  });

  // ── 穩定 DOM（建立一次，不再每次 replaceChildren 重建 36 個圖片按鈕）──
  const partBtns = { head: {}, body: {} }, weapBtns = {}, bladeBtns = {};
  let activeCat = 'all', activeColKey = null, bladeColorInput;
  const apply = (o, mode = 'full', record = true) => { Object.assign(r, o); rebuild(mode); syncUI(); if (record) pushHist(); };
  let picked = 0;
  const cell = (box, i, n, text) => { const b = document.createElement('button'), pic = document.createElement('i'); b.type = 'button'; pic.style.setProperty('--i', i); b.append(pic, text); $(box).style.setProperty('--n', n); $(box).append(b); return b; };
  for (const part of ['head', 'body']) allNames.forEach((n, i) => {
    const b = partBtns[part][n] = cell('#' + part, i, allNames.length, NAMES[n]); b.dataset.cat = CAT[n] || 'folk';
    b.onpointerenter = () => loadPart(n);
    b.onclick = async () => {
      const me = ++picked; b.classList.add('busy'); const ok = await loadPart(n); b.classList.remove('busy');
      if (!ok) return say(`${NAMES[n]}載入失敗，請檢查網路再點一次。`);
      if (me !== picked) return; // 等待時又點了別的
      const both = $('#syncSet').checked, drop = both ? /^(acc|cloth)/ : part === 'head' ? /^acc/ : /^cloth/, next = both ? { head: n, body: n } : { [part]: n };
      if (next.body && r.h === (TALL[r.body] || 1)) next.h = TALL[n] || 1;
      next.col = Object.fromEntries(Object.entries(r.col).filter(([k]) => !drop.test(k)));
      say(''); apply(next, 'full');
    };
  });

  // 兵器與刃色按鈕
  Object.entries(WEAPONS).forEach(([k, t], i, all) => { weapBtns[k] = cell('#weapon', i, all.length, t); weapBtns[k].onclick = () => apply({ weapon: k }, 'full'); });
  for (const [k, [t, c]] of Object.entries(BLADES)) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.style.setProperty('--c', c);
    b.onclick = () => { const col = { ...r.col }; delete col.blade; apply({ blade: k, col }, 'color'); };
    bladeBtns[k] = b; $('#blade').append(b);
  }
  {
    const lbl = document.createElement('label'); lbl.title = '自己挑兵器的顏色';
    bladeColorInput = document.createElement('input'); bladeColorInput.type = 'color';
    bladeColorInput.oninput = () => { r.col.blade = bladeColorInput.value.toLowerCase(); scheduleRebuild('color', true); syncBladeBtns(); };
    bladeColorInput.onchange = () => { ensureFullTex(); rebuild('color', false); pushHist(); };
    lbl.append(bladeColorInput, '自訂'); $('#blade').append(lbl);
  }

  // 分類篩選
  document.querySelectorAll('#partFilter [data-cat]').forEach(b => b.onclick = () => {
    activeCat = b.dataset.cat;
    document.querySelectorAll('#partFilter [data-cat]').forEach(q => q.setAttribute('aria-pressed', q === b));
    for (const part of ['head', 'body']) for (const [n, btn] of Object.entries(partBtns[part])) btn.hidden = activeCat !== 'all' && btn.dataset.cat !== activeCat;
  });

  // 體型滑桿
  let timer = 0, pendingMode = null, pendingFast = false;
  function scheduleRebuild(mode, fast = false) {
    const rank = { scale: 1, color: 2, shape: 3, full: 4 };
    if (!pendingMode || rank[mode] > rank[pendingMode]) pendingMode = mode;
    pendingFast = fast;
    cancelAnimationFrame(timer);
    timer = requestAnimationFrame(() => { const m = pendingMode, f = pendingFast; pendingMode = null; rebuild(m, f); });
  }
  const shapeRow = ([k, [t, lo, hi]]) => {
    const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('output');
    Object.assign(i, { type: 'range', id: 's_' + k, min: lo, max: hi, step: .01 }); o.id = 'o_' + k;
    i.oninput = () => { r[k] = +i.value; o.textContent = Math.round(r[k] * 100) + '%'; scheduleRebuild(k === 'h' ? 'scale' : 'shape'); };
    i.onchange = () => pushHist();
    l.append(t, i, o); return l;
  }, ONFACE = ['hs', 'fw'];
  $('#shape').replaceChildren(...Object.entries(SHAPE).filter(([k]) => !ONFACE.includes(k)).map(shapeRow));

  // ── 捏臉 ──
  const mk = (t, o = {}, ...c) => { const e = Object.assign(document.createElement(t), o); e.append(...c); return e; };
  const faceText = v => v ? (v > 0 ? '+' : '−') + Math.round(Math.abs(v) * 100) : '原樣';
  function faceRow([k, [t, lo, hi]]) {
    const i = mk('input', { type: 'range', id: 'f_' + k, min: -1, max: 1, step: .05, ariaLabel: `${t}，左${lo}右${hi}` }), o = mk('output', { id: 'fo_' + k });
    i.oninput = () => { const v = +i.value; if (v) r.f[k] = v; else delete r.f[k]; o.textContent = faceText(v); scheduleRebuild('shape'); syncFaceSets(); };
    i.onchange = () => pushHist(); i.ondblclick = () => { i.value = 0; i.oninput(); pushHist(); };
    return mk('label', {}, t, mk('small', { textContent: lo }), i, mk('small', { textContent: hi }), o);
  }
  $('#faceSets').replaceChildren(...Object.entries(FACE_SETS).map(([t, f]) => mk('button', { type: 'button', textContent: t, onclick: () => apply({ f: { ...f } }, 'shape') })));
  $('#faceParts').replaceChildren(...Object.keys(FACE).map(t => mk('button', { type: 'button', textContent: t, onclick: () => showFace(t) })));
  $('#faceRows').replaceChildren(...Object.entries(FACE).map(([t, g]) => { const d = mk('div', { className: 'rows' }, ...(t === '臉型' ? ONFACE.map(k => shapeRow([k, SHAPE[k]])) : []), ...Object.entries(g).map(faceRow)); d.dataset.g = t; return d; }));
  function showFace(t) { for (const b of $('#faceParts').children) b.setAttribute('aria-pressed', b.textContent === t); for (const d of $('#faceRows').children) d.hidden = d.dataset.g !== t; }
  const sameFace = (a, b) => FACE_KEYS.every(k => (a[k] || 0) === (b[k] || 0));
  function syncFaceSets() { for (const b of $('#faceSets').children) b.setAttribute('aria-pressed', sameFace(r.f, FACE_SETS[b.textContent])); }
  const randomFace = k => Object.fromEntries(FACE_KEYS.map(n => [n, Math.round((Math.random() + Math.random() - 1) * k * 20) / 20]).filter(([, v]) => v));
  $('#faceDice').onclick = () => apply({ f: randomFace(.9) }, 'shape');
  showFace('臉型');

  // 色票與色盤
  const colLabel = k => ({ hair: '頭髮', skin: '膚色' })[k] || (() => { const g = k.replace(/\d/, ''), same = Object.keys(palette(P, r)).filter(q => q.startsWith(g)); return (g === 'acc' ? '頭飾' : '衣服') + (same.length > 1 ? '一二三四五六七八'[same.indexOf(k)] : ''); })();
  const swGroup = k => k === 'hair' || k === 'skin' ? k : k.startsWith('acc') ? 'acc' : 'cloth';
  function showSwatches(k) {
    activeColKey = k;
    const pal = palette(P, r); if (!k || !pal[k]) { $('#swatches').hidden = true; return; }
    $('#swatches').hidden = false;
    $('#swTitle').textContent = `${colLabel(k)}可以試試`;
    const list = SWATCHES[swGroup(k)] || SWATCHES.cloth;
    $('#swRow').replaceChildren(...list.map(c => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'sw'; b.style.background = c; b.title = c;
      b.onclick = () => { r.col[k] = c; rebuild('color', false); syncCols(); pushHist(); };
      return b;
    }));
    document.querySelectorAll('#cols .col-cell').forEach(el => el.classList.toggle('active', el.dataset.k === k));
  }
  function syncCols() {
    const pal = palette(P, r);
    $('#cols').replaceChildren(...Object.keys(pal).map(k => {
      const cell = document.createElement('div'); cell.className = 'col-cell' + (activeColKey === k ? ' active' : ''); cell.dataset.k = k;
      const i = document.createElement('input'); i.type = 'color'; i.value = r.col[k] || hex(pal[k]);
      i.onfocus = i.onclick = () => showSwatches(k);
      i.oninput = () => { r.col[k] = i.value.toLowerCase(); scheduleRebuild('color', true); cell.querySelector('.rst').hidden = false; };
      i.onchange = () => { ensureFullTex(); rebuild('color', false); pushHist(); };
      const rst = document.createElement('button'); rst.type = 'button'; rst.className = 'rst'; rst.textContent = '↺'; rst.title = `還原${colLabel(k)}原色`; rst.hidden = !r.col[k];
      rst.onclick = e => { e.stopPropagation(); delete r.col[k]; rebuild('color', false); syncCols(); pushHist(); };
      const sp = document.createElement('span'); sp.textContent = colLabel(k); sp.onclick = () => showSwatches(k);
      cell.append(i, rst, sp); return cell;
    }));
    if (activeColKey && !pal[activeColKey]) activeColKey = null;
    showSwatches(activeColKey || Object.keys(pal)[0]);
  }
  function syncBladeBtns() {
    const custom = !!r.col.blade;
    for (const [k, b] of Object.entries(bladeBtns)) b.setAttribute('aria-pressed', !custom && r.blade === k);
    bladeColorInput.value = bladeCol(r); bladeColorInput.parentNode.classList.toggle('on', custom);
  }
  function syncUI() {
    $('#name').value = r.name;
    for (const part of ['head', 'body']) for (const [n, b] of Object.entries(partBtns[part])) b.setAttribute('aria-pressed', r[part] === n);
    for (const [k, b] of Object.entries(weapBtns)) b.setAttribute('aria-pressed', r.weapon === k);
    $('#bladeBox').hidden = !hasBlade(r.weapon);
    syncBladeBtns();
    for (const k of FACE_KEYS) { $('#f_' + k).value = r.f[k] || 0; $('#fo_' + k).textContent = faceText(r.f[k] || 0); } syncFaceSets();
    for (const k in SHAPE) { $('#s_' + k).value = r[k]; $('#o_' + k).textContent = Math.round(r[k] * 100) + '%'; }
    syncCols();
  }

  // ── 角色名錄（localStorage 衣櫃）──
  const WKEY = 'x3d_wardrobe', WMAX = 16;
  function readWardrobe() { try { const a = JSON.parse(localStorage[WKEY] || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
  function writeWardrobe(a) { try { localStorage[WKEY] = JSON.stringify(a); return true; } catch { say('瀏覽器空間不足，沒有存進去，請先移除舊名錄。'); return false; } }
  function snapThumb() {
    const was = [yaw, pitch, zoom]; [yaw, pitch, zoom] = [.3, .04, 1.9]; renderFrame(0); [yaw, pitch, zoom] = was;
    const s = 160, tc = document.createElement('canvas'); tc.width = tc.height = s;
    const gx = tc.getContext('2d'), gl = renderer.domElement, m = Math.min(gl.width, gl.height * .72);
    gx.drawImage(gl, (gl.width - m) / 2, (gl.height - m) * .55, m, m, 0, 0, s, s);
    return tc.toDataURL('image/jpeg', .72);
  }
  function renderWardrobe() {
    const list = readWardrobe();
    if (!list.length) { $('#wardrobe').replaceChildren(Object.assign(document.createElement('div'), { className: 'w-empty', textContent: '尚未收入任何人物，按「收入名錄」就會留在這裡，隨時換回來。' })); return; }
    $('#wardrobe').replaceChildren(...list.map(item => {
      const card = document.createElement('div'); card.className = 'w-card';
      const use = document.createElement('button'); use.type = 'button'; use.className = 'w-use';
      const img = new Image(); img.src = item.thumb || ''; img.alt = '';
      use.append(img, item.name || NAMES[item.recipe?.head] || '無名俠客');
      use.onclick = async () => {
        const q = clean(item.recipe);
        await Promise.all([loadPart(q.head), loadPart(q.body)]);
        r = q; rebuild('full'); syncUI(); pushHist(); say(`已切換為「${item.name || '無名俠客'}」。`);
      };
      const del = document.createElement('button'); del.type = 'button'; del.className = 'w-del'; del.textContent = '×'; del.title = '移除';
      del.onclick = () => { writeWardrobe(readWardrobe().filter(x => x.id !== item.id)); renderWardrobe(); };
      card.append(use, del); return card;
    }));
  }
  $('#saveSlot').onclick = () => {
    const list = readWardrobe(), nm = (r.name || `${NAMES[r.head]}`).slice(0, 24);
    if (list.length >= WMAX) return say(`名錄已滿 ${WMAX} 人，請先移除一位再收入。`);
    const entry = { id: Date.now().toString(36), name: nm, recipe: clean(r), thumb: snapThumb() };
    list.unshift(entry); if (!writeWardrobe(list)) return;
    renderWardrobe();
    say(`已將「${nm}」收入名錄。`);
  };
  renderWardrobe();

  // ── 控制項事件 ──
  $('#name').oninput = e => { r.name = e.target.value.slice(0, 24); if (cur) cur.extras.recipe.name = r.name; syncHash(); };
  $('#name').onchange = () => pushHist();
  $('#share').onclick = async () => {
    syncHash();
    try { await navigator.clipboard.writeText(location.href); say('已複製配方連結，貼給朋友即可打開同一人物。'); }
    catch { say('網址已更新，直接複製瀏覽器網址列即可分享。'); }
  };
  $('#reset').onclick = () => {
    const next = { col: {}, f: {} };
    for (const k in SHAPE) next[k] = 1;
    next.h = TALL[r.body] || 1;
    apply(next, 'full');
  };
  $('#dice').onclick = async () => {
    const pick = a => a[Math.random() * a.length | 0], rnd = (a, b) => +(a + Math.random() * (b - a)).toFixed(2);
    const n = clean({
      name: r.name, head: pick(allNames), body: pick(allNames), weapon: pick(Object.keys(WEAPONS)), blade: pick(Object.keys(BLADES)),
      h: rnd(.9, 1.1), fat: rnd(.9, 1.2), sh: rnd(.92, 1.12), hs: rnd(.95, 1.15), fw: rnd(.95, 1.06), ws: rnd(.9, 1.15), f: randomFace(.6),
    });
    n.h = clamp(+(n.h * (TALL[n.body] || 1)).toFixed(2), SHAPE.h[1], SHAPE.h[2]);
    const me = ++picked, ok = await Promise.all([loadPart(n.head), loadPart(n.body)]); if (me !== picked) return; if (!ok[0] || !ok[1]) return say('零件載入失敗，請檢查網路再試一次。');
    const hue = Math.random();
    Object.keys(palette(P, n)).filter(k => k.startsWith('cloth')).slice(0, 2).forEach((k, i) => n.col[k] = '#' + new THREE.Color().setHSL((hue + i * .45) % 1, .4, .3 + i * .2).getHexString());
    r = n; rebuild('full'); syncUI(); pushHist();
  };

  // 輸出 / 打開 / 拖放 / 進遊戲試用
  const file = async () => { ensureFullTex(); return toGLB(cur, new Uint8Array(await (await new Promise(ok => cv.toBlob(ok, 'image/jpeg', .9))).arrayBuffer())); };
  $('#save').onclick = async () => {
    const b = await file(), a = document.createElement('a'), n = (r.name || 'person').replace(/[\\/:*?"<>|\s]+/g, '_') + '.glb';
    a.href = URL.createObjectURL(b); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
    say(`已輸出 ${n}（${(b.size / 1048576).toFixed(2)} MB）。之後按「打開」或拖進視窗可以再改。`);
  };
  async function openGlbFile(f) {
    if (!f) return;
    try {
      const v = new DataView(await f.arrayBuffer());
      if (v.byteLength < 28 || v.getUint32(0, true) !== 0x46546C67) throw 0;
      const jLen = v.getUint32(12, true); if (20 + jLen > v.byteLength) throw 0;
      const j = JSON.parse(new TextDecoder().decode(new Uint8Array(v.buffer, 20, jLen))), q = j.nodes?.[0]?.extras?.recipe;
      if (!q) throw 0;
      const cleaned = clean(q);
      await Promise.all([loadPart(cleaned.head), loadPart(cleaned.body)]);
      r = cleaned; rebuild('full'); syncUI(); pushHist(); say('已打開，可以接著改。');
    } catch { say('這個檔案不是從這裡輸出的人物，打不開。'); }
  }
  $('#open').onchange = async e => { await openGlbFile(e.target.files?.[0]); e.target.value = ''; };
  let dragDepth = 0;
  addEventListener('dragenter', e => { if (e.dataTransfer?.types?.includes('Files')) { dragDepth++; $('#dropHint').hidden = false; } });
  addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropHint').hidden = true; } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', async e => { e.preventDefault(); dragDepth = 0; $('#dropHint').hidden = true; await openGlbFile(e.dataTransfer?.files?.[0]); });

  $('#slot').replaceChildren(...SLOTS.map(k => new Option(SLOT_LABEL(k), k)));
  const stash = async () => (await caches.open('x3d-try')).put('try.glb', new Response(await file()));
  const play = async () => { try { await stash(); location.href = 'index.html?try=hero'; } catch { say('帶不進去：瀏覽器不給暫存，請先到「存檔」輸出模型。'); } };
  $('#play').onclick = play;
  $('#back').onclick = e => { if (globalThis.caches && JSON.stringify(r) !== JSON.stringify(fresh())) { e.preventDefault(); play(); } }; // 捏過的人直接當主角帶回去；沒動過就單純回遊戲
  $('#try').onclick = async () => {
    if (!globalThis.caches) return say('此環境不支援暫存預覽，請先輸出模型。');
    const w = open('', '_blank');
    try {
      await stash();
      const u = 'index.html?try=' + $('#slot').value;
      if (w) w.location = new URL(u, location.href); else location.href = u;
    } catch { w?.close(); say('暫存失敗，請先輸出模型。'); }
  };

  // 書籤分頁
  let backView = null;
  const showTab = t => {
    if (t === 'face' && !backView) { backView = [yaw, pitch, zoom]; [yaw, pitch, zoom] = [.25, .02, 3.4]; } else if (t !== 'face' && backView) { [yaw, pitch, zoom] = backView; backView = null; } // 捏臉時湊近看，離開就回到原本的距離
    $('#face').setAttribute('aria-pressed', zoom > 1.4);
    document.querySelectorAll('#tabs [data-tab]').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t));
    document.querySelectorAll('.pane').forEach(p => p.hidden = p.dataset.pane !== t); $('#partFilter').hidden = t !== 'head' && t !== 'body';
  };
  document.querySelectorAll('#tabs [data-tab]').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  showTab('head');

  // 動作與舞台按鈕
  document.querySelectorAll('#moves [data-m]').forEach(b => b.onclick = () => {
    move = b.dataset.m; T = 0;
    document.querySelectorAll('#moves [data-m]').forEach(q => q.setAttribute('aria-pressed', q === b));
  });
  $('#face').onclick = () => { zoom = zoom > 1.4 ? 1 : 2.5; pitch = .04; $('#face').setAttribute('aria-pressed', zoom > 1.4); };
  $('#spin').onclick = () => { autoSpin = !autoSpin; $('#spin').setAttribute('aria-pressed', autoSpin); };
  $('#night').onclick = () => {
    nightMode = !nightMode; $('#night').setAttribute('aria-pressed', nightMode); paintSky();
  };
  $('#camReset').onclick = () => { yaw = .4; pitch = .04; zoom = 1; autoSpin = false; $('#spin').setAttribute('aria-pressed', false); $('#face').setAttribute('aria-pressed', false); };
  $('#snap').onclick = () => {
    ensureFullTex(); renderFrame(0);
    renderer.domElement.toBlob(b => {
      if (!b) return;
      const a = document.createElement('a'), n = (r.name || 'person').replace(/[\\/:*?"<>|\s]+/g, '_') + '.png';
      a.href = URL.createObjectURL(b); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
      say(`已保存截圖 ${n}。`);
    }, 'image/png');
  };

  // 相機互動：支援單指旋轉（yaw + pitch）、雙指捏合縮放、滾輪縮放、雙擊重置
  const gl = $('#gl'), ptrs = new Map(); let pinchDist = 0;
  gl.onpointerdown = e => {
    gl.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinchDist = Math.hypot(a.x - b.x, a.y - b.y); }
  };
  gl.onpointermove = e => {
    const prev = ptrs.get(e.pointerId); if (!prev) return;
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    prev.x = e.clientX; prev.y = e.clientY;
    if (ptrs.size === 1) {
      yaw -= dx * .01; pitch = clamp(pitch + dy * .005, -.1, .45);
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], dist = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0) zoom = clamp(zoom * (dist / pinchDist), .8, 3.6);
      pinchDist = dist; $('#face').setAttribute('aria-pressed', zoom > 1.4);
    }
  };
  // 點臉上的五官，直接跳到那一組滑桿
  let tap = null; const tv = new THREE.Vector3();
  gl.addEventListener('pointerdown', e => tap = ptrs.size === 1 ? [e.clientX, e.clientY] : null);
  gl.addEventListener('pointerup', e => {
    if (!tap || zoom < 1.4 || Math.hypot(e.clientX - tap[0], e.clientY - tap[1]) > 6) return;
    const m = P[r.head].mark, bn = P[r.body].ex.neck, hn = P[r.head].ex.neck, box = gl.getBoundingClientRect(); let best = null, bd = 1e9; const unit = [];
    const at = (x, y, z) => { tv.set((x - hn[0]) * r.hs * r.fw + bn[0], (y - hn[1]) * r.hs + bn[1], (z - hn[2]) * r.hs + bn[2]); tv.y = (tv.y - 1.62) * 1.14 + 1.62; tv.x *= 1.14; tv.z *= 1.14; tv.multiplyScalar(r.h).applyAxisAngle(THREE.Object3D.DEFAULT_UP, -yaw).project(cam); return [box.left + (tv.x + 1) / 2 * box.width, box.top + (1 - tv.y) / 2 * box.height]; };
    for (const [t, x, y, z] of [['眼', m.ex, m.ey, -.03], ['眼', -m.ex, m.ey, -.03], ['眉', m.ex, m.by + .004, -.03], ['眉', -m.ex, m.by + .004, -.03], ['鼻', 0, m.ny + .01, 0], ['口', 0, m.my, -.01], ['臉型', 0, m.cy, -.02], ['臉型', .085, m.my, -.06], ['臉型', -.085, m.my, -.06]]) { const [a, b] = at(x, y, m.tip + z), d = Math.hypot(a - e.clientX, b - e.clientY); if (d < bd) { bd = d; best = t; } unit.push(b); }
    if (bd < Math.max(26, Math.abs(unit[0] - unit[5]) * .45)) { showTab('face'); showFace(best); }
  });
  const endPtr = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinchDist = 0; };
  gl.onpointerup = gl.onpointercancel = endPtr;
  gl.onwheel = e => { zoom = clamp(zoom * Math.exp(-e.deltaY * .0015), .8, 3.6); $('#face').setAttribute('aria-pressed', zoom > 1.4); e.preventDefault(); };
  gl.ondblclick = () => $('#camReset').click();

  // 初次繪製與釋放載入畫面
  rebuild('full'); syncUI(); pushHist();
  $('#load').remove();
  pace(draw, busy => busy || move !== 'idle' || autoSpin ? ECO ? SLOW : FAST : 95); // 站著不動時畫面是靜止的，一秒十幀就夠

  scenery();

  window.__maker = {
    P, get r() { return r; },
    set: async o => {
      const next = clean({ ...r, ...o });
      await Promise.all([loadPart(next.head), loadPart(next.body)]);
      r = next; rebuild('full'); syncUI(); pushHist();
    },
    view: (y, z, m, p = .04) => { yaw = y; zoom = z; pitch = p; if (m) { move = m; T = 0; document.querySelectorAll('#moves [data-m]').forEach(q => q.setAttribute('aria-pressed', q.dataset.m === m)); } },
    file, assemble: q => assemble(P, clean(q)), undo: () => jumpHist(-1), redo: () => jumpHist(1),
    ensureAll: () => Promise.all(allNames.map(loadPart)),
  };
}
if (globalThis.document?.querySelector('#panel')) main().catch(showFail);
