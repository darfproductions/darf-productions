# DARF — app móvil (iOS y Android)

App nativa de DARF hecha con **Capacitor**: una interfaz propia para el teléfono (Vite + React + TypeScript)
dentro de proyectos nativos de iOS (`ios/`) y Android (`android/`). Usa **la misma base de Supabase** que la web
2.0 (`web/`) y **las mismas reglas**: importa los archivos puros de `web/src/lib` con el alias `@`
(cartelera, pósters, kit de colores, contraste…), así que la lógica vive en un solo lugar.

Diseño: lienzo "DARF App — Diseño visual" (modo noche, modo día y funciones del celular).

## Qué hace hoy

| Pantalla | Qué hace | Datos |
|---|---|---|
| Inicio | Saludo, obra destacada, accesos rápidos, más obras, botón día/noche | `productions`, `performances`, `productions_desde` (igual que la portada de la web) |
| Obras | En cartelera, Próximamente y Archivo | lo mismo, agrupado con `agrupar()` de la web |
| Obra | Con los colores de la obra; funciones, zonas y precios (si la obra los muestra), cómo llegar, compartir | `productions`, `performances`, `performance_price_categories` |
| Boletos | QR de boletos pagados, pendientes con WhatsApp, funciones pasadas | `orders` + `tickets` de la persona (RLS) |
| Cuenta | Apariencia (Auto, Día o Noche), Club de Fans, contacto, aviso de privacidad, términos, cerrar sesión | sesión de Supabase |
| Eliminar cuenta | Dentro de la app (lo piden las tiendas), con las mismas reglas que la web | RPC `account_delete` (0077) |
| Acceso | Entrar o crear cuenta: Apple, Google, o correo y contraseña (con captcha) | Supabase Auth |

**Modo día y noche:** cada obra trae su kit de colores (el mismo de la web) para un modo; el otro se deriva con
`lib/tema.ts` (en día, una versión aclarada del tono de la obra; en noche, una oscurecida), siempre con contraste
de al menos 4.5:1. Pruebas en `src/lib/tema.test.ts`.

Todavía abre la web dentro de la app para: comprar (`/comprar/[función]`), recuperar contraseña, confirmar el
correo al crear cuenta, Club de Fans, audiciones e historial.

## Trabajar en tu computadora

```bash
cd app
cp .env.example .env.local   # valores públicos; nunca la service_role key
npm install
npm run dev                  # http://localhost:5173 (en el navegador, tamaño teléfono)
npm test                     # pruebas
npm run build                # revisa tipos y genera dist/
```

## Probar en un teléfono

Necesitas **Xcode** (Mac) para iOS y **Android Studio** para Android.

```bash
npm run sync          # construye y copia dist/ a ios/ y android/
npx cap open ios      # abre Xcode → elige tu iPhone → ▶
npx cap open android  # abre Android Studio → elige tu teléfono → ▶
```

Ícono y pantalla de arranque: las imágenes fuente están en `recursos/`. Si cambian:
`npx capacitor-assets generate --assetPath recursos --ios --android`.

## Compilar en la nube (sin Xcode ni Android Studio)

El flujo `.github/workflows/app-movil.yml` compila en las computadoras de GitHub (gratis: el repositorio es público).

- **Android:** cada envío a `app-movil` genera un `.apk` de prueba. En GitHub → **Actions** → la corrida más reciente
  de "App móvil (compilar)" → **Artifacts** → `darf-android`. Se descarga un .zip con el `.apk`; en el teléfono,
  ábrelo y permite "instalar apps de origen desconocido".
- **iPhone:** se compila en una Mac de GitHub y se sube a **TestFlight** al publicar una etiqueta `app-v…`
  (por ejemplo `app-v0.1.0`, desde GitHub → Releases) o con un envío a `app-movil` cuyo mensaje lleve
  `[testflight]`. Necesita una sola vez:
  1. App Store Connect → Apps → **+** → Nueva app: iOS, nombre DARF, Bundle ID `com.darfproductions.app`.
  2. App Store Connect → **Users and Access → Integrations → App Store Connect API** → generar una llave con rol
     **Admin** (para que GitHub pueda firmar). Anotar *Issuer ID* y *Key ID*; descargar el `.p8` (solo una vez).
  3. GitHub → el repositorio → **Settings → Secrets and variables → Actions → New repository secret**:
     `APPLE_TEAM_ID` (Membership details), `ASC_ISSUER_ID`, `ASC_KEY_ID` y `ASC_KEY_P8` (el contenido completo del
     `.p8`, abierto con un editor de texto, incluidas las líneas BEGIN y END).

## Entrar con Apple y con Google

- **Google** (iPhone, Android y navegador): flujo OAuth con PKCE de Supabase (`src/lib/entrar-social.ts`). Se abre la
  pantalla de Google en el navegador del sistema y Supabase regresa a la app con
  `com.darfproductions.app://auth/callback?code=…` (registrado en `ios/App/App/Info.plist` y en
  `android/app/src/main/AndroidManifest.xml`); `App.tsx` cambia el código por la sesión. Usa el mismo proveedor de
  Google que ya usa la web.
- **Apple en iPhone:** ventana nativa con Face ID mediante el complemento propio `plugins/darf-apple` (Swift, sin
  dependencias externas). Entrega un token que Supabase acepta con `signInWithIdToken` (Client ID
  `com.darfproductions.app`). El permiso "Sign in with Apple" está en `ios/App/App/App.entitlements`.
- **Apple en Android y en el navegador:** la página de Apple, igual que Google (Services ID
  `com.darfproductions.web`).

### Configuración (hecha el 21 de noviembre de 2026)

- Supabase → Redirect URLs: `com.darfproductions.app://auth/callback`.
- Apple Developer: App ID `com.darfproductions.app` y Services ID `com.darfproductions.web` con Sign in with Apple
  (dominio y regreso: `qgywscczyzuqinutuvak.supabase.co`, `https://qgywscczyzuqinutuvak.supabase.co/auth/v1/callback`).
- Supabase → Providers → Apple: Client IDs `com.darfproductions.web,com.darfproductions.app` (el de la web primero)
  y el secreto generado con la llave de Apple.
- ⚠️ **El secreto de Apple vence cada 6 meses** (el actual, alrededor del 21 de mayo de 2027). Hay un recordatorio
  programado para el 7 de mayo de 2027. Si vence, Apple deja de funcionar en la web y en Android (en iPhone no).
- **Google Play:** con una etiqueta `app-v…`, un envío cuyo mensaje lleve `[play]` o el botón "Run workflow" con
  "play" marcado, se compila el `.aab` firmado (Artifacts → `darf-play`). La firma usa la *llave de subida*
  (Play App Signing guarda la llave final). Secretos: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`,
  `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Con el secreto `PLAY_SERVICE_ACCOUNT_JSON` (cuenta de servicio con
  acceso a la app en Play Console) además se sube solo a **Prueba interna** como borrador. La primera versión se
  sube a mano en Play Console.
- **Avisos push:** el secreto `GOOGLE_SERVICES_JSON` (Firebase) activa los avisos en Android; el envío lo hace la
  Edge Function `push-app` de Supabase (trigger en `notifications`), con sus secretos `APNS_KEY_P8`, `APNS_KEY_ID`,
  `APNS_TEAM_ID`, `APNS_BUNDLE_ID` (opcional) y `FCM_SERVICE_ACCOUNT`.

## Pendientes antes de publicar

1. **Probar el captcha en un iPhone.** En iOS la dirección de la app es `capacitor://app.darfproductions.com`; hay
   que confirmar que Turnstile la acepte (en Android es `https://app.darfproductions.com`, ya permitido en
   Cloudflare). Google no pasa por el captcha; correo y Apple sí.
2. **Avisos push del servidor:** la app ya registra el teléfono (`push_registrar`, migración 0193); 0193 ya está
   aplicada y `push-app` publicada; solo faltan las llaves (APNs y Firebase) en sus secretos.
3. Cuenta de Google Play, fichas de las tiendas y revisión de Apple. Lista de pruebas: `PRUEBAS.md`.
4. **Privacidad en las tiendas:** respuestas listas en `TIENDAS-PRIVACIDAD.md` (App Privacy de Apple y Seguridad de
   los datos de Google). El manifiesto de Apple ya está en `ios/App/App/PrivacyInfo.xcprivacy`.
5. **Cuenta de prueba para el revisor de Apple** (con boletos y dentro de una obra) y decidir cómo se presenta el
   Club Fan (si da contenido digital dentro de la app, Apple puede pedir su sistema de compras).
