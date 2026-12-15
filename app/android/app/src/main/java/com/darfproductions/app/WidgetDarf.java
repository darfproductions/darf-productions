package com.darfproductions.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONObject;

/**
 * Widgets de DARF en Android (fase 6e), iguales a los de iOS (DarfWidgets.swift). Solo dibujan el resumen
 * que guarda la app (DarfNativoPlugin.guardarWidget); sin red ni sesión.
 *   - Funcion: "Mi próxima función" (cuenta regresiva); sin boletos, la cartelera.
 *   - Equipo: pendientes y la siguiente función con lugares vendidos.
 */
public abstract class WidgetDarf extends AppWidgetProvider {
    static final TimeZone MX = TimeZone.getTimeZone("America/Mexico_City");
    static final Locale ES = new Locale("es", "MX");
    static final int FONDO = Color.rgb(11, 11, 11);

    abstract RemoteViews dibujar(Context ctx, JSONObject datos, boolean ancho);

    @Override
    public void onUpdate(Context ctx, AppWidgetManager am, int[] ids) {
        for (int id : ids) pintar(ctx, am, id);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context ctx, AppWidgetManager am, int id, Bundle opciones) {
        pintar(ctx, am, id);
    }

    void pintar(Context ctx, AppWidgetManager am, int id) {
        Bundle o = am.getAppWidgetOptions(id);
        boolean ancho = o != null && o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) >= 200;
        am.updateAppWidget(id, dibujar(ctx, leer(ctx), ancho));
    }

    /** Redibuja todos los widgets (lo llama la app al guardar un resumen nuevo). */
    static void actualizarTodos(Context ctx) {
        AppWidgetManager am = AppWidgetManager.getInstance(ctx);
        for (Class<?> c : new Class<?>[] { Funcion.class, Equipo.class }) {
            int[] ids = am.getAppWidgetIds(new ComponentName(ctx, c));
            if (ids.length == 0) continue;
            Intent i = new Intent(ctx, c).setAction(AppWidgetManager.ACTION_APPWIDGET_UPDATE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids);
            ctx.sendBroadcast(i);
        }
    }

    static JSONObject leer(Context ctx) {
        String t = ctx.getSharedPreferences(DarfNativoPlugin.PREFS, Context.MODE_PRIVATE).getString("widget", null);
        if (t == null) return null;
        try { return new JSONObject(t); } catch (Exception e) { return null; }
    }

    // ── Utilidades ──

    static String cadena(JSONObject o, String k) {
        return o == null || o.isNull(k) ? null : o.optString(k, null);
    }

    static Date fecha(String iso) {
        if (iso == null) return null;
        try {
            String limpio = iso.replaceFirst("\\.\\d+", "").replace("Z", "+00:00");
            return new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).parse(limpio);
        } catch (Exception e) { return null; }
    }

    static String texto(Date d, String formato) {
        SimpleDateFormat f = new SimpleDateFormat(formato, ES);
        f.setTimeZone(MX);
        return f.format(d);
    }

    static int color(String hex, int otro) {
        try { return hex != null && hex.startsWith("#") && hex.length() == 7 ? Color.parseColor(hex) : otro; } catch (Exception e) { return otro; }
    }

    static long dia(Date d) {
        Calendar c = Calendar.getInstance(MX);
        c.setTime(d);
        c.set(Calendar.HOUR_OF_DAY, 12); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
        return c.getTimeInMillis() / 86_400_000L;
    }

    static PendingIntent abrir(Context ctx, String ruta, int codigo) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("com.darfproductions.app://ir/" + ruta), ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, codigo, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void fondo(RemoteViews v, Integer solido) {
        v.setViewVisibility(R.id.fondo_solido, solido != null ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.fondo_degradado, solido != null ? View.GONE : View.VISIBLE);
        if (solido != null) v.setInt(R.id.fondo_solido, "setColorFilter", solido);
    }

    static void linea(RemoteViews v, int id, String t, int tinta) {
        v.setViewVisibility(id, t == null || t.isEmpty() ? View.GONE : View.VISIBLE);
        v.setTextViewText(id, t == null ? "" : t);
        v.setTextColor(id, tinta);
    }

    // ── Mi próxima función ──

    public static class Funcion extends WidgetDarf {
        @Override
        RemoteViews dibujar(Context ctx, JSONObject datos, boolean ancho) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_darf);
            JSONObject b = datos == null ? null : datos.optJSONObject("boleto");
            JSONObject c = datos == null ? null : datos.optJSONObject("cartelera");
            Date d = b == null ? null : fecha(cadena(b, "inicia"));
            if (b != null && d != null) {
                int tinta = color(cadena(b, "texto"), Color.WHITE);
                fondo(v, color(cadena(b, "fondo"), FONDO));
                long dias = dia(d) - dia(new Date());
                String hora = texto(d, "h:mm a").toLowerCase(ES);
                linea(v, R.id.etiqueta, "TU BOLETO", color(cadena(b, "acento"), Color.rgb(250, 204, 77)));
                linea(v, R.id.numero, dias <= 0 ? "Hoy" : dias == 1 ? "Mañana" : String.valueOf(dias), tinta);
                linea(v, R.id.unidad, dias <= 1 ? hora : "días", tinta);
                linea(v, R.id.titulo, cadena(b, "obra"), tinta);
                linea(v, R.id.linea1, cadena(b, "lugar"), tinta);
                String venue = cadena(b, "venue");
                String detalle = texto(d, "EEEE d 'de' MMMM · h:mm a");
                linea(v, R.id.linea2, ancho ? detalle.substring(0, 1).toUpperCase(ES) + detalle.substring(1) + (venue != null ? " · " + venue : "") : null, tinta);
                v.setOnClickPendingIntent(R.id.raiz, abrir(ctx, "boletos", 1));
            } else if (c != null) {
                fondo(v, null);
                linea(v, R.id.etiqueta, "CARTELERA DARF", Color.WHITE);
                linea(v, R.id.numero, null, Color.WHITE);
                linea(v, R.id.unidad, null, Color.WHITE);
                linea(v, R.id.titulo, cadena(c, "obra"), Color.WHITE);
                Date f = fecha(cadena(c, "inicia"));
                String venue = cadena(c, "venue");
                linea(v, R.id.linea1, (venue != null ? venue : "") + (f != null ? (venue != null ? " · " : "") + texto(f, "d MMM · h:mm a") : ""), Color.WHITE);
                double desde = c.optDouble("desde", 0);
                linea(v, R.id.linea2, desde > 0 ? "Desde $" + Math.round(desde) : null, Color.WHITE);
                v.setOnClickPendingIntent(R.id.raiz, abrir(ctx, "obras/" + cadena(c, "id"), 2));
            } else {
                fondo(v, null);
                linea(v, R.id.etiqueta, null, Color.WHITE);
                linea(v, R.id.numero, "DARF", Color.WHITE);
                linea(v, R.id.unidad, null, Color.WHITE);
                linea(v, R.id.titulo, null, Color.WHITE);
                linea(v, R.id.linea1, "Abre la app para ver tu próxima función.", Color.WHITE);
                linea(v, R.id.linea2, null, Color.WHITE);
                v.setOnClickPendingIntent(R.id.raiz, abrir(ctx, "", 3));
            }
            return v;
        }
    }

    // ── Equipo ──

    public static class Equipo extends WidgetDarf {
        @Override
        RemoteViews dibujar(Context ctx, JSONObject datos, boolean ancho) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_darf);
            JSONObject e = datos == null ? null : datos.optJSONObject("equipo");
            fondo(v, FONDO);
            linea(v, R.id.etiqueta, "EQUIPO DARF", Color.WHITE);
            if (e != null) {
                int n = e.optInt("pendientes", 0);
                linea(v, R.id.numero, String.valueOf(n), Color.WHITE);
                linea(v, R.id.unidad, n == 1 ? "pendiente" : "pendientes", Color.WHITE);
                String obra = cadena(e, "obra");
                Date f = fecha(cadena(e, "funcion"));
                linea(v, R.id.titulo, null, Color.WHITE);
                linea(v, R.id.linea1, obra == null ? null : obra + (f != null ? " · " + texto(f, "d MMM h:mm a") : ""), Color.WHITE);
                linea(v, R.id.linea2, obra != null && !e.isNull("vendidos") ? e.optInt("vendidos") + " lugares vendidos" : null, Color.WHITE);
            } else {
                linea(v, R.id.numero, null, Color.WHITE);
                linea(v, R.id.unidad, null, Color.WHITE);
                linea(v, R.id.titulo, null, Color.WHITE);
                linea(v, R.id.linea1, "Abre la pestaña Equipo para ver tus pendientes.", Color.WHITE);
                linea(v, R.id.linea2, null, Color.WHITE);
            }
            v.setOnClickPendingIntent(R.id.raiz, abrir(ctx, "equipo", 4));
            return v;
        }
    }
}
