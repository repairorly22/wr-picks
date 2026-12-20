// Autollenar desde una captura del draft que TÚ tomas (la app nunca toca el juego).
// Reconoce los bans y retratos comparándolos con imágenes de referencia (retratos reales del juego, arte de la
// cuadrícula y los íconos de la app), y usa el texto leído por Android (nombres y líneas sobre cada retrato).
// Posiciones medidas en la pantalla de selección de Wild Rift (proporción del ancho y alto de la captura).
(function () {
  "use strict";
  const N = 20; // tamaño de la huella de cada imagen (20×20, solo el círculo central)
  const NC = 8; // huella gruesa (8×8) para descartar rápido los que no se parecen
  // el ícono también se prueba un poco "alejado" (1.15): en el juego el retrato del ban se ve con un borde oscuro alrededor
  const ZOOMS = [1.15, 1, 0.9, 0.8, 0.7];
  // medidas tomadas de capturas reales de un teléfono 20:9 (2576×1185)
  const FILA = (k) => 0.187 + 0.1339 * k; // centro del retrato de cada fila
  const L = {
    banA: [0.0835, 0.12, 0.157, 0.194, 0.2305].map((x) => [x, 0.051, 0.0135]),
    banR: [0.769, 0.8055, 0.8425, 0.8795, 0.916].map((x) => [x, 0.051, 0.0135]),
    // fase de preparación: los 10 elegidos arriba, donde estaban los bans pero en círculos algo más grandes
    prepA: [0.0835, 0.12, 0.157, 0.194, 0.2305].map((x) => [x, 0.048, 0.015]),
    prepR: [0.769, 0.8055, 0.8425, 0.8795, 0.916].map((x) => [x, 0.048, 0.015]),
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
  // máscara: el centro del círculo sin la parte de abajo (ahí va el ícono de la línea en los aliados; el borde engaña)
  const mascara = (n, rad, abajo) => { const m = [], c = (n - 1) / 2; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if ((x - c) ** 2 + (y - c) ** 2 <= (c * rad) ** 2 && y - c <= c * abajo) m.push(y * n + x); return m; };
  const MASK = mascara(N, 0.75, 0.45), MASKC = mascara(NC, 0.8, 0.45);

  // ---------- motor de imágenes ----------
  // la imagen se lee UNA sola vez (getImageData) y se arman sumas acumuladas por color: el promedio de cualquier
  // rectángulo sale con 4 lecturas. Antes cada huella copiaba un pedazo al lienzo y lo leía de vuelta (lento en el teléfono).
  function preparar(src, maxW) {
    const w0 = src.naturalWidth || src.width, h0 = src.naturalHeight || src.height, k = Math.min(1, (maxW || 1e9) / w0);
    const W = Math.max(1, Math.round(w0 * k)), H = Math.max(1, Math.round(h0 * k));
    const c = lienzo(W, H), x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingQuality = "high";
    x.drawImage(src, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, w1 = W + 1, S = new Uint32Array(w1 * (H + 1) * 3);
    for (let y = 0; y < H; y++) {
      let r = 0, g = 0, b = 0;
      const o = (y + 1) * w1 * 3, ant = y * w1 * 3;
      for (let xx = 0; xx < W; xx++) {
        const p = (y * W + xx) * 4;
        r += d[p]; g += d[p + 1]; b += d[p + 2];
        const q = o + (xx + 1) * 3, qa = ant + (xx + 1) * 3;
        S[q] = S[qa] + r; S[q + 1] = S[qa + 1] + g; S[q + 2] = S[qa + 2] + b;
      }
    }
    return { W, H, d, S };
  }
  // promedio de color de un rectángulo (en píxeles de P)
  const tmp = [0, 0, 0];
  function caja(P, x0, y0, x1, y1) {
    const W = P.W, H = P.H;
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x0 > W - 1) x0 = W - 1; if (y0 > H - 1) y0 = H - 1;
    if (x1 <= x0) x1 = x0 + 1; if (y1 <= y0) y1 = y0 + 1; if (x1 > W) x1 = W; if (y1 > H) y1 = H;
    const S = P.S, w1 = W + 1, a = (y0 * w1 + x0) * 3, b = (y0 * w1 + x1) * 3, c = (y1 * w1 + x0) * 3, e = (y1 * w1 + x1) * 3, n = (x1 - x0) * (y1 - y0);
    tmp[0] = (S[e] - S[b] - S[c] + S[a]) / n; tmp[1] = (S[e + 1] - S[b + 1] - S[c + 1] + S[a + 1]) / n; tmp[2] = (S[e + 2] - S[b + 2] - S[c + 2] + S[a + 2]) / n;
    return tmp;
  }
  function normalizar(v) {
    let m = 0, n = 0;
    for (let i = 0; i < v.length; i++) m += v[i];
    m /= v.length;
    for (let i = 0; i < v.length; i++) { v[i] -= m; n += v[i] * v[i]; }
    n = Math.sqrt(n) || 1;
    for (let i = 0; i < v.length; i++) v[i] /= n;
    return v;
  }
  // huella de color de un cuadrado (sx, sy, lado s): promedio de cada celda de la cuadrícula n×n dentro de la máscara
  function huellaN(P, sx, sy, s, n, mask) {
    const v = new Float32Array(mask.length * 3), t = s / n;
    for (let i = 0; i < mask.length; i++) {
      const p = mask[i], cx = p % n, cy = (p - cx) / n, c = caja(P, sx + cx * t, sy + cy * t, sx + (cx + 1) * t, sy + (cy + 1) * t);
      v[i * 3] = c[0]; v[i * 3 + 1] = c[1]; v[i * 3 + 2] = c[2];
    }
    return normalizar(v);
  }
  const huella = (P, sx, sy, s) => huellaN(P, sx, sy, s, N, MASK);
  const gruesa = (P, sx, sy, s) => huellaN(P, sx, sy, s, NC, MASKC);
  // huella en grises (para los íconos de línea, que son blancos sobre fondo oscuro)
  const NG = 16, MG = mascara(NG, 0.9, 1);
  function huellaG(P, cx, cy, r) {
    const v = new Float32Array(MG.length), t = (2 * r) / NG, sx = cx - r, sy = cy - r;
    for (let i = 0; i < MG.length; i++) {
      const p = MG[i], x = p % NG, y = (p - x) / NG, c = caja(P, sx + x * t, sy + y * t, sx + (x + 1) * t, sy + (y + 1) * t);
      v[i] = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
    }
    return normalizar(v);
  }
  const parecido = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

  // ---------- referencias ----------
  // cada referencia: [id, [huellas finas por zoom], [huellas gruesas por zoom]]
  let ICON = null, VERSION = 0;
  const APR = "wr2-iconos-juego", RET = "wr2-retratos-juego";
  const leerLS = (k) => { try { return JSON.parse(localStorage.getItem(k) || "{}"); } catch (e) { return {}; } };
  const aprendidos = () => leerLS(APR);
  // huellas de una imagen de referencia que ocupa el cuadrado (x, y, lado) de P
  const conZoom = (f, P, x, y, s) => ZOOMS.map((z) => { const t = s * z, o = (s - t) / 2; return f(P, x + o, y + o, t); });
  const huellasDe = (P, x, y, s) => [conZoom(huella, P, x, y, s), conZoom(gruesa, P, x, y, s)];
  const cargarImg = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
  const cargarConReintento = async (src) => { for (let i = 0; i < 3; i++) { const im = await cargarImg(src); if (im) return im; await new Promise((ok) => setTimeout(ok, 300 * (i + 1))); } return null; };
  function agregar(id, hs) { VERSION++; const e = ICON.find((x) => x[0] === id); if (e) { e[1].push(...hs[0]); e[2].push(...hs[1]); } else ICON.push([id, hs[0].slice(), hs[1].slice()]); }
  const VACIO = "_vacio";
  let LINMOD = []; // [[línea, huella], …] íconos de línea fijos (para cuando el letrero o la burbuja tapan la barra de filtros)
  let cargando = null;
  // una sola imagen (icons/ref.jpg) con todas las referencias: una descarga en vez de cientos
  async function cargarIconos(ids, url) {
    if (ICON && ICON.length) return ICON;
    if (cargando) return cargando;
    cargando = (async () => {
      ICON = []; LINMOD = [];
      const R = window.REF, im = R && (await cargarConReintento("icons/ref.jpg?v=" + R.c.length));
      if (im) {
        const P = preparar(im), c = R.celda;
        R.c.forEach(([id, t], n) => {
          const x = (n % R.cols) * c, y = Math.floor(n / R.cols) * c;
          if (t === "l") LINMOD.push([id.slice(7), huellaG(P, x + c / 2, y + c / 2, c / 2)]);
          else agregar(id, huellasDe(P, x, y, c));
        });
      } else {
        // sin la hoja de referencias (no debería pasar): los íconos de la app uno por uno
        await Promise.all(ids.map(async (id) => { const i2 = await cargarConReintento(url(id)); if (i2) { const P = preparar(i2, 96); agregar(id, huellasDe(P, 0, 0, P.W)); } }));
      }
      // lo aprendido de tus capturas (arte de la cuadrícula y retratos)
      for (const [id, src] of [...Object.entries(aprendidos()), ...Object.entries(leerLS(RET))]) {
        const i2 = await cargarImg(src); if (i2) { const P = preparar(i2); agregar(id, huellasDe(P, 0, 0, P.W)); }
      }
      return ICON;
    })();
    try { return await cargando; } finally { cargando = null; }
  }

  // lo que eliges para un ban con "?" queda aprendido
  function ensenar(id, url) {
    const g = aprendidos(); g[id] = url;
    try { localStorage.setItem(APR, JSON.stringify(g)); } catch (e) { }
    if (ICON) cargarImg(url).then((im) => { if (im) { const P = preparar(im); agregar(id, huellasDe(P, 0, 0, P.W)); } });
  }
  // recorte de una casilla (para mostrar un ban no reconocido o guardar un retrato aprendido)
  function recorte(img, fx, fy, fr) {
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, c = lienzo(64, 64), r = fr * W;
    c.getContext("2d").drawImage(img, fx * W - r, fy * H - r, 2 * r, 2 * r, 0, 0, 64, 64);
    return c;
  }

  // aprende el arte del juego de la cuadrícula de campeones: cada casilla tiene su nombre escrito debajo
  const GRID = { x: [0.3535, 0.426, 0.499, 0.572, 0.645], y: [0.2576, 0.424, 0.59, 0.7576], h: 0.0285, texto: 0.079 };
  // pantalla de BLOQUEOS: los 10 bans en grande con su nombre debajo (fila de aliados y fila de oponentes)
  const BLOQ = { x: GRID.x, y: [0.339, 0.628], h: 0.0285, texto: 0.097 };
  const tieneArte = () => new Set((window.ICONOS_JUEGO || []).concat(Object.keys(aprendidos())));
  function aprender(P, img, lineas, nombre, tapado) {
    if (!lineas.length || !nombre) return 0;
    const capas = /BLOQUEO/i.test(lineas.map((l) => l.t).join(" ")) ? [GRID, BLOQ] : [GRID];
    const W = P.W, H = P.H, guardados = aprendidos(), ya = tieneArte();
    let n = 0;
    for (const G of capas) for (const gy of G.y) for (const gx of G.x) {
      if (tapado(gx, gy, G.h)) continue;
      const ln = lineas.find((l) => Math.abs(l.x + l.w / 2 - gx) < 0.035 && Math.abs(l.y + l.h / 2 - (gy + G.texto)) < 0.02);
      const id = ln && nombre(ln.t);
      if (!id || ya.has(id)) continue;
      const hw = G.h * 0.92; // medio lado, en proporción del ancho
      // las casillas en gris (baneado o no disponible) no sirven
      let sat = 0;
      const x0 = (gx - hw * 0.75) * W, y0 = gy * H - hw * 0.75 * W, t = (hw * 1.5 * W) / 6;
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const c = caja(P, x0 + i * t, y0 + j * t, x0 + (i + 1) * t, y0 + (j + 1) * t); sat += Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]); }
      if (sat / 36 < 25) continue;
      const c = recorte(img, gx, gy, hw);
      guardados[id] = c.toDataURL("image/jpeg", 0.85); ya.add(id); n++;
      agregar(id, huellasDe(preparar(c), 0, 0, 64));
    }
    if (n) try { localStorage.setItem(APR, JSON.stringify(guardados)); } catch (e) { }
    return n;
  }
  // aprende el retrato real de un campeón cuando su nombre está escrito al lado (así luego se reconoce en bans y preselecciones)
  const conRetrato = () => new Set((window.REF ? window.REF.c.filter(([, t]) => t === "r").map(([i]) => i) : []).concat(Object.keys(leerLS(RET))));
  function aprenderRetrato(img, id, fx, fy, fr, ya) {
    if (ya.has(id)) return false;
    const g = leerLS(RET), c = recorte(img, fx, fy, fr);
    g[id] = c.toDataURL("image/jpeg", 0.88);
    try { localStorage.setItem(RET, JSON.stringify(g)); } catch (e) { return false; }
    ya.add(id);
    agregar(id, huellasDe(preparar(c), 0, 0, 64));
    return true;
  }

  // compara un círculo de la captura con todas las referencias (prueba pequeños corrimientos y tamaños)
  // memoria por casilla: en la lectura en vivo casi todo sigue igual de una imagen a otra y no se vuelve a comparar
  const MEMO = new Map();
  function reconocer(P, fx, fy, fr, clave) {
    const W = P.W, H = P.H, r0 = fr * W, cx = fx * W, cy = fy * H;
    const g0 = gruesa(P, cx - r0, cy - r0, 2 * r0);
    if (clave) { const m = MEMO.get(clave); if (m && m.v === VERSION && parecido(m.g, g0) > 0.995) return Object.assign({}, m.r); }
    // 1) descarte rápido con la huella gruesa: quedan los 24 más parecidos
    const pre = ICON.map((e) => { let b = -1; for (const h of e[2]) { const s = parecido(h, g0); if (s > b) b = s; } return [b, e]; }).sort((a, b) => b[0] - a[0]).slice(0, 24);
    // 2) comparación fina con corrimientos y tamaños
    const cand = [];
    // el tamaño ya lo cubren los zooms de cada referencia: aquí solo pequeños corrimientos
    for (const dx of [0, -0.12, 0.12]) for (const dy of [0, -0.12, 0.12]) cand.push(huella(P, cx + dx * r0 - r0, cy + dy * r0 - r0, 2 * r0));
    // primero solo con la posición central (rápido) y después todas las posiciones con los 8 mejores
    const fino = (lista, cs) => lista.map((e) => { let b = -1; for (const h of e[1]) for (const c of cs) { const s = parecido(h, c); if (s > b) b = s; } return [b, e[0], e]; }).sort((a, b) => b[0] - a[0]);
    const mejor = fino(fino(pre.map((x) => x[1]), [cand[0]]).slice(0, 8).map((x) => x[2]), cand);
    const otros = mejor.filter((x) => x[1] !== mejor[0][1]);
    const r = { id: mejor[0][1], s: +mejor[0][0].toFixed(3), margen: +(mejor[0][0] - (otros[0] ? otros[0][0] : 0)).toFixed(3), otros: otros.slice(0, 2).map((x) => x[1] + ":" + x[0].toFixed(2)) };
    if (clave) MEMO.set(clave, { v: VERSION, g: g0, r: Object.assign({}, r) });
    return r;
  }

  // ¿cuál fila de tu equipo es la tuya? la que tiene el texto en dorado
  function filaDorada(P, tapadas, tapa) {
    // se cuentan los píxeles dorados del texto de cada fila (tu nombre y tu línea van en dorado; el resto en blanco o celeste)
    // solo la zona del texto: el retrato (a la izquierda) y el fondo claro de algunas pantallas engañaban al medir el tono promedio
    const W = P.W, H = P.H, d = P.d, res = L.filaAli.map((fy) => {
      const x0 = Math.round(0.158 * W), x1 = Math.round(0.268 * W), y0 = Math.round((fy - 0.015) * H), y1 = Math.round((fy + 0.05) * H);
      // la burbuja (dorada) y lo que la tapa no cuentan
      const fuera = (tapa || []).map(([a, b, w, h]) => [Math.round((a - 0.01) * W), Math.round((b - 0.02) * H), Math.round((a + w + 0.01) * W), Math.round((b + h + 0.02) * H)]);
      let n = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const p = (y * W + x) * 4, r = d[p], g = d[p + 1], b = d[p + 2];
        if (r > 150 && g > 105 && r - b > 75 && g - b > 35 && r - g < 90 && !fuera.some((f) => x >= f[0] && x < f[2] && y >= f[1] && y < f[3])) n++;
      }
      return n;
    });
    (tapadas || []).forEach((k) => { res[k] = -1; });
    const max = Math.max(...res), i = res.indexOf(max), seg = res.slice().sort((a, b) => b - a)[1];
    return max >= 0.00004 * W * H && max >= 2.5 * seg ? i : -1;
  }

  const ROLES = [[/JUNGL/, "j"], [/SOPORT/, "s"], [/CENTRAL|MEDI|MID/, "m"], [/BAR[OÓ]N|SUPERIOR|TOP/, "b"], [/DRAG[OÓ]N|INFERIOR|ADC|BOT/, "a"]];
  const rolDe = (t) => { t = String(t || "").toUpperCase(); for (const [re, l] of ROLES) if (re.test(t)) return l; return null; };
  const ruido = (t) => /JUGADOR|CLASIFIC|LEGENDARI|BETA|SELECCIONAND|BLOQUEO|OPONENTES|EQUIPO|PRIMERA/i.test(t) || t.replace(/[^A-Za-zÁÉÍÓÚÑ]/g, "").length < 2;

  // textos leídos por Android: [{t, x, y, w, h}] en proporción (0..1) de la captura
  function textosPorFila(lineas) {
    const ali = [[], [], [], [], []], riv = [[], [], [], [], []], jug = [null, null, null, null, null];
    for (const ln of lineas || []) {
      const t = String(ln.t || "").trim(), cx = ln.x + ln.w / 2, cy = ln.y + ln.h / 2;
      if (!t || ruido(t)) continue;
      const lado = cx < 0.3 ? "a" : cx > 0.7 ? "r" : null;
      if (!lado || cy < 0.09) continue;
      const filas = lado === "a" ? L.filaAli : L.filaRiv;
      let k = 0, dmin = 9;
      filas.forEach((fy, i) => { const dd = Math.abs(fy - cy); if (dd < dmin) { dmin = dd; k = i; } });
      // debajo va el nombre del jugador: no cuenta como campeón, pero sirve para saber si es la misma partida
      if (lado === "a" && cy - filas[k] > 0.015 && cy - filas[k] < 0.05 && !jug[k]) jug[k] = t;
      if (dmin > 0.02) continue;
      (lado === "a" ? ali : riv)[k].push(t.replace(/^[^A-Za-zÁÉÍÓÚÑ]+/, ""));
    }
    return { ali, riv, jug };
  }
  // fase de preparación (después de elegir): arriba están los 10 campeones elegidos en lugar de los bans
  // el título se lee a veces con letras cambiadas ("FA5F, DEPREPAPACION", "PREPA RACIÓN"): se compara sin espacios ni signos
  const titulo = (t) => String(t || "").toUpperCase().replace(/5/g, "S").replace(/0/g, "O").replace(/[^A-ZÁÉÍÓÚÑ]/g, "");
  const esPreparacion = (lineas) => (lineas || []).some((l) => l.y + l.h / 2 < 0.12 && /PREP|PARAC|ARACI/.test(titulo(l.t)));
  // ¿el título dice que es la selección? ("¡ELIGE A TU CAMPEÓN!", "TU EQUIPO ESTÁ SELECCIONANDO", "BLOQUEOS DE ALIADOS"…)
  const esEleccion = (lineas) => (lineas || []).some((l) => l.y + l.h / 2 < 0.12 && /ELIGE|CAMPE|SELECCION|BLOQUEO|BANEO|OPONENTE/.test(titulo(l.t)));

  // el panel de esta misma app, si se ve en la imagen sin venir marcado como tapado: se reconoce por sus textos
  // (pestañas, "MI EQUIPO", "Elegir"…) y no se lee, para no confundir sus retratos y nombres con el draft
  const APP = /^(Draft|Plan|Tier list|Elegir)$|MI EQUIPO|^\W*RIVALES$|Picks para ganar|Solo queue|Draft actualizado|Lectura del draft|ATACA A|Tus enfrentamientos|Build, hechizos|Bans que te ayudan|Leyendo tu captura/i;
  function panelPropio(lineas) {
    const m = (lineas || []).filter((l) => APP.test(String(l.t || "").trim()));
    // una frase de la app de varias palabras basta ("Picks para ganar…"); una palabra suelta ("Draft"), no
    const frase = m.some((l) => /\s\S+\s/.test(String(l.t).trim()));
    if (m.length < 2 && !frase) return null;
    const x0 = Math.max(0, Math.min(...m.map((l) => l.x)) - 0.03), x1 = Math.min(1, Math.max(Math.max(...m.map((l) => l.x + l.w)) + 0.03, x0 + 0.4));
    const y0 = Math.max(0.06, Math.min(...m.map((l) => l.y)) - (m.length < 2 ? 0.35 : 0.08));
    return [x0, y0, x1 - x0, 1 - y0];
  }

  const UMBRAL = 0.65; // parecido mínimo para aceptar un campeón por la imagen
  async function analizar(img, opc) {
    const t0 = Date.now();
    const propio = panelPropio(opc.lineas);
    if (propio) opc = Object.assign({}, opc, { tapa: [...(opc.tapa || []), propio] });
    await cargarIconos(opc.ids, opc.url);
    // la captura se trabaja a 1400 px de ancho como máximo (más no mejora y es más lento)
    const P = preparar(img, 1400), W = P.W, H = P.H, M = 0.012;
    // casillas que tapaba la burbuja (o el panel): no se leen y se conserva lo que ya había
    const tapado = (fx, fy, fr) => (opc.tapa || []).some(([x, y, w, h]) =>
      fx + fr > x - M && fx - fr < x + w + M && fy + fr * W / H > y - M && fy - fr * W / H < y + h + M);
    const lineas = (opc.lineas || []).filter((ln) => !tapado(ln.x + ln.w / 2, ln.y + ln.h / 2, 0));
    const vivo = !!opc.vivo;
    // se acepta solo si se parece bastante y le saca ventaja clara al segundo (las casillas vacías no se confunden)
    const ok = (r) => r.id !== VACIO && ((r.s >= UMBRAL && r.margen >= 0.1) || (r.s >= 0.75 && r.margen >= 0.07) || (r.s >= 0.85 && r.margen >= 0.05));
    const nada = { id: null, s: 0, margen: 0, otros: [], tapado: true };
    const leer = (p, clave) => {
      if (tapado(p[0], p[1], p[2])) return Object.assign({}, nada);
      const r = reconocer(P, p[0], p[1], p[2], vivo && clave);
      if (r.id === VACIO) r.vacio = true;
      return ok(r) ? r : Object.assign(r, { id: null });
    };
    if (esPreparacion(opc.lineas)) {
      // los 10 círculos de arriba: tus aliados a la izquierda y los rivales a la derecha (ya no hay bans ni filas).
      // Ahí se ve la skin que eligió cada uno (no el retrato normal): solo se acepta un parecido muy claro
      const seguro = (p, c) => { if (tapado(p[0], p[1], p[2])) return null; const r = reconocer(P, p[0], p[1], p[2], vivo && c); return r.id !== VACIO && r.s >= 0.85 && r.margen >= 0.12 ? r.id : null; };
      return { prep: true, picksA: L.prepA.map((p, i) => seguro(p, "pa" + i)), picksR: L.prepR.map((p, i) => seguro(p, "pr" + i)), ali: [], riv: [], bansA: [], bansR: [], yo: -1, aprendidos: 0, ms: Date.now() - t0 };
    }
    const t = textosPorFila(lineas);
    const nuevos = aprender(P, img, lineas, opc.nombre, tapado);
    // ¿el texto de la fila (nombre o línea, a la derecha del retrato) quedó tapado? (rectángulo del texto, no un círculo enorme)
    const textoTapado = (k) => (opc.tapa || []).some(([x, y, w, h]) => x < 0.25 + M && x + w > 0.155 - M && y < L.filaAli[k] + 0.03 + M && y + h > L.filaAli[k] - 0.015 - M);
    // el retrato de tu equipo se corre a la derecha cuando ya eligió (aparecen sus hechizos): se prueban las dos posiciones
    const leerAli = (p, k) => {
      if (tapado(p[0], p[1], p[2]) || textoTapado(k)) return Object.assign({}, nada);
      const a = reconocer(P, p[0], p[1], p[2], vivo && "a" + k), b = reconocer(P, L.aliSin, p[1], p[2], vivo && "s" + k);
      if ([a, b].some((x) => x.id === VACIO && x.s >= 0.7)) return { id: null, s: 0, margen: 0, otros: [], vacio: true };
      const r = ok(a) || (!ok(b) && a.s >= b.s) ? a : b; return ok(r) ? r : Object.assign(r, { id: null });
    };
    // línea de cada aliado por el ícono bajo su retrato, comparado con los íconos de la barra de filtros de la misma captura
    const tpl = L.filtro.map((p, i) => (tapado(p[0], p[1], p[2]) ? null : [LINEAS[i], huellaG(P, p[0] * W, p[1] * H, p[2] * W)])).filter(Boolean).concat(LINMOD);
    const rolIcono = (fx, fy, fr) => {
      if (!tpl.length || tapado(fx, fy, fr)) return null;
      const cs = [];
      for (const dz of [1, 0.85, 1.15]) for (const dx of [0, -0.2, 0.2]) for (const dy of [0, -0.2, 0.2]) cs.push(huellaG(P, (fx + dx * fr) * W, fy * H + dy * fr * W, fr * dz * W));
      const mej = {}; // el mejor parecido de cada línea entre todos sus modelos
      for (const [l, h] of tpl) for (const c of cs) { const v = parecido(h, c); if (!(mej[l] >= v)) mej[l] = v; }
      const sc = Object.entries(mej).map(([l, v]) => [v, l]).sort((a, b) => b[0] - a[0]);
      return sc[0][0] >= 0.55 && sc[0][0] - (sc[1] ? sc[1][0] : 0) >= 0.08 ? sc[0][1] : null;
    };
    // un ban no reconocido guarda su recorte si hay un campeón (no la casilla vacía, que es oscura y sin color)
    const leerBan = (p, i) => {
      const r = leer(p, "b" + i);
      if (!r.id && !r.tapado && !r.vacio) {
        let luz = 0, sat = 0;
        const R = p[2] * 0.6 * W, x0 = p[0] * W - R, y0 = p[1] * H - R, t2 = (2 * R) / 8;
        for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { const c = caja(P, x0 + a * t2, y0 + b * t2, x0 + (a + 1) * t2, y0 + (b + 1) * t2); luz += c[0] + c[1] + c[2]; sat += Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]); }
        luz /= 64 * 3; sat /= 64;
        r.luz = +luz.toFixed(1); r.sat = +sat.toFixed(1);
        if (luz > 35 || sat > 30) r.recorte = recorte(img, p[0], p[1], p[2] * 0.95).toDataURL("image/jpeg", 0.85); // casilla vacía: muy oscura y gris
      }
      return r;
    };
    const tm = { prep: Date.now() - t0 };
    const res = {
      bansA: L.banA.map((p, i) => leerBan(p, i)), bansR: L.banR.map((p, i) => (i === 4 ? (tm.bans1 = Date.now() - t0) : 0, leerBan(p, i + 5))),
      ali: L.ali.map((p, k) => {
        // casilla aún sin elegir: muestra el ícono grande de su línea en vez de un campeón
        const grande = tapado(p[0], p[1], p[2]) ? null : rolIcono(L.aliSin, p[1], 0.013);
        const r = grande ? { id: null, s: 0, margen: 0, otros: [], vacio: true } : leerAli(p, k); r.textos = t.ali[k];
        // la línea: por el texto ("CARRIL CENTRAL"…), por el ícono bajo el retrato o por el ícono grande antes de elegir
        r.rolTexto = t.ali[k].map(rolDe).find(Boolean) || null;
        r.rolIcono = r.tapado ? null : grande || rolIcono(p[0], p[1] + L.insignia[0], L.insignia[1]);
        r.rol = r.rolTexto || r.rolIcono;
        return r;
      }),
      riv: L.riv.map((p, k) => { if (!k) tm.ali = Date.now() - t0; const r = leer(p, "r" + k); r.textos = t.riv[k]; return r; }),
      yo: -1, conTexto: !!(opc.lineas && opc.lineas.length), aprendidos: nuevos, jugadores: t.jug, fase: esEleccion(opc.lineas) ? "eleccion" : null,
    };
    // retratos con su nombre escrito al lado: se aprenden (una vez por campeón) para reconocerlos luego sin texto
    if (opc.nombre && opc.aprender !== false) {
      const ya = conRetrato(), nombreDe = (ts) => ts.map((x) => (rolDe(x) ? null : opc.nombre(x))).find(Boolean);
      res.ali.forEach((r, k) => { const id = nombreDe(r.textos); if (id && !r.tapado && !r.vacio && aprenderRetrato(img, id, L.ali[k][0], L.ali[k][1], L.ali[k][2], ya)) res.aprendidos++; });
      res.riv.forEach((r, k) => { const id = nombreDe(r.textos); if (id && !r.tapado && aprenderRetrato(img, id, L.riv[k][0], L.riv[k][1], L.riv[k][2], ya)) res.aprendidos++; });
    }
    res.yo = filaDorada(P, res.ali.map((x, k) => (x.tapado ? k : -1)).filter((k) => k >= 0), opc.tapa);
    tm.riv = Date.now() - t0;
    res.ms = Date.now() - t0; res.tm = tm;
    return res;
  }

  // para el banco de pruebas: cómo se ve una casilla suelta
  const probar = async (img, fx, fy, fr) => { await cargarIconos([], () => ""); return reconocer(preparar(img, 1400), fx, fy, fr); };
  window.WR_CAPTURA = { analizar, rolDe, L, ensenar, esPreparacion, probar, panelPropio };
})();
