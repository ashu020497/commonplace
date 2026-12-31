import { unlock, resume, forget, media, warm } from './vault.js';
import { world, hex, clamp } from './world.js';

const $ = s => document.querySelector(s), view = $('#view'), tabs = $('#tabs');
const DAY = 864e5, REVIEW = [2, 7, 21, 60], PER_DAY = 5, FONT = 'Text, sans-serif';
const calm = matchMedia('(prefers-reduced-motion:reduce)');

// ---------- small helpers ----------
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, at, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); e.append(...kids); return e; };
const ICON = { x: 'M5 5l14 14M19 5L5 19', down: 'M12 4v15M6 13l6 6 6-6', next: 'M4 12h15M13 6l6 6-6 6', play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', keep: 'M6 4h12v16l-6-4.500L6 20z', ear: 'M4 10v4h4l5 4V6l-5 4zM16 9.500a4 4 0 0 1 0 5M18.500 7a7.500 7.500 0 0 1 0 10' };
const icon = n => svg('svg', { viewBox: '0 0 24 24', class: 'i i-' + n, 'aria-hidden': 'true' }, svg('path', { d: ICON[n] }));
const btn = (label, onclick, cls = 'b') => h('button', { type: 'button', class: cls, onclick }, label);
let toastTimer;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ---------- each lesson has a mood: the colour of its ground, its ink and its accent ----------
export const MOOD = { // ground, ink, accent, sky, what stands on the horizon
  honey: ['#e6cd95', '#2b200a', '#1c574c', '#bfd6d0', '#a5bfae'], sage: ['#c3d0b3', '#18240f', '#933d2a', '#eedbc2', '#a6b998'], mist: ['#bdd1d6', '#10262d', '#9c4027', '#ebdfcc', '#a0b9bf'], clay: ['#dfb99f', '#341a10', '#1a545e', '#c8dbe0', '#c69c83'], heather: ['#c9c0dc', '#221b37', '#94432c', '#f0dccd', '#ada2c5'], blush: ['#e3c2c0', '#371820', '#235268', '#d2dfe1', '#c9a4a4'],
  slate: ['#b7c3d2', '#141f2e', '#8f4722', '#ecd9cc', '#9aaabc'], moss: ['#b6c196', '#1e260f', '#74354b', '#efe6c6', '#99aa79'], sea: ['#a3c9c2', '#0e2a28', '#8c3923', '#e8e4cf', '#83afa9'], sky: ['#b3cce1', '#0f2539', '#984020', '#f2e3cf', '#95b4ce'], peach: ['#ecc7aa', '#391c0c', '#245362', '#cddedd', '#d2a788'],
  night: ['#1e2a3e', '#f1eadb', '#e9b663', '#111a2a', '#2d3d57'], dusk: ['#3a314c', '#f3e9e6', '#eab08f', '#2a2340', '#574566'], pine: ['#26392f', '#eef0de', '#e5b866', '#1a2923', '#36503f']
};
const mood = s => MOOD[s?.mood] || MOOD.mist, seed = id => [...(id || 'x')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 100;
function dress(el, s) { const m = mood(s); ['--bg', '--ink', '--acc', '--sky'].forEach((v, i) => el.style.setProperty(v, m[i])); el.classList.toggle('dark', hex(m[0])[1] < 90); return el; }
const bar = s => { document.querySelector('meta[name=theme-color]').content = s ? mood(s)[3] : '#dfe5e4'; };
const colours = s => { const [bg, ink, , sky, far] = mood(s).map(hex), dark = bg[1] < 90; return { paper: bg, ink, sky, far, land: s.land, seed: seed(s.id), shade: dark ? bg.map(v => v * .38) : ink.map((v, i) => v * .75 + bg[i] * .1) }; };

// ---------- what this phone remembers ----------
let me = { seen: {}, saved: {}, taste: {}, days: [], at: {}, notes: {}, right: {}, size: 0, set: null };
try { me = { ...me, ...JSON.parse(localStorage.getItem('commonplace') || '{}') }; } catch { /* unreadable: start clean */ }
const NOW = { 'case-empty-shelf': 'aisin-fire', 'dilemma-jury': 'bushel', 'dilemma-last-dose': 'penicillin-patient', 'dilemma-reference': 'murderer-at-door', 'dilemma-tower': 'citicorp' }; // five subjects were given new names
for (const [was, id] of Object.entries(NOW)) if (me.saved[was]) { me.saved[id] = me.saved[id] || me.saved[was]; delete me.saved[was]; }
for (const [id, k] of Object.entries(me.saved)) if (k.note || k.shelf) { // notes written in the first version move to where notes are kept now
  const t = [k.note, k.shelf && `Collection: ${k.shelf}`].filter(Boolean).join('\n\n'); if (!(me.notes[id] || '').includes(t)) me.notes[id] = [me.notes[id], t].filter(Boolean).join('\n\n'); k.note = k.shelf = '';
}
if (me.v !== 3) { me.seen = {}; me.at = {}; me.right = {}; me.set = null; delete me.part; delete me.deep; me.v = 3; } // the lessons are new texts; what was kept and written stays
const keep = () => { try { localStorage.setItem('commonplace', JSON.stringify(me)); } catch { toast('This phone is out of space, so that was not saved'); } };

// ---------- the library ----------
let lib = { lessons: [], pics: {}, fields: {}, paths: [] }, byId = new Map(), models = {};
async function load(d) {
  lib = d; byId = new Map(d.lessons.map(s => [s.id, s]));
  const u = URL.createObjectURL(new Blob([d.models], { type: 'text/javascript' })); try { models = (await import(u)).default; } finally { URL.revokeObjectURL(u); }
}
const field = s => lib.fields[s.field] || s.field;
function todaySet() {
  if (me.set?.day !== dayKey() || !me.set.ids.some(id => byId.has(id))) {
    const pool = lib.lessons.filter(s => !me.seen[s.id]), out = [];
    while (out.length < PER_DAY && pool.length) {
      const w = pool.map(s => Math.exp((me.taste[s.field] || 0) / 4) * (out.some(o => o.field === s.field) ? .04 : 1) * (out.at(-1)?.mood === s.mood ? .1 : 1));
      let r = Math.random() * w.reduce((a, b) => a + b, 0), i = 0;
      while (i < w.length - 1 && (r -= w[i]) > 0) i++;
      out.push(pool.splice(i, 1)[0]);
    }
    me.set = { day: dayKey(), ids: out.map(s => s.id) };
    if (!me.days.includes(dayKey())) me.days.push(dayKey());
    keep();
  }
  return me.set.ids.map(id => byId.get(id)).filter(Boolean);
}
const due = () => Object.entries(me.saved).filter(([id, s]) => byId.has(id) && s.next && s.next <= Date.now()).map(([id]) => byId.get(id));
function toggleKeep(s) {
  if (me.saved[s.id]) { delete me.saved[s.id]; toast('No longer kept'); }
  else { me.saved[s.id] = { at: Date.now(), step: 0, next: Date.now() + REVIEW[0] * DAY }; me.taste[s.field] = Math.min(12, (me.taste[s.field] || 0) + 1); toast('Kept. You will be asked about it in 2 days'); }
  keep(); return !!me.saved[s.id];
}

// ---------- the model of a lesson, on a canvas ----------
const image = n => { const p = lib.pics[n]; return p && Promise.resolve(media(p.f)).then(u => { const i = new Image(); i.src = u; return i.decode().then(() => i); }); };
function model(canvas, s, o = {}) {
  const w = world(canvas, OWN[s.id] || models[s.id], { ...colours(s), font: FONT, image, calm: calm.matches, ...o });
  if (!o.still) { let x = null, y, moved, last; // a finger that moves sideways turns the model; one that moves up or down scrolls the page
    canvas.addEventListener('pointerdown', e => { x = last = e.clientX; y = e.clientY; moved = false; });
    canvas.addEventListener('pointermove', e => { if (x == null) return; if (!moved && Math.abs(e.clientX - x) > 7) { moved = true; canvas.setPointerCapture?.(e.pointerId); } if (moved) { w.turn((e.clientX - last) * .5); last = e.clientX; } });
    const up = e => { if (x == null) return; if (!moved && e.type === 'pointerup' && Math.abs(e.clientY - y) < 8) { const r = canvas.getBoundingClientRect(); if (w.tap(e.clientX - r.left, e.clientY - r.top)) o.tapped?.(); } x = null; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); }
  return w;
}
// Two scenes belong to the app itself: the lock, and the end of the day.
const OWN = {
  lock: k => { k.on(k.slab({ w: 4.6, d: 3.2, h: .5, round: .1, c: 'wood' }), [k.lockbox({ s: 2, x: .1 }), k.book({ x: -1.5, y: .3, turn: 18, h: .26, w: 1.2, c: 'red' }), k.book({ x: -1.5, y: .3, z: .26, turn: -8, h: .22, w: 1.1, c: 'navy' }), k.book({ x: -1.5, y: .3, z: .48, turn: 9, h: .2, c: 'teal' }), k.lamp({ x: 1.7, y: .7, s: 1.2 }), k.coins(5, { x: 1.5, y: -.8 }), k.key({ x: -.9, y: -1.1, z: .05, tip: 90 })]); return { cover: () => ({ yaw: -28, tilt: 24 }) }; },
  end: k => { k.box({ w: 2, d: .55, h: .12, z: .42, c: 'wood' }); k.box({ w: 2, d: .1, h: .5, y: .3, z: .62, c: 'wood' }); [-.8, .8].forEach(x => k.box({ w: .12, d: .5, h: .44, x, c: 'bark' })); k.person({ x: -.35, y: -.05, z: .5, s: 1.1, c: 'red' }); k.book({ x: .5, z: .54, turn: 12, c: 'cream' }); k.tree({ x: 2.1, y: 1, s: 2.1, c: 'pine' }); k.lamp({ x: -1.9, y: .5, z: 1.7 }); k.rod({ x: -1.9, y: .5, rad: .05, h: 1.75, c: 'bark' }); return { cover: () => ({ yaw: -28, tilt: 16 }) }; }
};
// Covers and tiles draw their model when they come near the screen, and rest when they leave it.
const near = new IntersectionObserver(all => all.forEach(e => e.target.near?.(e.isIntersecting)), { rootMargin: '300px 0px' });
function scene(s, o) {
  const c = h('canvas', { class: 'scene', role: 'img', 'aria-label': `A model for ${s.name}` }); let w;
  c.near = on => { if (on && !w) { w = model(c, s, o); w.size(); w.go('cover', 0); if (o.still) near.unobserve(c); } else if (!o.still) w?.wake(on); };
  if (!o.still) new ResizeObserver(() => w?.size()).observe(c); near.observe(c); return c;
}

// ---------- words, with the terms that can be touched ----------
const ko = t => t.split(/([\u3131-\u318e\uac00-\ud7a3]+)/).map((x, i) => i % 2 ? h('span', { class: 'ko', lang: 'ko' }, x) : x); // Korean letters a little larger than the text around them
function rich(t, s) { // *term* opens its meaning
  return t.split(/\*([^*]+)\*/).map((x, i) => i % 2 ? (d => d ? h('span', { role: 'button', tabindex: 0, class: 'term', onclick: () => meaning(d), onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); meaning(d); } } }, x) : h('b', {}, x))((s.terms || []).find(q => q[0].toLowerCase() === x.toLowerCase() || q[2]?.toLowerCase() === x.toLowerCase())) : ko(x));
}
function meaning([word, what]) { sheet(word, h('p', {}, what)); }
function sheet(name, ...kids) {
  const back = document.activeElement, shut = () => { box.remove(); shade.remove(); back?.focus?.({ preventScroll: true }); }, host = open?.root || document.body, shade = h('button', { type: 'button', class: 'shade', 'aria-label': 'Close', onclick: shut });
  const box = h('div', { class: 'sheet', role: 'dialog', 'aria-label': name, onkeydown: e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } } }, h('h2', {}, name), kids, btn('Close', shut, 'b')); host.append(shade, box); box.querySelector('button').focus({ preventScroll: true }); return shut;
}

// ---------- one lesson ----------
let open = null;
function lesson(s, queue = []) {
  const root = dress(h('article', { class: 'lesson', tabindex: -1, 'aria-label': s.title, 'data-size': me.size }), s), canvas = h('canvas', { class: 'scene', 'aria-hidden': 'true' }), photo = h('div', { class: 'photo' }), ctl = h('div', { class: 'ctl', hidden: true });
  const stage = h('div', { class: 'stage' }, canvas, photo, ctl), parts = [...new Set(s.steps.map(x => x.part).filter(Boolean)), 'Check yourself', 'What you know now'];
  const where = h('span', {}), ticks = h('div', { class: 'ticks', 'aria-hidden': 'true' }, parts.map(() => h('i', {}, h('b'))));
  const kept = h('button', { type: 'button', class: 'ib', 'aria-label': 'Keep this lesson', 'aria-pressed': String(!!me.saved[s.id]), onclick: () => kept.setAttribute('aria-pressed', String(toggleKeep(s))) }, icon('keep'));
  const hear = speech && h('button', { type: 'button', class: 'ib', 'aria-label': 'Listen to this lesson' }, icon('ear'));
  const top = h('header', { class: 'top' }, h('div', { class: 'row' }, h('button', { type: 'button', class: 'where', 'aria-label': 'Parts of this lesson', onclick: () => contents() }, where), hear, kept, h('button', { type: 'button', class: 'ib', 'aria-label': 'Close lesson', onclick: () => history.back() }, icon('x'))), ticks);
  const keys = Object.keys(s.sources), refs = ids => ids?.length ? h('sup', {}, ids.map(k => h('button', { type: 'button', 'aria-label': `Source ${keys.indexOf(k) + 1}`, onclick: () => root.querySelector('#src-' + k).scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' }) }, String(keys.indexOf(k) + 1)))) : null;
  let part = ''; const steps = s.steps.map((x, i) => {
    const P = x.t.map((t, j) => j < x.t.length - 1 ? h('p', {}, rich(t, s)) : h('p', {}, rich(t, s), refs(x.src))), first = x.part && x.part !== part; if (x.part) part = x.part;
    return h('section', { class: 'step' + (i ? '' : ' first') }, first && h('p', { class: 'part' }, x.part), x.h && h('h2', {}, x.h), P, x.cap && h('p', { class: 'cap' }, x.cap)); });
  const mins = s.mins, cover = h('section', { class: 'step cover' }, h('p', { class: 'name' }, s.name), h('h1', {}, s.title), h('p', { class: 'idea' }, s.idea), h('div', { class: 'learn' }, h('h2', {}, `In ${mins} minutes you can explain`), h('ul', {}, s.learn.map(t => h('li', {}, t)))), h('p', { class: 'hint' }, icon('down'), 'Scroll to begin. Drag the model to turn it.'));
  const words = h('div', { class: 'words' }, cover, steps), els = [cover, ...steps];

  // ----- the end of the lesson: questions, what you know now, where to go next -----
  let right = 0, asked = 0; const verdict = h('p', { class: 'verdict', role: 'status' });
  const quiz = h('section', { class: 'after', 'data-part': parts.length - 2 }, h('p', { class: 'part' }, 'Check yourself'), h('h2', {}, 'Can you use it?'), s.check.map((q, i) => ask(q, i, ok => { asked++; right += ok; if (asked === s.check.length) { me.right[s.id] = right; if (right < asked) { me.saved[s.id] ||= { at: Date.now(), step: 0, next: Date.now() + REVIEW[0] * DAY }; kept.setAttribute('aria-pressed', 'true'); } keep(); verdict.textContent = right === asked ? `All ${asked} right. You can explain this one.` : `${right} of ${asked} right. This lesson is kept, and its questions come back in 2 days.`; } })), verdict);
  const mine = h('textarea', { 'aria-label': 'In your own words', placeholder: 'Write it as you would tell a friend. It stays on this phone.', oninput: () => { if (mine.value.trim()) me.notes[s.id] = mine.value; else delete me.notes[s.id]; keep(); } }); mine.value = me.notes[s.id] || '';
  const nx = queue.find(q => q.id !== s.id && !me.seen[q.id]), hop = t => { history.replaceState({ lesson: t.id }, ''); close(); mount(t, queue); };
  const end = h('section', { class: 'after', 'data-part': parts.length - 1 }, h('p', { class: 'part' }, 'What you know now'), h('ol', { class: 'recap' }, s.recap.map(t => h('li', {}, rich(t, s)))),
    s.terms?.length ? [h('h3', {}, 'Words to keep'), h('dl', { class: 'terms' }, s.terms.map(([a, b]) => [h('dt', {}, a), h('dd', {}, b)]))] : null, h('h3', {}, 'In your own words'), mine,
    nx ? h('div', { class: 'next' }, h('h3', {}, 'Next today'), tile(nx, () => hop(nx), true)) : null,
    (s.links || []).some(l => byId.has(l[0])) ? [h('h3', {}, 'Connected ideas'), h('ul', { class: 'leads' }, s.links.map(([id, why]) => [byId.get(id), why]).filter(x => x[0]).map(([t, why]) => h('li', {}, h('button', { type: 'button', onclick: () => hop(t) }, h('strong', {}, t.title), h('span', {}, why), me.seen[t.id] && h('small', {}, 'Learned')))))] : null,
    h('h3', {}, 'Sources'), h('ol', { class: 'sources' }, keys.map(k => h('li', { id: 'src-' + k }, h('a', { href: s.sources[k].url, target: '_blank', rel: 'noopener noreferrer' }, s.sources[k].name)))),
    (p => p.length ? h('p', { class: 'cap' }, 'Pictures: ', p.flatMap((n, i) => [i ? '; ' : '', credit(n)])) : null)([...new Set(s.steps.flatMap(x => [x.pic, x.film, ...(x.uses || [])]).filter(Boolean))].filter((n, i, all) => all.findIndex(q => lib.pics[q].credit === lib.pics[n].credit) === i)), btn('Done', () => history.back(), 'b f'));
  root.append(top, h('div', { class: 'talk' }, h('div', { class: 'hold' }, stage), words), quiz, end);

  // ----- what the stage shows -----
  let w, at = -1, shown = '';
  const tell = () => { const o = ctl.querySelector('.say'); if (o) o.textContent = w.k.said || ''; if (w.play?.pick) ctl.querySelectorAll('.pick').forEach((b, i) => b.setAttribute('aria-pressed', String(i === w.value))); ring(w.play?.ring?.(w.value)); };
  const control = () => {
    const p = w.play; ctl.replaceChildren(); ctl.hidden = !p; root.classList.toggle('playing', !!p); if (!p) return; const say = h('p', { class: 'say', role: 'status' });
    if (p.slide) { const val = h('b', {}), r = h('input', { type: 'range', min: p.range[0], max: p.range[1], step: p.range[2] ?? 1, value: p.start, 'aria-label': p.slide, oninput: () => { w.set(+r.value); val.textContent = p.show ? p.show(+r.value) : r.value; fill(); tell(); } }), fill = () => r.style.setProperty('--v', (r.value - p.range[0]) / (p.range[1] - p.range[0])); val.textContent = p.show ? p.show(p.start) : p.start; fill(); ctl.append(h('div', { class: 'lab' }, h('span', {}, p.slide), val), r); }
    else if (p.pick) { const bs = p.pick.map((t, i) => h('button', { type: 'button', class: 'pick', 'aria-pressed': String(i === (p.start ?? 0)), onclick: () => { w.set(i, 800); bs.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j))); tell(); } }, t)); ctl.append(h('div', { class: 'picks' }, bs)); }
    else if (p.press) { const name = () => typeof p.press === 'function' ? p.press(w.value) : p.press, b = btn(name(), () => { w.value >= (p.last ?? 1e9) ? w.set(p.start ?? 0, 700) : w.set((w.value ?? 0) + 1, p.ms ?? 800); b.textContent = p.last != null && w.value >= p.last ? p.again || 'Start again' : name(); tell(); }, 'b f'); b.onpointerdown = () => { w.k.touched = performance.now(); }; ctl.append(b); }
    ctl.append(say); say.textContent = w.k.said || '';
  };
  const show = i => {
    if (i === at) return; at = i; ring(); const x = i ? s.steps[i - 1] : { m: 'cover' }; els.forEach((e, j) => e.classList.toggle('on', j === i)); root.classList.toggle('atcover', !i);
    if (x.pic || x.film) { const n = x.pic || x.film, key = n + (x.at || ''); if (shown !== key) { shown = key; const p = lib.pics[n], m = p.f.endsWith('.mp4') ? h('video', { muted: true, loop: true, playsinline: true, autoplay: !calm.matches, 'aria-label': p.alt }) : h('img', { alt: p.alt || '', decoding: 'async' }); m.muted = true; Promise.resolve(media(p.f)).then(u => { m.src = u; });
        const [fx, fy, z] = x.at || [.5, .5, 1]; m.style.objectPosition = `${fx * 100}% ${fy * 100}%`; m.style.setProperty('--z', z || 1); m.style.transformOrigin = `${fx * 100}% ${fy * 100}%`; if (z === 0) m.classList.add('whole'); const old = [...photo.children]; photo.append(m); requestAnimationFrame(() => requestAnimationFrame(() => m.classList.add('in'))); setTimeout(() => old.forEach(o => o.remove()), 700); m.onclick = () => whole(n); }
      root.classList.add('seeing'); ctl.hidden = true; root.classList.remove('playing'); w?.wake(false); }
    else { root.classList.remove('seeing'); if (shown) { shown = ''; const old = [...photo.children]; old.forEach(o => o.classList.remove('in')); setTimeout(() => old.forEach(o => o.remove()), 700); } if (x.m && w) { w.wake(true); if (w.at !== x.m) { w.go(x.m); control(); } else control(); } }
    if (i) { me.at[s.id] = i; keep(); }
  };
  const look = () => {
    const y = root.scrollTop, wide = stage.offsetWidth < root.clientWidth * .8, base = wide ? root.clientHeight * .25 : stage.offsetHeight, line = y + base + (root.clientHeight - base) * .5; let i = 0; els.forEach((e, j) => { if (e.offsetTop < line) i = j; }); show(i);
    const q = [quiz, end].findLastIndex(e => e.offsetTop < y + root.clientHeight * .5), now = q >= 0 ? parts.length - 2 + q : Math.max(0, parts.indexOf(s.steps.slice(0, Math.max(1, i)).findLast(x => x.part)?.part));
    const from = now >= parts.length - 2 ? [quiz, end][now - parts.length + 2].offsetTop : now ? els[1 + s.steps.findIndex(x => x.part === parts[now])].offsetTop : 0, to = now + 1 >= parts.length ? root.scrollHeight - root.clientHeight * .5 : now + 1 >= parts.length - 2 ? [quiz, end][now + 1 - parts.length + 2].offsetTop : els[1 + s.steps.findIndex(x => x.part === parts[now + 1])].offsetTop;
    root.classList.toggle('past', quiz.offsetTop < y + 60); where.textContent = i || q >= 0 ? parts[now] : field(s); [...ticks.children].forEach((t, j) => t.style.setProperty('--f', j < now ? 1 : j > now ? 0 : clamp((y + root.clientHeight * .5 - from) / Math.max(1, to - from))));
    if (q === 1 && !me.seen[s.id]) { me.seen[s.id] = Date.now(); me.taste[s.field] = Math.min(12, (me.taste[s.field] || 0) + .5); delete me.at[s.id]; keep(); }
  };
  let wait; root.addEventListener('scroll', () => { if (!wait) wait = requestAnimationFrame(() => { wait = 0; look(); }); }, { passive: true });
  // A step with a control has a taller stage, so its place is worked out with the stage it will have.
  const spot = el => { const i = els.indexOf(el); if (i < 0) return el.offsetTop - 70; if (stage.offsetWidth < root.clientWidth * .8) return el.offsetTop - root.clientHeight * .25; const had = root.className; root.classList.toggle('playing', !!(i && w.states[s.steps[i - 1].m]?.play)); const tall = parseFloat(getComputedStyle(root).getPropertyValue(i ? '--stage' : '--first')); root.className = had; return el.offsetTop - root.clientHeight * tall / 100 - 24; };
  const jump = el => root.scrollTo({ top: spot(el), behavior: calm.matches ? 'auto' : 'smooth' });
  const contents = () => { let cut; const rows = parts.map((p, j) => { const mine = s.steps.map((x, i) => ({ x, i })).filter(({ i }) => (s.steps.slice(0, i + 1).findLast(y => y.part)?.part || parts[0]) === p); return h('li', {}, h('button', { type: 'button', class: 'pt', onclick: () => { cut(); jump(j === parts.length - 2 ? quiz : j === parts.length - 1 ? end : els[mine[0].i + 1]); } }, p), mine.length ? h('ol', {}, mine.filter(m => m.x.h).map(m => h('li', {}, h('button', { type: 'button', onclick: () => { cut(); jump(els[m.i + 1]); } }, m.x.h)))) : null); }); cut = sheet(s.title, h('ol', { class: 'contents' }, rows), h('button', { type: 'button', class: 'b', onclick: e => { me.size = (me.size + 1) % 3; root.dataset.size = me.size; e.currentTarget.textContent = size(); keep(); } }, size())); };
  const size = () => ['Larger text', 'Largest text', 'Normal text'][me.size];
  const whole = n => { const shut = () => { box.remove(); }, box = h('div', { class: 'whole-pic', role: 'dialog', 'aria-label': 'The whole picture', onclick: shut }, (i => { Promise.resolve(media(lib.pics[n].f)).then(u => { i.src = u; }); return i; })(lib.pics[n].f.endsWith('.mp4') ? h('video', { controls: true, playsinline: true, loop: true, muted: true, autoplay: true }) : h('img', { alt: lib.pics[n].alt || '' })), h('p', {}, credit(n)), h('button', { type: 'button', class: 'ib', 'aria-label': 'Close picture' }, icon('x'))); root.append(box); box.querySelector('.ib').focus(); };
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.defaultPrevented) { const c = root.querySelector('.whole-pic,.shade'); c ? c.click() : history.back(); } });
  return { root, s, start(resumeAt) {
    w = model(canvas, s, { pad: { t: 66, r: 16, b: 14, l: 16 }, sway: 0, tapped: () => tell() }); w.size(); w.go('cover', 0); if (hear) aloud(root, hear, els, jump);
    new ResizeObserver(() => { w.size(); }).observe(canvas); if (resumeAt > 1) { const el = els[resumeAt]; if (el) root.scrollTop = spot(el); } look(); }, stop() { w.wake(false); } };
}
function ask(q, i, done) { // one question, with the reason behind every answer
  const say = h('div', { class: 'why', role: 'status' }), box = h('div', { class: 'opts' }, q.o.map((o, j) => h('button', { type: 'button', onclick: () => { [...box.children].forEach((b, k) => { b.disabled = true; b.classList.add(k === q.a ? 'yes' : k === j ? 'no' : 'rest'); }); say.append(h('p', {}, h('b', {}, j === q.a ? 'Yes. ' : 'Not quite. '), q.why)); done(j === q.a); } }, o)));
  return h('div', { class: 'q' }, h('h3', {}, i != null && h('span', {}, `${i + 1}. `), ko(q.q)), box, say);
}
function mount(s, queue) { open = lesson(s, queue); document.body.append(open.root); bar(s); open.start(me.at[s.id]); open.root.focus({ preventScroll: true }); view.inert = tabs.inert = true; }
function close() { hush(); ring(); open?.stop(); open?.root.remove(); open = null; view.inert = tabs.inert = false; }
function openIt(s, queue = []) { history.pushState({ lesson: s.id }, ''); mount(s, queue); }
const credit = n => { const p = lib.pics[n]; return h('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, p.credit); };
addEventListener('popstate', () => { if (!open) return; close(); tab === 'library' ? (bar(null), marks()) : ({ today, yours })[tab](); });

// ---------- reading aloud, with a voice that is on the phone itself; the model keeps up with the reader ----------
// Notes sound only after a tap: play.ring(value) of a model gives [pitch in hertz, start, length, loudness, full] for each. Called without notes it is silent.
// A full note has overtones and is held like on an organ, so that one hears two notes tremble against each other. With full = 2 it is a plucked string.
// A pitch may also be a list: then the note slides from one to the next, in equal parts of its length.
let band, held = [], organ, string;
function ring(notes) {
  held.forEach(o => { try { o.stop(); } catch {} }); held = []; if (!notes?.length) return;
  try {
    band ??= new (window.AudioContext || window.webkitAudioContext)(); band.resume(); const t0 = band.currentTime + .05;
    held = notes.map(([f, s, d, v = .2, full]) => { const o = band.createOscillator(), g = band.createGain(), end = t0 + s + d, way = [].concat(f); o.frequency.setValueAtTime(way[0], t0 + s); way.slice(1).forEach((q, i) => o.frequency.exponentialRampToValueAtTime(q, t0 + s + d * (i + 1) / (way.length - 1))); g.gain.setValueAtTime(0, t0 + s);
      if (full === 2) { o.setPeriodicWave(string ??= band.createPeriodicWave(new Float32Array(10), new Float32Array([0, 1, .62, .5, .3, .26, .16, .15, .08, .07]))); g.gain.linearRampToValueAtTime(v, t0 + s + .008); g.gain.exponentialRampToValueAtTime(.0008, end); }
      else if (full) { o.setPeriodicWave(organ ??= band.createPeriodicWave(new Float32Array(7), new Float32Array([0, 1, .55, .42, .36, .3, .14]))); g.gain.linearRampToValueAtTime(v, t0 + s + .05); g.gain.setValueAtTime(v, end - .3); g.gain.linearRampToValueAtTime(0, end); }
      else { o.type = 'triangle'; g.gain.linearRampToValueAtTime(v, t0 + s + .015); g.gain.exponentialRampToValueAtTime(.0008, end); }
      o.connect(g).connect(band.destination); o.start(t0 + s); o.stop(t0 + s + d + .05); return o; });
  } catch {}
}
const speech = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window && speechSynthesis; let hush = () => {}, spoken;
function aloud(root, b, els, jump) {
  let parts, i = 0, on = false, turn = 0, awake;
  const list = () => els.flatMap((el, n) => [...el.querySelectorAll('h1,h2,p:not(.cap,.part,.hint,.name),li')].flatMap(p => { const c = p.cloneNode(true); c.querySelectorAll('sup').forEach(x => x.remove());
    return c.textContent.replace(/([.!?]["”’)]?)\s+/g, '$1\n').split('\n').reduce((out, t) => { if (out.length && (out.at(-1) + t).length < 190) out[out.length - 1] += ' ' + t; else out.push(t); return out; }, []).map(t => ({ el, n, t })); })); // short pieces: some phones stop in the middle of a long one
  const face = () => { b.replaceChildren(icon(on ? 'pause' : 'ear')); b.setAttribute('aria-label', on ? 'Pause' : 'Listen to this lesson'); };
  const stop = () => { on = false; turn++; speech.cancel(); awake?.release().catch(() => {}); awake = null; face(); };
  const say = () => {
    const p = parts[i], mine = ++turn; if (!p) { i = 0; return stop(); } if (!i || parts[i - 1].el !== p.el) jump(p.el);
    const here = speech.getVoices().filter(v => v.localService && /^en/i.test(v.lang)), v = here.find(v => /GB/i.test(v.lang)) || here[0]; spoken = new SpeechSynthesisUtterance(p.t); if (v) spoken.voice = v; spoken.lang = v?.lang || 'en-GB';
    spoken.onend = () => { if (on && mine === turn) { i++; say(); } }; spoken.onerror = () => { if (on && mine === turn) { stop(); toast('This phone could not read it aloud'); } }; speech.speak(spoken);
  };
  b.onclick = () => { if (on) return stop(); parts ??= list(); const n = Math.max(0, els.findIndex(e => e.classList.contains('on'))); if (parts[i]?.n !== n) i = Math.max(0, parts.findIndex(p => p.n >= n)); on = true; face(); speech.cancel(); say(); navigator.wakeLock?.request('screen').then(l => { on ? awake = l : l.release(); }).catch(() => {}); };
  hush = () => { if (on) stop(); hush = () => {}; };
}
addEventListener('pagehide', () => hush());

// ---------- the three screens ----------
let tab = 'today', place = 0;
function drawTabs() { tabs.hidden = false; tabs.replaceChildren(...[['today', 'Today'], ['library', 'Library'], ['yours', 'Yours']].map(([id, l]) => h('button', { type: 'button', 'aria-current': tab === id ? 'page' : null, onclick: () => { tab = id; ({ today, library, yours })[id](); } }, l))); }
const label = s => me.at[s.id] > 1 ? 'Carry on' : me.seen[s.id] ? 'Read it again' : 'Start';
function today() {
  drawTabs(); near.disconnect(); const set = todaySet(), back = due(), left = set.filter(s => !me.seen[s.id]);
  const cover = (s, i) => dress(h('section', { class: 'cover' }, scene(s, { sway: 5, pad: { t: 58, r: 18, b: 10, l: 18 } }), h('p', { class: 'count' }, h('span', {}, `Today, ${i + 1} of ${set.length}`), h('span', {}, field(s))), h('div', { class: 'in' },
    h('p', { class: 'name' }, s.name), h('h1', {}, s.title), h('p', { class: 'idea' }, s.idea), h('button', { type: 'button', class: 'b f go', onclick: () => openIt(s, set) }, h('span', {}, label(s)), h('span', {}, me.seen[s.id] ? 'Learned' : `${s.mins} min`)))), s);
  const last = set.at(-1) || lib.lessons[0], rest = lib.lessons.some(s => !me.seen[s.id]);
  const dusk = { id: 'end', name: 'the evening', mood: left.length ? last.mood : 'dusk', land: 'hills' }, end = dress(h('section', { class: 'cover end' }, scene(dusk, { pad: { t: 40, r: 40, b: 16, l: 40 } }), h('div', { class: 'in' }, h('h1', {}, left.length ? `${left.length === 5 ? 'Five' : left.length} to learn today` : 'That is all for today'), h('p', { class: 'idea' }, left.length ? 'Swipe back up to any of them, or leave them for later.' : rest ? 'There is nothing more to scroll. New lessons tomorrow.' : 'You have finished every lesson in the library.'), back.length ? btn(`Answer ${back.length} from earlier`, () => review(back), 'b f') : null, btn('Go to the library', () => { tab = 'library'; library(); }))), dusk);
  const box = h('div', { class: 'covers', tabindex: 0, 'aria-label': 'Today’s lessons' }, set.map(cover), end);
  const look = () => { place = Math.round(box.scrollTop / Math.max(1, box.clientHeight)); const s = set[place] || dusk; bar(s); dress(document.documentElement, s); };
  box.addEventListener('scroll', look, { passive: true }); view.replaceChildren(box); box.scrollTop = place * box.clientHeight; look();
}
let only = null, fresh = false, wanted = '', onPaths = false, index = null;
const plain = t => ' ' + t.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’'‘*]/g, '').replace(/[^a-z0-9]+/g, ' ');
// Every word must begin a word somewhere in the lesson. Names and titles count most, then the idea, then the rest.
function search(q) {
  index ??= lib.lessons.map(s => [s, plain(s.title + ' ' + s.name + ' ' + field(s)), plain(s.idea + ' ' + s.learn.join(' ')), plain([...s.steps.flatMap(p => [p.h, ...p.t]), ...s.recap, ...(s.terms || []).flat()].filter(Boolean).join(' '))]);
  const all = plain(q).trim().split(' ').filter(Boolean);
  return index.map(([s, ...t]) => [s, all.reduce((n, w) => n + ([9, 3, 1][t.findIndex(x => x.includes(' ' + w))] ?? NaN), 0)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
function tile(s, act, big) { return dress(h('button', { type: 'button', class: 'tile' + (big ? ' big' : ''), 'data-id': s.id, onclick: act }, scene(s, { still: true, plain: true, dpr: 2, pad: { t: 12, r: 10, b: 8, l: 10 } }), h('span', { class: 'in' }, h('span', { class: 'name' }, s.name), h('strong', {}, s.title), h('span', { class: 'done' }, me.seen[s.id] ? 'Learned' : `${s.mins} min`))), s); }
const tally = ids => { const n = ids.filter(id => me.seen[id]).length; return n === ids.length ? 'All learned' : n ? `${n} of ${ids.length} learned` : `${ids.length} ${ids.length === 1 ? 'lesson' : 'lessons'}`; };
function marks() { undress(); view.querySelectorAll('[data-id]').forEach(b => { b.querySelector('.done').textContent = me.seen[b.dataset.id] ? 'Learned' : `${byId.get(b.dataset.id).mins} min`; }); view.querySelectorAll('.path').forEach(p => { p.querySelector('.tally').textContent = tally(p.ids); }); }
const undress = () => { bar(null); const r = document.documentElement; ['--bg', '--ink', '--acc', '--sky'].forEach(v => r.style.removeProperty(v)); r.classList.remove('dark'); };
function library() {
  drawTabs(); undress(); scrollTo(0, 0); near.disconnect();
  const pick = lib.paths?.length ? h('div', { class: 'duo pick' }, [['Lessons', false], ['Paths', true]].map(([l, v]) => h('button', { type: 'button', 'aria-pressed': String(onPaths === v), onclick: () => { onPaths = v; library(); } }, l))) : null;
  if (onPaths) { view.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Library'), pick, lib.paths.map(p => { const list = p.ids.map(id => byId.get(id)), box = h('section', { class: 'path' }, h('h2', {}, p.t), h('p', {}, p.p), h('p', { class: 'small tally' }, tally(p.ids)), h('div', { class: 'strip' }, list.map(s => tile(s, () => openIt(s, list))))); box.ids = p.ids; return box; }))); return; }
  const chips = h('div', { class: 'fields' }, [null, ...new Set(lib.lessons.map(s => s.field))].map(f => h('button', { type: 'button', 'aria-pressed': String(only === f), 'data-f': f || '', onclick: () => { only = f; chips.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === (f || '')))); fill(); } }, f ? lib.fields[f] : 'Everything')));
  if (Object.keys(me.seen).length) chips.children[0].after(h('button', { type: 'button', 'aria-pressed': String(fresh), onclick: e => { fresh = !fresh; e.currentTarget.setAttribute('aria-pressed', String(fresh)); fill(); } }, 'Not learned yet')); else fresh = false;
  const wall = h('div', { class: 'wall' }), found = h('p', { class: 'found', role: 'status' }); let later;
  const box = h('input', { type: 'search', class: 'ask-for', placeholder: 'Search the lessons', 'aria-label': 'Search the lessons', autocomplete: 'off', enterkeyhint: 'search', oninput: () => { wanted = box.value; clearTimeout(later); later = setTimeout(fill, 140); }, onkeydown: e => { if (e.key === 'Enter') box.blur(); } }); box.value = wanted;
  const fill = () => { const q = plain(wanted).trim(), list = (q ? search(wanted) : lib.lessons).filter(s => (!only || s.field === only) && !(fresh && me.seen[s.id])); near.disconnect(); found.textContent = list.length ? `${list.length} ${list.length === 1 ? 'lesson' : 'lessons'}` : 'No lesson mentions that.'; wall.replaceChildren(...list.map(s => tile(s, () => openIt(s, list)))); };
  view.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Library'), pick, box, chips, found, wall)); fill();
}
function yours() {
  drawTabs(); undress(); scrollTo(0, 0); near.disconnect();
  const kept = Object.keys(me.saved).map(id => byId.get(id)).filter(Boolean).sort((a, b) => me.saved[b.id].at - me.saved[a.id].at), back = due(), known = lib.lessons.filter(s => me.seen[s.id]), file = h('input', { type: 'file', accept: 'application/json', hidden: true, onchange: restore });
  view.replaceChildren(h('div', { class: 'page' }, h('h1', {}, 'Yours'), h('p', { class: 'idea' }, known.length ? `You have learned ${known.length} of ${lib.lessons.length} ideas.` : `There are ${lib.lessons.length} ideas here, and you have not finished one yet.`),
    back.length ? btn(`Answer ${back.length} from earlier`, () => review(back), 'b f') : null, known.length > 2 ? btn(`Test yourself on ${Math.min(5, known.length)} you have learned`, () => review(known.map(s => [Math.random(), s]).sort((a, b) => a[0] - b[0]).slice(0, 5).map(x => x[1]))) : null,
    h('section', { class: 'block' }, h('h2', {}, 'Kept'), kept.length ? h('ul', { class: 'rows' }, kept.map(s => h('li', {}, h('button', { type: 'button', onclick: () => openIt(s) }, h('strong', {}, s.title), h('small', {}, s.name)), h('button', { type: 'button', class: 'small', onclick: () => { toggleKeep(s); yours(); } }, 'Remove')))) : h('p', {}, 'Keep a lesson with the ribbon at the top right, and it appears here. The app asks you its questions again after 2, 7, 21 and 60 days, so that it stays with you.')),
    Object.keys(me.notes).some(id => byId.has(id)) ? h('section', { class: 'block' }, h('h2', {}, 'In your own words'), h('ul', { class: 'rows words' }, Object.keys(me.notes).map(id => byId.get(id)).filter(Boolean).map(s => h('li', {}, h('button', { type: 'button', onclick: () => openIt(s) }, h('strong', {}, s.title)), h('p', {}, me.notes[s.id]))))) : null,
    h('section', { class: 'block' }, h('h2', {}, 'What you want more of'), h('ul', { class: 'rows' }, [...new Set(lib.lessons.map(s => s.field))].map(f => { const on = (me.taste[f] || 0) > 3; return h('li', {}, h('span', {}, h('strong', {}, lib.fields[f]), h('small', {}, tally(lib.lessons.filter(s => s.field === f).map(s => s.id)))), h('button', { type: 'button', class: 'small', 'aria-pressed': String(on), 'aria-label': `More ${lib.fields[f]}`, onclick: () => { me.taste[f] = on ? 0 : 6; keep(); const y = scrollY; yours(); scrollTo(0, y); } }, on ? 'More, please' : 'Usual amount')); }))),
    h('section', { class: 'block' }, h('h2', {}, 'Your other phone'), h('p', {}, 'Move what you have learned and kept with a backup file.'), btn('Save a backup', backup), btn('Load a backup', () => file.click()), file), h('section', { class: 'block' }, btn('Lock this phone', async () => { await forget(); location.reload(); }))));
}
function review(list, n = 0, knew = 0) {
  const s = list[n]; if (!s) { tab = 'yours'; yours(); return toast(`You knew ${knew} of ${list.length}`); } tabs.hidden = true; dress(document.documentElement, s); bar(s); near.disconnect(); scrollTo(0, 0);
  // Only a question that was due moves on when it is known. One that is not known comes back in two days, kept or not.
  const go = btn(n + 1 < list.length ? 'Next question' : 'Finish', () => review(list, n + 1, knew + ok), 'b f'); go.hidden = true; let ok = 0;
  const q = s.check[(me.saved[s.id]?.step || 0) % s.check.length], done = yes => { ok = +yes; go.hidden = false; const r = me.saved[s.id], was = r?.next && r.next <= Date.now();
    if (!yes) me.saved[s.id] = { at: Date.now(), ...r, step: 0, next: Date.now() + REVIEW[0] * DAY }; else if (was) { r.step++; r.next = r.step < REVIEW.length ? Date.now() + REVIEW[r.step] * DAY : null; } keep(); toast(!yes ? 'Back in 2 days' : was ? (r.next ? `Back in ${REVIEW[r.step]} days` : 'You know this one now') : 'Right'); };
  view.replaceChildren(h('div', { class: 'page ask-page' }, scene(s, { sway: 5, pad: { t: 30, r: 40, b: 8, l: 40 } }), h('p', { class: 'small' }, `Question ${n + 1} of ${list.length}. ${s.title}`), ask(q, null, done), me.notes[s.id] && h('p', { class: 'small' }, `You wrote: ${me.notes[s.id]}`), go, btn('Open the lesson', () => { tab = 'yours'; openIt(s); }), btn('Stop here', () => { tab = 'yours'; yours(); })));
}
function backup() { const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(me)], { type: 'application/json' })), download: `commonplace-${dayKey()}.json` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
async function restore(e) {
  try { const d = JSON.parse(await e.target.files[0].text()); if (!d || typeof d.seen !== 'object' || typeof d.saved !== 'object') throw 0;
    const notes = { ...me.notes }; for (const [id, t] of Object.entries(d.notes || {})) if (typeof t === 'string' && !(notes[id] || '').includes(t)) notes[id] = notes[id] ? `${notes[id]}\n\n${t}` : t; // two different notes are both kept
    me = { ...me, notes, seen: { ...me.seen, ...(d.v === 3 ? d.seen : {}) }, right: { ...me.right, ...d.right }, saved: { ...me.saved, ...d.saved }, taste: { ...me.taste, ...d.taste }, days: [...new Set([...me.days, ...(d.days || [])])].sort() }; keep(); yours(); toast('Backup loaded'); } catch { toast('That file is not a Commonplace backup'); }
}

// ---------- start ----------
function lock(message) {
  tabs.hidden = true; const pass = h('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Password', placeholder: 'Password', required: true }), err = h('p', { class: 'err', role: 'alert' }, message || ''), go = h('button', { type: 'submit', class: 'b f' }, 'Unlock'), c = h('canvas', { class: 'scene', 'aria-hidden': 'true' });
  view.replaceChildren(dress(h('form', { class: 'lock', onsubmit: async e => { e.preventDefault(); go.disabled = true; go.textContent = 'Unlocking'; err.textContent = '';
    try { await load(await unlock(pass.value)); begin(); } catch (x) { err.textContent = x.name === 'OperationError' ? 'That password does not open this library.' : 'The library could not be loaded. Check your connection and try again.'; go.disabled = false; go.textContent = 'Unlock'; pass.select(); } } },
    c, h('h1', {}, 'Commonplace'), h('p', { class: 'idea' }, 'Ideas you can take apart. Your library is locked.'), pass, go, err), { mood: 'sea' })); bar({ mood: 'sea' });
  const w = model(c, { id: 'lock', mood: 'sea', land: 'room' }, { sway: 6, pad: { t: 40, r: 40, b: 10, l: 40 } }); w.size(); w.go('cover', 0); new ResizeObserver(() => w.size()).observe(c); pass.focus();
}
function begin() { navigator.storage?.persist?.(); today(); setTimeout(() => warm([...new Set(todaySet().flatMap(s => s.steps.flatMap(p => [p.pic, p.film, ...(p.uses || [])])).map(n => lib.pics[n]?.f).filter(Boolean))]), 4000); }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
try { const d = await resume(); d ? (await load(d), begin()) : lock(); }
catch (x) { console.error(x); lock(x.name === 'OperationError' ? 'The password has changed. Enter the new one.' : 'The library could not be loaded. Check your connection.'); }
