// Selector de objetos con iconos, por categorías (simulador, Mis builds).
// SELOBJ.abrir({ titulo, sel, botas: true|false, alElegir(nombre|null) })
(function () {
  "use strict";
  const M = window.MOTOR, UI = window.UI;
  const E = () => window.ESTADISTICAS;
  const slug = (n) => n.toLowerCase().replace(/['.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const icono = (n) => (window.ICONOS_OBJ && window.ICONOS_OBJ[slug(n)]) || `icons/obj/${slug(n)}.jpg`;
  const imgObj = (n, extra) => `<img src="${icono(n)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'" ${extra || ""}>`;

  const CATS = [
    ["botas", "Botas"], ["fis", "Daño físico"], ["crit", "Crítico y vel. ataque"], ["mag", "Magia"], ["tanque", "Tanque"], ["otros", "Otros"],
  ];
  function categoria(n) {
    if (M.BOTAS.has(n)) return "botas";
    const o = E().objetos[n] || {};
    if (o.ap || o.mpen || o.mpenflat) return "mag";
    if (o.crit || (o.as >= 25 && !o.hp)) return "crit";
    if (o.ad || o.armpenflat || o.armpen || o.lifesteal) return "fis";
    if (o.hp || o.armor || o.mr) return "tanque";
    return "otros";
  }
  // texto corto con lo que da el objeto
  const ETQ = { hp: "Vida", ad: "Daño", ap: "Poder", armor: "Armadura", mr: "Res. mág.", as: "% Vel. atq.", ah: "Aceleración", crit: "% Crítico",
    armpenflat: "Letalidad", armpen: "% Pen. armadura", mpenflat: "Pen. mágica", mpen: "% Pen. mágica", lifesteal: "% Robo de vida", ms: "% Vel. mov.", msflat: "Vel. mov.", tenacity: "% Tenacidad" };
  const resumen = (n) => Object.entries(E().objetos[n] || {}).filter(([k, v]) => ETQ[k] && v).map(([k, v]) => `+${v} ${ETQ[k]}`).join(" · ");

  // ---------- capa ----------
  const capa = document.createElement("div");
  capa.className = "picker selobj"; capa.hidden = true;
  capa.innerHTML = `<div class="picker-cab"><input type="search" placeholder="Buscar objeto" autocomplete="off"><button class="btn-mini" data-acc="quitar">Quitar</button><button class="btn-mini" data-acc="cerrar">✕</button></div>
    <p class="picker-tit"></p><div class="so-cats"></div><div class="so-info"></div><div class="so-rejilla"></div>`;
  document.body.appendChild(capa);
  const q = (s) => capa.querySelector(s);
  let op = null, cat = "todas", marcado = null;

  function pintar() {
    const busca = UI.sinAcentos(q("input").value.trim());
    let lista = Object.keys(E().objetos).filter((n) => (op.botas === true ? M.BOTAS.has(n) : op.botas === false ? !M.BOTAS.has(n) : true));
    const cats = CATS.filter(([k]) => lista.some((n) => categoria(n) === k));
    q(".so-cats").innerHTML = cats.length > 1 ? [["todas", "Todas"]].concat(cats).map(([k, t]) => `<button data-cat="${k}" class="${k === cat ? "on" : ""}">${t}</button>`).join("") : "";
    if (busca) { const ok = new Set(window.BUSCAR.filtrar(busca, lista.map((n) => ({ id: n, nombres: [UI.objN(n), n] })))); lista = lista.filter((n) => ok.has(n)); }
    else if (cat !== "todas") lista = lista.filter((n) => categoria(n) === cat);
    const grupos = (busca || cat !== "todas" ? [["", ""]] : cats).map(([k, t]) => {
      const items = lista.filter((n) => !k || categoria(n) === k).sort((a, b) => UI.objN(a).localeCompare(UI.objN(b)));
      if (!items.length) return "";
      return (t ? `<h3>${t}</h3>` : "") + `<div class="so-grid">` + items.map((n) =>
        `<button class="so-obj${n === op.sel ? " sel" : ""}${n === marcado ? " marc" : ""}" data-n="${n.replace(/"/g, "&quot;")}">${imgObj(n)}<span>${UI.objN(n)}</span></button>`).join("") + "</div>";
    }).join("");
    q(".so-rejilla").innerHTML = grupos || '<p class="vacio">Ningún objeto con ese nombre.</p>';
    q(".so-info").innerHTML = marcado ? `<b>${UI.objN(marcado)}</b> ${resumen(marcado) || ""}<button class="btn btn-oro" data-acc="usar">Elegir</button>` : "";
  }
  capa.addEventListener("click", (ev) => {
    const c = ev.target.closest("[data-cat]"); if (c) { cat = c.dataset.cat; marcado = null; pintar(); return; }
    const o = ev.target.closest(".so-obj");
    // primer toque: muestra lo que da; segundo toque (o "Elegir"): lo elige
    if (o) { if (marcado === o.dataset.n) return elegir(marcado); marcado = o.dataset.n; pintar(); return; }
    const a = ev.target.closest("[data-acc]"); if (!a) return;
    if (a.dataset.acc === "cerrar") cerrar();
    if (a.dataset.acc === "quitar") elegir(null);
    if (a.dataset.acc === "usar") elegir(marcado);
  });
  q("input").addEventListener("input", () => { marcado = null; pintar(); });
  function elegir(n) { const f = op.alElegir; cerrar(); f(n); }
  function cerrar() { capa.hidden = true; op = null; }

  window.SELOBJ = {
    abrir(o) {
      op = o; cat = "todas"; marcado = null; q("input").value = "";
      q(".picker-tit").textContent = o.titulo || "Elige un objeto · toca para ver qué da, toca otra vez para elegir";
      pintar(); capa.hidden = false; capa.scrollTop = 0;
    },
    icono, imgObj, categoria, resumen,
  };
})();
