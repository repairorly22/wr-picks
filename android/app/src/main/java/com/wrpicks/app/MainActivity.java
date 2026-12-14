package com.wrpicks.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Abre la web de WR Picks (GitHub Pages). La web se guarda sola en el móvil
 * (service worker), así que funciona sin internet y se actualiza al publicar.
 * window.AndroidWR (Puente) da a la web la voz de Android y la burbuja flotante.
 */
public class MainActivity extends Activity {
    private WebView web;
    private Puente puente;

    @Override
    protected void onCreate(Bundle estado) {
        super.onCreate(estado);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0b0e13"));
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        puente = new Puente(this, web, this);
        web.addJavascriptInterface(puente, "AndroidWR");
        final String base = getString(R.string.app_url);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                String url = req.getUrl().toString();
                if (url.startsWith(base)) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { }
                return true;
            }
        });
        // sin esto, confirm() y alert() de la web no hacen nada dentro de la app
        web.setWebChromeClient(new WebChromeClient());
        // Android 15 dibuja la app detrás de la barra de notificaciones y del teclado:
        // un marco con el espacio de esas barras deja la web entera a la vista y tocable
        final FrameLayout marco = new FrameLayout(this);
        marco.setBackgroundColor(Color.parseColor("#0b0e13"));
        marco.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        marco.setOnApplyWindowInsetsListener((v, ins) -> {
            int arriba, abajo, izq, der;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets b = ins.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets t = ins.getInsets(WindowInsets.Type.ime());
                arriba = b.top; izq = b.left; der = b.right; abajo = Math.max(b.bottom, t.bottom);
            } else { arriba = ins.getSystemWindowInsetTop(); abajo = ins.getSystemWindowInsetBottom(); izq = ins.getSystemWindowInsetLeft(); der = ins.getSystemWindowInsetRight(); }
            v.setPadding(izq, arriba, der, abajo);
            return ins;
        });
        setContentView(marco);
        if (estado != null) web.restoreState(estado);
        else web.loadUrl(base);
    }

    @Override
    protected void onResume() {
        super.onResume();
        // al volver de la burbuja, la web relee el estado de la partida
        if (web != null) web.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.abrir()", null);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onDestroy() {
        if (puente != null) puente.cerrar();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }
}
