# Lo que hay que actualizar en la página para que coincida con la app

Lista viva (2026-12-14). Cada punto dice qué falta en la página (web/ y la base) y por qué. Lo que ya quedó igual se
marca como hecho.

## Ya quedó igual (PR #82, fusionado)
- [x] Wallet desde la app (la web acepta la sesión de la app).
- [x] Boletos con zona y la lista completa de lo que incluye (pantalla, PDF y Wallet).
- [x] "Voy a ir" con el logo de un solo color.
- [x] Revisión de llaves de Wallet en `/cuenta/wallet/estado`.

## Hay que construir en la página (y en la base)

### 1. Requisitos antes de empezar (nuevo)
- [ ] Función en la base `mis_requisitos()` que diga qué le falta a cada persona por obra:
  - Elenco o integrante (taller, escuela, obra): correo, WhatsApp, expediente completo y, si es menor, datos del tutor
    (ya existe `expediente_falta`; se le suma WhatsApp y correo).
  - Equipo: además identificación oficial, datos de pago (`mi_datos_pago_falta`, ya existe) y contrato.
- [ ] En Mi cuenta y en el portal de la obra: pantalla "Antes de empezar" que se muestra primero mientras falte algo
  (hoy solo sale un aviso en notificaciones).
- [ ] Expediente por pasos (Tus datos · Tutor · Emergencia · Salud · Medidas opcional), guardando en cada paso.

### 2. Identificación oficial del equipo (nuevo)
- [ ] Documento personal (no por obra): INE, pasaporte u otra; frente y atrás; bucket privado.
- [ ] Revisión por producción o las cabezas (aprobado / por revisar), igual que los documentos de hoy.

### 3. Contratos (nuevo)
- [ ] Tabla de contratos: persona, obra (o Casa DARF), PDF privado, vigente desde y hasta, quién lo subió y cuándo.
- [ ] En el panel (solo página): subir el contrato de alguien del equipo con su vigencia; ver vigentes y por vencer.
- [ ] En Mi cuenta (página y app): "Mi contrato" con vigencia, días que quedan, ver y guardar copia, y anteriores.
- [ ] Aviso cuando un contrato está por vencer (a la persona y a producción).

### 4. Honorarios
- [ ] Cuánto has ganado por obra (Showman, Grease, Madrigal, Casa DARF) además del total del año.
- [ ] Separar "recibido" de "por confirmar": un pago en efectivo no cuenta como recibido hasta que la persona toca
  "Recibí el efectivo" (hoy existe "Ya me llegó", pero el total no los separa).
- [ ] Comprobante también para el efectivo (recibo firmado), no solo para la transferencia.
- [ ] "No lo recibí o el monto no coincide": que avise a las cabezas.

### 5. Equipo en la app (usa lo que ya hay; revisar que alcance)
- [ ] Taquilla express: misma función de la taquilla de la página, con cobro en efectivo, transferencia o terminal y
  la venta a nombre de quien vende. Revisar que la base acepte "terminal" y ventas sin asiento elegido (por zona).
- [ ] Audiciones en el teléfono solo recepción y solicitudes (calificar, votar y cast siguen en la página).
- [ ] Puerta, pasar lista, órdenes, cobranza y verificar pagos: ya existen en la base (`check_in_ticket`,
  `puerta_*`, `beneficio_*`, etc.). No requieren cambios salvo que aparezca algo al construirlos.

### 6. Detalles de la página que la app ya resolvió
- [ ] Mi cuenta ordenada por secciones con una línea de ayuda en cada opción (Boletos y compras · Club Fan · En escena
  con DARF · Tu camino · Ajustes · DARF Productions).
- [ ] Videos: en la app se ven con miniatura propia; revisar que en la página tampoco haya emojis ni textos cortados.

## Audiciones (fase 6d de la app)
- `web/src/lib/audicion-vivo-rules.ts` línea ~161: variable `r` sin usar (`([r, ids])` → `([, ids])`). Mientras no se corrija, la app copia `enLaFila`, `quienSigue`, `esperando` y `companeros` en `app/src/lib/audiciones-equipo.ts`; al corregirlo, importarlas de la web.
- La recepción y la revisión de solicitudes ya están en la app; en la web conviene que la vista de celular de Solicitudes use los mismos botones (No cumple / Regresar / Aprobar).
