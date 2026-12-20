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
    private static final long CADA = 250;                // en la selección: se mira la pantalla 4 veces por segundo
    private static final long REFRESCO = 2000;           // aunque nada cambie, se relee cada 2 s
    private static final long CADA_ESPERA = 2000;        // mientras esperas la selección (cola): cada 2 s
    private static final long ESPERA_MAX = 20 * 60000L;  // sin draft en 20 min (cola larga): se apaga
    private static final long FIN_DRAFT = 8000;          // 8 s sin ver la selección: terminó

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
    private boolean vioDraft = false, cerrado = false, confirmar = false;
    private long inicio, ultimoEnvio = 0, ultimoDraft = 0;
    private int[] firmaPrev = null;
    private String tapaPrev = null;
    // franjas negras quitadas de la última imagen: x, y, ancho y alto que quedaron, y el tamaño original
    private int cx = 0, cy = 0, cw = 1, ch = 1, fw = 1, fh = 1;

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
            h.postDelayed(paso, 400);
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
            long t0 = System.currentTimeMillis();
            try { tic(); } catch (Throwable e) { }
            // a ritmo fijo: lo que tardó esta vuelta se descuenta de la espera
            long dt = System.currentTimeMillis() - t0;
            if (activo && h != null) h.postDelayed(this, Math.max(30, (vioDraft ? CADA : CADA_ESPERA) - dt));
        }
    };

    private void tic() throws Exception {
        long ahora = System.currentTimeMillis();
        if (!vioDraft && ahora - inicio > ESPERA_MAX) { detener("Lectura en vivo apagada: no apareció la selección de campeones en 20 minutos."); return; }
        Image img = ir.acquireLatestImage();
        if (img == null) return;
        // lo que tapan la burbuja y el panel AHORA (con la imagen recién tomada) y en la vuelta anterior: si el panel
        // se estaba cerrando o moviendo, la imagen pudo salir con él aunque ya no esté
        String tapaAhora = salida.tapa();
        String tapa = unir(tapaAhora, tapaPrev);
        tapaPrev = tapaAhora;
        Bitmap bm;
        try { bm = recortar(aBitmap(img)); } finally { img.close(); }
        // mirar es barato (una huella de 960 puntos); leer el texto y mandar la imagen, no: solo se hace si algo cambió.
        // Basta con que cambie un retrato o un ban (unas pocas celdas) frente a la imagen anterior
        int[] f = firma(bm);
        boolean cambio = firmaPrev == null || cambiadas(f, firmaPrev) >= 3;
        firmaPrev = f;
        // tras un cambio se manda también la imagen siguiente, ya quieta: la web confirma cada campeón en dos imágenes
        if (vioDraft && !cambio && !confirmar && ahora - ultimoEnvio < REFRESCO) {
            bm.recycle();
            if (ahora - ultimoDraft > FIN_DRAFT) ultimoEnvio = 0; // se relee pronto para ver si terminó
            return;
        }
        JSONArray lineas = Captura.texto(bm, null);
        if (!esDraft(lineas)) {
            bm.recycle();
            // lo que no es la selección no se usa para nada; si ya hubo draft, es que empezó la partida
            if (vioDraft && ahora - ultimoDraft > FIN_DRAFT) detener("Lectura en vivo apagada sola: terminó la selección de campeones. Durante la partida no se lee nada.");
            return;
        }
        ultimoDraft = ahora;
        vioDraft = true;
        confirmar = cambio;
        ultimoEnvio = ahora;
        JSONObject o = new JSONObject();
        o.put("vivo", true);
        JSONArray t = ajustar(tapa);
        if (t != null) o.put("tapa", t);
        Captura.armar(o, bm, lineas);
        o.put("edad", 0);
        bm.recycle();
        salida.enviar(o.toString());
    }

    // ¿es la selección de campeones? el título de arriba ("…ESTÁ SELECCIONANDO", "¡ELIGE A TU CAMPEÓN!", "FASE DE BLOQUEO",
    // "FASE DE PREPARACIÓN" justo después de elegir) o los rivales sin nombre a la derecha ("Jugador 1…5");
    // el texto de la burbuja o del letrero no cuenta. El panel de la app se abre por debajo del título para no taparlo.
    private static final Pattern TITULO = Pattern.compile("SELECCION|ELIGE|BLOQUEO|CONFIRMAR|PREPARACI|SELECTING|CHOOSE|PICK|BAN PHASE|PREPARATION", Pattern.CASE_INSENSITIVE);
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

    // cuántas celdas de la huella cambiaron de verdad (un retrato nuevo cambia varias aunque el resto siga igual)
    private static int cambiadas(int[] a, int[] b) {
        int n = 0;
        for (int i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 18) n++;
        return n;
    }

    // quita las franjas negras (si Android pone el juego con bordes, las posiciones del draft no cuadrarían)
    private Bitmap recortar(Bitmap b) {
        int W = b.getWidth(), H = b.getHeight();
        fw = W; fh = H; cx = 0; cy = 0; cw = W; ch = H;
        int[] fila = new int[W], col = new int[H];
        int iz = 0, de = W - 1, ar = 0, ab = H - 1;
        while (iz < W / 3 && negra(b, iz, true, col)) iz++;
        while (de > W * 2 / 3 && negra(b, de, true, col)) de--;
        while (ar < H / 3 && negra(b, ar, false, fila)) ar++;
        while (ab > H * 2 / 3 && negra(b, ab, false, fila)) ab--;
        int w = de - iz + 1, hh = ab - ar + 1;
        if (w >= W - 4 && hh >= H - 4) return b;
        cx = iz; cy = ar; cw = w; ch = hh;
        Bitmap c = Bitmap.createBitmap(b, iz, ar, w, hh);
        if (c != b) b.recycle();
        return c;
    }
    private static boolean negra(Bitmap b, int i, boolean columna, int[] buf) {
        int n;
        if (columna) { n = b.getHeight(); b.getPixels(buf, 0, 1, i, 0, 1, n); }
        else { n = b.getWidth(); b.getPixels(buf, 0, n, 0, i, n, 1); }
        for (int k = 0; k < n; k += 4) {
            int v = buf[k];
            if (((v >> 16) & 255) > 14 || ((v >> 8) & 255) > 14 || (v & 255) > 14) return false;
        }
        return true;
    }

    private static String unir(String a, String b) {
        if (a == null) return b;
        if (b == null || b.equals(a)) return a;
        try { JSONArray x = new JSONArray(a), y = new JSONArray(b); for (int i = 0; i < y.length(); i++) x.put(y.get(i)); return x.toString(); }
        catch (Exception e) { return a; }
    }

    // lo tapado viene en proporción de la pantalla completa: se pasa a la imagen sin franjas negras
    private JSONArray ajustar(String tapa) {
        if (tapa == null) return null;
        try {
            JSONArray a = new JSONArray(tapa), r = new JSONArray();
            for (int i = 0; i < a.length(); i++) {
                JSONArray q = a.getJSONArray(i);
                double x = (q.getDouble(0) * fw - cx) / cw, y = (q.getDouble(1) * fh - cy) / ch;
                r.put(new JSONArray().put(x).put(y).put(q.getDouble(2) * fw / cw).put(q.getDouble(3) * fh / ch));
            }
            return r;
        } catch (Exception e) { return null; }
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
