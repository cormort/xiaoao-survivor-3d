// 貼圖版人物的動作：在頂點著色器裡彎。遊戲（render.js）與捏人頁面（maker.js）共用
// aAct = (步伐, 擺幅, 揮擊, 舉手)，_bend = (腿, 小腿, 手臂, 前臂)，_soft = (頭, 下襬)；joint 是模型 extras 裡的肩、肘位置
// 以 uniform 傳入關節參數，讓所有角色與捏人調整共用同一份著色器程式
export const bendUniforms = ([sx, sy, ex, ey, az], bow) => ({
  uJointA: { value: { x: sx, y: sy, z: ex, w: ey } },
  uJointB: { value: { x: -az, y: bow ? 1 : 0 } },
  uStance: { value: { x: 0, y: 0, z: 0, w: 0 } }, // 站姿：右臂前後、左臂前後、雙臂外張、屈膝
});
export const bendPatch = (joint, bow, u = bendUniforms(joint, bow)) => s => {
  Object.assign(s.uniforms, u);
  s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
  uniform vec4 uJointA, uStance; uniform vec2 uJointB;
  attribute vec4 aAct, _bend; attribute vec4 _soft;
  vec3 rx(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
  vec3 rz(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
  void bend(inout vec3 p, inout vec3 n) {
    float d = p.x > 0. ? 1. : -1., sw = sin(aAct.x), cw = cos(aAct.x), amp = aAct.y, R = step(p.x, 0.), aim = aAct.w * uJointB.y, a; // aim：左手舉弓、右手拉弦
    vec3 q; // 由末端往根部轉
    q = vec3(0., .54, 0.); a = amp * (.2 + .8 * max(0., -d * cw)) * _bend.y + 2. * uStance.w * _bend.y; p = rx(p - q, a) + q; n = rx(n, a);
    q = vec3(0., 1.04, 0.); a = (d * sw * .7 * amp - uStance.w) * _bend.x; p = rx(p - q, a) + q; n = rx(n, a);
    a = (max(d * sw * .45, p.z > 0. ? -.5 : .0) * amp) * _soft.y * smoothstep(1.1, .7, p.y); if (p.z > 0.) a = min(a, 0.) - max(0., -d * sw) * .12 * amp * _soft.y; p = rx(p - q, a) + q; n = rx(n, a);
    q = vec3(d * uJointA.z, uJointA.w, uJointB.x); a = mix(mix(-.2 - amp * .7, -.35 - amp * .3 + aAct.z * .3, R), R * (-2.15 - aAct.z * .35), aim) * _bend.w; p = rx(p - q, a) + q; n = rx(n, a);
    q = vec3(d * uJointA.x, uJointA.y, uJointB.x); a = d * (-.34 + aim * R * 1. + uStance.z) * _bend.z; p = rz(p - q, a) + q; n = rz(n, a);
    a = mix(mix(-sw * .6 * amp - aAct.w * .6, sw * .4 * amp - .1 - aAct.z * 1.9 - aAct.w * 2.2, R) + mix(uStance.y, uStance.x, R), -1.5 + R * .15, aim) * _bend.z; p = rx(p - q, a) + q; n = rx(n, a);
    q = vec3(0., 1.62, 0.); p = (p - q) * (1. + .14 * _soft.x) + q; // 頭略放大，遠鏡頭才看得清楚
  }`).replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 nn = vec3(0., 1., 0.); bend(transformed, nn);').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n{ vec3 pp = position; bend(pp, objectNormal); }');
};
