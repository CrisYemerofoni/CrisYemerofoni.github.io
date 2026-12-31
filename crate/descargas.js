// CRATE · musica guardada en este aparato: suena sin internet y con la PC apagada
(function (root) {
  'use strict';
  const CAJA = 'crate-musica', PESADO = /\.(wav|aiff?|flac)$/i, llave = (ruta) => new URL('descargada/' + encodeURIComponent(ruta), location.href.split(/[?#]/)[0]).href, error = (tipo) => Object.assign(new Error(tipo), { tipo });
  const puede = () => !!(root.caches && root.isSecureContext);
  // WAV, AIFF y FLAC se guardan en MP3 320 (tu PC los convierte): unos 15 MB por rola en vez de 60
  const peso = (r) => (r.d || 360) * 40000;
  async function baja(ruta, url, d, corta, etiqueta) {
    let a; try { a = await fetch(url, { signal: corta, credentials: 'omit' }); } catch (e) { throw error(corta.aborted ? 'cancelada' : 'lejos'); }
    const tipo = a.headers.get('content-type') || ''; if (!a.ok || /json|xml|html|text/i.test(tipo)) { try { await a.body.cancel(); } catch (e) {} throw error(a.status >= 502 ? 'lejos' : 'servidor'); }
    const c = await caches.open(CAJA), dice = +a.headers.get('content-length') || 0; let b;
    // Va directo al disco, sin cargar la rola completa en memoria
    try { await c.put(llave(ruta), new Response(a.body, { headers: { 'content-type': tipo || 'audio/mpeg' } })); b = await (await c.match(llave(ruta))).blob(); }
    catch (e) { await c.delete(llave(ruta)); throw error(corta.aborted ? 'cancelada' : e.name === 'QuotaExceededError' ? 'lleno' : 'lejos'); }
    // Una rola cortada a la mitad no cuenta como descargada
    if (!b.size || (dice && b.size < dice) || (etiqueta === 'mp3' && d && b.size < d * 14000)) { await c.delete(llave(ruta)); throw error('cortada'); }
    return b.size;
  }
  const API = {
    puede, peso, PESADO,
    async guardar(ruta, d, urls, corta) { let ultimo; for (const [etiqueta, u] of urls) { try { return await baja(ruta, u, d, corta, etiqueta); } catch (e) { ultimo = e; if (e.tipo !== 'servidor' && e.tipo !== 'cortada') throw e; } } throw ultimo; },
    async leer(ruta) { const r = await (await caches.open(CAJA)).match(llave(ruta)); return r ? r.blob() : null; },
    async borrar(ruta) { return (await caches.open(CAJA)).delete(llave(ruta)); },
    borrarTodo: () => caches.delete(CAJA),
    async rutas() { const p = llave(''); return new Set((await (await caches.open(CAJA)).keys()).map((k) => k.url).filter((u) => u.startsWith(p)).map((u) => decodeURIComponent(u.slice(p.length)))); },
    async libre() { try { const e = await navigator.storage.estimate(); return e.quota ? e.quota - e.usage : Infinity; } catch (e) { return Infinity; } },
    // Pide al navegador que no borre lo guardado cuando falte espacio
    async cuidar() { try { return await navigator.storage.persisted() || await navigator.storage.persist(); } catch (e) { return false; } }
  };
  root.CrateDescargas = API;
})(window);
