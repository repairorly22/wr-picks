// Interfaz: selección de rival, resultados, first pick y preferencias.
(function () {
  "use strict";
  const R = window.RECO;
  const $ = (s) => document.querySelector(s);
  const ordenar = (l) => l.sort((a, b) => R.nombre(a).localeCompare(R.nombre(b)));
  if (R.prefs().linea) R.setLinea(R.prefs().linea);
  let lista = ordenar(R.ids());
  const VISIBLES = 12;
  let rival = null;
  let verTodos = false;
  let campoMios = "dominados";

  R.cargarMatrizGuardada();

  // Icono: incrustado (versión de un solo archivo) o archivo (versión instalable)
  // los campeones creados por el usuario usan el icono del campeón del que copiaron el kit
  const icono = (id) => { id = window.MODS ? window.MODS.origen(id) : id; return (window.ICONOS && window.ICONOS[id]) || `icons/campeones/${id}.jpg`; };
  const img = (id, extra) => `<img src="${icono(id)}" alt="" loading="lazy" ${extra || ""}>`;

  // ---------- pestañas ----------
  // Vistas; "sim" y "mios" viven dentro de Ajustes
  const PADRE = { sim: "ajustes", mios: "ajustes", builds: "ajustes", editor: "ajustes", copia: "ajustes" };
  function irA(v) {
    const tab = PADRE[v] || v;
    document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x.dataset.v === tab));
    for (const k of ["linea", "fp", "draft", "partida", "ajustes", "sim", "mios", "builds", "editor", "copia"]) $("#v-" + k).hidden = k !== v;
    if (v === "partida" && window.ASISTENTE) window.ASISTENTE.abrir();
    if (v === "fp") pintarFP();
    if (v === "mios") pintarMios();
    if (v === "draft") pintarDraft();
    if (v === "sim" && window.SIMULADOR) window.SIMULADOR.abrir();
    if (window.EDITOR && ["builds", "editor", "copia", "ajustes"].includes(v)) window.EDITOR.abrir(v);
    window.scrollTo(0, 0);
  }
  document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => irA(b.dataset.v)));
  document.querySelectorAll("[data-ir]").forEach((b) => b.addEventListener("click", () => irA(b.dataset.ir)));
  // Explicaciones ocultas tras un botón ⓘ para dejar más espacio
  document.querySelectorAll(".intro h1").forEach((h) => {
    const b = document.createElement("button"); b.className = "info-btn"; b.textContent = "ⓘ"; b.setAttribute("aria-label", "Ver explicación");
    b.addEventListener("click", () => h.parentNode.classList.toggle("abierta"));
    h.appendChild(b);
  });

  // ---------- línea (Barón / Mid / ADC) ----------
  function pintarLinea() {
    const l = R.getLinea();
    document.querySelectorAll("#lineas button").forEach((x) => x.classList.toggle("on", x.dataset.l === l));
    $("#fp-texto").textContent = `Los más seguros a ciegas: media contra todos los de ${R.LINEAS[l]} y cuánto sufren en sus peores duelos.`;
    const notas = {
      j: "Jungla: duelo 1v1 contra su jungla (invasiones, río, escaramuzas). No mide la velocidad de limpieza ni los ganks.",
      s: "Support: intercambios contra su support en la línea. No simula a los tiradores, así que los encantadores salen peor de lo que rinden con su ADC.",
    };
    $("#nota-linea").textContent = notas[l] || "";
    $("#nota-linea").hidden = !notas[l];
  }
  document.querySelectorAll("#lineas button").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.l === R.getLinea()) return;
    R.setLinea(b.dataset.l);
    const p = R.prefs(); p.linea = b.dataset.l; R.guardarPrefs(p);
    lista = ordenar(R.ids());
    pintarLinea();
    if (rival) { if (conHistorial) history.back(); else volverARejilla(); } else pintarRejilla();
    if (!$("#v-fp").hidden) pintarFP();
    if (!$("#v-mios").hidden) pintarMios();
    if (!$("#v-draft").hidden) pintarDraft();
  }));

  // Al dictar (o escribir) el nombre exacto de un campeón en un buscador, se toca su casilla sola tras una pausa corta
  function autoDictado(inp, rejilla) {
    let tm = null;
    $(inp).addEventListener("input", () => {
      clearTimeout(tm);
      const q = $(inp).value;
      if (window.BUSCAR.fon(q).length < 2) return;
      // nombre exacto, o el único que queda; si el exacto es el principio de otros ("Vi" → Viego), espera más
      const tiles = () => [...document.querySelectorAll(rejilla + " .campeon:not(.tomado)")];
      const ids0 = tiles().map((b) => b.dataset.id);
      const exacto = window.BUSCAR.unico(q, ids0), hay = window.BUSCAR.ids(q, ids0);
      const id = exacto || (hay.length === 1 && window.BUSCAR.fon(q).length >= 3 ? hay[0] : null);
      if (!id) return;
      tm = setTimeout(() => {
        if ($(inp).value !== q) return;
        const b = tiles().find((x) => x.dataset.id === id);
        if (b && b.offsetParent) b.click();
      }, exacto && hay.length > 1 ? 1800 : 900);
    });
  }

  // ---------- ganar línea ----------
  const sinAcentos = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // búsqueda por sonido (para el dictado del teclado): devuelve los más parecidos primero
  function filtrados() {
    const q = $("#buscar").value.trim();
    return q ? window.BUSCAR.ids(q, lista) : lista;
  }
  function tile(id, clase, marca) {
    return `<button class="campeon${clase ? " " + clase : ""}" data-id="${id}">${img(id)}<span>${R.nombre(id)}</span>${marca || ""}</button>`;
  }
  // Filas por letra inicial: la letra a la izquierda y sus campeones deslizables en horizontal
  function filasLetra(ids, fn) {
    const g = {};
    for (const id of ids) { const L = sinAcentos(R.nombre(id)).charAt(0).toUpperCase(); (g[L] = g[L] || []).push(id); }
    return Object.keys(g).sort().map((L) => `<div class="fila-l"><b class="letra">${L}</b><div class="carril">${g[L].map(fn).join("")}</div></div>`).join("");
  }
  function pintarRejilla() {
    const dom = new Set(R.prefs().dominados || []);
    const ids = ordenar(filtrados());
    $("#rejilla").innerHTML = filasLetra(ids, (id) => tile(id, "", dom.has(id) ? '<i class="marca-dom">★</i>' : ""))
      || `<p class="vacio">Ningún campeón de ${R.LINEAS[R.getLinea()]} con ese nombre.</p>`;
  }
  $("#buscar").addEventListener("input", pintarRejilla);
  autoDictado("#buscar", "#rejilla");
  $("#buscar").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { const p = filtrados()[0]; if (p) elegir(p); }
  });
  $("#rejilla").addEventListener("click", (ev) => { const b = ev.target.closest(".campeon"); if (b) elegir(b.dataset.id); });
  $("#solo-mios").addEventListener("change", () => rival && pintarResultados());

  let conHistorial = false; // en algunos visores (marcos aislados) pushState no está permitido
  function elegir(id, sinHistorial) {
    rival = id; verTodos = false;
    $("#buscar").blur();
    $("#elegir").hidden = true; $("#duelo").hidden = false;
    $("#rival-sel").innerHTML = `${img(id)}<div class="t"><div class="vs">Tu rival</div><div class="n">${R.nombre(id)}</div></div><button id="cambiar">Cambiar</button>`;
    $("#cambiar").onclick = () => { if (conHistorial) history.back(); else volverARejilla(); };
    if (!sinHistorial) { try { history.pushState({ rival: id }, ""); conHistorial = true; } catch (e) { conHistorial = false; } }
    pintarResultados();
    window.scrollTo(0, 0);
  }
  function volverARejilla() {
    rival = null;
    $("#duelo").hidden = true; $("#elegir").hidden = false;
    $("#buscar").value = ""; pintarRejilla();
  }
  // El botón "atrás" del móvil vuelve a la lista de rivales en vez de cerrar la app
  window.addEventListener("popstate", (ev) => {
    if (ev.state && ev.state.rival) elegir(ev.state.rival, true); else volverARejilla();
  });

  function clasePts(p) { return p >= 58 ? "g" : p <= 45 ? "p" : "n"; }
  function circulo(p, bonus) {
    const b = bonus ? `<span class="bonus${bonus < 0 ? " neg" : ""}">${bonus > 0 ? "+" : ""}${bonus}</span>` : "";
    return `<div class="pts ${clasePts(p)}" style="--p:${Math.max(0, Math.min(100, p))}"><span>${p}</span>${b}</div>`;
  }
  function barras(fs) {
    return `<div class="barras">${fs.map((s) => {
      const h = Math.min(50, Math.abs(s) * 50);
      return `<div class="barra"><i class="${s >= 0 ? "g" : "p"}" style="height:${h}%"></i></div>`;
    }).join("")}</div><div class="etq">${R.FASES.map((F) => `<span>${F.n}</span>`).join("")}</div>`;
  }
  function confTxt(id) { return window.HAB[id].conf === "bajo" ? '<span class="conf">aprox.</span>' : ""; }
  const claseTop = (i) => (i < 3 ? ` top${i + 1}` : "");

  function pintarResultados() {
    const recs = R.recomendar(rival, { soloMios: $("#solo-mios").checked });
    if (!recs.length) { $("#resultados").innerHTML = '<p class="vacio">Marca tus campeones en Ajustes → Mis campeones.</p>'; return; }
    const ver = verTodos ? recs : recs.slice(0, VISIBLES);
    $("#resultados").innerHTML = ver.map((r, i) => `
      <li class="card${claseTop(i)}" data-id="${r.a}">
        <div class="fila">
          <div class="ico">${img(r.a)}<span class="pos">${i + 1}</span></div>
          <div class="nom"><b>${R.nombre(r.a)}${r.dominado ? " ★" : ""}${confTxt(r.a)}</b>
            <span class="sub"><span class="tag ${r.estilo.tipo}">${r.estilo.tipo}</span>${window.ESTADISTICAS.campeones[r.a].rol}</span></div>
          ${circulo(r.puntos, r.bonus)}
        </div>
        ${barras(r.fs)}
        <div class="consejo">${r.estilo.texto}</div>
        ${objHtml(window.EQUIPO.objetos(r.a, rival))}
        ${r.counter > 0 ? `<div class="real si">✔ Counter conocido de ${R.nombre(rival)} en WR</div>` : ""}
        ${r.counter < 0 ? `<div class="real no">✖ ${R.nombre(rival)} es counter conocido suyo en WR</div>` : ""}
        ${r.estilo.avisos.map((a) => `<div class="aviso">⚠ ${a}</div>`).join("")}
        <div class="detalle" hidden></div>
      </li>`).join("") +
      (!verTodos && recs.length > VISIBLES ? `<button class="btn" id="ver-todos" style="width:100%">Ver los ${recs.length}</button>` : "");
    const vt = $("#ver-todos");
    if (vt) vt.onclick = () => { verTodos = true; pintarResultados(); };
  }
  $("#resultados").addEventListener("click", (ev) => {
    const vd = ev.target.closest(".ver-duelo");
    if (vd) { if (window.SIMULADOR) window.SIMULADOR.preparar(vd.dataset.a, vd.dataset.b); irA("sim"); return; }
    const li = ev.target.closest(".card"); if (!li) return;
    const det = li.querySelector(".detalle");
    if (!det.hidden) { det.hidden = true; return; }
    det.innerHTML = detalle(li.dataset.id, rival); det.hidden = false;
    lineaSimulada(li.dataset.id, rival, det.querySelector(".lin-sim"));
  });

  // Simulación de la fase de líneas (4 min, 3 partidas por estilo): qué estilo le va mejor a tu campeón
  // contra este rival jugando el suyo por defecto. Es orientativa: no cambia la puntuación.
  function lineaSimulada(a, b, el) {
    const M = window.MOTOR;
    if (!el || !M || !M.simularLinea) return;
    const est = Object.keys(M.ESTILOS), res = {};
    let i = 0;
    const uno = () => {
      const e = est[i];
      let s = 0;
      for (let k = 0; k < 3; k++) s += M.simularLinea(a, b, { A: { estilo: e }, semilla: k, dt: 0.1, dur: 240 }).nota;
      res[e] = Math.round(s / 3);
      if (++i < est.length) return setTimeout(uno, 0);
      const def = M.estiloDefecto(a), mejor = est.slice().sort((x, y) => res[y] - res[x])[0];
      const txt = (n) => (n >= 65 ? "ganas la línea" : n >= 55 ? "sales con ventaja" : n > 45 ? "línea pareja" : n > 35 ? "sales por detrás" : "pierdes la línea");
      el.innerHTML = `<b>Simulación de línea</b> (4 min, contra su estilo ${M.ESTILOS[M.estiloDefecto(b)].n.toLowerCase()}): ` +
        `mejor estilo para ti <b>${M.ESTILOS[mejor].n}</b>, ${txt(res[mejor])} (${res[mejor]})` +
        (mejor !== def ? `; con tu estilo habitual (${M.ESTILOS[def].n.toLowerCase()}) ${txt(res[def])} (${res[def]})` : "") +
        `.<br><small>${est.map((e) => M.ESTILOS[e].n + " " + res[e]).join(" · ")}. Orientativo: no cambia la nota del duelo.</small>`;
    };
    setTimeout(uno, 30);
  }

  function pct(x) { return Math.round(x * 100) + "%"; }
  function detalle(a, b) {
    const d = R.dueloVivo(a, b);
    const na = R.nombre(a), nb = R.nombre(b);
    const filas = d.fases.map((f, i) => {
      const ai = f.ai, tr = f.tr;
      let res;
      if (ai.bMuere && !ai.aMuere) res = `<span style="color:var(--gana)">Le matas en ${ai.tB.toFixed(1)} s</span> (te queda ${pct(ai.hpA)})`;
      else if (ai.aMuere && !ai.bMuere) res = `<span style="color:var(--pierde)">Te mata en ${ai.tA.toFixed(1)} s</span> (le queda ${pct(ai.hpB)})`;
      else if (ai.aMuere && ai.bMuere) res = "Mueren los dos";
      else if (ai.escapa === "B") res = `<span style="color:var(--gana)">Huye con ${pct(ai.hpB)}</span> (te queda ${pct(ai.hpA)})`;
      else if (ai.escapa === "A") res = `<span style="color:var(--pierde)">Tienes que huir con ${pct(ai.hpA)}</span> (le queda ${pct(ai.hpB)})`;
      else res = `Nadie muere: tú ${pct(ai.hpA)} · él ${pct(ai.hpB)}`;
      return `<tr><td>${R.FASES[i].n}</td><td>${res}</td><td>${pct(1 - tr.hpA)} / ${pct(1 - tr.hpB)}</td></tr>`;
    }).join("");
    const ru = (id) => { const x = window.RUNAS && window.RUNAS.campeones[id]; return x ? `${x.r[0]} + ${x.h.filter((h) => h !== "Flash").join(", ")}` : "sin runas"; };
    const runas = `<p>Runas simuladas: <b>${na}</b> ${ru(a)} · <b>${nb}</b> ${ru(b)}</p>`;
    const n1 = runas + (window.HAB[a].notas ? `<p>${na}: ${window.HAB[a].notas}</p>` : "");
    const n2 = window.HAB[b].notas ? `<p>${nb}: ${window.HAB[b].notas}</p>` : "";
    return `<button class="btn-mini ver-duelo" data-a="${a}" data-b="${b}">▶ Ver la línea en el simulador</button>
      <p class="lin-sim">Simulando la fase de líneas con cada estilo…</p>
      <table><tr><th>Fase</th><th>All-in 10 s</th><th>Trade 3.5 s<br><small>vida perdida tú / él</small></th></tr>${filas}</table>
      ${d.castigo > 1 ? `<p>Castigo por alcance: ${d.castigo}/5</p>` : ""}${n1}${n2}`;
  }

  // ---------- objetos recomendados ----------
  const objN = (n) => (window.OBJ_ES && window.OBJ_ES[n]) || n; // nombre en español latino
  function objHtml(o) {
    if (!o || !o.core.length) return "";
    return `<div class="objs"><b>Build</b>${[o.botas].concat(o.core).filter(Boolean).map(objN).join(" · ")}</div>` +
      o.cambios.map((c) => `<div class="obj-sit">↺ <i>${c.nuevos.map(objN).join(" + ")}</i>${c.viejos.length ? " en lugar de " + c.viejos.map(objN).join(" + ") : ""} · ${c.razon}</div>`).join("");
  }

  // ---------- draft por equipos ----------
  const EQ = window.EQUIPO;
  // ali: { línea: id } ; rivs: 5 casillas [{ id, l? } | null] (l solo si se fijó a mano)
  let draftSt = (() => { try { return JSON.parse(localStorage.getItem("wr-draft") || "null"); } catch (e) { return null; } })() || { ali: {} };
  if (!Array.isArray(draftSt.rivs)) draftSt.rivs = Object.entries(draftSt.riv || {}).map(([l, id]) => ({ id, l }));
  delete draftSt.riv;
  draftSt.rivs = [0, 1, 2, 3, 4].map((i) => draftSt.rivs[i] || null);
  const rivsLlenos = () => draftSt.rivs.filter(Boolean);
  const guardarDraft = () => { try { localStorage.setItem("wr-draft", JSON.stringify(draftSt)); } catch (e) {} };
  let slotSel = null; // { lado: "ali", l } | { lado: "riv", i }
  let asig = { picks: [], porLinea: {} }, porSlot = [];
  function slotHtml(lado, l) {
    const yo = l === R.getLinea();
    const id = yo ? null : draftSt.ali[l];
    const cls = "slot" + (yo ? " yo" : "") + (id ? " lleno" : "");
    const cont = yo ? '<div class="vacio-ico">★</div><span>TÚ</span>' : id ? `${img(id)}<span>${R.nombre(id)}</span>` : '<div class="vacio-ico">+</div>';
    return `<button class="${cls}" data-lado="${lado}" data-l="${l}"${yo ? " disabled" : ""}>${cont}<span>${R.LINEAS[l]}</span></button>`;
  }
  function rivHtml(i) {
    const p = porSlot[i];
    if (!p) return `<button class="slot riv" data-lado="riv" data-i="${i}"><div class="vacio-ico">+</div><span>Rival</span></button>`;
    const cs = asig.candidatos[R.getLinea()];
    const mio = p.l === R.getLinea() || (cs && cs.some((c) => c.id === p.id));
    const lin = (p.fija ? "📌 " : "") + R.LINEAS[p.l] + (p.duda ? "?" : "");
    return `<button class="slot riv lleno${mio ? " contra" : ""}${p.duda ? " duda" : ""}" data-lado="riv" data-i="${i}">${img(p.id)}<span>${R.nombre(p.id)}</span><span class="lin">${lin}</span></button>`;
  }
  function pintarDraft() {
    $("#dr-linea").textContent = R.LINEAS[R.getLinea()];
    asig = EQ.asignarLineas(rivsLlenos());
    let k = 0; porSlot = draftSt.rivs.map((r) => (r ? asig.picks[k++] : null));
    $("#dr-ali").innerHTML = EQ.LIN.map((l) => slotHtml("ali", l)).join("");
    $("#dr-riv").innerHTML = [0, 1, 2, 3, 4].map(rivHtml).join("");
    const ali = Object.assign({}, draftSt.ali); delete ali[R.getLinea()];
    const cands = asig.candidatos[R.getLinea()] || null;
    const recs = EQ.draft(ali, asig.porLinea, { soloMios: $("#dr-mios").checked, candidatos: cands });
    const rv = asig.porLinea[R.getLinea()];
    const vsTxt = cands ? "vs " + cands.map((c) => R.nombre(c.id)).join(" o ") : "Duelo vs " + (rv ? R.nombre(rv) : "");
    if (!recs.length) { $("#dr-lista").innerHTML = '<p class="vacio">Marca tus campeones en Ajustes → Mis campeones.</p>'; return; }
    $("#dr-lista").innerHTML = recs.slice(0, 10).map((r, i) => `
      <li class="card${claseTop(i)}" data-id="${r.a}">
        <div class="fila">
          <div class="ico">${img(r.a)}<span class="pos">${i + 1}</span></div>
          <div class="nom"><b>${R.nombre(r.a)}${confTxt(r.a)}</b>
            <span class="sub">${r.conRival ? vsTxt : "Nota a ciegas"}: ${r.vsCada && r.vsCada.length > 1 ? r.vsCada.map((x) => x.p).join(" / ") + " → " : ""}${r.base} · ${window.ESTADISTICAS.campeones[r.a].rol}</span></div>
          ${circulo(r.final, r.bonus)}
        </div>
        ${r.mot.length ? `<div class="chips">${r.mot.map((m) => `<span class="chip ${m[0] === "+" ? "mas" : "menos"}">${m[0]} ${m[1]}</span>`).join("")}</div>` : ""}
        ${objHtml(r.obj)}
        ${planHtml(r.a, ali, i === 0, cands)}
      </li>`).join("");
  }
  // Plan de juego: abierto en el primero; en los demás, se despliega al tocar
  function planHtml(a, ali, abierto, cands) {
    const p = EQ.plan(a, ali, asig.porLinea, cands);
    if (!p.length) return "";
    return `<details class="plan"${abierto ? " open" : ""}><summary>Plan de juego</summary>` +
      p.map(([t, x]) => `<div class="plan-p"><b>${t}</b>${x}</div>`).join("") + "</details>";
  }
  function abrirPicker(lado, x) {
    const riv = lado === "riv";
    slotSel = riv ? { lado, i: +x } : { lado, l: x };
    const p = riv ? porSlot[slotSel.i] : null;
    $("#dr-picker-tit").textContent = riv
      ? (p ? `Rival: ${R.nombre(p.id)} · elige su línea o cámbialo por otro` : "Elige el rival · desliza cada fila a la derecha")
      : `Aliado · ${R.LINEAS[x]}`;
    $("#dr-quitar").hidden = riv ? !p : !draftSt.ali[x];
    const fj = $("#dr-fijar");
    fj.hidden = !p;
    if (p) fj.innerHTML = `<button data-l="" class="${p.fija ? "" : "on"}">Auto${p.fija ? "" : " (" + R.LINEAS[p.l] + ")"}</button>` +
      EQ.LIN.map((l) => `<button data-l="${l}" class="${p.fija && p.l === l ? "on" : ""}">${R.LINEAS[l]}</button>`).join("");
    $("#dr-buscar").value = "";
    pintarPicker();
    $("#dr-picker").hidden = false;
    $("#dr-picker").scrollTop = 0;
  }
  function pintarPicker() {
    const q = sinAcentos($("#dr-buscar").value.trim());
    const tomados = new Set(Object.values(draftSt.ali).concat(rivsLlenos().map((r) => r.id)));
    const base = q || slotSel.lado === "riv" ? R.todosIds() : R.ids(slotSel.l);
    const ids = ordenar(q ? window.BUSCAR.ids(q, base) : base);
    $("#dr-rejilla").innerHTML = filasLetra(ids, (id) => tile(id, tomados.has(id) ? "tomado" : "")) || '<p class="vacio">Nada con ese nombre.</p>';
  }
  function cerrarPicker() { $("#dr-picker").hidden = true; slotSel = null; }
  for (const s of ["#dr-ali", "#dr-riv"]) $(s).addEventListener("click", (ev) => { const b = ev.target.closest(".slot"); if (b && !b.disabled) abrirPicker(b.dataset.lado, b.dataset.lado === "riv" ? b.dataset.i : b.dataset.l); });
  $("#dr-buscar").addEventListener("input", pintarPicker);
  autoDictado("#dr-buscar", "#dr-rejilla");
  $("#dr-rejilla").addEventListener("click", (ev) => {
    const b = ev.target.closest(".campeon"); if (!b || !slotSel || b.classList.contains("tomado")) return;
    if (slotSel.lado === "riv") draftSt.rivs[slotSel.i] = { id: b.dataset.id };
    else draftSt.ali[slotSel.l] = b.dataset.id;
    guardarDraft(); cerrarPicker(); pintarDraft();
  });
  $("#dr-fijar").addEventListener("click", (ev) => {
    const b = ev.target.closest("button"); if (!b || !slotSel || slotSel.lado !== "riv") return;
    const r = draftSt.rivs[slotSel.i]; if (!r) return;
    if (b.dataset.l) {
      // la línea pasa a este rival; si otro la tenía fijada, se le quita
      for (const o of rivsLlenos()) if (o !== r && o.l === b.dataset.l) delete o.l;
      r.l = b.dataset.l;
    } else delete r.l;
    guardarDraft(); cerrarPicker(); pintarDraft();
  });
  $("#dr-quitar").addEventListener("click", () => {
    if (slotSel) { if (slotSel.lado === "riv") draftSt.rivs[slotSel.i] = null; else delete draftSt.ali[slotSel.l]; guardarDraft(); }
    cerrarPicker(); pintarDraft();
  });
  $("#dr-cerrar").addEventListener("click", cerrarPicker);
  $("#dr-limpiar").addEventListener("click", () => { draftSt = { ali: {}, rivs: [null, null, null, null, null] }; guardarDraft(); pintarDraft(); });
  $("#dr-mios").addEventListener("change", pintarDraft);

  // ---------- first pick ----------
  $("#fp-mios").addEventListener("change", pintarFP);
  function pintarFP() {
    if (!R.matrizValida()) { $("#fp-lista").innerHTML = '<p class="vacio">Hace falta calcular todos los duelos (Ajustes → Mis campeones → Recalcular).</p>'; return; }
    const fp = R.firstPick({ soloMios: $("#fp-mios").checked });
    $("#fp-lista").innerHTML = fp.map((r, i) => `
      <li class="card${claseTop(i)}">
        <div class="fila">
          <div class="ico">${img(r.a)}<span class="pos">${i + 1}</span></div>
          <div class="nom"><b>${R.nombre(r.a)}${r.dominado ? " ★" : ""}${confTxt(r.a)}</b>
            <span class="sub">Media ${r.media} · gana claro a ${r.ganaA} · peores ${r.peor5}</span></div>
          ${circulo(r.nota, r.final - r.nota)}
        </div>
        <div class="malos">Cuidado con ${r.peores.map((id) => `<span class="malo">${img(id)}${R.nombre(id)}</span>`).join("")}</div>
      </li>`).join("") || '<p class="vacio">Marca tus campeones en Ajustes → Mis campeones.</p>';
  }

  // ---------- mis campeones ----------
  document.querySelectorAll("#seg-mios button").forEach((b) => b.addEventListener("click", () => {
    campoMios = b.dataset.c;
    document.querySelectorAll("#seg-mios button").forEach((x) => x.classList.toggle("on", x === b));
    pintarMios();
  }));
  function pintarMios() {
    const sel = new Set(R.prefs()[campoMios] || []);
    $("#mios-rejilla").innerHTML = lista.map((id) => tile(id, sel.has(id) ? "on" : "")).join("");
    const m = window.MATRIZ;
    $("#info-datos").textContent = `Datos Wild Rift: ${window.ESTADISTICAS.fuente} (${window.ESTADISTICAS.fecha}). ${lista.length} campeones en ${R.LINEAS[R.getLinea()]}. ` +
      (R.matrizValida() ? `Duelos calculados el ${m.fecha}.` : "Los duelos no están calculados para estos datos.") + textoParche();
  }
  $("#mios-rejilla").addEventListener("click", (ev) => {
    const b = ev.target.closest(".campeon"); if (!b) return;
    const p = R.prefs(), s = new Set(p[campoMios] || []);
    s.has(b.dataset.id) ? s.delete(b.dataset.id) : s.add(b.dataset.id);
    p[campoMios] = [...s]; R.guardarPrefs(p); b.classList.toggle("on");
    pintarRejilla();
  });
  $("#recalcular").addEventListener("click", async () => {
    $("#recalcular").disabled = true;
    await R.generarMatriz((x) => { $("#progreso").textContent = `Calculando… ${Math.round(x * 100)}%`; });
    $("#progreso").textContent = "Listo."; $("#recalcular").disabled = false; $("#aviso").hidden = true; pintarMios();
  });

  // ---------- parche ----------
  function textoParche() {
    const P = window.PARCHE; if (!P) return "";
    const nom = (id) => id.charAt(0).toUpperCase() + id.slice(1);
    const pc = (P.pendientes && P.pendientes.campeones) || [];
    return ` Builds, runas y counters: parche ${P.parche} (detectado el ${P.fecha}); se revisa solo dos veces por semana.` +
      (pc.length ? ` Aún sin simular: ${pc.map(nom).join(", ")}.` : "");
  }
  (function avisoParche() {
    const P = window.PARCHE; if (!P || !R.matrizValida()) return;
    const p = R.prefs();
    if (p.parcheVisto === P.parche) return;
    const primera = !p.parcheVisto;
    p.parcheVisto = P.parche; R.guardarPrefs(p);
    if (primera) return; // primera vez que se abre: no hay nada "nuevo" que anunciar
    const av = $("#aviso");
    av.textContent = `Actualizado al parche ${P.parche}: builds, runas, counters y duelos recalculados.`;
    av.hidden = false;
    setTimeout(() => { av.hidden = true; }, 7000);
  })();

  if (!R.matrizValida()) {
    const av = $("#aviso");
    av.hidden = false;
    av.textContent = "Los duelos guardados no coinciden con los datos: se calculan al momento (más lento). Recalcula en Ajustes → Mis campeones.";
  }

  // ---------- instalar (PWA) ----------
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener("load", () => { try { navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {}); } catch (e) {} });
    // Si llega una versión nueva (sw.js distinto), recarga una vez para mostrarla.
    try {
      const habiaControl = !!navigator.serviceWorker.controller;
      let recargado = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => { if (habiaControl && !recargado) { recargado = true; location.reload(); } });
    } catch (e) {}
  }
  let promptInstalar = null;
  window.addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); promptInstalar = ev; $("#instalar").hidden = false; });
  $("#instalar").addEventListener("click", async () => {
    if (!promptInstalar) return;
    promptInstalar.prompt();
    await promptInstalar.userChoice.catch(() => {});
    promptInstalar = null; $("#instalar").hidden = true;
  });
  window.addEventListener("appinstalled", () => { $("#instalar").hidden = true; });

  // utilidades compartidas con el simulador (src/simulador.js)
  // tras crear/editar campeones o recalcular sus duelos
  function refrescar() { lista = ordenar(R.ids()); if (rival) pintarResultados(); else pintarRejilla(); }
  // el asistente de voz llena el Draft: { ali: { línea: id }, rivs: [{ id, l? }] }
  const draftApi = {
    get: () => JSON.parse(JSON.stringify(draftSt)),
    set(d) { draftSt = { ali: Object.assign({}, d.ali || {}), rivs: [0, 1, 2, 3, 4].map((i) => (d.rivs || [])[i] || null) }; guardarDraft(); if (!$("#v-draft").hidden) pintarDraft(); },
  };
  window.UI = { img, icono, tile, filasLetra, objN, sinAcentos, ordenar, irA, refrescar, autoDictado, draft: draftApi };

  pintarLinea();
  pintarRejilla();
})();
