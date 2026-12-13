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
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.json.JSONObject;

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
    private LinearLayout globo, globoOps;
    private TextView globoTxt;
    private WindowManager.LayoutParams pg;
    private final Runnable ocultarGlobo = () -> { if (globo != null) globo.setVisibility(View.GONE); };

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
        puente.alGlobo = this::mostrarGlobo;
        panel.addJavascriptInterface(puente, "AndroidWR");
        panel.loadUrl(getString(R.string.app_url) + "#mini");
        GradientDrawable fondo = new GradientDrawable();
        fondo.setColor(Color.parseColor("#0b0e13"));
        fondo.setCornerRadius(dp(14));
        fondo.setStroke(dp(1), Color.parseColor("#c8aa6e"));
        panel.setBackground(fondo);
        panel.setClipToOutline(true);
        pp = new WindowManager.LayoutParams(dp(320), dp(440), tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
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
                        if (movio) { pb.x = bx + (int) dx; pb.y = by + (int) dy; wm.updateViewLayout(burbuja, pb); colocarGlobo(); }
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
        crearGlobo();
    }

    // ---- globo: mensaje corto junto a la burbuja, con las opciones para tocar ----
    private void crearGlobo() {
        globo = new LinearLayout(this);
        globo.setOrientation(LinearLayout.VERTICAL);
        int pd = dp(8);
        globo.setPadding(pd, pd, pd, pd);
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.parseColor("#E60b0e13"));
        g.setCornerRadius(dp(12));
        g.setStroke(dp(1), Color.parseColor("#c8aa6e"));
        globo.setBackground(g);
        globoTxt = new TextView(this);
        globoTxt.setTextColor(Color.parseColor("#e8e6e3"));
        globoTxt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        globoTxt.setOnClickListener(v -> globo.setVisibility(View.GONE));
        globo.addView(globoTxt);
        globoOps = new LinearLayout(this);
        globoOps.setOrientation(LinearLayout.HORIZONTAL);
        globo.addView(globoOps);
        pg = new WindowManager.LayoutParams(dp(230), WindowManager.LayoutParams.WRAP_CONTENT, tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT);
        pg.gravity = Gravity.TOP | Gravity.START;
        globo.setVisibility(View.GONE);
        colocarGlobo();
        wm.addView(globo, pg);
    }

    private void colocarGlobo() {
        if (globo == null || pg == null) return;
        int ancho = getResources().getDisplayMetrics().widthPixels;
        pg.x = pb.x + dp(56) / 2 < ancho / 2 ? pb.x + dp(62) : Math.max(0, pb.x - dp(236));
        pg.y = Math.max(0, pb.y - dp(4));
        try { wm.updateViewLayout(globo, pg); } catch (Exception e) { }
    }

    private void mostrarGlobo(String texto, String[] opciones) {
        if (globo == null) return;
        globo.removeCallbacks(ocultarGlobo);
        if (panelVisible || texto == null || texto.isEmpty()) { globo.setVisibility(View.GONE); return; }
        globoTxt.setText(texto);
        globoOps.removeAllViews();
        for (final String op : opciones) {
            Button b = new Button(this);
            b.setText(op);
            b.setAllCaps(false);
            b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
            b.setTextColor(Color.parseColor("#111111"));
            b.setMinHeight(0); b.setMinimumHeight(0); b.setMinWidth(0); b.setMinimumWidth(0);
            b.setPadding(dp(4), dp(8), dp(4), dp(8));
            GradientDrawable fb = new GradientDrawable();
            fb.setColor(Color.parseColor("#c8aa6e"));
            fb.setCornerRadius(dp(16));
            b.setBackground(fb);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            lp.setMargins(dp(2), dp(6), dp(2), 0);
            b.setOnClickListener(v -> {
                globoOps.removeAllViews();
                globoTxt.setText(op + " ✓");
                panel.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.responder(" + JSONObject.quote(op) + ")", null);
            });
            globoOps.addView(b, lp);
        }
        globo.setVisibility(View.VISIBLE);
        colocarGlobo();
        marcar(false);
        // sin opciones se esconde solo; una pregunta espera hasta 25 s
        long ms = opciones.length > 0 ? 25000 : Math.min(12000, Math.max(5000, texto.length() * 70L));
        if (!texto.startsWith("🎤") && !texto.endsWith("…")) globo.postDelayed(ocultarGlobo, ms);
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
        if (ver) { marcar(false); if (globo != null) globo.setVisibility(View.GONE); panel.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.abrir()", null); }
    }

    private void hablar() {
        // escucha sin abrir el panel: lo que oye y la respuesta salen en el globo
        panel.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.escuchar()", null);
    }

    @Override
    public void onDestroy() {
        activa = false;
        try { if (burbuja != null) wm.removeView(burbuja); } catch (Exception e) { }
        try { if (globo != null) wm.removeView(globo); } catch (Exception e) { }
        try { if (panel != null) { wm.removeView(panel); panel.destroy(); } } catch (Exception e) { }
        if (puente != null) puente.cerrar();
        super.onDestroy();
    }
}
