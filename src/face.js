// 捏臉：五官畫在貼圖上，所以把臉部網格切細後推動頂點，眼睛、嘴巴就跟著變形。不依賴 DOM
// 每顆頭的五官位置，都相對於模型的眼高（公尺）：[眼 x, 眼 y, 眉 y, 鼻 y, 口 y, 下巴 y]
const MARK = {
  linghu: [.04, 0, .027, -.047, -.064, -.099], yingying: [.048, -.002, .02, -.047, -.075, -.108], dongfang: [.046, .004, .022, -.044, -.068, -.102],
  yue_buqun: [.046, -.011, .01, -.062, -.099, -.14], ning_zhongze: [.047, -.003, .019, -.047, -.077, -.113], yue_lingshan: [.058, -.003, .027, -.055, -.083, -.128], lu_dayou: [.05, -.031, 0, -.072, -.11, -.14],
  boss_yu: [.048, -.008, .027, -.068, -.091, -.14], boss_tian: [.045, .008, .031, -.047, -.069, -.129], boss_zuo: [.045, -.022, -.002, -.075, -.09, -.15], boss_ding: [.044, .007, .024, -.035, -.073, -.13],
  boss_fei: [.051, -.013, .009, -.072, -.097, -.145], boss_shangguan: [.048, .003, .025, -.052, -.085, -.13], boss_ren: [.045, -.01, .011, -.058, -.097, -.15],
  brown: [.05, -.006, .008, -.04, -.08, -.11], green: [.05, -.002, .01, -.041, -.072, -.11], gray: [.052, -.009, .014, -.059, -.09, -.15], archer: [.04, .007, .02, -.03, -.065, -.11],
  npc_granny: [.051, -.006, .019, -.061, -.094, -.145], npc_strongman: [.048, -.003, .016, -.058, -.087, -.127], npc_boy: [.061, -.005, .034, -.05, -.082, -.13], npc_maiden: [.051, -.003, .023, -.054, -.081, -.12],
};
// 滑桿：每項 -1～1，0 是原樣。[名稱, 往左, 往右]
export const FACE = {
  臉型: { jaw: ['下顎', '窄', '寬'], chin: ['下巴', '短', '長'], cheek: ['臉頰', '削', '豐'] },
  眼: { eye: ['大小', '小', '大'], gap: ['眼距', '近', '遠'], tilt: ['眼尾', '垂', '揚'] },
  眉: { browY: ['高低', '低', '高'], browA: ['眉勢', '柔', '厲'] },
  鼻: { noseW: ['鼻翼', '窄', '寬'], noseH: ['鼻樑', '平', '挺'] },
  口: { mouth: ['嘴寬', '小', '大'], smile: ['嘴角', '垂', '揚'] },
};
export const FACE_KEYS = Object.values(FACE).flatMap(g => Object.keys(g));
export const FACE_SETS = {
  原樣: {}, 瓜子臉: { jaw: -.7, chin: .35, cheek: -.3, eye: .25 }, 國字臉: { jaw: .8, chin: .2, noseW: .3, browY: -.2 }, 圓臉: { jaw: .35, chin: -.55, cheek: .8, eye: .3 },
  英氣: { jaw: -.15, chin: .3, cheek: -.4, tilt: .5, browA: .5, noseH: .6 }, 溫婉: { jaw: -.35, cheek: .25, eye: .35, tilt: -.25, browA: -.5, browY: .3, noseW: -.4, smile: .5 }, 兇相: { jaw: .5, chin: .3, eye: -.4, tilt: .6, browY: -.7, browA: 1, noseW: .5, smile: -.8 },
};
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, bell = d => d < 1 ? (1 - d * d) ** 2 : 0;

// 五官的絕對位置；tip 是鼻尖深度，用來分辨臉的正面
export function landmarks(name, part, eye) {
  const [ex, ey, by, ny, my, cy] = MARK[name].map((v, i) => i ? v + eye : v), { pos } = part; let tip = -1;
  for (let i = 0; i < pos.length; i += 3) if (Math.abs(pos[i]) < .02 && pos[i + 1] > ny - .02 && pos[i + 1] < ny + .03) tip = Math.max(tip, pos[i + 2]);
  return { ex, ey, by, ny, my, cy, tip };
}

// 把臉部太長的邊對半切。切不切只看邊的位置，接縫兩側的切法才會一致；最後 keep 個頂點（脖子內襯）仍留在最後
export function refine(part, m, keep, max = .013) {
  const near = (x, y, z) => Math.abs(x) < .115 && y > m.cy - .035 && y < m.by + .035 && z > m.tip - .13;
  for (let pass = 0; pass < 3; pass++) {
    const { pos, uv, bend, soft, index } = part, n = pos.length / 3, liner = n - keep, tail = index.length - keep / 2 * 6, mid = new Map(), add = { pos: [], uv: [], bend: [], soft: [] }, idx = [];
    const cut = (a, b) => {
      const k = a < b ? a * n + b : b * n + a, had = mid.get(k); if (had !== undefined) return had;
      const d = [0, 1, 2].map(c => pos[a * 3 + c] - pos[b * 3 + c]), c = [0, 1, 2].map(c => (pos[a * 3 + c] + pos[b * 3 + c]) / 2); let v = -1;
      if (Math.hypot(...d) > max && near(...c)) { v = liner + add.pos.length / 3; for (const [q, s] of [['pos', 3], ['uv', 2], ['bend', 4], ['soft', 4]]) for (let j = 0; j < s; j++) add[q].push((part[q][a * s + j] + part[q][b * s + j]) / 2); }
      mid.set(k, v); return v;
    };
    for (let i = 0; i < tail; i += 3) {
      const t = [index[i], index[i + 1], index[i + 2]], e = [cut(t[0], t[1]), cut(t[1], t[2]), cut(t[2], t[0])], c = e.filter(v => v >= 0).length;
      if (!c) idx.push(...t);
      else if (c === 3) idx.push(t[0], e[0], e[2], e[0], t[1], e[1], e[2], e[1], t[2], e[0], e[1], e[2]);
      else { const s = c === 1 ? e.findIndex(v => v >= 0) : (e.findIndex(v => v < 0) + 1) % 3, [A, B, C] = [t[s], t[(s + 1) % 3], t[(s + 2) % 3]], p = e[s], q = e[(s + 1) % 3]; if (c === 1) idx.push(A, p, C, p, B, C); else idx.push(p, B, q, A, p, q, A, q, C); }
    }
    const more = add.pos.length / 3; if (!more) break;
    for (const [q, s] of [['pos', 3], ['uv', 2], ['bend', 4], ['soft', 4]]) { const o = new Float32Array((n + more) * s); o.set(part[q].subarray(0, liner * s)); o.set(add[q], liner * s); o.set(part[q].subarray(liner * s), (liner + more) * s); part[q] = o; }
    for (let i = tail; i < index.length; i++) idx.push(index[i] >= liner ? index[i] + more : index[i]);
    part.index = Uint32Array.from(idx);
  }
}

// 回傳 (x, y, z, out)：把推移量加進 out；f 全是 0 時回傳 null
export function warp(f, m, neck) {
  if (!f || !FACE_KEYS.some(k => f[k])) return null;
  const { jaw = 0, chin = 0, cheek = 0, eye = 0, gap = 0, tilt = 0, browY = 0, browA = 0, noseW = 0, noseH = 0, mouth = 0, smile = 0 } = f, { ex, ey, by, ny, my, cy, tip } = m, lim = v => Math.min(1, Math.max(-1, v));
  return (x, y, z, out) => {
    const s = x < 0 ? -1 : 1, X = Math.abs(x), g = ss(tip - .13, tip - .08, z), side = ss(0, .02, X); let dx = 0, dy = 0, dz = 0;
    if (g > 0) {
      const e = g * bell(Math.hypot((X - ex) / .038, (y - ey) / .028)), k = eye * (eye > 0 ? .62 : .42), E = g * side * bell(Math.hypot((X - ex) / .05, (y - ey) / .045));
      dx += (X - ex) * k * e * side + gap * .013 * E; dy += (y - ey) * k * e + tilt * .015 * E * lim((X - ex) / .025);
      const b = g * bell(Math.hypot((X - ex) / .06, (y - by) / .029)); dy += browY * .012 * b + browA * .013 * b * lim((X - ex) / .03);
      const n = g * bell(Math.hypot(X / .045, (y - ny - .006) / .032)); dx += X * noseW * .5 * n; dz += noseW * .003 * n;
      dz += noseH * .013 * g * bell(X / .032) * ss(ny - .02, ny + .006, y) * (1 - ss(ey - .006, ey + .024, y));
      const o = g * bell(Math.hypot(X / .062, (y - my) / .028)); dx += X * mouth * .4 * o; dy += smile * .013 * o * (ss(.006, .036, X) - .25);
      const c = g * side * bell(Math.hypot((X - .07) / .05, (y - ny) / .05)); dx += cheek * .012 * c; dz += cheek * .008 * c;
    }
    // 下顎與下巴：離脖子軸心夠遠才動，鬍子跟著走，垂到胸前的長髮不動
    const out1 = ss(.04, .078, Math.hypot(x, z - neck[2])), low = 1 - ss(my - .012, ny + .012, y);
    dx += X * jaw * .2 * low * out1 * ss(cy - .1, cy - .02, y) * ss(tip - .19, tip - .1, z);
    dy -= chin * .02 * (1 - ss(cy + .004, my - .004, y)) * ss(tip - .09, tip - .05, z);
    out[0] += s * dx; out[1] += dy; out[2] += dz;
  };
}
