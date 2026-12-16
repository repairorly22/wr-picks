// Autollenar desde una captura del draft que TÚ tomas (la app nunca toca el juego).
// Reconoce los bans y retratos comparándolos con los íconos de la app, y usa el texto
// leído por Android (nombres y líneas sobre cada retrato) cuando está disponible.
// Posiciones medidas en la pantalla de selección de Wild Rift (proporción del ancho y alto de la captura).
(function () {
  "use strict";
  const N = 20; // tamaño de la huella de cada imagen (20×20, solo el círculo central)
  const ZOOMS = [1, 0.86, 0.74, 0.64];
  const L = {
    banA: [0.065, 0.1007, 0.1373, 0.173, 0.2088].map((x) => [x, 0.044, 0.0135]),
    banR: [0.791, 0.827, 0.8636, 0.8993, 0.936].map((x) => [x, 0.044, 0.0135]),
    ali: [0, 1, 2, 3, 4].map((k) => [0.108, 0.193 + 0.1333 * k, 0.024]),
    riv: [0, 1, 2, 3, 4].map((k) => [0.922, 0.187 + 0.1333 * k, 0.0235]),
    filaAli: [0, 1, 2, 3, 4].map((k) => 0.167 + 0.1333 * k), // altura del texto (línea o nombre) de cada aliado
    filaRiv: [0, 1, 2, 3, 4].map((k) => 0.165 + 0.1333 * k),
  };
  const lienzo = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const chico = lienzo(N, N), cx2 = chico.getContext("2d", { willReadFrequently: true });
  const centro = (N - 1) / 2, MASK = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((x - centro) ** 2 + (y - centro) ** 2 <= (centro * 0.92) ** 2) MASK.push(y * N + x);

  function huella(src, sx, sy, sw, sh) {
    cx2.clearRect(0, 0, N, N);
    cx2.drawImage(src, sx, sy, sw, sh, 0, 0, N, N);
    const d = cx2.getImageData(0, 0, N, N).data, v = new Float32Array(MASK.length * 3);
    let m = 0;
    MASK.forEach((p, i) => { v[i * 3] = d[p * 4]; v[i * 3 + 1] = d[p * 4 + 1]; v[i * 3 + 2] = d[p * 4 + 2]; });
    for (let i = 0; i < v.length; i++) m += v[i];
    m /= v.length; let n = 0;
    for (let i = 0; i < v.length; i++) { v[i] -= m; n += v[i] * v[i]; }
    n = Math.sqrt(n) || 1;
    for (let i = 0; i < v.length; i++) v[i] /= n;
    return v;
  }
  const parecido = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  // huellas de los 144 íconos (se calculan una vez)
  let ICON = null;
  function cargarIconos(ids, url) {
    if (ICON) return Promise.resolve(ICON);
    return Promise.all(ids.map((id) => new Promise((ok) => {
      const im = new Image();
      im.onload = () => {
        const W = im.naturalWidth, out = ZOOMS.map((z) => { const s = W * z, o = (W - s) / 2; return huella(im, o, o, s, s); });
        ok([id, out]);
      };
      im.onerror = () => ok([id, null]);
      im.src = url(id);
    }))).then((l) => (ICON = l.filter((x) => x[1])));
  }

  // compara un círculo de la captura con todos los íconos (prueba pequeños corrimientos y tamaños)
  function reconocer(img, fx, fy, fr) {
    const W = img.width, H = img.height, r0 = fr * W, cx = fx * W, cy = fy * H, cand = [];
    for (const dz of [1, 0.9, 1.1]) for (const dx of [0, -0.15, 0.15]) for (const dy of [0, -0.15, 0.15]) {
      const r = r0 * dz, x = cx + dx * r0, y = cy + dy * r0;
      cand.push(huella(img, x - r, y - r, 2 * r, 2 * r));
    }
    const mejorCon = (lista, cs) => lista.map(([id, hs]) => {
      let b = -1;
      for (const h of hs) for (const c of cs) { const s = parecido(h, c); if (s > b) b = s; }
      return [b, id, hs];
    }).sort((a, b) => b[0] - a[0]);
    // primero una pasada rápida (pocas posiciones) y luego todas las posiciones solo con los 30 más parecidos
    const rapida = mejorCon(ICON, [cand[0], cand[1], cand[2], cand[3], cand[6], cand[9], cand[18]]).slice(0, 30).map((x) => [x[1], x[2]]);
    const mejor = mejorCon(rapida, cand);
    return { id: mejor[0][1], s: +mejor[0][0].toFixed(3), margen: +(mejor[0][0] - mejor[1][0]).toFixed(3), otros: mejor.slice(1, 3).map((x) => x[1] + ":" + x[0].toFixed(2)) };
  }

  // ¿cuál fila de tu equipo es la tuya? la que tiene el texto en dorado
  function filaDorada(img, tapadas) {
    const c = lienzo(img.width, img.height), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    // tono del texto claro de cada fila (nombre o línea y "Jugador en…"): el tuyo es cálido (más rojo que azul), el resto azulado
    const W = img.width, H = img.height, res = L.filaAli.map((fy) => {
      const d = x.getImageData(Math.round(0.15 * W), Math.round((fy + 0.025) * H), Math.round(0.1 * W), Math.round(0.045 * H)).data;
      let s = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (r + g + b > 360) { s += r - b; n++; } }
      return n >= 5 ? s / n : -99;
    });
    (tapadas || []).forEach((k) => { res[k] = -99; });
    const max = Math.max(...res), i = res.indexOf(max), seg = res.slice().sort((a, b) => b - a)[1];
    return max > 20 && max - seg > 20 ? i : -1;
  }

  const ROLES = [[/JUNGL/, "j"], [/SOPORT/, "s"], [/CENTRAL|MEDI|MID/, "m"], [/BAR[OÓ]N|SUPERIOR|TOP/, "b"], [/DRAG[OÓ]N|INFERIOR|ADC|BOT/, "a"]];
  const rolDe = (t) => { t = String(t || "").toUpperCase(); for (const [re, l] of ROLES) if (re.test(t)) return l; return null; };
  const ruido = (t) => /JUGADOR|CLASIFIC|LEGENDARI|BETA|SELECCIONAND|BLOQUEO|OPONENTES|EQUIPO|PRIMERA/i.test(t) || t.replace(/[^A-Za-zÁÉÍÓÚÑ]/g, "").length < 2;

  // textos leídos por Android: [{t, x, y, w, h}] en proporción (0..1) de la captura
  function textosPorFila(lineas) {
    const ali = [[], [], [], [], []], riv = [[], [], [], [], []];
    for (const ln of lineas || []) {
      const t = String(ln.t || "").trim(), cx = ln.x + ln.w / 2, cy = ln.y + ln.h / 2;
      if (!t || ruido(t)) continue;
      const lado = cx < 0.3 ? "a" : cx > 0.7 ? "r" : null;
      if (!lado || cy < 0.09) continue;
      const filas = lado === "a" ? L.filaAli : L.filaRiv;
      let k = 0, dmin = 9;
      filas.forEach((fy, i) => { const dd = Math.abs(fy - cy); if (dd < dmin) { dmin = dd; k = i; } });
      if (dmin > 0.05) continue;
      (lado === "a" ? ali : riv)[k].push(t.replace(/^[^A-Za-zÁÉÍÓÚÑ]+/, ""));
    }
    return { ali, riv };
  }

  const UMBRAL = 0.65; // parecido mínimo para aceptar un campeón por la imagen
  async function analizar(img, opc) {
    await cargarIconos(opc.ids, opc.url);
    const W = img.width, H = img.height, M = 0.012;
    // casillas que tapaba la burbuja (o el panel): no se leen y se conserva lo que ya había
    const tapado = (fx, fy, fr) => (opc.tapa || []).some(([x, y, w, h]) =>
      fx + fr > x - M && fx - fr < x + w + M && fy + fr * W / H > y - M && fy - fr * W / H < y + h + M);
    const lineas = (opc.lineas || []).filter((ln) => !tapado(ln.x + ln.w / 2, ln.y + ln.h / 2, 0));
    const t = textosPorFila(lineas);
    // se acepta solo si se parece bastante y le saca ventaja clara al segundo (las casillas vacías no se confunden)
    const ok = (r) => (r.s >= UMBRAL && r.margen >= 0.1) || (r.s >= 0.85 && r.margen >= 0.05);
    const nada = { id: null, s: 0, margen: 0, otros: [], tapado: true };
    const leer = (p) => { if (tapado(p[0], p[1], p[2])) return Object.assign({}, nada); const r = reconocer(img, p[0], p[1], p[2]); return ok(r) ? r : Object.assign(r, { id: null }); };
    // el retrato de tu equipo se corre a la derecha cuando ya eligió (aparecen sus hechizos): se prueban las dos posiciones
    const leerAli = (p) => { if (tapado(p[0], p[1], p[2]) || tapado(0.2, L.filaAli[L.ali.indexOf(p)] + 0.03, 0.05)) return Object.assign({}, nada); const a = reconocer(img, p[0], p[1], p[2]), b = reconocer(img, 0.079, p[1], p[2]); const r = ok(a) || (!ok(b) && a.s >= b.s) ? a : b; return ok(r) ? r : Object.assign(r, { id: null }); };
    const res = {
      bansA: L.banA.map(leer), bansR: L.banR.map(leer),
      ali: L.ali.map((p, k) => { const r = leerAli(p); r.textos = t.ali[k]; r.rol = t.ali[k].map(rolDe).find(Boolean) || null; return r; }),
      riv: L.riv.map((p, k) => { const r = leer(p); r.textos = t.riv[k]; return r; }),
      yo: -1, conTexto: !!(opc.lineas && opc.lineas.length),
    };
    res.yo = filaDorada(img, res.ali.map((x, k) => (x.tapado ? k : -1)).filter((k) => k >= 0));
    return res;
  }

  window.WR_CAPTURA = { analizar, rolDe, L };
})();
