// CRATE · pantalla y salidas de audio
(function () {
  'use strict';
  const C = window.Crate, $ = (id) => document.getElementById(id);
  const crear = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos.filter((h) => h != null)); return e; };

  // ---------- Memoria de este navegador ----------
  const LLAVE = 'crate-v2';
  const base = { quedo: [], fuera: [], agregadas: [], lista: 'red-axes', rola: '', vol: 80, azar: false };
  let mem; try { mem = { ...base, ...JSON.parse(localStorage.getItem(LLAVE) || '{}') }; } catch (e) { mem = { ...base }; }
  const buena = (r) => r && typeof r === 'object' && typeof r.t === 'string' && typeof r.a === 'string';
  for (const x of ['quedo', 'fuera', 'agregadas']) mem[x] = Array.isArray(mem[x]) ? mem[x].filter(buena) : [];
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
    promos: { id: 'promos', nombre: 'Promos', titulo: 'promos', ayuda: 'La carpeta de Drive donde Frijol deja las promos', dir: null, estado: 'nada', archivos: [] },
    biblioteca: { id: 'biblioteca', nombre: 'Tu biblioteca', titulo: 'tu biblioteca', ayuda: 'La carpeta donde vive tu música', dir: null, estado: 'nada', archivos: [] }
  };
  let indice = null;
  const armarIndice = () => { const todo = [...carpetas.promos.archivos, ...carpetas.biblioteca.archivos]; indice = todo.length ? C.indexar(todo) : null; };
  async function leerCarpeta(c) {
    const lista = []; let malas = 0;
    c.estado = 'leyendo'; c.van = 0; pintarCarpetas();
    let ultimo = 0;
    const entrar = async (dir, ruta) => {
      for await (const e of dir.values()) {
        if (e.name.startsWith('.')) continue;
        if (e.kind === 'directory') { try { await entrar(e, ruta + e.name + '/'); } catch (x) { malas++; } }
        else if (AUDIO.test(e.name)) { lista.push({ nombre: e.name, ruta: ruta + e.name, carpeta: c.id }); c.van = lista.length; if (Date.now() - ultimo > 400) { ultimo = Date.now(); pintarCarpetas(); } }
      }
    };
    try { await entrar(c.dir, ''); }
    catch (e) { c.estado = c.archivos.length ? 'perdida' : 'error'; pintarTodo(); nota('No encuentro la carpeta de ' + c.titulo + '. Conecta el disco o elígela otra vez', c.archivos.length ? () => permiso(c) : null, 'Reintentar'); return; }
    c.archivos = lista; c.estado = 'lista'; armarIndice(); pintarTodo();
    if (malas) nota(malas === 1 ? 'Una subcarpeta no se pudo leer' : malas + ' subcarpetas no se pudieron leer');
    bdDo('readwrite', (s) => s.put({ dir: c.dir, archivos: lista.map((f) => ({ nombre: f.nombre, ruta: f.ruta, carpeta: f.carpeta })) }, c.id)).catch(() => {});
  }
  async function conectar(c) {
    if (!window.showDirectoryPicker) { nota('Para usar tu música abre Crate en Chrome o Edge en tu compu'); return; }
    let dir; try { dir = await window.showDirectoryPicker({ id: 'crate-' + c.id, mode: 'read' }); } catch (e) { if (e.name !== 'AbortError') nota('El navegador no dejó abrir esa carpeta'); return; }
    c.dir = dir; c.archivos = []; await leerCarpeta(c); if (motor.estado === 'permiso' && motor.lista) motor.ir(motor.i);
  }
  // Chrome solo pregunta despues de un clic; si no hubo clic se ofrece el boton
  async function permiso(c, sigue) {
    let p; try { p = await c.dir.requestPermission({ mode: 'read' }); } catch (e) { p = 'clic'; }
    if (p === 'granted') {
      if (!await existe(c)) { c.estado = 'perdida'; pintarTodo(); nota('No encuentro la carpeta de ' + c.titulo + '. Conecta el disco o elígela otra vez', () => permiso(c, sigue), 'Reintentar'); return; }
      c.estado = 'lista'; armarIndice(); pintarTodo(); if (sigue) sigue(); else if (motor.estado === 'permiso' && !cerrada(motor.rola)) motor.ir(motor.i);
      leerCarpeta(c); return;
    }
    nota(p === 'clic' ? 'Chrome pide tu permiso para abrir ' + c.titulo : 'Sin tu permiso no puedo abrir ' + c.titulo, () => permiso(c, sigue), 'Dar permiso');
  }
  const existe = async (c) => { try { await c.dir.values().next(); return true; } catch (e) { return false; } };
  const noAbre = (c) => c.estado === 'pide' || c.estado === 'perdida';
  const cerrada = (r) => r.archivo && carpetas[r.carpeta] && noAbre(carpetas[r.carpeta]) ? carpetas[r.carpeta] : null;
  async function recordarCarpetas() {
    for (const c of Object.values(carpetas)) {
      let g; try { g = await bdDo('readonly', (s) => s.get(c.id)); } catch (e) { continue; }
      if (!g || !g.dir) continue;
      c.dir = g.dir; c.archivos = g.archivos || [];
      let p = 'prompt'; try { p = await c.dir.queryPermission({ mode: 'read' }); } catch (e) {}
      c.estado = p === 'granted' ? 'lista' : 'pide';
      if (p === 'granted') { armarIndice(); leerCarpeta(c); }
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
  function mostrar(q) { $('cajayt').hidden = q !== 'yt'; $('cajasc').hidden = q !== 'sc'; $('cajatxt').hidden = q === 'yt' || q === 'sc'; if (q === 'archivo') $('cajatxt').textContent = 'Suena desde tu compu'; }

  // ---------- Listas ----------
  const esta = (l, r) => l.includes(C.clave(r));
  const copia = (r) => ({ ...r });
  function promosDeCarpeta(fijas) {
    const usados = new Set(), sal = fijas.map((r) => { const f = C.buscarArchivo(indice, r); if (f) usados.add(f.ruta); return r; });
    for (const f of carpetas.promos.archivos) if (!usados.has(f.ruta)) { const n = f.nombre.replace(/\.[a-z0-9]+$/i, '').replace(/\s+master$/i, ''), p = n.split(/\s+[-–—]\s+/); sal.push({ a: p.length > 1 ? p[0] : 'Promo', t: p.length > 1 ? p.slice(1).join(' - ') : n, d: 0, archivo: f.ruta, carpeta: 'promos' }); }
    return sal;
  }
  function listas() {
    const l = window.CRATE_LISTAS.map((x) => ({ ...x, grupo: x.id === 'promos' ? 'Llegaron a tu correo' : 'Recomendadas por Muse', rolas: x.id === 'promos' ? promosDeCarpeta(x.rolas) : x.rolas }));
    l.push({ id: 'agregadas', nombre: 'Agregadas', grupo: 'Hechas aquí', rolas: mem.agregadas }, { id: 'quedo', nombre: 'Me la quedo', grupo: 'Hechas aquí', rolas: mem.quedo }, { id: 'fuera', nombre: 'Descartadas', grupo: 'Hechas aquí', rolas: mem.fuera });
    if (carpetas.biblioteca.archivos.length) l.push({ id: 'biblioteca', nombre: 'Todo', grupo: 'Tu biblioteca', rolas: biblioteca() });
    return l;
  }
  let bibCache = null, bibDe = null;
  function biblioteca() {
    if (bibDe === carpetas.biblioteca.archivos) return bibCache;
    bibDe = carpetas.biblioteca.archivos;
    bibCache = bibDe.map((f) => { const n = f.nombre.replace(/\.[a-z0-9]+$/i, '').replace(/^\d{1,3}[.\-_ ]+(?=\D)/, ''), p = n.split(/\s+[-–—]\s+/); return { a: p.length > 1 ? p[0] : '', t: p.length > 1 ? p.slice(1).join(' - ') : n, d: 0, archivo: f.ruta, carpeta: 'biblioteca' }; });
    return bibCache;
  }
  const claves = (l) => new Set(l.map(C.clave));
  const lista = (id) => { const t = listas(); return t.find((x) => x.id === id) || t[0]; };
  const sonables = (l) => { if (l.id === 'fuera') return l.rolas; const f = claves(mem.fuera); return l.rolas.filter((r) => !f.has(C.clave(r))); };

  // ---------- Motor ----------
  const fuentesDe = (r) => C.fuentes(r, indice).filter((f) => f.tipo !== 'archivo' || (carpetas[f.ref.carpeta] && !noAbre(carpetas[f.ref.carpeta]) && carpetas[f.ref.carpeta].dir));
  const motor = new C.Motor({ salidas: { archivo, youtube, soundcloud }, fuentesDe, enLinea: () => navigator.onLine !== false, permiso: (r) => !!cerrada(r), aviso });
  let ultimo = 0; // segundo por el que va la rola
  function aviso(q) {
    if (q === 'fuente' && motor.fuente.tipo === 'archivo') mostrar('archivo');
    if (q === 'rola') { ultimo = 0; mem.rola = C.clave(motor.rola); guardar(); if (retoma && retoma.k !== mem.rola) retoma = null; guardarCola(); guardarMinuto(retoma ? retoma.s : 0); }
    if (q === 'estado' && motor.estado === 'suena' && canal) canal.postMessage('suena');
    if (q === 'estado' && motor.estado === 'suena' && retoma) { const s = retoma.s; retoma = null; motor.buscar(s); }
    if (q === 'salto') { const { primera, n } = motor.saltadas; nota(n === 1 ? 'No encontré de dónde sonar "' + primera.t + '". Sigo con la siguiente' : n + ' rolas no tienen de dónde sonar. Sigo con la que sí'); }
    if (q === 'cerradas') { const c = cerrada(motor.rola); nota('Salté rolas de ' + c.titulo + ' porque no la puedo abrir', () => permiso(c), c.estado === 'pide' ? 'Dar permiso' : 'Reintentar'); }
    if (q === 'permiso') { mostrar(''); $('cajatxt').textContent = 'Esta rola vive en ' + cerrada(motor.rola).titulo; const l = motor.lote, i = motor.i; permiso(cerrada(motor.rola), () => { if (motor.lote === l && motor.i === i && motor.estado === 'permiso') motor.ir(i); }); }
    if (q === 'caido') { mem.rola = C.clave(motor.rola); guardar(); guardarCola(); nota('YouTube o SoundCloud no están respondiendo. Me quedé en esta rola: dale play para intentar otra vez'); }
    if (q === 'atorado') nota('Ninguna rola de esta lista pudo sonar. Revisa tu internet o tus carpetas');
    if (q === 'sininternet' && ultimo > 5) retoma = { k: C.clave(motor.rola), s: ultimo };
    if (q === 'sininternet') nota('Sin internet. Retomo esta rola cuando vuelva');
    if (q === 'datos') { for (const l of [mem.agregadas, mem.quedo]) { const x = l.find((y) => C.clave(y) === C.clave(motor.rola)); if (x) Object.assign(x, { a: motor.rola.a, t: motor.rola.t, d: motor.rola.d, sinNombre: motor.rola.sinNombre }); } guardar(); }
    pintarEscuchar();
  }
  function tocarLista(id, i = 0, sinMezclar) {
    const l = lista(id); let r = sonables(l).map(copia); if (!r.length) { nota('Esta lista no tiene rolas por sonar'); return; }
    mem.lista = l.id; if (mem.azar && !sinMezclar) r = revolver(r);
    if (mem.azar && sinMezclar) { const [x] = r.splice(i, 1); r = [x, ...revolver(r)]; i = 0; }
    guardar(); motor.nombre = l.nombre; motor.cargar(r, i);
  }
  function revolver(r) { for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
  // La cola y el minuto se guardan para seguir donde te quedaste
  let puesta = null, largo = 0;
  function guardarCola() {
    const c = motor.cola, g = { nombre: motor.nombre, i: motor.i, n: c.length };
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
    motor.cola = c; motor.i = Math.min(c.length - 1, Math.max(0, Number(g.i) || 0)); motor.nombre = String(g.nombre || '');
    if (m && m.s > 5 && m.k === C.clave(motor.rola)) retoma = m; return true;
  }
  function dejarLista() {
    const l = lista(mem.lista), r = sonables(l).map(copia); if (!r.length) { if (l.id !== 'red-axes') { mem.lista = 'red-axes'; return dejarLista(); } return; }
    motor.nombre = l.nombre; motor.cola = r; motor.i = Math.max(0, r.findIndex((x) => C.clave(x) === mem.rola));
  }

  // ---------- Pintar ----------
  const ICONO = { play: 'M5 2l13 8-13 8z', pausa: 'M4 2h4.500v16H4zM11.500 2H16v16h-4.500z' };
  let verTodo = false, topeTabla = 100, abierta = mem.lista, arrastra = false;
  function fila(r, alTocar, clase, quitar) {
    const f = C.fuentes(r, indice)[0], k = C.clave(r), mala = motor.malas.has(k);
    const b = crear('button', { type: 'button', onclick: alTocar }, crear('span', { className: 'n' }, crear('b', { textContent: r.t }), crear('span', { textContent: r.a || 'Sin artista' })), crear('span', { className: 'f' + (f && f.tipo === 'archivo' ? ' mio' : ''), textContent: mala ? 'No sonó' : f ? C.NOMBRE[f.tipo] : 'Sin fuente' }), crear('span', { className: 'd', textContent: r.d ? C.tiempo(r.d) : '' }));
    b.dataset.k = k;
    const li = crear('li', { className: 'fila' + (mala ? ' mala' : '') + (clase || '') }, b);
    if (mala || !f) li.append(crear('a', { href: 'https://www.youtube.com/results?search_query=' + encodeURIComponent((r.a + ' ' + r.t).trim()), target: '_blank', rel: 'noopener', textContent: 'Buscar' }));
    if (quitar) { const x = crear('button', { type: 'button', className: 'quitar', textContent: '×', onclick: quitar }); x.setAttribute('aria-label', 'Quitar ' + r.t); li.append(x); }
    return li;
  }
  function pintarEscuchar() {
    const r = motor.rola, suena = motor.estado === 'suena', carga = motor.estado === 'cargando';
    if (r) { $('t').textContent = r.t; $('a').textContent = r.a || motor.nombre || ''; }
    $('icono').setAttribute('d', suena || carga ? ICONO.pausa : ICONO.play); $('play').setAttribute('aria-label', suena || carga ? 'Pausa' : 'Reproducir');
    document.title = r && suena ? r.t + ' · ' + r.a : 'Crate';
    const f = motor.fuente; $('desde').textContent = motor.estado === 'sininternet' ? 'Sin internet. Espero para seguir con esta rola.' : motor.estado === 'permiso' ? cerrada(motor.rola) && cerrada(motor.rola).estado === 'perdida' ? 'No encuentro la carpeta de esta rola.' : 'Falta tu permiso para abrir la carpeta. Dale play.' : motor.estado === 'caido' ? 'El servicio no respondió. Dale play para intentar otra vez.' : motor.estado === 'fin' ? 'Terminó la lista. Dale play para oírla otra vez.' : f ? motor.anuncio ? 'Anuncio de YouTube. Puedes saltarlo en el video.' : (carga ? 'Abriendo desde ' : 'Suena desde ') + (f.tipo === 'archivo' ? 'tu archivo.' : C.NOMBRE[f.tipo] + '.') : 'Tu archivo va primero. Si no lo tienes, Crate usa YouTube o SoundCloud.';
    const q = r && esta(claveLista(mem.quedo), r); $('si').setAttribute('aria-pressed', String(!!q)); $('si').textContent = q ? 'En tu lista' : 'Me la quedo';
    for (const x of ['si', 'no', 'ant', 'sig']) $(x).disabled = !r;
    $('mt').textContent = r ? r.t : ''; $('ma').textContent = r ? r.a : ''; $('micono').setAttribute('d', suena || carga ? ICONO.pausa : ICONO.play); $('mplay').setAttribute('aria-label', suena || carga ? 'Pausa' : 'Reproducir'); acomodar();
    $('barra').disabled = !f; $('mezclar').setAttribute('aria-pressed', String(mem.azar));
    const sig = motor.cola.slice(motor.i + 1), ver = verTodo ? sig.slice(0, 300) : sig.slice(0, 6);
    $('cuantas').textContent = (motor.nombre ? motor.nombre + ', ' : '') + (sig.length === 1 ? '1 rola' : sig.length + ' rolas');
    conFoco($('lista'), $('play'), () => $('lista').replaceChildren(...(ver.length ? ver.map((x, n) => { const i = motor.i + 1 + n; return fila(x, () => motor.ir(i)); }) : [crear('li', { className: 'vacio', textContent: 'No sigue nada. Pega más links o abre otra lista.' })])));
    $('mas').hidden = verTodo || sig.length <= 6; reloj(); if ('mediaSession' in navigator && r) { try { navigator.mediaSession.metadata = new MediaMetadata({ title: r.t, artist: r.a, album: 'Crate' }); navigator.mediaSession.playbackState = suena ? 'playing' : 'paused'; } catch (e) {} }
    if (!$('musica').hidden) pintarMusica();
  }
  // Al volver a pintar una lista, el teclado se queda en la misma rola
  function conFoco(caja, otro, pintar) { const a = document.activeElement, dentro = a && a !== caja && caja.contains(a), k = dentro && a.closest('li').querySelector('[data-k]').dataset.k; pintar(); if (dentro) ([...caja.querySelectorAll('[data-k]')].find((b) => b.dataset.k === k) || otro).focus({ preventScroll: true }); }
  // En Mi música el video y los mandos siguen a la vista
  function acomodar() { const m = !$('musica').hidden, hay = m && motor.i >= 0 && (motor.fuente || motor.estado === 'pausa' || motor.estado === 'sininternet' || motor.estado === 'permiso'); $('mini').hidden = !hay; $('escuchar').hidden = m && !hay; $('escuchar').classList.toggle('chiquito', !!hay); document.body.classList.toggle('conmini', !!hay); $('escuchar').dataset.sale = motor.fuente ? motor.fuente.tipo : ''; }
  const claveLista = (l) => l.map(C.clave);
  function reloj() {
    let { s, d } = motor.tiempo(); if (motor.estado === 'cargando') s = 0; if (retoma) s = retoma.s; const dur = d || (motor.rola && motor.rola.d) || 0, p = dur ? s / dur : 0;
    $('luz').setAttribute('d', C.luz(p)); $('va').textContent = C.tiempo(s); $('dura').textContent = C.tiempo(dur);
    if (!arrastra) $('barra').value = Math.round(p * 1000); $('barra').setAttribute('aria-valuetext', C.tiempo(s) + ' de ' + C.tiempo(dur));
  }
  function pintarMusica() {
    const todas = listas(), l = todas.find((x) => x.id === abierta) || todas[0], cont = []; let g = '';
    const act = document.activeElement, foco = act && act.dataset ? act.dataset.lista : null;
    for (const x of todas) { if (x.grupo !== g) { g = x.grupo; cont.push(crear('h2', { textContent: g })); } const b = crear('button', { type: 'button', onclick: () => { abierta = x.id; topeTabla = 100; pintarMusica(); } }, x.nombre, crear('span', { textContent: x.rolas.length.toLocaleString('es-MX') })); b.dataset.lista = x.id; if (x.id === l.id) b.setAttribute('aria-current', 'true'); cont.push(b); }
    $('listas').replaceChildren(...cont); if (foco) { const b = $('listas').querySelector('[data-lista="' + foco + '"]'); if (b) b.focus(); }
    const v = l.id === 'fuera' ? l.rolas : sonables(l), seg = v.reduce((a, r) => a + (r.d || 0), 0), completa = v.length && v.every((r) => r.d);
    $('lt').textContent = l.nombre; $('li').textContent = (v.length === 1 ? '1 rola' : v.length.toLocaleString('es-MX') + ' rolas') + (completa ? ', ' + (seg >= 3600 ? Math.floor(seg / 3600) + ' h ' : '') + Math.floor(seg % 3600 / 60) + ' min' : '');
    $('tocar').hidden = !v.length; $('tocar').textContent = v.length === 1 ? 'Reproducir' : 'Reproducir las ' + v.length.toLocaleString('es-MX');
    const actual = motor.fuente && motor.rola ? C.clave(motor.rola) : '';
    const vacios = { agregadas: 'Pega links o nombres arriba y aparecen aquí.', quedo: 'Las rolas que te quedas se juntan aquí.', fuera: 'Lo que descartas deja de sonar y queda aquí por si cambias de idea.' };
    const quitar = { agregadas: 'agregadas', quedo: 'quedo', fuera: 'fuera' }[l.id];
    conFoco($('tabla'), $('tocar'), () => $('tabla').replaceChildren(...(v.length ? v.slice(0, topeTabla).map((r, i) => fila(r, () => { tocarLista(l.id, i, true); ver('escuchar'); $('play').focus({ preventScroll: true }); }, C.clave(r) === actual ? ' ahora' : '', quitar ? () => { const k = C.clave(r); mem[quitar] = mem[quitar].filter((x) => C.clave(x) !== k); guardar(); pintarTodo(); ($('tocar').hidden ? $('lt') : $('tocar')).focus(); } : null)) : [crear('li', { className: 'vacio', textContent: vacios[l.id] || 'Esta lista está vacía.' })])));
    $('mastabla').hidden = v.length <= topeTabla; pintarCarpetas();
  }
  function pintarCarpetas() {
    if ($('musica').hidden) return;
    $('carpetas').replaceChildren(...Object.values(carpetas).map((c) => {
      const n = c.archivos.length.toLocaleString('es-MX'), txt = { nada: c.ayuda, leyendo: 'Leyendo, van ' + (c.van || 0).toLocaleString('es-MX') + ' rolas', lista: n + ' rolas listas para sonar', pide: n + ' rolas. El navegador pide tu permiso para abrirlas', perdida: 'No encuentro esta carpeta. Conecta el disco o elígela otra vez', error: 'No se pudo leer la carpeta' }[c.estado];
      const b = crear('button', { type: 'button', disabled: c.estado === 'leyendo', className: c.estado === 'pide' ? 'pide' : '', textContent: { nada: 'Elegir carpeta', leyendo: 'Leyendo', lista: 'Actualizar', pide: 'Dar permiso', perdida: 'Reintentar', error: 'Elegir carpeta' }[c.estado], onclick: () => c.estado === 'lista' ? leerCarpeta(c) : noAbre(c) ? permiso(c) : conectar(c) });
      const otra = c.estado === 'lista' || c.estado === 'perdida' ? crear('button', { type: 'button', textContent: 'Cambiar', onclick: () => conectar(c) }) : null;
      return crear('div', { className: 'carpeta' }, crear('div', {}, crear('b', { textContent: c.nombre }), crear('span', { textContent: txt })), crear('div', {}, b, otra ? ' ' : null, otra));
    }));
  }
  function pintarTodo() { pintarEscuchar(); if (!$('musica').hidden) pintarMusica(); }
  function ver(v) { $('musica').hidden = v !== 'musica'; acomodar(); document.querySelectorAll('[data-ver]').forEach((b) => { if (b.dataset.ver === v) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); if (v === 'musica') pintarMusica(); scrollTo(0, 0); }
  $('mplay').onclick = () => motor.alternar(); $('msig').onclick = () => motor.siguiente();
  let tNota; function nota(txt, deshacer, boton) { const n = $('nota'), b = n.querySelector('button'); n.querySelector('span').textContent = txt; b.textContent = boton || 'Deshacer'; b.hidden = !deshacer; b.onclick = () => { n.hidden = true; if (deshacer) deshacer(); }; n.hidden = false; clearTimeout(tNota); tNota = setTimeout(() => { n.hidden = true; }, boton ? 20000 : deshacer ? 9000 : 6000); }

  // ---------- Acciones ----------
  $('play').onclick = () => motor.alternar(); $('sig').onclick = () => motor.siguiente(); $('ant').onclick = () => motor.anterior();
  $('si').onclick = () => { const r = motor.rola; if (!r) return; const k = C.clave(r); if (claveLista(mem.quedo).includes(k)) mem.quedo = mem.quedo.filter((x) => C.clave(x) !== k); else { mem.quedo.unshift(copia(r)); nota('"' + r.t + '" quedó en tu lista'); } guardar(); pintarEscuchar(); };
  $('no').onclick = () => {
    const r = motor.rola; if (!r) return; const k = C.clave(r), i = motor.i, sonaba = ['suena', 'cargando'].includes(motor.estado), minuto = retoma ? retoma.s : ultimo, estabaEn = claveLista(mem.quedo).indexOf(k), lote = motor.lote;
    if (!claveLista(mem.fuera).includes(k)) mem.fuera.unshift(copia(r)); mem.quedo = mem.quedo.filter((x) => C.clave(x) !== k); guardar();
    motor.parar(); motor.cola.splice(i, 1); setTimeout(guardarCola);
    if (!motor.cola.length) { motor.i = -1; motor.estado = 'quieto'; $('t').textContent = 'Dale play'; $('a').textContent = 'Abre una lista en Mi música'; pintarEscuchar(); } else if (i >= motor.cola.length) { motor.i = motor.cola.length - 1; motor.estado = 'fin'; pintarEscuchar(); } else if (sonaba) motor.ir(i); else { motor.i = i; motor.estado = 'quieto'; pintarEscuchar(); }
    nota('Descartada: "' + r.t + '"', () => { mem.fuera = mem.fuera.filter((x) => C.clave(x) !== k); if (estabaEn >= 0 && !claveLista(mem.quedo).includes(k)) mem.quedo.splice(estabaEn, 0, copia(r)); guardar();
      if (motor.lote !== lote) { pintarTodo(); return; } // ya hay otra lista sonando: no se toca
      const j = Math.min(i, motor.cola.length); const sigue = motor.i === i || motor.i < 0 || motor.estado === 'fin'; motor.cola.splice(j, 0, r); if (sigue) { motor.parar(); retoma = minuto > 5 ? { k, s: minuto } : null; }
      if (sigue && sonaba) motor.ir(j); else { if (sigue) { motor.i = j; motor.estado = 'quieto'; } else if (j <= motor.i) motor.i++; guardarCola(); pintarTodo(); }
    });
  };
  $('mezclar').onclick = () => { mem.azar = !mem.azar; guardar(); const pas = motor.cola.slice(0, motor.i + 1); let sig = motor.cola.slice(motor.i + 1); if (mem.azar) sig = revolver(sig); else { const orden = claveLista(lista(mem.lista).rolas), pos = (r) => { const p = orden.indexOf(C.clave(r)); return p < 0 ? 1e9 : p; }; sig.sort((a, b) => pos(a) - pos(b)); } motor.cola = pas.concat(sig); guardarCola(); pintarEscuchar(); };
  $('mas').onclick = () => { verTodo = true; pintarEscuchar(); const b = $('lista').querySelector('li:nth-child(7) button'); if (b) b.focus({ preventScroll: true }); }; $('mastabla').onclick = () => { const n = topeTabla; topeTabla += 200; pintarMusica(); const b = $('tabla').querySelector('li:nth-child(' + (n + 1) + ') button'); if (b) b.focus({ preventScroll: true }); };
  $('tocar').onclick = () => { tocarLista(abierta); ver('escuchar'); };
  document.querySelectorAll('[data-ver]').forEach((b) => { b.onclick = () => ver(b.dataset.ver); });
  $('barra').oninput = () => { arrastra = true; }; $('barra').onchange = () => { const { d } = motor.tiempo(); if (d) motor.buscar($('barra').value / 1000 * d); arrastra = false; }; for (const x of ['pointerup', 'pointercancel', 'blur', 'keyup']) $('barra').addEventListener(x, () => setTimeout(() => { arrastra = false; }));
  $('vol').value = vol; $('vol').oninput = () => { vol = mem.vol = Number($('vol').value); motor.volumen(vol); guardar(); };
  $('texto').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('pegar').requestSubmit(); } };
  $('pegar').onsubmit = (e) => {
    e.preventDefault(); const { rolas, avisos } = C.leerPegado($('texto').value); if (!rolas.length) { nota(avisos[0] || 'Pega un link o escribe Artista - Rola'); return; }
    const ya = new Set(claveLista(mem.agregadas)), acabo = ['fin', 'atorado'].includes(motor.estado), enCola = new Set(claveLista(motor.cola.slice(acabo ? motor.i + 1 : Math.max(0, motor.i)))), nuevaDesde = motor.cola.length; let n = 0;
    for (const r of rolas) { const k = C.clave(r); if (!ya.has(k)) { mem.agregadas.push(copia(r)); ya.add(k); } if (!enCola.has(k)) { motor.cola.push(copia(r)); enCola.add(k); n++; } }
    const sin = rolas.filter((r) => !C.fuentes(r, indice).length).length; mem.fuera = mem.fuera.filter((x) => !claveLista(rolas).includes(C.clave(x))); guardar(); $('texto').value = '';
    if (n && (acabo || motor.i < 0)) { motor.i = nuevaDesde; motor.estado = 'quieto'; } guardarCola(); nota((!n ? 'Ya estaba en la cola' : n === 1 ? '1 rola va al final de la cola' : n + ' rolas van al final de la cola') + (sin ? '. ' + (sin === 1 ? '1 todavía no tiene' : sin + ' todavía no tienen') + ' de dónde sonar' : '') + (avisos.length ? '. ' + avisos[0] + (avisos.length > 1 ? '. Tampoco pude con ' + (avisos.length === 2 ? 'otra línea' : 'otras ' + (avisos.length - 1) + ' líneas') : '') : '')); pintarTodo();
  };
  // Despues de un clic, espacio siempre es play o pausa; con Tab, espacio usa el boton elegido
  let raton = true; addEventListener('pointerdown', () => { raton = true; });
  // Otra pestaña cambio tus listas
  addEventListener('storage', (e) => { if (e.key !== LLAVE || !e.newValue) return; try { const x = JSON.parse(e.newValue); for (const l of ['quedo', 'fuera', 'agregadas']) if (Array.isArray(x[l])) mem[l] = x[l].filter(buena); pintarTodo(); } catch (z) {} });
  addEventListener('keydown', (e) => { if (e.key === 'Tab') raton = false; if ((e.target.closest('input,textarea') && !(raton && e.target.type === 'range')) || e.ctrlKey || e.metaKey || e.altKey || (e.code === 'Space' && !raton && e.target.closest('button,a'))) return; if (e.code === 'Space') { e.preventDefault(); motor.alternar(); } else if (e.key === 'ArrowRight') { e.preventDefault(); motor.siguiente(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); motor.anterior(); } });
  const canal = window.BroadcastChannel ? new BroadcastChannel('crate') : null; if (canal) canal.onmessage = () => { if (motor.estado === 'suena' || motor.estado === 'cargando') { motor.alternar(); nota('Pausé aquí porque Crate suena en otra pestaña'); } };
  addEventListener('online', () => motor.reintentar());
  if ('mediaSession' in navigator) for (const [a, f] of [['play', () => { if (motor.estado !== 'suena' && motor.estado !== 'cargando') motor.alternar(); }], ['pause', () => { if (motor.estado === 'suena' || motor.estado === 'cargando') motor.alternar(); }], ['nexttrack', () => motor.siguiente()], ['previoustrack', () => motor.anterior()]]) { try { navigator.mediaSession.setActionHandler(a, f); } catch (e) {} }
  let tic = 0; setInterval(() => { if (!motor.fuente) return; reloj(); if (motor.estado === 'suena' && !retoma) ultimo = motor.tiempo().s; motor.latido(); if (motor.estado === 'suena' && ++tic % 10 === 0) guardarMinuto(motor.tiempo().s); }, 500);
  if (!retomar()) dejarLista(); pintarEscuchar(); recordarCarpetas();
  window.__crate = { motor, carpetas };
})();
