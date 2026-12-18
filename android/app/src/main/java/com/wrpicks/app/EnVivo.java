package com.wrpicks.app;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.graphics.Point;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.view.WindowManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.util.regex.Pattern;

/**
 * Lectura en vivo del draft: con tu permiso, Android le da a la app una imagen de la pantalla cada pocos segundos.
 * Solo se usa en la selección de campeones; en cuanto la pantalla deja de ser la selección (empieza la partida)
 * la grabación se apaga sola. No toca el juego ni su memoria: es lo mismo que tomar capturas seguidas.
 */
final class EnVivo {
    interface Salida { String tapa(); void enviar(String json); }

    static volatile boolean activo = false;
    private static final long CADA = 2500;               // una imagen cada 2,5 s
    private static final long ESPERA_MAX = 20 * 60000L;  // sin draft en 20 min (cola larga): se apaga
    private static final int FIN_DRAFT = 4;              // 4 imágenes seguidas sin draft (unos 10 s): terminó la selección

    /** Avisa a la web (app y burbuja) si la lectura en vivo está prendida, con un mensaje opcional. */
    static void avisar(boolean on, String msg) {
        Puente.aTodos("window.WR_VIVO && window.WR_VIVO.estado(" + on + "," + (msg == null ? "null" : JSONObject.quote(msg)) + ")");
    }

    private final Context ctx;
    private final Salida salida;
    private final Runnable alTerminar;
    private MediaProjection mp;
    private VirtualDisplay vd;
    private ImageReader ir;
    private HandlerThread hilo;
    private Handler h;
    private boolean vioDraft = false, cerrado = false;
    private int sinDraft = 0;
    private long inicio, ultimoEnvio = 0;
    private int[] firmaPrev = null;

    EnVivo(Context ctx, Salida salida, Runnable alTerminar) { this.ctx = ctx; this.salida = salida; this.alTerminar = alTerminar; }

    boolean iniciar(int codigo, Intent datos) {
        try {
            MediaProjectionManager m = (MediaProjectionManager) ctx.getSystemService(Context.MEDIA_PROJECTION_SERVICE);
            mp = m.getMediaProjection(codigo, datos);
            if (mp == null) return false;
            hilo = new HandlerThread("wr-vivo");
            hilo.start();
            h = new Handler(hilo.getLooper());
            mp.registerCallback(new MediaProjection.Callback() {
                @Override public void onStop() { detener("Lectura en vivo apagada."); }
            }, h);
            // el draft siempre se ve en horizontal: la imagen es horizontal y reducida (rápida y liviana)
            Point p = new Point();
            ((WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE)).getDefaultDisplay().getRealSize(p);
            int largo = Math.max(p.x, p.y), corto = Math.min(p.x, p.y);
            float k = Math.min(1f, 1600f / largo);
            int W = Math.round(largo * k) & ~1, H = Math.round(corto * k) & ~1;
            ir = ImageReader.newInstance(W, H, PixelFormat.RGBA_8888, 2);
            vd = mp.createVirtualDisplay("wr-vivo", W, H, ctx.getResources().getDisplayMetrics().densityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, ir.getSurface(), null, h);
            activo = true;
            inicio = System.currentTimeMillis();
            h.postDelayed(paso, 1500);
            avisar(true, "🔴 Lectura en vivo activada: en la selección de campeones el draft se llena solo. Se apaga sola al empezar la partida.");
            return true;
        } catch (Exception e) {
            detener("No se pudo leer la pantalla: " + e.getMessage());
            return false;
        }
    }

    private final Runnable paso = new Runnable() {
        public void run() {
            if (!activo) return;
            try { tic(); } catch (Throwable e) { }
            if (activo && h != null) h.postDelayed(this, CADA);
        }
    };

    private void tic() throws Exception {
        long ahora = System.currentTimeMillis();
        if (!vioDraft && ahora - inicio > ESPERA_MAX) { detener("Lectura en vivo apagada: no apareció la selección de campeones en 20 minutos."); return; }
        Image img = ir.acquireLatestImage();
        if (img == null) return;
        Bitmap bm;
        try { bm = aBitmap(img); } finally { img.close(); }
        JSONArray lineas = Captura.texto(bm, null);
        if (!esDraft(lineas)) {
            bm.recycle();
            // lo que no es la selección no se usa para nada; si ya hubo draft, es que empezó la partida
            if (vioDraft && ++sinDraft >= FIN_DRAFT) detener("Lectura en vivo apagada sola: terminó la selección de campeones. Durante la partida no se lee nada.");
            return;
        }
        sinDraft = 0;
        vioDraft = true;
        // si los costados (equipos y bans) no cambiaron, no hace falta volver a leer todo
        int[] f = firma(bm);
        if (firmaPrev != null && diferencia(f, firmaPrev) < 5 && ahora - ultimoEnvio < 15000) { bm.recycle(); return; }
        firmaPrev = f;
        ultimoEnvio = ahora;
        JSONObject o = new JSONObject();
        o.put("vivo", true);
        String t = salida.tapa();
        if (t != null) o.put("tapa", new JSONArray(t));
        Captura.armar(o, bm, lineas);
        o.put("edad", 0);
        bm.recycle();
        salida.enviar(o.toString());
    }

    // ¿es la selección de campeones? el título de arriba ("…ESTÁ SELECCIONANDO", "¡ELIGE A TU CAMPEÓN!", "FASE DE BLOQUEO")
    // o los rivales sin nombre a la derecha ("Jugador 1…5"); el texto de la burbuja o del letrero no cuenta
    private static final Pattern TITULO = Pattern.compile("SELECCION|ELIGE|BLOQUEO|CONFIRMAR|SELECTING|CHOOSE|PICK|BAN PHASE", Pattern.CASE_INSENSITIVE);
    private static final Pattern RIVAL = Pattern.compile("^\\s*(JUGADOR|PLAYER)\\b", Pattern.CASE_INSENSITIVE);
    static boolean esDraft(JSONArray lineas) {
        int rivales = 0;
        for (int i = 0; i < lineas.length(); i++) {
            JSONObject l = lineas.optJSONObject(i);
            if (l == null) continue;
            String t = l.optString("t");
            double cx = l.optDouble("x") + l.optDouble("w") / 2, cy = l.optDouble("y") + l.optDouble("h") / 2;
            if (cy < 0.14 && cx > 0.3 && cx < 0.7 && TITULO.matcher(t).find()) return true;
            if (cx > 0.72 && RIVAL.matcher(t).find()) rivales++;
        }
        return rivales >= 2;
    }

    private static Bitmap aBitmap(Image img) {
        Image.Plane pl = img.getPlanes()[0];
        ByteBuffer buf = pl.getBuffer();
        int w = img.getWidth(), hh = img.getHeight(), ancho = pl.getRowStride() / pl.getPixelStride();
        Bitmap b = Bitmap.createBitmap(ancho, hh, Bitmap.Config.ARGB_8888);
        b.copyPixelsFromBuffer(buf);
        if (ancho != w) { Bitmap c = Bitmap.createBitmap(b, 0, 0, w, hh); b.recycle(); b = c; }
        return b;
    }

    // huella en grises de los costados (tu equipo con sus bans a la izquierda, los rivales a la derecha); el reloj del centro no cuenta
    private static int[] firma(Bitmap bm) {
        int W = bm.getWidth(), H = bm.getHeight(), cw = Math.round(W * 0.3f);
        int[] res = new int[2 * 12 * 40];
        int i = 0;
        for (int lado = 0; lado < 2; lado++) {
            Bitmap c = Bitmap.createBitmap(bm, lado == 0 ? 0 : W - cw, 0, cw, H);
            Bitmap s = Bitmap.createScaledBitmap(c, 12, 40, true);
            int[] px = new int[12 * 40];
            s.getPixels(px, 0, 12, 0, 0, 12, 40);
            for (int v : px) res[i++] = (((v >> 16) & 255) * 3 + ((v >> 8) & 255) * 6 + (v & 255)) / 10;
            if (c != bm) c.recycle();
            s.recycle();
        }
        return res;
    }

    private static double diferencia(int[] a, int[] b) {
        long s = 0;
        for (int i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
        return s / (double) a.length;
    }

    /** Apaga la grabación (desde la app, la burbuja, Android o al terminar el draft). */
    synchronized void detener(String msg) {
        if (cerrado) return;
        cerrado = true;
        activo = false;
        try { if (vd != null) vd.release(); } catch (Exception e) { }
        try { if (ir != null) ir.close(); } catch (Exception e) { }
        try { if (mp != null) mp.stop(); } catch (Exception e) { }
        try { if (hilo != null) hilo.quitSafely(); } catch (Exception e) { }
        avisar(false, msg);
        if (alTerminar != null) alTerminar.run();
    }
}
