// A small world drawn on a canvas. Its solids are lit from one side and seen without perspective,
// so the same scene can be walked around, or turn flat and become its own diagram.
// x runs right, y runs away from the reader, z runs up. One unit is about the height of a person.
import { kit } from './kit.js';
const rad = d => d * Math.PI / 180, lerp = (a, b, t) => a + (b - a) * t, now = () => performance.now();
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
const blend = (a, b, t) => typeof b === 'number' ? (typeof a === 'number' ? lerp(a, b, t) : b) : Array.isArray(b) && Array.isArray(a) && a.length === b.length ? b.map((v, i) => blend(a[i], v, t)) : t < .5 && a !== undefined ? a : b;
export const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const css = (c, o = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${o})`;
const mul = (a, b) => [a[0] * b[0] + a[1] * b[4] + a[2] * b[8], a[0] * b[1] + a[1] * b[5] + a[2] * b[9], a[0] * b[2] + a[1] * b[6] + a[2] * b[10], a[0] * b[3] + a[1] * b[7] + a[2] * b[11] + a[3],
  a[4] * b[0] + a[5] * b[4] + a[6] * b[8], a[4] * b[1] + a[5] * b[5] + a[6] * b[9], a[4] * b[2] + a[5] * b[6] + a[6] * b[10], a[4] * b[3] + a[5] * b[7] + a[6] * b[11] + a[7],
  a[8] * b[0] + a[9] * b[4] + a[10] * b[8], a[8] * b[1] + a[9] * b[5] + a[10] * b[9], a[8] * b[2] + a[9] * b[6] + a[10] * b[10], a[8] * b[3] + a[9] * b[7] + a[10] * b[11] + a[11]];
const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const put = (m, p) => [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
const dir = (m, p) => { const v = [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[4] * p[0] + m[5] * p[1] + m[6] * p[2], m[8] * p[0] + m[9] * p[1] + m[10] * p[2]], l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
function own(v) { // where a thing stands: turned about z, then tipped about its own x and rolled about its own y
  const s = v.s, a = rad(v.turn), b = rad(v.tip), c = rad(v.roll), ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  return [(ca * cc - sa * sb * sc) * s, -sa * cb * s, (ca * sc + sa * sb * cc) * s, v.x, (sa * cc + ca * sb * sc) * s, ca * cb * s, (sa * sc - ca * sb * cc) * s, v.y, -cb * sc * s, sb * s, cb * cc * s, v.z];
}
// The lamp stands to the left of the reader, and stays there when the model is turned.
const LAMP = (v => v.map(x => x / Math.hypot(...v)))([-.48, -.5, .78]), FALL = [.5, .38];
const tone = (x, y, z) => clamp(.54 + .46 * Math.max(0, x * LAMP[0] + y * LAMP[1] + z * LAMP[2]) + .12 * Math.max(0, z) + .06 * Math.max(0, x));

export function world(canvas, build, opt = {}) {
  const face = canvas.getContext('2d'), all = [], k = kit(all, opt), states = build(k), still = opt.still;
  const pad = { t: 20, r: 20, b: 20, l: 20, ...opt.pad }; let shade = opt.shade || [30, 34, 44], paper = opt.paper || [255, 255, 255], ink = opt.ink || [20, 24, 32];
  let W = 0, H = 0, D = 1, name = null, st = null, value, from = 0, ms = 0, view = null, was = null, goal = null, spin = 0, spun = 0, raf = 0, nap = 0, born = now(), tick0 = 0, alive = true, items = [], g = face, lay = null, kept = false;
  let cy = 1, sy = 0, ct = 1, sn = 0, K = 40, ox = 0, oy = 0; // the camera, worked out once a frame
  // ---------- the land behind the model: its ground is the page itself, so a model stands on the page ----------
  const sky = opt.sky, far = opt.far, rnd = (i, n = 1) => { const v = Math.sin((i + 1) * 12.9898 * n + (opt.seed || 0) * 7.77) * 43758.5453; return v - Math.floor(v); }, mixed = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  // The sky of the lesson, from top to horizon, and how many of its stars are out. A scene may bring its own: air: ['#top', '#horizon', stars 0 to 1, sun 0 to 1] (rain hides the sun).
  const usual = sky && [...sky, ...(sky[1] < 90 ? mixed(sky, far, .7) : mixed(sky, [255, 255, 255], .42)), sky[1] < 90 ? 1 : 0, 1], airOf = v => v.air && sky ? [...hex(v.air[0]), ...hex(v.air[1]), v.air[2] ?? 0, v.air[3] ?? 1] : usual;
  let place0 = null, place1 = null, placeT = -1e9; const melt = t => place0 && place0 !== place1 ? clamp((t - placeT) / 900) : 1;
  function land(v, time, t) { const q = melt(t); if (q < 1) { scenery(v, time, place0); g.save(); g.globalAlpha = ease(q); scenery(v, time, place1); g.restore(); } else scenery(v, time, place1 || opt.land || 'hills'); }
  function scenery(v, time, drop) {
    if (!sky) return; const full = g.globalAlpha, dark = sky[1] < 90, air = v.air || usual, high = air.slice(0, 3), stars = air[6], y = Math.max((opt.pad?.t || 0) + H * .1, v.gy - Math.sin(rad(v.tilt)) * H * .62), see = W / 62, reef = drop === 'reef', glow = reef ? mixed(paper, [255, 255, 255], dark ? .08 : .4) : air.slice(3, 6), rows = Math.max(1, H / 420);
    if (drop === 'space') { g.fillStyle = css(high); g.fillRect(0, 0, W, H); const q = g.createLinearGradient(0, H * .55, 0, H); q.addColorStop(0, css(paper, 0)); q.addColorStop(1, css(paper)); g.fillStyle = q; g.fillRect(0, 0, W, H); }
    else { const q = g.createLinearGradient(0, 0, 0, Math.max(1, y)); q.addColorStop(0, css(high)); q.addColorStop(1, css(glow)); g.fillStyle = q; g.fillRect(0, 0, W, Math.max(0, y) + 1); }
    if (dark && !reef && drop !== 'room' && stars > .02) for (let i = 0; i < (drop === 'space' ? 420 : 160); i++) { const a = ((rnd(i) * 360 + v.yaw) % 360 + 540) % 360 - 180, x = W / 2 + a * see, yy = rnd(i, 2) * (drop === 'space' ? H * .8 : Math.max(0, y - 8)); if (x > 0 && x < W) { g.fillStyle = css([255, 250, 235], (.25 + rnd(i, 3) * .55) * stars); g.beginPath(); g.arc(x, yy, .5 + rnd(i, 4) * 1.1, 0, 7); g.fill(); } }
    if (drop === 'space' || y < 2) return;
    const at = a => W / 2 + (((a + v.yaw) % 360 + 540) % 360 - 180) * see, sun = at(18 + rnd(1) * 14), R = 20 * rows + rnd(2) * 9;
    if (drop !== 'room' && !reef) { g.fillStyle = css(dark ? [236, 226, 200] : mixed(glow, [255, 250, 232], .75), (dark ? .9 * stars : 1) * air[7]); g.beginPath(); g.arc(sun, y - (38 + rnd(3) * 26) * rows, dark ? R * .6 : R, 0, 7); g.fill();
      if (!dark) for (let i = 0; i < 4; i++) { const x = ((at(i * 90 + rnd(i, 5) * 50) + time * (2 + i)) % (W + 160) + W + 160) % (W + 160) - 80, yy = y - (58 + rnd(i, 6) * 70) * rows, z = (.7 + rnd(i, 7) * .6) * rows; g.fillStyle = css([255, 255, 255], .2 + .3 * air[7]); g.beginPath(); g.roundRect(x - 30 * z, yy, 60 * z, 11 * z, 6 * z); g.roundRect(x - 14 * z, yy - 8 * z, 30 * z, 16 * z, 8 * z); g.fill(); } }
    const layer = (c, f) => { g.fillStyle = css(c); g.beginPath(); g.moveTo(0, y + 1); for (let x = 0; x <= W + 8; x += 8) g.lineTo(x, y - Math.max(0, f((x - W / 2) / see - v.yaw))); g.lineTo(W, y + 1); g.closePath(); g.fill(); }, w = (a, n, o) => Math.sin(rad(a * n + o)), so = (opt.seed || 0) * 40, pale = mixed(far, glow, .5);
    if (drop === 'hills') { layer(pale, a => (26 + 11 * w(a, 3, so) + 7 * w(a, 7, so * 2)) * rows); layer(far, a => (12 + 8 * w(a, 4, so + 90) + 4 * w(a, 11, so)) * rows); }
    else if (drop === 'peaks') { const z = (a, n, o) => Math.abs(((a * n + o) % 60 + 60) % 60 - 30) / 30; layer(pale, a => (14 + 44 * z(a, 2, so) * (.6 + .4 * w(a, 5, so))) * rows); layer(far, a => (6 + 24 * z(a, 3, so + 20)) * rows); }
    else if (reef) { // under water: light from above in slow shafts, weed at the horizon, bubbles
      const q = g.createLinearGradient(0, 0, 0, Math.max(1, y)); q.addColorStop(0, css(sky)); q.addColorStop(.34, css(mixed(paper, [255, 255, 255], dark ? .1 : .45))); q.addColorStop(1, css(mixed(paper, far, dark ? .5 : .85))); g.fillStyle = q; g.fillRect(0, 0, W, Math.max(0, y) + 1); g.save(); g.beginPath(); g.rect(0, 0, W, Math.max(0, y) + 1); g.clip();
      for (let i = 0; i < 8; i++) { const x = at(i * 45 + rnd(i) * 26) + Math.sin(time * .22 + i * 2.1) * 12 * rows, ww = (9 + rnd(i, 2) * 26) * rows, sl = y * (.3 + rnd(i, 3) * .16), qq = g.createLinearGradient(0, 0, 0, y), al = (dark ? .1 : .34) * (.7 + .3 * Math.sin(time * .5 + i * 1.7)); qq.addColorStop(0, css([255, 255, 255], al)); qq.addColorStop(1, css([255, 255, 255], 0)); g.fillStyle = qq; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + ww, 0); g.lineTo(x + ww * 2 - sl, y); g.lineTo(x - ww * .5 - sl, y); g.closePath(); g.fill(); }
      layer(mixed(far, paper, .3), a => (14 + 9 * w(a, 2, so) + 7 * w(a, 5, so + 30)) * rows); g.lineCap = 'round';
      for (let i = 0; i < 44; i++) { const x = at(i * 8.2 + rnd(i, 4) * 6), z = (16 + rnd(i, 5) * 46) * rows, b = Math.sin(time * .55 + i * 1.3) * z * .16; if (x < -30 || x > W + 30) continue; g.strokeStyle = css(mixed(far, ink, .12 + rnd(i, 6) * .16)); g.lineWidth = (2.4 + rnd(i, 7) * 3) * rows; g.beginPath(); g.moveTo(x, y + 2); g.bezierCurveTo(x - b, y - z * .35, x + b * 1.4, y - z * .7, x + b * .6, y - z); g.stroke(); }
      for (let i = 0; i < 12; i++) { const x = at(i * 30 + rnd(i, 8) * 22) + Math.sin(time * 1.1 + i) * 3, yy = y - ((time * (9 + rnd(i, 9) * 10) + rnd(i, 10) * y) % Math.max(1, y)); g.strokeStyle = css([255, 255, 255], .6); g.lineWidth = 1.1; g.beginPath(); g.arc(x, yy, (1.4 + rnd(i, 11) * 2.4) * Math.sqrt(rows), 0, 7); g.stroke(); } g.restore(); }
    else if (drop === 'dunes') { layer(pale, a => (15 + 9 * w(a, 2, so)) * rows); layer(far, a => (7 + 6 * w(a, 3, so + 60)) * rows); }
    else if (drop === 'city') for (const [c, n, hh, t] of [[pale, 72, 62, 8], [far, 60, 34, 9]]) { g.fillStyle = css(c); for (let i = 0; i < n; i++) { const x = at(i * 360 / n), ww = (360 / n) * see * (.62 + rnd(i, t) * .5), z = (12 + rnd(i, t + 1) ** 1.6 * hh) * rows; if (x > -90 && x < W + 90) g.fillRect(x - ww / 2, y - z, ww, z + 1); } }
    else if (drop === 'trees') { layer(pale, a => (13 + 6 * w(a, 5, so)) * rows); for (let i = 0; i < 90; i++) { const x = at(i * 4 + rnd(i, 3) * 3), z = (8 + rnd(i, 4) * 9) * rows; if (x < -20 || x > W + 20) continue; g.fillStyle = css(far); g.beginPath(); g.ellipse(x, y - z * .9, z * .62, z, 0, 0, 7); g.fill(); } }
    else if (drop === 'sea') { g.fillStyle = css(far); for (let i = 0; i < 34; i++) { const x = at(i * 10.6), d = rnd(i, 3), yy = y + 5 + d * d * (H - y) * .55; if (x > -40 && x < W + 40) { g.globalAlpha = full * .5 * (1 - d * .7); g.fillRect(x, yy, (12 + d * 26) * rows, 1.4); } } g.globalAlpha = full; g.fillStyle = css(pale); const x = at(-20 - rnd(4) * 20); g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - 17 * rows); g.lineTo(x + 11 * rows, y - 2); g.lineTo(x - 5 * rows, y - 2); g.closePath(); g.fill(); }
    else if (drop === 'room') { g.fillStyle = css(far); g.fillRect(0, y - 5, W, 6); for (const [a, ww, hh] of [[-34, 58, 74], [30, 74, 52], [92, 50, 60], [160, 80, 60], [-100, 66, 80]]) { const x = at(a); g.fillStyle = css(pale); g.fillRect(x - ww * rows / 2, y - (34 + hh) * rows, ww * rows, hh * rows); g.fillStyle = css(glow); g.fillRect(x - (ww - 9) * rows / 2, y - (34 + hh - 4.5) * rows, (ww - 9) * rows, (hh - 9) * rows); } }
    g.fillStyle = css(paper); if (drop !== 'sea') g.fillRect(0, y, W, H - y); else { g.globalCompositeOperation = 'destination-over'; g.fillRect(0, y, W, H - y); g.globalCompositeOperation = 'source-over'; }
    if (!dark) { const q = g.createLinearGradient(0, y, 0, y + 70 * rows); q.addColorStop(0, css(mixed(paper, glow, .5), drop === 'sea' ? 0 : 1)); q.addColorStop(1, css(paper, 0)); g.fillStyle = q; g.fillRect(0, y, W, 70 * rows); }
  }
  const aim = v => { const a = rad(v.yaw), t = rad(v.tilt); cy = Math.cos(a); sy = Math.sin(a); ct = Math.cos(t); sn = Math.sin(t); K = v.K; ox = v.ox; oy = v.oy; };
  const eye = p => { const X = p[0] * cy - p[1] * sy, Y = p[0] * sy + p[1] * cy; return [ox + X * K, oy - (p[2] * ct + Y * sn) * K]; };
  const turned = n => [n[0] * cy - n[1] * sy, n[0] * sy + n[1] * cy, n[2]];
  const lit = (c, f) => { return [0, 1, 2].map(i => lerp(lerp(c[i] * .44, shade[i], .26), Math.min(255, c[i] * 1.03 + 6), f)); };

  // ---------- from things to pictures ----------
  const span = it => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of it.S) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } it.x0 = x0; it.y0 = y0; it.x1 = x1; it.y1 = y1; return it; };
  const bounds = (it, pts) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of pts) for (let i = 0; i < 3; i++) { if (p[i] < lo[i]) lo[i] = p[i]; if (p[i] > hi[i]) hi[i] = p[i]; } it.lo = lo; it.hi = hi; return it; };
  function walk(n, M, q, out, key) {
    if (opt.plain && n.kind === 'label') return; // small pictures go without words
    const v = n[key], o = q.o * v.o; if (o < .012 || v.s < .002) return;
    const at = key === 'now' && n.fx ? { ...v, x: v.x + (n.fx.x || 0), y: v.y + (n.fx.y || 0), z: v.z + (n.fx.z || 0), turn: v.turn + (n.fx.turn || 0), tip: v.tip + (n.fx.tip || 0), roll: v.roll + (n.fx.roll || 0), s: v.s * (n.fx.s ?? 1) } : v;
    const m = mul(M, own(at)), c = v.c === '@' || !v.c ? q.c : v.c, floor = n.floor ?? q.floor, tap = n.tap ? n : q.tap, nofit = q.nofit || n.fit === false, mute = q.mute || n.shadow === false, over = q.over || n.over;
    const base = { n, o, floor, tap, nofit, mute, over };
    if (n.kids) { const to = n.unit ? [] : out; for (const kid of n.kids) walk(kid, m, { o, c, floor, tap, nofit, mute, over }, to, key);
      if (n.unit && to.length) { const it = { ...base, kind: 'unit', parts: to, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], S: [] }; for (const p of to) { for (let i = 0; i < 3; i++) { it.lo[i] = Math.min(it.lo[i], p.lo[i]); it.hi[i] = Math.max(it.hi[i], p.hi[i]); } it.S.push([p.x0, p.y0], [p.x1, p.y1]); } out.push(span(it)); } return; }
    const col = Array.isArray(c) ? c : [200, 200, 200], s = Math.hypot(m[0], m[4], m[8]), it = { ...base, kind: n.kind, c: col, m, v };
    if (n.kind === 'mesh') { it.geo = n.shape(v); it.V = it.geo.v.map(p => put(m, p)); it.S = it.V.map(eye); bounds(it, it.V); }
    else if (n.kind === 'round') {
      const G = n.shape(v), a = put(m, G.at), u = dir(m, G.u); it.rings = G.p.map(([t, r]) => [[a[0] + u[0] * t * s, a[1] + u[1] * t * s, a[2] + u[2] * t * s], r * s]); it.u = u; it.caps = G.caps;
      const pts = []; for (const [p, r] of it.rings) for (const i of [0, 1, 2]) { const e = r * Math.sqrt(Math.max(0, 1 - u[i] * u[i])), a1 = [...p], a2 = [...p]; a1[i] += e; a2[i] -= e; pts.push(a1, a2); }
      bounds(it, pts); it.S = it.rings.flatMap(([p, r]) => { const [x, y] = eye(p), e = r * K; return [[x - e, y - e], [x + e, y + e]]; });
      if (Math.abs(u[2]) > .99) it.S = it.rings.flatMap(([p, r]) => { const [x, y] = eye(p), e = r * K; return [[x - e, y - e * sn], [x + e, y + e * sn]]; }); }
    else if (n.kind === 'ball') { it.at = put(m, [0, 0, 0]); it.r = v.r * s; it.long = n.long && { u: dir(m, n.long), a: v.a * s }; const R = Math.max(it.r, it.long?.a || 0), [x, y] = eye(it.at); it.lo = it.at.map(p => p - R); it.hi = it.at.map(p => p + R); it.S = [[x - R * K, y - R * K], [x + R * K, y + R * K]]; }
    else if (n.kind === 'globe') { it.at = put(m, [0, 0, 0]); it.r = v.r * s; const [x, y] = eye(it.at), R = it.r; it.lo = it.at.map(p => p - R); it.hi = it.at.map(p => p + R); it.S = [[x - R * K, y - R * K], [x + R * K, y + R * K]]; }
    else if (n.kind === 'land') { it.V = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [[a * v.w / 2, b * v.d / 2, 0], [a * v.w / 2, b * v.d / 2, v.h]]).map(p => put(m, p)); it.S = it.V.map(eye); bounds(it, it.V); }
    else if (n.kind === 'wire') { it.V = v.p.map(p => put(m, p)); it.S = it.V.map(eye); bounds(it, it.V); }
    else if (n.kind === 'sheet') { it.V = v.p.map(p => put(m, p)); it.S = it.V.map(eye); bounds(it, it.V); }
    else if (n.kind === 'label') { it.at = put(m, [0, 0, 0]); it.S = [eye(it.at)]; bounds(it, [it.at]); it.over = true; }
    out.push(span(it));
  }
  const first = (a, b) => { // is a painted before b?
    const e = 2e-3, c = [-ct * sy, -ct * cy, sn];
    for (const i of [2, 0, 1]) { if (Math.abs(c[i]) < .02) continue; if (a.hi[i] <= b.lo[i] + e) return c[i] > 0; if (b.hi[i] <= a.lo[i] + e) return c[i] < 0; }
    let d = 0; for (let i = 0; i < 3; i++) d += (a.lo[i] + a.hi[i] - b.lo[i] - b.hi[i]) * c[i]; return d < 0;
  };
  function sorted(list) {
    const n = list.length, pre = list.map(() => []), out = [], done = new Uint8Array(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const a = list[i], b = list[j]; if (a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0) continue; first(a, b) ? pre[j].push(i) : pre[i].push(j); }
    const visit = i => { if (done[i]) return; done[i] = 1; for (const j of pre[i]) visit(j); out.push(list[i]); }; for (let i = 0; i < n; i++) visit(i); return out;
  }

  // ---------- drawing ----------
  const path = pts => { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); };
  const area = pts => { let a = 0; for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
  function mark(d, m, c, o) { // something printed on a face: a shape, words or a picture
    const n = d.n ? dir(m, d.n) : null, col = d.c === '@' ? c : d.c, N = n && turned(n); if (N && N[2] * sn - N[1] * ct < .015) return;
    const f = d.glow ? 1 : N ? tone(...N) : .9, ink2 = css(d.glow ? col : lit(col || [255, 255, 255], f), o * (d.o ?? 1));
    if (d.p) { const S = d.p.map(p => eye(put(m, p))); if (d.line) { g.beginPath(); S.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); if (d.shut) g.closePath(); g.strokeStyle = ink2; g.lineWidth = Math.max(.6, d.line * K * Math.hypot(m[0], m[4], m[8])); g.lineJoin = g.lineCap = 'round'; g.stroke(); return; } if (!n && area(S) > -.01) return; path(S); g.fillStyle = ink2; g.fill(); return; }
    const a = eye(put(m, d.at)), b = eye(put(m, d.at.map((x, i) => x + d.u[i]))), e = eye(put(m, d.at.map((x, i) => x + d.v[i])));
    g.save(); g.transform(b[0] - a[0], b[1] - a[1], a[0] - e[0], a[1] - e[1], a[0], a[1]);
    if (d.t != null) { const z = d.size; g.scale(z / 40, z / 40); g.font = `${d.w || 700} 40px ${opt.font || 'sans-serif'}`; g.textAlign = d.al || 'center'; g.textBaseline = 'middle'; g.fillStyle = ink2; g.fillText(typeof d.t === 'function' ? d.t() : d.t, 0, 2); }
    else if (d.img) { const im = d.img.getContext ? d.img : k.image(d.img); if (im) { const [ww, hh] = [im.naturalWidth || im.width, im.naturalHeight || im.height], [fx, fy, z] = d.at2 || [.5, .5, 1], r = d.w / d.h, cw = Math.min(ww, hh * r) / z, ch = cw / r, x = clamp(ww * fx - cw / 2, 0, ww - cw), y = clamp(hh * fy - ch / 2, 0, hh - ch); g.globalAlpha = o; g.drawImage(im, x, y, cw, ch, -d.w / 2, -d.h / 2, d.w, d.h); if (f < .8 && !d.clear) { g.fillStyle = css(shade, (.86 - f) * .8); g.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); } } else { g.fillStyle = css(lit([190, 190, 186], f), o); g.fillRect(-d.w / 2, -d.h / 2, d.w, d.h); } }
    g.restore();
  }
  function frustum(a, ra, b, rb, u, c, o) { // one stretch of a turned part, with a smooth side
    const U = turned(u), sx = U[0], up = U[2] * ct + U[1] * sn, w = U[2] * sn - U[1] * ct, q = Math.hypot(sx, up), m = Math.abs(w), A = eye(a), B = eye(b), R0 = ra * K, R1 = rb * K, d = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), phi = q > 1e-4 ? Math.atan2(-up, sx) : 0;
    g.beginPath(); const cosb = d > 1e-3 ? (R0 - R1) * m / d : 2;
    if (Math.abs(cosb) >= 1) { const [p, r] = R0 >= R1 ? [A, R0] : [B, R1]; g.ellipse(p[0], p[1], r * m, r, phi, 0, Math.PI * 2); }
    else { const t = Math.acos(clamp(cosb, -1, 1)); g.ellipse(A[0], A[1], R0 * m, R0, phi, t, 2 * Math.PI - t); g.ellipse(B[0], B[1], R1 * m, R1, phi, -t, t); g.closePath(); }
    const vx = -Math.sin(phi), vy = Math.cos(phi), P = [vx, -vy * sn, -vy * ct], F = [-w * U[0], -ct - w * U[1], sn - w * U[2]], fl = Math.hypot(...F) || 1, sl = len > 1e-6 ? (ra - rb) / len : 0, ql = Math.hypot(1, sl), R = Math.max(R0, R1), mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    const gr = g.createLinearGradient(mx - vx * R, my - vy * R, mx + vx * R, my + vy * R);
    for (const x of [-1, -.7, -.35, 0, .35, .7, 1]) { const y = Math.sqrt(1 - x * x); gr.addColorStop((x + 1) / 2, css(lit(c, tone(...[0, 1, 2].map(i => (P[i] * x + F[i] / fl * y + U[i] * sl) / ql))), o)); }
    g.fillStyle = gr; g.fill();
  }
  function disc(p, r, u, c, o) { const U = turned(u), up = U[2] * ct + U[1] * sn, w = U[2] * sn - U[1] * ct, [x, y] = eye(p); g.beginPath(); g.ellipse(x, y, r * K * Math.abs(w), r * K, Math.atan2(-up, U[0]), 0, Math.PI * 2); g.fillStyle = css(lit(c, tone(...(w < 0 ? U.map(v => -v) : U))), o); g.fill(); }
  // People are many and all alike. One of each colour and size is drawn, and then printed wherever it stands.
  const stamps = new Map(), falls = new Map(); let fresh = 0;
  function stamp(it) {
    const [body, head] = it.parts; if (!head || body.u[2] < .9995) return false; const key = `${sn.toFixed(4)}|${(head.r * K).toFixed(2)}|${body.c.map(x => x >> 2)}`; let s = stamps.get(key);
    if (!s) { if (++fresh > 12) return false; const c = document.createElement('canvas'), was = g; c.width = Math.ceil((it.x1 - it.x0 + 4) * D); c.height = Math.ceil((it.y1 - it.y0 + 4) * D); g = c.getContext('2d'); g.setTransform(D, 0, 0, D, (2 - it.x0) * D, (2 - it.y0) * D); it.parts.forEach(p => draw({ ...p, o: 1 })); g = was; if (stamps.size > 80) stamps.clear(); stamps.set(key, s = { c, w: c.width / D, h: c.height / D }); }
    g.globalAlpha = it.o; g.drawImage(s.c, it.x0 - 2, it.y0 - 2, s.w, s.h); g.globalAlpha = 1; return true;
  }
  function draw(it) {
    const { c, o, n } = it;
    if (it.kind === 'unit') { if (!(n.stamp && stamp(it))) (n.unit === 'stack' ? it.parts : sorted(it.parts)).forEach(draw); return; }
    if (it.kind === 'shade') { g.save(); if (it.clip) { path(it.clip); g.clip(); } g.fillStyle = css(shade, .2); g.fill(it.path); g.restore(); return; }
    if (it.kind === 'mesh') {
      if (!n.bare) it.geo.f.forEach((f, i) => { const S = f.map(j => it.S[j]); if (area(S) > -.02) return; const col = lit(c, tone(...turned(dir(it.m, it.geo.n[i])))); path(S); g.fillStyle = css(col, o); g.fill(); if (o > .97) { g.strokeStyle = css(col.map(x => Math.min(255, x + 5))); g.lineWidth = .7; g.lineJoin = 'round'; g.stroke(); } });
      n.marks?.forEach(d => mark(typeof d === 'function' ? d(it.v) : d, it.m, c, o)); return; }
    if (it.kind === 'round') {
      const w = turned(it.u), near = w[2] * sn - w[1] * ct, R = near >= 0 ? it.rings : [...it.rings].reverse(), u = near >= 0 ? it.u : it.u.map(x => -x);
      for (let i = 0; i < R.length; i++) { const [p, r] = R[i], nx = R[i + 1]; if (nx && Math.hypot(nx[0][0] - p[0], nx[0][1] - p[1], nx[0][2] - p[2]) > 1e-5) frustum(p, r, nx[0], nx[1], u, c, o); if (r > 1e-4 && (!nx || nx[1] < r && Math.hypot(nx[0][0] - p[0], nx[0][1] - p[1], nx[0][2] - p[2]) < 1e-5)) disc(p, r, u, it.v.c2 || c, o); }
      n.marks?.forEach(d => mark(typeof d === 'function' ? d(it.v) : d, it.m, c, o)); return; }
    if (it.kind === 'ball') {
      const [x, y] = eye(it.at), r = it.r * K, lx = LAMP[0], ly = -(LAMP[2] * ct + LAMP[1] * sn); g.save(); g.translate(x, y);
      if (it.long) { const U = turned(it.long.u), up = U[2] * ct + U[1] * sn, w = Math.abs(U[2] * sn - U[1] * ct), a = it.long.a * K; g.rotate(Math.atan2(-up, U[0])); g.scale(Math.hypot(a * Math.hypot(U[0], up), r * w) / r, 1); g.rotate(-Math.atan2(-up, U[0])); }
      const gr = g.createRadialGradient(lx * r * .5, ly * r * .5, r * .05, 0, 0, r); gr.addColorStop(0, css(lit(c, 1.04), o)); gr.addColorStop(.55, css(lit(c, .86), o)); gr.addColorStop(1, css(lit(c, .56), o)); g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fillStyle = n.glow ? css(c, o) : gr; g.fill(); g.restore(); return; }
    if (it.kind === 'land') { // two pictures of the same coasts: the cliffs in shade, then the ground above them
      for (const [z, f] of [[0, .5], [.5, .5], [1, tone(0, 0, 1)]]) { g.beginPath(); for (const p of n.polys) { p.forEach(([x, y], i) => { const q = eye(put(it.m, [x, y, z * it.v.h])); i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]); }); g.closePath(); } g.fillStyle = css(lit(c, f), o); g.fill('evenodd'); } return; }
    if (it.kind === 'globe') {
      const [x, y] = eye(it.at), r = it.r * K, V = [-ct * sy, -ct * cy, sn], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(q => q / l); }, on = d => eye(d.map((q, i) => it.at[i] + q * it.r));
      const disk = () => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); }; g.save(); g.globalAlpha = o; disk(); g.fillStyle = css(lit(c, 1)); g.fill(); g.beginPath();
      for (const p of n.polys) { const D = p.map(q => dir(it.m, q)), F = D.map(d => dot(d, V)), N = p.length, ring = P => { P.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); }; if (F.every(f => f <= 0)) continue; if (F.every(f => f > 0)) { ring(D.map(on)); continue; }
        // the coast is cut at the rim; the pieces are joined along the rim, always with the land on the right
        const cut = (i, j) => on(unit(D[i].map((q, e) => q + (D[j][e] - q) * F[i] / (F[i] - F[j])))), s0 = F.findIndex((f, i) => f <= 0 && F[(i + 1) % N] > 0), runs = []; let run;
        for (let e = 0; e < N; e++) { const i = (s0 + e) % N, j = (i + 1) % N; if (F[i] <= 0 && F[j] > 0) run = [cut(i, j)]; if (F[j] > 0) run.push(on(D[j])); else if (F[i] > 0) { run.push(cut(i, j)); runs.push(run); } }
        const at = q => Math.atan2(q[1] - y, q[0] - x), far = (a, b) => ((b - a) % 6.283185 + 6.283185) % 6.283185;
        while (runs.length) { const start = runs.shift(); let now2 = start; start.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); for (let guard = 0; guard < 40; guard++) { const a = at(now2.at(-1)), next = [start, ...runs].reduce((m, r) => far(a, at(r[0])) < far(a, at(m[0])) ? r : m); g.arc(x, y, r, a, a + far(a, at(next[0]))); if (next === start) break; runs.splice(runs.indexOf(next), 1); next.forEach(q => g.lineTo(q[0], q[1])); now2 = next; } g.closePath(); } } g.fillStyle = css(lit(it.v.c2 || [131, 147, 79], 1)); g.fill('evenodd');
      for (const q of n.spots || []) { const A = rad(q.lon), B = rad(q.lat), d = dir(it.m, [Math.cos(B) * Math.cos(A), Math.cos(B) * Math.sin(A), Math.sin(B)]); if (dot(d, V) < .05) continue; const [a, b] = on(d); g.beginPath(); g.arc(a, b, q.r || 4, 0, 7); g.fillStyle = css(q.c || [196, 85, 59]); g.fill(); g.lineWidth = 1.5; g.strokeStyle = css([255, 255, 255]); g.stroke(); }
      if (it.v.sun) { const S = unit(it.v.sun), f = dot(S, V), e1 = unit([S[1] * V[2] - S[2] * V[1], S[2] * V[0] - S[0] * V[2], S[0] * V[1] - S[1] * V[0]]), w = unit(V.map((q, i) => q - S[i] * f)), u = unit(S.map((q, i) => q - V[i] * f)), P = []; for (let i = 0; i <= 24; i++) { const t = i / 24 * Math.PI; P.push(on(e1.map((q, j) => q * Math.cos(t) + w[j] * Math.sin(t)))); } for (let i = 0; i <= 24; i++) { const t = i / 24 * Math.PI; P.push(on(e1.map((q, j) => -q * Math.cos(t) - u[j] * Math.sin(t)))); } path(P); g.fillStyle = css(shade, .62); g.fill(); }
      const gr = g.createRadialGradient(x - r * .38, y - r * .5, r * .1, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.2)'); gr.addColorStop(.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, css(shade, it.v.sun ? .2 : .42)); disk(); g.fillStyle = gr; g.fill(); g.restore(); return; }
    if (it.kind === 'sheet') { path(it.S); g.fillStyle = css(n.lit === false ? c : lit(c, .96), o); g.fill(); return; }
    if (it.kind === 'wire') {
      const S = it.S, tr = clamp(it.v.trim ?? 1); if (tr <= .001) return; let P = S;
      if (tr < 1) { const L = S.slice(1).map((p, i) => Math.hypot(p[0] - S[i][0], p[1] - S[i][1])), T = L.reduce((a, b) => a + b, 0) * tr; let run = 0; P = [S[0]]; for (let i = 0; i < L.length; i++) { if (run + L[i] >= T) { const f = L[i] ? (T - run) / L[i] : 0; P.push([lerp(S[i][0], S[i + 1][0], f), lerp(S[i][1], S[i + 1][1], f)]); break; } P.push(S[i + 1]); run += L[i]; } }
      if (it.v.w2 !== undefined) { // an arm, a root, a tail: thick at its start, thin at its end, round in the light, with suckers on one side if it has any
        const m = P.length - 1, f = K * Math.hypot(it.m[0], it.m[4], it.m[8]), R = i => lerp(it.v.w, it.v.w2, i / m) * f, run = (col, wide, off) => { g.strokeStyle = css(col, o); for (let i = 0; i < m; i++) { const r = (R(i) + R(i + 1)) / 2; g.lineWidth = Math.max(.7, r * wide); g.beginPath(); g.moveTo(P[i][0] - off * r, P[i][1] - off * r * 1.15); g.lineTo(P[i + 1][0] - off * r, P[i + 1][1] - off * r * 1.15); g.stroke(); } };
        g.save(); g.lineCap = 'round'; run(lit(c, .3), 1, 0); run(lit(c, .8), .78, .05); run(mixed(lit(c, 1), [255, 255, 255], .2), .2, .2);
        if (it.v.cups) { const pale = mixed(c, [255, 240, 222], .62), deep = lit(c, .15); let run2 = 0; for (let i = 0; i < m; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dy) || 1, r = R(i + .5); while (run2 < l) { const x = P[i][0] + dx * run2 / l - dy / l * it.v.cups * r * .3, y = P[i][1] + dy * run2 / l + dx / l * it.v.cups * r * .3; g.fillStyle = css(pale, o); g.beginPath(); g.arc(x, y, Math.max(.6, r * .15), 0, 7); g.fill(); if (r > 9) { g.fillStyle = css(deep, o * .55); g.beginPath(); g.arc(x, y, r * .06, 0, 7); g.fill(); } run2 += Math.max(2.2, r * .42); } run2 -= l; } }
        g.restore(); return; }
      const w = n.thick ? it.v.w * K * Math.hypot(it.m[0], it.m[4], it.m[8]) : it.v.w; g.save(); g.strokeStyle = g.fillStyle = css(c, o); g.lineWidth = w; g.lineCap = n.dash ? 'butt' : 'round'; g.lineJoin = 'round';
      const e = P.at(-1), b = P.findLast(p => Math.hypot(p[0] - e[0], p[1] - e[1]) > 6) || P[0], a = Math.atan2(e[1] - b[1], e[0] - b[0]), h = n.head ? Math.max(7, w * 3.1) : 0;
      if (n.dash) { g.setLineDash(n.dash === true ? [8, 7] : n.dash); if (n.flow && !opt.calm && !still) g.lineDashOffset = -(now() - born) / 1000 * n.flow; }
      g.beginPath(); P.forEach((p, i) => i ? g.lineTo(...(i === P.length - 1 && h ? [e[0] - Math.cos(a) * h * .7, e[1] - Math.sin(a) * h * .7] : p)) : g.moveTo(...p)); g.stroke(); g.setLineDash([]);
      if (h) { g.translate(...e); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.lineTo(-h, h * .56); g.lineTo(-h, -h * .56); g.closePath(); g.fill(); } g.restore(); return; }
    if (it.kind === 'label') {
      const [x, y] = eye(it.at), px = it.v.px, t = String(typeof n.text === 'function' ? n.text(it.v.n) : it.v.t ?? n.text).split('\n'); g.save(); g.globalAlpha = o; g.font = `${n.fw || 650} ${px}px ${opt.font || 'sans-serif'}`; g.textAlign = n.al || 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      const col = n.c0 ? c : ink; if (n.pill) { const w = Math.max(...t.map(s => g.measureText(s).width)) + px * 1.1, hh = px * (.57 + 1.18 * t.length); g.fillStyle = css(c); g.beginPath(); g.roundRect(x + it.v.dx - w / 2, y + it.v.dy - hh / 2 - 1, w, hh, 5); g.fill(); if (it.tap) Object.assign(it, { x0: x + it.v.dx - w / 2, x1: x + it.v.dx + w / 2, y0: y + it.v.dy - hh / 2, y1: y + it.v.dy + hh / 2 }); } t.forEach((s, i) => { const yy = y + it.v.dy + (i - (t.length - 1) / 2) * px * 1.18; if (n.pill) { const pale = c[0] * .3 + c[1] * .59 + c[2] * .11 > 140, light = paper[1] > 128; g.fillStyle = css(n.pill !== true ? k.paint(n.pill) : pale ? light ? k.paint('ink') : paper : light ? paper : k.paint('cream')); } else { g.strokeStyle = css(paper, .92); g.lineWidth = px * .34; g.strokeText(s, x + it.v.dx, yy); g.fillStyle = css(col); } g.fillText(s, x + it.v.dx, yy); }); g.restore(); }
  }
  // Shadows fall on the ground, or on whatever a thing was put on. All that fall on one floor are filled together, so they never add up.
  function shadows(list) {
    const by = new Map(), P = (x, y, z, f) => { const h = z - f, X = x * cy - y * sy + FALL[0] * h, Y = x * sy + y * cy + FALL[1] * h; return [ox + X * K, oy - (f * ct + Y * sn) * K]; };
    const hull = pts => { pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = L => { const h = []; for (const p of L) { while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (p[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (p[0] - h.at(-2)[0]) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(pts), ...half([...pts].reverse())]; };
    const add = it => { if (it.n.stamp && it.parts?.length > 1 && it.parts[0].u[2] > .9995) { // the shadow of somebody who stands upright is the same everywhere
        if (it.mute || it.over || it.o < .5) return; const fl = it.floor, f = fl ? fl.top ?? 0 : 0, p = it.parts[0].rings[0][0], b = P(p[0], p[1], f, f), key = `${sn.toFixed(4)}|${(it.parts[1].r * K).toFixed(2)}|${((p[2] - f) * K).toFixed(1)}`; let q = falls.get(key);
        if (!q) { const mine = by.get(fl)?.length || 0; it.parts.forEach(add); const got = (by.get(fl) || []).splice(mine); if (falls.size > 80) falls.clear(); falls.set(key, q = got.map(h => h.map(([x, y]) => [x - b[0], y - b[1]]))); }
        if (!by.has(fl)) by.set(fl, []); for (const h of q) by.get(fl).push(h.map(([x, y]) => [x + b[0], y + b[1]])); return; }
      if (it.parts) return it.parts.forEach(add); if (it.mute || it.over || it.o < .5 || !['mesh', 'round', 'ball', 'globe'].includes(it.kind)) return; const fl = it.floor, f = fl ? fl.top ?? 0 : 0; if (it.hi[2] - f < .06) return; let pts;
      if (it.kind === 'mesh') pts = it.V.map(p => P(p[0], p[1], p[2], f));
      else if (it.kind === 'ball' || it.kind === 'globe') { const R = it.long ? (it.r + it.long.a) / 2 : it.r; pts = Array.from({ length: 14 }, (_, i) => { const a = i / 14 * Math.PI * 2; return P(it.at[0] + Math.cos(a) * R, it.at[1] + Math.sin(a) * R, it.at[2], f); }); }
      else { const u = it.u, e1 = Math.abs(u[2]) > .9 ? [1, 0, 0] : [-u[1], u[0], 0], l = Math.hypot(...e1), a = e1.map(x => x / l), b = [u[1] * a[2] - u[2] * a[1], u[2] * a[0] - u[0] * a[2], u[0] * a[1] - u[1] * a[0]]; pts = it.rings.flatMap(([p, r]) => Array.from({ length: 12 }, (_, i) => { const t = i / 12 * Math.PI * 2, x = Math.cos(t) * r, y = Math.sin(t) * r; return P(p[0] + a[0] * x + b[0] * y, p[1] + a[1] * x + b[1] * y, p[2] + a[2] * x + b[2] * y, f); })); }
      if (!by.has(fl)) by.set(fl, []); by.get(fl).push(hull(pts)); };
    list.forEach(add); const out = [];
    for (const [fl, hs] of by) { const p = new Path2D(), f = fl ? fl.top ?? 0 : 0; for (const h of hs) { h.forEach((q, i) => i ? p.lineTo(...q) : p.moveTo(...q)); p.closePath(); } const E = 1e7; out.push({ kind: 'shade', path: p, clip: fl?.edge?.map(q => eye(q)), n: {}, lo: [-E, -E, f], hi: [E, E, f], x0: -E, y0: -E, x1: E, y1: E }); }
    return out;
  }

  // ---------- the camera finds its own distance: everything that matters is in view, at any screen size ----------
  function frame(v, key) {
    const list = [], keep = [cy, sy, ct, sn, K, ox, oy]; aim({ ...v, K: 1, ox: 0, oy: 0 }); all.filter(n => !n.up).forEach(n => walk(n, ONE, { o: 1, c: null }, list, key));
    let L = list.filter(i => !i.nofit); if (v.on) { const on = new Set([v.on].flat(9)), has = n => n && (on.has(n) || has(n.up)); L = list.filter(i => has(i.n)); } if (!L.length) L = list;
    const text = L.filter(i => i.kind === 'label'), body = L.filter(i => i.kind !== 'label'), w0 = W - pad.l - pad.r, h0 = H - pad.t - pad.b; let k0 = 40, box;
    for (let i = 0; i < 5; i++) { box = [1e9, 1e9, -1e9, -1e9]; const see = (a, b, c, d) => { box[0] = Math.min(box[0], a); box[1] = Math.min(box[1], b); box[2] = Math.max(box[2], c); box[3] = Math.max(box[3], d); };
      body.forEach(t => { see(t.x0, t.y0, t.x1, t.y1); if (!t.floor && !t.mute && t.kind !== 'wire' && t.lo[2] > -.05) see(t.x0, t.y0, t.x1 + t.hi[2] * FALL[0] * .55, t.y1); }); if (!v.on && v.w) { const mx = (box[0] + box[2]) / 2; see(mx - v.w / 2, box[1], mx + v.w / 2, box[1]); }
      for (const t of text) { g.font = `650 ${t.v.px}px ${opt.font || 'sans-serif'}`; const s = String(typeof t.n.text === 'function' ? t.n.text(t.v.n) : t.v.t ?? t.n.text).split('\n'), w = Math.max(...s.map(x => g.measureText(x).width)) / k0, hh = s.length * t.v.px * 1.2 / k0, x = t.x0 + t.v.dx / k0 - (t.n.al === 'left' ? 0 : t.n.al === 'right' ? w : w / 2), y = t.y0 + t.v.dy / k0; see(x, y - hh / 2, x + w, y + hh / 2); }
      k0 = Math.min(w0 / Math.max(box[2] - box[0], .5), h0 / Math.max(box[3] - box[1], .5), v.max || 150); }
    [cy, sy, ct, sn, K, ox, oy] = keep; k0 *= v.zoom || 1; const lift = v.sit ? 1 : .5;
    const out = { yaw: v.yaw, tilt: v.tilt, K: k0, ox: pad.l + w0 / 2 - (box[0] + box[2]) / 2 * k0, oy: pad.t + h0 * lift - (box[1] * (1 - lift) + box[3] * lift) * k0 }; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const t of body) { x0 = Math.min(x0, t.lo[0]); x1 = Math.max(x1, t.hi[0]); y0 = Math.min(y0, t.lo[1]); y1 = Math.max(y1, t.hi[1]); }
    const a = rad(v.yaw), mx = (x0 + x1) / 2, my = (y0 + y1) / 2, Y = body.length ? mx * Math.sin(a) + my * Math.cos(a) : 0; out.gy = v.sky != null ? H * v.sky + Math.sin(rad(v.tilt)) * H * .62 : out.oy - Y * Math.sin(rad(v.tilt)) * k0; out.air = airOf(v); return out;
  }
  const LOOK = { yaw: -32, tilt: 30, zoom: 1 };
  function pose(time) {
    all.forEach(n => { n.from = n.now; n.goal = { ...n.base }; n.wait = 0; n.fx = null; });
    const r = typeof st === 'function' ? st(value) : st.pose?.(value); goal = { ...LOOK, ...st.cam, ...(r || {}) };
    const spot = goal.land || opt.land || 'hills'; if (spot !== place1) { place0 = view && !opt.calm && !still ? place1 : null; place1 = spot; placeT = now(); }
    if (!W) return; was = view && { ...view }; goal.at = frame(goal, 'goal'); from = now(); ms = !was || opt.calm || still ? 0 : time ?? goal.ms ?? 1000; if (!still) spun = 0; kick();
  }
  function step(t) {
    raf = 0; if (!alive || !W || !goal) return; const p = ms ? (t - from) / ms : 1e3; let busy = p < 1;
    for (const n of all) { const q = clamp(ms ? (t - from - n.wait) / ms : 1); if (q < 1) busy = true; if (q >= 1) { if (n.now !== n.goal) n.now = n.goal; } else { const e = ease(q), v = {}; for (const key in n.goal) v[key] = n.from[key] === n.goal[key] ? n.goal[key] : blend(n.from[key], n.goal[key], e); n.now = v; } }
    const film = k.film != null, run = st.loop && (film || !opt.calm && !still); if (run) st.loop(film ? k.film : Math.max(0, t - from) / 1000, value, (t - (tick0 || t)) / 1000); tick0 = t;
    if (melt(t) < 1) busy = true;
    spin += (spun - spin) * .16; if (Math.abs(spun - spin) < .05) spin = spun; else busy = true;
    const e = ease(clamp(p)), a = goal.at; view = was && p < 1 ? { yaw: lerp(was.yaw, a.yaw, e), tilt: lerp(was.tilt, a.tilt, e), K: Math.exp(lerp(Math.log(was.K), Math.log(a.K), e)), ox: lerp(was.ox, a.ox, e), oy: lerp(was.oy, a.oy, e), gy: lerp(was.gy, a.gy, e), air: a.air?.map((x, i) => lerp(was.air[i], x, e)) } : { ...a };
    const sway = opt.sway && !opt.calm && !still ? Math.sin((t - born) / 2600) * opt.sway : 0, v = { ...view, yaw: view.yaw + spin + sway };
    if (Math.abs(spin) > 1) { const f = frame({ ...goal, yaw: v.yaw }, 'now'), h = clamp(Math.abs(spin) / 25); v.K = lerp(v.K, Math.min(v.K, f.K), h); v.ox = lerp(v.ox, f.ox, h); v.oy = lerp(v.oy, f.oy, h); }
    const rest = opt.calm || still, move = busy || run && !film || !rest && all.some(n => n.flow && n.now.o > .02), time = rest ? 0 : (t - born) / 1000; aim(v);
    // At rest the finished model is kept as a picture, and only the clouds are drawn again, a few times a second. A slow sway needs half the pictures of a movement.
    if (move || sway || rest || !sky) { kept = false; clear(); land(v, time, t); paint(); }
    else { if (!kept) { lay ??= document.createElement('canvas'); if (lay.width !== canvas.width || lay.height !== canvas.height) { lay.width = canvas.width; lay.height = canvas.height; } g = lay.getContext('2d'); clear(); paint(); g = face; kept = true; } clear(); land(v, time, t); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(lay, 0, 0); }
    if (move) kick(); else if (!rest && (sway || sky)) nap = setTimeout(kick, sway ? 24 : 70);
  }
  const clear = () => { g.setTransform(D, 0, 0, D, 0, 0); g.clearRect(0, 0, W, H); };
  function paint() {
    fresh = 0; const list = []; for (const n of all) { if (n.solidTop) { const m = own(n.now), h = n.now.h ?? n.solidTop; n.top = n.now.z + h * n.now.s; n.edge = n.shape(n.now).top?.map(p => put(m, p)); } }
    all.forEach(n => { if (!n.up) walk(n, ONE, { o: 1, c: null }, list, 'now'); }); const on = list.filter(i => !i.over), over = list.filter(i => i.over);
    items = sorted([...shadows(on), ...on]); items.forEach(draw); over.sort((a, b) => (a.kind === 'label') - (b.kind === 'label')).forEach(draw); items.push(...over);
  }
  const kick = () => { clearTimeout(nap); if (!raf && alive) raf = still ? (step(now()), 0) : requestAnimationFrame(step); };
  k.redraw = () => kick();
  return {
    states, k, get play() { return st?.play; }, get value() { return value; }, get at() { return name; },
    go(to, time) { const next = states[to]; if (!next) throw Error('no state ' + to); if (name === to && time === undefined) return; name = to; st = next; value = st.play ? st.play.start : undefined; k.said = ''; pose(time); },
    set(v, time) { value = v; pose(time ?? st.play?.ms ?? 260); },
    size() { const r = canvas.getBoundingClientRect(); if (!r.width) return; W = r.width; H = r.height; D = Math.min(opt.dpr || 3, devicePixelRatio || 1); canvas.width = W * D; canvas.height = H * D; kept = false; if (st) { const t = value; view = null; pose(0); value = t; } },
    turn(d) { spun = clamp(spun + d, -180, 180); kick(); }, back() { spun = 0; kick(); },
    tap(x, y) { const near = m => items.filter(i => i.tap && i.o > .2 && x > i.x0 - m && x < i.x1 + m && y > i.y0 - m && y < i.y1 + m).at(-1), hit = near(0) || near(10); if (!hit) return false; const v = hit.tap.tap(value); if (v !== undefined) this.set(v, 500); return true; },
    wake(on) { alive = on; if (on) { tick0 = 0; kick(); } else { cancelAnimationFrame(raf); clearTimeout(nap); raf = 0; } }, get items() { return items; }, get view() { return view; }, colours(c) { ({ shade = shade, paper = paper, ink = ink } = c); kick(); }
  };
}
