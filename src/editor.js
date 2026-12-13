// Ajustes → Mis builds, Editor de campeones y Copia de seguridad (capa window.MODS).
(function () {
  "use strict";
  const R = window.RECO, M = window.MOTOR, UI = window.UI, MD = window.MODS;
  const $ = (s) => document.querySelector(s);
  const E = () => window.ESTADISTICAS;
  const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---------- recálculo de los duelos de lo editado ----------
  let calculando = false, otraVez = false;
  async function recalcular() {
    if (calculando) { otraVez = true; return; }
    calculando = true;
    const el = $("#aj-recalc"), msg = $("#ed-msg");
    try {
      const n = await R.recalcularEditados((p, id) => {
        const t = `Recalculando los duelos de ${R.nombre(id)}… ${Math.round(p * 100)}%`;
        el.hidden = false; el.textContent = t; if ($("#ed-msg")) $("#ed-msg").textContent = t;
      });
      if (n) { el.textContent = "Duelos recalculados con tus cambios."; if ($("#ed-msg")) $("#ed-msg").textContent = "Guardado y recalculado. Ya se usa en las recomendaciones."; }
      UI.refrescar();
    } catch (e) { el.hidden = false; el.textContent = "No se pudo recalcular: " + e.message; }
    calculando = false;
    if (otraVez) { otraVez = false; recalcular(); }
  }

  // rejilla de campeones con marca de "modificado" / "con build"
  function rejilla(cont, filtro, marca) {
    const q = UI.sinAcentos(filtro.trim());
    const ids = UI.ordenar((q ? window.BUSCAR.ids(q, R.todosIds()) : R.todosIds()));
    $(cont).innerHTML = UI.filasLetra(ids, (id) => UI.tile(id)) || '<p class="vacio">Nada con ese nombre.</p>';
    $(cont).querySelectorAll(".campeon").forEach((b) => { const m = marca(b.dataset.id); if (m) { b.classList.add("mod"); b.dataset.marca = m; } });
  }

  // ---------- MIS BUILDS ----------
  let mbSel = null;
  function pintarBuilds() {
    rejilla("#mb-rejilla", $("#mb-buscar").value, (id) => (MD.build(id) ? "build" : ""));
    if (!mbSel) { $("#mb-edit").innerHTML = ""; return; }
    const lista = (MD.build(mbSel) || []).slice();
    while (lista.length < 6) lista.push(null);
    const casillas = lista.map((n, i) => `<button class="ranura${n ? " llena" : ""}${i === 0 ? " botas" : ""}" data-i="${i}">${n ? window.SELOBJ.imgObj(n) : i === 0 ? "👢" : "+"}</button>`).join("");
    $("#mb-edit").innerHTML = `<div class="ed-caja"><div class="ed-cab">${UI.img(mbSel)}<div><b>${R.nombre(mbSel)}</b><span>${MD.build(mbSel) ? "Usando tu build" : "Sin build propia: se usa la recomendada"}</span></div></div>
      <div class="ranuras">${casillas}</div><div class="ranuras-nom">${lista.filter(Boolean).map(UI.objN).join(" · ") || "Toca una casilla para elegir el objeto"}</div>
      <div class="sim-acc"><button class="btn-mini" data-acc="rec">Copiar la recomendada</button><button class="btn-mini" data-acc="borrar">Borrar mi build</button><button class="btn-mini" data-acc="cerrar">Cerrar</button></div></div>`;
  }
  function recomendada(id) {
    const c = E().campeones[id], B = (window.BUILDS || {})[id];
    const objs = (c.objs || []).slice();
    for (const o of (B && B.final) || []) if (objs.length < 5 && E().objetos[o] && !M.BOTAS.has(o) && !objs.includes(o)) objs.push(o);
    return [c.botas].concat(objs.slice(0, 5));
  }
  $("#mb-buscar").addEventListener("input", pintarBuilds);
  $("#mb-rejilla").addEventListener("click", (ev) => { const b = ev.target.closest(".campeon"); if (!b) return; mbSel = b.dataset.id; pintarBuilds(); window.scrollTo({ top: 0, behavior: "smooth" }); });
  $("#mb-edit").addEventListener("click", (ev) => {
    const r = ev.target.closest(".ranura");
    if (r) {
      const i = +r.dataset.i, lista = (MD.build(mbSel) || []).slice();
      while (lista.length < 6) lista.push(null);
      return window.SELOBJ.abrir({ titulo: (i === 0 ? "Botas" : "Objeto " + i) + " de " + R.nombre(mbSel), sel: lista[i], botas: i === 0,
        alElegir: (n) => { lista[i] = n; MD.guardarBuild(mbSel, lista); pintarBuilds(); recalcular(); } });
    }
    const a = ev.target.closest("[data-acc]"); if (!a) return;
    if (a.dataset.acc === "rec") { MD.guardarBuild(mbSel, recomendada(mbSel)); recalcular(); }
    if (a.dataset.acc === "borrar") { MD.guardarBuild(mbSel, null); recalcular(); }
    if (a.dataset.acc === "cerrar") mbSel = null;
    pintarBuilds();
  });

  // ---------- EDITOR ----------
  const STATS = [["Vida", 0], ["Vida por nivel", 1], ["Regeneración (5 s)", 2], ["Regen. por nivel", 3], ["Daño de ataque", 4], ["Daño por nivel", 5],
    ["Armadura", 6], ["Armadura por nivel", 7], ["Res. mágica", 8], ["RM por nivel", 9], ["Vel. ataque base", 10], ["Ratio vel. ataque", 11],
    ["% vel. ataque por nivel", 12], ["Alcance", 13], ["Vel. de movimiento", 14]];
  const LIN = { b: "Barón", j: "Jungla", m: "Mid", a: "ADC", s: "Support" };
  const CC = { "": "Sin control", stun: "Aturdir", slow: "Ralentizar", root: "Inmovilizar", knock: "Lanzar por el aire", pull: "Atraer", fear: "Miedo", taunt: "Provocar", silence: "Silenciar", blind: "Cegar", supp: "Suprimir" };
  const USAR = { "": "Al empezar", inicio: "Al empezar", ejecutar: "Para rematar", defensa: "Para defenderse", gap: "Para acercarse", kite: "Para alejarse", vsRango: "Solo contra rango", muerte: "Al morir", cc: "Al recibir control", grit: "Con Determinación llena" };
  const TIPOD = { f: "Físico", m: "Mágico", v: "Verdadero" };
  const SUMS = { Flash: "Destello", Ignite: "Ignición", Ghost: "Fantasmal", Exhaust: "Extenuación", Barrier: "Barrera", Heal: "Curar", Teleport: "Teleportar", Cleanse: "Limpiar", Smite: "Golpe" };
  // valores: 50/90/130 (por rango) · 35→245 (por nivel 1→15) · número
  const fmt = (v) => (v == null ? "" : Array.isArray(v) ? v.join("/") : typeof v === "object" && v.lv ? v.lv[0] + "→" + v.lv[1] : String(v));
  function parse(s) {
    s = String(s).trim().replace(/,/g, ".");
    if (!s) return undefined;
    if (s.includes("→") || s.includes("->")) { const [a, b] = s.split(/→|->/).map(Number); return isNaN(a) || isNaN(b) ? undefined : { lv: [a, b] }; }
    if (s.includes("/")) { const l = s.split("/").map(Number); return l.some(isNaN) ? undefined : l; }
    const n = Number(s); return isNaN(n) ? undefined : n;
  }
  let ed = null; // { id, camp, hab: {Q..R}, estilo, sum }
  function abrirEditor(id) {
    const c = E().campeones[id], h = window.HAB[id], ru = (window.RUNAS && window.RUNAS.campeones[id]) || { h: ["Flash", "Ignite"] };
    ed = { id, camp: { n: c.n, l: c.l || "b", melee: !!c.melee, s: c.s.slice() }, hab: {}, estilo: h.estilo || "", sum: ru.h.slice(0, 2) };
    for (const k of ["Q", "W", "E", "R"]) if (h[k]) ed.hab[k] = copia(h[k]);
    pintarEditor();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function campo(lbl, ruta, v, extra) { return `<label class="ed-c"><span>${lbl}</span><input data-r="${ruta}" value="${esc(fmt(v))}" inputmode="decimal" ${extra || ""}></label>`; }
  function sel(lbl, ruta, v, ops) { return `<label class="ed-c"><span>${lbl}</span><select data-r="${ruta}">${Object.entries(ops).map(([k, t]) => `<option value="${k}"${k === (v || "") ? " selected" : ""}>${t}</option>`).join("")}</select></label>`; }
  function habHtml(k) {
    const ab = ed.hab[k];
    if (!ab) return "";
    const d = (ab.d || []).map((c, i) => `<div class="ed-dano"><b>Daño ${i + 1}</b>${sel("Tipo", `${k}.d.${i}.t`, c.t, TIPOD)}${campo("Base", `${k}.d.${i}.b`, c.b)}${campo("Por nivel", `${k}.d.${i}.lv`, c.lv ? { lv: c.lv } : null)}
      ${campo("Ratio AD", `${k}.d.${i}.ad`, c.ad)}${campo("Ratio AD adic.", `${k}.d.${i}.bad`, c.bad)}${campo("Ratio AP", `${k}.d.${i}.ap`, c.ap)}${campo("% vida máx. rival", `${k}.d.${i}.thp`, c.thp)}
      <button class="btn-mini" data-acc="quitarDano" data-k="${k}" data-i="${i}">Quitar este daño</button></div>`).join("");
    const cc = ab.cc || {};
    return `<details class="ed-hab"><summary><b>${k}</b> ${ab.d ? "daño" : ""}${ab.cc ? " · " + (CC[ab.cc.t] || ab.cc.t) : ""}${ab.dash ? " · desplazamiento" : ""}</summary>
      <div class="ed-grid">${campo("Enfriamiento (s)", `${k}.cd`, ab.cd)}${campo("Alcance", `${k}.rango`, ab.rango)}${campo("Lanzamiento (s)", `${k}.lanz`, ab.lanz)}
      ${campo("Retardo hasta golpear (s)", `${k}.retardo`, ab.retardo)}${campo("Desplazamiento", `${k}.dash`, ab.dash)}${sel("Cuándo la usa", `${k}.usar`, ab.usar, USAR)}
      <label class="ed-c ed-chk"><input type="checkbox" data-r="${k}.ss"${ab.ss ? " checked" : ""}><span>Se puede esquivar</span></label></div>
      ${d}<button class="btn-mini" data-acc="addDano" data-k="${k}">+ Añadir daño</button>
      <div class="ed-grid ed-cc">${sel("Control", `${k}.cc.t`, cc.t, CC)}${campo("Duración (s)", `${k}.cc.dur`, cc.dur)}${campo("Ralentización (0-1)", `${k}.cc.v`, cc.v)}</div>
      <details class="ed-json"><summary>Avanzado: todos los datos (JSON)</summary><textarea data-json="${k}" rows="6">${esc(JSON.stringify(ab))}</textarea></details>
    </details>`;
  }
  function pintarEditor() {
    rejilla("#ed-rejilla", $("#ed-buscar").value, (id) => (MD.esNuevo(id) ? "propio" : MD.modificado(id) ? "modificado" : ""));
    if (!ed) { $("#ed-form").innerHTML = ""; return; }
    const id = ed.id, nuevo = MD.esNuevo(id), mod = MD.modificado(id);
    const def = M.estiloDefecto(MD.origen(id));
    $("#ed-form").innerHTML = `<div class="ed-caja">
      <div class="ed-cab">${UI.img(id)}<div><b>${esc(ed.camp.n)}</b><span>${nuevo ? "Campeón propio (kit de " + R.nombre(MD.origen(id)) + ")" : mod ? "Modificado" : "Datos oficiales"}</span></div></div>
      <div class="ed-grid">
        ${nuevo ? `<label class="ed-c"><span>Nombre</span><input data-r="camp.n" value="${esc(ed.camp.n)}"></label>` : ""}
        <div class="ed-c ed-ancho"><span>Líneas</span><div class="ed-lin">${Object.entries(LIN).map(([l, t]) => `<label><input type="checkbox" data-lin="${l}"${ed.camp.l.includes(l) ? " checked" : ""}> ${t}</label>`).join("")}</div></div>
        <label class="ed-c ed-chk"><input type="checkbox" data-r="camp.melee"${ed.camp.melee ? " checked" : ""}><span>Cuerpo a cuerpo</span></label>
        ${sel("Estilo por defecto", "estilo", ed.estilo, Object.assign({ "": "Automático (" + M.ESTILOS[def].n + ")" }, Object.fromEntries(Object.entries(M.ESTILOS).map(([k, e]) => [k, e.n]))))}
        ${sel("Hechizo 1", "sum.0", ed.sum[0], SUMS)}${sel("Hechizo 2", "sum.1", ed.sum[1], SUMS)}
      </div>
      <h3>Estadísticas</h3><div class="ed-grid">${STATS.map(([t, i]) => campo(t, "camp.s." + i, ed.camp.s[i])).join("")}</div>
      <h3>Habilidades</h3><p class="nota">Valores por rango con barras (50/90/130), por nivel con flecha (35→245). Ratios en tanto por uno (0.6 = 60%).</p>
      ${["Q", "W", "E", "R"].map(habHtml).join("")}
      <div class="ed-acc"><button class="btn btn-oro" data-acc="guardar">Guardar y recalcular</button>
        ${mod ? `<button class="btn-mini" data-acc="restaurar">${nuevo ? "Volver al kit copiado" : "Restaurar datos oficiales"}</button>` : ""}
        <button class="btn-mini" data-acc="probar">Probar en el simulador</button>
        <button class="btn-mini" data-acc="crear">Crear campeón propio copiando este</button>
        ${nuevo ? '<button class="btn-mini peligro" data-acc="borrar">Borrar este campeón</button>' : ""}
        <button class="btn-mini" data-acc="cerrar">Cerrar</button></div>
      <p id="ed-msg" class="nota"></p></div>`;
  }
  function poner(ruta, v) {
    const p = ruta.split(".");
    let o = p[0] === "camp" ? ed.camp : p[0] === "sum" ? ed.sum : p[0] === "estilo" ? null : ed.hab;
    if (p[0] === "estilo") { ed.estilo = v; return; }
    if (p[0] === "camp" || p[0] === "sum") p.shift();
    for (let i = 0; i < p.length - 1; i++) { if (o[p[i]] == null) o[p[i]] = {}; o = o[p[i]]; }
    const k = p[p.length - 1];
    if (v === undefined || v === "") delete o[k]; else o[k] = v;
  }
  $("#ed-form").addEventListener("change", (ev) => {
    const el = ev.target;
    if (el.dataset.lin) { const ls = [...$("#ed-form").querySelectorAll("[data-lin]")].filter((x) => x.checked).map((x) => x.dataset.lin).join(""); ed.camp.l = ls || ed.camp.l; return; }
    if (el.dataset.json) {
      try { ed.hab[el.dataset.json] = JSON.parse(el.value); pintarEditor(); } catch (e) { $("#ed-msg").textContent = "El JSON de " + el.dataset.json + " no es válido: " + e.message; }
      return;
    }
    const r = el.dataset.r; if (!r) return;
    let v;
    if (el.type === "checkbox") v = el.checked;
    else if (el.tagName === "SELECT") v = el.value;
    else if (r === "camp.n") v = el.value.trim() || ed.camp.n;
    else v = parse(el.value);
    if (/\.lv$/.test(r)) v = v && v.lv ? v.lv : undefined;
    if (/\.cc\.t$/.test(r) && !v) { delete ed.hab[r[0]].cc; pintarEditor(); return; }
    if (/\.ss$/.test(r) && !v) v = undefined;
    poner(r, v);
    const k = r[0];
    if (ed.hab[k]) { const ta = $("#ed-form").querySelector(`[data-json="${k}"]`); if (ta) ta.value = JSON.stringify(ed.hab[k]); }
  });
  $("#ed-form").addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-acc]"); if (!a) return;
    const id = ed && ed.id, acc = a.dataset.acc;
    if (acc === "addDano") { const ab = ed.hab[a.dataset.k]; (ab.d = ab.d || []).push({ t: "f", b: 50, ad: 0.5 }); return pintarEditor(); }
    if (acc === "quitarDano") { const ab = ed.hab[a.dataset.k]; ab.d.splice(+a.dataset.i, 1); if (!ab.d.length) delete ab.d; return pintarEditor(); }
    if (acc === "cerrar") { ed = null; return pintarEditor(); }
    if (acc === "guardar") return guardarEd();
    if (acc === "restaurar") { MD.restaurar(id); abrirEditor(id); $("#ed-msg").textContent = "Restaurado."; return recalcular(); }
    if (acc === "probar") { window.SIMULADOR.preparar(id, id === "darius" ? "gnar" : "darius"); return UI.irA("sim"); }
    if (acc === "crear") {
      const n = prompt("Nombre del campeón nuevo", "Mi " + R.nombre(id));
      if (!n) return;
      guardarEd(true);
      const nid = MD.crear(MD.origen(id), n.trim());
      if (MD.modificado(id) && !MD.esNuevo(id)) { const d = MD.datos(); MD.guardarCampeon(nid, Object.assign({}, d.camp[id] || {}, { n: n.trim() }), copia(d.hab[id] || {})); }
      abrirEditor(nid); $("#ed-msg").textContent = "Creado. Edítalo y guarda."; recalcular(); return;
    }
    if (acc === "borrar") { if (!confirm("¿Borrar " + R.nombre(id) + "? No se puede deshacer.")) return; MD.borrar(id); ed = null; pintarEditor(); recalcular(); }
  });
  function guardarEd(silencio) {
    const id = ed.id, b = MD.base(MD.origen(id));
    const camp = {};
    if (MD.esNuevo(id) || ed.camp.n !== b.camp.n) camp.n = ed.camp.n;
    if (ed.camp.l !== (b.camp.l || "b")) camp.l = ed.camp.l;
    if (ed.camp.melee !== !!b.camp.melee) camp.melee = ed.camp.melee;
    if (!igual(ed.camp.s, b.camp.s)) camp.s = ed.camp.s;
    const hab = {};
    for (const k of ["Q", "W", "E", "R"]) if (ed.hab[k] && !igual(ed.hab[k], b.hab[k])) hab[k] = ed.hab[k];
    if (ed.estilo) hab.estilo = ed.estilo;
    const sumBase = ((b.runas && b.runas.h) || ["Flash", "Ignite"]).slice(0, 2);
    if (!igual(ed.sum, sumBase)) hab.sum = ed.sum.slice();
    MD.guardarCampeon(id, camp, hab);
    if (!silencio) { pintarEditor(); $("#ed-msg").textContent = "Guardado. Recalculando sus duelos…"; recalcular(); }
  }
  $("#ed-buscar").addEventListener("input", pintarEditor);
  $("#ed-rejilla").addEventListener("click", (ev) => { const b = ev.target.closest(".campeon"); if (b) abrirEditor(b.dataset.id); });

  // ---------- COPIA DE SEGURIDAD ----------
  function pintarCopia() {
    const d = MD.datos();
    const n = (o) => Object.keys(o).length;
    $("#cp-resumen").textContent = `Tienes ${n(d.camp) + n(d.hab) ? MD.editados().filter((id) => MD.modificado(id) && !MD.esNuevo(id)).length : 0} campeones editados, ${n(d.nuevos)} propios y ${n(d.builds)} builds.`;
  }
  $("#cp-exportar").addEventListener("click", async () => {
    const txt = MD.exportar(), nombre = "wr-picks-cambios-" + new Date().toISOString().slice(0, 10) + ".json";
    try {
      const f = new File([txt], nombre, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: "WR Picks" }); $("#cp-msg").textContent = "Listo."; return; }
    } catch (e) { if (e.name === "AbortError") return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" })); a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    try { await navigator.clipboard.writeText(txt); $("#cp-msg").textContent = "Archivo descargado (" + nombre + "). También quedó copiado al portapapeles."; }
    catch (e) { $("#cp-msg").textContent = "Archivo descargado: " + nombre; }
  });
  $("#cp-importar").addEventListener("change", async (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    try {
      MD.importar(await f.text());
      M.misBuilds = MD.datos().builds;
      $("#cp-msg").textContent = "Importado. Recalculando los duelos de los campeones cambiados…";
      pintarCopia(); await recalcular(); $("#cp-msg").textContent = "Importado y recalculado.";
    } catch (e) { $("#cp-msg").textContent = "No se pudo importar: " + e.message; }
    ev.target.value = "";
  });

  window.EDITOR = {
    abrir(v) { if (v === "builds") pintarBuilds(); if (v === "editor") pintarEditor(); if (v === "copia") pintarCopia(); },
  };
  // al abrir la app: recalcula lo que haya cambiado desde la última vez (p. ej. tras una actualización de datos)
  if (MD.editados().length) setTimeout(recalcular, 800);
})();
