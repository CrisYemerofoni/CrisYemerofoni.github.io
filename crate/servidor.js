// CRATE · conexion con el servidor de musica de tu PC (Navidrome) y sincronizacion de tus listas
(function (root) {
  'use strict';
  // MD5: la contraseña nunca se guarda ni viaja, solo una firma con sal
  function md5(txt) {
    const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    const b = new TextEncoder().encode(txt), n = ((b.length + 8 >> 6) + 1) * 16, w = new Int32Array(n); b.forEach((x, i) => { w[i >> 2] |= x << (i % 4 * 8); }); w[b.length >> 2] |= 128 << (b.length % 4 * 8); w[n - 2] = b.length * 8;
    let a = 1732584193, e = -271733879, c = -1732584194, d = 271733878;
    for (let i = 0; i < n; i += 16) {
      const o = [a, e, c, d];
      for (let j = 0; j < 64; j++) { const r = j >> 4, f = r === 0 ? (e & c) | (~e & d) : r === 1 ? (d & e) | (~d & c) : r === 2 ? e ^ c ^ d : c ^ (e | ~d), g = [j, 5 * j + 1, 3 * j + 5, 7 * j][r] % 16, x = a + f + K[j] + w[i + g] | 0, s = S[r * 4 + j % 4]; a = d; d = c; c = e; e = e + (x << s | x >>> (32 - s)) | 0; }
      a = a + o[0] | 0; e = e + o[1] | 0; c = c + o[2] | 0; d = d + o[3] | 0;
    }
    return [a, e, c, d].map((x) => Array.from({ length: 4 }, (_, i) => (x >>> i * 8 & 255).toString(16).padStart(2, '0')).join('')).join('');
  }
  const NOMBRE = 'CRATE (no borrar)', error = (tipo, m) => Object.assign(new Error(m || tipo), { tipo });
  function direccion(s) {
    s = String(s || '').trim().replace(/\/+$/, '').replace(/\/app(\/.*)?$/, ''); if (!s) return ''; if (!/^https?:\/\//i.test(s)) s = (/^(localhost|127\.)/.test(s) ? 'http://' : 'https://') + s;
    try { const u = new URL(s); return /^(localhost|127\.0\.0\.1)$/.test(u.hostname) || u.protocol === 'https:' ? u.origin + u.pathname.replace(/\/+$/, '') : ''; } catch (e) { return ''; }
  }
  const firma = (u, p) => { const s = Array.from(crypto.getRandomValues(new Uint8Array(8)), (x) => x.toString(16).padStart(2, '0')).join(''); return { u, s, t: md5(p + s) }; };
  // Ruta desde tu carpeta de musica, igual en la compu y en el celular
  const relativa = (p, raiz) => { p = String(p || '').replace(/\\/g, '/'); const m = p.match(/^.*?\/Music\/(.+)$/i); return m ? m[1] : raiz && p.startsWith(raiz) ? p.slice(raiz.length) : p.replace(/^\/+/, ''); };
  function raizDe(rutas) { let r = null; for (let p of rutas) { p = String(p || '').replace(/\\/g, '/').replace(/[^/]*$/, ''); if (r == null) r = p; while (!p.startsWith(r)) r = r.replace(/[^/]*\/?$/, ''); } return r || ''; }

  function crear(cfg) {
    const partes = { u: cfg.u, t: cfg.t, s: cfg.s, v: '1.16.1', c: 'crate', f: 'json' };
    async function pide(que, x = {}, ms = 20000) {
      const q = new URLSearchParams(partes); for (const [k, v] of Object.entries(x)) q.append(k, v); const corta = new AbortController(), r = setTimeout(() => corta.abort(), ms); let j;
      try { const a = await fetch(cfg.url + '/rest/' + que, { method: 'POST', body: q, signal: corta.signal, credentials: 'omit' }); j = (await a.json())['subsonic-response']; } catch (e) { throw error('lejos'); } finally { clearTimeout(r); }
      if (!j) throw error('otro'); if (j.status !== 'ok') { const c = j.error && j.error.code; throw error(c === 40 || c === 41 || c === 44 ? 'clave' : 'otro', j.error && j.error.message); } return j;
    }
    let idLista = null;
    return {
      cfg, ping: () => pide('ping', {}, 12000),
      async rolas(avance) {
        // Cada pagina se reduce a lo necesario antes de pedir la otra: con decenas de miles de rolas, guardar todo cerraba la app en el iPhone
        const s = []; for (let o = 0; ; o += 500) { const j = await pide('search3', { query: '""', songCount: 500, songOffset: o, artistCount: 0, albumCount: 0 }, 60000), l = (j.searchResult3 && j.searchResult3.song) || []; for (const x of l) s.push({ id: x.id, ruta: x.path, nombre: '', t: x.title || '', a: /^\[unknown/i.test(x.artist || '') ? '' : x.artist || '', d: x.duration || 0, g: x.genre || '', b: x.bpm || 0, y: x.year || 0, c: Date.parse(x.created) || 0 }); if (avance) avance(s.length); if (l.length < 500) break; }
        const raiz = raizDe(s.map((x) => x.ruta)); for (const x of s) { x.ruta = relativa(x.ruta, raiz); x.nombre = x.ruta.split('/').pop(); } return s;
      },
      url(id, ruta, puede) { const q = new URLSearchParams({ ...partes, id }); if (/\.aiff?$/i.test(ruta) && !puede) { q.set('format', 'mp3'); q.set('maxBitRate', '320'); } else q.set('format', 'raw'); return cfg.url + '/rest/stream?' + q; },
      // Para guardarla en el aparato: lo pesado en MP3 320 y, si tu PC no puede convertir, el original
      paraBajar(id, ruta, puede) { const u = (x) => cfg.url + '/rest/stream?' + new URLSearchParams({ ...partes, id, ...x }), raw = ['raw', u({ format: 'raw' })]; return /\.(wav|aiff?|flac)$/i.test(ruta) ? [['mp3', u({ format: 'mp3', maxBitRate: '320' })], ...(/\.aiff?$/i.test(ruta) && !puede ? [] : [raw])] : [raw]; },
      portada: (id) => cfg.url + '/rest/getCoverArt?' + new URLSearchParams({ ...partes, id, size: 300 }),
      // Tus listas viajan en el comentario de una playlist privada de tu propio servidor
      async leer() { const l = ((await pide('getPlaylists')).playlists || {}).playlist || [], p = l.find((x) => x.name === NOMBRE); if (!p) return null; idLista = p.id; const c = (await pide('getPlaylist', { id: p.id })).playlist.comment; if (!c) return null; try { return JSON.parse(c); } catch (e) { return null; } },
      async escribir(doc) { if (!idLista) { const j = await pide('createPlaylist', { name: NOMBRE }); idLista = j.playlist.id; } await pide('updatePlaylist', { playlistId: idLista, comment: JSON.stringify(doc), public: 'false' }, 60000); }
    };
  }

  // ---------- Fusion ----------
  // copia = { v:3, p:{ parte: valor }, u:{ videos hallados }, c:{ aparato:{ rola:[veces, ultima] } }, r:[ escuchadas ], rev, hist:[ revisiones que ya incluye ] }
  // base es lo que habia la ultima vez que los dos aparatos quedaron iguales: con ella se sabe que agrego y que quito cada uno,
  // y se aplican los dos cambios. Sin base (primera vez, o un archivo de respaldo) solo se suma
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function filas(base, mia, suya, id, arriba) {
    const de = (l) => new Set(l.map(id)), b = de(base || []), m = de(mia), s = de(suya);
    if (base && igual(base.map(id), suya.map(id))) return mia; // solo cambio aqui: respeta tambien el orden
    if (base && igual(base.map(id), mia.map(id))) return suya;
    const nuevas = mia.filter((r) => !s.has(id(r)) && !b.has(id(r))), quedan = suya.filter((r) => m.has(id(r)) || !b.has(id(r)));
    return arriba ? [...nuevas, ...quedan] : [...quedan, ...nuevas];
  }
  function fusionar(base, mia, suya, clave) {
    if (!suya) return mia; const p = {}, b = (base && base.p) || {}, id = (r) => r && typeof r === 'object' ? r.id && !r.t ? r.id + JSON.stringify(r) : clave(r) : r;
    for (const k of new Set([...Object.keys(mia.p), ...Object.keys(suya.p)])) {
      const x = mia.p[k], y = suya.p[k], z = b[k];
      if (igual(x, y)) { p[k] = x; continue; }
      if (x === undefined) { if (z === undefined || !igual(y, z)) p[k] = y; continue; } // la borre aqui, salvo que alla haya cambiado
      if (y === undefined) { if (z === undefined || !igual(x, z)) p[k] = x; continue; }
      if (z !== undefined && igual(x, z)) { p[k] = y; continue; } if (z !== undefined && igual(y, z)) { p[k] = x; continue; }
      if (Array.isArray(x) && Array.isArray(y)) p[k] = filas(z, x, y, id, k === 'quedo' || k === 'fuera');
      else if (Array.isArray(x.rolas) && Array.isArray(y.rolas)) p[k] = { ...y, nombre: !z || z.nombre !== x.nombre ? x.nombre : y.nombre, rolas: filas(z && z.rolas, x.rolas, y.rolas, id) };
      else p[k] = { ...y, ...Object.fromEntries(Object.entries(x).filter(([q, v]) => !z || !igual(z[q], v))) };
    }
    if (Array.isArray(p.sabias)) { const m = new Map(); for (const q of p.sabias) if (!m.has(q.id)) m.set(q.id, q); p.sabias = [...m.values()]; }
    const u = { ...mia.u }; for (const [k, v] of Object.entries(suya.u || {})) if (v || !(k in u)) u[k] = v;
    const c = { ...mia.c }; for (const [ap, l] of Object.entries(suya.c || {})) { if (!l || typeof l !== 'object' || Array.isArray(l)) continue; const m = { ...c[ap] }; for (const [k, v] of Object.entries(l)) if (!m[k] || v[0] > m[k][0]) m[k] = v; c[ap] = m; }
    const ya = new Set(), re = [...(mia.r || []), ...(suya.r || [])].filter((x) => x && typeof x.t === 'string').sort((q, w) => (w.en || 0) - (q.en || 0)).filter((x) => { const k = clave(x); if (ya.has(k)) return false; ya.add(k); return true; }).slice(0, 100);
    // Clave de busqueda: gana la mas reciente; si un aparato no la trae, no la borra
    const g = [mia.g, suya.g].filter((x) => x && typeof x.k === 'string' && x.k).sort((q, w) => (w.en || 0) - (q.en || 0) || (q.k < w.k ? -1 : 1))[0];
    return { v: 3, p, u, c, r: re, ...(g ? { g } : {}) };
  }
  // Si dos aparatos escribieron a la vez, la copia del servidor puede no incluir mi ultima revision:
  // se compara contra la mas nueva que si incluye, como hace git, y nada parece borrado sin estarlo
  function baseComun(mias, suya) { if (!suya) return null; const h = new Set([suya.rev, ...(suya.hist || [])]); return (mias || []).find((b) => h.has(b.rev)) || null; }
  const API = { md5, direccion, firma, crear, fusionar, baseComun, relativa, raizDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.CrateServidor = API;
})(typeof window !== 'undefined' ? window : globalThis);
