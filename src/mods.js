// Personalización guardada en el móvil (localStorage "wr-mods"): una capa encima de los datos oficiales que las
// actualizaciones nunca pisan. Se aplica antes de cargar el motor.
//   camp[id]   -> cambios en ESTADISTICAS.campeones[id] (n, l, melee, s[15])
//   hab[id]    -> habilidades Q/W/E/R completas, estilo por defecto y hechizos (sum: ["Flash", "Ignite"])
//   nuevos[id] -> campeón propio creado copiando el kit de otro: { base, n, t (fecha) }
//   builds[id] -> mi build: [botas, objeto1..5]; se usa cuando YO juego ese campeón
//   t[id]      -> fecha del último cambio de cada campeón (para recalcular solo lo editado)
(function () {
  "use strict";
  const CLAVE = "wr-mods";
  const vacio = () => ({ v: 1, camp: {}, hab: {}, nuevos: {}, builds: {}, t: {} });
  let mods;
  try { mods = Object.assign(vacio(), JSON.parse(localStorage.getItem(CLAVE) || "null") || {}); } catch (e) { mods = vacio(); }
  const copia = (x) => JSON.parse(JSON.stringify(x));
  const E = window.ESTADISTICAS, H = window.HAB, RU = window.RUNAS;

  // Copia de los datos oficiales (antes de aplicar nada): la firma de la matriz precalculada se calcula
  // con ellos, así que la matriz oficial sigue valiendo y solo se recalculan los campeones editados.
  // Se hace solo si hay (o va a haber) cambios, para no gastar tiempo al abrir la app.
  let base = null;
  function asegurarBase() {
    if (base) return;
    window.MODS_BASE = { hab: JSON.stringify(H), est: JSON.stringify(E.campeones), runas: JSON.stringify(RU || null) };
    base = { camp: JSON.parse(window.MODS_BASE.est), hab: JSON.parse(window.MODS_BASE.hab), runas: RU ? copia(RU.campeones) : {} };
  }

  function aplicar(id) {
    asegurarBase();
    const nv = mods.nuevos[id];
    const origen = nv ? nv.base : id;
    if (!base.camp[origen] || !base.hab[origen]) return;
    E.campeones[id] = Object.assign(copia(base.camp[origen]), nv ? { n: nv.n } : {}, mods.camp[id] || {});
    H[id] = copia(base.hab[origen]);
    const h = mods.hab[id] || {};
    for (const k of ["Q", "W", "E", "R"]) if (h[k]) H[id][k] = copia(h[k]);
    if (h.estilo) H[id].estilo = h.estilo; else delete H[id].estilo;
    if (RU) {
      const r = base.runas[origen] ? copia(base.runas[origen]) : { h: ["Flash", "Ignite"], r: [] };
      if (h.sum) r.h = h.sum.slice();
      RU.campeones[id] = r;
    }
    if (nv && window.BUILDS && window.BUILDS[origen]) window.BUILDS[id] = window.BUILDS[origen];
  }
  function quitarNuevo(id) { delete E.campeones[id]; delete H[id]; if (RU) delete RU.campeones[id]; if (window.BUILDS) delete window.BUILDS[id]; }
  for (const id of new Set([...Object.keys(mods.nuevos), ...Object.keys(mods.camp), ...Object.keys(mods.hab)])) aplicar(id);

  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(mods)); } catch (e) {} };
  const marcar = (id) => { mods.t[id] = Date.now(); };
  const editados = () => [...new Set([...Object.keys(mods.nuevos), ...Object.keys(mods.camp), ...Object.keys(mods.hab), ...Object.keys(mods.builds)])];

  window.MODS = {
    datos: () => mods,
    base: (id) => (asegurarBase(), { camp: base.camp[id], hab: base.hab[id], runas: base.runas[id] }),
    esNuevo: (id) => !!mods.nuevos[id],
    origen: (id) => (mods.nuevos[id] ? mods.nuevos[id].base : id),
    modificado: (id) => !!(mods.nuevos[id] || mods.camp[id] || mods.hab[id]),
    editados,
    build: (id) => mods.builds[id] || null,
    // guarda los cambios de un campeón (datos, habilidades, estilo, hechizos)
    guardarCampeon(id, camp, hab) {
      asegurarBase();
      if (camp && Object.keys(camp).length) mods.camp[id] = camp; else delete mods.camp[id];
      if (hab && Object.keys(hab).length) mods.hab[id] = hab; else delete mods.hab[id];
      marcar(id); aplicar(id); guardar();
    },
    guardarBuild(id, lista) {
      if (lista && lista.some(Boolean)) mods.builds[id] = lista.slice(0, 6); else delete mods.builds[id];
      marcar(id); guardar();
      if (window.MOTOR) window.MOTOR.misBuilds = mods.builds;
    },
    restaurar(id) {
      asegurarBase();
      delete mods.camp[id]; delete mods.hab[id]; marcar(id);
      if (mods.nuevos[id]) aplicar(id); else { E.campeones[id] = copia(base.camp[id]); H[id] = copia(base.hab[id]); if (RU && base.runas[id]) RU.campeones[id] = copia(base.runas[id]); }
      guardar();
    },
    crear(origen, nombre) {
      asegurarBase();
      let id = "mi" + origen.replace(/[^a-z0-9]/g, ""), n = 2;
      while (E.campeones[id]) id = "mi" + origen + n++;
      mods.nuevos[id] = { base: origen, n: nombre || "Mi " + base.camp[origen].n };
      marcar(id); aplicar(id); guardar();
      return id;
    },
    borrar(id) {
      if (!mods.nuevos[id]) return;
      delete mods.nuevos[id]; delete mods.camp[id]; delete mods.hab[id]; delete mods.builds[id]; marcar(id);
      quitarNuevo(id); guardar();
    },
    exportar: () => JSON.stringify(mods, null, 1),
    importar(txt) {
      asegurarBase();
      const m = JSON.parse(txt);
      if (!m || m.v !== 1 || typeof m.camp !== "object") throw new Error("El archivo no es una copia de WR Picks");
      for (const id of Object.keys(mods.nuevos)) quitarNuevo(id);
      for (const id of editados()) if (!mods.nuevos[id] && base.camp[id]) { E.campeones[id] = copia(base.camp[id]); H[id] = copia(base.hab[id]); }
      mods = Object.assign(vacio(), m);
      for (const id of Object.keys(mods.t)) mods.t[id] = Date.now();
      for (const id of new Set([...Object.keys(mods.nuevos), ...Object.keys(mods.camp), ...Object.keys(mods.hab)])) aplicar(id);
      guardar();
    },
  };
})();
