// Three.js 畫面層：讀取 sim 狀態並繪製，不改動遊戲邏輯
import * as THREE from 'three';
import { GLTFLoader } from './../vendor/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './../vendor/jsm/libs/meshopt_decoder.module.js';
import { EffectComposer } from './../vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './../vendor/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './../vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './../vendor/jsm/postprocessing/OutputPass.js';
import { clone } from './../vendor/jsm/utils/SkeletonUtils.js';
import { t2w, OX, OY, FOES } from './sim.js';
import { houses } from './levels.js';
import { bendPatch, bendUniforms } from './bend.js';
import { bossPose } from './poses.js';

const PEOPLE = ['yue_buqun', 'ning_zhongze', 'yue_lingshan', 'lu_dayou', 'brown', 'green', 'gray', 'archer', 'boss_yu', 'boss_tian', 'boss_zuo', 'boss_ding', 'boss_fei', 'boss_shangguan', 'boss_ren']; // 貼圖版同門與敵人（rig_foe.py）：一人一批，動作在頂點著色器裡彎
const THINGS = ['wall', 'post', 'pine0', 'pine1', 'pine2', 'peach', 'bush', 'rock', 'grass', 'stone_lamp', 'hall', 'pavilion', 'gate', 'dummy', 'rack', 'jar', 'chest', 'gem', 'potion', 'coin', 'gourd', 'magnet', 'fly_sword', 'crescent', 'needle', 'dragon_head', 'dragon_seg',
  'house', 'inn', 'stall', 'table', 'lantern_post', 'basin', 'cliff0', 'cliff1', 'rail', 'rail_post', 'brazier', 'banner', 'pillar', 'palace', 'deadtree'];
// 黑木崖的任盈盈：主角就是她時換成令狐沖
export const npcModel = (k, hero) => k === 'yingying' && hero === 'yingying' ? 'linghu' : k;
const RIGGED = ['linghu', 'yingying', 'dongfang']; // 有骨架貼圖版（assets/hero_*.glb）的主角
const MOBS = { brown: 1, green: 1, gray: 1, archer: 1 };
// 小兵剪影：w 身寬、h 身高、arm 兵器倍率、lean 前傾、pose 站姿（見 bend.js 的 uStance）。只改畫面，碰撞半徑在 sim.js
const LOOK = {
  brown: { w: .86, h: .95, arm: 1.1, lean: .3, pose: [.75, .75, .42, .42] },   // 蒙面客：弓身潛行、雙匕反張
  green: { w: .94, h: 1.08, arm: 1.05, lean: -.04, pose: [-.55, .5, -.02, 0] }, // 青衫客：高挑挺立、舉劍負手
  gray: { w: 1.27, h: .98, arm: 1.25, lean: .08, pose: [-.35, 0, .5, .18] },      // 頭巾客：虎背熊腰、扛大刀
  archer: { w: .9, h: 1.02, arm: 1.45, lean: 0, pose: [0, 0, 0, 0], hat: 1.22 }, // 斗笠客：大斗笠、長弓
};
const V = (x, y, z) => new THREE.Vector3(x, y, z), C = c => new THREE.Color(c), TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;

export async function createView(canvas, world0, level0, hero0, onProgress) {
  let world, level;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog('#bfd3d6', 34, 74); scene.background = C('#bfd3d6');
  const cam = new THREE.PerspectiveCamera(32, 1, 1, 160);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
  composer.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .55, .5, 1.0); composer.addPass(bloom); composer.addPass(new OutputPass());

  // ── 光 ──
  const sun = new THREE.DirectionalLight('#fff', 2.6), hemi = new THREE.HemisphereLight('#cfe4ff', '#6f7f55', 1.3);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 90 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .04;
  scene.add(sun, sun.target, hemi);

  // ── 材質 ──
  const ramp = new THREE.DataTexture(new Uint8Array([95, 150, 215, 255]), 4, 1, THREE.RedFormat); ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const occ = { uNight: { value: 0 }, uP: { value: V(0, 0, 30) }, uRes: { value: new THREE.Vector2(1, 1) } };
  const envMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  envMat.onBeforeCompile = s => { // 擋在主角前方的樹與牆：抖動鏤空
    Object.assign(s.uniforms, occ);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uP; uniform vec2 uRes; uniform float uNight;')
      .replace('#include <opaque_fragment>', 'outgoingLight += vColor.rgb * smoothstep(.84, .92, vColor.r) * step(vColor.b, vColor.r * .5) * uNight * .8;\n#include <opaque_fragment>') // 燈籠與窗紙入夜發亮
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (vViewPosition.z < uP.z - 1.2) { vec2 d = gl_FragCoord.xy / uRes * 2. - 1. - uP.xy; d.x *= uRes.x / uRes.y;
        vec2 q = mod(gl_FragCoord.xy, 4.); float b = fract(dot(floor(q), vec2(.25, .5625)) + .5 * mod(floor(q.x) + floor(q.y), 2.));
        if (smoothstep(.16, .44, length(d)) < b * .92 + .04) discard; }`);
  };
  const charMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp });
  charMat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float rim = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.); outgoingLight += diffuseColor.rgb * rim * .55 + rim * .06;\n#include <opaque_fragment>'); };
  const glow = (color, k = 1, o = {}) => new THREE.MeshBasicMaterial({ color: C(color).multiplyScalar(k), vertexColors: true, ...o });

  // ── 載入 ──
  // 換模型時 ?v= 加一，免得瀏覽器拿快取的舊檔
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), lib = {}, rigs = {}, crowds = {};
  // 開場只等擺設、小兵、選中的主角與當關同門，其餘人物進標題頁後在背景補（want／fill）
  const first = [...new Set([hero0, ...Object.keys(MOBS), ...Object.keys(level0.npcs).map(k => npcModel(k, hero0)), ...THINGS])];
  // 進度按下載量算：主角一個約 1.2 MB、人物約 0.3 MB、擺設幾十 KB
  const weight = Object.fromEntries(first.map(n => [n, RIGGED.includes(n) ? 1.2 : PEOPLE.includes(n) ? .3 : .03])), sum = Object.values(weight).reduce((a, b) => a + b, 0), got = {};
  const tell = (n, k) => { if (!weight[n]) return; got[n] = weight[n] * k; onProgress(Object.values(got).reduce((a, b) => a + b, 0) / sum); };
  const load = n => loader.loadAsync(`assets/${RIGGED.includes(n) ? 'hero_' + n : n}.glb?v=10`, e => { if (e.lengthComputable) tell(n, Math.min(1, e.loaded / e.total)); });
  const tryName = new URLSearchParams(location.search).get('try'); // 捏人頁面的「在遊戲裡試」：用剛捏好的模型代替這個角色（'hero' 代替主角）
  const tryBuf = tryName && globalThis.caches ? await caches.open('x3d-try').then(c => c.match('try.glb')).then(r => r?.arrayBuffer()).catch(() => null) : null;
  let customHero = null;
  if (tryName === 'hero' && tryBuf) {
    try {
      const g = await loader.parseAsync(tryBuf.slice(0), ''); g.scene.updateMatrixWorld(true); lib.custom_hero = [];
      g.scene.traverse(o => { if (o.isMesh) lib.custom_hero.push({ name: o.name.replace(/[._]?\d*$/, ''), geo: o.geometry, pos: o.position.clone(), map: o.material.map, ...o.userData }); });
      if (lib.custom_hero.length) customHero = { name: lib.custom_hero[0].recipe?.name || '', bow: !!lib.custom_hero[0].bow };
    } catch {}
  }
  async function model(n) {
    const g = await (n === tryName && tryBuf ? loader.parseAsync(tryBuf.slice(0), '') : load(n)); g.scene.updateMatrixWorld(true);
    let boned = false; g.scene.traverse(o => { if (o.isBone) boned = true; });
    if (boned) rigs[n] = { src: g.scene, pool: [], n: 0 };
    else { const m = []; g.scene.traverse(o => { if (o.isMesh) m.push({ name: o.name.replace(/[._]?\d*$/, ''), geo: o.geometry, pos: o.position.clone(), map: o.material.map, ...o.userData }); }); lib[n] = m; }
    tell(n, 1);
  }
  await Promise.all(first.map(model));
  const geo = n => lib[n][0].geo;

  // ── 地面：權重圖 + 程序紋理 ──
  function detail(size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); draw(x, size); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
  const speck = (x, s, n, cols, r) => { for (let i = 0; i < n; i++) { x.fillStyle = cols[Math.random() * cols.length | 0]; const a = Math.random() * s, b = Math.random() * s, q = r * (.4 + Math.random()); for (const dx of [0, -s, s]) for (const dy of [0, -s, s]) { x.beginPath(); x.ellipse(a + dx, b + dy, q, q * .7, Math.random() * 3, 0, 7); x.fill(); } } };
  const stoneT = detail(512, (x, s) => { x.fillStyle = '#6f7383'; x.fillRect(0, 0, s, s); const n = 4, w = s / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 158 + Math.random() * 26 | 0; x.fillStyle = `rgb(${v},${v + 2},${v + 12})`; x.beginPath(); x.roundRect(i * w + 3, j * w + 3, w - 6, w - 6, 7); x.fill(); x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = 2; x.beginPath(); x.moveTo(i * w + 8, j * w + 6); x.lineTo(i * w + w - 8, j * w + 6); x.stroke(); } speck(x, s, 260, ['rgba(60,64,84,.13)', 'rgba(255,255,255,.1)'], 5); });
  const grassT = detail(512, (x, s) => { x.fillStyle = '#6fa153'; x.fillRect(0, 0, s, s); x.filter = 'blur(8px)'; speck(x, s, 120, ['rgba(82,134,66,.4)', 'rgba(144,188,98,.34)'], 46); x.filter = 'none'; speck(x, s, 900, ['rgba(70,120,58,.5)', 'rgba(160,200,110,.45)', 'rgba(96,150,72,.6)'], 3); });
  const dirtT = detail(512, (x, s) => { x.fillStyle = '#c09a66'; x.fillRect(0, 0, s, s); x.filter = 'blur(9px)'; speck(x, s, 90, ['rgba(160,120,76,.4)', 'rgba(218,184,134,.4)'], 44); x.filter = 'none'; speck(x, s, 420, ['rgba(130,96,60,.4)', 'rgba(228,200,156,.5)', 'rgba(150,140,130,.5)'], 3.5); });
  const wt = new Uint8Array(128 * 128 * 4), stoneTint = { value: C('#fff') };
  const wTex = new THREE.DataTexture(wt, 128, 128); wTex.minFilter = wTex.magFilter = THREE.LinearFilter;
  const gMat = new THREE.MeshLambertMaterial();
  gMat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tW: { value: wTex }, tS: { value: stoneT }, tG: { value: grassT }, tD: { value: dirtT }, uSt: stoneTint });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = (modelMatrix * vec4(position, 1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vG; uniform sampler2D tW, tS, tG, tD; uniform vec3 uSt;').replace('#include <map_fragment>', `
      vec3 g = texture2D(tG, vG * .13).rgb * (.82 + .36 * texture2D(tG, vG * .017).g); vec3 d = texture2D(tD, vG * .15).rgb, st = texture2D(tS, vG * .125).rgb * uSt;
      vec2 j = vec2(texture2D(tD, vG * .09).r - .55, texture2D(tG, vG * .11).g - .36) * 1.8;
      vec3 w = texture2D(tW, (vG / 2. + j * .5 + vec2(${OX}.5, ${OY}.5)) / 128.).rgb, ws = texture2D(tW, (vG / 2. + vec2(${OX}.5, ${OY}.5)) / 128.).rgb;
      if (ws.g > .5) discard; // 懸崖外
      vec3 c = mix(g, d, smoothstep(.35, .62, w.b)); float tuft = step(.44, texture2D(tG, vG * .21).g + .1);
      c = mix(c, st, max(smoothstep(.6, .72, ws.r), smoothstep(.3, .45, ws.r) * (1. - .75 * tuft)));
      diffuseColor.rgb = c;`);
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 260).rotateX(-Math.PI / 2), gMat); ground.receiveShadow = true; ground.position.set(-40, 0, 10); scene.add(ground);

  // ── 靜態場景：每關重建 ──
  const mtx = new THREE.Matrix4(), q0 = new THREE.Quaternion(), e0 = new THREE.Euler(), v0 = V(0, 0, 0), s0 = V(1, 1, 1);
  const M4 = (x, y, z, yaw = 0, s = 1, sy = s) => new THREE.Matrix4().compose(v0.set(x, y, z), q0.setFromEuler(e0.set(0, yaw, 0)), s0.set(s, sy, s));
  let sd = 5, stage = new THREE.Group(); const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647; scene.add(stage);
  function inst(name, list, shadow = true, mat = envMat, chunk = 24) { // 依區塊分批以利視錐剔除
    const b = new Map(); for (const m of list) { const k = Math.floor(m.elements[12] / chunk) + ',' + Math.floor(m.elements[14] / chunk); b.has(k) ? b.get(k).push(m) : b.set(k, [m]); }
    for (const ms of b.values()) { const im = new THREE.InstancedMesh(geo(name), mat, ms.length); ms.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); stage.add(im); }
  }
  // 雲海（黑木崖）
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(420, 420).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { t: { value: 0 }, c: { value: C('#fff') }, n: { value: grassT } }, vertexShader: 'varying vec2 v; void main(){ v = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 v; uniform float t; uniform vec3 c; uniform sampler2D n; void main(){ float a = texture2D(n, v * .006 + t * .0012).g + texture2D(n, v * .013 - t * .0016).g; gl_FragColor = vec4(mix(c * .55, c * 1.12, smoothstep(.5, .78, a)), 1.); }' })); sea.position.set(-40, -10, 0); scene.add(sea);
  const hillG = new THREE.ConeGeometry(1, 1, 7, 3), hillM = new THREE.MeshLambertMaterial(); { const g = hillG, p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + Math.sin(i * 7.3) * .16), p.getY(i), p.getZ(i) * (1 + Math.cos(i * 4.1) * .16)); g.computeVertexNormals();
    const m = new THREE.InstancedMesh(g, hillM, 26); for (let i = 0; i < 26; i++) { const a = -2.7 + i * .115, r = 105 + (i * 37 % 30), h = 26 + (i * 53 % 34); m.setMatrixAt(i, M4(-30 + Math.sin(a) * r, h * .3 - 4, Math.cos(a) * r, i, 15 + i * 7 % 11, h)); } scene.add(m); }
  const chest = new THREE.Group(); for (const p of lib.chest) { const m = new THREE.Mesh(p.geo, envMat); m.position.copy(p.pos); m.castShadow = true; chest.add(m); if (p.name.includes('lid')) chest.userData.lid = m; } scene.add(chest);
  const lamps = [0, 1, 2, 3].map(() => { const l = new THREE.PointLight('#ffb05c', 0, 13, 1.6); scene.add(l); return l; }); // 夜燈

  const SCENES = {
    huashan(add, adj) {
      const { w, I } = world;
    for (let y = 48; y < 118; y++) for (let x = 5; x < 98; x++) {
      const i = I(x, y), [X, Z] = t2w(x, y);
      if (world.solid[i] === 1) {
        const d = adj(x, y); if (d > 5 || (d <= 3 && y < 67 && y > 62 && x > 69 && x < 77 && d < 1)) continue;
        const jx = X + (R() - .5) * .9, jz = Z + (R() - .5) * .9, yaw = R() * TAU, r = R();
        if (d === 1 && r < .13) add('peach', M4(jx, 0, jz, yaw, .95 + R() * .35)); else if (d === 1 && r < .2) add('rock', M4(jx, 0, jz, yaw, 1 + R() * .7)); else add('pine' + (R() * 3 | 0), M4(jx, 0, jz, yaw, .8 + R() * .4, .85 + R() * .5));
        if (d === 1 && R() < .4) add('bush', M4(X + (R() - .5) * 1.6, 0, Z + (R() - .5) * 1.6, yaw, .7 + R() * .5));
      } else if (world.reach[i] && (world.g[i] === 2 || world.g[i] === 1)) for (let k = 0; k < (world.g[i] === 2 ? 2 : 1); k++) if (R() < .6) add('grass', M4(X + (R() - .5) * 2, 0, Z + (R() - .5) * 2, R() * TAU, .8 + R() * .8));
    }
    for (let y = 60; y < 84; y++) for (let x = 5; x < 66; x++) if (world.reach[I(x, y)] && world.g[I(x, y)] === 36) { const [X, Z] = t2w(x, y), r = R(); if (r < .1) add('grass', M4(X + R(), 0, Z + R(), R() * TAU, .6 + R() * .5)); else if (r < .15) add('rock', M4(X + R(), -.05, Z + R(), R() * TAU, .22 + R() * .2)); }
    },
    hengshan(add, adj) {
      const { I, g } = world;
      for (let y = 46; y < 103; y++) for (let x = 18; x < 98; x++) if (g[I(x, y)] === 26) { const [X, Z] = t2w(x, y); if (R() < .75) add('pine' + (R() * 3 | 0), M4(X + R() - .5, 0, Z + R() - .5, R() * TAU, .8 + R() * .4, .85 + R() * .5)); }
      const { list, rest } = houses(g);
      for (const [x, y, side] of list) { const [X, Z] = t2w(x, y); add(R() < .34 ? 'inn' : 'house', M4(X, 0, Z, (side ? Math.PI / 2 : 0) + (R() < .5 ? Math.PI : 0), .97)); }
      for (const [x, y] of rest) { const [X, Z] = t2w(x, y), r = R(); if (r < .3) add('peach', M4(X, 0, Z, r * 20, .9 + R() * .3)); else if (r < .7) add('bush', M4(X, 0, Z, r * 20, .8 + R() * .5)); else if (r < .8) add('jar', M4(X, 0, Z, r * 9)); }
    },
    heimu(add, adj) {
      const { I, reach } = world;
      for (let y = 38; y < 106; y++) for (let x = 16; x < 86; x++) {
        const [X, Z] = t2w(x, y); if (!reach[I(x, y)]) { if (adj(x, y) === 3 && R() < .1) add('cliff0', M4(X, -3 - R() * 4, Z, R() * TAU, 1.3)); continue; }
        let edge = false; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!reach[I(x + a, y + b)] && world.solid[I(x + a, y + b)] !== 2) edge = true;
        if (edge) add('cliff' + (R() * 2 | 0), M4(X, 0, Z, R() * TAU, 1.02));
        for (const [a, b, yaw] of [[0, -1, 0], [0, 1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]]) if (!reach[I(x + a, y + b)] && world.solid[I(x + a, y + b)] !== 2) {
          const ex = X + a, ez = Z + b; add('rail', M4(ex - (b ? 1 : 0), 0, ez + (a ? 1 : 0), yaw)); add('rail', M4(ex, 0, ez, yaw)); if ((x + y) % 2) add('rail_post', M4(ex - (b ? 1 : 0), 0, ez + (a ? 1 : 0)));
        }
      }
    },
  };
  function setLevel(world_, level_) {
    world = world_; level = level_; sd = 5;
    scene.remove(stage); stage.traverse(o => o.isInstancedMesh && o.dispose()); stage = new THREE.Group(); scene.add(stage); // 幾何與材質共用，只丟實例
    const { w, I, g } = world, L = {}, add = (n, m) => (L[n] ||= []).push(m), adj = (x, y) => { let d = 99; for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) if (world.reach[I(x + a, y + b)]) d = Math.min(d, Math.max(Math.abs(a), Math.abs(b))); return d; };
    for (const [n, tx, ty, yaw, , s = 1] of level.props) { const [x, z] = t2w(tx, ty); add(n, M4(x, 0, z, yaw, s)); }
    g.forEach((t, i) => wt.set([world.wall[i] || t === 37 || (t === 0 && world.reach[i]) || level.id === 'heimu' ? 255 : t === 1 ? 128 : 0, t === 50 ? 255 : 0, t === 36 ? 255 : 0, 255], i * 4)); wTex.needsUpdate = true;
    stoneTint.value.set(level.stone); hillM.color.set(level.hills); sea.visible = level.id === 'heimu';
    for (let y = 1; y < 127; y++) for (let x = 1; x < 127; x++) if (world.wall[I(x, y)]) { const [X, Z] = t2w(x, y), n = [[1, 0, 0], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]].filter(([a, b]) => world.wall[I(x + a, y + b)]); n.forEach(d => add('wall', M4(X, 0, Z, d[2]))); if (n.length !== 2 || (n[0][0] === 0) !== (n[1][0] === 0)) add('post', M4(X, 0, Z)); }
    SCENES[level.id](add, adj);
    for (const n in L) inst(n, L[n], n !== 'grass');
    { const [x, z] = t2w(...level.chest); chest.position.set(x, 0, z); }
    lamps.forEach((l, i) => { const lp = level.lamps[i]; l.visible = !!lp; if (lp) { const [x, z] = t2w(lp[0], lp[1]); l.position.set(x, lp[2], z); } });
    DAY = [...level.day, [1e9, ...level.day.at(-1).slice(1)]].map(r => r.map((v, i) => typeof v === 'string' ? C(v) : v));
    if (world_ !== world0) cast(level).forEach(want);
  }
  const aura = new THREE.PointLight('#ffd9a0', 0, 12, 1.5); scene.add(aura);

  // ── 角色群 ──
  const qB = new THREE.Quaternion(), qP = new THREE.Quaternion(), base = new THREE.Matrix4(), col = new THREE.Color();
  function reshape({ geo: g, joint, scale }, { w, arm, hat = 1 }) { // 頭不跟著變寬；兵器（貼圖最下緣那條）以握把為中心放大
    const p = g.attributes.position, uv = g.attributes.uv, soft = g.attributes._soft, bend = g.attributes._bend, grips = {}, dark = i => uv.getY(i) > .972, side = i => p.getX(i) > 0 ? 1 : 0;
    for (let i = 0; i < p.count; i++) if (dark(i) && bend.getW(i) > .5 && (uv.getX(i) * 8 | 0) === 5) { const q = grips[side(i)] ||= [0, 0, 0, 0]; q[0] += p.getX(i); q[1] += p.getY(i); q[2] += p.getZ(i); q[3]++; }
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const q = dark(i) && grips[side(i)], h = soft.getX(i);
      if (q) { const k = v => v / q[3], a = k(q[0]); x = a * w + (x - a) * arm; y = k(q[1]) + (y - k(q[1])) * arm; z = k(q[2]) * w + (z - k(q[2])) * arm; }
      else { const s = w + (1 - w) * h, r = y > 1.72 && h > .5 ? hat : 1; x *= s * r; z *= s * r; }
      p.setXYZ(i, x, y, z);
    }
    g.computeBoundingSphere(); return [joint[0] * w, joint[1], joint[2] * w, joint[3], joint[4] * w];
  }
  function bentCrowd(n) {
    const look = LOOK[n], jointed = look && n !== tryName ? reshape(lib[n][0], look) : null;
    const { geo: g, map, joint, bow = n === 'archer', scale: size = 1 } = lib[n][0], cap = MOBS[n] ? 230 : n === 'custom_hero' ? 12 : 6, act = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aAct', act);
    const u = bendUniforms(jointed || joint, bow); if (jointed) Object.assign(u.uStance.value, { x: look.pose[0], y: look.pose[1], z: look.pose[2], w: look.pose[3] }); const patch = bendPatch(joint, bow, u);
    const mat = new THREE.MeshToonMaterial({ map, gradientMap: ramp }), depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    mat.onBeforeCompile = s => { patch(s); charMat.onBeforeCompile(s); }; depth.onBeforeCompile = patch; mat.customProgramCacheKey = () => 'bent_toon'; depth.customProgramCacheKey = () => 'bent_depth';
    const im = new THREE.InstancedMesh(g, mat, cap); im.customDepthMaterial = depth; im.frustumCulled = false; im.castShadow = im.receiveShadow = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, col.set('#fff')); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.count = 0; scene.add(im);
    return { n: 0, cap, act, im, size, look: jointed && look };
  }
  for (const n of PEOPLE) if (lib[n]) crowds[n] = bentCrowd(n);
  // 背景補人物；warm 裡的下一幀在地底畫一次，現身時才不會卡
  const pending = {}, warm = [], has = n => !!(rigs[n] || crowds[n]);
  const want = n => has(n) ? Promise.resolve(true) : pending[n] ||= model(n).then(() => { if (lib[n]) crowds[n] = bentCrowd(n); warm.push(n); return true; }, () => false).finally(() => delete pending[n]);
  const cast = l => [...Object.keys(l.npcs), ...l.bosses.map(([, t]) => FOES[t].model || t)];
  async function fill() { // 當關首領優先；兩條線同時抓，斷線就隔幾秒再試
    for (let round = 0; round < 5; round++) {
      const q = [...new Set([...cast(level), ...RIGGED, ...PEOPLE])].filter(n => !has(n)); if (!q.length) return;
      if (round) await new Promise(r => setTimeout(r, 4000)); const lane = async () => { while (q.length) await want(q.shift()); }; await Promise.all([lane(), lane()]);
    }
  }
  if (customHero) crowds.custom_hero = bentCrowd('custom_hero');
  // 骨架主角：角度以「模型座標」下達，turn() 換算成各骨頭的本地旋轉
  function spawn(r) {
    const root = clone(r.src), mats = [], meshes = [], b = {}; root.updateMatrixWorld(true);
    root.traverse(m => {
      if (m.isBone) b[m.name] = { m, rest: m.quaternion.clone(), w: m.getWorldQuaternion(new THREE.Quaternion()) };
      if (m.isMesh) { const map = m.material.map; m.material = new THREE.MeshToonMaterial({ map, vertexColors: !map, gradientMap: ramp }); m.material.onBeforeCompile = charMat.onBeforeCompile; mats.push(m.material); meshes.push(m); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; }
    });
    b.head.m.scale.setScalar(1.12); // 遠鏡頭下頭臉才看得清楚，也拉近與 Q 版同門的比例
    scene.add(root); return { root, mats, meshes, b };
  }
  const qW = new THREE.Quaternion();
  function turn(c, name, rx, ry = 0, rz = 0) { const k = c.b[name]; if (!k) return; qP.setFromEuler(e0.set(rx, ry, rz, 'XYZ')); k.m.quaternion.copy(k.rest).multiply(qW.copy(k.w).invert()).multiply(qP).multiply(k.w); }
  function paint(c, o) {
    const f = o.flash || 0; if (o.tint) col.set(o.tint); else col.setRGB(1, 1, 1); if (f > 0) { col.r += f * 3.2; col.g += f * 2.4; col.b += f * 2.2; }
    for (const m of c.mats) { m.color.copy(col); m.transparent = !!o.fade; m.opacity = o.fade || 1; m.emissive.set(o.fade ? '#2f86c8' : '#000'); }
    for (const m of c.meshes) m.castShadow = !o.fade;
  }
  // 三關最終首領：姿勢見 poses.js；髮、鬚、衣襬跟著身體的速度與轉身甩動
  function bossRig(name, c, o) {
    const p = bossPose(name, o), t = o.time || 0, dt = Math.min(.05, Math.max(0, t - (c.t ?? t))), w = 1 - Math.exp(-dt * 18), amp = o.amp || 0; c.t = t;
    const q = c.p ||= structuredClone(p); for (const k in p) if (k === 'y') q.y = p.y; else if (typeof p[k] === 'number') q[k] += (p[k] - q[k]) * w; else p[k].forEach((v, i) => q[k][i] += (v - q[k][i]) * w);
    const yaw = o.yaw + q.y, spin = Math.atan2(Math.sin(yaw - (c.yaw ?? yaw)), Math.cos(yaw - (c.yaw ?? yaw))) / (dt || 1); c.yaw = yaw; c.spin = (c.spin || 0) + (Math.max(-9, Math.min(9, spin)) - (c.spin || 0)) * w * .6; c.go = (c.go || 0) + (amp - (c.go || 0)) * w * .5;
    const lift = Math.abs(c.spin) * .07, air = Math.sin(t * 1.9) * .05, sw = Math.sin(o.phase || 0) * amp, k = q.k, sc = (o.scale || 1);
    c.root.position.set(o.x, (o.y || 0) - .9 * (1 - Math.cos(k)) * sc + Math.abs(sw) * .05, o.z); c.root.rotation.set((o.lean || 0) + amp * .06 + (o.tumble || 0), yaw, 0, 'YXZ'); c.root.scale.setScalar(sc); paint(c, o);
    turn(c, 'thigh_l', q.tl - k); turn(c, 'thigh_r', q.tr - k); turn(c, 'shin_l', q.sl + 2 * k); turn(c, 'shin_r', q.sr + 2 * k);
    turn(c, 'spine', q.sp[0], q.sp[1]); turn(c, 'chest', q.ch[0] + Math.sin(t * 2) * .018, q.ch[1]); turn(c, 'head', q.hd[0] - Math.sin(t * 2) * .012, q.hd[1]);
    turn(c, 'arm_l', q.al[0], q.al[1], q.al[2]); turn(c, 'fore_l', q.fl[0], q.fl[1], q.fl[2]); turn(c, 'hand_l', q.hl); turn(c, 'arm_r', q.ar[0], -q.ar[1], -q.ar[2]); turn(c, 'fore_r', q.fr[0], -q.fr[1], -q.fr[2]); turn(c, 'hand_r', q.hr);
    const back = c.go * .4 + (o.lean || 0) * .8 + lift; turn(c, 'hair1', back * .7 + air * .6 - q.ch[0] * .4, 0, -c.spin * .05); turn(c, 'hair2', back * .6 + air, 0, -c.spin * .06); turn(c, 'beard', -q.ch[0] * .5 + air * .5 - c.go * .08, 0, -c.spin * .025);
    const legF = v => Math.min(.05, (v - k) * .7); turn(c, 'skirt_l', legF(q.tl) + air * .3, 0, lift * .8); turn(c, 'skirt_r', legF(q.tr) - air * .3, 0, -lift * .8); turn(c, 'skirt_b', Math.max(0, q.tl - k * .2, q.tr - k * .2) * .6 + c.go * .22 + lift + air * .4);
  }
  function rigged(name, o) {
    const r = rigs[name]; if (r.n >= 8) return; const c = r.pool[r.n] ||= spawn(r); r.n++; c.root.visible = true;
    const ph = o.phase || 0, amp = o.amp ?? 0, atk = o.atk || 0, up = o.raise || 0, t = o.time || 0, sw = Math.sin(ph), cw = Math.cos(ph), air = Math.sin(t * 1.7) * .04;
    if (!RIGGED.includes(name)) return bossRig(name, c, o);
    c.root.position.set(o.x, (o.y || 0) + Math.abs(cw) * .06 * amp, o.z); c.root.rotation.set((o.lean || 0) + amp * .1 + (o.tumble || 0), o.yaw, 0, 'YXZ'); c.root.scale.setScalar((o.scale || 1) * 1.06);
    paint(c, o);
    const L = sw * .75 * amp, R = -L, knee = s => amp * (.25 + .85 * Math.max(0, s)); // 正值向後
    turn(c, 'thigh_l', L); turn(c, 'thigh_r', R); turn(c, 'shin_l', knee(-cw)); turn(c, 'shin_r', knee(cw));
    turn(c, 'spine', Math.sin(t * 2.2) * .012, sw * .1 * amp); turn(c, 'chest', 0, atk * .45); turn(c, 'head', -amp * .06, (o.look || 0) - atk * .3);
    if (name === 'yingying') { turn(c, 'arm_l', .12 - sw * .06 * amp, 0, -.02); turn(c, 'fore_l', -1.25 + (atk + up) * .25, 0, -.35); } // 左臂挾琴
    else { turn(c, 'arm_l', -sw * .6 * amp - up * .6, 0, -.42 + amp * .1); turn(c, 'fore_l', -.18 - amp * .75); }
    turn(c, 'arm_r', sw * .4 * amp - .1 - atk * 1.9 - up * 2.2, atk * .6, .42 - amp * .1); turn(c, 'fore_r', -.35 - amp * .35 + atk * .3);
    turn(c, 'hair1', amp * .4 + air); turn(c, 'hair2', amp * (.3 + Math.sin(ph * 2) * .16) + air * 1.5);
    turn(c, 'skirt_l', Math.min(.1, L * .85) + air * .4); turn(c, 'skirt_r', Math.min(.1, R * .85) - air * .4); turn(c, 'skirt_b', Math.abs(sw) * .5 * amp + amp * .15);
  }
  function person(name, o) { // o: x,y,z,yaw,scale,phase,amp,atk,raise,lean,flash,tint,tumble
    if (!has(name)) name = RIGGED.includes(name) ? Object.keys(rigs)[0] : name.startsWith('boss_') ? 'gray' : 'green'; // 還沒載到就先用別人頂著
    if (rigs[name]) return rigged(name, o);
    const c = crowds[name]; if (c.n >= c.cap) return; const i = c.n++, ph = o.phase || 0, amp = o.amp ?? 0, atk = o.atk || 0, sw = Math.sin(ph), t = o.time || 0;
    const lk = c.look, sc = (o.scale || 1) * c.size; e0.set((o.lean || 0) + (lk ? lk.lean : 0) + amp * .1 + (o.tumble || 0), o.yaw, 0, 'YXZ'); qB.setFromEuler(e0); base.compose(v0.set(o.x, (o.y || 0) - (lk ? .94 * (1 - Math.cos(lk.pose[3])) * sc : 0) + Math.abs(sw) * .07 * amp + Math.sin(t * 2.2) * .008, o.z), qB, s0.set(sc, sc * (lk ? lk.h : 1), sc));
    const f = o.flash || 0; if (o.tint) col.set(o.tint); else col.setRGB(1, 1, 1); if (f > 0) { col.r += f * 3.2; col.g += f * 2.4; col.b += f * 2.2; }
    c.act.setXYZW(i, ph, amp, atk, o.raise || 0); c.im.setMatrixAt(i, base); c.im.setColorAt(i, col);
  }
  function flushPeople() { for (const k in rigs) { const r = rigs[k]; r.pool.forEach((c, i) => c.root.visible = i < r.n); r.n = 0; } for (const k in crowds) { const c = crowds[k]; c.im.count = c.n; c.im.visible = c.n > 0; if (c.n) c.act.needsUpdate = c.im.instanceMatrix.needsUpdate = c.im.instanceColor.needsUpdate = true; c.n = 0; } }

  // ── 投射物等動態 instancing ──
  const pools = {};
  function pool(k, g, mat, cap, shadow, colored) { const im = new THREE.InstancedMesh(g, mat, cap); im.frustumCulled = false; im.castShadow = !!shadow; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (colored) { im.setColorAt(0, col.set('#fff')); im.instanceColor.setUsage(THREE.DynamicDrawUsage); } im.count = 0; scene.add(im); pools[k] = { im, n: 0, cap, colored: !!colored }; }
  const trans = { transparent: true, opacity: .88, depthWrite: false, side: THREE.DoubleSide };
  pool('qi', geo('crescent'), glow('#8fe9ff', 1.7, trans), 60); pool('purple', geo('crescent'), glow('#b46bff', 2.3, trans), 60); pool('fly', geo('fly_sword'), glow('#ffe3a0', 1.35), 120); pool('needle', geo('needle'), glow('#ff8fc0', 2.4), 160); pool('orb', geo('fly_sword'), glow('#ffd0e4', 1.45), 20);
  pool('dart', geo('needle'), glow('#ff7a3a', 2.6), 200); pool('gourdT', geo('gourd'), charMat, 20, true); pool('bigsword', geo('fly_sword'), glow('#c08bff', 2.4), 12); pool('dhead', geo('dragon_head'), charMat, 3, true); pool('dseg', geo('dragon_seg'), charMat, 60, true);
  pool('gem', geo('gem'), glow('#fff', 1), 300, false, true); for (const k of ['potion', 'coin', 'magnet']) pool(k, geo(k), charMat, 40, true); pool('scroll', geo('gourd'), glow('#ffd76a', 1.3), 10, true);
  pool('spark', new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), 700, false, true); pool('petal', new THREE.PlaneGeometry(.13, .09), new THREE.MeshLambertMaterial({ color: '#ffc4d6', side: THREE.DoubleSide }), 110);
  function put(k, x, y, z, yaw = 0, sx = 1, sy = sx, sz = sx, color, pitch = 0, roll = 0) { const p = pools[k]; if (p.n >= p.cap) return; e0.set(pitch, yaw, roll, 'YXZ'); mtx.compose(v0.set(x, y, z), q0.setFromEuler(e0), s0.set(sx, sy, sz)); p.im.setMatrixAt(p.n, mtx); if (color && p.colored) p.im.setColorAt(p.n, color); p.n++; }
  function flushPools() { for (const k in pools) { const p = pools[k]; p.im.count = p.n; p.im.visible = p.n > 0; if (p.n) { p.im.instanceMatrix.needsUpdate = true; if (p.colored) p.im.instanceColor.needsUpdate = true; } p.n = 0; } }

  // ── 地面貼花（以兩組 InstancedMesh 批次繪製，避免 170 次獨立 draw call 與預警被特效擠掉）──
  const DM = { circle: 0, line: 1, ring: 2, fire: 3, taiji: 4, slash: 5, beacon: 6, blob: 7, lotus: 8, rays: 9, arc: 10, bolt: 11, flame: 12 };
  const decalMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 } },
    vertexShader: 'attribute vec3 aParam, aCol; varying vec2 u; varying vec3 vParam, vCol; void main(){ u = position.xz; vParam = aParam; vCol = aCol; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 u; varying vec3 vParam, vCol; uniform float uTime;
    float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    void main(){ int m = int(floor(vParam.x + .5)); float k = vParam.y, a = vParam.z, t = uTime, r = length(u), o = 0.; vec3 c = vCol, q = c;
      if (m == 0) { if (r > 1.) discard; o = .16 + .34 * step(r, k) + .75 * smoothstep(.93, .97, r); }
      else if (m == 1) { vec2 b = abs(u); o = .16 + .34 * step((u.y + 1.) * .5, k) + .7 * smoothstep(.86, .95, b.x) + .4 * smoothstep(.985, .995, b.y); }
      else if (m == 2) { float w = .13; o = smoothstep(1. - w, 1. - w * .3, r) * smoothstep(1., .985, r) + .16 * smoothstep(.45, 1., r) * step(r, 1.); }
      else if (m == 3) { float f = n(u * 4. + vec2(0, -t * 2.4)) * .6 + n(u * 9. - t * 1.7) * .4; float e = 1. - smoothstep(.55, 1., r + f * .28); o = e * (.35 + f * .75); q = mix(c * vec3(1., .32, .08), c * vec3(2.2, 1.5, .5), smoothstep(.4, .75, f)); }
      else if (m == 4) { if (r > 1.) discard; float s = step(0., u.x); float d1 = length(u - vec2(0, .475)), d2 = length(u + vec2(0, .475)); if (d1 < .475) s = 1.; if (d2 < .475) s = 0.; if (d1 < .13) s = 0.; if (d2 < .13) s = 1.; if (r > .95) { o = .9; } else o = mix(.1, .42, s); }
      else if (m == 5) { float w = (1. - u.y * u.y); o = smoothstep(w * .5, 0., abs(u.x)) * w * smoothstep(0., .1, k); q = mix(c, vec3(2.6), smoothstep(w * .22, 0., abs(u.x))); }
      else if (m == 6) { if (r > 1.) discard; float z = fract(r * 2.5 - t * .5); o = (.25 + .5 * smoothstep(.8, 1., z)) * (1. - r); }
      else if (m == 7) { o = .4 * (1. - smoothstep(.3, 1., r)); }
      else if (m == 8) { // 蓮花：三層花瓣張開
        float an = atan(u.y, u.x); for (int i = 0; i < 3; i++) { float fi = float(i), R = k * (1. - fi * .27), p = abs(cos(an * 4. + fi * .39)), e = R * (.42 + .58 * pow(p, .6)); float in1 = 1. - smoothstep(e - .02, e, r); o = max(o, in1 * (.28 + fi * .16)); o = max(o, .95 * smoothstep(.035, .0, abs(r - e))); } q = mix(c, c * 2.2, smoothstep(.45, 0., r)); }
      else if (m == 9) { // 光輪：光芒 + 雙環
        if (r > 1.) discard; float an = atan(u.y, u.x) + t * .5; o = pow(abs(cos(an * 6.)), 14.) * smoothstep(.3, .5, r) * (1. - r) * 1.5 + smoothstep(.03, .0, abs(r - .42)) + smoothstep(.022, .0, abs(r - .93)) * .8 + .12 * (1. - r); }
      else if (m == 10) { // 甩出的弧形劍氣：柔光 + 本體 + 白核
        float an = atan(u.x, u.y), w = max(0., 1. - pow(abs(an) / 1.15, 2.)), d = abs(r - .84) / max(w, .001); o = w * (.35 * smoothstep(.16, 0., d) + .6 * smoothstep(.08, .03, d) + smoothstep(.03, 0., d)); q = mix(c, vec3(3.), smoothstep(.04, .01, d)); }
      else if (m == 11) { // 電柱：三條折線
        float y = u.y * 7.; for (int i = 0; i < 3; i++) { float fi = float(i), s = floor(t * 22.) + fi * 9.; float x = (mix(h(vec2(floor(y), s)), h(vec2(floor(y) + 1., s)), fract(y)) - .5) * (.7 + fi * .5) * smoothstep(1., .75, u.y); float d = abs(u.x - x); o += (.02 + .012 * (2. - fi)) / (d + .02) * .55 * (1. - fi * .28); } o = min(o, 1.4) * smoothstep(1., .8, abs(u.x)); q = mix(c, vec3(3.), smoothstep(.7, 1.3, o)); }
      else { // 葉形火舌（直立）
        float y = (1. - u.y) * .5, wob = (n(vec2(u.x * 2.5, y * 3. - t * 4.) + k * 7.) - .5) * y * 1.5; float w = sin(pow(clamp(y, 0., 1.), .62) * 3.1416) * .55 * (1. - y * .25), d = abs(u.x + wob) / max(w, .001); o = smoothstep(1., .55, d); q = mix(c * vec3(1.6, .45, .1), c * vec3(2.8, 2., .7), smoothstep(.75, .2, d + y * .5)); o *= .9; }
      gl_FragColor = vec4(q, o * a); }` });
  function decalBatch(cap, order) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    const param = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const colA = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aParam', param); g.setAttribute('aCol', colA);
    const im = new THREE.InstancedMesh(g, decalMat, cap); im.frustumCulled = false; im.renderOrder = order; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.count = 0; im.visible = false; scene.add(im);
    return { im, param, colA, n: 0, cap };
  }
  const dBase = decalBatch(256, 2), dTele = decalBatch(96, 3);
  function decal(kind, x, y, z, sx, sz, yaw, color, k = 1, a = 1, tilt = 0, batch = dBase) {
    if (batch.n >= batch.cap) return;
    const i = batch.n++, cc = typeof color === 'string' ? col.set(color) : color;
    e0.set(tilt, yaw, 0, 'YXZ'); mtx.compose(v0.set(x, y + i * .0004, z), q0.setFromEuler(e0), s0.set(sx, 1, sz));
    batch.im.setMatrixAt(i, mtx); batch.param.setXYZ(i, DM[kind], k, a); batch.colA.setXYZ(i, cc.r, cc.g, cc.b);
  }
  function flushDecals() {
    decalMat.uniforms.uTime.value = time;
    for (const b of [dBase, dTele]) { b.im.count = b.n; b.im.visible = b.n > 0; if (b.n) b.im.instanceMatrix.needsUpdate = b.param.needsUpdate = b.colA.needsUpdate = true; b.n = 0; }
  }
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 14, 24, 1, true).translate(0, 7, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float h; void main(){ h = position.y / 14.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying float h; void main(){ gl_FragColor = vec4(.35, 1.3, .7, (1. - h) * .4); }' })); beam.visible = false; scene.add(beam);

  // ── 特效狀態 ──
  const bolts = [], arcs = [], sparks = [], corpses = [], slashes = [], rings = [], petals = Array.from({ length: 110 }, () => ({ x: (Math.random() - .5) * 40, y: Math.random() * 9, z: (Math.random() - .5) * 40, s: Math.random() * 9 }));
  let shake = 0, time = 0, lotus = null; const colors = {}; const K = (c, k = 1) => colors[c + k] ||= C(c).multiplyScalar(k);
  const popDead = (arr, fn) => { for (let i = arr.length; i--;) if (fn(arr[i])) { arr[i] = arr[arr.length - 1]; arr.pop(); } };
  const burst = (x, y, z, n, c, sp = 5, size = .07, up = 3) => { for (let i = 0; i < n && sparks.length < 680; i++) { const a = Math.random() * TAU, v = sp * (.3 + Math.random() * .8); sparks.push({ x, y, z, vx: Math.sin(a) * v, vz: Math.cos(a) * v, vy: Math.random() * up + .5, t: 0, l: .3 + Math.random() * .4, s: size * (.6 + Math.random() * .8), c }); } };
  const fx = {
    shake: v => shake = Math.min(1.1, Math.max(shake, v)),
    hit: e => burst(e.x, 1, e.z, e.crit ? 7 : 2, e.crit ? K('#ffd76a', 2.4) : K('#ffffff', 1.5), 4.5, .055),
    death: ({ e, kx, kz }) => { const l = Math.hypot(kx, kz) || 1; if (corpses.length < 70) corpses.push({ e, x: e.x, z: e.z, vx: kx / l * 6 || 0, vz: kz / l * 6 || 0, t: 0 }); burst(e.x, .9, e.z, e.def.boss ? 90 : e.elite ? 30 : 6, K(e.def.boss ? '#ffc04a' : '#d8433a', e.def.boss ? 2.5 : 1.2), e.def.boss ? 11 : 5, .08); },
    burst, bolt: (x, z, r, c = K('#b98bff', 1.8)) => bolts.push({ x, z, r, c, t: 0, l: .38 }), arc: (x, z, r, yaw, c) => arcs.push({ x, z, r, yaw, c, t: 0, l: .42 }), K, ring: (x, z, r, c, l = .45) => rings.push({ x, z, r, c, t: 0, l }),
    slash: (x, z, r, c, n = 1) => { for (let i = 0; i < n; i++) slashes.push({ x: x + (Math.random() - .5) * r * .5, z: z + (Math.random() - .5) * r * .5, y: .7 + Math.random() * 1.2, r, yaw: Math.random() * TAU, tilt: (Math.random() - .5) * 1.1, t: 0, l: .26, c }); },
    trail: (x, z, x2, z2, c) => { const d = Math.hypot(x2 - x, z2 - z); slashes.push({ x: (x + x2) / 2, z: (z + z2) / 2, y: .9, r: d / 2 + .4, yaw: Math.atan2(x2 - x, z2 - z), tilt: 0, t: 0, l: .3, c, fixed: true }); },
  };

  // 絕招演出：萬劍歸宗（落劍 → 環繞 → 收攏）／佛光蓮音／血蓮
  function ultShow(S, P) {
    if (S.hero === 'linghu') {
      const t = 1.6 - P.ult, N = 14, out = Math.min(1, Math.max(0, (t - 1.25) / .35)), R = 6.4 * (1 - out * out), spin = Math.max(0, t - .3) * 4.6;
      decal('taiji', P.x, .06, P.z, R * .8, R * .8, -spin, '#9fd8ff', 1, .5); decal('ring', P.x, .08, P.z, R + .6, R + .6, 0, K('#8fe0ff', 1.3), 1, .5);
      for (let i = 0; i < N; i++) { const land = Math.min(1, Math.max(0, (t - i * .02) / .14)); if (land <= 0) continue; const a = i / N * TAU + spin, y = 1.75 + (1 - land * land) * 9 + out * .6; put('fly', P.x + Math.sin(a) * R, y, P.z + Math.cos(a) * R, a + Math.PI / 2, 1.9, 1.9, 1.9, null, Math.PI / 2 - Math.min(1, Math.max(0, (t - .3) * 4)) * .5 * (1 - out)); }
    } else if (S.hero === 'yingying') {
      const k = 1 - P.ult / .8, f = Math.min(1, P.ult * 3);
      decal('lotus', P.x, .07, P.z, 6, 6, time * .6, K('#ff9fd8', 1.3), Math.min(1, k * 2.2), f * .9); decal('rays', P.x - .8, 2.5, P.z - .8, 3, 3, Math.PI / 4, K('#ffe08a', 1.7), 1, f, Math.PI / 2);
      for (let i = 0; i < 3; i++) { const q = k * 1.5 - i * .25; if (q > 0 && q < 1) decal('ring', P.x, .2 + i * .3, P.z, 15 * q, 15 * q, 0, K('#a8ffd8', 1.8), 1, 1 - q); }
    } else {
      const k = 1 - P.ult / 1.6, f = Math.min(1, P.ult * 3); if (!lotus) lotus = [P.x, P.z];
      decal('blob', lotus[0], .05, lotus[1], 9, 9, 0, '#8a0f22', 1, 1.6 * f); decal('lotus', lotus[0], .08, lotus[1], 7, 7, -time * .5, K('#ff2f4e', 1.4), Math.min(1, k * 4), f);
      for (let i = 0; i < 3; i++) decal('arc', P.x, .5 + i * .5, P.z, 1.3, 1.3, time * 11 + i * 2.1, K('#ff3a5e', 1.8), 1, f, .3);
    }
  }

  // ── 時辰：晨 → 黃昏 → 月夜 ──
  let DAY;
  let night = 0;
  function daylight(t) {
    let i = 0; while (DAY[i + 1][0] <= t) i++; const A = DAY[i], B = DAY[i + 1], k = Math.min(1, (t - A[0]) / (B[0] - A[0]));
    sun.color.lerpColors(A[1], B[1], k); sun.intensity = lerp(A[2], B[2], k); hemi.color.lerpColors(A[3], B[3], k); hemi.groundColor.lerpColors(A[4], B[4], k); hemi.intensity = lerp(A[5], B[5], k); scene.fog.color.lerpColors(A[6], B[6], k); scene.background.copy(scene.fog.color); occ.uNight.value = night = lerp(A[7], B[7], k);
    lamps.forEach((l, i) => l.intensity = night * (24 + Math.sin(time * 9 + i * 2) * 1.5)); aura.intensity = night * 15;
  }

  // ── 每幀 ──
  let cineK = 0; const look = V(0, 0, 0), camOff = V(1, 1.28, 1).normalize(); let zoom = 27, showGate = false;
  const pr = V(0, 0, 0);
  // 省電模式：解析度降到一倍、關光暈、陰影貼圖減半（幀率在 game.js 降）
  let eco = false;
  function setEco(on) { eco = on; bloom.enabled = !on; sun.shadow.mapSize.setScalar(on ? 1024 : 2048); sun.shadow.map?.dispose(); sun.shadow.map = null; resize(); }
  function resize() { const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio, eco ? 1 : 1.5); renderer.setPixelRatio(d); renderer.setSize(w, h, false); composer.setPixelRatio(d); composer.setSize(w, h); cam.aspect = w / h; cam.fov = w < h ? 46 : 32; cam.updateProjectionMatrix(); occ.uRes.value.set(w * d, h * d); }
  addEventListener('resize', resize); resize();
  const KIND_Y = { needle: .95, fly: .95, qi: .8, purple: .9 };

  sea.onBeforeRender = () => { sea.material.uniforms.t.value = time; sea.material.uniforms.c.value.copy(scene.fog.color); };
  function draw(S, dt, o = {}) {
    const vdt = o.paused ? 0 : dt;
    time += dt;
    const P = S.p, title = o.title;
    daylight(title ? 0 : S.t);
    while (warm.length) person(warm.pop(), { x: P.x, y: -50, z: P.z, yaw: 0 });
    // 主角
    const heroKey = customHero ? 'custom_hero' : S.hero;
    const visible = !(P.inv > 0 && P.dash <= 0 && P.ult <= 0 && Math.sin(time * 45) > .55);
    if (visible) person(heroKey, { x: P.x, z: P.z, yaw: P.atk > .5 && P.aim !== undefined ? P.aim : P.yaw, phase: P.phase, amp: P.dash > 0 ? 1.4 : P.moving && !title ? 1 : 0, atk: customHero?.bow ? 0 : P.atk, lean: P.dash > 0 ? .45 : 0, flash: P.flash * .6, time, scale: customHero ? 1.05 : 1.08, raise: P.ult > 0 && S.hero !== 'dongfang' ? .8 : (customHero?.bow && P.atk > 0 ? Math.min(1, P.atk * 1.4) : 0) });
    let lastG = null; for (let i = corpses.length; i--;) if (corpses[i].ghost) { lastG = corpses[i]; break; } // 殘影拉開間距，才不會疊成一條
    if (P.dash > 0 && !o.paused && !(lastG && Math.hypot(lastG.x - P.x, lastG.z - P.z) < 1)) { corpses.push({ ghost: heroKey, x: P.x, z: P.z, yaw: P.yaw, phase: P.phase, t: 0 }); }
    // NPC
    for (const k0 in level.npcs) { const k = npcModel(k0, S.hero), [x, z] = t2w(...level.npcs[k0]), near = Math.hypot(P.x - x, P.z - z) < 7; person(k, { x, z, yaw: near ? Math.atan2(P.x - x, P.z - z) : level.npcs[k0][2], time: time + level.npcs[k0][0], scale: rigs[k] ? 1.08 : 1 }); }
    // 敵人
    let hasBoss = false;
    for (const e of S.foes) {
      if (e.def.boss) hasBoss = true;
      const a = e.act, cast = a && (a.k === 'palm' || a.k === 'rain' || a.k === 'summon' || a.k === 'cross' || a.k === 'quake' || a.k === 'fissure' || a.k === 'absorb' || (a.k === 'slam')) ? 1 : a?.k === 'melee' && !a.hit ? .55 : a?.k === 'shoot' ? Math.max(0, Math.min(1, a.t / .2, (.8 - a.t) / .15)) : a?.from && a.t < a.delay ? .4 : 0;
      const spin = a?.k === 'spin' && a.t > .75 ? time * 22 : 0;
      person(e.def.model || e.type, { x: e.x, z: e.z, yaw: e.yaw + spin, scale: e.scale * (1 - e.born * 2), phase: e.phase, amp: e.moving ? 1 : a?.from && a.t > a.delay ? 1.5 : 0, atk: e.atk, raise: cast, act: a, flash: Math.max(0, e.flash), lean: a?.from && a.t > a.delay ? .4 : 0, tint: e.stun > 0 ? '#9fc4ff' : e.elite ? '#ffd890' : e.slow > 0 ? '#ffb0c8' : level.tint?.[e.type], time });
      if (e.elite || e.def.boss) decal('beacon', e.x, .05, e.z, e.r * 2.4, e.r * 2.4, 0, e.def.boss ? '#ff3a2a' : '#ffb02a', 1, 1.1);
    }
    for (const c of corpses) {
      c.t += vdt;
      if (c.ghost) { person(c.ghost, { x: c.x, z: c.z, yaw: c.yaw, phase: c.phase, amp: 1.4, lean: .45, scale: rigs[c.ghost] ? 1.08 : 1.08 * (1 - c.t * 2.5), tint: '#66c8ff', fade: .5 * (1 - c.t / .22) + .01 }); continue; }
      c.x += c.vx * vdt; c.z += c.vz * vdt; const k = c.t / .5; person(c.e.def.model || c.e.type, { x: c.x, z: c.z, y: Math.sin(k * 3) * .5, yaw: c.vx || c.vz ? Math.atan2(-c.vx, -c.vz) : c.e.yaw, tumble: -k * 1.5, scale: c.e.scale * (1 - Math.max(0, k - .5) * 1.9), flash: .5 * (1 - k) });
    }
    popDead(corpses, c => c.t > (c.ghost ? .22 : .5));
    // 招式：大成越多，自己的光效越淡，留出主角與敵人預警
    let evoN = 0; for (const k in S.weapons) if (S.weapons[k].evo) evoN++;
    const own = [1, .7, .5, .4, .4][Math.min(4, evoN)];
    for (const s of S.shots) { const k = s.kind, sc = k === 'fly' ? .85 : k === 'needle' ? 1 : s.r * 1.05; put(k, s.x, KIND_Y[k], s.z, s.a, sc, sc, sc, null, 0, k === 'qi' || k === 'purple' ? .25 : 0); }
    for (const b of S.orbs) put('orb', b.x, 1, b.z, b.a, .95);
    const A = S.weapons.array; if (A?.evo) decal('taiji', P.x, .05, P.z, 4.6 * S.stats.area, 4.6 * S.stats.area, time * 1.5, '#ffd66a', 1, .75 * own);
    for (const w of S.waves) { const f = 1 - w.t / .6; decal('ring', w.x, .3, w.z, w.r, w.r, 0, K(w.evo ? '#ffd36a' : '#7ef0c0', 1.6), 1, f * 1.1 * own); decal('ring', w.x, .9, w.z, w.r * .8, w.r * .8, 0, K(w.evo ? '#ff9ad0' : '#a8ffe0', 1.6), 1, f * .5 * own); }
    for (const z of S.zones) { if (z.t < 0) { const k = 1 + z.t / .55; put('gourdT', lerp(z.x0, z.x, k), 1 + Math.sin(k * Math.PI) * 2.6, lerp(z.z0, z.z, k), 0, 1.3, 1.3, 1.3, null, time * 12); } else { const f = Math.min(1, (z.life - z.t) * 2, z.t * 6); decal('fire', z.x, .06, z.z, z.r * 1.12, z.r * 1.12, z.x, '#ffb45a', 1, f * own);
        for (let i = 0; i < (z.evo ? 6 : 4); i++) { const a = i * 2.4 + z.x, d = z.r * (.25 + .5 * ((i * 37 % 10) / 10)), h = (.7 + (i % 3) * .22) * f * (z.evo ? 1.35 : 1); decal('flame', z.x + Math.sin(a) * d, h, z.z + Math.cos(a) * d, h * .62, h, Math.PI / 4, '#ffffff', i * .3 + z.z, .92 * own, Math.PI / 2); } if (!o.paused && Math.random() < .4) burst(z.x + (Math.random() - .5) * z.r * 1.4, .2, z.z + (Math.random() - .5) * z.r * 1.4, 1, K('#ff8a2a', 2.4), .5, .07, 3); } }
    for (const s of S.strikes) { const y = s.t < s.delay ? 13 * (1 - s.t / s.delay) + 1.6 : 1.6; put('bigsword', s.x, y, s.z, 0, 3.2 * Math.min(1, (0.8 - s.t) * 4), 3.2, 3.2, null, Math.PI / 2); decal('ring', s.x, .06, s.z, s.r, s.r, 0, '#b46bff', 1, .8 * own); }
    for (const d of S.dragons) {
      const y = i => 1.5 + Math.sin(d.t * 7 - i * .5) * .55, sx = i => Math.sin(d.t * 8 - i * .45) * .9, cx = Math.cos(d.a), cz = -Math.sin(d.a), g = Math.min(1, d.t * 5, (d.life - d.t) * 5) * 1.35;
      put('dhead', d.x + cx * sx(0), y(0), d.z + cz * sx(0), d.a, g);
      for (let i = 1; i < 17; i++) put('dseg', d.x - Math.sin(d.a) * i * .85 + cx * sx(i), y(i), d.z - Math.cos(d.a) * i * .85 + cz * sx(i), d.a, g * (1.02 - i * .052));
      if (!o.paused) burst(d.x, 1.4, d.z, 3, K('#2a2c40'), 3, .2, 2);
    }
    for (const d of S.darts) { put('dart', d.x, .95, d.z, d.a, 2.4, 2.4, 1.1); decal('blob', d.x, .04, d.z, .4, .4, 0, '#ff4a1a', 1, .8); }
    // 預警（獨立 renderOrder=3 批次，永遠蓋在自己光效之上）
    for (const a of S.tele) {
      const k = Math.min(1, a.t / a.delay), on = a.t >= a.delay, c = on ? K('#ffd0a0', 1.6) : '#ff3b2a', al = on ? Math.max(0, 1 - (a.t - a.delay) / a.linger) : 1;
      if (a.kind === 'circle') decal('circle', a.x, .07, a.z, a.r, a.r, 0, c, k, al, 0, dTele);
      else if (a.kind === 'line') decal('line', a.x + Math.sin(a.yaw) * a.len / 2, .07, a.z + Math.cos(a.yaw) * a.len / 2, a.w / 2, a.len / 2, a.yaw, c, k, al * (on ? .5 : 1), 0, dTele);
      else if (!on) decal('circle', a.x, .07, a.z, 2.2 * k + .4, 2.2 * k + .4, 0, '#ff3b2a', k, .8, 0, dTele); else { const r = (a.t - a.delay) * a.speed; if (r < a.r) decal('ring', a.x, .35, a.z, r + .5, r + .5, 0, K('#ff5a3a', 2), 1, 1.2, 0, dTele); }
    }
    // 拾取物
    for (const g of S.gems) { const c = g.v >= 8 ? K('#ffb13a', 1.8) : g.v >= 3 ? K('#58a8ff', 1.7) : K('#4fe39a', 1.35); put('gem', g.x, .34 + Math.sin(time * 4 + g.x) * .07, g.z, time * 2, g.v >= 8 ? 1.5 : 1, undefined, undefined, c); }
    for (const i of S.items) { put(i.kind, i.x, .3 + Math.sin(time * 3 + i.x) * .1, i.z, time * 1.6, i.kind === 'scroll' ? 1.8 : 1.35); decal('beacon', i.x, .05, i.z, 1, 1, 0, i.kind === 'scroll' ? '#ffc83a' : '#ffffff', 1, i.kind === 'scroll' ? 1.6 : .7); }
    // 特效
    for (const s of sparks) { if (vdt) { s.t += vdt; s.vy -= 11 * vdt; s.x += s.vx * vdt; s.y = Math.max(.04, s.y + s.vy * vdt); s.z += s.vz * vdt; } const k = s.s * (1 - s.t / s.l); put('spark', s.x, s.y, s.z, s.t * 9, k, k, k, s.c); }
    popDead(sparks, s => s.t >= s.l);
    for (const s of slashes) { s.t += vdt; const k = s.t / s.l; decal('slash', s.x, s.y, s.z, s.r * (s.fixed ? .12 : .16) * (1 - k), s.r * (s.fixed ? 1 : .6 + k * .5), s.yaw, s.c, k + .1, 1 - k, s.tilt); }
    popDead(slashes, s => s.t >= s.l);
    for (const b of bolts) { b.t += vdt; const k = b.t / b.l; decal('bolt', b.x, 7, b.z, 1.5, 7, Math.PI / 4, b.c, 1, (1 - k * k) * own, Math.PI / 2); decal('ring', b.x, .1, b.z, b.r * Math.sqrt(k), b.r * Math.sqrt(k), 0, b.c, 1, (1 - k) * own); }
    popDead(bolts, b => b.t >= b.l);
    for (const a of arcs) { a.t += vdt; const k = a.t / a.l, R = a.r * (.55 + .6 * k); decal('arc', a.x, .9, a.z, R, R, a.yaw + k * 1.3, a.c, 1, (1 - k) * (a.r > 5 ? .45 : 1.1 * own)); }
    popDead(arcs, a => a.t >= a.l);
    if (P.ult > 0) ultShow(S, P); else lotus = null;
    for (const r of rings) { r.t += vdt; const k = r.t / r.l; decal('ring', r.x, .12, r.z, r.r * (.3 + .7 * k), r.r * (.3 + .7 * k), 0, r.c, 1, 1 - k); }
    popDead(rings, r => r.t >= r.l);
    for (const p of petals) { p.y -= dt * .7; p.x -= dt * 1.1; p.z += dt * .5; if (p.y < 0) p.y += 9; const w = v => ((v % 40) + 60) % 40 - 20; put('petal', P.x + w(p.x - P.x), p.y, P.z + w(p.z - P.z), time + p.s, 1, 1, 1, null, time * 1.7 + p.s); }
    if (S.exitOpen) { const [x, z] = t2w(...level.exit); beam.visible = true; beam.position.set(x, 0, z); decal('beacon', x, .08, z, 3, 3, 0, '#3affa0', 1, 1.6); } else beam.visible = false;
    chest.userData.lid.rotation.x += ((o.chestOpen ? -1.9 : 0) - chest.userData.lid.rotation.x) * Math.min(1, dt * 6);
    flushPeople(); flushPools(); flushDecals();

    // 鏡頭
    shake = Math.max(0, shake - vdt * 2.4); const sh = shake * shake * .7;
    if (title) { const a = .5 + Math.sin(time * .12) * .22; look.set(P.x + .2, 1.35, P.z); cam.position.set(P.x + Math.sin(a) * 6.6, 2.1, P.z + Math.cos(a) * 6.6); const off = cam.aspect > 1.1 ? 1.9 : 0; pr.set(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(-off); cam.position.add(pr); look.add(pr); if (!off) look.y = .9; cam.lookAt(look); }
    else { const f = 1 - Math.exp(-dt * (o.snap ? 1e3 : 7)); const T = o.cine || P, ld = T === P && P.moving ? 1.1 : 0; look.x += (T.x + Math.sin(P.yaw) * ld - look.x) * f; look.z += (T.z + Math.cos(P.yaw) * ld - look.z) * f; look.y = .8; zoom += ((hasBoss ? 31 : 27) - zoom) * dt; const ck = o.cine ? 1 : 0; cineK += (ck - cineK) * (1 - Math.exp(-dt * 6)); look.y = .8 + cineK * .8; cam.position.copy(camOff).multiplyScalar(lerp(zoom, 11, cineK)).add(look); cam.position.x += (Math.random() - .5) * sh; cam.position.y += (Math.random() - .5) * sh; cam.lookAt(look); }
    cam.updateMatrixWorld(); pr.set(P.x, 1, P.z).applyMatrix4(cam.matrixWorldInverse); const pz = -pr.z; pr.applyMatrix4(cam.projectionMatrix); occ.uP.value.set(pr.x, pr.y, title || o.cine ? 0 : pz);
    sun.target.position.set(Math.round(P.x), 0, Math.round(P.z)); sun.position.set(sun.target.position.x + 13, 30, sun.target.position.z + (title ? 17 : -9 + night * 14)); aura.position.set(P.x + 1.2, 4, P.z + 1.2);
    composer.render(dt);
  }
  function project(x, y, z) { pr.set(x, y, z).project(cam); return [(pr.x + 1) / 2 * innerWidth, (1 - pr.y) / 2 * innerHeight, pr.z < 1]; }
  // 暖機：先在地底把每種人物畫一次，首領現身時才不會因編譯著色器卡住
  setLevel(world0, level0); resize(); sun.position.set(13, 30, -9); for (const n of [...Object.keys(rigs), ...Object.keys(crowds)]) person(n, { x: 0, y: -50, z: 0, yaw: 0 }); decal('circle', 0, -50, 0, 1, 1, 0, '#fff'); flushPeople(); flushDecals(); composer.render(0); fill();
  return { want, setEco, draw, project, fx, renderer, setLevel, get customHero() { return customHero; }, clearCustomHero: () => { customHero = null; }, reset: () => { bolts.length = arcs.length = corpses.length = sparks.length = slashes.length = rings.length = 0; lotus = null; } };
}
