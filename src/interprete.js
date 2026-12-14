// Intérprete local de frases habladas → acciones del asistente de partida.
// Entiende el draft ("mi equipo Soraka soporte, el AS Caitlyn, top Darius…", "rivales Wukong, Samira…", "yo soy Darius")
// y los eventos de la partida ("Darius usó Flash", "maté a Darius", "dragón nuestro", "¿peleo?"…).
// Devuelve { acciones: [...], dudas: [palabras sin entender], confianza: 0..1 }.
// Formato de una acción (igual que el que devuelve Claude): { tipo, campeon, rol, lado, valor, texto }.
(function () {
  "use strict";
  const B = () => window.BUSCAR;
  const sinAc = (s) => B().sinAcentos(s);

  const ROLES = {
    b: ["top", "baron", "solo", "toplaner", "carril superior"],
    j: ["jungla", "jungler", "jungle", "jg", "jungla", "selva"],
    m: ["mid", "medio", "central", "midlaner", "carril central"],
    a: ["adc", "as", "ad", "a d c", "tirador", "tiradora", "carry", "bot", "ase", "a de ce"],
    s: ["soporte", "support", "sup", "supp", "suport", "soport"],
  };
  const ROL_DE = {};
  for (const [r, l] of Object.entries(ROLES)) for (const w of l) ROL_DE[w] = r;
  const SUMS = {
    Flash: ["flash", "flas", "flesh", "destello", "fla"], Ignite: ["ignite", "ignicion", "ignit", "ignait", "ign"],
    Ghost: ["ghost", "fantasmal", "gost", "fantasma"], Exhaust: ["exhaust", "extenuacion", "agotamiento", "exhaus"],
    Barrier: ["barrier", "barrera"], Heal: ["heal", "curar", "curacion", "jil"], Cleanse: ["cleanse", "limpiar", "purificar", "clins"],
    Teleport: ["teleport", "teleportar", "teletransporte", "tp", "teleporte"], Smite: ["smite", "golpe", "castigo"],
  };
  const SUM_DE = {};
  for (const [h, l] of Object.entries(SUMS)) for (const w of l) SUM_DE[w] = h;
  // palabras comunes que suenan como un campeón ("hace" → Ashe, "vez" → Vex)
  const NO_CAMPEON = new Set(["hace", "vez", "ase", "base", "si", "se", "no", "ya", "va", "ve", "le", "lo", "la", "el", "en", "es", "un", "una", "uno", "que", "con", "por", "para", "mas", "muy", "bien", "mal", "vida", "oro", "nivel", "minuto", "minutos", "segundos", "dragon", "baron", "heraldo", "torre", "abajo", "arriba", "medio", "mi", "tu", "su", "sus", "mis", "y", "o", "a", "al", "de", "del", "lado", "linea", "equipo", "rival", "rivales", "contra", "aliado", "aliados", "soy", "voy", "juego", "tengo", "tiene", "sin", "uso", "usó", "gasto", "mate", "mato", "murio", "muerto", "cayo"]);
  const NUM = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
    trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50,
    sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500,
    seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900, mil: 1000, media: 0.5, medio: 0.5 };

  // palabras del español que se parecen a un campeón pero se usan en frases normales
  const COMUNES = new Set(["dario", "karen", "harry", "israel", "emilio", "luciano", "flora", "camila", "victor", "viejo", "ciego", "gallo", "perro", "caballo", "cocodrilo", "robot", "fortuna", "maestro", "ramos", "rumbo", "zorra", "momia", "arbol", "gargola", "lucia", "oriana", "aurora", "diana", "morgan", "catarina", "calista", "silas", "sindra", "talon", "nautilo", "panteon", "nocturno", "serafin", "serafina", "espantapajaros", "escorpion", "dragoncito", "quimico", "armadillo", "demacia", "yummy", "nidale", "casis", "zamira", "trindamiro", "victor", "grabes", "graves", "galeo"]);
  // índice fonético de campeones: fon(nombre/apodo) → id
  let indice = null, indiceN = 0;
  function construirIndice() {
    const ids = Object.keys(window.ESTADISTICAS.campeones).filter((id) => window.HAB[id]);
    if (indice && indiceN === ids.length + JSON.stringify(localStorage.getItem("wr-apodos") || "").length) return indice;
    indice = { fon: new Map(), crudo: new Map() };
    for (const e of B().campeones(ids).map((x) => ({ id: x.id, nombres: x.nombres.concat(((window.APODOS_EXTRA || {})[x.id] || []).filter((a) => a.length >= 5 && !a.includes(" ") && !COMUNES.has(sinAc(a)))) }))) for (const n of e.nombres) {
      const f = B().fon(n), c = sinAc(n).replace(/[^a-z0-9]/g, "");
      if (f.length >= 3) { if (!indice.fon.has(f)) indice.fon.set(f, e.id); }
      if (c) indice.crudo.set(c, e.id);
    }
    indiceN = ids.length + JSON.stringify(localStorage.getItem("wr-apodos") || "").length;
    return indice;
  }
  // busca campeones en la lista de palabras: devuelve [{ i, j, id }] (palabras i..j-1)
  function campeonesEn(pal) {
    const ix = construirIndice(), out = [];
    for (let i = 0; i < pal.length; ) {
      let hit = null;
      for (let n = Math.min(3, pal.length - i); n >= 1 && !hit; n--) {
        const trozo = pal.slice(i, i + n), crudo = trozo.join("");
        if (n === 1 && NO_CAMPEON.has(crudo)) continue;
        if (n === 1 && crudo === "vi" && /^(a|al|en|que)$/.test(pal[i + 1] || "")) continue; // "vi a Darius" (ver)
        const f = B().fon(crudo);
        let id = ix.crudo.get(crudo) || (f.length >= 3 ? ix.fon.get(f) : null);
        if (!id && f.length >= 5 && trozo.every((w) => !NO_CAMPEON.has(w) && !ROL_DE[w])) {
          // parecido (errores del dictado): distancia 1 (2 si es largo)
          let mejor = null, dm = f.length >= 8 ? 2 : 1;
          for (const [k, v] of ix.fon) { if (Math.abs(k.length - f.length) > dm) continue; const d = B().dist(f, k); if (d <= dm && (!mejor || d < mejor.d)) mejor = { d, v }; }
          if (mejor) id = mejor.v;
        }
        if (id) hit = { i, j: i + n, id };
      }
      if (hit) { out.push(hit); i = hit.j; } else i++;
    }
    return out;
  }
  // números: "1300", "5:20", "cinco", "mil trescientos"
  function numeros(txt) {
    const out = [];
    const re = /(\d+(?:[.,]\d+)?)/g; let m;
    while ((m = re.exec(txt))) out.push({ v: parseFloat(m[1].replace(",", ".")), i: m.index });
    if (out.length) return out;
    let acc = null, i0 = 0, pos = 0;
    for (const w of txt.split(/\s+/)) {
      if (w in NUM && w !== "media" && w !== "medio") { if (acc == null) { acc = 0; i0 = pos; } acc = w === "mil" ? (acc || 1) * 1000 : acc + NUM[w]; }
      else if (w === "y" && acc != null) {}
      else if (acc != null) { out.push({ v: acc, i: i0 }); acc = null; }
      pos += w.length + 1;
    }
    if (acc != null) out.push({ v: acc, i: i0 });
    return out;
  }
  function tiempo(txt) {
    let m = txt.match(/(\d{1,2})\s*[:.]\s*(\d{2})/);
    if (m) return +m[1] * 60 + +m[2];
    m = txt.match(/minuto\s+(\d{1,2})(?:\s+(?:y\s+)?(\d{1,2}))?/);
    if (m) return +m[1] * 60 + (m[2] ? +m[2] : 0);
    m = txt.match(/minuto\s+([a-z]+)(?:\s+(?:y\s+)?([a-z]+))?/);
    if (m && m[1] in NUM) return NUM[m[1]] * 60 + (m[2] && m[2] in NUM ? NUM[m[2]] : 0);
    return null;
  }
  function vida(txt, suelta) {
    let m = txt.match(/(\d{1,3})\s*(%|por ?ciento)/);
    if (m) return Math.min(100, +m[1]) / 100;
    if (/vida (llena|completa|full|al maximo)|full vida|lleno de vida|toda la vida/.test(txt)) return 1;
    if (/(media|mitad de) vida|vida a la mitad|a la mitad|medio de vida/.test(txt)) return 0.5;
    if (/(poca|baja|muy poca|casi nada de|nada de) vida|vida baja|un cuarto|estoy (muy )?bajo|casi muert/.test(txt)) return /muy poca|casi nada|casi muert/.test(txt) ? 0.12 : 0.25;
    if (/(mucha|bastante) vida|casi llen|tres cuartos/.test(txt)) return 0.75;
    if (suelta) {
      if (/\b(poca|poquita|poco|baja|bajo|nada|casi nada)\b/.test(txt)) return 0.2;
      if (/\b(media|mitad|medio)\b/.test(txt)) return 0.5;
      if (/\b(llena|lleno|full|completa|toda)\b/.test(txt)) return 1;
      if (/\b(mucha|bastante)\b/.test(txt)) return 0.75;
    }
    return null;
  }

  // duración: "2:30", "2 30", "1 minuto", "un minuto y medio", "40 segundos"
  function duracion(txt) {
    let m = txt.match(/(\d{1,2})\s*[:.]\s*(\d{2})/); if (m) return +m[1] * 60 + +m[2];
    m = txt.match(/\b(\d{1,2})\s+(\d{1,2})\b(?!\s*(de )?oro)/); if (m && +m[2] < 60) return +m[1] * 60 + +m[2];
    const n = (w) => (/^\d+$/.test(w) ? +w : NUM[w]);
    m = txt.match(/\b(\d+|[a-z]+)\s+minutos?(\s+y\s+(medio|\d+|[a-z]+)(\s+segundos?)?)?/);
    if (m && n(m[1]) != null) return n(m[1]) * 60 + (m[3] ? (m[3] === "medio" ? 30 : n(m[3]) || 0) : 0);
    m = txt.match(/\b(\d+|[a-z]+)\s+segundos?/); if (m && n(m[1]) != null) return n(m[1]);
    return null;
  }
  // "hace 30 segundos", "hace rato": cuánto antes pasó lo que cuentas
  function retrasoEn(txt) {
    const m = txt.match(/\bhace\s+(?:como\s+|unos\s+)?(\d+|[a-z]+)\s+segundos?/); if (m) { const v = /^\d+$/.test(m[1]) ? +m[1] : NUM[m[1]]; if (v != null) return v; }
    if (/\bhace (un )?rato\b/.test(txt)) return 25;
    if (/\bhace (un )?minuto\b/.test(txt)) return 60;
    if (/\b(justo ahora|ahorita|recien|ahora mismo)\b/.test(txt)) return 2;
    return null;
  }
  // "el tiempo va en 12 30", "vamos en el minuto 8", "estamos en 5:20"
  function tiempoPartida(txt) {
    const m = txt.match(/\b(?:el tiempo|la partida|el reloj|vamos|estamos|va|llevamos|van)\s+(?:va\s+)?(?:en\s+|por\s+)?(?:el\s+)?(?:minuto\s+)?(\d{1,2})(?:\s*[:.]\s*|\s+y\s+|\s+)?(\d{1,2})?\b(?!\s*(de )?oro|\s*(arriba|abajo))/);
    if (m && +m[1] <= 60) return +m[1] * 60 + (m[2] ? +m[2] : 0);
    return null;
  }
  const RUNAS_ES = { conquistador: "Conquistador", electrocutar: "Electrocutar", "pies veloces": "Pies veloces", "garras del inmortal": "Garras del inmortal", agarre: "Garras del inmortal",
    "ritmo letal": "Ritmo letal", "cometa arcano": "Cometa arcano", cometa: "Cometa arcano", aery: "Invocar a Aery", "fase arrolladora": "Fase arrolladora", "cosecha oscura": "Cosecha oscura",
    "primer golpe": "Primer golpe", replica: "Réplica", "aumento glacial": "Aumento glacial", guardian: "Guardián", "lluvia de cuchillas": "Lluvia de cuchillas", conqueror: "Conquistador", electrocute: "Electrocutar" };

  // ---------- intérprete ----------
  function interpretar(texto, ctx) {
    ctx = ctx || {};
    const t0 = sinAc(texto).replace(/[¿?¡!]/g, " ").replace(/\s+/g, " ").trim();
    const acciones = [], dudas = [];
    if (!t0) return { acciones, dudas, confianza: 0 };
    // respuesta corta a una pregunta pendiente
    if (ctx.pendiente) {
      const r = respuestaCorta(t0, ctx.pendiente);
      if (r) return { acciones: [{ tipo: "respuesta", campeon: null, rol: null, lado: null, valor: null, texto: r }], dudas, confianza: 1 };
    }
    // partir en cláusulas por puntuación y conectores
    const clausulas = t0.split(/[.,;]|\s(?:luego|despues|tambien|ademas|y en el|y el equipo|y los rivales|y del otro)\s/).map((s) => s.trim()).filter(Boolean);
    let lado = null; // aliado | rival (se mantiene entre cláusulas)
    let draftCtx = !!ctx.draft;
    for (const cl of clausulas) {
      const r = clausula(cl, lado, draftCtx, ctx);
      lado = r.lado; draftCtx = draftCtx || r.draft;
      acciones.push(...r.acciones); dudas.push(...r.dudas);
    }
    const ret = retrasoEn(t0);
    if (ret != null) for (const a of acciones) if (["hechizo_rival", "ulti_rival", "muere_rival", "rival_base", "muere_aliado"].includes(a.tipo) && a.valor == null) a.valor = ret;
    const conf = acciones.length ? Math.max(0.3, 1 - dudas.length * 0.25) : 0;
    return { acciones, dudas, confianza: conf };
  }
  function respuestaCorta(t, p) {
    const op = (p.opciones || []).map((o) => sinAc(o));
    for (const o of op) if (t === o || t.startsWith(o + " ")) return o;
    if (/^(si|sip|claro|correcto|exacto|afirmativo|ya|ya lo es|ya tiene)\b/.test(t)) return "si";
    if (/^(no se|ni idea|no lo se|no vi)\b/.test(t)) return "nose";
    if (/^(no|nop|negativo|todavia no|aun no)\b/.test(t)) return "no";
    if (/^(arriba|top|superior)\b/.test(t)) return "arriba";
    if (/^(abajo|bot|inferior)\b/.test(t)) return "abajo";
    return null;
  }
  const A = (tipo, o) => Object.assign({ tipo, campeon: null, rol: null, lado: null, valor: null, texto: null }, o || {});

  function clausula(cl, lado, draftCtx, ctx) {
    const pal = cl.split(" ").filter(Boolean);
    const acciones = [], dudas = [];
    const camps = campeonesEn(pal);
    const usados = new Set(); camps.forEach((c) => { for (let k = c.i; k < c.j; k++) usados.add(k); });
    const tiene = (re) => re.test(cl);
    // marcadores de lado
    if (tiene(/\b(mi equipo|mis aliados|aliados?|nosotros|nuestros?|nuestras?|en mi team|mi team|de mi lado|conmigo|mi aliado)\b/)) { lado = "aliado"; draftCtx = true; }
    if (tiene(/\b(equipo (contrario|rival|enemigo)|el otro equipo|otro equipo|contrarios?|rivales|enemigos?|rival|enemigo|enemiga|ellos|ellos llevan|ellos eligieron|ellos tienen|del otro lado)\b/)) { lado = "rival"; draftCtx = true; }
    const ban = tiene(/\b(banea|baneo|banearon|baneamos|ban|bans|bloquea|prohib)/);
    // frase de partida (hechizos, muertes, visto…): no es draft aunque nombre un equipo
    const esEvento = camps.length > 0 && (Object.keys(SUM_DE).some((w) => new RegExp("\\b" + w + "\\b").test(cl)) || tiene(/\b(ulti|definitiva|mate|matamos|mato|mataron|murio|muerto|cayo|me mato|me mataron|falta|no esta|desaparecio|volvio|regreso|vi|vimos|anda|gankeando|ganqueando|vida|nivel|base|vaqueo|vakeo|backeo|bakeo|baqueo|recall|ya tiene|se compro|completo|se hizo|lleva|armo|saco|runa)\b/));
    if (esEvento) draftCtx = false;

    // ----- preguntas -----
    if (tiene(/\b(peleo|pelear|peleamos|all ?in|olin|entro|le entro|lo mato|puedo matar|le gano|gano la pelea|tradeo|le pego)\b/)) {
      acciones.push(A("pregunta", { texto: "pelea", campeon: camps[0] ? camps[0].id : null }));
      // datos que vengan en la misma frase ("¿peleo? tengo media vida y él poca")
    } else if (tiene(/\b(que compro|compro|comprar|que me hago|que objeto|build)\b/)) { acciones.push(A("pregunta", { texto: "compra" })); }
    else if (tiene(/\b(que hago|ahora que|que me conviene|que deberia|ayuda)\b/)) { acciones.push(A("pregunta", { texto: "que_hago" })); }
    else if (tiene(/\b(voy a|vamos a|hacemos|hago|tomamos)\s+(el\s+)?(dragon|heraldo|baron|anciano|objetivo)\b|\bobjetivo\b/) && !tiene(/\b(tomaron|robaron|tomamos|matamos|cayo)\b/)) { acciones.push(A("pregunta", { texto: "objetivo" })); }
    else if (tiene(/\b(plan|como juego|como se juega|consejos?)\b/)) { acciones.push(A("pregunta", { texto: "plan" })); }

    // ----- control de partida -----
    if (tiene(/^(empieza|empezo|empezamos|arranca|arranco|inicia|inicio|comienza|comenzo|start)\b|\b(empieza|empezo) la partida\b/)) acciones.push(A("inicio"));
    const tt = tiempo(cl);
    const hayObj = tiene(/\b(dragon|drake|dragona|heraldo|anciano|baron|nashor)\b/);
    const tp = tiempoPartida(cl);
    if (!hayObj && tp != null) acciones.push(A("reloj", { valor: tp }));
    else if (!hayObj && tt != null && tiene(/\bminuto\b|\d\s*[:.]\s*\d\d|\breloj\b/)) acciones.push(A("reloj", { valor: tt }));
    // orden de pick en el draft
    if (tiene(/\b(primer pick|first pick|elijo primero|soy primero|me toca primero|pick uno|primera eleccion)\b/)) acciones.push(A("orden_pick", { texto: "primero" }));
    else if (tiene(/\b(ultimo pick|last pick|elijo ultimo|soy ultimo|me toca ultimo|counter ?pick|elijo al final)\b/)) acciones.push(A("orden_pick", { texto: "ultimo" }));
    else if (tiene(/\b(elijo en medio|en medio|segundo pick|tercer pick|cuarto pick|elijo segundo|elijo tercero|elijo cuarto)\b/) && (ctx.draft || draftCtx)) acciones.push(A("orden_pick", { texto: "medio" }));
    if (tiene(/\b(nueva partida|otra partida|reinicia|borra todo|empezar de nuevo|remake|rimeik|rimeic|remeik|rehacer)\b/)) acciones.push(A("nueva", { texto: tiene(/\b(remake|rimeik|rimeic|remeik|rehacer)\b/) ? "remake" : null }));
    if (tiene(/\b(gane|ganamos|victoria)\b/) && tiene(/\b(partida|juego|gg)\b|^gane|^ganamos|^victoria/)) acciones.push(A("fin", { texto: "gane" }));
    else if (tiene(/\b(perdi|perdimos|derrota)\b/) && tiene(/\b(partida|juego|gg)\b|^perdi|^perdimos|^derrota/)) acciones.push(A("fin", { texto: "perdi" }));

    // ----- objetivos -----
    const obj = tiene(/\b(dragon|drake|dragona)\b/) ? "dragon" : tiene(/\bheraldo\b/) ? "heraldo" : tiene(/\banciano\b/) ? "anciano"
      : tiene(/\bbaron\b/) && !draftCtx && !camps.length ? "baron" : tiene(/\bnashor\b/) ? "baron" : null;
    if (obj && !acciones.some((a) => a.tipo === "pregunta")) {
      const nuestro = tiene(/\b(nuestro|nuestra|tomamos|matamos|hicimos|lo hicimos|para nosotros|robamos|nos llevamos|mi equipo)\b/);
      const suyo = tiene(/\b(de ellos|suyo|tomaron|mataron|hicieron|se llevaron|robaron|rival|enemigo)\b/);
      if (nuestro || suyo || tiene(/\b(cayo|murio|tomado|hecho|lo hicieron|lo tomaron)\b/)) acciones.push(A("objetivo", { texto: obj, lado: nuestro ? "aliado" : suyo ? "rival" : null }));
      else if (tiene(/\b(en|dentro de|falta|faltan|queda|quedan)\b/) && duracion(cl) != null) acciones.push(A("objetivo_en", { texto: obj, valor: duracion(cl) }));
      else if (tt != null && tiene(/\b(sale|aparece|reaparece|a las)\b/)) acciones.push(A("objetivo_hora", { texto: obj, valor: tt }));
    }

    // ----- mi estado -----
    const yoHabla = tiene(/\b(tengo|estoy|me quedan?|me queda|mi vida|yo|soy nivel|voy con)\b/) || !camps.length;
    const v = vida(cl);
    const nums = numeros(cl);
    const mNivel = cl.match(/\bnivel\s+(\d{1,2}|[a-z]+)/);
    const nivel = mNivel ? (/^\d+$/.test(mNivel[1]) ? +mNivel[1] : NUM[mNivel[1]]) : null;
    const mOro = cl.match(/(\d{2,5}|mil[\s\w]*?)\s*(de\s+)?(oro|gold|monedas)|\b(tengo|llevo)\s+(\d{3,5})\b/);
    // a quién se refiere el dato de vida/nivel: "él", "Darius" o yo
    const sobreRival = camps.length && !tiene(/\b(yo|tengo|estoy|me queda)\b.*\b(y|pero)\b/) && tiene(/\b(el|ella|tiene|esta|quedo|le queda)\b/);
    if (v != null) {
      // "tengo media vida y él poca": dos vidas
      const partes = cl.split(/\s(?:y|pero)\s(?:el|ella|darius|\w+\s)?/);
      if (partes.length >= 2 && vida(partes[0]) != null && vida(partes.slice(1).join(" "), true) != null && !acciones.some((a) => a.tipo === "mi_vida")) {
        acciones.push(A("mi_vida", { valor: vida(partes[0]) }));
        acciones.push(A("rival_vida", { valor: vida(partes.slice(1).join(" "), true), campeon: camps[0] ? camps[0].id : null }));
      } else if (sobreRival || (camps.length && !yoHabla)) acciones.push(A("rival_vida", { valor: v, campeon: camps[0].id }));
      else acciones.push(A("mi_vida", { valor: v }));
    }
    if (nivel) {
      if (camps.length && !tiene(/\b(soy|estoy|yo)\b/)) acciones.push(A("rival_nivel", { valor: nivel, campeon: camps[0].id }));
      else acciones.push(A("mi_nivel", { valor: nivel }));
    }
    if (mOro) {
      const n = mOro[5] ? +mOro[5] : (numeros(mOro[1])[0] || {}).v;
      if (n) acciones.push(A("mi_oro", { valor: n }));
    }
    if (tiene(/\b(no tengo|sin|gaste|use|usé) (mi )?(flash|destello)\b/) && !camps.length) acciones.push(A("hechizo_mio", { texto: "Flash" }));
    if (tiene(/\b(no tengo|sin|gaste|use) (mi )?(ulti|ultimate|definitiva|r)\b/) && !camps.length) acciones.push(A("ulti_mia"));
    if (tiene(/\b(ya tengo|tengo) (la )?(ulti|definitiva|r)\b|\bsoy (nivel )?6\b/)) acciones.push(A("ulti_mia_lista"));

    // ----- eventos sobre campeones -----
    if (camps.length && !draftCtx) {
      const c0 = camps[0].id;
      const sum = Object.keys(SUM_DE).find((w) => new RegExp("\\b" + w + "\\b").test(cl));
      if (sum) {
        const listo = tiene(/\b(ya tiene|volvio|listo|de vuelta|recupero)\b/);
        for (const c of camps) acciones.push(A(listo ? "hechizo_rival_listo" : "hechizo_rival", { campeon: c.id, texto: SUM_DE[sum] }));
      }
      if (tiene(/\b(ulti|ultimate|definitiva|la r)\b/)) {
        if (tiene(/\b(uso|gasto|tiro|sin|no tiene|ya uso|lanzo)\b/)) acciones.push(A("ulti_rival", { campeon: c0 }));
        else if (tiene(/\b(tiene|ya es 6|lista)\b/)) acciones.push(A("ulti_rival_lista", { campeon: c0 }));
      }
      const aliados = new Set(ctx.ali || []), rivales = new Set(ctx.riv || []);
      const esBase = tiene(/\b(se fue a (la )?base|fue a (la )?base|vaqueo|vakeo|backeo|bakeo|baqueo|recall|recalleo|regreso a (la )?base|esta en (la )?base|volvio a (la )?base)\b/);
      if (esBase) acciones.push(A("rival_base", { campeon: c0 }));
      let killHecho = false;
      if (tiene(/\b(me mato|me mataron|me asesino)\b/)) { acciones.push(A("muero", { campeon: c0 })); killHecho = true; }
      // "Lux mató a nuestro mid", "Lux mató a Garen": la víctima va después del verbo
      const kv = pal.findIndex((w) => /^(mato|mataron|asesino|elimino|mato a|kileo|killeo)$/.test(w));
      if (!killHecho && kv >= 0 && !/^(me|lo|la)$/.test(pal[kv - 1] || "")) {
        const victimas = camps.filter((x) => x.i > kv);
        for (const x of victimas) acciones.push(A(aliados.has(x.id) ? "muere_aliado" : "muere_rival", { campeon: x.id }));
        if (!victimas.length) { const rol = ROL_EN(pal.slice(kv)); if (rol) acciones.push(A(tiene(/\b(de ellos|rival|enemigo)\b/) ? "muere_rival" : "muere_aliado", { rol })); }
        killHecho = true;
      }
      if (!killHecho && tiene(/\b(mate|matamos|murio|muerto|cayo|lo mate|la mate|eliminamos|elimine|kill)\b/)) for (const c of camps) acciones.push(A(aliados.has(c.id) ? "muere_aliado" : "muere_rival", { campeon: c.id }));
      if (!esBase && tiene(/\b(falta|no esta|desaparecio|mia|se fue|no lo veo|perdido)\b/)) acciones.push(A("falta", { campeon: c0 }));
      // objetos que ya completó: "Garen ya tiene Trinity", "se compró armadura de espinas"
      const mo = cl.match(/\b(ya tiene|se compro|compro|completo|se hizo|lleva|se armo|armo|saco|tiene)\s+(?:el |la |un |una |su |sus )?(.+)$/);
      if (mo && !sum && !/\b(ulti|definitiva|vida|nivel|flash|destello|runa|oro)\b/.test(mo[2])) {
        const runa = Object.keys(RUNAS_ES).find((k) => mo[2].includes(k));
        if (runa) acciones.push(A("runa", { campeon: c0, texto: RUNAS_ES[runa] }));
        else { const resto = mo[2].split(" ").filter((w) => !campeonesEn([w]).length).join(" ").trim(); if (resto.length >= 3) acciones.push(A("item_rival", { campeon: c0, texto: resto })); }
      } else { const runa = Object.keys(RUNAS_ES).find((k) => new RegExp("\\b" + k + "\\b").test(cl)); if (runa && tiene(/\b(lleva|tiene|runa|con)\b/)) acciones.push(A("runa", { campeon: c0, texto: RUNAS_ES[runa] })); }
      if (tiene(/\b(volvio|regreso|ya esta|aparecio)\b/) && !sum) acciones.push(A("volvio", { campeon: c0 }));
      const donde = cl.match(/\b(arriba|top|abajo|bot|medio|mid|dragon|baron|rio|mi linea|en mi linea)\b/);
      if (donde && (tiene(/\b(vi|vimos|esta|anda|aparecio|ganqueando|gankeando|visto|visto en)\b/) || tiene(/\bjungla\b/))) {
        const d = { arriba: "arriba", top: "arriba", baron: "arriba", abajo: "abajo", bot: "abajo", dragon: "abajo", medio: "medio", mid: "medio", rio: "medio" }[donde[1]] || "mi_linea";
        acciones.push(A("visto", { campeon: c0, texto: d }));
      }
    } else if (!draftCtx) {
      if (tiene(/^(mori|me mataron|muero|me mato la torre|me mato)\b|\b(mori|me mataron)\b/)) acciones.push(A("muero"));
      const j = cl.match(/\bjungla (rival|enemiga|enemigo|de ellos)?\s*(esta |anda |empezo |empieza |va )?(arriba|abajo|top|bot|medio|mid|en mi linea)/);
      if (j) acciones.push(A("visto", { texto: { arriba: "arriba", top: "arriba", abajo: "abajo", bot: "abajo", medio: "medio", mid: "medio" }[j[3]] || "mi_linea", rol: "j" }));
      if (tiene(/\b(tumbe|tumbamos|tiramos|tire|botamos|bote|derribamos|derribe|rompimos|rompi|destrui|destruimos|tome|tomamos)\b.*\btorre\b|\btorre\b.*\b(nuestra|para nosotros)\b/)) acciones.push(A("torre", { lado: "aliado" }));
      else if (tiene(/\b(me tumbaron|nos tumbaron|tumbaron|tiraron|perdi|perdimos|cayo|derribaron|rompieron|nos tiraron|me tiraron)\b.*\btorre\b|\btorre\b.*\b(cayo|perdimos|de ellos)\b/)) acciones.push(A("torre", { lado: "rival" }));
      else if (tiene(/\b(vuelvo a base|me voy a base|voy a base|regreso a base|estoy en base|base)\b/) && !tiene(/\bbase\b.*\bcompr/)) acciones.push(A("base"));
      // "mataron a nuestro mid", "murió nuestro jungla"
      if (tiene(/\b(mataron|mato|murio|cayo|asesinaron)\b/) && !tiene(/\b(me mataron|me mato)\b/)) { const rol = ROL_EN(pal); if (rol) acciones.push(A(tiene(/\b(de ellos|rival|enemigo|su)\b/) ? "muere_rival" : "muere_aliado", { rol })); }
      // gank a mi línea
      if (tiene(/\b(me gankeo|me ganqueo|me gankearon|me ganquearon|me hizo gank|vino a gankear|vino a ganquear|me cayo la jungla|me cayeron|gank)\b/)) acciones.push(A("visto", { texto: "mi_linea", rol: "j" }));
      // la jungla gastó un hechizo (sin nombrarla)
      const sumJ = Object.keys(SUM_DE).find((w) => new RegExp("\\b" + w + "\\b").test(cl));
      if (sumJ && tiene(/\b(jungla|jungler|jg)\b/) && tiene(/\b(gasto|uso|sin|tiro|quemo)\b/)) acciones.push(A("hechizo_rival", { rol: "j", texto: SUM_DE[sumJ] }));
      // diferencia de oro de los equipos
      if (tiene(/\boro\b/) && tiene(/\b(vamos|estamos|van|estan|llevamos|equipo)\b/)) {
        const lado2 = tiene(/\b(arriba|adelante|ganando|ventaja|mas)\b/) ? "arriba" : tiene(/\b(abajo|atras|perdiendo|desventaja|menos)\b/) ? "abajo" : tiene(/\b(parejo|igual|parejos|iguales)\b/) ? "parejo" : null;
        if (lado2) { const nn = numeros(cl).filter((x) => x.v >= 100)[0]; acciones.push(A("oro_equipo", { texto: lado2, valor: nn ? nn.v : null })); }
      }
    }

    // ----- draft -----
    if (camps.length && !esEvento && (draftCtx || ban || tiene(/\b(soy|juego|yo voy|voy con|elijo|elegi|pick)\b/) || ROL_EN(pal))) {
      // elementos en orden: rol o campeón
      const items = [];
      for (let k = 0; k < pal.length; k++) {
        const c = camps.find((x) => x.i === k);
        if (c) { items.push({ c }); k = c.j - 1; continue; }
        const w2 = pal[k] + " " + (pal[k + 1] || "");
        const r = ROL_DE[w2] || ROL_DE[pal[k]];
        if (r && !usados.has(k)) { items.push({ r, k }); if (ROL_DE[w2]) k++; }
        else if (/^(soy|juego|elijo|elegi)$/.test(pal[k]) || (pal[k] === "yo" && /^(soy|voy|juego|con)$/.test(pal[k + 1] || ""))) items.push({ yo: true });
      }
      let yoSig = false;
      items.forEach((it, n) => {
        if (it.yo) { yoSig = true; return; }
        if (!it.c) return;
        let rol = null;
        const prev = items[n - 1], next = items[n + 1], next2 = items[n + 2];
        if (next && next.r && !next.uso && (!next2 || !next2.c)) { rol = next.r; next.uso = true; }
        else if (prev && prev.r && !prev.uso) { rol = prev.r; prev.uso = true; }
        else if (next && next.r && !next.uso) { rol = next.r; next.uso = true; }
        const id = it.c.id;
        if (ban) acciones.push(A("ban", { campeon: id }));
        else if (yoSig) { acciones.push(A("yo", { campeon: id, rol })); yoSig = false; }
        else acciones.push(A(lado === "rival" ? "rival" : "aliado", { campeon: id, rol, lado }));
      });
    }
    // rol propio sin campeón: "yo voy top"
    if (!camps.length && tiene(/\b(yo voy|voy|juego|soy|me toco|me salio|toco|mi rol|mi linea)\b/) && ROL_EN(pal) && !tiene(/\b(mataron|mato|murio|cayo)\b/)) acciones.push(A("mi_rol", { rol: ROL_EN(pal) }));

    // palabras que parecen nombres y no se entendieron (para preguntar a Claude)
    if (draftCtx) pal.forEach((w, k) => { if (!usados.has(k) && w.length >= 4 && !NO_CAMPEON.has(w) && !ROL_DE[w] && !/^(equipo|contrario|llevan|eligio|eligieron|tienen|soporte|jungla|rivales?|enemigos?|aliados?|nosotros|ellos|otro|banearon|tambien|nuestro)$/.test(w)) dudas.push(w); });
    return { lado, draft: draftCtx, acciones, dudas };
  }
  function ROL_EN(pal) {
    for (let k = 0; k < pal.length; k++) { const r = ROL_DE[pal[k] + " " + (pal[k + 1] || "")] || ROL_DE[pal[k]]; if (r) return r; }
    return null;
  }

  window.INTERPRETE = { interpretar, campeonesEn, vida, tiempo, numeros, duracion, retrasoEn, tiempoPartida, ROL_DE, SUM_DE };
})();
