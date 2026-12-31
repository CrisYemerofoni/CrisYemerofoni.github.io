// CRATE · abre sin internet. Con internet siempre se usa la version publicada; esta copia es solo de respaldo
const CAJA = 'crate-app', BASE = new URL('./', self.location).href, FIJOS = ['moon_logo.png', 'moon_face.png', 'luna-160.png', 'icono-180.png', 'texto.woff2', 'titulos.woff2', 'manifest.json'];
async function copiar(html) {
  const c = await caches.open(CAJA), usa = new Set([...html.matchAll(/(?:src|href)="([\w.-]+\.(?:js|css)(?:\?v=\d+)?)"/g)].map((m) => new URL(m[1], BASE).href).concat(FIJOS.map((f) => BASE + f)));
  // Primero los archivos y al final la pagina: nunca queda una pagina sin sus piezas
  for (const u of usa) if (!(await c.match(u))) { const r = await fetch(u); if (!r.ok) throw new Error(u); await c.put(u, r); }
  await c.put(BASE, new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
  for (const k of await c.keys()) if (k.url !== BASE && !usa.has(k.url)) await c.delete(k);
}
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(fetch(BASE).then((r) => r.text()).then(copiar)); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const q = e.request, u = q.url.split('#')[0]; if (q.method !== 'GET' || !u.startsWith(BASE)) return;
  if (q.mode === 'navigate') {
    const red = fetch(q), guarda = red.then(async (r) => { if (r.ok) await copiar(await r.clone().text()); }).catch(() => {}); e.waitUntil(guarda);
    e.respondWith((async () => { const c = await caches.open(CAJA), hay = await c.match(BASE); if (!hay) return red; const r = await Promise.race([red.catch(() => null), new Promise((o) => setTimeout(() => o(null), 5000))]); return r && r.ok ? r : hay.clone(); })()); return;
  }
  e.respondWith((async () => { const c = await caches.open(CAJA); if (/\?v=\d+$/.test(u)) { const h = await c.match(u); if (h) return h; } try { return await fetch(q); } catch (x) { const h = await c.match(u); if (h) return h; throw x; } })());
});
