package com.darfproductions.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Widgets e ícono de la app (fase 6e), la contraparte Android de DarfNativoPlugin.swift.
 *  - guardarWidget: guarda el resumen que arma la app y redibuja los widgets.
 *  - puertaIniciar / puertaTerminar: el modo puerta en vivo. Mientras se valida en la puerta, una notificación (se puede deslizar para quitarla) con
 *    cuántos han entrado de los vendidos y la cuenta regresiva a la función; se quita sola 3 horas después de empezar.
 *  - cambiarIcono / iconoActual: el ícono es un activity-alias del manifiesto (.IconoPrincipal, .IconoDorado,
 *    .IconoCasa, .IconoAcademy). El cambio se aplica cuando la app pasa a segundo plano, porque al prender y apagar alias
 *    algunos launchers cierran la app.
 */
@CapacitorPlugin(name = "DarfNativo")
public class DarfNativoPlugin extends Plugin {
    static final String PREFS = "darf_widget";
    private static final String[] NOMBRES = { "principal", "dorado", "casa", "academy" };
    private static final String[] ALIAS = { ".IconoPrincipal", ".IconoDorado", ".IconoCasa", ".IconoAcademy" };
    private String pendiente = null;

    @PluginMethod
    public void guardarWidget(PluginCall call) {
        String datos = call.getString("datos");
        if (datos == null) { call.reject("Faltan datos"); return; }
        Context ctx = getContext();
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("widget", datos).apply();
        WidgetDarf.actualizarTodos(ctx);
        call.resolve();
    }

    static final String CANAL_PUERTA = "puerta";
    static final int AVISO_PUERTA = 7001;

    @PluginMethod
    public void puertaIniciar(PluginCall call) {
        Context ctx = getContext();
        String obra = call.getString("obra", "Puerta");
        String liga = call.getString("liga", "equipo");
        long funcion = call.getLong("funcion", System.currentTimeMillis());
        int entraron = call.getInt("entraron", 0), vendidos = call.getInt("vendidos", 0);
        long fin = funcion + 3 * 3600_000L;
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || System.currentTimeMillis() > fin) { call.resolve(); return; }
        if (android.os.Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL_PUERTA) == null) {
            NotificationChannel c = new NotificationChannel(CANAL_PUERTA, "Modo puerta", NotificationManager.IMPORTANCE_LOW);
            c.setDescription("Cuántos han entrado mientras validas boletos en la puerta.");
            c.setShowBadge(false);
            nm.createNotificationChannel(c);
        }
        int pct = vendidos > 0 ? Math.round(entraron * 100f / vendidos) : 0;
        Notification.Builder b = android.os.Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(ctx, CANAL_PUERTA) : new Notification.Builder(ctx);
        b.setSmallIcon(R.drawable.ic_notificacion)
            .setContentTitle(obra + " · puerta")
            .setContentText(entraron + " de " + vendidos + " entraron · " + pct + "%")
            .setProgress(Math.max(vendidos, 1), Math.min(entraron, Math.max(vendidos, 1)), false)
            .setOngoing(false)
            .setOnlyAlertOnce(true)
            .setShowWhen(true)
            .setWhen(funcion)
            .setUsesChronometer(System.currentTimeMillis() < funcion)
            .setContentIntent(WidgetDarf.abrir(ctx, liga.startsWith("/") ? liga.substring(1) : liga, 70));
        if (android.os.Build.VERSION.SDK_INT >= 24) b.setChronometerCountDown(System.currentTimeMillis() < funcion);
        if (android.os.Build.VERSION.SDK_INT >= 26) b.setTimeoutAfter(fin - System.currentTimeMillis());
        try { nm.notify(AVISO_PUERTA, b.build()); } catch (SecurityException e) { /* sin permiso de notificaciones */ }
        call.resolve();
    }

    @PluginMethod
    public void puertaTerminar(PluginCall call) {
        NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(AVISO_PUERTA);
        call.resolve();
    }

    @PluginMethod
    public void iconoActual(PluginCall call) {
        JSObject r = new JSObject();
        r.put("nombre", pendiente != null ? pendiente : actual());
        call.resolve(r);
    }

    @PluginMethod
    public void cambiarIcono(PluginCall call) {
        String nombre = call.getString("nombre", "principal");
        if (indice(nombre) < 0) { call.reject("Ícono desconocido"); return; }
        pendiente = nombre.equals(actual()) ? null : nombre;
        JSObject r = new JSObject();
        r.put("nombre", nombre);
        call.resolve(r);
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        if (pendiente == null) return;
        PackageManager pm = getContext().getPackageManager();
        int quiero = indice(pendiente);
        // Primero se prende el nuevo y luego se apagan los demás, para que nunca quede la app sin ícono.
        pm.setComponentEnabledSetting(componente(quiero), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP);
        for (int i = 0; i < ALIAS.length; i++) {
            if (i != quiero) pm.setComponentEnabledSetting(componente(i), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
        }
        pendiente = null;
    }

    private String actual() {
        PackageManager pm = getContext().getPackageManager();
        for (int i = 1; i < ALIAS.length; i++) {
            if (pm.getComponentEnabledSetting(componente(i)) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return NOMBRES[i];
        }
        return "principal";
    }

    private ComponentName componente(int i) {
        return new ComponentName(getContext().getPackageName(), "com.darfproductions.app" + ALIAS[i]);
    }

    private static int indice(String nombre) {
        for (int i = 0; i < NOMBRES.length; i++) if (NOMBRES[i].equals(nombre)) return i;
        return -1;
    }
}
