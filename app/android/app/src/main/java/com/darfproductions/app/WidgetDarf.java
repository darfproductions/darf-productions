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
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;
import android.graphics.Typeface;
import android.view.View;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Widgets de DARF en Android (fase 6e), iguales a los de iOS (DarfWidgets.swift). Solo dibujan el resumen
 * que guarda la app (DarfNativoPlugin.guardarWidget); sin red ni sesión.
 *   - Funcion: "Mi próxima función" (cuenta regresiva); sin boletos, la cartelera.
 *   - Equipo: Hoy en DARF (si la app ya mandó la vista "hoy"); si no, pendientes y lugares vendidos.
 *   - Fase 1 (widgets-vistas.ts): Agenda, Show, Llamado, Pendientes, Semaforo, Ocupacion, Apartados, Honorarios y Clase.
 *     Cada uno llega armado (etiqueta, cifra, renglones, color y liga) y se dibuja con el mismo diseño (Generico).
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
        for (Class<?> c : new Class<?>[] { Funcion.class, Equipo.class, Agenda.class, Show.class, Llamado.class, Pendientes.class, Semaforo.class, Ocupacion.class, Apartados.class, Honorarios.class, Clase.class, Asistencia.class }) {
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

    static void linea(RemoteViews v, int id, CharSequence t, int tinta) {
        v.setViewVisibility(id, t == null || t.length() == 0 ? View.GONE : View.VISIBLE);
        v.setTextViewText(id, t == null ? "" : t);
        v.setTextColor(id, tinta);
    }

    // ── Mi próxima función ──

    public static class Funcion extends WidgetDarf {
        @Override
        RemoteViews dibujar(Context ctx, JSONObject datos, boolean ancho) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_darf);
            v.setViewVisibility(R.id.avance, View.GONE);
            JSONObject b = datos == null ? null : datos.optJSONObject("boleto");
            JSONObject c = datos == null ? null : datos.optJSONObject("cartelera");
            Date d = b == null ? null : fecha(cadena(b, "inicia"));
            if (b != null && d != null) {
                int tinta = color(cadena(b, "texto"), Color.WHITE);
                fondo(v, color(cadena(b, "fondo"), FONDO));
                long dias = dia(d) - dia(new Date());
                String hora = texto(d, "HH:mm");
                linea(v, R.id.etiqueta, "TU BOLETO", color(cadena(b, "acento"), Color.rgb(250, 204, 77)));
                linea(v, R.id.numero, dias <= 0 ? "Hoy" : dias == 1 ? "Mañana" : String.valueOf(dias), tinta);
                linea(v, R.id.unidad, dias <= 1 ? hora : "días", tinta);
                linea(v, R.id.titulo, cadena(b, "obra"), tinta);
                String zona = cadena(b, "zona");
                linea(v, R.id.linea1, cadena(b, "lugar") + (ancho && zona != null ? " · " + zona : ""), tinta);
                String venue = cadena(b, "venue");
                String detalle = texto(d, "EEEE d 'de' MMMM · HH:mm");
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
                linea(v, R.id.linea1, (venue != null ? venue : "") + (f != null ? (venue != null ? " · " : "") + texto(f, "d MMM · HH:mm") : ""), Color.WHITE);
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
            JSONObject hoy = vista(datos, "hoy");
            if (hoy != null) return Generico.pintarVista(ctx, hoy, ancho, FONDO);
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_darf);
            v.setViewVisibility(R.id.avance, View.GONE);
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
                linea(v, R.id.linea1, obra == null ? null : obra + (f != null ? " · " + texto(f, "d MMM HH:mm") : ""), Color.WHITE);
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

    static JSONObject vista(JSONObject datos, String clave) {
        JSONObject vs = datos == null ? null : datos.optJSONObject("vistas");
        return vs == null ? null : vs.optJSONObject(clave);
    }

    // ── Fase 1: un mismo diseño para todas las vistas armadas por la app ──

    public abstract static class Generico extends WidgetDarf {
        abstract String clave();
        abstract String vacio();
        int fondoColor() { return FONDO; }

        @Override
        RemoteViews dibujar(Context ctx, JSONObject datos, boolean ancho) {
            JSONObject v = vista(datos, clave());
            if (v != null) return pintarVista(ctx, v, ancho, fondoColor());
            RemoteViews r = new RemoteViews(ctx.getPackageName(), R.layout.widget_darf);
            fondo(r, fondoColor());
            r.setViewVisibility(R.id.avance, View.GONE);
            linea(r, R.id.etiqueta, null, Color.WHITE);
            linea(r, R.id.numero, "DARF", Color.WHITE);
            linea(r, R.id.unidad, null, Color.WHITE);
            linea(r, R.id.titulo, null, Color.WHITE);
            linea(r, R.id.linea1, vacio(), Color.WHITE);
            linea(r, R.id.linea2, null, Color.WHITE);
            r.setOnClickPendingIntent(R.id.raiz, abrir(ctx, "", 9));
            return r;
        }

        static RemoteViews pintarVista(Context ctx, JSONObject v, boolean ancho, int fondoColor) {
            RemoteViews r = new RemoteViews(ctx.getPackageName(), R.layout.widget_darf);
            fondo(r, fondoColor);
            String color = cadena(v, "color");
            SpannableStringBuilder etq = new SpannableStringBuilder();
            if (color != null) punto(etq, color);
            etq.append(cadena(v, "etiqueta") == null ? "" : cadena(v, "etiqueta"));
            linea(r, R.id.etiqueta, etq, Color.WHITE);
            String n2 = cadena(v, "numero2");
            // Ocupación como en el panel: pagados en verde (grande) y reservados en amarillo (más chico, al lado).
            linea(r, R.id.numero, cadena(v, "numero"), n2 != null ? Color.parseColor("#22c55e") : Color.WHITE);
            if (n2 != null) linea(r, R.id.unidad, n2, Color.parseColor("#f2b544"));
            else linea(r, R.id.unidad, cadena(v, "unidad"), Color.WHITE);
            linea(r, R.id.titulo, cadena(v, "titulo"), Color.WHITE);
            if (!v.isNull("avance") && v.has("avance")) {
                r.setViewVisibility(R.id.avance, View.VISIBLE);
                double a = Math.max(0, Math.min(1, v.optDouble("avance", 0)));
                double b = v.isNull("avance2") ? 0 : Math.max(0, Math.min(1 - a, v.optDouble("avance2", 0)));
                r.setProgressBar(R.id.avance, 100, (int) Math.round(a * 100), false);
                r.setInt(R.id.avance, "setSecondaryProgress", (int) Math.round((a + b) * 100));
            } else {
                r.setViewVisibility(R.id.avance, View.GONE);
            }
            JSONArray filas = v.optJSONArray("filas");
            boolean todas = v.optBoolean("todas", false);
            int max = todas ? (ancho ? 8 : 5) : (ancho ? 4 : 2);
            SpannableStringBuilder sb = new SpannableStringBuilder();
            int n = 0;
            for (int i = 0; filas != null && i < filas.length() && n < max; i++) {
                JSONObject f = filas.optJSONObject(i);
                if (f == null) continue;
                if (n > 0) sb.append(todas && ancho && n % 2 == 1 ? "     " : "\n");
                String c = cadena(f, "c");
                if (c != null) punto(sb, c);
                int ini = sb.length();
                sb.append(cadena(f, "t") == null ? "" : cadena(f, "t"));
                sb.setSpan(new StyleSpan(Typeface.BOLD), ini, sb.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
                String d = cadena(f, "d");
                if (d != null && !d.isEmpty()) sb.append("  ·  ").append(d);
                n++;
            }
            r.setInt(R.id.linea1, "setMaxLines", Math.max(1, n));
            linea(r, R.id.linea1, sb, Color.WHITE);
            linea(r, R.id.linea2, null, Color.WHITE);
            String liga = cadena(v, "liga");
            r.setOnClickPendingIntent(R.id.raiz, abrir(ctx, liga == null ? "" : liga.replaceFirst("^/", ""), Math.abs((liga == null ? "" : liga).hashCode()) % 10000 + 100));
            return r;
        }

        static void punto(SpannableStringBuilder sb, String hex) {
            int ini = sb.length();
            sb.append("● ");
            sb.setSpan(new ForegroundColorSpan(color(hex, Color.WHITE)), ini, ini + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
    }

    public static class Agenda extends Generico {
        String clave() { return "agenda"; }
        String vacio() { return "Abre la app para ver lo que sigue en tu calendario."; }
    }
    public static class Show extends Generico {
        String clave() { return "show"; }
        String vacio() { return "Aquí verás cuánto falta para tu siguiente show."; }
        @Override int fondoColor() { return Color.rgb(52, 15, 235); }
    }
    public static class Llamado extends Generico {
        String clave() { return "llamado"; }
        String vacio() { return "Aquí verás tu próximo ensayo o llamado."; }
    }
    public static class Pendientes extends Generico {
        String clave() { return "pendientes"; }
        String vacio() { return "Para el equipo de DARF: tus pendientes del panel."; }
    }
    public static class Semaforo extends Generico {
        String clave() { return "semaforo"; }
        String vacio() { return "Para producción y dirección: cómo va cada obra."; }
    }
    /** Ocupación: cada widget puede mostrar una obra elegida (OcupacionConfig); sin elegir, la función más próxima. */
    public static class Ocupacion extends Generico {
        String clave() { return "ocupacion"; }
        String vacio() { return "Para quien ve ventas: la ocupación de la sala."; }

        static String obraDe(Context ctx, int id) {
            return ctx.getSharedPreferences(DarfNativoPlugin.PREFS, Context.MODE_PRIVATE).getString("ocupacion_obra_" + id, "");
        }

        @Override
        void pintar(Context ctx, AppWidgetManager am, int id) {
            Bundle o = am.getAppWidgetOptions(id);
            boolean ancho = o != null && o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0) >= 200;
            JSONObject datos = leer(ctx);
            String obra = obraDe(ctx, id);
            JSONObject v = obra.isEmpty() ? null : vista(datos, "ocupacion:" + obra);
            am.updateAppWidget(id, v != null ? pintarVista(ctx, v, ancho, fondoColor()) : dibujar(ctx, datos, ancho));
        }

        @Override
        public void onDeleted(Context ctx, int[] ids) {
            android.content.SharedPreferences.Editor e = ctx.getSharedPreferences(DarfNativoPlugin.PREFS, Context.MODE_PRIVATE).edit();
            for (int id : ids) e.remove("ocupacion_obra_" + id);
            e.apply();
        }
    }
    public static class Apartados extends Generico {
        String clave() { return "apartados"; }
        String vacio() { return "Para quien opera ventas: apartados por vencer."; }
    }
    public static class Honorarios extends Generico {
        String clave() { return "honorarios"; }
        String vacio() { return "Aquí verás tus honorarios cuando tengas pagos."; }
    }
    public static class Asistencia extends Generico {
        String clave() { return "asistencia"; }
        String vacio() { return "Para maestros y encargados: la asistencia de tu grupo esta semana."; }
    }
    public static class Clase extends Generico {
        String clave() { return "clase"; }
        String vacio() { return "Para maestros y encargados: tu pase de lista o tu siguiente clase."; }
    }
}
