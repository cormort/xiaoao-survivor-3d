// 捏人：把 parts/ 裡的頭與身體、程序生成的兵器組成一個人，調體型與顏色，輸出遊戲用的 .glb
// 配方存在網址 # 後面，也寫進輸出的模型，之後可以打開再改
import * as THREE from 'three';
import { GLTFLoader } from './../vendor/jsm/loaders/GLTFLoader.js';
import { bendPatch, bendUniforms } from './bend.js';

const NAMES = { linghu: '令狐沖', yingying: '任盈盈', dongfang: '東方不敗', yue_buqun: '岳不群', ning_zhongze: '寧中則', yue_lingshan: '岳靈珊', lu_dayou: '陸大有', boss_yu: '余滄海', boss_tian: '田伯光', boss_zuo: '左冷禪', boss_ding: '丁勉', boss_fei: '費彬', boss_shangguan: '上官雲', boss_ren: '任我行', brown: '蒙面客', green: '青衫客', gray: '頭巾客', archer: '斗笠客', npc_granny: '老婆婆', npc_strongman: '鐵匠', npc_boy: '小學徒', npc_maiden: '少女俠' };
const WEAPONS = { none: '空手', sword: '劍', blade: '刀', dual: '雙劍', bow: '弓' }, BLADES = { steel: ['鋼', '#ccdbeb'], jade: ['玉', '#9effc2'], ember: ['赤', '#ffa88f'], gold: ['金', '#ffcc4d'] }, STRIP = .03, SW = ['steel', 'jade', 'ember', 'gold', 'wood', 'dark'];
const SHAPE = { h: ['身高', .6, 1.3], fat: ['胖瘦', .8, 1.5], sh: ['肩寬', .85, 1.25], hs: ['頭大小', .8, 1.45], fw: ['臉寬', .85, 1.2] };
const TALL = { npc_boy: .7, npc_granny: .9, npc_strongman: 1.06, npc_maiden: .95 }; // 模型都是同一高度，換上這些身體時帶出合適的身高
const SLOTS = ['yue_buqun', 'ning_zhongze', 'yue_lingshan', 'lu_dayou', 'boss_yu', 'boss_tian', 'boss_zuo', 'boss_fei', 'boss_ding', 'boss_shangguan', 'boss_ren']; // ponytail: 雜兵同時兩百多人，要先減面才能用；主角是另一套骨架，都不列
const fresh = () => ({ name: '', head: 'linghu', body: 'boss_fei', weapon: 'sword', blade: 'steel', h: 1, fat: 1, sh: 1, hs: 1, fw: 1, col: {} });
const $ = s => document.querySelector(s), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hex = c => '#' + c.map(v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0')).join(''), rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

// 配方可能來自網址或別人的檔案，只收認得的值
export function clean(o) {
  const r = fresh(); if (!o || typeof o !== 'object') return r;
  r.name = String(o.name || '').slice(0, 24); for (const k of ['head', 'body']) if (Object.hasOwn(NAMES, o[k])) r[k] = o[k]; if (Object.hasOwn(WEAPONS, o.weapon)) r.weapon = o.weapon; if (Object.hasOwn(BLADES, o.blade)) r.blade = o.blade;
  for (const k in SHAPE) if (Number.isFinite(o[k])) r[k] = clamp(o[k], SHAPE[k][1], SHAPE[k][2]); for (const k in o.col || {}) if (/^(hair|skin|acc\d|cloth\d)$/.test(k) && /^#[0-9a-f]{6}$/i.test(o.col[k])) r.col[k] = o.col[k]; return r;
}

// ── 換色：貼圖上每個顏色看它靠近色盤哪幾色，跟著一起移動 ──
const luma = c => c[0] * .3 + c[1] * .59 + c[2] * .11, tone = c => { const y = luma(c); return [.6 * y, c[2] - y, c[0] - y]; }, dist2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
function recolor(img, pairs, rows = Math.floor(img.height * (1 - STRIP))) { // pairs：[原色, 新色]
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
    d[i] += m[0]; d[i + 1] += m[1]; d[i + 2] += m[2]; // Uint8Clamped 會自己夾住
  }
}
// 每個零件可換的顏色：{鍵: 原色}
export function palette(P, r) {
  const h = P[r.head].ex, b = P[r.body].ex, out = { hair: h.hair, skin: h.skin }; h.acc.forEach((c, i) => out['acc' + i] = c);
  b.cloth.forEach((c, i) => { if (dist2(tone(c), tone(b.hand)) > .006) out['cloth' + i] = c; }); return out;
}
let patchCv;
function paint(P, r, cv) {
  const pal = palette(P, r), h = P[r.head], b = P[r.body], S = 1024, maxRow = Math.floor(S * (1 - STRIP)), x = cv.getContext('2d', { willReadFrequently: true }), to = k => r.col[k] ? rgb(r.col[k]) : pal[k];
  if (cv.width !== S * 2 || cv.height !== S) { cv.width = S * 2; cv.height = S; }
  x.drawImage(h.img, 0, 0, S, S); x.drawImage(b.img, S, 0, S, S);
  const run = (ox, keys, more = []) => { const pairs = [...keys.map(k => [pal[k], to(k)]), ...more]; if (pairs.some(p => p[0] !== p[1])) { const im = x.getImageData(ox, 0, S, S); recolor(im, pairs); x.putImageData(im, ox, 0); } }, has = q => Object.keys(pal).filter(k => k.startsWith(q));
  run(0, ['hair', 'skin', ...has('acc')]);
  // 臉上不吃頭飾色（嘴唇會跟著變），眼睛再加上不吃頭髮色：僅針對該區 UV 包圍盒重繪並蓋回
  const { pos, uv, index } = h.head, e = h.ex.eye, [, ny, nz] = h.ex.neck, patch = (skip, inside) => {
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
    if (!patchCv) { patchCv = document.createElement('canvas'); patchCv.width = patchCv.height = S; }
    const y = patchCv.getContext('2d', { willReadFrequently: true });
    y.drawImage(h.img, x0, y0, bw, bh, x0, y0, bw, bh);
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
  patch(/^acc/, (ax, y) => ax < .08 && y > ny - .03 && y < e + .03); patch(/^(hair|acc)/, (ax, y) => ax < .055 && Math.abs(y - e) < .012);
  run(S, has('cloth'), [[b.ex.hand, to('skin')]]); // 手的膚色跟著臉
}

// ── 兵器：形狀與 rig_foe.py 的 weap() 相同，單位為身高 2 ──
function weapon(kind, blade, g, side) { // g：柄心 x、y、拳前緣 z、手臂方向、掌心方向
  const V = [], F = [], C = [], quad = (n, m, seg, c) => { for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; F.push([n + i, n + j, m + j], [n + i, m + j, m + i]); C.push(c, c); } }, fan = (ids, c) => { for (let i = 1; i + 1 < ids.length; i++) { F.push([ids[0], ids[i], ids[i + 1]]); C.push(c); } };
  const rod = (r, z0, z1, c, flat = 1, seg = 6, r1 = r) => { const n = V.length; for (const [z, q] of [[z0, r], [z1, r1]]) for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2; V.push([Math.cos(a) * q, Math.sin(a) * q * flat, z]); } quad(n, n + seg, seg, c); fan([...Array(seg).keys()].map(i => n + i), c); fan([...Array(seg).keys()].map(i => n + seg + i), c); };
  if (kind === 'bow') {
    const [, , , dx, dy, nx, ny] = g, ux = nx * .3 - dx * .95, uy = ny * .3 - dy * .95, q = [...Array(9)].map((_, i) => { const a = -1.35 + i * .3375, k = (1 - Math.cos(a)) * .22; return [ux * k, uy * k, -Math.sin(a) * .62]; });
    const seg = (a, b, w, h, c) => { const n = V.length; for (const p of [a, b]) for (const [s, t] of [[-w, 0], [w, 0], [0, -h]]) V.push([p[0] + nx * s + ux * t, p[1] + ny * s + uy * t, p[2]]); quad(n, n + 3, 3, c); };
    for (let i = 0; i < 8; i++) seg(q[i], q[i + 1], .016, .03, 'wood'); seg(q[0], q[8], .005, .008, 'steel');
  } else {
    const L = kind === 'dual' ? .62 : .95; rod(.018, -.13, .07, 'dark'); rod(.026, -.13, -.165, 'gold'); rod(.06, .07, .095, 'gold', .45, 8);
    if (kind === 'blade') { const o = [[-.03, .09], [-.035, .5], [-.01, .8], [.10, L + .1], [.13, .75], [.125, .45], [.05, .09]], n = V.length; for (const s of [-1, 1]) for (const [a, z] of o) V.push([s * .012, -a, z]); const ids = o.map((_, i) => n + i); fan(ids, blade); fan(ids.map(i => i + 7), blade); quad(n, n + 7, 7, blade); }
    else { rod(.034, .095, L, blade, .22, 4); rod(.034, L, L + .12, blade, .22, 4, .002); }
  }
  const pos = [], uv = [], nor = []; // 逐面攤開、正反各一片，不必管朝向
  F.forEach((t, i) => { const u = (SW.indexOf(C[i]) + .5) / 8; for (const T of [t, [t[0], t[2], t[1]]]) { const [a, b, c] = T.map(v => new THREE.Vector3(...V[v])), m = b.sub(a).cross(c.sub(a)).normalize(); for (const v of T) { nor.push(m.x, m.y, m.z); const p = V[v]; pos.push(p[0] + g[0], p[1] + g[1], p[2] + g[2] - (kind === 'bow' ? .045 : .066)); uv.push(u, 1 - STRIP * .35); } } });
  return { pos, uv, nor };
}

function normals(pos, index) { // 同位置的頂點合併計算，貼圖接縫處才不會有折線
  const id = new Map(), w = new Int32Array(pos.length / 3), N = [], out = new Float32Array(pos.length);
  for (let i = 0; i < w.length; i++) { const k = `${Math.round(pos[i * 3] * 1e4)},${Math.round(pos[i * 3 + 1] * 1e4)},${Math.round(pos[i * 3 + 2] * 1e4)}`; let n = id.get(k); if (n === undefined) { n = id.size; id.set(k, n); N.push(0, 0, 0); } w[i] = n; }
  for (let i = 0; i < index.length; i += 3) { const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], u = [0, 1, 2].map(k => pos[b + k] - pos[a + k]), v = [0, 1, 2].map(k => pos[c + k] - pos[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[w[q / 3] * 3 + k] += n[k]; }
  for (let i = 0; i < w.length; i++) { const n = w[i] * 3, l = Math.hypot(N[n], N[n + 1], N[n + 2]) || 1; for (let k = 0; k < 3; k++) out[i * 3 + k] = N[n + k] / l; } return out;
}

// 依配方組出一個人：頂點資料與關節
export function assemble(P, r) {
  const B = P[r.body], H = P[r.head], b = B.body, h = H.head, bn = B.ex.neck, hn = H.ex.neck, [sx, sy, ex, ey, az] = B.ex.joint, pos = [], uv = [], bend = [...b.bend], soft = [...b.soft], index = [...b.index], flat = [], hands = r.weapon === 'none' ? [] : r.weapon === 'dual' ? [1, -1] : r.weapon === 'bow' ? [1] : [-1];
  const wide = y => { const w = 1 - ss(bn[1] - .16, bn[1] - .03, y); return [1 + (r.fat - 1) * w, (1 + (r.fat - 1) * w) * (1 + (r.sh - 1) * ss(1, 1.35, y) * w)]; }, dx = sx * (wide(Math.min(sy, bn[1] - .16))[1] - 1), L = Math.hypot(ex - sx, ey - sy), ax = [(ex - sx) / L, (ey - sy) / L];
  for (let i = 0; i < b.pos.length / 3; i++) {
    let x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = b.pos[i * 3 + 2]; const s = x > 0 ? 1 : -1, a = b.bend[i * 4 + 2]; if (hands.includes(s)) { x += b.fist[i * 3]; y += b.fist[i * 3 + 1]; z += b.fist[i * 3 + 2]; }
    const [k, kx] = wide(y), up = ss(.35, .95, y), leg = .175 - .06 * clamp(y, 0, 1), lk = 1 + (r.fat - 1) * ss(.02, .3, y), X = Math.abs(x);
    const tx = X * kx * up + (leg + (X - leg) * lk) * (1 - up), tz = z * (k * up + lk * (1 - up)); // 軀幹整圈放大；腿繞自己的軸變粗，站姿不變
    const t = (X - sx) * ax[0] + (y - sy) * ax[1], px = sx + ax[0] * t, py = sy + ax[1] * t, q = 1 + (r.fat - 1) * .6 * (1 - ss(L * 1.2, L * 1.7, t)), mx = px + (X - px) * q + dx, my = py + (y - py) * q, mz = -az + (z + az) * q; // 手臂外移、變粗，手掌大小不變
    pos.push(s * (tx + (mx - tx) * a), y + (my - y) * a, tz + (mz - tz) * a); uv.push(.5 + b.uv[i * 2] / 2, b.uv[i * 2 + 1]);
  }
  const n = pos.length / 3; for (let i = 0; i < h.pos.length / 3; i++) { pos.push((h.pos[i * 3] - hn[0]) * r.hs * r.fw + bn[0], (h.pos[i * 3 + 1] - hn[1]) * r.hs + bn[1], (h.pos[i * 3 + 2] - hn[2]) * r.hs + bn[2]); uv.push(h.uv[i * 2] / 2, h.uv[i * 2 + 1]); } for (const v of h.bend) bend.push(v); for (const v of h.soft) soft.push(v); for (const v of h.index) index.push(v + n);
  for (const s of hands) { const g = B.ex.grip.slice(s > 0 ? 0 : 7, s > 0 ? 7 : 14); g[0] += s * dx; const w = weapon(r.weapon, r.blade, g, s), m = pos.length / 3; for (const v of w.pos) pos.push(v); for (const v of w.nor) flat.push(v); w.uv.forEach((v, i) => uv.push(i % 2 ? v : .5 + v / 2)); for (let i = 0; i < w.pos.length / 3; i++) { bend.push(0, 0, 1, 1); soft.push(0, 0, 0, 1); index.push(m + i); } }
  const idx = new Uint16Array(index), p = new Float32Array(pos), N = normals(p, idx); N.set(flat, N.length - flat.length); return { attr: { POSITION: p, NORMAL: N, TEXCOORD_0: new Float32Array(uv), _BEND: new Float32Array(bend), _SOFT: new Float32Array(soft) }, index: idx, extras: { joint: [sx + dx, sy, ex + dx, ey, az], scale: r.h, ...(r.weapon === 'bow' && { bow: true }), recipe: r } };
}

export function toGLB({ attr, index, extras }, jpg) {
  const parts = [], views = [], accessors = []; let len = 0; const pad = n => (4 - n % 4) % 4, add = u8 => { views.push({ buffer: 0, byteOffset: len, byteLength: u8.length }); parts.push(u8, new Uint8Array(pad(u8.length))); len += u8.length + pad(u8.length); return views.length - 1; }, bytes = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const acc = (a, n, type, more) => accessors.push({ bufferView: add(bytes(a)), componentType: a instanceof Uint16Array ? 5123 : 5126, count: a.length / n, type, ...more }) - 1, N = { POSITION: 3, NORMAL: 3, TEXCOORD_0: 2, _BEND: 4, _SOFT: 4 }, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; attr.POSITION.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const attributes = Object.fromEntries(Object.entries(attr).map(([k, a]) => [k, acc(a, N[k], 'VEC' + N[k], k === 'POSITION' ? { min: lo, max: hi } : {})])), indices = acc(index, 1, 'SCALAR'), image = add(jpg);
  const J = new TextEncoder().encode(JSON.stringify({ asset: { version: '2.0', generator: 'xiaoao maker' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'person', mesh: 0, scale: [extras.scale, extras.scale, extras.scale], extras }], meshes: [{ primitives: [{ attributes, indices, material: 0 }] }], materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }], textures: [{ source: 0 }], images: [{ bufferView: image, mimeType: 'image/jpeg' }], accessors, bufferViews: views, buffers: [{ byteLength: len }] })), jp = pad(J.length), u32 = (...v) => new Uint8Array(new Uint32Array(v).buffer);
  return new Blob([u32(0x46546C67, 2, 28 + J.length + jp + len), u32(J.length + jp, 0x4E4F534A), J, new Uint8Array(jp).fill(32), u32(len, 0x004E4942), ...parts], { type: 'model/gltf-binary' });
}

// ── 頁面 ──
async function main() {
  const P = {}, loader = new GLTFLoader(), allNames = Object.keys(NAMES); let done = 0;
  await Promise.all(allNames.map(async n => {
    try {
      const g = await loader.loadAsync(`parts/${n}.glb`), p = P[n] = {};
      g.scene.traverse(o => { if (!o.isMesh) return; const a = o.geometry.attributes; p.ex = o.userData; p.img = o.material.map.image; p[o.name] = { pos: a.position.array, uv: a.uv.array, bend: a._bend.array, soft: a._soft.array, fist: a._fist?.array, index: o.geometry.index.array }; });
    } catch {} finally { $('#load i').style.width = ++done / allNames.length * 100 + '%'; }
  }));
  const names = allNames.filter(n => P[n]);
  let r; try { r = clean(JSON.parse(decodeURIComponent(location.hash.slice(1)))); } catch { r = fresh(); }
  if (!P[r.head]) r.head = names[0]; if (!P[r.body]) r.body = names[0];
  const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, .1, 40); renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05; renderer.shadowMap.enabled = true;
  const sun = new THREE.DirectionalLight('#fff', 2.4); sun.position.set(2.5, 5, 4); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 }); sun.shadow.normalBias = .02; scene.add(sun, new THREE.HemisphereLight('#dfeaff', '#8a7a62', 1.5)); scene.background = new THREE.Color('#2b2f3a');
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.32, .12, 48), new THREE.MeshLambertMaterial({ color: '#8d8778' })); floor.position.y = -.06; floor.receiveShadow = true; scene.add(floor);
  const ramp = new THREE.DataTexture(new Uint8Array([95, 150, 215, 255]), 4, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const cv = document.createElement('canvas'), map = new THREE.CanvasTexture(cv); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; const act = new THREE.InstancedBufferAttribute(new Float32Array(4), 4), M = new THREE.Matrix4();
  const bendU = bendUniforms([0, 0, 0, 0, 0], false), patch = bendPatch([0, 0, 0, 0, 0], false, bendU);
  const mat = new THREE.MeshToonMaterial({ map, gradientMap: ramp }), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  mat.onBeforeCompile = depth.onBeforeCompile = patch; mat.customProgramCacheKey = () => 'maker_toon'; depth.customProgramCacheKey = () => 'maker_depth';
  let body, cur, move = 'idle', yaw = .35, zoom = 1, T = 0, last = performance.now(), painted = '';
  const syncHash = () => history.replaceState(null, '', '#' + encodeURIComponent(JSON.stringify(r)));
  function rebuild() {
    cur = assemble(P, r); const key = JSON.stringify([r.head, r.body, r.col]); if (key !== painted) { paint(P, r, cv); map.needsUpdate = true; painted = key; }
    const [sx, sy, ex, ey, az] = cur.extras.joint;
    Object.assign(bendU.uJointA.value, { x: sx, y: sy, z: ex, w: ey });
    Object.assign(bendU.uJointB.value, { x: -az, y: cur.extras.bow ? 1 : 0 });
    const g = new THREE.BufferGeometry(), a = cur.attr, set = (n, v, k) => g.setAttribute(n, new THREE.BufferAttribute(v, k)); set('position', a.POSITION, 3); set('normal', a.NORMAL, 3); set('uv', a.TEXCOORD_0, 2); set('_bend', a._BEND, 4); set('_soft', a._SOFT, 4); g.setIndex(new THREE.BufferAttribute(cur.index, 1)); g.setAttribute('aAct', act);
    if (body) { scene.remove(body); body.geometry.dispose(); body.dispose(); }
    body = new THREE.InstancedMesh(g, mat, 1); body.customDepthMaterial = depth; body.frustumCulled = false; body.castShadow = body.receiveShadow = true; body.setMatrixAt(0, M.makeScale(r.h, r.h, r.h)); scene.add(body);
    syncHash();
  }
  function pose(dt) { // 與遊戲同一組參數
    T += dt; const c = T % 1.1, hit = move === 'hit' ? (c < .3 ? -c / .3 * .35 : c < .45 ? (c - .3) / .15 * 1.35 - .35 : Math.max(0, 1 - (c - .45) / .4)) : 0; act.setXYZW(0, T * 9, move === 'walk' ? 1 : 0, r.weapon === 'bow' ? 0 : hit, move === 'hit' && r.weapon === 'bow' ? Math.min(1, c * 3) : 0); act.needsUpdate = true;
  }
  function draw(now) { pose(Math.max(0, Math.min(.05, (now - last) / 1000))); last = now; const w = innerWidth, h = innerHeight, side = w > 820 ? $('#panel').offsetWidth : 0, vh = side ? h : h * .5; renderer.setPixelRatio(Math.min(2, devicePixelRatio)); if (renderer.domElement.clientWidth !== w - side || cam.userData.h !== vh) { renderer.setSize(w - side, vh); cam.aspect = (w - side) / vh; cam.userData.h = vh; cam.updateProjectionMatrix(); } const d = 6 / zoom, y = zoom > 1.4 ? 1.72 * r.h : 1.02 * Math.max(1, r.h); cam.position.set(Math.sin(yaw) * d, y + .12 * d, Math.cos(yaw) * d); cam.lookAt(0, y, 0); renderer.render(scene, cam); requestAnimationFrame(draw); }

  // 縮圖：頭或身體單獨畫一張
  function thumb(n, part) {
    const q = P[n][part], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(q.pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(q.uv, 2)); g.setIndex(new THREE.BufferAttribute(q.index, 1)); g.computeVertexNormals();
    const t = new THREE.Texture(P[n].img); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: t })), c = new THREE.PerspectiveCamera(20, 1, .1, 20), y = part === 'head' ? P[n].ex.neck[1] + .12 : 1.02; c.position.set(part === 'head' ? .45 : .9, y + .1, part === 'head' ? 1.65 : 5.6); c.lookAt(0, y, 0); scene.add(m); renderer.render(scene, c); scene.remove(m); const u = renderer.domElement.toDataURL('image/webp', .8); g.dispose(); t.dispose(); m.material.dispose(); return u;
  }
  floor.visible = false; renderer.setPixelRatio(1); renderer.setSize(200, 200, false); const pics = Object.fromEntries(names.map(n => [n, { head: thumb(n, 'head'), body: thumb(n, 'body') }])); floor.visible = true;

  const btn = (text, on, click, pic) => { const b = document.createElement('button'); b.type = 'button'; if (pic) { const i = new Image(); i.src = pic; i.alt = ''; b.append(i); } b.append(text); b.setAttribute('aria-pressed', on); b.onclick = click; return b; }, set = o => { Object.assign(r, o); rebuild(); ui(); };
  function ui() {
    $('#name').value = r.name;
    for (const part of ['head', 'body']) $('#' + part).replaceChildren(...names.map(n => btn(NAMES[n], r[part] === n, () => { const drop = part === 'head' ? /^(hair|skin|acc)/ : /^cloth/; set({ [part]: n, ...(part === 'body' && r.h === (TALL[r.body] || 1) && { h: TALL[n] || 1 }), col: Object.fromEntries(Object.entries(r.col).filter(([k]) => !drop.test(k) || k === 'hair' || k === 'skin')) }); }, pics[n][part])));
    $('#weapon').replaceChildren(...Object.entries(WEAPONS).map(([k, t]) => btn(t, r.weapon === k, () => set({ weapon: k })))); $('#blade').hidden = ['none', 'bow'].includes(r.weapon); $('#blade').replaceChildren(...Object.entries(BLADES).map(([k, [t, c]]) => { const b = btn(t, r.blade === k, () => set({ blade: k })); b.style.setProperty('--c', c); return b; }));
    for (const k in SHAPE) { $('#s_' + k).value = r[k]; $('#o_' + k).textContent = Math.round(r[k] * 100) + '%'; }
    const pal = palette(P, r), label = k => ({ hair: '頭髮', skin: '膚色' })[k] || (k.startsWith('acc') ? '頭飾' : '衣服'); $('#cols').replaceChildren(...Object.keys(pal).map(k => { const l = document.createElement('label'), i = document.createElement('input'); i.type = 'color'; i.value = r.col[k] || hex(pal[k]); i.oninput = () => { r.col[k] = i.value; later(); }; l.append(i, label(k)); return l; }));
  }
  let timer = 0; const later = () => { cancelAnimationFrame(timer); timer = requestAnimationFrame(rebuild); };
  $('#shape').replaceChildren(...Object.entries(SHAPE).map(([k, [t, lo, hi]]) => { const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('output'); Object.assign(i, { type: 'range', id: 's_' + k, min: lo, max: hi, step: .01 }); o.id = 'o_' + k; i.oninput = () => { r[k] = +i.value; o.textContent = Math.round(r[k] * 100) + '%'; later(); }; l.append(t, i, o); return l; }));
  $('#name').oninput = e => { r.name = e.target.value.slice(0, 24); if (cur) cur.extras.recipe.name = r.name; syncHash(); };
  $('#reset').onclick = () => { r.col = {}; for (const k in SHAPE) r[k] = 1; r.h = TALL[r.body] || 1; set({}); };
  $('#dice').onclick = () => { const pick = a => a[Math.random() * a.length | 0], rnd = (a, b) => +(a + Math.random() * (b - a)).toFixed(2), n = clean({ name: r.name, head: pick(names), body: pick(names), weapon: pick(Object.keys(WEAPONS)), blade: pick(Object.keys(BLADES)), h: rnd(.9, 1.1), fat: rnd(.9, 1.2), sh: rnd(.92, 1.12), hs: rnd(.95, 1.15), fw: rnd(.95, 1.06) }), hue = Math.random(); n.h = +(n.h * (TALL[n.body] || 1)).toFixed(2); Object.keys(palette(P, n)).filter(k => k.startsWith('cloth')).slice(0, 2).forEach((k, i) => n.col[k] = '#' + new THREE.Color().setHSL((hue + i * .45) % 1, .4, .3 + i * .2).getHexString()); r = n; set({}); };
  const file = async () => toGLB(cur, new Uint8Array(await (await new Promise(ok => cv.toBlob(ok, 'image/jpeg', .9))).arrayBuffer())), say = t => $('#msg').textContent = t;
  $('#save').onclick = async () => { const b = await file(), a = document.createElement('a'), n = (r.name || 'person').replace(/[\\/:*?"<>|\s]+/g, '_') + '.glb'; a.href = URL.createObjectURL(b); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); say(`已輸出 ${n}（${(b.size / 1048576).toFixed(1)} MB）。之後按「打開」可以再改。`); };
  $('#open').onchange = async e => { const f = e.target.files?.[0]; if (!f) return; try { const v = new DataView(await f.arrayBuffer()); if (v.byteLength < 28 || v.getUint32(0, true) !== 0x46546C67) throw 0; const jLen = v.getUint32(12, true); if (20 + jLen > v.byteLength) throw 0; const j = JSON.parse(new TextDecoder().decode(new Uint8Array(v.buffer, 20, jLen))), q = j.nodes?.[0]?.extras?.recipe; if (!q) throw 0; r = clean(q); set({}); say('已打開，可以接著改。'); } catch { say('這個檔案不是從這裡輸出的人物，打不開。'); } e.target.value = ''; };
  $('#slot').replaceChildren(...SLOTS.map(k => new Option(NAMES[k], k)));
  $('#try').onclick = async () => { if (!globalThis.caches) return say('此環境不支援暫存預覽，請先輸出模型。'); const w = open('', '_blank'); try { await (await caches.open('x3d-try')).put('try.glb', new Response(await file())); const u = 'index.html?try=' + $('#slot').value; if (w) w.location = new URL(u, location.href); else location.href = u; } catch { w?.close(); say('暫存失敗，請先輸出模型。'); } };
  document.querySelectorAll('#moves [data-m]').forEach(b => b.onclick = () => { move = b.dataset.m; T = 0; document.querySelectorAll('#moves [data-m]').forEach(q => q.setAttribute('aria-pressed', q === b)); });
  const gl = $('#gl'); let px = null; gl.onpointerdown = e => { px = e.clientX; gl.setPointerCapture(e.pointerId); }; gl.onpointermove = e => { if (px !== null) { yaw -= (e.clientX - px) * .01; px = e.clientX; } }; gl.onpointerup = gl.onpointercancel = () => px = null; gl.onwheel = e => { zoom = clamp(zoom * Math.exp(-e.deltaY * .0015), .8, 3.6); e.preventDefault(); }; $('#face').onclick = () => { zoom = zoom > 1.4 ? 1 : 2.8; $('#face').setAttribute('aria-pressed', zoom > 1.4); };
  set({}); $('#load').remove(); requestAnimationFrame(draw); window.__maker = { P, get r() { return r; }, set: o => { r = clean({ ...r, ...o }); set({}); }, view: (y, z, m) => { yaw = y; zoom = z; if (m) { move = m; T = 0; } }, file, assemble: q => assemble(P, clean(q)) };
}
if (globalThis.document) main();
