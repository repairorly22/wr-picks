// Claude como intérprete del asistente de partida: convierte lo que dices (aunque el dictado lo escriba mal)
// en acciones concretas, y responde preguntas abiertas. Usa el SDK oficial de Anthropic cargado desde esm.sh.
// La clave de API se guarda SOLO en este teléfono (localStorage "wr-claude"); nunca va en el código.
(function () {
  "use strict";
  const CLAVE = "wr-claude";
  const cfg = () => { try { return Object.assign({ key: "", modelo: "claude-opus-5-5", siempre: false }, JSON.parse(localStorage.getItem(CLAVE) || "{}")); } catch (e) { return { key: "", modelo: "claude-opus-5-5", siempre: false }; } };
  const guardarCfg = (c) => { try { localStorage.setItem(CLAVE, JSON.stringify(c)); } catch (e) {} };
  let sdk = null, cliente = null, clienteKey = null, sinRespaldo = false;
  async function obtener() {
    const c = cfg();
    if (!c.key) throw new Error("Falta la clave de API de Claude (Ajustes del asistente).");
    if (!sdk) sdk = await import("https://esm.sh/@anthropic-ai/sdk");
    const Anthropic = sdk.default;
    if (!cliente || clienteKey !== c.key) { cliente = new Anthropic({ apiKey: c.key, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 20000 }); clienteKey = c.key; }
    return { cliente, Anthropic, c };
  }

  const TIPOS = ["aliado", "rival", "yo", "mi_rol", "ban", "quitar", "inicio", "reloj", "nueva", "fin",
    "hechizo_rival", "hechizo_rival_listo", "hechizo_mio", "ulti_rival", "ulti_rival_lista", "ulti_mia", "ulti_mia_lista",
    "muere_rival", "muero", "volvio", "falta", "visto", "objetivo", "objetivo_hora", "base",
    "mi_vida", "mi_oro", "mi_nivel", "rival_vida", "rival_nivel", "pregunta", "respuesta"];
  const ESQUEMA = {
    type: "object", additionalProperties: false, required: ["acciones", "respuesta", "aprendidos"],
    properties: {
      acciones: { type: "array", items: { type: "object", additionalProperties: false, required: ["tipo", "campeon", "rol", "lado", "valor", "texto"],
        properties: {
          tipo: { type: "string", enum: TIPOS },
          campeon: { type: ["string", "null"] }, rol: { type: ["string", "null"], enum: ["b", "j", "m", "a", "s", null] },
          lado: { type: ["string", "null"], enum: ["aliado", "rival", null] }, valor: { type: ["number", "null"] }, texto: { type: ["string", "null"] },
        } } },
      respuesta: { type: "string" },
      aprendidos: { type: "array", items: { type: "object", additionalProperties: false, required: ["expresion", "id"], properties: { expresion: { type: "string" }, id: { type: "string" } } } },
    },
  };
  let sistemaCache = null;
  function sistema() {
    if (sistemaCache) return sistemaCache;
    const E = window.ESTADISTICAS.campeones;
    const cat = Object.keys(E).filter((id) => window.HAB[id]).sort().map((id) => id + "=" + E[id].n).join(", ");
    sistemaCache = `Eres el intérprete de voz de WR Picks, un asistente para jugar Wild Rift (LoL móvil). El jugador te habla en español mientras juega; el texto viene de un dictado por voz y puede traer errores ("es real" = Ezreal, "Corky" = Corki, "el AS" = ADC, "Maestro Yi" = Master Yi, "Chogat" = Cho'Gath).
Tu trabajo: convertir lo que dice en ACCIONES para la app y, si lo pide, responder en una frase corta.

Acciones (campos sin usar en null). campeon = id del catálogo. rol: b=top/barón, j=jungla, m=mid, a=ADC/tirador, s=soporte.
- Draft: aliado(campeon, rol, lado="aliado") | rival(campeon, rol si lo dice; también para corregir la línea de un rival ya anotado) | yo(campeon, rol): "yo soy/juego X" | mi_rol(rol) | ban(campeon) | quitar(campeon).
- Partida: inicio (empezó la partida, reloj en 0:00) | reloj(valor = segundos del reloj del juego) | nueva (otra partida) | fin(texto "gane"/"perdi").
- hechizo_rival(campeon, texto = Flash|Ignite|Ghost|Exhaust|Barrier|Heal|Cleanse|Teleport|Smite): el rival lo GASTÓ. hechizo_rival_listo: lo tiene de nuevo. hechizo_mio(texto): gasté el mío.
- ulti_rival(campeon): gastó la ulti. ulti_rival_lista(campeon). ulti_mia: gasté la mía. ulti_mia_lista.
- muere_rival(campeon): murió/lo mataron. muero: yo morí (campeon = quien me mató, si lo dice). volvio(campeon): reapareció/volvió a la línea. falta(campeon): no se le ve.
- visto(campeon o rol "j" si dice "la jungla", texto = arriba|abajo|medio|mi_linea): dónde se le vio.
- objetivo(texto = dragon|heraldo|baron|anciano, lado = aliado si lo tomamos / rival si ellos): se tomó un objetivo. objetivo_hora(texto, valor = segundos del reloj en que aparece).
- base: voy a base. mi_vida(valor 0..1) | mi_oro(valor) | mi_nivel(valor) | rival_vida(campeon, valor 0..1) | rival_nivel(campeon, valor).
- pregunta(texto = pelea|compra|objetivo|que_hago|plan|libre): lo que pregunta. Usa "libre" para cualquier otra pregunta y contéstala tú en "respuesta".
- respuesta(texto = si|no|nose|arriba|abajo|u otra opción): contesta la pregunta pendiente de la app.

Reglas: una acción por cada dato. "Mi equipo …" = aliados; "equipo contrario/rivales/ellos …" = rivales. Si un nombre no está en el catálogo, elige el más parecido por sonido. "respuesta": máximo 20 palabras, en español latino, directa; vacía si solo eran datos. En "aprendidos" pon cada expresión del texto que NO es el nombre exacto y que tradujiste a un campeón (ej. {"expresion":"maestro yi","id":"masteryi"}).

Catálogo (id=Nombre): ${cat}`;
    return sistemaCache;
  }
  // interpretar(texto, alternativas, estadoTexto) → { acciones, respuesta, aprendidos }
  async function interpretar(texto, alternativas, estado) {
    const { cliente: cl, Anthropic, c } = await obtener();
    const alt = (alternativas || []).filter((a) => a && a !== texto).slice(0, 3);
    const contenido = `Estado actual:\n${estado}\n\nEl jugador dijo: "${texto}"` + (alt.length ? `\n(Otras transcripciones posibles: ${alt.map((a) => `"${a}"`).join(", ")})` : "");
    let r;
    try {
      const cuerpo = {
        model: c.modelo || "claude-opus-5-5",
        max_tokens: 2000,
        system: [{ type: "text", text: sistema(), cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: contenido }],
        output_config: { effort: "low", format: { type: "json_schema", schema: ESQUEMA } },
      };
      if (/opus|sonnet|fable/.test(cuerpo.model) && !sinRespaldo) {
        // respaldo del servidor: si el modelo rechaza la petición, la responde otro modelo
        try { r = await cl.beta.messages.create(Object.assign({ betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }, cuerpo)); }
        catch (e) { if (!(e instanceof Anthropic.BadRequestError)) throw e; sinRespaldo = true; }
      }
      if (!r) r = await cl.messages.create(cuerpo);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) throw new Error("La clave de API de Claude no es válida.");
      if (e instanceof Anthropic.RateLimitError) throw new Error("Claude está saturado; intenta en unos segundos.");
      if (e instanceof Anthropic.APIConnectionError) throw new Error("Sin conexión con Claude.");
      throw new Error("Claude: " + (e.message || "error"));
    }
    if (r.stop_reason === "refusal") throw new Error("Claude no pudo responder a eso.");
    const txt = r.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    let out;
    try { out = JSON.parse(txt); } catch (e) { throw new Error("Respuesta de Claude incompleta."); }
    const E = window.ESTADISTICAS.campeones;
    out.acciones = (out.acciones || []).filter((a) => TIPOS.includes(a.tipo) && (!a.campeon || E[a.campeon]));
    for (const ap of out.aprendidos || []) if (E[ap.id]) window.BUSCAR.agregarApodo(ap.id, ap.expresion);
    return out;
  }
  async function probar() {
    const r = await interpretar("mi equipo Soraka soporte", [], "Partida sin empezar.");
    return r.acciones.length > 0;
  }
  window.CLAUDE = { cfg, guardarCfg, interpretar, probar, activo: () => !!cfg().key };
})();
