import type { Cumple } from "@/lib/account-rules";
import { cumplesDelMes } from "@/lib/account-rules";
import { partesMx } from "@/lib/dates";
import type { DocType, Enrollment, Fee, FeeTerms, MemberDoc, MemberFile, Payment, PersonFile } from "@/lib/member-rules";
import type { Hito } from "@/lib/portal-rules";
import type { Rehearsal } from "@/lib/rehearsal-rules";
import type { MemberRequest } from "@/lib/request-rules";
import { compressImage } from "@/lib/image-compress";
import { adeudo, estadoCuotas, estadoInscripcion, venceCorto } from "@/lib/member-rules";
import type { Recibo } from "@/lib/pago-rules";
import { boletaPdf } from "@/lib/pdf-boleta";
import { estadoCuentaPdf, reciboPdf } from "@/lib/pdf-recibo";
import { filasBoleta, promedio, type Criterio, type Extras, type FilaBoleta, type Nivel, type Periodo, type Score, type SharedScore } from "@/lib/rubric-rules";
import { guardarPdf } from "~/lib/archivos";
import { supabase } from "~/lib/supabase";

// "Mi obra" en la app: lo mismo que el portal del integrante de la web (/cuenta/produccion/:id), leído con la sesión
// de la persona. Todo pasa por RLS y por las funciones de la base (0041, 0046, 0070, 0126, 0141), igual que en la web.

export type ObraPortal = {
  ficha: { nombre: string; frase: string | null; sinopsis: string | null; temporada: string | null; venue: string | null; duracion: string | null; tipo: string | null; estado: string };
  reparto: { nombre: string; papel: string | null; tipo: string; yo: boolean }[];
  equipo: { user_id: string; nombre: string; puesto: string | null }[];
  hitos: Hito[];
  lugares: { tipo: string; nombre: string; direccion: string | null; mapa_url: string | null; notas: string | null }[];
  funciones: { id: string; starts_at: string; venue: string | null; puertas_at: string | null }[];
  preguntas: { id: string; pregunta: string; respuesta: string }[];
};
export type Incidencia = { id: string; tipo: string; nivel: string; descripcion: string; fecha: string; anulada_at: string | null };
export type Pago = Payment & { id: string; folio: string; metodo: string; registrado_at: string; concepto: "mensualidad" | "inscripcion"; anulado_at: string | null; fecha_pago?: string | null };
export type Material = { id: string; titulo: string; descripcion: string | null; tipo: string; carpeta: string | null; archivo_path: string | null; url: string | null };
export type Comunicado = { id: string; titulo: string; cuerpo: string; importante: boolean; created_at: string; leido: boolean };
export type Asistencia = { rehearsal_id: string; estado: string; minutos_tarde: number | null };

export type MiObraDatos = {
  prod: { production_id: string; nombre: string; papeles: string[]; tipos: string[] };
  person: PersonFile | null; member: MemberFile | null; terms: FeeTerms;
  tipos: DocType[]; docs: (MemberDoc & { id: string })[];
  fee: Fee | null; pagos: Pago[]; incidencias: Incidencia[]; limite: number; alta: (Enrollment & { baja_motivo?: string | null }) | null;
  ensayos: Rehearsal[]; asistencia: Asistencia[]; confirmados: Set<string>;
  solicitudes: MemberRequest[]; horasAviso: number; tolerancia: number;
  obra: ObraPortal | null; materiales: Material[]; comunicados: Comunicado[]; cumples: Cumple[];
  /** DARF Academy (0187/0188): la obra es un taller y cómo se paga la mensualidad. */
  academy: { grupo: string | null; transferencia: string | null; efectivo: string | null } | null;
};

const SOL = "id, production_id, user_id, tipo, estado, motivo, archivo_path, doc_type_id, doc_nombre, concepto, periodo, monto, metodo, monto_aprobado, respuesta, revisado_at, created_at, llegada_hora, para, member_request_rehearsals(rehearsals(id, titulo, inicia))";
type SolFila = Omit<MemberRequest, "ensayos"> & { member_request_rehearsals: { rehearsals: { id: string; titulo: string; inicia: string } | null }[] };

/** Todo lo del portal de una obra. Devuelve null si la persona no está en esa obra. */
export async function leerMiObra(pid: string, uid: string): Promise<MiObraDatos | null> {
  const { data: mias } = await supabase.rpc("my_productions");
  const prod = ((mias ?? []) as MiObraDatos["prod"][]).find((p) => p.production_id === pid);
  if (!prod) return null;
  const [person, member, tipos, docs, fee, pagos, terms, inc, disc, alta, reh, asis, sol, obra, conf, mats, anns, reads, cumples] = await Promise.all([
    supabase.from("person_files").select("*").eq("user_id", uid).maybeSingle(),
    supabase.from("member_files").select("revisado_at, confirmado_at").eq("production_id", pid).eq("user_id", uid).maybeSingle(),
    supabase.from("member_doc_types").select("id, nombre, solo_menores, obligatorio, aplica, grupo, personas, descripcion").eq("production_id", pid).order("orden").order("nombre"),
    supabase.from("member_docs").select("id, doc_type_id, archivo_path, subido_at, entregado_at").eq("production_id", pid).eq("user_id", uid),
    supabase.from("production_fees").select("monto, desde, hasta, dia_limite, cobrar, inscripcion, vence_sabado").eq("production_id", pid).maybeSingle(),
    supabase.from("member_payments").select("id, folio, periodo, monto, metodo, registrado_at, concepto, anulado_at, fecha_pago").eq("production_id", pid).eq("user_id", uid).order("periodo"),
    supabase.from("member_fee_terms").select("beca, cuota_especial, sin_inscripcion").eq("production_id", pid).eq("user_id", uid).maybeSingle(),
    supabase.from("member_incidents").select("id, tipo, nivel, descripcion, fecha, anulada_at").eq("production_id", pid).eq("user_id", uid).order("fecha", { ascending: false }),
    supabase.from("production_discipline").select("limite_advertencias, aviso_falta_horas, tolerancia_min").eq("production_id", pid).maybeSingle(),
    supabase.from("member_enrollment").select("ingreso, baja_at, baja_motivo").eq("production_id", pid).eq("user_id", uid).maybeSingle(),
    supabase.from("rehearsals").select("*").eq("production_id", pid).order("inicia"),
    supabase.from("rehearsal_attendance").select("rehearsal_id, estado, minutos_tarde").eq("user_id", uid),
    supabase.from("member_requests").select(SOL).eq("production_id", pid).eq("user_id", uid).order("created_at", { ascending: false }).limit(100),
    supabase.rpc("obra_portal", { pid }),
    supabase.from("rehearsal_confirmations").select("rehearsal_id").eq("user_id", uid),
    supabase.from("materials").select("id, titulo, descripcion, tipo, carpeta, archivo_path, url").eq("production_id", pid).order("carpeta", { nullsFirst: true }).order("titulo"),
    supabase.from("announcements").select("id, titulo, cuerpo, importante, created_at").eq("production_id", pid).order("created_at", { ascending: false }),
    supabase.from("announcement_reads").select("announcement_id").eq("user_id", uid),
    supabase.rpc("birthdays", { pid }),
  ]);
  const { data: emp } = await supabase.from("productions").select("empresa, academy_grupo").eq("id", pid).maybeSingle();
  const e = emp as { empresa?: string | null; academy_grupo?: string | null } | null;
  let academy: MiObraDatos["academy"] = null;
  if (e?.empresa === "academy") {
    const { data: ap } = await supabase.from("academy_pago").select("transferencia, efectivo").maybeSingle();
    const a = ap as { transferencia: string | null; efectivo: string | null } | null;
    academy = { grupo: e.academy_grupo ?? null, transferencia: a?.transferencia ?? null, efectivo: a?.efectivo ?? null };
  }
  const leidos = new Set(((reads.data ?? []) as { announcement_id: string }[]).map((r) => r.announcement_id));
  const d = disc.data as { limite_advertencias?: number; aviso_falta_horas?: number; tolerancia_min?: number } | null;
  return {
    prod, academy,
    person: (person.data as PersonFile) ?? null,
    member: (member.data as MemberFile) ?? null,
    terms: (terms.data as FeeTerms) ?? { beca: false, cuota_especial: null },
    tipos: (tipos.data ?? []) as DocType[],
    docs: (docs.data ?? []) as MiObraDatos["docs"],
    fee: (fee.data as Fee) ?? null,
    pagos: ((pagos.data ?? []) as Pago[]).map((p) => ({ ...p, monto: Number(p.monto) })),
    incidencias: (inc.data ?? []) as Incidencia[],
    limite: d?.limite_advertencias ?? 3,
    alta: (alta.data as MiObraDatos["alta"]) ?? null,
    ensayos: (reh.data ?? []) as Rehearsal[],
    asistencia: (asis.data ?? []) as Asistencia[],
    confirmados: new Set(((conf.data ?? []) as { rehearsal_id: string }[]).map((c) => c.rehearsal_id)),
    solicitudes: ((sol.data ?? []) as unknown as SolFila[]).map(({ member_request_rehearsals: mrr, ...r }) => ({
      ...r,
      monto: r.monto === null ? null : Number(r.monto),
      monto_aprobado: r.monto_aprobado === null ? null : Number(r.monto_aprobado),
      ensayos: (mrr ?? []).flatMap((x) => (x.rehearsals ? [x.rehearsals] : [])).sort((a, b) => a.inicia.localeCompare(b.inicia)),
    })),
    horasAviso: d?.aviso_falta_horas ?? 24,
    tolerancia: d?.tolerancia_min ?? 10,
    obra: (obra.data ?? null) as ObraPortal | null,
    materiales: (mats.data ?? []) as Material[],
    comunicados: ((anns.data ?? []) as Omit<Comunicado, "leido">[])
      .map((a) => ({ ...a, leido: leidos.has(a.id) }))
      .sort((a, b) => Number(a.leido) - Number(b.leido) || Number(b.importante) - Number(a.importante)),
    cumples: cumplesDelMes((cumples.data ?? []) as Cumple[], partesMx().m),
  };
}

/** Enlace temporal a un archivo privado (expedientes 10 min, materiales 1 h). */
export async function firmar(bucket: "expedientes" | "materiales", path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, bucket === "materiales" ? 3600 : 600);
  if (error || !data?.signedUrl) throw new Error("No se pudo abrir el archivo. Intenta de nuevo.");
  return data.signedUrl;
}

const TIPOS_EXPEDIENTE = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
export const ACEPTA_EXPEDIENTE = TIPOS_EXPEDIENTE.join(",");

/** Sube un PDF o una foto a mi carpeta del expediente (<obra>/<usuario>/…), como la web. */
export async function subirExpediente(pid: string, uid: string, prefijo: string, archivo: File): Promise<string> {
  let file = archivo;
  if (!TIPOS_EXPEDIENTE.includes(file.type)) throw new Error("Sube un PDF o una foto (JPG, PNG o WebP).");
  if (file.type !== "application/pdf") file = (await compressImage(file, "documento")).file;
  if (file.size > 10 * 1024 * 1024) throw new Error("El archivo pesa más de 10 MB.");
  const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1];
  const path = `${pid}/${uid}/${prefijo}-${Date.now().toString(36)}.${ext}`;
  const { error } = await supabase.storage.from("expedientes").upload(path, file, { contentType: file.type });
  if (error) throw new Error("No se pudo subir el archivo. Intenta de nuevo.");
  return path;
}

/** 0191 "Ya pagué": avisa un pago de mensualidad o inscripción (efectivo sin archivo; transferencia con comprobante). */
export async function yaPague(pid: string, p: { concepto: "mensualidad" | "inscripcion"; periodo: string | null; monto: number; metodo: "efectivo" | "transferencia"; fecha: string; archivo: string | null; nota: string | null }) {
  const { error } = await supabase.rpc("pago_ya_pague", {
    pid, p_concepto: p.concepto, p_periodo: p.periodo, p_monto: p.monto, p_metodo: p.metodo, p_fecha: p.fecha, p_archivo: p.archivo, p_nota: p.nota,
  });
  if (error) throw new Error(error.message);
}

/** ¿Hay un "Ya pagué" (o comprobante) en revisión para ese mes o para la inscripción? */
export function pagoEnRevision(sol: MemberRequest[], concepto: "mensualidad" | "inscripcion", periodo?: string): boolean {
  return sol.some((q) => q.tipo === "pago" && q.estado === "pendiente" && (q.concepto ?? "mensualidad") === concepto
    && (concepto === "inscripcion" || (q.periodo ?? "").slice(0, 7) === (periodo ?? "").slice(0, 7)));
}

/** Qué lleva cada renglón de pagos (igual que accionesYaPague de la web):
 * "revision" si ya hay un pago pendiente de ese concepto y mes (gana sobre todo),
 * "boton" en pendiente/vencido/parcial y en el PRIMER mes futuro, null en lo demás. */
export type AccionPago = "revision" | "boton" | null;
export function accionesYaPague(meses: { periodo: string; estado: string }[], sol: MemberRequest[]): Record<string, AccionPago> {
  const out: Record<string, AccionPago> = {};
  let futuroUsado = false;
  for (const m of [...meses].sort((a, b) => a.periodo.localeCompare(b.periodo))) {
    if (pagoEnRevision(sol, "mensualidad", m.periodo)) { out[m.periodo] = "revision"; continue; }
    if (m.estado === "pendiente" || m.estado === "vencido" || m.estado === "parcial") out[m.periodo] = "boton";
    else if (m.estado === "futuro" && !futuroUsado) { futuroUsado = true; out[m.periodo] = "boton"; }
    else out[m.periodo] = null;
  }
  return out;
}
export function accionInscripcion(estado: string, sol: MemberRequest[]): AccionPago {
  if (pagoEnRevision(sol, "inscripcion")) return "revision";
  return estado === "pendiente" || estado === "parcial" ? "boton" : null;
}

/** Guarda un documento de mi expediente (el archivo ya subido). */
export async function guardarDocumento(pid: string, uid: string, docTypeId: string, path: string): Promise<void> {
  const { error } = await supabase.from("member_docs").upsert(
    { production_id: pid, user_id: uid, doc_type_id: docTypeId, archivo_path: path, subido_at: new Date().toISOString() },
    { onConflict: "doc_type_id,user_id" },
  );
  if (error) throw new Error(claro(error));
}

// Los mensajes de las funciones (P0001) ya vienen en español claro; lo demás es genérico.
const claro = (e: { code?: string; message: string }) => (e.code === "P0001" ? e.message : `No se pudo enviar. Intenta de nuevo en un momento.${e.code ? ` (código ${e.code})` : ""}`);
async function rpc(fn: string, args: Record<string, unknown>): Promise<void> {
  const { error } = await supabase.rpc(fn, args);
  if (error) throw new Error(claro(error));
}

export const confirmarVoy = (rid: string, voy: boolean) => rpc("rehearsal_confirm", { rid, p_voy: voy });
export const pedirFalta = (pid: string, ensayos: string[], motivo: string) => rpc("request_absence", { pid, rehearsal_ids: ensayos, p_motivo: motivo });
export const pedirLlegada = (pid: string, rid: string, hora: string, motivo: string) => rpc("request_late", { pid, rid, p_hora: hora, p_motivo: motivo });
export const escribir = (pid: string, para: string, motivo: string) => rpc("request_mensaje", { pid, p_para: para, p_motivo: motivo });
export const cancelarSolicitud = (id: string) => rpc("request_cancel", { p_id: id });
export function enviarSolicitud(pid: string, s: { tipo: "documento" | "pago" | "otro"; motivo: string | null; archivo: string | null; docType?: string | null; docNombre?: string | null; concepto?: string | null; periodo?: string | null; monto?: number | null; metodo?: string | null }) {
  return rpc("request_submit", {
    pid, p_tipo: s.tipo, p_motivo: s.motivo, p_archivo: s.archivo,
    p_doc_type: s.tipo === "documento" ? s.docType ?? null : null,
    p_doc_nombre: s.tipo === "documento" && !s.docType ? s.docNombre ?? null : null,
    p_concepto: s.tipo === "pago" ? s.concepto ?? null : null, p_periodo: s.periodo ?? null, p_monto: s.monto ?? null,
    p_metodo: s.tipo === "pago" ? s.metodo ?? null : null,
  });
}
export async function marcarLeido(aid: string, uid: string): Promise<void> {
  await supabase.from("announcement_reads").upsert({ announcement_id: aid, user_id: uid }, { onConflict: "announcement_id,user_id", ignoreDuplicates: true });
}

// ── Evaluaciones (boleta) y PDF de pagos: los mismos generadores que usa la web, armados en el teléfono ─────
export type EvaluacionVista = { periodo: Periodo; filas: FilaBoleta[]; promedio: number | null; comentario: string | null; fecha: string; extras: Extras | null };

/** Mis evaluaciones de periodos publicados (RLS: solo las mías). */
export async function leerEvaluaciones(pid: string, uid: string): Promise<EvaluacionVista[]> {
  const [c, l, p, e] = await Promise.all([
    supabase.from("rubric_criteria").select("id, nombre, descripcion, orden, compartido").eq("production_id", pid).order("orden"),
    supabase.from("rubric_levels").select("id, nombre, orden").eq("production_id", pid).order("orden"),
    supabase.from("rubric_periods").select("id, nombre, orden, publicado_at, desde, hasta").eq("production_id", pid).order("orden"),
    supabase.from("rubric_evaluations").select("id, period_id, comentario, updated_at, rubric_scores(criterion_id, level_id, numero), rubric_shared_scores(criterion_id, teacher_id, level_id, numero)").eq("production_id", pid).eq("user_id", uid),
  ]);
  const criterios = (c.data ?? []) as Criterio[];
  const niveles = (l.data ?? []) as Nivel[];
  const num = <T extends { numero: number | null }>(xs: T[] | null) => (xs ?? []).map((s) => ({ ...s, numero: s.numero == null ? null : Number(s.numero) }));
  type Ev = { period_id: string; comentario: string | null; updated_at: string; rubric_scores: Score[]; rubric_shared_scores: SharedScore[] };
  const evs = (e.data ?? []) as Ev[];
  const periodos = ((p.data ?? []) as Periodo[]).filter((x) => x.publicado_at && evs.some((v) => v.period_id === x.id));
  return Promise.all(periodos.map(async (per) => {
    const ev = evs.find((v) => v.period_id === per.id)!;
    const filas = filasBoleta(criterios, niveles, num(ev.rubric_scores), num(ev.rubric_shared_scores));
    const { data: extras } = await supabase.rpc("rubric_period_extras", { per: per.id, uid });
    return { periodo: per, filas, promedio: promedio(filas), comentario: ev.comentario, fecha: ev.updated_at, extras: (extras as Extras) ?? null };
  }));
}

const fechaLargaMx = (iso: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeZone: "America/Mexico_City" }).format(new Date(iso));
const archivo = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");

export async function bajarBoleta(obra: string, alumno: string, ev: EvaluacionVista): Promise<void> {
  const bytes = boletaPdf({ obra, periodo: ev.periodo.nombre, alumno, fecha: fechaLargaMx(ev.fecha), filas: ev.filas, promedio: ev.promedio, comentario: ev.comentario, extras: ev.extras });
  await guardarPdf(bytes, `boleta-${archivo(ev.periodo.nombre)}.pdf`);
}

export async function bajarRecibo(pago: string): Promise<void> {
  const { data, error } = await supabase.rpc("payment_receipt", { p_id: pago });
  if (error || !data) throw new Error("Ese recibo no existe o no es tuyo.");
  const r = data as Recibo;
  await guardarPdf(reciboPdf(r), `recibo-${r.folio}.pdf`);
}

export async function bajarEstadoCuenta(d: MiObraDatos, nombre: string): Promise<void> {
  if (!d.fee) throw new Error("Esta obra no tiene pagos.");
  const meses = estadoCuotas(d.fee, d.terms, d.pagos, new Date(), d.alta);
  const inscripcion = estadoInscripcion(d.fee, d.terms, d.pagos);
  const bytes = estadoCuentaPdf({
    obra: d.prod.nombre, nombre,
    mensualidad: Number(d.terms.cuota_especial ?? d.fee.monto), beca: d.terms.beca, vence: venceCorto(d.fee),
    meses, inscripcion, adeudo: adeudo(meses) + Math.max(0, inscripcion.debe - inscripcion.pagado),
    pagos: [...d.pagos].sort((a, b) => a.registrado_at.localeCompare(b.registrado_at)),
  });
  await guardarPdf(bytes, `estado-de-cuenta-${archivo(d.prod.nombre)}.pdf`);
}
