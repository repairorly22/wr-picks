// Claude como asistente principal de la partida: interpreta lo que dices (aunque el dictado lo escriba mal),
// decide usando los cálculos del simulador y te hace preguntas cortas con opciones.
// Todo lo que responde queda guardado para que el intérprete local aprenda (ver asistente.js).
// Usa el SDK oficial de Anthropic cargado desde esm.sh.
// La clave de API se guarda SOLO en este teléfono (localStorage "wr-claude"); nunca va en el código.
(function () {
  "use strict";
  const CLAVE = "wr-claude";
  const DEF = { key: "", modelo: "claude-opus-5-5", siempre: true };
  const cfg = () => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(CLAVE) || "{}")); } catch (e) { return Object.assign({}, DEF); } };
  const guardarCfg = (c) => { try { localStorage.setItem(CLAVE, JSON.stringify(c)); } catch (e) {} };
  let sdk = null, cliente = null, clienteKey = null, sinRespaldo = false;
  async function obtener() {
    const c = cfg();
    if (!c.key) throw new Error("Falta la clave de API de Claude (Partida → ⚙).");
    if (!sdk) sdk = await import("https://esm.sh/@anthropic-ai/sdk");
    const Anthropic = sdk.default;
    if (!cliente || clienteKey !== c.key) { cliente = new Anthropic({ apiKey: c.key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 25000 }); clienteKey = c.key; }
    return { cliente, Anthropic, c };
  }
  // una llamada con salida JSON según el esquema
  async function llamar(system, contenido, esquema, maxTokens) {
    const { cliente: cl, Anthropic, c } = await obtener();
    let r;
    try {
      const cuerpo = {
        model: c.modelo || "claude-opus-5-5",
        max_tokens: maxTokens || 2000,
        system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: contenido }],
        output_config: { effort: "low", format: { type: "json_schema", schema: esquema } },
      };
      if (/opus|sonnet|fable/.test(cuerpo.model) && !sinRespaldo) {
        // respaldo del servidor: si el modelo rechaza la petición, la responde otro modelo
        try { r = await cl.beta.messages.create(Object.assign({ betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, cuerpo)); }
        catch (e) { if (!(e instanceof Anthropic.BadRequestError)) throw e; sinRespaldo = true; }
      }
      if (!r) r = await cl.messages.create(cuerpo);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error("La clave de API de Claude no es válida.");
      if (e instanceof Anthropic.PermissionDeniedError) throw new Error("Tu cuenta de Claude no tiene acceso a ese modelo o sin saldo.");
      if (e instanceof Anthropic.RateLimitError) throw new Error("Claude está saturado; intenta en unos segundos.");
      if (e instanceof Anthropic.APIConnectionError) throw new Error("Sin conexión con Claude.");
      throw new Error("Claude: " + (e.message || "error"));
    }
    if (r.stop_reason === "refusal") throw new Error("Claude no pudo responder a eso.");
    const txt = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    try { return JSON.parse(txt); } catch (e) { throw new Error("Respuesta de Claude incompleta."); }
  }

  const TIPOS = ["aliado", "rival", "yo", "mi_rol", "ban", "quitar", "inicio", "reloj", "nueva", "fin",
    "hechizo_rival", "hechizo_rival_listo", "hechizo_mio", "ulti_rival", "ulti_rival_lista", "ulti_mia", "ulti_mia_lista",
    "muere_rival", "muero", "volvio", "falta", "visto", "objetivo", "objetivo_hora", "base",
    "mi_vida", "mi_oro", "mi_nivel", "rival_vida", "rival_nivel", "pregunta", "respuesta",
    "orden_pick", "objetivo_en", "rival_base", "muere_aliado", "torre", "item_rival", "runa", "oro_equipo"];
  const PREGUNTA = { pregunta_texto: { type: "string" }, opciones: { type: "array", items: { type: "string" } } };
  const ESQUEMA = {
    type: "object", additionalProperties: false, required: ["acciones", "respuesta", "pregunta_texto", "opciones", "aprendidos"],
    properties: Object.assign({
      acciones: { type: "array", items: { type: "object", additionalProperties: false, required: ["tipo", "campeon", "rol", "lado", "valor", "texto"],
        properties: {
          tipo: { type: "string", enum: TIPOS },
          campeon: { type: ["string", "null"] }, rol: { type: ["string", "null"], enum: ["b", "j", "m", "a", "s", null] },
          lado: { type: ["string", "null"], enum: ["aliado", "rival", null] }, valor: { type: ["number", "null"] }, texto: { type: ["string", "null"] },
        } } },
      respuesta: { type: "string" },
      aprendidos: { type: "array", items: { type: "object", additionalProperties: false, required: ["expresion", "id"], properties: { expresion: { type: "string" }, id: { type: "string" } } } },
    }, PREGUNTA),
  };
  const ESQ_DECIDIR = { type: "object", additionalProperties: false, required: ["respuesta", "pregunta_texto", "opciones"], properties: Object.assign({ respuesta: { type: "string" } }, PREGUNTA) };

  const ESTILO = `Hablas en español latino, como un coach de Wild Rift al oído: frases cortas, directas, sin saludos ni relleno (máximo 25 palabras). El jugador está jugando: cada palabra cuenta.
Si te falta un dato clave para decidir (vida, oro, si su oleada está empujada, dónde está la jungla…), haz UNA pregunta corta en "pregunta_texto" con 2-4 opciones de una o dos palabras en "opciones" (ej. "¿Cómo vas de vida?" → ["Llena","Media","Poca"]). Si no hace falta, deja "pregunta_texto" vacío y "opciones" vacío.`;
  let sistemaCache = null;
  function sistema() {
    if (sistemaCache) return sistemaCache;
    const E = window.ESTADISTICAS.campeones;
    const cat = Object.keys(E).filter((id) => window.HAB[id]).sort().map((id) => id + "=" + E[id].n).join(", ");
    sistemaCache = `Eres el asistente de partida de WR Picks para Wild Rift (LoL móvil). El jugador te habla mientras juega; el texto viene de un dictado por voz y puede traer errores ("es real" = Ezreal, "Corky" = Corki, "el AS" = ADC, "Maestro Yi" = Master Yi, "Chogat" = Cho'Gath).
Tu trabajo: (1) convertir lo que dice en ACCIONES para la app, (2) responder tú mismo en "respuesta" si comenta algo o pregunta algo que no es una de las preguntas de la app.
${ESTILO}

Acciones (campos sin usar en null). campeon = id del catálogo. rol: b=top/barón, j=jungla, m=mid, a=ADC/tirador, s=soporte.
- Draft: aliado(campeon, rol, lado="aliado") | rival(campeon, rol si lo dice; también para corregir la línea de un rival ya anotado) | yo(campeon, rol): "yo elijo/soy X" | mi_rol(rol): "me tocó top" | orden_pick(texto = primero|medio|ultimo): cuándo elige | ban(campeon) | quitar(campeon).
- Partida: inicio (empezó la partida, reloj en 0:00) | reloj(valor = segundos del reloj del juego) | nueva (otra partida o remake) | fin(texto "gane"/"perdi").
- RETRASO: el jugador cuenta las cosas tarde. En hechizo_rival, ulti_rival, muere_rival, muere_aliado y rival_base pon en "valor" los segundos que pasaron si los dice ("hace 30 segundos" = 30, "hace rato" = 25); si no, null (la app asume unos segundos).
- hechizo_rival(campeon, o rol="j" si dice "la jungla", texto = Flash|Ignite|Ghost|Exhaust|Barrier|Heal|Cleanse|Teleport|Smite): un rival lo GASTÓ (de cualquier línea). hechizo_rival_listo: lo tiene de nuevo. hechizo_mio(texto): gasté el mío.
- ulti_rival(campeon): gastó la ulti. ulti_rival_lista(campeon). ulti_mia: gasté la mía. ulti_mia_lista.
- muere_rival(campeon o rol): murió un rival. muere_aliado(campeon o rol): murió un aliado ("Lux mató a nuestro mid" = muere_aliado rol m). muero: yo morí (campeon = quien me mató). rival_base(campeon): el rival se fue a base.
- torre(lado = aliado si la tumbamos nosotros / rival si nos la tumbaron). item_rival(campeon, texto = nombre del objeto en inglés de Wild Rift, ej. "Trinity Force"): ya lo completó. runa(campeon, texto = runa clave). oro_equipo(texto = arriba|parejo|abajo, valor = diferencia si la dice). volvio(campeon): reapareció/volvió a la línea. falta(campeon): no se le ve.
- visto(campeon o rol "j" si dice "la jungla", texto = arriba|abajo|medio|mi_linea): dónde se le vio.
- objetivo(texto = dragon|heraldo|baron|anciano, lado = aliado si lo tomamos / rival si ellos): se tomó un objetivo. objetivo_hora(texto, valor = segundos del reloj en que aparece) | objetivo_en(texto, valor = segundos que faltan): "el dragón aparece en 2:30" = objetivo_en dragon 150. reloj(valor): "el tiempo va en 12 30" = 750.
- base: voy a base. mi_vida(valor 0..1) | mi_oro(valor) | mi_nivel(valor) | rival_vida(campeon, valor 0..1) | rival_nivel(campeon, valor).
- pregunta(texto = pelea|compra|objetivo|que_hago|plan, campeon si pregunta por alguien): una de las preguntas de la app; la app calcula con su simulador y después tú das la decisión final. Para cualquier otra pregunta NO uses esta acción: contéstala tú en "respuesta".
- respuesta(texto = la opción elegida, tal como aparece en las opciones o si|no|no se): contesta la PRIMERA pregunta pendiente de la app.

La app guía por fases (draft → partida → fin) y tiene su propia lista de preguntas pendientes (las ves en el estado). Tu pregunta en "pregunta_texto" debe aportar algo que la app no pregunta ya; no repitas sus preguntas. En el draft, si el jugador aún no elige, recomienda entre los "Recomendados por el simulador" (puedes razonar sobre ellos) y deja que la app muestre los botones.

Reglas: una acción por cada dato. "Mi equipo …" = aliados; "equipo contrario/rivales/ellos …" = rivales. Si un nombre no está en el catálogo, elige el más parecido por sonido. Si solo eran datos, "respuesta" puede ser vacía (la app confirma). En "aprendidos" pon cada expresión del texto que NO es el nombre exacto y que tradujiste a un campeón (ej. {"expresion":"maestro yi","id":"masteryi"}).

Catálogo (id=Nombre): ${cat}`;
    return sistemaCache;
  }
  const SIS_DECIDIR = `Eres el coach de Wild Rift de WR Picks. Recibes el estado de la partida, la pregunta del jugador y lo que calculó el simulador de la app (duelos con vida, niveles, objetos y hechizos). Da la decisión final: usa los números del simulador como base y ajústalos con lo que sabes del juego (oleadas, visión, jungla, objetivos, enfriamientos). Si el simulador dice que no, no lo contradigas sin una razón clara.
${ESTILO}`;

  // interpretar(texto, alternativas, estadoTexto) → { acciones, respuesta, pregunta_texto, opciones, aprendidos }
  async function interpretar(texto, alternativas, estado) {
    const alt = (alternativas || []).filter((a) => a && a !== texto).slice(0, 3);
    const contenido = `Estado actual:\n${estado}\n\nEl jugador dijo: "${texto}"` + (alt.length ? `\n(Otras transcripciones posibles: ${alt.map((a) => `"${a}"`).join(", ")})` : "");
    const out = await llamar(sistema(), contenido, ESQUEMA, 2000);
    const E = window.ESTADISTICAS.campeones;
    out.acciones = (out.acciones || []).filter((a) => TIPOS.includes(a.tipo) && (!a.campeon || E[a.campeon]));
    for (const ap of out.aprendidos || []) if (E[ap.id]) window.BUSCAR.agregarApodo(ap.id, ap.expresion);
    out.opciones = (out.opciones || []).filter(Boolean).slice(0, 4);
    return out;
  }
  // decidir(pregunta, calculoDelMotor, estadoTexto, frase) → { respuesta, pregunta_texto, opciones }
  async function decidir(pregunta, motor, estado, frase) {
    const contenido = `Estado actual:\n${estado}\n\nEl jugador preguntó: "${frase}" (tipo: ${pregunta})\nCálculo del simulador de la app: ${motor || "sin cálculo"}`;
    const out = await llamar(SIS_DECIDIR, contenido, ESQ_DECIDIR, 1500);
    out.opciones = (out.opciones || []).filter(Boolean).slice(0, 4);
    return out;
  }
  async function probar() {
    const r = await interpretar("mi equipo Soraka soporte", [], "Partida sin empezar.");
    return r.acciones.length > 0;
  }
  window.CLAUDE = { cfg, guardarCfg, interpretar, decidir, probar, activo: () => !!cfg().key, principal: () => !!cfg().key && cfg().siempre !== false };
})();
