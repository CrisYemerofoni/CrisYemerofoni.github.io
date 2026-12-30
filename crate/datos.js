// CRATE · lee artista, titulo y duracion dentro de cada archivo, y decide que entra a la biblioteca
(function (root) {
  'use strict';
  const sinNulos = (s) => s.replace(/\u0000+$/g, '').split('\u0000')[0].trim();
  const texto = (b, enc) => { if (!b.length) return ''; let c = 'windows-1252'; if (enc === 1) { c = b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-16le'; if ((b[0] === 0xfe && b[1] === 0xff) || (b[0] === 0xff && b[1] === 0xfe)) b = b.subarray(2); } else if (enc === 2) c = 'utf-16be'; else if (enc === 3) c = 'utf-8'; return sinNulos(new TextDecoder(c).decode(b)); };
  // Texto sin codificacion declarada: utf-8 si es valido, si no latin1
  const libre = (b) => { try { return sinNulos(new TextDecoder('utf-8', { fatal: true }).decode(b)); } catch (e) { return texto(b, 0); } };
  const asc = (b, o, n) => String.fromCharCode(...b.subarray(o, o + n));
  const be = (b, o, n = 4) => { let x = 0; for (let i = 0; i < n; i++) x = x * 256 + (b[o + i] || 0); return x; };
  const le = (b, o, n = 4) => { let x = 0; for (let i = n - 1; i >= 0; i--) x = x * 256 + (b[o + i] || 0); return x; };
  const seguro = (b, o) => (b[o] & 127) * 2097152 + (b[o + 1] & 127) * 16384 + (b[o + 2] & 127) * 128 + (b[o + 3] & 127);

  // Lee por pedazos: casi todo cabe en el inicio y no hace falta abrir la rola completa
  async function lector(f) {
    const cabe = new Uint8Array(await f.slice(0, 65536).arrayBuffer());
    return { largo: f.size, async da(o, n) { n = Math.max(0, Math.min(n, f.size - o)); if (o + n <= cabe.length) return cabe.subarray(o, o + n); return new Uint8Array(await f.slice(o, o + n).arrayBuffer()); } };
  }
  const sinSync = (b) => { const o = new Uint8Array(b.length); let n = 0; for (let i = 0; i < b.length; i++) { o[n++] = b[i]; if (b[i] === 255 && b[i + 1] === 0) i++; } return o.subarray(0, n); };
  const ID = /^[A-Z0-9]{3,4}$/;
  async function id3(r, ini, m) {
    const h = await r.da(ini, 10); if (h.length < 10 || asc(h, 0, 3) !== 'ID3') return 0;
    const v = h[3], largo = 10 + seguro(h, 6); let da = (o, n) => r.da(ini + o, n), fin = largo;
    if (h[5] & 128 && v < 4 && largo < 3e7) { const b = sinSync(await r.da(ini + 10, largo - 10)); da = async (o, n) => b.subarray(o - 10, o - 10 + n); fin = b.length + 10; }
    let p = 10; if (h[5] & 64 && v > 2) { const x = await da(p, 4); p += v === 4 ? seguro(x, 0) : be(x, 0) + 4; }
    const cab = v === 2 ? 6 : 10, de = { TIT2: 't', TT2: 't', TPE1: 'a', TP1: 'a', TCON: 'g', TCO: 'g', TALB: 'al', TAL: 'al' };
    for (let n = 0; p + cab < fin && n < 200; n++) {
      const c = await da(p, cab), id = asc(c, 0, v === 2 ? 3 : 4); if (!ID.test(id)) break;
      let t = v === 2 ? be(c, 3, 3) : v === 4 ? seguro(c, 4) : be(c, 4);
      if (v === 4 && be(c, 4) !== t) { const x = be(c, 4), va = async (q) => q >= fin || ID.test(asc(await da(p + cab + q, 4), 0, 4)) || !(await da(p + cab + q, 1))[0]; if (p + cab + x <= fin && !await va(t) && await va(x)) t = x; } // programas que escriben mal el tamano
      if (!t) { p += cab; continue; }
      if (de[id] && t < 65536 && !m[de[id]]) { let b = await da(p + cab, t); if (v === 4) { if (c[9] & 1) b = b.subarray(4); if (c[9] & 2) b = sinSync(b); } m[de[id]] = texto(b.subarray(1), b[0]); }
      p += cab + t; if (m.t && m.a && m.g && m.al) break;
    }
    return largo;
  }
  function comentarios(b, o, m) {
    const v = le(b, o); o += 4 + v; const n = le(b, o); o += 4; const de = { TITLE: 't', ARTIST: 'a', GENRE: 'g', ALBUM: 'al' };
    for (let i = 0; i < n && i < 300 && o + 4 <= b.length; i++) { const l = le(b, o); o += 4; if (l > b.length - o) break; if (l < 4096) { const s = new TextDecoder().decode(b.subarray(o, o + l)), c = s.indexOf('='), k = de[s.slice(0, c).toUpperCase()]; if (k && !m[k]) m[k] = s.slice(c + 1).trim(); } o += l; }
  }
  async function mp3(r, p, m) {
    const b = await r.da(p, 16384);
    for (let i = 0; i + 4 < b.length; i++) {
      if (b[i] !== 255 || (b[i + 1] & 224) !== 224) continue;
      const v = (b[i + 1] >> 3) & 3, capa = (b[i + 1] >> 1) & 3, br = b[i + 2] >> 4, sr = (b[i + 2] >> 2) & 3; if (v === 1 || capa !== 1 || br === 0 || br === 15 || sr === 3) continue;
      const kb = (v === 3 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[br], hz = [44100, 48000, 32000][sr] / (v === 3 ? 1 : v === 2 ? 2 : 4), mono = b[i + 3] >> 6 === 3;
      const x = i + 4 + (v === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17)), tag = asc(b, x, 4);
      if ((tag === 'Xing' || tag === 'Info') && b[x + 7] & 1) m.d = be(b, x + 8) * (v === 3 ? 1152 : 576) / hz; else m.d = (r.largo - p - i) * 8 / (kb * 1000); return;
    }
  }
  async function trozos(r, m, aiff) { // WAV y AIFF
    const n = aiff ? be : le; let p = 12, porSeg = 0, datos = 0;
    for (let i = 0; p + 8 <= r.largo && i < 200; i++) {
      const h = await r.da(p, 8), id = asc(h, 0, 4), t = n(h, 4);
      if (id === 'fmt ') porSeg = le(await r.da(p + 16, 4), 0);
      else if (id === 'data') datos = t;
      else if (id === 'COMM') { const c = await r.da(p + 8, 18), e = be(c, 8, 2) & 32767, hz = be(c, 10) * Math.pow(2, e - 16383 - 31); if (hz) m.d = be(c, 2) / hz; }
      else if (/^id3 $/i.test(id)) await id3(r, p + 8, m);
      else if (id === 'LIST' && t < 1e6) { const b = await r.da(p + 8, t); if (asc(b, 0, 4) === 'INFO') for (let o = 4; o + 8 <= b.length;) { const k = asc(b, o, 4), l = le(b, o + 4), d = { INAM: 't', IART: 'a', IGNR: 'g', IPRD: 'al' }[k]; if (d && !m[d]) m[d] = libre(b.subarray(o + 8, o + 8 + l)); o += 8 + l + (l & 1); } }
      p += 8 + t + (t & 1);
    }
    if (porSeg && datos) m.d = Math.min(datos, r.largo) / porSeg;
  }
  async function mp4(r, ini, fin, m, ruta) {
    const de = { '\xa9nam': 't', '\xa9ART': 'a', '\xa9gen': 'g', '\xa9alb': 'al' };
    for (let p = ini, i = 0; p + 8 <= fin && i < 500; i++) {
      const h = await r.da(p, 16), k = asc(h, 4, 4); let t = be(h, 0), c = 8; if (t === 1) { t = be(h, 8, 8); c = 16; } if (!t) t = fin - p; if (t < 8) break;
      if (['moov', 'udta', 'ilst'].includes(k)) await mp4(r, p + c, p + t, m); else if (k === 'meta') await mp4(r, p + c + 4, p + t, m);
      else if (k === 'mvhd') { const b = await r.da(p + c, 36), g = b[0] === 1, e = be(b, g ? 20 : 12), d = be(b, g ? 24 : 16, g ? 8 : 4); if (e) m.d = d / e; }
      else if (de[k] && !m[de[k]] && t < 65536) { const b = await r.da(p + c, t - c); m[de[k]] = new TextDecoder().decode(b.subarray(16)).trim(); }
      p += t;
    }
  }
  async function leerDatos(f) {
    const r = await lector(f), m = { t: '', a: '', g: '', al: '', d: 0 }, h = await r.da(0, 12), k = asc(h, 0, 4), k2 = asc(h, 8, 4);
    if (k === 'RIFF') await trozos(r, m, false);
    else if (k === 'FORM') await trozos(r, m, true);
    else if (asc(h, 4, 4) === 'ftyp') await mp4(r, 0, r.largo, m);
    else if (k === 'OggS') { const b = await r.da(0, 65536), s = asc2(b), v = s.indexOf('\x03vorbis'), o = s.indexOf('OpusTags'); if (v >= 0) comentarios(b, v + 7, m); else if (o >= 0) comentarios(b, o + 8, m); }
    else {
      let salto = 0; for (let i = 0, n; i < 4 && (n = await id3(r, salto, m)); i++) salto += n; const q = await r.da(salto, 4);
      if (asc(q, 0, 4) === 'fLaC') { for (let p = salto + 4, i = 0; i < 50; i++) { const c = await r.da(p, 4), tipo = c[0] & 127, t = be(c, 1, 3); if (tipo === 0) { const b = await r.da(p + 4, 18), hz = b[10] * 4096 + b[11] * 16 + (b[12] >> 4); if (hz) m.d = ((b[13] & 15) * 4294967296 + be(b, 14)) / hz; } if (tipo === 4) comentarios(await r.da(p + 4, t), 0, m); if (c[0] & 128 || c.length < 4) break; p += 4 + t; } }
      else { await mp3(r, salto, m); if ((!m.t || !m.a) && r.largo > 128) { const b = await r.da(r.largo - 128, 128); if (asc(b, 0, 3) === 'TAG') { m.t = m.t || texto(b.subarray(3, 33), 0); m.a = m.a || texto(b.subarray(33, 63), 0); } } }
    }
    m.d = Math.round(m.d) || 0; return m;
  }
  const asc2 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };

  const plano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Carpetas que no guardan rolas terminadas (Ableton completo, samples, stems, packs, plantillas, descargas a medias): no se abren.
  // "Label Sampler 2020" si entra: es un compilado, no samples
  const deSamples = (n) => { n = plano(n); return /samples|sample([^rs]|$)/.test(n) || /(^|[^a-z])(one[ _.-]?shots?|stems?|drum[ _.-]?(kit|hit|loop|rack|shot)s?|presets?|sfx|soundbanks?|sound[ _.-]?packs?|cymatics|loopmasters|live templates?)([^a-z]|$)/.test(n) || /unison ?packs?/.test(n) || /^(ableton|abletonworks|rolitas|unison|arturia|downloading|incomplete|__macosx|_duplicadosreporte)$/.test(n) || /^abletunes /.test(n); };
  // Puede ser un disco ("Loops of Infinity") o samples: decide lo que trae cada archivo
  const deDudosa = (n) => /(^|[^a-z])(splice|loops?|foley|racks?)([^a-z]|$)/.test(plano(n));
  const deInstrumento = (n) => /(^|[^a-z])(kicks?|snares?|claps?|hats?|hi[ _.-]?hats?|hihats?|cymbals?|crash(es)?|rides?|percs?|percussions?|toms?|shakers?|rims?|fills?|fx|risers?|impacts?|sweeps?|stabs?|vocal[ _.-]?(chops?|shots?))([^a-z]|$)/.test(plano(n));
  const esMia = (s) => /yemero/.test(plano(s)); // solo las que Cristian ya puso en su Music, como YemeroTracks
  const VACIO = /^(unknown( artist| title)?|artista desconocido|desconocido|untitled|sin titulo|no title|various|track ?\d*|pista ?\d*|audio( track)? ?\d*|\d+|-)$/;
  const TITULO_VACIO = /^(unknown( title)?|desconocido|sin titulo|no title|(audio )?track ?\d*|pista ?\d*|-)$/; // "1979", "303" y "Untitled" si son titulos
  const lleno = (s, titulo) => !!s && !(titulo ? TITULO_VACIO : VACIO).test(plano(s).trim());
  // '' entra; si no, el motivo por el que se omite
  function motivo(ruta, m) {
    const p = ruta.split('/'), dirs = p.slice(0, -1), nombre = p[p.length - 1];
    if (dirs.some(deSamples)) return 'sample';
    if (m.d && m.d < 60) return 'sample';
    if (!m.d && /(one[ _.-]?shot|[^a-z]loop[^a-z])/.test(plano(nombre))) return 'sample';
    if (dirs.some(deInstrumento) && (!m.d || m.d < 120)) return 'sample';
    const completa = lleno(m.t, true) && lleno(m.a);
    if (dirs.some(deDudosa) && !(completa && m.d >= 120)) return 'sample';
    if (completa) return '';
    return esMia(ruta) || esMia(m.a) || esMia(m.t) ? '' : 'datos';
  }
  const API = { leerDatos, motivo, deSamples, esMia, lleno };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.CrateDatos = API;
})(typeof window !== 'undefined' ? window : globalThis);
