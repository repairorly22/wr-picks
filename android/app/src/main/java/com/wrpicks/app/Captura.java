package com.wrpicks.app;

import android.Manifest;
import android.content.ContentUris;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;

/**
 * Lee la captura de pantalla MÁS RECIENTE de tu galería (la que tomas tú con los botones del teléfono).
 * No toca el juego ni captura nada por su cuenta: solo abre una foto que ya está guardada.
 * El texto (nombres y líneas sobre cada retrato) se lee en el propio teléfono con ML Kit, sin internet.
 */
final class Captura {
    private Captura() { }

    static String permiso() {
        return Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_IMAGES : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    static boolean tienePermiso(Context ctx) {
        if (Build.VERSION.SDK_INT < 23) return true;
        if (ctx.checkSelfPermission(permiso()) == PackageManager.PERMISSION_GRANTED) return true;
        return false;
    }

    /** La captura más reciente: {id, fecha en segundos}, o null. */
    static long[] ultima(Context ctx) {
        long[] res = null;
        String[] cols = { MediaStore.Images.Media._ID, MediaStore.Images.Media.DATE_ADDED, MediaStore.Images.Media.DISPLAY_NAME, MediaStore.Images.Media.BUCKET_DISPLAY_NAME };
        try (Cursor c = ctx.getContentResolver().query(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, cols, null, null, MediaStore.Images.Media.DATE_ADDED + " DESC")) {
            int n = 0; long ahora = System.currentTimeMillis() / 1000;
            while (c != null && c.moveToNext() && n++ < 40) {
                // si tu teléfono guarda las capturas con otro nombre, vale la foto más nueva de los últimos 10 minutos
                if (n == 1 && ahora - c.getLong(1) < 600) res = new long[]{ c.getLong(0), c.getLong(1) };
                String bucket = c.getString(3), dn = c.getString(2);
                String t = ((bucket == null ? "" : bucket) + " " + (dn == null ? "" : dn)).toLowerCase();
                if (t.contains("screenshot") || t.contains("captura") || t.contains("screen") || t.contains("pantalla")) return new long[]{ c.getLong(0), c.getLong(1) };
            }
        } catch (Exception e) { }
        return res;
    }

    /** Texto de la imagen, leído en el teléfono (ML Kit, alfabeto latino): [{t,x,y,w,h}] en proporción. */
    static JSONArray texto(Bitmap bm, JSONObject o) {
        int W = bm.getWidth(), H = bm.getHeight();
        JSONArray lineas = new JSONArray();
        TextRecognizer rec = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        try {
            Text tx = Tasks.await(rec.process(InputImage.fromBitmap(bm, 0)));
            for (Text.TextBlock bl : tx.getTextBlocks()) {
                for (Text.Line ln : bl.getLines()) {
                    Rect r = ln.getBoundingBox();
                    if (r == null) continue;
                    JSONObject l = new JSONObject();
                    l.put("t", ln.getText());
                    l.put("x", r.left / (double) W); l.put("y", r.top / (double) H);
                    l.put("w", r.width() / (double) W); l.put("h", r.height() / (double) H);
                    lineas.put(l);
                }
            }
        } catch (Exception e) {
            try { if (o != null) o.put("avisoTexto", "No se pudo leer el texto: " + e.getMessage()); } catch (Exception x) { }
        } finally {
            try { rec.close(); } catch (Exception e) { }
        }
        return lineas;
    }

    /** Pone en o la imagen reducida (para reconocer bans y retratos en la web) y el texto. */
    static void armar(JSONObject o, Bitmap bm, JSONArray lineas) throws Exception {
        int W = bm.getWidth(), H = bm.getHeight();
        int ancho = Math.min(1400, W);
        Bitmap chica = ancho == W ? bm : Bitmap.createScaledBitmap(bm, ancho, Math.round(H * (ancho / (float) W)), true);
        ByteArrayOutputStream s = new ByteArrayOutputStream();
        chica.compress(Bitmap.CompressFormat.JPEG, 88, s);
        o.put("img", "data:image/jpeg;base64," + Base64.encodeToString(s.toByteArray(), Base64.NO_WRAP));
        o.put("lineas", lineas);
    }

    /** tapa: lo que la burbuja (o el panel) tapaba en la pantalla, [[x,y,w,h], ...] en proporción; puede ser null. */
    static String leer(Context ctx, String tapa) {
        JSONObject o = new JSONObject();
        try {
            Uri base = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;
            long[] u = ultima(ctx);
            Uri uri = u == null ? null : ContentUris.withAppendedId(base, u[0]);
            long fecha = u == null ? 0 : u[1];
            if (tapa != null) o.put("tapa", new JSONArray(tapa));
            if (u != null) o.put("id", u[0]);
            if (uri == null) { o.put("error", "No encontré capturas de pantalla en tu galería. Toma una en la selección de campeones y vuelve a tocar 📷."); return o.toString(); }

            // tamaño real, para cargarla reducida (rápido y sin gastar memoria)
            BitmapFactory.Options b = new BitmapFactory.Options();
            b.inJustDecodeBounds = true;
            try (InputStream in = ctx.getContentResolver().openInputStream(uri)) { BitmapFactory.decodeStream(in, null, b); }
            int muestra = 1;
            while (Math.max(b.outWidth, b.outHeight) / (muestra * 2) >= 1600) muestra *= 2;
            BitmapFactory.Options op = new BitmapFactory.Options();
            op.inSampleSize = muestra;
            Bitmap bm;
            try (InputStream in = ctx.getContentResolver().openInputStream(uri)) { bm = BitmapFactory.decodeStream(in, null, op); }
            if (bm == null) { o.put("error", "No pude abrir la captura."); return o.toString(); }
            armar(o, bm, texto(bm, o));
            o.put("edad", Math.max(0, System.currentTimeMillis() / 1000 - fecha));
        } catch (Exception e) {
            try { o.put("error", "No pude leer la captura: " + e.getMessage()); } catch (Exception x) { }
        }
        return o.toString();
    }
}
