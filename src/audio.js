// 配樂（Gemini 生成的 mp3，曲目間與循環接點皆交叉淡化）＋ WebAudio 合成音效
const TRACKS = { calm: 'music/calm.mp3', battle: 'music/battle.mp3', boss: 'music/boss.mp3', hengshan: 'music/hengshan.mp3', heimu: 'music/heimu.mp3' };
const FADE = 1.8;
const readVol = (k, def) => { try { const v = Number(localStorage[k]); return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : def; } catch { return def; } };
export const vol = { music: readVol('x3d_mv', .55), sfx: readVol('x3d_sv', .7) };
let ctx, out, noise, live = [], current = null, ducked = false;

export function unlock() {
  if (!ctx) {
    ctx = new AudioContext(); out = ctx.createGain(); out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  ctx.resume(); live.forEach(v => v.a.paused && v.to > 0 && v.a.play().catch(() => {}));
}
function start(name) {
  const a = new Audio(TRACKS[name]); a.volume = 0; a.play().catch(() => {}); live.push({ a, name, g: 0, to: 1 });
}
export function music(name) { if (current === name || !TRACKS[name]) return; current = name; live.forEach(v => v.to = 0); start(name); }
export function duck(p) { ducked = p; }
export const nowPlaying = () => live.map(v => ({ name: v.name, t: v.a.currentTime, vol: v.a.volume, dur: v.a.duration, err: v.a.error?.message }));
export function tickMusic(dt) {
  const len = live.length;
  for (let i = 0; i < len; i++) {
    const v = live[i];
    v.g += Math.sign(v.to - v.g) * Math.min(Math.abs(v.to - v.g), dt / FADE);
    v.a.volume = Math.min(1, Math.max(0, v.g * vol.music * (ducked ? .35 : 1)));
    if (v.to && v.a.duration && v.a.currentTime > v.a.duration - FADE - .3) { v.to = 0; start(v.name); } // 無縫循環
    if (!v.to && v.g <= 0) { v.a.pause(); v.a.removeAttribute('src'); v.a.load(); v.done = true; }
  }
  if (live.some(v => v.done)) live = live.filter(v => !v.done);
}

const last = {};
function gate(k, ms) { const n = performance.now(); if (n - (last[k] || 0) < ms) return false; last[k] = n; return ctx && vol.sfx > 0; }
function env(g, t, v, d) { g.gain.setValueAtTime(v * vol.sfx, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); g.connect(out); }
function tone(f0, f1, d, v, type = 'sine', at = 0) { const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, t, v, d); o.connect(g); o.start(t); o.stop(t + d); }
function hiss(f0, f1, d, v, q = 1.2, type = 'bandpass', at = 0) { const t = ctx.currentTime + at, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noise; s.loop = true; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + d); env(g, t, v, d); s.connect(b); b.connect(g); s.start(t, Math.random() * .5); s.stop(t + d); }
const pluck = (f, v = .12, at = 0) => { tone(f, f * .995, .9, v, 'triangle', at); tone(f * 2, f * 1.99, .35, v * .4, 'sine', at); };
const PENTA = [294, 349, 392, 440, 523, 587, 698];
export const sfx = {
  sword: () => gate('sword', 90) && hiss(5200, 900, .16, .16, 2),
  needle: () => gate('needle', 90) && tone(2600, 1500, .05, .035, 'triangle'),
  qin: () => { if (gate('qin', 200)) { const i = Math.random() * 4 | 0; pluck(PENTA[i], .11); pluck(PENTA[i + 2], .08, .07); } },
  hit: () => gate('hit', 45) && hiss(1400, 300, .07, .13, .8),
  crit: () => gate('crit', 70) && (hiss(3000, 500, .12, .16, 1), tone(1900, 1300, .08, .05, 'square')),
  death: () => gate('death', 60) && (tone(190, 50, .15, .13, 'triangle'), hiss(700, 160, .14, .1, .7)),
  hurt: () => gate('hurt', 120) && (tone(150, 48, .24, .34, 'sawtooth'), hiss(900, 200, .2, .2, .7)),
  gem: () => gate('gem', 38) && tone(1100 + Math.random() * 380, 1700, .07, .035),
  coin: () => gate('coin', 60) && (tone(1568, 1568, .09, .07), tone(2093, 2093, .16, .07, 'sine', .06)),
  dash: () => gate('dash', 60) && hiss(500, 3200, .2, .2, .9),
  boom: () => gate('boom', 80) && (tone(110, 32, .4, .34), hiss(600, 90, .36, .26, .6, 'lowpass')),
  burst: () => gate('burst', 90) && hiss(400, 1700, .32, .17, .6),
  levelup: () => gate('lv', 100) && PENTA.slice(0, 5).forEach((f, i) => pluck(f * 1.5, .09, i * .07)),
  evo: () => gate('evo', 100) && (PENTA.forEach((f, i) => pluck(f * 1.5, .1, i * .06)), tone(74, 73, 1.6, .3)),
  gong: () => gate('gong', 400) && [98, 147, 211, 263].forEach((f, i) => tone(f, f * .97, 2.2 - i * .3, .16 / (i + 1), i % 2 ? 'triangle' : 'sine')),
  perfect: () => gate('pf', 100) && (tone(2200, 3300, .3, .1), tone(3300, 4400, .4, .06, 'sine', .06)),
  dragon: () => gate('dr', 200) && (tone(70, 190, .9, .24, 'sawtooth'), hiss(200, 1300, .9, .22, .7)),
  dart: () => gate('dart', 90) && hiss(2600, 1200, .1, .07, 3),
  click: () => gate('cl', 30) && tone(620, 420, .05, .09, 'triangle'),
};
