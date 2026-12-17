package com.darfproductions.app;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import org.json.JSONArray;
import org.json.JSONObject;

/** Elegir la obra del widget "Ocupación de la sala" (como el widget configurable de iPhone). */
public class OcupacionConfig extends Activity {
    private int id = AppWidgetManager.INVALID_APPWIDGET_ID;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Bundle extras = getIntent().getExtras();
        if (extras != null) id = extras.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        setResult(RESULT_CANCELED, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
        if (id == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }

        LinearLayout lista = new LinearLayout(this);
        lista.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        lista.setPadding(pad, dp(28), pad, pad);
        lista.setBackgroundColor(Color.rgb(11, 11, 11));

        TextView titulo = texto("¿Qué obra quieres ver?", 22, true);
        lista.addView(titulo);
        TextView sub = texto("El widget mostrará la ocupación de sus siguientes funciones.", 14, false);
        sub.setAlpha(0.7f);
        sub.setPadding(0, dp(6), 0, dp(18));
        lista.addView(sub);

        String actual = WidgetDarf.Ocupacion.obraDe(this, id);
        lista.addView(opcion("La función más próxima", "", actual.isEmpty()));
        JSONObject datos = WidgetDarf.leer(this);
        JSONArray obras = datos == null ? null : datos.optJSONArray("obras");
        for (int i = 0; obras != null && i < obras.length(); i++) {
            JSONObject o = obras.optJSONObject(i);
            if (o == null) continue;
            String oid = o.optString("id", "");
            if (oid.isEmpty()) continue;
            lista.addView(opcion(o.optString("nombre", "Obra"), oid, oid.equals(actual)));
        }
        if (obras == null || obras.length() == 0) {
            TextView nada = texto("Abre la app para que aparezcan las obras donde ves ventas.", 13, false);
            nada.setAlpha(0.7f);
            nada.setPadding(0, dp(12), 0, 0);
            lista.addView(nada);
        }
        ScrollView sv = new ScrollView(this);
        sv.setBackgroundColor(Color.rgb(11, 11, 11));
        sv.addView(lista);
        setContentView(sv);
    }

    private TextView opcion(String nombre, String oid, boolean marcada) {
        TextView t = texto((marcada ? "✓  " : "") + nombre, 16, true);
        t.setPadding(dp(18), dp(16), dp(18), dp(16));
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(18));
        g.setColor(marcada ? Color.rgb(40, 40, 46) : Color.rgb(26, 26, 30));
        t.setBackground(g);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = dp(10);
        t.setLayoutParams(lp);
        t.setOnClickListener(v -> elegir(oid));
        return t;
    }

    private void elegir(String oid) {
        Context ctx = this;
        ctx.getSharedPreferences(DarfNativoPlugin.PREFS, MODE_PRIVATE).edit().putString("ocupacion_obra_" + id, oid).apply();
        new WidgetDarf.Ocupacion().pintar(ctx, AppWidgetManager.getInstance(ctx), id);
        setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
        finish();
    }

    private TextView texto(String s, float sp, boolean negrita) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(Color.WHITE);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setGravity(Gravity.START);
        if (negrita) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
}
