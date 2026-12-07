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
  const CFG = { ver: 7, dt: 0.05, tAllIn: 10, tTrade: 3.5, acierto: 0.7, kite: 0.55, critDmg: 1.75 };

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
    for (const o of objs) {
      const it = window.ESTADISTICAS.objetos[o] || {};
      hpItems += it.hp || 0; st.adB += it.ad || 0; apItems += it.ap || 0;
      st.armB += it.armor || 0; st.mrB += it.mr || 0; st.asBonus += (it.as || 0) / 100; st.ah += it.ah || 0;
      st.leth += it.armpenflat || 0; st.mpenFlat += it.mpenflat || 0; st.crit += (it.crit || 0) / 100;
      st.ls += (it.lifesteal || 0) / 100; st.tenac += (it.tenacity || 0) / 100; st.msFlat += it.msflat || 0;
      st.msPct += (it.ms || 0) / 100; st.mpenPct += (it.mpen || 0) / 100; st.arpenObj = Math.max(st.arpenObj || 0, (it.armpen || 0) / 100);
    }
    st.objs = new Set(objs);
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
    if (P.escudoInicio) f.escudos.push({ v: val(f, null, P.escudoInicio, 1), hasta: 99 });
    f.adapt = window.ESTADISTICAS.campeones[id].adapt === "m" ? "m" : "f";
    f.ru = runasDe(id);
    runasStats(f, nObjs);
    f.apBase = f.st.ap; f.runaAD = 0;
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
    if (sim.modo === "allin" && !f.zombi) hechizos(sim, f, e, t);
  }
  function hechizos(sim, f, e, t) {
    const h = f.ru.h, n = f.nivel, c = f.cont;
    if (h.has("Ignite") && !c.ign && sim.d <= 600 && (e.hp / e.maxHp < 0.6 || t >= 2)) {
      c.ign = true; e.cont.gwHasta = t + 5;
      const tot = lerpN(72, 380, n);
      for (let i = 0; i < 5; i++) f.pend.push({ t: t + 0.1 + i * 1.056, fn: () => danar(sim, f, e, "v", tot / 5, "hech") });
    }
    if (h.has("Exhaust") && !c.exh && sim.d <= 600 && e.dmgHecho > 0) {
      c.exh = true; e.debuffs.push({ hasta: t + 2.5, danoRed: 0.4 });
      aplicarCC(sim, f, e, { t: "slow", v: 0.35, dur: 2.5 }, 1);
    }
    if (h.has("Barrier") && !c.bar && f.hp / f.maxHp < 0.3) { c.bar = true; f.escudos.push({ v: lerpN(120, 560, n), hasta: t + 2.5 }); }
    if (h.has("Ghost") && !c.gho && sim.d > alcance(f, t) + 50) {
      c.gho = true; f.buffs.push({ hasta: t + 2, ms: 0.45, rank: 1 }, { hasta: t + 8, ms: 0.25, rank: 1 });
    }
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
    if (tiene(f, "Frozen Heart")) f.e.debuffs.push({ hasta: 99, asRed: 0.15 });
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
    tgt.cont.ultDanoT = t;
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
      if (cc.t === "pull") { sim.d = Math.min(sim.d, 175); dur = Math.max(dur, 0.3); }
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
    if (fallo) return;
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
    return Math.max(0.3, Math.min(1, p));
  }
  // huida: con poca vida y en clara desventaja, el campeón usa Destello, desplazamientos y
  // velocidad para escapar; si se aleja más de 1000 unidades el all-in termina sin muerte
  function decideHuir(sim, f, e, t) {
    if (sim.modo !== "allin" || f.zombi || f.huye) return;
    const pf = f.hp / f.maxHp, pe = e.hp / e.maxHp;
    if (pf < 0.3 && pe - pf > 0.3) f.huye = true;
  }
  function accionHuida(sim, f, e, t) {
    const anota = (txt) => { if (sim.log) sim.log.push([+t.toFixed(2), f.id, txt, "", 0, Math.round(sim.d), f === sim.A ? "A" : "B"]); };
    if (f.ru && f.ru.h.has("Flash") && !f.cont.fla) { f.cont.fla = true; sim.d += 400; anota("HUYE Destello"); return true; }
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
      if (f.cont[kk] < 1) return;
      f.cont[kk] -= 1;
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

  // ---------- simulación ----------
  // opc (opcional, simulador): { A: { nivel, objs }, B: { nivel, objs }, frames: [] }
  //   objs = lista de objetos elegida a mano; frames recibe una foto cada 0.1 s para la repetición visual.
  function simular(idA, idB, nivel, nObjs, modo, log, opc) {
    opc = opc || {};
    const cfg = (o) => { if (!o) return [nivel, nObjs, null]; const l = o.objs ? o.objs.filter(Boolean) : null; return [o.nivel || nivel, l ? l.filter((x) => !BOTAS.has(x)).length : nObjs, l]; };
    const [nA, oA, lA] = cfg(opc.A), [nB, oB, lB] = cfg(opc.B);
    const A = crear(idA, nA, oA, lA), B = crear(idB, nB, oB, lB);
    const sim = { t: 0, d: Math.max(A.st.rango, B.st.rango) + 75, dmgFuera: 0, registrarFuera: null, log: log || null, modo };
    const frames = opc.frames || null;
    const foto = () => frames.push({ t: +sim.t.toFixed(2), d: Math.round(sim.d), hpA: Math.max(0, A.hp), hpB: Math.max(0, B.hp), mA: A.maxHp, mB: B.maxHp,
      cdA: Object.assign({}, A.cds), cdB: Object.assign({}, B.cds), huyeA: !!A.huye, huyeB: !!B.huye, ccA: A.cc.duro > sim.t, ccB: B.cc.duro > sim.t,
      fA: !!A.cont.fla, fB: !!B.cont.fla });
    if (frames) foto();
    sim.rival = (f) => (f === A ? B : A);
    sim.A = A;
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
      for (const f of [A, B]) {
        for (const k of ["Q", "W", "E", "R"]) f.cds[k] = Math.max(0, f.cds[k] - dt);
        f.atkT -= dt;
        // eventos pendientes
        if (f.pend.length) { const ahora = f.pend.filter((p) => p.t <= t); f.pend = f.pend.filter((p) => p.t > t); for (const p of ahora) p.fn(); }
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
      if (A.muerto || B.muerto) break;
      const orden = paso % 2 ? [A, B] : [B, A];
      const mov = { A: 0, B: 0 };
      for (const f of orden) {
        const e = sim.rival(f);
        if (f.muerto || e.muerto) continue;
        if (f.lock > t || f.cc.duro > t) continue;
        const rng = alcance(f, t);
        decideHuir(sim, f, e, t);
        if (f.huye) {
          if (accionHuida(sim, f, e, t)) continue;
          if (!(f.cc.raiz > t)) mov[f === A ? "A" : "B"] = -velMov(f, t) * CFG.dt;
          continue;
        }
        if (objActivo(sim, f, e, t)) continue;
        // habilidades
        let lanzo = false;
        if (!(f.cc.silencio > t) && !(e.cc.aire > t && false)) {
          for (const k of f.h.combo || ["Q", "W", "E", "R"]) {
            if (puedeLanzar(sim, f, e, k)) { lanzar(sim, f, e, k); lanzo = true; break; }
          }
        }
        if (lanzo) continue;
        // básico
        const rAA = rng + (f.aaNext ? 50 : 0);
        if (sim.d <= rAA + 5 && f.atkT <= 0 && f.noAA <= t) { basico(sim, f, e); continue; }
        // movimiento
        if (f.cc.raiz > t) continue;
        const ms = velMov(f, t);
        if (sim.d > rng) mov[f === A ? "A" : "B"] = ms * CFG.dt;
        else {
          const kiter = rng > alcance(e, t) + 50;
          const libre = t - f.ultimoAtq > 0.3 / velAtaque(f, e, t);
          if (kiter && libre && sim.d < rng - 10) mov[f === A ? "A" : "B"] = -ms * CFG.dt * CFG.kite;
        }
      }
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

  window.MOTOR = { CFG, BOTAS, simular, puntuar, stats, rangos, crear };
})();
