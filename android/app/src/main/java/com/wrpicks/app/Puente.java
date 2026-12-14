package com.wrpicks.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;

import org.vosk.Recognizer;

import org.vosk.android.SpeechService;
import java.util.Locale;

/**
 * Puente entre la web y Android (window.AndroidWR): reconocimiento de voz, voz hablada,
 * vibración y la burbuja flotante. No lee la pantalla ni el juego: solo el micrófono cuando tocas.
 */
public class Puente {
    public interface Aviso { void aviso(String texto); }
    public interface Globo { void globo(String texto, String[][] filas, int segundos); }
    public interface Bandera { void cambio(boolean on); }
    public interface Texto { void cambio(String t); }

    private final Context ctx;
    private final WebView web;
    private final Activity act; // null en la burbuja
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer rec;
    private TextToSpeech tts;
    private boolean ttsListo = false;
    private String ttsPendiente = null;
    public Aviso alAvisar;
    public Globo alGlobo;
    public Bandera alMic, alPanel;
    public Texto alSemaforo;
    private void mic(final boolean on) { if (alMic != null) main.post(() -> alMic.cambio(on)); }

    public Puente(Context ctx, WebView web, Activity act) {
        this.ctx = ctx;
        this.web = web;
        this.act = act;
    }

    private void js(final String codigo) {
        main.post(() -> { try { web.evaluateJavascript(codigo, null); } catch (Exception e) { } });
    }
    private void error(String m) { mic(false); js("window.VOZ_ANDROID && window.VOZ_ANDROID.error(" + JSONObject.quote(m) + ")"); }

    private boolean tieneMic() {
        return Build.VERSION.SDK_INT < 23 || ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    private String parcial = "";
    private int reintentos = 0;

    @JavascriptInterface
    public void escuchar(final String idioma) { escucharCon(idioma, "local"); }

    /** motor: "local" (Vosk, en el teléfono; funciona con el juego en pantalla) o "google". */
    @JavascriptInterface
    public void escucharCon(final String idioma, final String motor) { escucharG(idioma, motor, null); }

    /** Igual, con una lista cerrada de palabras (JSON) para el reconocimiento propio. */
    @JavascriptInterface
    public void escucharG(final String idioma, final String motor, final String gramatica) {
        reintentos = 0;
        if (!tieneMic()) { iniciar(idioma, false); return; } // pide el permiso por el camino de siempre
        if ("google".equals(motor)) { iniciar(idioma, false); return; }
        main.post(() -> { try { if (tts != null) tts.stop(); } catch (Exception e) { } });
        mic(true);
        VozLocal.preparar(ctx, (modelo, err) -> {
            if (modelo == null) {
                js("window.VOZ_ANDROID && window.VOZ_ANDROID.aviso && window.VOZ_ANDROID.aviso(" + JSONObject.quote(err + " Uso el de Google.") + ")");
                iniciar(idioma, false);
                return;
            }
            escucharLocal(modelo, gramatica);
        });
    }

    @JavascriptInterface
    public boolean vozLocalLista() { return VozLocal.lista(); }

    // ---- reconocimiento propio (Vosk) ----
    private SpeechService ss;
    private Recognizer recLocal;
    private boolean finLocal;

    private void pararLocal() {
        try { if (ss != null) { ss.stop(); ss.shutdown(); } } catch (Exception e) { }
        try { if (recLocal != null) recLocal.close(); } catch (Exception e) { }
        ss = null; recLocal = null;
    }

    private static ArrayList<String> textos(String json) {
        ArrayList<String> l = new ArrayList<>();
        try {
            JSONObject o = new JSONObject(json);
            JSONArray alt = o.optJSONArray("alternatives");
            if (alt != null) for (int k = 0; k < alt.length(); k++) { String t = alt.getJSONObject(k).optString("text", "").trim(); if (!t.isEmpty() && !l.contains(t)) l.add(t); }
            String t = o.optString("text", "").trim();
            if (!t.isEmpty() && !l.contains(t)) l.add(0, t);
        } catch (Exception e) { }
        return l;
    }

    private void escucharLocal(final org.vosk.Model modelo, final String gramatica) {
        main.post(() -> {
            pararLocal();
            finLocal = false; parcial = "";
            try {
                recLocal = gramatica == null || gramatica.isEmpty() ? new Recognizer(modelo, 16000f) : new Recognizer(modelo, 16000f, gramatica);
                recLocal.setMaxAlternatives(5);
                ss = new SpeechService(recLocal, 16000f);
                ss.startListening(new org.vosk.android.RecognitionListener() {
                    private void terminar(ArrayList<String> l, String err) {
                        if (finLocal) return; finLocal = true;
                        main.post(Puente.this::pararLocal);
                        if (l != null && !l.isEmpty()) entregar(l);
                        else if (!parcial.isEmpty()) { ArrayList<String> p = new ArrayList<>(); p.add(parcial); entregar(p); }
                        else error(err);
                    }
                    public void onPartialResult(String h) {
                        try { String t = new JSONObject(h).optString("partial", "").trim(); if (!t.isEmpty()) { parcial = t; js("window.VOZ_ANDROID && window.VOZ_ANDROID.parcial(" + JSONObject.quote(t) + ")"); } } catch (Exception e) { }
                    }
                    public void onResult(String h) { ArrayList<String> l = textos(h); if (!l.isEmpty()) terminar(l, null); }
                    public void onFinalResult(String h) { terminar(textos(h), "No te escuché. Toca la burbuja y habla apenas se ponga roja."); }
                    public void onError(Exception e) { terminar(null, "Error del micrófono: " + e.getMessage()); }
                    public void onTimeout() { terminar(null, "No te escuché. Toca la burbuja y habla apenas se ponga roja."); }
                }, 12000); // corta solo al callarte; tocar la burbuja otra vez termina antes
                mic(true);
            } catch (Exception e) {
                pararLocal();
                error("No se pudo abrir el micrófono: " + e.getMessage());
            }
        });
    }

    // códigos de error que suelen ser del servicio de Google (no tuyos): se reintenta una vez con un reconocedor nuevo
    private static boolean errorServicio(int c) { return c == 4 || c == 5 || c == 8 || c == 11 || c == 10; }

    private void entregar(ArrayList<String> l) {
        mic(false);
        JSONArray a = new JSONArray();
        if (l != null) for (String s : l) a.put(s);
        js("window.VOZ_ANDROID && window.VOZ_ANDROID.resultado(" + JSONObject.quote(a.toString()) + ")");
    }

    private void iniciar(final String idioma, final boolean enDispositivo) {
        if (!tieneMic()) {
            if (act != null && Build.VERSION.SDK_INT >= 23) {
                main.post(() -> act.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 7));
                error("Permite el micrófono y vuelve a tocar.");
            } else error("Falta el permiso de micrófono: abre WR Picks y toca el micrófono una vez.");
            return;
        }
        main.post(() -> {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(ctx)) { error("Este teléfono no tiene reconocimiento de voz (instala o actualiza la app de Google)."); return; }
                try { if (tts != null) tts.stop(); } catch (Exception e) { }
                if (rec != null) { try { rec.cancel(); } catch (Exception e) { } rec.destroy(); rec = null; }
                parcial = "";
                boolean local = enDispositivo && Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(ctx);
                rec = local ? SpeechRecognizer.createOnDeviceSpeechRecognizer(ctx) : SpeechRecognizer.createSpeechRecognizer(ctx);
                rec.setRecognitionListener(new RecognitionListener() {
                    boolean fin = false;
                    public void onReadyForSpeech(Bundle b) { }
                    public void onBeginningOfSpeech() { }
                    public void onRmsChanged(float v) { }
                    public void onBufferReceived(byte[] b) { }
                    public void onEndOfSpeech() { }
                    public void onEvent(int t, Bundle b) { }
                    public void onError(int codigo) {
                        if (fin) return; fin = true;
                        // si alcanzó a oír algo, eso vale como respuesta
                        if (!parcial.isEmpty()) { ArrayList<String> l = new ArrayList<>(); l.add(parcial); entregar(l); return; }
                        if (errorServicio(codigo) && reintentos < 2) {
                            reintentos++;
                            js("window.VOZ_ANDROID && window.VOZ_ANDROID.parcial && window.VOZ_ANDROID.parcial('…')");
                            main.postDelayed(() -> iniciar(idioma, reintentos == 2), 350);
                            return;
                        }
                        String m = codigo == SpeechRecognizer.ERROR_NO_MATCH || codigo == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ? "No te escuché. Toca la burbuja y habla apenas se ponga roja."
                            : codigo == SpeechRecognizer.ERROR_NETWORK || codigo == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ? "Sin conexión para reconocer la voz."
                            : codigo == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "Falta el permiso de micrófono."
                            : errorServicio(codigo) ? "El reconocimiento de voz de Google falló (" + codigo + "). Vuelve a tocar; si sigue, actualiza la app de Google."
                            : "Error de voz (" + codigo + ").";
                        error(m);
                    }
                    public void onResults(Bundle b) {
                        if (fin) return; fin = true;
                        ArrayList<String> l = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if ((l == null || l.isEmpty() || l.get(0).trim().isEmpty()) && !parcial.isEmpty()) { l = new ArrayList<>(); l.add(parcial); }
                        entregar(l);
                    }
                    public void onPartialResults(Bundle b) {
                        ArrayList<String> l = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        if (l != null && !l.isEmpty() && !l.get(0).trim().isEmpty()) parcial = l.get(0);
                        if (l != null && !l.isEmpty()) js("window.VOZ_ANDROID && window.VOZ_ANDROID.parcial(" + JSONObject.quote(l.get(0)) + ")");
                    }
                });
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, idioma == null || idioma.isEmpty() ? "es-MX" : idioma);
                i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
                i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, ctx.getPackageName());
                // da tiempo a terminar la frase (en juego uno habla entrecortado)
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L);
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L);
                i.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 1500L);
                rec.startListening(i);
                mic(true);
            } catch (Exception e) { error("Error de voz: " + e.getMessage()); }
        });
    }

    @JavascriptInterface
    public void detener() {
        main.post(() -> {
            try { if (rec != null) rec.stopListening(); } catch (Exception e) { }
            try { if (ss != null) ss.stop(); } catch (Exception e) { } // da el resultado de lo oído hasta ahora
        });
    }

    @JavascriptInterface
    public void hablar(final String texto) {
        main.post(() -> {
            if (tts == null) {
                ttsPendiente = texto;
                tts = new TextToSpeech(ctx, st -> {
                    ttsListo = st == TextToSpeech.SUCCESS;
                    if (ttsListo) {
                        tts.setLanguage(new Locale("es", "MX"));
                        tts.setSpeechRate(1.1f);
                        if (ttsPendiente != null) tts.speak(ttsPendiente, TextToSpeech.QUEUE_FLUSH, null, "wr");
                        ttsPendiente = null;
                    }
                });
            } else if (ttsListo) tts.speak(texto, TextToSpeech.QUEUE_FLUSH, null, "wr");
        });
    }

    @JavascriptInterface
    public void aviso(final String texto) {
        main.post(() -> {
            try {
                Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null) {
                    if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(80, VibrationEffect.DEFAULT_AMPLITUDE));
                    else v.vibrate(80);
                }
            } catch (Exception e) { }
            if (alAvisar != null) alAvisar.aviso(texto);
        });
    }

    /** Activa o quita la burbuja flotante (pide los permisos que falten). */
    @JavascriptInterface
    public void burbuja(final boolean on) {
        main.post(() -> {
            if (!on) { ctx.stopService(new Intent(ctx, BurbujaService.class)); return; }
            if (act == null) return;
            if (Build.VERSION.SDK_INT >= 23 && !Settings.canDrawOverlays(ctx)) {
                try { act.startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + ctx.getPackageName()))); } catch (Exception e) { }
                js("window.ASISTENTE && window.ASISTENTE.avisoNativo && window.ASISTENTE.avisoNativo('Activa \"Mostrar sobre otras apps\" para WR Picks y vuelve a tocar el botón.')");
                return;
            }
            ArrayList<String> faltan = new ArrayList<>();
            if (!tieneMic()) faltan.add(Manifest.permission.RECORD_AUDIO);
            if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) faltan.add(Manifest.permission.POST_NOTIFICATIONS);
            if (!faltan.isEmpty() && Build.VERSION.SDK_INT >= 23) {
                act.requestPermissions(faltan.toArray(new String[0]), 8);
                if (!tieneMic()) { js("window.ASISTENTE && window.ASISTENTE.avisoNativo && window.ASISTENTE.avisoNativo('Permite el micrófono y vuelve a tocar el botón.')"); return; }
            }
            Intent i = new Intent(ctx, BurbujaService.class);
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
            js("window.ASISTENTE && window.ASISTENTE.avisoNativo && window.ASISTENTE.avisoNativo('Burbuja activada: abre Wild Rift y toca la burbuja dorada. Mantenla presionada para hablar.')");
        });
    }

    /** Mensaje (y opciones de respuesta) en el globo junto a la burbuja. Solo hace algo dentro de la burbuja. */
    @JavascriptInterface
    public void globo(final String texto, final String opcionesJson) { globoT(texto, opcionesJson, 0); }

    /** Igual que globo, con una barrita que se vacía en `segundos` (luego la web toma la respuesta por defecto). */
    @JavascriptInterface
    public void globoT(final String texto, final String opcionesJson, final int segundos) {
        if (alGlobo == null) return;
        // lista simple: filas de a 3
        ArrayList<String[]> f = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(opcionesJson);
            for (int k = 0; k < a.length(); k += 3) {
                String[] fila = new String[Math.min(3, a.length() - k)];
                for (int j = 0; j < fila.length; j++) fila[j] = a.getString(k + j);
                f.add(fila);
            }
        } catch (Exception e) { }
        final String[][] filas = f.toArray(new String[0][]);
        main.post(() -> alGlobo.globo(texto, filas, segundos));
    }

    /** Globo con filas e imágenes: imgsJson = { "texto del botón": "url de la imagen" }. */
    @JavascriptInterface
    public void globoI(final String texto, final String filasJson, final int segundos, final String imgsJson) {
        try {
            JSONObject o = new JSONObject(imgsJson);
            java.util.HashMap<String, String> m = new java.util.HashMap<>();
            java.util.Iterator<String> it = o.keys();
            while (it.hasNext()) { String k = it.next(); m.put(k, o.getString(k)); }
            imagenes = m;
        } catch (Exception e) { imagenes = new java.util.HashMap<>(); }
        globoF(texto, filasJson, segundos);
    }
    public java.util.Map<String, String> imagenes = new java.util.HashMap<>();

    /** Globo con las opciones ya repartidas en filas (casillas del draft, botón de micrófono…). */
    @JavascriptInterface
    public void globoF(final String texto, final String filasJson, final int segundos) {
        if (alGlobo == null) return;
        ArrayList<String[]> f = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(filasJson);
            for (int k = 0; k < a.length(); k++) {
                JSONArray r = a.getJSONArray(k);
                if (r.length() == 0) continue;
                String[] fila = new String[r.length()];
                for (int j = 0; j < r.length(); j++) fila[j] = r.getString(j);
                f.add(fila);
            }
        } catch (Exception e) { }
        final String[][] filas = f.toArray(new String[0][]);
        main.post(() -> alGlobo.globo(texto, filas, segundos));
    }

    /** Color del semáforo de pelea en el borde de la burbuja (verde, amarillo, rojo, gris, ninguno). */
    @JavascriptInterface
    public void semaforo(final String color) { if (alSemaforo != null) main.post(() -> alSemaforo.cambio(color)); }

    /** Abre o cierra el panel completo de la burbuja. */
    @JavascriptInterface
    public void panel(final boolean ver) { if (alPanel != null) main.post(() -> alPanel.cambio(ver)); }

    @JavascriptInterface
    public void escuchaFin() { mic(false); }

    @JavascriptInterface
    public boolean burbujaActiva() { return BurbujaService.activa; }

    public void cerrar() {
        pararLocal();
        try { if (rec != null) rec.destroy(); } catch (Exception e) { }
        try { if (tts != null) tts.shutdown(); } catch (Exception e) { }
    }
}
