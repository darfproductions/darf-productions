import { can, myProductionIds, type PanelAccessData } from "@/lib/panel-nav";
import { urgenciaPendiente, type Pendiente, type PendienteTipo } from "@/lib/panel-home-rules";
import { hoyMx, type OrdenVenta } from "@/lib/ventas-plan-rules";
import { diaMx, leerCalendario, rutaApp, type EventoCal, type TipoCal } from "~/lib/calendario";
import { leerHoy } from "~/lib/equipo";
import { supabase } from "~/lib/supabase";
import type { Tablero } from "~/lib/ventas";

// Widgets fase 1 (spec "Widgets de la app DARF"): cada widget recibe su "vista" ya armada (etiqueta, cifra, renglones,
// color y liga), así iOS y Android solo la dibujan con un mismo diseño. Todo sale de lo que la persona ya puede ver en
// la app, con las mismas funciones de la base; si algo falla o no tiene permiso, la vista va vacía (null).

/** Un renglón: texto, detalle a la derecha, color del punto, si es dinero (privado) y a dónde lleva. */
export type Fila = { t: string; d?: string | null; c?: string | null; p?: boolean; l?: string | null; a?: number | null; b?: number | null };
// a y b: barrita del renglón en verde (pagados) y amarillo (reservados), de 0 a 1.
export type Vista = {
  etiqueta: string;
  /** La cifra grande ("12", "Hoy", "18:00") y su unidad ("días", "pendientes"). */
  numero?: string | null;
  unidad?: string | null;
  titulo?: string | null;
  filas: Fila[];
  /** Barra o anillo de 0 a 1 (ocupación, asistencia). */
  avance?: number | null;
  /** Segundo tramo de la barra, en amarillo (reservados), y su cifra más chica junto a la grande. */
  avance2?: number | null;
  numero2?: string | null;
  /** Mostrar todos los renglones (pendientes): la cifra sube y los renglones se compactan. */
  todas?: boolean;
  /** La cifra grande es dinero o ventas: se tapa con el teléfono bloqueado. */
  privado?: boolean;
  /** El día de la función: cuenta regresiva en horas y minutos hasta esta hora (ISO). */
  cuenta?: string | null;
  /** Color del semáforo o del acento. */
  color?: string | null;
  /** Texto corto para la pantalla de bloqueo en línea (iOS). */
  corto?: string | null;
  liga: string;
};
export type Vistas = Partial<Record<"agenda" | "show" | "llamado" | "hoy" | "pendientes" | "semaforo" | "ocupacion" | "apartados" | "honorarios" | "clase" | "asistencia", Vista | null>>
  & { [obra: `ocupacion:${string}`]: Vista };
/** Las obras que se pueden elegir en el widget de ocupación (iOS 17+). */
export type ObraWidget = { id: string; nombre: string };

const ROJO = "#e5445a", AMBAR = "#f2b544", VERDE = "#22c55e";
const COLOR_TIPO: Record<TipoCal, string> = {
  ensayo: "#7b2fbe", funcion: "#e5445a", boleto: "#d7a312", junta: "#2f7be5", montaje: "#f08a24", evento: "#14b8a6", audicion: "#db2777", otro: "#8a8a8a",
};

const MX = "America/Mexico_City";
const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { timeZone: MX, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
const diaCorto = (iso: string) => new Intl.DateTimeFormat("es-MX", { timeZone: MX, weekday: "short", day: "numeric", month: "short" }).format(new Date(iso)).replace(/\./g, "");
const pesos = (n: number) => `$${Math.round(n).toLocaleString("es-MX")}`;
const diasA = (iso: string) => Math.round((Date.parse(`${diaMx(iso)}T12:00:00Z`) - Date.parse(`${hoyMx()}T12:00:00Z`)) / 86400e3);
/** "Hoy 18:00", "Mañana 18:00" o "sáb 23 dic 18:00". */
const cuando = (iso: string) => {
  const d = diasA(iso);
  return `${d === 0 ? "Hoy" : d === 1 ? "Mañana" : diaCorto(iso)} ${hora(iso)}`;
};
const faltan = (iso: string): [string, string] => {
  const d = diasA(iso);
  return d <= 0 ? ["Hoy", hora(iso)] : d === 1 ? ["Mañana", hora(iso)] : [String(d), "días"];
};
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

// ──────── Desde mi calendario: lo que sigue, mi siguiente show y mi próximo llamado ────────

export function vistasCalendario(eventos: EventoCal[], confirmado: boolean | null): Pick<Vistas, "agenda" | "show" | "llamado"> {
  const ahora = Date.now();
  // Lo que sigue: lo que no ha terminado (o empezó hace menos de 2 horas si no tiene fin).
  // "futuros" no tiene tope (para mi siguiente show y mi próximo llamado, aunque falten más de 30 días); la agenda, 30 días.
  const futuros = eventos.filter((e) => Date.parse(e.termina ?? e.inicia) + (e.termina ? 0 : 2 * 3600e3) > ahora);
  const vivos = futuros.filter((e) => Date.parse(e.inicia) < ahora + 30 * 86400e3);
  const agenda: Vista | null = vivos.length ? {
    etiqueta: "LO QUE SIGUE",
    filas: vivos.slice(0, 6).map((e) => ({ t: e.titulo, d: [cuando(e.inicia), e.lugar].filter(Boolean).join(" · "), c: COLOR_TIPO[e.tipo], l: rutaApp(e.ruta) })),
    corto: `${cuando(vivos[0].inicia)} · ${vivos[0].titulo}`,
    liga: "/equipo/calendario",
  } : null;

  // Mi siguiente show: la siguiente función de mis obras (elenco o equipo), no la de mis boletos.
  const show = futuros.find((e) => e.tipo === "funcion" && Date.parse(e.inicia) > ahora - 3 * 3600e3);
  let vistaShow: Vista | null = null;
  if (show) {
    const [numero, unidad] = faltan(show.inicia);
    const hoy = diasA(show.inicia) === 0;
    // El día de la función: mi llamado (el ensayo de hoy antes de la función).
    const llamadoHoy = hoy ? vivos.find((e) => e.tipo === "ensayo" && diaMx(e.inicia) === diaMx(show.inicia) && e.inicia < show.inicia) : undefined;
    vistaShow = {
      etiqueta: "MI SIGUIENTE SHOW", numero, unidad, titulo: show.titulo,
      filas: [
        { t: `${diaCorto(show.inicia)} · ${hora(show.inicia)}`, d: show.lugar },
        ...(llamadoHoy ? [{ t: `Tu llamado: ${hora(llamadoHoy.inicia)}`, d: llamadoHoy.lugar }] : []),
      ],
      cuenta: hoy ? (llamadoHoy?.inicia ?? show.inicia) : null,
      corto: hoy ? `${show.titulo} hoy ${hora(show.inicia)}` : `${numero} ${unidad} · ${show.titulo}`,
      liga: rutaApp(show.ruta),
    };
  }

  // Próximo llamado: el siguiente ensayo o llamado al que estoy citado. "Qué traer": la primera línea de las notas.
  const ens = futuros.find((e) => e.tipo === "ensayo" && Date.parse(e.inicia) > ahora - 30 * 60e3);
  let llamado: Vista | null = null;
  if (ens) {
    const traer = (ens.detalle ?? "").split("\n").map((x) => x.trim()).find(Boolean) ?? null;
    llamado = {
      etiqueta: "PRÓXIMO LLAMADO", numero: hora(ens.inicia), unidad: diasA(ens.inicia) === 0 ? "hoy" : diasA(ens.inicia) === 1 ? "mañana" : diaCorto(ens.inicia),
      titulo: ens.titulo,
      filas: [
        ...(ens.lugar ? [{ t: ens.lugar }] : []),
        ...(traer ? [{ t: `Qué traer: ${traer}` }] : []),
        ...(confirmado === null ? [] : [{ t: confirmado ? "Ya confirmaste: Voy" : "Falta que confirmes", c: confirmado ? VERDE : AMBAR }]),
      ],
      corto: `${hora(ens.inicia)} · ${ens.titulo}`,
      liga: rutaApp(ens.ruta),
    };
  }
  return { agenda, show: vistaShow, llamado };
}

async function deCalendario(uid: string): Promise<Pick<Vistas, "agenda" | "show" | "llamado">> {
  const { eventos } = await leerCalendario();
  const sig = eventos.find((e) => e.tipo === "ensayo" && Date.parse(e.inicia) > Date.now() - 30 * 60e3);
  const rid = sig?.uid.replace(/^ensayo-/, "") ?? null;
  let confirmado: boolean | null = null;
  if (rid && /^[0-9a-f-]{36}$/.test(rid)) {
    const { data, error } = await supabase.from("rehearsal_confirmations").select("rehearsal_id").eq("rehearsal_id", rid).eq("user_id", uid).limit(1);
    confirmado = error ? null : (data ?? []).length > 0;
  }
  return vistasCalendario(eventos, confirmado);
}

// ──────── Equipo: hoy, pendientes por sección y semáforo ────────

/** Sección del panel donde se resuelve cada pendiente. */
const SECCION: Record<PendienteTipo, string> = {
  ordenes: "Boletos", beneficios_vencidos: "Entregas", beneficios_hoy: "Entregas", pagos_evento: "Fan Zone", solicitudes: "Audiciones",
  solicitudes_elenco: "Solicitudes", ofertas: "Elenco", elenco_sin_publicar: "Elenco", documentos: "Expedientes", adeudos: "Expedientes",
  decision: "Expedientes", advertencias: "Expedientes", evaluaciones: "Evaluaciones", propuestas: "Evaluaciones", entregas: "Evaluaciones",
  notas_equipo: "Notas del equipo", avisos_equipo: "Notas del equipo",
};
const colorUrgencia = (u: "alta" | "media" | "normal") => (u === "alta" ? ROJO : u === "media" ? AMBAR : "#8a8a8a");

type Tarea = { id: string; production_id: string; obra: string; titulo: string; vence: string | null; estado: string };

async function deEquipo(a: PanelAccessData): Promise<Pick<Vistas, "hoy" | "pendientes" | "semaforo">> {
  const [h, t] = await Promise.all([leerHoy(a), supabase.rpc("mis_tareas")]);
  const total = h.pendientes.reduce((s, p) => s + p.n, 0);
  const tareas = ((t.data ?? []) as Tarea[]).filter((x) => x.estado !== "hecha").sort((x, y) => (x.vence ?? "9999").localeCompare(y.vence ?? "9999"));

  // Hoy en DARF: funciones y ensayos de hoy, los pendientes y (solo si tengo) mi siguiente tarea.
  const deHoy = [
    ...h.funciones.filter((f) => diaMx(f.starts_at) === hoyMx()).map((f) => ({ cuando: f.starts_at, t: `Función · ${f.obra}`, d: [hora(f.starts_at), f.venue].filter(Boolean).join(" · "), c: COLOR_TIPO.funcion, l: `/equipo/funcion/${f.production_id}` })),
    ...h.ensayos.filter((e) => diaMx(e.inicia) === hoyMx()).map((e) => ({ cuando: e.inicia, t: `${e.titulo} · ${e.obra}`, d: [hora(e.inicia), e.lugar].filter(Boolean).join(" · "), c: COLOR_TIPO.ensayo, l: `/equipo/ensayo/${e.id}` })),
  ].sort((x, y) => x.cuando.localeCompare(y.cuando)).map(({ cuando: _c, ...f }) => f);
  const tarea = tareas[0];
  const hoy: Vista = {
    etiqueta: "HOY EN DARF", numero: String(total), unidad: total === 1 ? "pendiente" : "pendientes",
    filas: [
      ...(deHoy.length ? deHoy : [{ t: "Hoy no hay funciones ni ensayos" }]),
      ...(tarea ? [{ t: `Tu tarea: ${tarea.titulo}`, d: tarea.vence ? `vence ${diaCorto(`${tarea.vence}T12:00:00-06:00`)}` : tarea.obra, c: "#2f7be5" }] : []),
    ],
    corto: `${plural(total, "pendiente", "pendientes")}${deHoy.length ? ` · ${deHoy.length} hoy` : ""}`,
    liga: "/equipo",
  };

  // Pendientes por sección del panel.
  const porSeccion = new Map<string, { n: number; u: "alta" | "media" | "normal" }>();
  for (const p of h.pendientes) {
    const s = SECCION[p.tipo] ?? "Otros";
    const u = urgenciaPendiente(p.tipo);
    const prev = porSeccion.get(s);
    const peor = !prev ? u : prev.u === "alta" || u === "alta" ? "alta" : prev.u === "media" || u === "media" ? "media" : "normal";
    porSeccion.set(s, { n: (prev?.n ?? 0) + p.n, u: peor });
  }
  const pendientes: Vista = {
    etiqueta: "PENDIENTES", numero: String(total), unidad: total === 1 ? "pendiente" : "pendientes", todas: true,
    filas: total ? [...porSeccion.entries()].sort((x, y) => y[1].n - x[1].n).map(([s, v]) => ({ t: s, d: String(v.n), c: colorUrgencia(v.u) })) : [{ t: "Todo al día", c: VERDE }],
    corto: plural(total, "pendiente", "pendientes"),
    liga: "/equipo",
  };

  // Semáforo: por obra, con la urgencia de sus pendientes y, si veo ventas, la venta contra la meta.
  const semaforo = await armarSemaforo(a, h.obras, h.pendientes);
  return { hoy, pendientes, semaforo };
}

/** Qué tan atrás va la venta: se espera llegar a la meta el día de la última función, subiendo en las últimas 6 semanas. */
function ritmoVenta(t: Tablero | null): { color: string; razon: string } | null {
  if (!t) return null;
  const futuras = t.funciones.filter((f) => f.starts_at && Date.parse(f.starts_at) > Date.now());
  if (!futuras.length) return null;
  const ocupados = t.funciones.reduce((s, f) => s + f.pagados + f.cortesias, 0);
  const meta = t.config?.meta_lugares || t.funciones.reduce((s, f) => s + f.capacidad, 0);
  if (!meta) return null;
  const pct = Math.round((ocupados / meta) * 100);
  const ultima = futuras.map((f) => f.starts_at!).sort().at(-1)!;
  const dias = Math.max(0, diasA(ultima));
  const esperado = Math.max(0, Math.min(100, 100 - (dias * 100) / 42));
  const razon = `Venta al ${pct}% de la meta`;
  if (pct < esperado - 35) return { color: ROJO, razon };
  if (pct < esperado - 15) return { color: AMBAR, razon };
  return { color: VERDE, razon };
}

async function armarSemaforo(a: PanelAccessData, obras: { id: string; nombre: string; estado: string }[], pendientes: Pendiente[]): Promise<Vista | null> {
  const activas = obras.filter((o) => !["archivada", "cancelada"].includes(o.estado));
  if (!activas.length) return null;
  const filas = await Promise.all(activas.map(async (o) => {
    const mias = pendientes.filter((p) => p.production_id === o.id && p.n > 0);
    const altas = mias.filter((p) => urgenciaPendiente(p.tipo) === "alta");
    const medias = mias.filter((p) => urgenciaPendiente(p.tipo) === "media");
    let color = altas.length ? ROJO : medias.length ? AMBAR : VERDE;
    const top = (altas[0] ?? medias[0]) as Pendiente | undefined;
    let razon = top ? `${top.n} ${SECCION[top.tipo].toLowerCase()}` : "Todo en orden";
    if (top?.tipo === "ordenes") razon = plural(top.n, "orden por aprobar", "órdenes por aprobar");
    if (can(a, o.id, "ventas.ver")) {
      const { data, error } = await supabase.rpc("ventas_tablero", { pid: o.id });
      const r = error ? null : ritmoVenta(data as Tablero);
      if (r && r.color !== VERDE) {
        if (color === VERDE || (color === AMBAR && r.color === ROJO)) { color = r.color; razon = r.razon; }
        else razon = `${razon} · ${r.razon.toLowerCase()}`;
      }
    }
    return { t: o.nombre, d: razon, c: color, l: `/equipo` };
  }));
  const rango = (c: string) => (c === ROJO ? 2 : c === AMBAR ? 1 : 0);
  filas.sort((x, y) => rango(y.c) - rango(x.c));
  const peor = filas[0];
  return { etiqueta: "SEMÁFORO", titulo: peor.t, filas, color: peor.c, corto: `${peor.t}: ${peor.d}`, liga: "/equipo" };
}

// ──────── Ventas: ocupación de la sala y apartados por vencer ────────

async function deVentas(a: PanelAccessData): Promise<{ vistas: Vistas; obras: ObraWidget[] }> {
  const ids = a.isDirector ? null : myProductionIds(a);
  let q = supabase.from("performances").select("production_id, starts_at, productions(nombre, estado)").is("cancelada_at", null)
    .gt("starts_at", new Date(Date.now() - 3 * 3600e3).toISOString()).order("starts_at").limit(50);
  if (ids) q = q.in("production_id", ids.length ? ids : ["-"]);
  const { data } = await q;
  const funcs = (data ?? []) as unknown as { production_id: string; starts_at: string; productions: { nombre: string; estado: string } | null }[];
  const obras = [...new Map(funcs.filter((f) => f.productions?.estado !== "archivada").map((f) => [f.production_id, f.productions?.nombre ?? "Obra"])).entries()];

  // Ocupación: cada obra que puedo ver en ventas ("ocupacion:<obra>", para el widget donde eliges la obra) y, sin
  // elegir, la de la función más próxima ("ocupacion"). Hasta 6 obras, en el orden de sus funciones.
  const ocupaciones = (await Promise.all(obras.filter(([pid]) => can(a, pid, "ventas.ver")).slice(0, 6).map(async ([pid, nombre]) => {
    const { data: t, error } = await supabase.rpc("ventas_tablero", { pid });
    const tab = error ? null : (t as Tablero);
    const prox = (tab?.funciones ?? []).filter((f) => f.starts_at && Date.parse(f.starts_at) > Date.now() - 3 * 3600e3).sort((x, y) => x.starts_at!.localeCompare(y.starts_at!)).slice(0, 3);
    if (!prox.length) return null;
    const f = prox[0];
    const ocup = (x: typeof f) => x.pagados + x.cortesias;
    // Como en el panel: pagados (y cortesías) en verde y reservados (apartados) en amarillo.
    const frac = (n: number, x: typeof f) => (x.capacidad ? Math.min(1, n / x.capacidad) : 0);
    const pct = (n: number, x: typeof f) => `${Math.round(frac(n, x) * 100)}%`;
    const vista: Vista = {
      etiqueta: `OCUPACIÓN · ${nombre.toUpperCase()}`, numero: pct(ocup(f), f), numero2: pct(ocup(f) + f.apartados, f), // pagados + apartados (verde + amarillo), como en el panel
      avance: frac(ocup(f), f), avance2: Math.min(frac(f.apartados, f), 1 - frac(ocup(f), f)), privado: true,
      filas: prox.map((x) => ({ t: cuando(x.starts_at!), d: `${ocup(x)}${x.apartados ? ` + ${x.apartados}` : ""}/${x.capacidad}`, p: true, a: frac(ocup(x), x), b: Math.min(frac(x.apartados, x), 1 - frac(ocup(x), x)) })),
      corto: `${nombre}: ${ocup(f)}/${f.capacidad}`,
      liga: `/equipo/ventas/${pid}`,
    };
    return { pid, nombre, vista };
  }))).filter((x): x is { pid: string; nombre: string; vista: Vista } => !!x);
  const ocupacion: Vista | null = ocupaciones[0]?.vista ?? null;
  const porObraOcup = Object.fromEntries(ocupaciones.map((o) => [`ocupacion:${o.pid}`, o.vista]));
  const obrasVentas = ocupaciones.map((o) => ({ id: o.pid, nombre: o.nombre }));

  // Apartados por vencer: en todas mis obras donde opero ventas.
  const hoy = hoyMx();
  const en7 = new Date(Date.parse(`${hoy}T12:00:00Z`) + 7 * 86400e3).toISOString().slice(0, 10);
  const porObra = await Promise.all(obras.filter(([pid]) => can(a, pid, "ventas.operar")).map(async ([pid, nombre]) => {
    const { data: o, error } = await supabase.rpc("ventas_ordenes", { pid });
    if (error) return null;
    const ap = ((o ?? []) as OrdenVenta[]).filter((x) => x.estado === "apartado");
    const semana = ap.filter((x) => x.limite && x.limite >= hoy && x.limite <= en7);
    const vencidos = ap.filter((x) => x.limite && x.limite < hoy);
    return { pid, nombre, semana: semana.length, vencidos: vencidos.length, monto: [...semana, ...vencidos].reduce((s, x) => s + Number(x.total || 0), 0) };
  }));
  const conDatos = porObra.filter((x): x is NonNullable<typeof x> => !!x);
  let apartados: Vista | null = null;
  if (conDatos.length) {
    const semana = conDatos.reduce((s, x) => s + x.semana, 0);
    const vencidos = conDatos.reduce((s, x) => s + x.vencidos, 0);
    const monto = conDatos.reduce((s, x) => s + x.monto, 0);
    const primera = conDatos.find((x) => x.semana || x.vencidos) ?? conDatos[0];
    apartados = {
      etiqueta: "APARTADOS POR VENCER", numero: String(semana), unidad: "vencen esta semana",
      filas: [
        { t: `${pesos(monto)} por cobrar`, p: true, c: AMBAR },
        ...(vencidos ? [{ t: plural(vencidos, "apartado vencido", "apartados vencidos"), c: ROJO }] : []),
        ...conDatos.filter((x) => x.semana || x.vencidos).map((x) => ({ t: x.nombre, d: `${x.semana}${x.vencidos ? ` + ${x.vencidos} venc.` : ""}`, l: `/equipo/ventas/${x.pid}` })),
      ],
      corto: `${semana} apartados vencen esta semana`,
      liga: `/equipo/ventas/${primera.pid}`,
    };
  }
  return { vistas: { ocupacion, apartados, ...porObraOcup }, obras: obrasVentas };
}

// ──────── Mis honorarios ────────

async function deHonorarios(uid: string): Promise<Vista | null> {
  const { data: ids } = await supabase.rpc("mis_personas");
  const mias = ((ids ?? []) as (string | { mis_personas: string })[]).map((x) => (typeof x === "string" ? x : x.mis_personas));
  type Pago = { monto: number; pagado_at: string | null; recibido_at: string | null };
  const [m, c, e] = await Promise.all([
    mias.length ? supabase.from("hon_mes_personas").select("pago, pagado_at, recibido_at").in("person_id", mias) : Promise.resolve({ data: [] }),
    mias.length ? supabase.from("hon_cierre_personas").select("pago, pagado_at, recibido_at").in("person_id", mias) : Promise.resolve({ data: [] }),
    supabase.from("empleados").select("id").eq("user_id", uid),
  ]);
  const hon = [...((m.data ?? []) as { pago: number | string | null; pagado_at: string | null; recibido_at: string | null }[]), ...((c.data ?? []) as { pago: number | string | null; pagado_at: string | null; recibido_at: string | null }[])]
    .map((x): Pago => ({ monto: Number(x.pago) || 0, pagado_at: x.pagado_at, recibido_at: x.recibido_at }));
  const emp = ((e.data ?? []) as { id: string }[]).map((x) => x.id);
  const mov = emp.length ? (((await supabase.from("empleado_movimientos").select("monto, pagado, fecha, recibido_at").in("empleado_id", emp)).data ?? []) as { monto: number | string; pagado: boolean; fecha: string; recibido_at: string | null }[])
    .map((x): Pago => ({ monto: Number(x.monto) || 0, pagado_at: x.pagado ? x.fecha : null, recibido_at: x.recibido_at })) : [];
  const todos = [...hon, ...mov];
  if (!todos.length) return null;
  const pagados = todos.filter((x) => x.pagado_at).sort((x, y) => y.pagado_at!.localeCompare(x.pagado_at!));
  const porConfirmar = pagados.filter((x) => !x.recibido_at);
  const pendientes = todos.filter((x) => !x.pagado_at);
  const ultimo = pagados[0];
  return {
    etiqueta: "MIS HONORARIOS",
    numero: ultimo ? pesos(ultimo.monto) : pesos(pendientes.reduce((s, x) => s + x.monto, 0)), privado: true,
    unidad: ultimo ? (ultimo.recibido_at ? "recibido" : "por confirmar") : "por pagar",
    titulo: ultimo ? `Último pago · ${diaCorto(ultimo.pagado_at!.length === 10 ? `${ultimo.pagado_at}T12:00:00-06:00` : ultimo.pagado_at!)}` : null,
    filas: [
      ...(porConfirmar.length ? [{ t: plural(porConfirmar.length, "pago por confirmar", "pagos por confirmar"), c: AMBAR }] : [{ t: "Todo confirmado", c: VERDE }]),
      ...(pendientes.length ? [{ t: `${pesos(pendientes.reduce((s, x) => s + x.monto, 0))} por pagar`, p: true }] : []),
    ],
    corto: porConfirmar.length ? plural(porConfirmar.length, "pago por confirmar", "pagos por confirmar") : "Honorarios al día",
    liga: "/cuenta/honorarios",
  };
}

// ──────── Maestros: pase de lista y siguiente clase ────────

type EnsayoEquipo = { id: string; production_id: string; obra: string; titulo: string; inicia: string; termina: string | null; lugar: string | null; estado: string; abierto_at: string | null; cerrado_at: string | null; puede_pasar_lista: boolean };

async function deClase(): Promise<Vista | null> {
  const { data, error } = await supabase.rpc("mis_ensayos_equipo");
  if (error) return null;
  const ens = ((data ?? []) as EnsayoEquipo[]).filter((e) => e.estado !== "cancelado").sort((x, y) => x.inicia.localeCompare(y.inicia));
  const hoy = ens.find((e) => e.puede_pasar_lista && diaMx(e.inicia) === hoyMx() && Date.parse(e.termina ?? e.inicia) + 2 * 3600e3 > Date.now());
  if (hoy) {
    const { data: r } = await supabase.rpc("rehearsal_roster", { rid: hoy.id });
    const lista = ((r ?? []) as { estado: string | null; equipo: boolean }[]).filter((x) => !x.equipo);
    const presentes = lista.filter((x) => x.estado === "presente" || x.estado === "retardo").length;
    const retardos = lista.filter((x) => x.estado === "retardo").length;
    const estado = hoy.cerrado_at ? "Cerrado" : hoy.abierto_at ? "Abierto" : "Por abrir";
    return {
      etiqueta: "PASE DE LISTA", numero: `${presentes}/${lista.length}`, unidad: "presentes", titulo: `${hoy.titulo} · ${hoy.obra}`,
      avance: lista.length ? presentes / lista.length : 0,
      filas: [
        { t: `${hora(hoy.inicia)}${hoy.lugar ? ` · ${hoy.lugar}` : ""}`, d: estado, c: hoy.cerrado_at ? "#8a8a8a" : hoy.abierto_at ? VERDE : AMBAR },
        ...(retardos ? [{ t: plural(retardos, "retardo", "retardos") }] : []),
      ],
      corto: `${presentes}/${lista.length} presentes · ${hoy.obra}`,
      liga: `/equipo/ensayo/${hoy.id}`,
    };
  }
  const sig = ens.find((e) => Date.parse(e.inicia) > Date.now());
  if (!sig) return null;
  const [numero, unidad] = faltan(sig.inicia);
  return {
    etiqueta: "SIGUIENTE CLASE", numero, unidad, titulo: sig.obra,
    filas: [{ t: sig.titulo }, { t: `${diaCorto(sig.inicia)} · ${hora(sig.inicia)}`, d: sig.lugar }],
    corto: `${cuando(sig.inicia)} · ${sig.obra}`,
    liga: `/equipo/ensayo/${sig.id}`,
  };
}

/** Todas las vistas de la persona. Cada bloque falla solo (queda null) sin tumbar los demás. */
// ──────── Asistencia del grupo (maestros y encargados): la semana, de asistencia_semana() ────────

type SesionAsis = { rehearsal_id: string; titulo: string; fecha: string; total: number; presentes: number; ausentes: number; justificados: number; sin_marcar: number };
type GrupoAsis = { production_id: string; obra: string; grupo: string; por_alumno_en_riesgo: number; sesiones: SesionAsis[] };

/** Asistencia = presentes / marcados (sin contar a quien no se ha marcado). Exportada para las pruebas. */
export function vistaAsistencia(grupos: GrupoAsis[]): Vista | null {
  const conSesiones = grupos.filter((g) => g.sesiones.length > 0);
  if (!conSesiones.length) return null;
  const sumar = (ss: SesionAsis[]) => ss.reduce((a, x) => ({ pres: a.pres + x.presentes, marc: a.marc + (x.total - x.sin_marcar) }), { pres: 0, marc: 0 });
  const pct = (t: { pres: number; marc: number }) => (t.marc ? t.pres / t.marc : null);
  const colorDe = (f: number | null) => (f == null ? null : f >= 0.85 ? VERDE : f >= 0.7 ? AMBAR : ROJO);
  const todo = sumar(conSesiones.flatMap((g) => g.sesiones));
  const f = pct(todo);
  const riesgo = conSesiones.reduce((n, g) => n + g.por_alumno_en_riesgo, 0);
  const filas: Fila[] = conSesiones.length === 1
    ? [...conSesiones[0].sesiones].reverse().map((x) => {
      const m = x.total - x.sin_marcar;
      return { t: `${x.titulo} · ${diaCorto(x.fecha)}`, d: m ? `${x.presentes}/${m}${x.sin_marcar ? ` · ${x.sin_marcar} sin marcar` : ""}` : "Sin marcar", c: colorDe(m ? x.presentes / m : null) };
    })
    : conSesiones.map((g) => {
      const pg = pct(sumar(g.sesiones));
      return { t: g.obra, d: [pg == null ? "Sin marcar" : `${Math.round(pg * 100)}%`, g.por_alumno_en_riesgo ? `${g.por_alumno_en_riesgo} en riesgo` : ""].filter(Boolean).join(" · "), c: colorDe(pg) };
    });
  return {
    etiqueta: conSesiones.length === 1 ? `ASISTENCIA · ${conSesiones[0].obra.toUpperCase()}` : "ASISTENCIA · SEMANA",
    numero: f == null ? "–" : `${Math.round(f * 100)}%`, unidad: "esta semana",
    avance: f, color: colorDe(f),
    titulo: riesgo ? `${plural(riesgo, "alumno", "alumnos")} con 2 faltas o más` : null,
    filas,
    corto: f == null ? "Asistencia sin marcar" : `Asistencia ${Math.round(f * 100)}%${riesgo ? ` · ${riesgo} en riesgo` : ""}`,
    liga: "/equipo",
  };
}

async function deAsistencia(): Promise<Vista | null> {
  const { data, error } = await supabase.rpc("asistencia_semana");
  if (error || !Array.isArray(data)) return null;
  return vistaAsistencia(data as GrupoAsis[]);
}

export async function armarVistas(uid: string | null, acceso: PanelAccessData | null, conEquipo: boolean): Promise<{ vistas: Vistas; obras: ObraWidget[] }> {
  if (!uid) return { vistas: {}, obras: [] };
  const nada = <T,>(p: Promise<T>, otro: T) => p.catch(() => otro);
  const [cal, eq, ven, hon, clase, asistencia] = await Promise.all([
    nada(deCalendario(uid), {}),
    acceso && conEquipo ? nada(deEquipo(acceso), {}) : Promise.resolve({}),
    acceso && conEquipo ? nada(deVentas(acceso), { vistas: {}, obras: [] }) : Promise.resolve({ vistas: {}, obras: [] }),
    nada(deHonorarios(uid), null),
    acceso && conEquipo ? nada(deClase(), null) : Promise.resolve(null),
    acceso && conEquipo ? nada(deAsistencia(), null) : Promise.resolve(null),
  ]);
  return { vistas: { ...cal, ...eq, ...ven.vistas, honorarios: hon, clase, asistencia }, obras: ven.obras };
}
