package com.wrpicks.app;

import android.app.Activity;
import android.content.Intent;
import android.media.projection.MediaProjectionManager;
import android.os.Build;
import android.os.Bundle;

/**
 * Ventana invisible que solo muestra el aviso de Android para grabar la pantalla (lectura en vivo del draft).
 * Si aceptas, le pasa el permiso a la burbuja y se cierra.
 */
public class PermisoPantalla extends Activity {
    private static final int PEDIR = 41;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        try {
            MediaProjectionManager m = (MediaProjectionManager) getSystemService(MEDIA_PROJECTION_SERVICE);
            startActivityForResult(m.createScreenCaptureIntent(), PEDIR);
        } catch (Exception e) {
            EnVivo.avisar(false, "No se pudo pedir el permiso para leer la pantalla.");
            finish();
        }
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent datos) {
        super.onActivityResult(pedido, resultado, datos);
        if (pedido == PEDIR) {
            if (resultado == RESULT_OK && datos != null) {
                Intent i = new Intent(this, BurbujaService.class).setAction("envivo")
                    .putExtra("codigo", resultado).putExtra("datos", datos);
                if (Build.VERSION.SDK_INT >= 26) startForegroundService(i); else startService(i);
            } else EnVivo.avisar(false, "Lectura en vivo cancelada.");
        }
        finish();
    }
}
