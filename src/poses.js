// 有骨架首領的專屬動作。角度以模型座標下達（見 render.js 的 turn）：rx 負值＝手往前抬、腿往前邁，rz 對左右手鏡像，正值＝往外張
// 欄位：al ar 上臂 [rx, ry, rz]、fl fr 前臂 [rx, ry, rz]、hl hr 手腕 rx、sp ch 腰與胸 [rx, ry]、hd 頭 [rx, ry]、tl tr 大腿、sl sr 小腿、k 蹲、y 全身轉
const ZERO = { al: [0, 0, 0], ar: [0, 0, 0], fl: [0, 0, 0], fr: [0, 0, 0], hl: 0, hr: 0, sp: [0, 0], ch: [0, 0], hd: [0, 0], tl: 0, tr: 0, sl: 0, sr: 0, k: 0, y: 0 };
const mix = (a, b, w) => { const o = {}; for (const f in ZERO) { const p = a[f] ?? ZERO[f], q = b[f] ?? ZERO[f]; o[f] = typeof p === 'number' ? p + (q - p) * w : p.map((v, i) => v + (q[i] - v) * w); } return o; };
const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
// 站姿：左冷禪按劍負手、費彬雙掌護身、任我行昂首張臂
const IDLE = {
  boss_zuo: { al: [.45, 0, -.3], fl: [-.2, 0, -1.1], ar: [-.1, 0, -.18], fr: [-.35, 0, 0], ch: [-.05, 0], hd: [.03, 0] },
  boss_fei: { al: [-.55, 0, -.2], fl: [-1.35, 0, -.35], ar: [-.25, 0, -.2], fr: [-1.1, 0, -.3], tl: -.18, tr: .2, sl: .22, sr: .1, k: .1, ch: [.06, .25], hd: [0, -.2] },
  boss_ren: { al: [.05, 0, .06], fl: [-.45, 0, 0], ar: [.05, 0, .06], fr: [-.45, 0, 0], ch: [-.12, 0], hd: [-.06, 0] },
};
// 每招：蓄勢 c、出手 s、各次出手時刻（D 是預警時間）
const ACTS = {
  palm: { at: D => [D, D + .55, D + 1.1], c: { al: [.75, 0, -.1], fl: [-2, 0, 0], ar: [.75, 0, -.1], fr: [-2, 0, 0], ch: [-.18, 0], k: .25, tl: -.3, tr: .2 }, s: { al: [-1.55, 0, -.62], fl: [-.05, 0, 0], hl: -1, ar: [-1.55, 0, -.62], fr: [-.05, 0, 0], hr: -.3, sp: [.2, 0], ch: [.15, 0], tl: -.75, sl: .7, tr: .55, k: .2 } },
  quake: { at: D => [D, D + .7, D + 1.4], c: { al: [-2.5, 0, .35], fl: [-.5, 0, 0], ar: [-2.5, 0, .35], fr: [-.5, 0, 0], ch: [-.25, 0], hd: [-.2, 0], tr: -1.25, sr: 1.4 }, s: { al: [-.5, 0, .3], fl: [-.3, 0, 0], ar: [-.5, 0, .3], fr: [-.3, 0, 0], sp: [.35, 0], ch: [.25, 0], hd: [-.2, 0], k: .75 } },
  fissure: { at: D => [D * .8, D * .8 + .4], c: { ar: [-2.9, 0, .1], fr: [-.4, 0, 0], al: [-.9, 0, -.2], fl: [-.5, 0, 0], sp: [-.12, -.3], ch: [-.2, -.35], tl: -.35, tr: .3, k: .1 }, s: { ar: [-1, 0, -.6], fr: [-.1, 0, 0], al: [.7, 0, .3], fl: [-.4, 0, 0], sp: [.4, .3], ch: [.3, .4], hd: [-.35, -.3], tl: -.8, sl: .8, tr: .6, k: .3 } },
  cross: { at: D => [D, D + .22, D + .44, D + .66], c: { ar: [-2.6, 0, -.15], fr: [-.2, 0, 0], al: [-1.1, 0, -.35], fl: [-1.5, 0, -.3], ch: [-.12, -.25], tl: -.3, tr: .25, k: .12 }, s: { ar: [-1.1, .9, -.7], fr: [-.1, 0, 0], al: [.3, 0, .9], fl: [-.2, 0, 0], sp: [.15, .3], ch: [.1, .55], tl: -.6, sl: .55, tr: .4, k: .2 } },
  ring: { at: D => [D], c: { ar: [-1.2, -.9, .1], fr: [-.6, 0, 0], al: [-.9, .9, -.4], fl: [-1.1, 0, 0], sp: [.05, -.5], ch: [0, -.6], k: .3, hd: [0, .8] }, s: { ar: [-1.35, .2, .95], fr: [-.05, 0, 0], al: [-.4, 0, 1.1], fl: [-.1, 0, 0], ch: [.08, .4], k: .2, y: Math.PI * 2 }, hold: .5 },
  radial: { at: D => [.7 * D, 1.1 * D, 1.5 * D], c: { al: [-1.25, 0, -.75], fl: [-1.3, 0, -.6], ar: [-1.25, 0, -.75], fr: [-1.3, 0, -.6], sp: [.15, 0], ch: [.2, 0], hd: [.2, 0], k: .3 }, s: { al: [-.3, 0, 1.25], fl: [-.1, 0, .2], hl: -.5, ar: [-.3, 0, 1.25], fr: [-.1, 0, .2], ch: [-.3, 0], hd: [-.25, 0] } },
  summon: { at: () => [.2], c: { ar: [-1.5, 0, 0], fr: [-.8, 0, 0] }, s: { ar: [-3, 0, .12], fr: [-.05, 0, 0], al: [-.2, 0, .75], fl: [-.3, 0, 0], ch: [-.2, 0], hd: [-.3, 0] }, hold: .55 },
  absorb: { at: () => [2.1], c: { al: [-1.5, 0, -.45], fl: [-.15, 0, 0], hl: -.9, ar: [-1.5, 0, -.45], fr: [-.15, 0, 0], hr: -.4, sp: [-.1, 0], ch: [-.22, 0], tl: -.45, sl: .4, tr: .35, k: .2, shake: 1 }, s: { al: [-1.3, 0, .9], fl: [-.05, 0, 0], ar: [-1.3, 0, .9], fr: [-.05, 0, 0], sp: [.25, 0], ch: [.2, 0], tl: -.8, sl: .7, tr: .55, k: .25 } },
};
// 走路的手腳擺動
const walk = (p, ph, amp) => { const s = Math.sin(ph), c = Math.cos(ph), knee = v => .2 + .75 * Math.max(0, v); const L = s * .62; return { ...p, tl: p.tl + (L - p.tl) * amp, tr: p.tr + (-L - p.tr) * amp, sl: p.sl + (knee(-c) - p.sl) * amp, sr: p.sr + (knee(c) - p.sr) * amp, al: [p.al[0] - s * .22 * amp, p.al[1], p.al[2]], ar: [p.ar[0] + s * .22 * amp, p.ar[1], p.ar[2]], ch: [p.ch[0] + .08 * amp, p.ch[1] + s * .1 * amp] }; };
const FULL = Object.fromEntries(Object.entries(IDLE).map(([k, v]) => [k, { ...ZERO, ...v }]));
export function bossPose(name, o) {
  let p = walk(FULL[name], o.phase || 0, Math.min(1, o.amp || 0)); const a = o.act, A = a && ACTS[a.k], t = o.time || 0;
  if (A) {
    const D = a.D || 1, at = A.at(D); let next = at.find(v => v > a.t), hit = at.findLast(v => v <= a.t);
    const s = hit === undefined ? 0 : ease((a.t - hit) / .07 + .3) * (1 - ease((a.t - hit - (A.hold || .14)) / .22)), c = next === undefined ? 0 : ease(a.t / .3) * (hit === undefined ? 1 : ease((a.t - hit - .16) / .16));
    p = mix(p, A.c, c); const strike = s > 0 ? A.s : null; if (strike) { p = mix(p, { ...strike, y: 0 }, s); if (strike.y) p.y = strike.y * ease((a.t - hit) / .5); }
    if (A.c.shake && c > 0) { const q = Math.sin(t * 46) * .035 * c; p.al = [p.al[0] + q, p.al[1], p.al[2]]; p.ar = [p.ar[0] - q, p.ar[1], p.ar[2]]; }
  } else { // 突刺、近身與登場亮相沿用出手強度
    const w = Math.min(1, o.atk || 0); p = mix(p, { ...p, ar: [-1.95, .35, 0], fr: [-.25, 0, 0], ch: [.1, .45], sp: [.1, .1] }, w);
  }
  return p;
}
