# Respuestas de privacidad para las tiendas

Para llenar **App Store Connect → App Privacy** y **Google Play Console → Seguridad de los datos**.
Coincide con el manifiesto `ios/App/App/PrivacyInfo.xcprivacy` (2026-12-19). Si la app empieza a usar analíticas,
ubicación o publicidad, hay que actualizar este archivo, el manifiesto y las dos tiendas.

## Resumen
- **Rastreo / publicidad:** no. La app no tiene anuncios ni SDK de analíticas, y no comparte datos con terceros para publicidad.
- **Todos los datos van ligados a la cuenta** de la persona y se usan **solo para que la app funcione** (cuenta,
  boletos, obras, pagos entre la persona y DARF). No se venden.
- **Cifrado en tránsito:** sí (HTTPS a Supabase y a darfproductions.com).
- **La persona puede borrar su cuenta y sus datos** desde la app: Cuenta → Ajustes → Eliminar cuenta (también en la página).
- **Aviso de privacidad:** https://www.darfproductions.com/privacidad

## Apple — App Privacy
"¿Recopilas datos de esta app?" → **Sí**. Para cada tipo: *Linked to the user* = Sí · *Used for tracking* = No ·
Propósito = **App Functionality**.

| Categoría en Apple | Tipo | Para qué |
|---|---|---|
| Contact Info | Name | Cuenta, boletos a nombre de la persona, credencial |
| Contact Info | Email Address | Entrar, recibos, avisos |
| Contact Info | Phone Number | WhatsApp para pagos y avisos de la obra |
| Contact Info | Physical Address | Expediente de elenco y equipo (dirección) |
| Health & Fitness | Health | Expediente de elenco y talleres (alergias, condiciones; solo producción lo ve) |
| Financial Info | Other Financial Info | Datos de pago para honorarios del equipo y comprobantes de pago |
| User Content | Photos or Videos | Foto de perfil, documentos, comprobantes, videos de audición |
| User Content | Other User Content | Notas, solicitudes, comentarios del equipo |
| Identifiers | User ID | Identificador de la cuenta |
| Identifiers | Device ID | Token para mandar notificaciones al teléfono |
| Purchases | Purchase History | Órdenes y boletos |

No se recopila: ubicación, contactos, historial de navegación, búsquedas, datos de uso, diagnósticos, información
sensible (raza, religión, etc.), datos de tarjeta (los pagos se hacen fuera de la app, por transferencia o en taquilla).

## Google Play — Seguridad de los datos
- ¿La app recopila o comparte datos? **Recopila: sí. Comparte: no** (Supabase es proveedor de servicio, no cuenta como compartir).
- ¿Los datos se cifran en tránsito? **Sí.**
- ¿La persona puede pedir que se borren sus datos? **Sí**, desde la app y en la página.
- Para cada tipo: recopilado · no compartido · **no es opcional** salvo los marcados · propósito **Funcionalidad de la app** y **Administración de la cuenta**.

| Sección en Google | Tipo |
|---|---|
| Información personal | Nombre · Dirección de correo · Número de teléfono · Dirección · IDs de usuario |
| Información financiera | Historial de compras · Otra información financiera (datos para honorarios; opcional, solo equipo) |
| Salud y actividad física | Información de salud (opcional, solo elenco y talleres) |
| Fotos y videos | Fotos · Videos (opcional) |
| Mensajes / contenido | Otro contenido generado por el usuario (opcional) |
| ID del dispositivo u otros | ID del dispositivo (token de notificaciones) |

Permisos de Android: Internet y Cámara (escanear boletos y gafetes, fotos de documentos).

## Para la revisión de Apple (Notas para el revisor)
- Cuenta de prueba: **la crea Diego** (correo y contraseña) con boletos comprados y dentro de una obra, para que se
  vea Mi obra. Ponerla en *App Review Information → Sign-in required*.
- Texto sugerido para las notas:
  > DARF Productions es una compañía de teatro musical en Querétaro. La app es para el público (cartelera, boletos
  > para funciones presenciales) y para el elenco y el equipo de cada obra (ensayos, avisos, pagos de la producción).
  > Los boletos son para funciones en vivo y se pagan por transferencia o en taquilla (servicios presenciales, guía
  > 3.1.3(e)). La cuenta de prueba ya tiene boletos y pertenece a una obra.
- Pendiente de decidir: cómo se presenta el **Club Fan** si su membresía da contenido digital dentro de la app
  (guía 3.1.1).
