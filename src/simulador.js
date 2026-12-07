// Simulador (Ajustes → Simulador): enfrenta dos campeones con el nivel y los objetos que elija el usuario
// y reproduce el duelo paso a paso (vida, distancia, enfriamientos y cada golpe).
(function () {
  "use strict";
  const R = window.RECO, M = window.MOTOR, UI = window.UI;
  const $ = (s) => document.querySelector(s);
  const E = () => window.ESTADISTICAS;
  const ORIGEN = { hab: "habilidad", aa: "básico", pas: "pasiva", obj: "objeto", runa: "runa", hech: "hechizo" };
  const TIPO = { f: "físico", m: "mágico", v: "verdadero" };

  // ---------- estado (se guarda en el móvil) ----------
  function porDefecto(id, nivel) {
    const c = E().campeones[id], B = (window.BUILDS || {})[id];
    const objs = (c.objs || []).slice();
    for (const o of (B && B.final) || []) if (objs.length < 5 && E().objetos[o] && !M.BOTAS.has(o) && !objs.includes(o)) objs.push(o);
    nivel = nivel || 9;
    // objetos típicos según el nivel: 1 hacia el nivel 5-6, 2 hacia el 9, 3 hacia el 12...
    const n = nivel < 4 ? 0 : nivel < 7 ? 1 : nivel < 10 ? 2 : nivel < 13 ? 3 : nivel < 15 ? 4 : 5;
    return { id, nivel, objs: n ? [c.botas].concat(objs.slice(0, n)) : [] };
  }
  let st = (() => { try { return JSON.parse(localStorage.getItem("wr-sim") || "null"); } catch (e) { return null; } })();
  if (!st || !E().campeones[st.A && st.A.id] || !E().campeones[st.B && st.B.id]) st = { A: porDefecto("gnar"), B: porDefecto("darius"), modo: "allin" };
  const guardar = () => { try { localStorage.setItem("wr-sim", JSON.stringify(st)); } catch (e) {} };

  // ---------- objetos disponibles (los que tienen estadísticas en el motor) ----------
  const porNombre = (a, b) => UI.objN(a).localeCompare(UI.objN(b));
  const todos = () => Object.keys(E().objetos);
  const botas = () => todos().filter((o) => M.BOTAS.has(o)).sort(porNombre);
  const objetos = () => todos().filter((o) => !M.BOTAS.has(o)).sort(porNombre);
  const opciones = (lista, sel, vacio) => `<option value="">${vacio}</option>` + lista.map((o) => `<option value="${o.replace(/"/g, "&quot;")}"${o === sel ? " selected" : ""}>${UI.objN(o)}</option>`).join("");

  function lado(k) {
    const s = st[k], c = E().campeones[s.id];
    const niveles = Array.from({ length: 15 }, (_, i) => `<option${i + 1 === s.nivel ? " selected" : ""}>${i + 1}</option>`).join("");
    return `<div class="sim-cab ${k === "B" ? "riv" : ""}">
        <button class="sim-camp" data-k="${k}" data-acc="elegir">${UI.img(s.id)}</button>
        <div><b>${c.n}</b><span>${c.rol || ""}</span></div>
        <label class="sim-nivel">Nv <select data-k="${k}" data-campo="nivel">${niveles}</select></label>
      </div>
      <div class="sim-objs">
        <select data-k="${k}" data-campo="0">${opciones(botas(), s.objs[0], "Sin botas")}</select>
        ${[1, 2, 3, 4, 5].map((i) => `<select data-k="${k}" data-campo="${i}">${opciones(objetos(), s.objs[i], "— Objeto " + i + " —")}</select>`).join("")}
      </div>
      <div class="sim-acc"><button class="btn-mini" data-k="${k}" data-acc="rec">Build recomendada</button><button class="btn-mini" data-k="${k}" data-acc="nada">Sin objetos</button></div>`;
  }
  function pintar() {
    $("#sim-A").innerHTML = lado("A");
    $("#sim-B").innerHTML = lado("B");
    document.querySelectorAll("#sim-modo button").forEach((b) => b.classList.toggle("on", b.dataset.m === st.modo));
  }

  for (const s of ["#sim-A", "#sim-B"]) {
    $(s).addEventListener("change", (ev) => {
      const el = ev.target, k = el.dataset.k; if (!k) return;
      if (el.dataset.campo === "nivel") st[k].nivel = +el.value; else st[k].objs[+el.dataset.campo] = el.value || null;
      guardar();
    });
    $(s).addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-acc]"); if (!b) return;
      const k = b.dataset.k;
      if (b.dataset.acc === "elegir") return abrirPicker(k);
      if (b.dataset.acc === "rec") st[k] = porDefecto(st[k].id, st[k].nivel);
      if (b.dataset.acc === "nada") st[k].objs = [];
      guardar(); pintar();
    });
  }
  document.querySelectorAll("#sim-modo button").forEach((b) => b.addEventListener("click", () => { st.modo = b.dataset.m; guardar(); pintar(); }));

  // ---------- elegir campeón ----------
  let ladoSel = null;
  function abrirPicker(k) { ladoSel = k; $("#sim-buscar").value = ""; pintarPicker(); $("#sim-picker").hidden = false; $("#sim-picker").scrollTop = 0; }
  function pintarPicker() {
    const q = UI.sinAcentos($("#sim-buscar").value.trim());
    const ids = UI.ordenar(R.todosIds().filter((id) => !q || UI.sinAcentos(R.nombre(id)).includes(q) || id.includes(q)));
    $("#sim-rejilla").innerHTML = UI.filasLetra(ids, (id) => UI.tile(id)) || '<p class="vacio">Nada con ese nombre.</p>';
  }
  $("#sim-buscar").addEventListener("input", pintarPicker);
  $("#sim-cerrar").addEventListener("click", () => { $("#sim-picker").hidden = true; });
  $("#sim-rejilla").addEventListener("click", (ev) => {
    const b = ev.target.closest(".campeon"); if (!b || !ladoSel) return;
    st[ladoSel] = porDefecto(b.dataset.id, st[ladoSel].nivel); guardar();
    $("#sim-picker").hidden = true; pintar();
  });

  // ---------- simular ----------
  let rep = null; // { frames, log, r }
  function simular() {
    const frames = [], log = [];
    const conf = (s) => ({ nivel: s.nivel, objs: s.objs.filter(Boolean) });
    const r = M.simular(st.A.id, st.B.id, st.A.nivel, 0, st.modo, log, { A: conf(st.A), B: conf(st.B), frames });
    rep = { frames, log: log.filter((e) => e[2].startsWith("CAST") || e[2].startsWith("HUYE") || e[4] >= 1), r, i: 0 };
    $("#sim-res").hidden = false;
    pintarResumen(r);
    pintarStats();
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

  function pintarStats() {
    const fila = (s) => {
      const lista = s.objs.filter(Boolean), x = M.stats(s.id, s.nivel, lista.filter((o) => !M.BOTAS.has(o)).length, lista);
      const as = Math.min(2.5, x.asBase + x.asRatio * x.asBonus);
      return [Math.round(x.hp), Math.round(x.ad), Math.round(x.ap), Math.round(x.armor), Math.round(x.mr), as.toFixed(2), Math.round(x.rango), Math.round(x.ms)];
    };
    const a = fila(st.A), b = fila(st.B);
    const nombres = ["Vida", "Daño de ataque", "Poder de habilidad", "Armadura", "Resistencia mágica", "Vel. de ataque", "Alcance", "Vel. de movimiento"];
    $("#sim-stats").innerHTML = `<table><tr><th></th><th>${R.nombre(st.A.id)}</th><th>${R.nombre(st.B.id)}</th></tr>` +
      nombres.map((n, i) => `<tr><td>${n}</td><td>${a[i]}</td><td>${b[i]}</td></tr>`).join("") + "</table><p class=\"nota\">Sin contar runas ni efectos temporales.</p>";
  }

  // ---------- repetición ----------
  let timer = null, vel = 1;
  const HAB = ["Q", "W", "E", "R"];
  function prepararRepeticion() {
    parar();
    $("#rep-nA").textContent = R.nombre(st.A.id); $("#rep-nB").textContent = R.nombre(st.B.id);
    $("#rep-cA").innerHTML = UI.img(st.A.id); $("#rep-cB").innerHTML = UI.img(st.B.id);
    $("#rep-barra").max = rep.frames.length - 1; $("#rep-barra").value = 0;
    rep.i = 0; rep.tPrev = -1;
    $("#rep-log").innerHTML = "";
    pintarFrame(false);
  }
  function chips(k, f) {
    const s = st[k], h = window.HAB[s.id], cd = f["cd" + k];
    const rangos = M.rangos(h, s.nivel);
    const flash = window.RUNAS && window.RUNAS.campeones[s.id] && window.RUNAS.campeones[s.id].h.includes("Flash");
    return HAB.map((x) => {
      if (!h[x] || rangos[x] <= 0) return `<span class="cd no">${x}</span>`;
      const c = cd[x];
      return `<span class="cd${c > 0.05 ? " usado" : ""}">${x}${c > 0.05 ? "<i>" + Math.ceil(c) + "</i>" : ""}</span>`;
    }).join("") + (flash ? `<span class="cd${f["f" + k] ? " usado" : ""}">D</span>` : "");
  }
  function posiciones(d) {
    const W = $("#rep-pista").clientWidth || 320, ico = 40, x0 = 6;
    const xB = x0 + Math.min(W - ico - x0 * 2, (d / 1300) * (W - ico - x0 * 2) + 4);
    return [x0, xB];
  }
  function lineaLog(e) {
    const quien = R.nombre(e[6] === "A" ? st.A.id : st.B.id), cls = e[6] === "A" ? "a" : "b";
    if (e[2].startsWith("CAST ")) return `<li class="${cls}"><span>${e[0].toFixed(1)} s</span> ${quien} lanza <b>${e[2].slice(5)}</b></li>`;
    if (e[2].startsWith("HUYE")) return `<li class="${cls}"><span>${e[0].toFixed(1)} s</span> ${quien} <b>huye</b> (${e[2].slice(5)})</li>`;
    const o = ORIGEN[e[2].split(":")[0]] || e[2];
    return `<li class="${cls}"><span>${e[0].toFixed(1)} s</span> ${quien} · ${o} <b class="t-${e[3]}">${e[4]}</b> ${TIPO[e[3]] || ""}</li>`;
  }
  function popup(e) {
    const p = document.createElement("span");
    const [xA, xB] = posiciones(rep.frames[rep.i].d);
    let txt, x, cls;
    if (e[2].startsWith("CAST ")) { txt = e[2].slice(5); x = e[6] === "A" ? xA : xB; cls = "lanza"; }
    else if (e[2].startsWith("HUYE")) { txt = "¡Huye!"; x = e[6] === "A" ? xA : xB; cls = "lanza"; }
    else { if (e[4] < 1) return; txt = e[4]; x = e[6] === "A" ? xB : xA; cls = "t-" + e[3]; }
    p.className = "rep-pop " + cls; p.textContent = txt; p.style.left = x + 6 + "px";
    $("#rep-pista").appendChild(p);
    setTimeout(() => p.remove(), 900 / vel);
  }
  function pintarFrame(conPops) {
    const f = rep.frames[rep.i];
    $("#rep-hA").style.width = (100 * f.hpA / f.mA) + "%"; $("#rep-hB").style.width = (100 * f.hpB / f.mB) + "%";
    $("#rep-pA").textContent = Math.round(f.hpA); $("#rep-pB").textContent = Math.round(f.hpB);
    const [xA, xB] = posiciones(f.d);
    $("#rep-cA").style.left = xA + "px"; $("#rep-cB").style.left = xB + "px";
    $("#rep-cA").classList.toggle("cc", f.ccA); $("#rep-cB").classList.toggle("cc", f.ccB);
    $("#rep-cdA").innerHTML = chips("A", f); $("#rep-cdB").innerHTML = chips("B", f);
    $("#rep-d").textContent = f.d; $("#rep-t").textContent = f.t.toFixed(1);
    // eventos hasta este momento
    const nuevos = rep.log.filter((e) => e[0] > rep.tPrev && e[0] <= f.t + 1e-6);
    if (rep.tPrev < 0 || f.t < rep.tPrev) $("#rep-log").innerHTML = rep.log.filter((e) => e[0] <= f.t + 1e-6).map(lineaLog).reverse().join("");
    else if (nuevos.length) $("#rep-log").insertAdjacentHTML("afterbegin", nuevos.map(lineaLog).reverse().join(""));
    if (conPops) nuevos.forEach(popup);
    rep.tPrev = f.t;
    $("#rep-barra").value = rep.i;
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
    vel = vel === 1 ? 0.5 : vel === 0.5 ? 2 : 1; $("#rep-vel").textContent = "x" + vel;
    if (timer) { clearInterval(timer); timer = setInterval(paso, 100 / vel); }
  });
  $("#rep-barra").addEventListener("input", () => { if (!rep) return; parar(); rep.i = +$("#rep-barra").value; pintarFrame(false); });

  window.SIMULADOR = {
    abrir() { pintar(); },
    // desde "Ganar línea": tu campeón contra el rival, con la build recomendada
    preparar(a, b) { st.A = porDefecto(a, st.A.nivel); st.B = porDefecto(b, st.B.nivel); guardar(); pintar(); setTimeout(simular, 50); },
  };
})();
