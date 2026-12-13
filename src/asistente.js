// Asistente de partida por voz: draft hablado, reloj, objetivos, hechizos y reapariciones de los rivales,
// "¿peleo?" con el simulador en vivo, compras, preguntas cortas automáticas y registro de partidas.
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

  // ---------- preferencias ----------
  // tiempos [primera aparición, reaparición] en segundos del reloj del juego (editables: cambian con los parches)
  const TIEMPOS = { dragon: [360, 240], heraldo: [360, 0], baron: [660, 300], anciano: [0, 360] };
  const TN = { dragon: "Dragón", heraldo: "Heraldo", baron: "Barón", anciano: "Dragón anciano" };
  let pref = Object.assign({ hablar: false, hechizos: true, avisos: true, tiempos: TIEMPOS }, leer("wr-asis", {}));
  pref.tiempos = Object.assign({}, TIEMPOS, pref.tiempos || {});
  const guardarPref = () => escribir("wr-asis", pref);

  // ---------- estado de la partida ----------
  const nuevo = () => ({ v: 1, rev: 0, yo: null, rol: R.getLinea(), ali: {}, riv: [], bans: [], t0: null, sums: {}, ultis: {}, muertos: {},
    obj: {}, drag: { aliado: 0, rival: 0 }, yoEst: {}, rivEst: {}, visto: {}, falta: {}, avisados: {}, pend: null, chat: [], eventos: [], creada: ahora(), ultAviso: 0 });
  let S = leer("wr-partida", null) || nuevo();
  function guardar() { S.rev = (S.rev || 0) + 1; escribir("wr-partida", S); }
  function sincronizar() { const x = leer("wr-partida", null); if (x && (x.rev || 0) > (S.rev || 0)) S = x; }
  const reloj = () => (S.t0 ? (ahora() - S.t0) / 1000 : null);

  // ---------- aprendizaje: lo que Claude interpreta y decide queda guardado en el teléfono ----------
  // frases → acciones (el intérprete local las reutiliza tal cual), decisiones (para revisar y ajustar el motor)
  const META_PARTIDAS = 4;
  const aprende = () => Object.assign({ frases: {}, decisiones: [], partidas: 0 }, leer("wr-aprende", {}));
  const normF = (t) => window.BUSCAR.sinAcentos(t || "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  function aprenderFrase(texto, acciones) {
    const k = normF(texto); if (!k || k.length > 140 || !acciones.length) return;
    if (acciones.some((a) => a.tipo === "respuesta" || a.tipo === "reloj" || a.tipo === "objetivo_hora")) return; // dependen del momento
    const a = aprende(); a.frases[k] = acciones;
    const ks = Object.keys(a.frases); if (ks.length > 800) for (const x of ks.slice(0, ks.length - 800)) delete a.frases[x];
    escribir("wr-aprende", a);
  }
  function aprenderDecision(o) { const a = aprende(); a.decisiones.push(Object.assign({ fecha: new Date().toISOString(), reloj: reloj() != null ? Math.round(reloj()) : null, yo: S.yo, rival: rivalDeLinea() }, o)); a.decisiones = a.decisiones.slice(-500); escribir("wr-aprende", a); }

  // ---------- registro (para aprender de tus partidas) ----------
  function archivar(resultado) {
    if (!S.chat.length) return;
    if (S.eventos.some((e) => e.fuente === "claude")) {
      const a = aprende(); a.partidas++; escribir("wr-aprende", a);
      if (a.partidas === META_PARTIDAS) setTimeout(() => decir(`Ya van ${META_PARTIDAS} partidas con Claude. El intérprete local ya conoce tus frases; si quieres probarlo solo, apaga "Claude principal" en ⚙.`, { callado: true }), 1500);
    }
    const reg = leer("wr-registro", []);
    reg.push({ fecha: new Date(S.creada).toISOString(), yo: S.yo, rol: S.rol, ali: S.ali, riv: S.riv, bans: S.bans, resultado: resultado || null, duracion: reloj(), chat: S.chat, eventos: S.eventos });
    escribir("wr-registro", reg.slice(-30));
  }
  const evento = (tipo, datos) => { S.eventos.push(Object.assign({ t: reloj() != null ? Math.round(reloj()) : null, h: ahora(), tipo }, datos || {})); if (S.eventos.length > 400) S.eventos.shift(); };

  // ---------- líneas de los rivales ----------
  function asignacion() {
    if (!S.riv.length) return { porLinea: {}, picks: [], candidatos: {} };
    return EQ.asignarLineas(S.riv.map((r) => ({ id: r.id, l: r.l || undefined })));
  }
  const rivalesPorLinea = () => asignacion().porLinea;
  function rivalDeLinea() { const a = asignacion(); return a.porLinea[S.rol] || null; }
  function aliadosPorLinea() { const o = Object.assign({}, S.ali); if (S.yo) o[S.rol] = S.yo; return o; }

  // pasa el draft a la pestaña Draft (y la línea propia a la app)
  function volcarDraft() {
    if (S.rol && S.rol !== R.getLinea()) { const b = document.querySelector(`#lineas button[data-l="${S.rol}"]`); if (b) b.click(); }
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
  const reciente = (o, seg) => o && o.h && ahora() - o.h < seg * 1000;
  function miNivel() { const t = reloj(); if (S.yoEst.nivel && reciente(S.yoEst.nivelH, 240)) return Math.min(15, S.yoEst.nivel + (t != null && S.yoEst.nivelT != null ? Math.floor(Math.max(0, t - S.yoEst.nivelT) / 75) : 0)); return nivelPorTiempo(t) || 6; }
  function nivelRival(id) {
    const r = S.rivEst[id] || {}, t = reloj();
    if (r.nivel && r.nivelH && ahora() - r.nivelH < 240000) return Math.min(15, r.nivel + (t != null && r.nivelT != null ? Math.floor(Math.max(0, t - r.nivelT) / 75) : 0));
    return nivelPorTiempo(t) || miNivel();
  }
  function buildDe(id, mia) {
    const c = E().campeones[id];
    const b = mia && window.MODS && window.MODS.build(id);
    if (b) return b.filter(Boolean);
    return [c.botas].concat(c.objs || []);
  }
  // objetos aproximados según el minuto (oro medio de un jugador de línea)
  function objetosPorTiempo(id, mia) {
    const t = reloj(); if (t == null) return [];
    let oro = Math.max(0, (t - 60) * 6.4);
    const l = buildDe(id, mia), botas = l.filter((o) => M.BOTAS.has(o)), resto = l.filter((o) => !M.BOTAS.has(o));
    const orden = resto.slice(0, 1).concat(botas.slice(0, 1), resto.slice(1));
    const out = [];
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
  const sumsDe = (id) => ((window.RUNAS && window.RUNAS.campeones[id] && window.RUNAS.campeones[id].h) || ["Flash", "Ignite"]).slice(0, 2);
  const sinSumRival = (id) => Object.entries(S.sums[id] || {}).filter(([, h]) => h > ahora()).map(([k]) => k);

  // ---------- aplicar acciones ----------
  function aplicar(a, salida) {
    const t = reloj(), c = a.campeon, txt = a.texto;
    switch (a.tipo) {
      case "aliado": {
        if (!c) break;
        // "Wukong es top" sin decir el equipo y Wukong ya es rival: corrige su línea
        const yaRival = S.riv.find((r) => r.id === c);
        if (yaRival && a.lado !== "aliado") { if (a.rol) { for (const r of S.riv) if (r.l === a.rol) r.l = null; yaRival.l = a.rol; } salida.draft = true; break; }
        if (S.yo === c && a.lado !== "aliado") { if (a.rol) S.rol = a.rol; salida.draft = true; break; }
        quitarDeTodo(c);
        let rol = a.rol;
        if (!rol) { const libres = LIN.filter((l) => !S.ali[l] && !(S.yo && l === S.rol)); rol = libres.sort((x, y) => (R.tierDe(c, y) ? 1 : 0) - (R.tierDe(c, x) ? 1 : 0))[0] || "b"; }
        if (S.yo && rol === S.rol && c !== S.yo) { salida.draft = true; break; }
        S.ali[rol] = c; salida.draft = true; evento("aliado", { c, rol }); break;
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
        S.yo = c; S.rol = a.rol || rolPrevio || S.rol || "b";
        salida.draft = true; salida.plan = true; evento("yo", { c }); break;
      }
      case "mi_rol": if (a.rol) { S.rol = a.rol; if (S.ali[a.rol] && !S.yo) { S.yo = S.ali[a.rol]; } delete S.ali[a.rol]; salida.draft = true; } break;
      case "ban": if (c && !S.bans.includes(c)) { S.bans.push(c); salida.txt.push("Baneado " + nom(c) + "."); } break;
      case "quitar": if (c) { quitarDeTodo(c); salida.draft = true; } break;
      case "inicio": S.t0 = ahora(); iniciarObjetivos(); salida.txt.push("Reloj en marcha desde 0:00."); evento("inicio"); break;
      case "reloj": if (a.valor != null) { S.t0 = ahora() - a.valor * 1000; iniciarObjetivos(); salida.txt.push("Reloj ajustado a " + mmss(a.valor) + "."); } break;
      case "nueva": archivar(txt || null); S = nuevo(); volcarDraft(); salida.txt.push("Partida nueva. Dime el draft cuando quieras."); break;
      case "fin": archivar(txt); salida.txt.push(txt === "gane" ? "¡Bien jugado! Guardé la partida en el registro." : "Guardada en el registro. La próxima será."); S.pend = null; S.t0 = null; salida.fin = true; break;
      case "hechizo_rival": {
        const id = c || rivalDeLinea(); if (!id) break;
        const h = txt || "Flash", cd = (M.SUMCD[h] || 150) * 1000;
        (S.sums[id] = S.sums[id] || {})[h] = ahora() + cd;
        salida.txt.push(`${nom(id)} sin ${NH[h] || h} hasta ${t != null ? mmss(t + cd / 1000) : "dentro de " + mmss(cd / 1000)}.`);
        evento("hechizo_rival", { c: id, h }); break;
      }
      case "hechizo_rival_listo": { const id = c || rivalDeLinea(); if (id && S.sums[id]) delete S.sums[id][txt || "Flash"]; break; }
      case "hechizo_mio": S.yoEst.sinFlash = ahora() + (M.SUMCD[txt || "Flash"] || 150) * 1000; salida.txt.push("Anotado: sin " + (NH[txt] || "Destello") + "."); break;
      case "ulti_rival": { const id = c || rivalDeLinea(); if (!id) break; const cdR = cdUlti(id); S.ultis[id] = ahora() + cdR * 1000; salida.txt.push(`${nom(id)} sin ulti unos ${Math.round(cdR)} s.`); evento("ulti_rival", { c: id }); break; }
      case "ulti_rival_lista": { const id = c || rivalDeLinea(); if (id) { delete S.ultis[id]; (S.rivEst[id] = S.rivEst[id] || {}); if ((S.rivEst[id].nivel || 0) < 6) { S.rivEst[id].nivel = 6; S.rivEst[id].nivelH = ahora(); S.rivEst[id].nivelT = t; } } break; }
      case "ulti_mia": if (S.yo) S.yoEst.sinUlti = ahora() + cdUlti(S.yo) * 1000; break;
      case "ulti_mia_lista": delete S.yoEst.sinUlti; break;
      case "muere_rival": {
        const id = c || rivalDeLinea(); if (!id) break;
        const s = tReaparicion(nivelRival(id), t);
        S.muertos[id] = ahora() + s * 1000; delete S.falta[id];
        salida.txt.push(`${nom(id)} muerto ~${Math.round(s)} s.`); salida.tras = salida.tras || "muerte"; evento("muere_rival", { c: id }); break;
      }
      case "muero": S.yoEst.vida = 1; S.yoEst.vidaH = ahora(); S.yoEst.muerto = ahora() + tReaparicion(miNivel(), t) * 1000; salida.txt.push("Anotado. Revive en ~" + Math.round(tReaparicion(miNivel(), t)) + " s."); evento("muero", { c }); break;
      case "volvio": { const id = c || rivalDeLinea(); if (id) { delete S.muertos[id]; delete S.falta[id]; } break; }
      case "falta": { const id = c || rivalDeLinea(); if (id) { S.falta[id] = ahora(); salida.txt.push(`Ojo: ${nom(id)} no está en su línea. Cuidado con gank o rotación.`); evento("falta", { c: id }); } break; }
      case "visto": {
        const id = c || (a.rol === "j" ? rivalesPorLinea().j : null) || "jungla";
        S.visto[id] = { donde: txt || "mi_linea", h: ahora(), t }; delete S.falta[id];
        if (id === rivalesPorLinea().j || id === "jungla") salida.txt.push(textoJungla(txt));
        evento("visto", { c: id, donde: txt }); break;
      }
      case "objetivo": {
        const o = txt || "dragon";
        if (o === "dragon") { const lado = a.lado || "aliado"; S.drag[lado] = (S.drag[lado] || 0) + 1; }
        const rs = (pref.tiempos[o] || [0, 300])[1];
        if (!S.obj[o]) S.obj[o] = {};
        S.obj[o].sale = rs && t != null ? t + rs : null;
        if (o === "dragon" && (S.drag.aliado >= 4 || S.drag.rival >= 4)) { S.obj.dragon.sale = null; S.obj.anciano = { sale: t != null ? t + pref.tiempos.anciano[1] : null }; }
        salida.txt.push(`${TN[o]} ${a.lado === "rival" ? "para ellos" : a.lado === "aliado" ? "para tu equipo" : "tomado"}.` + (S.obj[o].sale ? ` Vuelve a las ${mmss(S.obj[o].sale)}.` : ""));
        evento("objetivo", { o, lado: a.lado }); break;
      }
      case "objetivo_hora": if (txt && a.valor != null) { S.obj[txt] = { sale: a.valor }; salida.txt.push(`${TN[txt]} a las ${mmss(a.valor)}.`); } break;
      case "base": S.yoEst.base = ahora(); salida.txt.push("Buen momento si tu oleada va hacia el rival."); break;
      case "mi_vida": if (a.valor != null) { S.yoEst.vida = a.valor; S.yoEst.vidaH = ahora(); } break;
      case "mi_oro": if (a.valor != null) { S.yoEst.oro = a.valor; S.yoEst.oroH = ahora(); salida.compra = salida.compra || !salida.pregunta; } break;
      case "mi_nivel": if (a.valor) { S.yoEst.nivel = a.valor; S.yoEst.nivelH = ahora(); S.yoEst.nivelT = t; } break;
      case "rival_vida": { const id = c || rivalDeLinea(); if (id && a.valor != null) { (S.rivEst[id] = S.rivEst[id] || {}).vida = a.valor; S.rivEst[id].vidaH = ahora(); } break; }
      case "rival_nivel": { const id = c || rivalDeLinea(); if (id && a.valor) Object.assign((S.rivEst[id] = S.rivEst[id] || {}), { nivel: a.valor, nivelH: ahora(), nivelT: t }); break; }
      case "pregunta": salida.pregunta = { q: txt || "que_hago", c }; break;
      case "respuesta": salida.respuesta = txt; break;
    }
  }
  const NH = { Flash: "Destello", Ignite: "Ignición", Ghost: "Fantasmal", Exhaust: "Extenuación", Barrier: "Barrera", Heal: "Curar", Cleanse: "Limpiar", Teleport: "Teleportar", Smite: "Golpe" };
  function cdUlti(id) { const R0 = (window.HAB[id] || {}).R; const cd = R0 && R0.cd; const n = nivelRival(id); return Array.isArray(cd) ? cd[n >= 11 ? (n >= 15 ? 2 : 1) : 0] || cd[0] : cd || 90; }
  function quitarDeTodo(c) { for (const l of Object.keys(S.ali)) if (S.ali[l] === c) delete S.ali[l]; S.riv = S.riv.filter((r) => r.id !== c); if (S.yo === c) S.yo = null; }
  function iniciarObjetivos() {
    const t = reloj();
    for (const o of ["dragon", "heraldo", "baron"]) if (!S.obj[o] || S.obj[o].sale == null || (S.obj[o].auto && S.obj[o].sale !== pref.tiempos[o][0])) S.obj[o] = { sale: pref.tiempos[o][0], auto: true };
    if (t != null && t > pref.tiempos.baron[0]) S.obj.heraldo = { sale: null };
  }
  function textoJungla(d) {
    const rol = S.rol;
    const lejos = (d === "abajo" && (rol === "b" || rol === "m")) || (d === "arriba" && (rol === "a" || rol === "s"));
    if (d === "mi_linea") return "La jungla rival está en tu línea: retrocede y no gastes Destello.";
    return lejos ? `Jungla rival ${d}: estás a salvo unos 30 s, puedes presionar.` : `Jungla rival ${d}: cerca de ti, juega seguro.`;
  }

  // ---------- respuestas (las decisiones) ----------
  function plan() {
    if (!S.yo) return "Dime cuál eres tú (\"yo soy …\") para darte el plan.";
    const rv = rivalDeLinea(), out = [];
    if (rv) {
      const r = R.resumen(S.yo, rv), fs = r.fs, tem = (fs[0] + fs[1] + fs[2] + fs[3]) / 4, tar = (fs[5] + fs[6]) / 2;
      const fase = (x) => (x > 0.12 ? "ganas" : x < -0.12 ? "pierdes" : "parejo");
      out.push(`Contra ${nom(rv)}: niveles 1-5 ${fase(tem)}, con 1 objeto ${fase(fs[4])}, con 2-3 objetos ${fase(tar)}.`);
      if (r.estilo && r.estilo.texto) out.push(limpiar(r.estilo.texto));
      if (r.estilo && r.estilo.avisos && r.estilo.avisos.length) out.push("Ojo: " + r.estilo.avisos.map(limpiar).join("; ") + ".");
      const ob = EQ.objetos(S.yo, rv);
      if (ob.cambios && ob.cambios.length) out.push("Build: " + ob.cambios.map((x) => `${x.nuevos.map(UI.objN).join(" + ")} (${x.razon})`).join("; ") + ".");
    }
    const rl = rivalesPorLinea(), ali = Object.assign({}, S.ali); delete ali[S.rol];
    const items = EQ.plan(S.yo, ali, rl, rv ? null : null).filter((x) => x[0] !== "En línea");
    for (const [tit, h] of items.slice(0, 3)) out.push(tit + ": " + limpiar(h));
    return out.join(" ");
  }
  const limpiar = (h) => String(h).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

  function pelea(cId) {
    if (!S.yo) return { txt: "Primero dime cuál eres tú (\"yo soy …\")." };
    const rv = cId && cId !== S.yo ? cId : rivalDeLinea();
    if (!rv) return { txt: "¿Contra quién? Dime el nombre del rival." };
    const t = reloj();
    const miVida = reciente({ h: S.yoEst.vidaH }, 45) ? S.yoEst.vida : null;
    if (miVida == null) return { preguntar: { clave: "vida_pelea", texto: "¿Cómo estás de vida?", opciones: ["Llena", "Media", "Poca"], meta: { rv } } };
    const re = S.rivEst[rv] || {}, suVida = re.vidaH && ahora() - re.vidaH < 45000 ? re.vida : 1;
    const nA = miNivel(), nB = nivelRival(rv);
    const opA = { nivel: nA, objs: objetosPorTiempo(S.yo, true), hp: miVida, sinSum: S.yoEst.sinFlash > ahora() ? ["Flash"] : [], sinR: S.yoEst.sinUlti > ahora() };
    const opB = { nivel: nB, objs: objetosPorTiempo(rv, false), hp: suVida, sinSum: sinSumRival(rv), sinR: S.ultis[rv] > ahora() };
    const ai = M.simular(S.yo, rv, nA, 0, "allin", null, { A: opA, B: opB });
    const tr = M.simular(S.yo, rv, nA, 0, "trade", null, { A: opA, B: opB });
    const pct = (x) => Math.round(x * 100) + "%";
    let v, txt;
    if (ai.bMuere && !ai.aMuere) { v = "si"; txt = `Sí, all-in: lo matas y te queda ~${pct(ai.hpA)}.`; }
    else if (ai.aMuere && !ai.bMuere) { v = "no"; txt = `No: pierdes el all-in (${nom(rv)} queda con ${pct(ai.hpB)}).`; }
    else if (ai.aMuere && ai.bMuere) { v = "parejo"; txt = "Muy parejo: mueren los dos. Solo si te ayuda alguien."; }
    else { v = ai.hpA > ai.hpB + 0.15 ? "si" : ai.hpB > ai.hpA + 0.15 ? "no" : "parejo"; txt = v === "si" ? `Te conviene pelear: quedas ${pct(ai.hpA)} contra ${pct(ai.hpB)}.` : v === "no" ? `No te conviene: quedas ${pct(ai.hpA)} contra ${pct(ai.hpB)}.` : "Parejo: ninguno muere."; }
    if (v !== "si") { const dif = tr.hpA - tr.hpB; if (dif > 0.08) txt += " Un intercambio corto sí te sale bien."; }
    const extra = [];
    if (opB.sinSum.includes("Flash")) extra.push("él sin Destello");
    if (opB.sinR) extra.push("él sin ulti");
    if (opA.sinSum.length) extra.push("tú sin Destello");
    txt += ` (nivel ${nA} vs ${nB}${extra.length ? ", " + extra.join(", ") : ""}${suVida < 1 ? ", él al " + pct(suVida) : ""})`;
    return { txt, v };
  }
  function compra() {
    if (!S.yo) return { txt: "Dime cuál eres tú primero." };
    const oro = reciente({ h: S.yoEst.oroH }, 60) ? S.yoEst.oro : null;
    if (oro == null) return { preguntar: { clave: "oro", texto: "¿Cuánto oro tienes?", opciones: [], meta: {} } };
    const hechos = objetosPorTiempo(S.yo, true).filter((x) => typeof x === "string");
    const lista = buildDe(S.yo, true), botas = lista.filter((o) => M.BOTAS.has(o)), resto = lista.filter((o) => !M.BOTAS.has(o));
    const orden = resto.slice(0, 1).concat(botas.slice(0, 1), resto.slice(1));
    const sig = orden.find((o) => !hechos.includes(o)) || orden[orden.length - 1];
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
    for (const [o, x] of Object.entries(S.obj)) if (x && x.sale != null && (!mejor || x.sale < mejor.sale)) mejor = { o, sale: x.sale };
    return mejor;
  }
  function objetivo(respEmpujada) {
    const t = reloj();
    if (t == null) return { txt: "Dime \"empieza\" o el minuto (\"minuto 5 20\") para llevar los objetivos." };
    const p = proximoObjetivo();
    if (!p) return { txt: "No hay objetivos pendientes que yo sepa." };
    const falta = p.sale - t, rv = rivalDeLinea(), lado = p.o === "dragon" || p.o === "anciano" ? "abajo" : "arriba";
    const cerca = (lado === "abajo" && (S.rol === "a" || S.rol === "s" || S.rol === "m" || S.rol === "j")) || (lado === "arriba" && (S.rol === "b" || S.rol === "m" || S.rol === "j"));
    const vida = reciente({ h: S.yoEst.vidaH }, 90) ? S.yoEst.vida : null;
    const rivMuerto = rv && S.muertos[rv] > ahora();
    const cuando = falta <= 0 ? "ya está" : "sale en " + mmss(falta);
    const out = [`${TN[p.o]} ${cuando}.`];
    if (!cerca) out.push(rivMuerto ? `${nom(rv)} está muerto: empuja y quita placas mientras tu equipo pelea el objetivo.` : "Queda lejos de ti: empuja tu línea para que tu rival no pueda ir.");
    else if (vida != null && vida < 0.4) out.push("Tienes poca vida: vuelve a base ahora para llegar a tiempo.");
    else if (respEmpujada === "no") out.push("Primero empuja tu oleada, luego ve al río.");
    else if (respEmpujada === "si" || falta < 30) out.push("Ve ya y ponte en posición con tu jungla.");
    else return { txt: out.join(" "), preguntar: { clave: "oleada", texto: "¿Tu oleada está empujada?", opciones: ["Sí", "No"], meta: {} } };
    if (S.visto.jungla && ahora() - S.visto.jungla.h < 40000) out.push(textoJungla(S.visto.jungla.donde));
    return { txt: out.join(" ") };
  }
  function queHago() {
    const t = reloj(), rv = rivalDeLinea();
    if (!S.yo) return { txt: "Dime el draft y cuál eres tú, y te voy guiando." };
    if (S.yoEst.muerto > ahora()) return { txt: `Revives en ${Math.round((S.yoEst.muerto - ahora()) / 1000)} s. Mientras, compra y mira el mapa.` };
    if (rv && S.muertos[rv] > ahora()) return { txt: `${nom(rv)} muerto ${Math.round((S.muertos[rv] - ahora()) / 1000)} s: empuja la oleada y quita placas.` };
    const p = proximoObjetivo();
    if (p && p.sale - t < 50 && p.sale - t > -20) return objetivo();
    const vida = reciente({ h: S.yoEst.vidaH }, 90) ? S.yoEst.vida : null;
    if (vida != null && vida < 0.3) return { txt: "Poca vida: retrocede o vuelve a base tras empujar la oleada." };
    if (rv && S.falta[rv] && ahora() - S.falta[rv] < 30000) return { txt: `${nom(rv)} no está: no te adelantes, puede venir a ganquear con su jungla o ir a otra línea (avisa).` };
    if (rv && sinSumRival(rv).includes("Flash")) {
      const pz = pelea(rv);
      return { txt: `${nom(rv)} sin Destello ${Math.round((S.sums[rv].Flash - ahora()) / 1000)} s: ` + (pz.txt ? pz.txt : "busca pelea si te llega la vida."), preguntar: pz.preguntar };
    }
    if (S.visto.jungla && ahora() - S.visto.jungla.h < 30000) return { txt: textoJungla(S.visto.jungla.donde) };
    if (rv) {
      const r = R.resumen(S.yo, rv), n = miNivel(), fs = r.fs;
      const i = n < 3 ? 0 : n < 5 ? 2 : n < 7 ? 3 : n < 9 ? 4 : n < 12 ? 5 : 6;
      const x = fs[Math.min(6, i)];
      return { txt: x > 0.12 ? `En esta fase ganas a ${nom(rv)}: presiona, pega cuando gaste habilidades.` : x < -0.12 ? `En esta fase ${nom(rv)} te gana: farmea seguro bajo torre y espera a tu siguiente objeto.` : `Fase pareja contra ${nom(rv)}: intercambia solo cuando falle una habilidad importante.` };
    }
    return { txt: "Farmea y dime lo que pase (Flash usados, muertes, dónde está la jungla)." };
  }

  // ---------- conversación ----------
  function decir(texto, opciones) {
    if (!texto) return;
    S.chat.push({ q: "a", texto, t: reloj(), h: ahora() }); if (S.chat.length > 300) S.chat.shift();
    $("#pt-msg").textContent = texto;
    if (!(opciones && opciones.sinGlobo)) globo(texto, (opciones && opciones.opciones) || []);
    if (pref.hablar && !(opciones && opciones.callado)) V.hablar(texto);
    if (opciones && opciones.aviso) {
      try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
      try { if (window.AndroidWR && window.AndroidWR.aviso) window.AndroidWR.aviso(texto); } catch (e) {}
    }
  }
  function preguntar(p, callado) {
    S.pend = Object.assign({ h: ahora() }, p);
    decir(p.texto, { aviso: !callado, callado: callado === "mudo", opciones: p.opciones || [] });
  }
  // globo junto a la burbuja (APK): el mensaje y, si es pregunta, sus opciones para tocar
  function globo(texto, opciones) {
    if (!MINI || !(window.AndroidWR && window.AndroidWR.globo)) return;
    try { window.AndroidWR.globo(texto, JSON.stringify(opciones || [])); } catch (e) {}
  }
  function estadoTexto() {
    const t = reloj(), rl = rivalesPorLinea();
    const l = [];
    l.push("Reloj: " + (t != null ? mmss(t) : "sin empezar") + ".");
    l.push("Yo: " + (S.yo ? nom(S.yo) : "?") + " (" + LN[S.rol] + ").");
    l.push("Aliados: " + (LIN.filter((x) => S.ali[x]).map((x) => LN[x] + " " + S.ali[x]).join(", ") || "ninguno") + ".");
    l.push("Rivales: " + (S.riv.map((r) => r.id + (Object.keys(rl).find((k) => rl[k] === r.id) ? " (" + LN[Object.keys(rl).find((k) => rl[k] === r.id)] + ")" : "")).join(", ") || "ninguno") + ".");
    if (S.pend) l.push(`Pregunta pendiente de la app: "${S.pend.texto}" opciones: ${(S.pend.opciones || []).join("/") || "libre"}.`);
    const rv = rivalDeLinea();
    if (rv && S.yo) { try { const fs = R.resumen(S.yo, rv).fs; const f = (x) => (x > 0.12 ? "ganas" : x < -0.12 ? "pierdes" : "parejo"); l.push(`Simulador ${nom(S.yo)} vs ${nom(rv)}: niveles 1-5 ${f((fs[0] + fs[1] + fs[2] + fs[3]) / 4)}, 1 objeto ${f(fs[4])}, 2-3 objetos ${f((fs[5] + fs[6]) / 2)}.`); } catch (e) {} }
    const tm = [];
    if (t != null) for (const [o, x] of Object.entries(S.obj)) if (x && x.sale != null) tm.push(TN[o] + " sale " + mmss(x.sale));
    for (const [id, hs] of Object.entries(S.sums)) for (const [h, at] of Object.entries(hs)) if (at > ahora()) tm.push(nom(id) + " sin " + h + " " + Math.round((at - ahora()) / 1000) + "s");
    for (const [id, at] of Object.entries(S.muertos)) if (at > ahora()) tm.push(nom(id) + " muerto " + Math.round((at - ahora()) / 1000) + "s");
    if (tm.length) l.push("Tiempos: " + tm.join("; ") + ".");
    const ye = []; if (reciente({ h: S.yoEst.vidaH }, 90)) ye.push("vida " + Math.round(S.yoEst.vida * 100) + "%"); if (reciente({ h: S.yoEst.oroH }, 90)) ye.push("oro " + S.yoEst.oro); ye.push("nivel ~" + miNivel());
    l.push("Mi estado: " + ye.join(", ") + ".");
    const dlg = S.chat.slice(-6).map((m) => (m.q === "u" ? "Jugador: " : "Asistente: ") + m.texto).join(" | ");
    if (dlg) l.push("Diálogo reciente: " + dlg);
    const ev = S.eventos.filter((e) => e.tipo !== "frase").slice(-6).map((e) => (e.t != null ? mmss(e.t) + " " : "") + e.tipo + (e.c ? " " + e.c : "")).join("; ");
    if (ev) l.push("Últimos eventos: " + ev + ".");
    return l.join("\n");
  }
  // resolver una pregunta pendiente con lo que dijo el jugador
  function resolverPendiente(texto, acciones, resp) {
    const p = S.pend; if (!p) return null;
    const camps = I.campeonesEn(I.interpretar ? window.BUSCAR.sinAcentos(texto).replace(/[^a-z0-9 ]/g, " ").split(" ").filter(Boolean) : []);
    const r = (resp || "").toLowerCase();
    S.pend = null;
    switch (p.clave) {
      case "quien_yo": { const id = (camps[0] && camps[0].id) || (acciones.find((a) => a.campeon) || {}).campeon; if (id) { aplicar({ tipo: "yo", campeon: id }, { txt: [] }); return finDraft(); } break; }
      case "rol_falta": { const id = (camps[0] && camps[0].id); if (id) { aplicar({ tipo: "aliado", campeon: id, rol: p.meta.rol }, { txt: [] }); return finDraft(); } break; }
      case "rival_linea": { const id = camps[0] && camps[0].id; if (id) { for (const x of S.riv) if (x.l === S.rol) x.l = null; const x = S.riv.find((y) => y.id === id); if (x) x.l = S.rol; return finDraft(); } break; }
      case "vida_pelea": case "vida": {
        const v = r === "llena" ? 1 : r === "media" ? 0.5 : r === "poca" ? 0.2 : I.vida(window.BUSCAR.sinAcentos(texto));
        if (v != null) { S.yoEst.vida = v; S.yoEst.vidaH = ahora(); if (p.clave === "vida_pelea") return Object.assign(pelea(p.meta.rv), { q: "pelea" }); return { txt: "Anotado." }; }
        break;
      }
      case "oro": { const n = I.numeros(window.BUSCAR.sinAcentos(texto))[0]; if (n) { S.yoEst.oro = n.v; S.yoEst.oroH = ahora(); return Object.assign(compra(), { q: "compra" }); } break; }
      case "jungla_inicio": if (r === "arriba" || r === "abajo") { S.visto.jungla = { donde: r, h: ahora(), t: reloj() }; const lejos = (r === "abajo") === (S.rol === "b"); return { txt: `Empezó ${r}. ` + (S.rol === "b" || S.rol === "a" || S.rol === "s" ? (lejos ? "Tienes un par de minutos tranquilos: presiona temprano." : "Cuidado hacia el minuto 2:30-3:30: puede venir a tu línea.") : "") }; } if (r === "nose") return { txt: "Sin problema, juega con cuidado hasta verla." }; break;
      case "nivel6": if (r === "si") { const id = p.meta.id; Object.assign((S.rivEst[id] = S.rivEst[id] || {}), { nivel: 6, nivelH: ahora(), nivelT: reloj() }); return { txt: `${nom(id)} ya tiene ulti: respeta su all-in.` }; } if (r === "no") return { txt: `Aún sin ulti: es tu ventana para pelear antes de que llegue a 6.` }; break;
      case "oleada": return Object.assign(objetivo(r === "si" ? "si" : r === "no" ? "no" : null), { q: "objetivo" });
      case "flash": if (r === "si") { aplicar({ tipo: "hechizo_rival", campeon: p.meta.id, texto: "Flash" }, { txt: [] }); return { txt: `${nom(p.meta.id)} sin Destello: anotado.` }; } if (r === "no") return { txt: "Ok, sigue con Destello." }; break;
    }
    S.pend = p; // no se entendió: la pregunta sigue
    return null;
  }

  // ---------- procesar lo que dijiste ----------
  let ocupado = false;
  async function procesar(texto, alternativas) {
    texto = (texto || "").trim(); if (!texto || ocupado) return;
    sincronizar();
    ocupado = true; pintar();
    S.chat.push({ q: "u", texto, t: reloj(), h: ahora() });
    const ctx = { pendiente: S.pend, draft: !S.t0 && (S.riv.length < 5 || !S.yo) };
    // intérprete local con todas las transcripciones: se queda la que más entiende
    let loc = null;
    for (const tx of [texto].concat((alternativas || []).filter((x) => x && x !== texto).slice(0, 3))) {
      const r = I.interpretar(tx, ctx);
      if (!loc || r.acciones.length - r.dudas.length > loc.acciones.length - loc.dudas.length) { loc = r; loc.texto = tx; }
    }
    const libre = /^(que|como|por que|cuando|donde|cual|deberia|conviene|vale la pena)\b/.test(window.BUSCAR.sinAcentos(texto)) && !loc.acciones.some((a) => a.tipo === "pregunta");
    const usarClaude = C.activo() && (C.principal() || !loc.acciones.length || loc.dudas.length > 0 || libre);
    let acciones = loc.acciones, respuestaClaude = "", fuente = "local", pregClaude = null;
    // sin Claude: si el intérprete local no entiende, usa lo que Claude le enseñó antes con la misma frase
    if (!usarClaude && (!loc.acciones.length || loc.dudas.length)) { const ap = aprende().frases[normF(texto)]; if (ap) { acciones = ap; fuente = "aprendido"; } }
    if (usarClaude) {
      $("#pt-oye").textContent = "Pensando…"; globo("Pensando…", []);
      try {
        const r = await C.interpretar(texto, alternativas, estadoTexto());
        acciones = r.acciones; respuestaClaude = r.respuesta || ""; fuente = "claude";
        if (r.pregunta_texto) pregClaude = { clave: "claude", texto: r.pregunta_texto, opciones: r.opciones, meta: {} };
        if (S.pend && S.pend.clave === "claude") S.pend = null; // Claude ya vio su pregunta y la respuesta
        aprenderFrase(texto, acciones);
      } catch (e) { respuestaClaude = ""; decir(e.message + (loc.acciones.length ? " Uso el intérprete local." : ""), { callado: true }); }
    }
    S.eventos.push({ t: reloj(), h: ahora(), tipo: "frase", texto, fuente, acciones });
    try { await ejecutar(texto, acciones, respuestaClaude, pregClaude); } catch (e) { decir("Error: " + e.message, { callado: true }); }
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
      S.eventos.push({ t: reloj(), h: ahora(), tipo: "decision", q, motor: r.txt, claude: d.respuesta, fuente: "claude" });
      return { txt: d.respuesta || r.txt, preguntar: d.pregunta_texto ? { clave: "claude", texto: d.pregunta_texto, opciones: d.opciones, meta: {} } : null };
    } catch (e) { return { txt: r.txt + " (" + e.message + ")" }; }
  }
  // respuesta + pregunta: en la app, la respuesta arriba y la pregunta con botones; en el globo, las dos juntas
  function conPregunta(out, preg) {
    const txt = out.filter(Boolean).join(" ");
    if (!txt) return preguntar(preg);
    decir(txt, { sinGlobo: true, callado: true });
    preguntar(preg, "mudo");
    globo(txt + " — " + preg.texto, preg.opciones || []);
    if (pref.hablar) V.hablar(txt + ". " + preg.texto);
  }
  async function ejecutar(texto, acciones, respuestaClaude, pregClaude) {
    const salida = { txt: [] };
    let resp = null;
    for (const a of acciones) { if (a.tipo === "respuesta") resp = a.texto; else aplicar(a, salida); }
    if (salida.respuesta) resp = salida.respuesta;
    const out = [];
    // respuesta a una pregunta pendiente
    if (S.pend && (resp || acciones.every((a) => !["aliado", "rival", "yo", "pregunta"].includes(a.tipo)) || ["quien_yo", "rol_falta", "rival_linea"].includes(S.pend.clave))) {
      let r = resolverPendiente(texto, acciones, resp);
      if (r && r.q) r = await decision(r.q, r, texto);
      if (r) { if (r.txt) out.push(r.txt); if (r.preguntar) return conPregunta(out, r.preguntar); }
    }
    if (salida.draft) {
      volcarDraft();
      const r = finDraft();
      if (r.preguntar) return conPregunta(salida.txt.concat(r.txt ? [r.txt] : []), r.preguntar);
      if (r.txt) out.push(r.txt);
    }
    out.push(...salida.txt);
    if (salida.pregunta) {
      const q = salida.pregunta.q;
      let r = q === "pelea" ? pelea(salida.pregunta.c) : q === "compra" ? compra() : q === "objetivo" ? objetivo() : q === "plan" ? { txt: plan() } : q === "libre" ? { txt: respuestaClaude || "No sé responder eso sin Claude. Pon tu clave en ⚙." } : queHago();
      if (q !== "libre") r = await decision(q, r, texto);
      if (r.txt) out.push(r.txt);
      if (r.preguntar) return conPregunta(out, r.preguntar);
    } else if (salida.compra) { const r = compra(); if (r.txt) out.push(r.txt); }
    else if (salida.tras === "muerte") out.push(S.yoEst.muerto > ahora() ? "" : "Empuja la oleada y quita placas o ayuda en un objetivo.");
    if (respuestaClaude && !(salida.pregunta && salida.pregunta.q === "libre")) out.push(respuestaClaude);
    if (pregClaude) return conPregunta(out, pregClaude);
    if (!out.length) out.push(acciones.length ? "Anotado." : "No te entendí. Prueba con frases cortas: \"Darius usó Flash\", \"¿peleo?\", \"dragón nuestro\".");
    decir(out.join(" "));
  }
  // después de cada cambio del draft: qué falta preguntar
  function finDraft() {
    const ali = aliadosPorLinea(), nAli = Object.keys(ali).length;
    if (!S.yo && nAli >= 2 && !S.t0) {
      const ops = LIN.filter((l) => S.ali[l]).map((l) => nom(S.ali[l]));
      return { preguntar: { clave: "quien_yo", texto: "¿Cuál eres tú?", opciones: ops, meta: {} } };
    }
    if (S.yo && nAli >= 3 && nAli < 5 && !S.t0) {
      const faltan = LIN.filter((l) => !ali[l]);
      if (faltan.length === 1) return { txt: `Falta el ${LN[faltan[0]]} de tu equipo.` };
    }
    if (S.yo && S.riv.length >= 3) {
      const a = asignacion(), cand = a.candidatos[S.rol];
      const fija = S.riv.some((r) => r.l === S.rol);
      if (cand && cand.length >= 2 && !fija && !S.avisados["linea_" + cand.map((x) => x.id).join()]) {
        S.avisados["linea_" + cand.map((x) => x.id).join()] = 1;
        return { preguntar: { clave: "rival_linea", texto: `¿Quién va ${LN[S.rol]} contra ti: ${cand.slice(0, 3).map((x) => nom(x.id)).join(" o ")}?`, opciones: cand.slice(0, 3).map((x) => nom(x.id)), meta: {} } };
      }
    }
    if (S.yo && S.riv.length >= 4 && !S.avisados.plan) { S.avisados.plan = 1; if (rivalDeLinea()) S.avisados["plan1_" + rivalDeLinea()] = 1; return { txt: plan() }; }
    if (S.yo && rivalDeLinea() && !S.avisados["plan1_" + rivalDeLinea()]) { S.avisados["plan1_" + rivalDeLinea()] = 1; return { txt: plan().split(". ").slice(0, 2).join(". ") + "." }; }
    return { txt: "" };
  }

  // ---------- avisos y preguntas automáticas ----------
  function tick() {
    sincronizar();
    pintarReloj();
    if (MINI) { try { localStorage.setItem("wr-burbuja-vivo", String(ahora())); } catch (e) {} }
    else if (ahora() - (+localStorage.getItem("wr-burbuja-vivo") || 0) < 4000) return; // la burbuja se encarga de los avisos
    if (!pref.avisos || !S.t0 || ocupado) return;
    const t = reloj(), now = ahora();
    const una = (k) => { if (S.avisados[k]) return false; S.avisados[k] = now; return true; };
    const puede = (gap) => now - (S.ultAviso || 0) > gap * 1000 && !S.pend;
    const aviso = (txt) => { S.ultAviso = now; decir(txt, { aviso: true }); guardar(); pintar(); };
    // hechizos y reapariciones que vuelven
    if (pref.hechizos) for (const [id, hs] of Object.entries(S.sums)) for (const [h, at] of Object.entries(hs)) if (at <= now && now - at < 60000 && una("sum_" + id + h + at) && now - (S.ultAviso || 0) > 5000) return aviso(`${NH[h] || h} de ${nom(id)} listo.`);
    for (const [id, at] of Object.entries(S.muertos)) if (at <= now && now - at < 30000 && una("rev_" + id + at)) return aviso(`${nom(id)} reapareció.`);
    // objetivos: 60 s antes
    for (const [o, x] of Object.entries(S.obj)) if (x && x.sale != null && x.sale - t <= 60 && x.sale - t > 40 && puede(8) && una("obj_" + o + x.sale)) {
      const r = objetivo(); if (r.preguntar) { S.ultAviso = now; preguntar(r.preguntar); guardar(); pintar(); return; } return aviso(r.txt);
    }
    // jungla rival al inicio
    if (t > 85 && t < 150 && !S.visto.jungla && puede(15) && una("jg_inicio")) { S.ultAviso = now; preguntar({ clave: "jungla_inicio", texto: "¿La jungla rival empezó arriba o abajo?", opciones: ["Arriba", "Abajo", "No sé"], meta: {} }); guardar(); pintar(); return; }
    // rival de línea llega a 6
    const rv = rivalDeLinea();
    if (rv && t > 240 && nivelRival(rv) >= 6 && !((S.rivEst[rv] || {}).nivel >= 6) && puede(20) && una("n6_" + rv)) { S.ultAviso = now; preguntar({ clave: "nivel6", texto: `¿${nom(rv)} ya es nivel 6?`, opciones: ["Sí", "No"], meta: { id: rv } }); guardar(); pintar(); return; }
    // vida cada ~4 min sin datos
    if (t > 180 && !reciente({ h: S.yoEst.vidaH }, 240) && puede(40) && una("vida_" + Math.floor(t / 240))) { S.ultAviso = now; preguntar({ clave: "vida", texto: "¿Cómo vas de vida?", opciones: ["Llena", "Media", "Poca"], meta: {} }); guardar(); pintar(); return; }
    // la pregunta pendiente caduca a los 25 s
    if (S.pend && now - S.pend.h > 25000) { S.pend = null; guardar(); pintar(); }
  }

  // ---------- pantalla ----------
  function pintarReloj() {
    const t = reloj();
    $("#pt-reloj").textContent = t != null ? mmss(t) : "--:--";
    $("#pt-empezar").textContent = t != null ? "Reiniciar reloj" : "Empezar (0:00)";
    $("#pt-estado").textContent = S.yo ? nom(S.yo) + " · " + LN[S.rol] + (rivalDeLinea() ? " vs " + nom(rivalDeLinea()) : "") : "Sin draft";
    pintarTimers();
  }
  function pintarTimers() {
    const now = ahora(), t = reloj(), ch = [];
    for (const [o, x] of Object.entries(S.obj)) if (x && x.sale != null && t != null) ch.push(`<span class="pt-chip ${x.sale - t < 60 ? "cerca" : ""}">${TN[o]} ${x.sale - t <= 0 ? "ya" : mmss(x.sale - t)}</span>`);
    for (const [id, at] of Object.entries(S.muertos)) if (at > now) ch.push(`<span class="pt-chip muerto">${nom(id)} muerto ${Math.ceil((at - now) / 1000)}s</span>`);
    if (pref.hechizos) for (const [id, hs] of Object.entries(S.sums)) for (const [h, at] of Object.entries(hs)) if (at > now) ch.push(`<span class="pt-chip sum">${nom(id)} sin ${NH[h] || h} ${mmss((at - now) / 1000)}</span>`);
    for (const [id, at] of Object.entries(S.ultis)) if (at > now) ch.push(`<span class="pt-chip sum">${nom(id)} sin ulti ${Math.ceil((at - now) / 1000)}s</span>`);
    if (S.yoEst.sinFlash > now) ch.push(`<span class="pt-chip yo">Tú sin Destello ${mmss((S.yoEst.sinFlash - now) / 1000)}</span>`);
    $("#pt-timers").innerHTML = ch.join("");
  }
  function pintar() {
    pintarReloj();
    const rl = rivalesPorLinea();
    const fila = (lado, l) => {
      const id = lado === "ali" ? (l === S.rol && S.yo ? S.yo : S.ali[l]) : rl[l];
      return `<div class="pt-slot ${id ? "" : "vacio"} ${lado === "ali" && l === S.rol ? "yo" : ""}">${id ? UI.img(id) : "<i></i>"}<span>${LN[l]}</span></div>`;
    };
    $("#pt-draft").innerHTML = S.ali && (Object.keys(S.ali).length || S.riv.length || S.yo)
      ? `<div class="pt-eq"><b>Tu equipo</b>${LIN.map((l) => fila("ali", l)).join("")}</div><div class="pt-eq"><b>Rivales</b>${LIN.map((l) => fila("riv", l)).join("")}</div>` +
        (S.bans.length ? `<p class="nota">Baneados: ${S.bans.map(nom).join(", ")}</p>` : "") + `<button class="btn-mini" id="pt-nueva">Nueva partida</button>`
      : "";
    const p = S.pend;
    $("#pt-preg").hidden = !p;
    if (p) $("#pt-preg").innerHTML = `<b>${p.texto}</b>` + (p.opciones || []).map((o) => `<button data-r="${o}">${o}</button>`).join("");
    $("#pt-chat").innerHTML = S.chat.slice(-40).map((m) => `<p class="${m.q === "u" ? "tu" : "asis"}">${m.t != null ? `<i>${mmss(m.t)}</i> ` : ""}${m.texto.replace(/</g, "&lt;")}</p>`).join("");
    $("#pt-mic").classList.toggle("ocupado", ocupado);
    if (!escuchando) $("#pt-oye").textContent = ocupado ? "Pensando…" : V.disponible() ? "Toca para hablar" : "Sin micrófono: escribe abajo";
    // el mensaje grande muestra la última respuesta; la pregunta pendiente va en su recuadro con botones
    const ult = S.chat.filter((m) => m.q === "a" && !(p && m.texto === p.texto)).slice(-1)[0];
    if (ult) $("#pt-msg").textContent = ult.texto;
  }

  // ---------- micrófono ----------
  let escuchando = false;
  async function escuchar() {
    if (apkViejo) { pintarNativo(); decir("Tu app es la versión anterior y no tiene micrófono. Toca \"Descargar APK nuevo\" e instálalo encima.", { callado: true }); return; }
    if (escuchando) { V.parar(); return; }
    escuchando = true; $("#pt-mic").classList.add("oye"); $("#pt-oye").textContent = "Te escucho…"; globo("🎤 Te escucho…", []);
    try {
      const r = await V.escuchar((p) => { $("#pt-oye").textContent = "“" + p + "”"; globo("🎤 “" + p + "”", []); });
      escuchando = false; $("#pt-mic").classList.remove("oye");
      $("#pt-oye").textContent = "“" + r.texto + "”";
      await procesar(r.texto, r.alternativas);
    } catch (e) {
      escuchando = false; $("#pt-mic").classList.remove("oye");
      $("#pt-oye").textContent = e.message; globo(e.message, []);
    }
  }
  $("#pt-mic").addEventListener("click", escuchar);
  $("#pt-form").addEventListener("submit", (ev) => { ev.preventDefault(); const v = $("#pt-texto").value; $("#pt-texto").value = ""; procesar(v, []); });
  async function conOcupado(fn) {
    if (ocupado) return; sincronizar(); ocupado = true; pintar();
    try { await fn(); } catch (e) { decir("Error: " + e.message, { callado: true }); }
    ocupado = false; guardar(); pintar();
  }
  document.querySelector(".pt-rapidas").addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-q]"); if (!b) return;
    conOcupado(() => { S.chat.push({ q: "u", texto: b.textContent, t: reloj(), h: ahora() }); return ejecutar(b.textContent, [{ tipo: "pregunta", campeon: null, rol: null, lado: null, valor: null, texto: b.dataset.q }], "", null); });
  });
  const empezarReloj = () => { S.t0 = ahora(); S.obj = {}; S.sums = {}; S.ultis = {}; S.muertos = {}; iniciarObjetivos(); S.avisados = Object.fromEntries(Object.entries(S.avisados).filter(([k]) => /^(plan|linea_)/.test(k))); decir("Reloj en marcha. Dime lo que pase: \"Darius usó Flash\", \"maté a Darius\", \"¿peleo?\"…"); };
  // responder a la pregunta pendiente (botones de la app o del globo de la burbuja)
  function responder(opcion) {
    sincronizar();
    const p = S.pend; if (!p) return;
    const r0 = window.BUSCAR.sinAcentos(opcion);
    if (p.clave === "reiniciar") {
      S.pend = null;
      if (/remake|nueva/.test(r0)) { archivar("remake"); S = nuevo(); volcarDraft(); decir("Remake: partida nueva. Dime el draft cuando quieras."); }
      else if (/0:00|reloj/.test(r0)) empezarReloj();
      else decir("Ok, sigue el mismo reloj.", { callado: true });
      guardar(); pintar(); return;
    }
    if (p.clave === "nueva") { S.pend = null; if (/^si/.test(r0)) { archivar(null); S = nuevo(); volcarDraft(); decir("Partida nueva. Dime el draft."); } else decir("Ok, sigue la partida.", { callado: true }); guardar(); pintar(); return; }
    // las preguntas de Claude se contestan con Claude (ve la pregunta en el estado)
    if (p.clave === "claude" && C.principal()) { procesar(opcion, []); return; }
    const resp = r0 === "si" ? "si" : r0 === "no" ? "no" : r0 === "no se" ? "nose" : r0;
    conOcupado(() => { S.chat.push({ q: "u", texto: opcion, t: reloj(), h: ahora() }); return ejecutar(opcion, [{ tipo: "respuesta", campeon: null, rol: null, lado: null, valor: null, texto: resp }], "", null); });
  }
  $("#pt-preg").addEventListener("click", (ev) => { const b = ev.target.closest("[data-r]"); if (b) responder(b.dataset.r); });
  $("#pt-empezar").addEventListener("click", () => {
    sincronizar();
    if (!S.t0) { empezarReloj(); guardar(); pintar(); return; }
    preguntar({ clave: "reiniciar", texto: "¿Qué hago con el reloj?", opciones: ["Remake / nueva partida", "Reloj a 0:00", "Cancelar"], meta: {} }, true);
    guardar(); pintar();
  });
  $("#pt-draft").addEventListener("click", (ev) => {
    if (ev.target.id === "pt-nueva") { sincronizar(); preguntar({ clave: "nueva", texto: "¿Empezar una partida nueva? La actual se guarda en el registro.", opciones: ["Sí, nueva", "Cancelar"], meta: {} }, true); guardar(); pintar(); }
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
  $("#pt-tiempos").addEventListener("change", (ev) => {
    const el = ev.target; if (!el.dataset.o) return;
    const m = el.value.match(/^(\d{1,2})(?::(\d{1,2}))?$/); if (!m) { el.value = mmss(pref.tiempos[el.dataset.o][+el.dataset.i]); return; }
    const s = +m[1] * 60 + (m[2] ? +m[2] : 0);
    pref.tiempos[el.dataset.o] = pref.tiempos[el.dataset.o].slice(); pref.tiempos[el.dataset.o][+el.dataset.i] = s; guardarPref();
    sincronizar(); for (const o of Object.keys(S.obj)) if (S.obj[o].auto) delete S.obj[o]; if (S.t0) iniciarObjetivos(); guardar(); pintar();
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
  if (MINI) { document.body.classList.add("mini"); UI.irA("partida"); }
  setInterval(tick, 1000);
  window.ASISTENTE = {
    abrir() { sincronizar(); pintar(); pintarNativo(); },
    avisoNativo(t) { decir(t, { callado: true }); $("#pt-cfg-msg").textContent = t; guardar(); pintar(); },
    escuchar, procesar, responder,
    estado: () => S,
    _test: { aplicar, pelea, compra, objetivo, queHago, plan, finDraft, nuevo: () => { S = nuevo(); guardar(); } },
  };
  pintar(); pintarNativo();
})();
