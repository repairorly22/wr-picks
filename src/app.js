// WR Picks: draft (solo queue), recomendación de picks, campeones con su build y fases, plan contra el rival y tier list.
// Datos: SeeMeta (Diamante+, servidor chino) en data/meta.js y la wiki de Wild Rift (clase, tipo de daño, habilidades).
(function () {
  "use strict";
  const $ = (s) => document.querySelector(s);
  const MINI = /mini/.test(location.hash);
  if (MINI) { document.body.classList.add("mini"); document.documentElement.classList.add("mini"); }
  const AND = () => window.AndroidWR || null;
  const leer = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v == null ? d : v; } catch (e) { return d; } };
  const escribir = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  // transparencia: 0 translúcido, 1 menos transparente, 2 sólido (se guarda y la comparten la app y la burbuja)
  const OPN = ["Translúcido", "Menos transparente", "Sólido"];
  function ponerOpaco(n, aviso) {
    n = ((n % 3) + 3) % 3; document.documentElement.dataset.op = n; escribir("wr2-op", n);
    const o = document.getElementById("op-txt"); if (o) o.textContent = OPN[n];
    if (aviso) { const t = document.createElement("div"); t.className = "toast"; t.textContent = "◐ " + OPN[n]; document.body.appendChild(t); setTimeout(() => t.remove(), 1400); }
  }
  ponerOpaco(leer("wr2-op", 0));
  // apariencia: tema (grafito / medianoche) y efectos, iguales en la app y en la ventana de la burbuja
  const TEMAS = { grafito: ["Grafito", "#0f1317"], noche: ["Medianoche", "#0b1120"] };
  function ponerTema(t) {
    if (!TEMAS[t]) t = "grafito";
    const h = document.documentElement;
    if (t === "grafito") delete h.dataset.tema; else h.dataset.tema = t;
    escribir("wr2-tema", t);
    const o = document.getElementById("tema-txt"); if (o) o.textContent = TEMAS[t][0];
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = TEMAS[t][1];
  }
  function ponerEfectos(on) {
    document.documentElement.dataset.efectos = on ? "si" : "no"; escribir("wr2-efectos", !!on);
    const o = document.getElementById("efe-txt"); if (o) o.textContent = on ? "Encendidos" : "Apagados";
  }
  // ventana flotante (solo en la app Android nueva): tamaño y burbuja que se esconde en el borde
  const TAMS = ["Chica", "Mediana", "Grande"];
  function ponerVentana() {
    const a = AND(), ok = !!(a && a.tamPanel);
    const bt = document.getElementById("b-tam"), bl = document.getElementById("b-lateral");
    if (bt) bt.hidden = !ok; if (bl) bl.hidden = !ok;
    const cj = document.getElementById("caja-burbuja"); if (cj) cj.hidden = !ok;
    if (!ok) return;
    const n = Math.max(0, Math.min(2, +leer("wr2-tam", 0) || 0)), lat = leer("wr2-lateral", true) !== false;
    const t1 = document.getElementById("tam-txt"); if (t1) t1.textContent = TAMS[n];
    const t2 = document.getElementById("lat-txt"); if (t2) t2.textContent = lat ? "Se esconde si la pegas al borde" : "Siempre visible";
  }
  ponerTema(leer("wr2-tema", "grafito"));
  ponerEfectos(leer("wr2-efectos", true) !== false);
  window.addEventListener("storage", (e) => {
    if (e.key === "wr2-op") ponerOpaco(leer("wr2-op", 0));
    if (e.key === "wr2-tema") ponerTema(leer("wr2-tema", "grafito"));
    if (e.key === "wr2-efectos") ponerEfectos(leer("wr2-efectos", true) !== false);
  });
  const sinAc = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

  const META = window.META || { c: {}, tiers: { b: [], j: [], m: [], a: [], s: [] } };
  const EST = (window.ESTADISTICAS || {}).campeones || {};
  const HAB = window.HAB || {};
  const LIN = ["b", "j", "m", "a", "s"], LN = { b: "Top", j: "Jungla", m: "Mid", a: "ADC", s: "Soporte" };
  // íconos de línea oficiales del juego (máscaras en estilos.css): se pintan del color del texto
  const icoL = (l, cls) => LN[l] ? `<i class="il il-${l} ${cls || ""}" role="img" aria-label="${LN[l]}" title="${LN[l]}"></i>` : "";
  const nom = (id) => (META.c[id] && META.c[id].n) || (EST[id] && EST[id].n) || id;
  const IDS = [...new Set(Object.keys(META.c).concat(Object.keys(EST)))].sort((a, b) => nom(a).localeCompare(nom(b), "es"));
  const img = (id, cls) => `<img class="img ${cls || ""}" src="icons/cara/${id}.png" alt="" loading="lazy" decoding="async" onerror="if(!this.dataset.f){this.dataset.f=1;this.src='icons/campeones/${id}.jpg'}else{this.onerror=null;this.src='icons/app-192.png'}">`;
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
  let P = { yo: null, rv: null }; // elección manual en la pestaña Plan
  const MODO = "solo"; // solo queue: las recomendaciones igual miran lo que le falta al equipo
  const guardar = () => { escribir("wr2-draft", D); escribir("wr2-linea", D.linea); };
  const recargar = () => { D = leer("wr2-draft", null) || D; };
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

  // ---------- enfrentamientos (solo el sistema de fichas: counters por mecánicas y medidas) ----------
  function mejorLinea(id) { const c = META.c[id]; if (!c) return null; let b = null; for (const l in c.l) if (!b || c.l[l].pr > c.l[b].pr) b = l; return b; }
  function duelo(a, b, l) { // ventaja de a contra b en la línea l: a le hace counter a b (+) o b se lo hace a a (-)
    const contra = contraDe(a, b, l), aFavor = contraDe(b, a, l);
    const v = (aFavor ? aFavor.sc : 0) - (contra ? contra.sc : 0);
    const k = v >= 0 ? aFavor : contra;
    return { v, gana: v >= 0.4, pierde: v <= -0.4, directo: !!(contra || aFavor), por: k && k.por ? k.por : null };
  }
  const ventajaTxt = (d) => (d.gana ? "Ventaja" : d.pierde ? "Desventaja" : "Parejo");
  const ventajaCls = (d) => (d.gana ? "gana" : d.pierde ? "pierde" : "");

  // ---------- perfil de cada campeón: daño, frente (aguante) e inicio (control) ----------
  // Por su clase en la wiki de Wild Rift y su control duro real (habilidades).
  const PERF = {
    Assassin: [3, 0, 1], Burst: [3, 0, 1], Marksman: [3, 0, 0], Skirmisher: [3, 1, 0.5], Diver: [2.5, 2, 2], Juggernaut: [2.5, 2, 1],
    Battlemage: [2.5, 0.5, 0.5], Artillery: [2.5, 0, 0], Specialist: [2, 1, 1], Catcher: [1, 0.5, 2.5], Vanguard: [1, 3, 3],
    Warden: [0.5, 3, 1.5], Enchanter: [0.5, 0, 0.5], Tank: [1, 3, 2], Fighter: [2.5, 2, 1],
  };
  const CLASE_ES = { Assassin: "asesino", Burst: "mago de ráfaga", Marksman: "tirador", Skirmisher: "duelista", Diver: "luchador que se lanza", Juggernaut: "coloso",
    Battlemage: "mago de batalla", Artillery: "mago de largo alcance", Specialist: "especialista", Catcher: "atrapador", Vanguard: "tanque iniciador", Warden: "tanque protector", Enchanter: "encantador", Tank: "tanque", Fighter: "luchador" };
  const CC_DURO = new Set(["stun", "root", "knock", "pull", "fear", "taunt", "supp", "charm", "sleep"]);
  const _perf = {};
  function perfil(id) {
    if (_perf[id]) return _perf[id];
    const e = EST[id] || {}, partes = String(e.rol || "Specialist").split("/").map((x) => x.trim()).filter((x) => PERF[x]);
    const ps = (partes.length ? partes : ["Specialist"]).map((x) => PERF[x]);
    let cc = 0; const h = HAB[id] || {};
    for (const k of ["Q", "W", "E", "R"]) { const a = h[k]; if (a && [a.cc, a.cc2].some((x) => x && CC_DURO.has(x.t))) cc++; }
    const d = ps.reduce((s, x) => s + x[0], 0) / ps.length, f = Math.max(...ps.map((x) => x[1])), ini = Math.min(3, Math.max(...ps.map((x) => x[2])) + cc * 0.35);
    return (_perf[id] = { d, f, e: ini, cc, t: e.adapt || null, clase: (partes[0] && CLASE_ES[partes[0]]) || "especialista", melee: e.melee });
  }
  function analizar(ids) {
    const a = { n: 0, d: 0, f: 0, e: 0, ad: 0, ap: 0, ids: [] };
    for (const id of ids) { if (!id) continue; const p = perfil(id); a.n++; a.d += p.d; a.f += p.f; a.e += p.e; if (p.t === "f") a.ad++; if (p.t === "m") a.ap++; a.ids.push(id); }
    a.dProm = a.n ? a.d / a.n : 0;
    a.faltaFrente = a.n >= 2 && a.f < 2;
    a.faltaInicio = a.n >= 2 && a.e < 2.5;
    a.faltaDano = a.n >= 2 && a.dProm < 2.1;
    a.faltaTipo = a.ad >= a.ap + 2 ? "m" : a.ap >= a.ad + 2 ? "f" : null;
    return a;
  }
  // ---------- fichas (medidas 1-10 de cada campeón, data/fichas.js) ----------
  // Draft: el que menos counters tenga entre TODOS los rivales elegidos (el de tu línea pesa doble), que pueda cargar
  // la partida (impacto) y que aporte lo que le falta al equipo. Nunca uno que quede en desventaja clara.
  const FI = window.FICHAS || null;
  const FIDX = FI ? Object.fromEntries(FI.medidas.map((m, i) => [m.id, i])) : {};
  const fv = (id, m) => { const c = FI && FI.c[id]; return c ? c.v[FIDX[m]] : null; };
  // motivo guardado como número (texto en FICHAS.motivos) o "r57" (partidas reales: 57% a su favor)
  const motivo = (m) => (typeof m === "string" && m[0] === "r" ? `en partidas reales le gana (${m.slice(1)}% a su favor)` : (FI.motivos || [])[m] || "");
  function contraDe(x, y, l) { // cuánto le hace counter y a x cuando y juega en la línea l (null si no está entre sus 10 peores)
    const c = FI && FI.c[x], lst = c && c.contra && c.contra[l]; if (!lst) return null;
    const k = lst.findIndex((e) => e[0] === y);
    return k < 0 ? null : { sc: lst[k][1], pos: k, por: lst[k][2] ? lst[k][2].map(motivo) : null };
  }
  function equipoFichas(ids) {
    const e = { n: 0, fis: 0, mag: 0, total: 0, frente: 0, inicio: 0, control: 0 };
    for (const id of ids) {
      const c = FI && id && FI.c[id]; if (!c) continue;
      e.n++; e.fis += c.rep[0] + c.rep[2] / 2; e.mag += c.rep[1] + c.rep[2] / 2;
      e.total += fv(id, "total"); e.frente = Math.max(e.frente, fv(id, "aguante")); e.inicio = Math.max(e.inicio, fv(id, "inicia")); e.control += fv(id, "duro");
    }
    e.dano = e.n ? e.total / e.n : 0;
    return e;
  }
  // ---------- composición: qué lleva cada equipo, qué le falta y qué le sobra ----------
  // cada eje con su valor del equipo (0-10), el umbral para decir "le falta" y cuántos fuertes hacen que "sobre"
  const EJES = [
    { k: "frente", n: "Frente", txt: "alguien que aguante", m: "aguante", modo: "max", falta: 7 },
    { k: "inicio", n: "Inicio", txt: "quien inicie peleas", m: "inicia", modo: "max", falta: 7 },
    { k: "control", n: "Control", txt: "control duro", m: "duro", modo: "top2", falta: 6 },
    { k: "poke", n: "Poke", txt: "daño desde lejos", m: "poke", modo: "top2" },
    { k: "proteger", n: "Protección", txt: "quien proteja a su carry", m: "deseng", modo: "max" },
    { k: "tanques", n: "Rompe tanques", txt: "quien rompa tanques", m: "tanques", modo: "max" },
    { k: "area", n: "Pelea en área", txt: "daño en área", m: "area", modo: "top2" },
    { k: "tarde", n: "Escala", txt: "escalado para el final", m: "tardia", modo: "prom" },
  ];
  function compo(ids) {
    ids = ids.filter((id) => id && FI && FI.c[id]);
    const c = { n: ids.length, ids, fis: 0, mag: 0, falta: [], sobra: [], v: {} };
    for (const id of ids) { const r = FI.c[id].rep; c.fis += r[0] + r[2] / 2; c.mag += r[1] + r[2] / 2; }
    const tot = c.fis + c.mag || 1; c.pFis = c.fis / tot; c.pMag = c.mag / tot;
    c.ad = ids.filter((id) => FI.c[id].rep[0] >= 55).length; c.ap = ids.filter((id) => FI.c[id].rep[1] >= 55).length;
    for (const e of EJES) {
      const v = ids.map((id) => fv(id, e.m)).sort((a, b) => b - a);
      c.v[e.k] = !v.length ? 0 : e.modo === "max" ? v[0] : e.modo === "top2" ? (v[0] + (v[1] != null ? v[1] : v[0] * 0.5)) / 2 : v.reduce((a, b) => a + b, 0) / v.length;
      c[e.k + "N"] = v.filter((x) => x >= 7).length;
      if (e.falta && ids.length >= 3 && v[0] < e.falta) c.falta.push(e);
      if (ids.length >= 3 && c[e.k + "N"] >= 3) c.sobra.push(e);
    }
    if (ids.length >= 3 && c.pFis >= 0.72) { c.falta.push({ k: "mag", n: "Daño mágico", txt: "daño mágico" }); c.sobra.push({ k: "fis", n: "Daño físico", txt: "daño físico" }); }
    if (ids.length >= 3 && c.pMag >= 0.72) { c.falta.push({ k: "fis", n: "Daño físico", txt: "daño físico" }); c.sobra.push({ k: "mag", n: "Daño mágico", txt: "daño mágico" }); }
    c.cura = ids.filter((id) => fv(id, "cura") >= 7); c.sinEscape = ids.filter((id) => fv(id, "escape") <= 4);
    c.carry = ids.slice().sort((a, b) => fv(b, "impacto") - fv(a, "impacto"))[0] || null;
    return c;
  }
  // por qué este pick compensa lo que le falta a tu equipo y responde a lo que lleva el rival
  function compensa(id, aliados, enemigos) {
    const a = compo(aliados), e = compo(enemigos), si = [], vs = []; let s = 0;
    const fis = FI.c[id].rep[0] + FI.c[id].rep[2] / 2, mag = FI.c[id].rep[1] + FI.c[id].rep[2] / 2;
    for (const f of a.falta) {
      const ok = f.k === "mag" ? mag >= 60 : f.k === "fis" ? fis >= 60 : f.m && fv(id, f.m) >= 7;
      if (ok) { si.push(f.txt); s += 1.2; }
    }
    for (const f of a.sobra) if ((f.k === "fis" && fis >= 70) || (f.k === "mag" && mag >= 70)) { s -= 1; vs.push(`<span class="pierde">tu equipo ya va cargado de ${f.txt}</span>`); }
    if (e.n >= 2) {
      if (e.pFis >= 0.65 && fv(id, "afis") >= 7) { vs.push(`aguanta su daño físico (${e.ad} de ${e.n} pegan físico)`); s += 0.8; }
      if (e.pMag >= 0.65 && fv(id, "amag") >= 7) { vs.push(`aguanta su daño mágico (${e.ap} de ${e.n} pegan mágico)`); s += 0.8; }
      if (e.v.poke >= 7 && fv(id, "inicia") >= 7) { vs.push("los alcanza antes de que su poke los desgaste"); s += 0.8; }
      if (e.v.inicio >= 8 && fv(id, "deseng") >= 7) { vs.push("frena su entrada"); s += 0.8; }
      if (e.n >= 3 && e.v.frente < 6 && fv(id, "rafaga") >= 7) { vs.push("no tienen frente: su combo llega directo a su línea de atrás"); s += 0.8; }
      if (e.v.tarde >= 7 && fv(id, "temprana") >= 7) { vs.push("ellos escalan: este los castiga antes de que lleguen a sus objetos"); s += 0.6; }
      if (e.v.tarde <= 4.5 && e.n >= 3 && fv(id, "tardia") >= 7) { vs.push("ellos se apagan al final y este escala"); s += 0.6; }
    }
    return { s, si, vs };
  }
  function panelCompo() {
    const nos = LIN.map((x) => D.ali[x]).filter(Boolean), ellos = rivales();
    if (nos.length + ellos.length < 2) return "";
    const a = compo(nos), e = compo(ellos);
    const barra = (v, lado) => `<i class="lb ${lado}"><b style="width:${Math.max(0, Math.min(10, v)) * 10}%"></b></i>`;
    const pct = (c) => c.n ? `<span class="dmg"><b class="f" style="flex:${Math.max(1, Math.round(c.pFis * 100))}"></b><b class="m" style="flex:${Math.max(1, Math.round(c.pMag * 100))}"></b></span>` : `<span class="dmg vacio"></span>`;
    const filas = EJES.filter((x) => x.k !== "area").map((x) => { const va = a.v[x.k] || 0, ve = e.v[x.k] || 0;
      return `${barra(va, "izq")}<span class="eje ${a.n && e.n && va - ve >= 1.5 ? "gana" : a.n && e.n && ve - va >= 1.5 ? "pierde" : ""}">${x.n}</span>${barra(ve, "der")}`; }).join("");
    const lado = (c, quien) => {
      if (!c.n) return `<div class="cp-lado"><span class="fuente">${quien === "nos" ? "Elige campeones" : "Sin rivales todavía"}</span></div>`;
      const ch = (arr, cls) => arr.map((x) => `<span class="chip-c ${cls}">${x.n}</span>`).join("");
      return `<div class="cp-lado"><div class="cp-tipo">${c.ad} físico · ${c.ap} mágico</div>`
        + (c.falta.length ? `<div class="cp-f"><span>Falta</span>${ch(c.falta, "falta")}</div>` : c.n >= 3 ? `<div class="cp-f"><span>Falta</span><span class="chip-c ok">Nada clave</span></div>` : "")
        + (c.sobra.length ? `<div class="cp-f"><span>Mucho</span>${ch(c.sobra, "sobra")}</div>` : "") + `</div>`;
    };
    // cerrada se ve en una línea (lo que le falta a cada equipo); abierta, las barras completas
    const res = (c, quien) => !c.n ? `<span class="cp-r tenue">${quien === "nos" ? "—" : "Sin rivales"}</span>`
      : c.falta.length ? `<span class="cp-r"><i>Falta</i> ${c.falta.slice(0, 2).map((x) => `<b class="falta">${x.n}</b>`).join(" ")}</span>`
      : c.sobra.length ? `<span class="cp-r"><i>Mucho</i> <b class="sobra">${c.sobra[0].n}</b></span>`
      : `<span class="cp-r"><b class="ok">Equilibrado</b></span>`;
    return `<details class="caja compo"${leer("wr2-compo", false) ? " open" : ""}><summary class="compo-res">${res(a, "nos").replace("cp-r", "cp-r izq")}<h4>Composición</h4>${res(e, "ellos").replace("cp-r", "cp-r der")}<span class="flecha">▾</span></summary>
      <div class="compo-t"><span class="cab-a">Ustedes</span><span></span><span class="cab-r">Ellos</span></div>
      <div class="dmg-fila">${pct(a)}<span class="eje">Físico / Mágico</span>${pct(e)}</div>
      <div class="espejo sin-cab">${filas}</div>
      <div class="cp-lados">${lado(a, "nos")}${lado(e, "ellos")}</div></details>`;
  }
  document.addEventListener("toggle", (ev) => { const d = ev.target; if (d && d.classList && d.classList.contains("compo")) escribir("wr2-compo", d.open); }, true);

  // ---------- estilo de cada equipo: asalto, poke o protección (piedra, papel o tijera) ----------
  // Asalto (entrar con control) le gana al poke (no le da tiempo a desgastar); el poke le gana a la protección
  // (los desgasta antes de que haya pelea); la protección le gana al asalto (frena la entrada y castiga al que entra).
  const ESTILOS = {
    asalto: { n: "Asalto", v: (id) => fv(id, "inicia") * 0.55 + fv(id, "duro") * 0.45, gana: "poke" },
    poke: { n: "Poke", v: (id) => fv(id, "poke") * 0.6 + fv(id, "ahab") * 0.4, gana: "proteger" },
    proteger: { n: "Protección", v: (id) => fv(id, "deseng") * 0.5 + fv(id, "aliados") * 0.3 + fv(id, "mejoras") * 0.2, gana: "asalto" },
  };
  function estiloEquipo(ids) {
    ids = ids.filter((id) => id && FI && FI.c[id]);
    const out = { n: ids.length };
    for (const k in ESTILOS) { const v = ids.map(ESTILOS[k].v).sort((a, b) => b - a); out[k] = v.length ? (v[0] + (v[1] || v[0] * 0.6)) / 2 : 0; }
    const ks = Object.keys(ESTILOS).sort((a, b) => out[b] - out[a]);
    out.dom = ids.length >= 2 && out[ks[0]] >= 6 && out[ks[0]] - out[ks[1]] >= 0.6 ? ks[0] : null;
    return out;
  }
  const ganaEstilo = (a, b) => (a && b && ESTILOS[a].gana === b ? 1 : a && b && ESTILOS[b].gana === a ? -1 : 0);
  // lo que hace a un pick un dolor de cabeza para el equipo rival (más allá de su línea)
  function draftAvanzado(id, l, aliados, enemigos, linDe) {
    let s = 0; const r = [], tags = [];
    const ok = (x) => x && FI && FI.c[x];
    // 1) estilo: que tu equipo quede con el estilo que le gana al suyo
    const suyo = estiloEquipo(enemigos), antes = estiloEquipo(aliados), con = estiloEquipo(aliados.concat(id));
    if (suyo.dom && suyo.n >= 2) {
      const g0 = ganaEstilo(antes.dom, suyo.dom), g1 = ganaEstilo(con.dom, suyo.dom);
      if (g1 > g0) { s += 2.2; tags.push([ESTILOS[con.dom].n, "gana"]); r.push(`Con él tu equipo juega a ${ESTILOS[con.dom].n.toLowerCase()}, que le gana a su ${ESTILOS[suyo.dom].n.toLowerCase()}`); }
      else if (g1 < g0 && g1 < 0) { s -= 1.5; r.push(`<span class="pierde">Te deja jugando a ${ESTILOS[con.dom].n.toLowerCase()}: su ${ESTILOS[suyo.dom].n.toLowerCase()} lo castiga</span>`); }
    }
    // 2) tu jungla y tu línea: si el rival no tiene salida, con tu control y su entrada lo matan
    const jg = l !== "j" ? D.ali.j : null, rv = rivalEn(l);
    if (ok(jg) && ok(rv)) {
      const cierre = (fv(id, "duro") * (0.5 + fv(id, "acierto") / 20) + fv(jg, "inicia") * 0.6 + fv(jg, "duro") * 0.4) / 2;
      const salida = fv(rv, "escape");
      if (cierre >= 6 && salida <= 4) { s += 1.6; tags.push(["Ganks", "gana"]); r.push(`Con ${esc(nom(jg))} le cierran la salida a ${esc(nom(rv))} (casi no tiene escape)`); }
    }
    // 3) su jungla contra ti: poco escape y frágil = blanco fijo de sus ganks
    const sj = l !== "j" ? rivalEn("j") : null;
    if (ok(sj)) {
      const gank = fv(sj, "inicia") * 0.6 + fv(sj, "duro") * 0.4;
      const fragil = (11 - fv(id, "escape")) * 0.6 + fv(id, "vdive") * 0.4;
      if (gank >= 7 && fragil >= 7) { s -= 1.4; r.push(`<span class="pierde">Su jungla ${esc(nom(sj))} lo castiga: poco escape ante sus ganks</span>`); }
    }
    // 4) su carry: el que más puede ganar la partida (fuera de tu línea), si este le hace counter o le salta encima
    const carry = enemigos.filter((e) => ok(e) && e !== rv).sort((a, b) => fv(b, "impacto") - fv(a, "impacto"))[0];
    if (carry && fv(carry, "impacto") >= 7) {
      const k = contraDe(carry, id, linDe[carry] || l);
      const caza = fv(carry, "vdive") >= 7 && fv(id, "rafaga") >= 7 && (fv(id, "inicia") >= 6 || fv(id, "movil") >= 7);
      if (k || caza) { s += k ? 1.4 + k.sc * 0.5 : 1.2; tags.push(["Anti-carry", "gana"]); r.push(`Le complica la partida a su carry ${esc(nom(carry))}${k && k.por ? ": " + esc(k.por[0]) : ": le salta encima y lo mata de golpe"}`); }
    }
    // 5) su frente: si tienen dos que aguantan mucho, hace falta quien los rompa
    const tanques = enemigos.filter((e) => ok(e) && fv(e, "aguante") >= 8).length;
    if (tanques >= 2 && fv(id, "tanques") >= 7) { s += 1.5; tags.push(["Rompe tanques", "gana"]); r.push(`Tienen ${tanques} que aguantan mucho: este los rompe (daño por % de vida o verdadero)`); }
    // 6) su curación: dos o más que se curan mucho, y este corta la curación
    const curan = enemigos.filter((e) => ok(e) && fv(e, "cura") >= 7).length;
    if (curan >= 2 && fv(id, "anticura") >= 6) { s += 1.1; r.push(`Corta la curación de ${curan} rivales que viven de curarse`); }
    // 7) cadena de control: si su equipo casi no tiene escapes, el control seguro gana las peleas
    const sinSalida = enemigos.filter((e) => ok(e) && fv(e, "escape") <= 4).length;
    if (enemigos.length >= 3 && sinSalida >= 3 && fv(id, "duro") >= 7 && fv(id, "acierto") >= 6) { s += 1.2; r.push(`${sinSalida} rivales casi sin escape: su control seguro decide las peleas`); }
    return { s, r, tags };
  }
  function porFichas(id, l, aliados, enemigos, rival, solo) {
    const c = FI && FI.c[id]; if (!c) return null;
    let s = 0; const r = [], tags = [];
    // línea de cada rival (la que leyó la app o la que le pusiste); si no se sabe, su línea principal
    const lr = lineasRivales(), linDe = {};
    D.riv.forEach((e, i) => { if (e) linDe[e] = lr[i] || D.rivL[i] || (FI.c[e] && FI.c[e].lineas && FI.c[e].lineas[0]) || l; });
    // 1) counters entre todos los rivales elegidos, cada uno en su línea (el de tu línea pesa doble)
    let contra = 0, aFavor = 0, peor = null;
    const tambien = [];
    for (const e of enemigos) {
      const peso = e === rival ? 2 : 1;
      const k = contraDe(id, e, linDe[e] || l);
      if (k) { const p = k.sc * peso; contra += p; if (!peor || p > peor.p) peor = { e, p, k }; }
      const g = contraDe(e, id, l);
      if (g) {
        aFavor += g.sc * peso;
        let kit = null; try { kit = e === rival && "bma".includes(l) ? lineaDuelo(id, e, l).filter((x) => x.k === "f").slice(0, 2).map((x) => x.t) : null; } catch (err) { kit = null; }
        const gen = (g.por || []).find((m) => !/counter general/.test(m));
        if (e !== rival) { tambien.push(`<b>${esc(nom(e))}</b>${gen ? ` (${esc(gen)})` : ""}`); continue; }
        r.push(`<b>Le gana a ${esc(nom(e))}</b>${kit && kit.length ? ": " + kit.join(" ") : gen ? ": " + esc(gen.charAt(0).toUpperCase() + gen.slice(1)) + "." : "."}`);
      }
    }
    if (tambien.length) r.push(`${rival ? "También le gana a" : "Le gana a"} ${tambien.join(", ")}.`);
    s += aFavor * 2.2 - contra * 2.6;
    if (peor) r.push(`<span class="pierde">${esc(nom(peor.e))} le hace counter${peor.k.por ? ": " + esc(peor.k.por.join("; ")) : ""}</span>`);
    // desventaja clara: el rival de línea, o dos rivales, entre sus peores counters
    const fuertes = enemigos.filter((e) => { const k = contraDe(id, e, linDe[e] || l); return k && k.pos < 4; });
    if ((rival && fuertes.includes(rival)) || fuertes.length >= 2) { s -= 8; tags.push(["Counteado", "pierde"]); }
    else if (enemigos.length && !contra) { s += 1.5; tags.push(["Sin counters", "gana"]); }
    // a ciegas (sin rival en tu línea): riesgo por sus counters de la línea que siguen libres, según cuánto se juegan
    if (!rival) {
      const us = usados(), pr = Object.fromEntries((META.tiers[l] || []).map((t) => [t[0], t[3]]));
      const malos = ((c.contra || {})[l] || []).slice(0, 5).filter((e) => !us.has(e[0]) && (pr[e[0]] || 0) >= 1);
      const riesgo = malos.reduce((t, e) => t + e[1] * Math.min(3, pr[e[0]] / 3), 0);
      s -= riesgo * 1.5;
      if (malos.length) r.push(`${riesgo >= 2 ? '<span class="pierde">A ciegas es arriesgado:</span> ' : "A ciegas, cuidado con "}${malos.slice(0, 3).map((e) => esc(nom(e[0]))).join(", ")}`);
      if (riesgo >= 2) tags.push(["Counteable", "pierde"]);
    }
    // 2) capacidad de cargar la partida
    const imp = fv(id, "impacto");
    s += (imp - 5) * (solo ? 1.3 : 0.8);
    if (imp >= 8) { tags.push(["Carga partidas", "gana"]); r.push(`Impacto ${imp}/10: puede cargar la partida`); }
    // 3) lo que le falta al equipo (sin repetir lo que ya sobra)
    const eq = equipoFichas(aliados);
    if (eq.n >= 2) {
      const fis = c.rep[0] + c.rep[2] / 2, mag = c.rep[1] + c.rep[2] / 2, tot = eq.fis + eq.mag || 1;
      if (eq.fis / tot >= 0.68 && mag >= 60) { s += 2.5; tags.push(["AP", "gana"]); }
      else if (eq.mag / tot >= 0.68 && fis >= 60) { s += 2.5; tags.push(["AD", "gana"]); }
      else if ((eq.fis / tot >= 0.68 && fis >= 70) || (eq.mag / tot >= 0.68 && mag >= 70)) s -= 2;
      if (eq.frente < 7 && fv(id, "aguante") >= 7) { s += 2.2; tags.push(["Frente", "gana"]); }
      if (eq.inicio < 7 && fv(id, "inicia") >= 7) { s += 1.6; tags.push(["Inicio", "gana"]); }
      if (eq.dano >= 6.5 && fv(id, "total") >= 7 && fv(id, "aguante") < 5 && fv(id, "inicia") < 6) { s -= 1.8; r.push("<span class=\"pierde\">Tu equipo ya tiene mucho daño y le falta otra cosa</span>"); }
      if (eq.dano < 4.5 && fv(id, "total") >= 7) { s += 2; tags.push(["Daño", "gana"]); }
    }
    const cp = compensa(id, aliados.filter(Boolean), enemigos);
    s += cp.s;
    const cpBien = cp.vs.filter((x) => !/class="pierde"/.test(x)), cpMal = cp.vs.filter((x) => /class="pierde"/.test(x));
    if (cp.si.length || cpBien.length) r.push(`<span class="compensa"><b>Compensa:</b> ${[cp.si.length ? `le da a tu equipo ${cp.si.join(", ")}, que le falta` : "", ...cpBien].filter(Boolean).join("; ")}.</span>`);
    if (cpMal.length) r.push(`<span class="pierde">Ojo: ${cpMal.map((x) => x.replace(/<[^>]+>/g, "")).join("; ")}.</span>`);
    // 4) lo que casi nadie mira: estilo de equipo, ganks, su carry, su frente y su curación
    const av = draftAvanzado(id, l, aliados.filter(Boolean), enemigos, linDe);
    s += av.s; r.push(...av.r); tags.push(...av.tags);
    return { s, r, tags, contra, aFavor };
  }
  const aliadosSin = (l) => LIN.filter((x) => x !== l).map((x) => D.ali[x]);
  const rivales = () => D.riv.filter(Boolean);

  // ---------- recomendación de picks ----------
  // Solo queue: ganar la línea y matar (daño), sin dejar al equipo sin lo básico.
  // Equipo: lo que le falta a la composición pesa más que el duelo de línea.
  // ---------- lo que aprende de ti: tus partidas (Gané / Perdí) y los rivales que marcaste como counter ----------
  const hist = () => leer("wr2-hist", []);
  function personal(id, l) {
    const h = hist().filter((x) => x.yo === id && x.l === l), g = h.filter((x) => x.gano).length;
    return { n: h.length, g, p: h.length - g, wr: Math.round(((g + 2) / (h.length + 4)) * 100) };
  }
  const contraTi = (yo, rv, l) => hist().filter((x) => x.yo === yo && x.rv === rv && x.l === l);
  const miCounters = () => leer("wr2-counters", {});
  const esMiCounter = (l, yo, rv) => !!(yo && rv && miCounters()[l + ":" + yo + ":" + rv]);
  // a ciegas: quién de lo que más se juega en tu línea (y sigue libre) le gana de verdad, pesado por cuánto lo eligen
  function riesgoCiegas(id, l, us) {
    let tot = 0, mal = 0; const peores = [];
    for (const [e, , , prc] of META.tiers[l] || []) {
      if (e === id || us.has(e) || prc < 1) continue;
      tot += prc;
      const mio = esMiCounter(l, id, e), d = duelo(id, e, l), w = mio ? 40 : d.pierde ? 50 + d.v * 3 : null;
      if (w != null && w < 49.5) { mal += prc * (50 - w); peores.push([e, w, prc, mio]); }
    }
    peores.sort((a, b) => b[2] * (50 - b[1]) - a[2] * (50 - a[1]));
    return { pen: tot ? (mal / tot) * 4 : 0, peores };
  }

  const queDuelo = (l) => (l === "s" ? "el duelo de soportes" : l === "j" ? "el cruce de junglas" : l === "a" ? "el duelo de tiradores" : "la línea");

  function recomendar(l, n, modo) {
    modo = modo || MODO;
    const yo = D.ali[l], us = usados(), rival = rivalEn(l), eq = analizar(aliadosSin(l)), en = analizar(rivales());
    const frec = (leer("wr2-frec", { ali: {} }).ali || {})[l] || {};
    const solo = modo === "solo", mios = pool();
    // sin simulador: mandan las fichas (counters, impacto y lo que falta), tus partidas y tus campeones
    const cands = Object.keys(META.c).filter((id) => { const x = META.c[id].l[l]; return x && x.pr >= 0.5 && (!FI || FI.c[id]) && (!us.has(id) || id === yo); });
    const lista = cands.map((id) => {
      const x = META.c[id].l[l], p = perfil(id), r = [], tags = [], sm = null;
      let s = 0, d = null, sim = null;
      // fichas: counters contra todos los rivales, impacto y lo que le falta al equipo (manda sobre el simulador)
      const pf = porFichas(id, l, aliadosSin(l), rivales(), rival, solo);
      if (pf) { s += pf.s; const cpL = pf.r.filter((x) => /class="compensa"/.test(x)), resto = pf.r.filter((x) => !/class="compensa"/.test(x)); r.unshift(...resto.slice(0, 1), ...cpL, ...resto.slice(1, 6)); tags.push(...pf.tags); }
      if (rival) {
        d = duelo(id, rival, l);
        if (esMiCounter(l, id, rival)) { s -= 6; r.push(`<b class="pierde">Marcaste que ${esc(nom(rival))} te hace counter con ${esc(nom(id))}</b>`); }
        const cr = contraTi(id, rival, l); if (cr.length) { const g = cr.filter((z) => z.gano).length; s += (g - (cr.length - g)) * 1.5; r.push(`Tus partidas de ${esc(nom(id))} vs ${esc(nom(rival))}: ${g} ganadas, ${cr.length - g} perdidas`); }
      } else {
        // a ciegas: los rivales que TÚ marcaste como counter pesan como riesgo
        const marcados = Object.keys(miCounters()).filter((k) => k.startsWith(l + ":" + id + ":")).map((k) => k.split(":")[2]).filter((e) => !us.has(e));
        if (marcados.length) { s -= 1.5 * marcados.length; r.push(`<span class="pierde">Marcaste como counter suyo: ${marcados.map((e) => esc(nom(e))).join(", ")}</span>`); }
      }
      // línea del dragón: 2 contra 2 (estilo de soporte y pareja con el tirador)
      if (l === "s") {
        const es = estiloSop(id); tags.push([SOP[es].t, ""]);
        const suS = rival ? estiloSop(rival) : null, v = vent(es, suS);
        if (v[0]) { s += v[0] * 1.3; r.push(`${v[0] > 0 ? "Por estilo le gana" : "Por estilo sufre"} a ${esc(nom(rival))}: ${v[1]}`); }
        const sn = sinergia(D.ali.a, id);
        if (sn) { s += sn.v * 1.6; if (sn.v >= 1) tags.push(["Pareja", "gana"]); r.push(textoSinergia(sn, D.ali.a, id)); }
        const suA = rivalEn("a"), ea = estiloAdc(suA);
        if (ea === "agresivo" && (es === "encantador" || es === "protector")) { s += 0.6; r.push(`Aguanta la presión temprana de ${esc(nom(suA))}`); }
        if (ea === "escala" && (es === "iniciador" || es === "atrapador")) { s += 0.6; r.push(`Castiga temprano a ${esc(nom(suA))}, que es débil al principio`); }
      }
      if (l === "a" && D.ali.s) {
        const sn = sinergia(id, D.ali.s);
        if (sn) { s += sn.v * 1.6; if (sn.v >= 1) tags.push(["Pareja", "gana"]); r.push(textoSinergia(sn, id, D.ali.s)); }
      }
      if (pf) { /* el equipo ya lo evaluaron las fichas */ }
      else if (solo) {
        const peso = (eq.faltaDano ? 2.4 : 1.4) * (l === "s" ? 0.35 : 1);
        s += (p.d - 2) * peso;
        if (p.d >= 2.5) { tags.push(["Daño", "gana"]); r.push(eq.faltaDano ? `Tu equipo pega poco: ${p.clase} que gana partidas por kills` : `Mucho daño (${p.clase}): gana peleas y kills`); }
        else if (p.d < 1.5 && l !== "s") { tags.push(["Poco daño", "pierde"]); r.push(`Aporta control, pero mata poco (${p.clase})`); }
        if (eq.faltaFrente && p.f >= 2 && p.d >= 2) { s += 1.2; tags.push(["Aguanta", ""]); r.push("Tu equipo no tiene frente: este aguanta y además pega"); }
        if (en.n >= 3 && en.f < 2 && p.d >= 2.5) { s += 0.8; r.push("Su equipo es frágil: con daño los cazas"); }
      } else {
        if (eq.faltaFrente && p.f >= 2) { s += 2.2; tags.push(["Frente", "gana"]); r.push("Da el frente (aguante) que le falta al equipo"); }
        if (eq.faltaInicio && p.e >= 2) { s += 2; tags.push(["Inicio", "gana"]); r.push("Aporta inicio y control para empezar peleas"); }
        if (eq.faltaDano && p.d >= 2.5) { s += 2; tags.push(["Daño", "gana"]); r.push("Aporta el daño que le falta al equipo"); }
        if (en.n >= 3 && en.e >= en.n * 1.6 && p.f >= 2) { s += 0.6; r.push("Aguanta la entrada de su equipo"); }
        if (!eq.faltaFrente && !eq.faltaInicio && !eq.faltaDano && p.d >= 2.5) s += 0.5;
      }
      if (!pf && p.t && eq.faltaTipo) {
        if (eq.faltaTipo === p.t) { s += solo ? 1.4 : 1.8; tags.push([p.t === "m" ? "AP" : "AD", "gana"]); r.push(`Tu equipo necesita daño ${p.t === "m" ? "mágico" : "físico"}`); }
        else { s -= 1.2; r.push(`Tu equipo ya va cargado de daño ${p.t === "m" ? "mágico" : "físico"}`); }
      }
      if (mios.has(id)) { s += 4; tags.unshift(["★ Tuyo", "gana"]); }
      else if (frec[id]) { s += Math.min(1.5, frec[id] * 0.25); tags.push(["Lo juegas", ""]); }
      // tus resultados con él en esta línea pesan más que cualquier estadística general
      const pe = personal(id, l);
      if (pe.n) { s += (pe.wr - 50) * 0.2 * Math.min(1, pe.n / 3); tags.unshift([`Tú ${pe.g}-${pe.p}`, pe.g >= pe.p ? "gana" : "pierde"]); r.unshift(`Tus partidas con ${esc(nom(id))} en ${LN[l]}: ${pe.g} ganadas, ${pe.p} perdidas`); }
      return { id, s, r, x, d, tags, p, sim, sm, sc: null, pf };
    }).sort((a, b) => b.s - a.s);
    // en solo queue, entre los 3 primeros siempre va uno que cargue partidas (mucho daño), si está cerca
    if ((modo || MODO) === "solo" && l !== "s" && lista.length > 3) {
      const carry = (y) => (y.pf ? fv(y.id, "impacto") >= 8 : y.p.d >= 2.7);
      if (!lista.slice(0, 3).some(carry)) {
        const k = lista.findIndex((y, i) => i >= 3 && carry(y) && y.s >= lista[2].s - 3);
        if (k > 0) { const [c] = lista.splice(k, 1); c.tags.unshift(["Carry", "gana"]); c.r.unshift("Opción para cargar la partida: mucho daño para ganar por kills"); lista.splice(2, 0, c); }
      }
    }
    return lista.slice(0, n);
  }

  // bans que más te ayudan en tu línea: los counters de tus campeones y lo más fuerte del parche
  function sugerirBans() {
    const l = D.linea, us = usados(), m = {};
    const frec = (leer("wr2-frec", { ali: {} }).ali || {})[l] || {};
    const mios = Object.keys(frec).sort((a, b) => frec[b] - frec[a]).slice(0, 3);
    if (D.ali[l] && !mios.includes(D.ali[l])) mios.unshift(D.ali[l]);
    const cnt = (id) => ((FI && FI.c[id] && FI.c[id].contra && FI.c[id].contra[l]) || []).slice(0, 5);
    for (const id of mios) for (const [o, sc] of cnt(id)) m[o] = Math.max(m[o] || 0, sc * 3 + 2);
    if (!mios.length && FI) for (const id of Object.keys(FI.c)) if ((FI.c[id].lineas || "").includes(l)) for (const [o, sc] of cnt(id)) m[o] = (m[o] || 0) + sc * 0.3;
    return Object.keys(m).filter((id) => !us.has(id) && m[id] > 1).sort((a, b) => m[b] - m[a]).slice(0, 5)
      .map((id) => ({ id, por: mios.find((y) => cnt(y).some((z) => z[0] === id)) }));
  }

  // lectura de los dos equipos, con consejos claros
  const nivel = (v, a, b) => (v >= b ? "alto" : v >= a ? "medio" : "bajo");
  function lecturaEquipos() {
    const yoId = D.ali[D.linea], nuestros = LIN.map((x) => D.ali[x]).filter(Boolean), suyos = rivales();
    const eq = analizar(nuestros), en = analizar(suyos);
    if (eq.n + en.n === 0) return "";
    const fe = equipoFichas(nuestros), fr = equipoFichas(suyos), se = estiloEquipo(nuestros), sr = estiloEquipo(suyos);
    const prom = (ids, m) => { const v = ids.filter((x) => FI && FI.c[x]).map((x) => fv(x, m)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
    const ejes = [
      ["Daño", fe.n ? fe.dano : 0, fr.n ? fr.dano : 0],
      ["Frente", fe.frente, fr.frente],
      ["Asalto", se.asalto || 0, sr.asalto || 0],
      ["Poke", se.poke || 0, sr.poke || 0],
      ["Protección", se.proteger || 0, sr.proteger || 0],
      ["Escape", prom(nuestros, "escape"), prom(suyos, "escape")],
    ];
    const barra = (v, lado) => `<i class="lb ${lado}"><b style="width:${Math.max(0, Math.min(10, v)) * 10}%"></b></i>`;
    const tabla = `<div class="espejo"><span class="cab-a">Tu equipo · ${eq.n}</span><span></span><span class="cab-r">${en.n} · Rival</span>`
      + ejes.map(([t, a, b]) => `${barra(a, "izq")}<span class="eje ${a - b >= 1.5 ? "gana" : b - a >= 1.5 ? "pierde" : ""}">${t}</span>${barra(b, "der")}`).join("") + `</div>`;
    const cons = [];
    if (se.dom && sr.dom) { const g = ganaEstilo(se.dom, sr.dom); cons.push(`<b class="${g > 0 ? "gana" : g < 0 ? "pierde" : ""}">${ESTILOS[se.dom].n} contra ${ESTILOS[sr.dom].n.toLowerCase()}</b>: ${g > 0 ? "tu estilo le gana al suyo." : g < 0 ? "su estilo le gana al tuyo; juega a lo que les falta." : "estilos parejos: gana quien juegue mejor los objetivos."}`); }
    if (en.n >= 2) {
      if (en.ad >= 3 && en.ap <= 1) cons.push("Rival casi todo daño físico: la armadura rinde el doble (Botas de placas).");
      if (en.ap >= 3 && en.ad <= 1) cons.push("Rival casi todo daño mágico: resistencia mágica (Botas de Mercurio).");
      if (en.n >= 3 && prom(suyos, "escape") <= 4) cons.push("Casi no tienen escapes: el que acierte el primer control gana la pelea.");
      if (en.n >= 3 && fr.frente < 6) cons.push("No tienen frente: si atrapas a uno solo, cae. Juega a emboscadas.");
    }
    if (eq.n >= 3) {
      if (eq.faltaFrente) cons.push("Tu equipo no tiene frente: no entres primero; deja que gasten todo en otro y limpia.");
      if (eq.faltaTipo) cons.push(`Tu equipo es casi todo daño ${eq.faltaTipo === "m" ? "físico" : "mágico"}: les será fácil defenderse.`);
    }
    const r = rivalEn(D.linea);
    if (yoId && r) { const d = duelo(yoId, r, D.linea); cons.unshift(`<b class="${ventajaCls(d)}">Tu línea: ${esc(nom(yoId))} vs ${esc(nom(r))} → ${ventajaTxt(d)}</b>`); }
    return `<div class="caja"><h4>Lectura del draft</h4>${tabla}${cons.length ? `<ul class="consejos">${cons.map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}</div>`;
  }

  // ---------- plan contra el rival ----------
  const CLASE = [
    [/juggernaut/i, "Es fuerte en peleas largas cuerpo a cuerpo: pégale y aléjate; no te quedes peleando a su lado."],
    [/diver/i, "Entra con desplazamientos: guarda tu control o tu escape para cuando salte encima."],
    [/skirmisher/i, "Gana los duelos largos y escala con objetos: presiónalo temprano, no lo dejes farmear gratis."],
    [/assassin|burst/i, "Mucho daño en una sola entrada: cuida tu vida a nivel 2-3 y desde el 5 (definitiva). Si gasta su combo y no te mata, pelea."],
    [/marksman/i, "Fuerte a distancia y débil si lo alcanzas: castiga sus errores de posición."],
    [/battlemage/i, "Daño constante en área: no pelees dentro de sus zonas; entra cuando gaste sus habilidades."],
    [/artillery/i, "Te castiga desde muy lejos: acércate por arbustos y entra cuando falle su habilidad larga."],
    [/vanguard|warden|tank/i, "Poco daño y mucho control: farmea, empuja y no gastes recursos en él; cuidado cuando venga su jungla."],
    [/catcher/i, "Si te atrapa te matan: quédate detrás de tus súbditos y no camines sin visión."],
    [/enchanter/i, "Protege y cura: pelea cuando gaste su escudo o su curación."],
    [/specialist/i, "Tiene un estilo propio: mira su kit abajo y cuándo usa su definitiva."],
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
  // ---------- estilos por rol (guías de Wild Rift, parche 7.3: wildriftmeta, wildriftcore) ----------
  // Soporte: iniciador, protector, atrapador, encantador o mago. Sale de su clase en la wiki, con ajustes a mano.
  const SOP_FIJO = { rakan: "iniciador", galio: "iniciador", sett: "iniciador", pyke: "atrapador", senna: "mago", karma: "encantador", seraphine: "mago",
    taric: "protector", tahmkench: "protector", bard: "atrapador", zilean: "encantador", morgana: "atrapador", zyra: "mago", swain: "mago", veigar: "mago" };
  function estiloSop(id) {
    if (!id) return null;
    if (SOP_FIJO[id]) return SOP_FIJO[id];
    const r = String((EST[id] && EST[id].rol) || "").split("/")[0].trim();
    return { Vanguard: "iniciador", Tank: "iniciador", Juggernaut: "iniciador", Diver: "iniciador", Fighter: "iniciador", Warden: "protector", Catcher: "atrapador",
      Assassin: "atrapador", Enchanter: "encantador" }[r] || "mago";
  }
  const SOP = {
    iniciador: { n: "iniciador (tanque que entra)", t: "Iniciador",
      trabajo: "Tu trabajo es abrir peleas: entra solo cuando tu tirador esté cerca para seguirte, sepas dónde anda su jungla y tengas por dónde salir. Amenazar la entrada ya les quita farmeo, aunque no entres.",
      contra: "Su soporte busca entrar sobre ustedes: no se paren juntos (su entrada puede atrapar a los dos) y no se acerquen a su oleada cuando él esté cerca. Si gasta o falla su entrada, es su turno de pegar.",
      pelea: "Entra sobre su tirador o su mago, no sobre su tanque, y solo si tu equipo puede seguirte: un tanque que entra solo muere solo." },
    protector: { n: "protector (tanque que cuida)", t: "Protector",
      trabajo: "Tu trabajo es cuidar a tu tirador: párate entre él y la amenaza y guarda tu control para quien se lance sobre él, no para el primero que veas.",
      contra: "Su soporte protege y aguanta: no gastes tus habilidades en él. Busca a su tirador por los lados (sus escudos tapan los proyectiles de frente) y pelea cuando haya usado su escudo o su control.",
      pelea: "Quédate pegado a tu tirador. Si va con ventaja, protégelo primero; inicia tú solo si su tirador queda mal parado." },
    atrapador: { n: "atrapador (gancho)", t: "Atrapador",
      trabajo: "Tu trabajo es atrapar al que esté mal parado: busca ángulos desde arbustos y la niebla mientras tu tirador empuja. Si no hay buen ángulo, no lances por lanzar: rota a mid o prepara el dragón.",
      contra: "Su soporte vive de atrapar: quédate detrás de tus súbditos (los ganchos chocan con ellos), no camines sin visión y, cuando falle, tienen unos segundos para pegarle.",
      pelea: "Busca atrapar a uno antes de la pelea y gana el objetivo con un jugador de ventaja. Si tu definitiva está en espera, mejor reagrúpense que pelear largo." },
    encantador: { n: "encantador (escudos y curas)", t: "Encantador",
      trabajo: "Tu trabajo es mantener vivo a tu tirador: no gastes escudos ni curas en el primer golpecito; guárdalos para el daño que de verdad lo puede matar (la entrada de su soporte o de su jungla).",
      contra: "Su soporte cura y protege: ignóralo y presiona a su tirador. Haz que gaste el escudo en un golpe pequeño y entra justo después. Ignición les corta las curas.",
      pelea: "Ponte detrás de tu tirador y lejos del peligro. Protege a quien esté a punto de morir (no siempre es el tirador) y reacciona a su entrada, no a cada golpe." },
    mago: { n: "mago de daño (poke)", t: "Mago",
      trabajo: "Tu trabajo es castigar con daño desde lejos: pégales cuando vayan a farmear y oblígalos a volver a base. No robes súbditos a tu tirador y no te adelantes: eres frágil.",
      contra: "Su soporte pega fuerte desde lejos, pero es frágil: no se queden recibiendo daño. Cuando falle o gaste su habilidad principal, acérquense; si pueden alcanzarlo, él es el blanco.",
      pelea: "Desgasta antes de la pelea y protege primero a tu tirador; cuando ellos entren, suelta todo tu daño sobre quien entró." },
  };
  // quién gana la línea por estilo: el iniciador alcanza al mago, el encantador desarma al iniciador, el mago desgasta al encantador
  const VENT = {
    iniciador: { mago: [1, "un mago frágil sufre cuando lo alcanzas"], encantador: [-1, "sus escudos y curas desarman tu entrada"], protector: [-1, "su protector aguanta y bloquea tu entrada"] },
    protector: { atrapador: [1, "tu escudo y tu control frenan sus ganchos"], iniciador: [1, "aguantas su entrada y la castigas"], mago: [-1, "su daño desde lejos te desgasta y no lo alcanzas"] },
    atrapador: { mago: [1, "un mago sin escapes es fácil de atrapar"], encantador: [1, "su encantador se mueve poco: un gancho y cae"], protector: [-1, "su protector bloquea tus ganchos"] },
    encantador: { iniciador: [1, "tus escudos y curas desarman su entrada"], atrapador: [-1, "te mueves poco: cuidado con sus ganchos"], mago: [-1, "su desgaste gana a tus curas"] },
    mago: { encantador: [1, "tu daño gana a sus curas"], protector: [1, "lo desgastas sin que te alcance"], iniciador: [-1, "si te alcanza, caes rápido"], atrapador: [-1, "un gancho y caes: muévete detrás de los súbditos"] },
  };
  const vent = (a, b) => (a && b && VENT[a] && VENT[a][b]) || [0, ""];
  // tiradores: escalan, agresivos en línea o de alcance/utilidad
  const ADC_EST = { jinx: "escala", kogmaw: "escala", vayne: "escala", twitch: "escala", zeri: "escala", smolder: "escala", kaisa: "escala", yunara: "escala", aphelios: "escala",
    draven: "agresivo", lucian: "agresivo", samira: "agresivo", kalista: "agresivo", caitlyn: "agresivo", missfortune: "agresivo", tristana: "agresivo", nilah: "agresivo",
    ezreal: "utilidad", ashe: "utilidad", jhin: "utilidad", varus: "utilidad", sivir: "utilidad", corki: "utilidad", xayah: "utilidad", senna: "utilidad" };
  const estiloAdc = (id) => (id ? ADC_EST[id] || "utilidad" : null);
  const ADC_N = { escala: "escala con objetos", agresivo: "es agresivo en la línea", utilidad: "pega desde lejos y aporta utilidad" };
  const SIN = { iniciador: { agresivo: 1, utilidad: 0.5, escala: -0.3 }, atrapador: { agresivo: 1, utilidad: 0.6, escala: 0 }, protector: { escala: 1, agresivo: 0.5, utilidad: 0.2 },
    encantador: { escala: 1, agresivo: 0.5, utilidad: 0.2 }, mago: { utilidad: 1, agresivo: 0.5, escala: 0 } };
  // parejas conocidas por funcionar bien juntas
  const PAREJA = new Set(["xayah-rakan", "lucian-nami", "lucian-milio", "caitlyn-lux", "caitlyn-morgana", "draven-thresh", "draven-leona", "ashe-blitzcrank", "jinx-lulu", "jinx-janna",
    "kogmaw-lulu", "twitch-lulu", "twitch-yuumi", "zeri-yuumi", "zeri-lulu", "samira-nautilus", "samira-rell", "samira-leona", "kalista-thresh", "kalista-alistar", "ezreal-karma",
    "varus-karma", "jhin-zyra", "jhin-morgana", "missfortune-leona", "vayne-lulu", "sivir-karma", "ashe-brand", "missfortune-seraphine"]);
  function sinergia(adc, sop) {
    if (!adc || !sop) return null;
    const es = estiloSop(sop), ea = estiloAdc(adc), v = (SIN[es] || {})[ea] || 0, par = PAREJA.has(adc + "-" + sop);
    return { v: v + (par ? 1 : 0), par, es, ea };
  }
  function textoSinergia(s, adc, sop) {
    if (!s) return "";
    if (s.par) return `${esc(nom(adc))} + ${esc(nom(sop))} es una pareja conocida por funcionar muy bien.`;
    if (s.v >= 1) return `${esc(nom(sop))} (${SOP[s.es].t.toLowerCase()}) le sienta perfecto a ${esc(nom(adc))}, tirador que ${ADC_N[s.ea]}.`;
    if (s.v < 0) return `${esc(nom(adc))} ${ADC_N[s.ea]} y prefiere una línea tranquila: con ${esc(nom(sop))} entra solo con ventaja clara.`;
    return `${esc(nom(sop))} y ${esc(nom(adc))} combinan bien.`;
  }
  // jungla
  function estiloJg(id) {
    const r = String((EST[id] && EST[id].rol) || "");
    if (/Assassin/.test(r)) return "asesino";
    if (/Vanguard|Tank|Warden/.test(r)) return "tanque";
    if (/Skirmisher/.test(r)) return "duelista";
    if (/Mage|Burst|Battlemage|Artillery/.test(r)) return "mago";
    return "luchador";
  }
  const JG_N = { asesino: "asesino: caza a los frágiles", tanque: "tanque de control: emboscadas seguras", duelista: "duelista: gana duelos y escala", mago: "mago: limpia rápido y pega en área", luchador: "luchador: fuerte temprano y en peleas cortas" };

  // ---------- duelo de línea con los números del kit (nada de texto genérico) ----------
  const rgo = (v, pct, suf = "") => {
    if (v == null) return ""; if (v && v.lv) v = v.lv;
    const f = (x) => (pct ? Math.round(x * 100) : Math.round(x * 100) / 100);
    if (Array.isArray(v)) { const a = f(v[0]), b = f(v[v.length - 1]); return (a === b ? `${a}` : `${a}–${b}`) + (pct ? "%" : "") + suf; }
    return f(v) + (pct ? "%" : "") + suf;
  };
  const CC_TXT = { slow: "te ralentiza", stun: "te aturde", root: "te inmoviliza", knock: "te levanta", pull: "te atrae", fear: "te asusta", taunt: "te provoca", supp: "te suprime", silence: "te silencia", blind: "te ciega", charm: "te encanta", sleep: "te duerme" };
  const kitCache = {};
  function kitDe(id) {
    if (kitCache[id]) return kitCache[id];
    const h = HAB[id] || {}, f = FI && FI.c[id];
    const k = { id, cc: [], cierre: [], escape: [], defensa: [], debuff: [], cura: [], acum: null, alcHab: null };
    k.base = (f && f.rango) || (EST[id] && EST[id].melee === false ? 500 : 175); k.alcance = k.base;
    for (const sl of ["Q", "W", "E", "R"]) {
      const a = h[sl]; if (!a || typeof a !== "object") continue;
      const es = habES(id, sl), x = { s: sl, n: es ? es.n : sl, cd: es && es.cd ? es.cd : rgo(a.cd), a };
      const rango = typeof a.rango === "number" ? a.rango : 0, mov = a.dash || a.blink || a.salto;
      if (sl !== "R" && a.d && rango > k.alcance) { k.alcance = rango; k.alcHab = x; }
      for (const c of [a.cc, a.cc2]) if (c && CC_TXT[c.t]) k.cc.push({ ...x, t: c.t, dur: c.dur, v: c.v, rango });
      if (mov) { const dist = typeof mov === "number" ? mov : rango; k.cierre.push({ ...x, rango: dist || rango }); k.escape.push({ ...x, rango: dist }); }
      for (const b of [a.buff, a.buff2]) if (b && typeof b === "object") {
        if (b.ms && !mov) k.escape.push({ ...x, ms: b.ms, dur: b.dur });
        const dura = Array.isArray(b.dur) ? b.dur[0] : b.dur || 0;
        if (b.hp || b.inmune || b.noMorir || b.esquivaAA || b.bloqueaProy || ((b.armor || b.mr || b.dr) && dura >= 4)) k.defensa.push({ ...x, b });
        if (b.regenFlat || b.regenMhp) k.cura.push({ ...x, tipo: "regen" });
      }
      if (a.cura) k.cura.push({ ...x, tipo: "cura" });
      if (a.debuff) k.debuff.push({ ...x, d: a.debuff });
      if (!k.acum && /"acum/.test(JSON.stringify(a))) k.acum = x;
    }
    // quien lo persigue: desplazamientos y controles a distancia
    for (const c of k.cc) if (c.rango >= 400 && !k.cierre.some((z) => z.s === c.s)) k.cierre.push(c);
    const P = h.P || {};
    if (P.vampFis) k.cura.push({ s: "P", n: "su pasiva", tipo: "vamp", v: P.vampFis });
    if (P.onhitCura || P.regenMhp || P.regenMiss || P.onhitCuraBajo) k.cura.push({ s: "P", n: "su pasiva", tipo: "regen" });
    if (P.marcasHab) k.marcas = P.marcasHab;
    k.combo = h.combo; k.max = h.max;
    return (kitCache[id] = k);
  }
  const hn = (x) => `<b>${esc(x.n)}</b>`;
  // builds: estilo y por qué sirven contra este rival
  const ONHIT = new Set("kraken-slayer blade-of-the-ruined-king guinsoos-rageblade terminus nashors-tooth wits-end runaans-hurricane statikk-shiv phantom-dancer navori-quickblades rapid-firecannon".split(" "));
  const APS = new Set("rabadons-deathcap ludens-echo infinity-orb hextech-rocketbelt liches-bane void-staff morellonomicon liandrys-torment riftmaker archangels-staff rod-of-ages cryptbloom bloodletters-curse banshees-veil zhonyas-hourglass awakened-soulstealer horizon-focus".split(" "));
  const EFECTO = {
    "kraken-slayer": "cada tercer básico le pega extra", "blade-of-the-ruined-king": "cada básico le quita un % de su vida actual y te cura",
    "terminus": "tus básicos le van bajando armadura y resistencia", "nashors-tooth": "tus básicos suman daño mágico",
    "mortal-reminder": "le corta la curación", "morellonomicon": "le corta la curación", "void-staff": "atraviesa su resistencia mágica",
    "cryptbloom": "atraviesa su resistencia mágica", "liandrys-torment": "le quema un % de su vida máxima", "black-cleaver": "le baja la armadura",
    "lord-dominiks-regard": "atraviesa su armadura", "seryldas-grudge": "atraviesa su armadura", "bloodletters-curse": "le baja la resistencia mágica",
  };
  const ANTICURA = new Set(["mortal-reminder", "morellonomicon", "chempunk-chainsword"]);
  const E_TXT = { basicos: "básicos", mago: "mago", dano: "daño", aguante: "aguante" };
  function estiloBuild(objs) {
    const sl = objs.filter((o) => !/^Botas/.test(o)).map(objSlug);
    const oh = sl.filter((x) => ONHIT.has(x)).length, ap = sl.filter((x) => APS.has(x)).length;
    return oh >= 2 ? "basicos" : ap >= 2 ? "mago" : tipoSet(objs) === "Aguante" ? "aguante" : "dano";
  }
  function defensaTxt(K) { // lo que lo hace aguantar, con números
    const d = K.defensa.find((z) => z.b.armor || z.b.mr || z.b.hp);
    if (!d) return "";
    const b = d.b, partes = [];
    if (b.hp) partes.push(`+${rgo(b.hp)} de vida`);
    if (b.armor && b.mr && JSON.stringify(b.armor) === JSON.stringify(b.mr)) partes.push(`+${rgo(b.armor)} de armadura y resistencia mágica`);
    else { if (b.armor) partes.push(`+${rgo(b.armor)} de armadura`); if (b.mr) partes.push(`+${rgo(b.mr)} de resistencia mágica`); }
    return `con ${hn(d)} gana ${partes.join(" y ")}${b.dur ? ` por ${rgo(b.dur)} s` : ""}`;
  }
  function buildContra(yo, rv, l) {
    const ly = META.c[yo] && (META.c[yo].l[l] || META.c[yo].l[mejorLinea(yo)]); if (!ly) return null;
    const cands = [], add = (o) => { if (o && o.length && !cands.some((c) => c.join() === o.join())) cands.push(o); };
    add(ly.obj); for (const b of ly.builds || []) add(b[0]);
    if (!cands.length) return null;
    const K = kitDe(rv), cura = K.cura.length > 0;
    const duro = fv(rv, "aguante") >= 7 || K.defensa.some((z) => z.b.armor || z.b.mr || z.b.hp) || cura, fragil = fv(rv, "aguante") <= 4 && !duro;
    const pts = (o) => { const e = estiloBuild(o), t = o.map(objSlug).filter((x) => EFECTO[x]).length;
      return duro ? t * 1.5 + (e === "basicos" ? 2 : 0) - (e === "mago" ? 2 : 0) : fragil ? (e === "mago" || e === "dano" ? 2 : 0) - (e === "aguante" ? 1 : 0) : 0; };
    const ord = cands.map((o, i) => ({ o, e: estiloBuild(o), p: pts(o) - i * 0.3, n: i + 1 })).sort((a, b) => b.p - a.p);
    const mejor = ord[0], peor = ord.find((x) => x.e !== mejor.e && x.p < mejor.p - 1) || null;
    const ef = mejor.o.map(objSlug).map((x, i) => EFECTO[x] && (cura || !ANTICURA.has(x)) ? `${esc(mejor.o[i])}: ${EFECTO[x]}` : "").filter(Boolean).slice(0, 2);
    let por = "";
    const dfz = K.defensa.find((z) => z.b.armor || z.b.mr || z.b.hp);
    if (duro) por = [dfz ? `con ${hn(dfz)} se vuelve mucho más resistente` : "", K.cura.some((c) => c.tipo === "vamp") ? "se cura con cada golpe" : cura ? "se cura mucho" : fv(rv, "aguante") >= 7 ? "aguanta mucho" : ""].filter(Boolean).join(" y ");
    else if (fragil) por = "es frágil: tu combo lo baja rápido";
    const anti = cura && !mejor.o.some((o) => ANTICURA.has(objSlug(o)));
    return { mejor, peor, por, ef, anti, duro, fragil };
  }
  function bloqueArmaDuelo(yo, rv, l) {
    const b = buildContra(yo, rv, l); if (!b) return "";
    const m = b.mejor, txt = [];
    if (b.por) txt.push(`${esc(nom(rv))}: ${b.por}.`);
    if (b.ef.length) txt.push(b.ef.join("; ") + ".");
    if (b.peor) txt.push(`<span class="pierde">La de ${E_TXT[b.peor.e]} no te conviene${b.duro ? (b.peor.e === "mago" ? ": tu ráfaga no lo baja" : ": no le quita vida a tiempo") : b.fragil ? ": tarda demasiado en matarlo" : ""}.</span>`);
    if (b.anti) txt.push(`Se cura: lleva Ignición o un objeto que corte la curación.`);
    return `<div class="bfila"><span class="bet">Arma · ${E_TXT[m.e]}</span><div class="tira obj">${m.o.map((n) => objTi(n)).join("")}</div></div><p class="arma-por">${txt.join(" ")}</p>`;
  }
  // claves del duelo, de la más importante a la menos: cada una nombra habilidades y números reales
  function lineaDuelo(yo, rv, l) {
    const M = kitDe(yo), K = kitDe(rv), out = [], nY = esc(nom(yo)), nR = esc(nom(rv));
    // 1) distancia: quién alcanza a quién y con qué
    const suCierre = K.cierre.filter((c) => c.s !== "R").sort((a, b) => (b.rango || 0) - (a.rango || 0))[0];
    const miCierre = M.cierre.filter((c) => c.s !== "R").sort((a, b) => (b.rango || 0) - (a.rango || 0))[0];
    if (l === "a") {
      const dif = M.base - K.base;
      if (dif >= 50) out.push({ k: "f", p: 10, t: `Tus básicos llegan a ${M.base} y los de ${nR} a ${K.base}: pégale cada vez que vaya a rematar un súbdito, desde donde no te alcanza.` });
      else if (dif <= -50) out.push({ k: "o", p: 10, t: `Los básicos de ${nR} llegan a ${K.base} y los tuyos a ${M.base}: no farmees a su alcance; pelea solo cuando tu soporte lo atrape o él se acerque.` });
    } else if (M.alcance - Math.max(K.alcance, 300) >= 150) {
      out.push({ k: "f", p: 10, t: `Le pegas desde ${M.alcance}${M.alcHab ? ` con ${hn(M.alcHab)}` : " con tus básicos"} y ${nR} pega a ${K.alcance}. ${suCierre ? `Solo te alcanza con ${hn(suCierre)}${suCierre.rango ? ` (${suCierre.rango})` : ""}, cada ${suCierre.cd} s: castígalo justo después de que la gaste.` : "No tiene cómo acercarse: castígalo cada vez que vaya a rematar un súbdito."}` });
    } else if (K.alcance - Math.max(M.alcance, 300) >= 150) {
      const suSalida = K.escape.filter((e) => e.s !== "R")[0];
      out.push({ k: "o", p: 9, t: `${nR} te pica desde ${K.alcance}${K.alcHab ? ` con ${hn(K.alcHab)}` : ""}. ${miCierre ? (suSalida ? `Su salida es ${hn(suSalida)} (cada ${suSalida.cd} s): guarda tu ${hn(miCierre)} para cuando la gaste; si la tiras antes, se escapa.` : `Entra con ${hn(miCierre)} justo después de que gaste ${K.alcHab ? hn(K.alcHab) : "su habilidad"}.`) : "No tienes con qué acercarte: farmea detrás de tus súbditos y espera a tu jungla."}` });
    }
    // 2) su control fuerte y tu respuesta
    const pesoCC = (c) => ({ supp: 5, stun: 4, root: 3.5, knock: 3.5, pull: 3, fear: 3, taunt: 3, charm: 3, sleep: 3, silence: 2, blind: 1.5, slow: 1 })[c.t] * (1 + (Array.isArray(c.dur) ? c.dur[0] : c.dur || 1) / 3);
    const cc = K.cc.filter((c) => c.s !== "R").sort((a, b) => pesoCC(b) - pesoCC(a))[0];
    if (K.marcas && K.marcas.cc) out.push({ k: "o", p: 9, t: `Su pasiva ${CC_TXT[K.marcas.cc.t] || "te controla"} ${rgo(K.marcas.cc.dur)} s cuando te junta ${K.marcas.n} marcas de sus habilidades: si ya tienes ${K.marcas.n - 1}, sal de su alcance antes de que te toque otra.` });
    else if (cc) {
      const as = K.debuff.find((d) => d.s === cc.s && d.d.asRed);
      const esc1 = M.escape.filter((e) => e.s !== "R")[0] || M.escape.find((e) => e.s === "R");
      let t = `Su ${hn(cc)} ${CC_TXT[cc.t]}${cc.t === "slow" && cc.v ? ` ${rgo(cc.v, true)}` : ""}${cc.dur ? ` ${rgo(cc.dur)} s` : ""}${as ? ` y te baja ${rgo(as.d.asRed, true)} la velocidad de ataque` : ""} (cada ${cc.cd} s).`;
      if (as && estiloBuild((META.c[yo] && META.c[yo].l[l] && META.c[yo].l[l].obj) || []) === "basicos") t += " Yendo de básicos, no intercambies mientras lo tengas puesto.";
      t += esc1 ? ` Cuando te la tire, sal con ${hn(esc1)}${esc1.ms ? ` (+${rgo(esc1.ms, true)} de velocidad${esc1.dur ? ` ${rgo(esc1.dur)} s` : ""})` : ""} y vuelve cuando se le acabe.` : cc.t === "slow" ? " No tienes escape: no te quedes a su alcance cuando la tenga lista." : " Guarda Destello para cuando te la acierte.";
      out.push({ p: 9, t });
    }
    // 3) su defensa temporal (definitiva o escudos): no pelear mientras dure
    const df = K.defensa.sort((a, b) => (b.s === "R") - (a.s === "R"))[0];
    if (df) {
      const b = df.b, que = defensaTxt(K) || (b.inmune ? `con ${hn(df)} se vuelve inmune${b.dur ? ` ${rgo(b.dur)} s` : ""}` : b.noMorir ? `con ${hn(df)} no puede morir${b.dur ? ` ${rgo(b.dur)} s` : ""}` : b.dr ? `con ${hn(df)} recibe ${rgo(b.dr, true)} menos de daño` : b.esquivaAA ? `con ${hn(df)} esquiva tus básicos` : b.bloqueaProy ? `con ${hn(df)} bloquea tus proyectiles` : "");
      const corta = (Array.isArray(b.dur) ? b.dur[0] : b.dur || 0) < 2;
      if (b.inmune && corta) out.push({ k: "o", p: 7, t: `Con ${hn(df)} se vuelve intocable ${rgo(b.dur)} s (cada ${df.cd} s): no gastes tu control mientras la tenga lista; tíralo justo cuando reaparezca.` });
      else if (que) out.push({ p: df.s === "R" ? 8 : 6, t: `${que.charAt(0).toUpperCase() + que.slice(1)} (cada ${df.cd} s): no pelees mientras la tenga activa; aléjate y vuelve cuando se acabe.` });
    }
    // 4) cómo crece o cómo se mantiene
    if (K.acum) out.push({ k: "p", p: 7, t: `Su ${hn(K.acum)} crece con cada súbdito que remata con ella: pégale cuando vaya a rematar y hazle perder súbditos; cada uno que pierde le quita daño para el resto de la partida.` });
    const vamp = K.cura.find((c) => c.tipo === "vamp");
    if (vamp) out.push({ k: "o", p: 6, t: `Se cura con cada golpe (robo de vida de ${rgo(vamp.v, true)} según nivel): intercambios cortos, nunca peleas largas.` });
    else if (K.cura.length) { const c = K.cura.find((z) => z.s !== "P") || K.cura[0]; out.push({ k: "o", p: 5, t: `Se cura con ${c.s === "P" ? "su pasiva" : hn(c)}: no lo dejes a media vida pensando que vuelve a base; remata o corta su curación.` }); }
    // 5) cuándo es más fuerte cada uno
    const t0 = fv(yo, "temprana") - fv(rv, "temprana"), t2 = fv(rv, "tardia") - fv(yo, "tardia");
    if (t0 >= 2 && t2 >= 2) out.push({ k: "f", p: 7, t: `Eres más fuerte al inicio y ${nR} al final: saca tu ventaja en los primeros niveles (placas, kills, súbditos) y no lo dejes llegar tranquilo a sus objetos.` });
    else if (t0 <= -2) out.push({ k: "o", p: 6, t: `${nR} es más fuerte en los primeros niveles: no pelees el nivel 2 ni 3; farmea y espera a tu nivel 5.` });
    // 6) su habilidad de más daño y si se puede esquivar
    const dmgDe = (a) => (a.d || []).reduce((t, c) => t + (Array.isArray(c.b) ? c.b[c.b.length - 1] : c.b || 0), 0) * ((a.ticks && a.ticks.n) || 1);
    const fuerte = ["Q", "W", "E"].map((x) => K.cc.concat([]) && HAB[rv] && HAB[rv][x] ? { s: x, a: HAB[rv][x] } : null).filter((x) => x && x.a.d).sort((a, b) => dmgDe(b.a) - dmgDe(a.a))[0];
    if (fuerte) { const h = habES(rv, fuerte.s), x = { n: h ? h.n : fuerte.s, cd: h && h.cd ? h.cd : rgo(fuerte.a.cd) };
      out.push({ k: "o", p: 6, t: `Su golpe más fuerte es ${hn(x)} (cada ${x.cd} s)${fuerte.a.ss ? ", un tiro que se puede esquivar: muévete de lado y no te pares detrás de tus súbditos" : fuerte.a.rango && fuerte.a.rango <= 400 ? ", de corto alcance: no lo dejes llegar con ella lista" : ""}. Cuando la gaste tienes ${String(x.cd).split("/")[0]} s para intercambiar.` }); }
    // 7) su definitiva
    const RR = HAB[rv] && HAB[rv].R, rh = habES(rv, "R");
    if (RR && rh) {
      const rcc = [RR.cc, RR.cc2].find((c) => c && CC_TXT[c.t]), x = { n: rh.n }, cd = rh.cd || rgo(RR.cd);
      if (RR.usar === "ejecutar") out.push({ k: "o", p: 7, t: `Su definitiva ${hn(x)} remata a los que tienen poca vida${RR.ejecutaUmbral ? ` (menos del ${rgo(RR.ejecutaUmbral, true)})` : ""}: desde nivel 5 no te quedes a su alcance con poca vida.` });
      else if (rcc) out.push({ k: "o", p: 6, t: `Su definitiva ${hn(x)} ${CC_TXT[rcc.t]}${rcc.dur ? ` ${rgo(rcc.dur)} s` : ""} (cada ${cd} s): desde nivel 5 es su momento de buscarte; si la gasta en otra cosa, tienes ${String(cd).split("/")[0]} s libres.` });
      else if (RR.dash || RR.blink) out.push({ k: "o", p: 5, t: `Desde nivel 5 su definitiva ${hn(x)} lo acerca${typeof RR.dash === "number" ? ` ${RR.dash}` : ""}: la distancia segura ya no es la misma; guarda tu escape para después de que la use.` });
    }
    // 8) tu definitiva: para qué guardarla contra él
    const MR = HAB[yo] && HAB[yo].R, mh = habES(yo, "R");
    if (MR && mh) {
      const mcc = [MR.cc, MR.cc2].find((c) => c && CC_TXT[c.t]), bf = MR.buff || {}, x = { n: mh.n };
      const uso = mcc ? `para asegurar la kill: ${CC_TXT[mcc.t].replace("te ", "lo ")}${mcc.dur ? ` ${rgo(mcc.dur)} s` : ""}` : bf.armor || bf.mr || bf.hp || bf.dr || bf.inmune ? "para aguantar su entrada: actívala cuando él vaya con todo, no antes" : MR.dash || MR.blink ? "para entrar cuando gaste su escape, o para salir si te atrapa" : "para rematar cuando esté por debajo de la mitad";
      out.push({ k: "f", p: 4, t: `Tu definitiva ${hn(x)} (cada ${mh.cd || rgo(MR.cd)} s): úsala ${uso}.` });
    }
    // 9) su tipo de daño: qué defensa rinde
    const pr = perfil(rv);
    if (pr.t === "f" || pr.t === "m") out.push({ k: "p", p: 3, t: `Su daño es ${pr.t === "f" ? "físico: armadura temprana (Botas de placas) hace que pierda los intercambios" : "mágico: resistencia mágica temprana (Botas de Mercurio) hace que pierda los intercambios"}.` });
    // 10) oleada
    if (fv(yo, "area") - fv(rv, "area") >= 3) out.push({ k: "f", p: 4, t: `Limpias la oleada más rápido (área ${fv(yo, "area")} contra ${fv(rv, "area")}): empuja, gana la prioridad y llega primero al río o al heraldo.` });
    else if (fv(rv, "area") - fv(yo, "area") >= 3) out.push({ k: "o", p: 4, t: `Limpia la oleada más rápido que tú: no lo persigas cuando empuje; avisa a tu equipo cuando rote.` });
    // 11) tu forma de matarlo
    const miCC = M.cc.filter((c) => ["stun", "root", "knock", "pull", "supp", "taunt", "fear", "charm"].includes(c.t) && !c.a.requiereAire).sort((a, b) => (a.s === "R") - (b.s === "R"))[0];
    if (M.marcas && M.marcas.cc) out.push({ k: "f", p: 5, t: `Tu pasiva lo ${(CC_TXT[M.marcas.cc.t] || "te controla").replace("te ", "")} ${rgo(M.marcas.cc.dur)} s al juntar ${M.marcas.n} marcas de tus habilidades${M.combo ? `: combo ${M.combo.map((x) => { const h = habES(yo, x); return h ? esc(h.n) : x; }).join(" → ")}` : ""}.` });
    else if (miCC) out.push({ k: "f", p: 5, t: `Tu llave es ${hn(miCC)}: ${suCierre && suCierre.s !== miCC.s ? `tírala después de que gaste ${hn(suCierre)}` : "tírala cuando camine a un súbdito"} y sigue con todo.` });
    return out.sort((a, b) => b.p - a.p);
  }
  function cajaDuelo(yo, rv, l, d) {
    let li = []; try { li = lineaDuelo(yo, rv, l).slice(0, 7); } catch (err) { li = []; }
    const ord = (x) => (x.k === "f" || x.k === "p" ? 0 : 1); li.sort((a, b) => ord(a) - ord(b));
    const max = HAB[yo] && HAB[yo].max ? HAB[yo].max.split("").map((x) => { const h = habES(yo, x); return h ? esc(h.n) : x; }) : null;
    return `<div class="caja duelo-caja"><h4>${d.gana ? "Cómo le ganas" : d.pierde ? "Cómo sobrevivir" : "Cómo ganar el duelo"} a ${esc(nom(rv))}</h4>${bloqueArmaDuelo(yo, rv, l)}`
      + (li.length ? `<ul class="claves">${li.map((x) => `<li class="${x.k === "f" || x.k === "p" ? "fav" : "ojo"}">${x.t}</li>`).join("")}</ul>` : "")
      + (max ? `<p class="fuente">Sube primero ${max[0]}, luego ${max[1]}.</p>` : "") + `</div>`;
  }

  // ---------- plan según el rol ----------
  const lista = (t, a) => a.length ? `<div class="caja"><h4>${t}</h4><ul>${a.map((x) => `<li>${x}</li>`).join("")}</ul></div>` : "";
  const sec = (t, a) => a.length ? `<div class="fase"><span class="fase-t">${t}</span><ul>${a.map((x) => `<li>${x}</li>`).join("")}</ul></div>` : "";
  const QUIEN = { b: "en Top", j: "en la jungla", m: "en Mid", a: "como tiradores", s: "como soportes" };
  function plan(yo, rv, l) {
    if (!rv) return `<div class="caja"><p>Elige a tu rival ${l === "s" ? "(su soporte)" : l === "a" ? "(su tirador)" : l === "j" ? "(su jungla)" : "de línea"} en el draft o tocando arriba para ver el plan.</p></div>`;
    const out = [], cr = META.c[rv], lrv = cr ? cr.l[l] || cr.l[mejorLinea(rv)] : null;
    if (yo) {
      const d = duelo(yo, rv, l);
      out.push(`<div class="caja"><div class="veredicto ${ventajaCls(d)}">${ventajaTxt(d)}</div><div class="fuente">${d.por ? `${d.v >= 0 ? `${esc(nom(yo))} le hace counter a ${esc(nom(rv))}` : `${esc(nom(rv))} le hace counter a ${esc(nom(yo))}`}: ${esc(d.por.join("; "))}.` : "Ninguno le hace counter al otro según las fichas."}${l === "s" || l === "a" ? " En la línea del dragón pelean dos contra dos: tu pareja y la suya pesan tanto como esto." : ""}</div></div>`);
      if (l === "s" || l === "a") out.push(planDuo(yo, rv, l, d));
      else if (l === "j") out.push(planJungla(yo, rv, d));
      else out.push(planSolo(yo, rv, l, d));
    }
    if (lrv) {
      const lc = ((FI && FI.c[rv] && FI.c[rv].contra && FI.c[rv].contra[l]) || []).slice(0, 5);
      out.push(`<div class="caja"><h4>${esc(nom(rv))}</h4>${lrv.obj ? `<div class="bfila"><span class="bet">Arma</span><div class="tira obj">${lrv.obj.map((n) => objTi(n)).join("")}</div></div><div class="bfila"><span class="bet">Runas</span>${runasHtml(lrv.runas)}</div>` : ""}`
        + (lc.length ? `<div class="bfila"><span class="bet">Le hacen counter</span><div class="fotos">${lc.map(([id]) => fotoC(id, porQue(id, rv, l, "Le hace counter"), "gana")).join("")}</div></div>` : "")
        + `</div>`);
    }
    const hab = (cr && cr.hab) || [];
    if (hab.length) out.push(`<div class="caja"><h4>Kit de ${esc(nom(rv))}</h4>${hab.map((h) => `<div class="hab"><span class="k">${h.k === "1" ? "1" : h.k}</span><div><b>${esc(h.n)}</b> ${h.cd ? `<span class="cd">${esc(h.cd)} s</span>` : ""}<div class="fuente">${esc(h.d)}</div></div></div>`).join("")}</div>`);
    out.push(`<p class="fuente">${fuente()} Consejos armados con esos datos, el kit de cada campeón (wiki de Wild Rift) y guías por rol del parche 7.3 (wildriftmeta.com, wildriftcore.com).</p>`);
    return out.join("");
  }
  const perfiles = (yo, rv) => `<div class="vs-perfil"><div><b>${esc(nom(yo))}</b>${barra(perfil(yo).d, "Daño")}${barra(perfil(yo).f, "Aguante")}${barra(perfil(yo).e, "Control")}</div><div><b>${esc(nom(rv))}</b>${barra(perfil(rv).d, "Daño")}${barra(perfil(rv).f, "Aguante")}${barra(perfil(rv).e, "Control")}</div></div>`;
  const kitRival = (rv, li, pl) => {
    for (const k of claves(rv).slice(0, 2)) li.push(`Su <b>${esc(k.n)}</b>${k.cd ? ` (${esc(k.cd)} s)` : ""}${k.cc ? ` aplica ${k.cc}` : ""}${k.cc && k.mov ? " y" : ""}${k.mov ? " lo desplaza" : ""}: cuando la gaste o la falle, ${pl ? "tienen" : "tienes"} ventana para pelear.`);
    const r = habES(rv, "R");
    if (r) li.push(`Desde nivel 5 respeta su definitiva <b>${esc(r.n)}</b>${r.cd ? ` (${esc(r.cd)} s)` : ""}: si la gasta, aprovecha ese tiempo.`);
  };

  // --- línea del dragón: soporte o tirador, dos contra dos ---
  function planDuo(yo, rv, l, d) {
    const sop = l === "s", miSop = sop ? yo : D.ali.s || null, miAdc = sop ? D.ali.a || null : yo;
    const suSop = sop ? rv : rivalEn("s"), suAdc = sop ? rivalEn("a") : rv;
    const eM = estiloSop(miSop), eS = estiloSop(suSop), out = [];
    // las dos parejas
    const fila = (t, adc, s) => `<div class="duo"><span class="etq">${t}</span>${adc ? img(adc, "c") : `<span class="img c letra-img">?</span>`}<span>${adc ? esc(nom(adc)) : "tirador ?"}</span><span class="fuente">+</span>${s ? img(s, "c") : `<span class="img c letra-img">?</span>`}<span>${s ? esc(nom(s)) + ` <span class="fuente">(${SOP[estiloSop(s)].t.toLowerCase()})</span>` : "soporte ?"}</span></div>`;
    const v = vent(eM, eS);
    out.push(`<div class="caja"><h4>Las dos parejas</h4>${fila("Ustedes", miAdc, miSop)}${fila("Ellos", suAdc, suSop)}`
      + (eM && eS ? `<p class="${v[0] > 0 ? "gana" : v[0] < 0 ? "pierde" : ""}" style="margin:8px 0 0">${v[0] > 0 ? "Por estilo, la línea los favorece" : v[0] < 0 ? "Por estilo, la línea los favorece a ellos" : "Por estilo, línea pareja"}${v[1] ? ` (${esc(nom(miSop))} contra ${esc(nom(suSop))}: ${v[1]})` : ""}.</p>` : "")
      + (!miAdc && sop ? `<p class="fuente" style="margin:6px 0 0">Pon a tu tirador en el draft para saber cómo combinan.</p>` : "")
      + (!miSop && !sop ? `<p class="fuente" style="margin:6px 0 0">Pon a tu soporte en el draft para saber cómo combinan.</p>` : "")
      + `</div>`);
    const li = [];
    if (sop) {
      li.push(`Juegas ${SOP[eM].n}. ${SOP[eM].trabajo}`);
      const s = sinergia(miAdc, miSop); if (s) li.push(textoSinergia(s, miAdc, miSop));
      if (miAdc) {
        const ea = estiloAdc(miAdc);
        li.push(ea === "escala" ? `${esc(nom(miAdc))} necesita farmear tranquilo: tu prioridad es que llegue entero a sus objetos, no forzar kills.`
          : ea === "agresivo" ? `${esc(nom(miAdc))} quiere pelear temprano: cuando tengan ventaja de vida o de nivel, presionen juntos.`
            : `${esc(nom(miAdc))} pega desde lejos: desgasten juntos y entren cuando el rival quede bajo de vida.`);
      }
    } else {
      if (miSop) {
        li.push(`Tu soporte ${esc(nom(miSop))} es ${SOP[eM].n}. ` + ({
          iniciador: "Cuando entre, síguelo al instante con todo tu daño; si no puedes seguirlo, avísale antes de que entre.",
          atrapador: "Cuando atrape a alguien, ve con todo; mientras busca ángulos, empuja la oleada y mantente cerca.",
          protector: "Pelea cerca de él: te cubre de las entradas. Pega mientras él aguanta.",
          encantador: "Juega con espacio y farmea; con sus escudos ganas las peleas largas. No te adelantes si no tiene sus escudos listos.",
          mago: "Desgasten juntos desde lejos y fuércenlos a volver a base; nadie entra primero sin ventaja.",
        })[eM]);
        const s = sinergia(miAdc, miSop); if (s) li.push(textoSinergia(s, miAdc, miSop));
      } else li.push("Sin tu soporte marcado: juega según el que te toque (entrar, proteger o desgastar).");
    }
    if (suSop) li.push(`<b>Contra ${esc(nom(suSop))}</b>: ${SOP[eS].contra.charAt(0).toLowerCase() + SOP[eS].contra.slice(1)}`);
    if (suAdc) {
      const ea = estiloAdc(suAdc);
      li.push(`Su tirador ${esc(nom(suAdc))} ${ADC_N[ea]}: ` + (ea === "escala" ? "es débil al principio. Castíguenlo temprano y que no farmee tranquilo." : ea === "agresivo" ? "es fuerte temprano. No le den peleas gratis los primeros niveles; crece menos tarde." : "acérquense por los arbustos y peleen cuando gaste su escape."));
    }
    if (!sop && yo && suAdc) out.push(cajaDuelo(yo, suAdc, "a", d));
    out.push(lista("Cómo jugar la línea (2 contra 2)", li));
    // fases
    const f1 = [], f5 = [], fm = [], fp = [];
    f1.push("Castiguen al rival cuando vaya a dar el último golpe a un súbdito, no cuando tenga sus habilidades listas. No intercambien con su oleada grande encima: los súbditos también pegan.");
    f1.push("El primer dúo en llegar a nivel 2 tiene ventaja para pelear: empujen la primera oleada juntos.");
    if (sop) f1.push("Muévete con tu tirador: avanza cuando él avance a farmear y retrocede cuando él retroceda. Pegado detrás de él no presionas; muy adelante te atrapan.");
    else f1.push("Farmea con tu soporte cerca. Si él no está (base o rotando), juega más atrás y cerca de tu torre.");
    if (suSop) kitRival(suSop, f5, true);
    const rM = miSop && habES(miSop, "R"); if (sop && rM) f5.push(`Tu definitiva <b>${esc(rM.n)}</b> llega a nivel 5: ${eM === "encantador" ? "guárdala para salvar a tu tirador en la pelea grande." : eM === "mago" ? "úsala cuando estén juntos o para rematar." : "con ella amenazas la entrada a los dos: cuidado con gastarla si tu tirador no puede seguirte."}`);
    if (eS === "iniciador" || eS === "atrapador") f5.push("Desde que su soporte llegue a nivel 5, mantengan distancia: es cuando más peligra su entrada.");
    fm.push(sop ? "Compra primero tu objeto de soporte (la misión) y luego las botas con su encantamiento antes de pelear por el segundo objetivo." : "Después de la línea no te quedes en bot por costumbre: rota con tu soporte a dragón o heraldo y no cruces el río oscuro sin visión.");
    fm.push("Visión para los objetivos: unos 60 s antes empujen la oleada y vuelvan a base si hace falta, a los 30 s pongan guardianes y agrúpense, y a los 10 s estén en posición.");
    if (sop) fm.push("Rota a mid o a la jungla solo después de empujar la oleada, nunca dejando a tu tirador solo bajo torre.");
    fp.push(SOP[eM] && sop ? SOP[eM].pelea : (eM === "encantador" || eM === "protector") ? "Pelea detrás de tu frente y pega al más cercano; tu soporte te cuida." : "Quédate atrás y pega al que esté a tu alcance; ten siempre un camino para salir.");
    if (suSop) fp.push(`En la pelea, su soporte (${SOP[eS].t.toLowerCase()}) ` + ({ iniciador: "va a abrir la pelea: espera su entrada, sepárense y respondan.", atrapador: "busca atrapar a uno antes de la pelea: no caminen solos sin visión.", protector: "protegerá a su tirador: busca ángulos por los lados.", encantador: "salvará a su tirador: mata primero a quien no esté cubierto o espera a que gaste sus curas.", mago: "pega fuerte en área: no se amontonen y vayan sobre él si pueden." })[eS]);
    out.push(`<div class="caja"><h4>Plan por fases</h4>${perfiles(yo, rv)}${sec("Niveles 1-4", f1)}${sec("Nivel 5 (definitivas)", f5)}${sec("Después de la línea", fm)}${sec("Peleas en equipo", fp)}</div>`);
    return out.join("");
  }

  // --- jungla: no es un duelo de línea ---
  function planJungla(yo, rv, d) {
    const eY = estiloJg(yo), eR = estiloJg(rv), li = [], ob = [], gk = [];
    li.push(`Tú: ${esc(nom(yo))}, ${JG_N[eY]}. Él: ${esc(nom(rv))}, ${JG_N[eR]}.`);
    li.push(d.gana ? `Ganas el cruce: puedes invadir su jungla si tus líneas tienen prioridad (empujadas), sabes dónde está y tienes Castigo listo.`
      : d.pierde ? `Pierdes el cruce: no lo enfrentes en su jungla al principio. Pon visión en tus entradas y, si invade, cede el campamento y gana del otro lado del mapa.`
        : "Cruce parejo: gana el que lea mejor el mapa. Invade solo con prioridad de tus líneas y Castigo listo.");
    li.push("Rastréalo: fíjate con qué campamento empezó y cuándo aparece en una línea. Si se ve arriba, abajo tienes libre para emboscar o hacer dragón.");
    if (eR === "asesino") li.push(`${esc(nom(rv))} buscará a tus tiradores y magos frágiles: avisa cuando no se vea en el mapa y no dejes a tu tirador solo.`);
    else if (eR === "tanque") li.push(`${esc(nom(rv))} embosca con mucho control: avisa a tus líneas empujadas cuando desaparezca.`);
    else if (eR === "duelista") li.push(`${esc(nom(rv))} escala y gana duelos tarde: presiónalo temprano y róbale campamentos cuando esté del otro lado.`);
    // ganks: líneas con control aliado y rival sin escape o frágil
    const pos = ["b", "m", "a"].map((l) => {
      const a = D.ali[l === "a" ? "a" : l], r = rivalEn(l); if (!r) return null;
      let s = 0; const por = [];
      if (a && perfil(a).cc > 0) { s += 1.2; por.push(`${esc(nom(a))} tiene control para seguirte`); }
      if (!claves(r).some((k) => k.mov)) { s += 1; por.push(`${esc(nom(r))} no tiene escape`); }
      if (perfil(r).f < 1) { s += 0.6; por.push("es frágil"); }
      if (l === "a" && D.ali.s && perfil(D.ali.s).cc > 0) { s += 0.6; por.push(`tu soporte ${esc(nom(D.ali.s))} también controla`); }
      return { l, s, por };
    }).filter(Boolean).sort((x, y) => y.s - x.s);
    if (pos.length && pos[0].s > 0) gk.push(`Mejor línea para emboscar ahora: <b>${LN[pos[0].l] === "ADC" ? "Dragón (bot)" : LN[pos[0].l]}</b> — ${pos[0].por.join(", ")}.`);
    gk.push("Emboscada a la línea con el rival empujado lejos de su torre; las que están bajo su torre, déjalas.");
    gk.push("El nivel 5 (definitiva) es tu momento fuerte para emboscar.");
    gk.push("Limpia dos campamentos y mira las líneas: según cuál esté empujada, decide si emboscar, seguir limpiando o invadir. Empieza por el Rojo si tu línea del dragón tiene prioridad, y por Azul y Gromp si la tiene la del barón.");
    ob.push("Antes de dragón o heraldo revisa: oleadas de bot o mid empujadas, dónde está su jungla y Castigo listo. Sin eso, cede el objetivo y gana del otro lado.");
    ob.push("Heraldo si tu Top tiene empuje o mid tiene prioridad; dragón si tu línea del dragón tiene prioridad y su jungla está arriba.");
    ob.push("Barón solo después de una kill, una pelea ganada o con las dos líneas laterales empujadas. Tras el barón, ve a tirar torres; no a farmear.");
    const n = ["Desde el parche 7.3 Castigo ya no cura: te curas al matar monstruos grandes. Los monstruos suben de nivel con el promedio de los dos equipos.",
      "No farmees súbditos de tus líneas: si más del 40% de tu oro sale de ellas (hasta el minuto 12), pierdes la mitad del oro y la experiencia de las líneas."];
    return `${lista("Cómo jugar la jungla", li)}<div class="caja"><h4>Plan por fases</h4>${perfiles(yo, rv)}${sec("Rutas y emboscadas", gk)}${sec("Objetivos", ob)}${sec("Cambios del parche", n)}</div>`;
  }

  // --- Top y Mid: duelo de línea, uno contra uno ---
  function planSolo(yo, rv, l, d) {
    const li = [];
    if (0) li.push(d.gana ? "Juega agresivo los primeros niveles: intercambia cuando vaya a un súbdito y no le dejes farmear tranquilo."
      : d.pierde ? "Juega a no perder: farmea con calma, deja que la oleada vaya a tu torre y pide ayuda a tu jungla. Salir parejo ya es ganar."
        : "Duelo parejo: gana quien acierte más y maneje mejor la oleada. Intercambia solo cuando él gaste su habilidad clave.");
    const mY = EST[yo] && EST[yo].melee, mR = EST[rv] && EST[rv].melee;
    if (0 && mY && mR === false) li.push(`${esc(nom(rv))} es a distancia: te pegará mientras farmeas. Acércate por los arbustos y entra cuando gaste su escape o su control.`);
    if (0 && mY === false && mR) li.push("Tienes más alcance: castígalo cada vez que vaya a un súbdito y aléjate antes de que te alcance.");
    const cl = CLASE.find(([re]) => re.test((EST[rv] && EST[rv].rol) || ""));
    const lrv = META.c[rv] && (META.c[rv].l[l] || META.c[rv].l[mejorLinea(rv)]);
    if (lrv && lrv.sums) li.push(`Suele llevar ${esc(lrv.sums.join(" y "))}. Si gasta Destello, tienes unos minutos de ventana para buscar la kill.`);
    if (l === "m") {
      li.push("Primero la oleada, después rotar: empuja la oleada bajo su torre y recién ahí ve al río o a otra línea. Si te vas con su oleada yendo a tu torre, pierdes súbditos y placas.");
      li.push("Juega con tu jungla: tras cada oleada empujada, mira dónde está y acércate al río; unos pasos tuyos hacen que su jungla se retire.");
    } else {
      li.push("En Top estás lejos del dragón: tu forma de ayudar es empujar y obligar a que vengan a frenarte, o ir al heraldo con tu jungla cuando tengas la oleada empujada.");
      li.push("Teletransporte ahora tarda 180 s en recargarse (parche 7.3h): úsalo para volver a la línea o unirte a un objetivo, no para cosas pequeñas.");
    }
    return cajaDuelo(yo, rv, l, d) + lista("La línea y el mapa", li) + fases(yo, rv, d, l);
  }

  // ---------- plan por fases (duelo de Top y Mid) ----------
  function fases(yo, rv, d, l) {
    const py = perfil(yo), pr = perfil(rv), mias = claves(yo), suyas = claves(rv), rY = habES(yo, "R"), rR = habES(rv, "R");
    const escapeR = suyas.find((k) => k.mov), ccY = mias.find((k) => k.cc), gana = d.gana, pierde = d.pierde;
    const f1 = [], f5 = [], fm = [], kill = [];
    if (gana) f1.push("Empuja la primera oleada y pelea el nivel 2 antes que él: el primero en subir gana el intercambio.");
    else if (pierde) f1.push("No pelees el nivel 2: farmea con el último golpe y deja que la oleada vaya hacia tu torre.");
    else f1.push("Igualdad: farmea, y cuando él vaya por un súbdito, castígalo con un intercambio corto.");
    if (py.melee && pr.melee === false) f1.push("Al ser a distancia te va a picar: cúbrete con los súbditos y guarda vida para cuando tú puedas entrar.");
    if (pr.d >= 3 && pr.f < 1) f1.push(`${esc(nom(rv))} es frágil: si te acercas con ventaja de vida, lo puedes matar temprano.`);
    if (rY) f5.push(`Tu definitiva <b>${esc(rY.n)}</b>${rY.cd ? ` (${esc(rY.cd)} s)` : ""} llega a nivel 5 y cambia el duelo: ${py.d >= 2.5 ? "úsala para rematar, no para empezar" : "úsala para pelear junto a tu jungla o para escapar"}.`);
    if (0 && rR) f5.push(`Respeta la suya: <b>${esc(rR.n)}</b>${rR.cd ? ` (${esc(rR.cd)} s)` : ""}. Si la gasta, es tu momento de pelear.`);
    if (pierde) f5.push("Pide a tu jungla una emboscada desde nivel 5: con las definitivas, dos contra uno casi siempre es kill.");
    const clase = String((EST[yo] && EST[yo].rol) || "");
    if (/Skirmisher|Juggernaut|Fighter/.test(clase)) fm.push("Con tu primer objeto ganas los uno contra uno: empuja una línea lateral y obliga a que vengan dos por ti.");
    else if (/Assassin|Burst/.test(clase)) fm.push("Tras tu primer objeto ve a cazar: rota a otra línea o a la jungla rival buscando campeones solos.");
    else if (/Marksman/.test(clase)) fm.push("Tu daño crece con cada objeto: farmea mucho y pelea detrás de tu frente, nunca primero.");
    else if (/Vanguard|Warden|Tank|Catcher/.test(clase)) fm.push("Agrúpate con tu equipo para dragón y barón: tu trabajo es iniciar la pelea o proteger a tu tirador.");
    else fm.push("Acompaña a tu equipo en los objetivos (dragón, heraldo) y pelea donde tus habilidades lleguen a varios.");
    fm.push("Prepara la oleada 20-30 s antes de cada dragón, heraldo o barón para llegar primero al río.");
    if (pr.f >= 2) fm.push(`${esc(nom(rv))} aguanta mucho más adelante: no gastes todo en él en las peleas grandes; pega a su línea de atrás.`);
    if (ccY) kill.push(`Tu <b>${esc(ccY.n)}</b> (${esc(ccY.cc)}) es tu llave: lánzala cuando ${escapeR ? `ya haya gastado su <b>${esc(escapeR.n)}</b>` : "camine hacia un súbdito"} y sigue con todo tu daño.`);
    else if (escapeR) kill.push(`Espera a que gaste su <b>${esc(escapeR.n)}</b>${escapeR.cd ? ` (${esc(escapeR.cd)} s)` : ""} antes de ir con todo: sin ella no se escapa.`);
    kill.push(py.d >= 2.5 ? "Busca la kill cuando esté por debajo de la mitad de vida y sin Destello; Ignición te asegura el remate." : "Tu fuerte no es matar solo: guarda el control para que tu jungla haga la kill.");
    return `<div class="caja"><h4>Plan por fases</h4>${perfiles(yo, rv)}
      ${sec("Niveles 1-4", f1)}${sec("Nivel 5 (definitivas)", f5)}${sec("Primer objeto en adelante", fm)}${sec("Cómo conseguir la kill", kill)}</div>`;
  }

  // ---------- tarjeta de recomendación ----------
  const REC_ABIERTA = new Set();
  document.addEventListener("toggle", (ev) => { const d = ev.target, id = d && d.dataset && d.dataset.rec; if (id) { if (d.open) REC_ABIERTA.add(id); else REC_ABIERTA.delete(id); } }, true);
  const barra = (v, et) => `<div class="barra"><span>${et}</span><i><b style="width:${Math.round(Math.min(3, v) / 3 * 100)}%"></b></i></div>`;
  function tarjetaRec(r, i, rival) {
    const x = r.x, p = r.p, l = D.linea, imp = fv(r.id, "impacto");
    const sufre = ((FI && FI.c[r.id] && FI.c[r.id].contra && FI.c[r.id].contra[l]) || []).filter((m) => m[0] !== rival).slice(0, 3).map((m) => [m[0], null]);
    const tipo = p.t === "m" ? "mágico" : p.t === "f" ? "físico" : "mixto";
    const fila = (et, cont) => `<span class="etq">${et}</span><div>${cont}</div>`;
    // todas cerradas: solo se abre la que tú toques (y sigue abierta aunque el draft se vuelva a dibujar)
    return `<details class="rec ${i === 0 ? "top" : ""}" data-rec="${esc(r.id)}" ${REC_ABIERTA.has(r.id) ? "open" : ""}>
      <summary>${img(r.id, "g")}<div class="rec-nom"><div class="n"><span>${i === 0 ? "★ " : ""}${esc(nom(r.id))}</span></div>
          <div class="tags">${r.tags.length ? r.tags.slice(0, 3).map(([t, c]) => `<span class="tag ${c}">${t}</span>`).join("") : `<span class="cls">${esc(p.clase)}</span>`}</div></div>
        ${r.d ? `<div class="rec-pct ${ventajaCls(r.d)}"><b class="txt">${ventajaTxt(r.d)}</b><span>vs ${esc(nom(rival))}</span></div>` : `<div class="rec-pct ${imp >= 7 ? "gana" : ""}"><b>${imp != null ? imp : "–"}</b><span>impacto</span></div>`}<span class="flecha">▼</span></summary>
      <div class="rec-cuerpo">
        <div class="fuente">${esc(p.clase)} · ${tipo} · ${p.melee ? "cuerpo a cuerpo" : "a distancia"}</div>
        <div class="barras">${barra(p.d, "Daño")}${barra(p.f, "Aguante")}${barra(p.e, "Control")}</div>
        <ul class="porque">${r.r.map((y) => `<li>${y}</li>`).join("")}</ul>
        ${(() => { const ar = armado(r.id, l); return ar ? bloqueBuild(ar, r.id, null) : ""; })()}
        <div class="datos">
          ${sufre.length ? fila("Sufre vs", `<div class="fotos">${sufre.map((m) => fotoC(m[0], porQue(m[0], r.id, l, "Le hace counter"), "pierde")).join("")}</div>`) : ""}
        </div>
        <div class="rec-acc"><button class="principal" data-elegir="${r.id}">✔ Elegir</button><button data-plan-con="${r.id}">📋 Plan</button><button data-ficha="${r.id}">ℹ Ficha</button>${estrella(r.id)}</div>
      </div>
    </details>`;
  }

  // ---------- cómo ganar: frases, peleas, enfrentamientos, build y hechizos (todo sale del draft) ----------
  // tus campeones (pool): se marcan en la ficha o en la tarjeta; las recomendaciones los priorizan
  const pool = () => new Set(leer("wr2-pool", []));
  function alternarPool(id) { const p = pool(); p.has(id) ? p.delete(id) : p.add(id); escribir("wr2-pool", [...p]); }

  // cuándo es fuerte cada campeón: -1 temprano, 0 medio, 1 tarde (clase + ajustes conocidos)
  const TEMPRANO = new Set(["draven", "lucian", "renekton", "pantheon", "leesin", "xinzhao", "darius", "olaf", "jarvaniv", "kalista", "caitlyn", "samira", "leblanc", "talon",
    "elise", "nidalee", "rengar", "khazix", "blitzcrank", "leona", "nautilus", "pyke", "sett", "camille", "irelia", "riven", "yasuo", "zed", "qiyana", "vi", "graves", "jayce", "tristana", "missfortune", "brand"]);
  const TARDE = new Set(["kayle", "kassadin", "vayne", "jinx", "kogmaw", "masteryi", "jax", "nasus", "veigar", "smolder", "senna", "aurelionsol", "zeri", "twitch", "kaisa", "yunara",
    "aphelios", "ryze", "azir", "viktor", "cassiopeia", "orianna", "fiora", "gwen", "belveth", "sona", "seraphine", "chogath", "ornn", "kindred", "shyvana", "udyr"]);
  function tiempo(id) {
    if (TEMPRANO.has(id)) return -1; if (TARDE.has(id)) return 1;
    const r = String((EST[id] && EST[id].rol) || "");
    if (/Assassin|Diver|Catcher/.test(r)) return -0.5;
    if (/Marksman|Skirmisher|Enchanter/.test(r)) return 0.5;
    return 0;
  }
  const CURAN = new Set(["soraka", "yuumi", "sona", "nami", "seraphine", "milio", "aatrox", "warwick", "vladimir", "drmundo", "swain", "sylas", "fiora", "olaf", "illaoi", "briar",
    "renekton", "trundle", "maokai", "zac", "kayn", "nasus", "fiddlesticks", "volibear", "belveth", "samira", "yone", "irelia"]);
  // qué tipo de campeón eres para la build: tanque, luchador, tirador, asesino (AD), mago (AP) o encantador
  function tipoBuild(id) {
    const r = String((EST[id] && EST[id].rol) || ""), ad = (EST[id] && EST[id].adapt) === "f";
    if (/^(Vanguard|Warden|Tank)/.test(r)) return "tanque";
    if (/^Enchanter/.test(r)) return "encantador";
    if (/^Marksman/.test(r)) return ad ? "tirador" : "mago";
    if (/^(Juggernaut|Diver|Fighter|Skirmisher)/.test(r)) return ad ? "luchador" : "mago";
    if (/^Assassin/.test(r)) return ad ? "asesino" : "mago";
    return ad ? "luchador" : "mago";
  }
  const ccDe = (id) => perfil(id).cc;

  // frase para ti: cómo ganarle a quien enfrentas
  function fraseTuya(yo, rv, l) {
    if (!yo || !rv) return "";
    const d = duelo(yo, rv, l), k = claves(rv).find((x) => x.cc || x.mov), R = habES(rv, "R");
    const ventana = k ? `Tu momento: cuando gaste o falle su <b>${esc(k.n)}</b>.` : R ? `Tu momento: cuando gaste su definitiva <b>${esc(R.n)}</b>.` : "";
    if (l === "s" || l === "a") {
      const suS = l === "s" ? rv : rivalEn("s");
      const base = suS ? SOP[estiloSop(suS)].contra.split(":")[0] : "Es un 2 contra 2";
      return `${d.gana ? "Ganan la línea" : d.pierde ? "Línea difícil" : "Línea pareja"}. ${base}. ${ventana}`;
    }
    if (l === "j") return `${d.gana ? "Le ganas el duelo: invade con tus líneas empujadas" : d.pierde ? "No lo enfrentes en su jungla: gánale por el otro lado del mapa" : "Cruce parejo: gánale leyendo el mapa"}. ${ventana}`;
    const cl = CLASE.find(([re]) => re.test((EST[rv] && EST[rv].rol) || ""));
    const como = cl ? cl[1].split(":")[0] : "Juega a su error";
    return `${d.gana ? "Le ganas" : d.pierde ? "Te cuesta" : "Parejo"}. ${como}. ${ventana}`;
  }

  // frases de equipo y mentalidad por fase
  function lecturaTiempo() {
    const al = LIN.map((x) => D.ali[x]).filter(Boolean), en = rivales();
    if (al.length < 2 || en.length < 2) return null;
    const prom = (a) => a.reduce((s, id) => s + tiempo(id), 0) / a.length;
    const ta = prom(al), te = prom(en), dif = ta - te;
    const ea = analizar(al), ee = analizar(en);
    const nosotros = dif <= -0.25 ? "Ustedes son más fuertes temprano: peleen y tomen objetivos pronto; cada minuto que pasa juega para ellos."
      : dif >= 0.25 ? "Ustedes escalan mejor: no regalen peleas temprano, farmeen y peleen agrupados cuando tengan 2-3 objetos."
        : "Los dos equipos escalan parecido: gana quien tome mejores peleas por objetivos.";
    let ellos = dif >= 0.25 ? "Ellos son fuertes temprano: van a forzar peleas; aguanten y no peleen en desventaja." : dif <= -0.25 ? "Ellos escalan: si la partida se alarga, ganan ellos. Cierren antes." : "";
    if (ee.n >= 3 && ee.e >= ee.n * 1.6) ellos = (ellos ? ellos + " " : "") + "Tienen mucho control y entrada: no se amontonen.";
    else if (ee.n >= 3 && ee.f < 2) ellos = (ellos ? ellos + " " : "") + "Son frágiles: si atrapan a uno, la pelea es suya.";
    const fases = {
      t: dif <= -0.25 ? "Busquen peleas y emboscadas; ayuden a la línea que va ganando." : dif >= 0.25 ? "Farmea seguro y no regales muertes; cede objetivos si no tienes prioridad." : "Juega tu línea y llega primero a los objetivos con la oleada empujada.",
      m: ea.e >= 3 ? "Agrúpense para dragón y heraldo: tienen buen control, y si entran primero ganan la pelea." : ea.f < 2 ? "Sin frente, peleen desde lejos y no entren primero; busquen atrapar a uno." : "Peleen por cada objetivo con visión preparada antes; no persigan sin visión.",
      f: dif >= 0.25 ? "Su momento: peleen agrupados, protejan a su daño principal y tomen barón tras ganar una pelea." : dif <= -0.25 ? "Ellos ya son más fuertes: no peleen 5 contra 5 de frente; jueguen a atrapar a uno o a dividir el mapa." : "Una pelea decide la partida: no se separen y vayan por barón o dragón ancestral tras ganarla.",
    };
    return { nosotros, ellos, fases };
  }

  // peleas: a quién atacar, de quién cuidarte, a quién proteger
  function focos(yo) {
    const en = rivales(); if (en.length < 2) return null;
    const blanco = en.slice().sort((a, b) => (perfil(b).d - perfil(b).f) - (perfil(a).d - perfil(a).f))[0];
    const amenaza = en.slice().sort((a, b) => {
      const s = (id) => perfil(id).d + (/Assassin|Burst/.test((EST[id] && EST[id].rol) || "") ? 1.5 : 0) + perfil(id).cc * 0.3;
      return s(b) - s(a);
    }).find((id) => id !== blanco) || null;
    const al = LIN.map((x) => D.ali[x]).filter(Boolean);
    const pc = (id) => perfil(id).d - perfil(id).f + (/^Marksman/.test((EST[id] && EST[id].rol) || "") ? 0.6 : 0);
    const carry = al.filter((id) => id !== yo).sort((a, b) => pc(b) - pc(a))[0] || null;
    const yoCarry = yo && perfil(yo).d >= 2.5 && perfil(yo).f < 1.5;
    return { blanco, amenaza, carry: yoCarry ? null : carry, yoCarry };
  }

  // tus enfrentamientos contra cada rival: a quién borras, a quién le ganas y a quién evitar
  function enfrentamientos(yo, l) {
    const py = perfil(yo), out = { borras: [], ganas: [], evita: [] };
    for (const r of rivales()) {
      const pr = perfil(r), d = duelo(yo, r, l), rolR = (EST[r] && EST[r].rol) || "";
      if (r === rivalEn(l)) { // tu rival de línea: manda lo que dicen las fichas
        if (d.gana) (py.d >= 2.5 && pr.f < 1 ? out.borras : out.ganas).push([r, "le haces counter"]);
        else if (d.pierde) out.evita.push([r, "te hace counter"]);
        continue;
      }
      if (d.pierde) { out.evita.push([r, "te hace counter"]); continue; }
      if (pr.d >= 2.8 && py.f < 1 && /Assassin|Burst/.test(rolR)) { out.evita.push([r, "te borra a ti"]); continue; }
      if (pr.f >= 3 && py.d >= 2.5 && py.f < 1) { out.evita.push([r, "muy tanque"]); continue; }
      if (py.d >= 2.5 && pr.f < 1) { out.borras.push([r, "frágil"]); continue; }
      if (d.gana) { out.ganas.push([r, "le haces counter"]); continue; }
      if (py.f >= 2 && pr.d <= 2 && py.d >= 2) out.ganas.push([r, "no te mata"]);
    }
    return out;
  }

  // build, hechizos y runas: contra tu rival de línea y lo que más pesa del equipo rival, y que te sirva a ti
  function ajustes(yo, l) {
    const rv = rivalEn(l), en = rivales(), t = tipoBuild(yo), ly = META.c[yo] && META.c[yo].l[l];
    const tienes = new Set((ly && ly.obj) || []), items = [], sums = [], runas = [];
    const add = (n, por) => { if (!tienes.has(n) && !items.some((x) => x[0] === n)) items.push([n, por]); };
    const ad = en.filter((id) => perfil(id).t === "f").length, ap = en.filter((id) => perfil(id).t === "m").length;
    const curan = en.filter((id) => CURAN.has(id)), ccTotal = en.reduce((s, id) => s + ccDe(id), 0);
    const tanques = en.filter((id) => perfil(id).f >= 2.5);
    const rvAD = rv && perfil(rv).t === "f", rvAP = rv && perfil(rv).t === "m";
    // curaciones: tu rival de línea se cura, o hay 2+ que curan
    if ((rv && CURAN.has(rv)) || curan.length >= 2) {
      const por = rv && CURAN.has(rv) ? `${esc(nom(rv))} se cura en tu línea` : `se curan ${curan.slice(0, 3).map((x) => esc(nom(x))).join(", ")}`;
      if (t === "tirador" || t === "asesino") add("Recordatorio Mortal", por);
      else if (t === "mago") add("Morellonomicón", por);
      else if (t === "tanque" || t === "luchador") add("Cota de Espinas", por);
    }
    // aguante según el daño que te pegan (tu rival de línea pesa doble)
    const pesoAD = ad + (rvAD ? 2 : 0), pesoAP = ap + (rvAP ? 2 : 0);
    if (pesoAD >= 4) {
      const por = rvAD ? `${esc(nom(rv))} y su equipo pegan físico` : `${ad} rivales pegan físico`;
      if (t === "tanque") { add(en.some((id) => /^Marksman/.test((EST[id] && EST[id].rol) || "")) ? "Presagio de Randuin" : "Corazón de Hielo", por); }
      else if (t === "luchador") add("Danza de la Muerte", por);
      if (t === "tanque" || t === "luchador" || (rvAD && EST[yo] && EST[yo].melee)) add("Punteras de Acero Revestidas", por);
    }
    if (pesoAP >= 4) {
      const por = rvAP ? `${esc(nom(rv))} y su equipo pegan mágico` : `${ap} rivales pegan mágico`;
      if (t === "tanque" || t === "luchador") add("Fuerza de la Naturaleza", por);
      add("Botas de Mercurio", por);
    } else if (ccTotal >= 7) add("Botas de Mercurio", "tienen mucho control");
    // contra tanques
    if (tanques.length >= 2 || (rv && perfil(rv).f >= 2.5 && l !== "s")) {
      const por = rv && perfil(rv).f >= 2.5 ? `${esc(nom(rv))} es tanque` : `${tanques.length} rivales aguantan mucho`;
      if (t === "tirador") add(tanques.length >= 2 ? "Recuerdos de Lord Dominik" : "Espada del Rey Arruinado", por);
      else if (t === "luchador") add("Cuchilla Oscura", por);
      else if (t === "mago") add("Báculo del Vacío", por);
    }
    // hechizos: parte de los que ya usa tu campeón y solo cambia si te sirve
    const base = (ly && ly.sums) || ["Destello"], segundo = base.find((x) => x !== "Destello") || null;
    const rol = String((EST[yo] && EST[yo].rol) || ""), matador = /Assassin|Burst|Skirmisher|Fighter|Diver|Juggernaut/.test(rol) && t !== "tanque";
    if (l !== "j") {
      if (rv && CURAN.has(rv) && segundo !== "Ignición" && (matador || (l === "s" && /Catcher|Vanguard|Burst/.test(rol))))
        sums.push(`Cambia ${esc(segundo || "tu segundo hechizo")} por <b>Ignición</b>: ${esc(nom(rv))} se cura y le cortas la curación.`);
      if (rv && /Assassin|Burst/.test((EST[rv] && EST[rv].rol) || "") && (t === "mago" || t === "tirador") && !base.includes("Barrera") && l !== "s")
        sums.push(`Contra la ráfaga de ${esc(nom(rv))}, <b>Barrera</b> te salva de su combo.`);
      if (ccTotal >= 7 && t === "tirador" && !base.includes("Purificación"))
        sums.push(`Tienen mucho control: <b>Purificación</b> te quita aturdimientos y te deja seguir pegando.`);
      if (rv && EST[rv] && EST[rv].melee === false && EST[yo] && EST[yo].melee && (t === "luchador") && !base.includes("Fantasma"))
        sums.push(`${esc(nom(rv))} pega a distancia y se aleja: <b>Fantasma</b> te ayuda a alcanzarlo.`);
      if (l === "b" && t === "tanque" && duelo(yo, rv || yo, l).pierde && !base.includes("Teleportación"))
        sums.push("Línea difícil con tanque: <b>Teleportación</b> te deja volver rápido y ayudar en objetivos (recarga 180 s).");
    }
    if (!sums.length) sums.push(`Tus hechizos de siempre sirven: <b>${esc(base.join(" + "))}</b>.`);
    // runas: solo si aporta y va contigo
    const r0 = (ly && ly.runas) || [];
    if (EST[yo] && EST[yo].melee && ccTotal >= 7 && (t === "tanque" || t === "luchador") && !r0.includes("Inquebrantable")) runas.push("Tienen mucho control: <b>Inquebrantable</b> como secundaria te deja pelear dentro.");
    if (rv && EST[yo] && EST[yo].melee && EST[rv] && EST[rv].melee === false && (t === "tanque" || t === "luchador") && duelo(yo, rv, l).pierde && !r0.includes("Agarre del Perpetuo"))
      runas.push(`Si ${esc(nom(rv))} te castiga desde lejos, <b>Agarre del Perpetuo</b> te da vida y daño en cada intercambio corto.`);
    runas.unshift(`Las más usadas con ${esc(nom(yo))}: <b>${esc(r0.join(", ") || "—")}</b>.`);
    return { items: items.slice(0, 4), sums, runas };
  }

  // el armado completo recomendado contra ESTE equipo: botas según su daño, los objetos base y los de situación
  const HECH = new Set(["Destello", "Ignición", "Castigo", "Fantasma", "Purificación", "Curación", "Teleportación", "Barrera"]);
  // builds propias: las que tú cargas (las más jugadas en LAN). Primero la de este teléfono, luego la guardada en la web
  // (data/builds-lan.js) y si no hay, la de SeeMeta. Se guardan por campeón y línea.
  const misBuilds = () => leer("wr2-builds", {});
  function buildPropia(id, l) {
    const m = misBuilds()[id], w = (window.BUILDS_LAN || {})[id];
    const b = (m && (m[l] || m["*"])) || (w && (w[l] || w["*"]));
    return b && b.obj && b.obj.length ? { ...b, tuya: !!(m && (m[l] || m["*"])) } : null;
  }
  function armado(id, l) {
    const ly0 = META.c[id] && META.c[id].l[l], bp = buildPropia(id, l);
    if (!ly0 && !bp) return null;
    const ly = { ...(ly0 || {}), ...(bp ? { obj: bp.obj.filter((n) => !/^Botas/.test(n)) } : {}) };
    const botasTuyas = bp ? bp.obj.find((n) => /^Botas/.test(n)) : null;
    const base = (botasTuyas ? [botasTuyas] : []).concat(ly.obj || []), a = rivales().length ? ajustes(id, l) : { items: [], sums: [], runas: [] };
    const botas = botasTuyas ? null : a.items.map((x) => x[0]).find((n) => /^Botas/.test(n)) || null;
    const extra = a.items.map((x) => x[0]).filter((n) => !/^Botas/.test(n) && !base.includes(n));
    const items = (botas ? [botas] : []).concat(base, extra).slice(0, 6);
    // hechizos: los de siempre, cambiando el segundo si un consejo lo pide
    let hech = (ly.sums || ["Destello"]).slice(), cambio = null;
    for (const t of a.sums) { const m = /<b>([^<]+)<\/b>/.exec(t); if (m && HECH.has(m[1]) && !hech.includes(m[1])) { cambio = m[1]; break; } }
    if (cambio) { const i = hech.findIndex((x) => x !== "Destello"); hech[i >= 0 ? i : hech.length - 1] = cambio; }
    const runas = (ly.runas || []).slice();
    for (const t of a.runas) { const m = /<b>(Inquebrantable|Agarre del Perpetuo)<\/b>/.exec(t); if (m && !runas.includes(m[1])) runas.push(m[1] + " (secundaria)"); }
    if (runas.length > 5) runas.splice(5 - runas.filter((x) => /secundaria/.test(x)).length, runas.length - 5); // reemplaza una menor, no alarga
    return { items, nuevos: new Set([botas, ...extra].filter(Boolean)), hech, cambio, runas, propia: bp };
  }

  // ---------- editor de builds ----------
  const todosObjetos = () => {
    const s = new Set(Object.keys(window.OBJ_ICO || {}));
    for (const c of Object.values(META.c)) for (const x of Object.values(c.l)) { (x.obj || []).forEach((n) => s.add(n)); (x.builds || []).forEach((b) => b[0].forEach((n) => s.add(n))); }
    return [...s].sort((a, b) => a.localeCompare(b, "es"));
  };
  let EB = null; // {id, l, obj: []}
  function abrirEditorBuild(id, l) {
    const bp = buildPropia(id, l), ly = META.c[id] && META.c[id].l[l];
    EB = { id, l, obj: bp ? bp.obj.slice() : ((ly && ly.obj) || []).slice(), q: "" };
    let m = $("#ed-build");
    if (!m) { m = document.createElement("div"); m.id = "ed-build"; m.className = "selector"; m.style.zIndex = 60; document.body.appendChild(m); }
    m.hidden = false; pintarEditorBuild();
  }
  function pintarEditorBuild() {
    const m = $("#ed-build"); if (!m || !EB) return;
    const norm = (x) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const lista = todosObjetos().filter((n) => !EB.q || norm(n).includes(norm(EB.q)));
    const tuya = (misBuilds()[EB.id] || {})[EB.l], web = ((window.BUILDS_LAN || {})[EB.id] || {})[EB.l];
    m.innerHTML = `<div class="sel-caja"><div class="sel-cab"><b>Build de ${esc(nom(EB.id))} · ${esc(LN[EB.l] || EB.l)}</b><button data-eb="cerrar">✕</button></div>`
      + `<p class="fuente">Toca un objeto de la lista para agregarlo (en orden de compra, hasta 6, botas incluidas). Toca uno de arriba para quitarlo. ${tuya ? "Ahora usas la tuya." : web ? "Ahora usas la guardada en la web." : "Ahora usas la del servidor chino."}</p>`
      + `<div class="bchips">${EB.obj.map((n, i) => `<button class="bchip" data-eb="quitar" data-i="${i}"><b class="bnum">${i + 1}</b>${icoObj(n)}<span>${esc(n)} ✕</span></button>`).join("") || '<span class="fuente">Vacía</span>'}</div>`
      + `<input id="eb-q" type="search" placeholder="Buscar objeto…" value="${esc(EB.q)}">`
      + `<div class="bchips" style="max-height:40vh;overflow:auto">${lista.map((n) => `<button class="bchip" data-eb="poner" data-n="${esc(n)}">${icoObj(n)}<span>${esc(n)}</span></button>`).join("")}</div>`
      + `<div class="chips"><button class="gana" data-eb="guardar">Guardar</button>${tuya ? '<button data-eb="borrar">Volver a la recomendada</button>' : ""}<button data-eb="exportar">Exportar todas mis builds</button><button data-eb="importar">Importar</button></div>`
      + `<p class="fuente">Se guardan en este teléfono. Para que queden en la web (y las usen las fichas), toca <b>Exportar</b> y mándame el archivo: lo subo a la app.</p></div>`;
    const inp = $("#eb-q"); inp.oninput = () => { EB.q = inp.value; const pos = inp.selectionStart; pintarEditorBuild(); const n = $("#eb-q"); n.focus(); n.setSelectionRange(pos, pos); };
  }
  function accionEditorBuild(b) {
    const a = b.dataset.eb, mb = misBuilds();
    if (a === "cerrar") { $("#ed-build").hidden = true; EB = null; return; }
    if (a === "poner") { if (EB.obj.length < 6 && !EB.obj.includes(b.dataset.n)) EB.obj.push(b.dataset.n); }
    else if (a === "quitar") EB.obj.splice(+b.dataset.i, 1);
    else if (a === "guardar") { (mb[EB.id] = mb[EB.id] || {})[EB.l] = { obj: EB.obj.slice(), fecha: new Date().toISOString().slice(0, 10) }; escribir("wr2-builds", mb); $("#ed-build").hidden = true; EB = null; todo(); return; }
    else if (a === "borrar") { if (mb[EB.id]) { delete mb[EB.id][EB.l]; if (!Object.keys(mb[EB.id]).length) delete mb[EB.id]; } escribir("wr2-builds", mb); $("#ed-build").hidden = true; EB = null; todo(); return; }
    else if (a === "exportar") {
      const txt = JSON.stringify({ app: "wr-picks", tipo: "builds-lan", fecha: new Date().toISOString().slice(0, 10), builds: mb }, null, 1);
      try { navigator.clipboard && navigator.clipboard.writeText(txt); } catch (e) {}
      try { const u = URL.createObjectURL(new Blob([txt], { type: "application/json" })); const x = document.createElement("a"); x.href = u; x.download = "builds-lan.json"; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); } catch (e) {}
      alert(`Copiadas ${Object.keys(mb).length} builds (también se descargó builds-lan.json). Mándame el texto o el archivo y las subo a la web.`);
      return;
    }
    else if (a === "importar") {
      const t = prompt("Pega aquí el texto exportado de las builds:"); if (!t) return;
      try { const j = JSON.parse(t), nb = j.builds || j; for (const id in nb) mb[id] = { ...(mb[id] || {}), ...nb[id] }; escribir("wr2-builds", mb); alert("Builds importadas."); } catch (e) { alert("Ese texto no es una exportación de builds."); }
    }
    pintarEditorBuild();
  }
  // ícono del objeto (icons/obj) junto a su nombre
  const objSlug = (n) => (window.OBJ_ICO || {})[n] || null;
  const icoObj = (n) => { const s = objSlug(n); return s ? `<img class="io" src="${(window.ICONOS_OBJ && window.ICONOS_OBJ[s]) || "icons/obj/" + s + ".jpg"}" alt="" loading="lazy">` : ""; };
  // ícono de runa o hechizo (icons/runas)
  const runaSlug = (n) => (window.RUNA_ICO || {})[String(n).replace(/\s*\(secundaria\)$/, "")] || null;
  const icoRuna = (n) => { const s = runaSlug(n); return s ? `<img class="io ir" src="${(window.ICONOS_RUNA && window.ICONOS_RUNA[s]) || "icons/runas/" + s + ".png"}" alt="" loading="lazy">` : ""; };
  // ---------- íconos con detalle al tocar (objetos, runas, hechizos, habilidades y campeones) ----------
  const objTi = (n, cls, det) => `<button class="ti ${cls || ""}" data-it="${esc(n)}" data-id="${esc(det || "")}" title="${esc(n)}">${icoObj(n) || `<b>${esc(n.slice(0, 2))}</b>`}</button>`;
  const runaTi = (n, cls, det) => { const limpio = String(n).replace(/\s*\(secundaria\)$/, ""); return `<button class="ti r ${cls || ""}" data-it="${esc(limpio)}" data-id="${esc(det || (/secundaria/.test(n) ? "Runa secundaria" : ""))}" title="${esc(limpio)}">${icoRuna(n) || `<b>${esc(limpio.slice(0, 2))}</b>`}</button>`; };
  const fotoC = (id, det, cls) => `<button class="fc ${cls || ""}" data-ic="${id}" data-id="${esc(det || "")}" title="${esc(nom(id))}">${img(id)}</button>`;
  const porQue = (x, y, l, pref) => { const k = FI && contraDe(y, x, l); /* x le hace counter a y */ return k && k.por && k.por.length ? `${pref}: ${k.por.join("; ")}.` : ""; };
  const ESTRELLA = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.85 6 6.55.8-4.83 4.5 1.25 6.5L12 17.2l-5.82 3.2 1.25-6.5L2.6 9.4l6.55-.8z"/></svg>';
  const estrella = (id) => `<button class="estrella ${pool().has(id) ? "on" : ""}" data-pool="${id}" title="${pool().has(id) ? "Es de mis campeones (toca para quitar)" : "Marcar como mío"}">${ESTRELLA}</button>`;
  const SLOT = { 1: "Q", 2: "W", 3: "E" };
  function tiraHab(id) {
    const c = META.c[id]; if (!c || !c.hab || !c.hab.length) return "";
    return `<div class="tira hab">${c.hab.map((x) => { const k = SLOT[x.k] || x.k; return `<button class="ti th" data-it="${esc((k === "P" ? "Pasiva" : k) + " · " + x.n)}" data-id="${esc((x.cd ? "Enfriamiento: " + x.cd + " s. " : "") + (x.d || ""))}" title="${esc(x.n)}"><img src="icons/hab/${id}-${k}.png" alt="" loading="lazy" decoding="async" onerror="this.remove()"><span class="tk">${k}</span></button>`; }).join("")}</div>`;
  }
  const conRuna = (n) => runaTi(n);
  const hechHtml = (a) => `<span class="tira">${(a || []).map((n) => runaTi(n)).join("")}</span>`;
  const runasHtml = (r) => !r || !r.length ? "—" : `<span class="tira">${r.map((n, i) => runaTi(n, i === 0 ? "clave" : "", i === 0 ? "Runa clave" : "")).join("")}</span>`;
  // tipo de build según sus objetos (para "Build 2 · Sustain")
  const CAT_OBJ = {
    aguante: "gargoyle-stoneplate warmogs-armor bulwark-of-the-mountain zekes-convergence amaranths-twinguard heartsteel frozen-heart thornmail unending-despair force-of-nature dead-mans-plate randuins-omen knights-vow locket-of-the-iron-solari hollow-radiance sunfire-aegis dawnshroud radiant-virtue mantle-of-the-twelfth-hour iceborn-gauntlet fimbulwinter",
    sustain: "immortal-shieldbow sundered-sky steraks-gage deaths-dance blade-of-the-ruined-king overlords-bloodmail riftmaker divine-sunderer eclipse",
    tanques: "void-staff black-cleaver lord-dominiks-regard mortal-reminder kraken-slayer terminus liandrys-torment cryptbloom bloodletters-curse seryldas-grudge",
    ataque: "phantom-dancer rapid-firecannon navori-quickblades guinsoos-rageblade runaans-hurricane statikk-shiv nashors-tooth",
    apoyo: "staff-of-flowing-water ardent-censer echoes-of-helia harmonic-echo diadem-of-songs",
  };
  const CAT_DE = {}; for (const k in CAT_OBJ) for (const sl of CAT_OBJ[k].split(" ")) CAT_DE[sl] = k;
  const CAT_TXT = { aguante: "Aguante", sustain: "Sustain", tanques: "Rompe tanques", ataque: "Velocidad de ataque", apoyo: "Apoyo", dano: "Daño" };
  function tipoSet(objs) {
    const n = {}; for (const o of objs) { if (/^Botas/.test(o)) continue; const k = CAT_DE[objSlug(o)] || "dano"; n[k] = (n[k] || 0) + 1; }
    const orden = ["aguante", "sustain", "tanques", "ataque", "apoyo"].filter((k) => (n[k] || 0) >= 2);
    return CAT_TXT[orden[0] || "dano"];
  }
  const runasTxt = (r, corto) => { if (!r || !r.length) return "—"; if (corto) return [r[0], r[1], ...r.slice(2).filter((x) => /secundaria/.test(x))].filter(Boolean).join(", "); return r[0] + (r.length > 1 ? " (" + r.slice(1).join(", ") + ")" : ""); };
  // otras builds completas que también ganan (sets de 3 objetos con su winrate y % de partidas)
  const otrasBuilds = (ly) => ((ly && ly.builds) || []).filter((b) => !ly.obj || b[0].join() !== ly.obj.join()).sort((a, b) => b[2] - a[2]).slice(0, 2);
  const slugWeb = (id) => nom(id).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f'.]/g, "").replace(/&/g, "and").trim().replace(/\s+/g, "-");
  const linkTop = (id) => (!MINI || (AND() && AND().abrirWeb)) ? `<button class="ext" data-web="https://bestbuildwr.com/champions/${id}">Ver su build en BestBuildWR ↗</button> <button class="ext" data-web="https://wrchina.gg/c/${slugWeb(id)}">Builds reales de los top del servidor chino ↗</button>` : "";
  const textoArmado = (ar, html) => ar.items.map((n) => (html ? `<span class="obj">${icoObj(n)}${ar.nuevos.has(n) ? `<b class="gana">${esc(n)}</b>` : esc(n)}</span>` : ar.nuevos.has(n) ? n + "*" : n)).join(html ? '<span class="sep">→</span>' : " → ");

  // bloque ordenado de build: objetos (en orden de compra), hechizos, runa clave, runas y secundaria
  function bloqueBuild(ar, id, l) {
    const L = l || D.linea, ly = META.c[id] && META.c[id].l[L];
    const base = ar.items.slice(), sug = [];
    for (const b of (ly && ly.builds) || []) for (const n of b[0]) if (!base.includes(n) && !sug.includes(n) && base.length + sug.length < 6) sug.push(n);
    const r = ar.runas || [];
    const fila = (et, cont) => `<div class="bfila"><span class="bet">${et}</span>${cont}</div>`;
    const b1 = !base.length && !sug.length ? `<p class="fuente">Todavía no tiene objetos cargados: toca ✎ Editar build para ponerlos.</p>` : fila(`Build 1 · ${tipoSet(base)}`, `<div class="tira obj">${base.map((n, i) => objTi(n, ar.nuevos.has(n) ? "nuevo" : "", ar.nuevos.has(n) ? "Cambia contra este equipo" : `Objeto ${i + 1}`)).join("")}${sug.map((n) => objTi(n, "sug", "Sugerido: lo usa en sus otras builds")).join("")}</div>`);
    const otras = otrasBuilds(ly).map((b, i) => fila(`Build ${i + 2} · ${tipoSet(b[0])}`, `<div class="tira obj">${b[0].map((n) => objTi(n)).join("")}</div>`)).join("");
    const hr = fila("Hechizos y runas", `<div class="tira">${ar.hech.map((n) => runaTi(n, n === ar.cambio ? "nuevo" : "", n === ar.cambio ? "Hechizo por este equipo" : "Hechizo")).join("")}${r.length ? '<i class="sep-v"></i>' : ""}${r.map((n, i) => runaTi(n, i === 0 ? "clave" : "", i === 0 ? "Runa clave" : "")).join("")}</div>`);
    return `<div class="bld">${b1}${otras}${hr}</div>`
      + `<p class="fuente">${ar.nuevos.size ? "Borde verde: cambia por este equipo. " : ""}${sug.length ? "Punteado: sugerido. " : ""}${ar.propia ? (ar.propia.tuya ? "Base: tu build (LAN)." : "Base: build LAN guardada en la web.") : "Base: la más usada en el servidor chino."} Toca un ícono para ver qué es. <button class="ext" data-ebuild="${id}" data-l="${L}">✎ Editar build</button></p>` + linkTop(id);
  }

  // la tarjeta
  const GOPEN = { ench: false, build: false }; // cerradas hasta que las abras tú
  const chipC = (id, txt, cls) => fotoC(id, txt, cls);
  // la pregunta de "¿cómo te fue?" vive en un solo lugar (arriba, junto a Nuevo) y nunca se repite
  function preguntaPendiente() {
    const pend = leer("wr2-pendiente", null), f = $("#fin-partida");
    if (pend && Date.now() - (pend.t || 0) > 6 * 3600e3 && pend.t) { escribir("wr2-pendiente", null); return ""; }
    if (!pend || (f && !f.hidden && f.dataset.fin === "1")) return "";
    return `<div class="caja resultado"><b>¿Cómo te fue con ${esc(nom(pend.yo))}${pend.rv ? " vs " + esc(nom(pend.rv)) : ""}?</b><div class="chips"><button class="gana" data-res="1">✔ Gané</button><button class="pierde" data-res="0">✖ Perdí</button><button data-res="x">Omitir</button></div></div>`;
  }
  // pestaña Plan: lo que antes iba en la tarjeta "Cómo ganar" del draft
  function planDraft() {
    const yo = D.ali[D.linea] || null, rv = rivalEn(D.linea), lt = lecturaTiempo(), fo = focos(yo);
    if (!yo && !lt && !fo) return lecturaEquipos();
    const h = [];
    const f = fraseTuya(yo, rv, D.linea);
    if (f) h.push(`<div class="g-tuya"><span class="g-et">Tú vs ${esc(nom(rv))}</span>${f}</div>`);
    else if (yo) h.push(`<div class="g-tuya"><span class="g-et">Tú</span>Marca a tu rival de ${LN[D.linea]} para saber cómo ganarle.</div>`);
    if (yo && rv) {
      const mc = esMiCounter(D.linea, yo, rv), cr = contraTi(yo, rv, D.linea), g = cr.filter((z) => z.gano).length;
      h.push(`<div class="g-yo"><button class="${mc ? "on" : ""}" data-micounter="${D.linea}:${yo}:${rv}">⚠ ${mc ? `Marcado: ${esc(nom(rv))} te hace counter` : `¿${esc(nom(rv))} te hace counter? Márcalo`}</button>${cr.length ? `<span class="fuente">Tú vs ${esc(nom(rv))}: ${g}-${cr.length - g}</span>` : ""}</div>`);
    }
    if (lt) {
      h.push(`<div class="g-eq"><p><b class="g-a">Tu equipo</b> ${lt.nosotros}</p>${lt.ellos ? `<p><b class="g-r">Ellos</b> ${lt.ellos}</p>` : ""}</div>`);
      h.push(`<div class="g-fases"><div><span>Temprano</span>${lt.fases.t}</div><div><span>Medio</span>${lt.fases.m}</div><div><span>Tarde</span>${lt.fases.f}</div></div>`);
    }
    if (fo) {
      const filas = [];
      if (fo.blanco) filas.push(`<span class="etq">Ataca a</span><div>${chipC(fo.blanco, "su daño", "gana")}</div>`);
      if (fo.amenaza) filas.push(`<span class="etq">Cuidado</span><div>${chipC(fo.amenaza, "el más peligroso", "pierde")}</div>`);
      if (fo.carry) filas.push(`<span class="etq">Protege</span><div>${chipC(fo.carry, "tu daño", "")}</div>`);
      else if (fo.yoCarry) filas.push(`<span class="etq">Tú</span><div class="fuente">Eres el daño del equipo: pelea detrás de tu frente.</div>`);
      h.push(`<div class="datos g-focos">${filas.join("")}</div>`);
    }
    return `<div class="caja ganar"><h4>🎯 Cómo ganar este draft</h4>${h.join("")}</div>` + lecturaEquipos();
  }
  // draft: debajo de las recomendaciones, solo el detalle de tu campeón (build y enfrentamientos)
  function pintarGanar(yo) {
    if (!yo) { $("#ganar").innerHTML = ""; return; }
    const h = [];
    if (rivales().length) {
      const e = enfrentamientos(yo, D.linea), fila = (t, a, cls) => a.length ? `<span class="etq">${t}</span><div class="fotos">${a.map(([id, x]) => chipC(id, x, cls)).join("")}</div>` : "";
      const cuerpo = fila("Borras", e.borras, "gana") + fila("Le ganas", e.ganas, "gana") + fila("Evita", e.evita, "pierde");
      if (cuerpo) h.push(`<details class="g-sub" data-g="ench" ${GOPEN.ench ? "open" : ""}><summary>⚔ Tus enfrentamientos</summary><div class="datos">${cuerpo}</div></details>`);
    }
    const a = rivales().length ? ajustes(yo, D.linea) : { items: [], sums: [], runas: [] };
    const ar = armado(yo, D.linea);
    h.push(`<details class="g-sub" data-g="build" ${GOPEN.build ? "open" : ""}><summary>🛠 Build, hechizos y runas${rivales().length ? " contra ellos" : ""}</summary>`
      + (ar ? bloqueBuild(ar, yo, D.linea) : "")
      + (a.items.length ? `<h5 class="g-h5">Por qué cambia contra este equipo</h5><ul class="g-items">${a.items.map(([n, p]) => `<li>${objTi(n, "nuevo")}<span class="fuente">${p}</span></li>`).join("")}</ul>` : rivales().length ? `<p class="fuente" style="margin:4px 0">Tu build de siempre sirve contra este equipo.</p>` : "")
      + (() => { const t = [...a.sums, ...a.runas].filter((x) => !/^(Tus hechizos de siempre|Las más usadas)/.test(textoPlano(x))); return t.length ? `<ul class="porque">${t.map((x) => `<li>${x}</li>`).join("")}</ul>` : ""; })() + `</details>`);
    $("#ganar").innerHTML = `<div class="caja ganar"><h4>${img(yo, "c")} ${esc(nom(yo))} · ${LN[D.linea]}</h4>${h.join("")}</div>`;
  }

  // ---------- letrero junto a la burbuja: consejos cortos que van rotando (se apaga con 💬) ----------
  const textoPlano = (h) => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent.replace(/\s+/g, " ").trim(); };
  const frases = (t) => textoPlano(t).split(/(?<=[.!])\s+(?=[A-ZÁÉÍÓÚÑ¡¿])/).map((x) => x.trim()).filter((x) => x.length > 3);
  // en la APK nueva el letrero dibuja el ícono del objeto donde va {o:icono}
  const conIco = (n) => { const s = letreroIco() && objSlug(n); return s ? `{o:${s}}${n}` : n; };
  const listaObj = (a) => a.map(conIco).join(" → ");
  const conIcoR = (n) => { const s = AND() && AND().letreroRunas && runaSlug(n); return s ? `{o:r/${s}}${n}` : n; };
  const runasLet = (r) => !r || !r.length ? "—" : [r[0], r[1], ...r.slice(2).filter((x) => /secundaria/.test(x))].filter(Boolean).map(conIcoR).join(", ");
  function consejosLetrero() {
    const yo = D.ali[D.linea] || null, rv = rivalEn(D.linea), out = [];
    if (yo && rv) {
      const f = frases(fraseTuya(yo, rv, D.linea));
      const junto = f.length > 1 && f[0].length + f[1].length < 110 && !/^Tu momento/.test(f[1]); // "Le ganas (56%). Cómo pelearle." va junto
      if (f.length) out.push(`Vs ${nom(rv)}: ${f[0]}${junto ? " " + f[1] : ""}`);
      f.slice(junto ? 2 : 1).forEach((x) => out.push(x));
    }
    if (yo) {
      const ar = armado(yo, D.linea);
      if (ar) {
        out.push(`Tu armado: ${listaObj(ar.items)}.`);
        out.push(`Hechizos: ${ar.hech.map(conIcoR).join(" + ")}${ar.cambio ? ` (${ar.cambio} por este equipo)` : ""} · Runas: ${runasLet(ar.runas)}.`);
      }
    } else {
      const recs = recomendar(D.linea, 3);
      if (recs.length) {
        const r0 = recs[0], ar = armado(r0.id, D.linea);
        out.push(`Pick recomendado: ${nom(r0.id)}${rv && r0.d ? ` (${ventajaTxt(r0.d).toLowerCase()} vs ${nom(rv)})` : ""}${recs.length > 1 ? ". Otras: " + recs.slice(1).map((r) => nom(r.id)).join(", ") : ""}.`);
        if (ar) out.push(`Armado de ${nom(r0.id)}: ${listaObj(ar.items)}.`);
        if (ar) out.push(`${nom(r0.id)}: ${ar.hech.map(conIcoR).join(" + ")} · Runas: ${runasLet(ar.runas)}.`);
      }
    }
    const fo = focos(yo);
    if (fo) {
      if (fo.blanco) out.push(`En peleas, ataca a ${nom(fo.blanco)}: es su daño.`);
      if (fo.amenaza) out.push(`Cuidado con ${nom(fo.amenaza)}: es el más peligroso.`);
      if (fo.carry) out.push(`Protege a ${nom(fo.carry)}: es tu daño.`);
      else if (fo.yoCarry) out.push("Eres el daño del equipo: pelea detrás de tu frente.");
    }
    if (yo && rivales().length) {
      const e = enfrentamientos(yo, D.linea);
      if (e.borras.length) out.push(`Borras a ${e.borras.map(([id]) => nom(id)).join(", ")}.`);
      if (e.evita.length) out.push(`Evita pelear solo con ${e.evita.map(([id, x]) => `${nom(id)} (${x})`).join(", ")}.`);
      const a = ajustes(yo, D.linea);
      a.items.forEach(([n, por]) => out.push(`Compra ${conIco(n)}: ${textoPlano(por)}.`));
      a.sums.forEach((x) => { const t = textoPlano(x); if (!/de siempre/.test(t)) out.push(t); });
    }
    const lt = lecturaTiempo();
    if (lt) {
      out.push(frases(lt.nosotros)[0]);
      if (lt.ellos) out.push(frases(lt.ellos)[0]);
      out.push("Temprano: " + lt.fases.t, "Medio juego: " + lt.fases.m, "Tarde: " + lt.fases.f);
    }
    // el largo se mide sin las marcas de íconos; los armados no se cortan
    return out.filter(Boolean).map((x) => (/\{o:/.test(x) || x.length <= 130 ? x : x.slice(0, 127) + "…"));
  }
  const letreroDisp = () => !!(AND() && typeof AND().letrero === "function");
  const letreroIco = () => !!(AND() && typeof AND().letreroIconos === "function");
  let letreroUlt = null;
  function enviarLetrero() {
    if (!MINI || !letreroDisp()) return;
    const l = leer("wr2-letrero", true) ? consejosLetrero() : [], j = JSON.stringify(l);
    if (j === letreroUlt) return;
    letreroUlt = j; try { AND().letrero(j); } catch (e) {}
  }
  function pintarBotonLetrero() {
    const b = $("#b-letrero"); if (!b) return;
    b.hidden = !letreroDisp();
    const on = leer("wr2-letrero", true);
    b.classList.toggle("apagado", !on); $("#let-txt").textContent = on ? "Activado" : "Apagado";
  }

  // ---------- pantalla: draft ----------
  function casilla(id, etq, extra, cls) { // etq: ícono de línea o texto corto
    return `<button class="casilla ${id ? "" : "vacia"} ${cls || ""}" ${extra}>${id ? img(id) : `<span class="img vacia-img">+</span>`}<span class="c-txt"><b>${id ? esc(nom(id)) : "Elegir"}</b><span class="lin">${etq}</span></span></button>`;
  }
  const LC = { b: "Top", j: "Jg", m: "Mid", a: "ADC", s: "Sup" };
  function pintarDraft() {
    $("#ali").innerHTML = LIN.map((l) => casilla(D.ali[l], icoL(l) + (l === D.linea ? '<b class="tu">tú</b>' : ""), `data-sel="ali:${l}"`, l === D.linea ? "yo" : "")).join("");
    const lr = lineasRivales();
    $("#riv").innerHTML = D.riv.map((id, i) => casilla(id, id ? `<span class="tag-l ${D.rivL[i] ? "fijo" : ""}" data-lrival="${i}" title="Cambiar su línea">${lr[i] ? icoL(lr[i]) : "?"}▾</span>` : "", `data-sel="riv:${i}"`)).join("");
    // los bans que la captura no reconoció se muestran recortados con "?": al tocarlos y elegir, la app aprende ese ícono
    const dudas = (D.banDudas || []).slice(0, Math.max(0, 10 - D.bans.length));
    $("#bans").innerHTML = Array.from({ length: 10 }, (_, i) => {
      const j = i - D.bans.length;
      if (j >= 0 && dudas[j]) return `<button class="duda" data-duda="${j}" title="¿Quién es? Toca y elígelo"><img class="img" src="${dudas[j]}" alt=""><b>?</b></button>`;
      return `<button class="${D.bans[i] ? "lleno" : ""}" data-sel="ban:${Math.min(i, D.bans.length)}">${D.bans[i] ? img(D.bans[i]) : "+"}</button>`;
    }).join("");
    // bans sugeridos (solo antes de que haya rival en tu línea)
    const rival = rivalEn(D.linea);
    const sb = !rival && D.bans.length < 10 ? sugerirBans() : [];
    $("#sug-bans").innerHTML = sb.length ? `<span class="etq">Banea</span>${sb.map((b) => `<button class="sb" data-banear="${b.id}" title="${esc(nom(b.id))}${b.por ? " · counter de " + esc(nom(b.por)) : ""}">${img(b.id)}</button>`).join("")}` : "";
    $("#pendiente").innerHTML = preguntaPendiente();
    const recs = recomendar(D.linea, 7);
    $("#compo").innerHTML = panelCompo();
    $("#t-rec").innerHTML = `${icoL(D.linea)} Picks para ganar · ${LN[D.linea]}` + (rival ? ` vs ${esc(nom(rival))}` : " a ciegas");
    $("#rec").innerHTML = recs.length ? recs.map((r, i) => tarjetaRec(r, i, rival)).join("")
      : `<p class="fuente">No hay datos del parche para esta línea.</p>`;
    $("#fuente-rec").textContent = "Mantén presionada una casilla de tu equipo para que sea tu línea. Toca una tarjeta para ver el detalle y ✔ Elegir para ponerlo en tu casilla.";
  }

  // ---------- bandeja de campeones: por línea o todos, en orden alfabético ----------
  let SEL = null, letraSel = null, filtroSel = null;
  const juegaEn = (id, l) => { const x = META.c[id] && META.c[id].l[l]; if (x) return x.pr >= 0.3; return !META.c[id] && EST[id] && (EST[id].l || "").includes(l); };
  function abrirSelector(ctx) {
    SEL = ctx; letraSel = null;
    const t = { ali: () => (ctx.l === D.linea ? "Tu campeón · " + LN[ctx.l] : "Aliado · " + LN[ctx.l]), riv: () => "Rival " + (ctx.i + 1), ban: () => "Ban", yo: () => "Tu campeón (plan)", rv: () => "Rival (plan)" }[ctx.tipo];
    $("#sel-titulo").textContent = t();
    // filtro inicial: tus casillas, su línea; rivales y bans, todos
    if (ctx.tipo === "ali") filtroSel = ctx.l;
    else if (ctx.tipo === "yo") filtroSel = D.linea;
    else filtroSel = "todos"; // rivales y bans: todos, y la letra filtra
    const actual = ctx.tipo === "ali" ? D.ali[ctx.l] : ctx.tipo === "riv" ? D.riv[ctx.i] : ctx.tipo === "ban" ? D.bans[ctx.i] : null;
    $("#sel-vaciar").hidden = !actual;
    $("#selector").hidden = false;
    pintarSelector();
  }
  function listaSelector() {
    const base = filtroSel === "todos" ? IDS : IDS.filter((id) => juegaEn(id, filtroSel));
    return letraSel ? base.filter((id) => inicial(id) === letraSel) : base;
  }
  function pintarSelector() {
    const us = usados(), libre = SEL.tipo === "yo" || SEL.tipo === "rv";
    const f = leer("wr2-frec", { ali: {}, riv: {} });
    const fav = SEL.tipo === "riv" || SEL.tipo === "rv" ? f.riv || {} : (f.ali || {})[filtroSel] || {};
    $("#sel-filtros").innerHTML = LIN.map((l) => `<button data-filtro="${l}" class="${filtroSel === l ? "on" : ""}">${LN[l]}</button>`).join("")
      + `<button data-filtro="todos" class="${filtroSel === "todos" ? "on" : ""}">Todos</button>`;
    const base = filtroSel === "todos" ? IDS : IDS.filter((id) => juegaEn(id, filtroSel));
    const letras = [...new Set(base.map(inicial))].sort();
    if (letraSel && !letras.includes(letraSel)) letraSel = null;
    const el = $("#sel-letras"), nL = letras.length + 1;
    el.style.gridTemplateColumns = `repeat(${nL <= 13 ? nL : Math.ceil(nL / 2)}, minmax(0, 1fr))`;
    el.innerHTML = `<button data-letra="" class="${!letraSel ? "on" : ""}">A-Z</button>` + letras.map((L) => `<button data-letra="${L}" class="${L === letraSel ? "on" : ""}">${L}</button>`).join("");
    const ids = listaSelector();
    const mios = SEL.tipo === "ali" || SEL.tipo === "yo" ? pool() : new Set();
    $("#sel-camps").innerHTML = ids.map((id) => `<button class="sc ${us.has(id) && !libre ? "no" : ""} ${fav[id] ? "fav" : ""} ${mios.has(id) ? "mio" : ""}" data-pon="${id}">${img(id).replace(' loading="lazy"', ' decoding="async"')}<span>${esc(nom(id))}</span></button>`).join("") || `<span class="sub-t">Sin campeones</span>`;
    ajustarGrilla(ids.length);
  }
  // reparte el espacio libre: prueba cada número de columnas y se queda con el que da las casillas más grandes
  // sin pasarse del ancho ni del alto (todos a la vista, sin deslizar). Solo si quedarían diminutas, desliza.
  function ajustarGrilla(n) {
    const g = $("#sel-camps"); if (!n) return;
    const W = g.clientWidth, H = g.clientHeight, gap = n > 90 ? 3 : W < 420 ? 5 : 6, min = MINI ? 28 : 32;
    let s = 0, c = 1;
    for (let k = 1; k <= n; k++) {
      const r = Math.ceil(n / k), t = Math.min((W - (k - 1) * gap) / k, (H - (r - 1) * gap) / r);
      if (t > s) { s = t; c = k; }
    }
    s = Math.floor(Math.min(s, 112));
    const desliza = s < min;
    if (desliza) { s = min; c = Math.max(1, Math.floor((W + gap) / (s + gap))); }
    g.classList.toggle("desliza", desliza);
    g.classList.toggle("sin-nombre", s < 38);
    g.style.setProperty("--gap", gap + "px");
    g.style.setProperty("--fs", Math.max(9, Math.min(13, Math.round(s * 0.16))) + "px");
    g.style.gridTemplateColumns = `repeat(${c}, ${s}px)`;
    g.style.gridAutoRows = s + "px";
    g.scrollTop = 0;
  }
  function poner(id) {
    const c = SEL; if (!c) return;
    if (c.tipo === "yo") P.yo = id;
    else if (c.tipo === "rv") P.rv = id;
    else {
      quitarDeTodo(id);
      if (c.tipo === "ali") { olvidarCap(D.ali[c.l]); D.ali[c.l] = id; (D.mano = D.mano || {})[c.l] = id; contarUso("ali", c.l, id); if (c.l === D.linea) P.yo = null; }
      else if (c.tipo === "riv") { D.riv[c.i] = id; contarUso("riv", null, id); P.rv = null; }
      else if (c.tipo === "ban") {
        D.bans[c.i] = id; D.bans = D.bans.filter(Boolean);
        if (c.duda != null && D.banDudas && D.banDudas[c.duda]) { // aprende el ícono del juego para la próxima vez
          try { window.WR_CAPTURA.ensenar(id, D.banDudas[c.duda]); } catch (e) {}
          D.banDudas.splice(c.duda, 1);
        }
      }
    }
    cerrarSelector(); guardar(); todo();
  }
  function vaciar() {
    const c = SEL;
    if (c.tipo === "ali") { const v = D.ali[c.l]; olvidarCap(v); if (v) (D.quitados = D.quitados || []).push(v); if (D.mano) delete D.mano[c.l]; delete D.ali[c.l]; }
    else if (c.tipo === "riv") { D.riv[c.i] = null; D.rivL[c.i] = null; }
    else if (c.tipo === "ban") D.bans.splice(c.i, 1);
    cerrarSelector(); guardar(); todo();
  }
  // lo que corriges a mano en tu equipo manda sobre las capturas siguientes de la misma partida
  function olvidarCap(id) { if (!id || !D.cap || !D.cap.aliK) return; for (const k in D.cap.aliK) if (D.cap.aliK[k] === id) delete D.cap.aliK[k]; }
  function cerrarSelector() { $("#selector").hidden = true; SEL = null; }
  window.addEventListener("resize", () => { if (SEL) ajustarGrilla(listaSelector().length); });

  // ---------- ficha de un campeón (buscador) ----------
  function abrirFicha(id) {
    const c = META.c[id], e = EST[id] || {}, fi = FI && FI.c[id];
    const lineas = c ? Object.keys(c.l).sort((a, b) => c.l[b].pr - c.l[a].pr) : [];
    const tit = (window.TITULOS || {})[id] || (c && c.t) || e.rol || "";
    const h = [`<div class="ficha-arte"><img src="icons/arte/${id}.jpg" alt="" decoding="async" onerror="this.parentNode.remove()"></div><div class="sel-cab"><span class="fi-cab">${img(id, "g")}<span><b>${esc(nom(id))}</b><span class="fuente">${esc(tit)}</span></span></span><span class="fi-acc">${estrella(id)}<button class="chico" data-cerrar-ficha>✕</button></span></div>`];
    h.push(`<div class="fi-top"><span class="fi-lin">${[...((fi && fi.lineas) || lineas.join(""))].map((l) => icoL(l)).join("")}</span>${tiraHab(id)}</div>`);
    h.push(`<div class="chips fi-bot"><button data-ficha-a="ali">Es mi pick</button><button data-ficha-a="riv">Es rival</button><button data-ficha-a="plan">Plan contra él</button></div>`);
    for (const l of lineas) {
      const x = c.l[l];
      const dif = ((fi && fi.contra && fi.contra[l]) || []).slice(0, 5).map((z) => z[0]);
      const fac = FI ? Object.keys(FI.c).filter((o) => o !== id && (FI.c[o].lineas || "").includes(l) && ((FI.c[o].contra || {})[l] || []).slice(0, 6).some((z) => z[0] === id)).slice(0, 8) : [];
      const bp = buildPropia(id, l);
      const ar = (bp || x.obj) ? { items: (bp ? bp.obj : x.obj).slice(0, 6), nuevos: new Set(), hech: x.sums || [], runas: x.runas || [], propia: bp } : null;
      h.push(`<div class="caja fi-lin-caja"><h4>${icoL(l)} ${LN[l]}</h4>`
        + (dif.length ? `<div class="bfila"><span class="bet">Le hacen counter</span><div class="fotos">${dif.map((o) => fotoC(o, porQue(o, id, l, "Le hace counter"), "pierde")).join("")}</div></div>` : "")
        + (fac.length ? `<div class="bfila"><span class="bet">Le hace counter a</span><div class="fotos">${fac.map((o) => fotoC(o, porQue(id, o, l, "Le gana"), "gana")).join("")}</div></div>` : "")
        + (ar ? bloqueBuild(ar, id, l) : "") + `</div>`);
    }
    if (!c) h.push(`<p class="fuente">Sin estadísticas del parche para este campeón.</p>`);
    $("#ficha-caja").innerHTML = h.join("");
    $("#ficha-caja").dataset.id = id;
    $("#ficha").hidden = false;
  }

  // ---------- campeones: tarjetas de 2 en 2 (arte, build y fuerza por fase) y tier list ----------
  let CM = "camps", rolC = null, qC = "";
  function tarjetaCamp(id, l) {
    const fi = FI && FI.c[id];
    const lins = [...((fi && fi.lineas) || (META.c[id] ? Object.keys(META.c[id].l).join("") : (EST[id] && EST[id].l) || ""))];
    const lb = l || lins[0] || mejorLinea(id);
    const bp = buildPropia(id, lb), ly = META.c[id] && META.c[id].l[lb];
    const obj = (bp ? bp.obj : (ly && ly.obj) || []).slice(0, 6);
    const fase = (m, t) => { const v = fv(id, m); const c = v == null ? "" : v >= 7 ? "alto" : v >= 4 ? "medio" : "bajo"; return `<span class="fz ${c}" title="${t}: ${v == null ? "sin dato" : v + "/10"}"><i></i><span>${t}</span></span>`; };
    const tit = (window.TITULOS || {})[id] || (fi && fi.rol) || "";
    return `<button class="cc" data-ficha="${id}"><span class="cc-arte"><img src="icons/arte/${id}.jpg" alt="" loading="lazy" decoding="async" onerror="this.onerror=null;this.src='icons/campeones/${id}.jpg';this.className='ic'"></span>`
      + `<span class="cc-info"><b class="cc-n">${esc(nom(id))}</b><span class="cc-t">${esc(tit)}</span><span class="cc-roles">${lins.map((x) => icoL(x)).join("")}</span>`
      + `<span class="cc-obj">${obj.slice(0, 5).map((n) => icoObj(n)).join("")}</span>`
      + `<span class="cc-imp"><span class="cc-imp-t">Impacto</span><span class="cc-fases">${fase("temprana", "Inicio")}${fase("medio", "Medio")}${fase("tardia", "Final")}</span></span></span></button>`;
  }
  function pintarCamps() {
    document.querySelectorAll("[data-cm]").forEach((b) => b.classList.toggle("on", b.dataset.cm === CM));
    const tier = CM === "tier", lt = tier ? rolC || D.linea : rolC;
    $("#camps-roles").innerHTML = (tier ? LIN : [null, ...LIN]).map((l) => `<button data-rc="${l || ""}" title="${l ? LN[l] : "Todos"}" class="${(l || null) === (lt || null) ? "on" : ""}">${l ? icoL(l) : "Todos"}</button>`).join("");
    $("#camps-q").hidden = tier; $("#camps").hidden = tier; $("#tier").hidden = !tier;
    if (tier) {
      $("#tier").innerHTML = (META.tiers[lt] || []).map(([id, t, wr, p]) => `<button class="tl-fila" data-ficha="${id}">${tierTag(t)}${img(id, "c")}<span class="nom">${esc(nom(id))}</span><span class="num">${wr}%</span><span class="num">${p}% pick</span></button>`).join("") || `<p class="fuente">Sin datos.</p>`;
    } else {
      const q = sinAc(qC).replace(/[^a-z0-9 ]/g, "").trim();
      const ids = IDS.filter((id) => (!rolC || juegaEn(id, rolC)) && (!q || NOMBRES[id].includes(q)));
      $("#camps").innerHTML = ids.map((id) => tarjetaCamp(id, rolC)).join("") || `<p class="fuente">Ningún campeón con ese nombre.</p>`;
    }
    $("#fuente-tier").innerHTML = (tier ? esc(fuente() + " Tier list ordenada por tier y % de victorias (solo referencia).") : "Build: la tuya o la guardada en la web; si no hay, la más usada. Impacto: fuerza al inicio, en el medio y al final según su ficha (verde fuerte, naranja normal, rojo débil). Imágenes: Riot Games; íconos HD de Wild Rift: wiki.leagueoflegends.com (CC BY-SA).")
      + `<br><button class="ext" data-web="${new URL("campeones.html", location.href).href}">Documento: fortalezas, debilidades y counters ↗</button> <button class="ext" data-web="${new URL("fichas.html", location.href).href}">Fichas de campeones (medidas 1-10) ↗</button>`;
  }

  // ---------- plan (pestaña) ----------
  function pintarPlan() {
    const yo = P.yo || D.ali[D.linea] || null, rv = P.rv || rivalEn(D.linea);
    $("#plan-yo").innerHTML = yo ? `${img(yo)}<span>${esc(nom(yo))}<br><span class="fuente">tú · ${LN[D.linea]}</span></span>` : `<span class="img letra-img">?</span><span>Tu campeón</span>`;
    $("#plan-riv").innerHTML = rv ? `${img(rv)}<span>${esc(nom(rv))}<br><span class="fuente">rival · ${LN[D.linea]}</span></span>` : `<span class="img letra-img">?</span><span>Rival</span>`;
    const dd = yo && rv ? duelo(yo, rv, D.linea) : null;
    $(".duelo .vs").innerHTML = dd ? `<b class="${ventajaCls(dd)}">${ventajaTxt(dd)}</b>` : "VS";
    pintarGanar(yo);
    $("#plan-draft").innerHTML = P.yo || P.rv ? "" : planDraft();
    $("#plan").innerHTML = plan(yo, rv, D.linea);
  }

  // ---------- general ----------
  let vista = "draft";
  function todo() { pintarDraft(); enviarLetrero(); pintarBotonLetrero(); if (vista === "plan") pintarPlan(); if (vista === "camps") pintarCamps(); }
  function irA(v) {
    if (!["draft", "camps", "plan"].includes(v)) v = "draft";
    vista = v;
    document.querySelectorAll(".pestanas button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
    document.querySelectorAll(".vista").forEach((s) => (s.hidden = s.id !== "v-" + v));
    todo(); window.scrollTo(0, 0);
  }

  // mantener presionada una casilla de tu equipo: esa es tu línea (el toque normal elige campeón)
  let largo = null, trasLargo = 0;
  document.addEventListener("pointerdown", (ev) => {
    const b = ev.target.closest && ev.target.closest('[data-sel^="ali:"]'); if (!b) return;
    clearTimeout(largo && largo.t);
    largo = { x: ev.clientX, y: ev.clientY, t: setTimeout(() => {
      const l = b.dataset.sel.split(":")[1]; largo = null; trasLargo = Date.now();
      try { navigator.vibrate && navigator.vibrate(25); } catch (e) {}
      if (l !== D.linea) { D.linea = l; P = { yo: null, rv: null }; guardar(); todo(); }
      avisar(`★ Tu línea: ${LN[l]}`, 1300);
    }, 450) };
  }, true);
  const sinLargo = () => { if (largo) { clearTimeout(largo.t); largo = null; } };
  document.addEventListener("pointerup", sinLargo, true);
  document.addEventListener("pointercancel", sinLargo, true);
  document.addEventListener("pointermove", (ev) => { if (largo && Math.hypot(ev.clientX - largo.x, ev.clientY - largo.y) > 12) sinLargo(); }, true);
  document.addEventListener("contextmenu", (ev) => { if (ev.target.closest && ev.target.closest('[data-sel^="ali:"]')) ev.preventDefault(); }, true);
  // recuerda qué partes de "Cómo ganar" dejaste abiertas o cerradas
  document.addEventListener("toggle", (ev) => { const g = ev.target && ev.target.dataset && ev.target.dataset.g; if (g) GOPEN[g] = ev.target.open; }, true);
  $("#camps-q").addEventListener("input", (e) => { qC = e.target.value; pintarCamps(); });
  function cerrarPop() { const p = $("#pop"); if (p) p.hidden = true; }
  function abrirPop(el) {
    let p = $("#pop"); if (!p) { p = document.createElement("div"); p.id = "pop"; p.className = "pop"; document.body.appendChild(p); }
    const id = el.dataset.ic, det = el.dataset.id || "";
    p.innerHTML = `<b>${esc(id ? nom(id) : el.dataset.it)}</b>${det ? `<div>${esc(det)}</div>` : ""}${id ? `<button class="chico" data-ficha="${id}">Ver ficha</button>` : ""}`;
    p.hidden = false;
    const r = el.getBoundingClientRect(), w = p.offsetWidth, hh = p.offsetHeight;
    let top = r.bottom + 6; if (top + hh > innerHeight - 8) top = Math.max(8, r.top - hh - 6);
    p.style.top = top + "px"; p.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
  }
  addEventListener("scroll", cerrarPop, true);
  document.addEventListener("click", (ev) => {
    const t = ev.target;
    const q = (sel) => t.closest(sel);
    if (!q("#pop")) { const el = q("[data-it],[data-ic]"); if (el) { ev.preventDefault(); return abrirPop(el); } cerrarPop(); } else cerrarPop();
    let b;
    if ((b = q(".pestanas button"))) return irA(b.dataset.v);
    if ((b = q("[data-lrival]"))) { // cambiar la línea de un rival
      ev.stopPropagation();
      const i = +b.dataset.lrival, lr = lineasRivales(), act = D.rivL[i] || lr[i];
      const sig = LIN[(LIN.indexOf(act) + 1) % 5];
      const otro = D.rivL.indexOf(sig); if (otro >= 0) D.rivL[otro] = null;
      D.rivL[i] = sig; guardar(); return todo();
    }
    if ((b = q("[data-duda]"))) { abrirSelector({ tipo: "ban", i: D.bans.length, duda: +b.dataset.duda }); $("#sel-titulo").textContent = "¿Qué campeón es este ban?"; return; }
    if (Date.now() - trasLargo < 700 && q('[data-sel^="ali:"]')) return; // fue pulsación larga
    if ((b = q("[data-sel]"))) { const [tipo, v] = b.dataset.sel.split(":"); return abrirSelector(tipo === "ali" ? { tipo, l: v } : { tipo, i: +v }); }
    if ((b = q("[data-linea]"))) { D.linea = b.dataset.linea; P = { yo: null, rv: null }; guardar(); return todo(); }
    if ((b = q("[data-elegir]"))) { SEL = { tipo: "ali", l: D.linea }; return poner(b.dataset.elegir); }
    if ((b = q("[data-letra]"))) { letraSel = b.dataset.letra || null; return pintarSelector(); }
    if ((b = q("[data-filtro]"))) { filtroSel = b.dataset.filtro; letraSel = null; return pintarSelector(); }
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
    if ((b = q("[data-pool]"))) { // marcar o quitar de tus campeones
      const id = b.dataset.pool; alternarPool(id); todo();
      if (!$("#ficha").hidden && $("#ficha-caja").dataset.id === id) abrirFicha(id);
      return;
    }
    if ((b = q("[data-plan-con]"))) { P.yo = b.dataset.planCon; irA("plan"); return; }
    if ((b = q("[data-ficha]"))) return abrirFicha(b.dataset.ficha);
    if ((b = q("[data-cm]"))) { CM = b.dataset.cm; return pintarCamps(); }
    if ((b = q("[data-rc]"))) { rolC = b.dataset.rc || null; return pintarCamps(); }
    if (q("#plan-yo")) return abrirSelector({ tipo: "yo", l: D.linea });
    if (q("#plan-riv")) return abrirSelector({ tipo: "rv" });
    if ((b = q("#b-nuevo")) && D.ali[D.linea]) { // ya elegiste campeón: antes de vaciar, ¿cómo te fue?
      const f = $("#fin-partida"), pt = partidaDe(D);
      if (!f.hidden) { f.hidden = true; f.dataset.fin = ""; return todo(); }
      escribir("wr2-pendiente", null); $("#pendiente").innerHTML = ""; f.dataset.fin = "1";
      f.innerHTML = `<b>¿Cómo te fue con ${esc(nom(pt.yo))}${pt.rv ? " vs " + esc(nom(pt.rv)) : ""}?</b><span class="fuente">Se anota y se empieza un draft nuevo.</span>`
        + `<div class="fin-bot"><button class="gana" data-fin="1">✔ Gané</button><button class="pierde" data-fin="0">✖ Perdí</button><button data-fin="r" title="Vacía sin anotar: remake o partida que no cuenta">↺ Rehacer sin anotar</button><button data-fin="c">Cancelar</button></div>`;
      f.hidden = false; return;
    }
    if ((b = q("[data-fin]"))) {
      const f = $("#fin-partida"), v = b.dataset.fin; f.hidden = true; f.dataset.fin = "";
      if (v === "c") return;
      if (v === "1" || v === "0") { const pt = partidaDe(D); anotar(pt, v === "1"); }
      escribir("wr2-pendiente", null);
      const l = D.linea; D = nuevoDraft(); D.linea = l; P = { yo: null, rv: null }; guardar(); todo(); window.scrollTo(0, 0); return;
    }
    if ((b = q("#b-nuevo"))) { // dos toques: funciona igual en la app y en la burbuja (sin ventanas de confirmación)
      if (!b.classList.contains("confirmar")) { b.classList.add("confirmar"); b.textContent = "¿Borrar?"; clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove("confirmar"); b.textContent = "↺"; }, 3000); return; }
      clearTimeout(b._t); b.classList.remove("confirmar"); b.textContent = "↺";
      pendiente(D); const l = D.linea; D = nuevoDraft(); D.linea = l; P = { yo: null, rv: null }; guardar(); todo(); window.scrollTo(0, 0); return;
    }
    if ((b = q("[data-res]"))) {
      const pd = leer("wr2-pendiente", null);
      if (pd && b.dataset.res !== "x") anotar(pd, b.dataset.res === "1");
      escribir("wr2-pendiente", null); return todo();
    }
    if ((b = q("[data-micounter]"))) {
      const k = b.dataset.micounter, m = miCounters(); if (m[k]) delete m[k]; else m[k] = Date.now(); escribir("wr2-counters", m);
      const [, yo, rv] = k.split(":"); avisar(m[k] ? `⚠ Anotado: ${nom(rv)} te hace counter con ${nom(yo)}. No te lo recomendaré contra él y a ciegas pesará como riesgo.` : "Quitado de tus counters", 2600); return todo();
    }
    if ((b = q("[data-eb]"))) { accionEditorBuild(b); return; }
    if (t.id === "ed-build") { t.hidden = true; EB = null; return; }
    if ((b = q("[data-ebuild]"))) { abrirEditorBuild(b.dataset.ebuild, b.dataset.l); return; }
    if ((b = q("[data-web]"))) { const u = b.dataset.web; try { if (AND() && AND().abrirWeb) AND().abrirWeb(u); else window.open(u, "_blank", "noopener"); } catch (e) {} return; }
    if ((b = q("[data-banear]"))) { const id = b.dataset.banear; quitarDeTodo(id); D.bans.push(id); guardar(); return todo(); }
    if (q("#b-letrero")) { const on = !leer("wr2-letrero", true); escribir("wr2-letrero", on); pintarBotonLetrero(); enviarLetrero(); avisar(on ? "💬 Letrero de consejos activado" : "💬 Letrero apagado", 1600); return; }
    if (q("#b-opaco")) return ponerOpaco(+(document.documentElement.dataset.op || 0) + 1, true);
    if (q("#b-tema")) return ponerTema(document.documentElement.dataset.tema === "noche" ? "grafito" : "noche");
    if (q("#b-efectos")) return ponerEfectos(document.documentElement.dataset.efectos === "no");
    if (q("#b-tam")) { const n = ((+leer("wr2-tam", 0) || 0) + 1) % 3; escribir("wr2-tam", n); try { AND() && AND().tamPanel && AND().tamPanel(n); } catch (e) {} ponerVentana(); return; }
    if (q("#b-lateral")) { const on = leer("wr2-lateral", true) === false; escribir("wr2-lateral", on); try { AND() && AND().burbujaLateral && AND().burbujaLateral(on); } catch (e) {} ponerVentana(); return; }
    if (q("#b-ajustes")) { $("#ajustes").hidden = false; pintarBotonLetrero(); ponerVentana(); const act = !!(AND() && AND().buscarActualizacion); $("#caja-act").hidden = !act; if (act) { pintarAct(); buscarAct(); } return; }
    if (q("[data-cerrar-ajustes]") || t.id === "ajustes") { $("#ajustes").hidden = true; return; }
    if (q("#b-buscar-act")) return buscarAct();
    if (q("#b-actualizar") || q("#b-act-ya")) return actualizarYa();
    if (q("#b-burbuja")) { try { const on = !(AND().burbujaActiva && AND().burbujaActiva()); AND().burbuja(on); setTimeout(pintarBurbuja, 600); } catch (e) {} return; }
  });
  function pintarBurbuja() {
    const b = $("#b-burbuja");
    if (MINI || !AND() || !AND().burbuja) { b.hidden = true; return; }
    b.hidden = false;
    let on = false; try { on = AND().burbujaActiva && AND().burbujaActiva(); } catch (e) {}
    b.classList.toggle("on", !!on); b.title = on ? "Quitar burbuja" : "Abrir burbuja";
  }

  // ---------- lectura del draft (grabación en vivo de la APK) ----------
  function avisar(t, ms) {
    document.querySelectorAll(".toast.largo").forEach((x) => x.remove());
    const d = document.createElement("div"); d.className = "toast largo"; d.textContent = t; document.body.appendChild(d);
    setTimeout(() => d.remove(), ms || 4200);
  }
  const limpio = (t) => sinAc(t).replace(/[^a-z]/g, "");
  const NOMLIMPIO = IDS.map((id) => [id, [...new Set([limpio(nom(id)), limpio(EST[id] && EST[id].n), limpio(id)].filter(Boolean))]]);
  function lev(a, b) {
    const f = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = f[0]; f[0] = i;
      for (let j = 1; j <= b.length; j++) { const t = f[j]; f[j] = Math.min(f[j] + 1, f[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
    }
    return f[b.length];
  }
  function porNombre(t, sinPrefijo) { // nombre leído en la captura → campeón (tolera 1-2 letras mal leídas)
    const q = limpio(t); if (q.length < 2) return null; // Vi tiene 2 letras
    let mejor = null, md = 9;
    for (const [id, ns] of NOMLIMPIO) for (const n of ns) {
      if (n === q) return id;
      if (Math.abs(n.length - q.length) > 2) continue;
      const d = lev(n, q); if (d < md) { md = d; mejor = id; }
    }
    if (md <= (q.length >= 7 ? 2 : q.length >= 5 ? 1 : 0)) return mejor;
    // a veces el juego pone un emblema delante del nombre (maestría) y se lee como letras sueltas: "ECAITLYN"
    if (!sinPrefijo && q.length >= 5) for (let i = 1; i <= 3 && q.length - i >= 3; i++) { const r = porNombre(q.slice(i), true); if (r) return r; }
    return null;
  }
  // Cada captura de la MISMA partida completa el draft (no lo borra): lo que no se ve o está tapado se conserva,
  // y la línea de cada fila se recuerda de capturas anteriores (al elegir, el juego cambia la línea por el nombre).
  // la partida que termina: si elegiste campeón, luego se pregunta si ganaste
  function partidaDe(viejo) {
    const yo = viejo && viejo.ali && viejo.ali[viejo.linea];
    if (!yo) return null;
    let rv = null; try { const m = lineasRivales(); for (const i in m) if (m[i] === viejo.linea) rv = viejo.riv[i]; } catch (e) {}
    return { t: Date.now(), l: viejo.linea, yo, rv };
  }
  function pendiente(viejo) {
    const pt = partidaDe(viejo); if (!pt) return;
    const h = hist(), u = h[h.length - 1];
    if (u && u.yo === pt.yo && (u.rv || null) === (pt.rv || null) && Date.now() - u.t < 3 * 3600e3) return; // esa partida ya se anotó
    pt.t = Date.now(); escribir("wr2-pendiente", pt);
  }
  function anotar(pt, gano) {
    const hs = hist(); hs.push({ t: Date.now(), l: pt.l, yo: pt.yo, rv: pt.rv || null, gano }); escribir("wr2-hist", hs.slice(-300));
    avisar(gano ? "✔ Anotado: ganaste con " + nom(pt.yo) : "✖ Anotado: perdiste con " + nom(pt.yo), 1800);
  }
  // fase de preparación (después de la selección): arriba se ven los 10 campeones elegidos, sin bans ni filas.
  // Solo se completa lo que faltaba (el último en elegir suele quedar fuera de la selección): nunca se borra nada
  function aplicarPrep(r) {
    const a = r.picksA.filter(Boolean), rv = r.picksR.filter(Boolean), enDraft = usados();
    const misma = [...a, ...rv].some((id) => enDraft.has(id)) || Date.now() - ((D.cap && D.cap.t) || 0) < 8 * 60e3;
    const nd = misma ? JSON.parse(JSON.stringify(D)) : Object.assign(nuevoDraft(), { linea: D.linea });
    const puestos = () => new Set([...Object.values(nd.ali), ...nd.riv].filter(Boolean));
    let nuevos = 0;
    // aliado que faltaba: a la línea libre donde más se juega (las demás ya están ocupadas por los que se vieron elegir)
    for (const id of a) {
      if (puestos().has(id)) continue;
      const libres = LIN.filter((l) => !nd.ali[l]).sort((x, y) => pr(id, y) - pr(id, x));
      if (!libres.length) break;
      nd.ali[libres[0]] = id; nuevos++;
    }
    for (const id of rv) {
      if (puestos().has(id)) continue;
      const k = nd.riv.findIndex((x) => !x);
      if (k < 0) break;
      nd.riv[k] = id; nuevos++;
    }
    nd.bans = (nd.bans || []).filter((id) => !puestos().has(id));
    nd.cap = Object.assign({ roles: {}, aliK: {}, yoK: -1 }, misma ? D.cap : {}, { t: Date.now(), prepT: Date.now() });
    const n = { b: nd.bans.length, a: Object.keys(nd.ali).filter((l) => nd.ali[l]).length, r: nd.riv.filter(Boolean).length, nuevos: a.length + rv.length, tapados: 0, prep: nuevos };
    return { nd, n, yo: a.length + rv.length >= 3, misma };
  }
  // nombres de jugador leídos: el lector se equivoca en 1-3 letras o corta el principio ("MOONLORD", "MCX)NLORD", "NLORD")
  const normJ = (t) => sinAc(String(t || "")).replace(/[^a-z0-9]/g, "");
  function simJ(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (Math.min(a.length, b.length) >= 4 && (a.includes(b) || b.includes(a))) return 0.8;
    return 1 - lev(a, b) / Math.max(a.length, b.length);
  }
  const mejorDe = (o, min) => { let m = null, v = min; for (const k in o || {}) if (o[k] >= v) { v = o[k]; m = k; } return m; };
  // un texto que no es un nombre de jugador (avisos del juego como "Tasa de victorias de 8…")
  const pareceJugador = (t) => { t = String(t || "").trim(); return t.length >= 3 && t.length <= 20 && (t.match(/\s/g) || []).length <= 1 && !/\.\.\.|…|victoria|tasa|jugador/i.test(t); };
  function aplicarLectura(r, vivo) {
    if (r.prep) return aplicarPrep(r);
    const prev = D.cap || { t: 0, roles: {}, aliK: {}, yoK: -1 }, antes = usados();
    // después de elegir viene la preparación: en vivo, una imagen sin el título de la selección no se toma como selección
    // (si el título de la preparación se leyó mal, sus círculos de skins se confundían con otros campeones)
    if (vivo && r.fase !== "eleccion" && prev.prepT && Date.now() - prev.prepT < 180e3) {
      const nd = JSON.parse(JSON.stringify(D));
      return { nd, n: { b: nd.bans.length, a: Object.keys(nd.ali).length, r: nd.riv.filter(Boolean).length, nuevos: 0, tapados: 0 }, yo: false, misma: true };
    }
    // campeón de la fila: por su nombre escrito (seguro) o por la imagen
    const campeon = (x) => { const t = (x.textos || []).map((t) => porNombre(t)).find(Boolean); return t ? [t, true] : [x.id || null, false]; };
    const mano = Object.assign({}, D.mano || {}), quitados = new Set(D.quitados || []);
    // casilla vacía: el juego escribe la línea ("CARRIL CENTRAL") hasta que eliges; al elegir la cambia por el nombre del campeón
    // si en la fila hay un texto que no es la línea, el juego ya puso el nombre del campeón (aunque se lea mal por el emblema)
    const conNombre = (x) => (x.textos || []).some((t) => !WR_CAPTURA.rolDe(t) && limpio(t).length >= 3);
    const vacia = (x) => !(x.textos || []).map((t) => porNombre(t)).some(Boolean) && (!!x.vacio || (!!x.rolTexto && !conNombre(x) && (!x.id || x.s < 0.85)));
    const filas = r.ali.map((x, k) => { const v = vacia(x); let [id, txt] = v ? [null, false] : campeon(x); if (quitados.has(id)) id = null; return { k, id, txt, rol: x.rol, tapado: x.tapado, vacia: v }; });
    const rivs = r.riv.map(campeon), bans = [...r.bansA, ...r.bansR].map((x) => x.id).filter(Boolean);
    const vistos = [...filas.map((f) => f.id), ...rivs.map((x) => x[0]), ...bans].filter(Boolean);
    // ¿es la misma partida? lo más seguro son los nombres de tus compañeros (debajo de cada campeón): si se leen
    // al menos 2 y ninguno coincide con los de antes, es otra selección (por ejemplo, alguien abandonó y se armó otra)
    const propios = new Set(leer("wr2-yo-nombres", []));
    const jugT = (r.jugadores || []).map((t) => (pareceJugador(t) ? t : null));
    const nomF = jugT.map(normJ);
    const conNombres0 = vivo !== undefined && nomF.filter((x) => x.length >= 3).length >= 3;
    if (vivo === undefined && r.yo >= 0 && normJ(jugT[r.yo]).length >= 3) { // una captura suelta: la fila dorada es lo único que hay
      propios.add(normJ(jugT[r.yo]));
      try { localStorage.setItem("wr2-yo-nombres", JSON.stringify([...propios].slice(-5))); } catch (e) {}
    }
    const jug = nomF.filter((x, k) => k !== r.yo && x.length >= 3 && !propios.has(x));
    const igualJ = (a, b) => a === b || (a.length >= 5 && Math.abs(a.length - b.length) <= 1 && lev(a, b) <= 1);
    const prevJ = [...(prev.jug || []), ...(prev.pj || []).map((p) => p.n)];
    const comunes = jug.filter((j) => prevJ.some((q) => igualJ(q, j) || simJ(q, j) >= 0.75)).length;
    let misma = jug.length >= 2 && prevJ.length >= 2 ? comunes >= 1 : vistos.some((id) => antes.has(id)) || Date.now() - prev.t < 8 * 60e3;
    // en vivo, una sola imagen que parece de otra partida (nombres mal leídos) no borra el draft: tiene que repetirse
    if (vivo && !misma && !prev.otra && Date.now() - prev.t < 60e3) {
      const nd = JSON.parse(JSON.stringify(D)); nd.cap = Object.assign({}, prev, { otra: true });
      return { nd, n: { b: nd.bans.length, a: Object.keys(nd.ali).length, r: nd.riv.filter(Boolean).length, nuevos: 0, tapados: 0 }, yo: false, misma: true };
    }
    // con pocos nombres legibles en esta imagen se sigue por jugador igual (las filas se reconocen por su campeón)
    const conNombres = conNombres0 || (vivo !== undefined && misma && !!(prev.pj && prev.pj.length));
    const nd = nuevoDraft(); nd.linea = D.linea;
    if (misma) nd.rivL = D.rivL.slice();
    let roles = {}, yoK = -1, yoL = null, pj = null;
    const ausentes = new Set(); // campeones de jugadores que esta vez no se vieron (tapados o con el nombre ilegible)
    if (conNombres) {
      // tu equipo se sigue por NOMBRE de jugador: durante la selección las filas cambian de orden, los nombres no.
      // Cada jugador junta lo que se le ha visto (línea, campeón, fila dorada) y vale lo que viene mostrando, no una sola imagen
      pj = (misma && prev.pj ? prev.pj : []).map((p) => ({ n: p.n, r: Object.assign({}, p.r), c: Object.assign({}, p.c), yo: p.yo || 0, v: p.v || 0 }));
      const pDe = {}, ocupado = new Set(), pares = [];
      nomF.forEach((n, k) => { if (n.length >= 3) pj.forEach((p, i) => { const s = simJ(n, p.n); if (s >= 0.6) pares.push([s, k, i]); }); });
      pares.sort((a, b) => b[0] - a[0]);
      for (const [, k, i] of pares) if (pDe[k] == null && !ocupado.has(i)) { pDe[k] = i; ocupado.add(i); }
      // fila con el nombre ilegible: se reconoce por el campeón que ya tenía su jugador
      filas.forEach((f) => { if (pDe[f.k] != null || !f.id) return; const i = pj.findIndex((p, j) => !ocupado.has(j) && mejorDe(p.c, 1.5) === f.id); if (i >= 0) { pDe[f.k] = i; ocupado.add(i); } });
      nomF.forEach((n, k) => {
        if (pDe[k] != null || n.length < 3) return;
        if (pj.length >= 5) { // ya están los 5: un nombre nuevo solo reemplaza a uno que casi no se ha visto (lectura mala)
          const j = pj.findIndex((p, j) => !ocupado.has(j) && p.v <= 2);
          if (j < 0) return;
          pj[j] = { n, r: {}, c: {}, yo: 0, v: 0 }; pDe[k] = j; ocupado.add(j); return;
        }
        pj.push({ n, r: {}, c: {}, yo: 0, v: 0 }); pDe[k] = pj.length - 1; ocupado.add(pj.length - 1);
      });
      for (const f of filas) {
        const p = pj[pDe[f.k]]; if (!p) continue;
        p.v++;
        if (f.rol) { for (const l in p.r) p.r[l] *= 0.7; p.r[f.rol] = (p.r[f.rol] || 0) + 1; }
        if (f.id) { for (const c in p.c) p.c[c] *= 0.6; p.c[f.id] = (p.c[f.id] || 0) + (vivo && !f.txt ? 1 : 2); }
        else if (f.vacia) for (const c in p.c) p.c[c] *= vivo ? 0.75 : 0.4; // un elegido no vuelve a vacío por una imagen
        if (r.yo === f.k) p.yo++;
      }
      pj.forEach((p, i) => { if (!ocupado.has(i)) { const c = mejorDe(p.c, 1.5); if (c && !quitados.has(c)) ausentes.add(c); } });
      // en vivo un campeón cuenta cuando se ve en dos imágenes (o con su nombre escrito): una imagen mala no cambia nada
      for (const f of filas) {
        const p = pj[pDe[f.k]];
        if (!p) { if (vivo && !f.txt) f.id = null; continue; }
        f.id = mejorDe(p.c, 1.5); if (quitados.has(f.id)) f.id = null;
        f.rolJ = mejorDe(p.r, 0.9);
      }
      // dos jugadores con la misma línea (se la cambiaron): se la queda el que más la ha mostrado últimamente
      const porL = {};
      filas.forEach((f) => { if (!f.rolJ) return; const s = pj[pDe[f.k]].r[f.rolJ]; if (!porL[f.rolJ] || s > porL[f.rolJ][1]) porL[f.rolJ] = [f.k, s]; });
      for (const l in porL) roles[porL[l][0]] = l;
      // tú: el jugador con más imágenes con el texto dorado (y tu nombre de otras partidas ayuda)
      const propio = (n) => [...propios].some((q) => simJ(q, n) >= 0.8);
      let yoI = -1, yv = 0.5;
      pj.forEach((p, i) => { const v = p.yo + (propio(p.n) ? 2 : 0); if (v > yv) { yv = v; yoI = i; } });
      if (yoI >= 0) {
        for (const k in pDe) if (pDe[k] === yoI) yoK = +k;
        yoL = mejorDe(pj[yoI].r, 0.9);
        const otros = pj.filter((p, i) => i !== yoI).map((p) => p.yo);
        if (pj[yoI].yo >= 3 && pj[yoI].yo >= 2 + Math.max(0, ...otros) && !propios.has(pj[yoI].n)) { // seguro: se recuerda tu nombre
          propios.add(pj[yoI].n);
          try { localStorage.setItem("wr2-yo-nombres", JSON.stringify([...propios].slice(-5))); } catch (e) {}
        }
      }
    } else {
      roles = Object.assign({}, misma ? prev.roles : {});
      // la línea vista en ESTA captura manda: si otra fila tenía esa línea de antes (cambiaron de posición), la pierde
      filas.forEach((f) => { if (!f.rol) return; for (const k2 in roles) if (+k2 !== f.k && roles[k2] === f.rol && !filas[k2].rol) delete roles[k2]; roles[f.k] = f.rol; });
      filas.forEach((f) => { if (!f.id && !f.vacia && misma && prev.aliK[f.k] && !quitados.has(prev.aliK[f.k])) f.id = prev.aliK[f.k]; });
      yoK = r.yo >= 0 ? r.yo : misma && prev.yoK >= 0 ? prev.yoK : -1;
    }
    // lo que pusiste a mano en una línea también fija la línea de su fila (y se recuerda para las siguientes capturas)
    if (misma) for (const l in mano) {
      if (!mano[l] || D.ali[l] !== mano[l]) continue;
      const f = filas.find((x) => x.id === mano[l]);
      if (!f) continue;
      for (const k2 in roles) if (roles[k2] === l) delete roles[k2];
      roles[f.k] = l;
    }
    const fijas = Object.assign({}, roles);
    if (yoK < 0 && yoL && !Object.values(fijas).includes(yoL)) nd.linea = yoL; // tu fila no se vio esta vez, pero se sabe tu línea
    if (yoK >= 0) {
      if (fijas[yoK]) nd.linea = fijas[yoK];
      else if (!Object.values(fijas).includes(nd.linea)) fijas[yoK] = nd.linea; // ya elegiste: sigues en tu línea
    }
    // aliados que eligieron sin que se haya visto su línea: se reparte por lo que más se juega en cada una
    // primero cada campeón conserva la línea que ya tenía en la captura anterior (no se reordenan al aparecer otros)
    const asig = misma ? prev.asig || {} : {};
    filas.forEach((f) => { const l = f.id && fijas[f.k] == null && asig[f.id]; if (l && !Object.values(fijas).includes(l)) fijas[f.k] = l; });
    const libres = LIN.filter((l) => !Object.values(fijas).includes(l)), sinL = filas.filter((f) => f.id && fijas[f.k] == null);
    let mejor = null, mp = -1e9;
    (function perm(k, usado, acc, sc) {
      if (k === sinL.length) { if (sc > mp) { mp = sc; mejor = acc.slice(); } return; }
      for (const l of libres) { if (usado.has(l)) continue; usado.add(l); acc.push(l); perm(k + 1, usado, acc, sc + Math.log(pr(sinL[k].id, l) + 0.05)); acc.pop(); usado.delete(l); }
    })(0, new Set(), [], 0);
    sinL.forEach((f, i) => { if (mejor && mejor[i]) fijas[f.k] = mejor[i]; });
    if (yoK >= 0 && fijas[yoK]) nd.linea = fijas[yoK];
    const puestos = new Set(), aliK = {};
    if (misma) for (const l in mano) if (mano[l] && D.ali[l] === mano[l]) { nd.ali[l] = mano[l]; puestos.add(mano[l]); } else delete mano[l];
    filas.forEach((f) => { if (f.id && fijas[f.k] && !nd.ali[fijas[f.k]] && !puestos.has(f.id)) { nd.ali[fijas[f.k]] = f.id; aliK[f.k] = f.id; puestos.add(f.id); } });
    // lo que no se vio esta vez se conserva (si se sigue por nombre, solo lo de jugadores que no se vieron)
    if (misma) for (const l of LIN) { const id = D.ali[l]; if (id && !nd.ali[l] && !puestos.has(id) && (!conNombres || ausentes.has(id))) { nd.ali[l] = id; puestos.add(id); } }
    // rivales y bans: en vivo, uno nuevo cuenta cuando se ve en dos imágenes seguidas (o con su nombre escrito)
    const rvAnt = (misma && prev.rv) || [], blAnt = new Set((misma && prev.bl) || []);
    nd.riv = rivs.map(([id, txt], k) => {
      const ant = misma ? D.riv[k] : null;
      if (vivo && id && id !== ant && !txt && rvAnt[k] !== id) id = ant;
      id = id || ant;
      if (!id || puestos.has(id)) return null; puestos.add(id); return id;
    });
    const bansOk = bans.filter((id) => !vivo || blAnt.has(id) || (misma && D.bans.includes(id)));
    nd.bans = [...new Set([...bansOk, ...(misma ? D.bans : [])])].filter((id) => !puestos.has(id));
    const asigN = {}; for (const l of LIN) if (nd.ali[l]) asigN[nd.ali[l]] = l;
    nd.cap = { t: Date.now(), roles, aliK, yoK, asig: asigN, jug: [...new Set([...(misma ? prev.jug || [] : []), ...jug])].slice(-8), rv: rivs.map((x) => x[0]), bl: bans };
    if (misma && prev.prepT) nd.cap.prepT = prev.prepT;
    if (pj) nd.cap.pj = pj;
    if (misma) { nd.mano = mano; nd.quitados = [...quitados]; }
    nd.banDudas = [...r.bansA, ...r.bansR].filter((x) => !x.id && x.recorte).map((x) => x.recorte).slice(0, Math.max(0, 10 - nd.bans.length));
    const n = { b: nd.bans.length, a: Object.keys(nd.ali).length, r: nd.riv.filter(Boolean).length, nuevos: vistos.length, tapados: filas.filter((f) => f.tapado).length + r.riv.filter((x) => x.tapado).length };
    return { nd, n, yo: r.yo >= 0 || yoK >= 0, misma };
  }
  // banco de pruebas (solo en la PC de desarrollo): lee una captura con un draft vacío y devuelve lo leído
  if (location.hostname === "localhost") window.WR_PRUEBA = {
    async leer(im, lineas, tapa) {
      const res = await window.WR_CAPTURA.analizar(im, { ids: IDS, url: (id) => "icons/campeones/" + id + ".jpg", lineas: lineas || [], tapa: tapa || [], nombre: porNombre, aprender: false });
      const antes = D; D = nuevoDraft(); D.cap = { t: 0, roles: {}, aliK: {}, yoK: -1 };
      try { const { nd } = aplicarLectura(res, false); return { res, nd }; } finally { D = antes; }
    },
    // como la lectura en vivo: cada cuadro se aplica sobre el draft que dejó el anterior
    reiniciar() { D = nuevoDraft(); D.cap = { t: 0, roles: {}, aliK: {}, yoK: -1 }; P = { yo: null, rv: null }; },
    async vivo(im, lineas, tapa) {
      const res = await window.WR_CAPTURA.analizar(im, { ids: IDS, url: (id) => "icons/campeones/" + id + ".jpg", lineas: lineas || [], tapa: tapa || [], nombre: porNombre, vivo: true });
      const { nd } = aplicarLectura(res, true); D = nd;
      return { res, ali: Object.assign({}, D.ali), linea: D.linea, riv: D.riv.slice(), rivL: lineasRivales(), bans: D.bans.slice() };
    },
    porNombre, nombres: () => Object.fromEntries(NOMLIMPIO.flatMap(([id, ns]) => ns.map((n) => [n, id]))),
  };
  // lectura en vivo del draft (la APK graba la pantalla solo durante la selección y manda una imagen cada pocos segundos)
  let vivoOcupado = false, vivoAvisado = false, vivoSig = null;
  const firmaDraft = (d) => JSON.stringify([d.ali, d.riv, d.bans, d.linea]);
  function analizarCaptura(r) { if (r && r.vivo) analizarVivo(r); } // solo la grabación en vivo manda imágenes
  function analizarVivo(r) {
    if (!r.img) return;
    if (vivoOcupado) { vivoSig = r; return; } // la anterior aún se está leyendo: se guarda la más nueva y se lee al terminar
    vivoOcupado = true;
    const listo = () => { vivoOcupado = false; const sig = vivoSig; vivoSig = null; if (sig) setTimeout(() => analizarVivo(sig), 0); };
    const im = new Image();
    im.onerror = listo;
    im.onload = () => {
      window.WR_CAPTURA.analizar(im, { ids: IDS, url: (id) => "icons/campeones/" + id + ".jpg", lineas: r.lineas || [], tapa: r.tapa || [], nombre: porNombre, vivo: true }).then((res) => {
        recargar();
        const { nd, misma } = aplicarLectura(res, true);
        // la APK ya comprobó que es la selección: cualquier cosa leída cuenta (y un draft de otra partida se limpia)
        const cambio = firmaDraft(nd) !== firmaDraft(D) || !misma;
        if (!cambio) { D.cap = nd.cap; guardar(); return listo(); } // nada nuevo: solo se recuerda la lectura
        pendiente(D); D = nd; P = { yo: null, rv: null }; guardar(); todo();
        if (!vivoAvisado) { vivoAvisado = true; const t = "🔴 En vivo: leyendo el draft. El draft y el letrero se actualizan solos."; avisar(t, 4000); try { AND().globo(t, "[]"); } catch (e) {} }
        listo();
      }).catch(listo);
    };
    im.src = r.img;
  }
  // la APK avisa cuando la lectura en vivo empieza o se apaga
  window.WR_VIVO = {
    estado(on, msg) {
      $("#b-vivo").classList.toggle("on", !!on);
      $("#b-vivo").title = on ? "En vivo: leyendo el draft (toca para apagar)" : "Leer el draft en vivo (se apaga sola al empezar la partida)";
      if (!on) vivoAvisado = false;
      if (msg) { avisar(msg, 5000); try { AND().globo(msg, "[]"); } catch (e) {} }
    },
  };
  const vivoNativo = () => !!(AND() && typeof AND().enVivo === "function");
  $("#b-vivo").hidden = !vivoNativo();
  const syncVivo = () => { try { if (vivoNativo()) { const on = !!AND().enVivoActivo(); if (on !== $("#b-vivo").classList.contains("on")) window.WR_VIVO.estado(on); } } catch (e) {} };
  syncVivo(); document.addEventListener("visibilitychange", () => { if (!document.hidden) syncVivo(); });
  $("#b-vivo").addEventListener("click", () => { try { AND().enVivo(!$("#b-vivo").classList.contains("on")); } catch (e) {} });
  window.WR_AUTO = { resultado(txt) { let r = txt; if (typeof txt === "string") { try { r = JSON.parse(txt); } catch (e) { r = null; } } analizarCaptura(r); } };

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
  window.WR_LETRERO = { apagar() { escribir("wr2-letrero", false); pintarBotonLetrero(); enviarLetrero(); } };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { recargar(); todo(); pintarBurbuja(); } });
  // página nueva publicada: la app guarda la anterior en memoria o en caché; si cambió, recarga (una vez por versión)
  function revisarWeb() {
    const m = document.querySelector('meta[name="wr-ver"]'), mia = m && m.content;
    if (!mia || mia.startsWith("__") || !/^https?:/.test(location.protocol)) return;
    fetch("ver-web.txt?t=" + Date.now(), { cache: "no-store" }).then((r) => (r.ok ? r.text() : "")).then((t) => {
      t = t.trim();
      if (!/^[0-9a-f]{10}$/.test(t) || t === mia) return;
      try { if (sessionStorage.getItem("wr2-recargada") === t) return; sessionStorage.setItem("wr2-recargada", t); } catch (e) {}
      location.replace(location.pathname + "?v=" + t + location.hash);
    }).catch(() => {});
  }
  revisarWeb();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) revisarWeb(); });
  if ("serviceWorker" in navigator && location.protocol === "https:" && !AND()) navigator.serviceWorker.register("sw.js").catch(() => {});
  pintarBurbuja();
  // en la app (no en la burbuja): ajustes y revisión de versión nueva al abrir (como mucho cada 3 horas)
  if (!MINI && AND() && AND().buscarActualizacion) {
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
