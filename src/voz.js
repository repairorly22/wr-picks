// Voz del asistente: escuchar (reconocimiento de voz) y hablar (lectura en voz alta).
// En el APK usa el reconocedor y la voz de Android (window.AndroidWR); en Chrome, los del navegador.
(function () {
  "use strict";
  const AND = () => window.AndroidWR;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let pendiente = null, parcial = null, rec = null;

  const disponible = () => !!(AND() && AND().escuchar) || !!SR;

  // escuchar(): Promise<{ texto, alternativas: [..] }>; onParcial(texto) mientras hablas
  // opc.gramatica: lista de palabras permitidas (reconocimiento propio): mejora mucho los nombres de campeones
  function escuchar(onParcial, opc) {
    parar();
    parcial = onParcial || null;
    return new Promise((ok, mal) => {
      pendiente = { ok, mal };
      if (AND() && AND().escuchar) {
        const yo = pendiente;
        // si el reconocimiento no contesta, no te quedes esperando
        setTimeout(() => { if (pendiente === yo) { parar(); fin(null, "No te escuché: el reconocimiento de voz no respondió."); } }, 20000);
        let motor = "local";
        try { motor = (JSON.parse(localStorage.getItem("wr-asis") || "{}").motorVoz) || "local"; } catch (e) {}
        try {
          if (opc && opc.gramatica && AND().escucharG) AND().escucharG("es-MX", motor, JSON.stringify(opc.gramatica));
          else if (AND().escucharCon) AND().escucharCon("es-MX", motor);
          else AND().escuchar("es-MX");
        } catch (e) { fin(null, e.message); }
        return;
      }
      if (!SR) return fin(null, "Este navegador no tiene reconocimiento de voz. Usa Chrome o escribe el mensaje.");
      rec = new SR();
      rec.lang = "es-419"; rec.interimResults = true; rec.maxAlternatives = 5; rec.continuous = false;
      let final = null;
      rec.onresult = (ev) => {
        const r = ev.results[ev.results.length - 1];
        if (r.isFinal) final = { texto: r[0].transcript, alternativas: Array.from(r).map((a) => a.transcript) };
        else if (parcial) parcial(r[0].transcript);
      };
      rec.onerror = (ev) => { if (ev.error !== "no-speech" && ev.error !== "aborted") fin(null, ev.error === "not-allowed" ? "Permite el micrófono para usar la voz." : "Error de voz: " + ev.error); };
      rec.onend = () => fin(final, final ? null : "No te escuché. Toca el micrófono y vuelve a intentar.");
      try { rec.start(); } catch (e) { fin(null, e.message); }
    });
  }
  function parar() { try { if (AND() && AND().detener) AND().detener(); if (rec) rec.stop(); } catch (e) {} }
  function fin(res, err) {
    const p = pendiente; pendiente = null; rec = null;
    if (!p) return;
    if (res && res.texto) p.ok(res); else p.mal(new Error(err || "No te escuché."));
  }
  // llamadas desde Android (MainActivity / BurbujaService)
  window.VOZ_ANDROID = {
    resultado: (json) => { try { const r = JSON.parse(json); fin({ texto: r[0] || "", alternativas: r }, null); } catch (e) { fin(null, "Error de voz"); } },
    parcial: (t) => { if (parcial) parcial(t); },
    error: (m) => fin(null, m),
    aviso: (m) => { try { if (window.ASISTENTE && window.ASISTENTE.avisoNativo) window.ASISTENTE.avisoNativo(m); } catch (e) {} },
  };

  // hablar en voz alta (si está activado)
  let vozEs = null;
  function hablar(texto) {
    if (!texto) return;
    if (AND() && AND().hablar) { try { AND().hablar(texto); } catch (e) {} return; }
    if (!window.speechSynthesis) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(texto);
      if (!vozEs) vozEs = speechSynthesis.getVoices().find((v) => /^es(-|_)(419|MX|US|AR|CO)/i.test(v.lang)) || speechSynthesis.getVoices().find((v) => /^es/i.test(v.lang)) || null;
      if (vozEs) u.voice = vozEs;
      u.lang = vozEs ? vozEs.lang : "es-MX"; u.rate = 1.1;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { vozEs = null; };

  window.VOZ = { escuchar, parar, hablar, disponible };
})();
