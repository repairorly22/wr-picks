// Habilidades: campeones añadidos el 2026-12-05 (Aurelion Sol, Hwei, Yunara, Sylas, Rek'Sai).
// Aurelion Sol: valores de Wild Rift (wiki WR:Aurelion_Sol).
// Hwei, Yunara, Sylas y Rek'Sai: la wiki de Wild Rift aún no tiene sus habilidades; se usan las de LoL de PC
// (5 rangos reducidos a 4: rango 1, medias de 2-3 y 3-4, rango 5) => aproximados ("bajo").
window.HAB = Object.assign(window.HAB || {}, {
  aurelionsol: {
    inicio: "QEW", max: "QEW", combo: ["E", "R", "Q", "W"], conf: "medio",
    notas: "Polvo estelar ignorado (crece en partidas largas). Aliento de luz canalizado ~3 s (enfriamiento de 3 s al terminar); Singularidad: el rival sale tras ~2.5 s.",
    Q: { cd: 6.25, rango: 750, canal: true, ticks: { n: 3, cada: 1 },
         d: [{ t: "m", lv: [2.5, 37.5], b: [55, 70, 85, 100], ap: 0.6 }, { t: "m", lv: [15, 30], b: [55, 65, 75, 85], ap: 0.35 }] },
    W: { cd: [18, 17, 16, 15], usar: "gap", dash: 600 },
    E: { cd: 12, rango: 750, lanz: 0.2, retardo: 0.5, ss: true, ticks: { n: 10, cada: 0.25 },
         d: [{ t: "m", b: [5, 6.875, 8.75, 10.625], ap: 0.0375 }], cc: { t: "slow", v: 0.3, dur: 2.5 } },
    R: { cd: [85, 80, 75], rango: 1250, retardo: 1.25, ss: true, d: [{ t: "m", b: [150, 250, 350], ap: 0.65 }], cc: { t: "stun", dur: 1 } },
  },
  hwei: {
    inicio: "QEW", max: "QEW", combo: ["E", "Q", "R", "W"], conf: "bajo",
    notas: "Datos de PC. Se simula un hechizo por tema: QQ (bola de fuego), WW (escudo) y EQ (miedo); su firma explota al encadenar habilidades.",
    P: { golpes3: { n: 2, cd: 2, d: [{ t: "m", lv: [40, 285], ap: 0.35 }] } },
    Q: { cd: [10, 9, 7.5, 6], rango: 800, lanz: 0.25, ss: true, d: [{ t: "m", b: [50, 95, 125, 170], ap: 0.8, thp: [0.03, 0.045, 0.055, 0.07] }] },
    W: { cd: [18, 17.25, 16.75, 16], usar: "defensa", escudo: { b: [100, 160, 200, 260], ap: 0.6, dur: 3 } },
    E: { cd: [12, 11.25, 10.75, 10], rango: 1100, lanz: 0.25, ss: true, d: [{ t: "m", b: [70, 130, 170, 230], ap: 0.65 }], cc: { t: "fear", dur: [1, 1.19, 1.31, 1.5] } },
    R: { cd: [120, 100, 80], rango: 1340, lanz: 0.25, ss: true, retardo: 3, d: [{ t: "m", b: [230, 385, 540], ap: 0.95 }], cc: { t: "slow", v: 0.5, dur: 1 } },
  },
  yunara: {
    inicio: "QWE", max: "QWE", combo: ["Q", "W", "R", "E"], conf: "bajo",
    notas: "Datos de PC. Q activa cuando acumula cargas (~cada 8 s). R: estado trascendente (velocidad de ataque) + rayo de ruina.",
    Q: { cd: 8, reset: true, pasiva: { onhit: [{ t: "m", b: [3, 10.5, 15.5, 23], ap: 0.2 }] },
         buff: { dur: 5, as: [0.2, 0.35, 0.45, 0.6], onhit: [{ t: "m", b: [3, 10.5, 15.5, 23], ap: 0.2 }] } },
    W: { cd: 10, rango: 1150, lanz: 0.45, ss: true, d: [{ t: "m", b: [55, 115, 155, 215], bad: 0.85, ap: 0.5 }], cc: { t: "slow", v: 0.5, dur: 1.5 } },
    E: { cd: 9, usar: "kite", buff: { dur: 1.5, ms: [0.45, 0.56, 0.64, 0.75] } },
    R: { cd: [100, 90, 80], rango: 1150, lanz: 0.45, ss: true, d: [{ t: "m", b: [160, 320, 480], bad: 1.2, ap: 0.75 }], cc: { t: "slow", v: 0.5, dur: 1 },
         buff: { dur: 15, as: 0.5, onhit: [{ t: "m", b: [20, 30, 40], ap: 0.2 }] } },
  },
  sylas: {
    inicio: "QEW", max: "QWE", combo: ["E", "Q", "W"], conf: "bajo",
    notas: "Datos de PC. Su R (robar la definitiva rival) no se simula. Pasiva: básico potenciado tras cada habilidad.",
    P: { trasHabAA: { cd: 0, d: [{ t: "m", ad: 1.3, ap: 0.3 }] } },
    Q: { cd: [10, 8.5, 7.5, 6], rango: 775, lanz: 0.4, ss: true, d: [{ t: "m", b: [40, 70, 90, 120], ap: 0.4 }], cc: { t: "slow", v: [0.15, 0.225, 0.275, 0.35], dur: 1.5 },
         segundo: { retardo: 0.6, rango: 775, ss: true, d: [{ t: "m", b: [60, 142.5, 197.5, 280], ap: 0.8 }] } },
    W: { cd: [12, 9.75, 8.25, 6], rango: 400, dash: 400, d: [{ t: "m", b: [75, 127.5, 162.5, 215], ap: 0.6 }], cura: { b: [30, 75, 105, 150], ap: 0.45 } },
    E: { cd: [13, 11.5, 10.5, 9], rango: 790, lanz: 0.25, ss: true, dash: 790, d: [{ t: "m", b: [80, 155, 205, 280], ap: 0.8 }], cc: { t: "stun", dur: 0.5 }, cc2: { t: "knock", dur: 0.5 } },
  },
  reksai: {
    inicio: "QEW", max: "QEW", combo: ["W", "Q", "E", "R"], conf: "bajo",
    notas: "Datos de PC. Entra desenterrándose (derribo); Q: 3 básicos potenciados; R ejecuta por vida perdida. Túneles y curación de furia omitidos.",
    Q: { cd: [4, 3.25, 2.75, 2], reset: true, buff: { dur: 3, as: 0.35, autos: 3, onhit: [{ t: "f", ad: [0.3, 0.375, 0.425, 0.5] }] } },
    W: { cd: [10, 8.5, 7.5, 6], rango: 400, dash: 250, d: [{ t: "m", b: [30, 67.5, 92.5, 130], ap: 0.8 }], cc: { t: "knock", dur: 1 } },
    E: { cd: 6, rango: 225, lanz: 0.25, d: [{ t: "f", b: [70, 107.5, 132.5, 170], bad: 0.6 }] },
    R: { cd: [120, 100, 80], rango: 1500, dash: 1500, lanz: 0.25, retardo: 0.9, usar: "ejecutar", buff: { dur: 0.9, inmune: true },
         d: [{ t: "f", b: [150, 250, 350], bad: 1, tmiss: [0.15, 0.2, 0.25] }] },
  },
});
