package com.darfproductions.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Plugin propio de la app (widgets e ícono); los de npm se registran solos.
        registerPlugin(DarfNativoPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
