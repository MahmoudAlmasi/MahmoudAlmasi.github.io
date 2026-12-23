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
uniform float uTime;
uniform vec3 uL[4];
float box(vec3 d, vec3 l, float s){ return smoothstep(1.0 - s, 1.0 - s * 0.55, dot(d, l)); }
vec3 env(vec3 d){
  float y = d.y, az = atan(d.x, d.z);
  vec3 c = mix(vec3(0.012, 0.016, 0.075), vec3(0.10, 0.15, 0.48), smoothstep(-0.7, 0.9, y));
  c += vec3(0.80, 0.88, 1.0) * 1.15 * smoothstep(0.55, 0.95, sin(az * 7.0 + uTime * 0.22 + y * 2.0)) * smoothstep(-0.2, 0.2, y) * smoothstep(0.98, 0.45, y);
  c += vec3(0.45, 0.60, 1.0) * 0.8 * smoothstep(0.65, 1.0, sin(az * 3.0 - uTime * 0.17) * sin(y * 7.0 + 1.0));
  c += vec3(1.00, 0.97, 0.93) * 3.8 * box(d, uL[0], 0.11);
  c += vec3(0.85, 0.90, 1.00) * 2.4 * box(d, uL[1], 0.20);
  c += vec3(1.00, 0.60, 0.10) * 3.0 * box(d, uL[2], 0.17);
  c += vec3(0.18, 0.72, 1.00) * 2.4 * box(d, uL[3], 0.21);
  return c;
}
vec3 tone(vec3 c){ c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
float schlick(float c){ return 0.172 + 0.828 * pow(1.0 - c, 5.0); }
`;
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
uniform int uBounce;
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
  for (int k = 0; k < 6; k++) {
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
    if (dot(g, g) > 0.0) {                       // light gets out here: split it into colours
      vec3 r = refract(dir, -m, 2.43 - 0.075 * uFire), bl = refract(dir, -m, 2.43 + 0.095 * uFire);
      if (dot(bl, bl) == 0.0) bl = g;
      float Fo = schlick(clamp(dot(g, m), 0.0, 1.0));
      col += thr * (1.0 - Fo) * vec3(env(uRot * r).r, env(uRot * g).g, env(uRot * bl).b);
      thr *= Fo;
    }
    dir = reflect(dir, m);
  }
  col += thr * env(uRot * dir) * 0.75;
  vec4 clip = uVP * vec4(uCenter + uRot * hit * uScale, 1.0);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;
  o = vec4(tone(col * 0.92) * uAlpha, uAlpha);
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
  vec3 col = env(reflect(-v, n)) * (F + 0.3) + env(refract(-v, n, 0.66)) * vC.rgb * 1.4 + vC.rgb * (0.12 + 0.7 * pow(1.0 - c, 2.0));
  float far = clamp((-vW.z - 0.8) / 5.0, 0.0, 1.0), a = vC.a * (1.0 - far * 0.5);
  o = vec4(mix(tone(col), vec3(0.09, 0.13, 0.33), far * 0.62) * a, a);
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
  float d = round ? length(vQ) : abs(vQ.x) + abs(vQ.y);
  if (d > 1.0) discard;
  float a = vC.a * smoothstep(1.0, 1.0 - vK.x, d);
  if (!round) a *= 0.8 + 0.5 * smoothstep(0.35, 0.0, abs(d - 0.78)) + 0.25 * smoothstep(-0.6, 0.6, vQ.y - vQ.x);
  o = vec4(vC.rgb * a, a);
}`;
const DUST_VS = `
in vec4 aD;
uniform mat4 uVP; uniform float uTime, uPx;
out float vA;
void main(){
  vec3 p = aD.xyz;
  p.y = mod(p.y + uTime * (0.04 + 0.08 * fract(aD.w * 5.7)) + 5.0, 10.0) - 5.0;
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
  c.xy += q * (16.0 + 52.0 * aG.w) * uPx * 2.0 / uRes * c.w;
  gl_Position = c; vQ = q; vI = aG.w;
}`;
const GLINT_FS = `
in vec2 vQ; in float vI; out vec4 o;
void main(){
  float a = max(0.0, 1.0 - length(vQ * vec2(14.0, 1.0))) + max(0.0, 1.0 - length(vQ * vec2(1.0, 14.0))) + max(0.0, 1.0 - length(vQ) * 3.5) * 0.8;
  a = clamp(a * vI, 0.0, 1.0);
  o = vec4(vec3(1.0, 0.95, 0.88) * a, a);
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
let gem, shardP, dustP, glintP, softP;
try {
  gem = program(GEM_VS, GEM_FS); shardP = program(SHARD_VS, SHARD_FS);
  dustP = program(DUST_VS, DUST_FS); glintP = program(GLINT_VS, GLINT_FS); softP = program(SOFT_VS, SOFT_FS);
} catch (e) { console.warn(e.message); return fail(); }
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
const COUNT = BARE ? 0 : small ? 108 : 190;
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
  [-1.02, -.12, 1.8, .17, 0, .24], [.5, 1.02, 3.4, .3, 0, .12], [-.3, -1.04, 2.2, .2, 2, .15], [1.03, .06, 1.4, .13, 1, .28]];
const softData = new Float32Array((BOKEH.length + 1) * 12);
const softVao = gl.createVertexArray();
gl.bindVertexArray(softVao);
const softBuf = buffer(softData, gl.DYNAMIC_DRAW);
attrib(softP, 'aP', 4, 48, 0, 1); attrib(softP, 'aQ', 4, 48, 16, 1); attrib(softP, 'aC', 4, 48, 32, 1);
gl.bindVertexArray(null);

const flat = new Float32Array(PLANES.flat());

/* ---------- shards and the shapes they form ---------- */
const shards = Array.from({length: COUNT}, (_, i) => {
  const th = rnd() * Math.PI * 2;
  return {
    i, size: .016 + Math.pow(rnd(), 3) * .09, axis: norm([rnd() - .5, rnd() - .5, rnd() - .5]), spin: (rnd() - .5) * 2, ph: rnd() * 6.28,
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
  lost:   {at: '.gemspot', wide: [0, 0, .42], tall: [0, 0, .6], tilt: .36, ab: [0, 0, 0], shape: 'crown', bokeh: 0.8, pool: 1},
  solo:   {wide: [0, 0, .86], tall: [0, 0, .86], tilt: .36, ab: [0, 0, 0], shape: 'none', bokeh: 0, pool: 0}
};
const scenes = [...document.querySelectorAll('[data-scene]')].map(el => {
  const def = SCENES[el.dataset.scene] || SCENES.hero;
  const one = q => q ? document.querySelector(q) : null;
  return {el, def, at: one(def.at), tallAt: one(def.tallAt)};
});
if (!scenes.length) return fail();
const home = document.body.classList.contains('home');
// the glass copy of the name shows only over the stone: tell it where the stone is
const glass = document.querySelector('.glassy');
let glassAt = [0, 0, 0];

/* ---------- camera, size and input ---------- */
const DIST = 9, HALF_H = DIST * Math.tan(rad(17.5));
let clock = 0, prevT = null, quality = 1, bounces = small ? 4 : 5, px = 0, py = 0, tx = 0, ty = 0, fire = 0, lastY = scrollY, born = null;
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
  const env = (p) => { gl.useProgram(p.p); gl.uniform1f(p.u.uTime, t); gl.uniform3fv(p.u.uL, lights); };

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
  BOKEH.forEach(([u, v, z, size, tint, al], i) => {
    const reach = (DIST - z) / DIST, col = [ICE, BLUE, [1, .72, .3]][tint];
    softData.set([u * hw * reach + Math.sin(t * .13 + i * 2.1) * .09, v * hh * reach + Math.cos(t * .11 + i * 1.7) * .11, z, size,
                  size * 1.5, Math.sin(t * .09 + i) * .5 + i, .7, 0, col[0], col[1], col[2], al * strength], (i + 1) * 12);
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
    gl.uniformMatrix4fv(dustP.u.uVP, false, vp); gl.uniform1f(dustP.u.uTime, t); gl.uniform1f(dustP.u.uPx, s);
    gl.bindVertexArray(dustVao);
    gl.drawArrays(gl.POINTS, 0, DUST);
  }
  if (pool > .01) soft(0, 1);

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
    gl.uniform1i(gem.u.uBounce, bounces);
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
    const turn = v => [0, 1, 2].map(r => rot[r][0] * v[0] + rot[r][1] * v[1] + rot[r][2] * v[2]);
    const found = [];
    for (let i = 0; i < PLANES.length; i++) {
      const nrm = turn(PLANES[i]), m = turn(MIDS[i]);
      const pos = [gc[0] + m[0] * c.S, gc[1] + m[1] * c.S, gc[2] + m[2] * c.S];
      const v = norm([eye[0] - pos[0], eye[1] - pos[1], eye[2] - pos[2]]), nv = dot(nrm, v);
      if (nv <= 0) continue;
      const r = [0, 1, 2].map(j => 2 * nv * nrm[j] - v[j]);
      let best = 0;
      for (const l of L) best = Math.max(best, Math.pow(Math.max(dot(r, l), 0), 45));
      const twinkle = Math.pow(Math.max(0, Math.sin(t * 1.7 + i * 2.399)), 40) * .8;
      const power = Math.max(best, twinkle);
      if (power > .16) found.push([pos[0] + nrm[0] * .02, pos[1] + nrm[1] * .02, pos[2] + nrm[2] * .02, power * alpha]);
    }
    found.sort((u, v) => v[3] - u[3]);
    for (const g of found.slice(0, 14)) glintData.set(g, count++ * 4);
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
  gl.bindVertexArray(null);
}

/* ---------- loop, with quality that follows the device ---------- */
window.__gem = {render: t => draw(t)};
if (TEST) return;
let frames = 0, spent = 0, last = 0, total = 0;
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
    if (avg > 100) return fail();
    if (avg > 26 && quality > .56) { quality -= .15; bounces = Math.max(3, bounces - 1); }
  }
  draw(now / 1000);
};
requestAnimationFrame(tick);
})();
