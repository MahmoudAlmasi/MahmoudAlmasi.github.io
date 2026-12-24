/*! © 2026 Mahmoud Almasi. All rights reserved. The Kotlin code this tool writes is free to use. */
/* What Android's DynamicsProcessing does with an equalizer curve, and the Kotlin code for it. No page access in here. */
const EqCore = (() => {
'use strict';
const CENTERS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const LABELS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
const SMOOTH = 31, TOP = 20000, LOW = 20;
const f32 = Math.fround;
// upper edge of each band: halfway to the next slider by ear, 20 kHz at the end
const EDGES = CENTERS.map((c, i) => i < CENTERS.length - 1 ? Math.sqrt(c * CENTERS[i + 1]) : TOP);
const lin = db => Math.pow(10, db / 20), dB = v => 20 * Math.log10(v);

/* the straight line between the sliders, one octave apart */
function sliderAt(gains, hz) {
  const x = Math.min(Math.max(Math.log2(hz / 32), 0), 9), i = Math.min(Math.floor(x), 8);
  return gains[i] + (gains[i + 1] - gains[i]) * (x - i);
}
/* [upper edge, gain] of every band handed to the effect */
function bands(gains, smooth) {
  if (!smooth) return EDGES.map((e, i) => [e, gains[i]]);
  return Array.from({length: SMOOTH}, (_, i) => {
    const edge = k => LOW * Math.pow(TOP / LOW, k / SMOOTH);
    return [edge(i + 1), sliderAt(gains, Math.sqrt(edge(i) * edge(i + 1)))];
  });
}
const preamp = gains => { const m = Math.max(...gains, 0); return m > 0 ? -(m + .8) : 0; };

/* samples per frame, as EffectDynamicsProcessing.cpp works it out: the next power of two */
function block(ms, rate) { const n = Math.trunc(f32(ms * rate / 1000)); return n < 8 ? 8 : 2 ** Math.ceil(Math.log2(n)); }

/* gain of every frequency step, as DPFrequency.cpp fills it: a step no band reaches keeps 1 */
function steps(list, n, rate, input = 0) {
  const half = n / 2, g = new Float64Array(half + 1).fill(1);
  let next = 0;
  for (const [edge, gain] of list) {
    const stop = Math.min(Math.floor(.5 + edge * n / rate), half);
    for (let k = next; k <= stop; k++) g[k] = lin(gain + input);
    next = stop + 1;
  }
  return g;
}
/* how much of a tone d steps away from a frequency step lands on it, with the effect's window */
function share(d) {
  const a = 1 - 4 * d * d;
  const w = Math.abs(a) < 1e-9 ? Math.PI / 4 : Math.cos(Math.PI * d) / a;
  return 8 / (Math.PI * Math.PI) * w * w;
}
/* level change of a steady tone at hz, in dB */
function heard(g, n, rate, hz) {
  const x = hz * n / rate, half = n / 2, from = Math.floor(x) - 8;
  let sum = 0, all = 0;
  for (let k = from; k <= from + 17; k++) {
    let j = Math.abs(k); if (j > half) j = n - j;
    const s = share(k - x);
    sum += s * g[j]; all += s;
  }
  return dB(sum / all);
}
/* for each slider: what a rise of 6 dB on it alone does at its own frequency */
function reach(ms, rate, smooth) {
  const n = block(ms, rate);
  return CENTERS.map((c, i) => heard(steps(bands(CENTERS.map((_, j) => j === i ? 6 : 0), smooth), n, rate), n, rate, c));
}

/* sliders whose band holds no frequency step at all */
function dead(n, rate) {
  const none = [];
  let next = 0;
  EDGES.forEach((edge, i) => { const stop = Math.min(Math.floor(.5 + edge * n / rate), n / 2); if (stop < next) none.push(i); next = stop + 1; });
  return none;
}

/* ---------- the picture: 1000 x 400, one octave per slider, 8 dB up and down ---------- */
const RANGE = 8, END = 19500, X = f => (Math.log2(f / 32) + .5) * 100, Y = g => 200 - g / RANGE * 200;
function path(g, n, rate) {
  const pts = [], from = 32 / Math.SQRT2, to = END;
  for (let i = 0; i <= 480; i++) { const f = from * Math.pow(to / from, i / 480); pts.push([X(f), Y(heard(g, n, rate, f))]); }
  // points on a straight line say nothing: leave them out
  const keep = pts.filter((p, i) => i === 0 || i === pts.length - 1 || Math.abs(pts[i - 1][1] + pts[i + 1][1] - 2 * p[1]) > .02 || Math.abs(p[1] - pts[i - 1][1]) > .02 && i % 4 === 0);
  return 'M' + keep.map(p => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join('L');
}
const fill = d => d + `L${X(END).toFixed(1)} 200L0 200Z`;
const dots = gains => 'M' + gains.map((g, i) => (50 + i * 100) + ' ' + Y(g).toFixed(1)).join('L');

const kt = v => (Math.round(v * 100) / 100) + 'f';
function kotlin(s) {
  const g = s.gains.map(kt), smooth = s.smooth;
  return `import android.media.audiofx.DynamicsProcessing
import android.os.Build
import androidx.annotation.RequiresApi
${smooth ? 'import kotlin.math.log2\nimport kotlin.math.pow\n' : ''}import kotlin.math.sqrt

// Made with ${s.url}
@RequiresApi(Build.VERSION_CODES.P)
class TenBandEqualizer(audioSessionId: Int) {
    private val effect = DynamicsProcessing(
        0, audioSessionId,
        DynamicsProcessing.Config.Builder(
            DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION,
            2,            // channels
            true, BANDS,  // equalizer
            false, 0,     // no compressor
            false, 0,     // no second equalizer
            true,         // limiter
        ).setPreferredFrameDuration(${kt(s.ms)}).build(),
    )

    init {
        effect.setLimiterAllChannelsTo(
            DynamicsProcessing.Limiter(true, true, 0, 1f, 60f, 10f, -0.3f, 0f)
        )
        setGains(GAINS_DB)
        effect.enabled = true
    }

    /** One gain in dB per slider, from 32 Hz to 16 kHz. */
    fun setGains(gainsDb: FloatArray) {
        val eq = DynamicsProcessing.Eq(true, true, BANDS)
        repeat(BANDS) { band ->
            eq.setBand(band, DynamicsProcessing.EqBand(true, ${smooth ? 'edge(band + 1), gainOf(band, gainsDb)' : 'topOf(band), gainsDb[band]'}))
        }
        effect.setPreEqAllChannelsTo(eq)

        // Room for the largest boost, so that loud tracks do not clip.
        val boost = gainsDb.max().coerceAtLeast(0f)
        effect.setInputGainAllChannelsTo(if (boost > 0f) -(boost + 0.8f) else 0f)
    }

    fun release() = effect.release()

    private companion object {
        const val BANDS = ${smooth ? SMOOTH : 10}
        val GAINS_DB = floatArrayOf(
            ${g.slice(0, 5).join(', ')},
            ${g.slice(5).join(', ')},
        )
${smooth ? `
        /** The edges between the bands, evenly spaced by ear from 20 Hz to 20 kHz. */
        fun edge(index: Int): Float = 20f * 1000f.pow(index / BANDS.toFloat())

        /** Gain in the middle of a band, on the line between the two nearest sliders. */
        fun gainOf(band: Int, gainsDb: FloatArray): Float {
            val hz = sqrt(edge(band) * edge(band + 1))
            val x = log2(hz / 32f).coerceIn(0f, 9f)
            val i = x.toInt().coerceAtMost(8)
            return gainsDb[i] + (gainsDb[i + 1] - gainsDb[i]) * (x - i)
        }
` : `        val CENTERS = floatArrayOf(32f, 64f, 125f, 250f, 500f, 1000f, 2000f, 4000f, 8000f, 16000f)

        /** A band is set by its upper edge: halfway to the next center, by ear. */
        fun topOf(band: Int): Float =
            if (band < CENTERS.lastIndex) sqrt(CENTERS[band] * CENTERS[band + 1]) else 20_000f
`}    }
}
`;
}
/* colours for the code, with the classes the guides use */
function paint(text) {
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text.replace(/(\/\*[\s\S]*?\*\/|\/\/.*)|("(?:[^"\\]|\\.)*")|\b(import|class|private|companion|object|init|fun|val|const|if|else|true|false|return)\b|\b(\d[\d_]*(?:\.\d+)?f?)\b|([\s\S])/g,
    (m, c, s, k, n) => c ? `<span class="c1">${esc(c)}</span>` : s ? `<span class="s">${esc(s)}</span>` : k ? `<span class="k">${k}</span>` : n ? `<span class="mf">${n}</span>` : esc(m));
}
return {CENTERS, LABELS, EDGES, bands, preamp, block, steps, heard, reach, dead, path, fill, dots, kotlin, paint, lin, dB, share};
})();

(() => {
'use strict';
const box = document.querySelector('.bench');
if (!box) return;
const C = EqCore, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const words = JSON.parse($('#bench-words').textContent), lang = document.documentElement.lang;
const num = (v, d = 1) => (Object.is(v, -0) ? 0 : v).toLocaleString(lang, {minimumFractionDigits: d, maximumFractionDigits: d});
const signed = v => { const r = Math.round(v * 10) / 10; return (r > 0 ? '+' : r < 0 ? '−' : '') + num(Math.abs(r)); };
const say = (t, o) => t.replace(/\{(\w)\}/g, (_, k) => o[k]);
const hz = f => f < 1000 ? say(words.hz, {n: f}) : say(words.khz, {n: f / 1000});
const PRESETS = JSON.parse(box.dataset.presets);
const state = {gains: [...PRESETS[1]], ms: 40, rate: 48000, smooth: false};

/* ---------- drawing: the same picture the page arrives with ---------- */
const sliders = $$('.fader input'), outs = $$('.fader output'), status = $('.bench .status'), fix = $('.bench .fix');
const curve = $('.bench .out'), area = $('.bench .fill'), base = $('.bench .def'), line = $('.bench .set');
const facts = $$('.bench .facts dd'), code = $('.kotlin code'), key = $('.bench .keys li:last-child');
let source = '';

function response(ms) {
  const n = C.block(ms, state.rate);
  return {n, steps: C.steps(C.bands(state.gains, state.smooth), n, state.rate)};
}
function draw() {
  const now = response(state.ms);
  const d = C.path(now.steps, now.n, state.rate);
  curve.setAttribute('d', d);
  area.setAttribute('d', C.fill(d));
  line.setAttribute('d', C.dots(state.gains));
  const same = state.ms === 10;
  if (!same) { const def = response(10); base.setAttribute('d', C.path(def.steps, def.n, state.rate)); }
  base.style.display = key.style.display = same ? 'none' : '';

  // what each slider asked for and what arrives there
  const heard = C.CENTERS.map(f => C.heard(now.steps, now.n, state.rate, f));
  const dead = state.smooth ? [] : C.dead(now.n, state.rate);
  const off = heard.map((v, i) => Math.abs(v - state.gains[i])), worst = off.indexOf(Math.max(...off));
  const text = [];
  if (dead.length) text.push(say(words.dead, {f: hz(C.CENTERS[dead[0]])}));
  if (off[worst] >= .95) text.push(say(words.miss, {f: hz(C.CENTERS[worst]), a: signed(heard[worst]), b: signed(state.gains[worst])}));
  if (!text.length) text.push(say(words.fit, {d: num(Math.max(Math.ceil(off[worst] * 10) / 10, .1))}));
  if (status.textContent !== text.join(' ')) status.textContent = text.join(' ');
  fix.hidden = state.ms >= 40 || !dead.length && off[worst] < .95;
  sliders.forEach((s, i) => {
    s.value = state.gains[i];
    s.setAttribute('aria-valuetext', signed(state.gains[i]) + ' dB');
    outs[i].textContent = signed(state.gains[i]);
    s.closest('.fader').classList.toggle('dead', dead.includes(i));
  });
  facts[0].textContent = num(Math.abs(C.preamp(state.gains))) + ' dB';
  facts[1].textContent = Math.round(1000 * now.n / state.rate) + ' ms';
  facts[2].textContent = Math.round(state.rate / now.n) + ' Hz';

  source = C.kotlin({...state, url: box.dataset.url});
  code.innerHTML = C.paint(source);
  for (const [name, v] of [['ms', state.ms], ['rate', state.rate], ['smooth', +state.smooth]]) {
    const r = $(`.bench input[name=${name}][value="${v}"]`);
    if (r) r.checked = true;
  }
  $$('.presets button').forEach((b, i) => b.setAttribute('aria-pressed', PRESETS[i].every((g, j) => g === state.gains[j])));
  tune();
}
let queued = false;
const later = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };

sliders.forEach((s, i) => {
  s.addEventListener('input', () => { state.gains[i] = +s.value; later(); });
  s.addEventListener('dblclick', () => { state.gains[i] = 0; later(); });
});
$$('.bench input[type=radio]').forEach(r => r.addEventListener('change', () => {
  state[r.name] = r.name === 'smooth' ? r.value === '1' : +r.value; later();
}));
$$('.presets button').forEach((b, i) => b.addEventListener('click', () => { state.gains = [...PRESETS[i]]; later(); }));
fix.addEventListener('click', () => { state.ms = 40; later(); });
$$('[data-try]').forEach(b => b.addEventListener('click', () => {
  Object.assign(state, {gains: [0, 6, 0, 0, 0, 0, 0, 0, 0, 0], ms: 10, rate: 44100, smooth: false});
  later();
  box.scrollIntoView({behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start'});
}));

/* ---------- copying ---------- */
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {
    const t = document.createElement('textarea');
    t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
    const ok = document.execCommand('copy'); t.remove(); return ok;
  }
}
const link = () => location.origin + location.pathname + '#g=' + state.gains.join(',') + '&ms=' + state.ms + '&hz=' + state.rate + (state.smooth ? '&smooth' : '');
$$('[data-copy]').forEach(b => b.addEventListener('click', async () => {
  const was = b.dataset.label || (b.dataset.label = b.textContent);
  if (!await copy(b.dataset.copy === 'code' ? source : link())) return;
  if (b.dataset.copy === 'link') history.replaceState(null, '', link());
  b.textContent = words.copied;
  clearTimeout(b.timer); b.timer = setTimeout(() => b.textContent = was, 1800);
}));
function fromLink() {
  const q = new URLSearchParams(location.hash.slice(1)), g = (q.get('g') || '').split(',').map(Number);
  if (g.length !== 10 || !q.get('g') || g.some(v => !Number.isFinite(v))) return false;
  state.gains = g.map(v => Math.round(Math.min(Math.max(v, -8), 8) * 10) / 10);
  if ([10, 20, 40, 80].includes(+q.get('ms'))) state.ms = +q.get('ms');
  if ([44100, 48000].includes(+q.get('hz'))) state.rate = +q.get('hz');
  state.smooth = q.has('smooth');
  return true;
}
addEventListener('hashchange', () => { if (fromLink()) draw(); });

/* ---------- listening: the curve as a filter, with the headroom the code leaves ---------- */
const play = $('.bench .play'), file = $('.bench .file input'), on = $('.bench .on input'), note = $('.bench .note');
let ctx, input, dry, wet, out, filter, noise, song, playing = null, timer = 0;
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = 2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
    for (let i = 0; i < n; i += len) for (let k = 0, cr = 1, ci = 0; k < len / 2; k++) {
      const p = i + k, q = p + len / 2, xr = re[q] * cr - im[q] * ci, xi = re[q] * ci + im[q] * cr;
      re[q] = re[p] - xr; im[q] = im[p] - xi; re[p] += xr; im[p] += xi;
      [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
    }
  }
}
function impulse() {
  const N = 8192, sr = ctx.sampleRate, re = new Float64Array(N), im = new Float64Array(N), now = response(state.ms);
  for (let k = 0; k <= N / 2; k++) {
    const f = Math.min(Math.max(k * sr / N, 1), state.rate / 2 - 1);
    re[k] = C.lin(C.heard(now.steps, now.n, state.rate, f)) * (k % 2 ? -1 : 1);
    if (k && k < N / 2) re[N - k] = re[k];
  }
  fft(re, im);
  const b = ctx.createBuffer(1, N, sr), h = b.getChannelData(0);
  for (let i = 0; i < N; i++) h[i] = re[i] / N * (.5 - .5 * Math.cos(2 * Math.PI * i / N));
  return b;
}
function tune() {
  if (!playing || timer) return;
  timer = setTimeout(() => {
    timer = 0;
    if (!playing) return;
    const old = filter, t = ctx.currentTime;
    const c = ctx.createConvolver(), g = ctx.createGain();
    c.normalize = false; c.buffer = impulse();
    g.gain.setValueAtTime(old ? 0 : 1, t); g.gain.linearRampToValueAtTime(1, t + .06);
    input.connect(c).connect(g).connect(wet);
    if (old) { old.g.gain.setValueAtTime(1, t); old.g.gain.linearRampToValueAtTime(0, t + .06); setTimeout(() => { input.disconnect(old.c); old.g.disconnect(); }, 400); }
    filter = {c, g};
    level();
  }, 70);
}
function level() {
  const t = ctx.currentTime, room = C.lin(C.preamp(state.gains));   // both ways equally loud, so that only the curve differs
  wet.gain.setTargetAtTime(on.checked ? room : 0, t, .02);
  dry.gain.setTargetAtTime(on.checked ? 0 : room, t, .02);
}
function start() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    input = ctx.createGain(); dry = ctx.createGain(); wet = ctx.createGain(); out = ctx.createGain();
    dry.gain.value = wet.gain.value = 0;
    input.connect(dry).connect(out); wet.connect(out); out.connect(ctx.destination);
  }
  ctx.resume();
  out.gain.cancelScheduledValues(ctx.currentTime);
  out.gain.setValueAtTime(0, ctx.currentTime);
  out.gain.linearRampToValueAtTime(playing === 'song' ? .9 : .5, ctx.currentTime + .4);
}
function pink() {                                   // Paul Kellet's filter; the ends are blended so that the loop has no seam
  const n = ctx.sampleRate * 8, m = ctx.sampleRate / 4, b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch), x = new Float32Array(n + m), s = [0, 0, 0, 0, 0, 0, 0];
    for (let i = 0; i < n + m; i++) {
      const w = Math.random() * 2 - 1;
      s[0] = .99886 * s[0] + w * .0555179; s[1] = .99332 * s[1] + w * .0750759; s[2] = .969 * s[2] + w * .153852;
      s[3] = .8665 * s[3] + w * .3104856; s[4] = .55 * s[4] + w * .5329522; s[5] = -.7616 * s[5] - w * .016898;
      x[i] = (s[0] + s[1] + s[2] + s[3] + s[4] + s[5] + s[6] + w * .5362) * .05; s[6] = w * .115926;
    }
    for (let i = 0; i < n; i++) d[i] = i < m ? x[i] * Math.sqrt(i / m) + x[n + i] * Math.sqrt(1 - i / m) : x[i];
  }
  return b;
}
function halt() {
  if (!playing) return;
  playing = null;
  if (noise) { noise.stop(); noise.disconnect(); noise = null; }
  if (song) song.el.pause();
  play.textContent = words.noise;
}
play.addEventListener('click', () => {
  if (playing) return halt();
  playing = 'noise'; start();
  noise = ctx.createBufferSource(); noise.buffer = pink(); noise.loop = true; noise.connect(input); noise.start();
  play.textContent = words.stop; tune(); level();
});
file.addEventListener('change', () => {
  const f = file.files[0];
  if (!f) return;
  halt(); playing = 'song'; start();
  if (!song) { const el = new Audio(); el.loop = true; song = {el, node: ctx.createMediaElementSource(el)}; song.node.connect(input); }
  if (song.url) URL.revokeObjectURL(song.url);
  song.url = song.el.src = URL.createObjectURL(f);
  song.el.play().then(() => { note.textContent = f.name; }, () => { if (song.el.error) { halt(); note.textContent = words.nofile; } });
  play.textContent = words.stop; tune(); level(); file.value = '';
});
on.addEventListener('change', () => { if (ctx) level(); });
addEventListener('pagehide', halt);

box.classList.add('live');
fromLink();
draw();
})();
