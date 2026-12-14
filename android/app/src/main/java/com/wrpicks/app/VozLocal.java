package com.wrpicks.app;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import org.vosk.LibVosk;
import org.vosk.LogLevel;
import org.vosk.Model;
import org.vosk.android.StorageService;

import java.util.ArrayList;

/**
 * Modelo de voz en español (Vosk) que viene dentro del APK: reconoce la voz en el teléfono,
 * sin Google y sin internet, así que funciona también con el juego en pantalla.
 * Se carga una sola vez por proceso (lo comparten la app y la burbuja).
 */
public final class VozLocal {
    public interface Listo { void listo(Model modelo, String error); }

    private static Model modelo;
    private static String error;
    private static boolean cargando;
    private static final ArrayList<Listo> esperando = new ArrayList<>();
    private static final Handler main = new Handler(Looper.getMainLooper());

    private VozLocal() { }

    public static boolean lista() { return modelo != null; }

    /** Prepara el modelo (la primera vez lo copia del APK, unos segundos) y avisa cuando está. */
    public static void preparar(Context ctx, final Listo cb) {
        main.post(() -> {
            if (modelo != null || error != null) { if (cb != null) cb.listo(modelo, error); return; }
            if (cb != null) esperando.add(cb);
            if (cargando) return;
            cargando = true;
            try { LibVosk.setLogLevel(LogLevel.WARNINGS); } catch (Throwable t) { }
            try {
                StorageService.unpack(ctx.getApplicationContext(), "model-es", "model-es",
                    (m) -> terminar(m, null),
                    (e) -> terminar(null, "No se pudo preparar el reconocimiento propio: " + e.getMessage()));
            } catch (Throwable t) {
                terminar(null, "Reconocimiento propio no disponible: " + t.getMessage());
            }
        });
    }

    private static void terminar(Model m, String err) {
        main.post(() -> {
            modelo = m; error = m == null ? (err == null ? "Error desconocido" : err) : null; cargando = false;
            ArrayList<Listo> l = new ArrayList<>(esperando);
            esperando.clear();
            for (Listo cb : l) { try { cb.listo(modelo, error); } catch (Throwable t) { } }
        });
    }
}
