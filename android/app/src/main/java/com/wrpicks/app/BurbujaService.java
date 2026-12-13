package com.wrpicks.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.IBinder;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.TextView;

/**
 * Burbuja flotante sobre el juego: un círculo dorado que se arrastra.
 * Tocar: abre/cierra el panel del asistente (la web en modo #mini).
 * Mantener presionado: abre el panel y empieza a escuchar.
 * No captura la pantalla ni lee el juego; los toques fuera del panel pasan al juego.
 */
public class BurbujaService extends Service {
    public static boolean activa = false;
    private static final String CANAL = "burbuja";

    private WindowManager wm;
    private TextView burbuja;
    private WebView panel;
    private Puente puente;
    private WindowManager.LayoutParams pb, pp;
    private boolean panelVisible = false;
    private long cerradoFuera = 0;

    @Override public IBinder onBind(Intent i) { return null; }

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && "cerrar".equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
        primerPlano();
        if (burbuja == null) crearVistas();
        activa = true;
        return START_STICKY;
    }

    private void primerPlano() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CANAL, "Burbuja del asistente", NotificationManager.IMPORTANCE_LOW));
            b = new Notification.Builder(this, CANAL);
        } else b = new Notification.Builder(this);
        int fl = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
        PendingIntent cerrar = PendingIntent.getService(this, 1, new Intent(this, BurbujaService.class).setAction("cerrar"), fl);
        PendingIntent abrir = PendingIntent.getActivity(this, 2, new Intent(this, MainActivity.class), fl);
        Notification n = b.setContentTitle("Asistente WR Picks activo")
            .setContentText("Toca la burbuja para hablar. Toca aquí para abrir la app.")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(abrir)
            .addAction(new Notification.Action.Builder(null, "Quitar burbuja", cerrar).build())
            .setOngoing(true).build();
        if (Build.VERSION.SDK_INT >= 30) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        else startForeground(1, n);
    }

    private int tipoVentana() {
        return Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
    }

    private void crearVistas() {
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);

        // ---- panel (la web en modo mini) ----
        panel = new WebView(this);
        panel.setBackgroundColor(Color.parseColor("#0b0e13"));
        WebSettings s = panel.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        panel.setWebViewClient(new WebViewClient());
        puente = new Puente(this, panel, null);
        puente.alAvisar = (t) -> { if (!panelVisible) marcar(true); };
        panel.addJavascriptInterface(puente, "AndroidWR");
        panel.loadUrl(getString(R.string.app_url) + "#mini");
        GradientDrawable fondo = new GradientDrawable();
        fondo.setColor(Color.parseColor("#0b0e13"));
        fondo.setCornerRadius(dp(14));
        fondo.setStroke(dp(1), Color.parseColor("#c8aa6e"));
        panel.setBackground(fondo);
        panel.setClipToOutline(true);
        pp = new WindowManager.LayoutParams(dp(320), dp(440), tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
            PixelFormat.TRANSLUCENT);
        pp.gravity = Gravity.TOP | Gravity.START;
        pp.x = dp(70); pp.y = dp(40);
        panel.setVisibility(View.GONE);
        // tocar fuera del panel lo cierra (el toque sigue llegando al juego)
        panel.setOnTouchListener((v, ev) -> { if (ev.getAction() == MotionEvent.ACTION_OUTSIDE && panelVisible) { cerradoFuera = System.currentTimeMillis(); mostrarPanel(false); } return false; });
        wm.addView(panel, pp);

        // ---- burbuja ----
        burbuja = new TextView(this);
        burbuja.setText("🎤");
        burbuja.setTextSize(TypedValue.COMPLEX_UNIT_SP, 22);
        burbuja.setGravity(Gravity.CENTER);
        marcar(false);
        pb = new WindowManager.LayoutParams(dp(56), dp(56), tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT);
        pb.gravity = Gravity.TOP | Gravity.START;
        pb.x = dp(8); pb.y = dp(120);
        burbuja.setOnTouchListener(new View.OnTouchListener() {
            float x0, y0; int bx, by; long t0; boolean movio, largo;
            final Runnable alMantener = () -> { largo = true; hablar(); };
            public boolean onTouch(View v, MotionEvent ev) {
                switch (ev.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        x0 = ev.getRawX(); y0 = ev.getRawY(); bx = pb.x; by = pb.y; t0 = System.currentTimeMillis(); movio = false; largo = false;
                        v.postDelayed(alMantener, 450);
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = ev.getRawX() - x0, dy = ev.getRawY() - y0;
                        if (!movio && Math.hypot(dx, dy) > dp(8)) { movio = true; v.removeCallbacks(alMantener); }
                        if (movio) { pb.x = bx + (int) dx; pb.y = by + (int) dy; wm.updateViewLayout(burbuja, pb); }
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        v.removeCallbacks(alMantener);
                        if (!movio && !largo && System.currentTimeMillis() - cerradoFuera > 400) mostrarPanel(!panelVisible);
                        return true;
                }
                return false;
            }
        });
        wm.addView(burbuja, pb);
    }

    private void marcar(boolean alerta) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(Color.parseColor(alerta ? "#e5484d" : "#c8aa6e"));
        g.setStroke(dp(2), Color.parseColor("#0b0e13"));
        burbuja.setBackground(g);
        burbuja.setAlpha(0.92f);
    }

    private void mostrarPanel(boolean ver) {
        if (panel == null) return;
        panelVisible = ver;
        panel.setVisibility(ver ? View.VISIBLE : View.GONE);
        // con el panel abierto puede recibir el teclado; cerrado no roba nada al juego
        if (ver) pp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        else pp.flags |= WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        pp.x = Math.max(0, pb.x + dp(62));
        pp.y = Math.max(0, pb.y - dp(20));
        try { wm.updateViewLayout(panel, pp); } catch (Exception e) { }
        if (ver) { marcar(false); panel.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.abrir()", null); }
    }

    private void hablar() {
        mostrarPanel(true);
        panel.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.escuchar()", null);
    }

    @Override
    public void onDestroy() {
        activa = false;
        try { if (burbuja != null) wm.removeView(burbuja); } catch (Exception e) { }
        try { if (panel != null) { wm.removeView(panel); panel.destroy(); } } catch (Exception e) { }
        if (puente != null) puente.cerrar();
        super.onDestroy();
    }
}
