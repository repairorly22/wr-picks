// Asistente de partida por voz. Te guía por fases: draft (te pregunta tu rol y cuándo eliges, y te recomienda 3 picks
// con cada pick que le dices), carga (minuto y runas) y partida (tú le das los datos que ves —hechizos, muertes, bases,
// torres, objetos, tiempos— y él te avisa, te pregunta lo que más impacta y te recomienda). Al final, el resultado.
// No lee el juego: todo lo que sabe se lo dices tú (voz, texto o botones).
(function () {
  "use strict";
  const R = window.RECO, M = window.MOTOR, UI = window.UI, EQ = window.EQUIPO, I = window.INTERPRETE, V = window.VOZ, C = window.CLAUDE;
  const $ = (s) => document.querySelector(s);
  const E = () => window.ESTADISTICAS;
  const nom = (id) => (id && E().campeones[id] ? R.nombre(id) : "?");
  const LIN = ["b", "j", "m", "a", "s"], LN = { b: "Top", j: "Jungla", m: "Mid", a: "ADC", s: "Soporte" };
  const MINI = /mini/.test(location.hash);
  const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") || d; } catch (e) { return d; } };
  const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  const ahora = () => Date.now();
  const sinAc = (t) => window.BUSCAR.sinAcentos(t || "");

  // ---------- preferencias ----------
  // tiempos [primera aparición, reaparición] en segundos del reloj del juego (editables: cambian con los parches)
  const TIEMPOS = { dragon: [360, 240], heraldo: [360, 0], baron: [660, 300], anciano: [0, 360] };
  const TN = { dragon: "Dragón", heraldo: "Heraldo", baron: "Barón", anciano: "Dragón anciano" };
  let pref = Object.assign({ hablar: false, hechizos: true, avisos: true, retraso: 5, tiempos: TIEMPOS }, leer("wr-asis", {}));
  pref.tiempos = Object.assign({}, TIEMPOS, pref.tiempos || {});
  const guardarPref = () => escribir("wr-asis", pref);
  if (!pref.sinVoz2) { pref.hablar = false; pref.sinVoz2 = 1; guardarPref(); }

  // ---------- estado de la partida ----------
  const nuevo = (fase) => ({ v: 2, rev: (typeof S !== "undefined" && S && S.rev) || 0, fase: fase || "inicio", yo: null, rol: R.getLinea(), rolOk: false, orden: null, ali: {}, riv: [], bans: [], t0: null,
    sums: {}, ultis: {}, muertos: {}, muertosAli: {}, bases: {}, items: {}, runas: {}, obj: {}, drag: { aliado: 0, rival: 0 }, torres: { aliado: 0, rival: 0 },
    kills: { aliado: 0, rival: 0 }, oroEq: null, yoEst: {}, rivEst: {}, visto: {}, falta: {}, avisados: {}, cola: [], pend: null, chat: [], eventos: [],
    creada: ahora(), ultAviso: 0, semaforo: null });
  let S = leer("wr-partida", null);
  if (!S || S.v !== 2) S = Object.assign(nuevo(), S && S.v === 1 ? { ali: S.ali, riv: S.riv, yo: S.yo, rol: S.rol, chat: S.chat || [] } : {});
  function guardar() { S.rev = (S.rev || 0) + 1; escribir("wr-partida", S); }
  function sincronizar() { const x = leer("wr-partida", null); if (x && x.v === 2 && (x.rev || 0) > (S.rev || 0)) S = x; }
  const reloj = () => (S.t0 ? (ahora() - S.t0) / 1000 : null);

  // ---------- aprendizaje: lo que Claude interpreta y decide queda guardado en el teléfono ----------
  const META_PARTIDAS = 4;
  const aprende = () => Object.assign({ frases: {}, decisiones: [], partidas: 0 }, leer("wr-aprende", {}));
  const normF = (t) => sinAc(t).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  function aprenderFrase(texto, acciones) {
    const k = normF(texto); if (!k || k.length > 140 || !acciones.length) return;
    if (acciones.some((a) => ["respuesta", "reloj", "objetivo_hora", "objetivo_en"].includes(a.tipo))) return; // dependen del momento
    const a = aprende(); a.frases[k] = acciones;
    const ks = Object.keys(a.frases); if (ks.length > 800) for (const x of ks.slice(0, ks.length - 800)) delete a.frases[x];
    escribir("wr-aprende", a);
  }
  function aprenderDecision(o) { const a = aprende(); a.decisiones.push(Object.assign({ fecha: new Date().toISOString(), reloj: reloj() != null ? Math.round(reloj()) : null, yo: S.yo, rival: rivalDeLinea() }, o)); a.decisiones = a.decisiones.slice(-500); escribir("wr-aprende", a); }

  // ---------- registro y métricas ----------
  function archivar(resultado) {
    if (!S.chat.length && !S.yo) return;
    if (S.eventos.some((e) => e.fuente === "claude")) {
      const a = aprende(); a.partidas++; escribir("wr-aprende", a);
      if (a.partidas === META_PARTIDAS) setTimeout(() => decir(`Ya van ${META_PARTIDAS} partidas con Claude. El intérprete local ya conoce tus frases; si quieres probarlo solo, apaga "Claude principal" en ⚙.`, { callado: true }), 1500);
    }
    const reg = leer("wr-registro", []);
    reg.push({ fecha: new Date(S.creada).toISOString(), yo: S.yo, rol: S.rol, rival: rivalDeLinea(), orden: S.orden, ali: S.ali, riv: S.riv, bans: S.bans, resultado: resultado || null,
      duracion: reloj(), kills: S.kills, torres: S.torres, dragones: S.drag, oroEq: S.oroEq, chat: S.chat, eventos: S.eventos });
    escribir("wr-registro", reg.slice(-40));
  }
  const evento = (tipo, datos) => { S.eventos.push(Object.assign({ t: reloj() != null ? Math.round(reloj()) : null, h: ahora(), tipo }, datos || {})); if (S.eventos.length > 500) S.eventos.shift(); };

  // ---------- líneas ----------
  function asignacion() {
    if (!S.riv.length) return { porLinea: {}, picks: [], candidatos: {} };
    return EQ.asignarLineas(S.riv.map((r) => ({ id: r.id, l: r.l || undefined })));
  }
  const rivalesPorLinea = () => asignacion().porLinea;
  function rivalDeLinea() { return asignacion().porLinea[S.rol] || null; }
  function aliadosPorLinea() { const o = Object.assign({}, S.ali); if (S.yo) o[S.rol] = S.yo; return o; }
  const esAliado = (id) => id && (id === S.yo || Object.values(S.ali).includes(id));
  const esRival = (id) => id && S.riv.some((r) => r.id === id);
  function fijarLinea() { if (S.rol && S.rol !== R.getLinea()) { const b = document.querySelector(`#lineas button[data-l="${S.rol}"]`); if (b) b.click(); else R.setLinea(S.rol); } }
  // pasa el draft a la pestaña Draft (y la línea propia a la app)
  function volcarDraft() {
    fijarLinea();
    const ali = Object.assign({}, S.ali); delete ali[S.rol];
    UI.draft.set({ ali, rivs: S.riv.map((r) => (r.l ? { id: r.id, l: r.l, fija: true } : { id: r.id })) });
  }

  // ---------- estimaciones ----------
  function nivelPorTiempo(t) {
    if (t == null) return null;
    const xp = Math.max(0, t - 15) * M.CFGL.xpSeg * 1.2;
    let n = 1; while (n < 15 && xp >= M.CFGL.xp[n]) n++;
    return n;
  }
  const reciente = (h, seg) => h && ahora() - h < seg * 1000;
  function miNivel() { const t = reloj(); if (S.yoEst.nivel && reciente(S.yoEst.nivelH, 300)) return Math.min(15, S.yoEst.nivel + (t != null && S.yoEst.nivelT != null ? Math.floor(Math.max(0, t - S.yoEst.nivelT) / 75) : 0)); return nivelPorTiempo(t) || 6; }
  function nivelRival(id) {
    const r = S.rivEst[id] || {}, t = reloj();
    if (r.nivel && reciente(r.nivelH, 300)) return Math.min(15, r.nivel + (t != null && r.nivelT != null ? Math.floor(Math.max(0, t - r.nivelT) / 75) : 0));
    return nivelPorTiempo(t) || miNivel();
  }
  function buildDe(id, mia) {
    const c = E().campeones[id];
    const b = mia && window.MODS && window.MODS.build(id);
    if (b) return b.filter(Boolean);
    return [c.botas].concat(c.objs || []);
  }
  // objetos aproximados según el minuto; los que dijiste que ya tiene el rival cuentan como hechos
  function objetosPorTiempo(id, mia) {
    const t = reloj(); if (t == null) return [];
    const ya = (!mia && S.items[id]) || [];
    let oro = Math.max(0, (t - 60) * 6.4) - ya.length * M.CFGL.costeObj * 0.9;
    if (!mia && S.oroEq === "abajo") oro *= 1.15; else if (!mia && S.oroEq === "arriba") oro *= 0.88;
    const l = buildDe(id, mia).filter((o) => !ya.includes(o)), botas = l.filter((o) => M.BOTAS.has(o)), resto = l.filter((o) => !M.BOTAS.has(o));
    const orden = resto.slice(0, 1).concat(botas.slice(0, 1), resto.slice(1));
    const out = ya.slice();
    for (const o of orden) {
      const coste = M.BOTAS.has(o) ? M.CFGL.costeBotas : M.CFGL.costeObj;
      if (oro >= coste) { out.push(o); oro -= coste; }
      else { if (oro > 300) out.push({ n: o, f: M.CFGL.compEf * oro / coste }); break; }
    }
    return out;
  }
  function tReaparicion(nivel, t) {
    const base = 4 + 2.6 * nivel;
    const extra = t && t > 720 ? Math.min(0.15, (t - 720) / 60 * 0.015) : 0;
    return base * (1 + extra);
  }
  const sinSumRival = (id) => Object.entries(S.sums[id] || {}).filter(([, h]) => h > ahora()).map(([k]) => k);
  const NH = { Flash: "Destello", Ignite: "Ignición", Ghost: "Fantasmal", Exhaust: "Extenuación", Barrier: "Barrera", Heal: "Curar", Cleanse: "Limpiar", Teleport: "Teleportar", Smite: "Golpe" };
  const RUNA_ES = { Conqueror: "Conquistador", Electrocute: "Electrocutar", "Fleet Footwork": "Pies veloces", "Grasp of the Undying": "Garras del inmortal", "Lethal Tempo": "Ritmo letal",
    "Arcane Comet": "Cometa arcano", "Summon Aery": "Invocar a Aery", "Phase Rush": "Fase arrolladora", "Dark Harvest": "Cosecha oscura", "First Strike": "Primer golpe",
    Aftershock: "Réplica", "Glacial Augment": "Aumento glacial", Guardian: "Guardián", "Hail of Blades": "Lluvia de cuchillas", "Kraken Slayer": "Asesino de krakens" };
  function cdUlti(id) { const R0 = (window.HAB[id] || {}).R; const cd = R0 && R0.cd; const n = id === S.yo ? miNivel() : nivelRival(id); return Array.isArray(cd) ? cd[n >= 11 ? (n >= 15 ? 2 : 1) : 0] || cd[0] : cd || 90; }
  function quitarDeTodo(c) { for (const l of Object.keys(S.ali)) if (S.ali[l] === c) delete S.ali[l]; S.riv = S.riv.filter((r) => r.id !== c); if (S.yo === c) S.yo = null; }
  function iniciarObjetivos() {
    const t = reloj();
    for (const o of ["dragon", "heraldo", "baron"]) if (!S.obj[o] || (S.obj[o].auto && S.obj[o].sale !== pref.tiempos[o][0])) S.obj[o] = { sale: pref.tiempos[o][0], auto: true };
    if (t != null && t > pref.tiempos.baron[0] && S.obj.heraldo && S.obj.heraldo.auto) S.obj.heraldo = { sale: null };
  }
  // momento real de un dato que dices tarde: por defecto unos segundos antes de que lo digas
  const retrasoDe = (a) => (a.valor != null && ["hechizo_rival", "ulti_rival", "muere_rival", "rival_base", "muere_aliado"].includes(a.tipo) ? a.valor : pref.retraso);

  // ---------- recomendaciones del draft ----------
  function recomendados(n) {
    fijarLinea();
    const ali = Object.assign({}, S.ali); delete ali[S.rol];
    const a = asignacion(), rivL = Object.assign({}, a.porLinea);
    const cand = a.candidatos && a.candidatos[S.rol];
    const opc = cand && cand.length > 1 ? { candidatos: cand } : null;
    if (opc) delete rivL[S.rol];
    const bans = new Set(S.bans);
    return EQ.draft(ali, rivL, opc).filter((x) => !bans.has(x.a) && !esRival(x.a)).slice(0, n || 3);
  }
  const motivoCorto = (r) => { const m = (r.mot || []).filter((x) => x[0] === "+").map((x) => x[1]); return m.length ? m.slice(0, 2).join(", ").toLowerCase() : r.conRival ? "buen duelo" : "seguro a ciegas"; };
  function textoRecomendados() {
    const rs = recomendados(3);
    if (!rs.length) return { txt: "", ops: [] };
    const ctx = S.orden === "primero" && !S.riv.length ? "Eres primer pick: elige algo seguro a ciegas." : S.riv.length ? `Con ${S.riv.length} rival${S.riv.length > 1 ? "es" : ""} a la vista.` : "";
    return { txt: `Para ${LN[S.rol]} te recomiendo: ` + rs.map((r, i) => `${i + 1}) ${nom(r.a)} (${motivoCorto(r)})`).join("; ") + ". " + ctx, ops: rs.map((r) => nom(r.a)) };
  }

  // ---------- cola de preguntas ----------
  // cada pregunta: { clave, texto, opciones, meta, h, dura (s) }; la primera es la que se contesta ahora
  function encolar(p, primero) {
    const k = p.clave + "|" + JSON.stringify(p.meta || {});
    if (S.cola.some((x) => x.clave + "|" + JSON.stringify(x.meta || {}) === k)) return;
    const q = Object.assign({ h: ahora(), dura: S.fase === "partida" ? (p.def ? 9 : 20) : 0, meta: {} }, p);
    if (primero) S.cola.unshift(q); else S.cola.push(q);
    S.pend = S.cola[0];
  }
  // quita la pregunta p (por defecto la primera) si sigue en la cola
  function quitarPendiente(p) { const i = p ? S.cola.indexOf(p) : 0; if (i >= 0) S.cola.splice(i, 1); S.pend = S.cola[0] || null; if (S.pend) S.pend.h = ahora(); }
  const restante = (q) => (q && q.dura ? Math.max(0, Math.ceil(q.dura - (ahora() - q.h) / 1000)) : 0);
  function limpiarCola(claves) { S.cola = S.cola.filter((q) => !claves.includes(q.clave)); S.pend = S.cola[0] || null; }

  // ---------- aplicar acciones ----------
  function aplicar(a, salida) {
    const t = reloj(), c = a.campeon, txt = a.texto;
    const idRival = () => c || (a.rol && rivalesPorLinea()[a.rol]) || rivalDeLinea();
    if (S.fase === "inicio" && ["aliado", "rival", "yo", "ban", "mi_rol", "orden_pick"].includes(a.tipo)) S.fase = "draft";
    if (S.fase !== "partida" && t == null && ["hechizo_rival", "ulti_rival", "muere_rival", "muero", "rival_base", "torre", "objetivo", "muere_aliado"].includes(a.tipo)) salida.sinReloj = true;
    switch (a.tipo) {
      case "aliado": {
        if (!c) break;
        const yaRival = S.riv.find((r) => r.id === c);
        if (yaRival && a.lado !== "aliado") { if (a.rol) { for (const r of S.riv) if (r.l === a.rol) r.l = null; yaRival.l = a.rol; } salida.draft = true; break; }
        if (S.yo === c && a.lado !== "aliado") { if (a.rol) S.rol = a.rol; salida.draft = true; break; }
        quitarDeTodo(c);
        let rol = a.rol;
        if (!rol) { const libres = LIN.filter((l) => !S.ali[l] && l !== S.rol); rol = libres.sort((x, y) => (R.tierDe(c, y) ? 1 : 0) - (R.tierDe(c, x) ? 1 : 0))[0] || libres[0] || "b"; }
        if (rol === S.rol && S.rolOk) { S.yo = c; salida.yoElegido = true; } else S.ali[rol] = c;
        salida.draft = true; evento("aliado", { c, rol }); break;
      }
      case "rival": {
        if (!c) break;
        const ya = S.riv.find((r) => r.id === c);
        if (ya) { if (a.rol) { for (const r of S.riv) if (r.l === a.rol) r.l = null; ya.l = a.rol; salida.draft = true; } break; }
        quitarDeTodo(c);
        if (S.riv.length >= 5) S.riv.shift();
        S.riv.push({ id: c, l: a.rol || null }); salida.draft = true; evento("rival", { c }); break;
      }
      case "yo": {
        if (!c) break;
        const rolPrevio = Object.keys(S.ali).find((l) => S.ali[l] === c);
        quitarDeTodo(c);
        S.yo = c; if (a.rol || rolPrevio) S.rol = a.rol || rolPrevio; S.rolOk = true;
        salida.draft = true; salida.yoElegido = true; evento("yo", { c }); break;
      }
      case "mi_rol": if (a.rol) { const antes = S.ali[a.rol]; S.rol = a.rol; S.rolOk = true; if (antes && !S.yo) S.yo = antes; delete S.ali[a.rol]; limpiarCola(["rol"]); salida.draft = true; } break;
      case "orden_pick": if (txt) { S.orden = /prim/.test(txt) ? "primero" : /ult/.test(txt) ? "ultimo" : "medio"; limpiarCola(["orden"]); salida.draft = true; } break;
      case "ban": if (c && !S.bans.includes(c)) { S.bans.push(c); salida.txt.push("Ban: " + nom(c) + "."); salida.draft = true; } break;
      case "quitar": if (c) { quitarDeTodo(c); salida.draft = true; } break;
      case "inicio": empezarReloj(0, salida); break;
      case "reloj": if (a.valor != null) empezarReloj(a.valor, salida); break;
      case "nueva": archivar(txt || null); S = nuevo("draft"); salida.txt.push(txt === "remake" ? "Remake: partida nueva." : "Partida nueva."); salida.draft = true; salida.nueva = true; break;
      case "fin": terminar(txt, salida); break;
      case "hechizo_rival": {
        const id = idRival(); if (!id) break;
        const h = txt || "Flash", cd = (M.SUMCD[h] || 150) * 1000, at = ahora() - retrasoDe(a) * 1000 + cd;
        (S.sums[id] = S.sums[id] || {})[h] = at;
        salida.txt.push(`${nom(id)} sin ${NH[h] || h} ${t != null ? "hasta " + mmss(t + (at - ahora()) / 1000) : "unos " + Math.round((at - ahora()) / 1000) + " s"}.`);
        if (id === rivalDeLinea() && h === "Flash") salida.consejo = salida.consejo || "sinflash";
        evento("hechizo_rival", { c: id, h }); break;
      }
      case "hechizo_rival_listo": { const id = idRival(); if (id && S.sums[id]) delete S.sums[id][txt || "Flash"]; break; }
      case "hechizo_mio": S.yoEst.sinFlash = ahora() + (M.SUMCD[txt || "Flash"] || 150) * 1000; salida.txt.push("Anotado: sin " + (NH[txt] || "Destello") + "."); break;
      case "ulti_rival": { const id = idRival(); if (!id) break; const cdR = cdUlti(id); S.ultis[id] = ahora() - retrasoDe(a) * 1000 + cdR * 1000; salida.txt.push(`${nom(id)} sin ulti ~${Math.round(cdR - retrasoDe(a))} s.`); evento("ulti_rival", { c: id }); break; }
      case "ulti_rival_lista": { const id = idRival(); if (id) { delete S.ultis[id]; const r = (S.rivEst[id] = S.rivEst[id] || {}); if ((r.nivel || 0) < 6) Object.assign(r, { nivel: 6, nivelH: ahora(), nivelT: t }); } break; }
      case "ulti_mia": if (S.yo) S.yoEst.sinUlti = ahora() + cdUlti(S.yo) * 1000; break;
      case "ulti_mia_lista": delete S.yoEst.sinUlti; break;
      case "muere_rival": {
        const id = idRival(); if (!id) break;
        const s = tReaparicion(nivelRival(id), t) - retrasoDe(a);
        S.muertos[id] = ahora() + Math.max(3, s) * 1000; delete S.falta[id]; S.kills.aliado++;
        salida.txt.push(`${nom(id)} muerto ~${Math.round(Math.max(3, s))} s.`);
        salida.tras = { tipo: id === rivalDeLinea() ? "mate" : "muerte_rival", id };
        evento("muere_rival", { c: id }); break;
      }
      case "muere_aliado": {
        const id = c || (a.rol && aliadosPorLinea()[a.rol]); const s = tReaparicion(nivelPorTiempo(t) || 6, t) - retrasoDe(a);
        if (id) S.muertosAli[id] = ahora() + Math.max(3, s) * 1000;
        S.kills.rival++;
        salida.txt.push(`${id ? nom(id) : "Un aliado"} muerto ~${Math.round(Math.max(3, s))} s.`); salida.tras = { tipo: "muere_aliado", id };
        evento("muere_aliado", { c: id }); break;
      }
      case "muero": {
        const s = tReaparicion(miNivel(), t);
        S.yoEst.muerto = ahora() + s * 1000; S.kills.rival++;
        salida.txt.push("Revives en ~" + Math.round(s) + " s."); salida.tras = { tipo: "muero", id: c || rivalDeLinea() }; evento("muero", { c }); break;
      }
      case "volvio": { const id = idRival(); if (id) { delete S.muertos[id]; delete S.falta[id]; delete S.bases[id]; } break; }
      case "falta": { const id = idRival(); if (id) { S.falta[id] = ahora(); salida.txt.push(`Ojo: ${nom(id)} no está en su línea. Cuidado con gank o rotación.`); evento("falta", { c: id }); } break; }
      case "rival_base": {
        const id = idRival(); if (!id) break;
        S.bases[id] = ahora() - retrasoDe(a) * 1000; delete S.falta[id];
        // vuelve con un objeto más (o una parte)
        salida.tras = { tipo: "rival_base", id }; evento("rival_base", { c: id }); break;
      }
      case "visto": {
        const id = c || (a.rol === "j" ? rivalesPorLinea().j : null) || "jungla";
        const clave = id === rivalesPorLinea().j ? "jungla" : id;
        S.visto[clave] = { donde: txt || "mi_linea", h: ahora(), t }; delete S.falta[id];
        if (clave === "jungla") salida.txt.push(textoJungla(txt || "mi_linea"));
        if (txt === "mi_linea" || a.texto === "gank") salida.tras = salida.tras || { tipo: "gank" };
        evento("visto", { c: id, donde: txt }); break;
      }
      case "objetivo": {
        const o = txt || "dragon";
        if (o === "dragon") { const lado = a.lado || "aliado"; S.drag[lado] = (S.drag[lado] || 0) + 1; }
        const rs = (pref.tiempos[o] || [0, 300])[1];
        S.obj[o] = { sale: rs && t != null ? t + rs : null };
        if (o === "heraldo") S.obj.heraldo.sale = null;
        if (o === "dragon" && (S.drag.aliado >= 4 || S.drag.rival >= 4)) { S.obj.dragon.sale = null; S.obj.anciano = { sale: t != null ? t + pref.tiempos.anciano[1] : null }; }
        salida.txt.push(`${TN[o]} ${a.lado === "rival" ? "para ellos" : a.lado === "aliado" ? "para tu equipo" : "tomado"}.` + (S.obj[o].sale ? ` Vuelve ~${mmss(S.obj[o].sale)}.` : ""));
        salida.tras = salida.tras || { tipo: "objetivo", o, lado: a.lado };
        evento("objetivo", { o, lado: a.lado }); break;
      }
      case "objetivo_hora": if (txt && a.valor != null) { S.obj[txt] = { sale: a.valor }; salida.txt.push(`${TN[txt]} a las ${mmss(a.valor)}.`); } break;
      case "objetivo_en": if (txt && a.valor != null) {
        if (t == null) { S.obj[txt] = { saleH: ahora() + a.valor * 1000 }; salida.txt.push(`${TN[txt]} en ${mmss(a.valor)}.`); }
        else { S.obj[txt] = { sale: t + a.valor }; salida.txt.push(`${TN[txt]} a las ${mmss(t + a.valor)} (en ${mmss(a.valor)}).`); }
        break;
      }
      case "torre": {
        const nuestra = a.lado === "aliado"; S.torres[nuestra ? "aliado" : "rival"]++;
        salida.tras = salida.tras || { tipo: "torre", nuestra }; evento("torre", { lado: a.lado }); break;
      }
      case "item_rival": {
        const id = idRival(), it = buscarObjeto(txt); if (!id || !it) { if (txt) salida.txt.push(`No reconocí el objeto "${txt}".`); break; }
        const l = (S.items[id] = S.items[id] || []); if (!l.includes(it)) l.push(it);
        salida.txt.push(`${nom(id)} con ${UI.objN(it)} (${l.length} objeto${l.length > 1 ? "s" : ""}).`);
        salida.tras = salida.tras || { tipo: "item", id, it }; evento("item_rival", { c: id, it }); break;
      }
      case "oro_equipo": { S.oroEq = txt === "arriba" || txt === "abajo" ? txt : "parejo"; S.oroDif = a.valor || null; limpiarCola(["oro_eq"]); salida.tras = salida.tras || { tipo: "oro_eq" }; break; }
      case "runa": { const id = idRival(); if (id && txt) { S.runas[id] = txt; limpiarCola(["runa"]); salida.txt.push(`${nom(id)} con ${txt}.`); } break; }
      case "base": S.yoEst.base = ahora(); salida.tras = salida.tras || { tipo: "base" }; break;
      case "mi_vida": if (a.valor != null) { S.yoEst.vida = a.valor; S.yoEst.vidaH = ahora(); } break;
      case "mi_oro": if (a.valor != null) { S.yoEst.oro = a.valor; S.yoEst.oroH = ahora(); limpiarCola(["oro"]); salida.compra = !salida.pregunta; } break;
      case "mi_nivel": if (a.valor) { S.yoEst.nivel = a.valor; S.yoEst.nivelH = ahora(); S.yoEst.nivelT = t; } break;
      case "rival_vida": { const id = idRival(); if (id && a.valor != null) { (S.rivEst[id] = S.rivEst[id] || {}).vida = a.valor; S.rivEst[id].vidaH = ahora(); } break; }
      case "rival_nivel": { const id = idRival(); if (id && a.valor) Object.assign((S.rivEst[id] = S.rivEst[id] || {}), { nivel: a.valor, nivelH: ahora(), nivelT: t }); break; }
      case "pregunta": salida.pregunta = { q: txt || "que_hago", c }; break;
      case "respuesta": salida.respuesta = txt; break;
    }
  }
  // objeto por nombre (español o inglés, como suene)
  let idxObj = null;
  function buscarObjeto(t) {
    if (!t) return null;
    if (!idxObj) idxObj = Object.keys(E().objetos).map((n) => ({ id: n, nombres: [n, UI.objN(n)] }));
    if (E().objetos[t]) return t;
    return window.BUSCAR.exacto(t, idxObj) || window.BUSCAR.filtrar(t, idxObj)[0] || null;
  }
  function empezarReloj(seg, salida) {
    S.t0 = ahora() - (seg || 0) * 1000; S.fase = "partida";
    for (const [o, x] of Object.entries(S.obj)) if (x && x.saleH) S.obj[o] = { sale: (x.saleH - S.t0) / 1000 };
    iniciarObjetivos(); limpiarCola(["carga", "minuto", "empezar"]);
    salida.txt.push(seg ? `Reloj en ${mmss(seg)}.` : "Reloj en marcha desde 0:00.");
    salida.inicio = true; evento("inicio", { seg });
  }
  function terminar(res, salida) {
    archivar(res); S.fase = "fin"; S.t0 = null; S.cola = []; S.pend = null;
    salida.txt.push(res === "gane" ? "¡Bien jugado! Partida guardada para las métricas." : res === "remake" ? "Remake guardado." : "Guardada para las métricas. La próxima será.");
    salida.fin = true;
  }

  // ---------- consejos ----------
  const limpiar = (h) => String(h).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  function plan(corto) {
    if (!S.yo) return "Dime cuál elegiste para darte el plan.";
    const rv = rivalDeLinea(), out = [];
    if (rv) {
      const r = R.resumen(S.yo, rv), fs = r.fs, tem = (fs[0] + fs[1] + fs[2] + fs[3]) / 4, tar = (fs[5] + fs[6]) / 2;
      const fase = (x) => (x > 0.12 ? "ganas" : x < -0.12 ? "pierdes" : "parejo");
      out.push(`Contra ${nom(rv)}: niveles 1-5 ${fase(tem)}, con 1 objeto ${fase(fs[4])}, con 2-3 objetos ${fase(tar)}.`);
      if (r.estilo && r.estilo.texto) out.push(limpiar(r.estilo.texto));
      if (corto) return out.join(" ");
      if (r.estilo && r.estilo.avisos && r.estilo.avisos.length) out.push("Ojo: " + r.estilo.avisos.map(limpiar).join("; ") + ".");
      const ob = EQ.objetos(S.yo, rv);
      if (ob.cambios && ob.cambios.length) out.push("Build: " + ob.cambios.map((x) => `${x.nuevos.map(UI.objN).join(" + ")} (${x.razon})`).join("; ") + ".");
    }
    const ali = Object.assign({}, S.ali); delete ali[S.rol];
    for (const [tit, h] of EQ.plan(S.yo, ali, rivalesPorLinea(), null).filter((x) => x[0] !== "En línea").slice(0, 3)) out.push(tit + ": " + limpiar(h));
    return out.join(" ");
  }
  function textoJungla(d) {
    const arriba = S.rol === "b", abajo = S.rol === "a" || S.rol === "s";
    if (d === "mi_linea") return "Jungla rival en tu línea: retrocede, no gastes Destello y avisa a tu equipo.";
    const cerca = (d === "arriba" && arriba) || (d === "abajo" && abajo) || (d === "medio" && S.rol === "m");
    return cerca ? `Jungla rival ${d}, cerca de ti: juega seguro unos 30 s.` : `Jungla rival ${d}, lejos de ti: puedes presionar unos 30 s.`;
  }
  // jungla al inicio: si empieza en un lado, suele terminar su ruta en el otro hacia el 3:00 (o ganquear temprano su lado)
  function textoInicioJungla(lado) {
    const miLado = S.rol === "b" ? "arriba" : S.rol === "a" || S.rol === "s" ? "abajo" : null;
    if (!miLado) return `Empezó ${lado}. En mid: cuidado de 2:30 a 3:30, puede pasar por tu línea en cualquier momento.`;
    return lado === miLado
      ? `Empezó ${lado}, de tu lado: puede ganquearte temprano (2:00-2:45). Después estará lejos: ahí presiona.`
      : `Empezó ${lado}: terminará su ruta de tu lado hacia el 3:00. Presiona ahora y juega seguro de 2:45 a 3:30.`;
  }

  // simulación del duelo con lo que se sabe (para "¿peleo?" y el semáforo)
  function duelo(rv) {
    const nA = miNivel(), nB = nivelRival(rv), re = S.rivEst[rv] || {};
    const miVida = reciente(S.yoEst.vidaH, 60) ? S.yoEst.vida : 1, suVida = reciente(re.vidaH, 45) ? re.vida : 1;
    const opA = { nivel: nA, objs: objetosPorTiempo(S.yo, true), hp: miVida, sinSum: S.yoEst.sinFlash > ahora() ? ["Flash"] : [], sinR: S.yoEst.sinUlti > ahora() || nA < 6 && false };
    const opB = { nivel: nB, objs: objetosPorTiempo(rv, false), hp: suVida, sinSum: sinSumRival(rv), sinR: S.ultis[rv] > ahora() };
    const ai = M.simular(S.yo, rv, nA, 0, "allin", null, { A: opA, B: opB });
    const tr = M.simular(S.yo, rv, nA, 0, "trade", null, { A: opA, B: opB });
    return { ai, tr, nA, nB, opA, opB, miVida, suVida };
  }
  function pelea(cId) {
    if (!S.yo) return { txt: "Primero dime cuál elegiste." };
    const rv = cId && cId !== S.yo && esRival(cId) ? cId : rivalDeLinea();
    if (!rv) return { txt: "¿Contra quién? Dime el nombre del rival." };
    if (S.muertos[rv] > ahora()) return { txt: `${nom(rv)} está muerto ${Math.round((S.muertos[rv] - ahora()) / 1000)} s: empuja y quita placas.` };
    const d = duelo(rv), ai = d.ai, pct = (x) => Math.round(x * 100) + "%";
    let v, txt;
    if (ai.bMuere && !ai.aMuere) { v = "si"; txt = `Sí, all-in: lo matas y te queda ~${pct(ai.hpA)}.`; }
    else if (ai.aMuere && !ai.bMuere) { v = "no"; txt = `No: pierdes el all-in (${nom(rv)} queda con ${pct(ai.hpB)}).`; }
    else if (ai.aMuere && ai.bMuere) { v = "parejo"; txt = "Muy parejo: mueren los dos. Solo con ayuda."; }
    else { v = ai.hpA > ai.hpB + 0.15 ? "si" : ai.hpB > ai.hpA + 0.15 ? "no" : "parejo"; txt = v === "si" ? `Te conviene: quedas ${pct(ai.hpA)} contra ${pct(ai.hpB)}.` : v === "no" ? `No te conviene: quedas ${pct(ai.hpA)} contra ${pct(ai.hpB)}.` : "Parejo: ninguno muere."; }
    if (v !== "si" && d.tr.hpA - d.tr.hpB > 0.08) txt += " Un intercambio corto sí te sale bien.";
    const extra = [];
    if (d.opB.sinSum.length) extra.push("él sin " + d.opB.sinSum.map((h) => NH[h] || h).join(" y "));
    if (d.opB.sinR) extra.push("él sin ulti");
    if (d.opA.sinSum.length) extra.push("tú sin Destello");
    if (d.opA.sinR) extra.push("tú sin ulti");
    if (S.items[rv]) extra.push(`él con ${S.items[rv].length} objeto${S.items[rv].length > 1 ? "s" : ""}`);
    txt += ` (nivel ${d.nA} vs ${d.nB}${extra.length ? ", " + extra.join(", ") : ""}${d.miVida < 1 ? ", tú al " + pct(d.miVida) : ""}${d.suVida < 1 ? ", él al " + pct(d.suVida) : ""})`;
    if (S.oroEq === "abajo") txt += " Van abajo de oro: no te arriesgues sin ventaja clara.";
    return { txt, v };
  }
  // semáforo: ¿puedo pelear ahora? (verde / amarillo / rojo), con lo que ya sabe; no pregunta nada
  let semCache = { k: "", h: 0, r: null };
  function semaforo() {
    if (S.fase !== "partida" || !S.yo) return null;
    const rv = rivalDeLinea(); if (!rv) return null;
    if (S.yoEst.muerto > ahora()) return { color: "gris", razon: "Estás muerto" };
    if (S.muertos[rv] > ahora()) return { color: "verde", razon: `${nom(rv)} muerto: empuja` };
    if (S.bases[rv] && ahora() - S.bases[rv] < 25000) return { color: "verde", razon: `${nom(rv)} en base: empuja y quita placas` };
    const k = [miNivel(), nivelRival(rv), sinSumRival(rv).join(), S.ultis[rv] > ahora(), S.yoEst.sinFlash > ahora(), S.yoEst.sinUlti > ahora(), (S.items[rv] || []).length, S.oroEq, reciente(S.yoEst.vidaH, 60) ? S.yoEst.vida : 1, Math.floor((reloj() || 0) / 60)].join("|");
    if (k === semCache.k && semCache.r) return semCache.r;
    const d = duelo(rv), ai = d.ai;
    let p = ai.bMuere && !ai.aMuere ? 2 : ai.aMuere && !ai.bMuere ? -2 : ai.hpA - ai.hpB > 0.15 ? 1 : ai.hpB - ai.hpA > 0.15 ? -1 : 0;
    if (S.oroEq === "abajo") p -= 1; else if (S.oroEq === "arriba") p += 0.5;
    const razones = [];
    if (sinSumRival(rv).includes("Flash")) razones.push("sin Destello");
    if (S.ultis[rv] > ahora()) razones.push("sin ulti");
    if (d.nA !== d.nB) razones.push(`nivel ${d.nA} vs ${d.nB}`);
    const r = { color: p >= 1.5 ? "verde" : p <= -1 ? "rojo" : "amarillo", razon: (p >= 1.5 ? "Puedes pelear" : p <= -1 ? "No pelees" : "Parejo") + (razones.length ? " (" + nom(rv) + " " + razones.join(", ") + ")" : "") };
    semCache = { k, h: ahora(), r };
    return r;
  }
  const RANGOS_ORO = { "menos de 1000": 700, "1000-2000": 1500, "2000-3000": 2500, "mas de 3000": 3300 };
  function compra() {
    if (!S.yo) return { txt: "Dime cuál elegiste primero." };
    const oro = reciente(S.yoEst.oroH, 90) ? S.yoEst.oro : null;
    if (oro == null) return { preguntar: { clave: "oro", texto: "¿Cuánto oro tienes?", opciones: ["Menos de 1000", "1000-2000", "2000-3000", "Más de 3000"], def: "1000-2000" } };
    const hechos = (S.yoEst.compras || []).slice();
    const lista = buildDe(S.yo, true), botas = lista.filter((o) => M.BOTAS.has(o)), resto = lista.filter((o) => !M.BOTAS.has(o));
    const orden = resto.slice(0, 1).concat(botas.slice(0, 1), resto.slice(1));
    const estim = objetosPorTiempo(S.yo, true).filter((x) => typeof x === "string");
    const sig = orden.find((o) => !hechos.includes(o) && !estim.includes(o)) || orden.find((o) => !hechos.includes(o)) || orden[orden.length - 1];
    const coste = M.BOTAS.has(sig) ? M.CFGL.costeBotas : M.CFGL.costeObj;
    let txt = oro >= coste ? `Te alcanza para ${UI.objN(sig)}.` : `Siguiente: ${UI.objN(sig)}. Con ${oro} compra sus componentes (~${Math.round(100 * oro / coste)}%).`;
    const rv = rivalDeLinea();
    const pE = S.riv.length >= 2 ? EQ.perfilEquipo(S.riv.map((r) => r.id)) : rv;
    if (pE) { const ob = EQ.objetos(S.yo, pE); if (ob.cambios && ob.cambios.length) txt += ` Considera ${ob.cambios[0].nuevos.map(UI.objN).join(" + ")} (${ob.cambios[0].razon}).`; }
    return { txt };
  }
  function proximoObjetivo() {
    const t = reloj(); if (t == null) return null;
    let mejor = null;
    for (const [o, x] of Object.entries(S.obj)) if (x && x.sale != null && x.sale > t - 30 && (!mejor || x.sale < mejor.sale)) mejor = { o, sale: x.sale };
    return mejor;
  }
  function objetivo(oleada) {
    const t = reloj();
    if (t == null) return { preguntar: preguntaMinuto() };
    const p = proximoObjetivo();
    if (!p) return { txt: "No hay objetivos pendientes que yo sepa. Si ves un contador, dime \"el dragón aparece en 1:30\"." };
    const falta = p.sale - t, rv = rivalDeLinea(), lado = p.o === "dragon" || p.o === "anciano" ? "abajo" : "arriba";
    const cerca = S.rol === "j" || S.rol === "m" || (lado === "abajo" ? S.rol === "a" || S.rol === "s" : S.rol === "b");
    const rivMuerto = rv && S.muertos[rv] > ahora();
    const out = [`${TN[p.o]} ${falta <= 0 ? "ya está" : "sale en " + mmss(falta)}.`];
    if (S.kills.rival - S.kills.aliado >= 4 || S.oroEq === "abajo") out.push("Van abajo: no lo peleen sin ventaja de números; si lo toman, cambien por torre al otro lado.");
    if (!cerca) out.push(rivMuerto ? `${nom(rv)} muerto: empuja y quita placas mientras tu equipo pelea el objetivo.` : "Queda lejos: empuja tu línea para que tu rival no pueda ir, o usa Teleport si lo tienes.");
    else if (oleada === "no") out.push("Primero empuja tu oleada, luego ve al río y pon visión.");
    else if (oleada === "si" || falta < 30) out.push("Ve ya, pon visión en el río y espera a tu jungla.");
    else return { txt: out.join(" "), preguntar: { clave: "oleada", texto: "¿Tu oleada está empujada?", opciones: ["Sí", "No"], def: "Sí" } };
    return { txt: out.join(" ") };
  }
  function queHago() {
    const rv = rivalDeLinea();
    if (!S.yo) return { txt: "Dime el draft y cuál elegiste, y te voy guiando." };
    if (S.yoEst.muerto > ahora()) return { txt: `Revives en ${Math.round((S.yoEst.muerto - ahora()) / 1000)} s. Compra y mira el mapa.` };
    if (rv && S.muertos[rv] > ahora()) return { txt: `${nom(rv)} muerto ${Math.round((S.muertos[rv] - ahora()) / 1000)} s: empuja la oleada y quita placas.` };
    if (rv && S.bases[rv] && ahora() - S.bases[rv] < 25000) return { txt: `${nom(rv)} en base: empuja y quita placas; vuelve en ~${Math.max(0, 25 - Math.round((ahora() - S.bases[rv]) / 1000))} s.` };
    const p = proximoObjetivo(), t = reloj();
    if (p && t != null && p.sale - t < 50 && p.sale - t > -20) return objetivo();
    const muertosRiv = Object.values(S.muertos).filter((x) => x > ahora()).length, muertosAli = Object.values(S.muertosAli).filter((x) => x > ahora()).length;
    if (muertosRiv - muertosAli >= 2) return { txt: `Van ${muertosRiv} rivales muertos: tomen objetivo o torre ya.` };
    if (muertosAli - muertosRiv >= 2) return { txt: "Tu equipo tiene muertos: no pelees, defiende bajo torre y farmea." };
    if (rv && S.falta[rv] && ahora() - S.falta[rv] < 30000) return { txt: `${nom(rv)} no está: no te adelantes; avisa a tu equipo.` };
    if (rv) { const s = semaforo(); if (s && s.color === "verde") return { txt: s.razon + ". " + (pelea(rv).txt || "") }; }
    if (S.visto.jungla && ahora() - S.visto.jungla.h < 30000) return { txt: textoJungla(S.visto.jungla.donde) };
    if (rv) {
      const fs = R.resumen(S.yo, rv).fs, n = miNivel();
      const x = fs[Math.min(6, n < 3 ? 0 : n < 5 ? 2 : n < 7 ? 3 : n < 9 ? 4 : n < 12 ? 5 : 6)];
      return { txt: x > 0.12 ? `En esta fase ganas a ${nom(rv)}: presiona y pega cuando gaste habilidades.` : x < -0.12 ? `En esta fase ${nom(rv)} te gana: farmea seguro y espera tu siguiente objeto.` : `Fase pareja contra ${nom(rv)}: intercambia cuando falle algo importante.` };
    }
    return { txt: "Farmea y dime lo que veas (Destellos, muertes, bases, dónde está la jungla)." };
  }
  // consejo y preguntas de seguimiento después de un dato
  function seguimiento(tras) {
    const out = [], preg = [];
    const t = reloj(), rv = rivalDeLinea();
    switch (tras.tipo) {
      case "mate": {
        // asume lo más probable y lo avisa: tú corriges
        if (miNivel() >= 6 && S.yo) { S.yoEst.sinUlti = ahora() + cdUlti(S.yo) * 1000; out.push(`Asumo que usaste la ulti (vuelve en ~${Math.round(cdUlti(S.yo))} s).`); }
        preg.push({ clave: "mi_flash", texto: "¿Gastaste Destello?", opciones: ["Sí", "No"], def: "No" });
        preg.push({ clave: "como_quede", texto: "¿Cómo quedaste?", opciones: ["Bien", "Media vida", "Muy bajo"], meta: { id: tras.id }, def: "Media vida" });
        break;
      }
      case "muero": preg.push({ clave: "que_gasto", texto: `¿Qué gastó ${tras.id ? nom(tras.id) : "él"}?`, opciones: ["Destello", "Ulti", "Los dos", "Nada"], meta: { id: tras.id }, def: "Nada" }); out.push("Aprovecha para comprar."); preg.push(compra().preguntar || null); break;
      case "muerte_rival": out.push(`${nom(tras.id)} fuera: ${S.rol === "j" ? "invade o toma objetivo" : "ayuda a presionar su línea o toma un objetivo cercano"}.`); break;
      case "muere_aliado": {
        const l = tras.id && Object.keys(aliadosPorLinea()).find((k) => aliadosPorLinea()[k] === tras.id);
        out.push(l && l !== S.rol ? `Su ${LN[l]} libre: cuidado, puede rotar a tu línea o a un objetivo. Pon visión.` : "Están en desventaja de números: no pelees.");
        break;
      }
      case "rival_base": out.push(`${nom(tras.id)} se fue: empuja la oleada contra su torre y quita placas; volverá con objeto nuevo, retrocede al verlo.`); break;
      case "gank": out.push("Si gastó Golpe o Destello dímelo: tendrás ventana. Su jungla estará lejos un rato."); break;
      case "torre": out.push(tras.nuestra ? "Torre caída: rota a mid o al objetivo más cercano, no te quedes sin oleada." : "Perdiste torre: farmea cerca de la siguiente y pon visión, cuidado con ganks profundos."); break;
      case "objetivo": if (tras.lado === "rival") out.push(tras.o === "baron" ? "Barón para ellos: defiendan torres, no peleen afuera de torre." : "Lo tomaron: cambien por placas o torre en el otro lado."); else if (tras.lado === "aliado") out.push(tras.o === "baron" ? "Barón: empujen juntos dos líneas y busquen inhibidor." : "Bien: aprovechen para presionar torres."); break;
      case "item": { const ob = S.yo ? EQ.objetos(S.yo, tras.id) : null; if (ob && ob.cambios && ob.cambios.length) out.push(`Contra eso: ${ob.cambios[0].nuevos.map(UI.objN).join(" + ")} (${ob.cambios[0].razon}).`); break; }
      case "base": { const r = compra(); if (r.txt) out.push(r.txt); if (r.preguntar) preg.push(r.preguntar); break; }
      case "oro_eq": out.push(S.oroEq === "abajo" ? "Abajo de oro: farmea, juega a escalar y pelea solo con ventaja de números." : S.oroEq === "arriba" ? "Arriba de oro: fuercen objetivos y peleas, no den tiempo a escalar." : "Parejo: el siguiente objetivo decide; lleguen primero."); break;
    }
    return { out, preg: preg.filter(Boolean) };
  }

  // ---------- conversación ----------
  function decir(texto, opciones) {
    if (!texto) return;
    S.chat.push({ q: "a", texto, t: reloj(), h: ahora() }); if (S.chat.length > 300) S.chat.shift();
    $("#pt-msg").textContent = texto;
    if (pref.hablar && !(opciones && opciones.callado)) V.hablar(texto);
    if (opciones && opciones.aviso) {
      try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
      try { if (window.AndroidWR && window.AndroidWR.aviso) window.AndroidWR.aviso(texto); } catch (e) {}
    }
  }
  // globo junto a la burbuja (APK): el mensaje y, si hay pregunta, sus opciones
  const EMPEZO = "▶ Empezó la partida", METOCA = "⭐ Me toca elegir", MIC = "🎤 Hablar", OTRA = "🎤 Otra respuesta", VOLVER = "↩ Volver al draft", EMPDRAFT = "Empezar draft", PANEL = "Abrir panel";
  const LC = { b: "Top", j: "Jg", m: "Mid", a: "ADC", s: "Sup" };
  const NUEVO = "🔄 Nuevo draft", VACIAR = "✖ Vaciar casilla", ATRAS = "↩ Menú";
  const trozos = (l, n) => l.reduce((a, o, i) => { if (i % n === 0) a.push([]); a[a.length - 1].push(o); return a; }, []);
  // ---- campeones más usados (por línea en tu equipo; en general para rivales) ----
  const frec = () => Object.assign({ ali: {}, riv: {}, yo: {} }, leer("wr-frec", {}));
  function contarUso(sl, id) {
    const f = frec();
    if (sl.lado === "riv") f.riv[id] = (f.riv[id] || 0) + 1;
    else { const k = sl.l === S.rol && S.rolOk ? "yo" : "ali"; const m = (f[k][sl.l] = f[k][sl.l] || {}); m[id] = (m[id] || 0) + 1; }
    escribir("wr-frec", f);
  }
  const ORDEN_T = ["S+", "S", "A+", "A", "A-", "B+", "B", "B-", "C", "D"];
  const rangoT = (x) => { const i = ORDEN_T.indexOf(String(x || "").toUpperCase()); return i < 0 ? 99 : i; };
  function frecuentes(sl, n) {
    const f = frec(), disp = new Set(disponibles()), pts = {};
    const sumar = (m, w) => { for (const [id, v] of Object.entries(m || {})) if (disp.has(id)) pts[id] = (pts[id] || 0) + v * w; };
    if (sl.lado === "riv") sumar(f.riv, 1);
    else { sumar(f.yo[sl.l], sl.l === S.rol ? 3 : 1); sumar(f.ali[sl.l], 1); }
    let l = Object.keys(pts).sort((a, b) => pts[b] - pts[a]).slice(0, n);
    if (l.length < n && sl.lado === "ali") { // sin historial: los mejores del meta en esa línea
      const t = (window.TIERS || {})[sl.l] || {};
      l = l.concat(Object.keys(t).filter((id) => disp.has(id) && !l.includes(id)).sort((a, b) => rangoT(t[a]) - rangoT(t[b])).slice(0, n - l.length));
    }
    return l;
  }
  const LETRA_B = "🔤 Por letra", REPETIR = "🎤 Repetir", MAS = "Más ▸";
  const B = window.BUSCAR;
  // nombre del campeón → id (para poner su imagen en los botones)
  let idxNom = null;
  const idDeNombre = (t) => { if (!idxNom) { idxNom = {}; for (const id of Object.keys(E().campeones)) idxNom[nom(id)] = id; } return idxNom[t] || null; };
  const urlIcono = (id) => { try { return new URL(UI.icono(id), location.href).href; } catch (e) { return ""; } };
  const corto = (id) => nom(id).split(" ")[0].slice(0, 8);
  let casillas = {}; // etiqueta del botón → casilla del draft
  // opciones: lista simple (se reparte de a 3) o lista de filas
  // id del campeón que muestra un botón (nombre, o casilla llena del draft)
  function idDeBoton(t) {
    const id = idDeNombre(t); if (id) return id;
    const c = casillas[t]; if (!c || !t.includes("·")) return null;
    if (c.lado === "ali") return c.l === S.rol && S.rolOk ? S.yo : S.ali[c.l];
    const r = slotsRiv()[c.i]; return r ? r.id : null;
  }
  function globo(texto, opciones, seg) {
    if (!MINI || !(window.AndroidWR && window.AndroidWR.globo)) return;
    const filas = !opciones || !opciones.length ? [] : Array.isArray(opciones[0]) ? opciones : opciones.reduce((a, o, i) => { if (i % 3 === 0) a.push([]); a[a.length - 1].push(o); return a; }, []);
    const imgs = {};
    for (const f of filas) for (const o of f) { const id = idDeBoton(o); if (id) imgs[o] = urlIcono(id); }
    try {
      if (window.AndroidWR.globoI) window.AndroidWR.globoI(texto, JSON.stringify(filas), seg || 0, JSON.stringify(imgs));
      else if (window.AndroidWR.globoF) window.AndroidWR.globoF(texto, JSON.stringify(filas), seg || 0);
      else if (window.AndroidWR.globoT) window.AndroidWR.globoT(texto, JSON.stringify([].concat(...filas)), seg || 0);
      else window.AndroidWR.globo(texto, JSON.stringify([].concat(...filas)));
    } catch (e) {}
  }
  // las 10 casillas del draft: tu equipo por línea y los rivales por orden de pick
  // los rivales en sus casillas R1–R5 (los dictados sin casilla ocupan las libres en orden)
  function slotsRiv() {
    const a = [null, null, null, null, null];
    for (const r of S.riv) if (r.s != null && r.s < 5 && !a[r.s]) a[r.s] = r;
    for (const r of S.riv) if (!a.includes(r)) { const k = a.indexOf(null); if (k >= 0) a[k] = r; }
    return a;
  }
  function filasDraft() {
    casillas = {};
    const ali = LIN.map((l) => {
      const id = l === S.rol && S.rolOk ? S.yo : S.ali[l];
      const t = (l === S.rol && S.rolOk ? "⭐" : "") + LC[l] + (id ? "·" + corto(id) : "");
      casillas[t] = { lado: "ali", l }; return t;
    });
    const sr = slotsRiv();
    const riv = [0, 1, 2, 3, 4].map((i) => {
      const r = sr[i], t = "R" + (i + 1) + (r ? "·" + corto(r.id) : "");
      casillas[t] = { lado: "riv", i }; return t;
    });
    return [ali, riv, (S.yo ? [] : [METOCA]).concat([EMPEZO]), [NUEVO]];
  }
  // opciones de la pregunta actual + "Empezó la partida" mientras estás en el draft
  function opcionesDe(p) {
    const o = (p && p.opciones ? p.opciones.slice() : []);
    if (S.fase === "draft" && !S.t0 && !(p && p.clave === "carga")) o.push(EMPEZO);
    return o;
  }
  // muestra la respuesta y la pregunta pendiente (si hay) en la app y en el globo
  function vibrar() {
    if (pref.vibrar === false) return;
    try { if (window.AndroidWR && window.AndroidWR.vibrar) window.AndroidWR.vibrar(70); else if (navigator.vibrate) navigator.vibrate(70); } catch (e) {}
  }
  function mostrar(txt, aviso) {
    if (txt && !aviso) vibrar(); // cada mensaje vibra (los avisos ya vibran por su cuenta)
    if (txt) decir(txt, { aviso, callado: !!S.pend });
    const p = S.pend;
    if (p) {
      const resto = S.cola.length - 1;
      const ops = p.filas ? p.filas.map((f) => f.slice()) : trozos(p.opciones || [], p.clave === "letra" ? 7 : 3);
      if (p.clave === "letra") ops.push(casillaLlena(p.meta.sl) ? [VACIAR, VOLVER] : [VOLVER]);
      else if (p.clave === "elige_camp") ops.push((p.meta && p.meta.mas ? [MAS] : []).concat([LETRA_B, VOLVER]));
      else if (p.clave === "rec") ops.push([LETRA_B, VOLVER]);
      else if (p.clave === "toque") ops.push([ATRAS]);
      else if (S.fase === "draft" && !S.t0) ops.push([VOLVER]);
      globo((txt ? txt + "\n\n" : "") + p.texto + (resto > 0 ? `  (+${resto})` : "") + (p.def && p.dura ? `\n(si no contestas: ${p.def})` : ""), ops, restante(p));
      if (pref.hablar) V.hablar((txt ? txt + ". " : "") + p.texto);
      if (!txt) { try { if (window.AndroidWR && window.AndroidWR.aviso && aviso) window.AndroidWR.aviso(p.texto); } catch (e) {} }
    } else if (S.fase === "draft" && !S.t0) globo(txt || "Draft: toca una casilla y elige el campeón. Cuando te toque elegir, toca ⭐.", filasDraft());
    else if (S.fase === "inicio" || S.fase === "fin") globo(txt || "WR Picks listo.", [[EMPDRAFT, PANEL]]);
    else globo(txt, []);
  }
  function preguntaMinuto() { return { clave: "minuto", texto: "¿En qué minuto va la partida? Dímelo (\"minuto 5 20\") o toca si recién empieza.", opciones: ["Recién empieza (0:00)"] }; }
  function estadoTexto() {
    const t = reloj(), rl = rivalesPorLinea(), l = [];
    l.push(`Fase: ${S.fase}. Reloj: ${t != null ? mmss(t) : "sin empezar"}.`);
    l.push(`Yo: ${S.yo ? nom(S.yo) : "sin elegir"} (${LN[S.rol]}${S.orden ? ", elige " + S.orden : ""}).`);
    l.push("Aliados: " + (LIN.filter((x) => S.ali[x]).map((x) => LN[x] + " " + S.ali[x]).join(", ") || "ninguno") + ".");
    l.push("Rivales: " + (S.riv.map((r) => { const k = Object.keys(rl).find((x) => rl[x] === r.id); return r.id + (k ? " (" + LN[k] + ")" : ""); }).join(", ") || "ninguno") + ".");
    if (S.bans.length) l.push("Bans: " + S.bans.join(", ") + ".");
    if (S.fase === "draft" && !S.yo) { const rs = recomendados(3); if (rs.length) l.push("Recomendados por el simulador: " + rs.map((r) => r.a).join(", ") + "."); }
    const rv = rivalDeLinea();
    if (rv && S.yo) { try { const fs = R.resumen(S.yo, rv).fs; const f = (x) => (x > 0.12 ? "ganas" : x < -0.12 ? "pierdes" : "parejo"); l.push(`Simulador ${nom(S.yo)} vs ${nom(rv)}: niveles 1-5 ${f((fs[0] + fs[1] + fs[2] + fs[3]) / 4)}, 1 objeto ${f(fs[4])}, 2-3 objetos ${f((fs[5] + fs[6]) / 2)}.`); } catch (e) {} }
    const s = semaforo(); if (s) l.push("Semáforo de pelea: " + s.color + " — " + s.razon + ".");
    const tm = [];
    if (t != null) for (const [o, x] of Object.entries(S.obj)) if (x && x.sale != null) tm.push(TN[o] + " sale " + mmss(x.sale));
    for (const [id, hs] of Object.entries(S.sums)) for (const [h, at] of Object.entries(hs)) if (at > ahora()) tm.push(nom(id) + " sin " + h + " " + Math.round((at - ahora()) / 1000) + "s");
    for (const [id, at] of Object.entries(S.ultis)) if (at > ahora()) tm.push(nom(id) + " sin ulti " + Math.round((at - ahora()) / 1000) + "s");
    for (const [id, at] of Object.entries(S.muertos)) if (at > ahora()) tm.push(nom(id) + " muerto " + Math.round((at - ahora()) / 1000) + "s");
    if (tm.length) l.push("Tiempos: " + tm.join("; ") + ".");
    if (S.fase === "partida") l.push(`Marcador: kills ${S.kills.aliado}-${S.kills.rival}, torres ${S.torres.aliado}-${S.torres.rival}, dragones ${S.drag.aliado}-${S.drag.rival}${S.oroEq ? ", oro " + S.oroEq : ""}.`);
    const it = Object.entries(S.items).map(([id, l2]) => nom(id) + ": " + l2.join(", ")); if (it.length) l.push("Objetos rivales vistos: " + it.join("; ") + ".");
    const ye = []; if (reciente(S.yoEst.vidaH, 90)) ye.push("vida " + Math.round(S.yoEst.vida * 100) + "%"); if (reciente(S.yoEst.oroH, 90)) ye.push("oro " + S.yoEst.oro); if (S.t0) ye.push("nivel ~" + miNivel());
    if (ye.length) l.push("Mi estado: " + ye.join(", ") + ".");
    if (S.cola.length) l.push("Preguntas pendientes de la app: " + S.cola.map((q) => `"${q.texto}" (${(q.opciones || []).join("/") || "libre"})`).join("; ") + ".");
    const dlg = S.chat.slice(-6).map((m) => (m.q === "u" ? "Jugador: " : "Asistente: ") + m.texto).join(" | ");
    if (dlg) l.push("Diálogo reciente: " + dlg);
    return l.join("\n");
  }

  // ---------- respuestas a las preguntas de la cola ----------
  function resolverPendiente(texto, acciones, resp) {
    const p = S.pend; if (!p) return null;
    const camps = I.campeonesEn(sinAc(texto).replace(/[^a-z0-9 ]/g, " ").split(" ").filter(Boolean));
    const r = sinAc(resp || texto).toLowerCase().trim();
    const si = /^(si|sip|claro|correcto|exacto|ya)\b/.test(r), no = /^(no|nop|nada|todavia no|aun no)\b/.test(r);
    const fin = (o) => { quitarPendiente(p); return o || { txt: "" }; };
    switch (p.clave) {
      case "rol": { const l = I.ROL_DE[r] || Object.keys(LN).find((k) => sinAc(LN[k]).toLowerCase() === r); if (l) { aplicar({ tipo: "mi_rol", rol: l }, { txt: [] }); return fin({ draft: true }); } break; }
      case "casilla": { const l = I.ROL_DE[r] || Object.keys(LN).find((k) => sinAc(LN[k]).toLowerCase() === r); if (l) {
        quitarPendiente(p); const antes = S.ali[l]; S.rol = l; S.rolOk = true; delete S.ali[l]; if (antes) S.yo = antes; fijarLinea();
        if (S.yo) return { txt: `Tu línea: ${LN[l]}, con ${nom(S.yo)}.`, draft: true, yoElegido: true };
        pedirRecomendacion(); return { txt: `Tu línea: ${LN[l]}.` };
      } break; }
      case "orden": if (/prim|segu|terc|cuar|med|ult/.test(r)) { aplicar({ tipo: "orden_pick", texto: r }, { txt: [] }); return fin({ draft: true }); } break;
      case "rec": { const id = (camps[0] && camps[0].id) || (acciones.find((a) => a.campeon) || {}).campeon; if (id) { aplicar({ tipo: "yo", campeon: id }, { txt: [] }); return fin({ draft: true, yoElegido: true }); } if (no) return fin(); break; }
      case "rival_linea": { const id = camps[0] && camps[0].id; if (id) { for (const x of S.riv) if (x.l === S.rol) x.l = null; const x = S.riv.find((y) => y.id === id); if (x) x.l = S.rol; else S.riv.push({ id, l: S.rol }); if (S.fase === "partida") { volcarDraft(); return fin({ txt: S.yo ? `Contra ${nom(id)}. ${plan(true)}` : `Contra ${nom(id)}.` }); } return fin({ draft: true }); } break; }
      case "carga": case "minuto": case "empezar": {
        if (/recien|empez|0:00|ya|si/.test(r)) { const s = { txt: [] }; empezarReloj(pref.retraso, s); return fin({ txt: s.txt.join(" "), inicio: true }); }
        const tt = I.tiempo(r) != null ? I.tiempo(r) : (() => { const n = I.numeros(r); return n.length >= 2 ? n[0].v * 60 + n[1].v : n.length === 1 && n[0].v <= 40 ? n[0].v * 60 : null; })();
        if (tt != null) { const s = { txt: [] }; empezarReloj(tt, s); return fin({ txt: s.txt.join(" "), inicio: true }); }
        if (/aun|todavia|cargando|no/.test(r)) return fin({ txt: "Ok. Cuando veas el reloj en 0:00, toca la burbuja y di \"empezó\"." });
        break;
      }
      case "runa": { if (/no vi|no se/.test(r)) return fin(); if (!resp) break; S.runas[p.meta.id] = resp; return fin({ txt: `${nom(p.meta.id)} con ${resp}.` }); }
      case "jungla_inicio": if (/arriba|abajo|top|bot/.test(r)) { const lado = /arriba|top/.test(r) ? "arriba" : "abajo"; S.visto.jungla = { donde: lado, h: ahora(), t: reloj() }; return fin({ txt: textoInicioJungla(lado) }); } if (/no se|nose/.test(r)) return fin({ txt: "Sin problema: juega con cuidado de 2:30 a 3:30." }); break;
      case "nivel6": if (si) { const id = p.meta.id; Object.assign((S.rivEst[id] = S.rivEst[id] || {}), { nivel: 6, nivelH: ahora(), nivelT: reloj() }); return fin({ txt: `${nom(id)} ya tiene ulti: respeta su all-in.` }); } if (no) { const id = p.meta.id; Object.assign((S.rivEst[id] = S.rivEst[id] || {}), { nivel: 5, nivelH: ahora(), nivelT: reloj() }); return fin({ txt: "Aún sin ulti: es tu ventana para pelear antes de que llegue a 6." }); } break;
      case "oleada": return fin(Object.assign(objetivo(si ? "si" : no ? "no" : null), { q: "objetivo" }));
      case "mi_flash": if (si) { S.yoEst.sinFlash = ahora() + M.SUMCD.Flash * 1000; return fin({ txt: "Anotado: sin Destello." }); } if (no) return fin(); break;
      case "como_quede": {
        const v = /muy|bajo|poca/.test(r) ? 0.2 : /media/.test(r) ? 0.5 : /bien|llena|full/.test(r) ? 0.9 : I.vida(r);
        if (v == null) break;
        S.yoEst.vida = v; S.yoEst.vidaH = ahora();
        const s = p.meta.id && S.muertos[p.meta.id] ? Math.max(0, Math.round((S.muertos[p.meta.id] - ahora()) / 1000)) : null;
        return fin({ txt: v < 0.35 ? `Vuelve a base ya${s ? ": él revive en " + s + " s" : ""}. Compra y regresa.` : `Empuja la oleada y quita placas${s ? " (" + s + " s)" : ""}; luego base si te conviene.` });
      }
      case "que_gasto": { const id = p.meta.id; if (!id) return fin(); const s = { txt: [] };
        if (/destello|flash|los dos|ambos/.test(r)) aplicar({ tipo: "hechizo_rival", campeon: id, texto: "Flash", valor: 15 }, s);
        if (/ulti|los dos|ambos/.test(r)) aplicar({ tipo: "ulti_rival", campeon: id, valor: 15 }, s);
        return fin({ txt: s.txt.join(" ") });
      }
      case "oro": { const k = Object.keys(RANGOS_ORO).find((x) => r.startsWith(x.split(" ")[0]) && r.includes(x.split(" ").slice(-1)[0])); const n = k ? RANGOS_ORO[k] : (I.numeros(r)[0] || {}).v; if (n) { S.yoEst.oro = n; S.yoEst.oroH = ahora(); return fin(Object.assign(compra(), { q: "compra" })); } break; }
      case "oro_eq": if (/arriba|abajo|parejo|igual/.test(r)) { S.oroEq = /arriba/.test(r) ? "arriba" : /abajo/.test(r) ? "abajo" : "parejo"; const sg = seguimiento({ tipo: "oro_eq" }); return fin({ txt: sg.out.join(" ") }); } if (/no se/.test(r)) return fin(); break;
      case "resultado": if (/gane|perdi|remake/.test(r)) { const s = { txt: [] }; terminar(/gane/.test(r) ? "gane" : /perdi/.test(r) ? "perdi" : "remake", s); return { txt: s.txt.join(" ") }; } break;
      case "claude": return fin();
    }
    return null; // no se entendió: la pregunta sigue
  }

  // ---------- procesar lo que dijiste ----------
  let ocupado = false;
  async function procesar(texto, alternativas) {
    texto = (texto || "").trim(); if (!texto || ocupado) return;
    sincronizar();
    ocupado = true; pintar();
    S.chat.push({ q: "u", texto, t: reloj(), h: ahora() });
    // con opciones de campeón en pantalla, un nombre suelto es la respuesta (no si nombra otro equipo: "rival Garen")
    const suelto = texto.split(/\s+/).length <= 3 && !/rival|nuestr|aliad|ban|equipo|ellos|enemig|jungla|top|mid|adc|soporte/i.test(texto);
    if (!S.slot && suelto && S.fase === "draft" && S.pend && ["elige_camp", "letra"].includes(S.pend.clave)) S.slot = S.pend.meta.sl;
    else if (!S.slot && suelto && S.fase === "draft" && S.pend && S.pend.clave === "rec" && S.rolOk) S.slot = { lado: "ali", l: S.rol };
    if (S.slot && S.fase === "draft") {
      const sl = S.slot; S.slot = null;
      const msg = llenarCasilla(sl, [texto].concat(alternativas || []));
      evento("casilla", { texto, sl });
      ocupado = false; guardar(); pintar(); mostrar(msg); return;
    }
    const ctx = { pendiente: S.pend, draft: S.fase === "draft" || S.fase === "inicio", ali: Object.values(aliadosPorLinea()), riv: S.riv.map((r) => r.id) };
    let loc = null;
    for (const tx of [texto].concat((alternativas || []).filter((x) => x && x !== texto).slice(0, 3))) {
      const r = I.interpretar(tx, ctx);
      if (!loc || r.acciones.length - r.dudas.length > loc.acciones.length - loc.dudas.length) { loc = r; loc.texto = tx; }
    }
    const libre = /^(que|como|por que|cuando|donde|cual|deberia|conviene|vale la pena)\b/.test(sinAc(texto)) && !loc.acciones.some((a) => a.tipo === "pregunta");
    const usarClaude = C.activo() && (C.principal() || !loc.acciones.length || loc.dudas.length > 0 || libre);
    let acciones = loc.acciones, respuestaClaude = "", fuente = "local", pregClaude = null;
    if (!usarClaude && (!loc.acciones.length || loc.dudas.length)) { const ap = aprende().frases[normF(texto)]; if (ap) { acciones = ap; fuente = "aprendido"; } }
    if (usarClaude) {
      $("#pt-oye").textContent = "Pensando…"; globo("Pensando…", []);
      try {
        const r = await C.interpretar(texto, alternativas, estadoTexto());
        acciones = r.acciones; respuestaClaude = r.respuesta || ""; fuente = "claude";
        if (r.pregunta_texto) pregClaude = { clave: "claude", texto: r.pregunta_texto, opciones: r.opciones };
        aprenderFrase(texto, acciones);
      } catch (e) { decir(e.message + (loc.acciones.length ? " Uso el intérprete local." : ""), { callado: true }); }
    }
    evento("frase", { texto, fuente, acciones });
    try { await ejecutar(texto, acciones, respuestaClaude, pregClaude); } catch (e) { decir("Error: " + e.message, { callado: true }); console.error(e); }
    ocupado = false;
    guardar(); pintar();
  }
  // decisión final de una pregunta del motor: con Claude principal, Claude decide a partir del cálculo
  async function decision(q, r, frase) {
    if (!r || r.preguntar || !r.txt || !C.principal() || q === "plan") return r;
    $("#pt-oye").textContent = "Decidiendo…"; globo("Decidiendo…", []);
    try {
      const d = await C.decidir(q, r.txt, estadoTexto(), frase);
      aprenderDecision({ pregunta: q, frase, motor: r.txt, claude: d.respuesta, sigue: d.pregunta_texto || "" });
      evento("decision", { q, motor: r.txt, claude: d.respuesta, fuente: "claude" });
      return { txt: d.respuesta || r.txt, preguntar: d.pregunta_texto ? { clave: "claude", texto: d.pregunta_texto, opciones: d.opciones } : null };
    } catch (e) { return { txt: r.txt + " (" + e.message + ")" }; }
  }
  async function ejecutar(texto, acciones, respuestaClaude, pregClaude) {
    const salida = { txt: [] };
    let resp = null;
    for (const a of acciones) { if (a.tipo === "respuesta") resp = a.texto; else aplicar(a, salida); }
    if (salida.respuesta) resp = salida.respuesta;
    const out = [];
    // 1) respuesta a la pregunta que está primera en la cola
    const datosDraft = acciones.some((a) => ["ban", "rival", "aliado", "mi_rol", "orden_pick"].includes(a.tipo));
    const libres = ["minuto", "carga", "empezar", "oro", "como_quede", "que_gasto"].concat(datosDraft ? [] : ["rec", "rival_linea"]);
    if (S.pend && (resp || !acciones.length || libres.includes(S.pend.clave)) && !(datosDraft && !resp)) {
      let r = resolverPendiente(texto, acciones, resp);
      if (r && r.q) r = await decision(r.q, r, texto);
      if (r) { if (r.txt) out.push(r.txt); if (r.preguntar) encolar(r.preguntar, true); if (r.draft) salida.draft = true; if (r.yoElegido) salida.yoElegido = true; if (r.inicio) salida.inicio = true; }
    }
    // 2) el draft cambió: recomendaciones y lo que falta preguntar
    if (salida.draft) { volcarDraft(); const r = pasoDraft(salida); if (r) out.push(r); }
    if (salida.inicio) { pasoInicioPartida(); const ri = resumenInicio(); if (ri) out.push(ri); }
    out.push(...salida.txt);
    if (salida.sinReloj && !S.t0) encolar(preguntaMinuto(), true);
    // 3) preguntas que hiciste
    if (salida.pregunta) {
      const q = salida.pregunta.q;
      let r = q === "pelea" ? pelea(salida.pregunta.c) : q === "compra" ? compra() : q === "objetivo" ? objetivo() : q === "plan" ? { txt: plan() } : q === "libre" ? { txt: respuestaClaude || "No sé responder eso sin Claude. Pon tu clave en ⚙." } : queHago();
      if (q !== "libre") r = await decision(q, r, texto);
      if (r.txt) out.push(r.txt);
      if (r.preguntar) encolar(r.preguntar, true);
    } else if (salida.compra) { const r = compra(); if (r.txt) out.push(r.txt); }
    // 4) seguimiento de lo que contaste (consejo + preguntas útiles)
    if (salida.tras) { const sg = seguimiento(salida.tras); out.push(...sg.out); for (const p of sg.preg) encolar(p); }
    if (salida.consejo === "sinflash") { const rv = rivalDeLinea(); const s = semaforo(); if (s && rv) out.push(s.color === "verde" ? "Ventana: busca la pelea." : s.color === "rojo" ? "Aun así no te conviene pelear." : "Busca un intercambio, no el all-in."); }
    if (respuestaClaude && !(salida.pregunta && salida.pregunta.q === "libre")) out.push(respuestaClaude);
    if (pregClaude) encolar(pregClaude, true);
    if (!out.length && !S.pend) out.push(acciones.length ? "Anotado." : "No te entendí. Prueba con frases cortas: \"Darius usó Flash\", \"¿peleo?\", \"dragón en 1:30\".");
    mostrar(out.filter(Boolean).join(" "));
  }
  // ---------- fases ----------
  function empezarDraft() {
    archivar(null); S = nuevo("draft");
    volcarDraft(); guardar(); pintar();
    mostrar("Draft: toca una casilla y elige el campeón. Cuando te toque elegir, toca ⭐.");
  }
  // después de cada cambio del draft
  function pasoDraft(salida) {
    if (S.fase === "inicio") S.fase = "draft";
    const out = [];
    if (salida && salida.yoElegido && S.yo) { limpiarCola(["rec", "casilla", "rol"]); out.push(`Vas con ${nom(S.yo)}.`); }
    // el plan contra tu rival, cuando ya se sabe quién es
    const rv = rivalDeLinea();
    if (S.yo && rv && (S.riv.length >= 4 || S.riv.some((r) => r.l === S.rol)) && !S.avisados["plan_" + rv]) { S.avisados["plan_" + rv] = 1; out.push(plan(true)); }
    return out.join(" ");
  }
  function arrancar() {
    const s = { txt: [] }; empezarReloj(pref.retraso, s); pasoInicioPartida();
    mostrar(s.txt.join(" ") + " " + resumenInicio()); guardar(); pintar();
  }
  function resumenInicio() {
    const rv = rivalDeLinea();
    if (!S.yo) return "";
    return rv ? `Vas con ${nom(S.yo)} contra ${nom(rv)}. ${plan(true)}` : `Vas con ${nom(S.yo)}.`;
  }
  function pedirRecomendacion() {
    const rec = textoRecomendados();
    limpiarCola(["rec"]);
    if (rec.ops.length) encolar({ clave: "rec", texto: rec.txt + " ¿Cuál eliges?", opciones: rec.ops, dura: 0 }, true);
  }
  function meToca() {
    if (S.yo) return mostrar(`Ya elegiste ${nom(S.yo)}.`);
    if (S.rolOk) { pedirRecomendacion(); return mostrar(""); }
    const libres = LIN.filter((l) => !S.ali[l]);
    encolar({ clave: "casilla", texto: "¿Cuál es tu línea?", opciones: (libres.length ? libres : LIN).map((l) => LN[l]), dura: 0 }, true);
    mostrar("");
  }
  // llena la casilla que tocaste con el campeón que dijiste
  // campeones que aún se pueden elegir (sin baneados ni ya elegidos)
  const disponibles = () => Object.keys(E().campeones).filter((id) => window.HAB[id] && !S.bans.includes(id) && !esRival(id) && !esAliado(id));
  function pedirCampeon(sl, texto, ids, meta) {
    limpiarCola(["elige_camp", "letra"]);
    encolar({ clave: "elige_camp", texto, opciones: ids.map(nom), meta: Object.assign({ sl, ids }, meta || {}), dura: 0 }, true);
  }
  function pedirLetra(sl) {
    limpiarCola(["elige_camp", "letra"]);
    const letras = [...new Set(disponibles().map((id) => sinAc(nom(id))[0].toUpperCase()))].sort();
    const fr = frecuentes(sl, 6), etq = sl.lado === "ali" ? LN[sl.l] : "Rival " + (sl.i + 1);
    encolar({ clave: "letra", texto: fr.length ? `${etq}: toca el campeón o la letra con que empieza.` : `${etq}: ¿con qué letra empieza?`,
      opciones: fr.map(nom).concat(letras), filas: trozos(fr.map(nom), 3).concat(trozos(letras, 7)), meta: { sl, ids: fr }, dura: 0 }, true);
  }
  const casillaLlena = (sl) => (sl.lado === "ali" ? (sl.l === S.rol && S.rolOk ? S.yo : S.ali[sl.l]) : slotsRiv()[sl.i]);
  function vaciarCasilla(sl) {
    if (sl.lado === "ali") { if (sl.l === S.rol && S.rolOk) S.yo = null; else delete S.ali[sl.l]; }
    else { const r = slotsRiv()[sl.i]; if (r) S.riv = S.riv.filter((x) => x !== r); }
    volcarDraft();
  }
  function opcionesLetra(sl, letra, oido, desde) {
    const ids = B.porLetra(letra, disponibles(), oido).filter((id) => sinAc(nom(id))[0] === letra.toLowerCase()); // al tocar: solo esa letra
    if (!ids.length) { pedirLetra(sl); return; }
    desde = desde || 0;
    pedirCampeon(sl, `Con ${letra.toUpperCase()}: ¿cuál es?`, ids.slice(desde, desde + 9), { letra, desde, mas: ids.length > desde + 9 });
  }
  function llenarCasilla(sl, textos) {
    textos = textos.filter(Boolean);
    const letra = B.letraDicha(textos[0]);
    if (letra) { opcionesLetra(sl, letra, ""); return ""; }
    const disp = disponibles(), cand = B.candidatosVoz(textos, disp);
    const [a, b] = cand;
    if (a && a[1] >= 2.5 && (!b || b[1] < a[1] - 0.4)) return ponerEnCasilla(sl, a[0]);
    // dudas: los más parecidos y, después, los que empiezan con la misma letra
    const oido = sinAc(textos[0] || "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
    const pal = oido.split(" ").filter((w) => w.length >= 2 && !/^(el|la|los|las|de|del|con|es|un|una|que|ya)$/.test(w));
    const top = cand.filter((x) => x[1] >= 1.1).slice(0, 3).map((x) => x[0]);
    const resto = pal.length ? B.porLetra(pal[0][0], disp, pal.join("")).filter((id) => !top.includes(id)) : [];
    const ops = top.concat(resto).slice(0, 6);
    if (!ops.length) { pedirLetra(sl); return `No entendí "${textos[0] || ""}".`; }
    pedirCampeon(sl, `Escuché «${textos[0]}». ¿Cuál es?`, ops, { letra: pal.length ? pal[0][0] : "", oido: textos.slice(0, 3) });
    return "";
  }
  function ponerEnCasilla(sl, id) {
    limpiarCola(["elige_camp", "letra"]);
    quitarDeTodo(id); contarUso(sl, id);
    if (sl.lado === "ali") {
      if (sl.l === S.rol && S.rolOk) { S.yo = id; limpiarCola(["rec", "casilla"]); }
      else S.ali[sl.l] = id;
    } else {
      const ant = slotsRiv()[sl.i];
      if (ant) ant.id = id; else S.riv.push({ id, l: null, s: sl.i });
    }
    volcarDraft();
    const etiqueta = sl.lado === "ali" ? LN[sl.l] : "Rival " + (sl.i + 1);
    const extra = pasoDraft({ yoElegido: sl.lado === "ali" && sl.l === S.rol && S.rolOk });
    return `${etiqueta}: ${nom(id)}.` + (extra ? " " + extra : "");
  }
  function pasoInicioPartida() {
    S.fase = "partida";
    if (!S.yo) { const rec = recomendados(3); encolar({ clave: "rec", texto: "¿Con quién vas?", opciones: rec.map((r) => nom(r.a)), dura: 0 }, true); }
    const a = asignacion(), cand = a.candidatos && a.candidatos[S.rol];
    if (S.riv.length >= 2 && cand && cand.length >= 2 && !S.riv.some((r) => r.l === S.rol)) encolar({ clave: "rival_linea", texto: `¿Contra quién vas en ${LN[S.rol]}?`, opciones: cand.slice(0, 3).map((x) => nom(x.id)), def: nom(cand[0].id), dura: 9 }, true);
    else if (!S.riv.length) encolar({ clave: "rival_linea", texto: `¿Contra quién vas en ${LN[S.rol]}? Dime su nombre.`, opciones: [], dura: 25 });
    const rv = rivalDeLinea();
    // pantalla de carga: runa clave del rival (si la viste)
    if (rv && !S.runas[rv] && reloj() < 60) {
      const k = (window.RUNAS && window.RUNAS.campeones[rv] && window.RUNAS.campeones[rv].r || [])[0];
      const ops = [k ? RUNA_ES[k] || k : null, "Otra", "No vi"].filter(Boolean);
      encolar({ clave: "runa", texto: `¿Viste la runa clave de ${nom(rv)}?`, opciones: ops, meta: { id: rv }, def: "No vi" });
    }
  }
  function terminarPartida() {
    encolar({ clave: "resultado", texto: "¿Cómo terminó?", opciones: ["Gané", "Perdí", "Remake"], dura: 0 }, true);
    mostrar("");
  }

  // ---------- avisos y preguntas automáticas ----------
  let ultSem = null;
  function tick() {
    sincronizar();
    pintarReloj();
    if (MINI) { try { localStorage.setItem("wr-burbuja-vivo", String(ahora())); } catch (e) {} }
    else if (ahora() - (+localStorage.getItem("wr-burbuja-vivo") || 0) < 4000) return; // la burbuja se encarga de los avisos
    // preguntas que caducan (en partida): si no contestas, se quitan solas
    if (S.pend && S.pend.dura && ahora() - S.pend.h > S.pend.dura * 1000 && !ocupado) {
      if (S.pend.def) { const d = S.pend.def; S.menu = false; responder(d, true); }
      else { quitarPendiente(); guardar(); pintar(); if (S.pend) mostrar(""); }
    }
    // semáforo de la burbuja
    const s = semaforo(), col = s ? s.color : "ninguno";
    if (col !== ultSem) { ultSem = col; S.semaforo = s; try { if (window.AndroidWR && window.AndroidWR.semaforo) window.AndroidWR.semaforo(col); } catch (e) {} pintarSemaforo(); }
    if (!pref.avisos || S.fase !== "partida" || !S.t0 || ocupado) return;
    const t = reloj(), now = ahora();
    const una = (k) => { if (S.avisados[k]) return false; S.avisados[k] = now; return true; };
    const puede = (gap) => now - (S.ultAviso || 0) > gap * 1000;
    const aviso = (txt) => { S.ultAviso = now; mostrar(txt, true); guardar(); pintar(); };
    const preg = (p) => { S.ultAviso = now; encolar(p); guardar(); pintar(); if (S.pend === S.cola[0]) mostrar("", true); };
    // hechizos, ultis y reapariciones que vuelven
    if (pref.hechizos) for (const [id, hs] of Object.entries(S.sums)) for (const [h, at] of Object.entries(hs)) if (at <= now && now - at < 60000 && una("sum_" + id + h + at) && puede(4)) return aviso(`${NH[h] || h} de ${nom(id)} listo.`);
    for (const [id, at] of Object.entries(S.ultis)) if (at <= now && now - at < 30000 && una("ult_" + id + at) && puede(4)) return aviso(`Ulti de ${nom(id)} lista.`);
    for (const [id, at] of Object.entries(S.muertos)) if (at <= now && now - at < 30000 && una("rev_" + id + at)) return aviso(`${nom(id)} reapareció.`);
    if (S.yoEst.sinUlti && S.yoEst.sinUlti <= now && now - S.yoEst.sinUlti < 20000 && una("miult_" + S.yoEst.sinUlti)) return aviso("Tu ulti está lista.");
    // objetivos: 60 s antes
    for (const [o, x] of Object.entries(S.obj)) if (x && x.sale != null && x.sale - t <= 60 && x.sale - t > 35 && puede(6) && una("obj_" + o + x.sale)) {
      const r = objetivo(); if (r.preguntar) encolar(r.preguntar, true); return aviso(r.txt);
    }
    // jungla rival al inicio
    if (t > 85 && t < 150 && !S.visto.jungla && S.rol !== "j" && puede(10) && una("jg_inicio")) return preg({ clave: "jungla_inicio", texto: "¿La jungla rival empezó arriba o abajo?", opciones: ["Arriba", "Abajo", "No sé"], def: "No sé" });
    // rival de línea llega a 6
    const rv = rivalDeLinea();
    if (rv && t > 240 && nivelRival(rv) >= 6 && !((S.rivEst[rv] || {}).nivel >= 6) && puede(15) && una("n6_" + rv)) return preg({ clave: "nivel6", texto: `¿${nom(rv)} ya es nivel 6?`, opciones: ["Sí", "No"], meta: { id: rv }, def: "Sí" });
    // tips con sentido según el minuto y lo que anotaste (uno cada ~2 min como mucho)
    if (pref.tips !== false && !S.pend && puede(110)) { const tp = tipPartida(t, now, una); if (tp) return aviso("💡 " + tp); }
    // diferencia de oro de los equipos (desde el minuto 8, cada ~5 min)
    if (t > 480 && puede(30) && una("oroeq_" + Math.floor(t / 300))) return preg({ clave: "oro_eq", texto: "¿Cómo van de oro los equipos?", opciones: ["Arriba", "Parejo", "Abajo", "No sé"], def: "Parejo" });
  }

  // ---------- tips de partida ----------
  function tipPartida(t, now, una) {
    const rv = rivalDeLinea(), nrv = rv ? nom(rv) : "tu rival", jg = S.rol === "j", sop = S.rol === "s";
    const vivo = (id) => !(S.muertos[id] > now);
    const sinFl = (id) => S.sums[id] && S.sums[id].Flash > now;
    // según lo que pasa ahora (una vez por cada situación)
    if (S.yoEst.sinFlash > now && rv && vivo(rv) && !sinFl(rv) && una("tip_misinfl_" + S.yoEst.sinFlash)) return `Estás sin Destello hasta ~${mmss(t + (S.yoEst.sinFlash - now) / 1000)} y ${nrv} lo tiene: juega más atrás y no te quedes sin visión del río.`;
    if (rv && sinFl(rv) && vivo(rv) && !(S.yoEst.sinFlash > now) && una("tip_rvsinfl_" + S.sums[rv].Flash)) return jg ? `${nrv} sigue sin Destello: es buen momento para ganquear su línea.` : `${nrv} sigue sin Destello: si tu jungla está cerca, pídele gank; si no, empuja y quítale oleadas.`;
    if (S.drag.rival >= 3 && una("tip_alma_rival")) return "Ellos van a 3 dragones: el siguiente les da el alma. Prioricen ese dragón con visión desde antes.";
    if (S.drag.aliado >= 3 && una("tip_alma_ali")) return "Van a 3 dragones: el siguiente es su alma. Empujen las líneas de abajo un minuto antes para llegar primero.";
    if (S.torres.rival >= 3 && S.torres.rival > S.torres.aliado + 1 && una("tip_torres_abajo")) return "Perdieron varias torres: no peleen lejos de su base; farmeen seguros y esperen errores de ellos.";
    // según el minuto
    const porMinuto = jg ? [
      [40, 75, "Empieza por el lado donde tu línea fuerte puede ayudarte si invaden. Mira dónde se para el jungla rival en la pantalla de carga."],
      [150, 220, "Terminando tu primera ronda: busca la línea con el rival más empujado o sin Destello, o asegura el cangrejo si tu mid/bot tienen prioridad."],
      [300, 400, "Antes de cada objetivo, limpia tus campos cercanos y ten visión del río un minuto antes de que aparezca."],
      [480, 600, "Si un rival muere, piensa en el objetivo más cercano (dragón o heraldo) antes de seguir farmeando."],
      [720, 840, "Mitad de partida: no entres a la jungla rival sin visión ni sin saber dónde están sus líneas."],
    ] : [
      [40, 75, `Nivel 1: no regales el primer intercambio. ${rv ? `Mira si ${nrv} gana el nivel 1 y, si es así, quédate atrás de los súbditos.` : "Quédate cerca de tus súbditos."}`],
      [150, 220, sop ? "La jungla rival suele llegar a bot entre 2:30 y 3:30: pon visión en el río antes de empujar." : "Entre 2:30 y 3:30 la jungla rival termina su primera ronda: si tu oleada está empujada sin visión, retrocede un poco."],
      [260, 360, "Vuelve a base cuando tengas oro para un componente grande y la oleada esté empujada contra su torre; así no pierdes súbditos."],
      [360, 450, "Pon un guardián en el río antes de empujar: la mayoría de muertes en línea vienen de ganks sin visión."],
      [480, 600, S.rol === "b" ? "Si tu línea está empujada y no hay peligro, ayuda en el heraldo o rota a mid; vuelve antes de que su torre te quite oleadas." : "Empiezan las rotaciones: si tu línea está empujada, ayuda en el objetivo más cercano."],
      [720, 840, "Mitad de partida: no farmees en una línea lateral si no ves a 3 o más rivales en el mapa."],
    ];
    for (const [a, b, txt] of porMinuto) if (t >= a && t <= b && una("tip_" + a)) return txt;
    // partida avanzada: uno distinto cada ~3 min
    if (t > 900) {
      const tard = [
        "Ya es tarde: una muerte da mucho tiempo de reaparición. No te separes del equipo antes de Barón o del Anciano.",
        "Antes de pelear, cuenta las ultis y los Destellos que tienes anotados: si les faltan, fuercen la pelea.",
        "Si les falta un rival en el mapa, fuercen objetivo o torre; si les falta uno a ustedes, no peleen.",
        "Empujen las líneas laterales antes de ir a Barón: así ellos tienen que elegir entre defender o pelear.",
        "No se queden con mucho oro sin gastar: un objetivo o una pelea perdida con oro en el bolsillo es una pelea regalada.",
      ];
      const k = Math.floor((t - 900) / 180);
      if (una("tip_tarde_" + k)) return tard[k % tard.length];
    }
    return null;
  }

  // ---------- pantalla ----------
  function pintarSemaforo() {
    const el = $("#pt-semaforo"); if (!el) return;
    const s = S.semaforo || semaforo();
    el.hidden = !s; if (!s) return;
    el.className = "pt-sem " + s.color; el.textContent = s.razon;
  }
  function pintarReloj() {
    const t = reloj();
    $("#pt-reloj").textContent = t != null ? mmss(t) : "--:--";
    $("#pt-empezar").textContent = S.fase === "inicio" || S.fase === "fin" ? "Empezar draft" : t != null ? "Reiniciar / terminar" : "▶ Empezó";
    $("#pt-estado").textContent = (S.yo ? nom(S.yo) + " · " + LN[S.rol] + (rivalDeLinea() ? " vs " + nom(rivalDeLinea()) : "") : S.fase === "draft" ? "Draft · " + LN[S.rol] : "Sin partida") ;
    pintarTimers();
  }
  function pintarTimers() {
    const now = ahora(), t = reloj(), ch = [];
    for (const [o, x] of Object.entries(S.obj)) if (x && x.sale != null && t != null && x.sale - t > -30) ch.push(`<span class="pt-chip ${x.sale - t < 60 ? "cerca" : ""}">${TN[o]} ${x.sale - t <= 0 ? "ya" : mmss(x.sale - t)}</span>`);
    for (const [id, at] of Object.entries(S.muertos)) if (at > now) ch.push(`<span class="pt-chip muerto">${nom(id)} muerto ${Math.ceil((at - now) / 1000)}s</span>`);
    if (pref.hechizos) for (const [id, hs] of Object.entries(S.sums)) for (const [h, at] of Object.entries(hs)) if (at > now) ch.push(`<span class="pt-chip sum">${nom(id)} sin ${NH[h] || h} ${mmss((at - now) / 1000)}</span>`);
    for (const [id, at] of Object.entries(S.ultis)) if (at > now) ch.push(`<span class="pt-chip sum">${nom(id)} sin ulti ${Math.ceil((at - now) / 1000)}s</span>`);
    if (S.yoEst.sinFlash > now) ch.push(`<span class="pt-chip yo">Tú sin Destello ${mmss((S.yoEst.sinFlash - now) / 1000)}</span>`);
    if (S.yoEst.sinUlti > now) ch.push(`<span class="pt-chip yo">Tu ulti ${Math.ceil((S.yoEst.sinUlti - now) / 1000)}s</span>`);
    if (S.fase === "partida" && (S.kills.aliado || S.kills.rival || S.torres.aliado || S.torres.rival)) ch.push(`<span class="pt-chip">K ${S.kills.aliado}-${S.kills.rival} · T ${S.torres.aliado}-${S.torres.rival}</span>`);
    $("#pt-timers").innerHTML = ch.join("");
  }
  function pintar() {
    pintarReloj(); pintarSemaforo();
    const rl = rivalesPorLinea();
    const mio = (l) => l === S.rol && (S.rolOk || S.yo);
    const fila = (lado, l) => {
      const id = lado === "ali" ? (mio(l) ? S.yo : S.ali[l]) : rl[l];
      const slot = lado === "ali" ? "ali:" + l : "riv:" + (id ? slotsRiv().findIndex((r) => r && r.id === id) : slotsRiv().indexOf(null));
      return `<div class="pt-slot ${id ? "" : "vacio"} ${lado === "ali" && mio(l) ? "yo" : ""}" data-slot="${slot}">${id ? UI.img(id) : "<i></i>"}<span>${lado === "ali" ? LN[l] + (mio(l) ? " (tú)" : "") : id ? LN[l] + "?" : "Rival"}</span></div>`;
    };
    $("#pt-draft").innerHTML = S.fase !== "inicio" && (Object.keys(S.ali).length || S.riv.length || S.yo || S.fase === "draft")
      ? `<div class="pt-eq"><b>Tu equipo</b>${LIN.map((l) => fila("ali", l)).join("")}</div><div class="pt-eq"><b>Rivales</b>${LIN.map((l) => fila("riv", l)).join("")}</div>` +
        (S.fase === "draft" && !S.t0 ? `<p class="nota">Toca una casilla y di el campeón.</p>` : "") +
        (S.bans.length ? `<p class="nota">Bans: ${S.bans.map(nom).join(", ")}</p>` : "")
      : "";
    // la pregunta actual con botones y, debajo, la lista de las que siguen
    const p = S.pend;
    $("#pt-preg").hidden = !p && !(S.fase === "draft" && !S.t0);
    if (!p && S.fase === "draft" && !S.t0) $("#pt-preg").innerHTML = `<b>Draft en curso.</b>` + (S.yo ? "" : `<button data-r="${METOCA}">${METOCA}</button>`) + `<button data-r="${EMPEZO}">${EMPEZO}</button>`;
    const rest = restante(p);
    if (p) $("#pt-preg").innerHTML = (rest ? `<div class="pt-barra"><i style="animation-duration:${p.dura}s;animation-delay:-${p.dura - rest}s"></i></div>` : "") +
      `<b>${p.texto}</b>` + opcionesDe(p).map((o) => `<button data-r="${o.replace(/"/g, "&quot;")}" class="${o === p.def ? "def" : ""}${idDeNombre(o) ? " camp" : ""}">${idDeNombre(o) ? UI.img(idDeNombre(o)) : ""}${o}</button>`).join("") +
      (p.clave === "elige_camp" || p.clave === "rec" ? [p.meta && p.meta.mas ? MAS : null, LETRA_B].filter(Boolean).map((o) => `<button data-r="${o}">${o}</button>`).join("") : p.clave === "letra" && casillaLlena(p.meta.sl) ? `<button data-r="${VACIAR}">${VACIAR}</button>` : p.clave === "toque" ? `<button data-r="${ATRAS}">${ATRAS}</button>` : "") +
      (S.cola.length > 1 ? `<ol class="pt-cola">${S.cola.slice(1).map((q) => `<li>${q.texto.replace(/</g, "&lt;")}</li>`).join("")}</ol>` : "") +
      `<button data-saltar="1" class="pt-saltar">Saltar</button>`;
    $("#pt-chat").innerHTML = S.chat.slice(-40).map((m) => `<p class="${m.q === "u" ? "tu" : "asis"}">${m.t != null ? `<i>${mmss(m.t)}</i> ` : ""}${m.texto.replace(/</g, "&lt;")}</p>`).join("");
    $("#pt-mic").classList.toggle("ocupado", ocupado);
    if (!escuchando) $("#pt-oye").textContent = ocupado ? "Pensando…" : V.disponible() ? "Toca para hablar" : "Sin micrófono: escribe abajo";
    const ult = S.chat.filter((m) => m.q === "a").slice(-1)[0];
    if (ult) $("#pt-msg").textContent = ult.texto;
  }

  // ---------- micrófono ----------
  let escuchando = false, fallosMic = 0, gram = null;
  // palabras con las que se dicen los campeones (nombres, apodos y los que aprendió) + nombres de letras
  function gramaticaCampeones() {
    const s = new Set(["letra", "con", "la", "el"]);
    for (const id of Object.keys(E().campeones)) {
      const ns = [nom(id)].concat(B.apodos(id), (window.APODOS_EXTRA || {})[id] || []);
      for (const n of ns) for (const w of sinAc(n).replace(/[^a-zñ ]/g, " ").split(/\s+/)) if (w.length >= 2 || /^[a-z]$/.test(w)) s.add(w);
    }
    for (const w of ["a", "be", "ce", "de", "e", "efe", "ge", "hache", "i", "jota", "ka", "ele", "eme", "ene", "o", "pe", "cu", "erre", "ese", "te", "u", "uve", "ve", "doble", "equis", "ye", "zeta", "griega"]) s.add(w);
    return [...s, "[unk]"];
  }
  // la burbuja avisa si el reconocimiento no respondió en 15 s
  function micColgado() { if (escuchando) { V.parar(); if (window.VOZ_ANDROID) window.VOZ_ANDROID.error("No te escuché: el reconocimiento de voz no respondió."); } }
  async function escuchar() {
    if (apkViejo) { pintarNativo(); decir("Tu app es la versión anterior y no tiene micrófono. Toca \"Descargar APK nuevo\" e instálalo encima.", { callado: true }); return; }
    if (escuchando) { V.parar(); return; }
    // primera vez sin partida: empieza el draft
    if (S.fase === "inicio" || S.fase === "fin") { sincronizar(); empezarDraft(); guardar(); pintar(); }
    const dest = S.slot ? (S.slot.lado === "ali" ? LN[S.slot.l] : "Rival " + (S.slot.i + 1)) + ": " : "";
    // si vas a decir un campeón, el reconocedor solo puede contestar con campeones y letras
    const soloCamp = S.fase === "draft" && (S.slot || (S.pend && ["elige_camp", "letra"].includes(S.pend.clave)));
    escuchando = true; $("#pt-mic").classList.add("oye"); $("#pt-oye").textContent = "Te escucho…"; globo("🎤 " + dest + "te escucho… (toca la burbuja para terminar)", []);
    try {
      const r = await V.escuchar((p) => { $("#pt-oye").textContent = "“" + p + "”"; globo("🎤 “" + p + "”  (toca para terminar)", []); }, soloCamp ? { gramatica: gramaticaCampeones() } : null);
      escuchando = false; $("#pt-mic").classList.remove("oye");
      $("#pt-oye").textContent = "“" + r.texto + "”";
      await procesar(r.texto, r.alternativas);
    } catch (e) {
      escuchando = false; $("#pt-mic").classList.remove("oye");
      fallosMic++;
      const tip = /escuch|fall|respond/i.test(e.message) && fallosMic % 3 === 1 ? " Si el chat de voz de Wild Rift tiene tu micrófono encendido, apágalo: Android le da el audio al juego y yo oigo silencio." : "";
      $("#pt-oye").textContent = e.message; S.slot = null; mostrar(e.message + tip);
      try { if (window.AndroidWR && window.AndroidWR.escuchaFin) window.AndroidWR.escuchaFin(); } catch (e2) {}
    }
  }
  $("#pt-mic").addEventListener("click", escuchar);
  $("#pt-form").addEventListener("submit", (ev) => { ev.preventDefault(); const v = $("#pt-texto").value; $("#pt-texto").value = ""; if (S.fase === "inicio" || S.fase === "fin") { empezarDraft(); guardar(); } procesar(v, []); });
  async function conOcupado(fn) {
    if (ocupado) return; sincronizar(); ocupado = true; pintar();
    try { await fn(); } catch (e) { decir("Error: " + e.message, { callado: true }); console.error(e); }
    ocupado = false; guardar(); pintar();
  }
  function preguntaRapida(q, etiqueta) {
    conOcupado(() => { S.chat.push({ q: "u", texto: etiqueta, t: reloj(), h: ahora() }); return ejecutar(etiqueta, [{ tipo: "pregunta", campeon: null, rol: null, lado: null, valor: null, texto: q }], "", null); });
  }
  document.querySelector(".pt-rapidas").addEventListener("click", (ev) => { const b = ev.target.closest("[data-q]"); if (b) preguntaRapida(b.dataset.q, b.textContent); });
  // menú de la burbuja (mantener presionado): detalles y preguntas rápidas
  const MENU = { "¿Peleo?": "pelea", "¿Qué hago?": "que_hago", "¿Qué compro?": "compra", "Objetivo": "objetivo", "Plan": "plan" };
  function detalles() {
    sincronizar();
    if (S.fase === "draft" && !S.t0) { S.menu = false; return mostrar(""); }
    if (S.fase === "partida" || S.t0) return menuPartida();
    const l = [];
    const s = semaforo(); if (s) l.push((s.color === "verde" ? "🟢 " : s.color === "rojo" ? "🔴 " : "🟡 ") + s.razon);
    if (S.t0) l.push("⏱ " + mmss(reloj()) + (proximoObjetivo() ? ` · ${TN[proximoObjetivo().o]} ${proximoObjetivo().sale - reloj() <= 0 ? "ya" : "en " + mmss(proximoObjetivo().sale - reloj())}` : ""));
    const tm = [];
    for (const [id, hs] of Object.entries(S.sums)) for (const [h, at] of Object.entries(hs)) if (at > ahora()) tm.push(`${nom(id)} sin ${NH[h] || h} ${mmss((at - ahora()) / 1000)}`);
    for (const [id, at] of Object.entries(S.muertos)) if (at > ahora()) tm.push(`${nom(id)} muerto ${Math.ceil((at - ahora()) / 1000)}s`);
    if (tm.length) l.push(tm.join(" · "));
    if (S.pend) l.push("❓ " + S.pend.texto + (S.cola.length > 1 ? ` (+${S.cola.length - 1})` : ""));
    const ops = S.fase === "inicio" || S.fase === "fin" ? ["Empezar draft", "Abrir panel"]
      : S.fase === "draft" ? (S.pend ? ["Responder pregunta"] : []).concat([EMPEZO, "Plan", NUEVO, "Abrir panel"])
      : (S.pend ? ["Responder pregunta"] : []).concat(["¿Peleo?", "¿Qué hago?", "¿Qué compro?", "Objetivo", "Terminar partida", NUEVO, "Abrir panel"]);
    S.menu = true;
    globo(l.join("\n") || "Toca la burbuja para hablar.", ops);
  }
  // ---------- partida por toques ----------
  const T = { FLASH: "⚡ Gastó Flash", ULTI: "💥 Gastó ulti", OTROH: "✨ Otro hechizo", MURIO: "☠ Murió rival", BASER: "🏠 Rival a base", MURIOA: "🩸 Murió aliado",
    MORI: "💀 Morí", COMPRE: "🛒 Fui a base", JUNGLA: "👁 Vi su jungla", MAPA: "🗺 Mapa", OBJ: "🐉 Objetivos", RELOJ: "⏱ Reloj" };
  const SUMS_ES = { "Ignición": "Ignite", "Curar": "Heal", "Barrera": "Barrier", "Fantasmal": "Ghost", "Extenuación": "Exhaust", "Limpiar": "Cleanse", "Teleportar": "Teleport", "Golpe": "Smite" };
  const LADO_MAPA = { Top: "b", Mid: "m", Bot: "a" };
  const accion = (tipo, x) => Object.assign({ tipo, campeon: null, rol: null, lado: null, valor: null, texto: null }, x || {});
  function estadoCorto() {
    const l = [];
    const s = semaforo(); if (s) l.push((s.color === "verde" ? "🟢 " : s.color === "rojo" ? "🔴 " : "🟡 ") + s.razon);
    if (S.t0) { const po = proximoObjetivo(); l.push("⏱ " + mmss(reloj()) + (po ? ` · ${TN[po.o]} ${po.sale - reloj() <= 0 ? "ya" : "en " + mmss(po.sale - reloj())}` : "")); }
    const tm = [];
    for (const [id, hs] of Object.entries(S.sums)) for (const [h, at] of Object.entries(hs)) if (at > ahora()) tm.push(`${corto(id)} sin ${NH[h] || h} ${mmss((at - ahora()) / 1000)}`);
    for (const [id, at] of Object.entries(S.ultis)) if (at > ahora()) tm.push(`${corto(id)} sin ulti ${mmss((at - ahora()) / 1000)}`);
    for (const [id, at] of Object.entries(S.muertos)) if (at > ahora()) tm.push(`${corto(id)} muerto ${Math.ceil((at - ahora()) / 1000)}s`);
    if (tm.length) l.push(tm.join(" · "));
    return l.join("\n");
  }
  function menuPartida(txt) {
    limpiarCola(["toque"]);
    S.menu = "partida";
    const filas = [[T.FLASH, T.ULTI, T.OTROH], [T.MURIO, T.BASER, T.MURIOA], [T.MORI, T.COMPRE, T.JUNGLA], [T.MAPA, T.OBJ, T.RELOJ],
      ["¿Peleo?", "¿Qué hago?", "¿Qué compro?"], ["Terminar partida", NUEVO, PANEL]];
    if (S.pend) filas.unshift(["❓ " + S.pend.texto.slice(0, 40)]);
    globo((txt ? txt + "\n\n" : "") + (estadoCorto() || "¿Qué pasó?"), filas);
    guardar();
  }
  // un paso del menú: pregunta con botones que no se vence sola
  function paso(texto, opciones, meta, filas) {
    limpiarCola(["toque"]); S.menu = false;
    encolar({ clave: "toque", texto, opciones, filas: filas || null, meta, dura: 0 }, true);
    guardar(); mostrar("");
  }
  function pedirRival(texto, acc) {
    const ids = S.riv.map((r) => r.id);
    if (!ids.length) return menuPartida("No hay rivales anotados. Agrégalos en el draft (🔄 Nuevo draft) o en el panel.");
    const rv = rivalDeLinea(); ids.sort((a, b) => (b === rv) - (a === rv)); // tu rival de línea primero
    paso(texto, ids.map(nom), { p: "camp", acc, ids });
  }
  function pedirAliado(texto, acc) {
    const ids = Object.values(aliadosPorLinea()).filter((id) => id && id !== S.yo);
    if (!ids.length) return hacer(T.MURIOA, [accion(acc.tipo)]);
    paso(texto, ids.map(nom), { p: "camp", acc, ids });
  }
  // aplica lo tocado como si lo hubieras dicho y muestra la respuesta
  function hacer(etiqueta, acciones, extra) {
    limpiarCola(["toque"]); S.menu = false;
    conOcupado(() => { S.chat.push({ q: "u", texto: "(toque) " + etiqueta, t: reloj(), h: ahora() }); evento("toque", { etiqueta }); return ejecutar(etiqueta, acciones, extra || "", null); });
  }
  function ajustarReloj(seg) {
    if (!S.t0) { const s = { txt: [] }; empezarReloj(Math.max(0, seg), s); return; }
    S.t0 = Math.min(ahora(), S.t0 - seg * 1000); iniciarObjetivos();
  }
  function pasoReloj() {
    const ops = ["−1 min", "−30 s", "−10 s", "+10 s", "+30 s", "+1 min", "Poner 0:00"];
    paso(`Reloj de la partida: ${S.t0 ? mmss(reloj()) : "sin empezar"}. Corrígelo con los botones.`, ops, { p: "reloj" }, [ops.slice(0, 3), ops.slice(3, 6), [ops[6]]]);
  }
  function toque(op) {
    const p = S.pend && S.pend.clave === "toque" ? S.pend : null;
    if (op === ATRAS) return menuPartida();
    if (!p) { // menú principal
      switch (op) {
        case T.FLASH: return pedirRival("¿Quién gastó Flash?", accion("hechizo_rival", { texto: "Flash" }));
        case T.ULTI: return pedirRival("¿Quién gastó la ulti?", accion("ulti_rival"));
        case T.OTROH: return paso("¿Qué hechizo?", Object.keys(SUMS_ES), { p: "hechizo" });
        case T.MURIO: return pedirRival("¿Quién murió?", accion("muere_rival"));
        case T.BASER: return pedirRival("¿Quién se fue a base?", accion("rival_base"));
        case T.MURIOA: return pedirAliado("¿Qué aliado murió?", accion("muere_aliado"));
        case T.MORI: return hacer(op, [accion("muero")]);
        case T.COMPRE: return hacer(op, [accion("base")]);
        case T.JUNGLA: return paso("¿Dónde viste a su jungla?", ["En mi línea", "Arriba", "Medio", "Abajo"], { p: "jungla" });
        case T.MAPA: return paso("¿Qué cambió en el mapa?", ["Torre de ellos", "Torre nuestra", "Inhibidor de ellos", "Inhibidor nuestro"], { p: "mapa" }, [["Torre de ellos", "Torre nuestra"], ["Inhibidor de ellos", "Inhibidor nuestro"]]);
        case T.OBJ: return paso("¿Qué objetivo?", ["Dragón", "Heraldo", "Barón", "Anciano", "⏱ Corregir aparición"], { p: "obj" }, [["Dragón", "Heraldo"], ["Barón", "Anciano"], ["⏱ Corregir aparición"]]);
        case T.RELOJ: return pasoReloj();
      }
      return false;
    }
    const m = p.meta;
    switch (m.p) {
      case "camp": { const i = p.opciones.indexOf(op); if (i < 0) return false; const a = Object.assign({}, m.acc, { campeon: m.ids[i] }); return hacer(op, [a]); }
      case "hechizo": return pedirRival(`¿Quién gastó ${op}?`, accion("hechizo_rival", { texto: SUMS_ES[op] || "Flash" }));
      case "jungla": return hacer("Jungla " + op, [accion("visto", { rol: "j", texto: op === "En mi línea" ? "mi_linea" : sinAc(op).toLowerCase() })]);
      case "mapa": return paso(`${op}: ¿en qué línea?`, ["Top", "Mid", "Bot"], { p: "mapa_l", que: op });
      case "mapa_l": {
        const torre = /torre/i.test(m.que), deEllos = /ellos/.test(m.que);
        if (torre) return paso(`${m.que} en ${op}: ¿cuál?`, ["1ª torre", "2ª torre", "Torre de base"], { p: "mapa_t", que: m.que, l: op });
        S.mapa = S.mapa || { aliado: {}, rival: {} };
        (S.mapa[deEllos ? "rival" : "aliado"])["inhib_" + LADO_MAPA[op]] = reloj();
        const vuelve = reloj() != null ? ` Vuelve a aparecer ~${mmss(reloj() + 240)}.` : "";
        return hacer(`Inhibidor ${deEllos ? "de ellos" : "nuestro"} ${op}`, [],
          deEllos ? `Inhibidor de ${op} de ellos caído: nuestros súper súbditos empujan ${op}. Aprovechen para presionar otra línea o ir a Barón/Dragón.${vuelve}`
            : `Perdieron el inhibidor de ${op}: salen súper súbditos de ellos por ahí. Despejen esa oleada antes de pelear objetivos.${vuelve}`);
      }
      case "mapa_t": {
        const deEllos = /ellos/.test(m.que), n = op === "Torre de base" ? 3 : parseInt(op, 10);
        S.mapa = S.mapa || { aliado: {}, rival: {} };
        (S.mapa[deEllos ? "rival" : "aliado"])[LADO_MAPA[m.l]] = Math.max(n, (S.mapa[deEllos ? "rival" : "aliado"])[LADO_MAPA[m.l]] || 0);
        return hacer(`${m.que} ${m.l} ${op}`, [accion("torre", { lado: deEllos ? "aliado" : "rival" })], `${m.que} de ${m.l} (${op}) caída.`);
      }
      case "obj":
        if (op === "⏱ Corregir aparición") return paso("¿Qué objetivo corrijo?", ["Dragón", "Heraldo", "Barón"], { p: "obj_t" });
        return paso(`${op}: ¿quién lo tomó?`, ["Nosotros", "Ellos"], { p: "obj_l", o: op });
      case "obj_l": { const o = { "Dragón": "dragon", "Heraldo": "heraldo", "Barón": "baron", "Anciano": "anciano" }[m.o]; return hacer(`${m.o} ${op}`, [accion("objetivo", { texto: o, lado: op === "Nosotros" ? "aliado" : "rival" })]); }
      case "obj_t": return paso(`${op}: ¿en cuánto aparece?`, ["Ya está", "30 s", "1 min", "2 min", "3 min", "4 min"], { p: "obj_en", o: op });
      case "obj_en": { const o = { "Dragón": "dragon", "Heraldo": "heraldo", "Barón": "baron" }[m.o]; const s = op === "Ya está" ? 0 : /min/.test(op) ? parseInt(op, 10) * 60 : parseInt(op, 10); return hacer(`${m.o} en ${op}`, [accion("objetivo_en", { texto: o, valor: s })]); }
      case "reloj": {
        const d = { "−1 min": -60, "−30 s": -30, "−10 s": -10, "+10 s": 10, "+30 s": 30, "+1 min": 60 }[op];
        if (op === "Poner 0:00") { const s = { txt: [] }; empezarReloj(0, s); } else if (d != null) ajustarReloj(d); else return false;
        guardar(); pintar(); return pasoReloj();
      }
    }
    return false;
  }
  // tocar la burbuja: en el draft muestra las casillas; en partida, el menú de toques
  function tocarBurbuja() {
    sincronizar();
    if (S.fase === "partida" || S.t0) return menuPartida();
    mostrar("");
  }
  // responder (botones de la app o del globo)
  function tocarCasilla(sl) { S.slot = null; S.menu = false; pedirLetra(sl); guardar(); pintar(); mostrar(""); }
  function responder(opcion, auto) {
    sincronizar();
    if (casillas[opcion] && S.fase === "draft" && !(S.pend && (S.pend.opciones || []).includes(opcion))) { S.menu = false; return tocarCasilla(casillas[opcion]); }
    if ((S.menu === "partida" || (S.pend && S.pend.clave === "toque")) && toque(opcion) !== false) return;
    if (opcion.startsWith("❓ ")) { S.menu = false; return mostrar(""); }
    const p0 = S.pend;
    if (p0 && ["elige_camp", "letra", "rec"].includes(p0.clave)) {
      const sl = (p0.meta && p0.meta.sl) || { lado: "ali", l: S.rol };
      const listo = (msg) => { guardar(); pintar(); mostrar(msg || ""); };
      if (opcion === LETRA_B) { S.menu = false; quitarPendiente(p0); pedirLetra(sl); return listo(); }
      if (opcion === REPETIR) { S.menu = false; quitarPendiente(p0); return tocarCasilla(sl); }
      if (opcion === MAS && p0.meta) { S.menu = false; opcionesLetra(sl, p0.meta.letra, "", (p0.meta.desde || 0) + 9); return listo(); }
      if (opcion === VACIAR) { S.menu = false; quitarPendiente(p0); vaciarCasilla(sl); return listo((sl.lado === "ali" ? LN[sl.l] : "Rival " + (sl.i + 1)) + " vacía."); }
      if (p0.clave === "letra" && (p0.meta.ids || []).map(nom).includes(opcion)) { S.menu = false; quitarPendiente(p0); return listo(ponerEnCasilla(sl, p0.meta.ids[(p0.meta.ids || []).map(nom).indexOf(opcion)])); }
      if (p0.clave === "rec" && idDeNombre(opcion)) { S.menu = false; quitarPendiente(p0); return listo(ponerEnCasilla(sl, idDeNombre(opcion))); }
      if (p0.clave === "letra" && p0.opciones.includes(opcion)) { S.menu = false; quitarPendiente(p0); opcionesLetra(sl, opcion.toLowerCase(), ""); return listo(); }
      if (p0.clave === "elige_camp") { const i = p0.opciones.indexOf(opcion); if (i >= 0) {
        S.menu = false; quitarPendiente(p0);
        const id = p0.meta.ids[i];
        // aprende: la próxima vez que oiga eso, es este campeón
        for (const o of p0.meta.oido || []) if (o && !B.letraDicha(o)) B.agregarApodo(id, o);
        gram = null;
        return listo(ponerEnCasilla(sl, id));
      } }
    }
    if (opcion === METOCA) { S.menu = false; meToca(); guardar(); pintar(); return; }
    if (opcion === MIC || opcion === OTRA) { S.menu = false; S.slot = null; if (opcion === MIC) limpiarCola(["elige_camp", "letra"]); return escuchar(); }
    if (opcion === VOLVER) { S.menu = false; limpiarCola(["rec", "casilla", "letra", "elige_camp"]); guardar(); pintar(); return mostrar(""); }
    if (opcion === EMPDRAFT || opcion === NUEVO || /^nuevo draft$/i.test(opcion)) { S.menu = false; empezarDraft(); return; }
    if (opcion === PANEL) { S.menu = false; try { window.AndroidWR.panel(true); } catch (e) {} return; }
    if (opcion === EMPEZO || (S.menu && opcion === "Empezó (0:00)")) { S.menu = false; if (S.pend && S.pend.clave === "carga") quitarPendiente(); arrancar(); return; }
    if (S.menu) {
      S.menu = false;
      if (opcion === "Abrir panel") { try { window.AndroidWR.panel(true); } catch (e) {} return; }
      if (opcion === "Empezar draft") { empezarDraft(); guardar(); pintar(); return; }
      if (opcion === "Terminar partida") { terminarPartida(); guardar(); pintar(); return; }
      if (opcion === "Responder pregunta") { mostrar(""); return; }
      if (MENU[opcion]) return preguntaRapida(MENU[opcion], opcion);
    }
    const p = S.pend; if (!p) return;
    const r0 = sinAc(opcion).toLowerCase();
    if (p.clave === "reiniciar") {
      quitarPendiente();
      if (/nuevo draft/.test(r0)) empezarDraft();
      else if (/remake/.test(r0)) { const s = { txt: [] }; terminar("remake", s); empezarDraft(); }
      else if (/termin/.test(r0)) terminarPartida();
      else if (/0:00|reloj/.test(r0)) { const s = { txt: [] }; empezarReloj(0, s); mostrar(s.txt.join(" ")); }
      else mostrar("Ok, sigue el mismo reloj.");
      guardar(); pintar(); return;
    }
    // las preguntas de Claude (y las abiertas) se contestan con Claude, que ve la pregunta en el estado
    if (p.clave === "claude" && C.principal()) { quitarPendiente(); procesar(opcion, []); return; }
    if (/^otra$/.test(r0) && p.clave === "runa") { mostrar("Dime cuál (\"lleva Electrocutar\")."); return; }
    const resp = r0 === "si" ? "si" : r0 === "no" ? "no" : r0 === "no se" || r0 === "no vi" ? "no se" : r0;
    conOcupado(() => { S.chat.push({ q: "u", texto: (auto ? "(asumido) " : "") + opcion, t: reloj(), h: ahora() }); return ejecutar(opcion, [{ tipo: "respuesta", campeon: null, rol: null, lado: null, valor: null, texto: resp }], "", null); });
  }
  $("#pt-draft").addEventListener("click", (ev) => {
    const d = ev.target.closest("[data-slot]"); if (!d || S.fase !== "draft" || S.t0) return;
    const [lado, v] = d.dataset.slot.split(":");
    tocarCasilla(lado === "ali" ? { lado, l: v } : { lado, i: Math.max(0, +v) });
  });
  $("#pt-preg").addEventListener("click", (ev) => {
    if (ev.target.closest("[data-saltar]")) { sincronizar(); quitarPendiente(); guardar(); pintar(); mostrar(""); return; }
    const b = ev.target.closest("[data-r]"); if (b) { S.menu = false; responder(b.dataset.r); }
  });
  $("#pt-empezar").addEventListener("click", () => {
    sincronizar();
    if (S.fase === "inicio" || S.fase === "fin") { empezarDraft(); guardar(); pintar(); return; }
    if (!S.t0) { if (S.pend && S.pend.clave === "carga") quitarPendiente(); arrancar(); return; }
    encolar({ clave: "reiniciar", texto: "¿Qué hacemos?", opciones: ["Terminar partida", "Remake", "Nuevo draft", "Reloj a 0:00", "Cancelar"], dura: 0 }, true);
    mostrar(""); guardar(); pintar();
  });

  // ---------- ajustes del asistente ----------
  function pintarAjustes() {
    const c = C.cfg();
    $("#pt-key").value = c.key ? "••••••••" + c.key.slice(-4) : "";
    $("#pt-modelo").value = c.modelo || "claude-opus-5-5";
    $("#pt-siempre").checked = c.siempre !== false;
    const ap = aprende();
    $("#pt-aprende").textContent = `Aprendizaje: ${ap.partidas} de ${META_PARTIDAS} partidas con Claude · ${Object.keys(ap.frases).length} frases y ${ap.decisiones.length} decisiones guardadas.`;
    $("#pt-hablar").checked = !!pref.hablar; $("#pt-hechizos").checked = !!pref.hechizos; $("#pt-avisos").checked = !!pref.avisos;
    $("#pt-retraso").value = pref.retraso;
    $("#pt-motor").value = pref.motorVoz || "local";
    $("#pt-tiempos").innerHTML = ["dragon", "heraldo", "baron", "anciano"].map((o) => {
      const [a, b] = pref.tiempos[o];
      return (o !== "anciano" ? `<label class="ed-c"><span>${TN[o]}: aparece</span><input data-o="${o}" data-i="0" value="${mmss(a)}" inputmode="numeric"></label>` : "") +
        (o !== "heraldo" ? `<label class="ed-c"><span>${TN[o]}: reaparece tras</span><input data-o="${o}" data-i="1" value="${mmss(b)}" inputmode="numeric"></label>` : "");
    }).join("");
    $("#pt-burbuja").hidden = !(window.AndroidWR && window.AndroidWR.burbuja) || MINI;
    if (!$("#pt-burbuja").hidden) $("#pt-burbuja").textContent = window.AndroidWR.burbujaActiva && window.AndroidWR.burbujaActiva() ? "Quitar burbuja flotante" : "Activar burbuja flotante";
  }
  $("#pt-cfg").addEventListener("click", () => { pintarAjustes(); $("#pt-ajustes").hidden = !$("#pt-ajustes").hidden; });
  $("#pt-cerrar-cfg").addEventListener("click", () => { $("#pt-ajustes").hidden = true; });
  $("#pt-key").addEventListener("change", (ev) => { const c = C.cfg(); const v = ev.target.value.trim(); if (v.startsWith("••")) return; c.key = v; C.guardarCfg(c); $("#pt-cfg-msg").textContent = v ? "Clave guardada en este teléfono." : "Clave borrada."; pintarAjustes(); });
  $("#pt-modelo").addEventListener("change", (ev) => { const c = C.cfg(); c.modelo = ev.target.value; C.guardarCfg(c); });
  $("#pt-siempre").addEventListener("change", (ev) => { const c = C.cfg(); c.siempre = ev.target.checked; C.guardarCfg(c); });
  for (const k of ["hablar", "hechizos", "avisos"]) $("#pt-" + k).addEventListener("change", (ev) => { pref[k] = ev.target.checked; guardarPref(); });
  $("#pt-motor").addEventListener("change", (ev) => { pref.motorVoz = ev.target.value; guardarPref(); });
  $("#pt-retraso").addEventListener("change", (ev) => { const v = Math.max(0, Math.min(30, +ev.target.value || 0)); pref.retraso = v; ev.target.value = v; guardarPref(); });
  $("#pt-tiempos").addEventListener("change", (ev) => {
    const el = ev.target; if (!el.dataset.o) return;
    const m = el.value.match(/^(\d{1,2})(?::(\d{1,2}))?$/); if (!m) { el.value = mmss(pref.tiempos[el.dataset.o][+el.dataset.i]); return; }
    pref.tiempos[el.dataset.o] = pref.tiempos[el.dataset.o].slice(); pref.tiempos[el.dataset.o][+el.dataset.i] = +m[1] * 60 + (m[2] ? +m[2] : 0); guardarPref();
    sincronizar(); for (const o of Object.keys(S.obj)) if (S.obj[o] && S.obj[o].auto) delete S.obj[o]; if (S.t0) iniciarObjetivos(); guardar(); pintar();
  });
  $("#pt-probar").addEventListener("click", async () => {
    $("#pt-cfg-msg").textContent = "Probando…";
    try { const t0 = performance.now(); await C.probar(); $("#pt-cfg-msg").textContent = `Claude responde bien (${((performance.now() - t0) / 1000).toFixed(1)} s).`; }
    catch (e) { $("#pt-cfg-msg").textContent = e.message; }
  });
  $("#pt-burbuja").addEventListener("click", () => {
    try { const on = !(window.AndroidWR.burbujaActiva && window.AndroidWR.burbujaActiva()); window.AndroidWR.burbuja(on); if (!on) $("#pt-cfg-msg").textContent = "Burbuja quitada."; setTimeout(() => { pintarAjustes(); pintarNativo(); }, 800); } catch (e) {}
  });
  $("#pt-registro").addEventListener("click", () => {
    const txt = JSON.stringify({ registro: leer("wr-registro", []), actual: S, apodos: leer("wr-apodos", {}), aprendizaje: aprende() }, null, 1);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" }));
    a.download = "wr-picks-registro-" + new Date().toISOString().slice(0, 10) + ".json"; document.body.appendChild(a); a.click(); a.remove();
    $("#pt-cfg-msg").textContent = "Registro exportado (" + leer("wr-registro", []).length + " partidas guardadas).";
  });

  // APK viejo (WebView sin el puente nativo): el micrófono del navegador no funciona dentro de la app
  const APK_URL = "https://github.com/repairorly22/wr-picks/releases/latest/download/wr-picks.apk";
  const enWebView = /; wv\)|\bwv\b.*Chrome/.test(navigator.userAgent);
  const apkViejo = enWebView && !(window.AndroidWR && window.AndroidWR.escuchar);
  function pintarNativo() {
    const b = $("#pt-aviso-apk");
    if (apkViejo) {
      b.hidden = false;
      b.innerHTML = `<b>Instala la versión nueva de la app</b> para usar el micrófono y la burbuja. Tu app es la versión anterior (sin voz).<a class="btn-mini" href="${APK_URL}" target="_blank" rel="noopener">Descargar APK nuevo</a>`;
    } else b.hidden = true;
    const bb = $("#pt-burbuja-top");
    bb.hidden = !(window.AndroidWR && window.AndroidWR.burbuja) || MINI;
    if (!bb.hidden) bb.textContent = window.AndroidWR.burbujaActiva && window.AndroidWR.burbujaActiva() ? "Quitar burbuja" : "Burbuja";
  }
  $("#pt-burbuja-top").addEventListener("click", () => $("#pt-burbuja").click());

  // modo burbuja (APK): solo el asistente, compacto
  if (MINI) { document.body.classList.add("mini"); UI.irA("partida"); setTimeout(() => {
    sincronizar();
    // un draft o partida de hace más de 75 minutos ya terminó: empieza limpio
    if (S.fase !== "inicio" && S.fase !== "fin" && ahora() - (S.creada || 0) > 75 * 60000) { archivar(null); S = nuevo("inicio"); guardar(); pintar(); }
    mostrar("");
  }, 1500); }
  setInterval(tick, 1000);
  window.ASISTENTE = {
    abrir() { sincronizar(); pintar(); pintarNativo(); },
    avisoNativo(t) { decir(t, { callado: true }); $("#pt-cfg-msg").textContent = t; guardar(); pintar(); },
    escuchar: tocarBurbuja, escucharVoz: escuchar, toque, procesar, responder, detalles, empezarDraft, micColgado,
    estado: () => S,
    _test: { aplicar, pelea, compra, objetivo, queHago, plan, semaforo, recomendados, nuevo: () => { S = nuevo(); guardar(); } },
  };
  pintar(); pintarNativo();
})();
