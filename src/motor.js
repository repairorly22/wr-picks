// Motor de duelo 1v1 para la línea del barón (Wild Rift).
//
// Simula una pelea en pasos de 0.05 s entre dos campeones a un nivel y número de objetos dados:
// estadísticas por nivel, objetos, habilidades por rango, mitigación (armadura/RM, penetración,
// daño verdadero), escudos, curaciones, control (aturdir, silenciar, cegar, ralentizar...),
// distancia y kiteo (quien tiene más alcance retrocede entre ataques).
//
// Formato de habilidad (data/habilidades*.js), todos los campos opcionales:
//   cd, rango, lanz (tiempo de lanzamiento), retardo, bloquea (s sin actuar), canal (sin básicos),
//   ss (habilidad esquivable: se aplica % de acierto), d: [componentes de daño], cc / cc2, dash,
//   aa (potencia el siguiente básico), reset (reinicia el básico), buff / buff2, escudo, cura,
//   debuff, ticks {n, cada}, veces/entre/escala (recastes), segundo (efecto posterior),
//   usar: inicio | ejecutar | defensa | gap | grit | kite | vsRango | muerte | cc,
//   pasiva: estadísticas pasivas según el rango de la habilidad.
// Componente de daño: t (f físico, m mágico, v verdadero), b (base por rango), lv [min,max] por nivel,
//   ad, bad (AD adicional), ap, thp (% vida máx. objetivo), tcur (% vida actual), tmiss (% vida perdida),
//   mhp / bhp (% vida máx./adicional propia), arm/barm/bmr, tbhp, min, ampMiss, apThp.
(function () {
  "use strict";
  // ver: súbela cada vez que cambie la lógica del motor (invalida la matriz precalculada)
  const BOTAS = new Set(["Plated Steelcaps", "Mercury's Treads", "Boots of Mana", "Ionian Boots of Lucidity", "Gluttonous Greaves",
    "Berserker's Greaves", "Boots of Dynamism", "Boots of Swiftness"]);
  const CFG = { ver: 9, dt: 0.05, tAllIn: 10, tTrade: 3.5, acierto: 0.7, kite: 0.55, critDmg: 1.75 };

  // ---------- utilidades de valores ----------
  function lvVal(x, nivel) {
    if (x && typeof x === "object" && !Array.isArray(x) && x.lv) return x.lv[0] + ((x.lv[1] - x.lv[0]) * (nivel - 1)) / 14;
    return x;
  }
  function rk(x, rank, nivel) {
    x = lvVal(x, nivel);
    if (Array.isArray(x)) return x[Math.max(0, Math.min(x.length - 1, rank - 1))];
    return x == null ? 0 : x;
  }

  // ---------- rangos de habilidades por nivel ----------
  function rangos(h, nivel) {
    const r = { Q: 0, W: 0, E: 0, R: 0 };
    const maxB = h.rangos5 ? 5 : 4;
    for (let L = 1; L <= nivel; L++) {
      if (!h.rangos5 && (L === 5 || L === 9 || L === 13)) { r.R++; continue; }
      if (L <= 3) { r[h.inicio[L - 1]]++; continue; }
      const cap = Math.ceil(L / 2);
      let ok = false;
      for (const k of h.max) if (r[k] < maxB && r[k] < cap) { r[k]++; ok = true; break; }
      if (!ok) for (const k of "QWE") if (r[k] < maxB) { r[k]++; break; }
    }
    return r;
  }

  // ---------- estadísticas ----------
  // lista (opcional): objetos elegidos a mano (botas incluidas) en lugar de la build del campeón
  const nomObj = (o) => (typeof o === "string" ? o : o && o.n);
  function stats(id, nivel, nObjs, lista) {
    const c = window.ESTADISTICAS.campeones[id];
    const s = c.s, h = window.HAB[id] || {};
    const L = nivel - 1;
    const st = {
      hpBase: s[0] + s[1] * L, regen: (s[2] + s[3] * L) / 5, adBase: s[4] + s[5] * L,
      armBase: s[6] + s[7] * L, mrBase: s[8] + s[9] * L, asBase: s[10], asRatio: s[11],
      asBonus: (s[12] * L) / 100, rango: s[13], msBase: s[14], melee: c.melee,
      hpB: 0, adB: 0, ap: 0, armB: 0, mrB: 0, ah: 0, leth: 0, arpen: 0, mpenFlat: 0, mpenPct: 0,
      crit: 0, ls: 0, vamp: 0, vampFis: 0, tenac: 0, msFlat: 0, msPct: 0, resPct: 0, armorPct: 0, redFis: 0,
    };
    const objs = lista ? lista.filter(Boolean) : nObjs >= 1 ? [c.botas].concat(c.objs.slice(0, nObjs)) : [];
    let apItems = 0, hpItems = 0;
    // un objeto a medio comprar llega como { n, f }: da la fracción f de sus estadísticas y no tiene pasivas
    for (const o of objs) {
      const it = window.ESTADISTICAS.objetos[nomObj(o)] || {}, m = typeof o === "string" ? 1 : o.f || 0;
      hpItems += m * (it.hp || 0); st.adB += m * (it.ad || 0); apItems += m * (it.ap || 0);
      st.armB += m * (it.armor || 0); st.mrB += m * (it.mr || 0); st.asBonus += m * (it.as || 0) / 100; st.ah += m * (it.ah || 0);
      st.leth += m * (it.armpenflat || 0); st.mpenFlat += m * (it.mpenflat || 0); st.crit += m * (it.crit || 0) / 100;
      st.ls += m * (it.lifesteal || 0) / 100; st.tenac += m * (it.tenacity || 0) / 100; st.msFlat += m * (it.msflat || 0);
      st.msPct += m * (it.ms || 0) / 100; st.mpenPct += m * (it.mpen || 0) / 100;
      if (m === 1) st.arpenObj = Math.max(st.arpenObj || 0, (it.armpen || 0) / 100);
    }
    st.objs = new Set(objs.filter((o) => typeof o === "string"));
    st.hpB = hpItems; st.ap = apItems * (st.objs.has("Rabadon's Deathcap") ? 1.35 : 1);
    if (h.esp === "vladimir") { st.hpB = hpItems + 1.5 * apItems; st.ap = apItems + 0.05 * hpItems; }
    const P = h.P || {};
    if (P.stats) {
      st.armB += lvVal(P.stats.armor, nivel) || 0; st.mrB += lvVal(P.stats.mr, nivel) || 0;
      st.asBonus += lvVal(P.stats.as, nivel) || 0; st.mpenPct += lvVal(P.stats.mpenPct, nivel) || 0;
    }
    if (P.vampFis) st.vampFis += lvVal(P.vampFis, nivel);
    if (P.apFase) st.ap += P.apFase[Math.min(2, nObjs)] || 0;
    if (P.adPct) st.adB += (st.adBase + st.adB) * lvVal(P.adPct, nivel);
    if (P.crit) st.crit += lvVal(P.crit, nivel);
    const r = rangos(h, nivel);
    for (const k of ["Q", "W", "E", "R"]) {
      const ab = h[k];
      if (!ab || !ab.pasiva || r[k] <= 0) continue;
      const p = ab.pasiva, rr = r[k];
      st.vamp += rk(p.vamp, rr, nivel); st.arpen += rk(p.arpen, rr, nivel); st.adB += rk(p.ad, rr, nivel);
      st.resPct += rk(p.resPct, rr, nivel); st.armorPct += rk(p.armorPct, rr, nivel); st.asBonus += rk(p.as, rr, nivel);
      st.armB += rk(p.armor, rr, nivel); st.mrB += rk(p.mr, rr, nivel); st.msPct += rk(p.msPct, rr, nivel);
      st.redFis += rk(p.redFis, rr, nivel);
    }
    if (P.pctBonus) { const p = lvVal(P.pctBonus, nivel); st.hpB *= 1 + p; st.armB *= 1 + p; st.mrB *= 1 + p; }
    if (h.esp === "kayle") { if (nivel >= 5) { st.rango = 525; st.melee = false; } if (nivel >= 13) st.rango = 575; }
    if (h.esp === "gnar") { st.rango = lvVal({ lv: [400, 550] }, nivel); st.asBonus += lvVal({ lv: [0, 0.9] }, nivel); st.msBase += lvVal({ lv: [0, 20] }, nivel); }
    if (h.esp === "yasuo" || h.esp === "yone") st.crit = Math.min(1, st.crit * 2);
    if (h.esp === "nasus") st.nasus = 12 * (nivel - 1);
    if (P.rangoLv) st.rango = lvVal(P.rangoLv, nivel);
    st.hp = st.hpBase + st.hpB;
    st.ad = st.adBase + st.adB;
    st.armor = (st.armBase + st.armB) * (1 + st.armorPct) * (1 + st.resPct);
    st.mr = (st.mrBase + st.mrB) * (1 + st.resPct);
    st.ms = (st.msBase + st.msFlat) * (1 + st.msPct);
    st.rangos = r;
    return st;
  }

  // ---------- luchador ----------
  function crear(id, nivel, nObjs, lista) {
    const h = window.HAB[id];
    const st = stats(id, nivel, nObjs, lista);
    const f = {
      id, h, st, r: st.rangos, nivel, hp: st.hp, maxHp: st.hp, muerto: false, tMuerte: 0,
      cds: { Q: 0, W: 0, E: 0, R: 0 }, atkT: 0, ultimoAtq: -9, lock: 0, noAA: 0,
      cc: { duro: 0, silencio: 0, ciego: 0, raiz: 0, slowV: 0, slowT: 0, aire: 0, taunt: 0 },
      buffs: [], debuffs: [], escudos: [], pend: [], dots: {},
      ssAcc: 0.5, aaNext: null, cont: {}, marca: 0, dmgHecho: 0, dmgRecibido: 0, dmgFueraRango: 0, grit: [],
    };
    const P = h.P || {};
    if (P.escudoInicio) f.escudos.push({ v: val(f, null, P.escudoInicio, 1), hasta: 1e9 });
    f.sum = {}; // hechizos de invocador: momento en que vuelven a estar listos
    f.adapt = window.ESTADISTICAS.campeones[id].adapt === "m" ? "m" : "f";
    f.ru = runasDe(id);
    runasStats(f, nObjs);
    f.apBase = f.st.ap; f.runaAD = 0;
    // temperamento para las decisiones del duelo: los agresivos se la juegan con Destello cuando se
    // frustran; los pacientes guardan sus habilidades clave y solo entran con Destello si matan
    const est = estiloDefecto(id);
    f.temple = est === "agresivo" || est === "intercambios" || est === "presion" ? "agresivo" : "paciente";
    return f;
  }

  // ---------- runas y hechizos (Wild Rift) ----------
  const lerpN = (a, b, n) => a + ((b - a) * (n - 1)) / 14;
  function runasDe(id) {
    const R = window.RUNAS && window.RUNAS.campeones[id];
    if (!R) return { k: null, s: new Set(), h: new Set() };
    // En jungla se lleva Smite (no afecta al duelo) en lugar de Ignite.
    const h = window.MOTOR && window.MOTOR.linea === "j" ? R.h.map((x) => (x === "Ignite" ? "Smite" : x)) : R.h;
    return { k: R.r[0], s: new Set(R.r.slice(1)), h: new Set(h) };
  }
  function runasStats(f, nObjs) {
    const s = f.ru.s, st = f.st, n = f.nivel;
    const leyenda = nObjs >= 2 ? 12 : nObjs >= 1 ? 6 : 0; // pilas de Leyenda aproximadas según la fase
    if (s.has("Transcendence")) st.ah += n >= 5 ? 10 : 5;
    if (s.has("Legend: Haste")) st.ah += Math.min(10, leyenda) * 1.5;
    if (s.has("Legend: Alacrity")) st.asBonus += (3 + Math.min(17, leyenda)) / 100;
    if (s.has("Legend: Bloodline")) st.vamp += (1 + Math.min(6, Math.floor(leyenda / 2))) / 100;
    if (s.has("Perseverance")) st.tenac = 1 - (1 - st.tenac) * 0.9;
    if (s.has("Unshakeable")) { st.armor *= 1.04; st.mr *= 1.04; }
    if (s.has("Second Wind")) st.regen += 1;
  }
  function danoAdapt(f, base, rAd, rAp) { return base + (rAd || 0) * adBonus(f) + (rAp || 0) * f.st.ap; }
  // Cada tick: AD/AP de runas, decaimientos, Segundo aliento y uso de hechizos
  function tickRunas(sim, f, e, t) {
    const ru = f.ru, n = f.nivel;
    if (ru.k === "Conqueror" && f.cont.conq && t - (f.cont.conqT || 0) > 6) f.cont.conq = 0;
    if (ru.k === "Lethal Tempo" && f.cont.lt && t - (f.cont.ltT || 0) > 6) f.cont.lt = 0;
    let adX = 0, apX = 0;
    if (ru.k === "Conqueror") { const k = f.cont.conq || 0; adX += k * lerpN(3, 5, n); apX += k * lerpN(4, 8, n); }
    if (ru.s.has("Absolute Focus") && f.hp / f.maxHp > 0.65) { adX += lerpN(2, 20, n); apX += lerpN(4, 40, n); }
    if (f.adapt === "m") { f.runaAD = 0; f.st.ap = f.apBase + apX; } else { f.runaAD = adX; f.st.ap = f.apBase; }
    if (ru.s.has("Second Wind") && (f.cont.ultDanoT || -9) > t - 5 && (f.cont.swT || 0) <= t) {
      f.cont.swT = t + 5;
      curar(f, (f.st.melee ? 12 : 6) + (f.st.melee ? 0.04 : 0.02) * (f.maxHp - f.hp));
    }
    if (sim.modo === "allin" && !f.zombi && f.hechOk !== false) hechizos(sim, f, e, t);
  }
  // Enfriamientos de los hechizos de invocador (Wild Rift, aproximados). En un duelo de 10 s solo se usan
  // una vez; en la simulación de línea un Destello gastado no vuelve hasta pasado su enfriamiento.
  const SUMCD = { Flash: 150, Ignite: 90, Ghost: 120, Exhaust: 120, Barrier: 120, Heal: 120, Cleanse: 110, Teleport: 180, Smite: 15 };
  const sumListo = (f, k, t) => f.ru.h.has(k) && (f.sum[k] || 0) <= t;
  const sumUsar = (sim, f, k, t) => { f.sum[k] = t + (SUMCD[k] || 120); if (sim.log && sim.linea) sim.log.push([+t.toFixed(2), f.id, "SUM " + k, "", 0, Math.round(sim.d), f === sim.A ? "A" : "B"]); };
  function usarGhost(sim, f, t) { sumUsar(sim, f, "Ghost", t); f.buffs.push({ hasta: t + 2, ms: 0.45, rank: 1 }, { hasta: t + 8, ms: 0.25, rank: 1 }); }
  function usarExhaust(sim, f, e, t) {
    sumUsar(sim, f, "Exhaust", t); e.debuffs.push({ hasta: t + 2.5, danoRed: 0.4 });
    aplicarCC(sim, f, e, { t: "slow", v: 0.35, dur: 2.5 }, 1);
  }
  function hechizos(sim, f, e, t) {
    const n = f.nivel;
    if (sumListo(f, "Ignite", t) && sim.d <= 600 && (e.hp / e.maxHp < 0.6 || t - (f.cont.pelea0 || 0) >= 2)) {
      sumUsar(sim, f, "Ignite", t); e.cont.gwHasta = t + 5;
      const tot = lerpN(72, 380, n);
      for (let i = 0; i < 5; i++) f.pend.push({ t: t + 0.1 + i * 1.056, fn: () => danar(sim, f, e, "v", tot / 5, "hech") });
    }
    if (sumListo(f, "Exhaust", t) && sim.d <= 600 && (sim.linea ? (f.cont.ultDanoT || -9) > t - 1 : e.dmgHecho > 0)) usarExhaust(sim, f, e, t);
    if (sumListo(f, "Barrier", t) && f.hp / f.maxHp < 0.3) { sumUsar(sim, f, "Barrier", t); f.escudos.push({ v: lerpN(120, 560, n), hasta: t + 2.5 }); }
    if (sumListo(f, "Ghost", t) && sim.d > alcance(f, t) + 50) usarGhost(sim, f, t);
  }
  // Golpe con básico o habilidad: Conquistador, Electrocutar, Fase, Tirano, Asalto en cadena, Impacto repentino, Abrasar
  function golpeRuna(sim, f, e, clase) {
    const ru = f.ru, t = sim.t, n = f.nivel, c = f.cont;
    if (e.muerto) return;
    if (ru.k === "Conqueror") { c.conq = Math.min(6, (c.conq || 0) + 1); c.conqT = t; }
    if (ru.k === "Electrocute" && (c.elecCd || 0) <= t) {
      const L = (c.elec || []).filter((x) => x > t - 3); L.push(t); c.elec = L;
      if (L.length >= 3) { c.elec = []; c.elecCd = t + lerpN(20, 13, n); danar(sim, f, e, f.adapt, danoAdapt(f, lerpN(60, 210, n), 0.1, 0.05), "runa"); }
    }
    if (ru.k === "Phase Rush" && (c.prCd || 0) <= t) {
      const L = (c.pr || []).filter((x) => x > t - 4); L.push(t); c.pr = L;
      if (L.length >= 3) {
        c.pr = []; c.prCd = t + lerpN(21, 7, n);
        f.buffs.push({ hasta: t + 3, ms: f.st.melee ? lerpN(0.4, 0.6, n) : lerpN(0.2, 0.35, n), rank: 1 });
        for (const k of ["Q", "W", "E"]) f.cds[k] *= 0.8;
      }
    }
    if (ru.s.has("Tyrant") && e.hp / e.maxHp < 0.5 && (c.tyCd || 0) <= t) { c.tyCd = t + 10; danar(sim, f, e, f.adapt, danoAdapt(f, lerpN(30, 50, n), 0.075, 0.035), "runa"); }
    if (ru.s.has("Chain Assault")) {
      if (c.caN > 0) { c.caN--; danar(sim, f, e, f.adapt, danoAdapt(f, lerpN(12, 38, n), 0.03, 0.015), "runa"); }
      else if (clase === "hab" && (c.caCd || 0) <= t) { c.caN = 2; c.caCd = t + 8; }
    }
    if (ru.s.has("Sudden Impact") && c.siHasta > t && (c.siCd || 0) <= t) {
      c.siCd = t + 15; c.siHasta = 0;
      danar(sim, f, e, "v", lerpN(10, 65, n) + (n >= 5 ? 5 : 0) + (n >= 9 ? 5 : 0), "runa");
    }
    if (ru.s.has("Scorch") && clase === "hab" && (c.scCd || 0) <= t) { c.scCd = t + 8; f.pend.push({ t: t + 1, fn: () => danar(sim, f, e, "m", lerpN(21, 49, n), "runa") }); }
  }
  // Efectos al impactar un básico: Brutal, Garras, Pies veloces, Ritmo letal, Empoderamiento
  function runasOnhit(sim, f, e) {
    const ru = f.ru, t = sim.t, n = f.nivel, c = f.cont, mel = f.st.melee;
    if (e.muerto) return;
    if (ru.s.has("Brutal")) danar(sim, f, e, f.adapt, 5 + 0.08 * adBonus(f), "runa");
    if (ru.k === "Grasp of the Undying" && t >= (c.graspT == null ? 3 : c.graspT)) {
      c.graspT = t + 3;
      danar(sim, f, e, "m", (mel ? 0.03 : 0.012) * f.maxHp, "runa");
      curar(f, (mel ? 0.013 : 0.0052) * f.maxHp);
    }
    if (ru.k === "Fleet Footwork" && t >= (c.fleetT || 0)) { c.fleetT = t + 6; curar(f, danoAdapt(f, lerpN(15, 110, n), 0.15, 0.1)); }
    if (ru.k === "Lethal Tempo") {
      c.lt = Math.min(6, (c.lt || 0) + 1); c.ltT = t;
      if (c.lt >= 6) {
        const bonusAS = f.st.asBonus + c.lt * (mel ? 0.06 : 0.048);
        danar(sim, f, e, f.adapt, (mel ? lerpN(9, 30, n) : lerpN(6, 20, n)) * (1 + (mel ? 0.5 : 0.33) * bonusAS), "runa");
      }
    }
    if (ru.k === "Empowerment" && (c.empCd || 0) <= t) {
      c.emp = (c.emp || 0) + 1;
      if (c.emp >= 3) { c.emp = 0; c.empCd = t + 4; c.empAmp = true; danar(sim, f, e, f.adapt, lerpN(40, 165, n), "runa"); }
    }
  }
  // Al inmovilizar (src) o ser inmovilizado (tgt)
  function ccRunas(sim, src, tgt) {
    const t = sim.t, n = src.nivel, c = src.cont;
    if (src.ru.k === "Ice Overlord" && (c.ioCd || 0) <= t) {
      c.ioCd = t + 20;
      src.buffs.push({ hasta: t + 2.5, armor: 35 + 0.75 * src.st.armB, mr: 35 + 0.75 * src.st.mrB, rank: 1 });
      if (tgt.cc.slowT <= t || tgt.cc.slowV <= 0.15) { tgt.cc.slowV = 0.15; tgt.cc.slowT = t + 3; }
      src.pend.push({ t: t + 2.5, fn: () => { if (sim.d <= 400) danar(sim, src, tgt, "m", lerpN(15, 100, n) + 0.05 * src.st.hpB, "runa"); } });
    }
    if (src.ru.s.has("Courage of the Colossus") && (c.colCd || 0) <= t) { c.colCd = t + 10; src.escudos.push({ v: lerpN(25, 45, n) + 0.01 * src.maxHp, hasta: t + 3 }); }
    if (tgt.ru.s.has("Perseverance")) { const v = lerpN(15, 25, tgt.nivel); tgt.buffs.push({ hasta: t + 1.5, armor: v, mr: v, rank: 1 }); }
  }
  // Multiplicadores de daño por runas (Último aliento, Derribar, Fervor, Empoderamiento, Primer golpe)
  function multRunas(src, tgt, origen, tipo, t) {
    let m = 1;
    const s = src.ru.s;
    if (tipo !== "v") {
      if (s.has("Last Stand")) m *= 1 + Math.min(0.11, Math.max(0, 0.05 + 0.2 * (0.6 - src.hp / src.maxHp))) * (src.hp / src.maxHp < 0.6 ? 1 : 0);
      if (s.has("Cut Down") && tgt.hp / tgt.maxHp > 0.6) m *= 1.065;
      if (s.has("Battle Zeal") && origen === "hab") m *= 1 + Math.min(0.042, 0.014 * Math.ceil(t));
      if (src.cont.empAmp) m *= 1.08;
    }
    if (src.ru.k === "First Strike") {
      if (src.cont.fs == null) src.cont.fs = tgt.dmgHecho === 0 ? t + 3 : -1;
      if (src.cont.fs > t) m *= 1.07;
    }
    return m;
  }

  function val(f, e, o, rank) { // valor genérico (escudo/cura) con ratios
    const n = f.nivel, st = f.st;
    let v = rk(o.b, rank, n) + (o.lv ? lvVal({ lv: o.lv }, n) : 0);
    v += rk(o.ad, rank, n) * ad(f) + rk(o.bad, rank, n) * adBonus(f) + rk(o.ap, rank, n) * st.ap;
    v += rk(lvVal(o.mhp, n), rank, n) * f.maxHp + rk(o.bhp, rank, n) * st.hpB;
    if (o.miss) v += rk(o.miss, rank, n) * (f.maxHp - f.hp);
    if (o.thp && e) v += rk(o.thp, rank, n) * e.maxHp;
    return v;
  }

  // ---------- estadísticas efectivas con buffs ----------
  function buffSum(f, t, campo, rank) { let s = 0; for (const b of f.buffs) if (b.hasta > t && b[campo] != null) s += rk(b[campo], b.rank, f.nivel); return s; }
  function buffMax(f, t, campo) { let s = 0; for (const b of f.buffs) if (b.hasta > t && b[campo] != null) s = Math.max(s, rk(b[campo], b.rank, f.nivel)); return s; }
  function buffTiene(f, t, campo) { for (const b of f.buffs) if (b.hasta > t && b[campo]) return b; return null; }
  function debuffSum(f, t, campo) { let s = 0; for (const b of f.debuffs) if (b.hasta > t && b[campo] != null) s = Math.max(s, b[campo]); return s; }

  function adBonus(f) {
    const t = f.t || 0, st = f.st;
    let b = st.adB + buffSum(f, t, "ad");
    const pa = f.h.Q && f.h.Q.pasiva;
    if (pa && pa.adMiss && f.r.Q > 0) b += rk(pa.adMiss, f.r.Q, f.nivel) * 100 * (1 - f.hp / f.maxHp);
    for (const x of f.buffs) if (x.hasta > t && x.adBhp) b += rk(x.adBhp, x.rank, f.nivel) * st.hpB;
    if (f.might && f.might > t) b += f.mightAD;
    b += f.runaAD || 0;
    const pct = buffSum(f, t, "adPct");
    b += pct * (st.adBase + b);
    b *= 1 - (f.e ? debuffSum(f, t, "adRed") : 0);
    return b;
  }
  function ad(f) { return (f.st.adBase * (1 - debuffSum(f, f.t || 0, "adRed"))) + adBonus(f); }
  function armadura(f, t) { return (f.st.armor + buffSum(f, t, "armor")) * (1 - debuffSum(f, t, "armorRed")) * (1 - 0.05 * ((f.cont && f.cont.bc) || 0)); }
  function resMag(f, t) { return (f.st.mr + buffSum(f, t, "mr")) * (1 - debuffSum(f, t, "mrRed")); }
  function velAtaque(f, e, t) {
    const st = f.st, P = f.h.P || {};
    if (f.zombi) return 1.75;
    let bonus = st.asBonus + buffSum(f, t, "as");
    if (P.acumAA && f.cont.acumAA) bonus += f.cont.acumAA * lvVal(P.acumAA.as, f.nivel);
    if (P.acumHab && f.cont.acumHab && f.cont.acumHabT > t) bonus +=f.cont.acumHab * lvVal(P.acumHab.as, f.nivel);
    if (P.porVidaPerdida) bonus += lvVal(P.porVidaPerdida.as, f.nivel) * Math.min(1, (1 - f.hp / f.maxHp) / P.porVidaPerdida.tope);
    if (f.ru && f.ru.k === "Lethal Tempo" && f.cont.lt) bonus += f.cont.lt * (st.melee ? 0.06 : 0.048);
    const wp = f.h.W && f.h.W.pasiva;
    if (wp && wp.asVsBajo && f.r.W > 0 && e.hp / e.maxHp < wp.asVsBajo.umbral) bonus += rk(wp.asVsBajo.as, f.r.W, f.nivel) * (e.hp / e.maxHp < 0.35 ? 1.5 : 1);
    let as = st.asBase + st.asRatio * bonus;
    as *= 1 - debuffSum(f, t, "asRed");
    return Math.max(0.2, Math.min(2.5, as));
  }
  function alcance(f, t) { return f.st.rango + buffSum(f, t, "rangoExtra"); }
  function velMov(f, t) {
    let ms = f.st.ms * (1 + buffMax(f, t, "ms"));
    if (f.cc.slowT > t) ms *= 1 - f.cc.slowV;
    return ms;
  }
  function inmune(f, t) { return !!buffTiene(f, t, "inmune") || (f.zombiEstasis && f.zombiEstasis > t); }

  // ---------- pasivas de objetos (las que pesan en un duelo; valores de Wild Rift, aproximados) ----------
  const tiene = (f, o) => f.st.objs.has(o);
  const HERIDAS_OBJ = ["Mortal Reminder", "Executioner's Calling", "Morellonomicon", "Chempunk Chainsword", "Bloodletter's Curse"];
  function objInicio(f) {
    if (tiene(f, "Edge of Night") || tiene(f, "Banshee's Veil")) f.cont.escHech = true; // bloquea la primera habilidad
    if (tiene(f, "Frozen Heart")) f.e.debuffs.push({ hasta: 1e9, asRed: 0.15 });
  }
  // ajustes al daño recibido/hecho antes de aplicarlo
  function objMitigar(sim, src, tgt, tipo, d, origen) {
    const t = sim.t;
    if (origen === "aa" && tiene(tgt, "Plated Steelcaps")) d *= 0.88;
    if (origen === "aa" && tiene(tgt, "Randuin's Omen")) d *= 1 - 0.12 * Math.min(1, src.st.crit);
    if (tipo === "m" && tiene(tgt, "Force of Nature")) d *= 0.9;
    if (tipo === "m" && tiene(src, "Infinity Orb") && tgt.hp / tgt.maxHp < 0.35) d *= 1.15;
    if (tipo === "f" && tiene(tgt, "Death's Dance")) { const x = d * 0.3; d -= x; tgt.cont.dd = (tgt.cont.dd || 0) + x; }
    return d;
  }
  // efectos después de hacer daño
  function objTrasDano(sim, src, tgt, tipo, d, origen) {
    const t = sim.t;
    if (d <= 0 || origen === "obj") return;
    if (tipo === "f" && tiene(src, "Black Cleaver")) tgt.cont.bc = Math.min(6, (tgt.cont.bc || 0) + 1);
    for (const o of HERIDAS_OBJ) if (tiene(src, o)) { tgt.cont.gwHasta = t + 3; break; }
    if (origen === "hab") {
      if (tiene(src, "Liandry's Torment")) tgt.dots["liandry" + src.id] = { src, hasta: t + 3, cada: 1, sig: t + 1, d: [{ t: "m", thp: 0.012 }], rank: 1 };
      if (tipo === "m" && tiene(src, "Luden's Echo") && (src.cont.ludT || 0) <= t) { src.cont.ludT = t + 10; danar(sim, src, tgt, "m", 100 + 0.1 * src.st.ap, "obj"); }
    }
    if (tiene(src, "Stormsurge") && !src.cont.storm && tgt.hp / tgt.maxHp < 0.7) { src.cont.storm = true; danar(sim, src, tgt, "m", 150 + 0.4 * src.st.ap, "obj"); }
    if (origen === "aa" && (tiene(tgt, "Thornmail") || tiene(tgt, "Bramble Vest"))) {
      src.cont.gwHasta = t + 3;
      danar(sim, tgt, src, "m", 10 + 0.1 * armadura(tgt, t), "obj");
    }
    // escudos de emergencia
    if (!tgt.muerto && tgt.hp / tgt.maxHp < 0.3 && !tgt.cont.escEmerg) {
      let v = 0;
      if (tiene(tgt, "Sterak's Gage")) v = 0.6 * tgt.st.hpB;
      else if (tiene(tgt, "Immortal Shieldbow")) v = lerpN(250, 630, tgt.nivel);
      else if (tiene(tgt, "Maw of Malmortius") && tipo === "m") v = 200 + 0.6 * adBonus(tgt);
      if (v > 0) { tgt.cont.escEmerg = true; tgt.escudos.push({ v, hasta: t + 3 }); }
    }
  }
  // al golpear con un básico
  function objOnhit(sim, f, e) {
    const t = sim.t;
    // Hoja encantada (Spellblade): tras una habilidad, el siguiente básico
    if (f.cont.sb) {
      f.cont.sb = false; f.cont.sbCd = t + 1.5;
      const base = f.st.adBase;
      if (tiene(f, "Divine Sunderer")) { const dd = danar(sim, f, e, "f", (f.st.melee ? 0.06 : 0.03) * e.maxHp, "obj"); curar(f, dd * (f.st.melee ? 0.65 : 0.3)); }
      else if (tiene(f, "Trinity Force")) danar(sim, f, e, "f", 2 * base, "obj");
      else if (tiene(f, "Lich Bane")) danar(sim, f, e, "m", 0.75 * base + 0.5 * f.st.ap, "obj");
      else if (tiene(f, "Iceborn Gauntlet")) { danar(sim, f, e, "f", base, "obj"); aplicarCC(sim, f, e, { t: "slow", v: 0.3, dur: 1.5 }, 1); }
      else if (tiene(f, "Essence Reaver")) danar(sim, f, e, "f", base + 0.4 * adBonus(f), "obj");
      else if (tiene(f, "Dusk and Dawn")) danar(sim, f, e, "m", 0.5 * base + 0.3 * f.st.ap, "obj");
    }
    if (tiene(f, "Blade of the Ruined King")) danar(sim, f, e, "f", Math.max(15, (f.st.melee ? 0.09 : 0.06) * e.hp), "obj");
    if (tiene(f, "Wit's End")) danar(sim, f, e, "m", lerpN(15, 80, f.nivel), "obj");
    if (tiene(f, "Nashor's Tooth")) danar(sim, f, e, "m", 15 + 0.2 * f.st.ap, "obj");
    if (tiene(f, "Guinsoo's Rageblade")) danar(sim, f, e, "m", 30, "obj");
    if (tiene(f, "Kraken Slayer")) { f.cont.kr = (f.cont.kr || 0) + 1; if (f.cont.kr >= 3) { f.cont.kr = 0; danar(sim, f, e, "v", 60 + 0.45 * adBonus(f), "obj"); } }
    if (tiene(f, "Statikk Shiv")) { f.cont.st3 = (f.cont.st3 || 0) + 1; if (f.cont.st3 >= 4) { f.cont.st3 = 0; danar(sim, f, e, "m", 100, "obj"); } }
    if (tiene(f, "Eclipse") && (f.cont.eclT || 0) <= t) { f.cont.eclT = t + 6; danar(sim, f, e, "f", 0.06 * e.maxHp, "obj"); f.escudos.push({ v: 80 + 0.4 * adBonus(f), hasta: t + 2 }); }
    if (tiene(f, "Sundered Sky") && (f.cont.sskT || 0) <= t) { f.cont.sskT = t + 8; danar(sim, f, e, "f", 0.75 * ad(f), "obj"); curar(f, 0.06 * (f.maxHp - f.hp) + 0.6 * f.st.adBase); }
    if (tiene(f, "Heartsteel") && !f.cont.hst) { f.cont.hst = true; danar(sim, f, e, "f", 70 + 0.06 * f.maxHp, "obj"); }
  }
  // cada paso: auras, sangrado de Death's Dance, ejecución de The Collector
  function objTick(sim, f, e, t) {
    if ((tiene(f, "Sunfire Aegis") || tiene(f, "Hollow Radiance")) && sim.d <= 400 && (f.cont.solT || 0) <= t) {
      f.cont.solT = t + 1; danar(sim, f, e, "m", lerpN(12, 30, f.nivel) + 0.01 * f.st.hpB, "obj");
    }
    if (tiene(f, "Unending Despair") && sim.d <= 450 && (f.cont.udT || 0) <= t) {
      f.cont.udT = t + 5; const dd = danar(sim, f, e, "m", 25 + 0.03 * f.st.hpB, "obj"); curar(f, dd);
    }
    if (f.cont.dd > 0) { const x = Math.min(f.cont.dd, f.cont.dd * CFG.dt / 1.5 + 0.5); f.cont.dd -= x; f.hp -= x; comprobarMuerte(sim, f); }
    if (tiene(f, "The Collector") && !e.muerto && e.hp / e.maxHp < 0.05 && !buffTiene(e, t, "noMorir")) { e.hp = 0; comprobarMuerte(sim, e); }
  }
  // objetos con activa de entrada (se usan una vez para acercarse)
  function objActivo(sim, f, e, t) {
    if (f.cont.activoUsado || sim.modo !== "allin") return false;
    const rng = alcance(f, t);
    let dash = 0, d = 0, tipo = "m", cc = null;
    if (tiene(f, "Hextech Rocketbelt")) { dash = 275; d = 125 + 0.15 * f.st.ap; }
    else if (tiene(f, "Galeforce")) { dash = 425; d = 180 + 0.45 * adBonus(f); }
    else if (tiene(f, "Stridebreaker")) { dash = 0; d = 0.8 * ad(f); tipo = "f"; cc = { t: "slow", v: 0.4, dur: 2 }; if (sim.d > 350) return false; }
    else return false;
    if (dash && (sim.d <= rng || sim.d > rng + dash + 300)) return false;
    f.cont.activoUsado = true;
    if (dash) sim.d = Math.max(rng - 50, sim.d - dash);
    danar(sim, f, e, tipo, d, "obj");
    if (cc) aplicarCC(sim, f, e, cc, 1);
    return true;
  }

  // ---------- daño ----------
  function crudo(src, tgt, c, rank) {
    const n = src.nivel, st = src.st;
    let v = rk(c.b, rank, n) + (c.lv ? lvVal({ lv: c.lv }, n) : 0);
    if (c.ad) v += rk(lvVal(c.ad, n), rank, n) * ad(src);
    if (c.bad) v += rk(c.bad, rank, n) * adBonus(src);
    if (c.ap) v += rk(c.ap, rank, n) * st.ap;
    if (c.thp) v += rk(lvVal(c.thp, n), rank, n) * tgt.maxHp;
    if (c.apThp) v += (c.apThp * st.ap / 100) * tgt.maxHp;
    if (c.tcur) v += rk(c.tcur, rank, n) * tgt.hp;
    if (c.tmiss) v += rk(c.tmiss, rank, n) * (tgt.maxHp - tgt.hp);
    if (c.mhp) v += rk(c.mhp, rank, n) * src.maxHp;
    if (c.bhp) v += rk(c.bhp, rank, n) * st.hpB;
    if (c.tbhp) v += rk(c.tbhp, rank, n) * tgt.st.hpB;
    if (c.arm) v += rk(c.arm, rank, n) * armadura(src, src.t);
    if (c.barm) v += rk(c.barm, rank, n) * (armadura(src, src.t) - st.armBase);
    if (c.bmr) v += rk(c.bmr, rank, n) * (resMag(src, src.t) - st.mrBase);
    if (c.acumNasus) v += st.nasus || 0;
    if (c.min) v = Math.max(v, rk(c.min, rank, n));
    if (c.ampMiss) v *= 1 + c.ampMiss * (1 - tgt.hp / tgt.maxHp);
    return v;
  }
  function mitigar(src, tgt, tipo, v, t) {
    if (tipo === "f") {
      const arpen = Math.min(0.9, src.st.arpen + buffSum(src, t, "arpen") + (src.st.arpenObj || 0));
      const a = armadura(tgt, t) * (1 - arpen) - src.st.leth;
      v *= a >= 0 ? 100 / (100 + a) : 2 - 100 / (100 - a);
      if (tgt.st.redFis) v = Math.max(v * 0.5, v - tgt.st.redFis);
    } else if (tipo === "m") {
      const m = resMag(tgt, t) * (1 - src.st.mpenPct) - src.st.mpenFlat;
      v *= m >= 0 ? 100 / (100 + m) : 2 - 100 / (100 - m);
    }
    v *= 1 - buffMax(tgt, t, "dr");
    v *= 1 - debuffSum(src, t, "danoRed");
    v *= 1 + debuffSum(tgt, t, "ampDano");
    return v;
  }
  // aplica daño: devuelve daño post-mitigación
  function danar(sim, src, tgt, tipo, v, origen) {
    const t = sim.t;
    if (tgt.muerto || v <= 0) return 0;
    if (inmune(tgt, t)) return 0;
    let d = objMitigar(sim, src, tgt, tipo, mitigar(src, tgt, tipo, v, t), origen);
    if (tipo === "m" && src.h.P && src.h.P.verdMag) d += v * src.h.P.verdMag;
    d *= multRunas(src, tgt, origen, tipo, t);
    // Placas óseas: reduce los 3 siguientes golpes en 1.5 s
    if (tipo !== "v" && origen !== "pas" && origen !== "hech" && tgt.ru.s.has("Bone Plating")) {
      const c = tgt.cont;
      if ((c.bpCd || 0) <= t && !(c.bpHasta > t)) { c.bpHasta = t + 1.5; c.bpN = 3; c.bpCd = t + 40; }
      if (c.bpHasta > t && c.bpN > 0) { c.bpN--; d = Math.max(0, d - lerpN(30, 60, tgt.nivel)); }
    }
    tgt.cont.ultDanoT = t; src.cont.ultGolpeT = t;
    if (src.h.esp === "gnar" && (origen === "aa" || origen === "hab")) gnarRabia(src, origen, t);
    // escudos
    let resto = d;
    for (const e of tgt.escudos) { if (e.hasta <= t || e.v <= 0) continue; const a = Math.min(e.v, resto); e.v -= a; resto -= a; if (resto <= 0) break; }
    tgt.hp -= resto;
    src.dmgHecho += d; tgt.dmgRecibido += d;
    if (sim.log) sim.log.push([+t.toFixed(2), src.id, origen + ":" + (sim.etiqueta || ""), tipo, Math.round(d), Math.round(tgt.hp), src === sim.A ? "A" : "B"]);
    if (sim.registrarFuera && tgt === sim.registrarFuera.f && sim.d > alcance(tgt, t) + 10) sim.dmgFuera += d;
    if (tgt.h.esp === "sett") tgt.grit.push({ v: d, t });
    for (const b of src.buffs) if (b.hasta > t && b.eco) b.ecoAcum = (b.ecoAcum || 0) + d;
    // curaciones por daño
    let curaPct = src.st.vamp;
    if (tipo === "f") curaPct += src.st.vampFis;
    if (src.h.P && src.h.P.porVidaPerdida) curaPct += lvVal(src.h.P.porVidaPerdida.vamp, src.nivel) * Math.min(1, (1 - src.hp / src.maxHp) / src.h.P.porVidaPerdida.tope);
    if (src.zombi && tipo === "f") curaPct += 1;
    if (origen === "aa" && tipo === "f") curaPct += src.st.ls;
    if (src.ru.k === "Conqueror" && src.cont.conq >= 6) curaPct += src.st.melee ? 0.09 : 0.05;
    if (curaPct > 0) { if (src.zombi) src.hp = Math.min(src.maxHp, src.hp + d * curaPct); else curar(src, d * curaPct); }
    comprobarMuerte(sim, tgt);
    objTrasDano(sim, src, tgt, tipo, d, origen);
    return d;
  }
  function curar(f, v) {
    if (f.cont && f.cont.gwHasta > (f.t || 0)) v *= 0.4; // Heridas graves (Ignite)
    if (!f.muerto && v > 0 && !(f.zombi)) f.hp = Math.min(f.maxHp, f.hp + v);
  }

  function comprobarMuerte(sim, f) {
    const t = sim.t;
    if (f.hp > 0 || f.muerto) return;
    if (buffTiene(f, t, "noMorir")) { f.hp = 1; return; }
    if (tiene(f, "Guardian Angel") && !f.cont.ga) { f.cont.ga = true; f.hp = 0.5 * f.st.hpBase + 0.3 * f.st.hpB; f.lock = Math.max(f.lock, t + 2); f.buffs.push({ hasta: t + 2, inmune: true, rank: 1 }); return; }
    const R = f.h.R;
    if (R && R.usar === "muerte" && f.r.R > 0 && f.cds.R <= 0) { lanzar(sim, f, sim.rival(f), "R"); f.hp = 1; return; }
    if (f.h.esp === "sion" && !f.zombi) {
      f.zombi = true; f.zombiT = t; f.hp = f.maxHp; f.zombiEstasis = t + 1.5; f.lock = Math.max(f.lock, 1.5);
      const e = sim.rival(f); aplicarCC(sim, f, e, { t: "fear", dur: 1 }, 1);
      f.buffs = f.buffs.filter((b) => !b.sombra);
      return;
    }
    f.muerto = true; f.hp = 0; f.tMuerte = t;
  }

  // ---------- control ----------
  function aplicarCC(sim, src, tgt, cc, rank) {
    const t = sim.t;
    if (!cc || tgt.muerto || inmune(tgt, t)) return;
    let dur = rk(lvVal(cc.dur, src.nivel), rank, src.nivel);
    const duro = ["stun", "knock", "supp", "fear", "taunt", "pull"].includes(cc.t);
    if (buffTiene(tgt, t, "inmuneCC")) return;
    if (duro) {
      const R = tgt.h.R;
      if (R && R.usar === "cc" && tgt.r.R > 0 && tgt.cds.R <= 0) { lanzar(sim, tgt, src, "R"); return; }
      const P = tgt.h.P || {};
      if (P.anulaCC && (tgt.cont.anulaT || 0) <= t) { tgt.cont.anulaT = t + lvVal(P.anulaCC.cd, tgt.nivel); return; }
      if (cc.t !== "knock" && cc.t !== "supp") dur *= 1 - tgt.st.tenac;
      const frag = tgt.debuffs.find((d) => d.fragil && d.hasta > t);
      if (frag) { frag.hasta = 0; dur *= 1.3; danar(sim, src, tgt, "m", frag.fragil * tgt.maxHp, "hab"); }
      if (cc.t === "pull") { sim.d = Math.min(sim.d, 175); dur = Math.max(dur, 0.3); sim.movQuien = tgt; }
      tgt.cc.duro = Math.max(tgt.cc.duro, t + dur);
      if (cc.t === "knock") tgt.cc.aire = Math.max(tgt.cc.aire, t + dur);
      if (src !== tgt) ccRunas(sim, src, tgt);
    } else if (cc.t === "silence") tgt.cc.silencio = Math.max(tgt.cc.silencio, t + dur);
    else if (cc.t === "blind") tgt.cc.ciego = Math.max(tgt.cc.ciego, t + dur);
    else if (cc.t === "root") { tgt.cc.raiz = Math.max(tgt.cc.raiz, t + dur * (1 - tgt.st.tenac)); if (src !== tgt) ccRunas(sim, src, tgt); }
    else if (cc.t === "slow") {
      const v = rk(cc.v, rank, src.nivel);
      if (tgt.cc.slowT <= t || v >= tgt.cc.slowV) { tgt.cc.slowV = v; tgt.cc.slowT = t + dur * (1 - tgt.st.tenac); }
    }
  }

  // ---------- pasivas por golpe ----------
  function golpeHab(sim, f, e) { // contadores de golpes de habilidad
    const P = f.h.P || {}, t = sim.t;
    if (P.golpes3) contarGolpe3(sim, f, e);
    if (P.auraTras) contarAura(sim, f, e);
    if (P.acumHab) { f.cont.acumHab = Math.min(P.acumHab.max, (f.cont.acumHab || 0) + 1); f.cont.acumHabT = t + P.acumHab.dur; }
    if (P.marcasHab) marcaKennen(sim, f, e);
    if (P.trasHabAA && (f.cont.thaT || 0) <= t) f.cont.thaListo = true;
    if (f.h.esp === "darius") dariusGolpe(sim, f, e);
    if (f.h.esp === "fiora") fioraVital(sim, f, e);
  }
  function contarGolpe3(sim, f, e) {
    const P = f.h.P, t = sim.t, g = P.golpes3;
    if ((f.cont.g3cd || 0) > t) return;
    f.cont.g3 = (f.cont.g3 || 0) + 1;
    if (f.cont.g3 >= g.n) {
      f.cont.g3 = 0; f.cont.g3cd = t + (g.cd || 0);
      for (const c of g.d) { const rank = c.rankDe ? Math.max(1, f.r[c.rankDe]) : 1; if (c.rankDe && f.r[c.rankDe] <= 0) continue; danar(sim, f, e, c.t, crudo(f, e, c, rank), "pas"); }
      if (g.cc) aplicarCC(sim, f, e, g.cc, 1);
    }
  }
  function contarAura(sim, f, e) {
    const a = f.h.P.auraTras, t = sim.t;
    f.cont.aura = (f.cont.aura || 0) + 1;
    if (f.cont.aura >= a.n) f.cont.auraHasta = t + 5;
  }
  function marcaKennen(sim, f, e) {
    const m = f.h.P.marcasHab, t = sim.t;
    if ((f.cont.kmT || 0) < t) f.cont.km = 0;
    f.cont.km = (f.cont.km || 0) + 1; f.cont.kmT = t + 6;
    if (f.cont.km >= m.n) { f.cont.km = 0; const dur = (f.cont.kStun || 0) > t ? 0.5 : m.cc.dur; f.cont.kStun = t + 6; aplicarCC(sim, f, e, { t: "stun", dur }, 1); }
  }
  // Darius: hemorragia + poder noxiano
  const MIGHT = [32, 40, 48, 56, 68, 80, 92, 104, 122, 140, 158, 176, 196, 216, 236];
  function dariusGolpe(sim, f, e) {
    const t = sim.t;
    if ((f.cont.hemT || 0) < t) f.cont.hem = 0;
    f.cont.hem = f.might > t ? 5 : Math.min(5, (f.cont.hem || 0) + 1);
    f.cont.hemT = t + 5;
    if (f.cont.hem >= 5 && !(f.might > t)) { f.might = t + 5; f.mightAD = MIGHT[f.nivel - 1]; }
  }
  // Fiora: vitales
  function fioraVital(sim, f, e) {
    const t = sim.t;
    if (f.cont.vitalT == null) f.cont.vitalT = 2;
    const enR = (f.cont.vitalesR || 0) > 0;
    if (t < f.cont.vitalT) return;
    const v = (0.035 + (0.05 * adBonus(f)) / 100) * e.maxHp;
    danar(sim, f, e, "v", v, "pas");
    curar(f, lvVal({ lv: [45, 115] }, f.nivel));
    // tras un vital, el siguiente tarda ~2 s en activarse y Fiora debe colocarse en su lado: ~3.5 s en la práctica
    if (enR) { f.cont.vitalesR--; f.cont.vitalT = t + 0.4; } else f.cont.vitalT = t + 3.5;
  }

  // ---------- básico ----------
  function basico(sim, f, e) {
    const t = sim.t, P = f.h.P || {};
    const as = velAtaque(f, e, t);
    f.atkT = 1 / as; f.ultimoAtq = t;
    const fallo = f.cc.ciego > t || buffTiene(e, t, "esquivaAA") || buffTiene(e, t, "bloqueaAA") || inmune(e, t) ||
      (!f.st.melee && buffTiene(e, t, "bloqueaProy"));
    const aaN = f.aaNext; f.aaNext = null;
    if (fallo) { if (sim.modo === "allin") frustrar(sim, f, 0.2, f.cc.ciego > t ? "cegado" : "no le pega"); return; }
    const mult = (P.autoMult ? lvVal(P.autoMult, f.nivel) : 1) * (1 + Math.min(1, f.st.crit + buffSum(f, t, "crit")) * (CFG.critDmg + (tiene(f, "Infinity Edge") ? 0.35 : 0) - 1));
    danar(sim, f, e, "f", ad(f) * mult, "aa");
    efectosOnhit(sim, f, e, aaN);
    objOnhit(sim, f, e);
    runasOnhit(sim, f, e);
    golpeRuna(sim, f, e, "aa");
    // acumulaciones por básico
    if (P.acumAA) { f.cont.acumAA = Math.min(P.acumAA.max, (f.cont.acumAA || 0) + 1); }
    if (P.asTrasAA) { const r = f.r[P.asTrasAA.rankDe] || 0; f.buffs.push({ hasta: t + P.asTrasAA.dur, as: P.asTrasAA.as[r], rank: 1 }); }
    if (P.golpes3) contarGolpe3(sim, f, e);
    if (P.auraTras) contarAura(sim, f, e);
    if (f.h.esp === "darius") dariusGolpe(sim, f, e);
    if (f.h.esp === "fiora") fioraVital(sim, f, e);
    if (f.zombi) danar(sim, f, e, "m", 0.1 * e.maxHp, "aa");
  }
  function efectosOnhit(sim, f, e, aaN) {
    const t = sim.t, P = f.h.P || {}, n = f.nivel;
    const hp0 = e.hp;
    let dOnhit = 0;
    if (aaN) {
      for (const c of aaN.d || []) danar(sim, f, e, c.t, crudo(f, e, c, aaN.rank), "aa");
      if (aaN.cc) aplicarCC(sim, f, e, aaN.cc, aaN.rank);
    }
    if (P.onhit) for (const c of P.onhit) dOnhit += danar(sim, f, e, c.t, crudo(f, e, c, 1), "aa");
    for (const k of ["Q", "W", "E", "R"]) {
      const ab = f.h[k];
      if (ab && ab.pasiva && ab.pasiva.onhit && f.r[k] > 0) for (const c of ab.pasiva.onhit) dOnhit += danar(sim, f, e, c.t, crudo(f, e, c, f.r[k]), "aa");
      if (ab && ab.pasivaN && f.r[k] > 0) {
        f.cont["pn" + k] = (f.cont["pn" + k] || 0) + 1;
        if (f.cont["pn" + k] >= ab.pasivaN.n) { f.cont["pn" + k] = 0; for (const c of ab.pasivaN.d) danar(sim, f, e, c.t, crudo(f, e, c, f.r[k]), "aa"); if (ab.pasivaN.marcaHab) marcaKennen(sim, f, e); }
      }
    }
    for (const b of f.buffs) {
      if (b.hasta <= t || !b.onhit) continue;
      if (b.autos != null) { if (b.autos <= 0) continue; b.autos--; }
      for (const c of b.onhit) dOnhit += danar(sim, f, e, c.t, crudo(f, e, c, b.rank), "aa");
    }
    if (P.onhitCd) {
      const o = P.onhitCd;
      if ((f.cont.ohT || 0) <= t && (!o.umbral || e.hp / e.maxHp < o.umbral)) {
        f.cont.ohT = t + lvVal(o.cd, n);
        for (const c of o.d) danar(sim, f, e, c.t, crudo(f, e, c, 1), "aa");
        if (o.cc) aplicarCC(sim, f, e, o.cc, 1);
      }
    }
    if (P.cadaN) { f.cont.cadaN = (f.cont.cadaN || 0) + 1; if (f.cont.cadaN >= P.cadaN.n) { f.cont.cadaN = 0; for (const c of P.cadaN.d) danar(sim, f, e, c.t, crudo(f, e, c, 1), "aa"); } }
    if (P.cdAuto && (f.cont.cdAutoT || 0) <= t) {
      const ca = P.cdAuto; f.cont.cdAutoT = t + lvVal(ca.cd, n);
      let dd = 0;
      for (const c of ca.d || []) dd += danar(sim, f, e, c.t, crudo(f, e, c, 1), "aa");
      if (ca.cura) { if (ca.cura.dmgPct) curar(f, dd * ca.cura.dmgPct); if (ca.cura.mhp) curar(f, lvVal(ca.cura.mhp, n) * f.maxHp); }
      if (ca.escudo) f.escudos.push({ v: lvVal(ca.escudo.mhp, n) * f.maxHp, hasta: t + ca.escudo.dur });
    }
    if (P.trasHabAA && f.cont.thaListo) {
      f.cont.thaListo = false; f.cont.thaT = t + P.trasHabAA.cd;
      let dd = 0; for (const c of P.trasHabAA.d) dd += danar(sim, f, e, c.t, crudo(f, e, c, 1), "aa");
      if (P.trasHabAA.cura) curar(f, dd * P.trasHabAA.cura.dmgPct);
    }
    if (P.cargasHab && f.cont.cargas > 0) { f.cont.cargas--; for (const c of P.cargasHab.d) danar(sim, f, e, c.t, crudo(f, e, c, 1), "aa"); }
    if (P.acumHab && f.cont.acumHab >= P.acumHab.max && f.cont.acumHabT > t) for (const c of P.acumHab.onhitMax || []) dOnhit += danar(sim, f, e, c.t, crudo(f, e, c, 1), "aa");
    if (P.acumAA && P.acumAA.onhitMax && f.cont.acumAA >= P.acumAA.max) for (const c of P.acumAA.onhitMax) dOnhit += danar(sim, f, e, c.t, crudo(f, e, c, 1), "aa");
    if (P.veneno) e.dots["veneno" + f.id] = { src: f, hasta: t + P.veneno.dur, cada: 1, sig: t + 1, d: P.veneno.d, rank: 1 };
    if (P.onhitCura) curar(f, dOnhit * P.onhitCura);
    if (P.onhitCuraBajo && f.hp / f.maxHp < P.onhitCuraBajo.umbral) curar(f, dOnhit * P.onhitCuraBajo.pct);
    return hp0 - e.hp;
  }

  // ---------- habilidades ----------
  function rangoHab(f, k) { const ab = f.h[k]; if (ab.rankDe) return f.r[ab.rankDe]; return f.r[k]; }
  function cdReal(f, ab, rank) { return rk(lvVal(ab.cd, f.nivel), rank, f.nivel) * (100 / (100 + f.st.ah)); }

  function puedeLanzar(sim, f, e, k) {
    const ab = f.h[k], t = sim.t;
    if (!ab) return false;
    const rank = rangoHab(f, k);
    if (rank <= 0 || f.cds[k] > 0) return false;
    if (f.zombi) return false;
    if (k === "R" && f.h.esp === "gnar" && !f.mega) return false;
    if (ab.soloInicio && t > 0.3) return false;
    const u = ab.usar || "inicio";
    const pv = f.hp / f.maxHp;
    if (u === "defensa" && pv > 0.6) return false;
    if (u === "muerte" || u === "cc") return false;
    if (u === "gap" && sim.d <= alcance(f, t)) return false;
    if (u === "kite" && (e.st.melee === false || sim.d > alcance(f, t))) return false;
    if (u === "vsRango" && e.st.melee) return false;
    if (u === "grit") { const g = gritActual(f, t); if (g < 0.2 * f.maxHp && pv > 0.4) return false; }
    if (u === "ejecutar") {
      const est = estimar(f, e, ab, rank);
      if (est < e.hp && e.hp / e.maxHp > 0.3) return false;
    }
    if (ab.requiereMarca && !((f.cont.kmT || 0) > t && f.cont.km > 0)) return false;
    if (ab.requiereAire && !(e.cc.aire > t)) return false;
    if (ab.aa && sim.d > alcance(f, t) + (ab.aa.rangoExtra || 0) + 100) return false;
    const rango = ab.rango || 0;
    if (rango && sim.d > rango && !(ab.dash && sim.d <= ab.dash + alcance(f, t))) return false;
    if (!ab.rango && !ab.aa && (ab.d || ab.ticks) && sim.d > 350) return false;
    if (ab.buff && ab.buff.aura && sim.d > 600) return false;
    return true;
  }
  function estimar(f, e, ab, rank) {
    let v = 0;
    for (const c of ab.d || []) v += mitigar(f, e, c.t, crudo(f, e, c, rank), f.t);
    if (f.h.esp === "darius" && ab === f.h.R) v *= 1 + 0.2 * (f.cont.hem || 0);
    return v;
  }
  function gritActual(f, t) { let g = 0; for (const x of f.grit) { const edad = t - x.t; g += edad < 4 ? x.v : x.v * Math.pow(0.7, edad - 4); } return Math.min(g, 0.5 * f.maxHp); }

  function lanzar(sim, f, e, k) {
    const ab = f.h[k], t = sim.t, rank = rangoHab(f, k), n = f.nivel;
    if (sim.log) sim.log.push([+t.toFixed(2), f.id, "CAST " + k, "", 0, Math.round(sim.d), f === sim.A ? "A" : "B"]);
    f.cds[k] = cdReal(f, ab, rank);
    f.lock = Math.max(f.lock, t + (ab.lanz || 0) + (ab.bloquea || 0));
    if (ab.canal && ab.ticks) f.noAA = Math.max(f.noAA, t + rk(lvVal(ab.ticks.n, n), rank, n) * rk(lvVal(ab.ticks.cada, n), rank, n));
    if (ab.reset) f.atkT = 0;
    if ((f.cont.sbCd || 0) <= t && ["Divine Sunderer", "Trinity Force", "Lich Bane", "Iceborn Gauntlet", "Essence Reaver", "Dusk and Dawn"].some((o) => tiene(f, o))) f.cont.sb = true;
    if (ab.limpia) { f.cc.slowT = 0; if (k === "R") { f.cc.duro = 0; f.cc.raiz = 0; f.cc.silencio = 0; } }
    if (ab.costoVida) { const c = ab.costoVida; f.hp = Math.max(1, f.hp - (rk(c.b, rank, n) + (c.ad || 0) * ad(f) + (c.cur || 0) * f.hp + (c.mhp || 0) * f.maxHp)); }
    // efectos propios
    if (ab.buff) ponerBuff(sim, f, ab.buff, rank, k);
    if (ab.buff2) ponerBuff(sim, f, ab.buff2, rank, k);
    if (ab.escudo) f.escudos.push({ v: val(f, e, ab.escudo, rank), hasta: t + rk(ab.escudo.dur, rank, n) });
    if (ab.cura && !ab.d && !ab.cura.dmgPct && !ab.cura.thp) curar(f, val(f, e, ab.cura, rank));
    if (ab.aa) f.aaNext = { d: ab.aa.d, cc: ab.aa.cc, rank };
    if (k === "R" && f.h.esp === "fiora") { f.cont.vitalesR = 4; f.cont.vitalT = t; }
    if (k === "W" && f.h.esp === "sett") { const g = gritActual(f, t); f.grit = []; f.escudos.push({ v: g, hasta: t + 3 }); f.cont.settGrit = g; }
    // trasHab
    const P = f.h.P || {};
    if (P.trasHab) f.buffs.push({ hasta: t + P.trasHab.dur, as: lvVal(P.trasHab.as, n), rank: 1 });
    if (P.trasHabEscudo && (f.cont.theT || 0) <= t) { f.cont.theT = t + lvVal(P.trasHabEscudo.cd, n); f.escudos.push({ v: val(f, e, P.trasHabEscudo.escudo, 1), hasta: t + P.trasHabEscudo.escudo.dur }); }
    if (P.cargasHab) f.cont.cargas = Math.min(P.cargasHab.max, (f.cont.cargas || 0) + 1);
    // desplazamiento (con bloqueo anti-salto)
    if (ab.dash) f.cont.siHasta = t + 4; // ventana de Impacto repentino
    if (ab.dash) {
      const ad2 = buffTiene(e, t, "antiDash");
      if (ad2 && !ad2.usado) {
        ad2.usado = true;
        for (const c of ad2.antiDash.d) danar(sim, e, f, c.t, crudo(e, f, c, ad2.rank), "hab");
        aplicarCC(sim, e, f, ad2.antiDash.cc, ad2.rank);
      } else if (!(f.cc.raiz > t)) {
        sim.d = Math.max(Math.min(sim.d, 125), sim.d - ab.dash);
      }
    }
    // impacto (inmediato o con retardo)
    const veces = ab.veces || 1;
    for (let i = 0; i < veces; i++) {
      const extra = i * (ab.entre || 0);
      const mult = ab.escala ? ab.escala[i] : 1;
      const cuando = t + (ab.lanz || 0) + (ab.retardo || 0) + extra;
      const fn = () => impacto(sim, f, e, ab, k, rank, mult, i);
      if (cuando <= t + 1e-9) fn(); else f.pend.push({ t: cuando, fn });
    }
    if (ab.segundo) {
      const s = ab.segundo;
      f.pend.push({ t: t + s.retardo, fn: () => { if (!s.rango || sim.d <= s.rango) impacto(sim, f, e, s, k, rank, 1, 0); } });
    }
    if (ab.ejecutaUmbral) { f.cont.ejecHasta = t + (typeof ab.ejecutaUmbral === "number" ? 4.5 : (ab.lanz || 0) + 0.2); f.cont.ejecUmbral = typeof ab.ejecutaUmbral === "number" ? { pct: ab.ejecutaUmbral } : { v: val(f, e, ab.ejecutaUmbral, rank) }; }
  }
  function ponerBuff(sim, f, b, rank, k) {
    const t = sim.t;
    // relanzar la misma habilidad refresca su efecto en vez de acumularlo
    const previo = f.buffs.find((x) => x.def === b && x.hasta > t);
    if (previo) {
      previo.hasta = t + rk(b.dur, rank, f.nivel);
      if (b.autos) previo.autos = b.autos;
      return;
    }
    const o = Object.assign({}, b, { hasta: t + rk(b.dur, rank, f.nivel), rank, origen: k, def: b });
    if (b.hp) { const v = rk(b.hp, rank, f.nivel); f.maxHp += v; f.hp += v; o.hpAdd = v; }
    if (b.autos) o.autos = b.autos;
    f.buffs.push(o);
  }

  // probabilidad de acertar una habilidad esquivable: combos con CC, ralentizaciones, velocidad,
  // movilidad disponible del rival y distancia
  function tieneDashListo(e) {
    for (const k of ["Q", "W", "E", "R"]) { const ab = e.h[k]; if (ab && ab.dash && e.cds[k] <= 0 && rangoHab(e, k) > 0) return true; }
    return false;
  }
  function acierto(sim, f, e, t) {
    if (e.cc.duro > t || e.cc.raiz > t || e.cc.aire > t || e.cc.taunt > t) return 1;
    let p = CFG.acierto;
    if (e.cc.slowT > t) p += 0.1 + 0.2 * e.cc.slowV;
    p -= Math.max(0, velMov(e, t) - 340) / 600;
    if (tieneDashListo(e)) p -= 0.12;
    if (sim.d > 700) p -= 0.1; else if (sim.d < 300) p += 0.1;
    if ((f.cont.frus || 0) >= 1.5) p -= 0.05; // frustrado: lanza con prisa
    return Math.max(0.3, Math.min(1, p));
  }
  // huida: con poca vida y en clara desventaja, el campeón usa Destello, desplazamientos y
  // velocidad para escapar; si se aleja más de 1000 unidades el all-in termina sin muerte
  function decideHuir(sim, f, e, t) {
    if (sim.modo !== "allin" || f.zombi || f.huye) return;
    const pf = f.hp / f.maxHp, pe = e.hp / e.maxHp;
    let um = f.huirPf || 0.3;
    if ((f.cont.frus || 0) >= 1.5 && f.temple === "agresivo") um *= 0.6; // tilteado: no se retira a tiempo
    if (pf < um && pe - pf > 0.3) f.huye = true;
  }
  // En la línea se gasta primero lo más barato (desplazamientos, Fantasmal) y el Destello solo si el
  // rival sigue encima; en el duelo de 10 s se usa el Destello en cuanto toca huir.
  function accionHuida(sim, f, e, t) {
    const anota = (txt) => { if (sim.log) sim.log.push([+t.toFixed(2), f.id, txt, "", 0, Math.round(sim.d), f === sim.A ? "A" : "B"]); };
    const flash = () => { sumUsar(sim, f, "Flash", t); sim.d += 400; anota("HUYE Destello"); return true; };
    if (!sim.linea && sumListo(f, "Flash", t)) return flash();
    if (sim.linea) {
      const cerca = sim.d <= alcance(e, t) + 150;
      if (sumListo(f, "Ghost", t) && sim.d < 700) { usarGhost(sim, f, t); anota("HUYE Fantasmal"); return true; }
      if (sumListo(f, "Exhaust", t) && sim.d < 500) { usarExhaust(sim, f, e, t); anota("HUYE Extenuación"); return true; }
      if (cerca && (f.cc.silencio > t || f.cc.raiz > t || f.hp / f.maxHp < 0.2) && sumListo(f, "Flash", t)) return flash();
    }
    if (f.cc.silencio > t) return false;
    for (const k of ["Q", "W", "E", "R"]) {
      const ab = f.h[k];
      if (!ab || f.cds[k] > 0 || rangoHab(f, k) <= 0) continue;
      const rank = rangoHab(f, k);
      if (ab.dash && (!ab.rango || ab.rango <= ab.dash + 100) && !(f.cc.raiz > t)) {
        f.cds[k] = cdReal(f, ab, rank); sim.d += ab.dash; anota("HUYE " + k); return true;
      }
      if (ab.buff && ab.buff.ms && !ab.d) { f.cds[k] = cdReal(f, ab, rank); ponerBuff(sim, f, ab.buff, rank, k); anota("HUYE " + k); return true; }
    }
    if (sim.linea && sim.d <= alcance(e, t) + 150 && sumListo(f, "Flash", t)) return flash();
    return false;
  }

  function impacto(sim, f, e, ab, k, rank, mult, i) {
    const t = sim.t;
    if (f.muerto && !f.zombi) return;
    if (e.muerto) return;
    const rango = ab.rango || 400;
    if (sim.d > rango + 150 && !ab.dash) return;
    // acierto de habilidades esquivables
    if (ab.ss) {
      if (!f.st.melee || (ab.rango || 0) > 400) { if (buffTiene(e, t, "bloqueaProy")) return; }
      // acumulador por habilidad: cada una acierta ~70% de forma independiente
      const kk = "ss" + k;
      f.cont[kk] = (f.cont[kk] == null ? 0.5 : f.cont[kk]) + acierto(sim, f, e, t);
      if (f.cont[kk] < 1) { frustrar(sim, f, 0.35, "falla " + k); return; }
      f.cont[kk] -= 1;
      f.cont.frus = Math.max(0, (f.cont.frus || 0) - 0.15);
    }
    if (inmune(e, t)) return;
    if (e.cont.escHech && (ab.d || ab.cc)) { e.cont.escHech = false; return; }
    if (ab.reinicioMarca && e.marca > t) { f.cds[k] = ab.reinicioMarca; e.marca = 0; }
    let total = 0;
    const sombra = ab.sombraMult && buffTiene(f, t, "sombra") ? ab.sombraMult : 1;
    let mDarius = 1;
    if (f.h.esp === "darius" && k === "R") mDarius = 1 + 0.2 * (f.cont.hem || 0);
    const comps = ab.d || [];
    const hacer = () => {
      let tt = 0;
      for (const c of comps) {
        let v = crudo(f, e, c, rank) * mult * sombra * mDarius;
        if (k === "W" && f.h.esp === "sett" && c.t === "v") v += 0.25 * (f.cont.settGrit || 0);
        tt += danar(sim, f, e, c.t, v, "hab");
      }
      return tt;
    };
    if (ab.ticks) {
      const nT = Math.round(rk(lvVal(ab.ticks.n, f.nivel), rank, f.nivel));
      const cada = rk(lvVal(ab.ticks.cada, f.nivel), rank, f.nivel);
      for (let j = 0; j < nT; j++) f.pend.push({ t: t + j * cada + 0.001, fn: () => { if (!e.muerto && sim.d <= (ab.rango || 350) + 50) { const dd = hacer(); if (ab.cura && ab.cura.dmgPct) curar(f, dd * rk(ab.cura.dmgPct, rank, f.nivel)); } } });
    } else if (comps.length) total = hacer();
    if (comps.length) { golpeHab(sim, f, e); golpeRuna(sim, f, e, "hab"); }
    if (ab.aplicaOnhit) { const veces = ab.onhitVeces || 1; for (let j = 0; j < veces; j++) efectosOnhit(sim, f, e, null); }
    if (ab.onhitVeces && !ab.aplicaOnhit) for (let j = 0; j < ab.onhitVeces; j++) efectosOnhit(sim, f, e, null);
    if (ab.cc) aplicarCC(sim, f, e, ab.cc, rank);
    if (ab.cc2) aplicarCC(sim, f, e, ab.cc2, rank);
    // efecto que depende de un muro / segundo objetivo: se cumple con probabilidad p (acumulador determinista)
    if (ab.pared) {
      const kk = "pw" + k;
      f.cont[kk] = (f.cont[kk] == null ? 0 : f.cont[kk]) + ab.pared.p; // la primera vez no hay muro
      if (f.cont[kk] >= 1) {
        f.cont[kk] -= 1;
        for (const c of ab.pared.d) danar(sim, f, e, c.t, crudo(f, e, c, rank), "hab");
        aplicarCC(sim, f, e, ab.pared.cc, rank);
      }
    }
    if (ab.ccCada) { f.cont["cc" + k] = (f.cont["cc" + k] || 0) + 1; if (f.cont["cc" + k] >= ab.ccCada.n) { f.cont["cc" + k] = 0; aplicarCC(sim, f, e, ab.ccCada.cc, rank); if (ab.ccCada.dash) sim.d = Math.max(125, sim.d - ab.ccCada.dash); } }
    if (ab.debuff) {
      const d = ab.debuff, o = { hasta: t + d.dur };
      for (const c of ["armorRed", "mrRed", "asRed", "adRed", "danoRed", "ampDano"]) if (d[c] != null) o[c] = rk(d[c], rank, f.nivel);
      if (d.fragil) o.fragil = lvVal(d.fragil, f.nivel);
      // danoRed: reduce el daño que hace el objetivo (se guarda en el objetivo)
      e.debuffs.push(o);
    }
    if (ab.marca) e.marca = t + ab.marca;
    if (ab.cura && (ab.cura.dmgPct || ab.d)) {
      let v = 0;
      if (ab.cura.dmgPct && !ab.ticks) v += total * rk(ab.cura.dmgPct, rank, f.nivel);
      if (ab.cura.thp) v += ab.cura.thp * e.maxHp;
      if (!ab.cura.dmgPct && !ab.cura.thp) v += val(f, e, ab.cura, rank);
      curar(f, v);
    } else if (ab.cura && ab.cura.thp) curar(f, ab.cura.thp * e.maxHp);
  }

  // Gnar: la rabia sube al golpear (básicos y habilidades) y baja fuera de combate; al llegar a 100
  // se transforma en Mega Gnar 15 s: cuerpo a cuerpo, más vida y resistencias, W aturde y la R solo
  // se puede usar en esta forma. Al terminar vuelve a Mini Gnar y la rabia queda bloqueada 13 s.
  const MEGA_GNAR = {
    combo: ["E", "W", "R", "Q"], P: {},
    Q: { cd: [16, 14, 12, 10], rango: 1100, lanz: 0.5, ss: true, d: [{ t: "f", b: [25, 70, 115, 160], ad: 1.4 }], cc: { t: "slow", v: [0.3, 0.35, 0.4, 0.45], dur: 2 } },
    W: { cd: 7, rango: 475, lanz: 0.6, ss: true, d: [{ t: "f", b: [25, 55, 85, 115], ad: 1 }], cc: { t: "stun", dur: 1.25 } },
    E: { cd: [21, 18, 15, 12], rango: 475, dash: 475, usar: "gap", d: [{ t: "f", b: [80, 115, 150, 185], mhp: 0.06 }], cc: { t: "slow", v: 0.8, dur: 0.5 } },
  };
  function gnarRabia(f, origen, t) {
    if (f.mega || (f.cont.rabiaBloq || 0) > t) return;
    f.cont.rabia = Math.min(100, (f.cont.rabia || 0) + (origen === "aa" ? 6 : 11));
    f.cont.rabiaT = t;
  }
  function gnarTick(sim, f, t, dt) {
    const c = f.cont, n = f.nivel;
    if (f.mega) {
      if (t < f.mega) return;
      f.h = f.hMini; f.st.rango = f.miniSt.rango; f.st.melee = f.miniSt.melee; f.mega = 0;
      c.rabia = 0; c.rabiaBloq = t + 13;
      if (sim.log) sim.log.push([+t.toFixed(2), f.id, "MINI", "", 0, Math.round(sim.d), f === sim.A ? "A" : "B"]);
      return;
    }
    if (t - (c.rabiaT == null ? -99 : c.rabiaT) > 4) c.rabia = Math.max(0, (c.rabia || 0) - 5 * dt);
    if ((c.rabia || 0) < 100 || f.cc.duro > t) return;
    f.mega = t + 15; f.hMini = f.h; f.h = Object.assign({}, f.hMini, MEGA_GNAR);
    f.miniSt = { rango: f.st.rango, melee: f.st.melee }; f.st.rango = 175; f.st.melee = true;
    const hp = lvVal({ lv: [100, 750] }, n); f.maxHp += hp; f.hp += hp;
    f.buffs.push({ hasta: f.mega, armor: lvVal({ lv: [4, 40] }, n), mr: lvVal({ lv: [4, 40] }, n), ad: lvVal({ lv: [8, 48] }, n), as: -lvVal({ lv: [0, 0.9] }, n), hpAdd: hp, rank: 1 });
    f.cds.W = 0;
    if (sim.log) sim.log.push([+t.toFixed(2), f.id, "MEGA", "", 0, Math.round(sim.d), f === sim.A ? "A" : "B"]);
    if (sim.evento) sim.evento(f, "se transforma en Mega Gnar", "mega");
  }
  // ---------- conciencia: frustración, combo adaptable y Destello para entrar ----------
  function frustrar(sim, f, v, txt) {
    const antes = f.cont.frus || 0;
    f.cont.frus = Math.min(3, antes + v);
    if (antes < 1 && f.cont.frus >= 1 && sim.log) sim.log.push([+sim.t.toFixed(2), f.id, "FRUSTRADO (" + txt + ")", "", 0, Math.round(sim.d), f === sim.A ? "A" : "B"]);
  }
  // Daño que puede meter ahora mismo con lo que tiene listo (habilidades, 3 básicos e Ignición)
  function burst(sim, f, e, t) {
    let v = 0;
    for (const k of ["Q", "W", "E", "R"]) {
      const ab = f.h[k];
      if (!ab || !ab.d || rangoHab(f, k) <= 0 || f.cds[k] > 0.3) continue;
      if (k === "R" && f.h.esp === "gnar" && !f.mega) continue;
      const rank = rangoHab(f, k);
      let x = estimar(f, e, ab, rank) * (ab.veces || 1);
      if (ab.ticks) x *= rk(lvVal(ab.ticks.n, f.nivel), rank, f.nivel);
      if (ab.ss) x *= acierto(sim, f, e, t);
      v += x;
    }
    v += 3 * mitigar(f, e, "f", ad(f), t);
    if (sumListo(f, "Ignite", t)) v += lerpN(72, 380, f.nivel);
    return v;
  }
  function escudoDe(e, t) { let s = 0; for (const x of e.escudos) if (x.hasta > t) s += x.v; return s; }
  // Alcance desde el que ya puede empezar el combo (básico o la habilidad de daño lista con más alcance)
  function alcanceUtil(f, t) {
    let r = alcance(f, t);
    for (const k of ["Q", "W", "E", "R"]) {
      const ab = f.h[k];
      if (!ab || !(ab.d || ab.cc) || rangoHab(f, k) <= 0 || f.cds[k] > 0) continue;
      if (k === "R" && f.h.esp === "gnar" && !f.mega) continue;
      const u = ab.usar || "inicio";
      if (u !== "inicio" && u !== "gap" && u !== "vsRango") continue;
      r = Math.max(r, (ab.rango || 0) + (ab.dash && !ab.rango ? ab.dash : 0));
    }
    return r;
  }
  // Destello hacia delante en el all-in: si con lo que tiene listo lo mata, para rematar al que huye,
  // o (agresivo y frustrado porque le kitean o falla) para forzar la pelea si va igual o mejor de vida
  function entrarFlash(sim, f, e, t) {
    if (sim.linea || sim.modo !== "allin" || f.huye || !sumListo(f, "Flash", t)) return false;
    if (f.lock > t || f.cc.raiz > t || f.cc.duro > t) return false;
    const hueco = sim.d - alcanceUtil(f, t);
    if (hueco <= 30 || hueco > 400) return false;
    const pf = f.hp / f.maxHp, pe = e.hp / e.maxHp, frus = f.cont.frus || 0;
    let motivo = null;
    if (burst(sim, f, e, t) >= e.hp + escudoDe(e, t)) motivo = "lo mata";
    else if (e.huye && pe < 0.4) motivo = "rematar";
    else if (f.temple === "agresivo" && frus >= 1 && pf >= pe - 0.05) motivo = "frustrado";
    if (!motivo) return false;
    sumUsar(sim, f, "Flash", t);
    sim.d = Math.max(100, sim.d - 400);
    f.cont.flashIn = true;
    if (sim.log) sim.log.push([+t.toFixed(2), f.id, "ENTRA Destello (" + motivo + ")", "", 0, Math.round(sim.d), f === sim.A ? "A" : "B"]);
    return true;
  }
  // Orden del combo según la situación: con el rival inmovilizado, primero lo esquivable;
  // si huye, primero lo que lo frena o lo alcanza
  function ordenCombo(sim, f, e, t) {
    const base = f.h.combo || ["Q", "W", "E", "R"];
    const atado = e.cc.duro > t + 0.25 || e.cc.raiz > t + 0.25 || e.cc.aire > t + 0.2;
    if (!atado && !e.huye) return base;
    const pr = (k) => { const ab = f.h[k]; if (!ab) return 2; return atado ? (ab.ss && ab.d ? 0 : 1) : (ab.cc || ab.dash ? 0 : 1); };
    return base.slice().sort((a, b) => pr(a) - pr(b));
  }
  // Guardar el control esquivable mientras el rival tenga su desplazamiento listo; el paciente
  // aguanta más y el frustrado ya no espera
  function esperar(sim, f, e, t, k) {
    const ab = f.h[k];
    if (!ab || !ab.ss || !ab.cc || e.huye || sim.d < 250) return false;
    const kk = "esp" + k;
    if (!tieneDashListo(e) || (f.cont.frus || 0) >= 1.5) { f.cont[kk] = 0; return false; }
    if (!f.cont[kk]) f.cont[kk] = t;
    return t - f.cont[kk] < (f.temple === "paciente" ? 2.5 : 1.2);
  }

  // Antes de huir, el que tiene la definitiva lista y al rival a tiro la lanza (p. ej. la R de Darius)
  function descarga(sim, f, e, t) {
    if (f.cont.descarga) return;
    f.cont.descarga = true;
    const R = f.h.R;
    if (R && R.d && !(f.cc.silencio > t) && rangoHab(f, "R") > 0 && f.cds.R <= 0 && sim.d <= (R.rango || 350) && !(f.h.esp === "gnar" && !f.mega)) lanzar(sim, f, e, "R");
  }

  // ---------- simulación ----------
  // opc (opcional, simulador): { A: { nivel, objs }, B: { nivel, objs }, frames: [] }
  //   objs = lista de objetos elegida a mano; frames recibe una foto cada 0.1 s para la repetición visual.
  function simular(idA, idB, nivel, nObjs, modo, log, opc) {
    opc = opc || {};
    const cfg = (o) => { if (!o) return [nivel, nObjs, null]; const l = o.objs ? o.objs.filter(Boolean) : null; return [o.nivel || nivel, l ? l.filter((x) => typeof x === "string" && !BOTAS.has(x)).length : nObjs, l]; };
    // con "Mis builds", el campeón que juego (A) usa mi build en vez de la recomendada
    const [nA, oA, lA] = cfg(opc.A || (miBuild(idA, nObjs) && { nivel, objs: miBuild(idA, nObjs) })), [nB, oB, lB] = cfg(opc.B);
    const A = crear(idA, nA, oA, lA), B = crear(idB, nB, oB, lB);
    // estado en vivo (asistente de partida): vida actual, hechizos y ulti gastados
    for (const [f, o] of [[A, opc.A], [B, opc.B]]) {
      if (!o) continue;
      if (o.hp != null) f.hp = Math.max(1, f.maxHp * Math.min(1, o.hp));
      if (o.sinR) f.cds.R = 999;
      for (const h of o.sinSum || []) f.sum[h] = 1e9;
    }
    const sim = { t: 0, d: Math.max(A.st.rango, B.st.rango) + 75, dmgFuera: 0, registrarFuera: null, log: log || null, modo };
    const frames = opc.frames || null;
    const foto = () => frames.push({ t: +sim.t.toFixed(2), d: Math.round(sim.d), hpA: Math.max(0, A.hp), hpB: Math.max(0, B.hp), mA: A.maxHp, mB: B.maxHp,
      cdA: Object.assign({}, A.cds), cdB: Object.assign({}, B.cds), huyeA: !!A.huye, huyeB: !!B.huye, ccA: A.cc.duro > sim.t, ccB: B.cc.duro > sim.t,
      fA: (A.sum.Flash || 0) > sim.t, fB: (B.sum.Flash || 0) > sim.t, megaA: !!A.mega, megaB: !!B.mega });
    if (frames) foto();
    sim.A = A; sim.B = B;
    sim.rival = (f) => (f === sim.A ? sim.B : sim.A);
    A.e = B; B.e = A;
    objInicio(A); objInicio(B);
    if (modo === "trade") sim.registrarFuera = { f: A };
    const T = modo === "trade" ? CFG.tTrade : CFG.tAllIn;
    const dt = CFG.dt;
    let paso = 0;
    while (sim.t < T && !A.muerto && !B.muerto) {
      sim.t += dt; paso++;
      const t = sim.t;
      A.t = t; B.t = t;
      tickPasivo(sim, A, t, dt); tickPasivo(sim, B, t, dt);
      if (A.muerto || B.muerto) break;
      const orden = paso % 2 ? [A, B] : [B, A];
      const mov = { A: 0, B: 0 };
      for (const f of orden) mov[f === A ? "A" : "B"] = accion(sim, f, sim.rival(f), t, dt) || 0;
      sim.d = Math.max(100, sim.d - mov.A - mov.B);
      if (frames && paso % 2 === 0) foto();
      if ((A.huye || B.huye) && sim.d > 1000) { sim.escapa = A.huye ? "A" : "B"; break; }
    }
    if (frames) foto();
    return {
      t: sim.t,
      aMuere: A.muerto, bMuere: B.muerto, tA: A.tMuerte, tB: B.tMuerte,
      hpA: Math.max(0, A.hp) / A.maxHp, hpB: Math.max(0, B.hp) / B.maxHp,
      dmgA: A.dmgHecho, dmgB: B.dmgHecho, maxA: A.maxHp, maxB: B.maxHp,
      fueraA: sim.dmgFuera / A.maxHp, escapa: sim.escapa || null,
    };
  }

  // Lo que le pasa a un luchador en cada paso sin decidir nada: enfriamientos, eventos pendientes,
  // regeneración, buffs que caducan, auras, daño en el tiempo, pasivas de objetos y runas.
  function tickPasivo(sim, f, t, dt) {
        for (const k of ["Q", "W", "E", "R"]) f.cds[k] = Math.max(0, f.cds[k] - dt);
        f.atkT -= dt;
        // eventos pendientes
        if (f.pend.length) { const ahora = f.pend.filter((p) => p.t <= t); f.pend = f.pend.filter((p) => p.t > t); for (const p of ahora) p.fn(); }
        if (f.h.esp === "gnar") gnarTick(sim, f, t, dt);
        // regeneración
        if (!f.zombi) {
          let reg = f.st.regen;
          const P = f.h.P || {};
          if (P.regenMhp) reg += lvVal(P.regenMhp, f.nivel) * f.maxHp;
          if (P.regenMiss) reg += lvVal(P.regenMiss, f.nivel) * Math.floor((1 - f.hp / f.maxHp) / 0.05);
          for (const b of f.buffs) if (b.hasta > t) { if (b.regenMhp) reg += rk(b.regenMhp, b.rank, f.nivel) * f.maxHp; if (b.regenFlat) reg += rk(b.regenFlat, b.rank, f.nivel); }
          curar(f, reg * dt);
        } else {
          // Sion zombi: pérdida creciente de vida cada 0.25 s
          const k = Math.floor((t - f.zombiT) / 0.25);
          if (k > (f.cont.zk || 0)) { f.cont.zk = k; const d0 = lvVal({ lv: [2, 19] }, f.nivel); f.hp -= d0 * (1 + 0.7 * (k - 1)); if (f.hp <= 0) { f.muerto = true; f.tMuerte = t; } }
        }
        // buffs que expiran: eco y vida extra
        for (const b of f.buffs) if (!b.fin && b.hasta <= t) {
          b.fin = true;
          if (b.eco && b.ecoAcum) { const e = sim.rival(f); danar(sim, f, e, b.ecoAd ? "f" : "v", b.ecoAcum * rk(b.eco, b.rank, f.nivel) + (b.ecoAd ? ad(f) : 0), "hab"); }
          if (b.hpAdd) { f.maxHp -= b.hpAdd; f.hp = Math.min(f.hp, f.maxHp); }
        }
        // auras
        const e = sim.rival(f);
        for (const b of f.buffs) if (b.hasta > t && b.aura && sim.d <= 400) {
          if ((b.auraSig || 0) <= t) { b.auraSig = t + b.aura.cada; for (const c of b.aura.d) danar(sim, f, e, c.t, crudo(f, e, c, b.rank), "hab"); }
        }
        const P = f.h.P || {};
        if (P.auraTras && f.cont.auraHasta > t && sim.d <= 400 && (f.cont.auraSig || 0) <= t) { f.cont.auraSig = t + P.auraTras.cada; for (const c of P.auraTras.d) danar(sim, f, e, c.t, crudo(f, e, c, 1), "pas"); }
        // dots
        for (const key in f.dots) { const dd = f.dots[key]; if (dd.hasta < t) { delete f.dots[key]; continue; } if (dd.sig <= t) { dd.sig = t + dd.cada; for (const c of dd.d) danar(sim, dd.src, f, c.t, crudo(dd.src, f, c, dd.rank), "pas"); } }
        // hemorragia de Darius sobre el rival
        if (f.h.esp === "darius" && f.cont.hem > 0 && f.cont.hemT > t && (f.cont.hemSig || 0) <= t) {
          f.cont.hemSig = t + 1;
          const v = f.cont.hem * (lvVal({ lv: [3.6, 9.2] }, f.nivel) + 0.08 * adBonus(f));
          danar(sim, f, e, "f", v, "pas");
        }
        objTick(sim, f, e, t);
        // ejecución de Urgot
        if (f.cont.ejecHasta > t && (f.cont.ejecUmbral && f.cont.ejecUmbral.v ? e.hp < f.cont.ejecUmbral.v : e.hp / e.maxHp < ((f.cont.ejecUmbral && f.cont.ejecUmbral.pct) || 0.25)) && !e.muerto && !buffTiene(e, t, "noMorir")) { e.hp = 0; comprobarMuerte(sim, e); }
        // runas y hechizos de invocador
        if (!f.muerto && !e.muerto) tickRunas(sim, f, e, t);
  }

  // Un paso de decisiones de un luchador: huir, objeto activo, habilidad, básico o moverse.
  // Devuelve cuánto se acerca al rival (negativo = se aleja) o null si no decide moverse.
  // o (opcional, simulación de línea): lanzar(k) filtra habilidades, atacar:false sin básicos,
  // acercar:false no persigue, huir:false no decide huir.
  function accion(sim, f, e, t, dt, o) {
    if (f.muerto || e.muerto) return 0;
    if (f.lock > t || f.cc.duro > t) return 0;
    const rng = alcance(f, t);
    if (!o || o.huir !== false) decideHuir(sim, f, e, t);
    if (f.huye) {
      if (!f.cont.descarga) { descarga(sim, f, e, t); if (f.lock > t) return 0; }
      if (accionHuida(sim, f, e, t)) return 0;
      if (!(f.cc.raiz > t)) return -velMov(f, t) * dt;
      return 0;
    }
    if (f.cont.frus) f.cont.frus = Math.max(0, f.cont.frus - 0.05 * dt);
    if ((!o || o.objetos !== false) && objActivo(sim, f, e, t)) return 0;
    if (entrarFlash(sim, f, e, t)) return 0;
    if (!(f.cc.silencio > t)) {
      for (const k of ordenCombo(sim, f, e, t)) {
        if ((!o || !o.lanzar || o.lanzar(k)) && puedeLanzar(sim, f, e, k) && !esperar(sim, f, e, t, k)) { lanzar(sim, f, e, k); if (o) o.lanzo = k; return 0; }
      }
    }
    const rAA = rng + (f.aaNext ? 50 : 0);
    if ((!o || o.atacar !== false) && sim.d <= rAA + 5 && f.atkT <= 0 && f.noAA <= t) { basico(sim, f, e); if (o) o.ataco = true; return 0; }
    if (f.cc.raiz > t) return 0;
    const ms = velMov(f, t);
    if (sim.d > rng) {
      // persigue sin llegar (le kitean o se aleja): se va frustrando
      if (sim.modo === "allin" && !e.huye && !f.huye && t - f.ultimoAtq > 1.5) frustrar(sim, f, 0.3 * dt, "le kitean");
      return !o || o.acercar !== false ? ms * dt : null;
    }
    const kiter = rng > alcance(e, t) + 50;
    const libre = t - f.ultimoAtq > 0.3 / velAtaque(f, e, t);
    if (kiter && libre && sim.d < rng - 10) return -ms * dt * CFG.kite;
    return null;
  }

  // ======================= SIMULACIÓN DE LÍNEA =======================
  // Unos 7 minutos de línea en 1D: torre de A en x=0, torre de B en x=L y la oleada en sim.w.
  // Cada campeón tiene un estilo que decide cuándo farmea, pokea, intercambia, va all-in o se retira.
  // La vida, los enfriamientos y los hechizos de invocador se conservan entre peleas; hay oro y
  // experiencia por oleada, kills (300 de oro), muertes con tiempo de reaparición, vuelta a base,
  // torres que castigan al que pelea bajo ellas y súbditos que castigan al que entra en su oleada.
  const CFGL = {
    dur: 420, L: 4800, torre: 775, oroSeg: 4.3, oroPasivo: 2, xpSeg: 9, cercaOro: 700, cercaXp: 1400,
    oroKill: 300, oroFB: 100, placa: 3, vuelta: 22, recall: 8, costeObj: 2900, costeBotas: 900, empuje: 22,
    comp: 400, compEf: 0.85, // componentes: tramos de 400 de oro que dan el 85 % de las estadísticas proporcionales, sin pasivas
    xp: [0, 280, 660, 1140, 1720, 2400, 3180, 4060, 5040, 6120, 7300, 8580, 9960, 11440, 13020],
  };
  // allin/mata: ventaja (relación de amenaza) y daño posible sobre su vida para entrar a matar;
  // responde: ventaja mínima para devolver la pelea; trade: ventaja para intercambiar (null = nunca);
  // off: distancia extra a la oleada; huir/recall: vida a la que huye o vuelve a base; dive: vida
  // del rival bajo la que le sigue bajo su torre; farm: oro que consigue; empuje: fuerza de oleada.
  const ESTILOS = {
    agresivo: { n: "Agresivo", allin: 0.95, mata: 0.85, responde: 0.75, trade: 0.8, off: -60, huir: 0.2, recall: 0.25, dive: 0.3, farm: 1, acoso: true, flashMata: true },
    intercambios: { n: "Intercambios", allin: 1.2, mata: 1.1, responde: 0.9, trade: 1, off: 0, huir: 0.3, recall: 0.3, dive: 0.15, farm: 1, acoso: true, flashMata: true },
    pokeo: { n: "Pokeo / kiteo", allin: 1.4, mata: 1.2, responde: 1, trade: null, poke: true, off: 60, huir: 0.35, recall: 0.33, dive: 0, farm: 0.97, acoso: true },
    seguro: { n: "Seguro", allin: 1.7, mata: 1.35, responde: 1.15, trade: null, off: 160, huir: 0.45, recall: 0.4, dive: 0, farm: 0.92, acoso: false },
    presion: { n: "Presión de oleada", allin: 1.15, mata: 1.05, responde: 0.9, trade: 1.1, off: 0, huir: 0.3, recall: 0.3, dive: 0.15, farm: 1, acoso: true, empuje: 1.8 },
  };
  function estiloDefecto(id) {
    const h = window.HAB[id] || {}, c = window.ESTADISTICAS.campeones[id];
    if (h.estilo && ESTILOS[h.estilo]) return h.estilo;
    const rol = c.rol || "";
    const largo = ["Q", "W", "E", "R"].some((k) => h[k] && h[k].d && (h[k].rango || 0) >= 800);
    if (!c.melee && largo) return "pokeo";
    if (/Assassin/.test(rol)) return "agresivo";
    if (/Vanguard|Warden|Tank/.test(rol)) return "seguro";
    if (!c.melee) return "pokeo";
    return "intercambios";
  }
  function buildLinea(id, objs) {
    const c = window.ESTADISTICAS.campeones[id];
    const l = objs && objs.length ? objs.filter(Boolean) : [c.botas].concat(c.objs || []);
    const botas = l.filter((o) => BOTAS.has(o)), resto = l.filter((o) => !BOTAS.has(o));
    return resto.slice(0, 1).concat(botas.slice(0, 1), resto.slice(1));
  }

  // mi build para una fase con nObjs objetos (botas + los nObjs primeros), o null si no tengo build propia
  function miBuild(id, nObjs) {
    const b = window.MOTOR && window.MOTOR.misBuilds && window.MOTOR.misBuilds[id];
    if (!b) return null;
    if (!nObjs) return [];
    const botas = b.filter((o) => o && BOTAS.has(o)), resto = b.filter((o) => o && !BOTAS.has(o));
    return botas.slice(0, 1).concat(resto.slice(0, nObjs));
  }

  function simularLinea(idA, idB, opc) {
    opc = opc || {};
    const L = CFGL.L, dur = opc.dur || CFGL.dur, dt = opc.dt || CFG.dt;
    const cDec = Math.max(1, Math.round(0.2 / dt)), cFoto = Math.max(1, Math.round(0.25 / dt));
    // semilla: pequeñas variaciones (posición inicial de la oleada, ritmo al rematar súbditos) para promediar varias partidas
    const semilla = opc.semilla || 0;
    const sim = { t: 0, d: 0, dmgFuera: 0, registrarFuera: null, log: opc.log || null, modo: "allin", linea: true, w: L / 2 + ((semilla % 3) - 1) * 90 * (semilla ? 1 : 0) };
    const frames = opc.frames || null, eventos = [];
    let primeraSangre = true;
    const jug = (k, id, o) => {
      o = o || {};
      const estilo = ESTILOS[o.estilo] ? o.estilo : estiloDefecto(id);
      return { k, id, estilo, E: ESTILOS[estilo], nivel: 1, xp: 0, oro: 0, oroTot: 0, cs: 0, kills: 0, muertes: 0, flashes: 0,
        build: buildLinea(id, o.objs || (k === "A" && window.MOTOR.misBuilds[id]) || null), comprados: [], pagado: 0, sum: {}, modo: "farm", desde: 0, ausente: 0, x: 0, f: null,
        ultTrade: -9, atras: 0, aggro: 0, torreN: 0, torreT: -9, k0: 1, mk: 0, lanzos: 0, aas: 0, hpIni: 0, tSalida: 0 };
    };
    const A = jug("A", idA, opc.A), B = jug("B", idB, opc.B);
    const J = [A, B];
    const rivalDe = (p) => (p === A ? B : A);
    const dir = (p) => (p === A ? 1 : -1);
    const torreX = (p) => (p === A ? 0 : L);
    const fuente = (p) => (p === A ? -1500 : L + 1500);
    const ev = (p, txt, tipo) => eventos.push({ t: +sim.t.toFixed(1), k: p.k, txt, tipo: tipo || "" });
    sim.rival = (f) => (f === sim.A ? sim.B : sim.A);

    function renovar(p, completo) {
      const old = p.f, q = rivalDe(p), t = sim.t;
      const lista = inventario(p), nO = p.comprados.filter((x) => !BOTAS.has(x)).length;
      const f = crear(p.id, p.nivel, nO, lista);
      f.sum = p.sum; f.t = t; f.huirPf = p.E.huir; f.hechOk = false;
      if (old && !completo) {
        let extra = 0; for (const b of old.buffs) if (b.hasta > t && b.hpAdd && !b.fin) extra += b.hpAdd;
        f.maxHp += extra;
        f.hp = Math.max(1, Math.min(f.maxHp, old.hp + (f.maxHp - old.maxHp)));
        for (const c of ["cds", "cont", "buffs", "debuffs", "escudos", "grit", "dots", "cc", "atkT", "ultimoAtq", "dmgHecho", "dmgRecibido", "marca"]) f[c] = old[c];
      } else if (old) {
        const pasado = t - p.tSalida;
        for (const k of ["Q", "W", "E", "R"]) f.cds[k] = Math.max(0, old.cds[k] - pasado);
      }
      p.f = f;
      if (p === A) sim.A = f; else sim.B = f;
      if (q.f) { f.e = q.f; q.f.e = f; }
      if (completo && q.f) {
        objInicio(f);
        if (tiene(q.f, "Frozen Heart")) f.debuffs.push({ hasta: 1e9, asRed: 0.15 });
      }
    }
    // Duelo de prueba con los niveles y objetos actuales: cuánto daño haría cada uno en un all-in
    function pronosticar() {
      const key = A.nivel + "|" + A.comprados.join() + "|" + A.pagado + "|" + B.nivel + "|" + B.comprados.join() + "|" + B.pagado;
      if (sim.pronKey === key) return;
      sim.pronKey = key;
      const r = simular(A.id, B.id, A.nivel, 0, "allin", null, { A: { nivel: A.nivel, objs: inventario(A) }, B: { nivel: B.nivel, objs: inventario(B) } });
      const k = (dmg, max, muere, tm) => { let x = dmg / max; if (muere) x = Math.max(x, 1) * (1 + (10 - tm) / 10); return Math.max(0.05, x); };
      A.k0 = k(r.dmgA, r.maxB, r.bMuere, r.tB); B.k0 = k(r.dmgB, r.maxA, r.aMuere, r.tA);
    }
    function listos(f) {
      let tot = 0, ok = 0;
      for (const k of ["Q", "W", "E", "R"]) {
        const ab = f.h[k];
        if (!ab || rangoHab(f, k) <= 0 || !(ab.d || ab.cc || ab.aa)) continue;
        const w = k === "R" ? 2 : 1; tot += w;
        if (f.cds[k] <= 0.5 && !(k === "R" && f.h.esp === "gnar" && !f.mega)) ok += w;
      }
      return tot ? ok / tot : 1;
    }
    // amenaza: parte de la vida ACTUAL del rival que se le puede quitar en un all-in ahora mismo
    function amenaza(p, q, t) {
      const f = p.f, e = q.f;
      let a = p.k0 * (0.4 + 0.6 * listos(f));
      if (sumListo(f, "Ignite", t)) a *= 1.08;
      if (f.h.esp === "gnar") a *= f.mega ? 1.6 : 1 + 0.6 * Math.max(0, ((f.cont.rabia || 0) - 40) / 60);
      return a / Math.max(0.05, e.hp / e.maxHp);
    }
    const nomES = (o) => (window.UI && window.ESTADISTICAS.objetos[o] ? window.UI.objN(o) : o);
    const costeDe = (o) => (BOTAS.has(o) ? CFGL.costeBotas : CFGL.costeObj);
    // lo que falta por pagar del siguiente objeto (descontando los componentes ya comprados)
    const costeSig = (p) => { const o = p.build[p.comprados.length]; return o ? costeDe(o) - p.pagado : Infinity; };
    const parcial = (p) => { const o = p.build[p.comprados.length]; return p.pagado > 0 && o ? { n: o, f: CFGL.compEf * p.pagado / costeDe(o) } : null; };
    const inventario = (p) => { const x = parcial(p); return x ? p.comprados.concat([x]) : p.comprados.slice(); };
    // en base: completa los objetos que alcance y con lo que sobra compra componentes del siguiente (tramos de CFGL.comp)
    function comprar(p) {
      const antes = p.comprados.length, pag0 = p.pagado;
      while (p.oro >= costeSig(p)) { p.oro -= costeSig(p); p.comprados.push(p.build[p.comprados.length]); p.pagado = 0; }
      const sig = p.build[p.comprados.length];
      if (sig) { const tramo = Math.min(costeSig(p) - 1, Math.floor(p.oro / CFGL.comp) * CFGL.comp); if (tramo > 0) { p.oro -= tramo; p.pagado += tramo; } }
      const nuevos = p.comprados.slice(antes);
      if (sig && p.pagado > (nuevos.length ? 0 : pag0)) nuevos.push("componentes de " + nomES(sig) + " (" + Math.round(100 * p.pagado / costeDe(sig)) + " %)");
      return nuevos;
    }
    function irBase(p, por) {
      const t = sim.t;
      p.tSalida = t; p.modo = "base"; p.f.huye = false; p.x = fuente(p);
      p.ausente = t + (por === "muerte" ? 6 + 2 * p.nivel : 0) + CFGL.vuelta;
      if (por === "recall") ev(p, "vuelve a base", "base");
    }
    function volver(p) {
      const nuevos = comprar(p);
      renovar(p, true);
      p.ausente = 0; p.x = torreX(p) - dir(p) * 100; p.modo = "farm"; p.desde = sim.t;
      ev(p, "vuelve a la línea" + (nuevos.length ? " con " + nuevos.map(nomES).join(", ") : ""), "vuelve");
    }
    function muerte(p) {
      const q = rivalDe(p), t = sim.t;
      p.muertes++;
      if (!q.ausente && !q.f.muerto && t - (q.f.cont.ultGolpeT || -99) < 10) {
        q.kills++;
        const oro = CFGL.oroKill + (primeraSangre ? CFGL.oroFB : 0);
        q.oro += oro; q.oroTot += oro; q.xp += 60 + 25 * p.nivel;
        ev(q, (primeraSangre ? "¡primera sangre! " : "") + "mata (+" + oro + " de oro)", "kill");
        primeraSangre = false;
      } else ev(p, "muere bajo la torre o por súbditos", "kill");
      irBase(p, "muerte");
      if (!q.ausente) { q.modo = "farm"; q.f.huye = false; q.desde = t; }
    }
    function pokeable(f, e, k, t) {
      const ab = f.h[k];
      if (!ab || !ab.d || ab.dash || k === "R") return false;
      if (ab.usar && ab.usar !== "inicio" && ab.usar !== "vsRango") return false;
      return (ab.rango || 0) >= alcance(e, t) + 150;
    }
    function tieneTrade(f, t) {
      for (const k of ["Q", "W", "E"]) { const ab = f.h[k]; if (ab && (ab.d || ab.aa) && rangoHab(f, k) > 0 && f.cds[k] <= 0) return true; }
      return false;
    }
    function debeRecall(p) {
      const f = p.f, pv = f.hp / f.maxHp;
      if (sim.t < 45) return false;
      // vuelve con vida baja, o con oro para completar un objeto o comprar un buen componente
      const falta = Math.min(costeSig(p), 1100);
      return pv < p.E.recall || (p.oro >= falta && pv < 0.6) || p.oro >= falta + 900;
    }
    // cuánto puede acortar la distancia de golpe: desplazamientos listos y Fantasmal
    function alcanceExtra(f, t) {
      let x = 0;
      for (const k of ["Q", "W", "E", "R"]) { const ab = f.h[k]; if (ab && ab.dash && rangoHab(f, k) > 0 && f.cds[k] <= 0) x = Math.max(x, ab.dash); }
      if (sumListo(f, "Ghost", t)) x += 250;
      return x;
    }
    function set(p, m) {
      if (p.modo === m) return;
      const f = p.f, t = sim.t;
      if ((p.modo === "allin" || p.modo === "trade") && m !== "allin" && m !== "huida") p.espera = t + 3;
      p.modo = m; p.desde = t;
      if (m === "allin") { f.cont.pelea0 = t; f.cont.descarga = false; }
      if (m === "trade") { p.lanzos = 0; p.aas = 0; p.hpIni = f.hp; }
      if (m === "recall") ev(p, "empieza a volver a base", "base");
      if (m === "huida") ev(p, "huye", "huida");
      if (m === "allin") ev(p, "va all-in", "allin");
      if (m === "trade") ev(p, "intercambia", "trade");
      if (m !== "allin" && m !== "huida") f.huye = false;
    }
    function decidir(p, t) {
      const q = rivalDe(p), f = p.f, E = p.E;
      if (p.ausente) return;
      if (q.ausente) {
        if (p.modo === "recall") { if (t - p.desde >= CFGL.recall) irBase(p, "recall"); }
        else if (debeRecall(p)) set(p, "recall"); else set(p, "farm");
        return;
      }
      const e = q.f, d = sim.d, pv = f.hp / f.maxHp, pe = e.hp / e.maxHp;
      if (p.modo === "recall") {
        if ((f.cont.ultDanoT || -9) > p.desde) set(p, "retirada");
        else if (t - p.desde >= CFGL.recall) irBase(p, "recall");
        return;
      }
      p.mk = amenaza(p, q, t);
      const r = p.mk / Math.max(0.01, amenaza(q, p, t));
      const rivalEnTorre = Math.abs(q.x - torreX(q)) < CFGL.torre + 100;
      const yoEnTorreRival = Math.abs(p.x - torreX(q)) < CFGL.torre + 50;
      const puedeDive = E.dive > 0 && pe < E.dive && pv > 0.5;
      switch (p.modo) {
        case "allin":
          if (f.huye) return set(p, "huida");
          if (e.huye && d > 900) return set(p, "farm");
          if (yoEnTorreRival && !puedeDive && !(pe < 0.12)) return set(p, "retirada");
          if (t - p.desde > 7 && t - (f.cont.ultGolpeT || -9) > 2.5) return set(p, "farm");
          if (d > 1300) return set(p, "farm");
          return;
        case "huida":
          if (d > 1000 || (q.modo !== "allin" && d > 600)) { f.huye = false; if (debeRecall(p) && d > 1000) set(p, "recall"); else set(p, "retirada"); }
          return;
        case "trade":
          if (r >= E.allin && p.mk >= E.mata * 0.7 && !(rivalEnTorre && !puedeDive)) return set(p, "allin");
          if (t - p.desde > 3 || (p.lanzos >= 1 && p.aas >= 2) || f.hp < p.hpIni - 0.18 * f.maxHp) { p.ultTrade = t; p.atras = t + 2; set(p, "farm"); }
          return;
        case "retirada":
          if (q.modo === "allin" && d <= alcance(e, t) + 30) { if (r >= 0.7 * E.responde && !yoEnTorreRival) set(p, "allin"); else { set(p, "huida"); f.huye = true; } return; }
          if (d > 950 || (q.modo !== "allin" && q.modo !== "trade")) { if (debeRecall(p)) { if (d > 1100) set(p, "recall"); } else set(p, "farm"); }
          return;
        default: { // farm
          const viene = (q.modo === "allin" || q.modo === "trade") && d <= alcance(e, t) + 300;
          if (viene) {
            if (q.modo === "allin") return set(p, r >= E.responde ? "allin" : "retirada");
            if (d <= alcance(f, t) + 50 && E.trade != null && r >= E.responde * 0.9) return set(p, "trade");
            p.atras = t + 2; return;
          }
          if (debeRecall(p)) return set(p, d > 1100 ? "recall" : "retirada");
          if (rivalEnTorre && !puedeDive) return;
          if (p.espera > t || d > alcance(f, t) + alcanceExtra(f, t) + 300) return;
          if ((r >= E.allin && p.mk >= 0.55) || (p.mk >= E.mata && r >= E.allin * 0.75)) return set(p, "allin");
          if (E.trade != null && t - p.ultTrade > 5 && r >= E.trade && tieneTrade(f, t)) return set(p, "trade");
        }
      }
    }
    function sitio(p, t) { // dónde se coloca para farmear
      const f = p.f, E = p.E;
      let off = (f.st.melee ? 220 : Math.min(alcance(f, t), 525)) + E.off + (p.atras > t ? 300 : 0);
      if (f.st.melee && (t + (p === A ? 0 : 3) + semilla * 1.3) % 6 < 1.2) off = Math.min(off, p.estilo === "seguro" ? 200 : 130); // se acerca a rematar súbditos
      let x = sim.w - dir(p) * off;
      const lim = torreX(rivalDe(p)) - dir(p) * (CFGL.torre + 60);
      if (dir(p) * (x - lim) > 0) x = lim;
      return x;
    }
    function moverA(p, X, t) {
      const f = p.f;
      if (f.lock > t || f.cc.duro > t || f.cc.raiz > t) return;
      const paso = velMov(f, t) * dt;
      p.x += Math.max(-paso, Math.min(paso, X - p.x));
    }
    // aplica a las posiciones los cambios de distancia hechos por el motor (desplazamientos, Destello, atracciones)
    function sincronizar(p, d0) {
      const dd = sim.d - d0;
      if (Math.abs(dd) < 1e-9) { sim.movQuien = null; return; }
      const quien = sim.movQuien === A.f ? A : sim.movQuien === B.f ? B : p;
      sim.movQuien = null;
      quien.x -= dir(quien) * dd;
    }
    function actuar(p, t) {
      const q = rivalDe(p), f = p.f, e = q.f, E = p.E;
      if (p.ausente || f.muerto) return;
      if (q.ausente) { f.hechOk = false; moverA(p, sitio(p, t), t); return; }
      if (p.modo === "recall") return;
      const d0 = sim.d;
      let o, mv;
      if (p.modo === "allin") {
        f.hechOk = true;
        const rng = alcance(f, t);
        if (E.flashMata && sumListo(f, "Flash", t) && !f.huye && e.hp / e.maxHp < 0.2 && f.hp / f.maxHp > 0.25 && sim.d > rng + 30 && sim.d < rng + 420 && f.lock <= t && f.cc.duro <= t) {
          sumUsar(sim, f, "Flash", t); p.flashes++; sim.d = Math.max(100, sim.d - 400); ev(p, "usa Destello para rematar", "flash");
        }
        o = {};
        mv = accion(sim, f, e, t, dt, o);
      } else if (p.modo === "trade") {
        f.hechOk = false;
        o = { huir: false, lanzar: (k) => k !== "R" && f.h[k] && (f.h[k].usar || "inicio") !== "ejecutar" };
        mv = accion(sim, f, e, t, dt, o);
        if (o.lanzo) p.lanzos++;
        if (o.ataco) p.aas++;
      } else if (p.modo === "huida") {
        f.hechOk = false; f.huye = true;
        const fl = (f.sum.Flash || 0);
        o = { huir: false };
        mv = accion(sim, f, e, t, dt, o);
        if ((f.sum.Flash || 0) !== fl) { p.flashes++; ev(p, "usa Destello para huir", "flash"); }
        mv = mv && mv < 0 ? null : mv;
      } else {
        // farm o retirada: solo acoso con básicos y pokes de largo alcance
        f.hechOk = false;
        const rng = alcance(f, t), kiter = rng >= alcance(e, t) + 50;
        const acoso = p.modo === "farm" && E.acoso && kiter && sim.d <= rng + 120 && f.atkT <= 0;
        o = { huir: false, objetos: false, lanzar: (k) => p.modo === "farm" && E.poke && pokeable(f, e, k, t),
          atacar: (p.modo === "farm" && E.acoso && kiter) || (p.modo === "retirada" && kiter), acercar: acoso };
        mv = accion(sim, f, e, t, dt, o);
        if (!acoso && !(o.lanzo || o.ataco)) mv = null;
        if (o.lanzo) ev(p, "pokea con " + o.lanzo, "poke");
      }
      sincronizar(p, d0);
      if (typeof mv === "number" && mv !== 0) p.x += dir(p) * mv;
      else if (mv === null || (mv === 0 && !(o && (o.lanzo || o.ataco)) && p.modo !== "allin" && p.modo !== "trade")) {
        if (p.modo === "farm") moverA(p, sitio(p, t), t);
        else if (p.modo === "retirada" || p.modo === "huida") moverA(p, torreX(p) - dir(p) * 200, t);
      }
    }
    function torres(t) {
      for (const p of J) { // la torre del rival de p dispara a p
        const q = rivalDe(p), f = p.f;
        if (p.ausente || f.muerto) continue;
        if (Math.abs(p.x - torreX(q)) > CFGL.torre) { p.torreN = 0; continue; }
        const agresor = p.modo === "allin" || p.modo === "trade" || t - (f.cont.ultGolpeT || -9) < 2 || Math.abs(sim.w - torreX(q)) > CFGL.torre + 300;
        if (!agresor || t - p.torreT < 1) continue;
        p.torreN = t - p.torreT < 1.6 ? p.torreN + 1 : 0; p.torreT = t;
        const v = (150 + 120 * t / dur) * (1 + 0.4 * Math.min(4, p.torreN)) * 100 / (100 + armadura(f, t));
        f.hp -= v; f.cont.ultDanoT = t;
        if (sim.log) sim.log.push([+t.toFixed(2), "torre", "torre:", "f", Math.round(v), Math.round(Math.max(0, f.hp)), q.k]);
        comprobarMuerte(sim, f);
      }
    }
    function subditos(p, t) {
      const f = p.f;
      if (p.ausente || f.muerto) return;
      if (t - (f.cont.ultGolpeT || -9) < dt + 1e-6 && dir(p) * (p.x - sim.w) > 0 && !rivalDe(p).ausente) p.aggro = t + 2;
      if (p.aggro > t) { f.hp -= (25 + 35 * t / dur) * dt * 100 / (100 + armadura(f, t)); f.cont.ultDanoT = t; comprobarMuerte(sim, f); }
    }
    function economia(p, t) {
      const f = p.f;
      p.oro += CFGL.oroPasivo * dt; p.oroTot += CFGL.oroPasivo * dt;
      if (p.ausente || f.muerto) return;
      const q = rivalDe(p), cerca = Math.abs(p.x - sim.w);
      if (cerca < CFGL.cercaXp) p.xp += CFGL.xpSeg * dt;
      if ((p.modo === "farm" || p.modo === "trade") && cerca < CFGL.cercaOro) {
        const bajoTorre = Math.abs(sim.w - torreX(p)) < CFGL.torre + 300;
        const g = CFGL.oroSeg * p.E.farm * (bajoTorre ? 0.85 : 1) * dt;
        p.oro += g; p.oroTot += g; p.cs += g / 21;
        if (Math.abs(sim.w - torreX(q)) < CFGL.torre + 300) { p.oro += CFGL.placa * dt; p.oroTot += CFGL.placa * dt; }
      }
    }
    function empuje(p) { return !p.ausente && !p.f.muerto && (p.modo === "farm" || p.modo === "trade") ? (p.E.empuje || 1) * (p.f.st.melee ? 1 : 1.1) : 0; }
    function subirNivel(p, t) {
      const f = p.f;
      if (p.ausente || f.muerto || p.nivel >= 15 || p.xp < CFGL.xp[p.nivel]) return;
      if (f.mega || f.pend.length || p.modo === "allin" || p.modo === "trade" || t - (f.cont.ultDanoT || -9) < 2 || t - (f.cont.ultGolpeT || -9) < 2) return;
      while (p.nivel < 15 && p.xp >= CFGL.xp[p.nivel]) p.nivel++;
      renovar(p, false);
      ev(p, "sube a nivel " + p.nivel, "nivel");
    }
    const foto = () => {
      const t = sim.t, fr = { t: +t.toFixed(2), w: Math.round(sim.w) };
      for (const p of J) {
        const f = p.f, k = p.k, s = {};
        for (const h of f.ru.h) s[h] = Math.max(0, Math.round((f.sum[h] || 0) - t));
        Object.assign(fr, { ["x" + k]: Math.round(p.x), ["hp" + k]: Math.max(0, Math.round(f.hp)), ["m" + k]: Math.round(f.maxHp), ["md" + k]: p.modo,
          ["cd" + k]: { Q: f.cds.Q, W: f.cds.W, E: f.cds.E, R: f.cds.R }, ["s" + k]: s, ["nv" + k]: p.nivel, ["oro" + k]: Math.round(p.oroTot),
          ["kill" + k]: p.kills, ["aus" + k]: !!p.ausente, ["mega" + k]: !!f.mega, ["cc" + k]: f.cc.duro > t, ["rabia" + k]: f.h.esp === "gnar" ? Math.round(f.cont.rabia || 0) : null,
          ["cs" + k]: Math.round(p.cs), ["r" + k]: f.st.rango + buffSum(f, t, "rangoExtra") });
      }
      frames.push(fr);
    };

    sim.evento = (f, txt, tipo) => ev(f === A.f ? A : B, txt, tipo);
    renovar(A, true); renovar(B, true); objInicio(A.f);
    A.x = sitio(A, 0); B.x = sitio(B, 0);
    let paso = 0;
    if (frames) foto();
    while (sim.t < dur) {
      sim.t += dt; paso++;
      const t = sim.t;
      for (const p of J) if (p.ausente && t >= p.ausente) volver(p);
      const ambos = !A.ausente && !B.ausente;
      for (const p of J) p.f.t = t;
      sim.d = ambos ? Math.max(100, B.x - A.x) : 9999;
      for (const p of J) {
        if (p.ausente) continue;
        const d0 = sim.d;
        tickPasivo(sim, p.f, t, dt);
        if (ambos) sincronizar(p, d0); else sim.movQuien = null;
      }
      if (ambos) sim.d = Math.max(100, B.x - A.x);
      for (const p of J) if (!p.ausente && p.f.muerto) muerte(p);
      if (paso % cDec === 0) { if (ambos) pronosticar(); for (const p of J) decidir(p, t); }
      const orden = paso % 2 ? [A, B] : [B, A];
      for (const p of orden) {
        if (!A.ausente && !B.ausente) sim.d = Math.max(100, B.x - A.x);
        actuar(p, t);
      }
      if (!A.ausente && !B.ausente && B.x - A.x < 100) { const m = (A.x + B.x) / 2; A.x = m - 50; B.x = m + 50; }
      for (const p of J) { p.x = Math.max(-300, Math.min(L + 300, p.ausente ? fuente(p) : p.x)); }
      torres(t);
      for (const p of J) subditos(p, t);
      for (const p of J) if (!p.ausente && p.f.muerto) muerte(p);
      for (const p of J) economia(p, t);
      sim.w = Math.max(1000, Math.min(L - 1000, sim.w + CFGL.empuje * (empuje(A) - empuje(B)) * dt));
      if (paso % cDec === cDec >> 1) for (const p of J) subirNivel(p, t);
      if (frames && paso % cFoto === 0) foto();
    }
    if (frames) foto();
    const adv = (A.oroTot - B.oroTot) + 0.6 * (A.xp - B.xp);
    const res = (p) => ({ id: p.id, estilo: p.estilo, oro: Math.round(p.oroTot), xp: Math.round(p.xp), nivel: p.nivel, kills: p.kills, muertes: p.muertes,
      cs: Math.round(p.cs), flashes: p.flashes, objetos: p.comprados.slice(), parcial: parcial(p) ? { n: parcial(p).n, pct: Math.round(100 * p.pagado / costeDe(parcial(p).n)) } : null });
    return { A: res(A), B: res(B), ventaja: Math.round(adv), nota: Math.round(50 + 50 * Math.tanh(adv / 1200)), eventos, dur };
  }

  // Puntuación de una simulación desde el punto de vista de A en [-1, 1]
  function puntuar(r, modo) {
    if (modo === "trade") {
      const perdA = 1 - r.hpA, perdB = 1 - r.hpB;
      if (r.bMuere && !r.aMuere) return 1;
      if (r.aMuere && !r.bMuere) return -1;
      return Math.max(-1, Math.min(1, (perdB - perdA) * 2));
    }
    if (r.bMuere && r.aMuere) return r.tB < r.tA ? 0.1 : -0.1;
    if (r.bMuere) return 0.4 + 0.6 * r.hpA;
    if (r.aMuere) return -(0.4 + 0.6 * r.hpB);
    const base = Math.max(-0.6, Math.min(0.6, ((1 - r.hpB) - (1 - r.hpA)) * 1.2));
    // quien huye con poca vida sobrevive, pero pierde la línea (tiene que volver a base)
    if (r.escapa === "B") return Math.max(0.3, base);
    if (r.escapa === "A") return Math.min(-0.3, base);
    return base;
  }

  window.MOTOR = { misBuilds: (window.MODS && window.MODS.datos().builds) || {}, CFG, CFGL, BOTAS, SUMCD, ESTILOS, simular, simularLinea, estiloDefecto, puntuar, stats, rangos, crear };
})();
