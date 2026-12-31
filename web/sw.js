// Lagrer appen på enheten, så den virker uten nett. Ny versjon hentes i bakgrunnen og brukes neste gang appen åpnes.
const V = '%HASH%', APP = 'app-' + V, OCR = 'ocr-%OCR%', DELT = 'delt';
const FILER = ['./', 'manifest.webmanifest', 'ikon-192.png', 'ikon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(APP).then(c => c.addAll(FILER.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => ![APP, OCR, DELT].includes(n) && /^(app|ocr)-/.test(n)).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (u.origin !== location.origin) return; const base = new URL('./', location).pathname, f = u.pathname.slice(base.length);
  if (e.request.method === 'POST' && f === 'apne') return e.respondWith((async () => { // PDF delt fra en annen app
    const p = (await e.request.formData()).get('pdf'); if (p) await (await caches.open(DELT)).put('delt.pdf', new Response(p, { headers: { 'x-navn': encodeURIComponent(p.name || 'Delt.pdf') } })); return Response.redirect('./#delt', 303); })());
  if (e.request.method !== 'GET') return;
  if (f === '' || f === 'index.html') return e.respondWith(caches.open(APP).then(c => c.match('./')).then(r => r || fetch(e.request)));
  if (f === 'ocr.js') return e.respondWith(caches.open(OCR).then(async c => (await c.match('ocr.js')) || fetch(e.request).then(r => { if (r.ok) c.put('ocr.js', r.clone()); return r; })));
  if (FILER.includes(f)) e.respondWith(caches.open(APP).then(c => c.match(f)).then(r => r || fetch(e.request)));
});
