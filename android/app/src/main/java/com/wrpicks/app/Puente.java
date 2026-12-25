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
import java.util.Locale;

/**
 * Puente entre la web y Android (window.AndroidWR): reconocimiento de voz, voz hablada,
 * vibración, la burbuja flotante y el autollenado desde la captura que TÚ tomas (nunca lee el juego ni su memoria).
 */
public class Puente {
    public interface Aviso { void aviso(String texto); }
    public interface Globo { void globo(String texto, String[][] filas, int segundos); }
    public interface Bandera { void cambio(boolean on); }
    public interface Texto { void cambio(String t); }
    public interface Lista { void cambio(String[] t); }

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
    public Lista alLetrero;
    private void mic(final boolean on) { if (alMic != null) main.post(() -> alMic.cambio(on)); }

    public Puente(Context ctx, WebView web, Activity act) {
        this.ctx = ctx;
        this.web = web;
        this.act = act;
        synchronized (TODOS) { TODOS.add(new java.lang.ref.WeakReference<>(this)); }
    }

    // todas las webs abiertas (la app y el panel de la burbuja), para avisos que van a las dos
    private static final ArrayList<java.lang.ref.WeakReference<Puente>> TODOS = new ArrayList<>();
    static void aTodos(String codigo) {
        synchronized (TODOS) {
            for (int i = TODOS.size() - 1; i >= 0; i--) { Puente p = TODOS.get(i).get(); if (p == null) TODOS.remove(i); else p.js(codigo); }
        }
    }

    /** Lectura en vivo del draft: pide a Android permiso para grabar la pantalla (o la apaga). */
    @JavascriptInterface
    public void enVivo(final boolean on) {
        main.post(() -> {
            if (!on) { BurbujaService.apagarVivo(); EnVivo.avisar(false, null); return; }
            if (EnVivo.activo) { EnVivo.avisar(true, null); return; }
            // la lectura en vivo trabaja con la burbuja (sus resultados llegan al panel sobre el juego)
            if (Build.VERSION.SDK_INT >= 23 && !Settings.canDrawOverlays(ctx)) { burbuja(true); return; }
            if (Build.VERSION.SDK_INT >= 33 && act != null && ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                act.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 10);
            try {
                Intent i = new Intent(ctx, PermisoPantalla.class);
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(i);
                js("window.ASISTENTE && window.ASISTENTE.avisoNativo && window.ASISTENTE.avisoNativo('Acepta el aviso de Android (pantalla completa o solo Wild Rift). Luego abre Wild Rift: en la selección el draft se llena solo.')");
            } catch (Exception e) { EnVivo.avisar(false, "No se pudo pedir el permiso: " + e.getMessage()); }
        });
    }

    @JavascriptInterface
    public boolean enVivoActivo() { return EnVivo.activo; }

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
    public void escuchar(final String idioma) { reintentos = 0; iniciar(idioma, false); }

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
        main.post(() -> { try { if (rec != null) rec.stopListening(); } catch (Exception e) { } });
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

    // ---------- actualizaciones de la app (como una app normal: avisa, descarga e instala) ----------
    @JavascriptInterface
    public int versionApp() {
        try { return (int) ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionCode; } catch (Exception e) { return 0; }
    }

    /** Lee version.json de la última publicación y se lo pasa a la web (window.WR_ACT.resultado). */
    @JavascriptInterface
    public void buscarActualizacion(final String url) {
        new Thread(() -> {
            String r = null;
            try {
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url + "?t=" + System.currentTimeMillis()).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(10000); c.setUseCaches(false);
                try (java.io.InputStream in = c.getInputStream()) {
                    java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[4096]; int n;
                    while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
                    r = b.toString("UTF-8");
                }
                c.disconnect();
            } catch (Exception e) { r = null; }
            js("window.WR_ACT && window.WR_ACT.resultado(" + (r == null ? "null" : JSONObject.quote(r)) + ")");
        }).start();
    }

    private long descarga = -1;

    /** Descarga el APK nuevo y abre el instalador de Android (tú confirmas con "Actualizar"). */
    @JavascriptInterface
    public void actualizar(final String url) {
        main.post(() -> {
            try {
                if (Build.VERSION.SDK_INT >= 26 && !ctx.getPackageManager().canRequestPackageInstalls()) {
                    Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    ctx.startActivity(i);
                    js("window.WR_ACT && window.WR_ACT.estado('Activa \"Permitir de esta fuente\" para WR Picks, vuelve y toca Actualizar otra vez.')");
                    return;
                }
                java.io.File dir = ctx.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS);
                java.io.File f = new java.io.File(dir, "wr-picks.apk");
                if (f.exists()) f.delete();
                final android.app.DownloadManager dm = (android.app.DownloadManager) ctx.getSystemService(Context.DOWNLOAD_SERVICE);
                android.app.DownloadManager.Request q = new android.app.DownloadManager.Request(Uri.parse(url));
                q.setTitle("WR Picks: actualización");
                q.setMimeType("application/vnd.android.package-archive");
                q.setDestinationUri(Uri.fromFile(f));
                q.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE);
                descarga = dm.enqueue(q);
                js("window.WR_ACT && window.WR_ACT.estado('Descargando… 0%')");
                seguirDescarga(dm, descarga);
            } catch (Exception e) {
                js("window.WR_ACT && window.WR_ACT.estado(" + JSONObject.quote("No se pudo descargar: " + e.getMessage()) + ")");
            }
        });
    }

    private void seguirDescarga(final android.app.DownloadManager dm, final long id) {
        main.postDelayed(() -> {
            if (id != descarga) return;
            try (android.database.Cursor cur = dm.query(new android.app.DownloadManager.Query().setFilterById(id))) {
                if (cur == null || !cur.moveToFirst()) { js("window.WR_ACT && window.WR_ACT.estado('Descarga cancelada.')"); return; }
                int st = cur.getInt(cur.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_STATUS));
                long hecho = cur.getLong(cur.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                long total = cur.getLong(cur.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                if (st == android.app.DownloadManager.STATUS_SUCCESSFUL) {
                    Uri u = dm.getUriForDownloadedFile(id);
                    Intent i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(u, "application/vnd.android.package-archive");
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    ctx.startActivity(i);
                    js("window.WR_ACT && window.WR_ACT.estado('Listo: toca Actualizar en la ventana de Android.')");
                    return;
                }
                if (st == android.app.DownloadManager.STATUS_FAILED) { js("window.WR_ACT && window.WR_ACT.estado('La descarga falló. Revisa tu internet y vuelve a tocar Actualizar.')"); return; }
                if (total > 0) js("window.WR_ACT && window.WR_ACT.estado('Descargando… " + (hecho * 100 / total) + "%')");
            } catch (Exception e) {
                js("window.WR_ACT && window.WR_ACT.estado(" + JSONObject.quote("Error: " + e.getMessage()) + ")");
                return;
            }
            seguirDescarga(dm, id);
        }, 700);
    }

    /** Vibración corta, sin marcar la burbuja (para cada mensaje). */
    @JavascriptInterface
    public void vibrar(final int ms) {
        main.post(() -> {
            try {
                Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
                if (v == null) return;
                if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(Math.max(20, Math.min(400, ms)), VibrationEffect.DEFAULT_AMPLITUDE));
                else v.vibrate(Math.max(20, Math.min(400, ms)));
            } catch (Exception e) { }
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

    /** Tamaño de la ventana de la burbuja: 0 chica, 1 mediana, 2 grande (se recuerda). */
    @JavascriptInterface
    public void tamPanel(final int n) {
        // elegir un tamaño borra el que hayas arrastrado con la esquina de la ventana
        ctx.getSharedPreferences("burbuja", Context.MODE_PRIVATE).edit().putInt("tam", Math.max(0, Math.min(2, n)))
            .remove("w_h").remove("h_h").remove("w_v").remove("h_v").apply();
        main.post(BurbujaService::ajustes);
    }

    /** Burbuja lateral: en reposo se esconde a medias en el borde de la pantalla (se recuerda). */
    @JavascriptInterface
    public void burbujaLateral(final boolean on) {
        ctx.getSharedPreferences("burbuja", Context.MODE_PRIVATE).edit().putBoolean("lateral", on).apply();
        main.post(BurbujaService::ajustes);
    }

    @JavascriptInterface
    public void escuchaFin() { mic(false); }

    /** Abre una página externa (builds de los top) en el navegador del teléfono, sin salir de la app ni del panel. */
    @JavascriptInterface
    public void abrirWeb(final String url) {
        if (url == null || !url.startsWith("https://")) return;
        try { Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); ctx.startActivity(i); } catch (Exception e) { }
    }

    /** El letrero sabe dibujar íconos de objetos: {o:icono} dentro del texto. */
    @JavascriptInterface
    public boolean letreroIconos() { return true; }

    /** El letrero también sabe dibujar runas y hechizos: {o:r/icono}. */
    @JavascriptInterface
    public boolean letreroRunas() { return true; }

    /** Letrero junto a la burbuja: consejos que van rotando (lista vacía = apagado). */
    @JavascriptInterface
    public void letrero(final String json) {
        if (alLetrero == null) return;
        ArrayList<String> l = new ArrayList<>();
        try { JSONArray a = new JSONArray(json); for (int i = 0; i < a.length(); i++) l.add(a.getString(i)); } catch (Exception e) { }
        final String[] t = l.toArray(new String[0]);
        main.post(() -> alLetrero.cambio(t));
    }

    @JavascriptInterface
    public boolean burbujaActiva() { return BurbujaService.activa; }

    /** Autollenar: lee la captura más reciente de tu galería (la tomas tú) y la pasa a la web (window.WR_AUTO.resultado). */
    @JavascriptInterface
    public void leerCaptura() {
        if (!Captura.tienePermiso(ctx)) {
            String m;
            if (act != null && Build.VERSION.SDK_INT >= 23) {
                main.post(() -> act.requestPermissions(new String[]{Captura.permiso()}, 9));
                m = "Permite el acceso a tus fotos (elige \"Permitir todo\" para que vea las capturas nuevas) y vuelve a tocar 📷.";
            } else m = "Falta el permiso de fotos: abre WR Picks (la app) y toca 📷 una vez.";
            try { js("window.WR_AUTO && window.WR_AUTO.resultado(" + JSONObject.quote(new JSONObject().put("error", m).toString()) + ")"); } catch (Exception e) { }
            return;
        }
        new Thread(() -> {
            String r = Captura.leer(ctx, BurbujaService.activa ? BurbujaService.tapa() : null);
            js("window.WR_AUTO && window.WR_AUTO.resultado(" + JSONObject.quote(r) + ")");
        }).start();
    }

    public void cerrar() {
        try { if (rec != null) rec.destroy(); } catch (Exception e) { }
        try { if (tts != null) tts.shutdown(); } catch (Exception e) { }
    }
}
