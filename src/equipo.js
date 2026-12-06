// Perfil de cada campeón (tipo de daño, control, curación, tanque...), objetos recomendados
// según el rival y puntuación del modo draft por equipos.
(function () {
  "use strict";
  const R = window.RECO;
  const E = () => window.ESTADISTICAS;
  const DURO = new Set(["stun", "knock", "supp", "fear", "taunt", "pull", "root", "charm"]);

  const cachePerfil = {};
  function perfil(id) {
    if (cachePerfil[id]) return cachePerfil[id];
    const c = E().campeones[id], h = window.HAB[id] || {}, txt = JSON.stringify(h);
    let cc = 0;
    for (const k of ["Q", "W", "E", "R"]) {
      const ab = h[k]; if (!ab) continue;
      for (const x of [ab.cc, ab.cc2, ab.ccCada && ab.ccCada.cc, ab.pared && ab.pared.cc, ab.aa && ab.aa.cc]) {
        if (x && DURO.has(x.t)) cc += k === "R" ? 1.5 : 1;
        else if (x && x.t === "slow") cc += 0.3;
      }
    }
    const objs = [c.botas].concat(c.objs || []).map((o) => E().objetos[o] || {});
    const rol = c.rol || "";
    const p = {
      dano: c.adapt || "f",
      cc: Math.round(cc * 10) / 10,
      cura: /"cura"|"vamp"|regenM|"ls"/.test(txt) || objs.some((o) => o.ls || o.vamp),
      escudos: /"escudo"/.test(txt),
      tanque: /Vanguard|Warden|Juggernaut|Tank/.test(rol),
      burst: /Assassin|Burst/.test(rol),
      tirador: /Marksman/.test(rol),
      crit: objs.some((o) => o.crit),
      as: /Marksman/.test(rol) || objs.filter((o) => o.as >= 25).length >= 2,
    };
    return (cachePerfil[id] = p);
  }
  // perfil conjunto de varios rivales (draft)
  function perfilEquipo(ids) {
    const ps = ids.map(perfil), n = ps.length || 1;
    const ap = ps.filter((p) => p.dano === "m").length;
    return {
      dano: ap * 2 > n ? "m" : ap * 2 < n ? "f" : "mixto",
      cc: ps.reduce((s, p) => s + p.cc, 0) / Math.max(1, n / 2.5),
      cura: ps.filter((p) => p.cura).length >= 2,
      escudos: ps.filter((p) => p.escudos).length >= 2,
      tanque: ps.filter((p) => p.tanque).length >= 2,
      burst: ps.filter((p) => p.burst).length >= 2,
      tirador: ps.some((p) => p.tirador),
      crit: ps.some((p) => p.crit),
      as: ps.filter((p) => p.as).length >= 1,
    };
  }

  // situaciones de wildriftfire -> ¿aplica contra este perfil? y por qué (en español)
  const SIT = [
    ["vs Healing", (p) => p.cura, "se cura mucho"],
    ["vs Tanks / Healing", (p) => p.cura || p.tanque, "tanque/curación"],
    ["vs Tanks", (p) => p.tanque, "es tanque"],
    ["vs Ability Power", (p) => p.dano === "m", "daño mágico"],
    ["vs AP / CC", (p) => p.dano === "m" || p.cc >= 2.5, "daño mágico/control"],
    ["vs Attack Damage", (p) => p.dano === "f", "daño físico"],
    ["vs Crowd Control", (p) => p.cc >= 2.5, "mucho control"],
    ["vs Burst Damage", (p) => p.burst, "daño explosivo"],
    ["vs Critical Strike Damage", (p) => p.crit, "críticos"],
    ["vs Critial Strike Damage", (p) => p.crit, "críticos"],
    ["vs Attack Speed", (p) => p.as, "velocidad de ataque"],
    ["vs Shielding", (p) => p.escudos, "escudos"],
  ];
  // objetos para el campeón a contra el rival b (id) o contra un perfil ya calculado
  function objetos(a, rival) {
    const c = E().campeones[a], B = (window.BUILDS || {})[a];
    const botas = (B && B.botas) || c.botas;
    const core = (B && B.core && B.core.length ? B.core : c.objs || []).slice(0, 3);
    const p = typeof rival === "string" ? perfil(rival) : rival;
    const cambios = [], usados = new Set();
    if (B && p) {
      for (const [lab, cond, razon] of SIT) {
        if (!cond(p)) continue;
        for (const s of B.sit) {
          if (s[0] !== lab || !s[2].length || usados.has(s[2].join())) continue;
          usados.add(s[2].join());
          cambios.push({ nuevos: s[2], viejos: s[1], razon });
        }
        if (cambios.length >= 2) break;
      }
    }
    return { botas, core, cambios };
  }

  // ---------- draft ----------
  const LIN = ["b", "j", "m", "a", "s"];
  const fpCache = {};
  function notaCiega(a, l) {
    if (!R.matrizValida()) return 50;
    const k = l + ":" + window.MATRIZ.fecha;
    if (!fpCache[k]) { fpCache[k] = {}; for (const r of R.firstPick()) fpCache[k][r.a] = r.nota; }
    return fpCache[k][a] != null ? fpCache[k][a] : 50;
  }
  function esCounter(a, b) { // a counterea a b en alguna línea
    const cs = (window.RUNAS && window.RUNAS.counters) || {};
    return LIN.some((l) => ((cs[l] || {})[b] || []).includes(a));
  }
  function sinergia(a, b) {
    const B = window.BUILDS || {};
    return ((B[a] && B[a].sin) || []).some((s) => s[0] === b) || ((B[b] && B[b].sin) || []).some((s) => s[0] === a);
  }
  // ---------- deducir la línea de los rivales ----------
  // Popularidad por línea: cuántas veces aparece cada campeón en esa línea en counters y sinergias de wildriftfire.
  let frec = null;
  function frecuencias() {
    if (frec) return frec;
    frec = {};
    const add = (c, l) => { (frec[c] = frec[c] || {})[l] = (frec[c][l] || 0) + 1; };
    const cs = (window.RUNAS && window.RUNAS.counters) || {};
    for (const l of LIN) for (const c in cs[l] || {}) { add(c, l); for (const o of cs[l][c]) add(o, l); }
    for (const b of Object.values(window.BUILDS || {})) for (const s of b.sin || []) add(s[0], s[1]);
    return frec;
  }
  function afinidad(id, l) {
    const ls = (window.ESTADISTICAS.campeones[id] || {}).l || "b";
    if (!ls.includes(l)) return -6; // posible, pero muy raro
    const f = frecuencias()[id] || {};
    let tot = 0; for (const x of ls) tot += f[x] || 0;
    return 2 + (tot ? 4 * (f[l] || 0) / tot : 4 / ls.length);
  }
  // picks: [{ id, l? }] (l = línea fijada a mano). Devuelve [{ id, l, fija, duda }] y por línea { b: id, ... }.
  function asignarLineas(picks) {
    picks = picks.slice(0, 5);
    const n = picks.length, aff = picks.map((p) => Object.fromEntries(LIN.map((l) => [l, p.l ? (p.l === l ? 100 : -1e6) : afinidad(p.id, l)])));
    // mejor[i][l] = mejor total con el pick i en la línea l
    let best = -Infinity, bestAsig = null;
    const mejor = picks.map(() => ({}));
    const usado = new Set(), asig = [];
    (function rec(i, s) {
      if (i === n) {
        if (s > best) { best = s; bestAsig = asig.slice(); }
        asig.forEach((l, k) => { if (!(mejor[k][l] >= s)) mejor[k][l] = s; });
        return;
      }
      for (const l of LIN) if (!usado.has(l)) { usado.add(l); asig.push(l); rec(i + 1, s + aff[i][l]); asig.pop(); usado.delete(l); }
    })(0, 0);
    const res = picks.map((p, i) => {
      const l = bestAsig ? bestAsig[i] : null;
      const otra = Math.max(...LIN.filter((x) => x !== l).map((x) => mejor[i][x] ?? -Infinity));
      return { id: p.id, l, fija: !!p.l, duda: !p.l && best - otra < 1 };
    });
    const porLinea = {}; for (const r of res) if (r.l) porLinea[r.l] = r.id;
    return { picks: res, porLinea };
  }

  // aliados / rivales: { b: id|null, j: ..., ... } ; la línea propia se toma de R.getLinea()
  function draft(aliados, rivales, opciones) {
    const l = R.getLinea();
    const tomados = new Set(Object.values(aliados).concat(Object.values(rivales)).filter(Boolean));
    const misAli = LIN.filter((x) => x !== l && aliados[x]).map((x) => aliados[x]);
    const enem = LIN.filter((x) => rivales[x]).map((x) => rivales[x]);
    const rivalLinea = rivales[l] || null;
    const pref = R.prefs(), dom = new Set(pref.dominados || []);
    const pAli = misAli.map(perfil);
    const apAli = pAli.filter((p) => p.dano === "m").length, adAli = pAli.length - apAli;
    const hayTanque = pAli.some((p) => p.tanque);
    const ccAli = pAli.reduce((s, p) => s + p.cc, 0);
    const pEnem = enem.length ? perfilEquipo(enem) : null;
    const lista = R.ids(l).filter((a) => !tomados.has(a) && (!opciones || !opciones.soloMios || dom.has(a)));
    return lista.map((a) => {
      const p = perfil(a), mot = [];
      let base, bonus = 0;
      if (rivalLinea) base = R.resumen(a, rivalLinea).puntos;
      else base = notaCiega(a, l);
      if (misAli.length >= 2) {
        if (p.dano === "m" && apAli === 0) { bonus += 5; mot.push(["+", "Aporta daño mágico"]); }
        else if (p.dano === "f" && adAli === 0) { bonus += 5; mot.push(["+", "Aporta daño físico"]); }
        else if (p.dano === "m" && apAli >= 3) { bonus -= 4; mot.push(["-", "Demasiado AP"]); }
        else if (p.dano === "f" && adAli >= 3) { bonus -= 4; mot.push(["-", "Demasiado AD"]); }
        if (!hayTanque && p.tanque) { bonus += 5; mot.push(["+", "Primera línea"]); }
        else if (!hayTanque && misAli.length >= 3 && !p.tanque) { bonus -= 2; mot.push(["-", "Sin tanque en el equipo"]); }
        if (ccAli < 3 && p.cc >= 2) { bonus += 3; mot.push(["+", "Aporta control"]); }
      }
      for (const e of enem) {
        if (esCounter(a, e)) { bonus += 3; mot.push(["+", "Counter de " + R.nombre(e)]); }
        if (esCounter(e, a)) { bonus -= 3; mot.push(["-", R.nombre(e) + " le counterea"]); }
      }
      for (const x of misAli) if (sinergia(a, x)) { bonus += 3; mot.push(["+", "Sinergia con " + R.nombre(x)]); }
      if (dom.has(a)) { bonus += R.BONUS.dominado; mot.push(["+", "Lo dominas"]); }
      return { a, base, bonus, final: base + bonus, mot, conRival: !!rivalLinea, obj: objetos(a, rivalLinea || pEnem) };
    }).sort((x, y) => y.final - x.final);
  }

  window.EQUIPO = { perfil, perfilEquipo, objetos, draft, asignarLineas, LIN };
})();
