package com.wrpicks.app;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.BitmapDrawable;
import android.os.Handler;
import android.os.Looper;
import android.util.LruCache;
import android.widget.Button;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Íconos de campeones para los botones del globo: se descargan una vez y quedan en memoria. */
final class Imagenes {
    private static final LruCache<String, Bitmap> cache = new LruCache<>(120);
    private static final ExecutorService hilos = Executors.newFixedThreadPool(3);
    private static final Handler main = new Handler(Looper.getMainLooper());

    private Imagenes() { }

    static void poner(final Button b, final String url, final int tam) {
        b.setTag(url);
        Bitmap bm = cache.get(url);
        if (bm != null) { aplicar(b, bm, tam); return; }
        hilos.execute(() -> {
            Bitmap x = null;
            try {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(5000); c.setReadTimeout(8000);
                try (InputStream in = c.getInputStream()) { x = BitmapFactory.decodeStream(in); }
                c.disconnect();
            } catch (Exception e) { }
            if (x == null) return;
            cache.put(url, x);
            final Bitmap fin = x;
            main.post(() -> { if (url.equals(b.getTag())) aplicar(b, fin, tam); });
        });
    }

    private static void aplicar(Button b, Bitmap bm, int tam) {
        BitmapDrawable d = new BitmapDrawable(b.getResources(), bm);
        d.setBounds(0, 0, tam, tam);
        b.setCompoundDrawables(null, d, null, null);
        b.setCompoundDrawablePadding(2);
    }
}
