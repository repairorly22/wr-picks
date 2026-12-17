// Recomendador: convierte duelos simulados en puntuaciones, estilo de juego y first pick.
(function () {
  "use strict";
  // pesos: más a la fase de línea (nivel 1-5). Medido contra cruces reales: acierta el ganador 66 % (antes 63 %)
  const FASES = [
    { k: "n1", n: "Nv1", nivel: 1, objs: 0, w: 0.2 },
    { k: "n2", n: "Nv2", nivel: 2, objs: 0, w: 0.2 },
    { k: "n3", n: "Nv3", nivel: 3, objs: 0, w: 0.2 },
    { k: "n5", n: "Nv5", nivel: 5, objs: 0, w: 0.2 },
    { k: "o1", n: "1 obj", nivel: 7, objs: 1, w: 0.1 },
    { k: "o2", n: "2 obj", nivel: 10, objs: 2, w: 0.05 },
    { k: "o3", n: "3 obj", nivel: 13, objs: 3, w: 0.05 },
  ];
  const BLK = FASES.length + 1; // caracteres por duelo en la matriz: una por fase + castigo
  const BONUS = { dominado: 6, meta: 2, counter: 5 };
  // Counters conocidos de Wild Rift (wildriftfire), de la línea actual: ¿a es counter de b? 1 sí, -1 b es counter de a, 0 nada
  function counterConocido(a, b) {
    const todo = (window.RUNAS && window.RUNAS.counters) || {}, c = todo[linea] || {};
    if ((c[b] || []).includes(a)) return 1;
    if ((c[a] || []).includes(b)) return -1;
    return 0;
  }
  // Alfabeto seguro para codificar puntuaciones en un carácter (90 niveles).
  const ALFA = (() => { let s = ""; for (let c = 35; c <= 126; c++) if (c !== 92 && c !== 96) s += String.fromCharCode(c); return s; })();
  const cod = (s) => ALFA[Math.max(0, Math.min(89, Math.round((s + 1) * 44.5)))];
  const dec = (ch) => ALFA.indexOf(ch) / 44.5 - 1;

  // Líneas: b = barón, m = central (Mid), a = dragón (ADC), j = jungla, s = support. Cada campeón trae en "l" las líneas que juega.
  // En jungla el duelo es la pelea 1v1 entre junglas; en support, el intercambio entre supports.
  const LINEAS = { b: "Barón", j: "Jungla", m: "Mid", a: "ADC", s: "Support" };
  let linea = "b";
  const setLinea = (l) => { if (LINEAS[l]) { linea = l; window.MOTOR.linea = l; } };
  const getLinea = () => linea;
  const ids = (l) => Object.keys(window.ESTADISTICAS.campeones)
    .filter((id) => window.HAB[id] && (window.ESTADISTICAS.campeones[id].l || "b").includes(l || linea));
  const todosIds = () => Object.keys(window.ESTADISTICAS.campeones).filter((id) => window.HAB[id]);
  const nombre = (id) => window.ESTADISTICAS.campeones[id].n;

  let firmaCache = null;
  function firma() { // cambia si cambian los datos -> invalida la matriz (se calcula una sola vez)
    if (firmaCache) return firmaCache;
    // con campeones editados, la firma es la de los datos oficiales (los editados se recalculan aparte)
    const B = window.MODS_BASE;
    const s = (B ? B.hab : JSON.stringify(window.HAB)) + (B ? B.est : JSON.stringify(window.ESTADISTICAS.campeones)) + JSON.stringify(window.MOTOR.CFG) + (B ? B.runas : JSON.stringify(window.RUNAS || null));
    let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return (firmaCache = (h >>> 0).toString(36));
  }

  // Duelo completo (todas las fases) simulado en vivo
  function dueloVivo(a, b) {
    const M = window.MOTOR;
    const fases = FASES.map((F) => {
      const ai = M.simular(a, b, F.nivel, F.objs, "allin");
      const tr = M.simular(a, b, F.nivel, F.objs, "trade");
      const sA = M.puntuar(ai, "allin"), sT = M.puntuar(tr, "trade");
      return { s: 0.65 * sA + 0.35 * sT, sA, sT, ai, tr };
    });
    const c = window.ESTADISTICAS.campeones;
    let castigo = 1;
    if (c[b].s[13] > c[a].s[13] + 50) castigo = cubeta(fases[2].tr.fueraA);
    return { fases, castigo };
  }
  function cubeta(p) { return p < 0.04 ? 1 : p < 0.09 ? 2 : p < 0.15 ? 3 : p < 0.22 ? 4 : 5; }

  // ---------- matriz precalculada ----------
  // MATRIZ.lineas[l] = { ids, d }: d[a] = cadena con, por cada rival (en orden de ids), BLK caracteres: una por fase + castigo.
  function matrizValida() { const m = window.MATRIZ; return m && m.firma === firma() && m.lineas; }
  function desdeMatriz(a, b) {
    const L = window.MATRIZ.lineas[linea];
    if (!L) return null;
    const j = L.ids.indexOf(b), s = L.d[a];
    if (j < 0 || !s) return null;
    const blk = s.substr(j * BLK, BLK);
    return { s: FASES.map((_, i) => dec(blk[i])), castigo: Number(blk[BLK - 1]) || 1 };
  }
  // Curva de poder de a en la línea l: media de cada fase contra todos los de esa línea (null si no hay matriz)
  const curvaCache = {};
  function curva(a, l) {
    if (!matrizValida()) return null;
    const k = a + ":" + l + ":" + window.MATRIZ.fecha;
    if (curvaCache[k]) return curvaCache[k];
    const L = window.MATRIZ.lineas[l], s = L && L.d[a];
    if (!s) return null;
    const sum = FASES.map(() => 0); let n = 0;
    L.ids.forEach((b, j) => { if (b === a) return; FASES.forEach((_, i) => { sum[i] += dec(s[j * BLK + i]); }); n++; });
    const fs = sum.map((x) => x / Math.max(1, n));
    return (curvaCache[k] = { fs, temprano: (fs[0] + fs[1] + fs[2] + fs[3]) / 4, tarde: (fs[5] + fs[6]) / 2 });
  }
  function filaMatriz(a, lista) {
    let s = "";
    for (const b of lista) {
      if (a === b) { s += cod(0).repeat(FASES.length) + "1"; continue; }
      const r = dueloVivo(a, b);
      s += r.fases.map((f) => cod(f.s)).join("") + String(r.castigo);
    }
    return s;
  }
  // Síncrono (para la herramienta de precálculo)
  function calcularMatriz() {
    const lineas = {};
    const antes = linea;
    for (const l of Object.keys(LINEAS)) { setLinea(l); const lista = ids(l), d = {}; for (const a of lista) d[a] = filaMatriz(a, lista); lineas[l] = { ids: lista, d }; }
    setLinea(antes);
    return { firma: firma(), lineas, fecha: new Date().toISOString().slice(0, 10) };
  }
  async function generarMatriz(progreso) {
    const lineas = {};
    let hechos = 0, total = 0;
    for (const l of Object.keys(LINEAS)) total += ids(l).length;
    const antes = linea;
    for (const l of Object.keys(LINEAS)) {
      setLinea(l);
      const lista = ids(l), d = {};
      for (const a of lista) {
        d[a] = filaMatriz(a, lista); hechos++;
        if (progreso) progreso(hechos / total);
        await new Promise((ok) => setTimeout(ok, 0));
      }
      lineas[l] = { ids: lista, d };
    }
    setLinea(antes);
    window.MATRIZ = { firma: firma(), lineas, fecha: new Date().toISOString().slice(0, 10) };
    try { localStorage.setItem("wr-matriz", JSON.stringify(window.MATRIZ)); } catch (e) {}
    return window.MATRIZ;
  }
  function cargarMatrizGuardada() {
    try { const m = JSON.parse(localStorage.getItem("wr-matriz") || "null"); if (m && m.firma === firma() && m.lineas) window.MATRIZ = m; } catch (e) {}
    if (matrizValida()) { window.MATRIZ_BASE = window.MATRIZ; aplicarParches(); }
  }

  // ---------- campeones editados (Ajustes): recálculo parcial ----------
  // Por cada campeón editado se guarda su fila (él contra todos) y su columna (todos contra él) en cada línea.
  // La matriz en uso = la oficial + estos parches. Solo se recalcula lo que cambió desde el último cálculo.
  const PCLAVE = "wr-parches";
  let parches = (() => { try { return JSON.parse(localStorage.getItem(PCLAVE) || "null"); } catch (e) { return null; } })();
  const bloque = (r) => r.fases.map((f) => cod(f.s)).join("") + String(r.castigo);
  const vacioBlk = () => cod(0).repeat(FASES.length) + "1";
  const marcaMods = (id) => (window.MODS ? window.MODS.datos().t[id] || 0 : 0);
  function aplicarParches() {
    const base = window.MATRIZ_BASE;
    if (!base || base.firma !== firma()) return [];
    if (!parches || parches.firma !== firma()) parches = { firma: firma(), p: {} };
    const editados = window.MODS ? window.MODS.editados().filter((id) => window.HAB[id]) : [];
    if (!editados.length && !Object.keys(parches.p).length) { window.MATRIZ = base; return []; }
    const M = JSON.parse(JSON.stringify(base));
    for (const l of Object.keys(LINEAS)) {
      const L = M.lineas[l]; if (!L) continue;
      const extra = ids(l).filter((id) => !L.ids.includes(id)).sort();
      for (const a of Object.keys(L.d)) L.d[a] += vacioBlk().repeat(extra.length);
      L.ids = L.ids.concat(extra);
      for (const x of extra) L.d[x] = vacioBlk().repeat(L.ids.length);
    }
    const pendientes = [];
    for (const id of editados) {
      const p = parches.p[id];
      if (!p || p.t !== marcaMods(id)) { pendientes.push(id); continue; }
      for (const l of Object.keys(p.lineas)) {
        const L = M.lineas[l], q = p.lineas[l];
        if (!L || q.ids !== L.ids.join()) { pendientes.push(id); break; }
        const j = L.ids.indexOf(id);
        L.d[id] = q.fila;
        for (const b of Object.keys(q.col)) if (L.d[b]) L.d[b] = L.d[b].slice(0, j * BLK) + q.col[b] + L.d[b].slice((j + 1) * BLK);
      }
    }
    for (const id of Object.keys(parches.p)) if (!editados.includes(id)) delete parches.p[id];
    M.fecha = base.fecha + "~" + editados.map(marcaMods).join(".");
    window.MATRIZ = M;
    return [...new Set(pendientes)];
  }
  async function recalcularEditados(progreso) {
    const pend = aplicarParches();
    if (!pend.length) return 0;
    const antes = linea;
    const tareas = [];
    for (const id of pend) for (const l of Object.keys(LINEAS)) if (window.MATRIZ.lineas[l] && window.MATRIZ.lineas[l].ids.includes(id)) tareas.push([id, l]);
    let hechos = 0;
    const total = tareas.reduce((s, [, l]) => s + window.MATRIZ.lineas[l].ids.length, 0) || 1;
    const nuevos = {};
    for (const [id, l] of tareas) {
      setLinea(l);
      const lista = window.MATRIZ.lineas[l].ids;
      let fila = ""; const col = {};
      for (const b of lista) {
        if (b === id) fila += vacioBlk();
        else { fila += bloque(dueloVivo(id, b)); col[b] = bloque(dueloVivo(b, id)); }
        hechos++;
        if (hechos % 3 === 0) { if (progreso) progreso(hechos / total, id); await new Promise((ok) => setTimeout(ok, 0)); }
      }
      (nuevos[id] = nuevos[id] || { t: marcaMods(id), lineas: {} }).lineas[l] = { ids: lista.join(), fila, col };
    }
    setLinea(antes);
    Object.assign(parches.p, nuevos);
    try { localStorage.setItem(PCLAVE, JSON.stringify(parches)); } catch (e) {}
    aplicarParches();
    for (const k of Object.keys(curvaCache)) delete curvaCache[k];
    for (const k of Object.keys(sesgoCache)) delete sesgoCache[k];
    return pend.length;
  }

  // ---------- análisis ----------
  // ---------- calibración con la tier list real ----------
  // El simulador sobrevalora a algunos campeones en todos sus duelos (p. ej. Fiora) e infravalora a otros.
  // sesgo = su media simulada en la línea - la media que le corresponde por su nivel en la tier list de Wild Rift.
  // Se corrige una parte (CAL) del sesgo de cada uno; así manda el enfrentamiento concreto y no el campeón en sí.
  const TV = { "S+": 2, S: 1, A: 0, B: -1, C: -2, D: -2.5 };
  const CAL = 0.8, PASO = 5, FUERA = -1.5; // FUERA: campeón que la tier list no pone en esa línea
  const sesgoCache = {};
  function sesgo(a, l) {
    if (!window.TIERS || !matrizValida()) return 0;
    const k = a + ":" + l + ":" + window.MATRIZ.fecha;
    if (sesgoCache[k] != null) return sesgoCache[k];
    const c = curva(a, l);
    if (!c) return (sesgoCache[k] = 0);
    const media = 50 + 50 * FASES.reduce((s, F, i) => s + F.w * c.fs[i], 0);
    const t = (window.TIERS[l] || {})[a];
    return (sesgoCache[k] = media - (50 + PASO * (t ? TV[t] : FUERA)));
  }
  const tierDe = (a, l) => ((window.TIERS || {})[l || linea] || {})[a] || null;

  function resumen(a, b) {
    const r = matrizValida() ? desdeMatriz(a, b) : null;
    const vivo = r ? null : dueloVivo(a, b);
    const fs = r ? r.s : vivo.fases.map((f) => f.s);
    const castigo = r ? r.castigo : vivo.castigo;
    const total = FASES.reduce((acc, F, i) => acc + F.w * fs[i], 0);
    const bruto = 50 + 50 * total;
    const puntos = Math.round(Math.max(0, Math.min(100, bruto - CAL * (sesgo(a, linea) - sesgo(b, linea)))));
    return { a, b, fs, castigo, total, bruto: Math.round(bruto), puntos, estilo: estilo(fs, castigo, a, b) };
  }
  function estilo(fs, castigo, a, b) {
    const temprano = (fs[0] + fs[1] + fs[2] + fs[3]) / 4, tarde = (fs[5] + fs[6]) / 2, medio = fs[4];
    const c = window.ESTADISTICAS.campeones;
    const masAlcance = c[a].s[13] > c[b].s[13] + 50;
    const avisos = [];
    let tipo, texto;
    const desde = FASES.slice(0, 4).find((F, i) => fs[i] > 0.3);
    if (temprano >= 0.3) { tipo = "AGRESIVO"; texto = `All-in desde ${desde ? desde.n : "el inicio"}: no le dejes farmear.`; }
    else if (masAlcance && temprano > 0) { tipo = "HOSTIGAR"; texto = "Castígale desde lejos y niégale oro; entra cuando esté bajo."; }
    else if (temprano > 0.1) { tipo = "PRESIONAR"; texto = "Ganas los intercambios: pelea cuando tengas las habilidades listas."; }
    else if (temprano < -0.1 && (medio > 0.15 || tarde > 0.15)) { tipo = "ESCALAR"; texto = "Aguanta la línea y farmea; ganas a partir de objetos."; }
    else if (Math.abs(temprano) <= 0.1) { tipo = "PAREJO"; texto = "Duelo igualado: juega a sus enfriamientos."; }
    else { tipo = "EVITAR"; texto = "Pierdes los duelos: juega seguro bajo torre."; }
    if (temprano > 0.15 && tarde < -0.1) avisos.push("Con 2-3 objetos te gana: cierra la ventaja antes.");
    if (castigo >= 4) avisos.push(`Su alcance te castiga mucho (${castigo}/5).`);
    return { tipo, texto, avisos };
  }

  function prefs() {
    try { return JSON.parse(localStorage.getItem("wr-prefs") || "{}"); } catch (e) { return prefsMem || {}; }
  }
  let prefsMem = null; // respaldo si el navegador no deja guardar
  function guardarPrefs(p) { prefsMem = p; try { localStorage.setItem("wr-prefs", JSON.stringify(p)); } catch (e) {} }

  function recomendar(rival, opciones) {
    const p = prefs(), dom = new Set(p.dominados || []), meta = new Set(p.meta || []);
    const lista = ids().filter((a) => a !== rival && (!opciones || !opciones.soloMios || dom.has(a)));
    return lista.map((a) => {
      const r = resumen(a, rival);
      r.counter = counterConocido(a, rival);
      r.bonus = (dom.has(a) ? BONUS.dominado : 0) + (meta.has(a) ? BONUS.meta : 0) + r.counter * BONUS.counter;
      r.final = r.puntos + r.bonus;
      r.dominado = dom.has(a);
      return r;
    }).sort((x, y) => y.final - x.final);
  }

  // First pick: rendimiento medio contra todos + peso de sus peores duelos.
  function firstPick(opciones) {
    const p = prefs(), dom = new Set(p.dominados || []), meta = new Set(p.meta || []);
    const todos = ids();
    const metaPeso = (b) => (meta.size ? (meta.has(b) ? 2 : 1) : 1);
    return todos.filter((a) => !opciones || !opciones.soloMios || dom.has(a)).map((a) => {
      const res = todos.filter((b) => b !== a).map((b) => resumen(a, b));
      let sum = 0, pes = 0;
      for (const r of res) { const w = metaPeso(r.b); sum += r.puntos * w; pes += w; }
      const media = sum / pes;
      const peores = res.slice().sort((x, y) => x.puntos - y.puntos);
      const peor5 = peores.slice(0, 5).reduce((s, r) => s + r.puntos, 0) / 5;
      const nota = Math.round(0.65 * media + 0.35 * peor5);
      const bonus = (dom.has(a) ? BONUS.dominado : 0);
      return { a, media: Math.round(media), peor5: Math.round(peor5), nota, final: nota + bonus, dominado: dom.has(a), peores: peores.slice(0, 3).map((r) => r.b), ganaA: res.filter((r) => r.puntos >= 60).length };
    }).sort((x, y) => y.final - x.final);
  }

  window.RECO = { FASES, BONUS, LINEAS, setLinea, getLinea, todosIds, calcularMatriz, curva, sesgo, tierDe, ids, nombre, firma, dueloVivo, resumen, recomendar, firstPick, generarMatriz, matrizValida, cargarMatrizGuardada, aplicarParches, recalcularEditados, prefs, guardarPrefs };
})();
