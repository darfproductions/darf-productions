# DARF Productions — Changelog

Historial de cambios significativos al proyecto (esquema de datos,
arquitectura, decisiones de producto). No es un changelog de cada commit —
para eso está `git log`. Este documento registra *por qué* cambió algo, no
solo *qué*.

## 2026-12-13 — 0173: Ventas ordenada para ejecutar el plan de ventas

- Diego pidió reordenar Ventas para trabajar el plan de Showman (1,000 lugares, $150,000 nuevos) y que sirva igual para Encanto, Grease y las demás: **todo configurable por obra** y **sin perder ninguna página de antes**. La pestaña "Boletos" de la obra ahora se llama **Ventas** y tiene 10 secciones: Resumen · Órdenes (con Taquilla y Venta física) · Cobranza · Mapa de lugares · Vendedores y códigos · Instituciones y grupos · Cortesías · Dinero y conciliación (con Corte de caja) · Acceso el día de la función (Hoy, Puerta, Lista VIP, Entregas) · Configuración (Plan y metas, Paquetes e incentivos, Mensajes de WhatsApp, Funciones, Zonas y mapa, Beneficios, Preventa, Descuentos). Las rutas de antes no cambian. Arriba de cada sección, el selector de función (4:00 · 7:00 · ambas).
- Base (0173, solo agrega; nada de lo que existe cambia): `venta_config`, `venta_canales`, `venta_metas_semana`, `venta_plantillas`, `venta_paquetes`, `venta_incentivos`, `venta_premios`, `venta_metas_vendedor`, `instituciones` (+ pagos de aportación), `cortesia_solicitudes`, `cobranza_contactos`; columnas nuevas en `orders` (canal, institución, nota, fecha límite propia, paquete, comprobante, cuenta, verificación del pago, descuento especial); carpeta privada `comprobantes`. Funciones: `ventas_tablero`, `ventas_ordenes`, `ventas_vendedores`, `lugares_funcion`, `acceso_vip`, `orden_datos_venta`, `orden_aplicar_paquete`, `orden_cambiar_funcion`, `boleto_cambiar_asiento`, `boleto_precio`, `orden_aprobar_descuento`, `orden_verificar_pago`, `cortesia_decidir` (pasarse del tope solo el Director), `cortesia_entregar`. Permisos nuevos: `ventas.configurar`, `cortesias.aprobar`, `dinero.verificar`, `instituciones.gestionar` (Producción y Dirección de la obra los tienen; a Pato, Regina, Emiliano… se les dan en Permisos). Todo queda en la bitácora.
- Liberar = cancelar el apartado con motivo "Liberado" (misma función de siempre). Los paquetes se aplican desde el panel a una orden; no cambian lo que ve el público al apartar. Los códigos de vendedor no cambian. Mensajes siempre con "aparta tu lugar" y "lugares".
- Script DEV: `supabase/dev/apply_0173_dev.sql` (incluye el plan de Showman ya cargado: canales con metas, cortes semanales, paquetes, premios, tope 60, WhatsApp, fecha límite 18 dic). Para deshacer: `supabase/dev/deshacer_0173_dev.sql`.

## 2026-12-13 — 0172: barras de progreso de venta

- Diego quería ver cómo va la venta de un vistazo. En **Ventas** (cada obra, sus próximas 3 funciones) y en **Boletos** de la obra (todas, con las pasadas aparte) hay una barra por función de 0 a su capacidad: primero en verde los boletos pagados y enseguida en ámbar los apartados, con los números (pagados, apartados, quedan, de cuántos). Al tocar una función se abre una barra igual por zona (Exclusivo, VIP, Preferente…). Reemplaza la lista "Ocupación por función" de Boletos.
- `ventas_progreso(pid)` (solo lectura; ventas.ver, ventas.operar o reportes.ver): capacidad igual a `performance_capacity`; pagados = boletos activos de órdenes aprobadas (con cortesías); apartados = de órdenes pendientes; los asientos bloqueados sin boleto (venta física apartada) se muestran aparte y no cuentan en "quedan". Script DEV: `supabase/dev/apply_0172_dev.sql`.

## 2026-12-12 — 0171: tareas con fotos

- Diego quería asignar tareas y que le suban fotos de lo hecho. Quien maneja el equipo de una obra (`equipo.gestionar`) crea la tarea en **Equipo y elenco → Equipo → Tareas**: título, qué hay que hacer, fecha límite opcional y para quién (equipo, elenco o los dos; "Elegir a todos" por grupo). A cada persona le llega aviso (tipo `tarea`) y la ve en **Mi cuenta → Mis tareas**.
- Queda lista con que una de esas personas la marque (con nota opcional); a quien la creó le llega aviso. Se puede regresar a pendiente. Fotos opcionales, hasta 10 por tarea, comprimidas en el navegador (1600 px) y guardadas en la carpeta privada `tareas` (`<obra>/<tarea>/<archivo>`); se ven con liga temporal.
- Tablas `tareas` y `tarea_fotos` (solo lectura con RLS; todo cambio por funciones: `tarea_crear`, `tarea_marcar`, `tarea_agregar_foto`, `tarea_quitar_foto`, `tarea_borrar`, `tareas_obra`, `mis_tareas`, `tarea_personas`). Script DEV: `supabase/dev/apply_0171_dev.sql`.

## 2026-11-29 — Venta física: hojas como PDF carta

- Las hojas de boletos impresos ahora se descargan como **PDF tamaño carta** hecho en el servidor (`lib/hojas-boletos.tsx`): cada hoja se dibuja con el diseño aprobado y Montserrat (como la medalla, con ImageResponse) y el PDF la pone a tamaño carta. En blanco y negro los logos van en negro sólido. Se agregan Montserrat Regular y Bold a `assets/fuentes`. Para que cargue rápido y pese poco, lo fijo del boleto se dibuja y se guarda una vez por lote; de cada boleto solo van los recortes que cambian y el QR en vectores (100 boletos: ~12 s y ~2.5 MB). Al tocar imprimir se avisa «Preparando el PDF…». Como página web, Safari y el iPhone la escalaban y la partían (61–65 páginas); el PDF trae una página de frentes y una de reversos (en espejo) por hoja.
- Sin migración.

## 2026-11-29 — 0170: venta física eligiendo en el mapa

Diego no quería elegir el lote por la «sección» del asiento (centro, izquierda…), sino con el mapa y sus zonas
(Preferente, VIP…), y poder seleccionar una fila completa.
- `lote_fisico_crear_asientos(funcion, nombre, asientos)` aparta exactamente los asientos elegidos. Los que ya no
  estén libres se saltan y se avisa cuántos.
- Apartar usa el mapa de Taquilla con tres formas de elegir:
  - un botón por zona con sus libres;
  - tocar un asiento y luego «Seleccionar fila completa» (misma fila del mismo bloque);
  - asientos sueltos.
- En el boleto impreso y en la lista, «Sección» es la zona del mapa. `lote_fisico_crear`, por sección y filas, queda
  sin usar.

## 2026-11-29 — 0169: venta física con boletos impresos

Diego vende en ferias y escuelas, donde la gente no compra en línea con un QR. Pidió apartar un bloque de asientos,
imprimirlos para recortar y, al final, marcar cuáles se vendieron y liberar los que sobraron, sin que aparezcan como
solicitudes de venta.

Cómo funciona:
- **Apartar** (`lote_fisico_crear`): toma los asientos libres y con precio de una sección, o de las filas elegidas.
  - Los bloquea en `blocked_seats` y les da un QR y un folio en `lote_boletos`.
  - No crea pedidos: no son solicitudes, no vencen y no cuentan como venta.
- **Vender** (`lote_fisico_vender`): crea un pedido ya pagado por cada boleto, con su método de pago.
  - El boleto lleva el mismo QR impreso y el asiento se desbloquea.
  - Pasa en la puerta como cualquiera, y se busca por folio porque el folio va en el nombre del comprador.
- **Liberar** (`lote_fisico_liberar`): desbloquea los que sobraron. Si ya no queda ninguno apartado, el lote se cierra.
- En la puerta, un boleto impreso que no se marcó vendido sale «No encontrado».

Pantallas:
- Pestaña «Venta física» en Boletos: lotes y botón para apartar.
- Página de cada lote: imprimir, y marcar vendidos o liberar.
- `imprimir`: hojas carta de 6 u 8 boletos, a color (colores y logo del kit de la obra) o en blanco y negro.
  - Doble cara: al frente el logo horizontal de DARF, el logo de la obra, el asiento y el QR; atrás la función, el
    lugar, las puertas, la zona y el precio, el folio y el contacto.
  - Los reversos van en espejo para voltear por el lado largo.
  - El diseño lo aprobó Diego.

## 2026-11-24 — 0168: grupos de ensamble y documento del cast

Diego, en la junta del cast de Teen Beach Movie, pidió:
- grupos de ensamble además del ensamble general;
- el cast dividido por protagonistas, apoyo, grupos y ensamble general;
- descargarlo antes de mandar;
- desde cada personaje, buscar a alguien y ponerlo ahí.

Cambios:
- `audition_roles.categoria`: protagonista, apoyo o ensamble (grupo). Si está vacía, se usa la del personaje de la obra.
  - Solo agrega una columna: el cast ya armado no cambia.
- `audition_cast_personaje` recibe la categoría.
- El tablero trae la categoría.
- Al mandar, quien queda en un grupo de ensamble recibe una oferta de Ensamble con el nombre del grupo.
- Pantalla:
  - el tablero va por secciones;
  - cada personaje tiene «+ Agregar a alguien…»;
  - «Agregar un personaje o grupo de ensamble» con Tipo.
- Descargas: «Documento del cast» (`cast/documento`, para guardar como PDF) y Excel (`exportar/cast`).

## 2026-11-24 — 0167: ajuste del cast con resultados, desempate y solo Dirección general

Diego quería que, al cerrar la votación, el ajuste del cast mostrara antes que nada los resultados. También que la
propuesta resolviera empates y que el cast solo lo moviera el director de la obra en la junta. Y que ahí mismo se
pudieran inventar personajes. Los resultados antes no tenían una pantalla propia.
- Propuesta (`_audition_propuesta`, igual en `votacion-rules.ts`), del personaje más importante al menos:
  - Gana el más votado.
  - Empate: más «Opción 1» de los jueces, luego el promedio, luego el número de turno.
  - Si el más votado ya quedó en un personaje más importante, pasa al siguiente más votado.
  - Cada caso se anota en `auditions.propuesta_notas` y se ve en el tablero y en los resultados.
  - Antes, un empate metía a los dos y el personaje se quedaba vacío si el ganador ya tenía papel.
- Permiso nuevo `audiciones.cast`. Lo tienen Dirección general y los administradores, y se puede dar a otro rol.
  - Lo piden mover, agregar o quitar personajes, regresar a la votación y mandar.
  - Quien gestiona la audición ve todo, pero no mueve.
- `audition_resultados(aid)`: por personaje, el ranking (votos, Opción 1, promedio), las abstenciones, qué votó cada juez,
  quién está en el cast y la nota. Lo ven la dirección y los jueces, en «Cast» y en «Votación».
- En el ajuste se pueden agregar personajes y asignarlos (`audition_cast_personaje`). También quitar los que quedaron
  vacíos y sin votos.
- «Elegir callback» ya pregunta si el callback es hoy mismo u otra fecha (fecha, hora y lugar), igual que «Terminar
  audiciones». Usa `audition_cerrar_ronda`, que manda el QR por correo si es otra fecha. La barra de etapas ya no
  tiene «Siguiente: Callback» suelto. «Solo guardar la selección» guarda sin avisar.
- La prueba de 0089 se actualizó a la regla nueva (empate y segundo lugar).

## 2026-11-24 — 0166: evaluaciones de todos los jueces, votación en PDF y expediente

Diego quería, antes de votar, una tabla con lo que puso cada juez de cada aspirante. En la votación quería tocar a
alguien y ver eso mismo, y al final descargar la votación en PDF y un expediente con todo.
- `audition_evaluaciones(aid)` reúne calificaciones, opciones de personaje y notas de cada juez por ronda.
  - La dirección lo ve siempre.
  - Los jueces lo ven a partir de la votación (decisión de Diego). Antes cada juez solo ve lo suyo, para no influirse.
- `audition_expediente(aid)` (solo la dirección) junta:
  - datos y conteos;
  - jueces;
  - quién pasó a callback;
  - entrevistas;
  - votos por personaje con qué votó cada juez;
  - cast y ofertas.
  - Los votos y el cast salen ya cerrada la votación, igual que en pantalla.
- Pantallas:
  - Excel de evaluaciones (`exportar/evaluaciones`), en «Elegir callback», Calificaciones y Votación.
  - «Ver evaluaciones» por persona en la votación y en «Elegir callback».
  - `votacion/pdf` y la pestaña «Expediente».
  - Los PDF son páginas para «Guardar como PDF» desde el navegador, sin librerías nuevas (decisión de Diego).

## 2026-11-24 — 0165: «Separar» ya no se deshace al reordenar

Diego: separaba a alguien de su grupo y al «Cambiar el orden» se volvía a juntar, porque reordenar junta primero a
quienes se mencionaron en «¿Con quién pasas?». «Separar» ahora marca a la persona (`no_juntar`) y ya no se junta sola;
«Pasan juntos» a mano quita la marca. En «Pasan en grupo» (Solicitudes, Día de la audición y Modo audición) se ven
los grupos armados, con «Separar» por persona o «Separar todo el grupo».

## 2026-11-24 — Formularios que no se borran, códigos de descuento y cortesías

Diego: al fallar un formulario se borraba todo lo escrito (React vacía el formulario al mandar). `ActionForm` y el nuevo
`FormSinBorrar` (que ahora usan todos los formularios de la página: panel, Mi cuenta, audiciones, entrar, contacto…)
mandan sin que se vacíen; solo se limpian los de alta (comentarios, materiales, solicitudes…) cuando se guardó bien. El código de descuento avisa antes de mandar si lleva algo que
no se permite (solo letras, números, guion o guion bajo; sin espacios ni &). En las solicitudes pendientes de Boletos,
«Aprobar como cortesía» aprueba la orden y la deja en $0 con su motivo (boletos válidos).

## 2026-11-23 — 0164: Invitación directa con la inscripción cerrada

Diego: cerrar la inscripción pero dejar entrar todavía a alguien invitándolo. La invitación directa del panel (con el
correo de su cuenta) le abre la inscripción aunque ya haya cerrado por estado o por fecha, mientras la convocatoria
esté abierta o cerrada (no en borrador ni finalizada). La página le dice que tiene una invitación y le muestra el
formulario; en Mi cuenta, «Te invitaron a audicionar» también sale con la inscripción cerrada.

## 2026-11-23 — 0163: «Todos llegan» sin hora falsa

Diego: si se usa «Todos llegan», la hora de llegada no es real. `audition_applications.llegada_asumida`: quien se dio
por llegado dice «Se dio por llegado» en la lista y en su ficha; si escanea su QR o se marca «Sí vino», vuelve a ser
una llegada real con su hora.

## 2026-11-23 — 0162: Día de la audición, «Todos llegan»

Diego: en algunas audiciones (escuelas) es más fácil dar por llegados a todos y marcar solo a quien faltó. Opción por
audición en Día de la audición (`auditions.asumir_llegada`, apagada por omisión): al encenderla todos los de la lista
quedan como llegados con su turno (no las solicitudes sin aprobar); «Faltó» los saca de la fila (`falto_at`) y «Sí
vino» los regresa. Si alguien escanea su QR después, deja de contar como falta.

## 2026-11-21 — 0161: Honorarios, cómo quiere cobrar cada quien

Diego: en Mi cuenta, Mis honorarios, cada quien elige transferencia o efectivo y pone su CLABE y titular, siempre (aunque
prefiera efectivo; se valida el dígito verificador y se adivina el banco). Mientras falte, le sale un aviso arriba de
sus notificaciones (`mi_datos_pago_falta`), como el del expediente. A Pato le salen todas en Honorarios (El mes y los cierres) junto al pago de cada
persona, con botón para copiar. Mis honorarios solo le sale a los creativos de cada obra y al elenco de obras
profesionales (o a quien ya tenga pagos): `mis_honorarios_aplica`, `hon_datos_pago`, `hon_mis_datos_pago_guardar`.

## 2026-11-21 — 0160: Aviso de expediente incompleto

Diego: a todo el equipo (quien tiene créditos en DARF) le sale un aviso en sus notificaciones, en el panel y en Mi
cuenta, mientras a su expediente personal le falte algo. Todo es obligatorio menos las medidas de vestuario
(`expediente_falta`, `mi_expediente_falta`); si es menor, también los datos del tutor. Nueva página Mi cuenta, Mi
expediente (`/cuenta/expediente`) para llenarlo sin entrar a una obra.

## 2026-11-21 — 0159: Personas, edad, género y expediente

Diego: en Personas, ver de quien es del equipo (con créditos en DARF) su edad, su género y entrar a su expediente
personal; y el directorio en dos listas, Equipo DARF (con créditos) y Usuarios. El expediente personal guarda ahora el
género (`person_files.genero`). `persona_datos(uid)` (Casa DARF con Personas o admin) trae edad, género y la obra cuyo
expediente se abre; de quien no tiene créditos no trae nada.

## 2026-11-20 — Editar ensayos y otros llamados (montaje, ensayo general…)

Diego: poder corregir un ensayo si algo cambia y tener llamados que no dependen de la hora de una función. En la página
de cada ensayo, «Editar ensayo» (título, fecha y horario, lugar, notas y a quién del elenco se cita; con opción de
copiar título, lugar, notas y citados a los siguientes de la serie). En Funciones, Llamados, «Otros llamados» abre el
formulario de Ensayos con el título puesto (Montaje, Ensayo general, Prueba de sonido…), para elegir horario y a quién
se cita. En el calendario los ensayos y llamados salen con su título tal cual (0158).

## 2026-11-20 — 0158: Audiciones en el calendario del equipo

Diego: a los jueces (y al resto del equipo de una audición) no les salían las audiciones en Mi calendario. Cada
audición tiene ahora «Horario del equipo» (`audition_jornadas`: fecha, de qué hora a qué hora, lugar y nota). Si no se
configura, cada día sale de la primera a la última hora de los horarios de inscripción. También sale el callback en
otra fecha, para el equipo y para quien fue llamado; el turno del aspirante lleva su hora de fin.

## 2026-11-20 — 0157: Ensayos sin asistencia

Diego: hay ensayos donde no se toma asistencia pero deben salir en los calendarios. `rehearsals.sin_asistencia`: el
ensayo sale en Mi cuenta y en Mi calendario DARF, pero no se abre, nadie pasa lista (ni con QR ni al cerrar), no genera
faltas ni retardos y no hay "Voy / No puedo ir". Se marca al crearlo o en su página (también para los siguientes de la
serie); solo si todavía no tiene asistencia registrada. Scripts DEV de Showman: citar al equipo los sábados y domingos
y a Patricio González los martes.

## 2026-11-20 — 0156: Mi calendario DARF

Diego: que cada quien vea sus ensayos, llamados y funciones en su calendario (Google, Apple, Outlook), sin ver lo de
los demás. Cada cuenta tiene una liga privada (`calendario_ligas`, `mi_calendario_liga`) para suscribirse; el archivo
(`/calendario/mi/<liga>`, `calendario_eventos`) trae solo lo de esa persona: ensayos y llamados a los que está citada,
funciones de sus obras (elenco o equipo), funciones con boleto suyo, eventos del Club Fan y su turno de audición. La
liga se puede cambiar desde Mi cuenta (la anterior deja de servir). Se pide que se revise cada hora; Google tarda más.

## 2026-11-20 — 0155: Secciones que sí aplican a una obra

Diego: el tipo de producción manda algunas secciones a «Más · No aplica a este tipo» (por ejemplo Vendedores en una
Escuela), pero a veces sí aplican. `productions.secciones_extra` guarda las que se encendieron para esa obra: vuelven a
su lugar. Se encienden con «Sí aplica a esta obra» en la misma página o en la ficha (Tipo de producción). Lo de
boletería sigue dependiendo de «Vende boletos por DARF».

## 2026-11-20 — 0154: Entregar un beneficio con el escáner de la puerta

Diego: usar el mismo escáner para entregar beneficios. En Puerta se elige «Entregar un beneficio», el beneficio y
«Iniciar entrega»; cada boleto escaneado dice qué hacer (`beneficio_escaneo`):
- Acceso: sí o no; se registra y cuenta como su entrada.
- Experiencia, atención u otro: se registra al escanear. Uno por compra: sirve cualquier boleto de la orden, una vez.
- Souvenir: cuántos le tocan a la orden, cuántos ya se le dieron y cuántos faltan; «Entregar 1» o «Entregar los N».

## 2026-11-20 — 0153: Votación por cast y «Ver todos los personajes»

Diego: en la votación cada juez debe poder armar su cast eligiendo a cualquiera que audicionó, no solo a quienes algún
juez marcó como opción; las opciones 1, 2 y 3 sirven de referencia. Y los jueces deben poder ver todos los personajes
con su descripción para proponer a alguien para un personaje por el que no se inscribió.
- `audition_vote` acepta a cualquiera que audicionó en la ronda de votación (`audition_votable`).
- `audition_vote_cast`: «Subir mi cast» guarda todos los votos del juez de una vez.
- `audition_voting` trae `mi_opcion` por candidato y `aspirantes` (todos los votables). La propuesta del cast no cambia:
  el más votado de cada personaje.
- Pantalla del juez: botón «Ver todos los personajes» con la ficha de cada uno comparada con quien está en escena.

## 2026-11-19 — 0152: Honorarios parte 3 (cierres de temporada, reserva y recibos con folio)

Especificación sección 7. Al terminar una temporada se calcula la ganancia de la obra y se reparte con su reparto de
cierre; la reserva lleva su saldo y los préstamos a las obras; cada pago tiene un recibo con folio.
- `hon_cierres` + `hon_cierre_partidas`: boletos (automáticos desde las órdenes aprobadas, Pato puede corregirlos),
  patrocinios, costos y préstamos a devolver. `hon_cierre_cerrar` guarda el pago de cada persona
  (`hon_cierre_personas`, con `titulo` para que la persona lo vea sin ver el cierre), devuelve los préstamos a la
  reserva y le suma el sobrante del redondeo.
- `hon_reserva_movs`: préstamos, devoluciones y ajustes; el saldo suma además la reserva de cada mes cerrado.
- Folio `H-AAAA-0001` al marcar pagado (meses y cierres); los pagos ya marcados reciben el suyo.
- Mi cuenta: Mis honorarios muestra los cierres de temporada (con «Ya me llegó») y un recibo imprimible por pago
  (`/cuenta/honorarios/recibo/...`), que dice que no es factura fiscal.

## 2026-11-19 — 0151: Honorarios por obra (todo configurable desde Panel, Honorarios)

Diego: el sistema no puede servir solo para Grease, Madrigal y Showman; una obra nueva puede tener otra mensualidad y
otras reglas, y hay que poder marcar entre qué obras se comparte la bolsa compartida y la renta del salón. Todo se
configura desde el panel de Honorarios (lo hace Pato), no dentro de cada obra.
- `hon_obra_reglas` (por obra, con vigencia): reserva %, tope de emergencia %, % creativo, % compartido (el resto se
  queda en la empresa), gastos propios, si entra al fondo común y el reparto de su cierre.
- `hon_compartidas` + `hon_compartida_obras` (con vigencia): bolsas compartidas y qué obras aportan a cada una. Las
  asignaciones usan `compartida:<id>`.
- `hon_gastos` + `hon_gasto_versiones` (con vigencia): gastos compartidos (renta del salón, gastos varios…) con monto
  y entre qué obras se dividen en partes iguales.
- hon_config queda solo con lo global: recargo, redondeo, umbral y % del fondo común, Casa DARF y meta de la reserva.
- Se pasó lo que había: reglas de la configuración vigente a cada obra (Showman con su 40/45/0/15), "Compartida" entre
  las obras con mensualidad y la renta y gastos varios como gastos compartidos entre ellas.
- Motor: `calcularMes` con reglas por obra, gastos compartidos y varias compartidas; el fondo común solo entre las
  obras que participan. Las pruebas A–D siguen dando lo mismo; pruebas nuevas para un taller con otra mensualidad y
  renta propia, renta compartida entre tres, compartida entre algunas y lo que se queda en la empresa.
- Panel: Honorarios, Obras y reglas (lo general y la lista de obras), una página por obra, Compartidos y Bolsas.
- Pagar al equipo: en un mes cerrado, "Marcar pagado" (la foto de la transferencia es opcional; se puede subir después) la comprime al
  máximo en el navegador (lado mayor 1000 px, calidad 0.4: una captura de 3.7 MB queda en ~20 KB) al bucket privado
  `honorarios` (AAAA-MM/<persona>/…); `hon_marcar_pagado`. La persona ve "Pagado", su comprobante y confirma
  "Ya me llegó" (`hon_ya_me_llego`). El comprobante lo ven solo las cabezas y la persona.

## 2026-11-19 — 0150: Honorarios, parte 2 (el mes)

- `hon_pagos_mes(periodo)`: las mensualidades que cuentan (sin inscripciones, sin anuladas, de obras con mensualidad):
  del día siguiente al 2.º sábado del mes anterior al 2.º sábado del mes; si el mes anterior está cerrado, también los
  tardíos que se registraron después. Un mes cerrado devuelve los pagos que selló.
- `hon_mes_obra` (emergencia usada por obra y mes), `hon_fondo_aprobaciones` + `hon_fondo_aprobar` / `hon_fondo_aprobado`
  (cada cabeza aprueba desde su cuenta; se aplica si aprueban todas y hay alerta de alumnos).
- `hon_cerrar_mes`: solo cabezas, desde el 2.º sábado y en orden; sella los pagos (`hon_mes`), guarda `hon_meses`
  (resultado completo con los pagos que contó) y `hon_mes_personas` (pago, bruto, desglose, fondo). Un pago sellado ya
  no cambia de fecha. `hon_es_mi_persona` para que cada quien vea lo suyo (corrige la regla de 0149).
- Panel: Honorarios, El mes (cobrado, descuentos, neto, bolsas, fondo común, pagos por persona, pagos incluidos,
  cerrar). El cierre se recalcula en el servidor. Mi cuenta: "Mis honorarios" con el desglose por bolsa.

## 2026-11-19 — 0149: Honorarios, parte 1 (configuración, bolsas, fecha de pago y recargo)

Diego y Patricio mandaron la especificación del módulo de honorarios (documento del 18 nov 2026). Decisiones de Diego:
Encanto = La Familia Madrigal; cada mes de reparto junta lo que entró del día siguiente al 2.º sábado del mes anterior
hasta el 2.º sábado del mes; la fecha que cuenta es la que pone quien cobra (el alumno no sube comprobante); el pago
pasa al 1.er sábado con corte el 2.º; solo las 4 cabezas ven y configuran; el fondo común lo aprueba cada cabeza desde
su cuenta (parte 2); al cierre también se redondea a 10 pesos; los préstamos de la reserva los registra Patricio.
- Motor de cálculo puro (`web/src/lib/honorarios-rules.ts`): mes por obra, fondo común, redondeo, reserva del mes y
  cierre de temporada. Las pruebas A, B, C y D del documento dan exactamente lo mismo.
- Base (0149): `hon_config` (versiones con vigencia), `hon_obras` (con mensualidad o solo temporada; reparto de cierre
  propio para Showman), `hon_asignaciones` (persona + bolsa + % + desde/hasta; `hon_asignacion_guardar` guarda el
  historial). `hon_cabeza()` (casa_cargos.directivo o el Director); permiso `casa.recargos` para perdonar recargos.
- Pagos: `fecha_pago` (la real; nunca futura) y `recargo` en member_payments y member_payments_ficha. En las obras con
  mensualidad del módulo, una mensualidad pagada después del 2.º sábado de su mes lleva el recargo de la configuración
  (`hon_pago_fecha`). `hon_recargo_perdonar`. Al pasar pagos de una ficha a su cuenta se conservan fecha y recargo.
- Panel: Honorarios, Configuración y Bolsas y porcentajes (solo cabezas). En el expediente y en Cuotas, "Fecha en que
  pagó", el recargo y "Perdonar recargo".
- La mensualidad sale de production_fees; "Se paga el primer sábado, corte el segundo" ya existía (`vence_sabado`).
- Pendiente (parte 2 y 3): cálculo y cierre del mes, vistas de Patricio y de cada integrante, aprobación del fondo
  común, cierre de temporada, reserva y préstamos, pagos con comprobante y recibo.

## 2026-11-19 — 0148: todo Casa DARF entra a todas las obras; borrar una obra, solo el Director

Diego: quienes son Casa DARF deben tener acceso a todas las obras. Antes eso dependía de casa.producciones, que además
dejaba crear y BORRAR obras (así se borró Grease).
- `casa_obras()` (= `es_casa(auth.uid())`): cualquier rol de Casa DARF da todos los permisos de obra en todas las
  producciones (`has_perm`, `my_panel_access`, `maneja_funciones`). casa.producciones queda para crear, duplicar y destacar.
- `panel_borrar_produccion` ahora solo deja al Director; la función de 0135 se renombró a `_borrar_produccion` (sin
  acceso directo). En el panel, el bloque "Borrar esta obra" solo lo ve el Director.
- Ojo para Honorarios: como Casa DARF ya tiene todos los permisos de obra, lo sensible de Honorarios (cuentas
  bancarias, pagos al equipo) debe colgar de un permiso propio, no de uno de obra.

## 2026-11-17 — Lista de audición para imprimir y Excel completo

Diego: exportar la lista de quién audiciona, para qué personaje, de qué grupo es y con quién pasa, para tenerla impresa.
- `/panel/audiciones/[aid]/lista` (audiciones.gestionar): tabla por turno, por grupo, por personaje o por nombre; todas
  o solo aprobadas; columnas Turno, Nombre, Edad, Audiciona para, Grupo, Pasa con, Horario, Llegó (casilla) y Notas.
  Sale en horizontal al imprimir; el menú del panel, las pestañas y DARFY no se imprimen.
- "Pasa con" (`lista-audicion-rules.pasaCon`): primero el grupo de turno armado por el equipo, luego lo que escribió la
  persona en «¿con quién pasas?», si no, «Solo». Quienes comparten turno llevan el número solo en la primera fila.
- El Excel de inscritos suma Audiciona para, Grupo y Pasa con, y ya no repite esas dos preguntas al final.
- Sin cambios en la base de datos.

## 2026-11-15 — 0147: la invitación directa se salta la edad; preguntas obligatorias a elección

Diego: (1) si la obra es para mayores de 18 pero quiere que audicione una niña de 17 muy buena, la invita desde el panel
y ella debe poder inscribirse (con los datos de su tutor). (2) Mejor que no todas las preguntas sean obligatorias:
que el equipo defina cuáles.

- **Invitación directa = pase especial** (`audition_apply`): quien fue invitado con el correo de su cuenta se salta la
  edad mínima y máxima. Si es menor, siempre da nombre, teléfono y correo del tutor y su autorización, aunque la
  convocatoria no los pida. La página le avisa que tiene invitación directa.
- **«Invitaciones directas»** ahora sale en todas las convocatorias (Configuración → Inscripción), no solo en las de
  «solo invitados» o «solo con enlace».
- **Obligatorias a elección**: se quita lo de 0146 que forzaba todas. Cada pregunta tiene «Hacer obligatoria» /
  «Hacer opcional» y al agregarla se puede marcar «Obligatoria»; nacen opcionales. «¿Con quién pasas?» nace opcional y
  Grupo obligatoria. Las preguntas que 0146 volvió obligatorias se quedan así hasta cambiarlas. Lo demás de 0146 sigue
  (foto si se pide, personaje, perfil artístico y correo del tutor).
- Prueba `0147_invitacion_y_obligatorias_test.sql` (se ajustó la de 0146); `dev/apply_0147_dev.sql` (no cambia datos).

## 2026-11-15 — 0146: una solicitud de audición no se puede mandar incompleta

Diego: todas las preguntas tienen que ser obligatorias —no se puede saltar ninguna—, la foto también si la convocatoria
la pide, y no se debe poder subir una solicitud incompleta.

- **Todas las preguntas, sin excepción** (`audition_fields_obligatoria` fuerza `obligatorio = true`; las existentes
  pasan a obligatorias). En el panel ya no hay casilla «Obligatoria». «¿Con quién pasas?» también: el texto ahora pide
  escribir «Solo» si la persona pasa sola (`pasaSolo` lo reconoce y no la junta con nadie ni lo muestra en la fila).
- **Foto**: si la convocatoria la pide, no se guarda sin foto (al editar, cuenta la que ya había subido).
- **Personaje**: si la convocatoria tiene personajes, hay que elegir al menos uno.
- **Perfil artístico**: tesitura, qué personajes interpreta, canto, baile y habilidades especiales (los que pida la
  convocatoria) son obligatorios, cada uno con su «No sé» / «No canto» / «No bailo» / «Ninguna». Se guarda junto con
  la inscripción.
- **Tutor** (menores, si se pide): nombre, teléfono y correo.
- La base lo revisa todo (`audition_apply`), así que no depende del navegador. El formulario además avisa antes de
  enviar: «Tu solicitud está incompleta. Falta: …». «Qué le falta» (`_audition_faltantes` y `faltantesSolicitud`)
  cuenta lo mismo, para pedir completar las solicitudes viejas.
- Pruebas: `0146_solicitud_completa_test.sql`; se ajustaron las pruebas viejas que inscribían sin foto, personaje,
  perfil o correo del tutor (0036–0040, 0064, 0133) y dos expectativas que habían quedado viejas desde 0140 (0133 y
  0136). Siguen desactualizadas desde 0140, sin relación con este cambio: 0037 (número al inscribirse) y 0131 (cuántos
  reordena).
- `dev/apply_0146_dev.sql` (cambia datos: vuelve obligatorias todas las preguntas existentes).

## 2026-11-14 — Negritas, subrayado y cursivas en la convocatoria; fechas de audición en Detalles

- **Formato en la descripción y los requisitos de una convocatoria**: botones B (negritas), S (subrayado) e I
  (cursivas) en el panel; se selecciona una palabra y se toca el botón. Se guarda con marcas sencillas
  (`**así**`, `__así__`, `*así*`) y la página pública las muestra con formato (`TextoFormato`,
  `TextareaFormato`, reglas en `texto-formato.ts`). Nunca se interpreta HTML. Una marca sin cerrar se queda como texto.
- **Fechas de audición en Detalles**: la página pública toma los días de los Horarios de la convocatoria
  («Sábado 13 de febrero, 8:00 a.m. a 2:00 p.m.», uno por día) con `diasAudicion` en `turno-rules.ts`.
- Sin cambios en la base.

## 2026-11-14 — Convocatoria abierta con la fecha límite ya pasada

La convocatoria de Encanto decía arriba «Inscripción abierta» y abajo «La inscripción a esta convocatoria está
cerrada». Causa: estaba abierta en el panel, pero su «Inscripción hasta» ya había pasado. El letrero solo veía el
estado; el formulario también veía la fecha.

- Una sola regla (`inscripcionAbierta`, `cierreVencido`, `etiquetaConvocatoria` en `audition-rules.ts`): con la fecha
  límite pasada, la página de la convocatoria, la lista de Audiciones y DARFY dicen «Inscripción cerrada».
- Panel: aviso arriba de la convocatoria cuando está abierta con la fecha límite pasada, con liga al campo
  «Inscripción hasta». Y «Abrir inscripción» ya no deja abrir si la fecha límite pasó: dice qué cambiar.

## 2026-11-13 — 0145: cabezas de la empresa y descripción del cargo

Diego: en DARF hay 4 cabezas de la empresa y luego todos los demás; y sería bueno describir cada cargo.

- **Cabezas de la empresa** (`casa_cargos.directivo`): casilla por persona en Ajustes → Casa DARF. Salen aparte y
  primero: en Ajustes en dos grupos («Cabezas de la empresa» y «Equipo») y en Conoce al equipo en dos secciones
  («Dirección», en filas de 4, y «Equipo»). Las flechas acomodan dentro de cada grupo (`casa_mover`). Sin nadie
  marcado, Conoce al equipo se ve como antes, en una sola lista. No hay tope: se puede marcar a más o menos de 4.
- **Descripción del cargo** (`casa_cargos.descripcion`, hasta 240 letras): qué hace la persona en DARF. Sale en Conoce
  al equipo debajo del cargo, antes de la semblanza de su perfil profesional.
- Se guardan juntos cargo, descripción y si es cabeza (`casa_perfil_guardar`).
- Prueba `0145_casa_direccion_descripcion_test.sql`; `dev/apply_0145_dev.sql`.

## 2026-11-13 — 0144: Casa DARF con cargo específico y orden manual

Diego quiere que los puestos de Casa DARF (Dirección artística, Administración y finanzas…) sigan siendo el área en la
que trabaja cada quien, pero que cada persona tenga su título propio y que el orden de la lista se acomode a mano.

- **Cargo específico** (`casa_cargos.cargo`, `casa_cargo_guardar`): por persona, por ejemplo puesto «Dirección
  artística» con cargo «Director de contenidos» y otra persona del mismo puesto con «Director de producciones». Vacío =
  sale el nombre del puesto, como antes. Sale en el gafete (y su pase de Wallet se actualiza), en Conoce al equipo y en
  el directorio de Personas.
- **Orden manual** (`casa_cargos.orden`, `casa_mover`): flechas para subir y bajar, y «Hasta arriba» / «Hasta abajo», en
  Ajustes → Casa DARF. Conoce al equipo usa el mismo orden. Sin orden puesto, va por el orden de los puestos y el nombre.
- El puesto sigue decidiendo los permisos; el cargo y el orden solo cambian cómo se presenta.
- Arreglo de paso: el pase de Wallet no se actualizaba al entrar o salir de Casa DARF (`wallet_trg_cuenta`).
- Prueba `0144_casa_cargos_orden_test.sql`; `dev/apply_0144_dev.sql`.

## 2026-11-12 — 0143: ícono de la obra

Diego pidió que las obras con una figura propia (en Mamma Mia!, la silueta de Sophie que salía en todos los pósters)
la puedan mostrar en su página.

- **`productions.icono_path`** (opcional), en la carpeta del kit. Viaja con el logo en la sección "kit" de los
  borradores (0119): borrador → fans → público. Un borrador viejo sin ícono no lo borra al publicarse.
- **Panel → Página pública → Imágenes**: tercera miniatura "Ícono (opcional)" junto al logo y el ambiente, con
  Subir/Cambiar/Quitar. PNG o WebP sin fondo; se recortan sus márgenes transparentes como al logo.
- **Página de la obra**: en computadora, el ícono sale a la derecha del encabezado, sobre el degradado y arriba de la
  tarjeta de próxima función. Sus bordes se difuminan con el fondo (abajo se desvanece del todo, para que una figura
  de torso no se vea "plantada"; los lados y arriba se suavizan, por si la imagen es cuadrada o sólida). En celular no
  se muestra. Sin ícono, la página queda igual que antes.
- Prueba `0143_icono_obra_test.sql`; `dev/apply_0143_dev.sql`.

## 2026-11-12 — 0142: pasar boletos a otra persona

Diego preguntó si se pueden transferir boletos entre cuentas; eligió la opción desde Mi cuenta.

- **Pasar boletos** (`/cuenta/boletos/[orden]/pasar`): el comprador elige qué boletos de una orden pagada le pasa a un
  correo, con mensaje opcional. Solo boletos sin usar y antes de que empiece la función (`ticket_transfer_create`).
  Si ese correo ya tiene cuenta, le llega aviso y solo esa cuenta puede aceptar; si no, el comprador le manda la liga
  (WhatsApp o copiar) y la acepta al crear su cuenta.
- **Aceptar** (`/cuenta/traspaso/[token]`, `ticket_transfer_accept`): los boletos se mueven a una **orden nueva** a
  nombre de quien recibe (`orders.traspaso_de` apunta a la original), con **QR nuevos**: los PDF y pases de Wallet
  viejos dejan de valer. La orden nueva copia método, fecha de pago, vendedor y cajero para que el corte y las comisiones
  no cambien; los totales se reparten solos (`recompute_order_total`). Quien mandó recibe aviso y puede cancelar
  mientras esté pendiente (`ticket_transfer_cancel`). Todo queda en la bitácora de ventas.
- **Mi cuenta**: "Pasar boletos a otra persona" en cada orden que aplica; debajo, el estado de cada traspaso
  ("esperando que los acepte", "ya los tiene", "Ver liga", "Cancelar traspaso"); la orden recibida dice "Te los pasó
  Ana" en lugar del monto. `mis_traspasos()` no revela correos ajenos a quien recibe.
- Reglas puras en `traspaso-rules.ts`; prueba `0142_traspaso_boletos_test.sql`; `dev/apply_0142_dev.sql`.

## 2026-11-05 — 0141: fase 5, el panel como centro de operaciones (portal en 6 bloques, ficha de persona, preguntas por obra)

Bloque C de la estrategia del panel. Decisiones de Diego: lista sugerida de preguntas frecuentes (solo llena
respuestas); en "Mi obra" el equipo sale con nombre y puesto, sin teléfonos, y un botón para escribirles por el portal;
una falta o llegada tarde le llega al encargado del ensayo, lo demás a Producción.

- **Portal del integrante en 6 bloques** (`/cuenta/produccion/[id]`): Hoy (el ensayo o llamado que sigue, con lugar,
  hora, qué llevar y **Voy / Voy tarde / No puedo ir**), Mis documentos (expediente, documentos, pagos, evaluaciones),
  Materiales, Avisos, Pedir o avisar (solicitudes + mensaje al equipo) y Mi obra (funciones, calendario, lugares, equipo,
  reparto, cumpleaños, preguntas frecuentes). Reglas puras en `portal-rules.ts`.
- **"Voy"** (`rehearsal_confirmations`, `rehearsal_confirm`): el citado confirma antes de que empiece; Ensayos del panel
  dice "N confirmaron que van" y Asistencia, quiénes.
- **Mensaje a alguien del equipo** (`member_requests.para`, `request_mensaje`): tipo "otro" con destinatario. El aviso le
  llega solo a esa persona; lo ve y responde en Solicitudes si gestiona la obra. A compañeros del elenco no se les escribe.
- **A quién le llega cada solicitud** (`notify_request`, ahora diferido para ver los ensayos ligados): falta o llegada
  tarde → encargados del ensayo (si no hay, quien gestiona ensayos); "otra solicitud" → Producción (dirección de la obra y
  productor; si no hay, los tres grupos de antes). Documento y pago no cambian.
- **Preguntas frecuentes por obra** (`production_faq`, página Preguntas en la pestaña Ensayos): 8 sugeridas
  (`faq-rules.ts`) donde solo se llena la respuesta; las vacías no se muestran; más preguntas propias. El elenco las ve
  en Mi obra y DARFY las usa cuando la persona ya entró (lleva el nombre de la obra y liga al portal). Showcase no la
  tiene.
- **Ficha completa de una persona** (`persona_ficha`, `/panel/talento/[uid]` con pestañas Obras · Documentos · Pagos ·
  Asistencia · Incidencias): todo en sus obras; cada parte sale solo si quien mira tiene ese permiso en esa obra (o Casa
  DARF · Personas). "Reglamento firmado · Recibido el 3 de octubre" o "Pendiente".
- **Mi obra** (`obra_portal`): reparto activo, equipo (puestos con cuenta y miembros de dirección/producción), hitos,
  lugares, funciones próximas y preguntas; nunca teléfonos ni correos.
- Prueba `0141_centro_operaciones_test.sql` (6 bloques) y `dev/apply_0141_dev.sql` (solo agrega: no toca datos).

## 2026-11-05 — 0140: la fila del día, clara y práctica (turnos al cerrar, Grupo como opción múltiple, mover a mano, horarios)

Diego vio en Teen Beach Movie gente sin número, "Por grupo" que dejaba al mismo grupo arriba y abajo, y nada para
mover a mano ni para asignar horarios. Diagnóstico: el número se repartía de tres formas distintas, reordenar ignoraba
a quien no tenía número y los grupos que pasan juntos no contaban para el orden. Decisiones de Diego: los turnos se
reparten al cerrar la inscripción (no al inscribirse), se mandan desde el panel y también uno por uno por WhatsApp; la
pregunta de Grupo es de opción múltiple; horarios por persona y por grupo, con hora de fin.

- **Turnos al cerrar la inscripción** (`_audition_asignar_turnos`, trigger al pasar a "cerrada" y cada 15 min al llegar
  la fecha de cierre; o "Asignar turnos ahora"): por personaje si la convocatoria numera así; si no, por grupo (en el
  orden de las opciones), por horario o por orden de inscripción. Antes de eso nadie tiene número ("sin turno"), tampoco
  en "asignación previa" (trigger `audition_applications_numero_inicial`). Quien se inscribe después pasa al último.
  "Al llegar" sigue dando el número en la entrada. Mi cuenta enseña el turno solo cuando ya se repartió (`numeroVisible`).
- **Mandar turnos a todos** (`audition_avisar_turnos`, ahora con horario de inicio a fin y sede) y, por persona, un botón
  de **WhatsApp** con el mensaje listo (`turno-rules.ts`: "Hola Ana, tu turno para la audición de X es el Nº 7. Tu
  horario: … Lugar: …").
- **Quienes pasan juntos comparten número** ("Turno 7 · Mateo + Sofía"): se quita el índice único. Al ordenar, cada turno
  va donde le toca a su integrante mejor ubicado (el grupo más arriba posible) y se numera turno por turno, sin huecos
  (`_audition_renumerar`). Juntar o separar renumera igual; al llegar, quien va en grupo toma el número de su compañero.
- **Reordenar toma a todos** los que aún no pasan (`audition_reordenar`), y antes **junta en automático** a quienes se
  mencionaron en «¿con quién pasas?» (`juntarSugeridos`).
- **La pregunta de Grupo es de opción múltiple**: al marcarla, las respuestas que ya existen se convierten en opciones
  (`audition_grupo_a_opciones`); "Grupo A", "A" y "grupo a." cuentan como lo mismo (`_grupo_clave`) y cada respuesta se
  reescribe con su opción (gana la forma más usada; en empate, "Grupo…"). Las opciones se editan en Configuración.
- **Horarios**: hora de fin opcional (`audition_slots.termina`, "de 11:50 a 12:10"); en Día de la audición, horario por
  persona en cada renglón (`HorarioSelect`) y por grupo (`HorarioGrupo`), con liga a Configuración si no hay horarios.
- **Mover a mano** (`audition_mover`): flechas arriba/abajo, "Mover a…" (escribes el lugar) y "Al final"; mueve el turno
  completo. Cada renglón muestra su grupo; "Sin horario" solo si la convocatoria tiene horarios; "Nadie ha llegado todavía".
- Script DEV: convierte la pregunta de Grupo de las convocatorias abiertas, pone "Turnos antes del día" donde era "al
  llegar" y limpia los números provisionales (nunca se mandaron). No borra ninguna solicitud ni respuesta.

## 2026-11-05 — 0139: tipo de producción (profesional, showcase, taller, escuela) y boletería por obra (fase 4 del panel)

Cuarta fase de `docs/DARF-2.0-PANEL-ESTRATEGIA.md` (bloque D). Decisiones de Diego: la boletería se prende o apaga por
obra (a veces vende DARF, a veces la escuela reparte); lo que no aplica no desaparece, va a Más marcado.

- **`productions.tipo`**: profesional (Showman), showcase, taller o escuela (Teen Beach Movie). Se elige al crear la obra
  y se cambia en Ficha de la producción. **`productions.con_boleteria`**: si vende boletos por DARF; la escuela empieza
  apagada.
- **Enciende y apaga pestañas** (`tipo-obra-rules.ts`, puro): lo que no aplica al tipo sale de su pestaña y se junta en
  **Más → "No aplica a este tipo"**; la ruta sigue abriendo. Sin boletería se esconde todo Boletos (Puerta incluida) y
  el Resumen no pide "Listo para vender"; Ventas no lista la obra.
  - Profesional esconde Cuotas, Adeudos y Evaluaciones. Taller, Vendedores. Escuela, Cuotas, Adeudos, Fan Zone, Fotos,
    Vendedores, Preventa y Beneficios. Showcase, ensayos, expedientes, audiciones, Fan Zone y la boletería fina.
- El encabezado de la obra muestra el tipo ("Escuela · sin boletería") con liga a la Ficha.
- Script DEV: deja a Teen Beach Movie como escuela sin boletería; todo lo demás queda profesional (Showman no cambia).

## 2026-11-05 — 0138: esqueleto nuevo del panel (menú de 6, pestañas de la obra en una fila, Hoy, Ventas) y Página pública compacta (fase 3 del panel)

Tercera fase de `docs/DARF-2.0-PANEL-ESTRATEGIA.md` (bloques A y E). Sin cambios en la base de datos. Ninguna ruta
cambia: las ligas viejas siguen funcionando y caen en su sección nueva.

- **Menú izquierdo de 6 entradas, iguales para todos** (cada quien ve las que le tocan): **Hoy** (antes Inicio),
  **Mis obras** (Producciones, Audiciones), **Personas**, **Ventas** (nueva: todas las obras juntas + Reporte general),
  **Sitio** (Sitio, Club Fan, Difusión, Contacto, DARFY, y ahora también Eventos y Showcases) y **Ajustes**.
- **Pestañas de la obra: siete fijas** (Resumen · Equipo y elenco · Ensayos · Audiciones · Boletos · Página pública · Más)
  y, dentro, **una sola fila** de páginas agrupadas por sección (Elenco · Integrantes · Equipo; Preparar · Vender · Día de
  función; Página · Promoción · Fans). Desaparece la tercera fila: tres niveles como máximo (obra → pestaña → página).
- **Ventas** (`/panel/ventas`): por obra, órdenes por aprobar, próxima función y botones Órdenes, Taquilla, Corte, Funciones,
  Reporte; las obras sin funciones, en una línea abajo.
- **Hoy**: la tarjeta "Hoy" junta funciones, eventos, ensayos y juntas del día; "Esta semana" sigue con lo que viene.
- **Buscador fijo arriba**: se queda a la vista al bajar (Ctrl K sigue igual).
- **Página pública compacta**: subpestañas Publicar · Textos · Imágenes · Avisos · Difusión · Programa · Fan Zone · Fotos;
  **Imágenes** en miniaturas (logo y ambiente lado a lado, pósters en fila, "Cambiar" al pasar el cursor) y **vista previa
  a la derecha** en pantallas grandes (la obra como se ve en celular, con el borrador; botón Actualizar).

## 2026-11-05 — 0137: configuración en pestañas, Modo audición guiado y marca con solo logo (fase 2 del panel)

Segunda fase de `docs/DARF-2.0-PANEL-ESTRATEGIA.md`. Sin cambios en la base de datos.

- **Configuración de la audición en 4 pestañas** (`?seccion=`): **Básico** (publicación, datos, personajes),
  **Inscripción** (inscripción y logística, preguntas del formulario, horarios, invitados), **Día y jueces** (equipo,
  qué califican, entrevista) y **Avanzado** (plantilla, cancelar o borrar). Las secciones se ven abiertas; los enlaces
  viejos por ancla (`#preguntas-del-formulario`) cambian solos a su pestaña (`IrASeccion`).
- **Modo audición** (`/en-vivo`) es ahora la pantalla guiada de toda la convocatoria y va primero en el menú:
  - **barra de etapas** (`GuiaFases`): Inscripción, Día de la audición, Callback, Votación, Ajuste del cast, Cast,
    con lo que falta en la etapa y un solo botón "Siguiente: …" para quien gestiona;
  - **cuerpo por rol**: juez (ficha de quien está en escena), host (en escena, quién sigue, Terminar) y recepción
    (QR, fila, grupos, quiénes esperan). Quien tiene varios roles cambia con "Como juez / host / recepción".
  - La fila del día se carga una sola vez (`registro/fila-datos.ts`) y la comparten Día de la audición y Modo audición.
- **Marca de la obra con solo logo y colores**: la audición pública se viste con la obra aunque no tenga imagen de
  fondo (`themeFromKitParcial`). Antes, sin fondo, salía con la marca de DARF.

## 2026-11-05 — 0136: audiciones — preguntas del sistema, orden por grupo y horario, turnos (fase 1 del panel)

Primera fase de `docs/DARF-2.0-PANEL-ESTRATEGIA.md`.

- **Dos preguntas del sistema** (`audition_fields.sistema`):
  - **Grupo** (salón, o Grupo A/B/C que asigna DARF): ordena la fila por grupo y da horario a todo el grupo de un
    jalón (`audition_horario_grupo`).
  - **¿Con quién pasas?**: arma los que pasan juntos en un turno; el sistema **sugiere los grupos** emparejando
    los nombres mencionados (`sugerirGrupos`, puro) y se confirman con un clic.
  - Una pregunta que ya existe se marca con "Usar como Grupo" / "Usar como «¿con quién pasas?»" (sus respuestas se
    usan tal cual: Teen Beach Movie no vuelve a pedir nada). Si no existe, "Activar" la crea.
- **Orden de la fila**: además de llegada, registro y personaje, **por horario** y **por grupo**.
- **Avisar turnos** (`audition_avisar_turnos`): "Tu turno: Nº 3 · sábado 8 de noviembre, 11:50 a.m." a cada quien.
- **Solicitudes como tabla**: ordena por nombre, edad, inscripción, estado, personajes, horario, grupo, pasa con,
  le falta; casillas y **acciones en lote** (aprobar, regresar con nota, pedir que completen). "Tarjetas" sigue
  disponible y es la vista del celular. Los grupos y el horario por grupo también se arman desde Solicitudes.
- Script DEV: reconoce solas las preguntas existentes cuando hay una candidata clara; si no, se marcan desde
  Configuración.

## 2026-11-05 — 0135: crear una producción paso a paso, ficha de la producción y audiciones con la marca de la obra

- **Nueva producción en 5 pasos** (`/panel/producciones/[id]/asistente`). Se guarda en cada paso; si alguien se sale,
  el Resumen muestra "Continuar" (`productions.asistente_paso`).
  1. **Identidad**: logo, imagen de fondo y colores. "Sugerir colores a partir del logo" lee el logo en el navegador
     (`sugerirColores`) y siempre cumple las reglas de legibilidad. También está en Imagen y pósters.
  2. **Ficha**:
     - sinopsis, duración, clasificación, sede;
     - **fechas tentativas por mes**: un mes o un rango (`tentativa_desde/hasta`);
     - **calendario** de hitos por mes (`production_hitos`);
     - **lugares** con dirección y mapa (`production_lugares`).
  3. **Equipo**: **puestos** (`production_puestos`), con sugeridos que traen sus permisos. Cada puesto se ocupa de una
     de tres formas:
     - con una cuenta (le da sus roles);
     - con **nombre y correo**: le llega la invitación de 0094 y, al aceptarla, el puesto y su ficha quedan ligados
       solos;
     - vacío.
     Cada puesto crea su crédito en la obra. También está en Permisos → "Puestos del equipo".
  4. **Personajes**: protagonistas, apoyo y **ensamble por grupos** (con cuántas personas). Cada uno con:
     - descripción, quién lo interpreta y edad que aparenta;
     - tesitura;
     - canto, baile y actuación;
     - habilidades especiales;
     - rasgos y notas;
     - canciones.
     Subir y bajar se mueve dentro de su sección. Es el mismo editor que en Elenco.
  5. **Revisar** y "Crear proyecto". La obra queda como **Proyecto** (borrador) en la lista.
- **Ficha de la producción** (nueva pestaña junto a Resumen, la ve todo el equipo). En una sola página:
  - datos y fechas tentativas;
  - calendario, con funciones y próximos ensayos;
  - lugares;
  - equipo por área;
  - personajes con quién quedó en cada uno;
  - audiciones.
  Tiene "Descargar PDF" (imprimir).
- **Audiciones con la marca de la obra**:
  - la página pública lleva la imagen de fondo, el logo y los colores de la obra;
  - los personajes salen en tarjetas con su ficha (`audition_fichas`, que funciona aunque la obra siga en borrador).
- **Perfil artístico** en la inscripción: tesitura, canto, baile, personajes que interpreta y habilidades. Todo es
  opcional para quien se inscribe ("No sé" en tesitura). **Cada convocatoria elige qué se pregunta**
  (`auditions.perfil_preguntas`; en Configuración → Inscripción y logística):
  - las convocatorias nuevas preguntan todo;
  - la plantilla "Audición en escuela" solo baile y habilidades;
  - "Músicos" y "Equipo técnico", nada;
  - "Cantantes" ya no repite la tesitura como pregunta aparte.
  Se guarda con `audition_perfil_guardar`.
- **Juez**: los personajes por los que audiciona son botones. Cada uno abre un pop-up con la ficha del personaje y la
  tabla "lo que pide · lo que dijo" con ✓ / ✗ (`compararPerfil`, `_audition_juez_persona` → `fichas` y `perfil`).
- **Borrar una obra completa** (`panel_borrar_produccion`): solo Casa DARF, escribiendo su nombre, en Página →
  Publicar. Las fichas y cuentas de las personas se conservan.
- Script aparte `supabase/dev/borrar_madrigal_dev.sql` para borrar "La Familia Madrigal" (aborta si no encuentra
  exactamente una).

## 2026-11-03 — 0134: revisar solicitudes de audición (aprobar / regresar con nota + WhatsApp)

- Toda solicitud nueva queda **En revisión** (estado `inscrito`; los nombres en pantalla cambiaron: Inscrito → "En
  revisión", Convocado → "Aprobada").
- En Solicitudes, cada una tiene **Revisar solicitud**:
  - **Aprobar** (`audition_revisar`): pasa a la lista del día y le llega el aviso.
  - **Regresar…** con una nota (viene llena con lo que le falta): le llega el aviso con la nota y puede corregir aunque
    la inscripción haya cerrado.
  - Al guardar, vuelve a revisión con "Ya corrigió su solicitud".
- **WhatsApp**: botón verde con el mensaje ya armado.
  - Al regresar: "Te regresamos tu solicitud: <nota> … complétala aquí".
  - Al aprobar: "fue aprobada… tu QR está en tu cuenta".
  - Si la persona es menor, va al teléfono del tutor.
- **"Aprobar las completas"** (`audition_aprobar_completas`) para las que ya estaban inscritas y no les falta nada.
- **Día de la audición**:
  - Las que no están aprobadas van aparte, en "Solicitudes sin aprobar".
  - Si alguien sin aprobar llega con su QR, se registra igual y la entrada avisa (`sin_aprobar`).
- La persona ve en la página de la audición si su solicitud está en revisión, aprobada o regresada (con la nota del
  equipo).

## 2026-11-03 — 0133: audiciones — pedir que completen y grupos que pasan juntos

- **Pedir que completen**
  - Diego agregó preguntas y la foto cuando ya había solicitudes.
  - En Solicitudes se ve qué le falta a cada una (`audition_faltantes`): la foto, si se pide, y las preguntas
    obligatorias sin respuesta.
  - Hay un botón para pedirlo a todas las que les falta algo, o "Pedir que complete" / "Regresar para que la
    actualice" en cada una (`audition_pedir_completar`).
  - A la persona le llega el aviso con lo que falta. En la página de la audición y en Mi cuenta ve "Completa tu
    inscripción".
  - Puede editar aunque la inscripción ya haya cerrado: `audition_apply` lo permite mientras tenga el pedido.
  - Al guardar se quita el pedido y queda `completado_at`.
- **Grupos que pasan juntos**: en Día de la audición, "Pasan en grupo (mismo turno)" junta a varias personas
  (`audition_agrupar`; "Separar" con `audition_separar`).
  - Cada quien conserva su número.
  - Con un solo SIGUIENTE entra todo el grupo, y al pasar al siguiente sale todo el grupo.
  - La fila muestra "Nº 1 · Valeria + Sofía".
  - Los jueces ven una pestaña por integrante y califican a cada quien por separado (`audition_juez_actual` trae el
    grupo).

## 2026-11-02 — "Venta por zona" interactiva: órdenes por zona, método de pago editable, Excel

- Motivo: el Excel de Diego no cuadraba con la página. La diferencia era un boleto VIP de $400 que no está registrado
  en la página. Hacía falta ver orden por orden sin armar la hoja a mano.
- En la misma tabla de arriba en Ventas:
  - Se filtra por todas las funciones o por una.
  - Casilla "Incluir órdenes por aprobar".
  - Al tocar una zona se despliegan sus órdenes: código, comprador, teléfono, fecha, función, vendedor, cantidad ×
    precio, lo cobrado (y el precio sin descuento si lo hubo) y el **método de pago editable** (`order_set_pago`,
    queda en la bitácora; las cortesías no se cambian aquí).
  - Abajo: lo cobrado por método de pago (efectivo / transferencia / depósito…) y los descuentos.
  - "Descargar en Excel" con los mismos filtros: una fila por orden y tipo de boleto, como la hoja de Diego.
- Una sola fuente de datos (`ordenesTabla` + `lib/ventas-tabla-rules.ts`, con pruebas): las zonas, las órdenes y los
  totales salen del mismo cálculo y siempre cuadran con "Ingresos aprobados". La tabla ya no usa `ventas_por_zona`
  (0132); esa función queda en la base, sin uso.

## 2026-10-30 — 0132: venta por zona, hasta arriba en Boletos → Ventas

- Tabla "Venta por zona": boletos y dinero de cada zona. Botones para ver todas las funciones o una sola; cambia al
  instante.
  - Cortesías y apartados (por aprobar) salen en chiquito bajo el número de boletos.
  - Columnas Zona, Boletos y Dinero para que quepa en el celular.
- `ventas_por_zona(pid)`: una sola consulta con una fila por función y zona. Permiso `ventas.ver` o `reportes.ver`.
- Dinero de cada boleto: su parte de lo que pagó la orden. Los descuentos se reparten según el precio del boleto.
  La suma de las zonas da exactamente "Ingresos aprobados". Las cortesías cuentan como boletos, con $0.
- Las reglas de la tabla (`desglosePorZona`) están en `lib/ventas-zona-rules.ts`, con pruebas.

## 2026-10-29 — Buscar órdenes por código de venta

- En Boletos → órdenes hay una casilla "Código" con "DARF-" ya puesto. Solo se escribe lo que sigue, tal como viene en
  el WhatsApp.
- Acepta minúsculas, espacios y también el código completo pegado (`codigoOrden` en `lib/codigo-orden.ts`).
- Busca en toda la historia de la obra, sin importar la función o el filtro elegido. Con el código completo, la
  búsqueda es exacta; con solo una parte, muestra las órdenes que empiezan así.

## 2026-10-28 — 0131: el día de audiciones en vivo

- **Recepción ("Día de la audición")**: el escáner muestra el turno y el personaje. Justo debajo está el recuadro
  "En escena / Sigue" con un botón grande **SIGUIENTE**.
  - Lo pueden presionar recepción y el host, y no se duplica: `audition_siguiente` bloquea la audición y avanza desde
    quien está en escena.
  - "Cambiar el orden de quienes esperan" (`audition_reordenar`): por llegada, por registro o por personaje. Solo
    se mueven quienes aún no pasan.
  - "Al final" por persona (`audition_al_final`).
  - Con la fila en vivo, "Entró" y "Terminó" ya no salen por persona: los marca Siguiente.
- **Modo audición** (`/en-vivo`, pestaña para los jueces): solo quien está en escena, y cambia sola. Tiene botón de
  pantalla completa. Cuando abren la votación, muestra "¡a votar!".
- **Terminar audiciones** (host o quien gestiona, en Entrevista), con `audition_cerrar_ronda`:
  - **Ir a votación**: sin callback, `con_callback` queda en falso y se vota con la ronda 1.
  - **Hacer callbacks**: la lista va agrupada por personaje (marcas de los jueces y promedio,
    `audition_cierre_datos`). Se elige **hoy** u **otra fecha** (con hora y lugar).
  - Los llamados conservan su número y su QR. Lo de la ronda 1 se guarda en `rondas_previas` y la fila se limpia: en
    otra fecha se vuelven a escanear en la entrada.
  - En la ronda de callback, check-in, Siguiente y en escena solo aceptan a los llamados.
- **QR por correo**: Edge Function `audition-qr`, hermana de `team-invite`, con la misma configuración y secretos. La
  base la llama:
  - al inscribirse;
  - un día antes de su horario (`pg_cron` cada hora);
  - al ser llamado a callback en otra fecha, más un recordatorio un día antes.
  - El correo trae la imagen del QR (`/audiciones/qr/<token>`) y un botón para guardarlo en WhatsApp.
  - Si la función no está publicada, no se detiene nada.
- Por qué: Diego quiere un día de audiciones sencillo. Recepción controla el ritmo, el host entrevista y decide al
  final, y los jueces solo miran y califican.

## 2026-10-26 — Letras de fila en "Zonas y precios" y en el mapa de la taquilla

- La imagen de Difusión "Zonas y precios" no traía las letras de fila. Ahora salen en las dos puntas de cada fila.
- Usa la misma regla que el mapa de la página (`etiquetasFila`, ahora en `lib/mapa-filas.ts` para usarse también en
  el servidor):
  - en el mapa libre, una letra por punta de cada fila de cada bloque, siguiendo el ángulo del bloque;
  - en filas rectas, solo en las puntas de toda la fila.
- El mapa de la taquilla usa la misma regla; antes ponía las letras a la izquierda y la derecha, lo que fallaba con
  bloques en ángulo.

## 2026-10-26 — 0130: beneficios "uno por compra" y hero con el póster alterno

- **Uno por compra:** `zona_beneficios.por_compra`. El beneficio le toca una vez a cada orden, aunque traiga 10
  boletos de la zona; dos órdenes de la misma persona son dos.
  - Lo lleva el primer boleto de la orden en esa zona; si se cancela, pasa al siguiente.
  - Los demás boletos quedan en estado `otro_boleto` ("va con tu boleto A1") y no se pueden marcar como entregados.
  - Con cupo, se cuentan órdenes.
  - `beneficios_de_ticket` agrega `por_compra` y `con_boleto`.
  - La lista de entregas, el reporte y `orden_beneficios` lo toman en cuenta.
- **Panel → Beneficios:** "¿A quién le toca?" (uno por boleto / uno por compra).
- **Aviso al público:** con uno por compra sale solo "Uno por compra, no por boleto" (`notaBeneficio`), sin repetirlo
  si la nota ya lo dice. Aparece en:
  - la página, la compra y el boleto;
  - el PDF, Wallet y WhatsApp;
  - Difusión y la Puerta.
- **Página de la obra:**
  - el hero usa la destacada horizontal del póster oficial (16:9) en lugar del ambiente; en celular, la versión
    vertical sin textos (historia 9:16 o póster 3:4), porque la 4:3 se veía recortada;
  - en computadora va recorrida a la derecha (desde el 30 % del ancho) con el degradado sobre el resto;
  - sin póster oficial, el ambiente como antes;
  - Diego probó primero el póster alterno y no le gustó.
- **Fotos del elenco:** ya se comprimían (WebP, máx. 1600 px); en DEV pesan 165 KB en promedio.

## 2026-10-26 — 0129: comisiones de vendedores

- **Tramos por obra:** por ejemplo, del boleto 26 al 35 el 10 % y del 36 al 45 el 20 %. Cada % se aplica solo a los
  boletos de su tramo. También sirve un solo % para todos, o "a partir del boleto N".
- **Regla propia:** a un vendedor se le puede dar su propia tabla, que manda sobre la de la obra.
- **Cómo se cuenta:**
  - sobre lo que pagó cada boleto, ya con descuento;
  - las cortesías no cuentan;
  - se juntan todas las funciones, en el orden en que se pagaron;
  - es en vivo: si se cancela un boleto, se recalcula.
- **Base:**
  - tablas `comision_tramos` y `comision_pagos`;
  - `comision_calculo` (interna), `comisiones_obra` (mismo permiso que `seller_list`) y `mi_comision` (Mi cuenta);
  - `comision_guardar`, `comision_pagar` y `comision_deshacer_pago` (`vendedores.gestionar`, con bitácora).
- **Panel → Vendedores:**
  - tarjeta "Comisiones" con el editor de tramos y una vista previa ("con 45 boletos de $250 se lleva $750");
  - por vendedor: comisión, pagado y por pagar;
  - "Marcar pagado" y "Darle una regla propia";
  - cuando la obra concluye o pasan todas sus funciones, dice "corte final".
- **Reportes:** la comisión sale en el ranking de vendedores.
- **Mi cuenta → Mis ventas:** "Tu comisión", lo que ya le pagaron, lo que falta y el tramo en el que va.

## 2026-10-26 — Mapa de la taquilla para WhatsApp

- En Taquilla, "Descargar mapa para WhatsApp" baja un PNG de la función elegida (`boletos/taquilla/mapa`,
  `ventas.operar`).
- La imagen trae:
  - la letra de cada fila a los dos lados;
  - el número en cada asiento;
  - los ocupados en gris y tachados;
  - el escenario;
  - las zonas con su precio y "Quedan X de Y";
  - la hora en que se descargó.
- Reglas en `taquilla-mapa-rules.ts`; el dibujo en `taquilla-mapa.tsx`.

## 2026-10-26 — Boleto en PDF con diseño, "Aparta tu lugar" y foto de la cartelera

- **PDF del boleto:** cada página es una imagen con los colores, el póster o ambiente y el logo de la obra
  (`boleto-diseno.tsx`). Trae:
  - la fecha y la hora en grande, el lugar, las puertas y la dirección;
  - la zona, la fila y el asiento en grande;
  - todo lo que incluye, completo (antes se cortaba);
  - un talón punteado.
- **El QR** va encima en vectores (`qrBoleto`), para que siempre se lea. Si la imagen falla, se usa el PDF sencillo
  de antes.
- **Portada y cartelera:** el botón usa el texto del modo de venta (en Showman, "Aparta tu lugar").
- **Cartelera en computadora:** la foto se recorre a la derecha para que su centro quede junto a los textos y no
  debajo de ellos.

## 2026-10-26 — Nota de los beneficios

- Diego quiere aclarar cada beneficio, por ejemplo "póster firmado por el elenco: uno por compra, no por boleto".
  `zona_beneficios.detalle` ya existía (0122), pero solo salía en la página de la obra, la compra y la taquilla.
- **Panel → Beneficios:** el campo se llama "Nota para el público (opcional)" y tiene frases rápidas ("Uno por compra,
  no por boleto", "Uno por boleto", "Sujeto a disponibilidad", "Solo presentando tu boleto"). La nota también sale en
  las listas por zona y en el resumen.
- `textoConNota()` en `beneficios-rules.ts` junta el beneficio y su nota. La usan el boleto (tarjeta, PDF, Wallet,
  Mi cuenta) y el mensaje de WhatsApp.
- Difusión ("Precios y lo que incluye tu lugar") pone la nota debajo de cada beneficio. La Puerta la muestra debajo del
  nombre, para que quien entrega sepa si es uno por compra.
- `orden_beneficios` (resumen de la orden, WhatsApp) ahora trae `detalle`; va dentro de 0128.

## 2026-10-26 — 0128: apartados de la página con vencimiento por obra

- Antes, toda orden apartada en la página vencía sola: entre 30 min y 24 h, y a más tardar 3 h antes de la función
  (0054). Diego quiere decidirlo por obra; por ejemplo, alguien aparta hoy, paga en un mes y se le respetan los asientos.
- `productions.apartados_vencen` (por omisión true) y `apartados_horas` (por omisión 24, de 1 a 720).
- `orders_set_expiry` usa `plazo_apartado()`. Con el interruptor apagado, la orden nace sin `expires_at` y el cron no
  la toca. Encendido, se respetan el mínimo de 30 min y el tope de 3 h antes de la función.
- RPC `obra_apartados(pid, vence, horas)` (ventas.operar o funciones.gestionar, con bitácora):
  - al apagar, quita el plazo de los apartados pendientes;
  - al encender, les da el plazo a los que no tenían; los que ya tenían plazo lo conservan.
- **Panel:** en Funciones y horarios → Venta y precios hay una sección "Apartados sin pagar", con el interruptor y el
  plazo en horas o días.
- **Sin plazo:**
  - el comprador ve "Tus lugares quedan apartados hasta que se confirme tu pago";
  - Órdenes dice "sin vencimiento" y no ofrece "Dar 24 h más".
- Las obras que ya existen siguen igual (encendido, 24 h).

## 2026-10-26 — Precio de zona: "Guardar precio" y funciones con precio propio

- Diego cambiaba el precio de una zona, tocaba "Guardar" y el precio regresaba. Había dos causas:
  - "Guardar" solo guardaba el nombre y el color. El precio solo se guardaba con "Poner en todas las funciones".
  - En Showman, Orquesta y Preferente tenían precio propio en sus funciones (0118), y "Poner en todas" no las tocaba.
- Ahora cada zona tiene "Guardar nombre" y "Guardar precio" (resaltado cuando cambias el número).
- Si hay funciones con otro precio, avisa ("En 2 funciones esta zona cuesta $300") y con la casilla marcada también
  las cambia. `precioZona` quita el `propio` de las funciones que vienen y aplica `zona_precio`, sin cambios en la
  base.

## 2026-10-26 — Difusión usa los cambios sin publicar

- Diego subió los pósters de Showman y Difusión siguió con las imágenes viejas: la obra ya está publicada, así que los
  pósters quedaron en borrador (0119) y `getObraDifusion` solo leía lo publicado.
- Ahora Difusión encima el borrador de pósters, logo, ambiente, datos y colores (`capaDifusion` sobre
  `getCapa(pid, "borrador")`), como la vista previa. Los diseños se preparan antes de anunciar.
- La página de Difusión avisa cuando usa cambios sin publicar, con liga a Página → Publicar.

## 2026-10-25 — Difusión: precios, beneficios completos y dos invitaciones generales

- **Precios en los diseños:** "Mapa de zonas y precios" y "Precios y lo que incluye cada zona" muestran el precio aunque
  la página web lo oculte (`mostrar_precios`), porque el diseño se publica a propósito. Si el precio cambia entre
  funciones dice "Desde $X". Cada uno tiene descargas "Sin precios" (`?precios=0`).
- **Lo que incluye cada zona:** antes se dibujaban solo las primeras 3, 4 o 6 zonas por orden del mapa, y en Showman VIP
  (con sus 3 beneficios) quedaba fuera. Ahora van primero las zonas con beneficios, de la más cara a la más barata,
  con todos sus beneficios; las demás van juntas en un renglón "También" con su precio (`zonasIncluye`).
- **Dos invitaciones generales:** póster alterno y ambiente. Llevan todas las funciones agrupadas por día ("Sábado
  23 de enero · 5:00 p.m. y 8:30 p.m.", `funcionesPorDia`), sin depender de la función elegida. Si la obra no tiene
  póster alterno, la página lo avisa.

## 2026-10-25 — Que la página aguante: venta con mucha gente, credenciales y puerta sin internet

Por qué: el 24/10 el sitio se trabó dos veces (ensayo y credenciales) con unas 4,300 peticiones en 15 min sobre
Supabase Free/Nano. Cada visita pedía todo a la base; la página de la obra hacía unas 47 consultas.

- **Datos públicos guardados 60 s** (`lib/supabase/publico.ts`, `unstable_cache` con un cliente sin sesión): obra,
  funciones y precios, contenido, galería, programa, logística, promos, franjas, convocatorias, eventos de la
  cartelera, equipo de la portada, y en la compra el mapa, precios, escenario y beneficios. La ocupación de cada
  función se guarda 30 s. Lo de cada persona (sesión, Club Fan, órdenes, asientos ocupados) sigue al momento. Al
  guardar desde el panel, `refrescarPublico()` lo actualiza al instante; la vista previa y el panel leen sin caché.
  En la copia local: la obra pasa a ~6 consultas por visita, la compra a ~4 y la portada a ~3.
- **Memoria corta por persona** (`lib/memoria.ts`): permisos del panel 30 s (aceptar invitación o papel la borra),
  pendientes 60 s y la foto firmada 50 min. `esSocio` y `getMiCredencial` una vez por página;
  `getMiCredencial` reutiliza sesión y foto. Mi cuenta pide todo en paralelo.
- **Ver ya no escribe:** la compra y Mi cuenta dejan de correr `expire_due_orders` (la base lo corre cada minuto);
  al comprar se limpia solo la obra.
- **Mapa de asientos:** pregunta cada 30 s (antes 20), no con la pestaña oculta, y al volver.
- **Puerta sin internet:** el celular guarda la lista de la función (`puerta_lista`, sin cambios en la base) y la
  renueva cada minuto. Si la red no contesta en 3 s, valida contra la lista; la entrada queda en una fila que se
  sube sola al volver la señal (avisa "doble entrada" si otro celular ya lo había dejado pasar). Indicador en línea
  / sin conexión, búsqueda en la lista guardada y conteo local. Los pases del Club Fan y deshacer siguen necesitando
  red. Hay que abrir Puerta con internet antes de la entrada.
- **Credencial y boletos sin internet:** Mi cuenta los guarda en el teléfono y la página "Sin conexión" del service
  worker los muestra (QR firmados). Se borran al cerrar sesión.
- **Asistencia:** marcar ya no dibuja la página dos veces, y el gafete en fila refresca la lista una vez al calmarse.
  El contador de Puerta no pregunta con la pestaña oculta.

## 2026-10-24 — Panel ordenado: secciones en cada obra y menú general

- Cada grupo de la obra se divide en secciones, como Boletos, con sus páginas en una tercera fila. Las rutas no
  cambian:
  - **Personas:** Elenco · Integrantes (Expedientes, Cuotas, Adeudos) · Revisar (Solicitudes, Evaluaciones).
  - **Ensayos y equipo:** Ensayos · Comunicar (Avisos al elenco, Materiales, Notas y juntas del equipo).
  - **Público:** Página (Publicar, Contenido, Imagen y pósters, Avisos) · Promoción (Difusión, Programa) · Fans (Fan
    Zone y eventos, Fotos y galería).
  - **Más:** Reportes (Reportes, Cierre) · Equipo y permisos (Permisos, Guía de tu rol).
- **Página pública** pasa de una sola página de 256 líneas a 4: `pagina` (publicar), `pagina/contenido`,
  `pagina/imagen` y `pagina/avisos`. Las ligas viejas (`pagina#kit`, `#canciones`…) llevan a su página nueva. "Venta y
  precios" queda solo en Boletos → Funciones y horarios.
- Fan Zone: las fotos de cada función y la galería pasan a `fanzone/fotos`. Un pago de evento pendiente de una obra
  lleva a su Fan Zone.
- **Ajustes de asistencia juntos en Ensayos:** tolerancia de retardo y advertencias automáticas por retardos y faltas,
  junto a "faltas con aviso". `saveDiscipline` guarda solo los campos que trae el formulario, así que Expedientes
  conserva el límite de advertencias y la mensualidad sin pisar lo de Ensayos.
- **Plegados** (lo que se configura una vez): Personajes en Elenco, la rúbrica en Evaluaciones y "Montos y fechas" en
  Cuotas. En Comunicados, el formulario nuevo se pliega y se muestran los últimos 20 ("Ver todos").
- **Resumen de la obra:**
  - muestra "Listo para vender" o, ya pasadas todas las funciones, "Antes de cerrar la temporada"
    (`lib/cierre-datos.ts`);
  - se quita la tarjeta del kit, que estaba repetida;
  - el equipo queda en una línea.
- **Cierre** ya no repite el resumen. "Resumen de la temporada" (imprimible) está en Reportes de la obra.
- **Menú general:**
  - Notificaciones sale del menú: se queda en Inicio, con su número junto a Inicio.
  - Reportes es una sola página.
  - "Sitio y público", sección nueva: Sitio, Club Fan, Difusión DARF, Contacto y DARFY.
  - Ajustes se queda con Casa DARF, Roles y Bitácora.
  - Showcases y cada convocatoria usan la misma barra de subpestañas (`TabsBar`) que el resto.
- No hay cambios en la base.

## 2026-10-24 — 0127 Logística de funciones y Boletos en 3 secciones

- Boletos de cada obra pasa de 10 pestañas sueltas a 3 secciones según el momento: **Preparar** (Funciones y horarios,
  Zonas y mapa, Beneficios, Preventa privada, Descuentos), **Vender** (Órdenes, Taquilla, Vendedores, Corte) y **Día de
  función** (Hoy, Puerta, Entregas de beneficios). Las rutas no cambian; cada quien ve solo lo que su rol permite.
- Nueva **Hoy**: la función del día (o la próxima) en una pantalla: primer llamado, puertas, función y salida; quién
  falta de llegar a cada llamado; boletos escaneados de los vendidos y beneficios por entregar, con ligas a cada página.
- **Horarios y cómo llegar** por obra (puertas N min antes, duración con intermedio, dirección, liga de Google Maps,
  acceso tardío e indicaciones), con ajuste de puertas y salida por función. Si la función se mueve, su horario propio
  se mueve con ella. El público lo ve en cada función ("Puertas abren 7:30 p.m. · Termina aprox. 10:10 p.m."), en el
  bloque "Antes de ir" de la página de la obra, en la compra, en su boleto (Mi cuenta, PDF y Wallet), en el calendario
  y en el WhatsApp de pago confirmado. Sin logística configurada no se muestra nada nuevo.
- **Llamados**: por obra ("Elenco 2 h antes", "Producción 3 h antes", a todo el elenco, por grupos de créditos y/o al
  equipo). Cada función crea sus llamados como ensayos ligados a ella (`rehearsals.performance_id/llamado_id`): gafete,
  retardos, faltas, llegada tarde y portal igual que un ensayo. Se mueven con la función; los que ya tienen asistencia o
  se movieron a mano (`llamado_fijo`) no. Crearlos no manda avisos; moverlos o cancelarlos sí.
- Difusión: nuevo diseño **"Prepárate para tu función"** (cuadrado, 3:4 y 9:16) con las tres horas, el lugar con QR a
  Google Maps y tres recordatorios.
- Base: `obra_logistica`, `obra_llamados`, `performances.puertas_at/termina_at`, `sync_llamados`, `funcion_termina`,
  triggers de sincronía y `performances_mover_horario`; reemplazada `notify_rehearsal`.

## 2026-10-23 — 0126 Solicitud de llegada tarde

- En Solicitudes del portal del elenco, además de avisar una falta: "Avisar que llegaré tarde". Se elige el ensayo (solo
  los que no han empezado), la hora a la que llegará y la razón; se manda hasta que empieza el ensayo. El aviso dice la
  regla: "Tu hora de entrada será las 7:30 p.m.; tienes 10 minutos de tolerancia. Si llegas después de las 7:40 p.m.,
  cuenta como retardo y los minutos se cuentan desde las 7:30 p.m.".
- La aprueba quien lleva los ensayos (Panel → Solicitudes). Aprobada, esa hora es su hora de entrada para el gafete y al
  abrir el ensayo (`hora_entrada`); si la aprueban cuando ya llegó, se recalcula su registro y se anulan las
  advertencias automáticas de retardo que sobren. Rechazada, cuenta la hora normal. La lista del ensayo muestra
  "Llega a las 7:30 p.m. (aprobada)". No se puede pedir falta y llegada tarde para el mismo ensayo.
- Base: `member_requests.llegada_hora`, tipo `llegada`, `request_late`, `hora_entrada`, `hora_mx`; reemplazadas
  `request_absence`, `request_review`, `can_review_request`, `request_label`, `notify_request`, `_llegada` y
  `rehearsal_roster`.

## 2026-10-22 — 0125 Entregas de beneficios: cuándo, lista por persona y avisos

- Lo pagado se tiene que entregar. Cada beneficio dice cuándo se entrega: antes del día de la función (desde N días
  antes), el día antes de empezar, el día al terminar, o después del día (plazo de N días). Con eso cada boleto
  tiene fecha límite (hora de México) y estado: pendiente, ya se puede entregar, vencido, entregado (o sin cupo / falta
  el pago, que no cuentan). Los beneficios existentes quedan: acceso = antes de empezar; lo demás = al terminar.
- Panel → Boletos → Beneficios → "Ver lista de entregas": por función, persona por persona, con filtros (por entregar,
  vencidos, ya se pueden, entregados), buscador, WhatsApp con mensaje listo para coordinar, "Entregado" con nota
  opcional (o "Deshacer") y Excel. En la puerta se sigue marcando al escanear, ahora con nota y el momento visible.
  Quién y cuándo entregó queda guardado y en la bitácora.
- Avisos: la bandeja "Por hacer" muestra beneficios vencidos y los que ya se pueden entregar (liga directa a la
  función); la lista antes del cierre no deja cerrar la temporada con beneficios pagados sin entregar.
- El comprador ve en su boleto, PDF, Wallet y Mi cuenta cuándo se entrega cada beneficio y, ya entregado, la fecha;
  la página de la obra, la compra y el WhatsApp dicen cuándo se entrega.
- Base: `zona_beneficios.entrega/entrega_dias`, `beneficio_entregas.nota`, `beneficio_limite`,
  `beneficio_entregar_boleto`, `beneficios_entregas`, `beneficios_pendientes`; `beneficios_de_ticket`,
  `beneficio_entregar`, `beneficios_reporte` y `orden_beneficios` reemplazadas.

## 2026-10-22 — 0124 Póster alterno y fondos de "Para invitar y vender"

- Kit de la obra: "Póster alterno" opcional en 3:4 y 9:16, cada uno con información y sin textos ni logo (columnas
  `poster_alt_*`). Pasa por borradores igual que el póster oficial (sección "poster"); la limpieza del Storage lo
  respeta (`kit_en_uso`). Sale en el kit de prensa. No reemplaza al póster oficial en la página.
- Fondos: la invitación usa el póster alterno sin textos (si falta: ambiente → póster solo imagen). Mapa, ¿Cómo
  aseguro mi lugar?, Funciones y ¿Qué incluye? usan la imagen de ambiente (si falta: póster solo imagen), porque el
  póster tiene personajes y textos que compiten con lo de encima. Los diseños de preventa siguen con el póster.
- Título "¿Cómo aseguro mi lugar?" y espaciado en tres franjas (logos, contenido, pie) en los cinco diseños.

## 2026-10-22 — Más diseños de Difusión: invitación, mapa, cómo comprar, calendario, qué incluye

- Panel → Público → Difusión, sección "Para invitar y vender", en cuadrado, 3:4 y 9:16 (fondos: ver 0124):
  - Invitación: "DARF Productions te invita a" + logo grande de la obra, fecha y hora de la función elegida (o las
    fechas de la temporada), lugar, WhatsApp, página y QR a la obra.
  - Mapa de zonas: el mapa real (filas o mapa libre con su escenario), colores de zona y precios (si la obra los
    muestra; de la función elegida o el más bajo en venta).
  - Cómo comprar: opción 1 por WhatsApp y opción 2 en la página (aparta y cierra por WhatsApp); en obras "todo por
    WhatsApp" solo la primera.
  - Calendario de funciones y "¿Qué incluye tu lugar?" (zonas con sus beneficios de 0122).
- `lib/difusion-extra-rules.ts` (con pruebas), `lib/difusion-extra-datos.ts`, `lib/difusion-extra.tsx` y la ruta
  `/panel/producciones/[id]/difusion/mas/[diseno]`.

## 2026-10-22 — Diseños de preventa para redes (Club Fan y códigos)

- Panel → Público → Difusión: sección "Preventa Club Fan" con tres diseños ("¡Ya empezó!" hasta tal fecha,
  "¡Es mañana!" con la hora en que abre y "Del … al …"), el sugerido marcado como "Hoy toca". Usan las fechas de la
  obra o de la función elegida. El diseño anterior "Preventa Club Fan" sale de la lista general.
- Diseño por código de preventa privada (0123): "Preventa privada para {nombre}", fechas, el código, la liga y un
  QR que lleva a /preventa/CODIGO. En Difusión y en Boletos → Preventa privada.
- Tres tamaños: cuadrado 1080×1080, post 3:4 (1080×1440) e historia 9:16 (1080×1920). Fondo: el póster limpio
  de la obra (3:4 o 9:16; si falta, la imagen de ambiente) con degradado; arriba el logo de DARF o el de la Fan Zone
  y el de la obra. `lib/difusion-preventa-rules.ts` (textos, con pruebas) y `lib/difusion-preventa.tsx` (dibujo).

## 2026-10-22 — Preventa privada con código (migración 0123)

- Tercera etapa de venta, antes de las otras: privada (solo con código) → Club Fan (socios y quien tiene código) →
  general. Si no se pone fecha privada, todo sigue igual. Taquilla vende siempre.
- Las fechas privadas viven en `preventa_privada_obras` (con `max_por_persona`) y `preventa_privada_funciones`, que
  el público no puede leer: quien no tiene código solo ve "La venta abre el…". Se ponen en la tarjeta "Preventas"
  de Funciones y precios (obra) o en cada función con fechas propias; la base las copia como las de 0118.
- Códigos por obra (`preventa_codigos`: nombre, máximo de personas, activo) con liga `/preventa/CODIGO`; al abrirla
  con sesión se canjea a la cuenta (`preventa_accesos`, `preventa_canjear`, tope de 10 intentos fallidos por hora).
  También hay campo "¿Tienes un código de preventa?" en la obra. Desactivar un código quita el acceso.
- `preventa_revisar` (reemplaza la de 0120) deja comprar en la etapa privada solo con acceso; el límite por persona
  lo revisa un trigger diferido sobre `tickets` (`preventa_privada_tope`), sin cambiar las funciones de compra.
- Panel → Boletos → Preventa privada: crear códigos, copiar liga, compartir por WhatsApp, activar/desactivar y, por
  código, personas, boletos pagados y lo vendido (`preventa_codigos_resumen`).

## 2026-10-22 — Beneficios por zona (migración 0122)

- Una zona puede incluir beneficios además del lugar (VIP: acceso anticipado, póster firmado, foto con el elenco,
  bartender…). Tabla `zona_beneficios` por obra (tipo experiencia/acceso/souvenir/atención/otro, nombre, detalle,
  minutos antes para acceso, cupo opcional "primeros N" por función, `funciones` para valer solo en algunas) y
  `zona_beneficio_zonas` (un beneficio en varias zonas; trigger: misma obra).
- La zona de un boleto con asiento es la del asiento (`coalesce(t.price_category_id, s.price_category_id)`).
  `beneficios_de_ticket` resuelve el cupo por orden de aprobación (null mientras la orden está pendiente).
- Se ven en: página de la obra (Zonas), compra ("VIP incluye", "Tu lugar en VIP incluye"), pantalla final,
  WhatsApp ("Incluye (VIP): …", con `orden_beneficios`), boleto en Mi cuenta, imagen y PDF del boleto, Apple y
  Google Wallet (`wallet_beneficios` para la actualización sin sesión) y Taquilla.
- Puerta: al escanear salen los beneficios con "Marcar entregado" (`beneficio_entregar`, en `beneficio_entregas` y
  bitácora) y la hora de acceso anticipado. Panel → Boletos → Beneficios: alta (con botones rápidos), zonas,
  funciones, cupo, orden y reporte de entregas por función (`beneficios_reporte`).
- Fuera de alcance por ahora: copiar beneficios al duplicar obra o usar un teatro guardado; extras con precio.

## 2026-10-22 — DARF Showcase Shows (migración 0121)

- Página pública `/showcases` con el contenido del dossier: públicos, qué hace especial a DARF, galería "Así se vive",
  planes (precio, duración y elenco, qué incluye, ideal para, nota técnica, fotos y videos del plan), condiciones.
  Se llega con un botón en Eventos. Sin publicar, solo la ve quien la edita.
- "Contratar {plan}" → formulario (nombre, teléfono, correo, fecha, horario, lugar, tipo de evento, personas, notas).
  `showcase_solicitar` (anon y con cuenta) valida, guarda en `showcase_solicitudes` (tope 5 por teléfono al día),
  avisa al equipo con permiso y regresa el WhatsApp; la web abre wa.me con todo el mensaje. Avisa si la fecha está a
  menos de 2 semanas (o de 1 mes, para shows personalizados).
- Panel → Proyectos → Showcases (permiso de Casa DARF `casa.showcases`): Planes (crear, editar, ordenar, ocultar,
  borrar), Página (textos, listas, WhatsApp editable, publicar), Fotos y videos (generales por categoría —En escena,
  Equipo, Ensayos— y por plan; fotos al bucket `showcases`, videos como ligas de YouTube/Instagram/TikTok) y
  Solicitudes (bandeja por estado: nueva, cotizada, confirmada, descartada, con notas del equipo).
- Datos iniciales: los 3 planes y textos del dossier, WhatsApp 524465220560 (solo si las tablas están vacías).
- 0121b: el permiso se agrega a los roles de Casa DARF Dirección General y Producción Ejecutiva (los roles ya
  existentes no lo recibían solos; solo la cuenta admin lo veía). Script `apply_0121b_dev.sql`, sin despliegue.

## 2026-10-22 — Cómo se vende cada obra (migración 0120)

- `productions.funciones_publicadas`: con la casilla apagada el público no ve funciones, fechas, cuenta regresiva ni
  puede comprar en línea (RLS de `performances` con `funcion_legible`: el equipo, el elenco y quien ya tiene una orden
  sí las ven). La página pública las oculta también para el equipo con sesión; la vista previa las muestra.
- `modo_venta`: 'web' (solo por la página: cuenta, orden, total y checkout con método de pago —hoy solo WhatsApp,
  lista `PAGO_EN_LINEA` para agregar otros—), 'hibrido' (eliges asientos, se apartan y te manda directo a WhatsApp)
  o 'whatsapp' (botón "Pedir por WhatsApp" por función; el equipo vende desde Taquilla). La compra en línea lo
  revisa en `preventa_revisar`. Taquilla igual en los tres.
- `mostrar_precios`: apagado, la página de la obra no muestra "Desde $" ni zonas con precio (el inicio tampoco).
- `mostrar_total`: apagado, el mapa y la pantalla de apartar no muestran precios, subtotal ni total (el mensaje de WhatsApp sí).
- Tarjeta "Venta y precios" también en Página pública; sin precios, las zonas de la obra salen solo con su nombre.
- Showman: híbrido, sin precios ni total y funciones ocultas (script DEV).
- Taquilla: campo "Correo de su cuenta DARF". Con cuenta, la orden pasa a esa cuenta al momento (`order_asignar_correo`,
  con aviso); sin cuenta, queda en `orders.correo_pendiente` y el trigger `vincular_ordenes_correo` (auth.users) se la
  pasa cuando crea su cuenta y confirma ese correo. El PDF de la taquilla sigue igual.
- Panel → Funciones y precios: tarjeta "Cómo se vende esta obra"; "Listo para vender" avisa si están ocultas.
- Showman queda con funciones ocultas (script DEV).

## 2026-10-21 — Borradores de la página de la obra (migración 0119)

- Con la obra publicada, lo que se edita en Página pública queda en **borrador** (`obra_borradores`, una fila por
  sección: datos, colores, kit, póster, franja, canciones, ficha extra, videos, agradecimientos). Si la obra aún no es
  pública, se guarda directo como antes.
- "Cambios sin publicar" en el editor: publicar cada sección (o todo) **a fans** y después **a todos**, o directo a
  todos; descartar el borrador o quitarlo a los fans. `obra_publicar` / `obra_descartar` piden `obra.publicar`.
- Los socios del Club Fan ven la capa de fans en la misma página de la obra (`obra_capa('fans')`), con un aviso de
  "novedades exclusivas". La vista previa deja elegir: con el borrador, lo que ven los fans o lo que ve el público.
- Al cambiar, publicar o descartar imágenes del kit/póster, las que ya no usa nadie se borran del Storage
  (`kit_en_uso` cuida las obras duplicadas que comparten imagen).
- Fuera de las capas (siguen como estaban): elenco y créditos, anuncios, galería y videos de ensayo (Fan Zone).

## 2026-10-21 — Preventa con inicio, precio propio por función y promos automáticas (migración 0118)

- Preventa del Club Fan con **inicio y fin**, definida una vez para la obra (`obra_preventa`) y aplicada a las
  funciones que la siguen; cada función puede tener fechas propias (`preventa_propia`). Antes del inicio nadie compra
  en línea; el aviso "abrió la preventa" sale al llegar el inicio (tarea `darf_preventa` cada 10 minutos).
- **Precio propio**: un precio distinto al de la zona en una función queda marcado (`performance_price_categories.propio`)
  y "Poner en todas las funciones" ya no lo pisa.
- **Promos automáticas** (`promos`, por funciones y zonas, con fechas): el % se aplica solo en la compra y en taquilla
  (`promo_precio` dentro de las funciones de compra). Si hay varias gana la mayor; un código se aplica encima.
  El público ve el precio tachado y el nombre de la promo.

## 2026-10-21 — Difusión de DARF: guías para redes

- Ajustes → Difusión: "Cómo unirte al Club Fan" y "Cómo crear tu cuenta", en post e historia, con pasos y QR.

## 2026-10-21 — Zonas: borrar, precio de la zona, orden y "si se vende todo" (migración 0117)

- `price_categories.orden` y `precio_base`. Flechas para ordenar las zonas (se respeta en el panel, la compra, la
  taquilla y la página de la obra); las nuevas van al final.
- Precio de la zona: `zona_precio` lo pone en todas las funciones que aún no pasan y las funciones nuevas lo toman
  (`copy_prices_to_new_performance` usa `precio_base`). Cada función puede seguir con su precio propio.
- `zona_borrar`: si tiene asientos pasan a otra zona; con boletos vendidos no se borra.
- Funciones y precios: tarjeta "Si se vende todo" (`ingresoPotencial`): lugares, cuánto deja cada función llena, lo
  vendido y el total de todas las funciones.

## 2026-10-19 — Editor de mapas: zonas por asiento, quitar asientos y filas distintas

- Modo "Zonas y asientos" en el editor: seleccionar asientos (tocar, rectángulo, letra de fila, fila o bloque completo),
  darles zona (Preferente, Discapacitados…), regresarlos a la zona del bloque, quitarlos o volver a ponerlos.
  Los quitados no gastan número: la numeración de la fila se recorre.
- "Cada fila con distinto número de asientos" (ej. 15, 16, 17, 19) además de "primera fila + crece".
- Todo vive en el diseño (`Bloque.porFila`, `zonasAsiento`, `quitados`); sin cambios en la base.
- Las letras de fila van en las puntas de cada bloque (un hueco no parte la fila).
- Pendiente anotado: mapas con varios pisos.

## 2026-10-19 — Números de audición por personaje (migración 0116)

- Nueva opción en "Números del día": **por personaje**. Al inscribirse nadie tiene número; al cerrar inscripciones
  (estado "cerrada" o fecha de cierre, revisada cada 15 min con `darf_numeros_audicion`) se reparten con
  `audition_numerar_personaje`: primero el personaje más importante (orden de la convocatoria); quien elige varios va
  con el más importante; sin personaje al final; dentro de cada grupo, por orden de inscripción. Aviso a cada cuenta.
- Quien se registra en la entrada el día de la audición pasa al último. En Registro: "Asignar lugares ahora" y flechas
  para mover a alguien después.
- Arreglo: la consulta de "mi solicitud" (`auditions(...)` desde `audition_applications`) era ambigua desde 0089 por
  `audition_cast`; ahora nombra la relación. Sin esto el aspirante no veía "Ya estás inscrito" ni su número.
  0115 ya no pone llave foránea en `auditions.en_escena` por la misma razón.

## 2026-10-19 — "En escena" en audiciones (migración 0115)

- `auditions.en_escena`: el host (o quien gestiona) pone a alguien en escena o usa "Pasar al siguiente"
  (`audition_en_escena`, `audition_siguiente`); se marca solo que entró y que el anterior terminó.
- Pantalla del juez (Evaluación): arriba sale quien está en escena y cambia sola cada 4 s
  (`audition_juez_actual`): foto, edad, papeles que quiere, **respuestas del formulario de inscripción**, entrevista
  que guarda el host, historial en DARF y su rúbrica. Sin datos de contacto. Lo que el juez escribe no se pierde.
- Antes los jueces solo veían las ligas del formulario, no las respuestas de texto. Ahora también salen en la
  ficha del aspirante.

## 2026-10-16 — Fotos de tu función, regalo de cumpleaños, kit de prensa y filas en el mapa (migración 0114)

- **Fotos de cada función:** `gallery_photos.performance_id`. En Fan Zone del panel se elige la función y se suben
  varias fotos a la vez; "Avisar a quienes fueron" (`fotos_funcion_avisar`) manda un solo aviso a quien tuvo boleto
  aprobado y queda registrado en `fotos_funcion_avisos` (no se repite). Página pública `/producciones/<obra>/fotos`.
- **Regalo de cumpleaños del Club Fan:** cada mañana (`darf_cumple`) los socios que cumplen ese mes reciben un código
  personal `CUMPLE-XXXXXX` (`regalos_cumple`): 10 % en hasta 2 boletos, una compra, cualquier obra, todo el mes.
  `_resolve_discount_code` lo convierte al usarlo en un código normal de esa obra (`discount_codes.regalo_id`) y
  revisa que lo use su dueño y una sola vez; no aparece en la lista de Descuentos de la obra. Se ve en Mi cuenta.
- **Kit de prensa:** `/producciones/<obra>/prensa` (pública, sin menú): logo, pósters, imagen de ambiente, fotos en
  tamaño original, sinopsis, ficha, funciones, créditos y contacto para medios. Liga al final de la página de la obra.
- **Mapa libre:** la letra de la fila sale en las puntas de cada fila (compra, taquilla, panel y editor).

## 2026-10-16 — Mapa de asientos libre (migración 0113)

- Cada asiento puede tener posición (`seats.pos_x`/`pos_y`). La compra, la taquilla y el panel lo dibujan tal cual
  (escenario redondo, pasarela, 360°, pasillos donde sea). El mapa por filas de siempre sigue igual (sin posición).
- Editor en Boletos → Mapa de asientos: plantillas (frontal, con pasarela, 360°, arena), bloques rectos o en arco,
  figuras (escenario, pasarela) que se arrastran con el mouse o el dedo. La numeración (fila + número) sigue de un
  bloque a otro y **nunca se repite** en toda la obra (Diego: "nunca debe haber dos A1, aunque sean diferentes zonas").
  Los asientos sin zona van a "General"; las zonas y precios se acomodan después.
- `seat_map_disenar` guarda asientos + diseño. El diseño vive en `mapas_diseno` (no en `productions`) para no
  disparar la revisión del kit de publicar, los avisos de Wallet ni la bitácora de la obra al guardar el mapa.
- Copiar el mapa de otra obra y los teatros guardados llevan las posiciones y el diseño.

## 2026-10-15 — Host de audición, personajes por crédito, teatros guardados, Club Fan y medidas (migración 0112)

- Rol **Host de audición** (`audiciones.entrevista`): pestaña "Entrevista" en la convocatoria con las preguntas de
  `auditions.preguntas_entrevista` (3 de base, editables) y un espacio adicional; se guarda en
  `audition_applications.entrevista`/`entrevista_extra` y sale en la ficha de talento (`talent_history`).
- QR descargable de cada convocatoria (lleva a `/audiciones/[id]`).
- `credit_characters`: un crédito de Reparto tiene uno o varios personajes de la lista; `papel` se arma solo
  ("A / B"). Los personajes dobles de la lista y los créditos "A / B" se separaron al aplicar la migración.
- `teatros`: guardar el mapa de asientos con el nombre del teatro y usarlo en otra obra (`teatro_guardar`, `teatro_usar`).
- Expedientes → pestaña **Cuotas y recaudación** (antes escondido al final de la página).
- `club_socios()` y página **Ajustes → Club Fan** (permiso de Casa DARF `casa.club`) con exportar a Excel.
- Medidas de vestuario completas (tabla de DARF): 15 columnas nuevas en `person_files` y descarga en Excel para vestuario.

## 2026-10-15 — Dirección general, cuenta de la empresa, cuentas vacías, Difusión y pagos por ficha (migración 0111)

- Rol `direccion_general_darf` ("Dirección general"): quien está en `direccion_general_darf` (Diego) entra solo a
  todas las obras (trigger en `productions`) y eventos (`evento_equipo` organiza), con acceso total
  (`es_direccion_general`). Solo recibe avisos importantes (órdenes y pagos, audiciones, ofertas, solicitudes de pago);
  no lo citan a ensayos ni sale en listas del equipo. No se da ni se quita desde Permisos. El rol de cada obra
  `direccion_general` ahora se llama "Dirección de la obra".
- `cuentas_empresa` (DARF Productions): sigue admin, sin Club Fan, credencial ni Wallet; fuera del Directorio y del equipo.
- `cuentas_vacias()` / `admin_borrar_cuenta()`: el admin borra cuentas sin ficha, obras, compras ni registros
  (Directorio → "Cuentas vacías"); en la Bitácora queda solo que se borró.
- Wallet: el reverso ya no lleva el nivel de DARF Loyalty ni de Fan Zone.
- Pestaña **Difusión** (grupo Público): 10 diseños para redes (post e historia) con el estilo de la tarjeta del elenco.
- Pagos por ficha (`member_payments_ficha`, `ficha_cuotas`): pasan solos a la cuenta al ligarla, sin aviso;
  salen en Adeudos como "Sin cuenta" y en la recaudación. `production_fees.vence_sabado`: vence el segundo sábado.
- Script de datos `supabase/dev/carga_pagos_showman_2026-10-15.sql`: cuotas de Showman ($600 inscripción y mensualidad)
  y la hoja de pagos de Diego.

## 2026-10-15 — Elenco programado, tarjeta para redes, aviso al Club Fan, ranking y visitas en puerta (migración 0110)

- `production_credits.publicar_at` (pg_cron `darf_elenco_programado` cada 5 min) y `avisar_club` (notificación
  `fanzone` a `fan_members`; "Publicar todo" manda una sola con `elenco_avisar_club`).
- Tarjeta para redes: `/panel/producciones/[id]/elenco/tarjeta/[credito]?f=post|historia` (next/og + sharp).
- `director_sellers()` con boletos; ranking por boletos en reportes y vendedores.
- `visitas_puerta` + `puerta_visita()`: el escáner de la puerta lee boletos y pases del Club Fan; la visita cuenta
  con el pase (tope: boletos que ya entraron). `fan_visitas()` conserva lo ganado con boletos antes del cambio.
- Página de la obra: "Ver video(s)"; perfil profesional por año y retrato sin hueco (#21, #22).

## 2026-10-15 — Asistencia histórica y "Solo crédito" (migración 0109)

- `rehearsal_attendance_ficha`: asistencia guardada por ficha mientras no hay cuenta; al ligar la cuenta pasa sola
  a `rehearsal_attendance` con `historico = true` y recorre su ingreso al primer ensayo registrado.
- Lo histórico no genera ni cuenta para advertencias automáticas (`rehearsal_auto_warnings`).
- `production_credits.solo_credito`: crédito de Reparto/Ensamble sin rol integrante (producción que sale de personaje).
- `people_merge` conserva la asistencia histórica.
- Script de datos `supabase/dev/carga_asistencia_showman_2026-10-15.sql`: 19 ensayos de Showman (8 pasados y 11 siguientes),
  asistencia de los 8 pasados, 4 bajas y 10 de producción como solo crédito.

## 2026-10-15 — Editar el nombre de una ficha (sin migración)

- Ficha de persona (con o sin cuenta) → "Editar nombre": es el nombre de los créditos en todas sus obras.
  Solo admin y Casa DARF con `casa.personas`. La Bitácora muestra "Cambió el nombre en los créditos: ahora es …".
- Script de datos `supabase/dev/carga_creditos_2026-10-15.sql`: staff de HSM y MM, personajes y reparto de Showman.

## 2026-10-15 — Avisos y bitácora del elenco sin publicar (migración 0108)

- Bandeja "Por hacer" del panel: "N personas del elenco sin publicar" por obra viva (para quien arma el elenco),
  con liga a Elenco. "Listo para vender" lo muestra como punto opcional (no impide vender).
- Vista previa: los retratos del perfil profesional salen también para quien edita la obra aunque la persona
  no esté publicada (`production_pro_info`). El público sigue viendo solo lo publicado.
- Bitácora: "Publicó a Ana como Brady en Showman" / "Quitó de la página a…" (filtro "Elenco y expedientes").
- Ideas para después (en `DARF-2.0-UI-PENDIENTES.md`): publicación programada, tarjeta para redes y aviso al Club Fan.

## 2026-10-15 — Elenco "No publicado" (migración 0107)

- `production_credits.publicado`: lo que ya existía queda publicado; cada persona nueva de **Reparto o Ensamble**
  (panel, oferta aceptada u obra duplicada) entra sin publicar. Los demás equipos salen como antes.
- El público (página de la obra, programa, perfil profesional, nombres de personas, cifras del inicio) solo ve
  lo publicado. El equipo de la obra y la vista previa del panel ven todo.
- Panel → Elenco: etiqueta "No publicado", botones Publicar/Despublicar por persona y "Publicar todo el elenco".
  Publicar no cambia el acceso de integrante (0106).

## 2026-10-15 — Staff de producción y acceso automático del elenco (migración 0106)

- Crédito tipo **staff**: lista de nombres sin puesto dentro del Equipo de producción (página de la obra y programa).
  En el gafete cuenta como Staff. Vale en ofertas, documentos y ensayos por grupo.
- Agregar a alguien con cuenta en **Reparto o Ensamble** (o ligar su ficha) le da el rol integrante de esa obra si
  está viva (borrador o publicada, no concluida). Se aplicó una vez a lo que ya existía.
- Apple Wallet: Casa DARF usa el azul del holográfico (#9fe2ff) como color de acento.

## 2026-10-15 — Buscar por nombre, Nosotros desde Casa DARF y "Cambiar cuenta" (migración 0105)

- **Buscar por nombre**: `buscar_cuentas(q)` (nombre o correo, correo enmascarado) y `cuenta_correo(id)` para quien
  maneja algo en el panel. Los 8 formularios de agregar a alguien usan el buscador; el campo manda "cuenta:<id>".
- **Nosotros** sale de Casa DARF (`casa_members.en_nosotros`, orden de los puestos); Equipo DARF (team_members) queda
  sin uso y su pestaña se quitó. El portal del equipo general incluye a Casa DARF.
- **Cambiar cuenta** de una ficha en el Directorio (duplicados al registrarse dos veces).

## 2026-10-15 — Directorio sin "Staff" y Google Wallet para todos (sin migraciones)

- **Directorio**: el rol general queda en "Cuenta" o "Admin (dueño)". "Staff" ya no se asigna (nadie lo
  tenía y daba acceso a datos de compradores de todas las obras); lo cubren Casa DARF y los roles de obra.
  Se ve el puesto de Casa DARF de cada cuenta y el filtro "Casa DARF y admin".
- **Google Wallet**: Google aprobó la publicación; el botón ya no está limitado al equipo.
- Guía nueva en `docs/DARF-2.0-GUIA-PANEL.md`.

## 2026-10-14/15 — Medallas, Casa DARF y Dirección general (migraciones 0099–0104)

- **0099 Ensayos**: también se cita al equipo de producción; encargados que abren el ensayo y pasan lista.
- **0100 Asistente artístico** y propuestas de calificación en la rúbrica.
- **0101 Dirección general de la obra**: todo dentro de su obra, gafete plateado; revisa, regresa y publica
  las calificaciones (al entregarse se bloquean). Producción queda con 20 permisos; Maquillaje → Estilismo.
- **0102 Casa DARF**: puestos globales de la empresa con nombre propio (sin predeterminados); 11 permisos
  `casa.*` que sustituyen al "solo el Director" en producciones, sitio, eventos, audiciones, club, personas,
  equipo, contacto, reportes, roles y bitácora. Gafete holográfico con sello. Seis puestos se crean con
  `supabase/dev/casa_puestos_dev.sql`.
- **0103 DARF Loyalty**: `lealtad_producciones` cuenta obras en equipo o elenco (sin canceladas ni bajas).
  Niveles en piedras preciosas desde 3; medalla generada con el número exacto; barra en Mi cuenta.
- **0104 Medalla de fans**: `fan_visitas` cuenta funciones con boleto propio escaneado y eventos de Fan Zone
  con llegada. Niveles de butaca en metales; solo socios; se ve solo en la Fan Zone.
- **Credencial**: logo DARF Productions arriba y sellos en fila. Las medallas solo en la página; PDF y Wallet
  llevan solo Club Fan y Casa DARF.

## 2026-10-12 — Nueva piel con el Kit de Marca y la guía de UI (sin migraciones)

- Colores exactos del kit, logos e íconos oficiales, botones en píldora, tarjetas de 22 px.
- Marco nuevo (barra "Jóvenes para jóvenes", encabezado, menú de celular, pie), inicio,
  página de obra (estados de venta por función, zonas con color, barra de compra en celular),
  cartelera con Archivo y Fan Zone en el mundo Oro. El panel solo toma colores y botones.
- Funciones nuevas de la propuesta: anotadas en `docs/DARF-2.0-UI-PENDIENTES.md`, no se muestran.

## 2026-10-06 — Códigos de descuento, galería desde el panel y boleto en PDF (migraciones 0027 y 0028)

- **Códigos de descuento** (panel → producción → "Códigos de descuento"): porcentaje, zonas
  (ninguna = todas), funciones (ninguna = todas), vigencia, usos totales y máximo de boletos
  por compra. "Uso" = una orden `pendiente` o `aprobado`; rechazar o expirar libera el uso.
  Si la orden excede el máximo de boletos del código, no se puede usar. El descuento se calcula
  solo en `create_seated_ticket_order` v3 (el cliente solo envía el texto); `tickets.unit_price`
  guarda el precio ya descontado y la fila del código se bloquea para no exceder los usos en
  compras simultáneas. El comprador ve su código en `orders.discount_codigo`; la tabla de
  códigos solo la lee un admin. Borrar un código ya usado solo lo desactiva.
- **Checkout:** campo de código con vista previa (`preview_discount_code`), línea de descuento y
  avisos; Mis Boletos, el mensaje de WhatsApp y las solicitudes pendientes muestran el código.
- **Galería:** el admin sube fotos por producción (Galería o Ensayos de la Fan Zone); se reducen
  en el navegador a 1600 px JPEG y se guardan en Storage (`gallery`). Las galerías públicas
  (Mamma Mia, HSM, y un carrusel nuevo en Showman) las leen; sin fotos quedan los recuadros de ejemplo.
- **Boleto en PDF:** jsPDF (CDN con SRI) genera una página de 100×180 mm por boleto, con QR,
  desde el modal del boleto y desde cada orden aprobada en Mis Boletos. **Wallet queda pendiente**
  (ver ARCHITECTURE).
- **Videos nuevos:** pro-shots de Mamma Mia y HSM en la sección pública; en la Fan Zone, 4 ensayos
  de HSM y 8 de Mamma Mia (los tres de "Escena 4", "Does Your Mother Know" y "Mamma Mia x Dancing
  Queen" apuntan hoy al mismo video, por confirmar).
- **Fan Zone de Showman:** tarjeta y sub-página nuevas (videos pendientes; galería de ensayos).
- **Todas las galerías son carruseles** (públicas y de ensayos de la Fan Zone, incluida Showman).
- **Panel de staff:** las secciones principales se pliegan y despliegan desde su encabezado.

## 2026-10-06 — Ronda de arreglos tras pruebas en vivo (migración 0026, pendiente de aplicar)

- **Comprador sin precios (colores y total):** la política `performance_prices_public_read`
  exigía `productions.on_sale = true`, pero Showman vende por función (0023). El fan veía
  0 precios: mapa sin color de zona y total $0. La migración `0026` la alinea con la regla
  de venta (función en venta + con fecha + producción no concluida).
- **Mapa de compra:** los asientos disponibles se rellenan con el color de su zona; la
  leyenda muestra cada zona con su precio. Si una función no trae precios, se avisa en
  lugar de mostrar un mapa sin colores.
- **Zonas renombradas (precios sin cambio):** Exclusivo → **VIP** ($400, A–B),
  VIP → **Preferente A** ($350, C–I), Preferente → **Preferente B** ($300, J–Q).
  General ($250) y Discapacitados ($300) igual. Las etiquetas de asiento cambian de
  prefijo (`VIP-A-1`, `Preferente A-C-1`, `Preferente B-J-1`); `section` no cambia.
  Las pruebas 0021–0023 usan ahora `Preferente B-K-…`.
- **Perfil:** el nombre es editable y se puede guardar un teléfono (`profiles.telefono`,
  RLS de dueño); el teléfono se prellena en el checkout.
- **Sesión al refrescar:** el enrutado inicial esperaba a la sesión; ahora `restoreSession()`
  se resuelve antes de navegar, y `?v=cuenta` ya no manda a login.
- **Videos:** el iframe de YouTube se posiciona de forma absoluta dentro del recuadro 16:9.
- **Aviso de contactos por correo:** Edge Function `notify-contact` (Resend) invocada por un
  Database Webhook en `contact_messages`. Requiere secretos y webhook configurados por Johann.

## 2026-10-06 — Zona General en Showman (migración 0024, pendiente de aplicar) y validación QR

- **Decisión de Johann:** filas J–Q siguen como Preferente a $300; filas R–X
  pasan a **General** a $250 c/u (227 asientos; Preferente queda en 242). Reemplaza
  la decisión del 2026-10-05 de que no existiera zona General.
- La migración `0024` crea la categoría, reasigna asientos (categoría, zona
  `Zona Verde` y etiqueta `General-…`) y agrega el precio a cada función. Se
  detiene si hubiera boletos en esas filas. Las pruebas 0021–0023 usan ahora
  asientos `Preferente-K-…`.
- El mapa muestra la zona General (verde lima) en la leyenda y en los asientos.
- Migración `0025` (pendiente): una función creada desde el panel hereda los
  precios de la función más reciente; antes nacía sin precios y no se podía comprar.
- Control de Accesos: el marco del escáner queda centrado y cuadrado, el
  estado ("Esperando…", nombre/asiento, "Ya utilizado") ya no se desplaza, y el
  área de lectura de la cámara se ajusta al marco.

## 2026-10-06 — Checkout público real (migración 0023, pendiente de aplicar)

- "En venta" de una función (con fecha) activa el botón "Comprar Boletos" en la
  página de Showman. Ya no depende de `productions.on_sale`.
- Checkout con los 725 asientos reales, precios por zona y selector de función;
  crea una orden `pendiente` con `create_seated_ticket_order` (requiere sesión).
  Las órdenes pendientes **apartan** sus asientos hasta que un admin las aprueba o
  rechaza. Máximo 3 pendientes por usuario. Código de vendedor opcional.
- `get_taken_seats(performance)`: lectura pública de ids de asientos no
  disponibles (sin datos de compradores).
- Staff: lista "Solicitudes pendientes" con Aprobar/Rechazar (admin) en Boletaje.
- Mis Boletos lee de Supabase (QR = `tickets.qr_token`); pendientes con botón de
  pago por WhatsApp.
- Ventas de Cartelera: conteo de Showman desde Supabase.
- Código del prototipo localStorage de órdenes (`DB.createOrder`, etc.) quedó sin uso.

## 2026-10-05 — Panel de staff: concluidas, eliminar función, bases de datos

- Gestión de Producciones: las producciones concluidas se agrupan en una carpeta
  colapsable "Producciones concluidas" al final.
- Eliminar función: botón por función y RPC `admin_delete_performance`
  (migración 0022, **pendiente de aplicar**). Solo admin; se rechaza si hay boletos
  activos. Los boletos cancelados y sus órdenes se borran con la función porque
  `orders`/`tickets` → `performances` no tienen cascade.
- Nueva sección "Bases de Datos" (solo lectura, Supabase): compradores (boletos con
  orden, teléfono, asiento, estado, vendedor, búsqueda) y estadísticas por zona
  (capacidad, vendidos, ingresos, disponibles, bloqueados) por función o todas.
  Reemplaza la "base de datos de boletos" del prototipo localStorage, retirada
  con el mapa interactivo.

## 2026-09-13 — Fase 1 (en curso): fundación Supabase en frontend + hardening

**Contexto:** con Fase 0 cerrada y GitHub como historia autoritativa, Johann
entregó un to-do maestro de 17 secciones para organizar el trabajo restante.
Una auditoría completa del frontend (`index.html`, `js/app.js`) confirmó que
la app seguía siendo 100% prototipo `localStorage` — el cliente Supabase
nunca se instanciaba a pesar de cargar el SDK — con varios hoyos de
seguridad reales (credenciales de staff en texto plano en la página, rol de
usuario confiado desde `localStorage` editable). Fase 1 ataca esa fundación
sin tocar la boletería de Showman, que permanece oculta hasta tener venue.

**Hecho en esta fase (hasta ahora):**
- **Paso 1:** creado `js/config.js` (URL + publishable key, público por
  diseño, commiteado) e instanciado el cliente Supabase real en `js/app.js`,
  reemplazando el stub comentado. Sin cambio de comportamiento todavía.
- **Paso 2 — migración `0016_security_hardening.sql`** (aplicada tras
  aprobación explícita de Johann, verificada con `get_advisors` antes/
  después): corrige los Hallazgos **#6** (`approve_order`/`reject_order`
  ahora autorizan con `is_admin()`, no `is_staff()`) y **#7/#8** (revocado
  `EXECUTE` de `PUBLIC` sobre esas dos funciones y sobre los triggers de
  validación de precio de `0014`). Hallazgos #3 y #4 quedaron documentados
  sin cambio de SQL (decisiones ya tomadas: código muerto inofensivo y
  grant a `anon` intencional, respectivamente).
- **Pasos 3+4 — Auth real + rol server-trusted:** `AuthService` reescrito
  contra `sb.auth` (`signUp`/`signInWithPassword`/`signOut`/`updateUser`/
  `resend`/`getSession`/`onAuthStateChange`); verificación de correo por
  enlace en vez de código. El rol ya no se lee de `localStorage` — se lee
  siempre de `profiles.rol` vía `fetchProfile()` tras cada login/restauración
  de sesión.
- **Paso 5:** eliminado el recuadro de credenciales demo en `index.html` y
  la función `seedDemoUsers` (ya sin uso desde el rewrite de Auth).
- **Paso 6 — Google OAuth:** `loginGoogle()` ahora llama
  `sb.auth.signInWithOAuth({provider:'google'})`; provider configurado por
  Johann en el dashboard de Supabase.
- **Paso 7 — catálogo desde Supabase (con seed aprobado):** `DB.getProductions`/
  `getProduction` ahora leen de la tabla `productions` vía
  `sb.from('productions').select()` (antes: objeto hardcodeado en
  `js/app.js`). Insertadas las 3 filas reales tras aprobación explícita de
  Johann: Showman ($250, venue por confirmar, `on_sale=false`), Mamma Mia!
  ($150, Teatro UVM Juriquilla, `on_sale=false`), High School Musical ($50,
  Teatro Universidad Humanitas Querétaro, `on_sale=false`). No se tocó
  `seats`/`price_categories`/`performance_price_categories` — siguen vacías.
- **Paso 8 — panel staff: buzón de contacto + vendedores:** `DB` swap
  completo de `contact_messages` y `sellers` de `localStorage` a Supabase.
  Formulario público de contacto → `INSERT` (RLS pública); buzón del panel
  staff → `SELECT` (RLS staff); eliminar mensaje → `DELETE` (RLS admin-only).
  Alta de vendedor → `INSERT` en `sellers` (RLS admin-only, un `staff` sin
  rol admin verá el error de RLS al intentarlo — comportamiento esperado,
  no una regresión). Ambas cachés se recargan al abrir el panel staff (sin
  Realtime todavía, como estaba previsto para Fase 1).
- **Paso 9 — confirmar boletería de Showman oculta:** verificación (sin
  cambio de código): `currentOnSaleProduction()` depende de
  `productions.on_sale` (Supabase, `false` en la fila real; el único camino
  de escritura, `toggleShowmanOnSale`, está protegido por
  `productions_admin_write`, admin-only). `renderShowmanBanner` solo crea el
  botón "Comprar Boletos" cuando hay producción en venta; `renderCheckout`
  oculta el mapa de asientos y muestra el aviso "aún no están a la venta"
  cuando no la hay; `proceedToPayment` retorna de inmediato si no hay
  producción en venta. Ninguna ruta de UI llega al mapa de asientos ni al
  pago mientras `on_sale=false`. `seats`/`price_categories`/
  `performance_price_categories` confirmadas en 0 filas. **Fase 1 completa.**

## 2026-10-05 — Mapa interactivo de staff (0021)

**Qué:** el Boletaje del panel de staff muestra el mapa real de 725 asientos de
Showman por función. Admin: bloquear, liberar (también asientos vendidos, con
confirmación), generar boleto y cancelar. Staff: ver el mapa y validar QR.

**Base de datos (migración 0021, aplicada como `seat_map_rpcs`):** `seats.lado`
(poblado desde los cortes por fila) y tres RPCs `security definer` con el rol
validado dentro: `admin_create_seated_order` (no depende de `on_sale`),
`admin_cancel_ticket` y `check_in_ticket(text)`. Validada antes de aplicar con una
transacción que simula anon/fan/staff/admin y termina en rollback
(`supabase/tests/0021_seat_map_rpcs_test.sql`).

**Frontend:** el check-in pasa de `localStorage` a la RPC. Se retiró el mapa
prototipo 6×8 y su código (`localStorage`), incluido el botón "Simular Escaneo".
La gestión de Vendedores (que quedó inalcanzable al deshabilitar el Boletaje
prototipo) se restauró en un bloque bajo el mapa. `DB.createPerformance` ya no exige
fecha (coherente con 0019).

**Fuera de alcance / pendiente:** checkout público, tiempo real, boleto visual
(QR dibujado/PDF/Wallet), códigos de descuento.

## 2026-10-05 — Mapa de Showman y pendientes futuros

**Decisiones de Johann (Teatro de la Ciudad):** zonas Roja/Exclusivo (50, $400), Azul/VIP (200, $350), Rosa/Preferente (469,
$300) y Marrón/Discapacitados ($300, solo 6 espacios habilitados de los 10 de
la fila J). No existen la zona Naranja/Especial (filas Y–DD) ni General.
Migraciones `0018` (categorías + 725 asientos), `0019` (funciones con fecha por
definir) y `0020` (venue, 2 funciones y precios) preparadas, **no ejecutadas**.

**Pendiente futuro (sin número asignado):** capacidad por categoría para
boletos sin asiento (admisión general). Hoy no hace falta: Showman no vende
General. Se retoma cuando una producción lo necesite.

## 2026-10-05 — Auth en producción + responsive

**Contexto:** Johann probó el sitio publicado: la cuenta nueva no aparecía en
Supabase y una contraseña incorrecta daba acceso. Causa verificada: Vercel
seguía sirviendo el prototipo `localStorage` (los commits de Fase 1 y 2 no
estaban en `origin/main`). Tras el push (`f50409f..12d61b2`), el registro real
quedó verificado por Johann: usuario en `auth.users`, fila en `profiles` por el
trigger `handle_new_user`, confirmación por enlace y sesión iniciada. El primer
admin se promovió con un `UPDATE profiles` aprobado explícitamente, y la
sección "Gestión de Producciones" (Fase 2) funcionó con esa cuenta.

**Hecho:**
- **Auth:** `signUp`/`resend` pasan `emailRedirectTo` (el enlace vuelve al
  sitio); se detecta correo ya registrado (`identities` vacío) y el caso de
  sesión directa si "Confirm email" estuviera desactivado.
- **Responsive (sin verificar en navegador real):** navbar pasa a hamburguesa
  bajo 1180px (antes 680px: con 4 enlaces + 4 botones de staff los botones se
  cortaban); `#navAuth` con `flex-wrap`/`gap`; el toggle del submenú en JS usa
  la misma media query; `calc()` inválido del aviso flotante corregido;
  `100svh` para hero y login; chat y tarjeta de login fluidos; breakpoint de
  480px; inputs a 16px bajo 768px (evita zoom de iOS).

**Pendiente de Johann:** Google OAuth (lo está arreglando), y revisar el
responsive en dispositivos reales a 320/375/768/1024/1280px.

**Decisiones de Johann que enmarcan Fase 1:**
- Compra invitado-primero, cuentas demo eliminadas por completo, 3 roles
  con panel diferenciado, config vía `js/config.js` commiteado, verificación
  de correo por enlace (no código), primer admin por promoción manual
  aprobada explícitamente.

## 2026-09-13 — Fase 2: gestión admin de producciones y funciones

**Contexto:** con Fase 1 cerrada, Fase 2 conecta el resto del catálogo al
panel administrativo — crear/editar producciones y sus funciones
(`performances`), sin depender todavía del venue real de Showman (crear una
función no requiere numeración de asientos).

**Hecho en esta fase (hasta ahora):**
- **`DB` (js/app.js):** `createProduction`/`updateProduction` (INSERT/UPDATE
  contra `productions`, protegidos por `productions_admin_write`); cache +
  `loadPerformances`/`getPerformances`/`getPerformancesForProduction` +
  `createPerformance`/`updatePerformance` (contra `performances`, protegidos
  por `performances_admin_write`) — ambas policies ya existían desde `0010`,
  sin migración nueva.
- **UI:** nueva sección "Gestión de Producciones" en el panel staff
  (`index.html` `#admProdSec`), oculta client-side salvo `rol==='admin'` (RLS
  es la autoridad real). Edición inline de producciones existentes y de sus
  funciones; formularios para crear una producción nueva y agregar funciones
  a una producción existente.
- **Fuera de alcance de esta ronda, por decisión de Johann:** sin borrado (de
  producciones ni de funciones) — cualquier corrección se hace vía SQL
  aprobado, como en fases anteriores; sin página pública de marketing para
  producciones creadas desde el panel — el diseño de esa plantilla se hace
  cuando exista una producción real que la necesite.

## 2026-09-13 — Fase 0: coherencia repo↔DB + documentación

**Contexto:** el esquema Supabase (`0001`–`0015`) ya había sido diseñado,
ejecutado y verificado contra el proyecto real en sesiones anteriores, pero
GitHub no lo reflejaba completo: `0009`/`0010` tenían cambios sin commitear y
`0011`–`0015` nunca se habían commiteado (existían solo en disco). Esto
rompía la regla de que la base de datos debe ser reconstruible únicamente
desde el historial del repositorio.

**Hecho en esta fase:**
- Commiteado el esquema ejecutado a GitHub, en 5 commits separados por tema
  (grants/revokes 0009-0010; RPCs de ticketing + `unit_price` 0011; gestión
  manual de órdenes 0012-0013; categorías de precio 0014; reserva de
  asientos concurrency-safe 0015). Barrido de secretos antes de cada commit
  — cero hallazgos.
- Descubierto y decidido el **Hallazgo #6**: `approve_order()`/
  `reject_order()` (0013) autorizan con `is_staff()`, contradiciendo la
  política `orders_admin_write` (admin-only) y la matriz de permisos
  documentada. Decisión: admin-only es la regla correcta; corregir en una
  futura `0016` (no se edita `0013` retroactivamente). Hasta entonces, staff
  conserva esta capacidad en la práctica — riesgo conocido y documentado.
- Actualizado `supabase/docs/DESIGN.md` a v5: modelo de precios
  (`price_categories`/`performance_price_categories`), `tickets.unit_price`
  como snapshot histórico, las RPCs de venta/gestión ya implementadas, y los
  Hallazgos #3/#4/#6 como deuda técnica documentada (no corregida
  retroactivamente).
- Creados `docs/ARCHITECTURE.md` y `docs/DATABASE.md` (este documento y sus
  hermanos) como documentación viva del sistema completo.

**Decisiones de producto confirmadas en esta fase:**
- **Venta de boletos EN PAUSA.** Showman venderá boletos numerados pero
  queda como esqueleto hasta tener el venue real y su mapa de asientos. No
  se inventan asientos ni precios de relleno. Producciones futuras elegirán,
  cada una, admisión general o asiento numerado — ese flag por producción
  no existe todavía como columna.
- **Invitado primero.** Cuando se reactive la venta, la primera integración
  de compra será invitado (nombre + teléfono → WhatsApp), no login. Supabase
  Auth (email + Google) es una fase posterior.
- **Fase 0 antes que frontend.** Coherencia repo↔DB y documentación se
  resuelven antes de tocar `index.html`/`js/app.js`/`css/styles.css` o
  cablear cualquier cliente Supabase.

**No se tocó en esta fase:** ningún archivo de frontend, ninguna
migración histórica (`0001`–`0015` permanecen exactamente como fueron
ejecutadas contra Supabase), ningún dato en Supabase (no se ejecutó SQL
alguno contra la instancia real durante esta fase — todo el trabajo fue
`git`/documentación local).

## Antes de esta fase (resumen retroactivo, sin fecha exacta registrada)

- Diseño y ejecución del esquema base: enums de 3 roles, `productions`,
  capa `performances` (una producción puede tener varias funciones),
  `seats`, `profiles` con alta automática, `sellers`/`contact_messages`,
  `orders`/`tickets` con índice anti-doble-reserva compuesto
  `(performance_id, seat_id)`, `blocked_seats` con llave compuesta.
- Endurecimiento de la matriz de permisos: `staff` pasó de "operar" a
  "solo lectura interna + excepciones puntuales vía RPC angosta"; `admin`
  quedó como único rol con escritura real sobre catálogo/boletería/roles.
- Hallazgo de seguridad real y corregido: la policy original de
  `contact_messages` permitía a staff reescribir cualquier columna al
  "marcar como leído" — reemplazada por `mark_contact_message_read()`, una
  RPC `SECURITY DEFINER` que solo toca `leido`. Este patrón (RPC angosta en
  vez de `UPDATE` en bloque) quedó documentado como el estándar a seguir
  para cualquier escritura futura de staff (p. ej. check-in por QR).
