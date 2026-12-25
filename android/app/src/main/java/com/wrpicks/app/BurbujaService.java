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
 * Burbuja flotante sobre el juego: un círculo verde que se arrastra y se pega al borde.
 * Tocar: abre o cierra el panel al instante (tocar fuera también lo cierra). Arrastrar: el panel abierto se mueve con la burbuja.
 * En reposo se esconde a medias en el borde (mantener presionado la esconde ya); tocar la pestaña la saca.
 * No captura la pantalla ni lee el juego; los toques fuera del panel pasan al juego.
 * Con el permiso de fotos, cuando TÚ tomas una captura la lee sola y llena el draft (autollenar).
 */
public class BurbujaService extends Service {
    public static boolean activa = false;
    private static BurbujaService yo;
    private android.database.ContentObserver obs;
    private volatile long ultimaVista = -1;
    private final Runnable revisar = this::revisarCaptura;
    // letrero de consejos junto a la burbuja
    private TextView letrero;
    private WindowManager.LayoutParams pl;
    private String[] consejos = new String[0];
    private int consejoI = 0;
    private long proximoCambio = 0;
    private final java.util.HashMap<String, android.graphics.Bitmap> iconos = new java.util.HashMap<>();
    private final java.util.HashSet<String> bajando = new java.util.HashSet<>();
    private String textoActual = null;
    private static final long CADA = 60000; // un consejo por minuto
    private long ocultarEn = 0; // el consejo se ve unos segundos y se esconde hasta el siguiente minuto
    private static long verMs(String t) { return Math.min(8000, 5000 + Math.max(0, t.length() - 80) * 40L); }
    private final Runnable tic = new Runnable() { public void run() { ticLetrero(); if (letrero != null) letrero.postDelayed(this, 500); } };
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
    private View barra;
    private WindowManager.LayoutParams pg;
    private boolean escuchando = false, alerta = false;
    private String semColor = "ninguno";
    private int TAM;
    // ajustes de la burbuja (Configuración → Burbuja): tamaño de la ventana y burbuja lateral
    private android.content.SharedPreferences pref;
    private boolean lateral = true, metida = false;
    private int tam = 1;
    private android.animation.ValueAnimator mover;
    // asa para cambiar el tamaño de la ventana arrastrando su esquina
    private TextView asa;
    private WindowManager.LayoutParams pa;
    private boolean tocandoAsa = false;
    private final Runnable micColgado = () -> { if (escuchando) { escuchando = false; marcar(false); if (panel != null) panel.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.micColgado && window.ASISTENTE.micColgado()", null); } };
    private boolean tocandoBurbuja = false;
    // tocar fuera cierra el panel, salvo que el toque sea en la burbuja (para arrastrarla con el panel abierto)
    private final Runnable cerrarPorFuera = () -> { if (!tocandoBurbuja && !tocandoAsa && panelVisible) { cerradoFuera = System.currentTimeMillis(); mostrarPanel(false); } };
    private final Runnable ocultarGlobo = () -> { if (globo != null) globo.setVisibility(View.GONE); };

    @Override public IBinder onBind(Intent i) { return null; }

    private int dp(float v) { return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()); }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || "cerrar".equals(intent.getAction())) { stopSelf(); return START_NOT_STICKY; }
        boolean pantalla = "envivo".equals(intent.getAction());
        try { primerPlano(pantalla); }
        catch (Exception e) {
            if (pantalla) EnVivo.avisar(false, "Android no dejó leer la pantalla: " + e.getMessage());
            if (burbuja == null) { stopSelf(); return START_NOT_STICKY; } // sin permiso para primer plano: mejor no caerse
            return START_NOT_STICKY;
        }
        if (burbuja == null) crearVistas();
        activa = true; yo = this;
        vigilarCapturas();
        if (pantalla) iniciarVivo(intent);
        return START_NOT_STICKY;
    }

    // ---- lectura en vivo del draft (grabación de pantalla con tu permiso; se apaga sola al empezar la partida) ----
    private EnVivo vivo;
    private void iniciarVivo(Intent intent) {
        if (vivo != null) vivo.detener(null);
        vivo = new EnVivo(this, new EnVivo.Salida() {
            public String tapa() { String t = tapaVivo; return t != null ? t : tapaJson(panelVisible); }
            public void enviar(final String json) {
                if (burbuja != null) burbuja.post(() -> { if (panel != null) panel.evaluateJavascript("window.WR_AUTO && window.WR_AUTO.resultado(" + JSONObject.quote(json) + ", true)", null); });
            }
        }, () -> { if (burbuja != null) burbuja.post(() -> { vivo = null; try { primerPlano(false); } catch (Exception e) { } }); });
        Intent datos = Build.VERSION.SDK_INT >= 33 ? intent.getParcelableExtra("datos", Intent.class) : intent.getParcelableExtra("datos");
        if (datos == null || !vivo.iniciar(intent.getIntExtra("codigo", 0), datos)) vivo = null;
        else if (burbuja != null) { burbuja.removeCallbacks(medirTapa); burbuja.post(medirTapa); }
    }
    // en vivo, lo que tapan la burbuja y sus ventanas se mide en el hilo de la pantalla cada 100 ms (la grabación lo lee de aquí)
    private volatile String tapaVivo = null;
    private final Runnable medirTapa = new Runnable() {
        public void run() {
            if (vivo == null || burbuja == null) { tapaVivo = null; return; }
            tapaVivo = tapaJson(panelVisible);
            burbuja.postDelayed(this, 100);
        }
    };

    /** Desde la web (botón 🔴): apaga la lectura en vivo. */
    static void apagarVivo() { BurbujaService s = yo; if (s != null && s.vivo != null) s.vivo.detener("Lectura en vivo apagada."); }

    private void primerPlano(boolean pantalla) {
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
            .setContentText("Toca la burbuja para abrir el panel. Toca aquí para abrir la app.")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(abrir)
            .addAction(new Notification.Action.Builder(null, "Quitar burbuja", cerrar).build())
            .setOngoing(true).build();
        if (Build.VERSION.SDK_INT >= 30) {
            int tipo = 0;
            if (checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) == android.content.pm.PackageManager.PERMISSION_GRANTED) tipo |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            if (pantalla) tipo |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
            if (tipo == 0) tipo = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            startForeground(1, n, tipo);
        } else if (Build.VERSION.SDK_INT >= 29 && pantalla) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        else startForeground(1, n);
    }

    private int tipoVentana() {
        return Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE;
    }

    private void crearVistas() {
        wm = (WindowManager) getSystemService(WINDOW_SERVICE);
        leerAjustes();

        // ---- panel (la web en modo mini) ----
        panel = new WebView(this);
        panel.setBackgroundColor(Color.TRANSPARENT); // la página es transparente: se ve el fondo translúcido de abajo
        WebSettings s = panel.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(90); // el texto grande del sistema no agranda el panel
        panel.setWebViewClient(new WebViewClient());
        panel.setWebChromeClient(new android.webkit.WebChromeClient()); // sin esto confirm() y alert() no funcionan
        puente = new Puente(this, panel, null);
        puente.alAvisar = (t) -> { if (!panelVisible) { alerta = true; marcar(false); } };
        puente.alMic = (on) -> {
            escuchando = on; marcar(false);
            burbuja.removeCallbacks(micColgado);
            if (on) burbuja.postDelayed(micColgado, 15000);
        };
        puente.alSemaforo = (col) -> { semColor = col; marcar(false); };
        puente.alPanel = this::mostrarPanel;
        puente.alGlobo = this::mostrarGlobo;
        puente.alLetrero = (t) -> {
            consejos = t; consejoI = -1; proximoCambio = 0;
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\{o:([a-z0-9/-]+)\\}").matcher(String.join(" ", t));
            while (m.find()) if (!iconos.containsKey(m.group(1))) bajarIcono(m.group(1));
            ticLetrero();
        };
        panel.addJavascriptInterface(puente, "AndroidWR");
        panel.loadUrl(getString(R.string.app_url) + "#mini");
        GradientDrawable fondo = new GradientDrawable();
        fondo.setColor(Color.parseColor("#E60F1317")); // grafito al 90 %: se alcanza a ver el juego detrás
        fondo.setCornerRadius(dp(14));
        fondo.setStroke(dp(1), Color.parseColor("#26FFFFFF"));
        panel.setBackground(fondo);
        panel.setClipToOutline(true);
        pp = new WindowManager.LayoutParams(dp(320), dp(440), tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL | WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT);
        pp.gravity = Gravity.TOP | Gravity.START;
        pp.x = dp(70); pp.y = dp(40);
        panel.setVisibility(View.GONE);
        // tocar fuera del panel lo cierra (el toque sigue llegando al juego)
        panel.setOnTouchListener((v, ev) -> { if (ev.getAction() == MotionEvent.ACTION_OUTSIDE && panelVisible && !tocandoBurbuja && !tocandoAsa) panel.postDelayed(cerrarPorFuera, 70); return false; });
        wm.addView(panel, pp);

        // ---- burbuja ----
        burbuja = new TextView(this);
        burbuja.setText("⚔");
        burbuja.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        TAM = dp(46);
        burbuja.setGravity(Gravity.CENTER);
        burbuja.setTextColor(Color.WHITE);
        pb = new WindowManager.LayoutParams(TAM, TAM, tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, // para esconderse a medias en el borde
            PixelFormat.TRANSLUCENT);
        pb.gravity = Gravity.TOP | Gravity.START;
        // vuelve al último borde y altura donde la dejaste
        pb.x = entre(pref.getInt("x", pref.getBoolean("der", false) ? anchoP() - TAM : 0), 0, anchoP() - TAM);
        pb.y = entre(pref.getInt("y", dp(120)), 0, altoP() - TAM);
        marcar(false);
        burbuja.setOnTouchListener(new View.OnTouchListener() {
            float x0, y0; int bx, by; long t0; boolean movio, largo;
            final Runnable alMantener = () -> { largo = true; detalles(); };
            public boolean onTouch(View v, MotionEvent ev) {
                switch (ev.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        if (mover != null) mover.cancel();
                        tocandoBurbuja = true; despertar(); if (panel != null) panel.removeCallbacks(cerrarPorFuera);
                        x0 = ev.getRawX(); y0 = ev.getRawY(); bx = pb.x; by = pb.y; t0 = System.currentTimeMillis(); movio = false; largo = false;
                        v.postDelayed(alMantener, 450);
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = ev.getRawX() - x0, dy = ev.getRawY() - y0;
                        if (!movio && Math.hypot(dx, dy) > dp(8)) { movio = true; v.removeCallbacks(alMantener); }
                        if (movio) { pb.x = bx + (int) dx; pb.y = by + (int) dy; wm.updateViewLayout(burbuja, pb); colocarGlobo(); colocarLetrero(); if (panelVisible) colocarPanel(); }
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        v.removeCallbacks(alMantener);
                        tocandoBurbuja = false; despertar();
                        if (movio) {
                            // se queda exactamente donde la soltaste (ya no se pega sola a los lados)
                            pb.x = entre(pb.x, 0, anchoP() - TAM);
                            pb.y = entre(pb.y, 0, altoP() - TAM);
                            actualizarBurbuja();
                            pref.edit().putInt("x", pb.x).putInt("y", pb.y).putBoolean("der", pb.x + TAM / 2 >= anchoP() / 2).apply();
                        }
                        if (!movio && !largo) { if (panelVisible) mostrarPanel(false); else if (System.currentTimeMillis() - cerradoFuera > 400) mostrarPanel(true); }
                        return true;
                }
                return false;
            }
        });
        wm.addView(burbuja, pb);
        crearAsa();
        crearGlobo();
        crearLetrero();
    }

    // ---- asa: esquina de la ventana para hacerla más grande o más chica arrastrando ----
    private void crearAsa() {
        asa = new TextView(this);
        asa.setText("⤡");
        asa.setTextColor(Color.WHITE);
        asa.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        asa.setGravity(Gravity.CENTER);
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(Color.parseColor("#E614a38d"));
        g.setStroke(dp(1), Color.parseColor("#0f1317"));
        asa.setBackground(g);
        pa = new WindowManager.LayoutParams(dp(30), dp(30), tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT);
        pa.gravity = Gravity.TOP | Gravity.START;
        asa.setVisibility(View.GONE);
        asa.setOnTouchListener(new View.OnTouchListener() {
            float x0, y0; int w0, h0; boolean izq;
            public boolean onTouch(View v, MotionEvent ev) {
                switch (ev.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        tocandoAsa = true; if (panel != null) panel.removeCallbacks(cerrarPorFuera);
                        x0 = ev.getRawX(); y0 = ev.getRawY(); w0 = pp.width; h0 = pp.height;
                        izq = pp.x < pb.x; // la ventana está a la izquierda de la burbuja: crece hacia la izquierda
                        return true;
                    case MotionEvent.ACTION_MOVE: {
                        float dx = ev.getRawX() - x0, dy = ev.getRawY() - y0;
                        guardarTam(Math.round(w0 + (izq ? -dx : dx)), Math.round(h0 + dy));
                        colocarPanel();
                        return true;
                    }
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        tocandoAsa = false;
                        return true;
                }
                return false;
            }
        });
        wm.addView(asa, pa);
    }

    private void guardarTam(int wPx, int hPx) {
        float d = getResources().getDisplayMetrics().density;
        String k = anchoP() > altoP() ? "_h" : "_v";
        pref.edit().putInt("w" + k, Math.max(220, Math.round(wPx / d))).putInt("h" + k, Math.max(200, Math.round(hPx / d))).apply();
    }

    /** El asa va en la esquina de abajo de la ventana, del lado contrario a la burbuja. */
    private void colocarAsa() {
        if (asa == null || pa == null) return;
        boolean izq = pp.x < pb.x;
        pa.x = izq ? pp.x - dp(6) : pp.x + pp.width - dp(24);
        pa.y = pp.y + pp.height - dp(24);
        pa.x = entre(pa.x, 0, anchoP() - dp(30));
        pa.y = entre(pa.y, 0, altoP() - dp(30));
        try { wm.updateViewLayout(asa, pa); } catch (Exception e) { }
    }

    // ---- globo: mensaje corto junto a la burbuja, con las opciones para tocar ----
    private void crearGlobo() {
        globo = new LinearLayout(this);
        globo.setOrientation(LinearLayout.VERTICAL);
        int pd = dp(8);
        globo.setPadding(pd, pd, pd, pd);
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.parseColor("#F20F1317"));
        g.setCornerRadius(dp(12));
        g.setStroke(dp(1), Color.parseColor("#14a38d"));
        globo.setBackground(g);
        barra = new View(this);
        barra.setBackgroundColor(Color.parseColor("#14a38d"));
        barra.setPivotX(0);
        // cabecera: barrita de tiempo y ✕ para cerrar el globo sin contestar
        LinearLayout cab = new LinearLayout(this);
        cab.setOrientation(LinearLayout.HORIZONTAL);
        cab.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams lb = new LinearLayout.LayoutParams(0, dp(3), 1f);
        lb.setMargins(0, 0, dp(6), 0);
        cab.addView(barra, lb);
        TextView cerrarG = new TextView(this);
        cerrarG.setText("✕");
        cerrarG.setTextColor(Color.parseColor("#9aa4b2"));
        cerrarG.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        cerrarG.setPadding(dp(10), 0, dp(4), dp(2));
        cerrarG.setOnClickListener(v -> globo.setVisibility(View.GONE));
        cab.addView(cerrarG, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        globo.addView(cab, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        globoTxt = new TextView(this);
        globoTxt.setTextColor(Color.parseColor("#e8e6e3"));
        globoTxt.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        globoTxt.setOnClickListener(v -> { if (globoOps.getChildCount() == 0) globo.setVisibility(View.GONE); });
        globo.addView(globoTxt);
        globoOps = new LinearLayout(this);
        globoOps.setOrientation(LinearLayout.VERTICAL);
        globo.addView(globoOps);
        pg = new WindowManager.LayoutParams(dp(230), WindowManager.LayoutParams.WRAP_CONTENT, tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT);
        pg.gravity = Gravity.TOP | Gravity.START;
        globo.setVisibility(View.GONE);
        colocarGlobo();
        wm.addView(globo, pg);
    }

    // ---- letrero: tarjetita junto a la burbuja que va cambiando de consejo (tocar: el siguiente; mantener: apagar) ----
    private void crearLetrero() {
        letrero = new TextView(this);
        letrero.setTextColor(Color.parseColor("#e8e6e3"));
        letrero.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11.5f);
        letrero.setMaxLines(4);
        letrero.setEllipsize(android.text.TextUtils.TruncateAt.END);
        letrero.setPadding(dp(9), dp(5), dp(9), dp(5));
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.parseColor("#E00F1317"));
        g.setCornerRadius(dp(10));
        g.setStroke(dp(1), Color.parseColor("#6614a38d"));
        letrero.setBackground(g);
        letrero.setOnClickListener(v -> { proximoCambio = 0; ticLetrero(); });
        letrero.setOnLongClickListener(v -> {
            consejos = new String[0]; letrero.setVisibility(View.GONE);
            if (panel != null) panel.evaluateJavascript("window.WR_LETRERO && window.WR_LETRERO.apagar()", null);
            return true;
        });
        pl = new WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, tipoVentana(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
            PixelFormat.TRANSLUCENT);
        pl.gravity = Gravity.TOP | Gravity.START;
        letrero.setMaxWidth(dp(270));
        letrero.setVisibility(View.GONE);
        wm.addView(letrero, pl);
        letrero.postDelayed(tic, 500);
    }

    private void ticLetrero() {
        if (letrero == null) return;
        boolean ocupado = panelVisible || (globo != null && globo.getVisibility() == View.VISIBLE);
        if (consejos.length == 0 || ocupado) { letrero.setVisibility(View.GONE); return; }
        long ahora = System.currentTimeMillis();
        if (ahora >= proximoCambio || consejoI < 0) {
            consejoI = (consejoI + 1) % consejos.length;
            final String t = consejos[consejoI];
            textoActual = t;
            // cambia con un desvanecido corto; cada minuto sale un consejo nuevo unos segundos (tocar el letrero pasa al siguiente)
            letrero.animate().cancel();
            if (letrero.getVisibility() == View.VISIBLE) letrero.animate().alpha(0f).setDuration(180).withEndAction(() -> { letrero.setText(conIconos(t)); colocarLetrero(); letrero.animate().alpha(1f).setDuration(220).start(); }).start();
            else { letrero.setText(conIconos(t)); letrero.setAlpha(1f); }
            proximoCambio = ahora + CADA;
            ocultarEn = ahora + verMs(t);
        }
        if (ahora >= ocultarEn) { // ya se leyó: se esconde con un desvanecido y vuelve con el próximo consejo
            if (letrero.getVisibility() == View.VISIBLE && letrero.getAlpha() > 0.99f) letrero.animate().alpha(0f).setDuration(300).withEndAction(() -> { if (System.currentTimeMillis() >= ocultarEn) letrero.setVisibility(View.GONE); }).start();
            return;
        }
        if (letrero.getVisibility() != View.VISIBLE) { letrero.setAlpha(1f); letrero.setVisibility(View.VISIBLE); colocarLetrero(); }
    }

    // {o:icono} -> el ícono del objeto ({o:r/icono}: runa o hechizo) (se baja una vez de la web y queda en memoria)
    private CharSequence conIconos(String t) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\{o:([a-z0-9/-]+)\\}").matcher(t);
        android.text.SpannableStringBuilder sb = new android.text.SpannableStringBuilder();
        int ult = 0, lado = dp(17);
        while (m.find()) {
            sb.append(t, ult, m.start());
            ult = m.end();
            String id = m.group(1);
            android.graphics.Bitmap b = iconos.get(id);
            if (b == null) { bajarIcono(id); continue; }
            android.graphics.drawable.BitmapDrawable dr = new android.graphics.drawable.BitmapDrawable(getResources(), b);
            dr.setBounds(0, 0, lado, lado);
            int i = sb.length();
            sb.append("\uFFFC ");
            int al = Build.VERSION.SDK_INT >= 29 ? android.text.style.DynamicDrawableSpan.ALIGN_CENTER : android.text.style.DynamicDrawableSpan.ALIGN_BOTTOM;
            sb.setSpan(new android.text.style.ImageSpan(dr, al), i, i + 1, android.text.Spannable.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        sb.append(t, ult, t.length());
        return sb;
    }

    private void bajarIcono(final String id) {
        if (bajando.contains(id)) return;
        bajando.add(id);
        final String url = getString(R.string.app_url) + (id.startsWith("r/") ? "icons/runas/" + id.substring(2) + ".png" : "icons/obj/" + id + ".jpg");
        new Thread(() -> {
            android.graphics.Bitmap b = null;
            try {
                java.net.HttpURLConnection c = (java.net.HttpURLConnection) new java.net.URL(url).openConnection();
                c.setConnectTimeout(8000); c.setReadTimeout(8000);
                try (java.io.InputStream in = c.getInputStream()) { b = android.graphics.BitmapFactory.decodeStream(in); }
            } catch (Exception e) { }
            final android.graphics.Bitmap fin = b;
            if (letrero == null) return;
            letrero.post(() -> {
                if (fin != null) iconos.put(id, fin); else bajando.remove(id); // si falló, se reintenta la próxima vez
                // si el consejo que se ve tiene este ícono, se vuelve a dibujar ya con él
                if (fin != null && textoActual != null && textoActual.contains("{o:" + id + "}")) { letrero.setText(conIconos(textoActual)); colocarLetrero(); }
            });
        }).start();
    }

    private void colocarLetrero() {
        if (letrero == null || pl == null) return;
        int ancho = anchoP(), alto = altoP();
        letrero.measure(View.MeasureSpec.makeMeasureSpec(dp(270), View.MeasureSpec.AT_MOST), View.MeasureSpec.makeMeasureSpec(alto, View.MeasureSpec.AT_MOST));
        int w = letrero.getMeasuredWidth(), h = letrero.getMeasuredHeight();
        pl.x = pb.x + TAM / 2 < ancho / 2 ? pb.x + TAM + dp(5) : pb.x - w - dp(5);
        pl.x = entre(pl.x, 0, ancho - w);
        pl.y = entre(pb.y + TAM / 2 - h / 2, 0, alto - h);
        try { wm.updateViewLayout(letrero, pl); } catch (Exception e) { }
    }

    private int anchoP() { return getResources().getDisplayMetrics().widthPixels; }
    private int altoP() { return getResources().getDisplayMetrics().heightPixels; }
    private static int entre(int v, int min, int max) { return Math.max(min, Math.min(v, Math.max(min, max))); }

    private void colocarGlobo() {
        if (globo == null || pg == null) return;
        int ancho = anchoP(), alto = altoP();
        pg.width = Math.min(pg.width, ancho - dp(8));
        pg.x = pb.x + TAM / 2 < ancho / 2 ? pb.x + TAM + dp(6) : pb.x - pg.width - dp(6);
        pg.x = entre(pg.x, 0, ancho - pg.width);
        // alto real del globo: si la burbuja está abajo, el globo crece hacia arriba
        globo.measure(View.MeasureSpec.makeMeasureSpec(pg.width, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(alto, View.MeasureSpec.AT_MOST));
        int h = globo.getMeasuredHeight();
        int y = pb.y + TAM / 2 > alto / 2 ? pb.y + TAM - h : pb.y - dp(4);
        pg.y = entre(y, 0, alto - h - dp(4));
        try { wm.updateViewLayout(globo, pg); } catch (Exception e) { }
    }

    private void mostrarGlobo(String texto, String[][] filas, int segundos) {
        if (globo == null) return;
        globo.removeCallbacks(ocultarGlobo);
        if (panelVisible || texto == null || texto.isEmpty()) { globo.setVisibility(View.GONE); return; }
        globoTxt.setText(texto);
        globoOps.removeAllViews();
        int maxFila = 0, total = 0;
        for (String[] f : filas) { maxFila = Math.max(maxFila, f.length); total += f.length; }
        pg.width = maxFila >= 4 ? dp(310) : total > 3 || texto.length() > 140 ? dp(280) : dp(230);
        for (final String[] ops : filas) {
          LinearLayout fila = new LinearLayout(this);
          fila.setOrientation(LinearLayout.HORIZONTAL);
          globoOps.addView(fila);
          final boolean chico = ops.length >= 4;
          for (final String op : ops) {
            Button b = new Button(this);
            b.setText(op);
            b.setAllCaps(false);
            b.setTextSize(TypedValue.COMPLEX_UNIT_SP, chico ? 10 : 13);
            b.setSingleLine(chico);
            b.setTextColor(Color.parseColor("#03201b"));
            b.setMinHeight(0); b.setMinimumHeight(0); b.setMinWidth(0); b.setMinimumWidth(0);
            b.setPadding(dp(2), dp(chico ? 6 : 8), dp(2), dp(chico ? 6 : 8));
            GradientDrawable fb = new GradientDrawable();
            // casillas vacías en gris, llenas en dorado; el micrófono en rojo
            boolean vacia = chico && !op.contains("·");
            fb.setColor(Color.parseColor(op.startsWith("🎤") ? "#e5574e" : vacia ? "#252e38" : "#14a38d"));
            if (vacia) b.setTextColor(Color.parseColor("#e8e6e3"));
            if (op.startsWith("🎤")) b.setTextColor(Color.WHITE);
            fb.setCornerRadius(dp(16));
            b.setBackground(fb);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            lp.setMargins(dp(2), dp(6), dp(2), 0);
            b.setOnClickListener(v -> {
                globoOps.removeAllViews();
                globoTxt.setText(op + " ✓");
                globo.postDelayed(ocultarGlobo, 4000); // si la app no muestra nada nuevo, se cierra solo
                panel.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.responder(" + JSONObject.quote(op) + ")", null);
            });
            String url = puente.imagenes.get(op);
            if (url != null && !url.isEmpty()) Imagenes.poner(b, url, dp(chico ? 22 : 40));
            fila.addView(b, lp);
          }
        }
        globo.setVisibility(View.VISIBLE);
        colocarGlobo();
        alerta = false; marcar(false);
        // barrita de tiempo: al vaciarse, la app toma la respuesta más lógica
        barra.animate().cancel();
        if (segundos > 0) { barra.setVisibility(View.VISIBLE); barra.setScaleX(1f); barra.animate().scaleX(0f).setDuration(segundos * 1000L).setInterpolator(new android.view.animation.LinearInterpolator()).start(); }
        else barra.setVisibility(View.INVISIBLE);
        // una pregunta se queda en pantalla hasta que la contestes (o se acabe su tiempo); un mensaje se esconde solo
        if (total == 0 && !texto.startsWith("🎤") && !texto.endsWith("…")) globo.postDelayed(ocultarGlobo, Math.min(15000, Math.max(6000, texto.length() * 80L)));
    }

    // relleno: rojo escuchando, ámbar con aviso sin leer, verde normal; borde: semáforo de pelea
    private void marcar(boolean forzarAlerta) {
        if (forzarAlerta) alerta = true;
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(Color.parseColor(escuchando ? "#e5574e" : alerta ? "#e0a23a" : "#14a38d"));
        String borde = "verde".equals(semColor) ? "#3fb67a" : "amarillo".equals(semColor) ? "#e0a23a" : "rojo".equals(semColor) ? "#e5574e" : "#0f1317";
        g.setStroke(dp("ninguno".equals(semColor) || "gris".equals(semColor) ? 2 : 4), Color.parseColor(borde));
        burbuja.setText("⚔");
        burbuja.setBackground(g);
        despertar();
    }

    // en reposo (sin tocarla, sin panel ni aviso) la burbuja se vuelve casi transparente para no tapar el juego
    private final Runnable reposo = () -> {
        if (burbuja == null || panelVisible || tocandoBurbuja || escuchando || alerta) return;
        if (lateral && enBorde() && (globo == null || globo.getVisibility() != View.VISIBLE)) meter();
        else burbuja.animate().alpha(0.35f).setDuration(600).start();
    };
    private void despertar() {
        if (burbuja == null) return;
        burbuja.removeCallbacks(reposo);
        // escondida en el borde: sale solo si la tocas, si te escucha, si hay aviso o si se abre el panel
        if (metida && !(alerta || escuchando || panelVisible || tocandoBurbuja)) return;
        if (metida) sacar(!tocandoBurbuja);
        burbuja.animate().cancel();
        burbuja.setAlpha(0.92f);
        burbuja.postDelayed(reposo, lateral ? 2500 : 4000);
    }

    /** ¿La dejaste pegada (o casi) a un borde? Solo entonces se esconde sola. */
    private boolean enBorde() { return pb.x <= dp(16) || pb.x >= anchoP() - TAM - dp(16); }

    /** Esconde la burbuja a medias en su borde (queda una pestaña para tocar). */
    private void meter() {
        if (burbuja == null || metida) return;
        metida = true;
        boolean izq = pb.x + TAM / 2 < anchoP() / 2;
        animarX(izq ? -TAM / 2 : anchoP() - TAM / 2, 220);
        burbuja.animate().cancel();
        burbuja.animate().alpha(0.6f).setDuration(220).start();
    }

    /** Saca la burbuja del borde (al tocarla: al instante, para poder arrastrarla). */
    private void sacar(boolean animado) {
        if (burbuja == null || !metida) return;
        metida = false;
        boolean izq = pb.x + TAM / 2 < anchoP() / 2;
        int guardada = pref.getInt("x", izq ? 0 : anchoP() - TAM);
        boolean mismoLado = (guardada + TAM / 2 < anchoP() / 2) == izq;
        animarX(mismoLado ? entre(guardada, 0, anchoP() - TAM) : (izq ? 0 : anchoP() - TAM), animado ? 140 : 0);
    }

    private void animarX(final int x, long ms) {
        if (mover != null) mover.cancel();
        final int x0 = pb.x;
        if (ms <= 0 || x0 == x) { pb.x = x; actualizarBurbuja(); return; }
        mover = android.animation.ValueAnimator.ofFloat(0f, 1f);
        mover.setDuration(ms);
        mover.setInterpolator(new android.view.animation.DecelerateInterpolator());
        mover.addUpdateListener(a -> { pb.x = Math.round(x0 + (x - x0) * (float) a.getAnimatedValue()); actualizarBurbuja(); });
        mover.start();
    }

    private void actualizarBurbuja() {
        if (burbuja == null) return;
        try { wm.updateViewLayout(burbuja, pb); } catch (Exception e) { }
        colocarGlobo(); colocarLetrero(); if (panelVisible) colocarPanel();
    }

    private void leerAjustes() {
        pref = getSharedPreferences("burbuja", MODE_PRIVATE);
        tam = Math.max(0, Math.min(2, pref.getInt("tam", 0)));
        lateral = pref.getBoolean("lateral", true);
    }

    /** Desde Configuración (web): aplica el tamaño de la ventana y el modo lateral al momento. */
    static void ajustes() {
        BurbujaService s = yo;
        if (s == null || s.burbuja == null) return;
        s.leerAjustes();
        if (!s.lateral && s.metida) s.sacar(true);
        if (s.panelVisible) s.colocarPanel();
        s.despertar();
    }

    // al girar la pantalla (entrar o salir del juego) la burbuja sigue pegada a su borde
    @Override
    public void onConfigurationChanged(android.content.res.Configuration c) {
        super.onConfigurationChanged(c);
        if (burbuja == null) return;
        if (mover != null) mover.cancel();
        boolean der = pb.x + TAM / 2 >= anchoP() / 2;
        pb.y = entre(pb.y, 0, altoP() - TAM);
        pb.x = metida ? (der ? anchoP() - TAM / 2 : -TAM / 2) : entre(pb.x, 0, anchoP() - TAM);
        actualizarBurbuja();
    }

    private void mostrarPanel(boolean ver) {
        if (panel == null) return;
        panelVisible = ver;
        if (ver && metida) sacar(false);
        panel.animate().cancel();
        if (ver) { panel.setAlpha(0f); panel.setScaleX(0.97f); panel.setScaleY(0.97f); }
        panel.setVisibility(ver ? View.VISIBLE : View.GONE);
        if (ver) panel.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(110).start();
        else { panel.setAlpha(1f); panel.setScaleX(1f); panel.setScaleY(1f); }
        if (asa != null) asa.setVisibility(ver ? View.VISIBLE : View.GONE);
        // con el panel abierto puede recibir el teclado; cerrado no roba nada al juego
        if (ver) pp.flags &= ~WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        else pp.flags |= WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE;
        colocarPanel();
        despertar();
        if (ver) { vigilarCapturas(); alerta = false; marcar(false); if (globo != null) globo.setVisibility(View.GONE); panel.evaluateJavascript("window.ASISTENTE && window.ASISTENTE.abrir()", null); }
    }

    // el panel va pegado a la burbuja (al lado con más espacio) y la sigue al arrastrarla
    private void colocarPanel() {
        int ancho = anchoP(), alto = altoP();
        boolean horizontal = ancho > alto; // en el juego: media pantalla de ancho y casi todo el alto
        final int[] anH = { 280, 330, 400 }, alH = { 250, 320, 420 }, anV = { 280, 320, 360 }, alV = { 340, 440, 560 };
        String k = horizontal ? "_h" : "_v";
        int w = pref.getInt("w" + k, 0), h = pref.getInt("h" + k, 0); // en dp; 0 = usar el tamaño elegido
        // en el juego el panel empieza debajo del título de la pantalla ("¡ELIGE A TU CAMPEÓN!"…): la lectura en vivo lo necesita
        int arriba = horizontal ? Math.max(dp(2), Math.round(alto * 0.075f)) : dp(2);
        int maxW = horizontal ? Math.round(ancho * 0.62f) : ancho - dp(16), maxH = horizontal ? alto - arriba - dp(6) : alto - dp(16);
        pp.width = entre(w > 0 ? dp(w) : dp(horizontal ? anH[tam] : anV[tam]), dp(220), maxW);
        pp.height = entre(h > 0 ? dp(h) : dp(horizontal ? alH[tam] : alV[tam]), dp(200), maxH);
        pp.x = pb.x + TAM / 2 < ancho / 2 ? pb.x + TAM + dp(4) : pb.x - pp.width - dp(4);
        pp.x = entre(pp.x, dp(2), ancho - pp.width - dp(2));
        pp.y = entre(pb.y - dp(16), arriba, alto - pp.height - dp(2));
        try { wm.updateViewLayout(panel, pp); } catch (Exception e) { }
        colocarAsa();
    }

    private void detalles() {
        // mantener presionado: cierra el aviso; si no hay aviso, esconde la burbuja en el borde al instante
        if (globo != null && globo.getVisibility() == View.VISIBLE) { globo.setVisibility(View.GONE); return; }
        if (!panelVisible) { tocandoBurbuja = false; meter(); }
    }

    // ---- autollenar: cuando aparece una captura nueva en la galería, se lee sola ----
    private void vigilarCapturas() {
        if (obs != null || !Captura.tienePermiso(this)) return;
        long[] u = Captura.ultima(this);
        ultimaVista = u == null ? -1 : u[0];
        obs = new android.database.ContentObserver(new android.os.Handler(android.os.Looper.getMainLooper())) {
            @Override public void onChange(boolean propio) { burbuja.removeCallbacks(revisar); burbuja.postDelayed(revisar, 900); }
        };
        try { getContentResolver().registerContentObserver(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI, true, obs); }
        catch (Exception e) { obs = null; }
    }

    private void revisarCaptura() {
        final String tapa = tapaJson(panelVisible);
        new Thread(() -> {
            long[] u = Captura.ultima(this);
            if (u == null || u[0] == ultimaVista || System.currentTimeMillis() / 1000 - u[1] > 40) return;
            long antes = ultimaVista;
            ultimaVista = u[0];
            final String r = Captura.leer(this, tapa);
            if (r.contains("\"error\"")) { ultimaVista = antes; return; } // aún se estaba guardando: se reintenta en el próximo aviso
            if (burbuja != null) burbuja.post(() -> { if (panel != null) panel.evaluateJavascript("window.WR_AUTO && window.WR_AUTO.resultado(" + JSONObject.quote(r) + ", true)", null); });
        }).start();
    }

    /** Lo que tapan la burbuja (y el panel o el globo si están abiertos), en proporción de la pantalla completa. */
    private String tapaJson(boolean conPanel) {
        try {
            android.graphics.Point p = new android.graphics.Point();
            wm.getDefaultDisplay().getRealSize(p);
            float W = p.x, H = p.y;
            org.json.JSONArray a = new org.json.JSONArray();
            // la posición real en la pantalla completa (con la muesca o las barras del sistema, x/y de la ventana se corren)
            if (!ponerVista(a, burbuja, W, H)) a.put(new org.json.JSONArray().put(pb.x / W).put(pb.y / H).put(TAM / W).put(TAM / H));
            if (conPanel && !ponerVista(a, panel, W, H)) a.put(new org.json.JSONArray().put(pp.x / W).put(pp.y / H).put(pp.width / W).put(pp.height / H));
            if (letrero != null && letrero.getVisibility() == View.VISIBLE && !ponerVista(a, letrero, W, H)) a.put(new org.json.JSONArray().put(pl.x / W).put(pl.y / H).put(letrero.getWidth() / W).put(letrero.getHeight() / H));
            if (conPanel && asa != null) ponerVista(a, asa, W, H);
            if (globo != null && globo.getVisibility() == View.VISIBLE && !ponerVista(a, globo, W, H)) a.put(new org.json.JSONArray().put(pg.x / W).put(pg.y / H).put(globo.getWidth() / W).put(globo.getHeight() / H));
            return a.toString();
        } catch (Exception e) { return null; }
    }

    private static boolean ponerVista(org.json.JSONArray a, View v, float W, float H) {
        try {
            if (v == null || v.getVisibility() != View.VISIBLE || !v.isAttachedToWindow() || v.getWidth() <= 0) return false;
            int[] o = new int[2];
            v.getLocationOnScreen(o);
            a.put(new org.json.JSONArray().put(o[0] / W).put(o[1] / H).put(v.getWidth() / W).put(v.getHeight() / H));
            return true;
        } catch (Exception e) { return false; }
    }

    /** Para el botón 📷: la burbuja tapaba su lugar actual (el panel estaba cerrado al tomar la captura). */
    static String tapa() { BurbujaService s = yo; return s == null || s.pb == null ? null : s.tapaJson(false); }

    @Override
    public void onDestroy() {
        activa = false; yo = null;
        if (vivo != null) { EnVivo v = vivo; vivo = null; v.detener("Lectura en vivo apagada (se quitó la burbuja)."); }
        try { if (obs != null) getContentResolver().unregisterContentObserver(obs); } catch (Exception e) { }
        try { if (burbuja != null) wm.removeView(burbuja); } catch (Exception e) { }
        try { if (globo != null) wm.removeView(globo); } catch (Exception e) { }
        try { if (asa != null) wm.removeView(asa); } catch (Exception e) { }
        try { if (letrero != null) { letrero.removeCallbacks(tic); wm.removeView(letrero); } } catch (Exception e) { }
        try { if (panel != null) { wm.removeView(panel); panel.destroy(); } } catch (Exception e) { }
        if (puente != null) puente.cerrar();
        super.onDestroy();
    }
}
