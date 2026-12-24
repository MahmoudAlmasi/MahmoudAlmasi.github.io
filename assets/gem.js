/*! © 2026 Mahmoud Almasi. All rights reserved. */
/* The stage behind the page: a real-time brilliant-cut diamond, crystal shards, diamond dust and glints.
   No libraries. A still picture takes its place when WebGL 2 is missing or the visitor asks for less motion. */
(() => {
'use strict';
const canvas = document.getElementById('gl');
if (!canvas) return;
const root = document.documentElement, TEST = window.__GEM_TEST, BARE = window.__GEM_BARE;
let dead = false;
const fail = () => { dead = true; root.classList.add('nogl'); canvas.remove(); };
if (!TEST && matchMedia('(prefers-reduced-motion: reduce)').matches) return fail();
const gl = canvas.getContext('webgl2', {alpha: true, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!TEST});
if (!gl) return fail();

const rad = d => d * Math.PI / 180;
const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
const out = v => 1 - Math.pow(1 - clamp(v), 3);
const back = v => { v = clamp(v) - 1; return 1 + v * v * (2.7 * v + 1.7); };
const mix = (a, b, t) => a + (b - a) * t;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
let seed = 11;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;

/* ---------- a round brilliant cut: girdle radius 1, axis y, 57 facets ---------- */
function brilliant() {
  const g = .025, table = .56, crown = rad(34.5), pav = rad(40.75), star = rad(22), up = rad(41.5), low = rad(42);
  const top = g + (1 - table) * Math.tan(crown), e = Math.cos(rad(11.25));
  const planes = [[0, 1, 0, top]];
  const add = (az, el, side, d) => planes.push([Math.sin(el) * Math.cos(az), side * Math.cos(el), Math.sin(el) * Math.sin(az), d]);
  for (let k = 0; k < 8; k++) {
    const a = rad(k * 45);
    add(a, crown, 1, Math.sin(crown) + Math.cos(crown) * g);
    add(a + rad(22.5), star, 1, Math.sin(star) * table * Math.cos(rad(22.5)) + Math.cos(star) * top);
    add(a, pav, -1, Math.sin(pav) + Math.cos(pav) * g);
  }
  for (let k = 0; k < 16; k++) {
    const a = rad(k * 22.5 + 11.25);
    add(a, up, 1, Math.sin(up) * e + Math.cos(up) * g);
    add(a, low, -1, Math.sin(low) * e + Math.cos(low) * g);
  }
  return planes;
}
/* the middle of every facet, for the glints */
function middles(planes) {
  const all = planes.slice();
  for (let k = 0; k < 16; k++) { const a = rad(k * 22.5 + 11.25); all.push([Math.cos(a), 0, Math.sin(a), Math.cos(rad(11.25))]); }
  const sum = planes.map(() => [0, 0, 0, 0]);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const n = cross(all[i], all[j]);
    for (let k = j + 1; k < all.length; k++) {
      const det = dot(all[k], n);
      if (Math.abs(det) < 1e-6) continue;
      const a = cross(all[j], all[k]), b = cross(all[k], all[i]);
      const v = [0, 1, 2].map(c => (all[i][3] * a[c] + all[j][3] * b[c] + all[k][3] * n[c]) / det);
      if (all.some(p => dot(p, v) > p[3] + 1e-5)) continue;
      for (const f of [i, j, k]) if (f < planes.length) { const s = sum[f]; s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; s[3]++; }
    }
  }
  return sum.map(s => [s[0] / (s[3] || 1), s[1] / (s[3] || 1), s[2] / (s[3] || 1)]);
}
const PLANES = brilliant(), MIDS = middles(PLANES);

/* ---------- shaders ---------- */
const ENV = `
uniform samplerCube uEnv;
uniform mat3 uEnvRot;
vec3 env(vec3 d){ vec3 e = texture(uEnv, uEnvRot * d).rgb; e = min(e * e, vec3(0.995)); return e / (1.0 - e); }
vec3 tone(vec3 c){ c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
float schlick(float c){ return 0.172 + 0.828 * pow(1.0 - c, 5.0); }
`;
/* ---------- a jeweller's photo studio, painted once into a cube map ---------- */
const STUDIO_FS = `
uniform int uFace; uniform float uSize; out vec4 o;
float panel(vec3 d, vec3 c, vec2 h, float soft){
  float k = dot(d, c); if (k <= 0.05) return 0.0;
  vec3 u = normalize(cross(abs(c.y) > 0.95 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0), c)), v = cross(c, u);
  vec2 q = 1.0 - smoothstep(h - soft, h + soft, abs(vec2(dot(d, u), dot(d, v)) / k));
  return q.x * q.y;
}
float lamp(vec3 d, vec3 c, float a){ return smoothstep(cos(a), cos(a * 0.55), dot(d, c)); }
vec3 studio(vec3 d){
  vec3 c = mix(vec3(0.010, 0.012, 0.022), vec3(0.11, 0.125, 0.17), smoothstep(-0.3, 1.0, d.y));
  c += vec3(1.00, 0.98, 0.95) * 1.5 * panel(d, normalize(vec3(0.05, 1.0, 0.15)), vec2(0.46, 0.34), 0.20);
  c *= 1.0 - 0.75 * panel(d, normalize(vec3(-0.16, 1.0, 0.02)), vec2(0.07, 0.60), 0.03) - 0.70 * panel(d, normalize(vec3(0.30, 1.0, 0.30)), vec2(0.60, 0.05), 0.02);
  c += vec3(1.00, 0.94, 0.86) * 4.2 * panel(d, normalize(vec3(-0.78, 0.42, 0.46)), vec2(0.20, 0.30), 0.035);
  c += vec3(0.80, 0.89, 1.00) * 2.8 * panel(d, normalize(vec3(0.86, 0.12, 0.42)), vec2(0.10, 0.48), 0.025);
  c += vec3(1.00, 1.00, 1.00) * 5.0 * panel(d, normalize(vec3(-0.52, 0.12, -0.84)), vec2(0.045, 0.62), 0.012);
  c += vec3(0.62, 0.78, 1.00) * 4.5 * panel(d, normalize(vec3(0.62, 0.32, -0.72)), vec2(0.035, 0.50), 0.010);
  c += vec3(1.00, 0.66, 0.28) * 1.6 * panel(d, normalize(vec3(0.35, -0.55, -0.75)), vec2(0.30, 0.06), 0.03);
  c += vec3(0.90, 0.93, 0.97) * 0.8 * panel(d, normalize(vec3(0.10, -0.75, 0.66)), vec2(0.50, 0.16), 0.10);
  for (int i = 0; i < 56; i++) {                       // small hard lamps: sparkle and fire come from these
    float f = float(i), y = 0.97 - f / 56.0 * 1.35, r = sqrt(1.0 - y * y), a = f * 2.39996 + 0.7;
    vec3 tint = mix(vec3(1.0, 0.84, 0.62), vec3(0.76, 0.87, 1.0), fract(f * 0.37));
    c += tint * (14.0 + 46.0 * fract(f * 0.618)) * lamp(d, vec3(cos(a) * r, y, sin(a) * r), 0.028 + 0.022 * fract(f * 0.771));
  }
  c += vec3(0.86, 0.90, 1.00) * 0.55 * smoothstep(0.35, 0.75, dot(d, normalize(vec3(0.0, 0.25, 1.0)))) * smoothstep(0.1, 0.6, sin(atan(d.y, d.x) * 6.0));   // a ring of soft boxes around the lens
  c *= 1.0 - 0.93 * panel(d, normalize(vec3(0.0, 0.08, 1.0)), vec2(0.26, 0.26), 0.06);    // the camera itself
  c *= 1.0 - 0.80 * panel(d, normalize(vec3(-1.0, -0.12, -0.12)), vec2(0.55, 0.11), 0.04); // black cards give contrast
  c *= 1.0 - 0.80 * panel(d, normalize(vec3(0.92, 0.55, -0.12)), vec2(0.11, 0.60), 0.04);
  c *= 1.0 - 0.65 * panel(d, normalize(vec3(0.05, -0.30, -0.95)), vec2(0.45, 0.10), 0.05);
  return c;
}
void main(){
  vec2 p = gl_FragCoord.xy / uSize * 2.0 - 1.0;
  vec3 d = uFace == 0 ? vec3(1.0, -p.y, -p.x) : uFace == 1 ? vec3(-1.0, -p.y, p.x) : uFace == 2 ? vec3(p.x, 1.0, p.y)
         : uFace == 3 ? vec3(p.x, -1.0, -p.y) : uFace == 4 ? vec3(p.x, -p.y, 1.0) : vec3(-p.x, -p.y, -1.0);
  vec3 c = studio(normalize(d));
  o = vec4(sqrt(c / (1.0 + c)), 1.0);
}`;
const TRI_VS = `
out vec2 vUv;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const BRIGHT_FS = `
uniform sampler2D uA; uniform vec2 uStep; uniform float uCut; in vec2 vUv; out vec4 o;
void main(){
  vec3 s = (texture(uA, vUv + uStep).rgb + texture(uA, vUv - uStep).rgb + texture(uA, vUv + vec2(uStep.x, -uStep.y)).rgb + texture(uA, vUv + vec2(-uStep.x, uStep.y)).rgb) * 0.25;
  o = vec4(s * smoothstep(uCut, uCut + 0.14, max(s.r, max(s.g, s.b))), 1.0);
}`;
const BLUR_FS = `
uniform sampler2D uA; uniform vec2 uStep; in vec2 vUv; out vec4 o;
void main(){
  vec3 s = texture(uA, vUv).rgb * 0.227;
  s += (texture(uA, vUv + uStep * 1.385).rgb + texture(uA, vUv - uStep * 1.385).rgb) * 0.316;
  s += (texture(uA, vUv + uStep * 3.231).rgb + texture(uA, vUv - uStep * 3.231).rgb) * 0.070;
  o = vec4(s, 1.0);
}`;
const GLOW_FS = `
uniform sampler2D uA, uB, uC; in vec2 vUv; out vec4 o;
void main(){                                   // bloom near and far, plus the sideways streak of a cinema lens
  vec3 g = texture(uA, vUv).rgb * 0.42 + texture(uB, vUv).rgb * 0.60 + texture(uC, vUv).rgb * vec3(0.42, 0.62, 1.0) * 1.15;
  o = vec4(g, min(1.0, max(g.r, max(g.g, g.b)) * 0.5));
}`;
// a faint mirror image of everything above the floor line: the stone floats over polished black glass
const MIRROR_FS = `
uniform sampler2D uA; uniform vec4 uM; uniform float uK; uniform vec2 uRes; in vec2 vUv; out vec4 o;
void main(){                                   // uM: floor height, centre, half width, fade depth (all in pixels)
  vec2 px = vUv * uRes;
  float below = uM.x - px.y; if (below <= 0.0) discard;
  float fade = exp(-below / uM.w) * smoothstep(0.0, uM.w * 0.7, below) * (1.0 - smoothstep(uM.z * 0.5, uM.z * 1.2, abs(px.x - uM.y))) * uK * 1.6;
  if (fade < 0.004) discard;
  vec2 q = vec2(px.x + sin(below * 0.09) * 1.4, uM.x + below), e = vec2(1.0 + below * 0.03);
  vec3 c = (texture(uA, q / uRes).rgb * 2.0 + texture(uA, (q + e) / uRes).rgb + texture(uA, (q - e) / uRes).rgb + texture(uA, (q + e * vec2(-2.0, 2.0)) / uRes).rgb) / 5.0;
  c *= fade;
  o = vec4(c, max(c.r, max(c.g, c.b)) * 0.3);
}`;
// beams of light standing behind the stone
const RAYS_VS = `
uniform mat4 uVP; uniform vec3 uCenter; uniform float uR;
out vec2 vQ;
void main(){
  vec2 q = vec2(float((gl_VertexID & 1) * 2 - 1), float((gl_VertexID >> 1) * 2 - 1));
  vQ = q; gl_Position = uVP * vec4(uCenter + vec3(q * uR, 0.0), 1.0);
}`;
const RAYS_FS = `
in vec2 vQ; out vec4 o; uniform float uTime, uK;
void main(){
  float r = length(vQ); if (r > 1.0) discard;
  float a = atan(vQ.y, vQ.x);
  float beam = pow(0.5 + 0.5 * sin(a * 11.0 + uTime * 0.23), 7.0) * 0.55 + pow(0.5 + 0.5 * sin(a * 19.0 - uTime * 0.15 + 1.7), 12.0) * 0.6
             + pow(0.5 + 0.5 * sin(a * 5.0 + uTime * 0.09 + 4.0), 3.0) * 0.3;
  beam *= 0.72 + 0.28 * sin(a * 3.0 - uTime * 0.11 + 2.0);
  float fall = smoothstep(1.0, 0.12, r) * smoothstep(0.04, 0.32, r), halo = exp(-r * r * 9.0);
  float k = (beam * fall * 0.15 + halo * 0.14) * uK;
  vec3 col = mix(vec3(0.40, 0.54, 1.0), vec3(0.86, 0.92, 1.0), halo);
  o = vec4(col * k, k * 0.35);
}`;
// the light the facets throw into the room: small patches of colour on the wall behind and the floor below
const SPOT_VS = `
in vec4 aP, aC;                               // aP: place and size (negative: on the floor); aC: direction, shift, rainbow, strength
uniform mat4 uVP; out vec2 vQ; out vec4 vC;
void main(){
  vec2 q = vec2(float((gl_VertexID & 1) * 2 - 1), float((gl_VertexID >> 1) * 2 - 1));
  float c = cos(aC.x), s = sin(aC.x), w = abs(aP.w);
  vec2 p = mat2(c, s, -s, c) * (q * vec2(1.0 + aC.z * 0.9, 0.5)) * w;
  vec3 at = aP.w < 0.0 ? aP.xyz + vec3(p.x * 1.6, 0.0, p.y * 3.0) : aP.xyz + vec3(p, 0.0);
  vQ = q; vC = aC; gl_Position = uVP * vec4(at, 1.0);
}`;
const SPOT_FS = `
in vec2 vQ; in vec4 vC; out vec4 o;
void main(){
  float d = mix(length(vQ), abs(vQ.x) + abs(vQ.y), 0.45); if (d > 1.0) discard;
  float a = vC.w * smoothstep(1.0, 0.15, d), x = vQ.x * 0.62 + 0.5 + vC.y;
  vec3 spectrum = clamp(vec3(1.5 - abs(x * 4.0 - 1.0), 1.5 - abs(x * 4.0 - 2.0), 1.5 - abs(x * 4.0 - 3.0)), 0.0, 1.0);
  o = vec4(mix(vec3(0.90, 0.95, 1.0), spectrum, vC.z) * a, a * 0.25);
}`;
const GEM_VS = `
uniform mat4 uVP; uniform vec3 uCenter; uniform float uRadius;
out vec3 vW;
void main(){
  vec2 q = vec2(float((gl_VertexID & 1) * 2 - 1), float((gl_VertexID >> 1) * 2 - 1));
  vW = uCenter + vec3(q * uRadius, 0.0);
  gl_Position = uVP * vec4(vW, 1.0);
}`;
const GEM_FS = `
#define N ${PLANES.length}
uniform vec4 uP[N];
uniform mat3 uRot;
uniform mat4 uVP;
uniform vec3 uCam, uCenter, uAbsorb;
uniform float uScale, uFire, uAlpha;
uniform int uBounce, uStep;
in vec3 vW;
out vec4 o;
${ENV}
void main(){
  mat3 inv = transpose(uRot);
  vec3 ro = inv * (uCam - uCenter) / uScale, d = inv * normalize(vW - uCam);
  float tn = -1e9, tf = 1e9; vec3 n = vec3(0.0);
  for (int i = 0; i < N; i++) {
    float dn = dot(uP[i].xyz, d), dist = uP[i].w - dot(uP[i].xyz, ro);
    if (dn < -1e-5) { float t = dist / dn; if (t > tn) { tn = t; n = uP[i].xyz; } }
    else if (dn > 1e-5) tf = min(tf, dist / dn);
    else if (dist < 0.0) discard;
  }
  float a = max(dot(d.xz, d.xz), 1e-6), b = dot(ro.xz, d.xz), h = b * b - a * (dot(ro.xz, ro.xz) - 1.0);
  if (h < 0.0) discard;
  h = sqrt(h);
  float t0 = (-b - h) / a;
  if (t0 > tn) { tn = t0; n = normalize(vec3(ro.x + t0 * d.x, 0.0, ro.z + t0 * d.z)); }
  tf = min(tf, (-b + h) / a);
  if (tn > tf || tf < 0.0) discard;

  vec3 p = ro + d * tn, hit = p;
  float F = schlick(clamp(dot(-d, n), 0.0, 1.0));
  vec3 col = F * env(uRot * reflect(d, n));
  vec3 dir = refract(d, n, 1.0 / 2.42), thr = vec3(1.0 - F);
  for (int k = 0; k < 8; k++) {
    if (k >= uBounce) break;
    float te = 1e9; vec3 m = vec3(0.0, 1.0, 0.0);
    for (int i = 0; i < N; i++) {
      float dn = dot(uP[i].xyz, dir);
      if (dn > 1e-5) { float t = (uP[i].w - dot(uP[i].xyz, p)) / dn; if (t < te) { te = t; m = uP[i].xyz; } }
    }
    float a2 = dot(dir.xz, dir.xz);
    if (a2 > 1e-6) {
      float b2 = dot(p.xz, dir.xz), tc = (-b2 + sqrt(max(b2 * b2 - a2 * (dot(p.xz, p.xz) - 1.0), 0.0))) / a2;
      if (tc < te) { te = tc; vec3 q = p + dir * tc; m = normalize(vec3(q.x, 0.0, q.z)); }
    }
    p += dir * te;
    thr *= exp(-uAbsorb * te);
    vec3 g = refract(dir, -m, 2.43);
    if (dot(g, g) > 0.0) {                       // light gets out here: split it into the spectrum
      vec3 sum = vec3(0.0);
      for (int j = 0; j < 5; j += uStep) {         // five colours on a big screen, three on a phone
        vec3 r = refract(dir, -m, 2.43 + (float(j) - 2.0) * 0.028 * uFire);
        vec3 w = uStep == 2 ? vec3(float(j == 0), float(j == 2), float(j == 4))
          : j == 0 ? vec3(0.58, 0.0, 0.0) : j == 1 ? vec3(0.34, 0.24, 0.0) : j == 2 ? vec3(0.08, 0.52, 0.08) : j == 3 ? vec3(0.0, 0.24, 0.34) : vec3(0.0, 0.0, 0.58);
        sum += w * env(uRot * (dot(r, r) > 0.0 ? r : g));
      }
      float Fo = schlick(clamp(dot(g, m), 0.0, 1.0));
      col += thr * (1.0 - Fo) * sum;
      thr *= Fo;
      if (max(thr.r, max(thr.g, thr.b)) < 0.02) break;   // nothing left worth tracing
    }
    dir = reflect(dir, m);
  }
  col += thr * env(uRot * dir) * 0.6;
  vec4 clip = uVP * vec4(uCenter + uRot * hit * uScale, 1.0);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
  o = vec4(tone(col * 1.05) * uAlpha, uAlpha);
}`;
const SHARD_VS = `
in vec3 aPos, aNor;
in vec4 iPos, iRot, iCol;
uniform mat4 uVP;
out vec3 vW, vN; out vec4 vC;
vec3 turn(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void main(){
  vec3 s = vec3(0.62, 1.3, 0.62) * iPos.w;
  vW = iPos.xyz + turn(iRot, aPos * s);
  vN = turn(iRot, normalize(aNor / s));
  vC = iCol;
  gl_Position = uVP * vec4(vW, 1.0);
}`;
const SHARD_FS = `
in vec3 vW, vN; in vec4 vC;
uniform vec3 uCam;
out vec4 o;
${ENV}
void main(){
  vec3 n = normalize(vN), v = normalize(uCam - vW);
  if (dot(n, v) < 0.0) n = -n;
  float c = clamp(dot(n, v), 0.0, 1.0), F = schlick(c);
  vec3 tint = mix(vec3(dot(vC.rgb, vec3(0.3, 0.5, 0.2))), vC.rgb, 0.5) + 0.1;
  vec3 col = env(reflect(-v, n)) * (F + 0.75) + vec3(env(refract(-v, n, 0.68)).r, env(refract(-v, n, 0.655)).g, env(refract(-v, n, 0.63)).b) * tint * 1.6 + tint * 0.08;
  float far = clamp((-vW.z - 0.8) / 5.0, 0.0, 1.0), a = vC.a * (1.0 - far * 0.5);
  o = vec4(mix(tone(col), vec3(0.05, 0.07, 0.2), far * 0.55) * a, a);
}`;
// soft shapes: out-of-focus crystals in front of everything and the pool of light under the stone
const SOFT_VS = `
in vec4 aP, aQ, aC;
uniform mat4 uVP;
out vec2 vQ; out vec4 vC; out vec2 vK;
void main(){
  vec2 q = vec2(float((gl_VertexID & 1) * 2 - 1), float((gl_VertexID >> 1) * 2 - 1));
  vec2 p = q * vec2(aP.w, aQ.x); float c = cos(aQ.y), s = sin(aQ.y);
  gl_Position = uVP * vec4(aP.xyz + vec3(c * p.x - s * p.y, s * p.x + c * p.y, 0.0), 1.0);
  vQ = q; vC = aC; vK = aQ.zw;
}`;
const SOFT_FS = `
in vec2 vQ; in vec4 vC; in vec2 vK; out vec4 o;
void main(){
  bool round = vK.y > 0.5;
  vec2 h = abs(vQ);
  float d = round ? length(vQ) : max(h.x * 0.866 + h.y * 0.5, h.y);
  if (d > 1.0) discard;
  float a = vC.a * smoothstep(1.0, 1.0 - vK.x, d);
  if (!round) a *= 0.55 + 0.4 * smoothstep(0.72, 0.9, d);
  o = vec4(vC.rgb * a, a);
}`;
const DUST_VS = `
in vec4 aD;
uniform mat4 uVP; uniform float uTime, uPx, uScroll;
out float vA;
void main(){
  vec3 p = aD.xyz;
  p.y = mod(p.y + uTime * (0.04 + 0.08 * fract(aD.w * 5.7)) + uScroll + 5.0, 10.0) - 5.0;
  p.x += cos(uTime * 0.13 + aD.w * 12.0) * 0.15;
  gl_Position = uVP * vec4(p, 1.0);
  gl_PointSize = (1.5 + 4.5 * fract(aD.w * 7.3)) * uPx * 9.0 / gl_Position.w;
  vA = 0.12 + 0.88 * pow(0.5 + 0.5 * sin(uTime * (0.8 + 2.0 * fract(aD.w * 3.1)) + aD.w * 40.0), 5.0);
}`;
const DUST_FS = `
in float vA; out vec4 o;
void main(){
  vec2 q = abs(gl_PointCoord - 0.5); float d = q.x + q.y;
  if (d > 0.5) discard;
  float a = vA * smoothstep(0.5, 0.15, d);
  o = vec4(vec3(0.75, 0.83, 1.0) * a, a);
}`;
const GLINT_VS = `
in vec4 aG;
uniform mat4 uVP; uniform vec2 uRes; uniform float uPx;
out vec2 vQ; out float vI;
void main(){
  vec2 q = vec2(float((gl_VertexID & 1) * 2 - 1), float((gl_VertexID >> 1) * 2 - 1));
  vec4 c = uVP * vec4(aG.xyz, 1.0);
  c.xy += q * (26.0 + 84.0 * aG.w) * uPx * 2.0 / uRes * c.w;
  gl_Position = c; vQ = q; vI = aG.w;
}`;
const GLINT_FS = `
in vec2 vQ; in float vI; out vec4 o;
void main(){
  float r2 = dot(vQ, vQ), r = sqrt(r2);
  float a = exp(-r2 * 130.0) + 0.22 * exp(-r * 8.0);
  for (int i = 0; i < 3; i++) {
    float t = 0.26 + float(i) * 1.0472;
    vec2 p = mat2(cos(t), -sin(t), sin(t), cos(t)) * vQ;
    a += 0.22 * exp(-abs(p.y) * 120.0) * exp(-abs(p.x) * 3.6);
  }
  float ring = exp(-pow((r - 0.4) * 15.0, 2.0)) * 0.09;
  vec3 c = vec3(1.0, 0.97, 0.93) * a + (0.5 + 0.5 * cos(6.2831 * (r * 2.4 + vec3(0.0, 0.33, 0.67)))) * ring;
  c *= clamp(vI, 0.0, 1.0) * (1.0 - smoothstep(0.75, 1.0, r));
  o = vec4(c, max(c.r, max(c.g, c.b)) * 0.6);
}`;

function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, '#version 300 es\nprecision highp float;\nprecision highp int;\n' + src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return {p, u};
}
let gem, shardP, dustP, glintP, softP, raysP, spotP, mirrorP, studioP, brightP, blurP, glowP;
try {
  gem = program(GEM_VS, GEM_FS); shardP = program(SHARD_VS, SHARD_FS);
  dustP = program(DUST_VS, DUST_FS); glintP = program(GLINT_VS, GLINT_FS); softP = program(SOFT_VS, SOFT_FS);
  raysP = program(RAYS_VS, RAYS_FS); spotP = program(SPOT_VS, SPOT_FS); mirrorP = program(TRI_VS, MIRROR_FS);
  studioP = program(TRI_VS, STUDIO_FS); brightP = program(TRI_VS, BRIGHT_FS); blurP = program(TRI_VS, BLUR_FS); glowP = program(TRI_VS, GLOW_FS);
} catch (e) { console.warn(e.message); return fail(); }
const triVao = gl.createVertexArray();
const cube = gl.createTexture(), CUBE = Math.min(innerWidth, innerHeight) < 700 ? 256 : 384;
gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube);
gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.RGBA8, CUBE, CUBE);
gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
{
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.useProgram(studioP.p); gl.uniform1f(studioP.u.uSize, CUBE); gl.bindVertexArray(triVao); gl.viewport(0, 0, CUBE, CUBE);
  for (let f = 0; f < 6; f++) {
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + f, cube, 0);
    gl.uniform1i(studioP.u.uFace, f); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb);
}
/* after each frame: what a camera lens would add (glow, a sideways streak) and the mirror floor */
let post = null;
function target(w, h) {
  const tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return {tex, fb, w, h};
}
function glow(mirror, streak) {
  const W = canvas.width, H = canvas.height;
  gl.activeTexture(gl.TEXTURE1);
  if (!post || post.W !== W || post.H !== H) {
    if (post) for (const k of ['src', 'a', 'b', 'c', 'd', 's', 't']) { gl.deleteTexture(post[k].tex); gl.deleteFramebuffer(post[k].fb); }
    const q = [Math.max(W >> 2, 1), Math.max(H >> 2, 1)], e = [Math.max(W >> 3, 1), Math.max(H >> 3, 1)];
    post = {W, H, src: target(W, H), a: target(...q), b: target(...q), c: target(...e), d: target(...e), s: target(...q), t: target(...q)};
  }
  gl.bindTexture(gl.TEXTURE_2D, post.src.tex); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, W, H);
  gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(triVao);
  const pass = (p, from, to, sx, sy, cutoff) => {
    gl.useProgram(p.p); gl.uniform1i(p.u.uA, 1); gl.uniform2f(p.u.uStep, sx, sy);
    if (cutoff) gl.uniform1f(p.u.uCut, cutoff);
    gl.bindTexture(gl.TEXTURE_2D, from.tex); gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, to.w, to.h); gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  pass(brightP, post.src, post.a, 1 / W, 1 / H, .86);
  pass(blurP, post.a, post.b, 1 / post.a.w, 0); pass(blurP, post.b, post.a, 0, 1 / post.a.h);
  pass(blurP, post.a, post.c, 2 / post.a.w, 0); pass(blurP, post.c, post.d, 0, 2 / post.c.h); pass(blurP, post.d, post.c, 2 / post.c.w, 0);
  if (streak) {
    pass(brightP, post.src, post.s, 1 / W, 1 / H, .93);
    pass(blurP, post.s, post.t, 1.5 / post.s.w, 0); pass(blurP, post.t, post.s, 5 / post.s.w, 0); pass(blurP, post.s, post.t, 14 / post.s.w, 0);
  } else { gl.bindFramebuffer(gl.FRAMEBUFFER, post.t.fb); gl.clear(gl.COLOR_BUFFER_BIT); }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  if (mirror) {
    gl.useProgram(mirrorP.p); gl.uniform1i(mirrorP.u.uA, 1); gl.uniform2f(mirrorP.u.uRes, W, H);
    gl.uniform4f(mirrorP.u.uM, mirror[0], mirror[1], mirror[2], mirror[3]); gl.uniform1f(mirrorP.u.uK, mirror[4]);
    gl.bindTexture(gl.TEXTURE_2D, post.src.tex);
    const [floor, mid, half, depth] = mirror;           // only the strip under the stone needs any work
    gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.floor(mid - half * 1.25), Math.floor(floor - depth * 4.5), Math.ceil(half * 2.5), Math.max(0, Math.ceil(depth * 4.5)));
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.SCISSOR_TEST);
  }
  gl.useProgram(glowP.p); gl.uniform1i(glowP.u.uA, 1); gl.uniform1i(glowP.u.uB, 2); gl.uniform1i(glowP.u.uC, 3);
  gl.bindTexture(gl.TEXTURE_2D, post.a.tex); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, post.c.tex);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, post.t.tex); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.activeTexture(gl.TEXTURE0); gl.enable(gl.DEPTH_TEST);
}
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); fail(); });

/* ---------- buffers ---------- */
function attrib(prog, name, size, stride, offset, divisor = 0) {
  const at = gl.getAttribLocation(prog.p, name);
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride, offset);
  gl.vertexAttribDivisor(at, divisor);
}
function buffer(data, usage = gl.STATIC_DRAW) {
  const b = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, data, usage);
  return b;
}
const gemVao = gl.createVertexArray();

const oct = [];
for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
  const a = [sx, 0, 0], b = [0, sy, 0], c = [0, 0, sz], n = norm([sx, sy, sz]);
  for (const v of sx * sy * sz > 0 ? [a, b, c] : [a, c, b]) oct.push(...v, ...n);
}
const small = Math.min(innerWidth, innerHeight) < 700;
const COUNT = BARE ? 0 : small ? 60 : 104;
const shardData = new Float32Array(Math.max(COUNT, 1) * 12);
const shardVao = gl.createVertexArray();
gl.bindVertexArray(shardVao);
buffer(new Float32Array(oct));
attrib(shardP, 'aPos', 3, 24, 0); attrib(shardP, 'aNor', 3, 24, 12);
const shardBuf = buffer(shardData, gl.DYNAMIC_DRAW);
attrib(shardP, 'iPos', 4, 48, 0, 1); attrib(shardP, 'iRot', 4, 48, 16, 1); attrib(shardP, 'iCol', 4, 48, 32, 1);

const DUST = BARE ? 0 : small ? 260 : 700;
const dust = new Float32Array(Math.max(DUST, 1) * 4);
for (let i = 0; i < DUST; i++) dust.set([(rnd() - .5) * 18, (rnd() - .5) * 10, rnd() * 9 - 6, rnd()], i * 4);
const dustVao = gl.createVertexArray();
gl.bindVertexArray(dustVao);
buffer(dust);
attrib(dustP, 'aD', 4, 16, 0);

const glintData = new Float32Array(64 * 4);
const glintVao = gl.createVertexArray();
gl.bindVertexArray(glintVao);
const glintBuf = buffer(glintData, gl.DYNAMIC_DRAW);
attrib(glintP, 'aG', 4, 16, 0, 1);

// one pool of light (the first instance) and the foreground crystals: [x, y as parts of the screen, depth, half width, colour, alpha]
const BOKEH = BARE ? [] : [[-.93, .5, 3.1, .3, 0, .17], [.96, .72, 2.4, .22, 1, .2], [-.74, -.86, 3.6, .36, 1, .13], [.9, -.6, 3.2, .26, 2, .17],
  [-1.02, -.12, 1.8, .17, 0, .24], [.5, 1.02, 3.4, .3, 0, .12], [-.3, -1.04, 2.2, .2, 2, .15], [1.03, .06, 1.4, .13, 1, .28],
  [-1, -.55, 5.2, .36, 0, .36, .42], [.98, .38, 4.7, .3, 1, .44, .38], [-.9, .78, 4.3, .22, 2, .3, .5], [1.05, -.95, 5, .34, 0, .3, .55]];
const softData = new Float32Array((BOKEH.length + 1) * 12);
const softVao = gl.createVertexArray();
gl.bindVertexArray(softVao);
const softBuf = buffer(softData, gl.DYNAMIC_DRAW);
attrib(softP, 'aP', 4, 48, 0, 1); attrib(softP, 'aQ', 4, 48, 16, 1); attrib(softP, 'aC', 4, 48, 32, 1);
gl.bindVertexArray(null);

const flat = new Float32Array(PLANES.flat());

const SPOTS = 100, spotData = new Float32Array(SPOTS * 8);
const spotVao = gl.createVertexArray();
gl.bindVertexArray(spotVao);
const spotBuf = buffer(spotData, gl.DYNAMIC_DRAW);
attrib(spotP, 'aP', 4, 32, 0, 1); attrib(spotP, 'aC', 4, 32, 16, 1);
gl.bindVertexArray(null);
/* lamps that throw those patches, and how much of each effect every part of the page gets */
const LAMPS = [[-.55, .55, .62], [.72, .34, .6], [.08, .96, .26], [-.86, -.08, .5], [.46, -.4, .8]];
const SHINE = {hero: [1, 1, 1], about: [.2, .25, 0], doghi: [.45, .5, 0], somi: [.45, .5, 0], guides: [.18, .2, 0], finale: [1, 1, .8],
  dogpage: [.4, .5, 0], somipage: [.4, .5, 0], guide: [.3, .3, 0], tool: [.3, .3, 0], lost: [.8, .8, .6], solo: [0, 0, 0], card: [1, .9, 0]};   // [rays, patches, mirror]

/* ---------- shards and the shapes they form ---------- */
const shards = Array.from({length: COUNT}, (_, i) => {
  const th = rnd() * Math.PI * 2;
  return {
    i, size: .012 + Math.pow(rnd(), 3) * .072, axis: norm([rnd() - .5, rnd() - .5, rnd() - .5]), spin: (rnd() - .5) * 2, ph: rnd() * 6.28,
    delay: rnd() * .35, far: norm([rnd() - .5, rnd() - .5, rnd() - .25]),
    halo: [Math.cos(th) * (1.4 + Math.pow(rnd(), 1.7) * 1.7), Math.sin(th) * (.95 + rnd() * .85), (rnd() - .55) * 3.2],
    drift: [rnd() * 2 - 1, rnd() * 2 - 1, rnd()], j: [rnd() - .5, rnd() - .5, rnd() - .5]
  };
});
const ICE = [.62, .74, 1], BLUE = [.12, .66, 1], AMBER = [1, .6, .08], WHITE = [.95, .97, 1];
/* every shape returns [x, y, z, size, colour, alpha] for one shard */
const SHAPES = {
  halo(s, c, t) {
    if (s.i % 10 < 4)                        // the far field
      return [s.drift[0] * c.hw * 1.5 + Math.sin(t * .11 + s.ph) * .12, s.drift[1] * c.hh * 1.5, -3 - s.drift[2] * 5.5, s.size * 1.1, ICE, .8];
    const a = t * .06 * (s.i % 2 ? 1 : -1), x = s.halo[0], z = s.halo[2], narrow = Math.min(1, c.hw / (c.S * 2.1));
    return [c.x + (x * Math.cos(a) - z * Math.sin(a) * .35) * c.S * narrow, c.y + s.halo[1] * c.S * .8 + Math.sin(t * .5 + s.ph) * .07,
            z * Math.cos(a) * .7, s.size * 1.05, s.i % 9 ? ICE : AMBER, .95];
  },
  drift(s, c, t) {
    const y = ((s.drift[1] + 1 + t * .025 * (.4 + s.drift[2])) % 2) - 1;
    return [s.drift[0] * c.hw * 1.1, y * c.hh * 1.15, -4.5 + s.drift[2] * 5, s.size * .8, ICE, home && !small ? .8 : .5];   // quieter behind reading text
  },
  orbit(s, c, t) {
    const a = s.i / COUNT * Math.PI * 2 + t * .22, R = c.ahw * (1.02 + s.j[0] * .22), z = Math.sin(a);
    return [c.ax + Math.cos(a) * R + s.j[1] * .12, c.ay + z * R * -.3 + Math.cos(a) * R * .16 + s.j[2] * .28, z * R * .55, s.size * .72, s.i % 4 ? BLUE : WHITE, .95];
  },
  eq(s, c, t) {                               // a spectrum analyser of diamonds along the foot of the screen
    const cols = small ? 18 : 38, rows = Math.ceil(COUNT / cols), col = s.i % cols, row = Math.floor(s.i / cols);
    const beat = Math.pow(.5 + .5 * Math.sin(t * 4.2), 3);
    const level = clamp(.42 + .26 * Math.sin(t * 2.3 + col * .55) + .2 * Math.sin(t * 3.7 - col * 1.31) + .14 * beat, .12, 1);
    const cell = 2 * c.hw / cols, step = c.hh * (small ? .34 : .5) / rows, on = smooth(level * rows - row + .5);
    return [-c.hw + (col + .5) * cell, -c.hh + .14 + row * step, -.5 + Math.sin(col * .4 + t) * .12,
            Math.min(cell * .42, step * .36) * on, row > rows * .55 ? WHITE : AMBER, (.25 + .65 * on) * (small ? .7 : 1)];
  },
  crown(s, c, t) {
    const ring = s.i % 3, a = s.i / COUNT * Math.PI * 6 + t * (.3 - ring * .07), R = c.S * (1.5 + ring * .42);
    return [c.x + Math.cos(a) * R, c.y - c.S * .05 + Math.sin(a) * R * .24 + s.j[1] * .1, Math.sin(a) * R * .55, s.size * .7, ring === 1 ? AMBER : ICE, .95];
  },
  none(s, c) { return [c.x, c.y, -3, 0, ICE, 0]; }
};

/* ---------- where the diamond is in each part of the page ----------
   at: the element it sits on (none: the screen), wide/tall: [offset x, offset y, diameter] for landscape and portrait.
   Offsets are in half sizes of the element; */
const SCENES = {
  hero:   {wide: [0, .01, .6], tall: [0, -.1, .9], tilt: .36, ab: [0, 0, 0], shape: 'halo', bokeh: 1, pool: 1},
  about:  {at: '.about .portrait', wide: [.82, -.82, .2], tall: [.78, -.92, .3], tilt: .55, ab: [0, 0, 0], shape: 'drift', bokeh: 0.45, pool: 0.5},
  doghi:  {at: '.doghi .art', wide: [.82, -.66, .2], tall: [.74, -.72, .28], tilt: .45, ab: [1.5, .42, .03], shape: 'orbit', bokeh: 0.4, pool: 0.4},
  somi:   {at: '.somi .art', wide: [.86, -1.3, .18], tall: [.76, -1.18, .25], tilt: .4, ab: [.02, .42, 1.7], shape: 'eq', bokeh: 0.4, pool: 0.4},
  guides: {at: '.guides .title', wide: [.86, -.1, .22], tall: [.74, -.3, .28], tilt: .5, ab: [0, 0, 0], shape: 'drift', bokeh: 0.45, pool: 0.4},
  finale: {at: '.gemspot', wide: [0, .16, .42], tall: [0, 0, .64], tilt: .36, ab: [0, 0, 0], shape: 'crown', bokeh: 0.85, pool: 1},
  dogpage: {at: '.phead .art', wide: [.9, -.45, .2], tall: [.76, -.55, .26], tilt: .45, ab: [0, 0, 0], shape: 'orbit', bokeh: 0.55, pool: 0.45},
  somipage: {at: '.phead .art', wide: [.86, -.85, .18], tall: [.8, -.74, .18], tilt: .4, ab: [.02, .42, 1.7], shape: 'crown', bokeh: 0.55, pool: 0.45},
  guide:  {at: '.ahead', tallAt: '.ahead .gemspot', wide: [1.55, 0, .36], tall: [0, 0, .34], tilt: .42, ab: [0, 0, 0], shape: 'drift', bokeh: 0.45, pool: 0.5},
  tool:   {at: '.ahead', tallAt: '.ahead .gemspot', wide: [1.6, -.06, .34], tall: [0, 0, .2], tilt: .42, ab: [0, 0, 0], shape: 'drift', bokeh: 0.45, pool: 0.5},
  lost:   {at: '.gemspot', wide: [0, 0, .42], tall: [0, 0, .6], tilt: .36, ab: [0, 0, 0], shape: 'crown', bokeh: 0.8, pool: 1},
  solo:   {wide: [0, 0, .86], tall: [0, 0, .86], tilt: .36, ab: [0, 0, 0], shape: 'none', bokeh: 0, pool: 0}
};
const scenes = [...document.querySelectorAll('[data-scene]')].map(el => {
  const def = SCENES[el.dataset.scene] || SCENES.hero;
  const one = q => q ? document.querySelector(q) : null;
  return {el, def, at: one(def.at), tallAt: one(def.tallAt), shine: SHINE[el.dataset.scene] || SHINE.hero};
});
if (!scenes.length) return fail();
const home = document.body.classList.contains('home');
// the glass copy of the name shows only over the stone: tell it where the stone is
const glass = document.querySelector('.glassy');
let glassAt = [0, 0, 0];

/* ---------- camera, size and input ---------- */
const DIST = 9, HALF_H = DIST * Math.tan(rad(17.5));
let clock = 0, prevT = null, quality = 1, fx = 2, bounces = small ? 4 : 5, px = 0, py = 0, tx = 0, ty = 0, fire = 0, lastY = scrollY, born = null;
addEventListener('pointermove', e => { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; }, {passive: true});
addEventListener('deviceorientation', e => { if (e.gamma != null) { tx = clamp(e.gamma / 30, -1, 1); ty = clamp((e.beta - 45) / 40, -1, 1); } }, {passive: true});

function fit() {
  const box = canvas.getBoundingClientRect(), W = box.width || innerWidth, H = box.height || innerHeight, d = devicePixelRatio || 1;
  const s = (W < 700 ? Math.min(d, 2) * .86 : Math.min(Math.max(d, 1.35), 2)) * quality;
  const w = Math.round(W * s), h = Math.round(H * s);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return [W, H, s, box];
}
function place(sc, W, H, hw, hh, box) {
  const tall = innerWidth < innerHeight, k = tall ? sc.def.tall : sc.def.wide;   // the screen's shape, not the canvas's
  const at = tall && sc.tallAt || sc.at;
  let r;
  if (at) r = at.getBoundingClientRect();
  else { const b = sc.el.getBoundingClientRect(); r = {left: box.left, top: b.top, width: W, height: Math.min(b.height, H)}; }
  const ex = r.left - box.left + r.width / 2, ey = r.top - box.top + r.height / 2;
  const toX = x => (x / W * 2 - 1) * hw, toY = y => -(y / H * 2 - 1) * hh;
  const unit = Math.min(2 * HALF_H, 2 * HALF_H * W / (home ? H : innerHeight));
  return {
    x: toX(ex + k[0] * r.width / 2), y: toY(ey + k[1] * r.height / 2), S: k[2] * unit / 2,
    ax: toX(ex), ay: toY(ey), ahw: r.width / W * hw, ahh: r.height / H * hh, hw, hh
  };
}
function blend(y, H) {
  const max = Math.max(document.documentElement.scrollHeight - H, 0);
  const peaks = scenes.map(s => { const r = s.el.getBoundingClientRect(); return clamp(r.top + y + Math.min(r.height, H * 1.4) / 2 - H / 2, 0, max); });
  let i = 0;
  while (i < scenes.length - 2 && y >= peaks[i + 1]) i++;
  if (scenes.length < 2) return [0, 0, 0];
  const span = peaks[i + 1] - peaks[i];
  const f = span > 1 ? clamp((y - peaks[i]) / span) : y >= peaks[i + 1] ? 1 : 0;
  return [i, i + 1, smooth((f - .14) / .72)];
}
function rotation(tilt, spin, roll) {
  const ct = Math.cos(tilt), st = Math.sin(tilt), cs = Math.cos(spin), ss = Math.sin(spin), cr = Math.cos(roll), sr = Math.sin(roll);
  const mul = (a, b) => [0, 1, 2].map(r => [0, 1, 2].map(c => a[r][0] * b[0][c] + a[r][1] * b[1][c] + a[r][2] * b[2][c]));
  const m = mul([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]], mul([[1, 0, 0], [0, ct, -st], [0, st, ct]], [[cs, 0, ss], [0, 1, 0], [-ss, 0, cs]]));
  return [m, new Float32Array([m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]])];
}

function draw(t) {
  const [W, H, s, box] = fit();
  // one world unit is the same number of pixels whether the canvas is the screen or just a header
  const hh = HALF_H * H / (home ? H : innerHeight), hw = hh * W / H, y = scrollY;
  px += (tx - px) * (TEST ? 1 : .05); py += (ty - py) * (TEST ? 1 : .05);
  fire += (Math.min(Math.abs(y - lastY) / 60, 1.6) - fire) * .08; lastY = y;
  if (born === null) born = t;
  clock = TEST ? t : clock + (prevT === null ? 0 : Math.min(t - prevT, .1)) * (1 + fire * 3); prevT = t;
  const intro = TEST ? 1 : clamp((t - born) / 2.6);
  const travel = home ? y / innerHeight * 2 * HALF_H : 0;   // how far the page has moved, in world units at the stone

  const [ia, ib, k] = blend(y, H);
  const A = scenes[ia], B = scenes[ib], a = place(A, W, H, hw, hh, box), b = place(B, W, H, hw, hh, box);
  const swoop = Math.sin(k * Math.PI);
  const c = {x: mix(a.x, b.x, k), y: mix(a.y, b.y, k) + Math.sin(t * .7) * .045, S: mix(a.S, b.S, k) * (1 - swoop * .16)};
  c.S *= mix(.15, 1, back((intro - .34) / .5));
  const alpha = smooth((intro - .34) / .16);
  const flash = TEST ? 0 : Math.exp(-Math.pow((intro - .4) * 11, 2));
  const tilt = mix(A.def.tilt, B.def.tilt, k) + py * .22;
  const spin = t * .33 + (ia + k) * 1.9 + px * .7 + (1 - out(intro)) * 7;
  const [rot, rotGl] = rotation(tilt, spin, Math.sin(t * .27) * .07 + swoop * .2);
  const absorb = A.def.ab.map((v, i) => mix(v, B.def.ab[i], k) * .62);
  // the stone hangs below its girdle: lift it so that c is the middle of what you see
  const lift = .28 * c.S, gc = [c.x + rot[0][1] * lift, c.y + rot[1][1] * lift, rot[2][1] * lift];

  const eye = [px * .55, -py * .38, DIST];
  const n = .1, f = 40;
  const vp = new Float32Array([
    DIST / hw, 0, 0, 0,
    0, DIST / hh, 0, 0,
    -eye[0] / hw, -eye[1] / hh, -(f + n) / (f - n), -1,
    0, 0, 0, 0]);
  // projection * translate(-eye): the plane z = 0 stays put while nearer and farther things slide past it
  vp[12] = vp[0] * -eye[0] + vp[8] * -eye[2];
  vp[13] = vp[5] * -eye[1] + vp[9] * -eye[2];
  vp[14] = vp[10] * -eye[2] - 2 * f * n / (f - n);
  vp[15] = vp[11] * -eye[2];

  const la = t * .21 + px * 1.1;
  const L = [norm([Math.sin(la) * .55 + .35, .72 - py * .4, .62]), norm([-.75, .25 + Math.sin(t * .31) * .2, .55]),
             norm([Math.cos(la * 1.3) * .85, -.15, .35 + Math.sin(la * 1.3) * .5]), norm([-.45 + Math.sin(t * .4) * .3, -.6, .45])];
  const lights = new Float32Array(L.flat());

  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.BLEND);
  const ya = Math.sin(t * .17) * .35 + px * .9, xa = py * .35, cy = Math.cos(ya), sy = Math.sin(ya), cx = Math.cos(xa), sx = Math.sin(xa);
  const envRot = new Float32Array([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
  const env = (p) => { gl.useProgram(p.p); gl.uniformMatrix3fv(p.u.uEnvRot, false, envRot); gl.uniform1i(p.u.uEnv, 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube); };
  const [rayK, spotK, mirrorK] = [0, 1, 2].map(i => mix(A.shine[i], B.shine[i], k) * alpha);

  if (glass && ia === 0 && k < .5) {
    const r = glass.getBoundingClientRect(), y0 = mix(a.y, b.y, k);   // without the gentle bob, so the layer rarely repaints
    const at = [(c.x / hw + 1) / 2 * W + box.left - r.left, (1 - y0 / hh) / 2 * H + box.top - r.top, c.S / hw * W / 2];
    if (at.some((v, i) => Math.abs(v - glassAt[i]) > 3)) {
      glassAt = at;
      ['--gx', '--gy', '--gr'].forEach((n, i) => glass.style.setProperty(n, at[i].toFixed(0) + 'px'));
    }
  }

  // light pooling under the stone, then (at the end) the crystals too close to be in focus
  const strength = mix(A.def.bokeh || 0, B.def.bokeh || 0, k) * smooth((intro - .5) / .5), pool = mix(A.def.pool || 0, B.def.pool || 0, k) * alpha;
  softData.set([c.x, c.y - c.S * 1.22, -.6, c.S * 1.75, c.S * .34, 0, 1, 1, .46, .56, 1, .24 * pool]);
  BOKEH.forEach(([u, v, z, size, tint, al, blur = .7], i) => {
    const reach = (DIST - z) / DIST, col = [ICE, BLUE, [1, .72, .3]][tint], wide = size * (z > 4 ? clamp(hw / hh, .45, 1) : 1), span = hh * reach + wide * 1.6;
    // close to the lens the crystals stream past faster than the page, farther ones slower
    const run = v * hh * reach + travel * .62 + Math.cos(t * .11 + i * 1.7) * .11, yy = ((run + span) % (2 * span) + 2 * span) % (2 * span) - span;
    softData.set([u * hw * reach + Math.sin(t * .13 + i * 2.1) * .09, yy, z, wide,
                  wide * 1.5, Math.sin(t * .09 + i) * .5 + i, blur, 0, col[0], col[1], col[2], al * (z > 4 ? Math.min(strength * 1.6, .7) : strength)], (i + 1) * 12);
  });
  const soft = (first, n) => {
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(softP.p);
    gl.uniformMatrix4fv(softP.u.uVP, false, vp);
    gl.bindVertexArray(softVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, softBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, softData.subarray(first * 12, (first + n) * 12));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  };

  if (DUST) {
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(dustP.p);
    gl.uniformMatrix4fv(dustP.u.uVP, false, vp); gl.uniform1f(dustP.u.uTime, t); gl.uniform1f(dustP.u.uPx, s); gl.uniform1f(dustP.u.uScroll, travel * .4);
    gl.bindVertexArray(dustVao);
    gl.drawArrays(gl.POINTS, 0, DUST);
  }
  if (pool > .01) soft(0, 1);

  // beams behind the stone
  if (rayK > .01 && fx > 1) {
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(raysP.p);
    gl.uniformMatrix4fv(raysP.u.uVP, false, vp); gl.uniform3f(raysP.u.uCenter, gc[0], gc[1], -.6);
    gl.uniform1f(raysP.u.uR, c.S * 3.7); gl.uniform1f(raysP.u.uTime, t); gl.uniform1f(raysP.u.uK, rayK * (1 - swoop * .5));
    gl.bindVertexArray(gemVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // patches of light thrown by the facets: mirror each lamp in each facet and see where that ray lands
  const turn = v => [0, 1, 2].map(r => rot[r][0] * v[0] + rot[r][1] * v[1] + rot[r][2] * v[2]);
  const faceN = PLANES.map(turn), faceAt = MIDS.map(m => { const w = turn(m); return [gc[0] + w[0] * c.S, gc[1] + w[1] * c.S, gc[2] + w[2] * c.S]; });
  if (spotK > .01 && fx > 0 && c.S > .2) {
    let n = 0;
    const floor = c.y - c.S * 1.2, wall = -2.6, sway = t * .07 + px * .7, cs = Math.cos(sway), sn = Math.sin(sway);
    for (let i = 0; i < PLANES.length && n < SPOTS; i++) for (let j = 0; j < LAMPS.length && n < SPOTS; j++) {
      const l0 = LAMPS[(i + j) % LAMPS.length], L = norm([l0[0] * cs + l0[2] * sn, l0[1], l0[2] * cs - l0[0] * sn]);
      const N = faceN[i], d = dot(N, L);
      if (d < .2) continue;
      const r = [2 * d * N[0] - L[0], 2 * d * N[1] - L[1], 2 * d * N[2] - L[2]], p = faceAt[i];
      const tw = r[2] < -.1 ? (wall - p[2]) / r[2] : 1e9, tf = r[1] < -.25 ? (floor - p[1]) / r[1] : 1e9;
      const onFloor = tf < tw, hit = Math.min(tw, tf);
      if (hit <= 0 || hit > 16) continue;
      const q = [p[0] + r[0] * hit, p[1] + r[1] * hit, p[2] + r[2] * hit], reach = (DIST - q[2]) / DIST;
      if (Math.abs(q[0]) > hw * reach * 1.1 || Math.abs(q[1]) > hh * reach * 1.1) continue;
      const size = c.S * (.035 + .02 * Math.min(hit, 7)), a = Math.min(1, (d - .2) * 1.8) * Math.exp(-hit * .1) * .62 * spotK;
      const white = (i + j) % 3 === 0;                                    // one in three stays white, the rest split into colours
      spotData.set([q[0], q[1], q[2], onFloor ? -size : size, Math.atan2(q[1] - c.y, q[0] - c.x), ((i * 7 + j) % 5 - 2) * .07, white ? 0 : .92, a * (white ? .8 : 1)], n * 8);
      n++;
    }
    if (n) {
      gl.disable(gl.DEPTH_TEST);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(spotP.p);
      gl.uniformMatrix4fv(spotP.u.uVP, false, vp);
      gl.bindVertexArray(spotVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, spotBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, spotData.subarray(0, n * 8));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    }
  }

  gl.enable(gl.DEPTH_TEST);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  if (alpha > 0 && c.S > .01) {
    env(gem);
    gl.uniform4fv(gem.u.uP, flat);
    gl.uniformMatrix4fv(gem.u.uVP, false, vp);
    gl.uniformMatrix3fv(gem.u.uRot, false, rotGl);
    gl.uniform3fv(gem.u.uCam, eye);
    gl.uniform3f(gem.u.uCenter, gc[0], gc[1], gc[2]);
    gl.uniform3fv(gem.u.uAbsorb, absorb);
    gl.uniform1f(gem.u.uScale, c.S);
    gl.uniform1f(gem.u.uRadius, c.S * 1.34);
    gl.uniform1f(gem.u.uFire, 1 + fire + swoop * 1.6 + flash * 4);
    gl.uniform1f(gem.u.uAlpha, alpha);
    gl.uniform1i(gem.u.uBounce, bounces); gl.uniform1i(gem.u.uStep, small ? 2 : 1);
    gl.bindVertexArray(gemVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  if (COUNT) {
    const items = shards.map(sh => {
      let p = SHAPES[A.def.shape](sh, a, t);
      const q = SHAPES[B.def.shape](sh, b, t), m = smooth((k - sh.delay) / .65);
      let col = p[4];
      if (m > 0) {
        col = [0, 1, 2].map(i => mix(p[4][i], q[4][i], m));
        p = [mix(p[0], q[0], m), mix(p[1], q[1], m), mix(p[2], q[2], m) + Math.sin(m * Math.PI) * (.6 + sh.j[0]) * 2.2, mix(p[3], q[3], m), col, mix(p[5], q[5], m)];
      }
      let [x, yy, z, size, , al] = p;
      if (intro < 1) {
        const gather = smooth(intro / .4), burst = out((intro - .4) * 2.4 - sh.delay);
        const fx = sh.far[0] * 9, fy = sh.far[1] * 7, fz = sh.far[2] * 4;
        if (intro < .4) { x = mix(fx, c.x, gather); yy = mix(fy, c.y, gather); z = mix(fz, 0, gather); size = sh.size; al = gather; }
        else { x = mix(c.x, x, burst); yy = mix(c.y, yy, burst); z = mix(0, z, burst); al *= clamp(burst * 3); }
      }
      return [x, yy, z, size, col, al, sh];
    }).sort((u, v) => u[2] - v[2]);
    let o = 0;
    for (const [x, yy, z, size, col, al, sh] of items) {
      const half = (clock * sh.spin + sh.ph) / 2, sn = Math.sin(half);
      shardData[o] = x; shardData[o + 1] = yy; shardData[o + 2] = z; shardData[o + 3] = size;
      shardData[o + 4] = sh.axis[0] * sn; shardData[o + 5] = sh.axis[1] * sn; shardData[o + 6] = sh.axis[2] * sn; shardData[o + 7] = Math.cos(half);
      shardData[o + 8] = col[0]; shardData[o + 9] = col[1]; shardData[o + 10] = col[2]; shardData[o + 11] = al;
      o += 12;
    }
    env(shardP);
    gl.uniformMatrix4fv(shardP.u.uVP, false, vp); gl.uniform3fv(shardP.u.uCam, eye);
    gl.bindVertexArray(shardVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, shardBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, shardData);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 24, COUNT);
  }

  // glints: facets that happen to mirror one of the lights into the camera
  let count = 0;
  if (alpha > .5) {
    const found = [], facing = [];
    for (let i = 0; i < PLANES.length; i++) {
      const nrm = faceN[i], p = faceAt[i];
      const pos = [p[0] + nrm[0] * .02, p[1] + nrm[1] * .02, p[2] + nrm[2] * .02];
      const v = norm([eye[0] - p[0], eye[1] - p[1], eye[2] - p[2]]), nv = dot(nrm, v);
      if (nv <= 0) continue;
      if (nv > .45) facing.push(pos);
      const r = [0, 1, 2].map(j => 2 * nv * nrm[j] - v[j]);
      let best = 0;
      for (const l of L) best = Math.max(best, Math.pow(Math.max(dot(r, l), 0), 40));
      const twinkle = Math.pow(Math.max(0, Math.sin(t * 2.1 + i * 2.399)), 30) * .85;
      const power = Math.max(best, twinkle);
      if (power > .24) found.push([pos[0], pos[1], pos[2], power * alpha]);
    }
    found.sort((u, v) => v[3] - u[3]);
    for (const g of found.slice(0, 11)) glintData.set(g, count++ * 4);
    const beat = t / 3.8, turnNo = Math.floor(beat), phase = beat - turnNo;
    if (phase < .3 && facing.length) {
      const pos = facing[(turnNo * 13 + 5) % facing.length];
      glintData.set([pos[0], pos[1], pos[2], Math.pow(Math.sin(phase / .3 * Math.PI), 2) * 1.7 * alpha], count++ * 4);
    }
  }
  if (count) {
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(glintP.p);
    gl.uniformMatrix4fv(glintP.u.uVP, false, vp); gl.uniform2f(glintP.u.uRes, canvas.width, canvas.height);
    gl.uniform1f(glintP.u.uPx, s * Math.min(1.2, c.S * .8));
    gl.bindVertexArray(glintVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, glintBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, glintData);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
  }
  if (strength > .02 && BOKEH.length) soft(1, BOKEH.length);
  const unit = canvas.height / (2 * hh), floorPx = (c.y - c.S * 1.14 + hh) * unit;
  if (fx > 0) glow(mirrorK > .02 && fx > 1 ? [floorPx, (c.x / hw + 1) / 2 * canvas.width, c.S * 1.2 * unit, c.S * .6 * unit, .42 * mirrorK] : null, fx > 1);
  gl.bindVertexArray(null);
}

/* ---------- loop, with quality that follows the device ---------- */
window.__gem = {render: t => draw(t)};
if (TEST) return;
let frames = 0, spent = 0, last = 0, total = 0, step = 0;
const STEPS = [() => fx = 1, () => quality = .85, () => { quality = .7; bounces = Math.max(3, bounces - 1); }, () => fx = 0, () => { quality = .56; bounces = 3; }];
const tick = now => {
  if (dead) return;
  requestAnimationFrame(tick);
  // on reading pages the stage lives in the header only
  if (document.hidden || (!home && scenes[scenes.length - 1].el.getBoundingClientRect().bottom < 0)) { last = 0; return; }
  // one long hitch counts for little; a device that is slow throughout gets the still picture within seconds
  if (last && ++total > 8) { spent += Math.min(now - last, 200); frames++; }
  last = now;
  if (frames === 30) {
    const avg = spent / frames; frames = spent = 0;
    if (avg > 100) { if (step) return fail(); STEPS[step++](); STEPS[step++](); return draw(now / 1000); }
    if (avg > 26 && step < STEPS.length) STEPS[step++]();
  }
  draw(now / 1000);
};
requestAnimationFrame(tick);
})();
