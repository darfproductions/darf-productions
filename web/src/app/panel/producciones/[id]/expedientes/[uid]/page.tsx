import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DocUpload } from "@/components/DocUpload";
import { ExpedienteForm } from "@/components/ExpedienteForm";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import {
  MEDIDA, MES_LABEL, NIVEL_INCIDENCIA, SEMAFORO, TIPO_INCIDENCIA, adeudo, cuentaAdvertencias, docAplica, docsPendientes, edad,
  INSCRIPCION_LABEL, estadoCuotas, estadoInscripcion, mesNombre, pendientesTexto, pesos, semaforo,
} from "@/lib/member-rules";
import { getMemberData, signDocs } from "@/lib/members";
import { origen } from "@/lib/gafete";
import { getRecibo } from "@/lib/pagos";
import { conceptoPago, ligaWhatsApp, mensajeRecibo, sePuedeBorrar } from "@/lib/pago-rules";
import { can } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { porcentaje } from "@/lib/rehearsal-rules";
import { RequestCard } from "@/components/requests/RequestCard";
import { listRequests } from "@/lib/requests";
import { createClient } from "@/lib/supabase/server";
import { addIncident, addMeasure, addPayment, annulPayment, markReviewed, perdonarRecargo, reactivateMember, removePayment, setDelivered, setIngreso, setScholarship, voidIncident, withdrawMember } from "../actions";
import { isoMx } from "@/lib/dates";
import { mayus } from "@/lib/dates";
import { Icono } from "@/components/Icono";
import { signPersonales } from "@/lib/personales";
import { TIPOS_IDENTIFICACION } from "@/lib/requisitos-rules";
import { Contratos } from "./Contratos";

export const metadata: Metadata = { title: "Expediente" };

const ghost = "rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold hover:border-white/50";
const METODOS: Record<string, string> = { efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta", otro: "Otro" };

// Expediente de un integrante en esta obra: datos (únicos de la persona; aquí se revisan),
// documentos (entregado), incidencias y advertencias, y mensualidades (pagos).
export default async function MemberPage({ params }: PageProps<"/panel/producciones/[id]/expedientes/[uid]">) {
  const { id, uid } = await params;
  const access = await requirePanel(`/panel/producciones/${id}/expedientes/${uid}`);
  const verExp = can(access, id, "expedientes.ver");
  const verCuotas = can(access, id, "mensualidades.gestionar");
  const verDisc = verExp || can(access, id, "ensayos.gestionar") || can(access, id, "elenco.gestionar");
  if (!verExp && !verCuotas) redirect(`/panel/producciones/${id}`);
  const supabase = await createClient();
  const { data: roster } = await supabase.rpc("cast_roster", { pid: id });
  const persona = ((roster ?? []) as { user_id: string; nombre: string; email: string; papeles: string[]; tipos: string[] }[]).find((r) => r.user_id === uid);
  if (!persona) notFound();
  const solicitudes = await listRequests(id, { uid, limit: 50 });
  const solUrls = await signDocs(solicitudes.map((q) => q.archivo_path));
  const [d, sumRes] = await Promise.all([
    getMemberData(id, uid),
    verExp || can(access, id, "ensayos.gestionar") ? supabase.rpc("attendance_summary", { pid: id }) : Promise.resolve({ data: [] }),
  ]);
  const asis = ((sumRes.data ?? []) as { user_id: string; presentes: number; retardos: number; faltas: number; justificadas: number }[]).find((x) => x.user_id === uid);
  const e = edad(d.person?.fecha_nacimiento ?? null);
  const esMenor = e !== null && e < 18;
  const ctx = { uid, esMenor, tipos: persona.tipos };
  const pend = docsPendientes(d.tipos, d.docs, ctx);
  const sem = semaforo(d.person, pend.length, d.member);
  const falta = pendientesTexto(d.person, pend, d.member);
  const nAdv = cuentaAdvertencias(d.incidencias);
  const urls = verExp ? await signDocs(d.docs.map((x) => x.archivo_path)) : new Map<string, string>();
  // 0174: contratos de esta obra e identificación oficial de la persona (bucket privado "personales").
  const [{ data: contratosData }, { data: identData }] = verExp ? await Promise.all([
    supabase.from("contratos").select("id, titulo, archivo_path, vigente_desde, vigente_hasta").eq("production_id", id).eq("user_id", uid).order("vigente_hasta", { ascending: false }),
    supabase.from("person_files").select("identificacion_tipo, identificacion_path").eq("user_id", uid).maybeSingle(),
  ]) : [{ data: null }, { data: null }];
  const contratos = (contratosData ?? []) as { id: string; titulo: string; archivo_path: string; vigente_desde: string; vigente_hasta: string }[];
  const ident = identData as { identificacion_tipo: string | null; identificacion_path: string | null } | null;
  const urlsPersonales = verExp ? await signPersonales([...contratos.map((c) => c.archivo_path), ident?.identificacion_path]) : new Map<string, string>();
  const verIdent = ident?.identificacion_path ? urlsPersonales.get(ident.identificacion_path) : undefined;
  const ms = d.fee ? estadoCuotas(d.fee, d.terms, d.pagos, new Date(), d.alta) : [];
  const insc = d.fee ? estadoInscripcion(d.fee, d.terms, d.pagos) : { debe: 0, pagado: 0, estado: "no_aplica" as const };
  const fmt = (x: string) => new Date(`${x}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric" });
  const manejaAlta = verExp || can(access, id, "elenco.gestionar");
  const h = { pid: id, uid };
  // Teléfono para mandar el recibo por WhatsApp (del expediente o de la cuenta; la base decide si se ve).
  const tel = verCuotas && d.pagos.length ? d.person?.telefono || (await getRecibo(d.pagos[0].id))?.telefono || null : null;
  const sitio = verCuotas && d.pagos.length ? await origen() : "";
  const nombreObra = verCuotas && d.pagos.length ? (await supabase.from("productions").select("nombre").eq("id", id).maybeSingle()).data?.nombre ?? id : id;
  // 0149: recargos por pago tardío (los perdonan las cabezas y quien tenga casa.recargos).
  const conRecargo = d.pagos.some((p) => Number(p.recargo ?? 0) > 0);
  const perdona = conRecargo ? !!(await supabase.rpc("hon_perdona_recargos")).data : false;
  const hoyMx = isoMx();

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link href={`/panel/producciones/${id}/expedientes`} className="text-sm font-bold text-violeta-claro"><Icono nombre="flecha-izq" /> Expedientes</Link>
        <p className="mt-2 text-xl font-bold">{persona.nombre} <span className="text-sm font-normal text-texto-3">· {persona.email}{e !== null ? ` · ${e} años` : ""}</span></p>
        <p className="text-sm text-texto-2">{persona.papeles.join(", ")} · <Link href={`/panel/talento/${uid}`} className="font-bold text-violeta-claro">Ficha de talento (todo su historial) <Icono nombre="flecha-der" /></Link></p>
      </div>

      {d.alta && (
        <Card className={`flex flex-col gap-3 ${d.alta.baja_at ? "border border-[#ff8fa3]/40" : ""}`}>
          <h2 className="titular text-xl">Participación</h2>
          <p className="text-sm">Ingresó el <b>{fmt(d.alta.ingreso)}</b>{d.alta.baja_at ? <> · <b className="text-[#fecdd3]">Baja el {fmt(d.alta.baja_at)}</b>: {d.alta.baja_motivo}</> : " · Activo"}</p>
          {manejaAlta && (
            <div className="flex flex-col gap-3">
              <ActionForm inline action={setIngreso} hidden={h} submit="Cambiar ingreso" submitClass={ghost}>
                <input className={`${input} py-1.5 text-sm`} type="date" name="fecha" required defaultValue={d.alta.ingreso} aria-label="Fecha de ingreso" />
              </ActionForm>
              <p className="text-xs text-texto-3">Si entró a medio taller, pon su fecha de ingreso: los ensayos y mensualidades anteriores no le cuentan.</p>
              {d.alta.baja_at
                ? <ActionForm inline action={reactivateMember} hidden={h} confirm="¿Reactivar? Vuelve a los ensayos, a las mensualidades y a los créditos de la obra." submit="Reactivar" submitClass={ghost} />
                : (
                  <details>
                    <summary className="cursor-pointer text-sm font-bold text-[#ff8fa3]">Dar de baja</summary>
                    <div className="mt-2">
                      <ActionForm action={withdrawMember} hidden={h} confirm="¿Dar de baja? Deja de estar citado a ensayos y de verse en los créditos. Su historial se conserva." submit="Dar de baja" submitClass="self-start rounded-full bg-[#be123c] px-4 py-2 text-sm font-bold text-white">
                        <div className="grid gap-2 sm:grid-cols-[180px_1fr]">
                          <input className={input} type="date" name="fecha" aria-label="Fecha de baja" />
                          <input className={input} name="motivo" required placeholder="Motivo (queda en su historial)" />
                        </div>
                      </ActionForm>
                    </div>
                  </details>
                )}
            </div>
          )}
        </Card>
      )}

      {verExp && (
        <>
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${SEMAFORO[sem].cls}`}>{SEMAFORO[sem].label}</span>
              {falta.length > 0 && <p className="mt-2 text-sm text-texto-2">Falta: {falta.join(", ")}.</p>}
            </div>
            {d.member && (d.member.revisado_at
              ? <ActionForm inline action={markReviewed} hidden={{ ...h, revisar: "no" }} submit="Quitar “revisado”" submitClass={ghost} />
              : <ActionForm inline action={markReviewed} hidden={{ ...h, revisar: "si" }} submit="Marcar como revisado" submitClass="rounded-full bg-texto px-4 py-2 text-sm font-bold text-sala" />)}
          </Card>

          <Card>
            <h2 className="titular mb-3 text-xl">Datos</h2>
            <p className="mb-4 text-sm text-texto-2">Son los datos únicos de la persona (se usan en todas sus obras). Los llena el integrante desde Mi cuenta; aquí puedes corregirlos. Si el integrante cambia algo después, vuelve a “Por revisar”.</p>
            <ExpedienteForm pid={id} uid={uid} f={d.person} esMenor={esMenor} />
          </Card>

          <Card id="contratos" className="scroll-mt-24 flex flex-col gap-3">
            <h2 className="titular text-xl">Contrato</h2>
            <p className="text-sm text-texto-2">
              Sube la copia firmada con su vigencia. La persona la ve en Mi cuenta (página y app).
              {" "}Identificación oficial: {ident?.identificacion_path
                ? <>{TIPOS_IDENTIFICACION[ident.identificacion_tipo ?? "otra"] ?? "Identificación"}{verIdent && <> · <a href={verIdent} target="_blank" rel="noreferrer" className="font-bold text-violeta-claro underline">ver</a></>}</>
                : <span className="text-texto-3">todavía no la sube</span>}.
            </p>
            <Contratos pid={id} uid={uid} contratos={contratos.map((c) => ({ ...c, url: urlsPersonales.get(c.archivo_path) }))} />
          </Card>

          <Card id="documentos" className="scroll-mt-24 flex flex-col gap-3">
            <h2 className="titular text-xl">Documentos</h2>
            {d.tipos.length === 0 && <p className="text-sm text-texto-3">Aún no hay lista de documentos (se arma en Expedientes).</p>}
            <ul className="flex flex-col gap-2">
              {d.tipos.filter((t) => docAplica(t, ctx)).map((t) => {
                const doc = d.docs.find((x) => x.doc_type_id === t.id);
                const url = doc?.archivo_path ? urls.get(doc.archivo_path) : undefined;
                return (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sala px-3 py-2 text-sm">
                    <span>
                      <b>{t.nombre}</b>{t.obligatorio ? "" : " · opcional"}
                      <span className="block text-xs text-texto-3">
                        {doc?.entregado_at ? <><Icono nombre="check" /> Entregado</> : "Pendiente"}{url && <> · <a href={url} target="_blank" rel="noreferrer" className="text-violeta-claro underline">ver archivo</a></>}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <DocUpload pid={id} uid={uid} docTypeId={t.id} hay={!!doc?.archivo_path} />
                      <ActionForm inline action={setDelivered} hidden={{ ...h, doc: t.id, entregado: doc?.entregado_at ? "no" : "si" }} submit={doc?.entregado_at ? "Marcar pendiente" : "Marcar entregado"} submitClass={ghost} />
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </>
      )}

      {asis && (
        <Card className="flex flex-wrap items-center gap-4 text-sm">
          <h2 className="titular text-xl">Asistencia a ensayos</h2>
          <span className="text-lg font-black">{porcentaje(asis) ?? "—"}{porcentaje(asis) !== null ? "%" : ""}</span>
          <span>Presente {asis.presentes} · Retardos {asis.retardos} · Faltas {asis.faltas} · Justificadas {asis.justificadas}</span>
        </Card>
      )}

      {verDisc && (
        <Card className="flex flex-col gap-3">
          <h2 className="titular text-xl">Incidencias <span className={`text-base font-normal ${nAdv >= d.limite ? "text-[#fecdd3]" : "text-texto-3"}`}>· {nAdv} de {d.limite} advertencias</span></h2>
          {nAdv >= d.limite && <p className="rounded-lg bg-[#5a1a22]/60 px-3 py-2 text-sm">Llegó al límite. Registra abajo la medida que se tomó.</p>}
          <ul className="flex flex-col gap-2">
            {d.incidencias.map((i) => (
              <li key={i.id} className={`rounded-lg bg-sala px-3 py-2 text-sm ${i.anulada_at ? "opacity-60" : ""}`}>
                <p className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${NIVEL_INCIDENCIA[i.nivel]?.cls}`}>{NIVEL_INCIDENCIA[i.nivel]?.label}</span>
                  <b>{TIPO_INCIDENCIA[i.tipo]}</b>
                  <span className="text-xs text-texto-3">{new Date(`${i.fecha}T12:00:00Z`).toLocaleDateString("es-MX")}{i.origen === "auto" ? " · automática" : ""}</span>
                </p>
                <p className="mt-1">{i.descripcion}</p>
                {i.anulada_at
                  ? <p className="mt-1 text-xs text-texto-3">Anulada: {i.anulada_motivo}</p>
                  : (
                    <details className="mt-1 text-xs">
                      <summary className="cursor-pointer text-violeta-claro">Anular</summary>
                      <div className="mt-2"><ActionForm inline action={voidIncident} hidden={{ ...h, id: i.id }} submit="Anular" submitClass={ghost}>
                        <input className={`${input} py-1.5 text-xs`} name="motivo" required placeholder="¿Por qué se anula?" />
                      </ActionForm></div>
                    </details>
                  )}
              </li>
            ))}
            {d.incidencias.length === 0 && <li className="text-sm text-texto-3">Sin incidencias.</li>}
          </ul>
          <details>
            <summary className="cursor-pointer text-sm font-bold">+ Registrar incidencia</summary>
            <div className="mt-3"><ActionForm action={addIncident} hidden={h} submit="Registrar">
              <div className="grid gap-2 sm:grid-cols-3">
                <select className={input} name="tipo" defaultValue="conducta" aria-label="Tipo">{Object.entries(TIPO_INCIDENCIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                <select className={input} name="nivel" defaultValue="advertencia" aria-label="Nivel">
                  <option value="nota">Nota interna (no la ve el integrante, no cuenta)</option>
                  <option value="advertencia">Advertencia (cuenta 1)</option>
                  <option value="grave">Grave (cuenta 1)</option>
                </select>
                <input className={input} type="date" name="fecha" aria-label="Fecha" />
                <textarea className={`${input} min-h-16 sm:col-span-3`} name="descripcion" required placeholder="Qué pasó" />
              </div>
            </ActionForm></div>
          </details>
          <h3 className="mt-2 font-bold">Medidas tomadas</h3>
          <ul className="flex flex-col gap-1.5 text-sm">
            {d.medidas.map((m) => <li key={m.id}><b>{MEDIDA[m.medida]}</b> · {new Date(`${m.fecha}T12:00:00Z`).toLocaleDateString("es-MX")}{m.descripcion ? ` · ${m.descripcion}` : ""}</li>)}
            {d.medidas.length === 0 && <li className="text-texto-3">Ninguna.</li>}
          </ul>
          <ActionForm inline action={addMeasure} hidden={h} submit="Registrar medida" submitClass={ghost}>
            <select className={`${input} py-1.5 text-sm`} name="medida" defaultValue="platica" aria-label="Medida">{Object.entries(MEDIDA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input className={`${input} py-1.5 text-sm`} name="descripcion" placeholder="Detalle" />
          </ActionForm>
        </Card>
      )}

      {verCuotas && (
        <Card className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="titular text-xl">Pagos</h2>
            {d.fee && d.fee.cobrar !== false && <a href={`/panel/producciones/${id}/expedientes/${uid}/estado-de-cuenta`} className="text-sm font-bold text-violeta-claro">Estado de cuenta (PDF) <Icono nombre="flecha-abajo" /></a>}
          </div>
          {!d.fee && <p className="text-sm text-texto-3">Primero define los pagos del taller (en Expedientes).</p>}
          {d.fee && d.fee.cobrar === false && <p className="text-sm text-texto-3">Este taller no tiene pagos.</p>}
          {d.fee && d.fee.cobrar !== false && (
            <>
              <ActionForm inline action={setScholarship} hidden={h} submit="Guardar" submitClass={ghost}>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="beca" defaultChecked={d.terms.beca} /> Beca (no paga mensualidades)</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sin_inscripcion" defaultChecked={d.terms.sin_inscripcion} /> Sin inscripción</label>
                <input className={`${input} w-40 py-1.5 text-sm`} type="number" min={0} name="cuota_especial" placeholder="Mensualidad especial" defaultValue={d.terms.cuota_especial ?? ""} aria-label="Mensualidad especial" />
              </ActionForm>
              <p className="text-sm">Adeudo a hoy: <b>{pesos(adeudo(ms) + Math.max(0, insc.debe - insc.pagado))}</b></p>
              {insc.estado !== "no_aplica" && (
                <p className="flex items-center gap-2 text-sm">Inscripción {insc.debe ? pesos(insc.debe) : ""}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${INSCRIPCION_LABEL[insc.estado].cls}`}>{INSCRIPCION_LABEL[insc.estado].label}</span>
                  {insc.estado === "parcial" && <span className="text-xs text-texto-3">({pesos(insc.pagado)} pagados)</span>}</p>
              )}
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {ms.map((m) => (
                  <li key={m.periodo} className="flex items-center justify-between rounded-lg bg-sala px-3 py-2 text-sm">
                    <span>{mayus(mesNombre(m.periodo))}<span className="block text-xs text-texto-3">{pesos(m.pagado)} de {pesos(m.debe)}</span></span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${MES_LABEL[m.estado].cls}`}>{MES_LABEL[m.estado].label}</span>
                  </li>
                ))}
              </ul>
              <ActionForm action={addPayment} hidden={h} submit="Registrar pago">
                <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  <select className={input} name="concepto" defaultValue={insc.estado === "pendiente" ? "inscripcion" : "mensualidad"} aria-label="Concepto">
                    <option value="mensualidad">Mensualidad</option>
                    {insc.estado !== "no_aplica" && insc.estado !== "exento" && <option value="inscripcion">Inscripción</option>}
                  </select>
                  <select className={input} name="periodo" required defaultValue={ms.find((m) => m.estado !== "pagado" && m.estado !== "beca")?.periodo ?? ms[0]?.periodo} aria-label="Mes">
                    {(ms.length ? ms.map((m) => m.periodo) : [`${isoMx().slice(0, 7)}-01`]).map((p) => <option key={p} value={p}>{mayus(mesNombre(p))}</option>)}
                  </select>
                  <input className={input} type="number" min={1} step="1" name="monto" required defaultValue={(insc.estado === "pendiente" ? insc.debe : ms[0]?.debe) || ""} placeholder="Monto" aria-label="Monto" />
                  <select className={input} name="metodo" defaultValue="efectivo" aria-label="Método">{Object.entries(METODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  <input className={input} name="nota" placeholder="Nota (opcional)" />
                  <label className="flex flex-col gap-1 text-xs font-semibold text-texto-3">Fecha en que pagó
                    <input className={input} type="date" name="fecha_pago" defaultValue={hoyMx} max={hoyMx} required />
                  </label>
                </div>
                <p className="text-xs text-texto-3">Para la inscripción, el mes solo sirve de referencia. La fecha en que pagó decide si lleva recargo (después del 2.º sábado del mes que paga) y a qué mes de honorarios cuenta.</p>
              </ActionForm>
              {d.pagos.length > 0 && (
                <ul className="flex flex-col gap-1.5 text-sm" aria-label="Pagos registrados">
                  {[...d.pagos].reverse().map((p) => {
                    const recibo = `/cuenta/produccion/${id}/recibo/${p.id}`;
                    const wa = ligaWhatsApp(tel, mensajeRecibo({ nombre: persona.nombre, folio: p.folio, concepto: p.concepto, periodo: p.periodo, monto: Number(p.monto), obra: nombreObra, anulado_at: p.anulado_at }, `${sitio}${recibo}`));
                    return (
                      <li key={p.id} className={`flex flex-col gap-2 border-b border-white/10 py-2 ${p.anulado_at ? "opacity-70" : ""}`}>
                        <span>
                          <span className="font-mono text-xs text-texto-3">{p.folio}</span>{""}
                          {p.anulado_at && <span className="rounded-full bg-[#5a1a22] px-2 py-0.5 text-[10px] font-bold text-[#fecdd3]">ANULADO</span>}
                          <span className="block"><b className={p.anulado_at ? "line-through" : ""}>{conceptoPago(p)}</b> · {pesos(p.monto)} · {METODOS[p.metodo]}{p.nota ? ` · ${p.nota}` : ""}</span>
                          <span className="block text-xs text-texto-3">{p.fecha_pago ? `Pagó el ${fmt(p.fecha_pago)} · ` : ""}Registrado {new Date(p.registrado_at).toLocaleString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "medium", timeStyle: "short" })}{p.motivo_anulacion ? ` · Anulado: ${p.motivo_anulacion}` : ""}</span>
                          {Number(p.recargo ?? 0) > 0 && !p.anulado_at && (
                            <span className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                              <span className={`rounded-full px-2 py-0.5 font-bold ${p.recargo_perdonado_at ? "bg-white/10 text-texto-3 line-through" : "bg-[#5a4313] text-[#fde68a]"}`}>Recargo {pesos(Number(p.recargo))}</span>
                              {p.recargo_perdonado_at && <span className="text-texto-3">Perdonado</span>}
                              {perdona && <ActionForm inline action={perdonarRecargo} hidden={{ ...h, tabla: "cuenta", id: p.id, perdonar: p.recargo_perdonado_at ? "0" : "1" }} submit={p.recargo_perdonado_at ? "Volver a cobrar" : "Perdonar recargo"} submitClass={ghost} />}
                            </span>
                          )}
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                          <a href={recibo} className={ghost}>Recibo PDF</a>
                          {wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className={ghost}>Enviar por WhatsApp <Icono nombre="externo" /></a> : <span className="text-xs text-texto-3">Sin teléfono para WhatsApp</span>}
                          {!p.anulado_at && (sePuedeBorrar(p.registrado_at)
                            ? <ActionForm inline action={removePayment} hidden={{ ...h, id: p.id }} confirm="¿Borrar este pago? Es solo para errores de captura recientes." submit="Borrar" submitClass={ghost} />
                            : (
                              <details>
                                <summary className={`${ghost} cursor-pointer list-none`}>Anular</summary>
                                <div className="mt-2">
                                  <ActionForm inline action={annulPayment} hidden={{ ...h, id: p.id }} confirm={`¿Anular el recibo ${p.folio}? Queda en el historial como ANULADO y se le avisa a la persona.`} submit="Anular pago" submitClass={ghost}>
                                    <input className={`${input} py-1.5 text-sm`} name="motivo" required placeholder="Motivo (lo verá la persona)" aria-label="Motivo de la anulación" />
                                  </ActionForm>
                                </div>
                              </details>
                            ))}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </Card>
      )}
      {solicitudes.length > 0 && (
        <Card className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="titular text-xl">Solicitudes <span className="text-base font-normal text-texto-3">· {solicitudes.length}</span></h2>
            <Link href={`/panel/producciones/${id}/solicitudes`} className="text-sm font-bold text-violeta-claro">Revisar solicitudes <Icono nombre="flecha-der" /></Link>
          </div>
          <ul className="grid gap-2 lg:grid-cols-2">
            {solicitudes.map((q) => <li key={q.id} className="min-w-0"><RequestCard r={q} url={q.archivo_path ? solUrls.get(q.archivo_path) : undefined} /></li>)}
          </ul>
        </Card>
      )}
    </div>
  );
}
