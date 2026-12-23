/* Movement of the page itself: words that rise, text that decodes, parallax, cursor, tilt and the equalizer. */
(() => {
'use strict';
window.__motion = true;
const root = document.documentElement;
if (matchMedia('(prefers-reduced-motion: reduce)').matches && !window.__GEM_TEST) { root.classList.remove('motion'); return; }
root.classList.add('motion');
const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v;
const $$ = s => [...document.querySelectorAll(s)];
const arabic = /[\u0600-\u06FF]/;

/* split into letters or words; Persian is only ever split into words, so letters stay joined */
for (const el of $$('[data-split]')) {
  const text = el.textContent, letters = el.dataset.split === 'chars' && !arabic.test(text);
  el.textContent = '';
  let i = 0;
  for (const part of letters ? [...text] : text.split(/(\s+)/)) {
    if (/^\s*$/.test(part)) { el.append(part); continue; }
    const span = document.createElement('span');
    span.className = 'sp';
    span.style.setProperty('--i', i++);
    span.textContent = part;
    el.append(span);
  }
}

/* headings decode out of small diamonds */
function decode(el) {
  const text = el.textContent;
  if (arabic.test(text)) return;
  const glyphs = '◇◆', total = 34;
  let f = 0;
  el.setAttribute('aria-label', text);
  const step = () => {
    f++;
    el.textContent = [...text].map((c, i) => c === ' ' || f / total > (i + 1) / (text.length + 1) ? c : glyphs[(i + (f >> 2)) % 2]).join('');
    if (f < total) requestAnimationFrame(step); else el.textContent = text;
  };
  step();
}
const seen = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) {
    e.target.classList.add('in');
    if ('decode' in e.target.dataset && scrollY > 0 && !e.target.children.length) decode(e.target);
    seen.unobserve(e.target);
  }
}, {threshold: .12, rootMargin: '0px 0px -6% 0px'});
$$('[data-reveal],[data-split],[data-decode]').forEach(el => seen.observe(el));

/* scroll driven things */
const scrubbed = $$('[data-scrub]'), sections = $$('[data-scene]'), dots = $$('.dots a'), top = document.querySelector('.top');
let lastY = scrollY, speed = 0, queued = false;
function onScroll() {
  queued = false;
  const h = innerHeight, y = scrollY;
  for (const s of sections) {
    const r = s.getBoundingClientRect();
    if (r.bottom > -h * .3 && r.top < h * 1.3) s.style.setProperty('--p', clamp((h - r.top) / (h + r.height)).toFixed(4));
  }
  for (const el of scrubbed) {
    const r = el.getBoundingClientRect(), words = el.querySelectorAll('.sp');
    const lit = clamp((h * .86 - r.top) / (r.height + h * .22)) * words.length;
    words.forEach((w, i) => w.classList.toggle('on', i < lit));
  }
  if (top) top.classList.toggle('scrolled', y > 24);
  if (dots.length) {
    let cur = 0;
    dots.forEach((d, i) => { const t = document.getElementById(d.hash.slice(1)); if (t && t.getBoundingClientRect().top < h * .55) cur = i; });
    if (y + h >= document.documentElement.scrollHeight - 4) cur = dots.length - 1;
    dots.forEach((d, i) => i === cur ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current'));
  }
}
addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } }, {passive: true});
addEventListener('resize', onScroll);
onScroll();

/* pointer: parallax, cursor, sparks, magnetic buttons, tilting cards */
let mx = 0, my = 0;
const fine = matchMedia('(pointer: fine)').matches;
let cursor = null, cx = -100, cy = -100, x = -100, y = -100, sx = 0, sy = 0;
if (fine) {
  cursor = document.createElement('div');
  cursor.className = 'cursor';
  cursor.setAttribute('aria-hidden', 'true');
  document.body.append(cursor);
  addEventListener('pointermove', e => {
    x = e.clientX; y = e.clientY;
    mx = x / innerWidth * 2 - 1; my = y / innerHeight * 2 - 1;
    cursor.classList.add('on');
    cursor.classList.toggle('big', !!e.target.closest('a,button'));
    if (Math.hypot(x - sx, y - sy) > 54) {
      sx = x; sy = y;
      const s = document.createElement('i');
      s.className = 'spark';
      s.setAttribute('aria-hidden', 'true');
      s.style.left = x + (Math.random() - .5) * 26 + 'px';
      s.style.top = y + (Math.random() - .5) * 26 + 'px';
      s.addEventListener('animationend', () => s.remove());
      document.body.append(s);
    }
  }, {passive: true});
  for (const b of $$('.btn')) {
    b.addEventListener('pointermove', e => { const r = b.getBoundingClientRect(); b.style.translate = `${(e.clientX - r.left - r.width / 2) * .22}px ${(e.clientY - r.top - r.height / 2) * .35}px`; });
    b.addEventListener('pointerleave', () => b.style.translate = '');
  }
  for (const card of $$('[data-tilt]')) {
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect(), u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
      card.style.transform = `perspective(900px) rotateX(${(.5 - v) * 7}deg) rotateY(${(u - .5) * 9}deg)`;
      card.style.setProperty('--mx', u * 100 + '%'); card.style.setProperty('--my', v * 100 + '%');
    });
    card.addEventListener('pointerleave', () => card.style.transform = '');
  }
  const bars = $$('.gem path'), gemSvg = document.querySelector('.gem svg');
  if (gemSvg) addEventListener('pointermove', e => {
    const r = gemSvg.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) return;
    const gx = (e.clientX - r.left) / r.width * 600;
    for (const b of bars) { const k = Math.max(0, 1 - Math.abs(b.dataset.x - gx) / 90); b.style.scale = `1 ${1 + k * .14}`; }
  }, {passive: true});
}

/* the equalizer plays */
const eqs = $$('svg.eq[data-live]').map(svg => ({
  svg, curve: svg.querySelector('.curve'), area: svg.querySelector('.area'), dots: [...svg.querySelectorAll('circle')],
  base: svg.dataset.live.split(',').map(Number), seen: false
}));
const eqSeen = new IntersectionObserver(es => es.forEach(e => { const q = eqs.find(o => o.svg === e.target); if (q) q.seen = e.isIntersecting; }));
eqs.forEach(q => eqSeen.observe(q.svg));
function playEq(q, t) {
  const beat = Math.pow(.5 + .5 * Math.sin(t * 4.2), 3);
  const pts = q.base.map((g, i) => [28 + i * 51.5, 134 - (g * .75 + 1.7 * Math.sin(t * 2.1 + i * .7) + 1.1 * Math.sin(t * 3.4 - i * 1.3) + (i < 3 ? beat * 1.8 : 0)) * 17]);
  let d = `M${pts[0][0]} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(i - 1, 0)], b = pts[i], c = pts[i + 1], e = pts[Math.min(i + 2, pts.length - 1)];
    d += ` C${(b[0] + (c[0] - a[0]) / 6).toFixed(1)} ${(b[1] + (c[1] - a[1]) / 6).toFixed(1)} ${(c[0] - (e[0] - b[0]) / 6).toFixed(1)} ${(c[1] - (e[1] - b[1]) / 6).toFixed(1)} ${c[0]} ${c[1].toFixed(1)}`;
  }
  q.curve.setAttribute('d', d);
  q.area.setAttribute('d', d + ' L491.5 232 L28 232 Z');
  q.dots.forEach((c, i) => c.setAttribute('cy', pts[i][1].toFixed(1)));
}

let px = 0, py = 0;
(function frame(now = 0) {
  requestAnimationFrame(frame);
  px += (mx - px) * .06; py += (my - py) * .06;
  root.style.setProperty('--px', px.toFixed(3));
  root.style.setProperty('--py', py.toFixed(3));
  speed += ((scrollY - lastY) - speed) * .1; lastY = scrollY;
  root.style.setProperty('--v', Math.max(-1, Math.min(1, speed / 40)).toFixed(3));
  if (cursor) { cx += (x - cx) * .24; cy += (y - cy) * .24; cursor.style.transform = `translate3d(${cx}px,${cy}px,0)`; }
  for (const q of eqs) if (q.seen) playEq(q, now / 1000);
})();
})();
