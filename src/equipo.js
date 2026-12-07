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
    // la tier list de Wild Rift dice en qué líneas se juega de verdad (y cuánto destaca en cada una)
    const TV = { "S+": 2, S: 1, A: 0, B: -1, C: -2, D: -2.5 };
    const t = R.tierDe(id, l);
    return 2 + (tot ? 4 * (f[l] || 0) / tot : 4 / ls.length) + (t ? 2.5 + 0.5 * TV[t] : 0);
  }
  let DUDA = 2.2; // diferencia de afinidad por debajo de la cual una línea se considera dudosa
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
      return { id: p.id, l, fija: !!p.l, duda: !p.l && best - otra < DUDA, margen: best - otra };
    });
    const porLinea = {}; for (const r of res) if (r.l) porLinea[r.l] = r.id;
    // candidatos por línea: rivales que también podrían ir ahí (casi igual de probable), con su peso
    const candidatos = {};
    for (const l of LIN) {
      const c = picks.map((p, i) => ({ id: p.id, g: best - (mejor[i][l] ?? -Infinity) })).filter((x) => x.g < DUDA);
      if (c.length < 2) continue;
      const tot = c.reduce((s, x) => s + Math.exp(-x.g / 2), 0);
      candidatos[l] = c.map((x) => ({ id: x.id, w: Math.exp(-x.g / 2) / tot })).sort((x, y) => y.w - x.w);
    }
    return { picks: res, porLinea, candidatos };
  }

  // aliados / rivales: { b: id|null, j: ..., ... } ; la línea propia se toma de R.getLinea()
  function draft(aliados, rivales, opciones) {
    const l = R.getLinea();
    const tomados = new Set(Object.values(aliados).concat(Object.values(rivales)).filter(Boolean));
    const misAli = LIN.filter((x) => x !== l && aliados[x]).map((x) => aliados[x]);
    const enem = LIN.filter((x) => rivales[x]).map((x) => rivales[x]);
    const rivalLinea = rivales[l] || null;
    // si no está claro quién va en tu línea, se puntúa contra todos los posibles, según lo probable que sea cada uno
    const cands = (opciones && opciones.candidatos) || (rivalLinea ? [{ id: rivalLinea, w: 1 }] : []);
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
      let vsCada = null;
      if (cands.length) {
        vsCada = cands.map((c) => ({ id: c.id, w: c.w, p: R.resumen(a, c.id).puntos }));
        base = Math.round(vsCada.reduce((s, x) => s + x.w * x.p, 0));
      } else base = notaCiega(a, l);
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
      const objVs = cands.length > 1 ? perfilEquipo(cands.map((c) => c.id)) : rivalLinea || pEnem;
      return { a, base, bonus, final: base + bonus, mot, conRival: cands.length > 0, vsCada, obj: objetos(a, objVs) };
    }).sort((x, y) => y.final - x.final);
  }

  // ---------- plan de juego para un pick del draft ----------
  // aliados: { línea: id } sin la tuya; rivales: { línea: id } (líneas deducidas). Devuelve [[título, texto], ...]
  function plan(a, aliados, rivales, cands) {
    const l = R.getLinea(), nom = R.nombre, out = [];
    const rv = rivales[l];
    const linEst = (b) => { const e = R.resumen(a, b).estilo; return `<span class="tag ${e.tipo}">${e.tipo}</span> vs ${nom(b)}: ${e.texto}` + e.avisos.map((x) => " ⚠ " + x).join(""); };
    if (cands && cands.length > 1) {
      out.push(["En línea (no está claro quién va)", cands.map((c) => `<div class="plan-si">Si es ${nom(c.id)} (${Math.round(c.w * 100)}%): ${linEst(c.id)}</div>`).join("")]);
    } else if (rv) {
      out.push(["En línea", linEst(rv)]);
    } else {
      const c = R.curva(a, l);
      if (c) out.push(["En línea", "Aún no se sabe tu rival. " + (c.temprano > 0.1 ? "Eres fuerte en los primeros niveles: busca ventaja antes del nivel 5."
        : c.tarde > c.temprano + 0.1 ? "Escalas con objetos: farmea seguro y pelea a partir del segundo objeto."
        : "Rindes parecido en todas las fases: pelea cuando el rival gaste sus habilidades.")]);
    }
    const jg = rivales.j;
    if (jg && l !== "j") {
      const c = R.curva(jg, "j");
      out.push(["Jungla rival", c && c.temprano > 0.05
        ? `${nom(jg)} presiona temprano: ten visión en el río y no te adelantes sin saber dónde está.`
        : `${nom(jg)} prefiere farmear al inicio: aprovecha para presionar tu línea pronto.`]);
    }
    const ritmo = (m) => {
      const v = Object.keys(m).map((x) => R.curva(m[x], x)).filter(Boolean);
      return v.length ? v.reduce((s, c) => s + c.temprano - c.tarde, 0) / v.length : null;
    };
    const nRiv = Object.keys(rivales).length;
    const rMio = ritmo(Object.assign({}, aliados, { [l]: a })), rSuyo = ritmo(rivales);
    if (nRiv >= 2 && rMio != null && rSuyo != null) {
      const d = rMio - rSuyo;
      out.push(["Ritmo de partida", d > 0.05 ? "Tu equipo pega más fuerte al inicio: pelea dragones y Heraldo pronto y cierra antes de que escalen."
        : d < -0.05 ? "Ellos son más fuertes al inicio: no regales peleas tempranas; tu equipo gana con 3 objetos."
        : "Ritmo parecido: gana quien saque ventaja en las líneas."]);
    }
    const p = perfil(a), carry = rivales.a || rivales.m;
    const tir = Object.values(aliados).find((x) => perfil(x).tirador);
    out.push(["En peleas", p.tanque ? `Entra primero y protege a ${tir ? nom(tir) : "tus tiradores"}; aguanta el daño mientras tu equipo pega.`
      : p.burst ? `Entra por el flanco y elimina a ${carry ? nom(carry) : "su tirador o mago"} antes de que pegue.`
      : p.tirador ? "Quédate detrás de tu primera línea y pega al más cercano sin exponerte."
      : l === "b" ? "Si ganas la línea, presiona la línea lateral (split) y obliga a que vayan por ti; únete al equipo para el Barón."
      : l === "s" ? "Acompaña a tu tirador, protege con tus habilidades y controla la visión del dragón."
      : l === "j" ? "Gankea la línea que esté ganando y asegura dragones y Heraldo."
      : "Empuja tu línea y rota a dragón con tu jungla."]);
    if (nRiv >= 2) {
      const pE = perfilEquipo(Object.values(rivales)), cuid = [];
      if (pE.cc >= 3) cuid.push("tienen mucho control: guarda Destello para escapar");
      if (pE.burst) cuid.push("tienen daño explosivo: no vayas solo sin visión");
      if (pE.cura) cuid.push("se curan mucho: compra pronto heridas graves");
      if (pE.tanque) cuid.push("tienen tanques: la pelea será larga, no gastes todo al inicio");
      if (cuid.length) out.push(["Cuidado", cuid.join("; ").replace(/^./, (x) => x.toUpperCase()) + "."]);
    }
    return out;
  }

  window.EQUIPO = { perfil, plan, perfilEquipo, objetos, draft, asignarLineas, LIN, setDuda: (x) => { DUDA = x; } };
})();
