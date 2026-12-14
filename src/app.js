// WR Picks: draft por inicial, recomendación de picks, plan contra el rival, tier list y tiempos del rival.
// Datos: SeeMeta (Diamante+, servidor chino) en data/meta.js y la wiki de Wild Rift (clase, tipo de daño, habilidades).
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const MINI = /mini/.test(location.hash);
  if (MINI) document.body.classList.add("mini");
  const AND = () => window.AndroidWR || null;
  const leer = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };
  const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const sinAc = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

  const META = window.META || { c: {}, tiers: { b: [], j: [], m: [], a: [], s: [] } };
  const EST = (window.ESTADISTICAS || {}).campeones || {};
  const HAB = window.HAB || {};
  const LIN = ["b", "j", "m", "a", "s"], LN = { b: "Top", j: "Jungla", m: "Mid", a: "ADC", s: "Soporte" };
  const nom = (id) => (META.c[id] && META.c[id].n) || (EST[id] && EST[id].n) || id;
  const IDS = [...new Set(Object.keys(META.c).concat(Object.keys(EST)))].sort((a, b) => nom(a).localeCompare(nom(b), "es"));
  const img = (id, cls) => `<img class="img ${cls || ""}" src="icons/campeones/${id}.jpg" alt="" loading="lazy" onerror="this.onerror=null;this.src='icons/app-192.png'">`;
  const tierTag = (t) => `<span class="tier t-${String(t).replace("+", "plus")}">${esc(t)}</span>`;
  const fuente = () => `Fuente: ${META.fuente || "sin datos"}${META.parche ? " · parche " + META.parche : ""}${META.fecha ? " · " + META.fecha : ""}.`;

  // ---------- búsqueda rápida (nombre en español, en inglés y apodos) ----------
  const APODOS = { masteryi: "yi maestro", missfortune: "mf", twistedfate: "tf", jarvaniv: "j4 jarvan", aurelionsol: "asol", drmundo: "mundo", kogmaw: "kog", velkoz: "vel", reksai: "rek", ksante: "ksante kasante", nunu: "nunu willump", leesin: "lee", xinzhao: "xin", khazix: "kha", chogath: "cho", wukong: "mono" };
  const NOMBRES = {};
  for (const id of IDS) NOMBRES[id] = sinAc([nom(id), EST[id] && EST[id].n, id, APODOS[id]].filter(Boolean).join(" ")).replace(/[^a-z0-9 ]/g, "");
  function buscar(q) {
    q = sinAc(q).replace(/[^a-z0-9 ]/g, "").trim();
    if (!q) return [];
    const res = [];
    for (const id of IDS) {
      const n = NOMBRES[id], pal = n.split(" ");
      let s = 0;
      if (pal.some((w) => w === q)) s = 4;
      else if (n.startsWith(q) || pal.some((w) => w.startsWith(q))) s = 3;
      else if (n.replace(/ /g, "").includes(q.replace(/ /g, ""))) s = 2;
      else if (q.length >= 4 && pal.some((w) => cerca(w.slice(0, q.length + 1), q))) s = 1;
      if (s) res.push([id, s]);
    }
    return res.sort((a, b) => b[1] - a[1] || nom(a[0]).localeCompare(nom(b[0]), "es")).map((x) => x[0]);
  }
  function cerca(a, b) { // distancia de edición ≤ 1
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { i++; j++; continue; } if (++d > 1) return false; if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; } }
    return d + (a.length - i) + (b.length - j) <= 1;
  }
  const inicial = (id) => sinAc(nom(id))[0].toUpperCase();

  // ---------- estado ----------
  const nuevoDraft = () => ({ linea: leer("wr2-linea", "b"), ali: {}, riv: [null, null, null, null, null], rivL: [null, null, null, null, null], bans: [] });
  let D = leer("wr2-draft", null) || nuevoDraft();
  let T = leer("wr2-tiempos", null) || { t0: null, x: {}, rango: {}, avisado: {} };
  let P = { yo: null, rv: null }; // elección manual en la pestaña Plan
  let retraso = leer("wr2-retraso", 5);
  const guardar = () => { escribir("wr2-draft", D); escribir("wr2-tiempos", T); escribir("wr2-linea", D.linea); };
  const recargar = () => { D = leer("wr2-draft", null) || D; T = leer("wr2-tiempos", null) || T; };
  const usados = () => new Set([...Object.values(D.ali), ...D.riv, ...D.bans].filter(Boolean));
  function quitarDeTodo(id) {
    for (const l of Object.keys(D.ali)) if (D.ali[l] === id) delete D.ali[l];
    D.riv = D.riv.map((x) => (x === id ? null : x));
    D.bans = D.bans.filter((x) => x !== id);
  }
  function contarUso(tipo, l, id) {
    const f = leer("wr2-frec", { ali: {}, riv: {} });
    if (tipo === "riv") f.riv[id] = (f.riv[id] || 0) + 1;
    else { const m = (f.ali[l] = f.ali[l] || {}); m[id] = (m[id] || 0) + (l === D.linea ? 2 : 1); }
    escribir("wr2-frec", f);
  }

  // ---------- líneas de los rivales (por las partidas del parche; tocando la línea se fija a mano) ----------
  const pr = (id, l) => { const x = META.c[id] && META.c[id].l[l]; if (x) return x.pr; return EST[id] && (EST[id].l || "").includes(l) ? 1 : 0.02; };
  function lineasRivales() {
    const slots = D.riv.map((id, i) => ({ id, i })).filter((x) => x.id);
    const res = {}, fijas = new Set();
    for (const x of slots) if (D.rivL[x.i]) { res[x.i] = D.rivL[x.i]; fijas.add(D.rivL[x.i]); }
    const libres = LIN.filter((l) => !fijas.has(l)), sinF = slots.filter((x) => !D.rivL[x.i]);
    let mejor = null, mp = -1e9;
    (function perm(k, usado, acc, s) {
      if (k === sinF.length) { if (s > mp) { mp = s; mejor = acc.slice(); } return; }
      for (const l of libres) { if (usado.has(l)) continue; usado.add(l); acc.push(l); perm(k + 1, usado, acc, s + Math.log(pr(sinF[k].id, l) + 0.05)); acc.pop(); usado.delete(l); }
    })(0, new Set(), [], 0);
    sinF.forEach((x, k) => { if (mejor && mejor[k]) res[x.i] = mejor[k]; });
    return res; // índice de casilla → línea
  }
  function rivalEn(l) { const m = lineasRivales(); for (const i in m) if (m[i] === l) return D.riv[i]; return null; }

  // ---------- enfrentamientos (datos de SeeMeta) ----------
  function mejorLinea(id) { const c = META.c[id]; if (!c) return null; let b = null; for (const l in c.l) if (!b || c.l[l].pr > c.l[b].pr) b = l; return b; }
  function duelo(a, b, l) { // % de victorias de a contra b en la línea l
    const la = META.c[a] && META.c[a].l[l], lb = META.c[b] && (META.c[b].l[l] || META.c[b].l[mejorLinea(b)]);
    for (const lado of ["dif", "fac"]) for (const [id, wr, esp] of (la && la[lado]) || []) if (id === b) return { wr, esp, directo: true };
    for (const lado of ["dif", "fac"]) for (const [id, wr, esp] of (lb && lb[lado]) || []) if (id === a) return { wr: +(100 - wr).toFixed(1), esp: +(100 - esp).toFixed(1), directo: true };
    const wa = la ? la.wr : 50, wb = lb ? lb.wr : 50;
    return { wr: +(50 + (wa - wb) / 2).toFixed(1), esp: null, directo: false };
  }

  // ---------- recomendación de picks ----------
  function danoEquipo() {
    const d = { f: 0, m: 0 };
    for (const l of LIN) { if (l === D.linea) continue; const id = D.ali[l]; const t = id && EST[id] && EST[id].adapt; if (t === "f" || t === "m") d[t]++; }
    return d;
  }
  function recomendar(n) {
    const l = D.linea, yo = D.ali[l], us = usados(), rival = rivalEn(l), dano = danoEquipo();
    const frec = (leer("wr2-frec", { ali: {} }).ali || {})[l] || {};
    const cands = Object.keys(META.c).filter((id) => { const x = META.c[id].l[l]; return x && x.pr >= 0.8 && (!us.has(id) || id === yo); });
    return cands.map((id) => {
      const x = META.c[id].l[l], r = [];
      let s = (x.wr - 50) * 0.8, d = null;
      if (rival) {
        d = duelo(id, rival, l);
        s += (d.wr - 50) * 1.4 + (d.directo && d.esp != null ? (d.wr - d.esp) * 0.5 : 0);
        r.push(d.directo ? `<b class="${d.wr >= 50 ? "gana" : "pierde"}">${d.wr >= 50 ? "Gana" : "Pierde"} la línea contra ${esc(nom(rival))}: ${d.wr}%</b>${d.esp != null ? ` (esperado ${d.esp}%)` : ""}` : `Sin datos directos contra ${esc(nom(rival))}; por fuerza en la línea ≈ ${d.wr}%`);
      } else {
        const malos = (x.dif || []).filter((m) => m[1] < 47 && !D.bans.includes(m[0]));
        s -= malos.length * 0.6;
        if (malos.length) r.push(`A ciegas: cuidado con ${malos.slice(0, 2).map((m) => esc(nom(m[0])) + " (" + m[1] + "%)").join(", ")}`);
        else r.push("Buen pick a ciegas: sin counters duros en el parche");
      }
      r.push(`Parche: tier ${esc(x.t)}, ${x.wr}% de victorias en ${LN[l]} (${x.pr}% lo eligen)`);
      const tipo = EST[id] && EST[id].adapt;
      if (tipo && dano.f + dano.m >= 2) {
        const falta = dano.f >= dano.m + 2 ? "m" : dano.m >= dano.f + 2 ? "f" : null;
        if (falta && falta === tipo) { s += 1.6; r.push(`Tu equipo necesita daño ${tipo === "m" ? "mágico" : "físico"}`); }
        else if (falta) { s -= 1.2; r.push(`Tu equipo ya va cargado de daño ${tipo === "m" ? "mágico" : "físico"}`); }
      }
      if (frec[id]) { s += Math.min(1.5, frec[id] * 0.25); r.push("Lo juegas seguido"); }
      return { id, s, r, x, d };
    }).sort((a, b) => b.s - a.s).slice(0, n);
  }

  // ---------- plan contra el rival ----------
  const CLASE = [
    [/juggernaut/i, "Es fuerte en peleas largas cuerpo a cuerpo: pégale y aléjate; no te quedes peleando a su lado."],
    [/diver/i, "Entra con desplazamientos: guarda tu control o tu escape para cuando salte encima."],
    [/skirmisher/i, "Gana los duelos largos y escala con objetos: presiónalo temprano, no lo dejes farmear gratis."],
    [/assassin|burst/i, "Mucho daño en una sola entrada: cuida tu vida a nivel 3 y 6. Si gasta su combo y no te mata, pelea."],
    [/marksman/i, "Fuerte a distancia y débil si lo alcanzas: castiga sus errores de posición."],
    [/battlemage/i, "Daño constante en área: no pelees dentro de sus zonas; entra cuando gaste sus habilidades."],
    [/artillery/i, "Te castiga desde muy lejos: acércate por arbustos y entra cuando falle su habilidad larga."],
    [/vanguard|warden|tank/i, "Poco daño y mucho control: farmea, empuja y no gastes recursos en él; cuidado cuando venga su jungla."],
    [/catcher/i, "Si te atrapa te matan: quédate detrás de tus súbditos y no camines sin visión."],
    [/enchanter/i, "Protege y cura: pelea cuando gaste su escudo o su curación."],
    [/specialist/i, "Tiene un estilo propio: mira su kit abajo y anota su definitiva en Tiempos."],
  ];
  const CC = { stun: "aturdimiento", root: "inmovilización", knock: "lanzamiento", pull: "atracción", fear: "miedo", taunt: "provocación", supp: "supresión", charm: "encanto", silence: "silencio", sleep: "sueño" };
  const TECLA = { Q: "1", W: "2", E: "3", R: "R" };
  function habES(id, k) { return ((META.c[id] && META.c[id].hab) || []).find((h) => h.k === TECLA[k]) || null; }
  function claves(id) { // habilidades de control o desplazamiento del rival
    const h = HAB[id] || {}, out = [];
    for (const k of ["Q", "W", "E"]) {
      const a = h[k]; if (!a) continue;
      const cc = [a.cc, a.cc2].find((c) => c && CC[c.t]);
      const mov = a.dash || a.blink || a.salto;
      if (cc || mov) { const es = habES(id, k); out.push({ k, n: es ? es.n : k, cd: es && es.cd ? es.cd : Array.isArray(a.cd) ? a.cd.join("/") : a.cd || "", cc: cc ? CC[cc.t] : null, mov: !!mov }); }
    }
    return out;
  }
  function plan(yo, rv, l) {
    if (!rv) return `<div class="caja"><p>Elige a tu rival de línea (en el draft o tocando arriba) para ver el plan.</p></div>`;
    const out = [], cr = META.c[rv], lrv = cr ? cr.l[l] || cr.l[mejorLinea(rv)] : null;
    // 1) veredicto
    if (yo) {
      const d = duelo(yo, rv, l);
      const v = d.wr >= 52 ? ["Ventaja", "gana"] : d.wr <= 48 ? ["Desventaja", "pierde"] : ["Parejo", ""];
      out.push(`<div class="caja"><div class="veredicto ${v[1]}">${v[0]}: ${d.wr}%</div><div class="fuente">${d.directo ? `Victorias de ${esc(nom(yo))} contra ${esc(nom(rv))} en ${LN[l]}${d.esp != null ? ` (lo esperado por la fuerza de ambos: ${d.esp}%)` : ""}.` : "Sin partidas suficientes de este duelo: estimado por la fuerza de cada uno en la línea."}</div></div>`);
      // 2) cómo jugar
      const li = [];
      li.push(d.wr >= 52 ? "Juega agresivo los primeros niveles: intercambia cuando vaya a un súbdito y no le dejes farmear tranquilo."
        : d.wr <= 48 ? "Juega a no perder: farmea con calma, deja que la oleada llegue a tu torre y pide ayuda a tu jungla. Salir parejo ya es ganar."
          : "Duelo parejo: gana quien acierte más y maneje mejor la oleada. Intercambia solo cuando él gaste su habilidad clave.");
      const mY = EST[yo] && EST[yo].melee, mR = EST[rv] && EST[rv].melee;
      if (mY && mR === false) li.push(`${esc(nom(rv))} es a distancia: te pegará mientras farmeas. Acércate por los arbustos y entra cuando gaste su escape o su control.`);
      if (mY === false && mR) li.push(`Tienes más alcance: castígalo cada vez que vaya a un súbdito y aléjate antes de que te alcance.`);
      for (const k of claves(rv).slice(0, 2)) li.push(`Su <b>${esc(k.n)}</b>${k.cd ? ` (${esc(k.cd)} s)` : ""}${k.cc ? ` aplica ${k.cc}` : ""}${k.cc && k.mov ? " y" : ""}${k.mov ? " lo desplaza" : ""}: cuando la gaste o la falle, tienes ventana para pelear.`);
      const r = habES(rv, "R");
      if (r) li.push(`Desde nivel 6 respeta su definitiva <b>${esc(r.n)}</b>${r.cd ? ` (${esc(r.cd)} s)` : ""}. Anótala en Tiempos cuando la use.`);
      const cl = CLASE.find(([re]) => re.test((EST[rv] && EST[rv].rol) || ""));
      if (cl) li.push(cl[1]);
      if (lrv && lrv.sums) li.push(`Suele llevar ${esc(lrv.sums.join(" y "))}. Si gasta Destello, tienes 2:30 de ventana.`);
      out.push(`<div class="caja"><h4>Cómo jugar</h4><ul>${li.map((x) => `<li>${x}</li>`).join("")}</ul></div>`);
      // tu build
      const ly = META.c[yo] && META.c[yo].l[l];
      if (ly && ly.obj) out.push(`<div class="caja"><h4>Tu build más usada (${esc(nom(yo))})</h4><div>${esc(ly.obj.join(" → "))}</div><div class="fuente">Runas: ${esc((ly.runas || []).join(", "))} · Hechizos: ${esc((ly.sums || []).join(", "))}</div></div>`);
    }
    // 3) qué hace el rival
    if (lrv) {
      out.push(`<div class="caja"><h4>${esc(nom(rv))} en el parche</h4><div>Tier ${tierTag(lrv.t)} · ${lrv.wr}% de victorias · ${lrv.pr}% lo eligen</div>${lrv.obj ? `<div class="fuente">Arma: ${esc(lrv.obj.join(" → "))}. Runas: ${esc((lrv.runas || []).join(", "))}.</div>` : ""}`
        + (lrv.dif && lrv.dif.length ? `<h4 style="margin-top:8px">Le cuesta contra</h4><div class="mini-camps">${lrv.dif.map(([id, wr]) => `<button class="mini-camp" data-ficha="${id}">${img(id, "c")}${esc(nom(id))} <span class="gana">${(100 - wr).toFixed(1)}%</span></button>`).join("")}</div>` : "")
        + `</div>`);
    }
    const hab = (cr && cr.hab) || [];
    if (hab.length) out.push(`<div class="caja"><h4>Kit de ${esc(nom(rv))}</h4>${hab.map((h) => `<div class="hab"><span class="k">${h.k === "1" ? "1" : h.k}</span><div><b>${esc(h.n)}</b> ${h.cd ? `<span class="cd">${esc(h.cd)} s</span>` : ""}<div class="fuente">${esc(h.d)}</div></div></div>`).join("")}</div>`);
    out.push(`<p class="fuente">${fuente()} Consejos generados con esos datos y el kit de cada campeón (wiki de Wild Rift).</p>`);
    return out.join("");
  }

  // ---------- pantalla: draft ----------
  function casilla(id, etq, extra, cls) {
    return `<button class="casilla ${cls || ""}" ${extra}>${id ? img(id) : `<span class="img letra-img">+</span>`}<span class="nom">${id ? esc(nom(id)) : `<span class="vacia">Elegir</span>`}<br><span class="lin">${etq}</span></span></button>`;
  }
  function pintarDraft() {
    $("#mi-linea").innerHTML = LIN.map((l) => `<button data-linea="${l}" class="${l === D.linea ? "on" : ""}">${LN[l]}</button>`).join("");
    $("#ali").innerHTML = LIN.map((l) => casilla(D.ali[l], l === D.linea ? "⭐ " + LN[l] + " (tú)" : LN[l], `data-sel="ali:${l}"`, l === D.linea ? "yo" : "")).join("");
    const lr = lineasRivales();
    $("#riv").innerHTML = D.riv.map((id, i) => casilla(id, id ? `<span class="tag-l ${D.rivL[i] ? "fijo" : ""}" data-lrival="${i}">${LN[lr[i]] || "?"} ▾</span>` : "Rival " + (i + 1), `data-sel="riv:${i}"`)).join("");
    $("#n-bans").textContent = D.bans.length ? `(${D.bans.length})` : "";
    $("#bans").innerHTML = Array.from({ length: 10 }, (_, i) => `<button data-sel="ban:${i}">${D.bans[i] ? img(D.bans[i], "c") : "+"}</button>`).join("");
    const rival = rivalEn(D.linea), recs = recomendar(5);
    $("#t-rec").textContent = `Recomendados para ${LN[D.linea]}` + (rival ? ` contra ${nom(rival)}` : " (a ciegas)");
    $("#rec").innerHTML = recs.length ? recs.map((r) => `<button class="rec" data-elegir="${r.id}">${img(r.id, "g")}<div class="cuerpo"><div class="tit"><span>${esc(nom(r.id))} ${tierTag(r.x.t)}</span>${r.d ? `<span class="nota ${r.d.wr >= 50 ? "gana" : "pierde"}">${r.d.wr}%</span>` : `<span class="nota">${r.x.wr}%</span>`}</div><ul>${r.r.map((x) => `<li>${x}</li>`).join("")}</ul></div></button>`).join("")
      : `<p class="fuente">No hay datos del parche para esta línea.</p>`;
    $("#fuente-rec").textContent = fuente() + " Toca un recomendado para ponerlo en tu casilla.";
  }

  // ---------- selector de campeón: frecuentes, letras y búsqueda ----------
  let SEL = null, letraSel = null;
  function abrirSelector(ctx) {
    SEL = ctx; letraSel = null;
    const t = { ali: () => (ctx.l === D.linea ? "Tu campeón (" + LN[ctx.l] + ")" : "Aliado " + LN[ctx.l]), riv: () => "Rival " + (ctx.i + 1), ban: () => "Ban", yo: () => "Tu campeón (plan)", rv: () => "Rival (plan)" }[ctx.tipo];
    $("#sel-titulo").textContent = t();
    $("#sel-buscar").value = "";
    const actual = ctx.tipo === "ali" ? D.ali[ctx.l] : ctx.tipo === "riv" ? D.riv[ctx.i] : ctx.tipo === "ban" ? D.bans[ctx.i] : null;
    $("#sel-vaciar").hidden = !actual;
    pintarSelector();
    $("#selector").hidden = false; // el teclado sale solo si tocas el buscador
  }
  function frecuentesPara(ctx) {
    const f = leer("wr2-frec", { ali: {}, riv: {} }), us = usados();
    let m = {}, titulo = "Los que más usas";
    if (ctx.tipo === "ali" || ctx.tipo === "yo") m = (f.ali || {})[ctx.l || D.linea] || {};
    else if (ctx.tipo === "riv" || ctx.tipo === "rv") m = f.riv || {};
    let ids = Object.keys(m).filter((id) => !us.has(id)).sort((a, b) => m[b] - m[a]).slice(0, 8);
    if (ids.length < 4) { // completa con los más elegidos del parche
      const l = ctx.tipo === "ali" || ctx.tipo === "yo" ? ctx.l || D.linea : null;
      const lista = l ? (META.tiers[l] || []).slice().sort((a, b) => b[3] - a[3]).map((r) => r[0])
        : Object.keys(META.c).map((id) => [id, Math.max(0, ...Object.values(META.c[id].l).map((x) => x.pr))]).sort((a, b) => b[1] - a[1]).map((r) => r[0]);
      for (const id of lista) { if (ids.length >= 8) break; if (!us.has(id) && !ids.includes(id)) ids.push(id); }
      titulo = Object.keys(m).length ? "Los que más usas y los más elegidos" : "Los más elegidos del parche";
    }
    return { ids, titulo };
  }
  const tarjeta = (id, us) => `<button class="sc ${us.has(id) ? "no" : ""}" data-pon="${id}">${img(id)}<span>${esc(nom(id))}</span></button>`;
  function pintarSelector() {
    const us = usados(), q = $("#sel-buscar").value.trim();
    // con letra o búsqueda: los campeones arriba, sin letras ni frecuentes, y un botón para volver
    const filtrando = !!(q || letraSel);
    $("#sel-otra").hidden = !filtrando;
    $("#sel-otra").textContent = q ? "✕ Limpiar búsqueda" : "🔤 Otra letra";
    if (filtrando) {
      $("#sel-frec").innerHTML = ""; $("#sel-letras").innerHTML = "";
      const r = q ? buscar(q).slice(0, 30) : IDS.filter((id) => inicial(id) === letraSel);
      $("#sel-camps").innerHTML = (letraSel && !q ? `<span class="sub-t">Con ${letraSel}</span>` : "") + (r.length ? r.map((id) => tarjeta(id, us)).join("") : `<span class="sub-t">Sin resultados</span>`);
      return;
    }
    $("#sel-camps").innerHTML = "";
    const fr = frecuentesPara(SEL);
    $("#sel-frec").innerHTML = fr.ids.length ? `<span class="sub-t">${fr.titulo}</span>` + fr.ids.map((id) => tarjeta(id, us)).join("") : "";
    const letras = [...new Set(IDS.map(inicial))].sort();
    $("#sel-letras").innerHTML = letras.map((L) => `<button data-letra="${L}">${L}</button>`).join("");
  }
  function poner(id) {
    const c = SEL; if (!c) return;
    if (c.tipo === "yo") P.yo = id;
    else if (c.tipo === "rv") P.rv = id;
    else {
      quitarDeTodo(id);
      if (c.tipo === "ali") { D.ali[c.l] = id; contarUso("ali", c.l, id); if (c.l === D.linea) P.yo = null; }
      else if (c.tipo === "riv") { D.riv[c.i] = id; contarUso("riv", null, id); P.rv = null; }
      else if (c.tipo === "ban") { D.bans[c.i] = id; D.bans = D.bans.filter(Boolean); }
    }
    cerrarSelector(); guardar(); todo();
  }
  function vaciar() {
    const c = SEL;
    if (c.tipo === "ali") delete D.ali[c.l];
    else if (c.tipo === "riv") { D.riv[c.i] = null; D.rivL[c.i] = null; }
    else if (c.tipo === "ban") D.bans.splice(c.i, 1);
    cerrarSelector(); guardar(); todo();
  }
  function cerrarSelector() { $("#selector").hidden = true; SEL = null; }

  // ---------- ficha de un campeón (buscador) ----------
  function abrirFicha(id) {
    const c = META.c[id], e = EST[id] || {};
    const lineas = c ? Object.keys(c.l).sort((a, b) => c.l[b].pr - c.l[a].pr) : [];
    const h = [`<div class="sel-cab"><span style="display:flex;gap:10px;align-items:center">${img(id, "g")}<span><b>${esc(nom(id))}</b><br><span class="fuente">${esc((c && c.t) || e.rol || "")}</span></span></span><button class="chico" data-cerrar-ficha>✕</button></div>`];
    h.push(`<div class="chips"><button data-ficha-a="ali">⭐ Es mi pick</button><button data-ficha-a="riv">Es rival</button><button data-ficha-a="plan">Plan contra él</button></div>`);
    for (const l of lineas) {
      const x = c.l[l];
      h.push(`<div class="caja"><h4>${LN[l]} ${tierTag(x.t)} <span class="fuente">${x.wr}% victorias · ${x.pr}% lo eligen</span></h4>`
        + (x.dif.length ? `<div class="fuente">Le cuesta contra:</div><div class="mini-camps">${x.dif.map(([o, wr]) => `<button class="mini-camp" data-ficha="${o}">${img(o, "c")}${esc(nom(o))} <span class="pierde">${wr}%</span></button>`).join("")}</div>` : "")
        + (x.fac.length ? `<div class="fuente" style="margin-top:6px">Le va bien contra:</div><div class="mini-camps">${x.fac.map(([o, wr]) => `<button class="mini-camp" data-ficha="${o}">${img(o, "c")}${esc(nom(o))} <span class="gana">${wr}%</span></button>`).join("")}</div>` : "")
        + (x.obj ? `<div class="fuente" style="margin-top:6px">Build: ${esc(x.obj.join(" → "))} · ${esc((x.runas || []).join(", "))} · ${esc((x.sums || []).join(", "))}</div>` : "") + `</div>`);
    }
    if (c && c.hab.length) h.push(`<div class="caja"><h4>Habilidades</h4>${c.hab.map((x) => `<div class="hab"><span class="k">${x.k}</span><div><b>${esc(x.n)}</b> ${x.cd ? `<span class="cd">${esc(x.cd)} s</span>` : ""}<div class="fuente">${esc(x.d)}</div></div></div>`).join("")}</div>`);
    if (!c) h.push(`<p class="fuente">Sin estadísticas del parche para este campeón.</p>`);
    $("#ficha-caja").innerHTML = h.join("");
    $("#ficha-caja").dataset.id = id;
    $("#ficha").hidden = false;
  }

  // ---------- tier list ----------
  let lineaTier = null;
  function pintarTiers() {
    const l = lineaTier || D.linea;
    $("#tier-lineas").innerHTML = LIN.map((x) => `<button data-tl="${x}" class="${x === l ? "on" : ""}">${LN[x]}</button>`).join("");
    $("#fuente-tier").textContent = fuente() + " Ordenado por tier y % de victorias.";
    $("#tier").innerHTML = (META.tiers[l] || []).map(([id, t, wr, p]) => `<button class="tl-fila" data-ficha="${id}">${tierTag(t)}${img(id, "c")}<span class="nom">${esc(nom(id))}</span><span class="num">${wr}%</span><span class="num">${p}% pick</span></button>`).join("") || `<p class="fuente">Sin datos.</p>`;
  }

  // ---------- tiempos de hechizos y definitivas del rival ----------
  const SUMCD = { Destello: 150, Prender: 90, "Ignición": 90, Fantasmal: 120, "Extenuación": 120, Barrera: 120, Curar: 120, Limpiar: 110, Teleportar: 180 };
  const reloj = () => (T.t0 ? (Date.now() - T.t0) / 1000 : null);
  function cdsR(id) { const r = habES(id, "R"); if (r && r.cd) return r.cd.split("/").map(Number).filter((x) => x > 0); const h = HAB[id] && HAB[id].R; return h ? [].concat(h.cd) : [100]; }
  function rangoR(id) { if (T.rango[id]) return T.rango[id]; const t = reloj(); return t == null || t < 11 * 60 ? 1 : t < 17 * 60 ? 2 : 3; } // estimado por el minuto
  function sum2(id, l) { const x = META.c[id] && (META.c[id].l[l] || META.c[id].l[mejorLinea(id)]); const s = ((x && x.sums) || []).find((n) => n !== "Destello" && SUMCD[n]); return s || "Prender"; }
  function tocarTimer(id, que, cd) {
    const k = id + "|" + que;
    if (T.x[k] && T.x[k] > Date.now()) delete T.x[k];
    else { T.x[k] = Date.now() + (cd - retraso) * 1000; delete T.avisado[k]; }
    guardar(); pintarTiempos();
  }
  function botonTimer(id, que, etq, cd) {
    const fin = T.x[id + "|" + que], resta = fin ? (fin - Date.now()) / 1000 : null;
    const cls = resta != null && resta > 0 ? "corre" : resta != null && resta > -20 ? "listo" : "";
    return `<button class="tb ${cls}" data-t="${id}|${que}|${cd}">${esc(etq)}<small>${cls === "corre" ? mmss(resta) : cls === "listo" ? "listo" : cd + " s"}</small></button>`;
  }
  function pintarTiempos() {
    const t = reloj();
    $("#reloj").textContent = t != null ? mmss(t) : "--:--";
    $("#retraso-v").textContent = retraso;
    const lr = lineasRivales();
    const filas = D.riv.map((id, i) => ({ id, l: lr[i] })).filter((x) => x.id).sort((a, b) => LIN.indexOf(a.l) - LIN.indexOf(b.l));
    $("#timers").innerHTML = filas.length ? filas.map(({ id, l }) => {
      const r = rangoR(id), cds = cdsR(id), cdR = cds[Math.min(r, cds.length) - 1] || cds[0], s2 = l === "j" ? null : sum2(id, l);
      return `<div class="timer">${img(id, "c")}<span class="nom">${esc(nom(id))}<br><span class="fuente">${LN[l] || ""}</span></span>`
        + botonTimer(id, "Destello", "Destello", SUMCD.Destello) + (s2 ? botonTimer(id, s2, s2, SUMCD[s2]) : "")
        + botonTimer(id, "R", "Definitiva", cdR) + `<button class="chico rango" data-rango="${id}">R${r}</button></div>`;
    }).join("") : `<p class="fuente">Pon a los rivales en el Draft para controlar sus tiempos.</p>`;
  }
  function revisarTimers() {
    const ahora = Date.now();
    for (const [k, fin] of Object.entries(T.x)) {
      if (fin <= ahora && !T.avisado[k]) {
        T.avisado[k] = 1; guardar();
        const [id, que] = k.split("|");
        if (!quienAvisa()) continue;
        avisar(`${nom(id)} ya tiene ${que === "R" ? "la definitiva" : que}`);
      }
      if (fin < ahora - 60000) { delete T.x[k]; delete T.avisado[k]; }
    }
  }
  // con la burbuja abierta, avisa ella; si no, la app
  function quienAvisa() { if (MINI) return true; return Date.now() - (+localStorage.getItem("wr2-mini-vivo") || 0) > 4000; }
  function avisar(txt) {
    try { if (AND() && AND().vibrar) AND().vibrar(250); else if (navigator.vibrate) navigator.vibrate(250); } catch (e) {}
    try { if (AND() && AND().globo) AND().globo("⏱ " + txt, "[]"); } catch (e) {}
  }

  // ---------- plan (pestaña) ----------
  function pintarPlan() {
    const yo = P.yo || D.ali[D.linea] || null, rv = P.rv || rivalEn(D.linea);
    $("#plan-yo").innerHTML = yo ? `${img(yo)}<span>${esc(nom(yo))}<br><span class="fuente">tú · ${LN[D.linea]}</span></span>` : `<span class="img letra-img">?</span><span>Tu campeón</span>`;
    $("#plan-riv").innerHTML = rv ? `${img(rv)}<span>${esc(nom(rv))}<br><span class="fuente">rival</span></span>` : `<span class="img letra-img">?</span><span>Rival</span>`;
    $("#plan").innerHTML = plan(yo, rv, D.linea);
  }

  // ---------- general ----------
  let vista = "draft";
  function todo() { pintarDraft(); if (vista === "plan") pintarPlan(); if (vista === "tiers") pintarTiers(); if (vista === "tiempos") pintarTiempos(); }
  function irA(v) {
    vista = v;
    document.querySelectorAll(".pestanas button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    document.querySelectorAll(".vista").forEach((s) => (s.hidden = s.id !== "v-" + v));
    todo(); window.scrollTo(0, 0);
  }

  document.addEventListener("click", (ev) => {
    const t = ev.target;
    const q = (sel) => t.closest(sel);
    let b;
    if ((b = q(".pestanas button"))) return irA(b.dataset.v);
    if ((b = q("[data-lrival]"))) { // cambiar la línea de un rival
      ev.stopPropagation();
      const i = +b.dataset.lrival, lr = lineasRivales(), act = D.rivL[i] || lr[i];
      const sig = LIN[(LIN.indexOf(act) + 1) % 5];
      const otro = D.rivL.indexOf(sig); if (otro >= 0) D.rivL[otro] = null;
      D.rivL[i] = sig; guardar(); return todo();
    }
    if ((b = q("[data-sel]"))) { const [tipo, v] = b.dataset.sel.split(":"); return abrirSelector(tipo === "ali" ? { tipo, l: v } : { tipo, i: +v }); }
    if ((b = q("[data-linea]"))) { D.linea = b.dataset.linea; P = { yo: null, rv: null }; guardar(); return todo(); }
    if ((b = q("[data-elegir]"))) { SEL = { tipo: "ali", l: D.linea }; return poner(b.dataset.elegir); }
    if ((b = q("[data-letra]"))) { letraSel = b.dataset.letra; $("#sel-buscar").value = ""; $("#sel-buscar").blur(); pintarSelector(); $("#selector .sel-caja").scrollTop = 0; return; }
    if (q("#sel-otra")) { letraSel = null; $("#sel-buscar").value = ""; $("#sel-buscar").blur(); pintarSelector(); return; }
    if ((b = q("[data-pon]"))) { if (!b.classList.contains("no") || SEL.tipo === "yo" || SEL.tipo === "rv") poner(b.dataset.pon); return; }
    if (q("#sel-cerrar")) return cerrarSelector();
    if (q("#sel-vaciar")) return vaciar();
    if (t.id === "selector") return cerrarSelector();
    if (q("[data-cerrar-ficha]") || t.id === "ficha") { $("#ficha").hidden = true; return; }
    if ((b = q("[data-ficha-a]"))) {
      const id = $("#ficha-caja").dataset.id, a = b.dataset.fichaA;
      $("#ficha").hidden = true;
      if (a === "ali") { SEL = { tipo: "ali", l: D.linea }; poner(id); }
      else if (a === "riv") { const i = D.riv.indexOf(null); SEL = { tipo: "riv", i: i >= 0 ? i : 4 }; poner(id); }
      else { P.rv = id; irA("plan"); }
      return;
    }
    if ((b = q("[data-ficha]"))) { $("#sugerencias").hidden = true; $("#buscar").value = ""; return abrirFicha(b.dataset.ficha); }
    if ((b = q("[data-tl]"))) { lineaTier = b.dataset.tl; return pintarTiers(); }
    if (q("#plan-yo")) return abrirSelector({ tipo: "yo", l: D.linea });
    if (q("#plan-riv")) return abrirSelector({ tipo: "rv" });
    if (q("#b-nuevo")) { if (confirm("¿Empezar un draft nuevo? Se borran los campeones y los tiempos.")) { const l = D.linea; D = nuevoDraft(); D.linea = l; T = { t0: null, x: {}, rango: {}, avisado: {} }; P = { yo: null, rv: null }; guardar(); todo(); } return; }
    if ((b = q("[data-t]"))) { const [id, que, cd] = b.dataset.t.split("|"); return tocarTimer(id, que, +cd); }
    if ((b = q("[data-rango]"))) { const id = b.dataset.rango; T.rango[id] = (rangoR(id) % 3) + 1; guardar(); return pintarTiempos(); }
    if (q("#b-empezo")) { T.t0 = Date.now() - retraso * 1000; guardar(); return pintarTiempos(); }
    if (q("#b-menos")) { if (T.t0) T.t0 = Math.min(Date.now(), T.t0 + 30000); guardar(); return pintarTiempos(); }
    if (q("#b-mas")) { T.t0 = (T.t0 || Date.now()) - 30000; guardar(); return pintarTiempos(); }
    if (q("#b-ajustes")) { $("#ajustes").hidden = false; pintarAct(); return buscarAct(); }
    if (q("[data-cerrar-ajustes]") || t.id === "ajustes") { $("#ajustes").hidden = true; return; }
    if (q("#b-buscar-act")) return buscarAct();
    if (q("#b-actualizar") || q("#b-act-ya")) return actualizarYa();
    if (q("#b-burbuja")) { try { const on = !(AND().burbujaActiva && AND().burbujaActiva()); AND().burbuja(on); setTimeout(pintarBurbuja, 600); } catch (e) {} return; }
    if (!q(".buscador")) $("#sugerencias").hidden = true;
  });
  $("#sel-buscar").addEventListener("input", () => { letraSel = null; pintarSelector(); });
  $("#sel-buscar").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { const r = buscar(ev.target.value)[0]; if (r) poner(r); } });
  $("#buscar").addEventListener("input", (ev) => {
    const r = buscar(ev.target.value).slice(0, 8), s = $("#sugerencias");
    s.hidden = !r.length;
    s.innerHTML = r.map((id) => { const c = META.c[id], l = c && mejorLinea(id); return `<div class="sug" data-ficha="${id}">${img(id, "c")}<span style="flex:1">${esc(nom(id))}</span>${l ? `${LN[l]} ${tierTag(c.l[l].t)}` : ""}</div>`; }).join("");
  });
  $("#buscar").addEventListener("keydown", (ev) => { if (ev.key === "Enter") { const r = buscar(ev.target.value)[0]; if (r) { ev.target.value = ""; $("#sugerencias").hidden = true; ev.target.blur(); abrirFicha(r); } } });
  $("#retraso").value = retraso;
  $("#retraso").addEventListener("input", (ev) => { retraso = +ev.target.value; escribir("wr2-retraso", retraso); $("#retraso-v").textContent = retraso; });

  function pintarBurbuja() {
    const b = $("#b-burbuja");
    if (MINI || !AND() || !AND().burbuja) { b.hidden = true; return; }
    b.hidden = false;
    let on = false; try { on = AND().burbujaActiva && AND().burbujaActiva(); } catch (e) {}
    b.textContent = on ? "Quitar burbuja" : "Burbuja";
  }

  // ---------- actualizaciones de la app (APK) ----------
  const REL = "https://github.com/repairorly22/wr-picks/releases/latest/download/";
  let verNueva = null;
  const verApp = () => { try { return AND() && AND().versionApp ? AND().versionApp() : 0; } catch (e) { return 0; } };
  window.WR_ACT = {
    resultado(txt) {
      let v = null; try { v = JSON.parse(txt); } catch (e) {}
      escribir("wr2-act-revisado", Date.now());
      if (!v || !v.versionCode) { $("#act-estado").textContent = "No pude revisar si hay versión nueva (¿sin internet?)."; return; }
      verNueva = v; pintarAct();
    },
    estado(t) { $("#act-estado").textContent = t; $("#aviso-act-t").textContent = t; },
  };
  function pintarAct() {
    const mia = verApp(), hay = verNueva && verNueva.versionCode > mia;
    $("#ver-app").textContent = mia ? "1." + mia : "—";
    $("#ver-nueva").textContent = verNueva ? verNueva.versionName || "1." + verNueva.versionCode : "—";
    $("#b-actualizar").hidden = !hay;
    if (verNueva) $("#act-estado").textContent = hay ? "Hay una versión nueva. Toca Actualizar: se descarga y Android te pide confirmar la instalación." : "Tienes la última versión.";
    $("#aviso-act").hidden = !hay || MINI;
    if (hay) $("#aviso-act-t").textContent = `Nueva versión ${verNueva.versionName || ""} disponible`;
  }
  function buscarAct() { try { $("#act-estado").textContent = "Buscando…"; AND().buscarActualizacion(REL + "version.json"); } catch (e) {} }
  function actualizarYa() { try { AND().actualizar(REL + "wr-picks.apk"); } catch (e) { window.WR_ACT.estado("Esta versión de la app no puede actualizarse sola: descarga el APK nuevo una vez."); } }

  // la app y la burbuja comparten los datos del teléfono: al abrir una se recargan
  window.ASISTENTE = {
    abrir() { recargar(); todo(); },
    escuchar() { try { AND().panel(true); } catch (e) {} }, // APK anterior: tocar la burbuja abre el panel
    detalles() { try { AND().panel(true); } catch (e) {} },
    responder() {}, avisoNativo() {}, micColgado() {},
  };
  window.addEventListener("storage", () => { recargar(); todo(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { recargar(); todo(); pintarBurbuja(); } });
  setInterval(() => {
    if (MINI) try { localStorage.setItem("wr2-mini-vivo", String(Date.now())); } catch (e) {}
    revisarTimers();
    if (vista === "tiempos" && !document.hidden) pintarTiempos();
  }, 1000);
  if ("serviceWorker" in navigator && location.protocol === "https:" && !AND()) navigator.serviceWorker.register("sw.js").catch(() => {});
  pintarBurbuja();
  // en la app (no en la burbuja): ajustes y revisión de versión nueva al abrir (como mucho cada 3 horas)
  if (!MINI && AND() && AND().buscarActualizacion) {
    $("#b-ajustes").hidden = false;
    if (Date.now() - leer("wr2-act-revisado", 0) > 3 * 3600 * 1000) setTimeout(buscarAct, 1500);
  } else if (!MINI && AND() && !AND().buscarActualizacion) {
    // APK viejo sin actualizador: hay que instalar la nueva una sola vez
    $("#aviso-act").hidden = false;
    $("#aviso-act-t").textContent = "Instala la app nueva una vez y desde ahí se actualiza sola.";
    $("#b-act-ya").textContent = "Descargar";
    $("#b-act-ya").onclick = (ev) => { ev.stopPropagation(); location.href = REL + "wr-picks.apk"; };
  }
  irA(MINI ? leer("wr2-vista-mini", "draft") : "draft");
  if (MINI) document.querySelector(".pestanas").addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (b) escribir("wr2-vista-mini", b.dataset.v); });
})();
