// Descubrir: propone rolas que no tienes, de artistas parecidos a los que ya escuchas.
// Los parecidos salen del catalogo abierto de Deezer. Su respuesta corre dentro de un marco aislado:
// no puede leer tus listas, tu clave de YouTube ni la conexion con tu PC.
(function () {
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : window.Crate || window.C;
  const MARCO = '<script>onmessage=function(e){var m=e.data,f="c"+m.i,s=document.createElement("script");window[f]=function(d){parent.postMessage({i:m.i,d:d},"*");delete window[f];s.remove()};s.onerror=function(){parent.postMessage({i:m.i,x:1},"*");s.remove()};s.src="https://api.deezer.com/"+m.p+(m.p.indexOf("?")<0?"?":"&")+"output=jsonp&callback="+f;document.head.appendChild(s)}<\/script>';
  function puente() {
    let marco = null, n = 0; const espera = new Map();
    const listo = () => marco || (marco = new Promise((ok) => {
      const f = document.createElement('iframe'); f.setAttribute('sandbox', 'allow-scripts'); f.hidden = true; f.title = 'Rolas parecidas'; f.srcdoc = MARCO;
      f.onload = () => ok(f.contentWindow);
      addEventListener('message', (e) => { if (e.source !== f.contentWindow || !e.data) return; const q = espera.get(e.data.i); if (q) { espera.delete(e.data.i); q(e.data.x ? null : e.data.d); } });
      document.body.append(f);
    }));
    return async (p) => { const w = await listo(), i = ++n; return new Promise((ok) => { const t = setTimeout(() => { espera.delete(i); ok(null); }, 9000); espera.set(i, (d) => { clearTimeout(t); ok(d && !d.error ? d : null); }); w.postMessage({ i, p }, '*'); }); };
  }
  const RARAS = /\b(karaoke|cover|tribute|nightcore|sped up|slowed|8d|reverb|live|en vivo|acapella|instrumental|commentary|interlude|skit|mixed|continuous mix|dj mix)\b/;
  // Mismo pulso: hasta 8% de diferencia, contando doble y mitad. Sin dato en alguna de las dos, pasa
  const fluye = (a, b) => !(a > 0 && b > 0) || [1, 2, .5].some((x) => Math.abs(a * x - b) <= b * .08);
  const revuelve = (l) => { const s = l.slice(); for (let i = s.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [s[i], s[j]] = [s[j], s[i]]; } return s; };
  class Descubre {
    constructor({ pide, memoria, guarda }) { this.pide = pide; this.guarda = guarda || (() => {}); this.m = memoria && typeof memoria === 'object' && !Array.isArray(memoria) ? memoria : {}; this.tops = new Map(); }
    // Artista -> parecidos. Se recuerda 60 dias para no volver a preguntar
    async parecidos(nombre) {
      const k = C.norm(nombre), g = this.m[k]; if (!k) return []; if (g && Date.now() - g.en < 5184e6) return g.l;
      const b = await this.pide('search/artist?limit=5&q=' + encodeURIComponent(nombre)); if (!b || !Array.isArray(b.data)) return [];
      const a = b.data.find((x) => C.norm(x.name) === k); let l = [];
      if (a) { const r = await this.pide('artist/' + a.id + '/related?limit=20'); if (!r || !Array.isArray(r.data)) return []; l = [[a.id, a.name], ...r.data.map((x) => [x.id, x.name])]; }
      this.m[k] = { en: Date.now(), l }; const ks = Object.keys(this.m); if (ks.length > 400) for (const x of ks.sort((p, q) => this.m[p].en - this.m[q].en).slice(0, ks.length - 400)) delete this.m[x];
      this.guarda(this.m); return l;
    }
    async rolasDe(id) { if (!this.tops.has(id)) { const r = await this.pide('artist/' + id + '/top?limit=30'); if (!r || !Array.isArray(r.data)) return []; this.tops.set(id, r.data); if (this.tops.size > 60) this.tops.delete(this.tops.keys().next().value); } return this.tops.get(id); }
    // sirve(r): no la tienes, no la has oido asi y no la descartaste. artista(n): no lo rechazaste
    async sugiere(semilla, { sirve, artista = () => true }) {
      for (const nombre of C.partirArtistas(semilla.a).slice(0, 3)) {
        const l = (await this.parecidos(nombre)).filter(([, n]) => artista(n)); if (!l.length) continue;
        // Los primeros se parecen mas: salen mas seguido, sin repetir siempre el mismo
        const orden = l.map((x, i) => ({ x, p: Math.random() * (1 + i / 6) })).sort((a, b) => a.p - b.p).slice(0, 4);
        for (const { x: [id] } of orden) {
          let pruebas = 0;
          for (const t of revuelve(await this.rolasDe(id))) {
            if (!t || !t.artist || !t.title || t.duration < 150 || t.duration > 900 || RARAS.test(C.norm(t.title))) continue;
            const r = { a: String(t.artist.name), t: String(t.title), d: t.duration }; if (!artista(r.a) || !sirve(r)) continue;
            if (semilla.b) { if (++pruebas > 3) break; const f = await this.pide('track/' + t.id), b = f && Math.round(f.bpm) || 0; if (!fluye(b, semilla.b)) continue; if (b) r.b = b; }
            r.nueva = nombre; return r;
          }
        }
      }
      return null;
    }
  }
  // Donde entra la siguiente nueva: cada grupo lleva (cada - 1) tuyas y una nueva
  function lugar(cola, i, cada) {
    if (!cada || i < 0) return -1; for (let j = i + 1; j < cola.length; j++) if (cola[j].nueva) return -1;
    let n = 0; for (let j = i; j >= 0 && !cola[j].nueva; j--) n++;
    let p = Math.min(cola.length, i + 1 + Math.max(0, cada - 1 - n)); while (cola[p] && cola[p].manual) p++; return p;
  }
  const API = { Descubre, puente, lugar, fluye };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else window.CrateDescubre = API;
})();
