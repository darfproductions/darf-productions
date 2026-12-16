package com.darfproductions.app;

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
