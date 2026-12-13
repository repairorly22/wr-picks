// Simulador (Ajustes → Simulador): enfrenta dos campeones y reproduce la pelea paso a paso.
//  - Línea (7 min): estilos de juego, oro, experiencia, kills, torres, vuelta a base y Destello con enfriamiento.
//  - All-in / Intercambio: un duelo corto con el nivel y los objetos elegidos a mano.
(function () {
  "use strict";
  const R = window.RECO, M = window.MOTOR, UI = window.UI;
  const $ = (s) => document.querySelector(s);
  const E = () => window.ESTADISTICAS;
  const ORIGEN = { hab: "habilidad", aa: "básico", pas: "pasiva", obj: "objeto", runa: "runa", hech: "hechizo", torre: "torre" };
  const TIPO = { f: "físico", m: "mágico", v: "verdadero" };
  const MODO = { farm: "farmea", trade: "intercambia", allin: "all-in", retirada: "se retira", huida: "huye", recall: "volviendo a base", base: "en base" };
  const SUM = { Flash: ["D", "Destello"], Ignite: ["I", "Ignición"], Ghost: ["F", "Fantasmal"], Exhaust: ["Ex", "Extenuación"], Barrier: ["B", "Barrera"],
    Heal: ["C", "Curar"], Teleport: ["T", "Teleportar"], Cleanse: ["L", "Limpiar"], Smite: ["G", "Golpe"] };
  const SUM_ES = { Flash: "Destello", Ignite: "Ignición", Ghost: "Fantasmal", Exhaust: "Extenuación", Barrier: "Barrera" };

  // ---------- estado (se guarda en el móvil) ----------
  function porDefecto(id, nivel, estilo) {
    const c = E().campeones[id], B = (window.BUILDS || {})[id];
    let objs = (c.objs || []).slice();
    for (const o of (B && B.final) || []) if (objs.length < 5 && E().objetos[o] && !M.BOTAS.has(o) && !objs.includes(o)) objs.push(o);
    // con "Mis builds" se parte de mi build
    const mia = window.MODS && window.MODS.build(id);
    let botas = c.botas;
    if (mia) { botas = mia.find((o) => o && M.BOTAS.has(o)) || null; objs = mia.filter((o) => o && !M.BOTAS.has(o)); }
    nivel = nivel || 9;
    // objetos típicos según el nivel: 1 hacia el nivel 5-6, 2 hacia el 9, 3 hacia el 12...
    const n = nivel < 4 ? 0 : nivel < 7 ? 1 : nivel < 10 ? 2 : nivel < 13 ? 3 : nivel < 15 ? 4 : 5;
    return { id, nivel, objs: n ? [botas].concat(objs.slice(0, n)) : [], todos: [botas].concat(objs), estilo: estilo || "" };
  }
  let st = (() => { try { return JSON.parse(localStorage.getItem("wr-sim") || "null"); } catch (e) { return null; } })();
  if (!st || !E().campeones[st.A && st.A.id] || !E().campeones[st.B && st.B.id]) st = { A: porDefecto("gnar"), B: porDefecto("darius"), modo: "linea" };
  if (!st.v2) { st.modo = "linea"; st.v2 = true; } // la línea pasa a ser el modo principal
  for (const k of ["A", "B"]) { if (st[k].estilo == null) st[k].estilo = ""; if (!st[k].todos) st[k].todos = porDefecto(st[k].id).todos; }
  const guardar = () => { try { localStorage.setItem("wr-sim", JSON.stringify(st)); } catch (e) {} };
  const linea = () => st.modo === "linea";
  // en la línea los objetos son el orden de compra: botas + hasta 5 objetos
  const objsDe = (s) => (linea() ? s.todos : s.objs);

  // 6 casillas con iconos: botas + 5 objetos; al tocar se abre el selector por categorías
  function ranuras(k, objs) {
    const c = [0, 1, 2, 3, 4, 5].map((i) => {
      const n = objs[i];
      return `<button class="ranura${n ? " llena" : ""}${i === 0 ? " botas" : ""}" data-k="${k}" data-acc="obj" data-i="${i}" title="${n ? UI.objN(n) : ""}">${n ? window.SELOBJ.imgObj(n) : i === 0 ? "👢" : "+"}</button>`;
    }).join("");
    const nombres = objs.filter(Boolean).map(UI.objN).join(" · ");
    return `<div class="ranuras">${c}</div><div class="ranuras-nom">${nombres || "Sin objetos"}</div>`;
  }
  function lado(k) {
    const s = st[k], c = E().campeones[s.id], objs = objsDe(s);
    const niveles = Array.from({ length: 15 }, (_, i) => `<option${i + 1 === s.nivel ? " selected" : ""}>${i + 1}</option>`).join("");
    const def = M.estiloDefecto(s.id);
    const estilos = `<option value="">Por defecto: ${M.ESTILOS[def].n}</option>` +
      Object.keys(M.ESTILOS).map((e) => `<option value="${e}"${e === s.estilo ? " selected" : ""}>${M.ESTILOS[e].n}</option>`).join("");
    return `<div class="sim-cab ${k === "B" ? "riv" : ""}">
        <button class="sim-camp" data-k="${k}" data-acc="elegir">${UI.img(s.id)}</button>
        <div><b>${c.n}</b><span>${c.rol || ""}</span></div>
        <label class="sim-nivel">Nv <select data-k="${k}" data-campo="nivel">${niveles}</select></label>
      </div>
      <label class="sim-estilo">Estilo <select data-k="${k}" data-campo="estilo">${estilos}</select></label>
      ${ranuras(k, objs)}
      <div class="sim-acc"><button class="btn-mini" data-k="${k}" data-acc="rec">Build recomendada</button><button class="btn-mini" data-k="${k}" data-acc="nada">Sin objetos</button></div>`;
  }
  function pintar() {
    $("#sim-A").innerHTML = lado("A");
    $("#sim-B").innerHTML = lado("B");
    $("#sim-lados").classList.toggle("linea", linea());
    document.querySelectorAll("#sim-modo button").forEach((b) => b.classList.toggle("on", b.dataset.m === st.modo));
    $("#sim-nota-modo").textContent = linea()
      ? "Unos 7 minutos de línea desde el nivel 1: suben de nivel con la experiencia y compran los objetos en este orden (primero el objeto 1, luego las botas) al volver a base. Cada uno juega con su estilo."
      : st.modo === "allin" ? "Pelea a muerte de 10 s, con los dos a vida completa, el nivel y los objetos elegidos." : "Intercambio corto de 3.5 s: cada uno suelta su combo y se separan.";
  }

  for (const s of ["#sim-A", "#sim-B"]) {
    $(s).addEventListener("change", (ev) => {
      const el = ev.target, k = el.dataset.k; if (!k) return;
      if (el.dataset.campo === "nivel") st[k].nivel = +el.value;
      else if (el.dataset.campo === "estilo") st[k].estilo = el.value;
      guardar();
    });
    $(s).addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-acc]"); if (!b) return;
      const k = b.dataset.k;
      if (b.dataset.acc === "elegir") return abrirPicker(k);
      if (b.dataset.acc === "obj") {
        const i = +b.dataset.i, lista = objsDe(st[k]);
        return window.SELOBJ.abrir({ titulo: (i === 0 ? "Botas" : "Objeto " + i) + " de " + R.nombre(st[k].id) + " · toca para ver qué da, otra vez para elegir",
          sel: lista[i], botas: i === 0, alElegir: (n) => { lista[i] = n; guardar(); pintar(); } });
      }
      if (b.dataset.acc === "rec") st[k] = porDefecto(st[k].id, st[k].nivel, st[k].estilo);
      if (b.dataset.acc === "nada") { if (linea()) st[k].todos = []; else st[k].objs = []; }
      guardar(); pintar();
    });
  }
  document.querySelectorAll("#sim-modo button").forEach((b) => b.addEventListener("click", () => { st.modo = b.dataset.m; guardar(); pintar(); }));

  // ---------- elegir campeón ----------
  let ladoSel = null;
  function abrirPicker(k) { ladoSel = k; $("#sim-buscar").value = ""; pintarPicker(); $("#sim-picker").hidden = false; $("#sim-picker").scrollTop = 0; }
  function pintarPicker() {
    const q = UI.sinAcentos($("#sim-buscar").value.trim());
    const ids = UI.ordenar((q ? window.BUSCAR.ids(q, R.todosIds()) : R.todosIds()));
    $("#sim-rejilla").innerHTML = UI.filasLetra(ids, (id) => UI.tile(id)) || '<p class="vacio">Nada con ese nombre.</p>';
  }
  $("#sim-buscar").addEventListener("input", pintarPicker);
  UI.autoDictado("#sim-buscar", "#sim-rejilla");
  $("#sim-cerrar").addEventListener("click", () => { $("#sim-picker").hidden = true; });
  $("#sim-rejilla").addEventListener("click", (ev) => {
    const b = ev.target.closest(".campeon"); if (!b || !ladoSel) return;
    st[ladoSel] = porDefecto(b.dataset.id, st[ladoSel].nivel); guardar();
    $("#sim-picker").hidden = true; pintar();
  });

  // ---------- simular ----------
  let rep = null; // { frames, log, r, linea }
  function simular() {
    const frames = [], log = [];
    if (linea()) {
      const conf = (s) => ({ estilo: s.estilo || null, objs: s.todos.filter(Boolean) });
      const r = M.simularLinea(st.A.id, st.B.id, { A: conf(st.A), B: conf(st.B), frames, log });
      rep = { linea: true, frames, log: log.filter((e) => e[2].startsWith("CAST") || e[2].startsWith("SUM") || e[2] === "MEGA" || e[4] >= 1), ev: r.eventos.filter((e) => e.tipo !== "poke"), r, i: 0 };
      pintarResumenLinea(r);
      pintarStats(r);
    } else {
      const conf = (s) => ({ nivel: s.nivel, objs: s.objs.filter(Boolean) });
      const r = M.simular(st.A.id, st.B.id, st.A.nivel, 0, st.modo, log, { A: conf(st.A), B: conf(st.B), frames });
      rep = { frames, log: log.filter((e) => e[2].startsWith("CAST") || e[2].startsWith("HUYE") || e[4] >= 1), r, i: 0 };
      pintarResumen(r);
      pintarStats();
    }
    $("#sim-res").hidden = false;
    prepararRepeticion();
    $("#sim-res").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  $("#sim-ir").addEventListener("click", simular);

  function pintarResumen(r) {
    const nA = R.nombre(st.A.id), nB = R.nombre(st.B.id), pct = (x) => Math.round(x * 100) + "%";
    let txt, cls;
    if (r.bMuere && !r.aMuere) { txt = `Gana ${nA}: mata a ${nB} en ${r.tB.toFixed(1)} s y le queda ${pct(r.hpA)} de vida.`; cls = "g"; }
    else if (r.aMuere && !r.bMuere) { txt = `Gana ${nB}: mata a ${nA} en ${r.tA.toFixed(1)} s y le queda ${pct(r.hpB)} de vida.`; cls = "p"; }
    else if (r.aMuere && r.bMuere) { txt = "Mueren los dos."; cls = "n"; }
    else if (r.escapa === "B") { txt = `${nB} huye con ${pct(r.hpB)} de vida (${nA} queda con ${pct(r.hpA)}): gana ${nA} la línea.`; cls = "g"; }
    else if (r.escapa === "A") { txt = `${nA} tiene que huir con ${pct(r.hpA)} (${nB} queda con ${pct(r.hpB)}): gana ${nB} la línea.`; cls = "p"; }
    else { txt = `Nadie muere: ${nA} ${pct(r.hpA)} · ${nB} ${pct(r.hpB)}.`; cls = "n"; }
    const s = M.puntuar(r, st.modo);
    $("#sim-resumen").className = "sim-resumen " + cls;
    $("#sim-resumen").innerHTML = `<b>${txt}</b><span>Daño hecho: ${nA} ${Math.round(r.dmgA)} · ${nB} ${Math.round(r.dmgB)} · Nota del duelo para ${nA}: ${Math.round(50 + 50 * s)}</span>`;
  }
  function pintarResumenLinea(r) {
    const nA = R.nombre(st.A.id), nB = R.nombre(st.B.id), a = r.A, b = r.B, v = r.ventaja;
    let txt, cls;
    if (v >= 700) { txt = `${nA} gana la línea`; cls = "g"; }
    else if (v >= 250) { txt = `${nA} sale con ventaja`; cls = "g"; }
    else if (v <= -700) { txt = `${nB} gana la línea`; cls = "p"; }
    else if (v <= -250) { txt = `${nB} sale con ventaja`; cls = "p"; }
    else { txt = "Línea pareja"; cls = "n"; }
    const fila = (x, n) => `<tr><td>${n}<small>${M.ESTILOS[x.estilo].n}</small></td><td>${x.kills}/${x.muertes}</td><td>${x.oro}</td><td>${x.nivel}</td><td>${x.cs}</td><td>${x.flashes}</td></tr>`;
    $("#sim-resumen").className = "sim-resumen " + cls;
    $("#sim-resumen").innerHTML = `<b>${txt} · nota ${r.nota} para ${nA}</b>
      <span>Diferencia a los 7 min: ${v >= 0 ? "+" : ""}${v} (oro + experiencia) a favor de ${v >= 0 ? nA : nB}.</span>
      <table class="sim-marc"><tr><th></th><th>K/M</th><th>Oro</th><th>Nv</th><th>Súbd.</th><th>Destellos</th></tr>${fila(a, nA)}${fila(b, nB)}</table>`;
  }

  function pintarStats(rl) {
    const fila = (s, x0) => {
      // al final de la línea: objetos completos + componentes del siguiente (85 % de sus estadísticas proporcionales)
      const lista = x0 ? x0.objetos.concat(x0.parcial ? [{ n: x0.parcial.n, f: (M.CFGL.compEf * x0.parcial.pct) / 100 }] : []) : s.objs.filter(Boolean), nivel = x0 ? x0.nivel : s.nivel;
      const x = M.stats(s.id, nivel, lista.filter((o) => typeof o === "string" && !M.BOTAS.has(o)).length, lista);
      const as = Math.min(2.5, x.asBase + x.asRatio * x.asBonus);
      return [Math.round(x.hp), Math.round(x.ad), Math.round(x.ap), Math.round(x.armor), Math.round(x.mr), as.toFixed(2), Math.round(x.rango), Math.round(x.ms)];
    };
    const a = fila(st.A, rl && rl.A), b = fila(st.B, rl && rl.B);
    const nombres = ["Vida", "Daño de ataque", "Poder de habilidad", "Armadura", "Resistencia mágica", "Vel. de ataque", "Alcance", "Vel. de movimiento"];
    const obj = (x) => [x.objetos.map(UI.objN).join(", "), x.parcial ? `componentes de ${UI.objN(x.parcial.n)} (${x.parcial.pct} %)` : ""].filter(Boolean).join(" y ") || "ninguno";
    $("#sim-stats").innerHTML = `<table><tr><th></th><th>${R.nombre(st.A.id)}</th><th>${R.nombre(st.B.id)}</th></tr>` +
      nombres.map((n, i) => `<tr><td>${n}</td><td>${a[i]}</td><td>${b[i]}</td></tr>`).join("") + "</table>" +
      (rl ? `<p class="nota">Estadísticas al final (nivel ${rl.A.nivel} y ${rl.B.nivel}). Objetos comprados: ${R.nombre(st.A.id)}: ${obj(rl.A)} · ${R.nombre(st.B.id)}: ${obj(rl.B)}.</p>` : "<p class=\"nota\">Sin contar runas ni efectos temporales.</p>");
  }

  // ---------- repetición ----------
  let timer = null, vel = 1;
  const HAB = ["Q", "W", "E", "R"];
  const VELS = { duelo: [1, 0.5, 2], linea: [1, 2, 4, 8] };
  const velTxt = () => "x" + (rep && rep.linea ? vel * 2.5 : vel);
  const reloj = (t) => { const s = Math.floor(t); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  function prepararRepeticion() {
    parar();
    vel = 1; $("#rep-vel").textContent = velTxt();
    $("#rep-nA").textContent = R.nombre(st.A.id); $("#rep-nB").textContent = R.nombre(st.B.id);
    $("#rep-pista").hidden = !!rep.linea; $("#cl-pista").hidden = !rep.linea; $("#cl-marcador").hidden = !rep.linea;
    $("#rep-dl").hidden = !!rep.linea;
    if (rep.linea) {
      $("#cl-pista").innerHTML = `<div class="cl-zona a"></div><div class="cl-zona b"></div><div class="cl-torre a">▲</div><div class="cl-torre b">▲</div>
        <div class="cl-ola" id="cl-ola"><i></i><i></i><i></i></div>
        <div class="cl-rango a" id="cl-rA"></div><div class="cl-rango b" id="cl-rB"></div>
        <div class="cl-camp a" id="cl-cA">${UI.img(st.A.id)}<span></span></div><div class="cl-camp b" id="cl-cB">${UI.img(st.B.id)}<span></span></div>`;
    } else {
      $("#rep-cA").innerHTML = UI.img(st.A.id); $("#rep-cB").innerHTML = UI.img(st.B.id);
    }
    $("#rep-barra").max = rep.frames.length - 1; $("#rep-barra").value = 0;
    rep.i = 0; rep.tPrev = -1;
    $("#rep-log").innerHTML = "";
    pintarFrame(false);
  }
  function chips(k, f) {
    const s = st[k], h = window.HAB[s.id], cd = f["cd" + k];
    const rangos = M.rangos(h, rep.linea ? f["nv" + k] : s.nivel);
    let sums = "";
    if (rep.linea) {
      sums = Object.keys(f["s" + k] || {}).map((x) => { const c = f["s" + k][x], n = SUM[x] || [x[0], x]; return `<span class="cd sum${c > 0 ? " usado" : ""}" title="${n[1]}">${n[0]}${c > 0 ? "<i>" + c + "</i>" : ""}</span>`; }).join("");
    } else {
      const flash = window.RUNAS && window.RUNAS.campeones[s.id] && window.RUNAS.campeones[s.id].h.includes("Flash");
      if (flash) sums = `<span class="cd sum${f["f" + k] ? " usado" : ""}">D</span>`;
    }
    return HAB.map((x) => {
      if (!h[x] || rangos[x] <= 0) return `<span class="cd no">${x}</span>`;
      const c = cd[x];
      return `<span class="cd${c > 0.05 ? " usado" : ""}">${x}${c > 0.05 ? "<i>" + Math.ceil(c) + "</i>" : ""}</span>`;
    }).join("") + sums;
  }
  // posición en pantalla: duelo según la distancia; línea según la posición real entre las dos torres
  function posiciones(f) {
    if (!rep.linea) {
      const W = $("#rep-pista").clientWidth || 320, ico = 40, x0 = 6;
      return [x0, x0 + Math.min(W - ico - x0 * 2, (f.d / 1300) * (W - ico - x0 * 2) + 4)];
    }
    return [px(f.xA), px(f.xB)];
  }
  const L = () => M.CFGL.L;
  function px(x) { const W = $("#cl-pista").clientWidth || 320; return 8 + ((x + 300) / (L() + 600)) * (W - 16); }
  function lineaLog(e) {
    const quien = e[1] === "torre" ? "Torre de " + R.nombre(e[6] === "A" ? st.A.id : st.B.id) : R.nombre(e[6] === "A" ? st.A.id : st.B.id), cls = e[6] === "A" ? "a" : "b";
    const tt = rep.linea ? reloj(e[0]) : e[0].toFixed(1) + " s";
    if (e[2].startsWith("CAST ")) return `<li class="${cls}"><span>${tt}</span> ${quien} lanza <b>${e[2].slice(5)}</b></li>`;
    if (e[2].startsWith("HUYE")) return `<li class="${cls}"><span>${tt}</span> ${quien} <b>huye</b> (${e[2].slice(5)})</li>`;
    if (e[2].startsWith("SUM ")) return `<li class="${cls}"><span>${tt}</span> ${quien} usa <b>${SUM_ES[e[2].slice(4)] || e[2].slice(4)}</b></li>`;
    if (e[2] === "MEGA") return `<li class="${cls}"><span>${tt}</span> ${quien} se transforma en <b>Mega Gnar</b></li>`;
    const o = ORIGEN[e[2].split(":")[0]] || e[2];
    return `<li class="${cls}"><span>${tt}</span> ${quien} · ${o} <b class="t-${e[3]}">${e[4]}</b> ${TIPO[e[3]] || ""}</li>`;
  }
  const lineaEv = (e) => `<li class="${e.k === "A" ? "a" : "b"} ev-${e.tipo}"><span>${reloj(e.t)}</span> ${R.nombre(e.k === "A" ? st.A.id : st.B.id)} ${e.txt}</li>`;
  function popup(e) {
    const fr = rep.frames[rep.i];
    const [xA, xB] = posiciones(fr);
    const cont = rep.linea ? $("#cl-pista") : $("#rep-pista");
    const lado = e[1] === "torre" ? (e[6] === "A" ? "B" : "A") : null;
    let txt, x, cls;
    if (e[2].startsWith("CAST ")) { txt = e[2].slice(5); x = e[6] === "A" ? xA : xB; cls = "lanza"; }
    else if (e[2].startsWith("HUYE")) { txt = "¡Huye!"; x = e[6] === "A" ? xA : xB; cls = "lanza"; }
    else if (e[2].startsWith("SUM ")) { txt = SUM_ES[e[2].slice(4)] || e[2].slice(4); x = e[6] === "A" ? xA : xB; cls = "lanza"; }
    else if (e[2] === "MEGA") { txt = "¡MEGA!"; x = e[6] === "A" ? xA : xB; cls = "lanza"; }
    else { if (e[4] < 1) return; txt = e[4]; x = lado ? (lado === "A" ? xA : xB) : e[6] === "A" ? xB : xA; cls = "t-" + e[3]; }
    const p = document.createElement("span");
    p.className = "rep-pop " + cls; p.textContent = txt; p.style.left = x + 6 + "px";
    cont.appendChild(p);
    setTimeout(() => p.remove(), 900 / Math.min(vel, 2));
  }
  function pintarFrame(conPops) {
    const f = rep.frames[rep.i];
    $("#rep-hA").style.width = (100 * f.hpA / f.mA) + "%"; $("#rep-hB").style.width = (100 * f.hpB / f.mB) + "%";
    $("#rep-pA").textContent = Math.round(f.hpA); $("#rep-pB").textContent = Math.round(f.hpB);
    $("#rep-cdA").innerHTML = chips("A", f); $("#rep-cdB").innerHTML = chips("B", f);
    if (rep.linea) pintarCarril(f);
    else {
      const [xA, xB] = posiciones(f);
      $("#rep-cA").style.left = xA + "px"; $("#rep-cB").style.left = xB + "px";
      $("#rep-cA").classList.toggle("cc", f.ccA); $("#rep-cB").classList.toggle("cc", f.ccB);
      $("#rep-d").textContent = f.d;
    }
    $("#rep-t").textContent = rep.linea ? reloj(f.t) : f.t.toFixed(1) + " s";
    // eventos hasta este momento
    const fuente = rep.linea ? rep.ev : rep.log, fmt = rep.linea ? lineaEv : lineaLog, tt = (e) => (rep.linea ? e.t : e[0]);
    const nuevos = fuente.filter((e) => tt(e) > rep.tPrev && tt(e) <= f.t + 1e-6);
    if (rep.tPrev < 0 || f.t < rep.tPrev) $("#rep-log").innerHTML = fuente.filter((e) => tt(e) <= f.t + 1e-6).map(fmt).reverse().join("");
    else if (nuevos.length) $("#rep-log").insertAdjacentHTML("afterbegin", nuevos.map(fmt).reverse().join(""));
    if (conPops) {
      const pops = rep.linea ? rep.log.filter((e) => e[0] > rep.tPrev && e[0] <= f.t + 1e-6) : nuevos;
      pops.slice(-6).forEach(popup);
    }
    rep.tPrev = f.t;
    $("#rep-barra").value = rep.i;
  }
  function pintarCarril(f) {
    const W = $("#cl-pista").clientWidth || 320, esc = (W - 16) / (L() + 600);
    const za = $("#cl-pista .cl-zona.a"), zb = $("#cl-pista .cl-zona.b");
    za.style.left = px(-M.CFGL.torre) + "px"; za.style.width = 2 * M.CFGL.torre * esc + "px";
    zb.style.left = px(L() - M.CFGL.torre) + "px"; zb.style.width = 2 * M.CFGL.torre * esc + "px";
    $("#cl-pista .cl-torre.a").style.left = px(0) - 7 + "px"; $("#cl-pista .cl-torre.b").style.left = px(L()) - 7 + "px";
    $("#cl-ola").style.left = px(f.w) - 12 + "px";
    for (const k of ["A", "B"]) {
      const c = $("#cl-c" + k), rg = $("#cl-r" + k), x = px(f["x" + k]);
      c.style.left = x - 17 + "px";
      c.classList.toggle("aus", f["aus" + k]); c.classList.toggle("cc", f["cc" + k]); c.classList.toggle("mega", f["mega" + k]);
      c.querySelector("span").textContent = f["aus" + k] ? "en base" : (f["mega" + k] ? "MEGA · " : "") + (MODO[f["md" + k]] || f["md" + k]);
      rg.hidden = f["aus" + k];
      const r = f["r" + k] * esc;
      rg.style.left = x - r + "px"; rg.style.width = 2 * r + "px";
    }
    const m = (k) => { const id = st[k].id; const rab = f["rabia" + k] != null && !f["mega" + k] ? ` · rabia ${f["rabia" + k]}` : "";
      return `<b>${R.nombre(id)}</b> ${f["kill" + k]} kills · ${f["oro" + k]} oro · Nv ${f["nv" + k]} · ${f["cs" + k]} súbd.${rab}`; };
    $("#cl-marcador").innerHTML = `<div class="a">${m("A")}</div><div class="b">${m("B")}</div>`;
  }
  function paso() {
    if (rep.i >= rep.frames.length - 1) { parar(); $("#rep-play").textContent = "↺ Repetir"; return; }
    rep.i++; pintarFrame(true);
  }
  function parar() { if (timer) clearInterval(timer); timer = null; $("#rep-play").textContent = "▶ Reproducir"; }
  $("#rep-play").addEventListener("click", () => {
    if (!rep) return;
    if (timer) return parar();
    if (rep.i >= rep.frames.length - 1) { rep.i = 0; rep.tPrev = -1; pintarFrame(false); }
    timer = setInterval(paso, 100 / vel); $("#rep-play").textContent = "❚❚ Pausa";
  });
  $("#rep-vel").addEventListener("click", () => {
    const l = VELS[rep && rep.linea ? "linea" : "duelo"];
    vel = l[(l.indexOf(vel) + 1) % l.length]; $("#rep-vel").textContent = velTxt();
    if (timer) { clearInterval(timer); timer = setInterval(paso, 100 / vel); }
  });
  $("#rep-barra").addEventListener("input", () => { if (!rep) return; parar(); rep.i = +$("#rep-barra").value; pintarFrame(false); });

  window.SIMULADOR = {
    abrir() { pintar(); },
    // desde "Ganar línea": tu campeón contra el rival, con la build recomendada
    preparar(a, b) { st.A = porDefecto(a, st.A.nivel); st.B = porDefecto(b, st.B.nivel); guardar(); pintar(); setTimeout(simular, 50); },
  };
})();
