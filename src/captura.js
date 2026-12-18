// Autollenar desde una captura del draft que TÚ tomas (la app nunca toca el juego).
// Reconoce los bans y retratos comparándolos con los íconos de la app, y usa el texto
// leído por Android (nombres y líneas sobre cada retrato) cuando está disponible.
// Posiciones medidas en la pantalla de selección de Wild Rift (proporción del ancho y alto de la captura).
(function () {
  "use strict";
  const N = 20; // tamaño de la huella de cada imagen (20×20, solo el círculo central)
  // el ícono también se prueba un poco "alejado" (1.15): en el juego el retrato del ban se ve con un borde oscuro alrededor
const ZOOMS = [1.15, 1, 0.9, 0.8, 0.7];
  // medidas tomadas de capturas reales de un teléfono 20:9 (2576×1185)
  const FILA = (k) => 0.187 + 0.1339 * k; // centro del retrato de cada fila
  const L = {
    banA: [0.0835, 0.12, 0.157, 0.194, 0.2305].map((x) => [x, 0.051, 0.0135]),
    banR: [0.769, 0.8055, 0.8425, 0.8795, 0.916].map((x) => [x, 0.051, 0.0135]),
    ali: [0, 1, 2, 3, 4].map((k) => [0.1285, FILA(k), 0.023]),
    aliSin: 0.098, // tu retrato antes de elegir (sin hechizos) está más a la izquierda
    riv: [0, 1, 2, 3, 4].map((k) => [0.9025, FILA(k), 0.023]),
    insignia: [0.0435, 0.0075], // ícono de la línea bajo el retrato de cada aliado: bajada y radio
    filtro: [0.4295, 0.4795, 0.5295, 0.5795, 0.6295].map((x) => [x, 0.1446, 0.0095]), // barra de filtros: Barón, Jungla, Central, Dragón, Soporte
    filaAli: [0, 1, 2, 3, 4].map((k) => 0.1707 + 0.1339 * k), // altura del texto (nombre o línea) de cada aliado
    filaRiv: [0, 1, 2, 3, 4].map((k) => 0.1685 + 0.1339 * k),
  };
  const LINEAS = ["b", "j", "m", "a", "s"];
  const lienzo = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const chico = lienzo(N, N), cx2 = chico.getContext("2d", { willReadFrequently: true });
  const centro = (N - 1) / 2, MASK = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((x - centro) ** 2 + (y - centro) ** 2 <= (centro * 0.75) ** 2) MASK.push(y * N + x); // solo el centro: el borde del círculo engaña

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
  // huella en grises (para los íconos de línea, que son blancos sobre fondo oscuro)
  const NG = 16, chG = lienzo(NG, NG), cxG = chG.getContext("2d", { willReadFrequently: true }), MG = [];
  for (let y = 0; y < NG; y++) for (let x = 0; x < NG; x++) if ((x - 7.5) ** 2 + (y - 7.5) ** 2 <= 7.5 ** 2 * 0.8) MG.push(y * NG + x);
  function huellaG(src, cx, cy, r) {
    cxG.clearRect(0, 0, NG, NG);
    cxG.drawImage(src, cx - r, cy - r, 2 * r, 2 * r, 0, 0, NG, NG);
    const d = cxG.getImageData(0, 0, NG, NG).data, v = new Float32Array(MG.length);
    let m = 0, n = 0;
    MG.forEach((p, i) => { v[i] = d[p * 4] * 0.3 + d[p * 4 + 1] * 0.59 + d[p * 4 + 2] * 0.11; m += v[i]; });
    m /= v.length;
    for (let i = 0; i < v.length; i++) { v[i] -= m; n += v[i] * v[i]; }
    n = Math.sqrt(n) || 1;
    for (let i = 0; i < v.length; i++) v[i] /= n;
    return v;
  }
  const parecido = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  // huellas de los íconos (se calculan una vez): los de la app, los del juego y los que se aprenden de tus capturas
  let ICON = null; // [[id, [huellas…]], …]
  const APR = "wr2-iconos-juego";
  const aprendidos = () => { try { return JSON.parse(localStorage.getItem(APR) || "{}"); } catch (e) { return {}; } };
  const huellasDe = (im) => { const W = im.naturalWidth || im.width; return ZOOMS.map((z) => { const s = W * z, o = (W - s) / 2; return huella(im, o, o, s, s); }); };
  const cargarImg = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
  function agregar(id, hs) { const e = ICON.find((x) => x[0] === id); if (e) e[1].push(...hs); else ICON.push([id, hs]); }
  // un ícono que no carga (mala señal) se vuelve a pedir: antes quedaba fuera hasta cerrar la app y ese ban nunca se reconocía
  let FALTAN = [];
  // casilla de tu equipo aún sin elegir (el emblema de la línea en un círculo azul): antes se confundía con Jhin, que es oscuro y sin color
  const VACIO = "_vacio", VACIOS = [0, 1, 2, 3, 4, 5, 6, 7];
  // modelos fijos de los íconos de línea (el emblema chico bajo el retrato "c" y el grande de la casilla sin elegir "g"),
  // sacados de capturas reales: así la línea se lee aunque el letrero o la burbuja tapen la barra de filtros
  const MODLIN = { b: ["c0", "c1", "c2", "g0", "g1"], j: ["c0", "c1", "c2", "g0", "g1", "g2"], m: ["c0", "c1", "g0", "g1", "g2"], a: ["c0", "c1", "c2", "g0"], s: ["c0", "c1", "c2", "g0"] };
  let LINMOD = null; // [[línea, huella], …]
  async function cargarLineas() {
    if (LINMOD && LINMOD.length) return LINMOD;
    const res = [];
    await Promise.all(Object.entries(MODLIN).flatMap(([l, vs]) => vs.map(async (v) => {
      const im = await cargarConReintento("icons/juego/_linea_" + l + v + ".png");
      if (im) res.push([l, huellaG(im, 16, 16, 16)]);
    })));
    LINMOD = res; return res;
  }
  const cargarConReintento = async (src) => { for (let i = 0; i < 3; i++) { const im = await cargarImg(src); if (im) return im; await new Promise((ok) => setTimeout(ok, 300 * (i + 1))); } return null; };
  async function enTandas(lista, n, fn) { for (let i = 0; i < lista.length; i += n) await Promise.all(lista.slice(i, i + n).map(fn)); }
  async function cargarIconos(ids, url) {
    if (ICON) {
      if (FALTAN.length) { const f = FALTAN; FALTAN = []; await enTandas(f, 12, async ([id, src]) => { const im = await cargarConReintento(src); if (im) agregar(id, huellasDe(im)); else FALTAN.push([id, src]); }); }
      return ICON;
    }
    ICON = [];
    const todos = ids.map((id) => [id, url(id)]).concat((window.ICONOS_JUEGO || []).map((id) => [id, "icons/juego/" + id + ".jpg"]), Object.entries(aprendidos()),
      VACIOS.map((i) => [VACIO, "icons/juego/_vacio" + i + ".jpg"]));
    await enTandas(todos, 12, async ([id, src]) => { const im = await cargarConReintento(src); if (im) agregar(id, huellasDe(im)); else FALTAN.push([id, src]); });
    return ICON;
  }

  // lo que eliges para un ban con "?" queda aprendido
  function ensenar(id, url) {
    const g = aprendidos(); g[id] = url;
    try { localStorage.setItem(APR, JSON.stringify(g)); } catch (e) { }
    if (ICON) cargarImg(url).then((im) => { if (im) agregar(id, huellasDe(im)); });
  }
  // recorte de una casilla (para mostrar un ban no reconocido)
  function recorte(img, fx, fy, fr) {
    const W = img.width, H = img.height, c = lienzo(64, 64), r = fr * W;
    c.getContext("2d").drawImage(img, fx * W - r, fy * H - r, 2 * r, 2 * r, 0, 0, 64, 64);
    return c.toDataURL("image/jpeg", 0.85);
  }

  // aprende el arte del juego de la cuadrícula de campeones: cada casilla tiene su nombre escrito debajo
  const GRID = { x: [0.3535, 0.426, 0.499, 0.572, 0.645], y: [0.2576, 0.424, 0.59, 0.7576], h: 0.0285, texto: 0.079 };
  // pantalla de BLOQUEOS: los 10 bans en grande con su nombre debajo (fila de aliados y fila de oponentes)
  const BLOQ = { x: GRID.x, y: [0.339, 0.628], h: 0.0285, texto: 0.097 };
  function aprender(img, lineas, nombre, tapado) {
    if (!lineas.length || !nombre) return 0;
    const capas = /BLOQUEO/i.test(lineas.map((l) => l.t).join(" ")) ? [GRID, BLOQ] : [GRID];
    const W = img.width, H = img.height, guardados = aprendidos(), ya = new Set((window.ICONOS_JUEGO || []).concat(Object.keys(guardados)));
    const c = lienzo(64, 64), x = c.getContext("2d", { willReadFrequently: true });
    let n = 0;
    for (const G of capas) for (const gy of G.y) for (const gx of G.x) {
      if (tapado(gx, gy, G.h)) continue;
      const ln = lineas.find((l) => Math.abs(l.x + l.w / 2 - gx) < 0.035 && Math.abs(l.y + l.h / 2 - (gy + G.texto)) < 0.02);
      const id = ln && nombre(ln.t);
      if (!id || ya.has(id)) continue;
      const hw = G.h * W * 0.92;
      x.drawImage(img, gx * W - hw, gy * H - hw, 2 * hw, 2 * hw, 0, 0, 64, 64);
      // las casillas en gris (baneado o no disponible) no sirven
      const d = x.getImageData(8, 8, 48, 48).data; let sat = 0;
      for (let i = 0; i < d.length; i += 4) sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
      if (sat / (d.length / 4) < 25) continue;
      const url = c.toDataURL("image/jpeg", 0.85);
      guardados[id] = url; ya.add(id); n++;
      agregar(id, huellasDe(c));
    }
    if (n) try { localStorage.setItem(APR, JSON.stringify(guardados)); } catch (e) { }
    return n;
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
      const d = x.getImageData(Math.round(0.13 * W), Math.round((fy - 0.015) * H), Math.round(0.12 * W), Math.round(0.065 * H)).data;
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
      if (dmin > 0.02) continue; // debajo va el nombre del jugador: no cuenta
      (lado === "a" ? ali : riv)[k].push(t.replace(/^[^A-Za-zÁÉÍÓÚÑ]+/, ""));
    }
    return { ali, riv };
  }

  const UMBRAL = 0.65; // parecido mínimo para aceptar un campeón por la imagen
  async function analizar(img, opc) {
    await cargarIconos(opc.ids, opc.url);
    const modelos = await cargarLineas();
    const W = img.width, H = img.height, M = 0.012;
    // casillas que tapaba la burbuja (o el panel): no se leen y se conserva lo que ya había
    const tapado = (fx, fy, fr) => (opc.tapa || []).some(([x, y, w, h]) =>
      fx + fr > x - M && fx - fr < x + w + M && fy + fr * W / H > y - M && fy - fr * W / H < y + h + M);
    const lineas = (opc.lineas || []).filter((ln) => !tapado(ln.x + ln.w / 2, ln.y + ln.h / 2, 0));
    const t = textosPorFila(lineas);
    const nuevos = aprender(img, lineas, opc.nombre, tapado);
    // se acepta solo si se parece bastante y le saca ventaja clara al segundo (las casillas vacías no se confunden)
    const ok = (r) => r.id !== VACIO && ((r.s >= UMBRAL && r.margen >= 0.1) || (r.s >= 0.75 && r.margen >= 0.07) || (r.s >= 0.85 && r.margen >= 0.05));
    const nada = { id: null, s: 0, margen: 0, otros: [], tapado: true };
    const leer = (p) => { if (tapado(p[0], p[1], p[2])) return Object.assign({}, nada); const r = reconocer(img, p[0], p[1], p[2]); return ok(r) ? r : Object.assign(r, { id: null }); };
    // el retrato de tu equipo se corre a la derecha cuando ya eligió (aparecen sus hechizos): se prueban las dos posiciones
    const leerAli = (p) => { if (tapado(p[0], p[1], p[2]) || tapado(0.2, L.filaAli[L.ali.indexOf(p)] + 0.03, 0.05)) return Object.assign({}, nada); const a = reconocer(img, p[0], p[1], p[2]), b = reconocer(img, L.aliSin, p[1], p[2]);
      if ([a, b].some((x) => x.id === VACIO && x.s >= 0.7)) return { id: null, s: 0, margen: 0, otros: [], vacio: true };
      const r = ok(a) || (!ok(b) && a.s >= b.s) ? a : b; return ok(r) ? r : Object.assign(r, { id: null }); };
    // línea de cada aliado por el ícono bajo su retrato, comparado con los íconos de la barra de filtros de la misma captura
    const tpl = L.filtro.map((p, i) => (tapado(p[0], p[1], p[2]) ? null : [LINEAS[i], huellaG(img, p[0] * W, p[1] * H, p[2] * W)])).filter(Boolean).concat(modelos);
    const rolIcono = (fx, fy, fr) => {
      if (!tpl.length || tapado(fx, fy, fr)) return null;
      const cs = [];
      for (const dz of [1, 0.85, 1.15]) for (const dx of [0, -0.2, 0.2]) for (const dy of [0, -0.2, 0.2]) cs.push(huellaG(img, (fx + dx * fr) * W, fy * H + dy * fr * W, fr * dz * W));
      const mej = {}; // el mejor parecido de cada línea entre todos sus modelos
      for (const [l, h] of tpl) for (const c of cs) { const v = parecido(h, c); if (!(mej[l] >= v)) mej[l] = v; }
      const sc = Object.entries(mej).map(([l, v]) => [v, l]).sort((a, b) => b[0] - a[0]);
      return sc[0][0] >= 0.55 && sc[0][0] - (sc[1] ? sc[1][0] : 0) >= 0.08 ? sc[0][1] : null;
    };
    // un ban no reconocido guarda su recorte si hay un campeón (no la casilla vacía, que es oscura y sin color)
    const leerBan = (p) => {
      const r = leer(p);
      if (!r.id && !r.tapado) {
        const url = recorte(img, p[0], p[1], p[2] * 0.95), im2 = lienzo(16, 16), x2 = im2.getContext("2d", { willReadFrequently: true });
        x2.drawImage(img, (p[0] - p[2] * 0.6) * W, p[1] * H - p[2] * 0.6 * W, p[2] * 1.2 * W, p[2] * 1.2 * W, 0, 0, 16, 16);
        const d = x2.getImageData(0, 0, 16, 16).data; let luz = 0, sat = 0;
        for (let i = 0; i < d.length; i += 4) { luz += d[i] + d[i + 1] + d[i + 2]; sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); }
        luz /= 256 * 3; sat /= 256;
        r.luz = +luz.toFixed(1); r.sat = +sat.toFixed(1);
        if (luz > 35 || sat > 30) r.recorte = url; // casilla vacía: muy oscura y gris
      }
      return r;
    };
    const res = {
      bansA: L.banA.map(leerBan), bansR: L.banR.map(leerBan),
      ali: L.ali.map((p, k) => {
        // casilla aún sin elegir: muestra el ícono grande de su línea en vez de un campeón
        const grande = tapado(p[0], p[1], p[2]) ? null : rolIcono(L.aliSin, p[1], 0.013);
        const r = grande ? { id: null, s: 0, margen: 0, otros: [], vacio: true } : leerAli(p); r.textos = t.ali[k];
        // la línea: por el texto ("CARRIL CENTRAL"…), por el ícono bajo el retrato o por el ícono grande antes de elegir
        r.rolTexto = t.ali[k].map(rolDe).find(Boolean) || null;
        r.rolIcono = r.tapado ? null : grande || rolIcono(p[0], p[1] + L.insignia[0], L.insignia[1]);
        r.rol = r.rolTexto || r.rolIcono;
        return r;
      }),
      riv: L.riv.map((p, k) => { const r = leer(p); r.textos = t.riv[k]; return r; }),
      yo: -1, conTexto: !!(opc.lineas && opc.lineas.length), aprendidos: nuevos,
    };
    res.yo = filaDorada(img, res.ali.map((x, k) => (x.tapado ? k : -1)).filter((k) => k >= 0));
    return res;
  }

  window.WR_CAPTURA = { analizar, rolDe, L, ensenar };
})();
