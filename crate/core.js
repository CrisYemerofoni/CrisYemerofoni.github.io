// CRATE · logica pura (sin pantalla), para poder probarla aparte
(function (root) {
  'use strict';
  const QUITAR = /\b(original mix|extended mix|extended version|original|extended|master|mastered|premiere|free download|promo|wav|mp3|aiff?|flac|m4a)\b/g;
  const VERSION = /\b(remix|rmx|edit|edita|dub|bootleg|rework|instrumental|acapella|live|remaster|treatment|mix|vip|refix|flip|slowed|reverb|sped|demo|karaoke|cover|mashup|reprise|version|alternate|nightcore)\b/g;
  const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/æ/g, 'ae')
    .replace(/['’`]/g, '').normalize('NFC').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  const limpio = (s) => norm(s).replace(QUITAR, ' ').replace(/\s+/g, ' ').trim();
  const palabras = (s) => limpio(s).split(' ').filter(Boolean);
  const FLOJAS = new Set(['the', 'a', 'and', 'y', 'feat', 'ft', 'vs', 'dj', 'mr', 'of', 'to', 'in']);
  const utiles = (s) => palabras(s).filter((w) => !FLOJAS.has(w));
  const versiones = (s) => new Set(limpio(s).match(VERSION) || []);

  // Indice de archivos: palabra -> posiciones
  function indexar(archivos) {
    const m = new Map();
    archivos.forEach((f, i) => {
      f.n = ' ' + limpio(f.nombre.replace(/\.[a-z0-9]+$/i, '')) + ' ';
      new Set(f.n.trim().split(' ')).forEach((w) => { if (w) { const l = m.get(w); if (l) l.push(i); else m.set(w, [i]); } });
    });
    return { archivos, m };
  }
  // El titulo tiene que ser el mismo, no solo contenerlo ("Famous" no es "Almost Famous")
  const FEAT = /[([]?\s*\b(feat|ft)\.?\s[^)\]]*[)\]]?/gi;
  const sinParen = (s) => String(s).replace(/[([][^)\]]*[)\]]/g, ' ');
  const junta = (s) => palabras(s).join(' ');
  const artistas = (a) => String(a || '').split(/\s*(?:,|&|\+|\/|;|\b(?:feat|ft|vs|x|and|y)\b\.?)\s*/i).map(utiles).filter((l) => l.length);
  function buscarArchivo(idx, r) {
    if (!idx) return null;
    const t = String(r.t).replace(FEAT, ' '), titulo = palabras(t), quienes = artistas(r.a);
    if (!titulo.length || !quienes.length) return null;
    let corta = null;
    for (const w of new Set(titulo)) { const l = idx.m.get(w); if (!l) return null; if (!corta || l.length < corta.length) corta = l; }
    const iguales = new Set([junta(sinParen(t)), titulo.join(' ')].filter(Boolean)), vr = versiones(r.t);
    let mejor = null, puntos = -1;
    for (const i of corta) {
      const f = idx.archivos[i], tiene = (w) => f.n.includes(' ' + w + ' ');
      if (!titulo.every(tiene)) continue;
      const van = quienes.filter((q) => q.every(tiene)).length; if (!van) continue;
      const crudo = f.nombre.replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ').replace(FEAT, ' ');
      if ([...versiones(crudo)].some((v) => !vr.has(v) && !norm(r.t).includes(v) && !norm(r.a).includes(v))) continue;
      // Un (parentesis) con algo que no pediste suele ser otra version; [corchetes] suelen ser el sello
      const dichas = new Set([...palabras(r.t), ...palabras(r.a)]);
      if ((crudo.match(/\([^)]*\)/g) || []).some((x) => palabras(x).some((w) => !dichas.has(w) && !/^\d+$/.test(w) && !FLOJAS.has(w)))) continue;
      const partes = crudo.split(/\s+[-–—]\s+/);
      if (partes.length > 1) { if (!partes.some((p) => iguales.has(junta(sinParen(p))) || iguales.has(junta(p)))) continue; }
      else { const mias = new Set([...titulo, ...palabras(r.a)]); if (palabras(sinParen(crudo)).some((w) => !mias.has(w) && !/^\d+$/.test(w) && !FLOJAS.has(w))) continue; }
      const p = van / quienes.length * 10 - f.n.length / 200;
      if (p > puntos) { puntos = p; mejor = f; }
    }
    return mejor;
  }

  // Un video sirve si trae el mismo titulo y artista, y no es otra version
  const OTRA = /\b(cover|karaoke|nightcore|slowed|sped up|8d|reaction|tutorial|lyrics? video by|full album|dj set|live at|en vivo|loop|1 hour|teaser|preview|snippet)\b/;
  function sirveVideo(r, titulo, canal) {
    const v = ' ' + limpio(titulo) + ' ', todo = v + limpio(canal) + ' ', t = palabras(String(r.t).replace(FEAT, ' ').replace(/\s+-\s+(\d{4} )?(remaster(ed)?|original mix|radio edit|edit|mono|stereo).*$/i, ' ')), pide = limpio(r.t + ' ' + r.a);
    if (!t.length || !t.every((w) => v.includes(' ' + w + ' '))) return false;
    const junto = todo.replace(/ /g, ''), q = artistas(r.a); if (q.length && !q.some((a) => a.every((w) => todo.includes(' ' + w + ' ')) || junto.includes(a.join('')))) return false;
    if (OTRA.test(v) && !OTRA.test(pide)) return false;
    return ![...versiones(titulo)].some((x) => x !== 'mix' && x !== 'remaster' && x !== 'version' && !pide.includes(x));
  }
  // Tus playlists, del archivo de datos que entrega Spotify (o un csv con titulo y artista)
  function leerSpotify(nombre, txt) {
    const sal = [], mete = (n, rolas) => { rolas = rolas.filter((r) => r.t && r.a); if (rolas.length) sal.push({ nombre: String(n || 'Playlist').slice(0, 80), rolas }); };
    if (/\.csv$/i.test(nombre)) {
      const f = [[]]; let c = '', d = false; for (let i = 0; i < txt.length; i++) { const x = txt[i]; if (d) { if (x === '"') { if (txt[i + 1] === '"') { c += x; i++; } else d = false; } else c += x; } else if (x === '"') d = true; else if (x === ',' || x === '\n') { f[f.length - 1].push(c.replace(/\r$/, '')); c = ''; if (x === '\n') f.push([]); } else c += x; } f[f.length - 1].push(c.replace(/\r$/, ''));
      const h = f[0].map((x) => norm(x)), t = h.findIndex((x) => /^(track name|title|titulo|name|song)$/.test(x)), a = h.findIndex((x) => /^(artist name s|artist names?|artists?|artista)$/.test(x)); if (t >= 0 && a >= 0) mete(nombre.replace(/^.*\//, '').replace(/\.csv$/i, '').replace(/_/g, ' '), f.slice(1).map((x) => ({ a: (x[a] || '').replace(/;/g, ', '), t: x[t] || '', d: 0 }))); return sal;
    }
    let j; try { j = JSON.parse(txt); } catch (e) { return sal; }
    if (Array.isArray(j.playlists)) for (const p of j.playlists) mete(p && p.name, ((p && p.items) || []).map((x) => x && x.track).filter(Boolean).map((x) => ({ a: String(x.artistName || ''), t: String(x.trackName || ''), d: 0 })));
    else if (Array.isArray(j.tracks) && j.tracks.some((x) => x && x.track && x.artist)) mete('Me gusta de Spotify', j.tracks.map((x) => ({ a: String((x && x.artist) || ''), t: String((x && x.track) || ''), d: 0 })));
    return sal;
  }

  function idYoutube(u) {
    const h = u.hostname.replace(/^(www|m|music)\./, '');
    let v = '';
    if (h === 'youtu.be') v = u.pathname.slice(1, 12);
    else if (h === 'youtube.com' || h === 'youtube-nocookie.com') v = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/) || [])[1] || '';
    return /^[\w-]{11}$/.test(v) ? v : '';
  }
  // Convierte lo pegado en rolas + avisos
  const legible = (s) => { try { s = decodeURIComponent(s); } catch (e) {} return s.replace(/-/g, ' '); };
  function leerPegado(texto) {
    const rolas = [], avisos = [];
    texto = String(texto || '').replace(/(^|\s)((?:(?:www|m|music|on|open)\.)?(?:youtube\.com|youtu\.be|soundcloud\.com|spotify\.com)\/)/gi, '$1https://$2');
    const lineas = texto.split(/\r?\n/);
    for (const linea of lineas) {
      const urls = linea.match(/https?:\/\/[^\s<>"]+/g) || [];
      const resto = linea.replace(/https?:\/\/[^\s<>"]+/g, ' ').replace(/^\s*(?:\d{1,3}[.)\-:]\s+|[-•*]\s+)/, '').replace(/\s+/g, ' ').trim().replace(/[\s·|:,-]+$/, '');
      const partes = resto.split(/\s+[-–—]\s+/);
      const nombre = partes.length > 1 ? { a: partes[0], t: partes.slice(1).join(' - ') } : null;
      if (!urls.length) {
        if (!resto) continue;
        if (nombre) rolas.push({ ...nombre, d: 0 }); else avisos.push('Escribe "' + resto.slice(0, 40) + '" como Artista - Rola');
        continue;
      }
      for (const s of urls) {
        let u; try { u = new URL(s); } catch (e) { avisos.push('No pude leer un link'); continue; }
        const h = u.hostname.replace(/^www\./, '');
        const varios = u.searchParams.get('video_ids');
        if (varios && /youtube\.com$/.test(h)) { varios.split(',').filter((x) => /^[\w-]{11}$/.test(x)).forEach((yt) => rolas.push({ a: '', t: 'Rola de YouTube', d: 0, yt, sinNombre: true })); continue; }
        const yt = idYoutube(u);
        const n = urls.length === 1 && nombre ? nombre : null;
        if (yt) rolas.push({ a: n ? n.a : '', t: n ? n.t : 'Rola de YouTube', d: 0, yt, sinNombre: !n });
        else if (/(^|\.)soundcloud\.com$/.test(h) && u.pathname.length > 1) rolas.push({ a: n ? n.a : '', t: n ? n.t : legible(u.pathname.split('/').filter(Boolean).pop() || ''), d: 0, sc: u.origin + u.pathname + (u.searchParams.get('secret_token') ? '?secret_token=' + u.searchParams.get('secret_token') : ''), sinNombre: !n });
        else if (/youtube\.com$/.test(h) && u.searchParams.get('list')) avisos.push('Ese link es una playlist completa de YouTube. Pega los links de sus rolas');
        else if (/spotify\.com$/.test(h)) { if (n) rolas.push({ ...n, d: 0 }); else avisos.push('Spotify no puede sonar aquí. Pega el nombre como Artista - Rola'); }
        else if (n) rolas.push({ ...n, d: 0 });
        else avisos.push('Todavía no puedo sonar links de ' + h);
      }
    }
    return { rolas, avisos: [...new Set(avisos)] };
  }

  // Nombres sueltos de "A & B feat. C"
  // "A & B" puede ser un duo: solo se separa si alguno de los dos aparece por su cuenta
  const ENTERO = /^(earth, wind (&|and) fire|tyler, the creator|crosby, stills.*|emerson, lake.*|blood, sweat.*|peter, paul.*)$/i;
  const partirDuro = (a) => ENTERO.test(String(a || '').trim()) ? [String(a).trim()] : String(a || '').split(/\s*(?:,|;|\s\/\s|\b(?:feat|ft|vs)\b\.?)\s*/i).map((x) => x.trim()).filter(Boolean);
  const partirSabiendo = (a, solos) => partirDuro(a).flatMap((x) => { const q = ENTERO.test(x) ? [] : x.split(/\s*[&+]\s*/).filter(Boolean); return q.length > 1 && q.some((y) => solos.has(norm(y))) ? q : [x]; });
  const partirArtistas = (a) => String(a || '').split(/\s*(?:,|;|\/|&|\+|\b(?:feat|ft|vs)\b\.?)\s*/i).map((x) => x.trim()).filter(Boolean);
  const clave = (r) => r.yt ? 'yt:' + r.yt : r.sc ? 'sc:' + r.sc : r.archivo ? 'f:' + r.archivo : 'n:' + limpio(r.a) + '|' + limpio(r.t);
  // Orden de fuentes: tu archivo, YouTube, SoundCloud
  function fuentes(r, idx) {
    const s = [], f = r.archivo ? { ruta: r.archivo, carpeta: r.carpeta } : buscarArchivo(idx, r);
    if (f) s.push({ tipo: 'archivo', ref: f });
    if (r.yt) s.push({ tipo: 'youtube', ref: r.yt });
    if (r.sc) s.push({ tipo: 'soundcloud', ref: r.sc });
    return s;
  }
  const NOMBRE = { archivo: 'Tu archivo', youtube: 'YouTube', soundcloud: 'SoundCloud', busca: 'YouTube' };
  function tiempo(s) { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0'); return h ? h + ':' + String(m).padStart(2, '0') + ':' + x : m + ':' + x; }
  // Parte iluminada de la luna, de creciente (0) a llena (1)
  function luz(p) {
    p = Math.min(1, Math.max(0, p || 0));
    const x = -120 + p * (349 + 120), rx = Math.abs(x).toFixed(1);
    if (p >= 0.995) return 'M400 51 A349 349 0 0 1 520 727.7 L440 690 L300 600 L300 200 Z';
    // x<0: la sombra tapa; x>0: la luz pasa del centro
    return 'M400 51 Q290 400 440 690 L' + (400 + x * 0.556).toFixed(1) + ' 690 A' + rx + ' 349 0 0 ' + (x >= 0 ? 0 : 1) + ' 400 51 Z';
  }

  // Motor: recorre la cola, prueba fuentes y salta lo que no suena
  class Motor {
    constructor({ salidas, fuentesDe, aviso, espera = 60000, enLinea = () => true, permiso = () => false }) {
      Object.assign(this, { salidas, fuentesDe, aviso: aviso || (() => {}), espera, enLinea, permiso }); this.lote = 0;
      this.cola = []; this.i = -1; this.turno = 0; this.estado = 'quieto'; this.malas = new Map(); this.seguidas = 0; this.fuente = null;
    }
    get rola() { return this.cola[this.i] || null; }
    cargar(cola, i = 0) { this.cola = cola.slice(); this.racha = null; this.lote++; this.seguidas = 0; return this.ir(i); }
    // auto: avance solo, sin clic. No se detiene en lo que pide permiso si hay algo mas que suene
    ir(i, auto) {
      this.parar();
      if (i < 0 || i >= this.cola.length) { this.estado = 'fin'; this.aviso('fin'); return; }
      this.i = i; this.auto = !!auto; this.lista = this.fuentesDe(this.rola); this.n = -1; this.estado = 'cargando'; this.aviso('rola'); return this.probar();
    }
    parar() { clearTimeout(this.reloj); this.turno++; if (this.fuente) { try { this.salidas[this.fuente.tipo].parar(); } catch (e) {} } this.fuente = null; }
    async probar() {
      clearTimeout(this.reloj); const previa = this.fuente; this.n++; const f = this.lista[this.n], t = ++this.turno;
      if (previa) { try { this.salidas[previa.tipo].parar(); } catch (e) {} }
      this.fuente = null;
      if (!f) { if (this.permiso(this.rola)) { const j = this.auto ? this.cola.findIndex((r, x) => x > this.i && this.fuentesDe(r).length) : -1; if (j > 0) { this.aviso('cerradas'); return this.ir(j, true); } this.estado = 'permiso'; this.aviso('permiso'); return; } return this.saltar(); }
      if (f.tipo !== 'archivo' && !this.enLinea()) return this.sinRed();
      this.fuente = f; this.estado = 'cargando'; this.anuncio = false; this.previo = null; this.aviso('fuente');
      const vivo = () => t === this.turno;
      this.vigila = () => { clearTimeout(this.reloj); this.reloj = setTimeout(() => { if (vivo()) this.otra(); }, this.espera); };
      this.vigila();
      try {
        await this.salidas[f.tipo].sonar(f.ref, {
          suena: () => { if (!vivo()) return; clearTimeout(this.reloj); this.anuncio = false; this.seguidas = 0; this.racha = null; this.malas.delete(clave(this.rola)); this.estado = 'suena'; this.aviso('estado'); },
          pausa: () => { if (!vivo()) return; clearTimeout(this.reloj); this.estado = 'pausa'; this.aviso('estado'); },
          vive: () => { if (vivo() && this.estado !== 'pausa') this.vigila(); },
          fin: () => { if (vivo()) this.acaba(); },
          falla: () => { if (vivo()) this.otra(); },
          datos: (d) => { if (vivo()) { Object.assign(this.rola, d); this.aviso('datos'); } }
        }, vivo);
      } catch (e) { if (vivo()) return this.otra(); }
    }
    // Sin internet se queda en la misma rola y la misma fuente
    sinRed() { this.parar(); this.n--; this.estado = 'sininternet'; this.aviso('sininternet'); }
    otra() { return this.fuente && this.fuente.tipo !== 'archivo' && !this.enLinea() ? this.sinRed() : this.probar(); }
    // Marca esta rola y las siguientes que no tengan fuente, sin repintar una por una
    saltar() {
      const primera = this.rola; let j = this.i, n = 0;
      // Si varias con fuente fallan seguidas, el problema es el servicio: regresa a la primera y avisa
      if (this.lista.length && this.lista[0].tipo !== 'busca') {
        this.racha = this.racha || { i: this.i, n: 0 };
        if (++this.racha.n >= 4) { this.caidoDe = this.lista[0].tipo; for (let x = this.racha.i; x <= this.i; x++) this.malas.delete(clave(this.cola[x])); this.i = this.racha.i; this.racha = null; this.seguidas = 0; this.estado = 'caido'; this.aviso('caido'); return; }
      }
      do { this.malas.set(clave(this.cola[j]), true); this.seguidas++; n++; j++; }
      while (j < this.cola.length && this.seguidas < this.cola.length && !this.fuentesDe(this.cola[j]).length && !this.permiso(this.cola[j]));
      this.saltadas = { primera, n };
      if (this.seguidas >= this.cola.length) { this.estado = 'atorado'; this.aviso('atorado'); return; }
      this.aviso('salto'); return this.ir(j, true);
    }
    // Si la rola deja de avanzar mucho tiempo, busca otra fuente o espera internet
    latido(ahora = Date.now()) {
      if (this.estado === 'cargando' && this.fuente) { // YouTube pone el anuncio antes de avisar que suena
        const s = this.tiempo().s, a = this.previo; this.previo = { s, t: this.turno };
        if (a && a.t === this.turno && s > a.s && this.vigila) { this.vigila(); if (!this.anuncio) { this.anuncio = true; this.aviso('estado'); } }
        this.pulso = null; return;
      }
      if (this.estado !== 'suena') { this.pulso = null; return; }
      const s = this.tiempo().s;
      if (!this.pulso || this.pulso.s !== s || this.pulso.t !== this.turno) { this.pulso = { s, t: this.turno, en: ahora }; return; }
      if (ahora - this.pulso.en < this.espera * 1.5) return;
      this.pulso = null; this.otra();
    }
    reintentar() { if (this.estado === 'sininternet') return this.probar(); }
    // Termino sola: repetir, dormir o seguir
    acaba() {
      if (this.duerme) { this.duerme = false; const j = this.repite === 'una' ? this.i : this.i + 1; this.parar(); this.estado = j < this.cola.length ? 'quieto' : 'fin'; this.i = Math.min(j, this.cola.length - 1); this.aviso('dormida'); return; }
      if (this.repite === 'una') return this.ir(this.i, true);
      return this.ir(this.repite === 'lista' && this.i + 1 >= this.cola.length ? 0 : this.i + 1, true);
    }
    siguiente() { this.racha = null; return this.ir(this.repite && this.i + 1 >= this.cola.length ? 0 : this.i + 1); }
    anterior() { if (this.tiempo().s > 5) { this.buscar(0); return; } return this.ir(Math.max(0, this.i - 1)); }
    alternar() {
      if (!this.fuente) { if (this.estado === 'sininternet') return this.probar(); this.seguidas = 0; this.racha = null; if (this.cola.length) return this.ir(this.estado === 'fin' || this.estado === 'atorado' || this.i < 0 ? 0 : this.i); return; }
      if (this.estado === 'cargando') { this.parar(); this.estado = 'pausa'; this.aviso('estado'); return; }
      const s = this.salidas[this.fuente.tipo]; if (this.estado === 'suena') s.pausar(); else s.seguir();
    }
    tiempo() { return this.fuente ? this.salidas[this.fuente.tipo].tiempo() : { s: 0, d: 0 }; }
    buscar(s) { if (this.fuente) this.salidas[this.fuente.tipo].buscar(s); }
    volumen(v) { Object.values(this.salidas).forEach((s) => s.volumen && s.volumen(v)); }
  }
  // Chrome no abre AIFF: se vuelve WAV en memoria
  function aiffAWav(buf) {
    const v = new DataView(buf), id = (p) => String.fromCharCode(v.getUint8(p), v.getUint8(p + 1), v.getUint8(p + 2), v.getUint8(p + 3));
    if (id(0) !== 'FORM' || !/^AIF[FC]$/.test(id(8))) throw new Error('No es AIFF');
    let p = 12, c = null, ini = 0, largo = 0;
    while (p + 8 <= v.byteLength) {
      const k = id(p), n = v.getUint32(p + 4);
      if (k === 'COMM') { const e = v.getUint16(p + 16) & 0x7fff, m = v.getUint32(p + 18); c = { ch: v.getUint16(p + 8), bits: v.getUint16(p + 14), hz: Math.round(m * Math.pow(2, e - 16383 - 31)), tipo: id(8) === 'AIFC' ? id(p + 26) : 'NONE' }; }
      if (k === 'SSND') { const o = v.getUint32(p + 8); ini = p + 16 + o; largo = Math.min(n - 8 - o, v.byteLength - ini); }
      p += 8 + n + (n & 1);
    }
    if (!c || !largo || !['NONE', 'sowt'].includes(c.tipo) || ![16, 24, 32].includes(c.bits)) throw new Error('AIFF no compatible');
    const b = c.bits / 8, total = largo - largo % (b * c.ch), out = new Uint8Array(44 + total), w = new DataView(out.buffer), src = new Uint8Array(buf, ini, total);
    const tx = (q, s) => { for (let i = 0; i < 4; i++) out[q + i] = s.charCodeAt(i); };
    tx(0, 'RIFF'); w.setUint32(4, 36 + total, true); tx(8, 'WAVE'); tx(12, 'fmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, c.ch, true); w.setUint32(24, c.hz, true); w.setUint32(28, c.hz * b * c.ch, true); w.setUint16(32, b * c.ch, true); w.setUint16(34, c.bits, true); tx(36, 'data'); w.setUint32(40, total, true);
    if (c.tipo === 'sowt') out.set(src, 44); else for (let i = 0; i < total; i += b) for (let j = 0; j < b; j++) out[44 + i + j] = src[i + b - 1 - j];
    return out.buffer;
  }
  const API = { norm, limpio, indexar, buscarArchivo, leerPegado, sirveVideo, leerSpotify, partirArtistas, partirDuro, partirSabiendo, clave, fuentes, NOMBRE, tiempo, luz, Motor, aiffAWav };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Crate = API;
})(typeof window !== 'undefined' ? window : globalThis);
