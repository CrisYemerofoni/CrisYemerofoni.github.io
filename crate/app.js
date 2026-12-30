// CRATE · pantalla y salidas de audio
(function () {
  'use strict';
  const C = window.Crate, D = window.CrateDatos, $ = (id) => document.getElementById(id);
  const crear = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos.filter((h) => h != null)); return e; };

  // ---------- Memoria de este navegador ----------
  const LLAVE = 'crate-v2';
  const base = { quedo: [], fuera: [], agregadas: [], lista: 'red-axes', rola: '', vol: 80, azar: false, mias: [], incluir: [], sincola: false, orden: {}, repite: '' };
  let mem; try { mem = { ...base, ...JSON.parse(localStorage.getItem(LLAVE) || '{}') }; } catch (e) { mem = { ...base }; }
  const buena = (r) => r && typeof r === 'object' && typeof r.t === 'string' && typeof r.a === 'string';
  for (const x of ['quedo', 'fuera', 'agregadas']) mem[x] = Array.isArray(mem[x]) ? mem[x].filter(buena) : [];
  const sanasMias = (m) => (Array.isArray(m) ? m : []).filter((l) => l && typeof l.id === 'string' && typeof l.nombre === 'string' && Array.isArray(l.rolas)).map((l) => ({ id: l.id, nombre: l.nombre, sp: !!l.sp, rolas: l.rolas.filter(buena) }));
  mem.mias = sanasMias(mem.mias); if (!Array.isArray(mem.incluir)) mem.incluir = []; if (!mem.orden || typeof mem.orden !== 'object') mem.orden = {};
  mem.vol = Number.isFinite(mem.vol) ? Math.min(100, Math.max(0, mem.vol)) : 80;
  const lee = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let retoma = null; // minuto donde se quedó la rola la última vez
  let avisado = false;
  const guardar = () => { try { localStorage.setItem(LLAVE, JSON.stringify(mem)); } catch (e) { if (!avisado) { avisado = true; nota('No pude guardar los cambios en este navegador'); } } };
  const bd = () => new Promise((ok, no) => { const r = indexedDB.open('crate', 1); r.onupgradeneeded = () => r.result.createObjectStore('carpetas'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const bdDo = async (modo, fn) => { const d = await bd(); return new Promise((ok, no) => { const tx = d.transaction('carpetas', modo), r = fn(tx.objectStore('carpetas')); tx.oncomplete = () => { d.close(); ok(r.result); }; tx.onerror = () => { d.close(); no(tx.error); }; }); };

  // ---------- Carpetas de la compu ----------
  const AUDIO = /\.(mp3|wav|flac|m4a|aac|ogg|opus|aiff?)$/i;
  const carpetas = {
    promos: { id: 'promos', nombre: 'Promos', titulo: 'promos', ayuda: 'La carpeta de Drive donde Frijol deja las promos', dir: null, estado: 'nada', archivos: [], omitidas: [], cortas: 0, saltadas: 0 },
    biblioteca: { id: 'biblioteca', nombre: 'Tu biblioteca', titulo: 'tu biblioteca', ayuda: 'La carpeta donde vive tu música', dir: null, estado: 'nada', archivos: [], omitidas: [], cortas: 0, saltadas: 0 }
  };
  let indice = null;
  // Para encontrar tu archivo de una rola tambien sirven los que no traen datos completos
  const armarIndice = () => {
    const todo = [...carpetas.promos.archivos, ...carpetas.biblioteca.archivos, ...carpetas.biblioteca.omitidas].map((f) => ({ ruta: f.ruta, carpeta: f.carpeta, nombre: f.a && f.t ? f.a + ' - ' + f.t + '.x' : f.nombre }));
    indice = todo.length ? C.indexar(todo) : null;
  };
  async function leerCarpeta(c) {
    const lista = []; let malas = 0, saltadas = 0, proyectos = 0, ultimo = 0; const filtra = c.id === 'biblioteca', turno = c.turno = (c.turno || 0) + 1, sigue = () => c.turno === turno, primera = !c.archivos.length;
    c.estado = 'leyendo'; c.van = c.de = 0; pintarCarpetas();
    const avance = () => { if (Date.now() - ultimo > 400) { ultimo = Date.now(); pintarCarpetas(); } };
    const entrar = async (dir, ruta) => {
      let hijos = dir.values();
      if (filtra) { // El audio suelto de un proyecto de Ableton no es una rola terminada
        hijos = []; for await (const e of dir.values()) hijos.push(e);
        if (hijos.some((e) => e.kind === 'directory' && e.name === 'Ableton Project Info')) { proyectos++; return; }
      }
      for await (const e of hijos) {
        if (!sigue()) return; if (e.name.startsWith('.')) continue;
        if (e.kind === 'directory') { if (filtra && D.deSamples(e.name)) { saltadas++; continue; } try { await entrar(e, ruta + e.name + '/'); } catch (x) { malas++; } }
        else if (AUDIO.test(e.name)) { lista.push({ nombre: e.name, ruta: ruta + e.name, carpeta: c.id, h: e }); c.van = lista.length; avance(); }
      }
    };
    try { await entrar(c.dir, ''); }
    catch (e) { if (!sigue()) return; c.estado = c.archivos.length ? 'perdida' : 'error'; pintarTodo(); nota('No encuentro la carpeta de ' + c.titulo + '. Conecta el disco o elígela otra vez', c.archivos.length ? () => permiso(c) : null, 'Reintentar'); return; }
    if (!sigue()) return;
    let si = lista, no = [], cortas = 0;
    if (filtra) {
      // Lee los datos de cada archivo; lo ya leido se recuerda mientras el archivo no cambie
      let sabe = new Map(); try { sabe = new Map(await bdDo('readonly', (s) => s.get('datos')) || []); } catch (e) {}
      const antes = new Map([...c.archivos, ...c.omitidas].map((f) => [f.ruta, f])); let fallos = 0, seFue = false, guardado = Date.now();
      const recuerda = () => bdDo('readwrite', (s) => s.put([...new Map([...sabe, ...nuevo])], 'datos')).catch(() => {});
      const nuevo = new Map(), res = new Array(lista.length); let i = 0, hechas = 0; c.de = lista.length; c.van = 0;
      const publica = () => { si = []; no = []; cortas = 0; c.iguales = 0; const ya = new Set();
        for (const f of res) {
          if (!f) continue; if (f.motivo === 'sample') { cortas++; continue; } if (f.motivo) { no.push(f); continue; }
          if (f.a && f.t && f.d) { const k = C.norm(f.a) + '|' + C.norm(f.t), d = Math.round(f.d); if ([d - 1, d, d + 1].some((x) => ya.has(k + x))) { c.iguales++; continue; } ya.add(k + d); } // misma rola en dos carpetas
          si.push(f);
        } c.archivos = si; c.omitidas = no; c.cortas = cortas; armarIndice(); };
      const obrero = async () => {
        while (i < lista.length && sigue() && !seFue) {
          const n = i++, f = lista[n]; let m = { t: '', a: '', d: 0 };
          try { const x = await f.h.getFile(), firma = x.size + '.' + x.lastModified, v = sabe.get(f.ruta); m = v && v[0] === firma ? v[1] : await D.leerDatos(x); nuevo.set(f.ruta, [firma, { t: m.t, a: m.a, g: m.g, d: m.d }]); }
          catch (e) { fallos++; if (!seFue && !await existe(c)) seFue = true; if (antes.has(f.ruta)) res[n] = antes.get(f.ruta); hechas++; continue; } // no se pudo abrir: se queda como estaba
          let mot = D.motivo(f.ruta, m); if (mem.incluir.includes(f.ruta)) mot = '';
          const x = { nombre: f.nombre, ruta: f.ruta, carpeta: c.id, d: m.d || 0 }; if (D.lleno(m.t, true)) x.t = m.t; if (D.lleno(m.a)) x.a = m.a; if (mot) x.motivo = mot; else if (!x.a && D.esMia(f.ruta)) x.a = 'YemeroFoni'; res[n] = x;
          c.van = ++hechas; avance(); if (primera && hechas % 3000 === 0) { publica(); pintarTodo(); }
          if (Date.now() - guardado > 15000) { guardado = Date.now(); recuerda(); } // si cierras a la mitad, no empieza de cero
        }
      };
      await Promise.all(Array.from({ length: 8 }, obrero)); if (!sigue()) return; recuerda();
      if (seFue) { if (primera) publica(); c.estado = 'perdida'; c.leida = 0; pintarTodo(); guardarCarpeta(c); nota('Perdí la carpeta de ' + c.titulo + ' mientras la leía. Lo que ya tenía sigue igual', () => permiso(c), 'Reintentar'); return; }
      malas += fallos; publica(); c.saltadas = saltadas; c.proyectos = proyectos;
    } else c.archivos = lista.map((f) => ({ nombre: f.nombre, ruta: f.ruta, carpeta: f.carpeta }));
    c.estado = 'lista'; armarIndice(); pintarTodo();
    if (malas) nota((malas === 1 ? '1 archivo o carpeta no se pudo' : malas.toLocaleString('es-MX') + ' archivos o carpetas no se pudieron') + ' leer. Lo intento otra vez cuando abras Crate');
    if (malas) c.leida = 0; guardarCarpeta(c, malas ? 0 : Date.now());
  }
  const guardarCarpeta = (c, leida) => { if (leida) c.leida = leida; const corta = (f) => { const x = { ...f }; delete x.n; return x; }; bdDo('readwrite', (s) => s.put({ v: 3, dir: c.dir, leida: c.leida, archivos: c.archivos.map(corta), omitidas: c.omitidas.map(corta), cortas: c.cortas, saltadas: c.saltadas, proyectos: c.proyectos, iguales: c.iguales }, c.id)).catch(() => {}); };
  // Omitida por falta de datos, pero si es una rola
  function incluir(r) { const c = carpetas.biblioteca, i = c.omitidas.findIndex((f) => f.ruta === r.archivo); if (i < 0) return; const f = { ...c.omitidas[i] }; delete f.motivo; c.omitidas = c.omitidas.filter((x, n) => n !== i); c.archivos = [...c.archivos, f]; mem.incluir.push(f.ruta); guardar(); guardarCarpeta(c); armarIndice(); pintarTodo(); nota('"' + r.t + '" ya está en tu biblioteca'); }
  async function conectar(c) {
    if (!window.showDirectoryPicker) { nota('Para usar tu música abre Crate en Chrome o Edge en tu compu'); return; }
    let dir; try { dir = await window.showDirectoryPicker({ id: 'crate-' + c.id, mode: 'read', ...(c.id === 'biblioteca' ? { startIn: 'music' } : {}) }); } catch (e) { if (e.name !== 'AbortError') nota('El navegador no dejó abrir esa carpeta'); return; }
    c.dir = dir; c.archivos = []; c.omitidas = []; c.leida = 0; guardarCarpeta(c); await leerCarpeta(c); if (motor.estado === 'permiso' && motor.lista) motor.ir(motor.i);
  }
  // Chrome solo pregunta despues de un clic; si no hubo clic se ofrece el boton
  async function permiso(c, sigue) {
    let p; try { p = await c.dir.requestPermission({ mode: 'read' }); } catch (e) { p = 'clic'; }
    if (p === 'granted') {
      if (!await existe(c)) { c.estado = 'perdida'; pintarTodo(); nota('No encuentro la carpeta de ' + c.titulo + '. Conecta el disco o elígela otra vez', () => permiso(c, sigue), 'Reintentar'); return; }
      c.estado = 'lista'; armarIndice(); pintarTodo(); if (sigue) sigue(); else if (motor.estado === 'permiso' && !cerrada(motor.rola)) motor.ir(motor.i);
      refrescar(c); return;
    }
    nota(p === 'clic' ? 'Chrome pide tu permiso para abrir ' + c.titulo : 'Sin tu permiso no puedo abrir ' + c.titulo, () => permiso(c, sigue), 'Dar permiso');
  }
  // La biblioteca se revisa sola una vez al día; las promos, cada vez que abres
  const refrescar = (c) => { if (c.id === 'promos' || Date.now() - (c.leida || 0) > 864e5) leerCarpeta(c); };
  const existe = async (c) => { try { await c.dir.values().next(); return true; } catch (e) { return false; } };
  const noAbre = (c) => c.estado === 'pide' || c.estado === 'perdida';
  const cerrada = (r) => r.archivo && carpetas[r.carpeta] && noAbre(carpetas[r.carpeta]) ? carpetas[r.carpeta] : null;
  async function recordarCarpetas() {
    for (const c of Object.values(carpetas)) {
      let g; try { g = await bdDo('readonly', (s) => s.get(c.id)); } catch (e) { continue; }
      if (!g || !g.dir) continue;
      c.dir = g.dir; Object.assign(c, { archivos: g.archivos || [], omitidas: g.omitidas || [], cortas: g.cortas || 0, saltadas: g.saltadas || 0, proyectos: g.proyectos || 0, iguales: g.iguales || 0, leida: g.v === 3 ? g.leida || 0 : 0 });
      let p = 'prompt'; try { p = await c.dir.queryPermission({ mode: 'read' }); } catch (e) {}
      c.estado = p === 'granted' ? 'lista' : 'pide';
      if (p === 'granted') { armarIndice(); refrescar(c); }
    }
    pintarTodo();
    const p = Object.values(carpetas).filter((c) => c.estado === 'pide'); if (p.length) nota('Chrome pide tu permiso para abrir ' + p.map((c) => c.titulo).join(' y '), async () => { for (const c of p) await permiso(c); }, 'Dar permiso');
  }
  async function abrirArchivo(ref) {
    const c = carpetas[ref.carpeta]; if (!c || !c.dir || noAbre(c)) throw new Error('sin permiso');
    try {
      const p = ref.ruta.split('/'); let d = c.dir;
      for (const x of p.slice(0, -1)) d = await d.getDirectoryHandle(x);
      return await (await d.getFileHandle(p[p.length - 1])).getFile();
    } catch (e) { if (!await existe(c)) { c.estado = 'perdida'; pintarCarpetas(); } throw e; }
  }

  // ---------- Salidas de audio ----------
  const guion = (src) => new Promise((ok, no) => { const s = crear('script', { src, async: true }); const t = setTimeout(() => no(new Error('tarda')), 15000); s.onload = () => { clearTimeout(t); ok(); }; s.onerror = () => { clearTimeout(t); s.remove(); no(new Error('red')); }; document.head.append(s); });
  let vol = mem.vol;

  const archivo = (() => {
    const au = new Audio(); au.preload = 'auto'; let url = '', ev = null;
    au.onplaying = () => ev && ev.suena();
    au.onpause = () => { if (ev && !au.ended && au.src) ev.pausa(); };
    au.onended = () => ev && ev.fin();
    au.onerror = () => { if (ev && au.getAttribute('src')) ev.falla(); };
    au.onloadedmetadata = () => ev && isFinite(au.duration) && ev.datos({ d: Math.round(au.duration) });
    return {
      async sonar(ref, e, vivo) {
        let f = await abrirArchivo(ref); if (!vivo()) return;
        if (/\.aiff?$/i.test(ref.ruta)) f = new Blob([C.aiffAWav(await f.arrayBuffer())], { type: 'audio/wav' });
        if (!vivo()) return;
        if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); ev = e; au.volume = vol / 100; au.src = url;
        try { await au.play(); } catch (x) { if (vivo()) { if (x.name === 'NotAllowedError') e.pausa(); else if (x.name !== 'AbortError') e.falla(); } }
      },
      parar() { ev = null; au.pause(); au.removeAttribute('src'); au.load(); if (url) { URL.revokeObjectURL(url); url = ''; } },
      pausar: () => au.pause(), seguir: () => au.play().catch(() => {}),
      tiempo: () => ({ s: au.currentTime || 0, d: isFinite(au.duration) ? au.duration : 0 }), buscar: (s) => { au.currentTime = s; }, volumen: (v) => { au.volume = v / 100; }
    };
  })();

  const youtube = (() => {
    let pl = null, listo = null, ev = null, pedido = '', sono = false;
    const esEste = () => { const d = pl && pl.getVideoData ? pl.getVideoData() : null; return !d || !d.video_id || d.video_id === pedido; };
    const preparar = () => listo || (listo = (async () => {
      if (!(window.YT && window.YT.Player)) { const w = new Promise((ok) => { window.onYouTubeIframeAPIReady = ok; }); await guion('https://www.youtube.com/iframe_api'); await Promise.race([w, new Promise((_, no) => setTimeout(() => no(new Error('tarda')), 15000))]); }
      await new Promise((ok, no) => {
        const t = setTimeout(() => no(new Error('tarda')), 20000);
        pl = new window.YT.Player('yt', {
          width: '100%', height: '100%', playerVars: { playsinline: 1, rel: 0, origin: location.origin },
          events: {
            onReady: () => { clearTimeout(t); ok(); },
            onError: () => ev && esEste() && ev.falla(),
            onAutoplayBlocked: () => ev && ev.pausa(),
            onStateChange: (e) => {
              if (!ev) return;
              if (e.data === 3 || e.data === -1) ev.vive();
              if (e.data === 1) { sono = true; ev.suena(); const d = pl.getVideoData ? pl.getVideoData() : null; const r = motor.rola, x = { d: Math.round(pl.getDuration() || 0) || r.d }; if (r && r.sinNombre && d && d.title) Object.assign(x, nombreDe(d.title, d.author), { sinNombre: false }); ev.datos(x); }
              else if (e.data === 2 && sono) ev.pausa(); else if (e.data === 0 && sono) ev.fin();
            }
          }
        });
      });
    })().catch((e) => { listo = null; if (pl && pl.destroy) { try { pl.destroy(); } catch (x) {} } pl = null; if (!$('yt')) $('cajayt').append(crear('div', { id: 'yt' })); throw e; }));
    return {
      async sonar(id, e, vivo) { mostrar('yt'); await preparar(); if (!vivo()) return; ev = e; pedido = id; sono = false; pl.setVolume(vol); pl.loadVideoById(id); },
      parar() { ev = null; if (pl && pl.stopVideo) pl.stopVideo(); },
      pausar: () => pl && pl.pauseVideo && pl.pauseVideo(), seguir: () => pl && pl.playVideo && pl.playVideo(),
      tiempo: () => pl && pl.getCurrentTime ? { s: pl.getCurrentTime() || 0, d: pl.getDuration() || 0 } : { s: 0, d: 0 },
      buscar: (s) => pl && pl.seekTo && pl.seekTo(s, true), volumen: (v) => pl && pl.setVolume && pl.setVolume(v)
    };
  })();

  const soundcloud = (() => {
    let w = null, ev = null, t = { s: 0, d: 0 };
    return {
      async sonar(u, e, vivo) {
        mostrar('sc'); if (!(window.SC && window.SC.Widget)) await guion('https://w.soundcloud.com/player/api.js'); if (!vivo()) return;
        ev = e; t = { s: 0, d: 0 };
        const f = crear('iframe', { title: 'Reproductor de SoundCloud', allow: 'autoplay', src: 'https://w.soundcloud.com/player/?auto_play=true&show_comments=false&color=%23ecca16&url=' + encodeURIComponent(u) });
        $('cajasc').replaceChildren(f); w = window.SC.Widget(f); const E = window.SC.Widget.Events, mio = w, si = () => ev && w === mio;
        w.bind(E.READY, () => { if (!si()) return; mio.setVolume(vol); mio.play(); mio.getDuration((d) => { if (si()) { t.d = d / 1000; ev.datos({ d: Math.round(d / 1000) }); } }); mio.getCurrentSound((x) => { if (si() && x && motor.rola && motor.rola.sinNombre) ev.datos({ a: (x.user && x.user.username) || '', t: x.title || motor.rola.t, sinNombre: false }); }); });
        w.bind(E.PLAY, () => si() && ev.suena()); w.bind(E.PAUSE, () => { if (si() && !(t.d && t.s > t.d - 1)) ev.pausa(); });
        w.bind(E.FINISH, () => si() && ev.fin()); w.bind(E.ERROR, () => si() && ev.falla());
        w.bind(E.PLAY_PROGRESS, (p) => { if (si()) t.s = p.currentPosition / 1000; });
      },
      parar() { ev = null; w = null; $('cajasc').replaceChildren(); },
      pausar: () => w && w.pause(), seguir: () => w && w.play(), tiempo: () => t, buscar: (s) => w && w.seekTo(s * 1000), volumen: (v) => w && w.setVolume(v)
    };
  })();

  function nombreDe(titulo, canal) {
    const p = titulo.split(/\s+[-–—]\s+/); const c = String(canal || '').replace(/ - Topic$/, '');
    return p.length > 1 ? { a: p[0], t: p.slice(1).join(' - ') } : { a: c, t: titulo };
  }
  function mostrar(q) { const v = q === 'yt' || q === 'sc'; $('caja').hidden = !v; $('cajayt').hidden = q !== 'yt'; $('cajasc').hidden = q !== 'sc'; document.body.classList.toggle('convideo', v); }

  // ---------- Listas ----------
  const esta = (l, r) => l.includes(C.clave(r));
  const copia = (r) => ({ ...r });
  function promosDeCarpeta(fijas) {
    const usados = new Set(), sal = fijas.map((r) => { const f = C.buscarArchivo(indice, r); if (f) usados.add(f.ruta); return r; });
    for (const f of carpetas.promos.archivos) if (!usados.has(f.ruta)) { const n = f.nombre.replace(/\.[a-z0-9]+$/i, '').replace(/\s+master$/i, ''), p = n.split(/\s+[-–—]\s+/); sal.push({ a: p.length > 1 ? p[0] : 'Promo', t: p.length > 1 ? p.slice(1).join(' - ') : n, d: 0, archivo: f.ruta, carpeta: 'promos' }); }
    return sal;
  }
  function listas() {
    const l = []; if (carpetas.biblioteca.archivos.length) l.push({ id: 'biblioteca', nombre: 'Tu biblioteca', grupo: 'Tuyas', rolas: biblioteca() });
    l.push(...mem.mias.filter((x) => !x.sp).map((x) => ({ ...x, grupo: 'Tuyas' })), { id: 'agregadas', nombre: 'Agregadas', grupo: 'Tuyas', rolas: mem.agregadas });
    for (const x of mem.mias) if (x.sp) l.push({ ...x, grupo: 'De Spotify' });
    if (recientes.length) l.push({ id: 'recientes', nombre: 'Escuchadas hace poco', grupo: 'Tuyas', rolas: recientes });
    // Me gusta junta la musica nueva; lo que marcas de tu propia biblioteca va aparte
    const tuya = (r) => r.carpeta === 'biblioteca', favoritas = mem.quedo.filter(tuya); if (favoritas.length) l.splice(l[0].id === 'biblioteca' ? 1 : 0, 0, { id: 'favoritas', nombre: 'Favoritas', grupo: 'Tuyas', rolas: favoritas });
    l.push({ id: 'quedo', nombre: 'Me gusta', grupo: 'Música nueva', rolas: mem.quedo.filter((r) => !tuya(r)) });
    for (const x of window.CRATE_LISTAS) l.push({ ...x, grupo: x.id === 'promos' ? 'Llegaron a tu correo' : 'Música nueva', rolas: x.id === 'promos' ? promosDeCarpeta(x.rolas) : x.rolas });
    l.push({ id: 'fuera', nombre: 'Descartadas', grupo: 'Fuera', rolas: mem.fuera }); if (carpetas.biblioteca.omitidas.length) l.push({ id: 'omitidas', nombre: 'Sin datos', grupo: 'Fuera', rolas: omitidas() }); return l;
  }
  const rolaDe = (f) => { const n = f.nombre.replace(/\.[a-z0-9]+$/i, '').replace(/^\d{1,3}[.\-_ ]+(?=\D)/, ''), p = n.split(/\s+[-–—]\s+/), hay = p.length > 1; return { a: f.a || (hay ? p[0] : ''), t: f.t || (hay ? p.slice(1).join(' - ') : n), d: f.d || 0, archivo: f.ruta, carpeta: 'biblioteca' }; };
  const deUna = (de, orden) => { let c = null, x = null; return () => { const l = de(); if (x !== l) { x = l; c = l.map(rolaDe); if (orden) c.sort((p, q) => orden.compare(p.a, q.a) || orden.compare(p.t, q.t)); } return c; }; };
  const abc = new Intl.Collator('es', { sensitivity: 'base', numeric: true }), biblioteca = deUna(() => carpetas.biblioteca.archivos, abc), omitidas = deUna(() => carpetas.biblioteca.omitidas, abc);
  const claves = (l) => new Set(l.map(C.clave));
  // Un artista es una lista que se arma con todo lo que tienes de el
  const esArtista = (id) => String(id).startsWith('artista:');
  function deArtista(id) {
    const n = id.slice(8), k = C.norm(n), ya = new Set(), rolas = []; for (const l of listas()) if (l.id !== 'fuera' && l.id !== 'omitidas' && l.id !== 'recientes') for (const r of l.rolas) { if (!r.a || !C.norm(r.a).includes(k) || !C.partirArtistas(r.a).concat(r.a).some((x) => C.norm(x) === k)) continue; const c = C.limpio(r.a) + '|' + C.limpio(r.t); if (!ya.has(c)) { ya.add(c); rolas.push(r); } }
    return { id, nombre: n, rolas };
  }
  const recientes = (lee('crate-recientes') || []).filter(buena); // lo que oíste al menos 15 segundos
  function anotar(r) { const k = C.clave(r), i = recientes.findIndex((x) => C.clave(x) === k); if (i >= 0) recientes.splice(i, 1); const x = copia(r); delete x.manual; recientes.unshift(x); recientes.length = Math.min(recientes.length, 100); pon('crate-recientes', recientes); }
  // Lo que se ve es lo que suena: mismo filtro y mismo orden
  let filtro = '', vCache = {}; const textoDe = new WeakMap(), nr = (r) => { let x = textoDe.get(r); if (x == null) { x = C.norm(r.a + ' ' + r.t); textoDe.set(r, x); } return x; };
  function visibles(l, f = l.id === abierta ? filtro : '') {
    const o = mem.orden[l.id] || '', ks = [l.id, l.rolas, l.rolas.length, mem.fuera, mem.fuera.length, o, f]; if (vCache.ks && ks.every((x, i) => x === vCache.ks[i])) return vCache.v;
    let v = sonables(l); const ps = C.norm(f).split(' ').filter(Boolean); if (ps.length) v = v.filter((r) => ps.every((p) => nr(r).includes(p)));
    if (o) v = v.slice().sort(o === 't' ? (a, b) => abc.compare(a.t, b.t) : o === 'a' ? (a, b) => abc.compare(a.a, b.a) || abc.compare(a.t, b.t) : (a, b) => (a.d || 1e9) - (b.d || 1e9));
    vCache = { ks, v }; return v;
  }
  const lista = (id) => { if (esArtista(id)) return deArtista(id); const t = listas(); return t.find((x) => x.id === id) || t.find((x) => x.id === 'red-axes'); };
  const sonables = (l) => { if (l.id === 'fuera') return l.rolas; if (!mem.fuera.length) return l.rolas; const f = claves(mem.fuera); return l.rolas.filter((r) => !f.has(C.clave(r))); };

  // ---------- Motor ----------
  const yt = { clave: '' };
  // Rolas que solo traen nombre: el video encontrado se recuerda para no gastar otra búsqueda
  const hallados = new Map(Object.entries(lee('crate-hallados') || {}));
  const todasFuentes = (r) => { const f = C.fuentes(r, indice); if (f.length) return f; const h = hallados.get(C.clave(r)); return h ? [{ tipo: 'youtube', ref: h }] : h == null && yt.clave && r.t && r.a ? [{ tipo: 'busca', ref: r }] : []; };
  const fuentesDe = (r) => todasFuentes(r).filter((f) => f.tipo !== 'archivo' || (carpetas[f.ref.carpeta] && !noAbre(carpetas[f.ref.carpeta]) && carpetas[f.ref.carpeta].dir));
  const motor = new C.Motor({ salidas: { archivo, youtube, soundcloud, busca: { ...youtube, async sonar(r, e, vivo) { const id = await buscaUna(r); if (!vivo()) return; if (!id) { e.falla(); return; } await youtube.sonar(id, e, vivo); } } }, fuentesDe, enLinea: () => navigator.onLine !== false, permiso: (r) => !!cerrada(r), aviso });
  let ultimo = 0; // segundo por el que va la rola
  function aviso(q) {
    if (q === 'fuente' && motor.fuente.tipo === 'archivo') mostrar('archivo');
    if (q === 'rola') { ultimo = 0; mem.rola = C.clave(motor.rola); guardar(); if (retoma && retoma.k !== mem.rola) retoma = null; guardarCola(); guardarMinuto(retoma ? retoma.s : 0); }
    if (q === 'estado' && motor.estado === 'suena' && canal) canal.postMessage('suena');
    if (q === 'estado' && motor.estado === 'suena' && retoma) { const s = retoma.s; retoma = null; motor.buscar(s); }
    if (q === 'salto') { const { primera, n } = motor.saltadas; nota(n === 1 ? 'No encontré de dónde sonar "' + primera.t + '". Sigo con la siguiente' : n + ' rolas no tienen de dónde sonar. Sigo con la que sí'); }
    if (q === 'cerradas') { const c = cerrada(motor.rola); nota('Salté rolas de ' + c.titulo + ' porque no la puedo abrir', () => permiso(c), c.estado === 'pide' ? 'Dar permiso' : 'Reintentar'); }
    if (q === 'permiso') { mostrar(''); const l = motor.lote, i = motor.i; permiso(cerrada(motor.rola), () => { if (motor.lote === l && motor.i === i && motor.estado === 'permiso') motor.ir(i); }); }
    if (q === 'caido') { mem.rola = C.clave(motor.rola); guardar(); guardarCola(); nota(motor.caidoDe === 'archivo' ? 'No encuentro los archivos de estas rolas. Presiona Actualizar en Tus carpetas' : 'YouTube o SoundCloud no están respondiendo. Me quedé en esta rola: dale play para intentar otra vez'); }
    if (q === 'dormida') { dormir = null; nota('Buenas noches. Paré al terminar la rola'); }
    if (q === 'atorado') nota('Ninguna rola de esta lista pudo sonar. Revisa tu internet o tus carpetas');
    if (q === 'sininternet' && ultimo > 5) retoma = { k: C.clave(motor.rola), s: ultimo };
    if (q === 'sininternet') nota('Sin internet. Retomo esta rola cuando vuelva');
    if (q === 'datos') { for (const l of [mem.agregadas, mem.quedo, ...mem.mias.map((m) => m.rolas)]) { const x = l.find((y) => C.clave(y) === C.clave(motor.rola)); if (x) Object.assign(x, { a: motor.rola.a, t: motor.rola.t, d: motor.rola.d, sinNombre: motor.rola.sinNombre }); } guardar(); }
    pintarTodo();
  }
  function tocarLista(id, i = 0, elegida) { const l = lista(id), r = visibles(l); if (!r.length) { nota('Esta lista no tiene rolas por sonar'); return; } mem.lista = l.id; tocarRolas(l.nombre, r, i, l.id, elegida); }
  // Lo que pusiste en la cola a mano sobrevive al cambiar de lista
  function tocarRolas(nombre, rolas, i, origen, elegida = true) {
    let r = rolas.map((x) => { const y = copia(x); delete y.manual; return y; }); const manual = motor.cola.slice(motor.i + 1).filter((x) => x.manual);
    if (mem.azar) { if (elegida) { const [x] = r.splice(i, 1); r = [x, ...revolver(r)]; } else r = revolver(r); i = 0; }
    r.splice(i + 1, 0, ...manual); guardar(); motor.nombre = nombre; motor.origen = origen; motor.base = rolas; motor.cargar(r, i);
  }
  function revolver(r) { for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
  // La cola y el minuto se guardan para seguir donde te quedaste
  let puesta = null, largo = 0;
  function guardarCola() {
    const c = motor.cola, g = { nombre: motor.nombre, origen: motor.origen, i: motor.i, n: c.length };
    if (c.length <= 1000) { puesta = null; pon('crate-cola', { ...g, cola: c }); return; }
    pon('crate-cola', g); if (puesta === c && largo === c.length) return; // una cola enorme va a la base del navegador, solo cuando cambia
    puesta = c; largo = c.length; bdDo('readwrite', (s) => s.put(c.map(copia), 'cola')).catch(() => {});
  }
  function guardarMinuto(s) { pon('crate-minuto', { k: motor.rola ? C.clave(motor.rola) : '', s: Math.floor(s) }); }
  function retomar(grande) {
    const g = lee('crate-cola'), m = lee('crate-minuto'); if (g && grande) g.cola = grande;
    if (g && !g.cola && g.n) { const n = motor.lote; bdDo('readonly', (s) => s.get('cola')).then((c) => { if (Array.isArray(c) && c.length === g.n && motor.lote === n && motor.estado === 'quieto' && retomar(c)) { puesta = motor.cola; largo = c.length; pintarTodo(); } }).catch(() => {}); return false; }
    if (!g || !Array.isArray(g.cola)) return false;
    const c = g.cola.filter(buena); if (!c.length) return false;
    motor.cola = c; motor.i = Math.min(c.length - 1, Math.max(0, Number(g.i) || 0)); motor.nombre = String(g.nombre || ''); motor.origen = g.origen;
    if (m && m.s > 5 && m.k === C.clave(motor.rola)) retoma = m; return true;
  }
  function dejarLista() {
    const l = lista(mem.lista), r = sonables(l).map(copia); if (!r.length) { if (l.id !== 'red-axes') { mem.lista = 'red-axes'; return dejarLista(); } return; }
    motor.nombre = l.nombre; motor.origen = l.id; motor.cola = r; motor.i = Math.max(0, r.findIndex((x) => C.clave(x) === mem.rola));
  }

  // ---------- Pintar ----------
  const DE_MENU = { play: '#i-play', pausa: '#i-pausa' };
  let dormir = null;
  const amplio = matchMedia('(hover: hover) and (min-width: 1024px)'); // en celular tocar la fila siempre suena
  let vista = 'lista', abierta = mem.lista, topeTabla = 100, topeBib = 50, arrastra = false;
  const claveLista = (l) => l.map(C.clave);
  const svg = (id) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + id); s.append(u); return s; };
  const rolasN = (n) => n === 1 ? '1 rola' : n.toLocaleString('es-MX') + ' rolas';
  // Una rola: tocarla la reproduce ahí mismo; los tres puntos (o clic derecho) abren sus opciones
  let gusCache = null, gusDe = null, gusN = -1; const gustan = () => { if (gusDe !== mem.quedo || gusN !== mem.quedo.length) { gusDe = mem.quedo; gusN = gusDe.length; gusCache = claves(gusDe); } return gusCache; };
  function fila(r, tocar, o = {}) {
    const f = todasFuentes(r)[0], k = C.clave(r), mala = motor.malas.has(k), ahora = o.ahora && motor.rola && C.clave(motor.rola) === k;
    const b = crear('button', { type: 'button', className: 'toca', onclick: (e) => { if (amplio.matches && e.target.closest('.art') && !modoSel && !e.ctrlKey && !e.metaKey && !e.shiftKey) return verArtista(r); if (o.sel && (modoSel || e.ctrlKey || e.metaKey || e.shiftKey)) return elegir(r, e.shiftKey); return ahora && motor.fuente ? motor.alternar() : tocar(); } },
      crear('span', { className: 'num' }, crear('i', { textContent: o.n || '' }), svg(ahora && ['suena', 'cargando'].includes(motor.estado) ? 'pausa' : 'play'), crear('img', { src: 'moon_logo.png', alt: '', width: 17, height: 22 })),
      crear('span', { className: 'n' }, crear('b', { textContent: r.t }), crear('span', {}, r.a ? crear('span', { className: 'art', textContent: r.a, title: 'Ver artista' }) : 'Sin artista', o.de ? ' · ' + o.de : '')),
      crear('span', { className: 'f' + (f && f.tipo === 'archivo' ? ' mio' : ''), textContent: mala ? 'No sonó' : f ? (f.tipo === 'busca' ? 'Se busca' : C.NOMBRE[f.tipo]) : 'Sin fuente' }),
      crear('span', { className: 'd', textContent: r.d ? C.tiempo(r.d) : '' }));
    b.dataset.k = k; if (ahora) b.setAttribute('aria-current', 'true');
    const m = crear('button', { type: 'button', className: 'mas', onclick: (e) => { const c = m.getBoundingClientRect(); abrirMenu(opciones(r, o), c.right, c.bottom, m); } }, svg('mas'));
    m.setAttribute('aria-label', 'Opciones de ' + r.t); m.setAttribute('aria-haspopup', 'menu');
    const g = crear('button', { type: 'button', className: 'accion gusta', onclick: () => quedar(r) }, svg('gusta')); g.setAttribute('aria-label', 'Me gusta ' + r.t); g.setAttribute('aria-pressed', String(gustan().has(k)));
    const q = crear('button', { type: 'button', className: 'accion encola', onclick: () => encolar([r]) }, svg('encola')); q.setAttribute('aria-label', 'Agregar ' + r.t + ' a la cola'); q.title = 'Agregar a la cola'; g.title = 'Me gusta';
    const li = crear('li', { className: (mala ? 'mala ' : '') + (ahora ? 'ahora ' : '') + (o.sel && sel.has(k) ? 'sel' : '') }, b, g, q, m);
    if (o.sel && modoSel) { b.setAttribute('aria-pressed', String(sel.has(k))); } arrastrable(li, r, o);
    li.oncontextmenu = (e) => { e.preventDefault(); abrirMenu(opciones(r, o), e.clientX, e.clientY, m); };
    return li;
  }
  // Al volver a pintar, el teclado se queda en la misma rola y el mismo botón
  function conFoco(caja, pintar) {
    const a = document.activeElement, li = a && caja.contains(a) && a.closest('li'), k = li && li.querySelector('[data-k]') ? li.querySelector('[data-k]').dataset.k : null, clase = a && a.classList.contains('mas') ? '.mas' : a && a.classList.contains('encola') ? '.encola' : a && a.classList.contains('gusta') ? '.gusta' : '.toca';
    pintar(); if (!k) return;
    const b = [...caja.querySelectorAll('[data-k]')].find((x) => x.dataset.k === k); (b ? b.closest('li').querySelector(clase) : $('play')).focus({ preventScroll: true });
  }
  const pon2 = (caja, filas) => conFoco(caja, () => caja.replaceChildren(...filas));

  function estadoTexto() {
    const r = motor.rola, f = motor.fuente, c = r && cerrada(r); if (!r) return 'Elige una lista';
    if (motor.estado === 'sininternet') return 'Sin internet. Sigo cuando vuelva';
    if (motor.estado === 'permiso') return c && c.estado === 'perdida' ? 'No encuentro su carpeta' : 'Falta tu permiso. Dale play';
    if (motor.estado === 'caido') return 'No respondió. Dale play otra vez';
    if (motor.estado === 'fin') return 'Terminó la lista';
    if (f && motor.anuncio) return 'Anuncio. Sáltalo en el video';
    if (f && motor.estado === 'cargando') return 'Abriendo en ' + C.NOMBRE[f.tipo];
    return (r.a || 'Sin artista') + (f ? ' · ' + C.NOMBRE[f.tipo] : '');
  }
  function pintarAhora() {
    const r = motor.rola, suena = motor.estado === 'suena', va = suena || motor.estado === 'cargando';
    $('t').textContent = r ? r.t : 'Nada sonando'; $('desde').textContent = estadoTexto(); $('t2').textContent = r ? r.t : 'Nada sonando'; $('a2').textContent = r ? r.a || 'Sin artista' : 'Elige una lista';
    $('icono').setAttribute('href', va ? DE_MENU.pausa : DE_MENU.play); $('play').setAttribute('aria-label', va ? 'Pausa' : 'Reproducir');
    document.title = r && suena ? r.t + ' · ' + r.a : 'Crate';
    const q = !!r && claves(mem.quedo).has(C.clave(r));
    document.querySelectorAll('.si').forEach((b) => { b.setAttribute('aria-pressed', String(q)); b.textContent = q ? 'Te gusta' : 'Me gusta'; b.disabled = !r; });
    document.querySelectorAll('.no,#ant,#sig').forEach((b) => { b.disabled = !r; });
    $('barra').disabled = !motor.fuente; document.querySelectorAll('.azar').forEach((b) => b.setAttribute('aria-pressed', String(mem.azar))); pintarRepite();
    const sig = motor.cola.slice(motor.i + 1); $('cuantas').textContent = rolasN(sig.length) + (motor.nombre ? ', ' + motor.nombre : '');
    pon2($('lista'), sig.length ? sig.slice(0, 60).map((x, n) => fila(x, () => motor.ir(motor.cola.indexOf(x)), { cola: x })) : [crear('li', { className: 'vacio', textContent: 'No sigue nada. Agrega rolas desde sus tres puntos.' })]);
    reloj();
    if ('mediaSession' in navigator && r) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: r.t, artist: r.a, album: 'Crate' }); navigator.mediaSession.playbackState = suena ? 'playing' : 'paused'; } catch (e) {} }
  }
  function reloj() {
    let { s, d } = motor.tiempo(); if (motor.estado === 'cargando') s = 0; if (retoma) s = retoma.s; const dur = d || (motor.rola && motor.rola.d) || 0, p = dur ? s / dur : 0;
    $('luz').setAttribute('d', C.luz(p)); $('luz2').setAttribute('d', C.luz(p)); $('va').textContent = C.tiempo(s); $('dura').textContent = C.tiempo(dur);
    if (!arrastra) $('barra').value = Math.round(p * 1000); $('barra').setAttribute('aria-valuetext', C.tiempo(s) + ' de ' + C.tiempo(dur));
  }
  function pintarListas(todas) {
    const cont = []; let g = ''; const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.lista : null;
    for (const x of todas) {
      if (x.grupo !== g) { g = x.grupo; cont.push(crear('h2', { textContent: g })); }
      const b = crear('button', { type: 'button', className: motor.origen === x.id && motor.fuente ? 'suena' : '', onclick: () => ver('lista', x.id) }, crear('b', { textContent: x.nombre }), crear('span', { textContent: sonables(x).length.toLocaleString('es-MX') }));
      b.dataset.lista = x.id; recibe(b, x); if (vista === 'lista' && x.id === abierta) b.setAttribute('aria-current', 'page'); cont.push(b);
    }
    const ar = crear('button', { type: 'button', onclick: () => ver('artistas') }, crear('b', { textContent: 'Artistas' })); ar.dataset.lista = 'artistas'; if (vista === 'artistas') ar.setAttribute('aria-current', 'page'); cont.splice(1, 0, ar);
    $('listas').replaceChildren(...cont); if (foco) { const b = [...$('listas').querySelectorAll('button')].find((y) => y.dataset.lista === foco); if (b) b.focus({ preventScroll: true }); }
    const falta = Object.values(carpetas).some((c) => noAbre(c)); $('abrircarpetas').textContent = falta ? 'Carpetas: falta permiso' : 'Tus carpetas';
  }
  const VACIOS = { agregadas: 'Los links que pegas arriba aparecen aquí.', quedo: 'Toca el corazón de una rola nueva y se guarda aquí.', omitidas: 'Nada quedó fuera por falta de datos.', fuera: 'Lo que descartas deja de sonar y queda aquí por si cambias de idea.' };
  function pintarLista(l) {
    const v = visibles(l), seg = v.reduce((a, r) => a + (r.d || 0), 0), completa = v.length && v.every((r) => r.d), va = motor.origen === l.id && ['suena', 'cargando'].includes(motor.estado);
    $('lt').textContent = l.nombre; $('li').textContent = rolasN(v.length) + (completa ? ', ' + (seg >= 3600 ? Math.floor(seg / 3600) + ' h ' : '') + Math.floor(seg % 3600 / 60) + ' min' : '');
    $('tocar').disabled = !v.length; $('tocar').setAttribute('aria-label', (va ? 'Pausar ' : 'Reproducir ') + l.nombre); $('tocar').querySelector('use').setAttribute('href', va ? DE_MENU.pausa : DE_MENU.play);
    pon2($('tabla'), v.length ? v.slice(0, topeTabla).map((r, i) => fila(r, () => tocarLista(l.id, i, true), { n: i + 1, lista: l, ahora: true, sel: true, total: v.length })) : [crear('li', { className: 'vacio', textContent: filtro && l.rolas.length ? 'Nada aquí con “' + filtro + '”.' : VACIOS[l.id] || 'Esta lista está vacía. Guarda rolas aquí desde sus tres puntos.' })]);
    $('mastabla').hidden = v.length <= topeTabla; $('ordena').hidden = l.rolas.length < 6; if (document.activeElement !== $('filtro')) $('filtro').value = filtro; $('orden').value = mem.orden[l.id] || '';
  }
  const resumen = (c) => { const x = [], m = (n) => n.toLocaleString('es-MX'); if (c.cortas) x.push(m(c.cortas) + (c.cortas === 1 ? ' sample o audio' : ' samples o audios') + ' de menos de un minuto'); if (c.saltadas) x.push(m(c.saltadas) + (c.saltadas === 1 ? ' carpeta' : ' carpetas') + ' de Ableton, samples, stems o packs'); if (c.proyectos) x.push(m(c.proyectos) + (c.proyectos === 1 ? ' proyecto' : ' proyectos') + ' de Ableton'); if (c.iguales) x.push(m(c.iguales) + (c.iguales === 1 ? ' repetida' : ' repetidas')); if (c.omitidas.length) x.push(m(c.omitidas.length) + ' sin artista o título (en la lista Sin datos)'); return x.length ? '. Omití ' + x.join(', ') : ''; };
  function pintarCarpetas() {
    if (vista !== 'carpetas') return;
    $('carpetas').replaceChildren(...Object.values(carpetas).map((c) => {
      const n = c.archivos.length.toLocaleString('es-MX'), txt = { nada: c.ayuda, leyendo: c.de ? 'Leyendo los datos de cada rola: ' + c.van.toLocaleString('es-MX') + ' de ' + c.de.toLocaleString('es-MX') + '. Puedes seguir usando Crate' : 'Buscando archivos, van ' + (c.van || 0).toLocaleString('es-MX'), lista: (c.archivos.length === 1 ? '1 rola lista' : n + ' rolas listas') + ' para sonar' + (c.id === 'biblioteca' ? resumen(c) : ''), pide: rolasN(c.archivos.length) + '. El navegador pide tu permiso para abrirlas', perdida: 'No encuentro esta carpeta. Conecta el disco o elígela otra vez', error: 'No se pudo leer la carpeta' }[c.estado];
      const b = crear('button', { type: 'button', disabled: c.estado === 'leyendo', className: noAbre(c) ? 'pide' : '', textContent: { nada: 'Elegir carpeta', leyendo: 'Leyendo', lista: 'Actualizar', pide: 'Dar permiso', perdida: 'Reintentar', error: 'Elegir carpeta' }[c.estado], onclick: () => c.estado === 'lista' ? leerCarpeta(c) : noAbre(c) ? permiso(c) : conectar(c) });
      const otra = c.estado === 'lista' || c.estado === 'perdida' ? crear('button', { type: 'button', textContent: 'Cambiar', onclick: () => conectar(c) }) : null;
      return crear('div', { className: 'carpeta' }, crear('div', {}, crear('b', { textContent: c.nombre }), crear('span', { textContent: txt })), crear('div', { className: 'fila-botones' }, b, otra));
    }));
  }
  function pintarTodo() {
    pintarAhora(); const todas = listas(); 
    pintarListas(todas); if (vista === 'lista') pintarLista(esArtista(abierta) ? deArtista(abierta) : todas.find((x) => x.id === abierta) || todas.find((x) => x.id === 'red-axes')); if (vista === 'artistas') pintarArtistas(todas); pintarSel(); if (vista === 'buscar') pintarBusca(todas); pintarCarpetas();
  }
  // Cambiar de vista nunca toca lo que suena. Atrás y adelante del navegador funcionan
  function ver(v, id, sinHistoria) {
    if (v !== vista || (id && id !== abierta)) { sel.clear(); modoSel = false; }
    if (v === 'lista') { if (id && id !== abierta) { topeTabla = 100; filtro = ''; $('filtro').value = ''; } abierta = id || abierta; }
    const cambia = v !== vista || id; vista = v; document.body.dataset.vista = v;
    for (const x of ['lista', 'buscar', 'inicio', 'carpetas', 'artistas']) $('v-' + x).hidden = x !== v;
    const cual = v === 'lista' || v === 'carpetas' || v === 'artistas' ? 'listas' : v; document.querySelectorAll('[data-ir]').forEach((b) => { if (b.dataset.ir === cual) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const h = '#' + v + (v === 'lista' ? '/' + encodeURIComponent(abierta) : ''); if (!sinHistoria && location.hash !== h) history.pushState(null, '', h);
    pintarTodo(); if (cambia) { $('centro').scrollTop = 0; if (chico.matches) scrollTo(0, 0); }
  }
  const chico = matchMedia('(max-width:760px)');
  function desdeHash() { let [v, id] = location.hash.slice(1).split('/'); try { id = decodeURIComponent(id || ''); } catch (e) { id = ''; } if (!['lista', 'buscar', 'inicio', 'carpetas', 'listas', 'artistas'].includes(v)) v = chico.matches ? 'inicio' : 'lista'; if (v === 'listas' && !chico.matches) v = 'lista'; ver(v, id, true); }
  chico.addEventListener('change', () => { if (vista === 'listas') ver('lista', null, true); });
  let tNota; function nota(txt, deshacer, boton) { const n = $('nota'), b = n.querySelector('button'); n.querySelector('span').textContent = txt; b.textContent = boton || 'Deshacer'; b.hidden = !deshacer; b.onclick = () => { n.hidden = true; if (deshacer) deshacer(); }; n.hidden = false; clearTimeout(tNota); tNota = setTimeout(() => { n.hidden = true; }, boton ? 20000 : deshacer ? 9000 : 5000); }

  // ---------- Menú y diálogo ----------
  let dueno = null;
  function abrirMenu(ops, x, y, de) {
    const m = $('menu'); dueno = de;
    m.replaceChildren(...ops.filter(Boolean).map((o) => o === '-' ? crear('hr') : (() => { const b = crear('button', { type: 'button', textContent: o[0], onclick: () => { if (o[2]) { abrirMenu(o[2](), x, y, de); return; } cerrarMenu(); o[1](); } }); b.setAttribute('role', 'menuitem'); return b; })()));
    m.hidden = $('velo').hidden = false; const c = m.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(x - (de && x > innerWidth / 2 ? c.width : 0), innerWidth - c.width - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - c.height - 8)) + 'px';
    m.querySelector('button').focus();
  }
  function cerrarMenu() { if ($('menu').hidden) return; $('menu').hidden = $('velo').hidden = true; if (dueno && dueno.isConnected) dueno.focus({ preventScroll: true }); }
  $('velo').onclick = cerrarMenu; $('velo').oncontextmenu = (e) => { e.preventDefault(); cerrarMenu(); }; addEventListener('resize', cerrarMenu);
  $('menu').onkeydown = (e) => { const b = [...$('menu').querySelectorAll('button')], i = b.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(i + (e.key === 'ArrowDown' ? 1 : b.length - 1)) % b.length].focus(); } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); cerrarMenu(); } e.stopPropagation(); };
  function pedir({ titulo, texto, etiqueta, valor = '', boton, tipo = 'text' }, hecho) {
    $('dt').textContent = titulo; $('dtxt').replaceChildren(...(texto || [])); $('detiqueta').textContent = etiqueta; $('dcampo').type = tipo; $('dcampo').value = valor; $('dsi').textContent = boton;
    const d = $('dlg'); d.returnValue = ''; d.querySelector('form').onsubmit = (e) => { const v = $('dcampo').value.trim(); if (!v) { e.preventDefault(); return; } hecho(v); }; d.showModal(); $('dcampo').select();
  }
  $('dno').onclick = () => $('dlg').close();

  function opciones(r, o) {
    const k = C.clave(r), q = claves(mem.quedo).has(k), fuera = claves(mem.fuera).has(k), propia = o.lista && mem.mias.find((x) => x.id === o.lista.id), suelta = o.lista && o.lista.id === 'agregadas', ultima = mem.mias.find((x) => x.id === mem.ultima);
    const orden = o.cola ? 'cola' : ordenable(o.lista) ? 'lista' : '';
    return [
      ['Poner después', () => encolar([r], true)], ['Agregar a la cola', () => encolar([r])], o.cola && ['Quitar de la cola', () => { const i = motor.cola.indexOf(o.cola); if (i > motor.i) { motor.cola.splice(i, 1); guardarCola(); pintarTodo(); } }], '-',
      [q ? 'Ya no me gusta' : 'Me gusta', () => quedar(r)],
      ultima && ultima !== propia && ['Guardar en ' + ultima.nombre, () => guardarEn(ultima, r)],
      ['Guardar en una lista', null, () => [...mem.mias.filter((l) => !l.sp).map((l) => [l.nombre, () => guardarEn(l, r)]), mem.mias.length ? '-' : null, ['Nueva lista', () => nuevaLista(r)]]],
      propia && ['Quitar de esta lista', () => quitarDe(propia.rolas, r, propia.nombre)], o.lista && o.lista.id === 'omitidas' && ['Sí es una rola: incluirla', () => incluir(r)], suelta && ['Quitar de Agregadas', () => quitarDe(mem.agregadas, r, 'Agregadas')], '-',
      fuera ? ['Regresar a mis listas', () => { mem.fuera = mem.fuera.filter((x) => C.clave(x) !== k); guardar(); pintarTodo(); }] : ['Descartar', () => descartar(r)],
      r.a && ['Ver artista', () => verArtista(r)], o.sel && ['Seleccionar varias', () => { modoSel = true; sel.set(k, r); pintarTodo(); }],
      orden && ['Subir', () => correr(orden, r, o, -1)], orden && ['Bajar', () => correr(orden, r, o, 1)],
      ['Buscar en YouTube', () => open('https://www.youtube.com/results?search_query=' + encodeURIComponent((r.a + ' ' + r.t).trim()), '_blank', 'noopener')]
    ];
  }
  function encolar(rs, despues) {
    const nuevas = rs.map((r) => ({ ...copia(r), manual: true })), acabo = ['fin', 'atorado'].includes(motor.estado) || !motor.cola.length || motor.i < 0;
    if (acabo) { motor.i = motor.cola.length; motor.cola.push(...nuevas); motor.estado = 'quieto'; }
    else { let j = motor.i + 1; if (!despues) while (motor.cola[j] && motor.cola[j].manual) j++; motor.cola.splice(j, 0, ...nuevas); }
    guardarCola(); pintarTodo(); const una = nuevas.length === 1 ? '"' + nuevas[0].t + '"' : rolasN(nuevas.length); nota(una + (acabo ? ' en la cola. Dale play' : despues ? (nuevas.length === 1 ? ' suena después de esta' : ' suenan después de esta') : ' en la cola'));
  }
  function quedar(r) { const k = C.clave(r); if (claves(mem.quedo).has(k)) { const i = claveLista(mem.quedo).indexOf(k), [x] = mem.quedo.splice(i, 1); mem.quedo = mem.quedo.slice(); nota('"' + r.t + '" salió de Me gusta', () => { mem.quedo.splice(i, 0, x); mem.quedo = mem.quedo.slice(); guardar(); pintarTodo(); }); } else { mem.quedo.unshift(limpia(r)); nota('"' + r.t + '" quedó en Me gusta'); } guardar(); pintarTodo(); }
  const limpia = (r) => { const x = copia(r); delete x.manual; return x; };
  function guardarEn(l, r) { l = mem.mias.find((x) => x.id === l.id); if (!l) return; if (claves(l.rolas).has(C.clave(r))) { nota('Ya estaba en ' + l.nombre); return; } l.rolas.push(limpia(r)); mem.ultima = l.id; guardar(); pintarTodo(); nota('"' + r.t + '" en ' + l.nombre); }
  function quitarDe(rolas, r, nombre) { const i = claveLista(rolas).indexOf(C.clave(r)); if (i < 0) return; const [x] = rolas.splice(i, 1); guardar(); pintarTodo(); nota('Quitada de ' + nombre, () => { rolas.splice(i, 0, x); guardar(); pintarTodo(); }); }
  function nuevaLista(r) { pedir({ titulo: 'Nueva lista', etiqueta: 'Nombre', boton: 'Crear' }, (n) => { const l = { id: 'm' + Date.now().toString(36), nombre: n.slice(0, 80), rolas: r ? [limpia(r)] : [] }; mem.mias.push(l); mem.ultima = l.id; guardar(); if (r) { pintarTodo(); nota('"' + r.t + '" en ' + l.nombre); } else ver('lista', l.id); }); }
  function opcionesLista() {
    const l = lista(abierta), m = mem.mias.find((x) => x.id === l.id), v = visibles(l);
    return [v.length && ['Reproducir al azar', () => { mem.azar = true; tocarLista(l.id); }], v.length && v.length <= 500 && ['Agregar todo a la cola', () => encolar(v)], v.length && ['Seleccionar varias', () => { modoSel = true; pintarTodo(); }],
      m && '-', m && ['Cambiar nombre', () => pedir({ titulo: 'Cambiar nombre', etiqueta: 'Nombre', valor: m.nombre, boton: 'Guardar' }, (n) => { m.nombre = n.slice(0, 80); guardar(); pintarTodo(); })],
      m && ['Borrar lista', () => { const i = mem.mias.indexOf(m); mem.mias.splice(i, 1); guardar(); ver('lista', 'red-axes'); nota('Borraste ' + m.nombre, () => { mem.mias.splice(i, 0, m); guardar(); ver('lista', m.id); }); }],
      !v.length && !m && ['Nueva lista', () => nuevaLista()]];
  }
  function descartar(r) {
    const k = C.clave(r), actual = !!motor.rola && C.clave(motor.rola) === k, i = motor.i, sonaba = ['suena', 'cargando'].includes(motor.estado), minuto = retoma ? retoma.s : ultimo, estabaEn = claveLista(mem.quedo).indexOf(k), lote = motor.lote, fuera = [];
    if (!claves(mem.fuera).has(k)) mem.fuera.unshift(limpia(r)); mem.quedo = mem.quedo.filter((y) => C.clave(y) !== k); guardar();
    for (let j = motor.cola.length - 1; j > i; j--) if (C.clave(motor.cola[j]) === k) fuera.unshift([j, motor.cola.splice(j, 1)[0]]); // todas sus copias en la cola
    if (actual) {
      motor.parar(); fuera.unshift([i, motor.cola.splice(i, 1)[0]]);
      if (!motor.cola.length) { motor.i = -1; motor.estado = 'quieto'; } else if (i >= motor.cola.length) { motor.i = motor.cola.length - 1; motor.estado = 'fin'; } else if (sonaba) motor.ir(i); else motor.estado = 'quieto';
    }
    const largoDe = motor.cola; guardarCola(); pintarTodo();
    nota('Descartada: "' + r.t + '"', () => {
      mem.fuera = mem.fuera.filter((y) => C.clave(y) !== k); if (estabaEn >= 0 && !claves(mem.quedo).has(k)) mem.quedo.splice(estabaEn, 0, limpia(r)); guardar();
      if (fuera.length && motor.lote === lote && motor.cola === largoDe) {
        const vuelve = actual && (motor.i === i || motor.i < 0 || motor.estado === 'fin');
        for (const [j, x] of fuera) { const p = Math.min(j, motor.cola.length); motor.cola.splice(p, 0, x); if (!vuelve && p <= motor.i) motor.i++; }
        if (vuelve) { motor.parar(); motor.i = Math.min(i, motor.cola.length - 1); retoma = minuto > 5 ? { k, s: minuto } : null; if (sonaba) { motor.ir(motor.i); return pintarTodo(); } motor.estado = 'quieto'; }
        guardarCola();
      }
      pintarTodo();
    });
  }

  // ---------- Artistas ----------
  const verArtista = (r) => { const n = C.partirArtistas(r.a), va = (x) => ver('lista', 'artista:' + x); if (n.length < 2) return va(n[0] || r.a); abrirMenu(n.map((x) => [x, () => va(x)]), innerWidth / 2 - 120, innerHeight / 3, document.activeElement); };
  let aCache = null, aKs = [], topeArt = 200;
  function pintarArtistas(todas) {
    const ks = todas.filter((l) => !['fuera', 'omitidas', 'recientes'].includes(l.id)).flatMap((l) => [l.rolas === mem.quedo ? 0 : l.id, l.rolas.length]).join();
    if (!aCache || aKs !== ks) { aKs = ks; const m = new Map(), ya = new Set(); for (const l of todas) if (!['fuera', 'omitidas', 'recientes'].includes(l.id)) for (const r of l.rolas) { const c = C.limpio(r.a) + '|' + C.limpio(r.t); if (!r.a || ya.has(c)) continue; ya.add(c); for (const x of C.partirArtistas(r.a)) { const k = C.norm(x), y = m.get(k); if (!k) continue; if (y) y.n++; else m.set(k, { k, nombre: x, n: 1 }); } } aCache = [...m.values()].sort((a, b) => abc.compare(a.nombre, b.nombre)); }
    const f = C.norm($('fartista').value), v = f ? aCache.filter((x) => x.k.includes(f)) : aCache; $('ancuantos').textContent = v.length === 1 ? '1 artista' : v.length.toLocaleString('es-MX') + ' artistas';
    $('artistas').replaceChildren(...v.slice(0, topeArt).map((x) => crear('li', {}, crear('button', { type: 'button', className: 'toca', onclick: () => ver('lista', 'artista:' + x.nombre) }, crear('span', { className: 'n' }, crear('b', { textContent: x.nombre })), crear('span', { className: 'f', textContent: rolasN(x.n) }))))); $('masart').hidden = v.length <= topeArt;
  }
  $('fartista').oninput = () => { topeArt = 200; pintarArtistas(listas()); }; $('masart').onclick = () => { topeArt += 400; pintarArtistas(listas()); };

  // ---------- Varias a la vez ----------
  const sel = new Map(); let modoSel = false, ancla = null, tFiltro;
  function elegir(r, rango) {
    const k = C.clave(r); if (rango && ancla && vista === 'lista') { const v = visibles(lista(abierta)), ks = claveLista(v), a = ks.indexOf(ancla), b = ks.indexOf(k); if (a >= 0 && b >= 0) { for (let i = Math.min(a, b); i <= Math.max(a, b); i++) sel.set(ks[i], v[i]); pintarTodo(); return; } }
    if (sel.has(k)) sel.delete(k); else sel.set(k, r); ancla = k; pintarTodo();
  }
  const elegidas = () => { if (vista !== 'lista') return [...sel.values()]; const v = visibles(lista(abierta)).filter((r) => sel.has(C.clave(r))); return v.length ? v : [...sel.values()]; };
  const dejar = () => { sel.clear(); modoSel = false; pintarTodo(); };
  function pintarSel() { const hay = sel.size > 0 || modoSel; $('selec').hidden = !hay; document.body.classList.toggle('eligiendo', hay); $('scuantas').textContent = sel.size ? rolasN(sel.size) : 'Toca las que quieras'; for (const b of $('selec').querySelectorAll('[data-s]')) b.disabled = !sel.size; $('squitar').hidden = !(vista === 'lista' && propia(abierta)); }
  const propia = (id) => id === 'quedo' || id === 'favoritas' ? mem.quedo : id === 'agregadas' ? mem.agregadas : (mem.mias.find((x) => x.id === id) || {}).rolas || null;
  const ordenable = (l) => !!l && !!propia(l.id) && !mem.orden[l.id] && !filtro;
  function guardarVarias(id, rs) {
    const l = propia(id), nombre = lista(id).nombre; if (!l) return; const ya = claves(l), nuevas = rs.filter((r) => !ya.has(C.clave(r))).map(limpia); if (id === 'quedo') mem.quedo = [...nuevas, ...mem.quedo]; else { l.push(...nuevas); if (id !== 'agregadas') mem.ultima = id; }
    guardar(); dejar(); nota(!nuevas.length ? 'Ya estaban en ' + nombre : (nuevas.length === 1 ? '"' + nuevas[0].t + '"' : rolasN(nuevas.length)) + ' en ' + nombre, nuevas.length ? () => { const n = new Set(claveLista(nuevas)); const a = propia(id); if (!a) return; for (let i = a.length - 1; i >= 0; i--) if (n.has(C.clave(a[i]))) a.splice(i, 1); mem.quedo = mem.quedo.slice(); guardar(); pintarTodo(); } : null);
  }
  $('selec').onclick = (e) => {
    const b = e.target.closest('[data-s]'); if (!b) return; const rs = elegidas(), c = b.getBoundingClientRect(), q = b.dataset.s;
    if (q === 'cola') { encolar(rs); dejar(); } else if (q === 'gusta') guardarVarias('quedo', rs);
    else if (q === 'lista') abrirMenu([...mem.mias.filter((l) => !l.sp).map((l) => [l.nombre, () => guardarVarias(l.id, rs)]), ['Nueva lista', () => pedir({ titulo: 'Nueva lista', etiqueta: 'Nombre', boton: 'Crear' }, (n) => { const l = { id: 'm' + Date.now().toString(36), nombre: n.slice(0, 80), rolas: [] }; mem.mias.push(l); guardarVarias(l.id, rs); })]], c.left, c.top - 60, b);
    else if (q === 'quitar') { const a = propia(abierta), antes = a.slice(), n = new Set(claveLista(rs)); for (let i = a.length - 1; i >= 0; i--) if (n.has(C.clave(a[i]))) a.splice(i, 1); mem.quedo = mem.quedo.slice(); guardar(); const id = abierta; dejar(); nota(rolasN(rs.length) + (rs.length === 1 ? ' fuera de esta lista' : ' fuera de esta lista'), () => { const x = propia(id); if (!x) return; x.splice(0, x.length, ...antes); mem.quedo = mem.quedo.slice(); guardar(); pintarTodo(); }); }
    else if (q === 'fuera') { const antes = mem.fuera.slice(), n = new Set(claveLista(rs)), ya = claves(mem.fuera); mem.fuera = [...rs.filter((r) => !ya.has(C.clave(r))).map(limpia), ...mem.fuera]; const cola = motor.cola, i = motor.i; if (cola.length) { motor.cola = cola.filter((r, j) => j <= i || !n.has(C.clave(r))); guardarCola(); } const puestaAhora = motor.cola; guardar(); dejar(); nota(rolasN(rs.length) + (rs.length === 1 ? ' descartada' : ' descartadas'), () => { mem.fuera = antes; if (motor.cola === puestaAhora && motor.i === i) { motor.cola = cola; guardarCola(); } guardar(); pintarTodo(); }); }
  };
  $('scerrar').onclick = dejar;

  // ---------- Arrastrar ----------
  let lleva = null; const limpiaDrop = () => document.querySelectorAll('.antes,.despues,.suelta').forEach((x) => x.classList.remove('antes', 'despues', 'suelta'));
  function moverEn(a, ks, meta, tras) { const s = new Set(ks), van = a.filter((r) => s.has(C.clave(r))), q = a.filter((r) => !s.has(C.clave(r))); let i = q.findIndex((r) => C.clave(r) === meta); if (i < 0) return; if (tras) i++; q.splice(i, 0, ...van); a.splice(0, a.length, ...q); mem.quedo = mem.quedo.slice(); guardar(); pintarTodo(); }
  function correr(donde, r, o, d) {
    if (donde === 'cola') { const i = motor.cola.indexOf(o.cola), j = i + d; if (i <= motor.i || j <= motor.i || j >= motor.cola.length) return; motor.cola.splice(i, 1); motor.cola.splice(j, 0, o.cola); guardarCola(); pintarTodo(); return; }
    const a = propia(o.lista.id), v = visibles(o.lista), i = claveLista(v).indexOf(C.clave(r)), otra = v[i + d]; if (otra) moverEn(a, [C.clave(r)], C.clave(otra), d > 0);
  }
  function arrastrable(li, r, o) {
    li.draggable = true;
    li.ondragstart = (e) => { const k = C.clave(r), rs = o.sel && sel.has(k) ? elegidas() : [r]; lleva = { rs, cola: o.cola || null, lista: o.lista ? o.lista.id : null }; e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData('text/plain', rs.map((x) => x.a + ' - ' + x.t).join('\n')); document.body.classList.add('llevando'); };
    li.ondragend = () => { lleva = null; limpiaDrop(); document.body.classList.remove('llevando'); };
    const vale = () => lleva && (o.cola || (ordenable(o.lista) && lleva.lista === o.lista.id));
    li.ondragover = (e) => { if (!vale()) return; e.preventDefault(); const c = li.getBoundingClientRect(), t = e.clientY > c.top + c.height / 2; limpiaDrop(); li.classList.add(t ? 'despues' : 'antes'); };
    li.ondrop = (e) => {
      if (!vale()) return; e.preventDefault(); e.stopPropagation(); const c = li.getBoundingClientRect(), t = e.clientY > c.top + c.height / 2, x = lleva; lleva = null; limpiaDrop();
      if (!o.cola) return moverEn(propia(o.lista.id), claveLista(x.rs), C.clave(r), t);
      if (x.cola) { const i = motor.cola.indexOf(x.cola); if (i < 0 || x.cola === o.cola) return; motor.cola.splice(i, 1); motor.cola.splice(motor.cola.indexOf(o.cola) + (t ? 1 : 0), 0, x.cola); } else motor.cola.splice(motor.cola.indexOf(o.cola) + (t ? 1 : 0), 0, ...x.rs.map((y) => ({ ...copia(y), manual: true })));
      guardarCola(); dejar();
    };
  }
  function recibe(b, l) { if (!propia(l.id) || (mem.mias.find((x) => x.id === l.id) || {}).sp) return; b.ondragover = (e) => { if (!lleva) return; e.preventDefault(); limpiaDrop(); b.classList.add('suelta'); }; b.ondragleave = () => b.classList.remove('suelta'); b.ondrop = (e) => { if (!lleva) return; e.preventDefault(); const rs = lleva.rs; lleva = null; limpiaDrop(); guardarVarias(l.id === 'favoritas' ? 'quedo' : l.id, rs); }; }
  $('lista').parentElement.ondragover = (e) => { if (lleva && !lleva.cola) e.preventDefault(); }; $('lista').parentElement.ondrop = (e) => { if (!lleva || lleva.cola) return; e.preventDefault(); const rs = lleva.rs; lleva = null; encolar(rs); dejar(); };

  // ---------- Repetir y dormir ----------
  motor.repite = mem.repite = ['lista', 'una'].includes(mem.repite) ? mem.repite : '';
  function pintarRepite() { for (const b of document.querySelectorAll('.repetir')) { b.setAttribute('aria-pressed', String(!!mem.repite)); b.setAttribute('aria-label', { '': 'Repetir: apagado', lista: 'Repetir la lista', una: 'Repetir esta rola' }[mem.repite || '']); b.title = b.getAttribute('aria-label'); b.dataset.modo = mem.repite || ''; } for (const b of document.querySelectorAll('.dormir')) { const m = dormir ? (dormir.rola ? 'Paro al terminar esta rola' : 'Paro en ' + Math.max(1, Math.ceil((dormir.fin - Date.now()) / 6e4)) + ' min') : 'Temporizador para dormir'; b.setAttribute('aria-pressed', String(!!dormir)); b.setAttribute('aria-label', m); b.title = m; } }
  document.querySelectorAll('.repetir').forEach((b) => { b.onclick = () => { motor.repite = mem.repite = { '': 'lista', lista: 'una', una: '' }[mem.repite || '']; guardar(); pintarRepite(); nota({ '': 'Sin repetir', lista: 'Repite la lista', una: 'Repite esta rola' }[mem.repite]); }; });
  const enMin = (n) => [n + ' minutos', () => { dormir = { fin: Date.now() + n * 6e4 }; motor.duerme = false; pintarRepite(); nota('Paro la música en ' + n + ' minutos'); }];
  document.querySelectorAll('.dormir').forEach((b) => { b.onclick = () => { const c = b.getBoundingClientRect(); abrirMenu([enMin(15), enMin(30), enMin(45), enMin(60), ['Al terminar esta rola', () => { dormir = { rola: true }; motor.duerme = true; pintarRepite(); nota('Paro al terminar esta rola'); }], dormir && '-', dormir && ['Quitar temporizador', () => { dormir = null; motor.duerme = false; motor.volumen(vol); pintarRepite(); nota('Sin temporizador'); }]], c.right, c.top - 330, b); }; });
  setInterval(() => { if (!dormir || !dormir.fin) return; const q = dormir.fin - Date.now(); if (q <= 0) { dormir = null; if (['suena', 'cargando'].includes(motor.estado)) motor.alternar(); motor.volumen(vol); pintarRepite(); nota('Buenas noches. Paré la música'); } else { if (q < 12000) motor.volumen(Math.round(vol * q / 12000)); pintarRepite(); } }, 1000); // baja el volumen los últimos segundos

  // ---------- Buscador ----------
  let q = '', encontradas = [], enBib = [], bibTexto = null, bibTextoDe = null;
  Object.assign(yt, { clave: lee('crate-google') || '', q: '', estado: '', rolas: [], guardado: new Map() });
  function buscarAqui(todas) {
    const ps = C.norm(q).split(' ').filter(Boolean); encontradas = []; enBib = []; if (!ps.length) return;
    const no = claves(mem.fuera), puntos = (n, t) => (C.norm(t).startsWith(ps[0]) ? 0 : 1) + (n.includes(ps.join(' ')) ? 0 : 2), ya = new Map();
    for (const l of todas) { if (l.id === 'biblioteca' || l.id === 'omitidas' || l.id === 'recientes') continue; for (const r of l.rolas) { const k = C.clave(r); if (ya.has(k) || (l.id !== 'fuera' && no.has(k))) continue; const n = C.norm(r.a + ' ' + r.t); if (ps.every((p) => n.includes(p))) { ya.set(k, 1); encontradas.push({ r, de: l.id === 'fuera' ? 'Descartada' : l.nombre, p: puntos(n, r.t) }); } } }
    encontradas.sort((a, b) => a.p - b.p);
    const bib = carpetas.biblioteca.archivos.length ? biblioteca() : []; if (bibTextoDe !== bib) { bibTextoDe = bib; bibTexto = bib.map((r) => C.norm(r.a + ' ' + r.t)); }
    for (let i = 0; i < bib.length; i++) if (ps.every((p) => bibTexto[i].includes(p)) && !no.has(C.clave(bib[i]))) enBib.push({ r: bib[i], p: puntos(bibTexto[i], bib[i].t) });
    enBib.sort((a, b) => a.p - b.p);
  }
  function pintarBusca(todas) {
    buscarAqui(todas || listas()); const hay = !!q;
    $('bt').textContent = hay ? 'Resultados' : 'Buscar'; const total = encontradas.length + enBib.length;
    $('bnada').hidden = hay && total > 0; $('bnada').textContent = !hay ? 'Escribe el nombre de una rola o un artista. También puedes pegar links de YouTube o SoundCloud.' : 'No la tienes en tus listas' + (carpetas.biblioteca.archivos.length ? ' ni en tu biblioteca.' : '. Conecta tu biblioteca en Tus carpetas para buscar ahí también.');
    $('gl').hidden = !encontradas.length; $('gb').hidden = !enBib.length; $('gy').hidden = !hay;
    const rl = encontradas.slice(0, 40), rb = enBib.slice(0, topeBib);
    pon2($('rl'), rl.map((x, i) => fila(x.r, () => tocarRolas('Búsqueda', rl.map((y) => y.r), i, 'busqueda'), { n: i + 1, de: x.de, ahora: true, sel: true })));
    pon2($('rb'), rb.map((x, i) => fila(x.r, () => tocarRolas('Búsqueda', rb.map((y) => y.r), i, 'busqueda'), { n: i + 1, ahora: true, sel: true }))); $('masbib').hidden = enBib.length <= topeBib;
    pintarYT();
  }
  function pintarYT() {
    const mia = yt.q === q, e = mia ? yt.estado : '';
    $('ytbuscar').hidden = !yt.clave || (mia && ['buscando', 'listo'].includes(e)); $('ytbuscar').textContent = 'Buscar "' + (q.length > 28 ? q.slice(0, 27) + '…' : q) + '"';
    $('ytclave').textContent = yt.clave ? 'Cambiar clave' : 'Activar con mi clave'; $('ytclave').hidden = !!yt.clave && e !== 'clave'; $('ytfuera').href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q); $('ytfuera').hidden = !!yt.clave && e === 'listo' && yt.rolas.length > 0;
    $('ytinfo').textContent = { buscando: 'Buscando en YouTube', listo: mia && !yt.rolas.length ? 'YouTube no encontró nada con ese nombre.' : '', limite: 'Se acabaron las 100 búsquedas de hoy. Mañana vuelven, o abre YouTube y pega el link aquí.', clave: 'Google no aceptó tu clave. Revisa que esté completa y que YouTube Data API v3 esté activada.', red: 'No pude conectar con YouTube. Revisa tu internet.' }[e] || (yt.clave ? '' : 'Para encontrar aquí rolas que no tienes hace falta una clave gratuita de Google. Se pone una sola vez.'); $('ytinfo').hidden = !$('ytinfo').textContent;
    const rs = mia && e === 'listo' ? yt.rolas : []; pon2($('ry'), rs.map((r, i) => fila(r, () => tocarRolas('Búsqueda', rs, i, 'busqueda'), { n: i + 1, ahora: true, sel: true })));
  }
  const texto = (s) => new DOMParser().parseFromString(String(s || ''), 'text/html').documentElement.textContent;
  const segundos = (s) => { const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(s || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };
  async function google(ruta, params) { const r = await fetch('https://www.googleapis.com/youtube/v3/' + ruta + '?' + new URLSearchParams(params), { headers: { 'X-Goog-Api-Key': yt.clave } }), j = await r.json().catch(() => ({})); if (r.ok) return j; const razon = JSON.stringify(j.error || {}); throw new Error(/quota|rateLimit/i.test(razon) ? 'limite' : r.status === 400 || r.status === 401 || r.status === 403 ? 'clave' : 'red'); }
  async function buscarYT() {
    if (!q || !yt.clave) return; const mia = q; yt.q = mia; yt.rolas = []; const g = yt.guardado.get(C.norm(mia)); if (g) { yt.rolas = g; yt.estado = 'listo'; pintarYT(); return; }
    yt.estado = 'buscando'; pintarYT(); let e = 'listo', rs = [];
    try {
      const j = await google('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '20', regionCode: 'MX', q: mia });
      rs = (j.items || []).filter((x) => x.id && /^[\w-]{11}$/.test(x.id.videoId)).map((x) => ({ ...nombreDe(texto(x.snippet.title), texto(x.snippet.channelTitle)), d: 0, yt: x.id.videoId }));
      if (rs.length) { try { const v = await google('videos', { part: 'contentDetails', id: rs.map((r) => r.yt).join(',') }), d = new Map((v.items || []).map((x) => [x.id, segundos(x.contentDetails.duration)])); rs.forEach((r) => { r.d = d.get(r.yt) || 0; }); } catch (x) {} }
      yt.guardado.set(C.norm(mia), rs);
    } catch (x) { e = ['limite', 'clave'].includes(x.message) ? x.message : 'red'; }
    if (yt.q !== mia) return; yt.estado = e; yt.rolas = rs; if (vista === 'buscar') pintarYT();
  }
  $('ytbuscar').onclick = buscarYT;
  // Busca el video de una sola rola y solo acepta el que de verdad coincide
  let sinCupo = 0;
  async function buscaUna(r) {
    const k = C.clave(r); if (hallados.has(k)) return hallados.get(k); if (Date.now() < sinCupo) return '';
    try {
      const j = await google('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '8', regionCode: 'MX', q: r.a.split(',')[0] + ' ' + r.t });
      const x = (j.items || []).find((y) => y.id && /^[\w-]{11}$/.test(y.id.videoId) && C.sirveVideo(r, texto(y.snippet.title), texto(y.snippet.channelTitle)));
      hallados.set(k, x ? x.id.videoId : ''); pon('crate-hallados', Object.fromEntries(hallados)); return x ? x.id.videoId : '';
    } catch (e) { sinCupo = Date.now() + 6e5; nota(e.message === 'limite' ? 'Se acabaron las 100 búsquedas de hoy. Las rolas que ya encontré siguen sonando' : e.message === 'clave' ? 'Google no aceptó tu clave. Cámbiala desde el buscador' : 'No pude buscar en YouTube'); return ''; }
  }

  // ---------- Playlists de Spotify ----------
  // Un zip se abre aquí mismo, sin mandarlo a ningún lado
  async function abrirZip(f) {
    const b = new Uint8Array(await f.arrayBuffer()), d = new DataView(b.buffer), sal = []; let e = b.length - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error('zip');
    let p = d.getUint32(e + 16, true); for (let i = d.getUint16(e + 10, true); i > 0 && d.getUint32(p, true) === 0x02014b50; i--) {
      const modo = d.getUint16(p + 10, true), largo = d.getUint32(p + 20, true), n = d.getUint16(p + 28, true), x = d.getUint16(p + 30, true), c = d.getUint16(p + 32, true), o = d.getUint32(p + 42, true), nombre = new TextDecoder().decode(b.subarray(p + 46, p + 46 + n)); p += 46 + n + x + c;
      if (!esDeSpotify(nombre)) continue; const ini = o + 30 + d.getUint16(o + 26, true) + d.getUint16(o + 28, true), z = new Blob([b.subarray(ini, ini + largo)]);
      sal.push([nombre, await (modo === 8 ? new Response(z.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : new Response(z)).text()]);
    }
    return sal;
  }
  const esDeSpotify = (n) => /(^|\/)(playlist[^/]*\.json|yourlibrary[^/]*\.json|[^/]*\.csv)$/i.test(n) && !/__MACOSX/.test(n);
  async function importar(archivos) {
    const l = []; let mal = 0;
    for (const f of archivos) { try { const partes = /\.zip$/i.test(f.name) ? await abrirZip(f) : [[f.name, await f.text()]]; for (const [n, t] of partes) l.push(...C.leerSpotify(n, t)); } catch (e) { mal++; } }
    if (!l.length) { nota(mal ? 'No pude abrir ese archivo' : 'Ahí no vienen playlists. Busca Playlist1.json o el zip que te mandó Spotify'); return; }
    let n = 0, propias = 0; const usados = new Set();
    for (const x of l) {
      const ya = new Set(), rolas = x.rolas.filter((r) => { const k = C.clave(r); if (ya.has(k)) return false; ya.add(k); return true; }); n += rolas.length; if (indice) propias += rolas.filter((r) => C.buscarArchivo(indice, r)).length;
      const vieja = mem.mias.find((m) => m.sp && m.nombre === x.nombre && !usados.has(m.id)); if (vieja) { vieja.rolas = rolas; usados.add(vieja.id); } else { const id = 's' + Date.now().toString(36) + usados.size; usados.add(id); mem.mias.push({ id, nombre: x.nombre, sp: true, rolas }); }
    }
    guardar(); ver('lista', [...usados][0]); nota((l.length === 1 ? '1 playlist, ' : l.length + ' playlists, ') + rolasN(n) + (propias ? '. ' + propias.toLocaleString('es-MX') + ' ya están en tus archivos' : '') + (yt.clave ? '' : '. Para que suene el resto, activa la búsqueda en YouTube'), yt.clave ? null : () => $('ytclave').onclick(), 'Activar');
  }
  $('spotify').onclick = () => $('spfile').click(); $('spfile').onchange = () => { importar([...$('spfile').files]); $('spfile').value = ''; };
  $('ytclave').onclick = () => {
    const liga = (t, u) => crear('a', { textContent: t, href: u, target: '_blank', rel: 'noopener' });
    pedir({ titulo: 'Activar la búsqueda en YouTube', etiqueta: 'Tu clave', boton: 'Activar', tipo: 'password', texto: [crear('ol', {},
      crear('li', {}, 'Abre ', liga('YouTube Data API v3', 'https://console.cloud.google.com/apis/library/youtube.googleapis.com'), ' y presiona Habilitar.'),
      crear('li', {}, 'Entra a ', liga('Credenciales', 'https://console.cloud.google.com/apis/credentials'), ' y crea una clave de API.'),
      crear('li', {}, 'En sus restricciones elige Sitios web y pon ' + location.origin + '/*'),
      crear('li', {}, 'Cópiala y pégala aquí. Se guarda solo en este navegador.'))] }, (v) => { yt.clave = v; sinCupo = 0; pon('crate-google', v); yt.estado = ''; yt.q = ''; if (q) buscarYT(); else pintarTodo(); });
  };
  let antes = null, tBusca;
  $('texto').oninput = () => { clearTimeout(tBusca); tBusca = setTimeout(() => { q = $('texto').value.trim(); topeBib = 50; if (/https?:\/\//.test(q)) return; if (vista !== 'buscar') { if (!q) return; antes = [vista, abierta]; ver('buscar'); } else pintarBusca(); }, 110); };
  $('texto').onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); $('texto').value = q = ''; if (vista === 'buscar' && antes && !chico.matches) ver(antes[0], antes[1]); else if (vista === 'buscar') pintarBusca(); $('texto').blur(); } };
  $('busca').onsubmit = (e) => { e.preventDefault(); clearTimeout(tBusca); const v = $('texto').value.trim(); if (!v) return; if (tieneLink(v)) { agregar(v); return; } q = v; if (vista !== 'buscar') { antes = [vista, abierta]; ver('buscar'); } else pintarBusca(); buscarYT(); if (chico.matches) $('texto').blur(); };
  const tieneLink = (s) => /(https?:\/\/|\b(youtube\.com|youtu\.be|soundcloud\.com|spotify\.com)\/)/i.test(s);
  $('texto').onpaste = (e) => { const s = e.clipboardData ? e.clipboardData.getData('text') : ''; if (tieneLink(s) || /\S\s*\n\s*\S/.test(s)) { e.preventDefault(); agregar(s); } };
  function agregar(s) {
    const { rolas, avisos } = C.leerPegado(s); if (!rolas.length) { nota(avisos[0] || 'No encontré links ahí'); return; }
    const ya = claves(mem.agregadas), k = new Set(claveLista(rolas)); for (const r of rolas) if (!ya.has(C.clave(r))) { mem.agregadas.push(copia(r)); ya.add(C.clave(r)); }
    mem.fuera = mem.fuera.filter((x) => !k.has(C.clave(x))); guardar(); $('texto').value = q = '';
    const enCola = new Set(claveLista(motor.cola.slice(Math.max(0, motor.i)))), nuevas = ['fin', 'atorado'].includes(motor.estado) ? rolas : rolas.filter((r) => !enCola.has(C.clave(r))), sin = rolas.filter((r) => !todasFuentes(r).length).length;
    if (nuevas.length) encolar(nuevas); ver('lista', 'agregadas');
    nota((nuevas.length ? rolasN(nuevas.length) + ' en Agregadas y en la cola' : 'Ya estaba en la cola') + (sin ? '. ' + (sin === 1 ? '1 no tiene' : sin + ' no tienen') + ' de dónde sonar' : '') + (avisos.length ? '. ' + avisos[0] + (avisos.length > 1 ? '. Tampoco pude con ' + (avisos.length === 2 ? 'otra línea' : 'otras ' + (avisos.length - 1) + ' líneas') : '') : ''));
  }

  // ---------- Acciones ----------
  $('play').onclick = () => { if (!motor.cola.length) tocarLista(abierta); else motor.alternar(); }; $('sig').onclick = () => motor.siguiente(); $('ant').onclick = () => motor.anterior();
  document.querySelectorAll('.si').forEach((b) => { b.onclick = () => { if (motor.rola) quedar(motor.rola); }; }); document.querySelectorAll('.no').forEach((b) => { b.onclick = () => { if (motor.rola) descartar(motor.rola); }; });
  // Azar revuelve la lista completa; al apagarlo sigue en orden desde la rola que suena
  function azar() {
    mem.azar = !mem.azar; guardar(); const r = motor.rola, l = motor.base || !motor.origen || motor.origen === 'busqueda' ? null : lista(motor.origen), todas = motor.base || (l ? visibles(l) : null), resto = motor.cola.slice(motor.i + 1), manual = resto.filter((x) => x.manual), i = todas && r ? claveLista(todas).indexOf(C.clave(r)) : -1;
    if (i >= 0) { const c = todas.map(copia); c[i] = r; if (mem.azar) { c.splice(i, 1); motor.cola = [r, ...manual, ...revolver(c)]; motor.i = 0; } else { c.splice(i + 1, 0, ...manual); motor.cola = c; motor.i = i; } }
    else if (mem.azar) motor.cola = [...motor.cola.slice(0, motor.i + 1), ...manual, ...revolver(resto.filter((x) => !x.manual))];
    guardarCola(); pintarAhora();
  }
  document.querySelectorAll('.azar').forEach((x) => { x.onclick = azar; });
  function masTabla(foco) { const n = topeTabla; topeTabla += 200; pintarTodo(); if (foco) { const b = $('tabla').querySelector('li:nth-child(' + (n + 1) + ') button'); if (b) b.focus({ preventScroll: true }); } }
  $('mastabla').onclick = () => masTabla(true); $('masbib').onclick = () => { topeBib += 200; pintarBusca(); };
  if (window.IntersectionObserver) new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting) && !$('mastabla').hidden) masTabla(); }, { rootMargin: '600px' }).observe($('mastabla'));
  $('tocar').onclick = () => { if (motor.origen === abierta && motor.fuente) motor.alternar(); else tocarLista(abierta); };
  $('filtro').oninput = () => { clearTimeout(tFiltro); tFiltro = setTimeout(() => { filtro = $('filtro').value.trim(); topeTabla = 100; pintarTodo(); }, 100); }; $('filtro').onkeydown = (e) => { if (e.key === 'Escape' && $('filtro').value) { e.stopPropagation(); $('filtro').value = filtro = ''; pintarTodo(); } };
  $('orden').onchange = () => { mem.orden[abierta] = $('orden').value; if (!mem.orden[abierta]) delete mem.orden[abierta]; guardar(); pintarTodo(); };
  $('opclista').onclick = () => { const c = $('opclista').getBoundingClientRect(); abrirMenu(opcionesLista(), c.right, c.bottom, $('opclista')); };
  $('nueva').onclick = () => nuevaLista(); $('abrircarpetas').onclick = () => ver('carpetas');
  $('aluna').onclick = () => { if (vista === 'inicio' && !chico.matches) ver('lista'); else ver('inicio'); };
  document.querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => { ver(b.dataset.ir); if (b.dataset.ir === 'buscar') $('texto').focus(); }; });
  $('vercola').onclick = () => { mem.sincola = !mem.sincola; guardar(); ponCola(); }; const ponCola = () => { document.body.classList.toggle('sincola', !!mem.sincola); $('vercola').setAttribute('aria-pressed', String(!mem.sincola)); }; ponCola();
  $('barra').oninput = () => { arrastra = true; }; $('barra').onchange = () => { const { d } = motor.tiempo(); if (d) motor.buscar($('barra').value / 1000 * d); arrastra = false; }; for (const x of ['pointerup', 'pointercancel', 'blur', 'keyup']) $('barra').addEventListener(x, () => setTimeout(() => { arrastra = false; }));
  $('vol').value = vol; $('vol').oninput = () => { vol = mem.vol = Number($('vol').value); motor.volumen(vol); guardar(); };
  // Después de un clic, espacio siempre es play o pausa; con Tab, espacio usa el botón elegido
  let raton = true; addEventListener('pointerdown', () => { raton = true; });
  addEventListener('storage', (e) => { if (e.key !== LLAVE || !e.newValue) return; try { const x = JSON.parse(e.newValue); for (const l of ['quedo', 'fuera', 'agregadas']) if (Array.isArray(x[l])) mem[l] = x[l].filter(buena); if (Array.isArray(x.incluir)) mem.incluir = x.incluir; mem.mias = sanasMias(x.mias); pintarTodo(); } catch (z) {} });
  addEventListener('keydown', (e) => {
    if (e.key === 'Tab') raton = false; if ($('dlg').open || !$('menu').hidden) return;
    if (e.key === 'Escape' && (sel.size || modoSel)) { sel.clear(); modoSel = false; pintarTodo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && vista === 'lista' && !e.target.closest('input,select')) { e.preventDefault(); for (const r of visibles(lista(abierta))) sel.set(C.clave(r), r); pintarTodo(); return; }
    if ((e.key === '/' && !e.target.closest('input')) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) { e.preventDefault(); if (chico.matches) ver('buscar'); $('texto').focus(); $('texto').select(); return; }
    if ((e.target.closest('input,select') && !(raton && e.target.type === 'range')) || e.ctrlKey || e.metaKey || e.altKey || (e.code === 'Space' && !raton && e.target.closest('button,a'))) return;
    if (e.target.id === 'vol' && e.code !== 'Space') return;
    if (e.code === 'Space') { e.preventDefault(); $('play').onclick(); } else if (e.key === 'ArrowRight') { e.preventDefault(); motor.siguiente(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); motor.anterior(); }
  });
  const canal = window.BroadcastChannel ? new BroadcastChannel('crate') : null; if (canal) canal.onmessage = () => { if (motor.estado === 'suena' || motor.estado === 'cargando') { motor.alternar(); nota('Pausé aquí porque Crate suena en otra pestaña'); } };
  addEventListener('online', () => motor.reintentar()); addEventListener('popstate', () => { cerrarMenu(); desdeHash(); });
  if ('mediaSession' in navigator) for (const [a, f] of [['play', () => { if (motor.estado !== 'suena' && motor.estado !== 'cargando') motor.alternar(); }], ['pause', () => { if (motor.estado === 'suena' || motor.estado === 'cargando') motor.alternar(); }], ['nexttrack', () => motor.siguiente()], ['previoustrack', () => motor.anterior()]]) { try { navigator.mediaSession.setActionHandler(a, f); } catch (e) {} }
  let anotada = 0, tic = 0; setInterval(() => { if (!motor.fuente) return; reloj(); if (motor.estado === 'suena' && !retoma) ultimo = motor.tiempo().s; motor.latido(); if (motor.estado === 'suena' && ultimo > 15 && anotada !== motor.turno) { anotada = motor.turno; anotar(motor.rola); if (vista === 'lista' && abierta === 'recientes') pintarTodo(); else pintarListas(listas()); } if (motor.estado === 'suena' && ++tic % 10 === 0) guardarMinuto(motor.tiempo().s); }, 500);
  if (!retomar()) dejarLista(); if (motor.origen && motor.origen !== 'busqueda') abierta = motor.origen; desdeHash(); recordarCarpetas();
  window.__crate = { motor, carpetas, ver, dormirEn: (ms) => { dormir = { fin: Date.now() + ms }; } };
})();
