# Pruebas de la app (para hacer al final)

Con la versión más reciente de TestFlight (iPhone) y el apk de prueba (Android). Marca cada una con [x] cuando pase.
Si algo falla, anota qué pasó (pantalla, qué tocaste y qué salió).

## 1. Entrar y cuenta
- [ ] Entrar con correo y contraseña; con Google; con Apple (iPhone).
- [ ] "Olvidé mi contraseña": llega el correo, el enlace abre la app y deja poner una nueva.
- [ ] Cuenta: credencial con QR, Compras y pagos (pestañas Boletos y pagos / Eventos), Club Fan, Mis audiciones, Notificaciones con su número.
- [ ] Ajustes: día / noche / automático, cambiar ícono, editar mis datos y foto, contraseña.
- [ ] Ayuda: contacto, WhatsApp, páginas legales (se abren dentro de la app).
- [ ] Eliminar cuenta (con una cuenta de prueba).
- [ ] La cuarta pestaña: con permisos de panel dice "Equipo"; alguien solo del elenco ve "Mi obra"; un fan no ve ninguna.

## 2. Público
- [ ] Cartelera, página de una obra (ficha, canciones, elenco, galería, videos).
- [ ] Comprar con asiento y con entrada general; promo; preventa; pago por WhatsApp.
- [ ] Mis boletos: deslizar, PDF, traspasar, agregar a Apple Wallet / Google Wallet.
- [ ] Zona Fans y audiciones (registrarse, subir archivos).
- [ ] Widgets en la pantalla de inicio (función y equipo) e ícono automático.

## 3. Mi obra (elenco o taller)
- [ ] Con una sola obra, la pestaña entra directo; con varias, sale la lista.
- [ ] Hoy: "Voy" y quitarlo; "Voy tarde" (pide hora y razón); "No puedo ir" (respeta el límite de horas).
- [ ] Avisos: "Enterado" quita el punto rojo.
- [ ] Mis documentos: subir un PDF y una foto; "Ver archivo".
- [ ] Mis pagos: adeudo, mensualidades, subir comprobante, Estado de cuenta (PDF), Recibo PDF de un pago.
- [ ] Mis evaluaciones: se ve la boleta y baja el PDF.
- [ ] Ensayos pasados con mi asistencia; materiales se abren (PDF, pista, video).
- [ ] Pedir o avisar: documento, pago y otra solicitud; cancelar una pendiente.
- [ ] La obra: funciones, lugares (abre mapas), "Escribir" a alguien del equipo, reparto, cumpleaños, preguntas.
- [ ] Una notificación de "Mi producción" (cuotas, solicitudes) abre la sección correcta.

## 4. Lo mío y Mi equipo
- [ ] Mis honorarios: solo salen mis pagos (probar con una cabeza de DARF); "Ya me llegó", "No me llegó", Recibo PDF.
- [ ] Contratos, Antes de empezar, expediente, perfil profesional, mis ventas.
- [ ] Mi equipo de producción: marcar una nota como atendida y deshacer; Enterado en un aviso; abrir y comentar un archivo; entrar a una videollamada.

## 5. Equipo (panel en el teléfono)
- [ ] Hoy: pendientes abren la pantalla correcta (órdenes, entregas, solicitudes del elenco, audiciones, eventos, notas del equipo).
- [ ] Solicitudes del elenco: aprobar una falta, rechazar con razón, aprobar un pago con monto.
- [ ] Ventas: órdenes, cobranza, verificar un pago.
- [ ] Taquilla express: asiento y entrada general.
- [ ] Pasar lista en un ensayo.
- [ ] Audiciones: recepción con QR, "Llegó", aprobar solicitudes completas.
- [ ] Eventos, lista VIP, entregas de beneficios.

## 6. Día de función (con una función de prueba)
- [ ] Abrir Día de función con internet: conteo en vivo y "Listo para trabajar sin internet · respaldo de las …".
- [ ] Escanear puerta en línea: boleto bueno, repetido, de otra función, pase del Club Fan.
- [ ] Poner el teléfono en modo avión: sale "No hay conexión con DARF" y "Este teléfono sigue con la puerta".
- [ ] Sin internet: boleto bueno → "Puede pasar"; el mismo otra vez → "Ya entró".
- [ ] Sin internet: QR que no está en el respaldo → "No pasa" / "Pasa (se revisa)".
- [ ] Sin internet: Buscar por nombre y "Marcar entrada".
- [ ] Sin internet: Entregas → entregar un beneficio.
- [ ] Sin internet: Vender 2 de entrada general en efectivo (baja el "quedan").
- [ ] Cerrar la app y volver a abrirla sin internet: no se pierde nada de lo registrado.
- [ ] Quitar el modo avión: "Volvió el internet · subir todo" → resumen con Entradas, Entregas, Ventas y "Para revisar".
- [ ] En otro teléfono: aparece "La puerta siguió sin internet en el teléfono de …; ya se subió".
- [ ] En el panel web: la venta sin internet aparece como orden y las entradas cuentan.
- [ ] Doble registro a propósito (dos teléfonos sin internet escanean el mismo boleto): el resumen lo marca para revisar.

## 7. Avisos push (cuando estén Firebase, la llave de APNs y la parte del servidor)
- [ ] Notificaciones › "Activar avisos": sale el permiso del sistema; al aceptar, la tarjeta desaparece.
- [ ] Ajustes › Avisos dice "Avisos activos".
- [ ] Desde el panel web, mandar un aviso a mi cuenta: llega con la app cerrada (iPhone y Android).
- [ ] Con la app abierta, el aviso también aparece arriba.
- [ ] Tocar el aviso abre su pantalla en la app (boleto, Mi obra › Pagos, solicitudes, etc.).
- [ ] Negar el permiso: la tarjeta explica cómo activarlos en Ajustes del teléfono.
- [ ] Cerrar sesión: ya no llegan avisos de esa cuenta a este teléfono.
- [ ] Entrar con otra cuenta en el mismo teléfono: llegan solo los de la nueva cuenta.
