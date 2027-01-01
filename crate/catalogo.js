// YemeroFoni: lo lanzado (tu playlist de Spotify) contra lo que esta en tu SoundCloud. o = otros nombres con que lo subiste
(function () {
  const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : window.Crate;
  // Video oficial de cada una: en celular YouTube pasa solo a la siguiente y SoundCloud no. SoundCloud queda de respaldo
  const YT = {'Padell': 'GnIplL_Hyr4', 'Timbala': 'P_0ZHI4RGkE', 'TRACY 002 (YemeroFoni Remix)': 'Ksnsj6-zQQw', 'Algo Leve (YemeroFoni Remix)': '04NMiAdUZOg', 'House de Donald': 'DDRUoJzKnw0', 'Dani Rock': '9am11qTYCzY', 'Cold Brew': 'lfE10mxEheY', 'Antes de Ir a Bailar': 'I37qgXH4B0s', 'Italo Code': 'GbpN6HTSgeA', 'I Stole It': 'mvPnToS09go', 'All Connected': 'V33IJNDui50', 'Ronda Cha': 'oUjLdu7Y5FA', "How It's Gotta Be": 'vbeGMjhoHG8', 'What Is This Music': 'S3HSae5JgGk', 'Los Reyes del After': 'RH562pBGxsw', 'Angel Exterminador': '-Nhls5h_1Lg', 'Steady Techno': 'Mhqiq8QEgE0', 'Katz Motel': 'rt-Xwh3jHn4', 'Drop the Bass': 'adzRpX9R7rA', 'DARK': 'L1sK1eeOQOk', 'NEW WAVE': 'pEQG7lUdG1Q', 'RYTHM': '5F3xmc9syVE', 'Papa Seth': 'Im9IJ_ExCLQ', 'Never Look Back': 'Y1Y9pRKwBa4', 'Girlz Girlz Girlz': 'vSgd0exzIuE', 'Gel Friends': 'RbF7vsax7wA'};
  const Y = 'YemeroFoni', LANZADAS = [
    [Y, 'Italo Code', 363, 119], [Y, 'I Stole It', 442, 120], [Y + ', Yiv Gaundumbaff', 'All Connected', 289, 124, ['all conected']], [Y + ', Garquez', 'Ronda Cha', 340, 122], [Y + ', JECS', "How It's Gotta Be", 366, 121, ['asi tiene que ser']], [Y + ', Apalax Dan', 'What Is This Music', 327, 124, ['what is this music', 'what is this']],
    [Y, 'Padell', 418, 120], [Y, 'Timbala', 420, 120], [Y, 'Los Reyes del After', 373, 124, ['reyes del after']], [Y, 'Angel Exterminador', 313, 120, ['el angel exterminador']], [Y, 'Steady Techno', 352, 126], ['Caligula 808, ' + Y, 'TRACY 002 (YemeroFoni Remix)', 331, 128, ['tracy 002']],
    [Y, 'Katz Motel', 321, 126, ['cats motel']], [Y, 'Drop the Bass', 364, 127], [Y, 'DARK', 423, 123], [Y, 'NEW WAVE', 369, 120], [Y, 'RYTHM', 371, 122, ['dance da rythm']], ['JECS, ' + Y, 'Algo Leve (YemeroFoni Remix)', 416, 125, ['algo leve']],
    [Y, 'Papa Seth', 398, 126], [Y, 'Never Look Back', 395, 122], [Y, 'Girlz Girlz Girlz', 284, 130], [Y, 'Gel Friends', 359, 129], [Y, 'House de Donald', 342, 120], [Y, 'Dani Rock', 342, 124], [Y, 'Cold Brew', 339, 128], ['Carlita Yemerofoni', 'Antes de Ir a Bailar', 385, 130]
  ].map(([a, t, d, b, o]) => ({ a, t, d, b, ...(YT[t] ? { yt: YT[t] } : {}), o: o || [] }));
  // El nombre de la rola sin remates: "UZUMAKI(Original Mix)-YemeroFoni" y "UZUMAKI LASTEST" son la misma
  const nucleo = (t) => { const x = C.norm(String(t).replace(/\([^)]*\)|\[[^\]]*\]/g, ' ').replace(/\.(mp3|wav|aiff?)\b/ig, ' ')).replace(/\b(yemero ?foni ?(re)?mix|yemero ?foni ?edit|yemero ?foni|original mix|remastered|master|remix|lastest|latest|free download|maqueta|pre)\b/g, ' ').replace(/\b(ft|feat)\b.*$/, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/ f$/, '').replace(/\s+/g, ' ').trim(); return (x.length > 3 ? x.replace(/ mix$/, '') : x) || C.norm(t).trim(); };
  const SET = 900;
  function separa(sc) {
    const usadas = new Set(), lanzadas = LANZADAS.map(({ o, ...r }) => { const n = new Set([nucleo(r.t), ...o]), v = sc.filter((x) => x.d < SET && n.has(nucleo(x.t))); v.forEach((x) => usadas.add(x.sc)); const m = v.filter((x) => Math.abs(x.d - r.d) <= 12).sort((a, b) => Math.abs(a.d - r.d) - Math.abs(b.d - r.d))[0]; return m ? { ...r, sc: m.sc, ...(m.art ? { art: m.art } : {}) } : r; });
    const ineditas = [], sets = []; let repetidas = 0;
    for (const x of sc) { if (x.d >= SET) sets.push(x); else if (!usadas.has(x.sc)) { const n = nucleo(x.t); if (ineditas.some((y) => nucleo(y.t) === n && Math.abs(y.d - x.d) <= 3)) repetidas++; else ineditas.push(x); } }
    return { lanzadas, ineditas, sets, repetidas };
  }
  // Lee un perfil o playlist publica con el reproductor oficial de SoundCloud, sin llave y sin sonar
  async function leer(url, avisa) {
    const caja = document.createElement('div'), f = document.createElement('iframe'); caja.setAttribute('aria-hidden', 'true'); caja.inert = true; caja.style.cssText = 'position:fixed;left:0;bottom:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'; f.title = 'Lectura de SoundCloud'; f.tabIndex = -1; f.style.cssText = 'width:320px;height:30000px;border:0';
    f.src = 'https://w.soundcloud.com/player/?auto_play=false&url=' + encodeURIComponent(url); caja.append(f); document.body.append(caja); const espera = (ms) => new Promise((o) => setTimeout(o, ms)), E = window.SC.Widget.Events;
    try {
      const w = window.SC.Widget(f), listo = await Promise.race([new Promise((o) => { w.bind(E.READY, () => o(true)); w.bind(E.ERROR, () => o(false)); }), espera(15000)]); if (!listo) return null;
      let l = [], quietas = 0; const t = Date.now(); while (quietas < 6 && l.length < 600 && Date.now() - t < 60000) { await espera(800); const m = await Promise.race([new Promise((o) => w.getSounds(o)), espera(3000)]); if (!Array.isArray(m)) { quietas++; continue; } quietas = m.length === l.length ? quietas + 1 : 0; l = m; if (avisa) avisa(l.length); }
      const ya = new Set(); return l.filter((x) => x && x.title && x.permalink_url && x.sharing !== 'private').map((x) => ({ a: (x.user && x.user.username) || '', t: String(x.title).replace(/\s+/g, ' ').trim(), d: Math.round((x.full_duration || x.duration || 0) / 1000), sc: x.permalink_url.split('?')[0], ...(x.artwork_url ? { art: x.artwork_url.replace('-large.', '-t300x300.') } : {}) })).filter((x) => !ya.has(x.sc) && ya.add(x.sc));
    } finally { caja.remove(); }
  }
  // Cada rola con su archivo de la PC. La duracion manda: mismo nombre con otra duracion es otra version
  const VAGAS = new Set(['mix', 'remix', 'original', 'final', 'track', 'rola', 'edit', 'dub', 'the', 'and', 'ft', 'feat', 'de', 'la', 'el', 'los', 'las', 'del', 'yemerofoni', 'yemero', 'foni', 'mastered', 'bounce', 'export', 'version', 'proyecto']);
  const deNombre = (s) => nucleo(String(s).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').replace(/^\s*\d{1,3}[\s.\-]+(?=\D)/, '')), propias = (n) => n.split(' ').filter((w) => w.length > 2 && !VAGAS.has(w));
  function empareja(rolas, archivos) {
    const por = new Map(); for (const f of archivos) { if (!(f.d >= 60)) continue; const k = Math.round(f.d); const l = por.get(k); if (l) l.push(f); else por.set(k, [f]); }
    const s = new Map(); for (const r of rolas) {
      if (!r.d) continue; const n = nucleo(r.t), junto = n.replace(/ /g, ''), ps = propias(n); let mejor = null, pun = 0;
      for (let k = Math.round(r.d) - 3; k <= Math.round(r.d) + 3; k++) for (const f of por.get(k) || []) {
        if (f.ns == null) f.ns = [f.t, f.nombre].filter(Boolean).map(deNombre); const dif = Math.abs(f.d - r.d);
        for (const m of f.ns) { const w = propias(m); let p = 0; if (m === n || m.replace(/ /g, '') === junto) p = 10; else if (dif <= 2 && ps.length && ps.every((x) => w.includes(x))) p = 7; else if (dif <= 1.6 && w.length && w.every((x) => ps.includes(x))) p = 6; if (p && (p -= dif * .5) > pun) { pun = p; mejor = f; } }
      }
      if (mejor) s.set(r, mejor);
    }
    return s;
  }
  const API = { separa, empareja, leer, nucleo, LANZADAS }; if (typeof module !== 'undefined' && module.exports) module.exports = API; else window.CrateCatalogo = API;
})();
