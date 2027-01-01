// CRATE · pantalla y salidas de audio
(function () {
  'use strict';
  const C = window.Crate, D = window.CrateDatos, S = window.CrateServidor, N = window.CrateDescubre, $ = (id) => document.getElementById(id);
  const crear = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos.filter((h) => h != null)); return e; };

  // ---------- Memoria de este navegador ----------
  const LLAVE = 'crate-v2';
  const base = { quedo: [], fuera: [], agregadas: [], lista: 'red-axes', rola: '', vol: 80, azar: false, mias: [], incluir: [], sincola: false, orden: {}, radio: true, repite: '', sabias: [], nuevas: 0 };
  let mem; try { mem = { ...base, ...JSON.parse(localStorage.getItem(LLAVE) || '{}') }; } catch (e) { mem = { ...base }; }
  const buena = (r) => r && typeof r === 'object' && typeof r.t === 'string' && typeof r.a === 'string';
  for (const x of ['quedo', 'fuera', 'agregadas']) mem[x] = Array.isArray(mem[x]) ? mem[x].filter(buena) : [];
  const sanasMias = (m) => (Array.isArray(m) ? m : []).filter((l) => l && typeof l.id === 'string' && typeof l.nombre === 'string' && Array.isArray(l.rolas)).map((l) => ({ id: l.id, nombre: l.nombre, sp: !!l.sp, rolas: l.rolas.filter(buena) }));
  mem.mias = sanasMias(mem.mias); if (!Array.isArray(mem.incluir)) mem.incluir = []; delete mem.sellos; if (!mem.orden || typeof mem.orden !== 'object') mem.orden = {}; const sanasSabias = (m) => (Array.isArray(m) ? m : []).filter((l) => l && typeof l.id === 'string' && typeof l.nombre === 'string' && l.regla && typeof l.regla === 'object'); mem.sabias = sanasSabias(mem.sabias);
  mem.vol = Number.isFinite(mem.vol) ? Math.min(100, Math.max(0, mem.vol)) : 80;
  const lee = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, pon = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let retoma = null; // minuto donde se quedó la rola la última vez
  let tSincro = 0; const pideSincro = () => { if (!srv || aplicando) return; clearTimeout(tSincro); tSincro = setTimeout(() => sincro(), 4000); };
  let srv = null, aplicando = false; // tu PC
  // Si ya no cabe, se regresa a lo ultimo guardado: nada se muestra como hecho sin estarlo
  const guardar = () => {
    try { localStorage.setItem(LLAVE, JSON.stringify(mem)); } catch (e) {
      let g = null; try { g = JSON.parse(localStorage.getItem(LLAVE)); } catch (x) {} if (g) { Object.assign(mem, { ...base, ...g }); mem.mias = sanasMias(mem.mias); mem.sabias = sanasSabias(mem.sabias); }
      setTimeout(() => { pintarTodo(); if (!listas().some((l) => l.id === abierta) && !virtual(abierta)) ver('lista', 'red-axes'); nota('No cupo en este navegador, así que no lo guardé. Prueba con menos rolas'); }, 0); return false;
    }
    pideSincro(); return true;
  };
  const bd = () => new Promise((ok, no) => { const r = indexedDB.open('crate', 1); r.onupgradeneeded = () => r.result.createObjectStore('carpetas'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const bdDo = async (modo, fn) => { const d = await bd(); return new Promise((ok, no) => { const tx = d.transaction('carpetas', modo), r = fn(tx.objectStore('carpetas')); tx.oncomplete = () => { d.close(); ok(r.result); }; tx.onerror = () => { d.close(); no(tx.error); }; }); };

  // ---------- Carpetas de la compu ----------
  const AUDIO = /\.(mp3|wav|flac|m4a|aac|ogg|opus|aiff?)$/i;
  const carpetas = {
    promos: { id: 'promos', nombre: 'Promos', titulo: 'promos', ayuda: 'La carpeta de Drive donde Frijol deja las promos', dir: null, estado: 'nada', archivos: [], omitidas: [], cortas: 0, saltadas: 0 },
    biblioteca: { id: 'biblioteca', nombre: 'Tu biblioteca', titulo: 'tu biblioteca', ayuda: 'La carpeta donde vive tu música', dir: null, estado: 'nada', archivos: [], omitidas: [], cortas: 0, saltadas: 0 }
  };
  let indice = null;
  // Varias carpetas se ven como una sola: la primera va en la raiz y las demas cuelgan con su nombre
  function juntar(dirs) {
    if (dirs.length < 2) return dirs.length ? dirs[0].h : null; const [uno, ...mas] = dirs;
    const como = (x) => ({ kind: 'directory', name: x.alias, values: () => x.h.values(), getDirectoryHandle: (n) => x.h.getDirectoryHandle(n), getFileHandle: (n) => x.h.getFileHandle(n) });
    const todos = async (que) => { let p = 'granted'; for (const x of dirs) { const q = await x.h[que]({ mode: 'read' }); if (q !== 'granted') p = q; } return p; };
    const w = { kind: 'directory', name: uno.h.name, muerta: false, async *values() { w.muerta = false; try { for await (const e of uno.h.values()) yield e; } catch (e) { w.muerta = true; } for (const x of mas) yield como(x); },
      async getDirectoryHandle(n) { const x = mas.find((y) => y.alias === n); return x ? como(x) : uno.h.getDirectoryHandle(n); }, getFileHandle: (n) => uno.h.getFileHandle(n), queryPermission: () => todos('queryPermission'), requestPermission: () => todos('requestPermission') };
    return w;
  }
  const cuida = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {} }; // que el navegador no lo borre para hacer espacio
  // Para encontrar tu archivo de una rola tambien sirven los que no traen datos completos
  const armarIndice = () => {
    const todo = [...carpetas.promos.archivos, ...carpetas.biblioteca.archivos, ...carpetas.biblioteca.omitidas].map((f) => ({ ruta: f.ruta, carpeta: f.carpeta, nombre: f.a && f.t ? f.a + ' - ' + f.t + '.x' : f.nombre }));
    indice = todo.length ? C.indexar(todo) : null;
  };
  async function leerCarpeta(c) {
    if (c.remoto) return leerServidor(true);
    const lista = [], rotas = []; let malas = 0, saltadas = 0, proyectos = 0, ultimo = 0; const filtra = c.id === 'biblioteca', turno = c.turno = (c.turno || 0) + 1, sigue = () => c.turno === turno, primera = !c.archivos.length;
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
        if (e.kind === 'directory') { if (filtra && D.deSamples(e.name)) { saltadas++; continue; } try { await entrar(e, ruta + e.name + '/'); } catch (x) { malas++; rotas.push(ruta + e.name + '/'); } }
        else if (AUDIO.test(e.name)) { lista.push({ nombre: e.name, ruta: ruta + e.name, carpeta: c.id, h: e }); c.van = lista.length; avance(); }
      }
    };
    try { await entrar(c.dir, ''); }
    catch (e) { if (!sigue()) return; c.estado = c.archivos.length ? 'perdida' : 'error'; pintarTodo(); nota('No encuentro la carpeta de ' + c.titulo + '. Conecta el disco o elígela otra vez', c.archivos.length ? () => permiso(c) : null, 'Reintentar'); return; }
    if (!sigue()) return;
    // Lo de una carpeta que hoy no abrio (disco desconectado, sin permiso) se queda como estaba
    if (c.dir.muerta) malas++; const extras = (c.dirs || []).slice(1).map((x) => x.alias + '/'), vistas = new Set(lista.map((f) => f.ruta)), deRota = (f) => !vistas.has(f.ruta) && (rotas.some((x) => f.ruta.startsWith(x)) || (c.dir.muerta && !extras.some((x) => f.ruta.startsWith(x))));
    const quedan = malas ? [...c.archivos, ...c.omitidas].filter(deRota) : [];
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
          const n = i++, f = lista[n]; let m = { t: '', a: '', d: 0 }, cu = 0;
          try { const x = await f.h.getFile(), firma = x.size + '.' + x.lastModified, v = sabe.get(f.ruta); m = v && v[0] === firma ? v[1] : await D.leerDatos(x); cu = x.lastModified; nuevo.set(f.ruta, [firma, { t: m.t, a: m.a, g: m.g, d: m.d }]); }
          catch (e) { fallos++; if (!seFue && !await existe(c)) seFue = true; if (antes.has(f.ruta)) res[n] = antes.get(f.ruta); hechas++; continue; } // no se pudo abrir: se queda como estaba
          let mot = D.motivo(f.ruta, m); if (mem.incluir.includes(f.ruta)) mot = '';
          const x = { nombre: f.nombre, ruta: f.ruta, carpeta: c.id, d: m.d || 0, g: m.g || '', c: cu }; if (D.lleno(m.t, true)) x.t = m.t; if (D.lleno(m.a)) x.a = m.a; if (mot) x.motivo = mot; else if (!x.a && D.esMia(f.ruta)) x.a = 'YemeroFoni'; res[n] = x;
          c.van = ++hechas; avance(); if (primera && (hechas === 200 || hechas % 3000 === 0)) { publica(); pintarTodo(); c.leida = 0; guardarCarpeta(c); }
          if (Date.now() - guardado > 15000) { guardado = Date.now(); recuerda(); } // si cierras a la mitad, no empieza de cero
        }
      };
      await Promise.all(Array.from({ length: 8 }, obrero)); if (!sigue()) return; recuerda();
      if (seFue) { if (primera) publica(); c.estado = 'perdida'; c.leida = 0; pintarTodo(); guardarCarpeta(c); nota('Perdí la carpeta de ' + c.titulo + ' mientras la leía. Lo que ya tenía sigue igual', () => permiso(c), 'Reintentar'); return; }
      malas += fallos; res.push(...quedan); publica(); c.saltadas = saltadas; c.proyectos = proyectos;
    } else c.archivos = [...lista.map((f) => ({ nombre: f.nombre, ruta: f.ruta, carpeta: f.carpeta })), ...quedan];
    c.estado = 'lista'; armarIndice(); pintarTodo();
    if (malas) nota((malas === 1 ? '1 archivo o carpeta no se pudo' : malas.toLocaleString('es-MX') + ' archivos o carpetas no se pudieron') + ' leer. Lo intento otra vez cuando abras Crate');
    if (malas) c.leida = 0; guardarCarpeta(c, malas ? 0 : Date.now());
  }
  const guardarCarpeta = (c, leida) => { if (leida) c.leida = leida; const corta = (f) => { const x = { ...f }; delete x.n; return x; }; bdDo('readwrite', (s) => s.put({ v: 3, dir: c.dirs && c.dirs[0] ? c.dirs[0].h : c.dir, dirs: c.dirs, leida: c.leida, archivos: c.archivos.map(corta), omitidas: c.omitidas.map(corta), cortas: c.cortas, saltadas: c.saltadas, proyectos: c.proyectos, iguales: c.iguales }, c.id)).catch(() => {}); };
  // Omitida por falta de datos, pero si es una rola
  function incluir(r) { const c = carpetas.biblioteca, i = c.omitidas.findIndex((f) => f.ruta === r.archivo); if (i < 0) return; const f = { ...c.omitidas[i] }; delete f.motivo; c.omitidas = c.omitidas.filter((x, n) => n !== i); c.archivos = [...c.archivos, f]; mem.incluir.push(f.ruta); guardar(); guardarCarpeta(c); armarIndice(); pintarTodo(); nota('"' + r.t + '" ya está en tu biblioteca'); }
  async function conectar(c) {
    if (c.remoto) return conectarPC();
    if (!window.showDirectoryPicker) { nota('Para usar tu música abre Crate en Chrome o Edge en tu compu'); return; }
    let dir; try { dir = await window.showDirectoryPicker({ id: 'crate-' + c.id, mode: 'read', ...(c.id === 'biblioteca' ? { startIn: 'music' } : {}) }); } catch (e) { if (e.name !== 'AbortError') nota('El navegador no dejó abrir esa carpeta'); return; }
    // Elegir otra carpeta suma. Si es la misma o ya estaba adentro, solo se actualiza; si contiene a la anterior, la reemplaza sin perder nada
    cuida(); if (!c.dirs) c.dirs = c.dir ? [{ alias: '', h: c.dir }] : []; let dentro = false; const sobran = [];
    for (const x of c.dirs) { try { if (await x.h.isSameEntry(dir) || await x.h.resolve(dir)) { dentro = true; break; } if (await dir.resolve(x.h)) sobran.push(x); } catch (e) {} }
    const tenia = c.archivos.length;
    if (!dentro) { c.dirs = c.dirs.filter((x) => !sobran.includes(x)); if (!c.dirs.length || sobran.some((x) => !x.alias)) { c.dirs.unshift({ alias: '', h: dir }); } else { let a = dir.name, n = 2; while (c.dirs.some((x) => x.alias === a) || c.archivos.some((f) => f.ruta.startsWith(a + '/'))) a = dir.name + ' ' + n++; c.dirs.push({ alias: a, h: dir }); } }
    c.dir = juntar(c.dirs); c.leida = 0; if (c.dir.requestPermission && c.dirs.length > 1) { try { await c.dir.requestPermission(); } catch (e) {} } guardarCarpeta(c); await leerCarpeta(c); if (tenia && c.estado === 'lista') nota(dentro ? 'Esa carpeta ya estaba. La actualicé: ' + rolasN(c.archivos.length) : 'Sumé ' + dir.name + '. Ahora son ' + rolasN(c.archivos.length)); if (motor.estado === 'permiso' && motor.lista) motor.ir(motor.i);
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
  const existe = async (c) => { for (const h of c.dirs && c.dirs.length > 1 ? c.dirs.map((x) => x.h) : [c.dir]) { try { await h.values().next(); return true; } catch (e) {} } return false; };
  function quitarCarpeta(c, x) {
    const antes = { dirs: c.dirs, dir: c.dir, archivos: c.archivos, omitidas: c.omitidas, estado: c.estado }, resto = c.dirs.filter((y) => y !== x), otras = resto.map((y) => y.alias + '/').filter((a) => a !== '/'), es = (f) => x.alias ? f.ruta.startsWith(x.alias + '/') : !otras.some((a) => f.ruta.startsWith(a));
    c.turno = (c.turno || 0) + 1; c.archivos = c.archivos.filter((f) => !es(f)); c.omitidas = c.omitidas.filter((f) => !es(f));
    c.dirs = resto; c.dir = juntar(resto); c.estado = resto.length ? 'lista' : 'nada';
    if (c.dir) guardarCarpeta(c); else bdDo('readwrite', (s) => s.delete(c.id)).catch(() => {}); armarIndice(); pintarTodo(); nota('Quité ' + x.h.name, () => { Object.assign(c, antes); guardarCarpeta(c); armarIndice(); pintarTodo(); });
  }
  const noAbre = (c) => c.estado === 'pide' || c.estado === 'perdida';
  const cerrada = (r) => r.archivo && carpetas[r.carpeta] && noAbre(carpetas[r.carpeta]) ? carpetas[r.carpeta] : null;
  async function recordarCarpetas() {
    await recordarServidor();
    for (const c of Object.values(carpetas)) {
      if (c.remoto) continue; let g; try { g = await bdDo('readonly', (s) => s.get(c.id)); } catch (e) { continue; }
      if (!g || !g.dir) continue;
      c.dirs = Array.isArray(g.dirs) && g.dirs.length ? g.dirs : [{ alias: '', h: g.dir }]; c.dir = juntar(c.dirs); Object.assign(c, { archivos: g.archivos || [], omitidas: g.omitidas || [], cortas: g.cortas || 0, saltadas: g.saltadas || 0, proyectos: g.proyectos || 0, iguales: g.iguales || 0, leida: g.v === 3 ? g.leida || 0 : 0 });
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

  // ---------- Tu PC ----------
  let todoPC = []; // todo lo que hay en tu PC, tambien lo que la biblioteca esconde
  const idsPC = new Map(); let estadoPC = 'nada', leyendoPC = false;
  const puedeAiff = (() => { try { return !!new Audio().canPlayType('audio/aiff'); } catch (e) { return false; } })();
  function usarPC(l) {
    const b = carpetas.biblioteca, p = carpetas.promos, si = [], no = [], pr = [], ya = new Set(); let cortas = 0, iguales = 0; idsPC.clear(); todoPC = l.filter((f) => f.d >= 60).map((f) => ({ ruta: f.ruta, nombre: f.nombre, t: f.t, d: f.d })); yfV = null;
    for (const f of l) {
      idsPC.set(f.ruta, f.id); if (/^promos\//i.test(f.ruta)) { pr.push({ nombre: f.a && f.t ? f.a + ' - ' + f.t + '.x' : f.nombre, ruta: f.ruta, carpeta: 'promos', d: f.d }); continue; }
      let m = D.motivo(f.ruta, f); if (mem.incluir.includes(f.ruta)) m = ''; if (m === 'sample') { cortas++; continue; }
      const x = { nombre: f.nombre, ruta: f.ruta, carpeta: 'biblioteca', d: f.d, g: f.g, b: f.b, y: f.y, c: f.c }; if (D.lleno(f.t, true)) x.t = f.t; if (D.lleno(f.a)) x.a = f.a; if (m) { no.push({ ...x, motivo: m }); continue; } if (!x.a && D.esMia(f.ruta)) x.a = 'YemeroFoni';
      if (x.a && x.t && x.d) { const k = C.norm(x.a) + '|' + C.norm(x.t); if ([x.d - 1, x.d, x.d + 1].some((q) => ya.has(k + q))) { iguales++; continue; } ya.add(k + x.d); }
      si.push(x);
    }
    Object.assign(b, { archivos: si, omitidas: no, cortas, iguales, saltadas: 0, proyectos: 0, remoto: true, estado: 'lista' }); if (!p.dir && pr.length) Object.assign(p, { archivos: pr, remoto: true, estado: 'lista' }); armarIndice();
  }
  async function recordarServidor() {
    const cfg = lee('crate-servidor'); if (!cfg || !cfg.url) return; srv = S.crear(cfg); let g = null; try { g = await bdDo('readonly', (s) => s.get('servidor')); } catch (e) {}
    carpetas.biblioteca.remoto = true; if (g && Array.isArray(g.l)) { usarPC(g.l); carpetas.biblioteca.leida = g.en; } estadoPC = 'lista'; pintarTodo(); sincro(); if (!g || Date.now() - g.en > (chico.matches ? 864e5 : 36e5)) leerServidor();
  }
  async function leerServidor(dilo) {
    if (!srv || leyendoPC) return; const b = carpetas.biblioteca, yo = srv; leyendoPC = true; b.estado = 'leyendo'; b.van = 0; b.de = 0; pintarCarpetas();
    try { const l = await yo.rolas((n) => { b.van = n; pintarCarpetas(); }); if (yo !== srv) return; if (!l.length && b.archivos.length) { b.estado = 'lista'; if (dilo) nota('Tu PC contestó sin música, quizá todavía la está leyendo. Dejé la que ya tenías'); return; } usarPC(l); b.leida = Date.now(); estadoPC = 'lista'; bdDo('readwrite', (s) => s.put({ l, en: b.leida }, 'servidor')).catch(() => {}); if (dilo) nota(rolasN(b.archivos.length) + ' de tu PC, listas'); }
    catch (e) { if (yo !== srv) return; estadoPC = e.tipo; b.estado = 'lista'; if (dilo) nota(fallaPC(e.tipo)); }
    finally { leyendoPC = false; pintarTodo(); }
  }
  const fallaPC = (t) => t === 'lleno' ? 'Tus listas ya no caben en este navegador. Quita alguna muy grande y vuelve a sincronizar' : t === 'clave' ? 'Tu PC no aceptó el usuario o la contraseña' : t === 'lejos' ? 'No alcanzo tu PC. Revisa que esté prendida y que Tailscale esté activo en los dos aparatos' : 'Tu PC contestó algo que no entendí. Intenta otra vez';
  function conectarPC() {
    const c = lee('crate-servidor') || {};
    formulario({ titulo: 'Conectar tu PC', texto: [crear('p', { textContent: 'Tu música suena desde tu compu, aquí y en tu celular, y tus listas quedan iguales en todos lados.' })], boton: 'Conectar', campos: [
      { id: 'url', nombre: 'Dirección', valor: c.url || '', ayuda: 'https://tu-pc.tu-red.ts.net' }, { id: 'u', nombre: 'Usuario', valor: c.u || '' }, { id: 'p', nombre: 'Contraseña', tipo: 'password' }] }, async (v, di) => {
      const url = S.direccion(v.url); if (!url) return di('Esa dirección tiene que empezar con https'); if (!v.u || !v.p) return di('Escribe tu usuario y tu contraseña');
      const cfg = { url, ...S.firma(v.u, v.p) }, x = S.crear(cfg); di('Conectando'); try { await x.ping(); } catch (e) { return di(fallaPC(e.tipo)); }
      srv = x; estadoPC = 'lista'; carpetas.biblioteca.remoto = true; pon('crate-servidor', cfg); setTimeout(async () => { nota('Conectado con tu PC'); await sincro(); leerServidor(true); }); return true;
    });
  }
  function dejarPC() { srv = null; todoPC = []; yfV = null; clearTimeout(tSincro); try { localStorage.removeItem('crate-servidor'); } catch (e) {} bdDo('readwrite', (s) => s.delete('servidor')).catch(() => {}); for (const c of Object.values(carpetas)) if (c.remoto) Object.assign(c, { remoto: false, archivos: [], omitidas: [], estado: 'nada' }); armarIndice(); recordarCarpetas(); nota('Desconecté tu PC. Tus listas siguen aquí'); }

  // ---------- Tus listas, iguales en todos lados ----------
  const aparato = lee('crate-aparato') || (() => { const x = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); pon('crate-aparato', x); return x; })();
  const conteos = (() => { const c = lee('crate-conteos'); return c && typeof c === 'object' && !Array.isArray(c) ? c : {}; })(); if (!conteos[aparato]) conteos[aparato] = {};
  let sumaV = null; const conteo = { de(k) { if (!sumaV) { sumaV = new Map(); for (const l of Object.values(conteos)) for (const [q, v] of Object.entries(l)) { const a = sumaV.get(q); sumaV.set(q, a ? [a[0] + v[0], Math.max(a[1], v[1])] : v); } } return sumaV.get(k); }, mas(k) { const l = conteos[aparato], n = l[k]; l[k] = [n ? n[0] + 1 : 1, Date.now()]; sumaV = null; pon('crate-conteos', conteos); } };
  function miCopia() { const p = { quedo: mem.quedo, fuera: mem.fuera, agregadas: mem.agregadas, incluir: mem.incluir, sabias: mem.sabias, orden: mem.orden, filas: mem.mias.map((l) => l.id) }; for (const l of mem.mias) p['l:' + l.id] = { nombre: l.nombre, sp: !!l.sp, rolas: l.rolas }; return JSON.parse(JSON.stringify({ v: 3, p, u: Object.fromEntries(hallados), c: conteos, r: recientes, ...(lee('crate-google') ? { g: { k: lee('crate-google'), en: lee('crate-google-en') || 1 } } : {}) })); }
  function usarCopia(d) {
    aplicando = true; const p = d.p, l = (x) => (Array.isArray(p[x]) ? p[x] : []);
    const igualA = (a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) a.splice(0, a.length, ...b); return a; }; // mismos objetos: un menu abierto o un Deshacer siguen sirviendo
    mem.quedo = l('quedo').filter(buena); mem.fuera = l('fuera').filter(buena); igualA(mem.agregadas, l('agregadas').filter(buena)); mem.incluir = l('incluir').filter((x) => typeof x === 'string'); mem.sabias = sanasSabias(l('sabias')); mem.orden = p.orden && typeof p.orden === 'object' ? p.orden : {};
    const filas = l('filas'), i = (x) => { const n = filas.indexOf(x.id); return n < 0 ? 1e6 : n; }; mem.mias = sanasMias(Object.entries(p).filter(([k, x]) => k.startsWith('l:') && x).map(([k, x]) => ({ ...x, id: k.slice(2) }))).sort((a, b) => i(a) - i(b)).map((x) => { const v = mem.mias.find((y) => y.id === x.id); if (!v) return x; v.nombre = x.nombre; v.sp = x.sp; igualA(v.rolas, x.rolas); return v; });
    for (const [k, v] of Object.entries(d.u || {})) if (typeof v === 'string') hallados.set(k, v); pon('crate-hallados', Object.fromEntries(hallados)); Object.assign(conteos, d.c || {}); sumaV = null; pon('crate-conteos', conteos); if (Array.isArray(d.r)) { recientes.splice(0, recientes.length, ...d.r.filter(buena)); pon('crate-recientes', recientes); }
    // La clave de YouTube viaja solo por tu PC, nunca en el archivo de copia
    if (d.g && d.g.k && d.g.k !== lee('crate-google')) { pon('crate-google', d.g.k); pon('crate-google-en', d.g.en); yt.clave = d.g.k; yt.estado = ''; yt.q = ''; sinCupo = 0; sinSuerte = 0; setTimeout(() => nota('La búsqueda en YouTube ya quedó activa en este aparato'), 2500); }
    if (motor.repite !== undefined) sabiasEn = 0; const cupo = guardar(); aplicando = false; pintarTodo(); return cupo;
  }
  const plana = (x) => JSON.stringify([x.p, x.u || {}, x.c || {}, { r: x.r || [], ...(x.g ? { g: x.g.k + x.g.en } : {}) }].map((o) => Object.entries(o).sort(([a], [b]) => a < b ? -1 : 1)));
  let enSincro = null, otraVez = false, sincroOk = 0;
  function sincro() {
    if (!srv) return Promise.resolve(); if (enSincro) { otraVez = true; return enSincro; } const yo = srv;
    return enSincro = (async () => {
      try {
        const quien = yo.cfg.url + '|' + yo.cfg.u; let g = null; try { g = await bdDo('readonly', (s) => s.get('bases')); } catch (e) {} const bases = g && g.quien === quien ? g.l : [];
        const suya = await yo.leer(); if (yo !== srv) return; const mia = miCopia(), comun = S.baseComun(bases, suya), junta = S.fusionar(comun, mia, suya, C.clave), t = plana(junta); let rev = suya && suya.rev;
        if (plana(mia) !== t && !usarCopia(junta)) { estadoPC = 'lleno'; pintarCarpetas(); return; } // no cupo aqui: ni se sube ni se da por recibido
        // La revision solo cambia cuando cambian las listas, no por cada rola que escuchas: asi un aparato apagado semanas sigue teniendo una copia comun
        const cambian = !suya || !rev || plana({ p: suya.p }) !== plana({ p: junta.p }); let hist = (suya && suya.hist) || [];
        if (cambian) { rev = aparato + '.' + Date.now().toString(36); hist = [...new Set([...(suya ? [suya.rev, ...hist] : []), ...bases.map((b) => b.rev)])].filter(Boolean).slice(0, 5000); }
        if (cambian || plana(suya) !== t) await yo.escribir({ ...junta, rev, hist });
        // Se recuerdan las ultimas copias comunes por si otro aparato escribe encima
        await bdDo('readwrite', (s) => s.put({ quien, l: [{ rev, p: junta.p }, ...bases.filter((b) => b.rev !== rev)].slice(0, 6) }, 'bases'));
        const v = await yo.leer(); if (v && v.rev !== rev) otraVez = true;
        sincroOk = Date.now(); estadoPC = 'lista'; pintarCarpetas();
      } catch (e) { if (yo === srv) { estadoPC = e.tipo || 'otro'; pintarCarpetas(); } }
      finally { enSincro = null; if (otraVez) { otraVez = false; pideSincro(); } }
    })();
  }
  setInterval(() => { if (srv && !document.hidden) sincro(); }, 60000); document.addEventListener('visibilitychange', () => { if (srv && !document.hidden) sincro(); });
  // Sin PC tambien puedes pasar todo en un archivo
  function guardarCopia() { const a = crear('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ crate: 1, ...miCopia(), g: undefined })], { type: 'application/json' })), download: 'Crate ' + new Date().toISOString().slice(0, 10) + '.json' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); nota('Tus listas están en el archivo que se descargó'); }
  async function traerCopia(f) { let d; try { d = JSON.parse(await f.text()); } catch (e) {} if (!d || d.crate !== 1 || !d.p || typeof d.p !== 'object' || Array.isArray(d.p)) { nota('Ese archivo no es una copia de Crate'); return; } if (!usarCopia(S.fusionar(null, miCopia(), { v: 3, p: d.p, u: d.u || {}, c: d.c || {}, r: d.r || [] }, C.clave))) return; pideSincro(); nota('Listo, tus listas ya están aquí'); }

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
        const c = carpetas[ref.carpeta], lista = listaYa && listaYa.ruta === ref.ruta ? listaYa : null; let b = null; if (lista) listaYa = null;
        if (!lista && bajadas.has(ref.ruta)) { try { b = await blobDe(ref.ruta); } catch (x) {} if (!vivo()) return; if (!b) { bajadas.delete(ref.ruta); guardaBajadas(); } }
        if (lista || b) { if (url) URL.revokeObjectURL(url); url = lista ? lista.url : URL.createObjectURL(b); ev = e; au.volume = vol / 100; au.src = url; }
        else if (c && c.remoto) { const id = idsPC.get(ref.ruta); if (!srv || !id) throw new Error('no está'); if (url) URL.revokeObjectURL(url); url = ''; ev = e; au.volume = vol / 100; au.src = srv.url(id, ref.ruta, puedeAiff); }
        else {
        let f = await abrirArchivo(ref); if (!vivo()) return;
        if (/\.aiff?$/i.test(ref.ruta)) f = new Blob([C.aiffAWav(await f.arrayBuffer())], { type: 'audio/wav' });
        if (!vivo()) return;
        if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(f); ev = e; au.volume = vol / 100; au.src = url;
        }
        try { await au.play(); } catch (x) { if (vivo()) { if (x.name === 'NotAllowedError') e.pausa(); else if (x.name !== 'AbortError') e.falla(); } }
      },
      parar() { ev = null; au.pause(); au.removeAttribute('src'); au.load(); if (url) { URL.revokeObjectURL(url); url = ''; } },
      // Ya tiene toda la rola o al menos 45 segundos por delante
      holgado() { const b = au.buffered, t = au.currentTime; for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 1 && b.end(i) >= Math.min(t + 45, (au.duration || 1e9) - 2)) return true; return false; },
      pausar: () => au.pause(), seguir: () => au.play().catch(() => {}),
      tiempo: () => ({ s: au.currentTime || 0, d: isFinite(au.duration) ? au.duration : 0 }), buscar: (s) => { au.currentTime = s; }, volumen: (v) => { au.volume = v / 100; }
    };
  })();

  const youtube = (() => {
    let pl = null, listo = null, ev = null, pedido = '', sono = false, tApaga = 0;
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
      preparar: () => preparar().catch(() => {}),
      async sonar(id, e, vivo) { mostrar('yt'); clearTimeout(tApaga); await preparar(); if (!vivo()) return; clearTimeout(tApaga); ev = e; pedido = id; sono = false; pl.setVolume(vol); pl.loadVideoById(id); },
      // Se calla en el momento; solo se apaga si no sigue otra de YouTube, porque volver a prenderlo tarda
      parar() { ev = null; clearTimeout(tApaga); if (pl && pl.pauseVideo) pl.pauseVideo(); tApaga = setTimeout(() => { if (!ev && pl && pl.stopVideo) pl.stopVideo(); }, 1500); },
      pausar: () => pl && pl.pauseVideo && pl.pauseVideo(), seguir: () => pl && pl.playVideo && pl.playVideo(),
      tiempo: () => pl && pl.getCurrentTime ? { s: pl.getCurrentTime() || 0, d: pl.getDuration() || 0 } : { s: 0, d: 0 },
      buscar: (s) => pl && pl.seekTo && pl.seekTo(s, true), volumen: (v) => pl && pl.setVolume && pl.setVolume(v)
    };
  })();

  // Una sola carga aunque la pidan dos a la vez
  let cargaSC = null; const apiSC = () => cargaSC || (cargaSC = guion('https://w.soundcloud.com/player/api.js').catch((e) => { cargaSC = null; throw e; }));
  const soundcloud = (() => {
    let w = null, ev = null, t = { s: 0, d: 0 }, r1 = 0, r2 = 0; const quietos = () => { clearTimeout(r1); clearTimeout(r2); };
    // show_teaser=false: sin eso, en celular SoundCloud tapa el reproductor con "Play on SoundCloud"
    function abre(u, intento) {
      quietos(); const f = crear('iframe', { title: 'Reproductor de SoundCloud', allow: 'autoplay', src: 'https://w.soundcloud.com/player/?auto_play=true&show_teaser=false&hide_related=true&show_comments=false&color=%23ecca16&url=' + encodeURIComponent(u) });
      $('cajasc').replaceChildren(f); w = window.SC.Widget(f); const E = window.SC.Widget.Events, mio = w, si = () => ev && w === mio; let sono = false;
      // A veces su servidor no contesta (error 408) y no avisa: se vuelve a abrir una vez y luego se pasa a otra fuente
      r1 = setTimeout(() => { if (!si()) return; if (intento < 2) abre(u, intento + 1); else ev.falla(); }, 12000);
      const suena = () => { if (!si()) return; sono = true; clearTimeout(r2); ev.suena(); };
      w.bind(E.READY, () => { if (!si()) return; clearTimeout(r1); mio.setVolume(vol); mio.play(); mio.getDuration((d) => { if (si() && d) { t.d = d / 1000; ev.datos({ d: Math.round(d / 1000) }); } }); mio.getCurrentSound((x) => { if (si() && x && motor.rola && motor.rola.sinNombre) ev.datos({ a: (x.user && x.user.username) || '', t: x.title || motor.rola.t, sinNombre: false }); });
        // El celular puede no dejar que arranque solo: se dice que hacer en vez de esperar
        r2 = setTimeout(() => { if (!si() || sono || motor.estado !== 'cargando') return; ev.pausa(); nota('Tu celular pide un toque más para SoundCloud. Pulsa play'); }, 5000); });
      w.bind(E.PLAY, suena); w.bind(E.PAUSE, () => { if (si() && !(t.d && t.s > t.d - 1)) ev.pausa(); });
      w.bind(E.FINISH, () => si() && ev.fin()); w.bind(E.ERROR, () => { if (si()) { quietos(); ev.falla(); } });
      w.bind(E.PLAY_PROGRESS, (p) => { if (si()) t.s = p.currentPosition / 1000; });
    }
    return {
      async sonar(u, e, vivo) { mostrar('sc'); if (!(window.SC && window.SC.Widget)) await apiSC(); if (!vivo()) return; ev = e; t = { s: 0, d: 0 }; abre(u, 1); },
      parar() { quietos(); ev = null; w = null; $('cajasc').replaceChildren(); },
      pausar: () => w && w.pause(), seguir: () => w && w.play(), tiempo: () => t, buscar: (s) => w && w.seekTo(s * 1000), volumen: (v) => w && w.setVolume(v)
    };
  })();

  function nombreDe(titulo, canal) {
    const p = titulo.split(/\s+[-–—]\s+/); const c = String(canal || '').replace(/ - Topic$/, '');
    return p.length > 1 ? { a: p[0], t: p.slice(1).join(' - ') } : { a: c, t: titulo };
  }
  function mostrar(q) { const v = q === 'yt' || q === 'sc'; $('caja').hidden = !v; $('cajayt').hidden = q !== 'yt'; $('cajasc').hidden = q !== 'sc'; document.body.classList.toggle('convideo', v); }

  // ---------- Descargado: musica de tu PC guardada en este aparato ----------
  const B = window.CrateDescargas, mb = (n) => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(n / 1e6)) + ' MB';
  const bajadas = new Map(((l) => Array.isArray(l) ? l : [])(lee('crate-bajadas')).filter((r) => buena(r) && r.archivo).map((r) => [r.archivo, r])), porBajar = new Map(((l) => Array.isArray(l) ? l : [])(lee('crate-porbajar')).filter((r) => buena(r) && r.archivo).map((r) => [r.archivo, r]));
  let bajando = null, cortaBaja = null, tandaBaja = 0, listasBaja = 0, fallaBaja = 0, pausaBaja = '', tBaja = 0;
  const guardaBajadas = () => { pon('crate-bajadas', [...bajadas.values()]); pon('crate-porbajar', [...porBajar.values()]); };
  // De donde sale la rola en tu PC, si esta ahi
  const enPC = (r) => { const f = todasFuentes(r).find((x) => x.tipo === 'archivo'); return f && (bajadas.has(f.ref.ruta) || (carpetas[f.ref.carpeta] && carpetas[f.ref.carpeta].remoto)) ? f.ref : null; };
  const yaBajada = (r) => { const f = bajadas.size && todasFuentes(r)[0]; return !!(f && f.tipo === 'archivo' && bajadas.has(f.ref.ruta)); };
  const pesoBajadas = () => [...bajadas.values()].reduce((a, r) => a + (r.tam || 0), 0);
  const estadoBaja = () => porBajar.size ? pausaBaja || 'Descargando ' + Math.min(listasBaja + 1, tandaBaja || porBajar.size) + ' de ' + Math.max(tandaBaja, listasBaja + porBajar.size) : '';
  async function descargar(rolas, seguro) {
    if (!B.puede()) { nota('Este navegador no deja guardar música'); return; }
    const l = rolas.map((r) => [r, enPC(r)]), nuevas = l.filter(([, f]) => f && !bajadas.has(f.ruta) && !porBajar.has(f.ruta)).map(([r, f]) => ({ a: r.a, t: r.t, d: r.d || 0, ...(r.b ? { b: r.b } : {}), archivo: f.ruta, carpeta: f.carpeta })), sin = l.filter(([, f]) => !f).length;
    if (!nuevas.length) { nota(sin === l.length ? 'Solo se descarga la música de tu PC. ' + (l.length === 1 ? 'Esta rola viene' : 'Estas rolas vienen') + ' de YouTube o SoundCloud' : 'Ya están descargadas o en camino'); return; }
    if (!srv) { nota('Conecta tu PC para descargar'); return; }
    const pide = nuevas.reduce((a, r) => a + B.peso(r), 0), libre = await B.libre();
    if (pide > libre * .9) { nota('No caben: son unos ' + mb(pide) + ' y este aparato deja usar ' + mb(libre) + '. Prueba con una lista más corta'); return; }
    if (nuevas.length > 30 && !seguro) { nota(rolasN(nuevas.length) + ', hasta ' + mb(pide) + (sin ? '. ' + rolasN(sin) + (sin === 1 ? ' no está' : ' no están') + ' en tu PC' : ''), () => descargar(rolas, true), 'Descargar'); return; }
    if (!porBajar.size) { tandaBaja = 0; listasBaja = 0; fallaBaja = 0; } for (const r of nuevas) porBajar.set(r.archivo, r); tandaBaja += nuevas.length; pausaBaja = ''; guardaBajadas(); B.cuidar();
    nota((nuevas.length === 1 ? 'Descargando ' + nuevas[0].t : 'Descargando ' + rolasN(nuevas.length)) + (sin ? '. ' + rolasN(sin) + (sin === 1 ? ' no está' : ' no están') + ' en tu PC' : '')); pintarTodo(); bajarSigue();
  }
  // Una por una; si tu PC no contesta o cierras Crate, sigue despues donde se quedo
  async function bajarSigue() {
    if (bajando || !porBajar.size || !srv) return; if (navigator.onLine === false) { pausaBaja = 'En espera de internet'; pintarBaja(); return; }
    clearTimeout(tBaja); const r = porBajar.values().next().value, k = r.archivo; if (!idsPC.has(k)) { if (leyendoPC || !idsPC.size) { tBaja = setTimeout(bajarSigue, 5000); return; } porBajar.delete(k); fallaBaja++; guardaBajadas(); return finBaja(); }
    bajando = k; cortaBaja = new AbortController(); pausaBaja = ''; pintarBaja(); let mal = '';
    try { const tam = await B.guardar(k, r.d, srv.paraBajar(idsPC.get(k), k, puedeAiff), cortaBaja.signal); if (porBajar.has(k)) { bajadas.set(k, { ...r, tam, en: Date.now() }); listasBaja++; } else await B.borrar(k); porBajar.delete(k); }
    catch (e) { mal = e.tipo || 'otro'; }
    bajando = null; cortaBaja = null;
    if (mal === 'lejos') { pausaBaja = 'En espera de tu PC'; tBaja = setTimeout(bajarSigue, 30000); pintarBaja(); return; }
    if (mal === 'lleno') { porBajar.clear(); guardaBajadas(); pintarTodo(); nota('Se llenó el espacio de este aparato. Lo que ya bajó se queda'); return; }
    if (mal && mal !== 'cancelada') { porBajar.delete(k); fallaBaja++; }
    guardaBajadas(); if (!pintarBaja()) pintarTodo(); finBaja();
  }
  function finBaja() { if (porBajar.size) { bajarSigue(); return; } if (listasBaja || fallaBaja) nota(listasBaja ? (listasBaja === 1 ? '1 rola lista' : rolasN(listasBaja) + ' listas') + ' para escuchar sin internet' + (fallaBaja ? '. ' + rolasN(fallaBaja) + (fallaBaja === 1 ? ' no bajó' : ' no bajaron') : '') : 'No se pudo descargar. Revisa que tu PC tenga ' + (fallaBaja === 1 ? 'esa rola' : 'esas rolas')); listasBaja = tandaBaja = fallaBaja = 0; pintarTodo(); }
  // En la pantalla de reproduccion: lo de tu PC se descarga; lo que viene de internet se descarta
  function pintarBajaSon() {
    const r = motor.rola, f = r && enPC(r), b = $('bajason'), ya = f && bajadas.has(f.ruta), va = f && porBajar.has(f.ruta); b.hidden = !f || (!srv && !ya); document.querySelector('#v-sonando .no').hidden = !b.hidden; if (b.hidden) return;
    b.replaceChildren(svg('descarga'), ya ? 'Descargada' : va ? (pausaBaja || 'Descargando') : 'Descargar'); b.setAttribute('aria-pressed', String(!!ya)); b.onclick = () => ya ? quitarBajada(r) : va ? cancelarBaja(f.ruta) : descargar([r]);
  }
  // Mientras baja solo se actualiza el avance, sin repintar todo
  function pintarBaja() { pintarBajaSon(); if (vista === 'lista' && abierta === 'bajadas') { pintarTodo(); return true; } if (vista === 'carpetas') pintarCarpetas(); return false; }
  function cancelarBaja(k) { if (k) porBajar.delete(k); else porBajar.clear(); if (cortaBaja && (!k || bajando === k)) cortaBaja.abort(); if (!porBajar.size) { clearTimeout(tBaja); pausaBaja = ''; } guardaBajadas(); pintarTodo(); }
  async function quitarBajada(r) { const f = enPC(r); if (!f) return; const x = bajadas.get(f.ruta); bajadas.delete(f.ruta); guardaBajadas(); pintarTodo(); await B.borrar(f.ruta); nota('Quité la descarga de ' + r.t, srv && x ? () => descargar([x], true) : null, 'Volver a bajar'); }
  function borrarBajadas() { const n = bajadas.size, t = pesoBajadas(); nota('¿Borrar ' + (n === 1 ? 'la descarga' : 'las ' + n + ' descargas') + '? Liberas ' + mb(t) + '. Tu música sigue en tu PC', async () => { cancelarBaja(); bajadas.clear(); guardaBajadas(); pintarTodo(); await B.borrarTodo(); nota('Borré las descargas'); }, 'Borrar'); }
  // Si el sistema borro algo para liberar espacio, deja de aparecer como descargado
  async function revisarBajadas() { if (!B.puede() || !bajadas.size) return; try { const hay = await B.rutas(); let n = 0; for (const k of [...bajadas.keys()]) if (!hay.has(k)) { bajadas.delete(k); n++; } if (n) { guardaBajadas(); pintarTodo(); } } catch (e) {} }
  // La que sigue se abre antes de tiempo, para que pase sola con la pantalla bloqueada
  let listaYa = null, trae = null; const guardaLista = (ruta, b) => { if (listaYa) URL.revokeObjectURL(listaYa.url); listaYa = { ruta, url: URL.createObjectURL(b) }; };
  async function abreSiguiente(f) {
    const ruta = f && f.tipo === 'archivo' ? f.ref.ruta : ''; if (trae && trae.ruta !== ruta) { trae.corta.abort(); trae = null; } if (!ruta || trae || (listaYa && listaYa.ruta === ruta)) return;
    if (bajadas.has(ruta)) { const b = await blobDe(ruta); if (b) guardaLista(ruta, b); return; }
    const c = carpetas[f.ref.carpeta], id = idsPC.get(ruta); if (!srv || !c || !c.remoto || !id || (navigator.connection && navigator.connection.saveData)) return;
    // Primero que a la que suena no le falte nada
    if (motor.fuente && motor.fuente.tipo === 'archivo' && !archivo.holgado()) { tAdelanta = setTimeout(adelantar, 6000); return; }
    const yo = trae = { ruta, corta: new AbortController() };
    try { const a = await fetch(srv.paraBajar(id, ruta, puedeAiff)[0][1], { signal: yo.corta.signal, credentials: 'omit' }); if (!a.ok || /json|xml|html|text/i.test(a.headers.get('content-type') || '') || +a.headers.get('content-length') > 8e7) { yo.corta.abort(); return; } const b = await a.blob(); if (trae === yo && b.size > 1e5) guardaLista(ruta, b); } catch (e) { /* se abrira como siempre */ } finally { if (trae === yo) trae = null; }
  }
  async function blobDe(ruta) { const b = await B.leer(ruta); return b && /\.aiff?$/i.test(ruta) && !/mpeg|mp3/i.test(b.type) && !puedeAiff ? new Blob([C.aiffAWav(await b.arrayBuffer())], { type: 'audio/wav' }) : b; }

  // ---------- YemeroFoni: lo lanzado en Spotify y lo que solo esta en SoundCloud ----------
  const K = window.CrateCatalogo, PERFIL = 'https://soundcloud.com/yemero-foni', SOLOSC = ['yf-sets', 'yf-todo'];
  let miSC = (() => { const x = lee('crate-sc'); return x && Array.isArray(x.l) ? { en: +x.en || 0, l: x.l.filter((r) => buena(r) && r.sc) } : { en: 0, l: [] }; })(), yfV = null, leyendoSC = false;
  function listasYF() {
    if (yfV) return yfV; const enc = todoPC.length ? K.empareja([...miSC.l, ...K.separa([]).lanzadas], todoPC) : new Map(), con = (r) => { const f = enc.get(r) || (r.yt && [...enc].find(([x]) => x.yt === r.yt) || [])[1]; return f ? { ...r, archivo: f.ruta, carpeta: 'biblioteca' } : r; }, g = 'YemeroFoni', p = K.separa(miSC.l), todo = miSC.l.map(con); for (const k of ['lanzadas', 'ineditas', 'sets']) p[k] = p[k].map(con);
    yfV = [{ id: 'yf-released', nombre: 'Released', grupo: g, rolas: p.lanzadas }, { id: 'yf-unreleased', nombre: 'SoundCloud', grupo: g, rolas: p.ineditas }];
    if (p.sets.length) yfV.push({ id: 'yf-sets', nombre: 'Tus sets y mezclas', grupo: g, rolas: p.sets }); if (miSC.l.length) yfV.push({ id: 'yf-todo', nombre: 'Todo tu SoundCloud', grupo: g, rolas: todo }); return yfV;
  }
  async function leerSC(url, avisa) { if (!(window.SC && window.SC.Widget)) await apiSC(); return K.leer(url, avisa); }
  async function traerMiSC(aMano) {
    if (leyendoSC) { if (aMano) nota('Ya lo estoy leyendo'); return; } leyendoSC = true; let l = null; if (aMano) nota('Leyendo tu SoundCloud. Puedes seguir usando Crate');
    try { l = await leerSC(PERFIL); } catch (e) { /* sin red: se queda lo que habia */ } leyendoSC = false;
    // Una lectura a medias no borra lo que ya estaba
    if (!l || !l.length || (l.length < miSC.l.length * .7 && !aMano)) { if (aMano || (!miSC.l.length && SOLOYF())) nota('No pude leer tu SoundCloud. Revisa tu conexión e inténtalo otra vez'); pintarTodo(); return; }
    const antes = new Set(miSC.l.map((r) => r.sc)), nuevas = l.filter((r) => !antes.has(r.sc)).length; miSC = { en: Date.now(), l }; yfV = null; pon('crate-sc', miSC); pintarTodo();
    if (aMano) nota(antes.size ? (nuevas ? nuevas + (nuevas === 1 ? ' nueva' : ' nuevas') + ' de tu SoundCloud' : 'Tu SoundCloud está al día') : l.length + ' publicaciones de tu SoundCloud');
  }
  const SOLOYF = () => vista === 'lista' && String(abierta).startsWith('yf-');
  // En la compu se pone al dia solo; en el celular, al abrir una de estas listas, para no cargarlo al entrar
  function alDiaSC() { if (SOLOYF() && !(window.SC && window.SC.Widget) && navigator.onLine !== false) apiSC().catch(() => {}); if (navigator.onLine === false || leyendoSC || Date.now() - miSC.en < 3 * 864e5) return; if (SOLOYF() || !chico.matches) traerMiSC(); }
  // Un perfil o una playlist de SoundCloud se vuelve una lista tuya
  const COLECCION = /^https?:\/\/(?:www\.|m\.)?soundcloud\.com\/([\w-]+)(\/sets\/[\w-]+)?\/?(?:\?\S*)?$/i, NOPERFIL = /^(discover|search|stream|you|upload|charts|pages|feed|settings|messages|notifications)$/i;
  async function traerColeccion(m) {
    const u = 'https://soundcloud.com/' + m[1] + (m[2] || ''); if (u === PERFIL) { $('texto').value = q = ''; ver('lista', 'yf-todo'); if (!miSC.l.length || Date.now() - miSC.en > 6e5) traerMiSC(true); return; }
    if (leyendoSC) { nota('Estoy leyendo otra lista de SoundCloud. Inténtalo en un momento'); return; } leyendoSC = true; $('texto').value = q = ''; nota('Leyendo SoundCloud. Puedes seguir usando Crate'); let l = null;
    try { l = await leerSC(u); } catch (e) { /* sin red */ } leyendoSC = false; if (!l || !l.length) { nota('No pude leer ese link de SoundCloud. Puede ser privado o ya no existir'); return; }
    const nombre = m[2] ? legible(m[2].split('/').pop()) : l[0].a && l.every((r) => r.a === l[0].a) ? l[0].a : legible(m[1]), ks = claves(l), x = mem.mias.find((y) => y.de === u || (!y.sp && y.nombre === nombre.slice(0, 80) && y.rolas.some((r) => ks.has(C.clave(r)))));
    if (x) { const ya = claves(x.rolas); x.rolas.push(...l.filter((r) => !ya.has(C.clave(r)))); } else mem.mias.push({ id: 'm' + Date.now().toString(36), nombre: nombre.slice(0, 80), de: u, rolas: l });
    guardar(); ver('lista', (x || mem.mias[mem.mias.length - 1]).id); nota(rolasN(l.length) + ' de SoundCloud en ' + nombre);
  }
  const legible = (t) => { const x = t.replace(/[-_]+/g, ' ').trim(); return x.charAt(0).toUpperCase() + x.slice(1); };

  // ---------- Listas ----------
  const esta = (l, r) => l.includes(C.clave(r));
  const copia = (r) => ({ ...r });
  function promosDeCarpeta(fijas) {
    const usados = new Set(), sal = fijas.map((r) => { const f = C.buscarArchivo(indice, r); if (f) usados.add(f.ruta); return r; });
    for (const f of carpetas.promos.archivos) if (!usados.has(f.ruta)) { const n = f.nombre.replace(/\.[a-z0-9]+$/i, '').replace(/\s+master$/i, ''), p = n.split(/\s+[-–—]\s+/); sal.push({ a: p.length > 1 ? p[0] : 'Promo', t: p.length > 1 ? p.slice(1).join(' - ') : n, d: 0, archivo: f.ruta, carpeta: 'promos' }); }
    return sal;
  }
  let gf = 'todo'; const GUSTOS = { todo: ['Todo', () => true], nuevas: ['Nuevas', (r) => r.carpeta !== 'biblioteca'], mias: ['De tu biblioteca', (r) => r.carpeta === 'biblioteca'], bajadas: ['Descargadas', (r) => yaBajada(r)] };
  function listas() {
    const l = []; if (carpetas.biblioteca.archivos.length) l.push({ id: 'biblioteca', nombre: 'Tu biblioteca', grupo: 'Tuyas', rolas: biblioteca() });
    l.push(...mem.mias.filter((x) => !x.sp).map((x) => ({ ...x, grupo: 'Tuyas' })), { id: 'agregadas', nombre: 'Agregadas', grupo: 'Tuyas', rolas: mem.agregadas });
    if (srv || bajadas.size) l.push({ id: 'bajadas', nombre: 'Descargado', grupo: 'Tuyas', rolas: [...bajadas.values()].sort((x, y) => (y.en || 0) - (x.en || 0)) });
    if (recientes.length) l.push({ id: 'recientes', nombre: 'Escuchadas hace poco', grupo: 'Tuyas', rolas: recientes });
    const yf = listasYF(), sp = mem.mias.filter((x) => x.sp).map((x) => ({ ...x, grupo: 'De Spotify' })); l.push(...yf, ...inteligentes([...l.filter((x) => !['recientes', 'bajadas'].includes(x.id) && !SOLOSC.includes(x.id)), ...yf.slice(0, 2), ...sp]), ...sp);
    // Me gusta es una sola lista; arriba se puede ver solo lo nuevo, lo de tu biblioteca o lo descargado
    l.splice(l[0].id === 'biblioteca' ? 1 : 0, 0, { id: 'quedo', nombre: 'Me gusta', grupo: 'Tuyas', rolas: gf !== 'todo' && vista === 'lista' && abierta === 'quedo' ? mem.quedo.filter(GUSTOS[gf][1]) : mem.quedo });
    for (const x of window.CRATE_LISTAS) l.push({ ...x, grupo: x.id === 'promos' ? 'Llegaron a tu correo' : 'Música nueva', rolas: x.id === 'promos' ? promosDeCarpeta(x.rolas) : x.rolas });
    if (descubiertas.length) l.push({ id: 'descubiertas', nombre: 'Descubiertas', grupo: 'Música nueva', rolas: descubiertas });
    l.push({ id: 'fuera', nombre: 'Descartadas', grupo: 'Fuera', rolas: mem.fuera }); if (carpetas.biblioteca.omitidas.length) l.push({ id: 'omitidas', nombre: 'Sin datos', grupo: 'Fuera', rolas: omitidas() }); return l;
  }
  const rolaDe = (f) => { const n = f.nombre.replace(/\.[a-z0-9]+$/i, '').replace(/^\d{1,3}[.\-_ ]+(?=\D)/, ''), p = n.split(/\s+[-–—]\s+/), hay = p.length > 1; return { a: f.a || (hay ? p[0] : ''), t: f.t || (hay ? p.slice(1).join(' - ') : n), d: f.d || 0, archivo: f.ruta, carpeta: 'biblioteca', ...(f.g ? { g: f.g } : {}), ...(f.b ? { b: f.b } : {}), ...(f.y ? { y: f.y } : {}), ...(f.c ? { c: f.c } : {}) }; };
  const deUna = (de, orden) => { let c = null, x = null; return () => { const l = de(); if (x !== l) { x = l; c = l.map(rolaDe); if (orden) c.sort((p, q) => orden.compare(p.a, q.a) || orden.compare(p.t, q.t)); } return c; }; };
  const abc = new Intl.Collator('es', { sensitivity: 'base', numeric: true }), biblioteca = deUna(() => carpetas.biblioteca.archivos, abc), omitidas = deUna(() => carpetas.biblioteca.omitidas, abc);
  const claves = (l) => new Set(l.map(C.clave));
  // ---------- Listas inteligentes: se llenan solas ----------
  let sabiasV = null, sabiasEn = 0, sabiasK = ''; const DIA = 864e5;
  function cumple(r, g) {
    const n = conteo.de(C.clave(r)), hoy = Date.now();
    if (g.artista && !C.norm(r.a).includes(C.norm(g.artista))) return false; if (g.genero && !C.norm(r.g).includes(C.norm(g.genero))) return false;
    if ((g.bpm1 || g.bpm2) && (!r.b || r.b < (+g.bpm1 || 0) || r.b > (+g.bpm2 || 999))) return false; if ((g.anio1 || g.anio2) && (!r.y || r.y < (+g.anio1 || 0) || r.y > (+g.anio2 || 9999))) return false;
    if (g.dias && (!r.c || hoy - r.c > g.dias * DIA)) return false;
    return !(g.oidas === 'nunca' && n) && !(g.oidas === 'mucho' && (!n || n[0] < 3)) && !(g.oidas === 'olvidadas' && (!n || hoy - n[1] < 60 * DIA));
  }
  const mide = { nuevas: (a, b) => (b.c || 0) - (a.c || 0), veces: (a, b) => (conteo.de(C.clave(b)) || [0])[0] - (conteo.de(C.clave(a)) || [0])[0] };
  const ordenDe = (g) => g.oidas === 'mucho' || g.oidas === 'olvidadas' ? mide.veces : g.dias || g.oidas === 'nunca' ? mide.nuevas : null;
  const AUTO = [['auto:mas', 'Lo que más escuchas', { oidas: 'mucho' }, 50], ['auto:olvido', 'Para redescubrir', { oidas: 'olvidadas' }, 100], ['auto:nuevas', 'Recién llegadas', { dias: 30 }, 200], ['auto:nunca', 'Sin estrenar', { oidas: 'nunca', biblioteca: true }, 200]];
  function acervo(l) { const ya = new Set(), s = []; for (const x of l) for (const r of x.rolas) { const k = C.clave(r); if (!ya.has(k)) { ya.add(k); s.push(r); } } return s; }
  function inteligentes(l) {
    const k = [mem.sabias.map((x) => x.id + JSON.stringify(x.regla)).join(), ...l.map((x) => x.id + x.rolas.length), mem.quedo.length].join('|'); if (sabiasV && sabiasK === k && Date.now() - sabiasEn < 6e5) return sabiasV;
    const t = acervo([...l, { rolas: mem.quedo }]), hace = (id, nombre, g, tope, propia) => { let v = t.filter((r) => (!g.biblioteca || r.carpeta === 'biblioteca') && cumple(r, g)); const o = ordenDe(g); if (o) v.sort(o); if (tope) v = v.slice(0, tope); return { id, nombre, grupo: 'Se llenan solas', rolas: v, sabia: propia }; };
    sabiasV = [...mem.sabias.map((x) => hace(x.id, x.nombre, x.regla, 0, x)), ...AUTO.map((x) => hace(...x)).filter((x) => x.rolas.length)]; sabiasK = k; sabiasEn = Date.now(); return sabiasV;
  }
  function editarSabia(x) {
    const t = acervo(listas().filter((l) => !['fuera', 'omitidas'].includes(l.id))), g = (x && x.regla) || {}, gen = [...new Set(t.map((r) => r.g).filter(Boolean))].sort(abc.compare).slice(0, 300);
    const limpia1 = (v) => Object.fromEntries(['artista', 'genero', 'bpm1', 'bpm2', 'anio1', 'anio2', 'dias', 'oidas'].filter((k) => v[k]).map((k) => [k, ['artista', 'genero', 'oidas'].includes(k) ? v[k] : +v[k] || 0]));
    formulario({ titulo: x ? 'Cambiar lista inteligente' : 'Lista inteligente', boton: x ? 'Guardar' : 'Crear', texto: [crear('p', { textContent: 'Elige qué debe cumplir una rola. La lista se actualiza sola.' })], campos: [
      { id: 'nombre', nombre: 'Nombre', valor: x ? x.nombre : '' }, { id: 'genero', nombre: 'Género', valor: g.genero || '', opciones: gen }, { id: 'artista', nombre: 'Artista', valor: g.artista || '' },
      { id: 'bpm1', nombre: 'BPM desde', valor: g.bpm1 || '', num: true, medio: true }, { id: 'bpm2', nombre: 'BPM hasta', valor: g.bpm2 || '', num: true, medio: true }, { id: 'anio1', nombre: 'Año desde', valor: g.anio1 || '', num: true, medio: true }, { id: 'anio2', nombre: 'Año hasta', valor: g.anio2 || '', num: true, medio: true },
      { id: 'dias', nombre: 'Agregada', valor: g.dias || '', elige: [['', 'Cuando sea'], ['7', 'Esta semana'], ['30', 'Este mes'], ['90', 'Últimos 3 meses'], ['365', 'Este año']] }, { id: 'oidas', nombre: 'Escuchada', valor: g.oidas || '', elige: [['', 'No importa'], ['nunca', 'Nunca'], ['mucho', '3 veces o más'], ['olvidadas', 'Hace más de 2 meses que no']] }],
      vivo: (v) => { const y = limpia1(v); return Object.keys(y).length ? rolasN(t.filter((r) => cumple(r, y)).length) + ' por ahora' : 'Llena al menos una condición'; } }, (v, di) => {
      const y = limpia1(v); if (!v.nombre) return di('Ponle nombre'); if (!Object.keys(y).length) return di('Llena al menos una condición'); let id = x && x.id; if (x) Object.assign(mem.sabias.find((z) => z.id === x.id) || {}, { nombre: v.nombre, regla: y }); else mem.sabias.push({ id: id = 'i' + Date.now().toString(36), nombre: v.nombre.slice(0, 80), regla: y }); guardar(); ver('lista', id); pintarTodo(); return true;
    });
  }
  // Un artista es una lista que se arma con todo lo que tienes de el
  const esArtista = (id) => String(id).startsWith('artista:');
  function deArtista(id) {
    const n = id.slice(8), k = C.norm(n), ya = new Set(), rolas = []; for (const l of listas()) if (l.id !== 'fuera' && l.id !== 'omitidas' && l.id !== 'recientes' && l.grupo !== 'Se llenan solas') for (const r of l.rolas) { if (!r.a || !C.norm(r.a).includes(k) || !C.partirArtistas(r.a).concat(C.partirDuro(r.a), r.a).some((x) => C.norm(x) === k)) continue; const c = C.limpio(r.a) + '|' + C.limpio(r.t); if (!ya.has(c)) { ya.add(c); rolas.push(r); } }
    return { id, nombre: n, rolas: rolas.sort(mide.veces) }; // primero lo que mas escuchas de el
  }
  let descubiertas = (lee('crate-descubiertas') || []).filter(buena); // las nuevas que ya te sonaron
  const recientes = (lee('crate-recientes') || []).filter(buena); // lo que oíste al menos 15 segundos
  function anotar(r) { const k = C.clave(r), i = recientes.findIndex((x) => C.clave(x) === k); if (i >= 0) recientes.splice(i, 1); const x = limpia(r); x.en = Date.now(); recientes.unshift(x); recientes.length = Math.min(recientes.length, 100); pon('crate-recientes', recientes); conteo.mas(k); sabiasEn = 0; pideSincro(); }
  // Lo que se ve es lo que suena: mismo filtro y mismo orden
  let filtro = '', vCache = {}; const textoDe = new WeakMap(), nr = (r) => { let x = textoDe.get(r); if (x == null) { x = C.norm(r.a + ' ' + r.t); textoDe.set(r, x); } return x; };
  function visibles(l, f = l.id === abierta ? filtro : '') {
    const o = mem.orden[l.id] || '', ks = [l.id, l.rolas, l.rolas.length, mem.fuera, mem.fuera.length, o, f]; if (vCache.ks && ks.every((x, i) => x === vCache.ks[i])) return vCache.v;
    let v = sonables(l); const ps = C.norm(f).split(' ').filter(Boolean); if (ps.length) v = v.filter((r) => ps.every((p) => nr(r).includes(p)));
    if (o) v = v.slice().sort(o === 't' ? (a, b) => abc.compare(a.t, b.t) : o === 'a' ? (a, b) => abc.compare(a.a, b.a) || abc.compare(a.t, b.t) : (a, b) => (a.d || 1e9) - (b.d || 1e9));
    vCache = { ks, v }; return v;
  }
  const esGenero = (id) => String(id).startsWith('genero:'), virtual = (id) => esArtista(id) ? deArtista(id) : esGenero(id) ? deGenero(id) : null;
  const propias = (l) => !['fuera', 'omitidas', 'recientes', 'bajadas', ...SOLOSC].includes(l.id) && l.grupo !== 'Se llenan solas';
  const todoLoMio = () => acervo([...listas().filter((l) => propias(l) && l.id !== 'descubiertas'), { rolas: mem.quedo }]);
  function deGenero(id) { const g = id.slice(7), k = C.norm(g); return { id, nombre: g, grupo: 'Géneros', rolas: todoLoMio().filter((r) => C.norm(r.g) === k) }; }
  function generos() { const m = new Map(); for (const r of todoLoMio()) if (r.g) { const k = C.norm(r.g), x = m.get(k); if (x) x.rolas.push(r); else m.set(k, { nombre: r.g, rolas: [r] }); } return [...m.values()].sort((a, b) => b.rolas.length - a.rolas.length); }
  // Con quien suena un artista: los que comparten listas con el. Las listas chicas pesan mas
  function suenaCon(nombre) {
    const k = C.norm(nombre), m = new Map(); for (const l of listas()) { if (!propias(l) || l.id === 'biblioteca' || l.id === 'agregadas' || l.rolas.length > 300) continue; const a = new Map(); for (const r of l.rolas) for (const x of C.partirSabiendo(r.a, solos())) if (!a.has(C.norm(x))) a.set(C.norm(x), [x, r]); if (!a.has(k)) continue; for (const [q, [x, r]] of a) if (q !== k) { const y = m.get(q) || { nombre: x, p: 0, r }; y.p += 1 / Math.sqrt(a.size); m.set(q, y); } }
    return [...m.values()].sort((a, b) => b.p - a.p).slice(0, 12);
  }
  // Radio: sigue con lo tuyo que mas se parece (mismas listas, artista, genero y BPM), sin repetir lo recien escuchado
  function parecidas(semillas, n = 15) {
    const de = semillas.slice(-5), ks = claves(de), pts = new Map(), no = new Set([...claveLista(mem.fuera), ...claveLista(motor.cola), ...claveLista(recientes.slice(0, 40)), ...ks]), art = new Set(de.flatMap((r) => C.partirArtistas(r.a).map(C.norm))), gen = new Set(de.map((r) => C.norm(r.g)).filter(Boolean)), bpm = de.map((r) => r.b).filter(Boolean);
    const suma = (r, p) => { const k = C.clave(r), x = pts.get(k); if (x) x.p += p; else pts.set(k, { r, p }); };
    for (const l of listas()) if (propias(l) && l.id !== 'biblioteca' && l.rolas.some((r) => ks.has(C.clave(r)))) for (const r of l.rolas) suma(r, 3 / Math.max(1, Math.log10(l.rolas.length)));
    for (const r of todoLoMio()) { let p = 0; if (art.size && C.partirArtistas(r.a).some((x) => art.has(C.norm(x)))) p += 2; if (r.g && gen.has(C.norm(r.g))) p += 3; if (p && r.b && bpm.some((b) => Math.abs(b - r.b) <= b * .03)) p += 1.5; if (p) suma(r, p); }
    if (!pts.size) for (const l of listas()) if (l.grupo === 'Música nueva') for (const r of l.rolas) suma(r, 1);
    const van = {}, s = []; for (const { r } of [...pts.values()].filter((x) => !no.has(C.clave(x.r)) && todasFuentes(x.r).length).map((x) => ({ r: x.r, p: x.p + Math.random() * 1.5 })).sort((a, b) => b.p - a.p)) { const a = C.norm(r.a); van[a] = (van[a] || 0) + 1; if (van[a] > 2) continue; s.push(copia(r)); if (s.length >= n) break; } return s;
  }
  function radio(r) { const l = parecidas([r], 30); if (!l.length) { nota('Aún no tengo con qué armar una radio de esa rola'); return; } tocarRolas('Radio de ' + r.t, [r, ...l], 0, 'radio'); nota('Radio de "' + r.t + '" con ' + rolasN(l.length) + ' tuyas'); }
  const lista = (id) => { const u = virtual(id); if (u) return u; const t = listas(); return t.find((x) => x.id === id) || t.find((x) => x.id === 'red-axes'); };
  const sonables = (l) => { if (l.id === 'fuera') return l.rolas; if (!mem.fuera.length) return l.rolas; const f = claves(mem.fuera); return l.rolas.filter((r) => !f.has(C.clave(r))); };

  // ---------- Motor ----------
  const yt = { clave: '' };
  // Rolas que solo traen nombre: el video encontrado se recuerda para no gastar otra búsqueda
  const hallados = new Map(Object.entries(lee('crate-hallados') || {}));
  const todasFuentes = (r) => { const f = C.fuentes(r, indice); if (f.length) return f; const h = hallados.get(C.clave(r)); return h ? [{ tipo: 'youtube', ref: h }] : h == null && yt.clave && r.t && r.a ? [{ tipo: 'busca', ref: r }] : []; };
  const fuentesDe = (r) => todasFuentes(r).filter((f) => f.tipo !== 'archivo' || bajadas.has(f.ref.ruta) || (carpetas[f.ref.carpeta] && (carpetas[f.ref.carpeta].remoto || (!noAbre(carpetas[f.ref.carpeta]) && carpetas[f.ref.carpeta].dir))));
  const arranques = (() => { const l = lee('crate-arranques'); return Array.isArray(l) ? l.filter((x) => x && x.ms >= 0) : []; })(); let toque = null;
  function cronometra(q) {
    if (q === 'rola') toque = { en: performance.now(), k: C.clave(motor.rola), primera: true };
    else if (toque && motor.estado === 'suena' && motor.rola) { const f = motor.fuente && motor.fuente.tipo; arranques.unshift({ de: f === 'archivo' ? (bajadas.has(motor.fuente.ref.ruta) ? 'bajada' : 'pc') : f, ms: Math.round(performance.now() - toque.en), en: Date.now(), ...(toque.anuncio ? { an: 1 } : {}) }); arranques.length = Math.min(arranques.length, 80); toque = null; pon('crate-arranques', arranques); }
    else if (toque && motor.anuncio) toque.anuncio = true; else if (motor.estado === 'pausa') toque = null;
  }
  const motor = new C.Motor({ salidas: { archivo, youtube, soundcloud, busca: { ...youtube, async sonar(r, e, vivo) { const id = await buscaUna(r); if (!vivo()) return; if (!id) { e.falla(); return; } await youtube.sonar(id, e, vivo); } } }, fuentesDe, enLinea: () => navigator.onLine !== false, permiso: (r) => !!cerrada(r), aviso });
  let ultimo = 0; // segundo por el que va la rola
  function aviso(q) {
    if (q === 'fin' && mem.radio !== false && motor.cola.length && !motor.repite) { const l = parecidas(motor.cola); if (l.length) { const n = motor.cola.length; motor.cola = [...motor.cola, ...l]; motor.nombre = 'Parecidas a ' + (motor.nombre || 'tu cola').replace(/^Parecidas a /, ''); motor.ir(n); return; } }
    if (q === 'fuente' && motor.fuente.tipo === 'archivo') mostrar('archivo');
    if (q === 'rola') { ultimo = 0; mem.rola = C.clave(motor.rola); guardar(); if (retoma && retoma.k !== mem.rola) retoma = null; guardarCola(); guardarMinuto(retoma ? retoma.s : 0); }
    cronometra(q); if (q === 'estado' && motor.estado === 'suena') { adelantar(); if (motor.rola.nueva) oida(motor.rola); tejer(); }
    if (q === 'estado' && motor.estado === 'suena' && canal) canal.postMessage('suena');
    if (q === 'estado' && motor.estado === 'suena' && retoma) { const s = retoma.s; retoma = null; motor.buscar(s); }
    if (q === 'salto') { const { primera, n } = motor.saltadas; nota(n === 1 ? 'No encontré de dónde sonar "' + primera.t + '". Sigo con la siguiente' : n + ' rolas no tienen de dónde sonar. Sigo con la que sí'); }
    if (q === 'cerradas') { const c = cerrada(motor.rola); nota('Salté rolas de ' + c.titulo + ' porque no la puedo abrir', () => permiso(c), c.estado === 'pide' ? 'Dar permiso' : 'Reintentar'); }
    if (q === 'permiso') { mostrar(''); const l = motor.lote, i = motor.i; permiso(cerrada(motor.rola), () => { if (motor.lote === l && motor.i === i && motor.estado === 'permiso') motor.ir(i); }); }
    if (q === 'caido') { mem.rola = C.clave(motor.rola); guardar(); guardarCola(); nota(motor.caidoDe === 'archivo' && srv ? fallaPC('lejos') : motor.caidoDe === 'archivo' ? 'No encuentro los archivos de estas rolas. Presiona Actualizar en Tu PC y carpetas' : 'YouTube o SoundCloud no están respondiendo. Me quedé en esta rola: dale play para intentar otra vez'); }
    if (q === 'dormida') { dormir = null; nota('Buenas noches. Paré al terminar la rola'); }
    if (q === 'atorado' && !yt.clave && motor.cola.some((r) => !todasFuentes(r).length && r.t && r.a)) nota('Estas rolas solo traen el nombre. Activa la búsqueda en YouTube para que suenen', () => $('ytclave').onclick(), 'Activar'); else if (q === 'atorado') nota('Ninguna rola de esta lista pudo sonar. Revisa tu internet o tus carpetas');
    if (q === 'sininternet' && ultimo > 5) retoma = { k: C.clave(motor.rola), s: ultimo };
    if (q === 'sininternet') nota('Sin internet. Retomo esta rola cuando vuelva');
    if (q === 'datos') { for (const l of [mem.agregadas, mem.quedo, ...mem.mias.map((m) => m.rolas)]) { const x = l.find((y) => C.clave(y) === C.clave(motor.rola)); if (x) Object.assign(x, { a: motor.rola.a, t: motor.rola.t, d: motor.rola.d, sinNombre: motor.rola.sinNombre }); } guardar(); }
    pintarTodo();
  }
  function tocarLista(id, i = 0, elegida) { const l = lista(id), r = visibles(l); if (!r.length) { nota('Esta lista no tiene rolas por sonar'); return; } mem.lista = l.id; const u = ultimas.indexOf(l.id); if (u >= 0) ultimas.splice(u, 1); ultimas.unshift(l.id); ultimas.length = Math.min(ultimas.length, 12); pon('crate-ultimas', ultimas); tocarRolas(l.nombre, r, i, l.id, elegida); }
  // Lo que pusiste en la cola a mano sobrevive al cambiar de lista
  function tocarRolas(nombre, rolas, i, origen, elegida = true) {
    apartar(); let r = rolas.map(limpia); const manual = motor.cola.slice(motor.i + 1).filter((x) => x.manual);
    if (mem.azar) { if (elegida) { const [x] = r.splice(i, 1); r = [x, ...revolver(r)]; } else r = revolver(r); i = 0; }
    if (chico.matches && r.length > 1000) { r = r.slice(i, i + 1000); i = 0; } // en el celular bastan mil; al terminar sigue la radio
    r.splice(i + 1, 0, ...manual); guardar(); motor.nombre = nombre; motor.origen = origen; motor.base = rolas; motor.cargar(r, i);
  }
  // Al azar sin elegir: revuelve toda la seccion, sin cambiar tu modo de siempre
  function tocarAzar(nombre, rolas, origen) {
    const ya = new Set(), l = revolver(rolas.slice()), r = [], f = claves(mem.fuera); for (const x of l) { const k = C.clave(x); if (ya.has(k) || f.has(k) || !todasFuentes(x).length) continue; ya.add(k); r.push(x); if (r.length >= 500) break; }
    if (!r.length) { nota('Aquí no hay rolas que puedan sonar todavía'); return; } const antes = mem.azar; mem.azar = false; tocarRolas(nombre, r, 0, origen); mem.azar = antes; guardar();
  }
  const botonAzar = (nombre, dame, origen, texto) => { const b = crear('button', { type: 'button', className: texto ? 'amarillo conicono' : 'icono azarya', onclick: () => tocarAzar(nombre, dame(), origen) }, svg('azar'), texto || ''); if (!texto) { b.setAttribute('aria-label', 'Al azar: ' + nombre); b.title = 'Al azar'; } return b; };
  function revolver(r) { for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; }
  // ---------- Descubrir ----------
  // Entre tus rolas entra una que no tienes, parecida a la que va antes. mem.nuevas = cada cuantas (0 apagado)
  const RITMOS = { 0: 'apagado', 5: '1 de cada 5', 3: '1 de cada 3', 2: 'una y una' }, desc = new N.Descubre({ pide: N.puente(), memoria: lee('crate-parecidos'), guarda: (m) => pon('crate-parecidos', m) });
  const vistas = new Set(lee('crate-vistas') || []); let reserva = (lee('crate-reserva') || []).filter(buena), tejiendo = false, sinSuerte = 0;
  const firma = (r) => C.limpio(C.partirArtistas(r.a)[0] || r.a) + '|' + C.limpio(r.t);
  let tengoV = null, tengoK = ''; const tengo = () => { const t = listas().filter((l) => propias(l) && l.id !== 'descubiertas'), k = t.map((l) => l.id + l.rolas.length).join(); if (k !== tengoK) { tengoK = k; tengoV = new Set(); for (const l of t) for (const x of l.rolas) for (const a of C.partirArtistas(x.a)) tengoV.add(C.limpio(a) + '|' + C.limpio(x.t)); } return tengoV; };
  function pasa() {
    const no = new Set([...mem.fuera, ...mem.quedo].map(firma)), cuantas = new Map(); for (const x of mem.fuera) for (const a of C.partirArtistas(x.a)) { const k = C.norm(a); cuantas.set(k, (cuantas.get(k) || 0) + 1); }
    for (const x of mem.quedo) for (const a of C.partirArtistas(x.a)) cuantas.delete(C.norm(a)); // si algo suyo te gusto, no cuenta como rechazado
    const ya = new Set(motor.cola.map(firma)), yt2 = new Set([...mem.fuera, ...descubiertas].map((x) => x.yt).filter(Boolean));
    return { sirve: (r) => { const k = firma(r); return !vistas.has(k) && !no.has(k) && !ya.has(k) && !(r.yt && yt2.has(r.yt)) && !tengo().has(k) && !C.buscarArchivo(indice, r); }, artista: (n) => (cuantas.get(C.norm(n)) || 0) < 2 };
  }
  // Las que ya elegi para ti y no has oido
  function elegida(filtra) { const l = window.CRATE_LISTAS.filter((x) => x.id !== 'promos').sort((a, b) => (b.id === 'explorar') - (a.id === 'explorar')); for (const x of l) for (const r of revolver(x.rolas.slice())) if (!vistas.has(firma(r)) && !conteo.de(C.clave(r)) && filtra.libre(r)) return { ...copia(r), nueva: x.nombre }; return null; }
  async function consigue(semilla) {
    const f = pasa(), fuera = claves(mem.fuera), cola = new Set(motor.cola.map(firma)); f.libre = (r) => !fuera.has(C.clave(r)) && !cola.has(firma(r)) && !C.buscarArchivo(indice, r);
    while (reserva.length) { const r = reserva.shift(); pon('crate-reserva', reserva); if (f.sirve(r) || (f.libre(r) && !vistas.has(firma(r)))) return r; }
    if (!yt.clave || Math.random() < .2) { const r = elegida(f); if (r) return r; }
    if (yt.clave && Date.now() >= sinCupo) for (let n = 0; n < 3; n++) {
      const gustos = mem.quedo.filter((x) => x.a), s = n || (gustos.length && Math.random() < .2) ? (gustos.length && Math.random() < .5 ? gustos : recientes.length ? recientes : gustos) : null, de = s && s.length ? s[Math.floor(Math.random() * s.length)] : semilla;
      const r = await desc.sugiere(de, f); if (!r) continue; const id = await buscaUna(r); if (id) { r.yt = id; return r; }
      vistas.add(firma(r)); if (Date.now() < sinCupo) break;
    }
    return elegida(f);
  }
  async function tejer() {
    const cada = mem.nuevas; if (!cada || tejiendo || motor.repite === 'una' || navigator.onLine === false || Date.now() < sinSuerte || N.lugar(motor.cola, motor.i, cada) < 0) return;
    tejiendo = true;
    try {
      const p = N.lugar(motor.cola, motor.i, cada), r = await consigue(motor.cola[p - 1]); if (!r) { sinSuerte = Date.now() + 12e4; return; }
      const q = mem.nuevas ? N.lugar(motor.cola, motor.i, mem.nuevas) : -1; if (q < 0 || claveLista(motor.cola).includes(C.clave(r))) { reserva.push(r); pon('crate-reserva', reserva); return; }
      motor.cola.splice(q, 0, r); guardarCola(); pintarAhora();
    } catch (e) { sinSuerte = Date.now() + 12e4; } finally { tejiendo = false; }
  }
  // Las nuevas que no alcanzaron a sonar se apartan para despues: ya gastaron su busqueda
  function apartar() { const l = motor.cola.slice(motor.i + 1).filter((x) => x.nueva && !x.manual); if (l.length) { reserva = [...l, ...reserva].slice(0, 12); pon('crate-reserva', reserva); } }
  function oida(r) {
    const k = firma(r); if (vistas.has(k) && descubiertas.some((x) => C.clave(x) === C.clave(r))) return; vistas.add(k); while (vistas.size > 3000) vistas.delete(vistas.values().next().value); pon('crate-vistas', [...vistas]);
    descubiertas = [{ ...limpia(r) }, ...descubiertas.filter((x) => C.clave(x) !== C.clave(r))].slice(0, 200); pon('crate-descubiertas', descubiertas);
  }
  function ponRitmo(n) {
    mem.nuevas = n; guardar(); sinSuerte = 0; if (!n && motor.cola.length) { apartar(); motor.cola = motor.cola.filter((x, i) => i <= motor.i || !x.nueva || x.manual); guardarCola(); }
    pintarRitmo(); pintarAhora(); tejer();
  }
  const cambiaRitmo = () => { const o = [0, 5, 3, 2]; ponRitmo(o[(o.indexOf(mem.nuevas) + 1) % o.length]); nota(mem.nuevas ? (mem.nuevas === 2 ? 'Una tuya y una nueva' : 'Cada ' + (mem.nuevas - 1) + ' rolas entra una nueva') + (yt.clave ? '' : '. Activa la búsqueda en YouTube para que no se acaben') : 'Solo suenan tus rolas'); };
  function pintarRitmo() { document.querySelectorAll('.ritmo').forEach((b) => { b.textContent = 'Nuevas: ' + (RITMOS[mem.nuevas] || RITMOS[0]); b.setAttribute('aria-pressed', String(!!mem.nuevas)); }); }
  // Un toque: tu biblioteca al azar con nuevas entre medio
  function mezclarConNuevas() {
    if (!mem.nuevas) mem.nuevas = 3; pintarRitmo(); const b = listas().find((l) => l.id === 'biblioteca'), m = acervo(mem.mias), l = b && b.rolas.some((r) => fuentesDe(r).length) ? b.rolas : m.length ? m : todoLoMio();
    tocarAzar('Tu música y nuevas', l, 'mezcla'); if (motor.cola.length) nota(mem.nuevas === 2 ? 'Una tuya y una nueva' : 'Cada ' + (mem.nuevas - 1) + ' tuyas entra una que no tienes');
  }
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
  const amplio = matchMedia('(hover: hover) and (min-width: 1180px)'); // en celular tocar la fila siempre suena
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
      o.sinfoto ? null : portada([r], r.a + r.t), crear('span', { className: 'n' }, crear('b', { textContent: r.t }), crear('span', {}, yaBajada(r) ? crear('i', { className: 'bajada', title: 'Descargada' }, svg('descarga'), crear('span', { className: 'oculto', textContent: 'Descargada. ' })) : null, r.a ? crear('span', { className: 'art', textContent: r.a, title: 'Ver artista' }) : 'Sin artista', o.de ? ' · ' + o.de : ''), r.nueva && o.cola ? crear('em', { className: 'nueva', textContent: 'Nueva' }) : null),
      crear('span', { className: 'f' + (f && f.tipo === 'archivo' ? ' mio' : ''), textContent: mala ? 'No sonó' : f ? (f.tipo === 'busca' ? 'Se busca' : C.NOMBRE[f.tipo]) : r.t && r.a && !yt.clave ? 'Falta YouTube' : 'Sin fuente' }),
      crear('span', { className: 'd', textContent: r.d ? C.tiempo(r.d) : '' }));
    b.dataset.k = k; if (ahora) b.setAttribute('aria-current', 'true');
    const m = crear('button', { type: 'button', className: 'mas', onclick: (e) => { const c = m.getBoundingClientRect(); abrirMenu(opciones(r, o), c.right, c.bottom, m); } }, svg('mas'));
    m.setAttribute('aria-label', 'Opciones de ' + r.t); m.setAttribute('aria-haspopup', 'menu');
    const g = crear('button', { type: 'button', className: 'accion gusta', onclick: () => quedar(r) }, svg('gusta')); g.setAttribute('aria-label', 'Me gusta ' + r.t); g.setAttribute('aria-pressed', String(gustan().has(k)));
    const q = crear('button', { type: 'button', className: 'accion encola', onclick: () => encolar([r]) }, svg('encola')); q.setAttribute('aria-label', 'Agregar ' + r.t + ' a la cola'); q.title = 'Agregar a la cola'; g.title = 'Me gusta';
    const li = crear('li', { className: (mala ? 'mala ' : '') + (ahora ? 'ahora ' : '') + (o.sel && sel.has(k) ? 'sel' : '') }, b, g, q, m);
    if (o.sel && (modoSel || sel.size)) { b.setAttribute('aria-pressed', String(sel.has(k))); } arrastrable(li, r, o);
    li._r = r; li._o = o; li.oncontextmenu = (e) => { e.preventDefault(); abrirMenu(opciones(r, o), e.clientX, e.clientY, m); };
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
    if (f && r.nueva) return 'Nueva · ' + (r.a || 'Sin artista');
    return (r.a || 'Sin artista') + (f ? ' · ' + C.NOMBRE[f.tipo] : '');
  }
  function pintarAhora() {
    { const a = motor.rola, k = a ? C.clave(a) + imagenDe(a) : ''; if ($('pfoto').dataset.k !== k) { $('pfoto').dataset.k = k; $('pfoto').replaceChildren(...(a && imagenDe(a) ? [portada([a], a.a + a.t)] : [])); } }
    const r = motor.rola, suena = motor.estado === 'suena', va = suena || motor.estado === 'cargando';
    $('t').textContent = r ? r.t : 'Nada sonando'; $('desde').textContent = estadoTexto(); $('t2').textContent = r ? r.t : 'Nada sonando'; $('a2').textContent = r ? (r.a || 'Sin artista') + (r.nueva ? ' · Nueva, porque escuchas ' + r.nueva : '') : 'Elige una lista';
    $('icono').setAttribute('href', va ? DE_MENU.pausa : DE_MENU.play); $('play').setAttribute('aria-label', va ? 'Pausa' : 'Reproducir');
    document.title = r && suena ? r.t + ' · ' + r.a : 'Crate';
    const q = !!r && claves(mem.quedo).has(C.clave(r));
    document.querySelectorAll('.si').forEach((b) => { b.setAttribute('aria-pressed', String(q)); b.textContent = q ? 'Te gusta' : 'Me gusta'; b.disabled = !r; });
    document.querySelectorAll('.no,#ant,#sig,#opson').forEach((b) => { b.disabled = !r; }); pintarBajaSon();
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
    const falta = Object.values(carpetas).some((c) => noAbre(c)); $('abrircarpetas').textContent = falta ? 'Carpetas: falta permiso' : 'Tu PC y carpetas';
  }
  function pintarExtra(l) {
    const e = $('lextra'), a = esArtista(l.id);
{ const t = l.id === 'bajadas' ? estadoBaja() : '', x = $('lbaja'), nPC = l.grupo === 'YemeroFoni' && todoPC.length ? l.rolas.filter((r) => r.archivo).length : 0; x.hidden = l.id !== 'bajadas' || (!t && !bajadas.size); x.replaceChildren(...(x.hidden ? [] : [crear('span', { textContent: [t, bajadas.size ? mb(pesoBajadas()) + ' en este aparato' : ''].filter(Boolean).join(' · ') }), t ? crear('button', { type: 'button', className: 'linea', textContent: 'Cancelar', onclick: () => cancelarBaja() }) : ''])); if (nPC) { x.hidden = false; const f = visibles(l).filter((r) => r.archivo && !bajadas.has(r.archivo) && !porBajar.has(r.archivo)); x.replaceChildren(crear('span', { textContent: (nPC === l.rolas.length ? 'Todas están' : nPC === 1 ? '1 de ' + l.rolas.length + ' está' : nPC + ' de ' + l.rolas.length + ' están') + ' en tu PC' + (f.length ? '' : ' y ya las descargaste') }), f.length && srv ? crear('button', { type: 'button', className: 'linea', textContent: 'Descargar', onclick: () => descargar(f) }) : ''); } }
    e.hidden = !a; if (!a) return e.replaceChildren(); const n = l.nombre, con = suenaCon(n), o = crear('ul', { className: 'repisa' }, ...con.map((x) => tarjeta({ nombre: x.nombre, dato: 'Artista', rolas: [x.r], semilla: x.nombre, abrir: () => ver('lista', 'artista:' + x.nombre) }))); o.setAttribute('role', 'list');
    e.replaceChildren(...(con.length ? [crear('div', { className: 'cabeza' }, crear('h2', { textContent: 'Suena con' })), o] : []), crear('button', { type: 'button', className: 'linea', textContent: 'Buscar más de ' + n, onclick: () => { $('texto').value = q = n; antes = [vista, abierta]; ver('buscar'); if (yt.clave) buscarYT(); } }));
  }
  $('azarlista').onclick = () => { const l = lista(abierta); tocarAzar(l.nombre, visibles(l), l.id); };
  $('azarartistas').append(botonAzar('Todos tus artistas', todoLoMio, 'azar', 'Al azar'));
  const VACIOS = { bajadas: 'Guarda música de tu PC en este aparato para oírla sin internet: abre los tres puntos de una rola o de una lista y elige Descargar.', agregadas: 'Los links que pegas arriba aparecen aquí.', quedo: 'Toca el corazón de una rola nueva y se guarda aquí.', omitidas: 'Nada quedó fuera por falta de datos.', fuera: 'Lo que descartas deja de sonar y queda aquí por si cambias de idea.' };
  function pintarLista(l) {
    const v = visibles(l), seg = v.reduce((a, r) => a + (r.d || 0), 0), completa = v.length && v.every((r) => r.d), va = motor.origen === l.id && ['suena', 'cargando'].includes(motor.estado);
    const pk = l.id + '|' + l.rolas.slice(0, 30).map(imagenDe).find(Boolean); if ($('lport').dataset.k !== pk) { $('lport').dataset.k = pk; $('lport').replaceChildren(portada(l.rolas, l.id)); }
    $('lt').textContent = l.nombre; $('li').textContent = rolasN(v.length) + (completa ? ', ' + (seg >= 3600 ? Math.floor(seg / 3600) + ' h ' : '') + Math.floor(seg % 3600 / 60) + ' min' : '');
    $('azarlista').disabled = $('tocar').disabled = !v.length; $('azarlista').setAttribute('aria-label', 'Al azar: ' + l.nombre); $('tocar').setAttribute('aria-label', (va ? 'Pausar ' : 'Reproducir ') + l.nombre); $('tocar').querySelector('use').setAttribute('href', va ? DE_MENU.pausa : DE_MENU.play);
    pon2($('tabla'), v.length ? v.slice(0, topeTabla).map((r, i) => fila(r, () => tocarLista(l.id, i, true), { n: i + 1, lista: l, ahora: true, sel: true, total: v.length })) : [crear('li', { className: 'vacio', textContent: filtro && l.rolas.length ? 'Nada aquí con “' + filtro + '”.' : l.grupo === 'YemeroFoni' ? (leyendoSC ? 'Leyendo tu SoundCloud. Tarda unos segundos.' : 'Abre los tres puntos y elige Actualizar desde SoundCloud.') : VACIOS[l.id] || 'Esta lista está vacía. Guarda rolas aquí desde sus tres puntos.' })]);
    { const x = $('chips'), op = l.id === 'quedo' ? Object.entries(GUSTOS).filter(([k, g]) => k === 'todo' || k === gf || mem.quedo.some(g[1])) : []; x.hidden = op.length < 3; x.replaceChildren(...(x.hidden ? [] : op.map(([k, g]) => { const b = crear('button', { type: 'button', textContent: g[0], onclick: () => { gf = k; topeTabla = 100; pintarTodo(); [...$('chips').children].find((y) => y.textContent === g[0]).focus({ preventScroll: true }); } }); b.setAttribute('aria-pressed', String(k === gf)); return b; }))); }
    pintarExtra(l); $('mastabla').hidden = v.length <= topeTabla; $('ordena').hidden = l.rolas.length < 6; if (document.activeElement !== $('filtro')) $('filtro').value = filtro; $('orden').value = mem.orden[l.id] || '';
  }
  const resumen = (c) => { const x = [], m = (n) => n.toLocaleString('es-MX'); if (c.cortas) x.push(m(c.cortas) + (c.cortas === 1 ? ' sample o audio' : ' samples o audios') + ' de menos de un minuto'); if (c.saltadas) x.push(m(c.saltadas) + (c.saltadas === 1 ? ' carpeta' : ' carpetas') + ' de Ableton, samples, stems o packs'); if (c.proyectos) x.push(m(c.proyectos) + (c.proyectos === 1 ? ' proyecto' : ' proyectos') + ' de Ableton'); if (c.iguales) x.push(m(c.iguales) + (c.iguales === 1 ? ' repetida' : ' repetidas')); if (c.omitidas.length) x.push(m(c.omitidas.length) + ' sin artista o título (en la lista Sin datos)'); return x.length ? '. Omití ' + x.join(', ') : ''; };
  function pintarCarpetas() {
    if (vista !== 'carpetas') return;
    const copia1 = crear('div', { className: 'carpeta' }, crear('div', {}, crear('b', { textContent: 'Copia de tus listas' }), crear('span', { textContent: srv ? 'Tu PC ya las mantiene iguales. Esto es un respaldo aparte' : 'Para pasarlas a otro aparato o tener un respaldo' })), crear('div', { className: 'fila-botones' }, crear('button', { type: 'button', textContent: 'Guardar', onclick: guardarCopia }), crear('button', { type: 'button', textContent: 'Traer', onclick: () => $('copia').click() })));
    const pc = crear('div', { className: 'carpeta' }, crear('div', {}, crear('b', { textContent: 'Tu PC' }), crear('span', { textContent: !srv ? 'Escucha la música de tu compu desde cualquier lado, también en tu celular' : estadoPC === 'lista' ? 'Conectada' + (sincroOk ? '. Tus listas están al día' : '') : fallaPC(estadoPC) })), crear('div', { className: 'fila-botones' }, crear('button', { type: 'button', textContent: !srv ? 'Conectar' : estadoPC === 'lista' ? 'Sincronizar' : 'Reintentar', onclick: async () => { if (!srv || estadoPC === 'clave') return conectarPC(); await sincro(); nota(estadoPC === 'lista' ? 'Tus listas están al día' : fallaPC(estadoPC)); } }), srv ? crear('button', { type: 'button', textContent: 'Desconectar', onclick: dejarPC }) : null));
    const NOM = { bajada: 'Descargadas', pc: 'Tu PC', youtube: 'YouTube', busca: 'YouTube, buscándola primero', soundcloud: 'SoundCloud' }, medio = (l) => { const o = l.map((x) => x.ms).sort((x, y) => x - y); return (o[Math.floor(o.length / 2)] / 1000).toFixed(1); };
    const cajaV = arranques.length ? crear('div', { className: 'carpeta' }, crear('div', {}, crear('b', { textContent: 'Cuánto tardan en sonar' }), ...Object.keys(NOM).map((k) => { const l = arranques.filter((x) => x.de === k), an = l.filter((x) => x.an).length; return l.length ? crear('span', { className: 'cierre', textContent: NOM[k] + ': ' + medio(l) + ' s, en ' + rolasN(l.length) + (an ? '. Con anuncio en ' + an : '') }) : null; }).filter(Boolean))) : null;
    const cz = lee('crate-cierres'), cajaC = Array.isArray(cz) && cz.length ? crear('div', { className: 'carpeta' }, crear('div', {}, crear('b', { textContent: 'Cierres inesperados' }), ...cz.slice(0, 4).map((x) => crear('span', { className: 'cierre', textContent: new Date(x.t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) + ' · ' + [x.estado === 'suena' ? 'sonaba' : 'en pausa', x.de, x.tipo, x.fondo ? 'pantalla bloqueada o en otra app' : x.vista, x.leyendo ? 'leyendo tu PC' : '', x.min + ' min abierta'].filter(Boolean).join(', ') })))) : null;
    $('carpetas').replaceChildren(...[pc, ...Object.values(carpetas).filter((c) => c.remoto || window.showDirectoryPicker).map((c) => {
      const n = c.archivos.length.toLocaleString('es-MX'), txt = { nada: c.ayuda, leyendo: c.de ? 'Leyendo los datos de cada rola: ' + c.van.toLocaleString('es-MX') + ' de ' + c.de.toLocaleString('es-MX') + '. Puedes seguir usando Crate' : 'Buscando archivos, van ' + (c.van || 0).toLocaleString('es-MX'), lista: (c.archivos.length === 1 ? '1 rola lista' : n + ' rolas listas') + ' para sonar' + (c.id === 'biblioteca' ? resumen(c) : ''), pide: rolasN(c.archivos.length) + '. El navegador pide tu permiso para abrirlas', perdida: 'No encuentro esta carpeta. Conecta el disco o elígela otra vez', error: 'No se pudo leer la carpeta' }[c.estado];
      const b = crear('button', { type: 'button', disabled: c.estado === 'leyendo', className: noAbre(c) ? 'pide' : '', textContent: { nada: 'Elegir carpeta', leyendo: 'Leyendo', lista: 'Actualizar', pide: 'Dar permiso', perdida: 'Reintentar', error: 'Elegir carpeta' }[c.estado], onclick: () => c.estado === 'lista' ? leerCarpeta(c) : noAbre(c) ? permiso(c) : conectar(c) });
      const otra = !c.remoto && (c.estado === 'lista' || c.estado === 'perdida') ? crear('button', { type: 'button', textContent: 'Agregar carpeta', onclick: () => conectar(c) }) : null, ds = c.dirs || [], quita = otra && ds.length ? crear('button', { type: 'button', textContent: 'Quitar', onclick: () => { const l = ds.length > 1 ? ds.slice(1) : ds, m = quita.getBoundingClientRect(); abrirMenu(l.map((x) => ['Quitar ' + x.h.name, () => quitarCarpeta(c, x)]), m.right, m.bottom, quita); } }) : null;
      return crear('div', { className: 'carpeta' }, crear('div', {}, crear('b', { textContent: c.nombre }), crear('span', { textContent: txt })), crear('div', { className: 'fila-botones' }, b, otra, quita));
    }), copia1, cajaV, cajaC].filter(Boolean));
  }
  // ---------- Inicio: accesos a todo y repisas ----------
  const ultimas = (() => { const l = lee('crate-ultimas'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; })();
  const sv = (ic) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use'); u.setAttribute('href', '#i-' + ic); s.setAttribute('aria-hidden', 'true'); s.append(u); return s; };
  const videoDe = (r) => (r.yt || hallados.get(C.clave(r)) || '');
  // Portada: la imagen del video si la rola tiene; si no, tu luna en una fase distinta para cada una
  // Tu musica de la PC lleva siempre tu luna; los videos, su imagen
  const imagenDe = (r) => { if (r.archivo && !r.art) return ''; if (r.art && /^https:\/\/[\w.-]+\.sndcdn\.com\//.test(r.art)) return r.art; const v = videoDe(r); return v ? 'https://i.ytimg.com/vi/' + v + '/mqdefault.jpg' : ''; };
  // El video de YouTube mide 320; menos de 200 es su imagen de "no existe". Si tu archivo no trae portada, se prueba con el video
  function foto(r) { const i = crear('img', { alt: '', loading: 'lazy', decoding: 'async', width: 320, height: 180, referrerPolicy: 'no-referrer' }), otra = () => { const v = videoDe(r); if (v && !i.src.includes('ytimg')) i.src = 'https://i.ytimg.com/vi/' + v + '/mqdefault.jpg'; else i.remove(); }; i.onerror = otra; i.onload = () => { if (i.src.includes('ytimg') && i.naturalWidth < 200) otra(); }; i.src = imagenDe(r); return i; }
  function portada(rolas, semilla) {
    // Una sola imagen chica de fondo: cien lunas en pantalla no deben pesar en el celular
    let n = 7; for (const x of String(semilla)) n = (n * 31 + x.charCodeAt(0)) >>> 0; const e = crear('span', { className: 'portada p' + n % 3 });
    const con = rolas.slice(0, 30).find(imagenDe); if (con) e.append(foto(con)); return e;
  }
  function tarjeta({ nombre, dato, rolas, semilla, abrir, tocar, va }) {
    const abre = crear('button', { type: 'button', className: 'abre', onclick: abrir }, portada(rolas, semilla), crear('b', { textContent: nombre }), crear('span', { textContent: dato })), t = crear('li', { className: 'tarjeta' + (va ? ' suena' : '') }, abre);
    if (tocar) { const b = crear('button', { type: 'button', className: 'redondo toca-ya', onclick: tocar }); b.setAttribute('aria-label', (va && motor.estado === 'suena' ? 'Pausar ' : 'Reproducir ') + nombre); b.append(sv(va && motor.estado === 'suena' ? 'pausa' : 'play')); t.append(b); } return t;
  }
  // Explorar: lo que no tienes, y otra forma de entrar a lo que si
  function pintarExplorar(todas) {
    const n = (l) => sonables(l).length, caja = $('exrepisas'), pos = [...caja.querySelectorAll('.repisa')].map((x) => x.scrollLeft), foco = document.activeElement && caja.contains(document.activeElement) ? [...caja.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    const ul = (h) => { const o = crear('ul', { className: 'repisa' }, ...h); o.setAttribute('role', 'list'); return o; }, sec = (t, cuerpo, boton) => crear('section', { className: 'estante' }, crear('div', { className: 'cabeza' }, crear('h2', { textContent: t }), boton || ''), cuerpo);
    const lis = (l) => tarjeta({ nombre: l.nombre, dato: rolasN(n(l)), rolas: l.rolas, semilla: l.id, abrir: () => ver('lista', l.id), tocar: n(l) ? () => motor.origen === l.id && motor.fuente ? motor.alternar() : tocarLista(l.id) : null, va: motor.origen === l.id && !!motor.fuente });
    const nuevas = todas.filter((l) => ['Música nueva', 'Llegaron a tu correo'].includes(l.grupo) && n(l)), para = todas.find((l) => l.id === 'explorar'), v = para ? visibles(para, '') : [], gen = generos().slice(0, 8), ya = new Set(), semillas = [...recientes, ...mem.quedo].filter((r) => r.a && !ya.has(C.norm(r.a)) && ya.add(C.norm(r.a))).slice(0, 10);
    const ol = crear('ol', { className: 'rolas' }, ...v.slice(0, 5).map((r, i) => fila(r, () => tocarLista(para.id, i, true), { n: i + 1, lista: para, ahora: true })));
    caja.replaceChildren(...[v.length && sec('Para descubrir hoy', ol, crear('button', { type: 'button', className: 'vertodo', textContent: 'Ver todo', onclick: () => ver('lista', para.id) })), nuevas.length && sec('Música nueva', ul(nuevas.map(lis)), botonAzar('Música nueva', () => nuevas.flatMap((l) => l.rolas), 'azar')),
      semillas.length && sec('Radio, según lo que escuchas', ul(semillas.map((r) => tarjeta({ nombre: r.a, dato: 'Como ' + r.t, rolas: [r], semilla: r.a, abrir: () => radio(r) })))),
      gen.length && sec('Géneros en tu música', crear('div', { className: 'accesos' }, ...gen.map((x) => crear('button', { type: 'button', onclick: () => ver('lista', 'genero:' + x.nombre) }, crear('span', {}, crear('b', { textContent: x.nombre }), crear('small', { textContent: rolasN(x.rolas.length) }))))))].filter(Boolean));
    [...caja.querySelectorAll('.repisa')].forEach((x, i) => { if (pos[i]) x.scrollLeft = pos[i]; }); if (foco >= 0) { const b = caja.querySelectorAll('button')[foco]; if (b) b.focus({ preventScroll: true }); }
  }
  function pintarInicio(todas) {
    const h = new Date().getHours(), de = (id) => todas.find((x) => x.id === id), n = (l) => sonables(l).length;
    $('saludo').textContent = h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 20 ? 'Buenas tardes' : 'Buenas noches';
    const bib = de('biblioteca'), acc = [['disco', 'Tu biblioteca', bib ? rolasN(bib.rolas.length) : 'Conecta tu PC', () => bib ? ver('lista', 'biblioteca') : ver('carpetas')], ['artista', 'Artistas', '', () => ver('artistas')], ...(srv || bajadas.size ? [['descarga', 'Descargado', estadoBaja() || (bajadas.size ? rolasN(bajadas.size) : 'Aún nada'), () => ver('lista', 'bajadas')]] : []), ['reloj', 'Escuchadas', recientes.length ? rolasN(recientes.length) : 'Aún nada', () => recientes.length ? ver('lista', 'recientes') : nota('Aquí van quedando las rolas que escuchas')]];
    const foco = document.activeElement && document.activeElement.closest('#v-inicio button'), quien = foco && [...document.querySelectorAll('#v-inicio button')].indexOf(foco);
    $('accesos').replaceChildren(...acc.map(([ic, t, d, f]) => crear('button', { type: 'button', onclick: f }, sv(ic), crear('span', {}, crear('b', { textContent: t }), d ? crear('small', { textContent: d }) : null))));
    const lis = (l) => tarjeta({ nombre: l.nombre, dato: rolasN(n(l)), rolas: l.rolas, semilla: l.id, abrir: () => ver('lista', l.id), tocar: n(l) ? () => motor.origen === l.id && motor.fuente ? motor.alternar() : tocarLista(l.id) : null, va: motor.origen === l.id && !!motor.fuente });
    if (!$('mezcla').onclick) { $('mezcla').onclick = mezclarConNuevas; pintarRitmo(); }
    if (!$('azartodo').firstChild) $('azartodo').append(botonAzar('Toda tu música', todoLoMio, 'azar', 'Al azar'));
    const juntas = (ls) => () => ls.flatMap((l) => l.rolas), rep = (t, hijos, todo, dame) => { if (!hijos.length) return null; const o = crear('ul', { className: 'repisa' }, ...hijos); o.setAttribute('role', 'list'); return crear('section', { className: 'estante' }, crear('div', { className: 'cabeza' }, crear('h2', { textContent: t }), crear('span', { className: 'fila-botones' }, dame ? botonAzar(t, dame, 'azar') : null, todo ? crear('button', { type: 'button', className: 'vertodo', textContent: 'Ver todo', onclick: todo }) : null)), o); };
    const ab = (l) => l && (n(l) || !['agregadas', 'quedo', 'bajadas'].includes(l.id)), sigue = ultimas.map(de).filter(ab).slice(0, 10), pos = [...$('repisas').querySelectorAll('.repisa')].map((x) => x.scrollLeft);
    const nuevasL = todas.filter((l) => ['Música nueva', 'Llegaron a tu correo'].includes(l.grupo) && ab(l)), miasL = todas.filter((l) => mem.mias.some((m) => m.id === l.id)), solasL = todas.filter((l) => l.grupo === 'Se llenan solas');
    $('repisas').replaceChildren(...[
      rep('Sigue escuchando', sigue.map(lis), null, juntas(sigue)),
      rep('Escuchadas hace poco', recientes.slice(0, 12).map((r, i) => tarjeta({ nombre: r.t, dato: r.a, rolas: [r], semilla: r.a + r.t, abrir: () => tocarLista('recientes', i, true), va: motor.rola && C.clave(motor.rola) === C.clave(r) })), () => ver('lista', 'recientes'), () => recientes),
      rep('YemeroFoni', todas.filter((l) => l.grupo === 'YemeroFoni' && (n(l) || l.id === 'yf-unreleased')).map(lis), null, () => listasYF().slice(0, 2).flatMap((l) => l.rolas)),
      rep('Música nueva', nuevasL.map(lis), null, juntas(nuevasL)),
      rep('Tus playlists', miasL.slice(0, 24).map(lis), chico.matches ? () => ver('listas') : null, juntas(miasL)),
      rep('Se llenan solas', solasL.map(lis), null, juntas(solasL))].filter(Boolean));
    if (!mem.mias.length) $('repisas').append(crear('section', { className: 'estante' }, crear('div', { className: 'cabeza' }, crear('h2', { textContent: 'Tus playlists' })), crear('div', { className: 'fila-botones' }, crear('button', { type: 'button', className: 'linea', textContent: 'Traer de Spotify', onclick: () => $('spotify').click() }), crear('button', { type: 'button', className: 'linea', textContent: 'Nueva lista', onclick: () => $('nueva').click() }))));
    [...$('repisas').querySelectorAll('.repisa')].forEach((x, i) => { if (pos[i]) x.scrollLeft = pos[i]; }); if (quien >= 0 && foco) { const b = document.querySelectorAll('#v-inicio button')[quien]; if (b) b.focus({ preventScroll: true }); }
  }
  function pintarTodo() {
    pintarAhora(); const todas = listas(); 
    pintarListas(todas); if (vista === 'lista') pintarLista(virtual(abierta) || todas.find((x) => x.id === abierta) || todas.find((x) => x.id === 'red-axes')); if (vista === 'artistas') pintarArtistas(todas); if (vista === 'inicio') pintarInicio(todas); if (vista === 'explorar') pintarExplorar(todas); pintarSel(); if (vista === 'buscar') pintarBusca(todas); pintarCarpetas();
  }
  // Cambiar de vista nunca toca lo que suena. Atrás y adelante del navegador funcionan
  function ver(v, id, sinHistoria) {
    if (v !== vista || (id && id !== abierta)) { sel.clear(); modoSel = false; }
    if (v === 'gusta' || id === 'favoritas') { v = 'lista'; if (abierta !== 'quedo' || id) gf = id ? 'mias' : 'todo'; id = 'quedo'; }
    if (v === 'lista') { if (id && id !== abierta) { topeTabla = 100; filtro = ''; $('filtro').value = ''; } abierta = id || abierta; }
    const cambia = v !== vista || id; vista = v; document.body.dataset.vista = v;
    for (const x of ['lista', 'buscar', 'inicio', 'explorar', 'sonando', 'carpetas', 'artistas']) $('v-' + x).hidden = x !== v;
    const cual = v === 'lista' && abierta === 'quedo' ? 'gusta' : v === 'lista' || v === 'carpetas' || v === 'artistas' ? 'listas' : v; document.querySelectorAll('[data-ir]').forEach((b) => { if (b.dataset.ir === cual) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const h = '#' + v + (v === 'lista' ? '/' + encodeURIComponent(abierta) : ''); if (!sinHistoria && location.hash !== h) history.pushState(null, '', h);
    if (v === 'lista' && String(abierta).startsWith('yf-')) alDiaSC(); pintarTodo(); if (cambia) { $('centro').scrollTop = 0; if (chico.matches) scrollTo(0, 0); }
  }
  const chico = matchMedia('(max-width:760px)');
  function desdeHash() { let [v, id] = location.hash.slice(1).split('/'); try { id = decodeURIComponent(id || ''); } catch (e) { id = ''; } if (!['lista', 'buscar', 'inicio', 'explorar', 'sonando', 'carpetas', 'listas', 'artistas'].includes(v)) v = 'inicio'; if (v === 'listas' && !chico.matches) v = 'inicio'; ver(v, id, true); }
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
  // Formulario de varios campos; hecho(valores, decir) regresa true para cerrar
  function formulario({ titulo, texto, campos, boton, vivo }, hecho) {
    const d = $('dlg2'), di = (t) => { $('fdice').textContent = t; }, val = () => Object.fromEntries(campos.map((c) => [c.id, $('f-' + c.id).value.trim()]));
    $('ft').textContent = titulo; $('ftxt').replaceChildren(...(texto || [])); $('fsi').textContent = boton; di('');
    $('fcampos').replaceChildren(...campos.map((c) => { const id = 'f-' + c.id, e = c.elige ? crear('select', { id }, ...c.elige.map(([v, t]) => crear('option', { value: v, textContent: t }))) : crear('input', { id, type: c.tipo || 'text', autocomplete: c.tipo === 'password' ? 'current-password' : 'off', spellcheck: false, placeholder: c.ayuda || '' }); e.value = c.valor || ''; if (c.num) e.inputMode = 'numeric'; if (c.id === 'url') { e.inputMode = 'url'; e.autocapitalize = 'none'; } if (c.id === 'u') e.autocapitalize = 'none';
      let lista = null; if (c.opciones && c.opciones.length) { lista = crear('datalist', { id: id + '-l' }, ...c.opciones.map((x) => crear('option', { value: x }))); e.setAttribute('list', id + '-l'); } return crear('div', { className: c.medio ? 'campo medio' : 'campo' }, crear('label', { htmlFor: id, textContent: c.nombre }), e, lista); }));
    const mira = () => { if (vivo) di(vivo(val())); }; $('fcampos').oninput = mira; mira(); let va = false;
    d.querySelector('form').onsubmit = async (e) => { e.preventDefault(); if (va) return; va = true; try { if (await hecho(val(), di) === true) d.close(); } finally { va = false; } }; d.showModal(); $('f-' + campos[0].id).focus();
  }
  $('fno').onclick = () => $('dlg2').close();

  function opciones(r, o) {
    const k = C.clave(r), q = claves(mem.quedo).has(k), fuera = claves(mem.fuera).has(k), propia = o.lista && mem.mias.find((x) => x.id === o.lista.id), suelta = o.lista && o.lista.id === 'agregadas', ultima = mem.mias.find((x) => x.id === mem.ultima);
    const pcr = enPC(r), orden = o.cola ? 'cola' : ordenable(o.lista) ? 'lista' : '';
    return [
      ['Poner después', () => encolar([r], true)], ['Agregar a la cola', () => encolar([r])], o.cola && ['Quitar de la cola', () => { const i = motor.cola.indexOf(o.cola); if (i > motor.i) { motor.cola.splice(i, 1); guardarCola(); pintarTodo(); } }], '-',
      [q ? 'Ya no me gusta' : 'Me gusta', () => quedar(r)], pcr && (bajadas.has(pcr.ruta) ? ['Quitar descarga', () => quitarBajada(r)] : porBajar.has(pcr.ruta) ? ['Cancelar descarga', () => cancelarBaja(pcr.ruta)] : ['Descargar', () => descargar([r])]), !pcr && srv && ['Descargar', () => descargar([r])],
      ultima && ultima !== propia && ['Guardar en ' + ultima.nombre, () => guardarEn(ultima, r)],
      ['Guardar en una lista', null, () => [...mem.mias.filter((l) => !l.sp).map((l) => [l.nombre, () => guardarEn(l, r)]), mem.mias.length ? '-' : null, ['Nueva lista', () => nuevaLista(r)]]],
      propia && ['Quitar de esta lista', () => quitarDe(propia.rolas, r, propia.nombre)], o.lista && o.lista.id === 'omitidas' && ['Sí es una rola: incluirla', () => incluir(r)], suelta && ['Quitar de Agregadas', () => quitarDe(mem.agregadas, r, 'Agregadas')], '-',
      fuera ? ['Regresar a mis listas', () => { mem.fuera = mem.fuera.filter((x) => C.clave(x) !== k); guardar(); pintarTodo(); }] : ['Descartar', () => descartar(r)],
      ['Radio de esta rola', () => radio(r)], r.a && ['Ver artista', () => verArtista(r)], o.sel && ['Seleccionar varias', () => { modoSel = true; sel.set(k, r); pintarTodo(); }],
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
  const limpia = (r) => { const x = copia(r); delete x.manual; delete x.nueva; return x; };
  function guardarEn(l, r) { l = mem.mias.find((x) => x.id === l.id); if (!l) return; if (claves(l.rolas).has(C.clave(r))) { nota('Ya estaba en ' + l.nombre); return; } l.rolas.push(limpia(r)); mem.ultima = l.id; guardar(); pintarTodo(); nota('"' + r.t + '" en ' + l.nombre); }
  function quitarDe(rolas, r, nombre) { const i = claveLista(rolas).indexOf(C.clave(r)); if (i < 0) return; const [x] = rolas.splice(i, 1); guardar(); pintarTodo(); nota('Quitada de ' + nombre, () => { rolas.splice(i, 0, x); guardar(); pintarTodo(); }); }
  function nuevaLista(r) { pedir({ titulo: 'Nueva lista', etiqueta: 'Nombre', boton: 'Crear' }, (n) => { const l = { id: 'm' + Date.now().toString(36), nombre: n.slice(0, 80), rolas: r ? [limpia(r)] : [] }; mem.mias.push(l); mem.ultima = l.id; guardar(); if (r) { pintarTodo(); nota('"' + r.t + '" en ' + l.nombre); } else ver('lista', l.id); }); }
  function opcionesLista() {
    const l = lista(abierta), m = mem.mias.find((x) => x.id === l.id), v = visibles(l);
    return [l.grupo === 'YemeroFoni' && ['Actualizar desde SoundCloud', () => traerMiSC(true)], l.sabia && ['Cambiar condiciones', () => editarSabia(l.sabia)], l.sabia && ['Borrar lista', () => { const y = mem.sabias.slice(); mem.sabias = mem.sabias.filter((x) => x.id !== l.id); guardar(); ver('lista', 'red-axes'); pintarTodo(); nota('Borré ' + l.nombre, () => { mem.sabias = y; guardar(); ver('lista', l.id); pintarTodo(); }); }], v.length && ['Reproducir al azar', () => { mem.azar = true; tocarLista(l.id); }], v.length && l.id !== 'bajadas' && (srv || bajadas.size) && v.some((r) => enPC(r)) && ['Descargar', () => descargar(v)], l.id === 'bajadas' && porBajar.size && ['Cancelar lo que falta', () => cancelarBaja()], l.id === 'bajadas' && bajadas.size && ['Borrar todas las descargas', borrarBajadas], v.length && v.length <= 500 && ['Agregar todo a la cola', () => encolar(v)], v.length && ['Seleccionar varias', () => { modoSel = true; pintarTodo(); }],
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
  let solosV = null, solosK = ''; const solos = () => { const t = listas().filter((l) => !['fuera', 'omitidas', 'recientes'].includes(l.id) && l.grupo !== 'Se llenan solas'), k = t.map((l) => l.id + l.rolas.length).join(); if (k !== solosK) { solosK = k; solosV = new Set(); for (const l of t) for (const r of l.rolas) for (const x of C.partirDuro(r.a)) if (!/[&+]/.test(x)) solosV.add(C.norm(x)); } return solosV; };
  const verArtista = (r) => { const n = C.partirSabiendo(r.a, solos()), va = (x) => ver('lista', 'artista:' + x); if (n.length < 2) return va(n[0] || r.a); abrirMenu(n.map((x) => [x, () => va(x)]), innerWidth / 2 - 120, innerHeight / 3, document.activeElement); };
  let aCache = null, aKs = [], topeArt = 200;
  function pintarArtistas(todas) {
    const ks = todas.filter((l) => !['fuera', 'omitidas', 'recientes'].includes(l.id)).flatMap((l) => [l.rolas === mem.quedo ? 0 : l.id, l.rolas.length]).join();
    if (!aCache || aKs !== ks) { aKs = ks; const m = new Map(), ya = new Set(), sl = solos(); for (const l of todas) if (!['fuera', 'omitidas', 'recientes'].includes(l.id)) for (const r of l.rolas) { const c = C.limpio(r.a) + '|' + C.limpio(r.t); if (!r.a || ya.has(c)) continue; ya.add(c); for (const x of C.partirSabiendo(r.a, sl)) { const k = C.norm(x), y = m.get(k); if (!k) continue; if (y) y.n++; else m.set(k, { k, nombre: x, n: 1 }); } } aCache = [...m.values()].sort((a, b) => abc.compare(a.nombre, b.nombre)); }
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
  const elegidas = () => { if (vista !== 'lista') return [...sel.values()]; const v = visibles(lista(abierta), '').filter((r) => sel.has(C.clave(r))), ya = claves(v); return [...v, ...[...sel.values()].filter((r) => !ya.has(C.clave(r)))]; }; // tambien las que esconde el filtro
  const dejar = () => { sel.clear(); modoSel = false; pintarTodo(); };
  function pintarSel() { const hay = sel.size > 0 || modoSel; $('selec').hidden = !hay; document.body.classList.toggle('eligiendo', hay); $('scuantas').textContent = sel.size ? rolasN(sel.size) : 'Toca las que quieras'; for (const b of $('selec').querySelectorAll('[data-s]')) b.disabled = !sel.size; $('squitar').hidden = !(vista === 'lista' && propia(abierta)); }
  const propia = (id) => id === 'quedo' || id === 'favoritas' ? mem.quedo : id === 'agregadas' ? mem.agregadas : (mem.mias.find((x) => x.id === id) || {}).rolas || null;
  const ordenable = (l) => !!l && !!propia(l.id) && !mem.orden[l.id] && !filtro;
  function guardarVarias(id, rs) {
    const l = propia(id), nombre = lista(id).nombre; if (!l) return; const ya = claves(l), nuevas = rs.filter((r) => !ya.has(C.clave(r))).map(limpia); if (id === 'quedo') mem.quedo = [...nuevas, ...mem.quedo]; else { l.push(...nuevas); if (id !== 'agregadas') mem.ultima = id; }
    if (!guardar()) return dejar(); dejar(); nota(!nuevas.length ? 'Ya estaban en ' + nombre : (nuevas.length === 1 ? '"' + nuevas[0].t + '"' : rolasN(nuevas.length)) + ' en ' + nombre, nuevas.length ? () => { const n = new Set(claveLista(nuevas)); const a = propia(id); if (!a) return; for (let i = a.length - 1; i >= 0; i--) if (n.has(C.clave(a[i]))) a.splice(i, 1); mem.quedo = mem.quedo.slice(); guardar(); pintarTodo(); } : null);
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
    if (matchMedia('(hover:none)').matches) return; li.draggable = true;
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
  function recibe(b, l) { if (!propia(l.id) || (mem.mias.find((x) => x.id === l.id) || {}).sp) return; b.ondragover = (e) => { if (!lleva) return; e.preventDefault(); limpiaDrop(); b.classList.add('suelta'); }; b.ondragleave = () => b.classList.remove('suelta'); b.ondrop = (e) => { if (!lleva) return; e.preventDefault(); const rs = lleva.rs; lleva = null; limpiaDrop(); guardarVarias(l.id, rs); }; }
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
    for (const l of todas) { if (l.id === 'biblioteca' || l.id === 'omitidas' || l.id === 'recientes' || l.grupo === 'Se llenan solas') continue; for (const r of l.rolas) { const k = C.clave(r); if (ya.has(k) || (l.id !== 'fuera' && no.has(k))) continue; const n = C.norm(r.a + ' ' + r.t); if (ps.every((p) => n.includes(p))) { ya.set(k, 1); encontradas.push({ r, de: l.id === 'fuera' ? 'Descartada' : l.nombre, p: puntos(n, r.t) }); } } }
    encontradas.sort((a, b) => a.p - b.p);
    const bib = carpetas.biblioteca.archivos.length ? biblioteca() : []; if (bibTextoDe !== bib) { bibTextoDe = bib; bibTexto = bib.map((r) => C.norm(r.a + ' ' + r.t)); }
    for (let i = 0; i < bib.length; i++) if (ps.every((p) => bibTexto[i].includes(p)) && !no.has(C.clave(bib[i]))) enBib.push({ r: bib[i], p: puntos(bibTexto[i], bib[i].t) });
    enBib.sort((a, b) => a.p - b.p);
  }
  const buscadas = (() => { const l = lee('crate-buscadas'); return Array.isArray(l) ? l.filter((x) => typeof x === 'string') : []; })();
  const recuerdaBusca = () => { if (q.length < 2 || tieneLink(q)) return; const i = buscadas.findIndex((x) => C.norm(x) === C.norm(q)); if (i >= 0) buscadas.splice(i, 1); buscadas.unshift(q); buscadas.length = Math.min(buscadas.length, 10); pon('crate-buscadas', buscadas); };
  function pintarExplora() {
    const e = $('bexplora'); e.hidden = !!q; if (q) return; const g = generos().slice(0, 24), sl = solos(), m = new Map(); for (const r of todoLoMio()) for (const x of C.partirSabiendo(r.a, sl)) { const k = C.norm(x), y = m.get(k); if (y) y.n++; else m.set(k, { nombre: x, n: 1, r }); }
    const top = [...m.values()].sort((a, b) => b.n - a.n).slice(0, 12), sec = (t, ...x) => crear('section', { className: 'estante' }, crear('div', { className: 'cabeza' }, crear('h2', { textContent: t })), ...x), ul = (c, l) => { const o = crear('ul', { className: c }, ...l); o.setAttribute('role', 'list'); return o; };
    e.replaceChildren(...[buscadas.length && sec('Lo que buscaste', crear('div', { className: 'fila-botones' }, ...buscadas.map((x) => crear('button', { type: 'button', className: 'linea', textContent: x, onclick: () => { $('texto').value = q = x; pintarBusca(); } })), crear('button', { type: 'button', className: 'vertodo', textContent: 'Borrar', onclick: () => { buscadas.length = 0; pon('crate-buscadas', buscadas); pintarBusca(); } }))),
      g.length && sec('Géneros', crear('div', { className: 'accesos' }, ...g.map((x) => crear('button', { type: 'button', onclick: () => ver('lista', 'genero:' + x.nombre) }, crear('span', {}, crear('b', { textContent: x.nombre }), crear('small', { textContent: rolasN(x.rolas.length) })))))),
      top.length && sec('Los artistas que más tienes', ul('repisa', top.map((x) => tarjeta({ nombre: x.nombre, dato: rolasN(x.n), rolas: [x.r], semilla: x.nombre, abrir: () => ver('lista', 'artista:' + x.nombre) }))))].filter(Boolean));
  }
  function pintarBusca(todas) {
    pintarExplora();
    buscarAqui(todas || listas()); const hay = !!q;
    $('bt').textContent = hay ? 'Resultados' : 'Buscar'; const total = encontradas.length + enBib.length;
    $('bnada').hidden = hay && total > 0; $('bnada').textContent = !hay ? 'Escribe el nombre de una rola o un artista. También puedes pegar links de YouTube o SoundCloud.' : 'No la tienes en tus listas' + (carpetas.biblioteca.archivos.length ? ' ni en tu biblioteca.' : '. Conecta tu biblioteca en Tu PC y carpetas para buscar ahí también.');
    $('gl').hidden = !encontradas.length; $('gb').hidden = !enBib.length; $('gy').hidden = !hay;
    const rl = encontradas.slice(0, 40), rb = enBib.slice(0, topeBib);
    pon2($('rl'), rl.map((x, i) => fila(x.r, () => { recuerdaBusca(); tocarRolas('Búsqueda', rl.map((y) => y.r), i, 'busqueda'); }, { n: i + 1, de: x.de, ahora: true, sel: true })));
    pon2($('rb'), rb.map((x, i) => fila(x.r, () => { recuerdaBusca(); tocarRolas('Búsqueda', rb.map((y) => y.r), i, 'busqueda'); }, { n: i + 1, ahora: true, sel: true }))); $('masbib').hidden = enBib.length <= topeBib;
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
  // La siguiente se busca mientras suena esta: al cambiar ya no hay espera. Solo una, para cuidar las 100 busquedas del dia
  const buscando = new Map(); let tAdelanta = 0;
  function adelantar() { clearTimeout(tAdelanta); tAdelanta = setTimeout(() => { if (motor.estado !== 'suena') return; const r = motor.cola[motor.repite === 'lista' && motor.i === motor.cola.length - 1 ? 0 : motor.i + 1]; if (!r) return; const f = todasFuentes(r)[0]; if (f && f.tipo === 'busca') buscaUna(r); else abreSiguiente(f).catch(() => {}); }, 4000); }
  function buscaUna(r) { const k = C.clave(r); if (hallados.has(k)) return Promise.resolve(hallados.get(k)); if (!buscando.has(k)) buscando.set(k, buscaEnYT(r).finally(() => buscando.delete(k))); return buscando.get(k); }
  async function buscaEnYT(r) {
    const k = C.clave(r); if (Date.now() < sinCupo) return '';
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
    let n = 0, propias = 0, pisadas = 0; const usados = new Set(), antesSp = JSON.stringify(mem.mias);
    for (const x of l) {
      const ya = new Set(), rolas = x.rolas.filter((r) => { const k = C.clave(r); if (ya.has(k)) return false; ya.add(k); return true; }); n += rolas.length; if (indice) propias += rolas.filter((r) => C.buscarArchivo(indice, r)).length;
      const vieja = mem.mias.find((m) => m.sp && m.nombre === x.nombre && !usados.has(m.id)); if (vieja) { if (JSON.stringify(claveLista(vieja.rolas)) !== JSON.stringify(claveLista(rolas))) pisadas++; vieja.rolas = rolas; usados.add(vieja.id); } else { const id = 's' + Date.now().toString(36) + usados.size; usados.add(id); mem.mias.push({ id, nombre: x.nombre, sp: true, rolas }); }
    }
    if (!guardar()) return; ver('lista', [...usados][0]); if (pisadas) { nota((pisadas === 1 ? 'Actualicé 1 playlist que ya tenías' : 'Actualicé ' + pisadas + ' playlists que ya tenías') + ' con lo que dice Spotify', () => { mem.mias = sanasMias(JSON.parse(antesSp)); guardar(); ver('lista', mem.mias.some((x) => x.id === abierta) ? abierta : 'red-axes'); pintarTodo(); }); return; } nota((l.length === 1 ? '1 playlist, ' : l.length + ' playlists, ') + rolasN(n) + (propias ? '. ' + propias.toLocaleString('es-MX') + ' ya están en tus archivos' : '') + (yt.clave ? '' : '. Para que suene el resto, activa la búsqueda en YouTube'), yt.clave ? null : () => $('ytclave').onclick(), 'Activar');
  }
  $('sabia').onclick = () => editarSabia(); $('copia').onchange = () => { const f = $('copia').files[0]; $('copia').value = ''; if (f) traerCopia(f); };
  $('spotify').onclick = () => $('spfile').click(); $('spfile').onchange = () => { importar([...$('spfile').files]); $('spfile').value = ''; };
  $('ytclave').onclick = () => {
    const liga = (t, u) => crear('a', { textContent: t, href: u, target: '_blank', rel: 'noopener' });
    pedir({ titulo: 'Activar la búsqueda en YouTube', etiqueta: 'Tu clave', boton: 'Activar', tipo: 'password', texto: [crear('ol', {},
      crear('li', {}, 'Abre ', liga('YouTube Data API v3', 'https://console.cloud.google.com/apis/library/youtube.googleapis.com'), ' y presiona Habilitar.'),
      crear('li', {}, 'Entra a ', liga('Credenciales', 'https://console.cloud.google.com/apis/credentials'), ' y crea una clave de API.'),
      crear('li', {}, 'En sus restricciones elige Sitios web y pon ' + location.origin + '/*'),
      crear('li', {}, 'Cópiala y pégala aquí. ' + (srv ? 'Pasa sola a tus demás aparatos conectados a tu PC.' : 'Se queda en este navegador; con tu PC conectada pasa sola a los demás.')))] }, (v) => { yt.clave = v; sinCupo = 0; pon('crate-google', v); pon('crate-google-en', Date.now()); pideSincro(); yt.estado = ''; yt.q = ''; if (q) buscarYT(); else pintarTodo(); });
  };
  let antes = null, tBusca;
  $('texto').oninput = () => { clearTimeout(tBusca); tBusca = setTimeout(() => { q = $('texto').value.trim(); topeBib = 50; if (/https?:\/\//.test(q)) return; if (vista !== 'buscar') { if (!q) return; antes = [vista, abierta]; ver('buscar'); } else pintarBusca(); }, 110); };
  $('texto').onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); $('texto').value = q = ''; if (vista === 'buscar' && antes && !chico.matches) ver(antes[0], antes[1]); else if (vista === 'buscar') pintarBusca(); $('texto').blur(); } };
  $('busca').onsubmit = (e) => { e.preventDefault(); clearTimeout(tBusca); const v = $('texto').value.trim(); if (!v) return; if (tieneLink(v)) { agregar(v); return; } q = v; if (vista !== 'buscar') { antes = [vista, abierta]; ver('buscar'); } else pintarBusca(); recuerdaBusca(); buscarYT(); if (chico.matches) $('texto').blur(); };
  const tieneLink = (s) => /(https?:\/\/|\b(youtube\.com|youtu\.be|soundcloud\.com|spotify\.com)\/)/i.test(s);
  $('texto').onpaste = (e) => { const s = e.clipboardData ? e.clipboardData.getData('text') : ''; if (tieneLink(s) || /\S\s*\n\s*\S/.test(s)) { e.preventDefault(); agregar(s); } };
  function agregar(s) {
    const col = s.trim().match(COLECCION); if (col && !NOPERFIL.test(col[1])) { traerColeccion(col); return; }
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
  const pintarRadio = () => { const s = mem.radio !== false; $('radio').setAttribute('aria-pressed', String(s)); $('radio').textContent = s ? 'Radio encendida' : 'Radio apagada'; }; $('radio').onclick = () => { mem.radio = mem.radio === false; guardar(); pintarRadio(); nota(mem.radio ? 'Al terminar la cola sigo con parecidas de tu música' : 'Al terminar la cola se para'); }; pintarRadio();
  document.querySelectorAll('.ritmo').forEach((b) => { b.onclick = cambiaRitmo; }); pintarRitmo();
  $('nueva').onclick = () => nuevaLista(); $('abrircarpetas').onclick = () => ver('carpetas');
  let antesSon = null; const cerrarSon = () => { const a = antesSon || ['inicio']; antesSon = null; ver(...a); };
  $('aluna').onclick = () => { if (vista === 'sonando') return cerrarSon(); antesSon = vista === 'lista' ? ['lista', abierta] : [vista]; ver('sonando'); }; $('bajar').onclick = cerrarSon; document.querySelector('.pista p').onclick = () => { if (chico.matches && vista !== 'sonando') $('aluna').onclick(); };
  $('opson').onclick = () => { const r = motor.rola, c = $('opson').getBoundingClientRect(); if (r) abrirMenu([...opciones(r, {}), '-', ['Temporizador para dormir', () => document.querySelector('#v-sonando .dormir').onclick()]], c.right, c.bottom, $('opson')); };

  // ---------- Gestos en el celular ----------
  // Rola: a la derecha va a la cola, a la izquierda a Me gusta, y mantener presionado abre sus opciones.
  // Reproductor: a los lados cambia de rola, hacia arriba abre la pantalla y hacia abajo la cierra.
  { let g = null, callaHasta = 0; const quieto = (ms = 500) => { callaHasta = Date.now() + ms; };
    addEventListener('click', (e) => { if (Date.now() < callaHasta && e.isTrusted) { e.preventDefault(); e.stopPropagation(); callaHasta = 0; } }, true);
    const suelta = () => { if (!g) return; clearTimeout(g.t); if (g.li) { const li = g.li; li.classList.remove('desliza'); li.style.transform = ''; delete li.dataset.va; } g = null; };
    addEventListener('touchstart', (e) => {
      suelta(); if (e.touches.length > 1 || !$('menu').hidden || document.querySelector('dialog[open]')) return; const p = e.touches[0], li = e.target.closest('.rolas > li'), zona = e.target.closest('.pista') ? 'mini' : e.target.closest('#v-sonando .luna, #v-sonando h1, #v-sonando > p') ? 'son' : '';
      // El borde izquierdo es el gesto de regresar del iPhone
      if (p.clientX < 22 || (!zona && !(li && li._r)) || modoSel) return; g = { x: p.clientX, y: p.clientY, dx: 0, dy: 0, li: zona ? null : li, zona, eje: '' };
      const r = zona ? motor.rola : li._r, o = zona ? {} : li._o; if (r) g.t = setTimeout(() => { const de = zona ? $('aluna') : li.querySelector('.mas'); suelta(); quieto(); abrirMenu(opciones(r, o), innerWidth / 2, innerHeight / 2, de); addEventListener('touchend', () => quieto(), { once: true }); }, 480);
    }, { passive: true });
    addEventListener('touchmove', (e) => {
      if (!g) return; const p = e.touches[0]; g.dx = p.clientX - g.x; g.dy = p.clientY - g.y; if (!g.eje) { if (Math.hypot(g.dx, g.dy) < 10) return; clearTimeout(g.t); g.eje = Math.abs(g.dx) > Math.abs(g.dy) * 1.3 ? 'x' : 'y'; if (g.li && g.eje === 'y') { suelta(); return; } if (g.li) g.li.classList.add('desliza'); }
      if (e.cancelable) e.preventDefault(); if (!g.li) return; const cola = !!g.li._o.cola, dx = Math.max(-110, Math.min(cola ? 0 : 110, g.dx)); g.li.style.transform = 'translateX(' + dx + 'px)'; g.li.dataset.va = dx > 0 ? 'cola' : cola ? 'quitar' : 'gusta'; g.li.dataset.listo = String(Math.abs(dx) > 64);
    }, { passive: false });
    addEventListener('touchend', () => {
      if (!g) return; const { dx, dy, eje, li, zona } = g; if (eje) quieto(120); suelta(); if (!eje) return;
      if (li) { const r = li._r, o = li._o; if (Math.abs(dx) <= 64) return; if (o.cola) { if (dx < 0) { const i = motor.cola.indexOf(o.cola); if (i > motor.i) { motor.cola.splice(i, 1); guardarCola(); pintarTodo(); nota('Quité "' + r.t + '" de la cola', () => { motor.cola.splice(Math.max(i, motor.i + 1), 0, o.cola); guardarCola(); pintarTodo(); }); } } } else if (dx > 0) encolar([r]); else quedar(r); return; }
      if (eje === 'x') { if (Math.abs(dx) > 45 && motor.rola) $(dx < 0 ? 'sig' : 'ant').click(); } else if (zona === 'mini' ? dy < -30 && vista !== 'sonando' : dy > 70) $('aluna').onclick();
    });
    addEventListener('touchcancel', suelta);
    if (matchMedia('(hover:none)').matches && !lee('crate-gestos')) { const m = setInterval(() => { if (vista !== 'lista' || !$('nota').hidden || !document.querySelector('#tabla .toca')) return; clearInterval(m); pon('crate-gestos', 1); nota('Desliza una rola a la derecha para la cola o a la izquierda para Me gusta. Mantenla presionada para ver más', () => {}, 'Entendido'); }, 1500); } }
  document.querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => {
    // Tocar la pestaña en la que ya estas sube al principio, como en las apps que ya usas
    if (b.getAttribute('aria-current') && !(b.dataset.ir === 'listas' && vista !== 'listas')) { const suave = matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth'; if (chico.matches) scrollTo({ top: 0, behavior: suave }); else $('centro').scrollTo({ top: 0, behavior: suave }); if (vista === 'buscar') { $('texto').focus(); $('texto').select(); } return; }
    ver(b.dataset.ir); if (b.dataset.ir === 'buscar') $('texto').focus(); }; });
  $('vercola').onclick = () => { mem.sincola = !mem.sincola; guardar(); ponCola(); }; const ponCola = () => { document.body.classList.toggle('sincola', !!mem.sincola); $('vercola').setAttribute('aria-pressed', String(!mem.sincola)); }; ponCola();
  $('barra').oninput = () => { arrastra = true; }; $('barra').onchange = () => { const { d } = motor.tiempo(); if (d) motor.buscar($('barra').value / 1000 * d); arrastra = false; }; for (const x of ['pointerup', 'pointercancel', 'blur', 'keyup']) $('barra').addEventListener(x, () => setTimeout(() => { arrastra = false; }));
  $('vol').value = vol; $('vol').oninput = () => { vol = mem.vol = Number($('vol').value); motor.volumen(vol); guardar(); };
  // Después de un clic, espacio siempre es play o pausa; con Tab, espacio usa el botón elegido
  let raton = true; addEventListener('pointerdown', () => { raton = true; });
  addEventListener('storage', (e) => { if (e.key !== LLAVE || !e.newValue) return; try { const x = JSON.parse(e.newValue); for (const l of ['quedo', 'fuera', 'agregadas']) if (Array.isArray(x[l])) mem[l] = x[l].filter(buena); if (Array.isArray(x.incluir)) mem.incluir = x.incluir; mem.sabias = sanasSabias(x.sabias); if (x.orden && typeof x.orden === 'object') mem.orden = x.orden; sabiasEn = 0; mem.mias = sanasMias(x.mias).map((l) => { const v = mem.mias.find((y) => y.id === l.id); if (!v) return l; const ro = v.rolas; if (JSON.stringify(ro) !== JSON.stringify(l.rolas)) ro.splice(0, ro.length, ...l.rolas); return Object.assign(v, l, { rolas: ro }); }); pintarTodo(); } catch (z) {} });
  addEventListener('keydown', (e) => {
    if (e.key === 'Tab') raton = false; if (document.querySelector('dialog[open]') || !$('menu').hidden) return;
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
  const cierres = (() => { const l = lee('crate-cierres'); return Array.isArray(l) ? l : []; })(), desdeH = Date.now();
  { const u = lee('crate-latido'); if (u && u.t && !u.bien) { cierres.unshift(u); cierres.length = Math.min(cierres.length, 8); pon('crate-cierres', cierres); } }
  let adios = false; addEventListener('pageshow', () => { adios = false; });
  const latir = (bien) => { if (adios && !bien) return; if (bien === 'adios') adios = true; const r = motor.rola; pon('crate-latido', { t: Date.now(), min: Math.round((Date.now() - desdeH) / 6e4), vista, estado: motor.estado, de: motor.fuente ? motor.fuente.tipo : '', tipo: r && r.archivo ? r.archivo.split('.').pop().toLowerCase() : '', fondo: document.hidden, leyendo: leyendoPC, cola: motor.cola.length, bib: carpetas.biblioteca.archivos.length, ...(bien ? { bien: 1 } : {}) }); };
  setInterval(() => latir(document.hidden && motor.estado !== 'suena'), 5000); addEventListener('pagehide', () => latir('adios')); document.addEventListener('visibilitychange', () => latir(document.hidden && motor.estado !== 'suena'));
  const usaYT = (r) => { const f = todasFuentes(r)[0]; return !!f && (f.tipo === 'youtube' || f.tipo === 'busca'); };
  setTimeout(() => { if (navigator.onLine === false) return; const l = [...motor.cola.slice(Math.max(0, motor.i), motor.i + 6), ...(vista === 'lista' ? visibles(lista(abierta)).slice(0, 12) : [])]; if (l.some(usaYT)) youtube.preparar(); }, 900);
  addEventListener('pointerdown', (e) => { const li = e.target.closest && e.target.closest('.rolas > li'); if (navigator.onLine !== false && li && li._r && usaYT(li._r)) youtube.preparar(); }, { passive: true });
  setTimeout(alDiaSC, 6000); setTimeout(() => { revisarBajadas(); bajarSigue(); }, 3000);
  addEventListener('online', () => { if (porBajar.size) bajarSigue(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden && porBajar.size) bajarSigue(); });
  if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__crate = { arranques, lista: () => listaYa, cierres, bajadas, porBajar, descargar, traerMiSC, contar: (k) => conteo.mas(k), motor, carpetas, ver, sincro, mem: () => mem, conteo, dormirEn: (ms) => { dormir = { fin: Date.now() + ms }; } };
})();
