// The passphrase is never stored. The derived key is kept on this phone in a form scripts cannot export.
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
let secret; // the key, while the app is open
function store(mode, act) {
  return new Promise((ok, no) => {
    const r = indexedDB.open('commonplace-vault', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const t = r.result.transaction('k', mode), q = act(t.objectStore('k')); t.oncomplete = () => { r.result.close(); ok(q.result); }; t.onerror = () => no(t.error); };
  });
}
async function box() { const r = await fetch('library.enc.json'); if (!r.ok) throw new Error('unavailable'); return r.json(); }
async function openBox(b, key) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(b.iv) }, key, b64(b.data));
  const lib = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
  secret = key; tidy(lib); return lib;
}
export async function unlock(pass) {
  const b = await box();
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(b.salt), iterations: b.iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  const data = await openBox(b, key);
  await store('readwrite', s => s.put(key, 'key')).catch(() => {});
  return data;
}
export async function resume() {
  const key = await store('readonly', s => s.get('key')).catch(() => null);
  return key ? openBox(await box(), key) : null;
}
export const forget = () => store('readwrite', s => s.delete('key'));

// Pictures are locked one by one. Each file is 12 bytes of iv, then the picture. "f" is its opaque name and its kind, such as "3fa9….webp".
const path = f => 'm/' + f.split('.')[0], shown = new Map();
async function grab(f) {
  const r = await fetch(path(f)); if (!r.ok) throw new Error('unavailable');
  const b = new Uint8Array(await r.arrayBuffer()), plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12) }, secret, b.subarray(12));
  return URL.createObjectURL(new Blob([plain], { type: f.endsWith('.mp4') ? 'video/mp4' : 'image/webp' }));
}
export function media(f) {
  const u = shown.get(f) || grab(f); shown.delete(f); shown.set(f, u); u.catch(() => shown.delete(f));
  if (shown.size > 90) { const [old, was] = shown.entries().next().value; shown.delete(old); setTimeout(() => was.then(URL.revokeObjectURL, () => {}), 60000); } // by then it has been drawn
  return u;
}
// Fetches pictures ahead, still locked, so that they are there without a connection.
export async function warm(list) { for (const f of list) await fetch(path(f)).catch(() => {}); }
// Drops saved pictures that no story uses any more.
async function tidy(lib) {
  try { const c = await caches.open('commonplace-pictures'), keep = new Set(Object.values(lib.pics).flatMap(p => [p.f, p.s]).filter(Boolean).map(f => new URL(path(f), location.href).href));
    for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r); } catch { /* no saved pictures here */ }
}
