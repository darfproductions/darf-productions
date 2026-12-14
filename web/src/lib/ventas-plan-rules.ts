// Plan de ventas por obra (0173): reglas puras para el Resumen, la Cobranza, los mensajes de WhatsApp y las metas.
// Pruebas: ventas-plan-rules.test.ts. Los números reales los calcula la base (ventas_tablero, ventas_ordenes).

export type EstadoVenta = "apartado" | "pagado" | "cortesia" | "cancelado" | "liberado";
export const ESTADO_VENTA: Record<EstadoVenta, string> = {
  apartado: "Apartado", pagado: "Pagado", cortesia: "Cortesía", cancelado: "Cancelado", liberado: "Liberado",
};

export type VentaConfig = {
  production_id: string;
  whatsapp: string | null;
  fecha_limite_pago: string | null;
  meta_lugares: number | null;
  meta_dinero: number | null;
  meta_dinero_desde: string | null;
  cortesias_tope: number | null;
  comision_escuela: number;
  meta_elenco: number;
  meta_equipo: number;
  cuentas: string[];
  zonas_vip: string[];
};
export type Canal = { id: string; nombre: string; meta: number | null; orden: number; activo: boolean };
export type MetaSemana = { fecha: string; meta: number; alerta: number | null };
export type Paquete = {
  id: string; nombre: string; descripcion: string | null; activo: boolean; min_lugares: number; precio_fijo: number | null;
  pct_descuento: number | null; cada_n: number | null; ultimo_pct: number | null; cortesias_cada: number | null; zonas: string[];
  comision: number | null; regalo: boolean; orden: number;
};
export type Incentivo = { id: string; pagados: number; premio: string; para: "todos" | "elenco" | "equipo" | "externo"; orden: number };

export type OrdenVenta = {
  id: string; codigo: string; funcion: string; status: "pendiente" | "aprobado" | "rechazado"; estado: EstadoVenta;
  comprador: string; telefono: string; lugares: number; detalle: string | null; zonas: string[]; lista: number; total: number;
  metodo: string | null; referencia: string | null; canal_id: string | null; canal_registrado: boolean; seller_id: string | null;
  vendedor: string | null; institucion_id: string | null; paquete_id: string | null; nota: string | null; limite: string | null;
  comprobante: boolean; cuenta: string | null; verificado: string | null; descuento_especial: boolean; created_at: string;
  approved_at: string | null; rejected_at: string | null; registro: "pagina" | "panel"; contactos: number; ultimo_contacto: string | null;
};

// ──────── Fechas (día en Ciudad de México, como texto AAAA-MM-DD) ────────

/** Hoy en Ciudad de México como AAAA-MM-DD. */
export function hoyMx(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

/** Días de a a b (fechas AAAA-MM-DD); negativo si b ya pasó. */
export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** "viernes 18 de diciembre" */
export function fechaLarga(d: string | null | undefined): string {
  if (!d) return "";
  return new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
}

/** "18 dic" */
export function fechaCorta(d: string | null | undefined): string {
  if (!d) return "";
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`)).replace(".", "");
}

/** "4:00 pm" de una función (hora de Ciudad de México). */
export function horaFuncion(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: "America/Mexico_City" })
    .format(new Date(iso)).replace(/\s?AM/, " am").replace(/\s?PM/, " pm");
}

/** Nombre corto de cada función para el selector: solo la hora si todas caen el mismo día; si no, día y hora. */
export function nombresCortos(fs: { id: string; starts_at: string | null }[]): Map<string, string> {
  const dia = (iso: string | null) => (iso ? hoyMx(new Date(iso)) : "");
  const mismoDia = new Set(fs.map((f) => dia(f.starts_at))).size <= 1;
  return new Map(fs.map((f) => [f.id, f.starts_at ? (mismoDia ? horaFuncion(f.starts_at) : `${fechaCorta(dia(f.starts_at))} ${horaFuncion(f.starts_at)}`) : "Por anunciar"]));
}

// ──────── Metas y ritmo ────────

export type Ritmo = {
  /** Próximo corte (o el último si ya pasaron todos). */
  corte: MetaSemana | null;
  /** Lugares que faltan para ese corte. */
  faltan: number;
  dias: number;
  /** Lugares por día para llegar. */
  porDia: number;
  estado: "sin_meta" | "en_meta" | "atras" | "alerta";
  /** El corte anterior que ya pasó y si se llegó. */
  anterior: (MetaSemana & { llego: boolean }) | null;
};

/** Cómo vamos contra las metas semanales: el próximo corte, lo que falta y si vamos atrasados o en alerta. */
export function ritmo(metas: MetaSemana[], ocupados: number, hoy: string): Ritmo {
  const orden = [...metas].sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!orden.length) return { corte: null, faltan: 0, dias: 0, porDia: 0, estado: "sin_meta", anterior: null };
  const corte = orden.find((m) => m.fecha >= hoy) ?? orden[orden.length - 1];
  const previos = orden.filter((m) => m.fecha < hoy);
  const ant = previos[previos.length - 1] ?? null;
  const faltan = Math.max(0, corte.meta - ocupados);
  const dias = Math.max(0, diasEntre(hoy, corte.fecha));
  const porDia = faltan === 0 ? 0 : Math.ceil(faltan / Math.max(1, dias));
  // Atrás: no llegamos al corte anterior. Alerta: abajo del número de alerta del corte (o del anterior que la tenía).
  const alerta = (corte.alerta != null && corte.fecha <= hoy && ocupados < corte.alerta) || (ant?.alerta != null && ocupados < ant.alerta);
  const atras = ant != null && ocupados < ant.meta;
  return {
    corte, faltan, dias, porDia,
    estado: faltan === 0 ? "en_meta" : alerta ? "alerta" : atras ? "atras" : "en_meta",
    anterior: ant ? { ...ant, llego: ocupados >= ant.meta } : null,
  };
}

/** Porcentaje entero (0 a 100) de un avance; 0 si no hay meta. */
export function pct(n: number, meta: number | null | undefined): number {
  if (!meta || meta <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((n / meta) * 100)));
}

// ──────── Cobranza ────────

export type GrupoCobranza = "vencido" | "hoy" | "pronto" | "despues" | "sin_fecha";
export const GRUPO_COBRANZA: Record<GrupoCobranza, string> = {
  vencido: "Ya pasó su fecha límite", hoy: "Vence hoy", pronto: "Vence en los próximos 3 días", despues: "Con tiempo", sin_fecha: "Sin fecha límite",
};

/** En qué grupo de cobranza va un apartado según su fecha límite. */
export function grupoCobranza(limite: string | null | undefined, hoy: string): GrupoCobranza {
  if (!limite) return "sin_fecha";
  const d = diasEntre(hoy, limite);
  return d < 0 ? "vencido" : d === 0 ? "hoy" : d <= 3 ? "pronto" : "despues";
}

/** Los apartados agrupados para cobrar, cada grupo del que vence antes al que vence después. */
export function cobranza<T extends Pick<OrdenVenta, "estado" | "limite" | "created_at">>(ordenes: T[], hoy: string): { grupo: GrupoCobranza; ordenes: T[] }[] {
  const grupos: GrupoCobranza[] = ["vencido", "hoy", "pronto", "despues", "sin_fecha"];
  const apartados = ordenes.filter((o) => o.estado === "apartado")
    .sort((a, b) => (a.limite ?? "9999").localeCompare(b.limite ?? "9999") || a.created_at.localeCompare(b.created_at));
  return grupos.map((g) => ({ grupo: g, ordenes: apartados.filter((o) => grupoCobranza(o.limite, hoy) === g) })).filter((g) => g.ordenes.length > 0);
}

export const RESULTADOS_CONTACTO: [string, string][] = [
  ["recordatorio", "Le mandé recordatorio"], ["va_a_pagar", "Dice que va a pagar"], ["pago", "Dice que ya pagó"],
  ["no_contesta", "No contesta"], ["ya_no_quiere", "Ya no quiere sus lugares"], ["otro", "Otro"],
];
export const MEDIOS_CONTACTO: [string, string][] = [["whatsapp", "WhatsApp"], ["llamada", "Llamada"], ["en_persona", "En persona"], ["otro", "Otro"]];

// ──────── Mensajes de WhatsApp ────────
// Siempre "aparta tu lugar" y "lugares"; nunca "boletos" ni "precios" (regla de comunicación de la producción).

export type ClavePlantilla = "apartado" | "recordatorio" | "ultimo_aviso" | "pagado" | "liberado" | "disponibilidad" | "vendedor" | "escuela" | "regalo";
export const PLANTILLAS: { clave: ClavePlantilla; titulo: string; para: string; texto: string }[] = [
  { clave: "apartado", titulo: "Apartado recibido", para: "Al comprador, cuando aparta",
    texto: "Hola {nombre}, ya quedaron apartados tus {lugares} lugares para {obra} ({funcion}). Tu código es {codigo}. Para confirmarlos, deposita {monto} antes del {fecha_limite} y mándanos tu comprobante por aquí. ¡Gracias!" },
  { clave: "recordatorio", titulo: "Recordatorio de pago", para: "Al comprador, en cobranza",
    texto: "Hola {nombre}, te recordamos que tus {lugares} lugares para {obra} ({funcion}) siguen apartados. Para no perderlos, deposita {monto} antes del {fecha_limite}. Tu código es {codigo}." },
  { clave: "ultimo_aviso", titulo: "Último aviso", para: "Al comprador, el día límite",
    texto: "Hola {nombre}, hoy es el último día para confirmar tus {lugares} lugares para {obra} ({funcion}). Si no recibimos tu pago, los lugares se liberan para alguien más. Código {codigo}, total {monto}." },
  { clave: "pagado", titulo: "Pago confirmado", para: "Al comprador, al aprobar",
    texto: "¡Listo, {nombre}! Tu pago quedó confirmado: {lugares} lugares para {obra} ({funcion}). Tus pases con QR están en {link}. ¡Nos vemos en el teatro!" },
  { clave: "liberado", titulo: "Lugares liberados", para: "Al comprador, si no pagó",
    texto: "Hola {nombre}, como no recibimos tu pago, tus lugares de {obra} (código {codigo}) se liberaron. Si todavía quieres ir, aparta de nuevo aquí: {link}" },
  { clave: "disponibilidad", titulo: "Lugares disponibles", para: "Para estados y grupos",
    texto: "¡Aparta tu lugar para {obra}! {quedan} Aparta aquí: {link} o por WhatsApp al {whatsapp}." },
  { clave: "vendedor", titulo: "Liga de vendedor", para: "A cada vendedor",
    texto: "Hola {nombre}, esta es tu liga personal para {obra}: {link} Todo lo que aparten con ella cuenta para ti. Tu código es {codigo}. ¡Vamos por esos lugares!" },
  { clave: "escuela", titulo: "Propuesta a escuelas", para: "A directores y maestros",
    texto: "Hola {nombre}, le comparto la invitación de {obra} ({funcion}). Para grupos escolares cada lugar es de {monto} y la escuela recibe una aportación por cada lugar confirmado, además de cortesías para maestros. ¿Le parece si apartamos lugares para su grupo?" },
  { clave: "regalo", titulo: "Regala la obra", para: "Para quien regala",
    texto: "¡Regala una experiencia! Aparta lugares para {obra} y te mandamos una tarjeta de regalo lista para entregar. Escríbenos al {whatsapp}." },
];

/** Cambia {nombre}, {lugares}… por sus datos; lo que no se sepa se quita sin dejar llaves. */
export function llenarPlantilla(texto: string, datos: Record<string, string | number | null | undefined>): string {
  return texto.replace(/\{([a-z_]+)\}/g, (_, k: string) => {
    const v = datos[k];
    return v == null ? "" : String(v);
  }).replace(/[ \t]{2,}/g, " ").replace(/\(\s*\)/g, "").trim();
}

/** El texto de una plantilla: el de la obra si lo cambiaron; si no, el de siempre. */
export function textoPlantilla(clave: ClavePlantilla, propias: Record<string, string>): string {
  return propias[clave] ?? PLANTILLAS.find((p) => p.clave === clave)!.texto;
}

/** ¿El texto usa palabras que la producción no quiere (boletos, precios)? Para avisar al editar. */
export function palabrasEvitadas(texto: string): string[] {
  const t = texto.toLowerCase();
  return ["boleto", "precio"].filter((w) => t.includes(w));
}

/** "4:00 pm: quedan 440 lugares. 7:00 pm: quedan 367 lugares." */
export function textoQuedan(fs: { nombre: string; quedan: number }[]): string {
  return fs.map((f) => (f.quedan > 0 ? `${f.nombre}: quedan ${f.quedan} lugares.` : `${f.nombre}: lugares agotados.`)).join(" ");
}

// ──────── Paquetes ────────

/** Lo que dice un paquete en una línea ("Desde 4 lugares · el 4o a 50% menos · solo General"). */
export function resumenPaquete(p: Paquete, zonas: Map<string, string>): string {
  const partes: string[] = [];
  if (p.min_lugares > 1) partes.push(`desde ${p.min_lugares} lugares`);
  if (p.precio_fijo != null) partes.push(`cada lugar a $${p.precio_fijo}`);
  if (p.pct_descuento) partes.push(`${p.pct_descuento}% menos`);
  if (p.cada_n && p.ultimo_pct) partes.push(`cada ${p.cada_n}o lugar con ${p.ultimo_pct}% menos`);
  if (p.cortesias_cada) partes.push(`1 cortesía por cada ${p.cortesias_cada}`);
  if (p.comision) partes.push(`$${p.comision} por lugar para la institución`);
  if (p.regalo) partes.push("con tarjeta de regalo");
  partes.push(p.zonas.length ? `solo ${p.zonas.map((z) => zonas.get(z) ?? "zona").join(", ")}` : "todas las zonas");
  const s = partes.join(" · ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Cortesías que le tocan a una orden con paquete (Grupo 10+: 1 por cada 10). */
export function cortesiasDePaquete(p: Pick<Paquete, "cortesias_cada"> | null | undefined, lugares: number): number {
  return p?.cortesias_cada ? Math.floor(lugares / p.cortesias_cada) : 0;
}

// ──────── Instituciones ────────

export const TIPOS_INSTITUCION: [string, string][] = [
  ["escuela", "Escuela"], ["empresa", "Empresa"], ["alianza", "Alianza"], ["academia", "Academia"], ["parroquia", "Parroquia"], ["grupo", "Grupo"], ["otro", "Otro"],
];
export const ESTADOS_INSTITUCION: [string, string][] = [
  ["por_contactar", "Por contactar"], ["contactado", "Contactado"], ["propuesta", "Propuesta enviada"], ["visita", "Visita agendada"],
  ["cerrado", "Cerrado"], ["perdido", "No se dio"],
];

/** Comisión que se le debe a una institución por sus lugares pagados (la suya, la de su paquete o la de escuelas). */
export function comisionInstitucion(
  i: { tipo: string; comision_por_lugar: number | null },
  paquete: { comision: number | null } | null | undefined,
  comisionEscuela: number,
  pagados: number,
): number {
  const porLugar = i.comision_por_lugar ?? paquete?.comision ?? (i.tipo === "escuela" ? comisionEscuela : 0);
  return porLugar * pagados;
}

// ──────── Cortesías ────────

export const MOTIVOS_CORTESIA: [string, string][] = [
  ["premio_vendedor", "Premio de vendedor"], ["organizador", "Organizador de grupo"], ["influencer", "Influencer"], ["prensa", "Prensa"],
  ["invitado", "Invitado especial"], ["maestro", "Maestro de grupo escolar"], ["produccion", "Producción"], ["otro", "Otro"],
];

/** Lo que queda del tope de cortesías (null si no hay tope). */
export function cortesiasLibres(tope: number | null | undefined, usadas: number): number | null {
  return tope == null ? null : Math.max(0, tope - usadas);
}

// ──────── Vendedores ────────

/** El siguiente premio de un vendedor: cuántos pagados le faltan y qué gana. */
export function siguientePremio(pagados: number, incentivos: Pick<Incentivo, "pagados" | "premio">[]): { faltan: number; premio: string } | null {
  const sig = [...incentivos].sort((a, b) => a.pagados - b.pagados).find((i) => i.pagados > pagados);
  return sig ? { faltan: sig.pagados - pagados, premio: sig.premio } : null;
}

/** Funciones que aún no pasan (hasta 6 horas después de empezar) o sin fecha. */
export function funcionesProximas<T extends { starts_at: string | null }>(fs: T[], ahora: number = Date.now()): T[] {
  return fs.filter((f) => !f.starts_at || Date.parse(f.starts_at) > ahora - 6 * 3600_000);
}
