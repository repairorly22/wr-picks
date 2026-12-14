// Búsqueda tolerante para escribir rápido o dictar con el micrófono del teclado:
// compara por cómo SUENA el nombre en español ("es real" → Ezreal, "Corky"/"Corqui" → Corki, "Chogat" → Cho'Gath),
// acepta apodos ("mundo", "mf", "asol") y, si no hay coincidencia, busca el nombre más parecido.
(function () {
  "use strict";
  const sinAcentos = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // palabras de relleno que el dictado puede añadir ("contra Darius", "el Garen")
  const RELLENO = /^(contra|vs|versus|el|la|los|las|a|al|de|con|yo|juego|mi|rival|campeon)\s+/;

  function fon(s) {
    let x = sinAcentos(s).replace(/[^a-z0-9ñ]/g, "");
    x = x.replace(/ñ/g, "ni")
      .replace(/ch/g, "%").replace(/sh/g, "s").replace(/ph/g, "f").replace(/th/g, "t")
      .replace(/ck/g, "k").replace(/qu/g, "k").replace(/q/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k")
      .replace(/z/g, "s").replace(/x/g, "s").replace(/ll/g, "y").replace(/y/g, "i").replace(/v/g, "b").replace(/w/g, "u")
      .replace(/ee/g, "i").replace(/oo/g, "u").replace(/gue/g, "ge").replace(/gui/g, "gi")
      .replace(/h/g, "").replace(/%/g, "ch")
      .replace(/(.)\1+/g, "$1");
    return x;
  }
  // apodos y formas en que se suele decir el nombre (clave = id del campeón)
  const APODOS = {
    drmundo: ["mundo", "doctor mundo"], missfortune: ["mf", "miss", "fortune", "miss fortune", "señorita fortuna"], aurelionsol: ["asol", "aurelion", "sol"],
    jarvaniv: ["jarvan", "j4", "jota cuatro"], twistedfate: ["tf", "twisted"], warwick: ["ww", "guaruik"], kogmaw: ["kog", "kogma"],
    leesin: ["lee", "lisin"], masteryi: ["yi", "master", "maestro yi", "maestro", "master yi"], tahmkench: ["tahm", "kench"], khazix: ["kha", "kasix"], velkoz: ["velkos"],
    ksante: ["ksante", "kasante", "k sante"], chogath: ["cho", "chogat"], renataglasc: ["renata"], jhin: ["jin", "yin"],
    kaisa: ["kaisa", "kai sa"], reksai: ["reksai", "rek sai"], nunu: ["nunu y willump", "willump"], wukong: ["mono", "gukong"],
    leblanc: ["le blanc", "leblan"], xinzhao: ["xin", "sin chao", "xin zhao"],
    blitzcrank: ["blitz"], fiddlesticks: ["fiddle", "fidel"], heimerdinger: ["heimer"], tristana: ["trist"], tryndamere: ["trynda", "trinda"],
    caitlyn: ["cait", "keitlin"], ezreal: ["ez"], kayle: ["keil"], kayn: ["kein"], seraphine: ["sera"], nautilus: ["naut", "nauti"],
  };
  // entradas: [{ id, nombres: [..] }] → devuelve los ids que coinciden, los más seguros primero
  function filtrar(q, entradas) {
    const r = puntos(q, entradas);
    return r ? r.map((x) => x[0]) : entradas.map((e) => e.id);
  }
  // como filtrar, pero con el puntaje: 3 igual, 2.5 empieza igual, 2 lo contiene, ~1.2-1.5 parecido
  function puntos(q, entradas) {
    q = sinAcentos(q || "").trim();
    while (RELLENO.test(q)) q = q.replace(RELLENO, "");
    if (!q) return null;
    const qf = fon(q), qs = q.replace(/[^a-z0-9]/g, "");
    if (!qf) return null;
    const res = [];
    for (const e of entradas) {
      let mejor = 0;
      for (const n of e.nombres) {
        const nf = fon(n), ns = sinAcentos(n).replace(/[^a-z0-9]/g, "");
        if (nf === qf || ns === qs) mejor = Math.max(mejor, 3);
        else if (nf.startsWith(qf) || ns.startsWith(qs)) mejor = Math.max(mejor, 2.5);
        else if (nf.includes(qf) || ns.includes(qs)) mejor = Math.max(mejor, 2);
        else if (qf.length >= 3) {
          // parecido: distancia de edición contra el nombre completo o contra su principio
          const d = Math.min(dist(qf, nf), dist(qf, nf.slice(0, qf.length)) + 0.5);
          const tol = qf.length <= 4 ? 1 : qf.length <= 7 ? 2 : 3;
          if (d <= tol) mejor = Math.max(mejor, 1.5 - d / 10);
        }
      }
      if (mejor) res.push([e.id, mejor]);
    }
    return res.sort((a, b) => b[1] - a[1]);
  }
  // ¿la búsqueda es exactamente este campeón (para elegirlo solo al dictar)?
  function exacto(q, entradas) {
    q = sinAcentos(q || "").trim();
    while (RELLENO.test(q)) q = q.replace(RELLENO, "");
    const qf = fon(q);
    if (qf.length < 2) return null;
    const hits = entradas.filter((e) => e.nombres.some((n) => fon(n) === qf));
    return hits.length === 1 ? hits[0].id : null;
  }
  function dist(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  // entradas de campeones a partir de ids
  const nombre = (id) => (window.ESTADISTICAS.campeones[id] || {}).n || id;
  // apodos aprendidos (los que el asistente fue entendiendo con tus frases), guardados en el móvil
  let propios = {};
  try { propios = JSON.parse(localStorage.getItem("wr-apodos") || "{}"); } catch (e) {}
  function agregarApodo(id, expr) {
    expr = sinAcentos(expr || "").trim();
    if (!id || !expr || expr.length > 30) return;
    const l = (propios[id] = propios[id] || []);
    if (!l.includes(expr)) { l.push(expr); try { localStorage.setItem("wr-apodos", JSON.stringify(propios)); } catch (e) {} }
  }
  const apodos = (id) => (APODOS[id] || []).concat(propios[id] || []);
  const extra = (id) => (window.APODOS_EXTRA && window.APODOS_EXTRA[id]) || [];
  const campeones = (ids) => ids.map((id) => ({ id, nombres: [nombre(id), id].concat(apodos(id)) }));
  // para la voz: también los apodos con errores típicos del reconocimiento
  const campeonesVoz = (ids) => ids.map((id) => ({ id, nombres: [nombre(id), id].concat(apodos(id), extra(id)) }));

  // ---- campeón dicho por voz: lo más probable entre todas las versiones que oyó el reconocedor ----
  const VACIAS = new Set(["el", "la", "los", "las", "a", "al", "de", "del", "con", "es", "y", "un", "una", "que", "pon", "ponle", "este", "esta", "eligio", "elige", "eligieron", "rival", "aliado", "nuestro", "nuestra", "mi", "su", "campeon", "va", "lleva", "tiene", "pues", "eh", "este", "ya"]);
  function candidatosVoz(textos, ids) {
    const ents = campeonesVoz(ids), mejor = new Map();
    textos.filter(Boolean).slice(0, 5).forEach((t, k) => {
      const pal = sinAcentos(t).replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w && !VACIAS.has(w));
      const trozos = new Set();
      if (pal.length <= 4) trozos.add(pal.join(" "));
      for (let n = 1; n <= 3; n++) for (let i = 0; i + n <= pal.length; i++) trozos.add(pal.slice(i, i + n).join(" "));
      for (const tr of trozos) {
        if (fon(tr).length < 2) continue;
        const largo = tr.split(" ").length === pal.length ? 1 : 0.92; // lo que cubre toda la frase vale más
        for (const [id, p] of puntos(tr, ents) || []) {
          const s = p * largo * (k === 0 ? 1 : 0.9);
          if (!mejor.has(id) || mejor.get(id) < s) mejor.set(id, s);
        }
      }
    });
    return [...mejor.entries()].sort((a, b) => b[1] - a[1]);
  }
  // letras que suenan igual al dictar ("Kayn" puede salir con c, "Zed" con s…)
  const LETRA_EQ = { c: "ck", k: "kc", q: "qkc", s: "szcx", z: "zs", x: "xsz", y: "yjil", j: "jyg", ll: "yj", i: "iy", b: "bv", v: "vb", g: "gjw", w: "wgu", h: "haeiou", u: "uw" };
  function porLetra(letra, ids, oido) {
    letra = sinAcentos(letra || "").slice(0, 1);
    if (!letra) return [];
    const eq = LETRA_EQ[letra] || letra;
    const of = oido ? fon(oido) : "";
    const lista = ids.filter((id) => eq.includes(sinAcentos(nombre(id))[0]));
    // primero la letra exacta, y entre ellas las que más se parecen a lo que oyó
    return lista.sort((a, b) => {
      const ea = sinAcentos(nombre(a))[0] === letra ? 0 : 1, eb = sinAcentos(nombre(b))[0] === letra ? 0 : 1;
      if (ea !== eb) return ea - eb;
      if (of) return dist(of, fon(nombre(a))) - dist(of, fon(nombre(b)));
      return nombre(a).localeCompare(nombre(b));
    });
  }
  // nombre de letra dicho en voz alta → letra ("erre" → r)
  const LETRAS = { a: "a", be: "b", ce: "c", de: "d", e: "e", efe: "f", ge: "g", hache: "h", i: "i", jota: "j", ka: "k", ele: "l", eme: "m", ene: "n", o: "o", pe: "p", cu: "q", erre: "r", ere: "r", ese: "s", te: "t", u: "u", uve: "v", ve: "v", "doble ve": "w", "doble u": "w", equis: "x", ye: "y", "i griega": "y", zeta: "z", seta: "z" };
  function letraDicha(t) {
    const x = sinAcentos(t || "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim().replace(/^(la )?letra /, "").replace(/^con (la )?/, "");
    if (/^[a-z]$/.test(x)) return x;
    return LETRAS[x] || null;
  }
  window.BUSCAR = {
    fon, filtrar, puntos, exacto, sinAcentos, campeones, campeonesVoz, apodos, agregarApodo, dist, candidatosVoz, porLetra, letraDicha, nombre,
    // atajo: ids de campeones que coinciden con q, en el orden de relevancia
    ids: (q, ids) => filtrar(q, campeones(ids)),
    unico: (q, ids) => exacto(q, campeones(ids)),
  };
})();
