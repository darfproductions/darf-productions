import { marcarAtrasConBoton } from "~/lib/transicion";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { hayAnterior } from "~/componentes/Volver";
import { isoMx } from "@/lib/dates";
import {
  INSCRIPCION_LABEL, MES_LABEL, NIVEL_INCIDENCIA, TIPO_INCIDENCIA, adeudo, cuentaAdvertencias, docAplica, docsPendientes, edad,
  estadoCuotas, estadoInscripcion, mesNombre, pendientesTexto, pesos, semaforo, textoVencimiento,
} from "@/lib/member-rules";
import { METODOS, conceptoPago } from "@/lib/pago-rules";
import { TIPO_LUGAR, etiquetaProximo, hitosPendientes, proximoEvento, textoHito } from "@/lib/portal-rules";
import { ASISTENCIA, fechaEnsayo, type Rehearsal } from "@/lib/rehearsal-rules";
import { asistenciaPct } from "@/lib/rubric-rules";
import {
  ESTADO_SOLICITUD, horaMx, llegadaIso, montoValido, periodoDeMes, puedeAvisarFalta, puedeAvisarLlegada, resumenSolicitud, textoLimite, textoLlegada,
  type MemberRequest,
} from "@/lib/request-rules";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { useEquipo } from "~/lib/equipo-contexto";
import {
  ACEPTA_EXPEDIENTE, bajarBoleta, bajarEstadoCuenta, bajarRecibo, cancelarSolicitud, leerEvaluaciones, confirmarVoy, enviarSolicitud, escribir, firmar, guardarDocumento, leerMiObra, marcarLeido,
  accionInscripcion, accionesYaPague, pedirFalta, pedirLlegada, subirExpediente, type MiObraDatos, yaPague,
} from "~/lib/mi-obra";
import { nombreDe, useSesion } from "~/lib/sesion";
import { abrir, useCarga } from "~/lib/usar";
import { Fila, Titulo } from "~/pantallas/Cuenta";
import { Aviso, Hoja, Vacio } from "~/pantallas/ListasFuncion";
import { ESTADO_COBRO, faltaCobro, misCobros, puedeYaPague, type MetodoCobro, type MiCobro } from "~/lib/cobros";

// Pestaña "Mi obra": el portal del integrante (elenco, taller, equipo de una obra) dentro de la app.
// /mi-obra/:pid muestra Hoy (lo que sigue, con Voy / Voy tarde / No puedo ir), los avisos y los atajos;
// cada atajo abre su sección con ?ver= (documentos, pagos, ensayos, materiales, pedir, obra, avisos).

type Ver = "documentos" | "pagos" | "ensayos" | "materiales" | "pedir" | "obra" | "avisos" | "evaluaciones";
const TITULOS: Record<Ver, string> = {
  documentos: "Mis documentos", pagos: "Mis pagos", ensayos: "Ensayos y llamados", materiales: "Materiales",
  pedir: "Pedir o avisar", obra: "La obra", avisos: "Avisos", evaluaciones: "Mis evaluaciones",
};
type Forma = { tipo: "falta" | "llegada"; rid: string } | { tipo: "documento" | "pago" | "otro" } | { tipo: "mensaje"; para: string; nombre: string }
  | { tipo: "ya_pague"; concepto: "mensualidad" | "inscripcion" | "extra"; periodo: string | null; monto: number; que: string; cobro?: string; metodos?: MetodoCobro[] };

const TONOS = {
  verde: { fondo: "rgba(34,197,94,0.15)", texto: "#4ade80" },
  ambar: { fondo: "rgba(245,158,11,0.15)", texto: "#fbbf24" },
  rojo: { fondo: "rgba(229,68,90,0.18)", texto: "#ff8fa3" },
  azul: { fondo: "rgba(96,165,250,0.15)", texto: "#93c5fd" },
  gris: { fondo: "var(--linea-2, var(--linea))", texto: "var(--suave)" },
} as const;
type Tono = keyof typeof TONOS;
const Pild = ({ t, tono }: { t: string; tono: Tono }) => <span className="pildora" style={{ background: TONOS[tono].fondo, color: TONOS[tono].texto, flexShrink: 0 }}>{t}</span>;
const TONO_MES: Record<string, Tono> = { pagado: "verde", beca: "verde", parcial: "ambar", pendiente: "ambar", vencido: "rojo", futuro: "gris" };
const TONO_SOL: Record<string, Tono> = { pendiente: "ambar", aprobada: "verde", rechazada: "rojo", cancelada: "gris" };
const TONO_ASIS = (e: string): Tono => (e === "presente" ? "verde" : e === "retardo" || e === "justificada" ? "ambar" : e === "falta" ? "rojo" : "gris");

const fechaCorta = (iso: string) => new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));
const fechaLimite = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "America/Mexico_City" });
const fechaDia = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" });

/** /mi-obra: si solo hay una obra, entra directo a su portal; si hay varias, las lista (LoMio). */
export function MiObraInicio({ lista }: { lista: ReactNode }) {
  const { obras } = useEquipo();
  if (obras.length === 1) return <Navigate to={`/mi-obra/${obras[0].production_id}`} replace />;
  return <>{lista}</>;
}

export function MiObra() {
  const { pid = "" } = useParams();
  const [sp, setSp] = useSearchParams();
  const ver = (sp.get("ver") as Ver | null) ?? null;
  const { sesion, cargando: cargandoSesion } = useSesion();
  const { obras } = useEquipo();
  const navegar = useNavigate();
  const uid = sesion?.user.id ?? null;
  const [vuelta, setVuelta] = useState(0);
  const { datos: d, cargando, error } = useCarga(() => (uid ? leerMiObra(pid, uid) : Promise.resolve(null)), [uid, pid, vuelta]);
  const { datos: cobrosDatos } = useCarga(() => (uid ? misCobros(pid) : Promise.resolve([])), [uid, pid, vuelta]);
  const cobros: MiCobro[] = cobrosDatos ?? [];
  const { datos: evals } = useCarga(() => (uid ? leerEvaluaciones(pid, uid).catch(() => []) : Promise.resolve([])), [uid, pid]);
  const [forma, setForma] = useState<Forma | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const recargar = () => setVuelta((v) => v + 1);
  const avisar = (t: string) => { setAviso(t); setTimeout(() => setAviso(null), 2600); };
  const accion = async (clave: string, fn: () => Promise<void>, ok: string) => {
    setOcupado(clave);
    try { await fn(); avisar(ok); recargar(); } catch (e) { avisar(e instanceof Error ? e.message : "No se pudo. Intenta de nuevo."); } finally { setOcupado(null); }
  };

  const c = useMemo(() => (d && uid ? calcular(d, uid) : null), [d, uid]);
  const debeCobros = cobros.filter((x) => x.estado === "pendiente" || x.estado === "vencido").reduce((s, x) => s + faltaCobro(x), 0);
  const conceptoDe = new Map(cobros.flatMap((x) => x.pagos.map((p) => [p.id, x.concepto] as const)));
  if (!cargandoSesion && !sesion) return <Navigate to="/acceso" replace />;
  const irA = (v: Ver | null) => setSp(v ? { ver: v } : {}, { replace: false });
  const { key } = useLocation();
  // Regresar vuelve literal a donde estabas; solo si se abrió directo (aviso, enlace) va a la lista de obras.
  const atras = () => (hayAnterior(key) ? (marcarAtrasConBoton(), navegar(-1)) : navegar(obras.length > 1 ? "/mi-obra" : "/mi-obra/todo", { replace: true }));

  if (!cargando && !error && uid && d === null) {
    return <Marco titulo="Mi obra" atras={atras}><Vacio texto="Ya no estás en esta obra o no existe." /></Marco>;
  }
  if (!d || !c) {
    return (
      <Marco titulo={ver ? TITULOS[ver] : "Mi obra"} atras={atras}>
        {error ? <Vacio texto="No se pudo cargar. Revisa tu conexión e intenta de nuevo." /> : <div className="esqueleto" style={{ height: 260, borderRadius: 22 }} />}
      </Marco>
    );
  }

  // Lo que se muestra del ensayo: si ya pedí falta o llegada, o los botones Voy / Voy tarde / No puedo ir.
  const acciones = (r: Rehearsal, grande: boolean) => {
    if (r.estado === "cancelado" || !c.activa) return null;
    if (r.sin_asistencia) return <p className="suave" style={{ margin: 0, fontSize: 12 }}>En este ensayo no se toma asistencia.</p>;
    const q = c.faltaDe(r.id);
    if (q && q.estado !== "rechazada") {
      const h = q.llegada_hora ? horaMx(q.llegada_hora) : "";
      const t = q.tipo === "llegada"
        ? (q.estado === "aprobada" ? `Llegada tarde aprobada: entras a las ${h}` : `Avisaste que llegas a las ${h} · esperando respuesta`)
        : (q.estado === "aprobada" ? "Falta justificada" : "Avisaste que no vas · esperando respuesta");
      return <p style={{ margin: 0, fontSize: 13, fontWeight: 800, color: TONOS.ambar.texto }}>{t}</p>;
    }
    const ahora = new Date();
    const empezo = new Date(r.inicia) <= ahora;
    const voy = d.confirmados.has(r.id);
    const futuro = new Date(r.inicia) > ahora;
    const permitido = futuro && puedeAvisarFalta(r.inicia, d.horasAviso, ahora);
    const alto = grande ? 46 : 38;
    const b = { minHeight: alto, fontSize: grande ? 13 : 12, padding: "0 12px" } as const;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
          {!empezo && (voy
            ? <button className="boton contorno" style={{ ...b, borderColor: TONOS.verde.texto, color: TONOS.verde.texto }} disabled={ocupado === r.id} onClick={() => accion(r.id, () => confirmarVoy(r.id, false), "Quitaste tu confirmación")}><Icono nombre="palomita" tamano={16} grosor={2.4} /> Voy</button>
            : <button className="boton principal" style={b} disabled={ocupado === r.id} onClick={() => accion(r.id, () => confirmarVoy(r.id, true), "Listo, confirmaste que vas")}>Voy</button>)}
          {futuro && puedeAvisarLlegada(r.inicia, ahora) && <button className="boton contorno" style={b} onClick={() => setForma({ tipo: "llegada", rid: r.id })}>Voy tarde</button>}
          {permitido && <button className="boton contorno" style={b} onClick={() => setForma({ tipo: "falta", rid: r.id })}>{q ? "Pedir otra vez" : "No puedo ir"}</button>}
        </div>
        {futuro && !permitido && <p className="suave" style={{ margin: 0, fontSize: 12 }}>{q ? "Tu solicitud fue rechazada." : `Las faltas se avisan ${textoLimite(d.horasAviso)}; para este ensayo ya pasó el límite.`}</p>}
      </div>
    );
  };

  const nombre = nombreDe(sesion) ?? "Integrante";
  const pdf = (clave: string, fn: () => Promise<void>) => {
    setOcupado(clave);
    fn().catch((e: unknown) => avisar(e instanceof Error ? e.message : "No se pudo preparar el PDF.")).finally(() => setOcupado(null));
  };
  const abrirArchivo = (bucket: "expedientes" | "materiales", path: string) =>
    firmar(bucket, path).then(abrir).catch((e: unknown) => avisar(e instanceof Error ? e.message : "No se pudo abrir."));

  let cuerpo: ReactNode;
  if (!ver) {
    const p = c.prox;
    cuerpo = (
      <>
        {d.alta?.baja_at && <Vacio texto={`Baja de esta producción desde el ${fechaDia(d.alta.baja_at)}.${d.alta.baja_motivo ? ` Motivo: ${d.alta.baja_motivo}.` : ""} Tu historial se conserva aquí.`} />}
        <div style={{ borderRadius: 22, padding: 16, background: "linear-gradient(160deg, #3a0d14, #1d0a0d)", border: "1px solid rgba(229,68,90,0.4)", color: "#ffffff", display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="pildora" style={{ background: "rgba(255,255,255,0.12)", color: "#ffffff" }}>{etiquetaProximo(p)}</span>
            {p && <span style={{ fontSize: 12, fontWeight: 600, color: "rgba(255,255,255,0.7)" }}>{fechaEnsayo(p.r.inicia, p.r.termina)}</span>}
          </div>
          {p ? (
            <>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 19, fontWeight: 900 }}>{p.r.titulo}</span>
                {p.r.lugar && <span style={{ fontSize: 13, fontWeight: 600, color: "rgba(255,255,255,0.75)" }}>{p.r.lugar}</span>}
                {p.r.notas && <span style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", whiteSpace: "pre-line" }}>{p.r.notas}</span>}
              </div>
              {acciones(p.r, true)}
            </>
          ) : <span style={{ fontSize: 14, color: "rgba(255,255,255,0.75)" }}>No tienes ensayos ni llamados próximos.</span>}
          <button onClick={() => navegar("/cuenta/credencial")} style={{ alignSelf: "flex-start", background: "none", border: "none", padding: 0, color: "#ffffff", fontSize: 12.5, fontWeight: 800, display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
            <Icono nombre="qr" tamano={18} /> Mi gafete para que me pasen lista
          </button>
        </div>

        {c.vigentes.length > 0 && (
          <div className="tarjeta" style={{ padding: 16, borderColor: TONOS.ambar.texto }}>
            <span style={{ fontWeight: 800 }}>Advertencias: {cuentaAdvertencias(c.vigentes)} de {d.limite}</span>
            {c.vigentes.map((i) => <p key={i.id} className="suave" style={{ margin: "6px 0 0", fontSize: 13 }}>{NIVEL_INCIDENCIA[i.nivel]?.label} · {TIPO_INCIDENCIA[i.tipo]} · {fechaDia(i.fecha)} · {i.descripcion}</p>)}
          </div>
        )}

        {d.comunicados.length > 0 && (
          <div className="tarjeta" style={{ padding: "14px 16px", display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="etiqueta">{c.sinLeer ? `Avisos · ${c.sinLeer} sin leer` : "Avisos"}</span>
              <button className="boton texto" style={{ minHeight: 32, fontSize: 12 }} onClick={() => irA("avisos")}>Ver todos</button>
            </div>
            {d.comunicados.slice(0, 2).map((a) => <AvisoObra key={a.id} a={a} ocupado={ocupado === a.id} enterado={() => accion(a.id, () => marcarLeido(a.id, uid!), "Marcado como leído")} />)}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <Atajo icono="documento" t="Mis documentos" s={c.falta.length ? (c.falta.length === 1 ? "Falta 1 cosa" : `Faltan ${c.falta.length} cosas`) : c.sem === "amarillo" ? "En revisión" : "Completo"} alerta={c.falta.length > 0} onClick={() => irA("documentos")} />
          <Atajo icono="wallet" t="Mis pagos" s={!c.conPagos && !cobros.length ? "Sin pagos" : (c.conPagos ? c.debeHoy : 0) + debeCobros > 0 ? `${pesos((c.conPagos ? c.debeHoy : 0) + debeCobros)} pendiente` : "Al corriente"} alerta={(c.conPagos && c.debeHoy > 0) || debeCobros > 0} onClick={() => irA("pagos")} />
          <Atajo icono="calendario" t="Ensayos" s={`${c.proximos.length} próximos`} onClick={() => irA("ensayos")} />
          {d.materiales.length > 0 && <Atajo icono="play" t="Materiales" s={`${d.materiales.length} ${d.materiales.length === 1 ? "archivo" : "archivos"}`} onClick={() => irA("materiales")} />}
          {c.activa && <Atajo icono="correo" t="Pedir o avisar" s={c.pendSol ? `${c.pendSol} por revisar` : "Faltas, documentos, pagos"} onClick={() => irA("pedir")} />}
          {(evals?.length ?? 0) > 0 && <Atajo icono="estrella" t="Mis evaluaciones" s={evals!.length === 1 ? "1 boleta" : `${evals!.length} boletas`} onClick={() => irA("evaluaciones")} />}
          <Atajo icono="mascara" t="La obra" s="Funciones, lugares, equipo" onClick={() => irA("obra")} />
        </div>
      </>
    );
  } else if (ver === "evaluaciones") {
    cuerpo = !evals?.length ? <Vacio texto="Todavía no hay evaluaciones publicadas." /> : evals.map((ev) => (
      <div key={ev.periodo.id} className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <span style={{ fontWeight: 900, fontSize: 16 }}>{ev.periodo.nombre}</span>
            {ev.promedio != null && <span className="suave" style={{ fontSize: 13 }}>Promedio {ev.promedio}</span>}
          </span>
          <button className="boton contorno" style={{ minHeight: 38, fontSize: 12, padding: "0 14px" }} disabled={ocupado === ev.periodo.id} onClick={() => pdf(ev.periodo.id, () => bajarBoleta(d.prod.nombre, nombre, ev))}>{ocupado === ev.periodo.id ? "Preparando…" : "Boleta PDF"}</button>
        </div>
        <div>
          {ev.filas.map((f) => (
            <div key={f.criterio} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderTop: "1px solid var(--linea)", fontSize: 14 }}>
              <span>{f.criterio}{f.maestros ? <span className="suave" style={{ fontSize: 12 }}> · promedio de {f.maestros} maestros</span> : null}</span>
              <span className="suave" style={{ textAlign: "right" }}>{[f.nivel, f.numero != null ? String(f.numero) : null].filter(Boolean).join(" · ") || "—"}</span>
            </div>
          ))}
        </div>
        {ev.extras && (
          <p className="suave" style={{ margin: 0, fontSize: 13 }}>
            Asistencia: {ev.extras.presentes} de {ev.extras.citados} ensayos · {ev.extras.retardos} retardos · {ev.extras.faltas} faltas
            {asistenciaPct(ev.extras) != null && ` · ${asistenciaPct(ev.extras)} %`}
            {ev.extras.incidencias.length > 0 && <span style={{ display: "block", color: TONOS.ambar.texto }}>{ev.extras.incidencias.length === 1 ? "1 llamada de atención" : `${ev.extras.incidencias.length} llamadas de atención`} en el periodo</span>}
          </p>
        )}
        {ev.comentario && <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-line" }}>“{ev.comentario}”</p>}
        {ev.extras?.notas.map((n, i) => <p key={i} className="suave" style={{ margin: 0, fontSize: 13, whiteSpace: "pre-line" }}><b>{n.maestro}{n.materias.length ? ` (${n.materias.join(", ")})` : ""}:</b> {n.comentario}</p>)}
      </div>
    ));
  } else if (ver === "avisos") {
    cuerpo = d.comunicados.length === 0 ? <Vacio texto="No hay avisos de la producción." /> : (
      <div className="tarjeta" style={{ padding: "4px 16px" }}>
        {d.comunicados.map((a) => <AvisoObra key={a.id} a={a} completo ocupado={ocupado === a.id} enterado={() => accion(a.id, () => marcarLeido(a.id, uid!), "Marcado como leído")} />)}
      </div>
    );
  } else if (ver === "documentos") {
    cuerpo = (
      <>
        {c.falta.length > 0 && <p className="suave" style={{ margin: 0, fontSize: 13 }}>Te falta: {c.falta.join(", ")}.</p>}
        {c.sem === "amarillo" && <p className="suave" style={{ margin: 0, fontSize: 13 }}>Tu expediente está completo; la producción lo revisará.</p>}
        <div className="tarjeta lista">
          <Fila icono="documento" texto="Mi expediente" ayuda="Datos personales, salud y emergencia" onClick={() => navegar("/cuenta/expediente")} />
        </div>
        {c.misDocs.length > 0 && <Titulo>Documentos que pide la obra</Titulo>}
        {c.misDocs.length > 0 && (
          <div className="tarjeta" style={{ padding: "0 14px" }}>
            {c.misDocs.map((t) => {
              const doc = d.docs.find((x) => x.doc_type_id === t.id);
              const estado: [string, Tono, NombreIcono] = doc?.entregado_at ? ["Entregado", "verde", "palomita"] : doc?.archivo_path ? ["Subido · en revisión", "azul", "reloj"] : [t.obligatorio ? "Falta subirlo" : "Opcional", t.obligatorio ? "ambar" : "gris", "documento"];
              return (
                <div key={t.id} style={{ minHeight: 62, padding: "10px 0", display: "flex", alignItems: "center", gap: 12, borderBottom: "1px solid var(--linea)" }}>
                  <span style={{ width: 34, height: 34, borderRadius: 17, background: TONOS[estado[1]].fondo, color: TONOS[estado[1]].texto, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icono nombre={estado[2]} tamano={18} grosor={2.2} /></span>
                  <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                    <span style={{ fontSize: 14, fontWeight: 700 }}>{t.nombre}</span>
                    <span className="suave" style={{ fontSize: 12 }}>{estado[0]}</span>
                    {doc?.archivo_path && <button className="liga" style={{ alignSelf: "flex-start", fontSize: 12, padding: 0 }} onClick={() => abrirArchivo("expedientes", doc.archivo_path!)}>Ver archivo</button>}
                  </div>
                  {c.activa && !doc?.entregado_at && <SubirDoc pid={pid} uid={uid!} tipo={t.id} hay={!!doc?.archivo_path} avisar={avisar} listo={recargar} />}
                </div>
              );
            })}
          </div>
        )}
        <p className="suave" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>PDF o foto. Solo la ve la producción de tu obra.</p>
      </>
    );
  } else if (ver === "pagos") {
  const recibosVista = () => (
    <>
        {c.recibos.length > 0 && <Titulo>Recibos</Titulo>}
        {c.recibos.length > 0 && (
          <div className="tarjeta" style={{ padding: "0 16px" }}>
            {c.recibos.map((p) => (
              <div key={p.id} style={{ minHeight: 56, padding: "8px 0", display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--linea)" }}>
                <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                  <span style={{ fontWeight: 700, fontSize: 14 }}>{(p.concepto as string) === "extra" ? conceptoDe.get(p.id) ?? "Otro pago" : conceptoPago(p)}</span>
                  <span className="suave" style={{ fontSize: 12 }}>{p.folio} · {METODOS[p.metodo] ?? p.metodo} · {fechaDia(p.fecha_pago ?? p.registrado_at)}</span>
                </span>
                <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
                  <span style={{ fontWeight: 900 }}>{pesos(p.monto)}</span>
                  <button className="liga" style={{ fontSize: 12, padding: 0 }} disabled={ocupado === p.id} onClick={() => pdf(p.id, () => bajarRecibo(p.id))}>{ocupado === p.id ? "Preparando…" : "Recibo PDF"}</button>
                </span>
              </div>
            ))}
          </div>
        )}
    </>
  );

    const acciones = accionesYaPague(c.meses, d.solicitudes);
    const listaCobros = cobros.length > 0 && (
      <>
        <Titulo>Otros pagos</Titulo>
        <div className="tarjeta" style={{ padding: "0 16px" }}>
          {cobros.map((x) => (
            <div key={x.id} style={{ minHeight: 56, padding: "8px 0", display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--linea)" }}>
              <span style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>{x.concepto}</span>
                <span className="suave" style={{ fontSize: 12 }}>
                  {x.pagado > 0 && x.pagado < x.monto ? `${pesos(x.pagado)} de ${pesos(x.monto)}` : pesos(x.monto)}
                  {x.fecha_limite && x.estado !== "pagado" && x.estado !== "perdonado" ? ` · vence el ${fechaLimite(x.fecha_limite)}` : ""}
                </span>
                {x.descripcion && <span className="suave" style={{ fontSize: 12, lineHeight: 1.4 }}>{x.descripcion}</span>}
              </span>
              {c.activa && puedeYaPague(x)
                ? <button className="boton acento" style={{ minHeight: 34, padding: "0 14px", fontSize: 11 }} onClick={() => setForma({ tipo: "ya_pague", concepto: "extra", periodo: null, monto: faltaCobro(x), que: x.concepto, cobro: x.id, metodos: x.metodos })}>Ya pagué</button>
                : <Pild t={x.estado === "por_confirmar" ? "En revisión" : ESTADO_COBRO[x.estado].t} tono={ESTADO_COBRO[x.estado].tono} />}
            </div>
          ))}
        </div>
      </>
    );
    cuerpo = !c.conPagos ? (cobros.length ? <>{listaCobros}{recibosVista()}</> : <Vacio texto="Esta obra no tiene cuotas para ti." />) : (
      <>
        <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 4 }}>
          <span className="etiqueta">{c.debeHoy + debeCobros > 0 ? "Pendiente hoy" : "Estás al corriente"}</span>
          <span style={{ fontSize: 30, fontWeight: 900, color: c.debeHoy + debeCobros > 0 ? TONOS.rojo.texto : undefined }}>{pesos(c.debeHoy + debeCobros)}</span>
          {c.cuota !== null && <span className="suave" style={{ fontSize: 13 }}>Mensualidad de {pesos(c.cuota)} · {textoVencimiento(d.fee!)}</span>}
          {d.terms.beca && <span className="suave" style={{ fontSize: 13 }}>Tienes beca.</span>}
          <button className="boton texto" disabled={ocupado === "estado"} onClick={() => pdf("estado", () => bajarEstadoCuenta(d, nombre))}>{ocupado === "estado" ? "Preparando…" : "Estado de cuenta (PDF)"}</button>
        </div>
        {d.academy && (d.academy.transferencia || d.academy.efectivo) && (
          <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            <span className="titulo-seccion" style={{ fontSize: 15 }}>Cómo pagar tu mensualidad</span>
            {d.academy.transferencia && <div><span className="etiqueta">Transferencia</span><p style={{ margin: "4px 0 0", fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line", userSelect: "text", WebkitUserSelect: "text" }}>{d.academy.transferencia}</p></div>}
            {d.academy.efectivo && <div><span className="etiqueta">Efectivo</span><p style={{ margin: "4px 0 0", fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>{d.academy.efectivo}</p></div>}
            <p className="suave" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>Cuando pagues, toca "Ya pagué" en el mes y la producción lo revisa.</p>
          </div>
        )}
        {c.insc && c.insc.estado !== "no_aplica" && (
          <div className="tarjeta" style={{ padding: "12px 16px", display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ flex: 1, fontWeight: 700 }}>Inscripción</span>
            {c.insc.debe > 0 && <span style={{ fontWeight: 800 }}>{pesos(c.insc.debe)}</span>}
            {c.activa && accionInscripcion(c.insc.estado, d.solicitudes)
              ? accionInscripcion(c.insc.estado, d.solicitudes) === "revision" ? <Pild t="En revisión" tono="ambar" />
                : <button className="boton acento" style={{ minHeight: 34, padding: "0 14px", fontSize: 11 }} onClick={() => setForma({ tipo: "ya_pague", concepto: "inscripcion", periodo: null, monto: Math.max(0, c.insc!.debe - c.insc!.pagado), que: "Inscripción" })}>Ya pagué</button>
              : <Pild t={INSCRIPCION_LABEL[c.insc.estado].label} tono={c.insc.estado === "pagado" || c.insc.estado === "exento" ? "verde" : "ambar"} />}
          </div>
        )}
        {listaCobros}
        <Titulo>Mensualidades</Titulo>
        <div className="tarjeta" style={{ padding: "0 16px" }}>
          {c.meses.map((m) => (
            <div key={m.periodo} style={{ minHeight: 52, display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--linea)" }}>
              <span style={{ flex: 1, fontWeight: 700, fontSize: 14 }}>{mesNombre(m.periodo)}</span>
              {m.debe > 0 && <span className="suave" style={{ fontSize: 13 }}>{m.pagado > 0 && m.pagado < m.debe ? `${pesos(m.pagado)} de ${pesos(m.debe)}` : pesos(m.debe)}</span>}
              {c.activa && acciones[m.periodo]
                ? acciones[m.periodo] === "revision" ? <Pild t="En revisión" tono="ambar" />
                  : <button className="boton acento" style={{ minHeight: 34, padding: "0 14px", fontSize: 11 }} onClick={() => setForma({ tipo: "ya_pague", concepto: "mensualidad", periodo: m.periodo, monto: Math.max(0, m.debe - m.pagado), que: `Mensualidad de ${mesNombre(m.periodo)}` })}>Ya pagué</button>
                : <Pild t={MES_LABEL[m.estado].label} tono={TONO_MES[m.estado] ?? "gris"} />}
            </div>
          ))}
        </div>
        {recibosVista()}
      </>
    );
  } else if (ver === "ensayos") {
    cuerpo = (
      <>
        {c.proximos.length === 0 ? <Vacio texto="No hay ensayos próximos." /> : c.proximos.map((r) => (
          <div key={r.id} className="tarjeta" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8, opacity: r.estado === "cancelado" ? 0.6 : 1 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontWeight: 800 }}>{r.titulo}{r.estado === "cancelado" ? " · cancelado" : ""}</span>
              <span className="suave" style={{ fontSize: 13 }}>{fechaEnsayo(r.inicia, r.termina)}{r.lugar ? ` · ${r.lugar}` : ""}</span>
              {r.notas && <span className="suave" style={{ fontSize: 13, whiteSpace: "pre-line" }}>{r.notas}</span>}
            </div>
            {acciones(r, false)}
          </div>
        ))}
        {c.pasados.length > 0 && <Titulo>Pasados · mi asistencia</Titulo>}
        {c.pasados.length > 0 && (
          <div className="tarjeta" style={{ padding: "0 16px" }}>
            {c.pasados.map((r) => {
              const a = d.asistencia.find((x) => x.rehearsal_id === r.id);
              return (
                <div key={r.id} style={{ minHeight: 54, padding: "8px 0", display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--linea)" }}>
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                    <span style={{ fontWeight: 700, fontSize: 14 }}>{r.titulo}</span>
                    <span className="suave" style={{ fontSize: 12 }}>{fechaCorta(r.inicia)}</span>
                  </span>
                  {r.estado === "cancelado" ? <Pild t="Cancelado" tono="gris" /> : r.sin_asistencia ? <Pild t="Sin lista" tono="gris" />
                    : a ? <Pild t={`${ASISTENCIA[a.estado]?.label ?? a.estado}${a.minutos_tarde ? ` · ${a.minutos_tarde} min` : ""}`} tono={TONO_ASIS(a.estado)} /> : <Pild t="Sin registro" tono="gris" />}
                </div>
              );
            })}
          </div>
        )}
      </>
    );
  } else if (ver === "materiales") {
    cuerpo = d.materiales.length === 0 ? <Vacio texto="Todavía no hay materiales para ti." /> : c.carpetas.map(([carpeta, xs]) => (
      <div key={carpeta || "_"} style={{ display: "flex", flexDirection: "column" }}>
        {carpeta && <Titulo>{carpeta}</Titulo>}
        <div className="tarjeta lista">
          {xs.map((m) => (
            <Fila key={m.id} icono={m.tipo === "pista" || m.tipo === "video" ? "play" : "documento"} texto={m.titulo} ayuda={[TIPO_MATERIAL[m.tipo] ?? "Archivo", m.descripcion].filter(Boolean).join(" · ")}
              onClick={() => (m.archivo_path ? abrirArchivo("materiales", m.archivo_path) : m.url ? abrir(m.url) : undefined)} />
          ))}
        </div>
      </div>
    ));
  } else if (ver === "pedir") {
    cuerpo = (
      <>
        {c.activa && (
          <div className="tarjeta lista">
            <Fila icono="reloj" texto="Avisar una falta" ayuda={`Se avisa ${textoLimite(d.horasAviso)}`} onClick={() => irA("ensayos")} />
            <Fila icono="documento" texto="Enviar un documento" ayuda="Acta, identificación, cartas, permisos" onClick={() => setForma({ tipo: "documento" })} />
            {c.conPagos && <Fila icono="tarjeta" texto="Ya pagué" ayuda="Avisa un pago de mensualidad o inscripción" onClick={() => setForma({ tipo: "pago" })} />}
            <Fila icono="correo" texto="Otra solicitud" ayuda="Becas, aclaraciones o cualquier otra cosa" onClick={() => setForma({ tipo: "otro" })} />
          </div>
        )}
        <Titulo>Mis solicitudes</Titulo>
        {d.solicitudes.length === 0 ? <Vacio texto="No has enviado solicitudes." /> : (
          <div className="tarjeta" style={{ padding: "0 16px" }}>
            {d.solicitudes.map((q) => <Solicitud key={q.id} q={q} ocupado={ocupado === q.id} cancelar={() => accion(q.id, () => cancelarSolicitud(q.id), "Solicitud cancelada")} ver={(p) => abrirArchivo("expedientes", p)} />)}
          </div>
        )}
      </>
    );
  } else {
    const o = d.obra;
    cuerpo = !o ? <Vacio texto="La producción todavía no publica la información de la obra." /> : (
      <>
        <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={{ fontSize: 20, fontWeight: 900 }}>{o.ficha.nombre}</span>
          {o.ficha.frase && <span className="suave" style={{ fontStyle: "italic" }}>{o.ficha.frase}</span>}
          {o.ficha.sinopsis && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>{o.ficha.sinopsis}</p>}
          <span className="suave" style={{ fontSize: 13 }}>{[o.ficha.temporada, o.ficha.venue, o.ficha.duracion].filter(Boolean).join(" · ")}</span>
        </div>
        {o.funciones.length > 0 && <Titulo>Funciones</Titulo>}
        {o.funciones.length > 0 && (
          <div className="tarjeta" style={{ padding: "0 16px" }}>
            {o.funciones.map((f) => (
              <div key={f.id} style={{ minHeight: 52, padding: "8px 0", display: "flex", flexDirection: "column", justifyContent: "center", borderBottom: "1px solid var(--linea)" }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>{fechaCorta(f.starts_at)}</span>
                <span className="suave" style={{ fontSize: 12 }}>{[f.venue, f.puertas_at ? `Puertas ${horaMx(f.puertas_at)}` : null].filter(Boolean).join(" · ")}</span>
              </div>
            ))}
          </div>
        )}
        {c.hitos.length > 0 && <Titulo>Lo que viene</Titulo>}
        {c.hitos.length > 0 && (
          <div className="tarjeta" style={{ padding: "0 16px" }}>
            {c.hitos.map((h, i) => (
              <div key={i} style={{ minHeight: 48, padding: "8px 0", display: "flex", gap: 10, alignItems: "center", borderBottom: "1px solid var(--linea)" }}>
                <span style={{ flex: 1, display: "flex", flexDirection: "column" }}><span style={{ fontWeight: 700, fontSize: 14 }}>{h.nombre}</span>{h.notas && <span className="suave" style={{ fontSize: 12 }}>{h.notas}</span>}</span>
                <span className="suave" style={{ fontSize: 12, fontWeight: 700 }}>{textoHito(h)}</span>
              </div>
            ))}
          </div>
        )}
        {o.lugares.length > 0 && <Titulo>Lugares</Titulo>}
        {o.lugares.length > 0 && (
          <div className="tarjeta lista">
            {o.lugares.map((l, i) => <Fila key={i} icono="mapa" texto={`${TIPO_LUGAR[l.tipo] ?? "Lugar"} · ${l.nombre}`} ayuda={[l.direccion, l.notas].filter(Boolean).join(" · ") || undefined} onClick={() => l.mapa_url ? abrir(l.mapa_url) : l.direccion ? abrir(`https://maps.google.com/?q=${encodeURIComponent(l.direccion)}`) : undefined} />)}
          </div>
        )}
        {c.activa && o.equipo.length > 0 && <Titulo>Equipo de la obra</Titulo>}
        {c.activa && o.equipo.length > 0 && (
          <div className="tarjeta lista">
            {o.equipo.map((e) => <Fila key={e.user_id} icono="correo" texto={e.nombre} ayuda={e.puesto ? `${e.puesto} · Escribir` : "Escribir"} onClick={() => setForma({ tipo: "mensaje", para: e.user_id, nombre: e.nombre })} />)}
          </div>
        )}
        {o.reparto.length > 0 && <Titulo>Reparto</Titulo>}
        {o.reparto.length > 0 && (
          <div className="tarjeta" style={{ padding: "0 16px" }}>
            {o.reparto.map((r, i) => (
              <div key={i} style={{ minHeight: 46, display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--linea)" }}>
                <span style={{ flex: 1, fontWeight: r.yo ? 900 : 700, fontSize: 14 }}>{r.nombre}{r.yo ? " (tú)" : ""}</span>
                {r.papel && <span className="suave" style={{ fontSize: 13 }}>{r.papel}</span>}
              </div>
            ))}
          </div>
        )}
        {d.cumples.length > 0 && <Titulo>Cumpleaños del mes</Titulo>}
        {d.cumples.length > 0 && (
          <div className="tarjeta" style={{ padding: "0 16px" }}>
            {d.cumples.map((x) => (
              <div key={x.user_id} style={{ minHeight: 46, display: "flex", alignItems: "center", gap: 10, borderBottom: "1px solid var(--linea)" }}>
                <Icono nombre="regalo" tamano={18} color="var(--acento)" />
                <span style={{ flex: 1, fontWeight: 700, fontSize: 14 }}>{x.nombre}</span>
                <span className="suave" style={{ fontSize: 13 }}>{x.dia}</span>
              </div>
            ))}
          </div>
        )}
        {o.preguntas.length > 0 && <Titulo>Preguntas frecuentes</Titulo>}
        {o.preguntas.map((q) => (
          <details key={q.id} className="tarjeta" style={{ padding: "12px 16px" }}>
            <summary style={{ fontWeight: 700, cursor: "pointer" }}>{q.pregunta}</summary>
            <p className="suave" style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-line" }}>{q.respuesta}</p>
          </details>
        ))}
      </>
    );
  }

  return (
    <Marco titulo={ver ? TITULOS[ver] : d.prod.nombre} sub={ver ? d.prod.nombre : d.prod.papeles.join(" · ") || "Integrante"} atras={atras}>
      {cuerpo}
      {forma && <FormaSolicitud forma={forma} d={d} pid={pid} uid={uid!} cerrar={() => setForma(null)} listo={(t) => { setForma(null); avisar(t); recargar(); }} />}
      {aviso && <Aviso texto={aviso} />}
    </Marco>
  );
}

const TIPO_MATERIAL: Record<string, string> = { partitura: "Partitura", pista: "Pista", libreto: "Libreto", coreografia: "Coreografía", video: "Video", otro: "Otro" };

/** Lo que se calcula de los datos (igual que la página de la web). */
function calcular(d: MiObraDatos, uid: string) {
  const ahora = new Date();
  const hoy = isoMx();
  const e = edad(d.person?.fecha_nacimiento ?? null);
  const ctx = { uid, esMenor: e !== null && e < 18, tipos: d.prod.tipos };
  const pend = docsPendientes(d.tipos, d.docs, ctx);
  // Los cobros extra (0202) no tienen mes: no cuentan en mensualidades ni inscripción.
  const cuotas = d.pagos.filter((p) => p.concepto !== ("extra" as string));
  const meses = d.fee ? estadoCuotas(d.fee, d.terms, cuotas, ahora, d.alta) : [];
  const insc = d.fee ? estadoInscripcion(d.fee, d.terms, cuotas) : null;
  const faltaDe = (rid: string): MemberRequest | null => {
    const de = d.solicitudes.filter((q) => (q.tipo === "falta" || q.tipo === "llegada") && q.ensayos.some((x) => x.id === rid));
    return de.find((q) => q.estado === "pendiente" || q.estado === "aprobada") ?? de.find((q) => q.estado === "rechazada") ?? null;
  };
  const carpetas = new Map<string, MiObraDatos["materiales"]>();
  for (const m of d.materiales) carpetas.set(m.carpeta ?? "", [...(carpetas.get(m.carpeta ?? "") ?? []), m]);
  return {
    activa: !d.alta?.baja_at,
    misDocs: d.tipos.filter((t) => docAplica(t, ctx)),
    sem: semaforo(d.person, pend.length, d.member),
    falta: pendientesTexto(d.person, pend, d.member),
    vigentes: d.incidencias.filter((i) => !i.anulada_at),
    meses, insc,
    conPagos: !!d.fee && d.fee.cobrar !== false,
    cuota: d.fee && d.fee.cobrar !== false && !d.terms.beca ? Number(d.terms.cuota_especial ?? d.fee.monto) : null,
    debeHoy: adeudo(meses) + Math.max(0, (insc?.debe ?? 0) - (insc?.pagado ?? 0)),
    recibos: d.pagos.filter((p) => !p.anulado_at).slice().reverse(),
    prox: proximoEvento(d.ensayos, ahora),
    proximos: d.ensayos.filter((r) => isoMx(new Date(r.inicia)) >= hoy),
    pasados: d.ensayos.filter((r) => isoMx(new Date(r.inicia)) < hoy).reverse(),
    hitos: hitosPendientes(d.obra?.hitos ?? []),
    sinLeer: d.comunicados.filter((a) => !a.leido).length,
    pendSol: d.solicitudes.filter((q) => q.estado === "pendiente").length,
    faltaDe,
    carpetas: [...carpetas.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : a.localeCompare(b))),
  };
}

function Marco({ titulo, sub, atras, children }: { titulo: string; sub?: string; atras: () => void; children: ReactNode }) {
  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 14, paddingBottom: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button className="circulo" aria-label="Atrás" onClick={atras}><Icono nombre="atras" /></button>
          <div style={{ minWidth: 0 }}>
            {sub && <span className="etiqueta" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</span>}
            <h1 className="titulo-seccion" style={{ margin: 0, fontSize: 24, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titulo}</h1>
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}

function Atajo({ icono, t, s, alerta, onClick }: { icono: NombreIcono; t: string; s: string; alerta?: boolean; onClick: () => void }) {
  return (
    <button className="tarjeta" onClick={onClick} style={{ padding: 14, minHeight: 92, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6, textAlign: "left", color: "var(--texto)", cursor: "pointer" }}>
      <Icono nombre={icono} tamano={20} color="var(--acento)" />
      <span style={{ fontWeight: 800, fontSize: 14 }}>{t}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: alerta ? TONOS.rojo.texto : "var(--suave)" }}>{s}</span>
    </button>
  );
}

function AvisoObra({ a, completo, ocupado, enterado }: { a: MiObraDatos["comunicados"][number]; completo?: boolean; ocupado: boolean; enterado: () => void }) {
  return (
    <div style={{ padding: "12px 0", borderBottom: "1px solid var(--linea)", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {!a.leido && <span aria-label="Sin leer" style={{ width: 8, height: 8, borderRadius: 4, background: "var(--acento)", flexShrink: 0 }} />}
        <span style={{ flex: 1, fontWeight: 800, fontSize: 14 }}>{a.titulo}</span>
        {a.importante && <Pild t="Importante" tono="rojo" />}
      </div>
      <p className="suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-line", ...(completo ? {} : { display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }) }}>{a.cuerpo}</p>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span className="suave" style={{ fontSize: 11 }}>{fechaDia(a.created_at)}</span>
        {!a.leido && <button className="boton contorno" style={{ minHeight: 34, fontSize: 12, padding: "0 14px" }} disabled={ocupado} onClick={enterado}>Enterado</button>}
      </div>
    </div>
  );
}

function Solicitud({ q, ocupado, cancelar, ver }: { q: MemberRequest; ocupado: boolean; cancelar: () => void; ver: (p: string) => void }) {
  return (
    <div style={{ padding: "12px 0", borderBottom: "1px solid var(--linea)", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ flex: 1, fontWeight: 800, fontSize: 14 }}>{resumenSolicitud(q, mesNombre)}</span>
        <Pild t={ESTADO_SOLICITUD[q.estado].label} tono={TONO_SOL[q.estado]} />
      </div>
      <span className="suave" style={{ fontSize: 12 }}>{fechaDia(q.created_at)}{q.monto ? ` · ${pesos(q.monto)}` : ""}</span>
      {q.motivo && <p className="suave" style={{ margin: 0, fontSize: 13, whiteSpace: "pre-line" }}>{q.motivo}</p>}
      {q.respuesta && <p style={{ margin: 0, fontSize: 13 }}><b>Respuesta:</b> {q.respuesta}</p>}
      <div style={{ display: "flex", gap: 8 }}>
        {q.archivo_path && <button className="boton contorno" style={{ minHeight: 34, fontSize: 12, padding: "0 14px" }} onClick={() => ver(q.archivo_path!)}>Ver archivo</button>}
        {q.estado === "pendiente" && <button className="boton texto" style={{ minHeight: 34, fontSize: 12 }} disabled={ocupado} onClick={cancelar}>Cancelar solicitud</button>}
      </div>
    </div>
  );
}

function SubirDoc({ pid, uid, tipo, hay, avisar, listo }: { pid: string; uid: string; tipo: string; hay: boolean; avisar: (t: string) => void; listo: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const elegido = async (f: File | undefined) => {
    if (!f) return;
    setSubiendo(true);
    try {
      const path = await subirExpediente(pid, uid, "doc", f);
      await guardarDocumento(pid, uid, tipo, path);
      avisar("Documento subido");
      listo();
    } catch (e) { avisar(e instanceof Error ? e.message : "No se pudo subir."); } finally { setSubiendo(false); if (ref.current) ref.current.value = ""; }
  };
  return (
    <>
      <input ref={ref} type="file" accept={ACEPTA_EXPEDIENTE} hidden onChange={(e) => elegido(e.target.files?.[0])} />
      <button className={`boton ${hay ? "contorno" : "principal"}`} style={{ minHeight: 38, fontSize: 12, padding: "0 14px" }} disabled={subiendo} onClick={() => ref.current?.click()}>
        {subiendo ? "Subiendo…" : hay ? "Cambiar" : "Subir"}
      </button>
    </>
  );
}

function FormaSolicitud({ forma, d, pid, uid, cerrar, listo }: { forma: Forma; d: MiObraDatos; pid: string; uid: string; cerrar: () => void; listo: (t: string) => void }) {
  const [motivo, setMotivo] = useState("");
  const [hora, setHora] = useState("");
  const [monto, setMonto] = useState("");
  const [mes, setMes] = useState(isoMx().slice(0, 7));
  const [concepto, setConcepto] = useState<"mensualidad" | "inscripcion">("mensualidad");
  // En Academy solo se ofrecen los métodos que la producción escribió en academy_pago.
  const ambos = ["transferencia", "efectivo"] as const;
  const conTexto = ambos.filter((x) => !!d.academy?.[x]);
  const metodosYaPague = forma.tipo === "ya_pague" && forma.metodos?.length ? ambos.filter((x) => forma.metodos!.includes(x)) : conTexto.length ? conTexto : ambos;
  const [metodo, setMetodo] = useState<string>(forma.tipo === "ya_pague" && metodosYaPague.length === 1 ? metodosYaPague[0] : "transferencia");
  const [docType, setDocType] = useState("");
  const [docNombre, setDocNombre] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const r = "rid" in forma ? d.ensayos.find((x) => x.id === forma.rid) : undefined;
  const [fecha, setFecha] = useState(isoMx());
  const [monto2, setMonto2] = useState(forma.tipo === "ya_pague" && forma.monto > 0 ? String(forma.monto) : "");
  const titulo = forma.tipo === "ya_pague" ? "Ya pagué" : forma.tipo === "falta" ? "No puedo ir" : forma.tipo === "llegada" ? "Voy tarde" : forma.tipo === "documento" ? "Enviar un documento" : forma.tipo === "pago" ? "Ya pagué" : forma.tipo === "mensaje" ? `Escribir a ${forma.nombre}` : "Otra solicitud";

  const enviar = async () => {
    setError(null);
    const m = motivo.trim().slice(0, 1000);
    try {
      setEnviando(true);
      if (forma.tipo === "falta") {
        if (!m) throw new Error("Escribe la razón.");
        await pedirFalta(pid, [forma.rid], m);
      } else if (forma.tipo === "llegada") {
        const h = r ? llegadaIso(r.inicia, hora) : null;
        if (!h) throw new Error("Escribe a qué hora vas a llegar.");
        if (!m) throw new Error("Escribe la razón.");
        await pedirLlegada(pid, forma.rid, h, m);
      } else if (forma.tipo === "ya_pague") {
        const cuanto = montoValido(monto2);
        if (!cuanto) throw new Error("Escribe cuánto pagaste.");
        if (!fecha) throw new Error("Elige el día en que pagaste.");
        const efectivo = metodo === "efectivo";
        if (!efectivo && !archivo) throw new Error("Sube tu comprobante de la transferencia.");
        const path = !efectivo && archivo ? await subirExpediente(pid, uid, "solicitud", archivo) : null;
        await yaPague(pid, { concepto: forma.concepto, periodo: forma.periodo, monto: cuanto, metodo: efectivo ? "efectivo" : "transferencia", fecha, archivo: path, nota: m || null, cobro: forma.cobro ?? null });
        return listo("¡Listo! Avisamos a la producción. Te llega un aviso cuando lo aprueben.");
      } else if (forma.tipo === "mensaje") {
        if (!m) throw new Error("Escribe tu mensaje.");
        await escribir(pid, forma.para, m);
        return listo("Mensaje enviado. Te avisamos cuando te respondan.");
      } else {
        let path: string | null = null;
        let periodo: string | null = null;
        let cuanto: number | null = null;
        if (forma.tipo === "documento") {
          if (!archivo) throw new Error("Elige el archivo del documento.");
          if (!docType && !docNombre.trim()) throw new Error("Escribe el nombre del documento.");
        } else if (forma.tipo === "pago") {
          if (metodo !== "efectivo" && !archivo) throw new Error("Sube tu comprobante de la transferencia.");
          cuanto = montoValido(monto);
          if (!cuanto) throw new Error("Escribe el monto que pagaste.");
          if (concepto === "mensualidad") { periodo = periodoDeMes(mes); if (!periodo) throw new Error("Elige el mes que pagaste."); }
        } else if (!m) throw new Error("Escribe tu solicitud.");
        if (archivo) path = await subirExpediente(pid, uid, forma.tipo === "pago" ? "pago" : "solicitud", archivo);
        await enviarSolicitud(pid, { tipo: forma.tipo, motivo: m || null, archivo: path, docType: docType || null, docNombre: docNombre.trim().slice(0, 80) || null, concepto, periodo, monto: cuanto, metodo });
      }
      listo("Solicitud enviada. Te avisamos cuando la revisen.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo enviar.");
    } finally { setEnviando(false); }
  };

  return (
    <Hoja titulo={titulo} cerrar={cerrar}>
      {r && <p className="suave" style={{ margin: 0, fontSize: 13 }}>{r.titulo} · {fechaEnsayo(r.inicia, r.termina)}</p>}
      {forma.tipo === "llegada" && (
        <>
          <label className="campo">¿A qué hora llegas?<input type="time" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
          <p className="suave" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>{textoLlegada(r && hora ? llegadaIso(r.inicia, hora) : null, d.tolerancia)}</p>
        </>
      )}
      {forma.tipo === "ya_pague" && (
        <>
          <p className="suave" style={{ margin: 0, fontSize: 14 }}>{forma.que}</p>
          {metodosYaPague.length > 1 && (
            <div role="tablist" aria-label="Cómo pagaste" className="segmentos">
              <button role="tab" aria-selected={metodo !== "efectivo"} onClick={() => setMetodo("transferencia")}>Transferencia</button>
              <button role="tab" aria-selected={metodo === "efectivo"} onClick={() => setMetodo("efectivo")}>Efectivo</button>
            </div>
          )}
          {metodosYaPague.length === 1 && <p className="suave" style={{ margin: 0, fontSize: 13 }}>Pago por {metodosYaPague[0]}</p>}
          <label className="campo">Monto<input inputMode="decimal" value={monto2} onChange={(e) => setMonto2(e.target.value)} placeholder="$0" /></label>
          <label className="campo">¿Qué día pagaste?<input type="date" value={fecha} max={isoMx()} onChange={(e) => setFecha(e.target.value)} /></label>
          {metodo !== "efectivo" && (
            <label className="campo">Comprobante (PDF o foto)<input type="file" accept={ACEPTA_EXPEDIENTE} onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} /></label>
          )}
          {metodo === "efectivo" && <p className="suave" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>En efectivo no necesitas comprobante: la producción confirma que lo recibió.</p>}
        </>
      )}
      {forma.tipo === "documento" && (
        <label className="campo">¿Qué documento es?
          <select value={docType} onChange={(e) => setDocType(e.target.value)}>
            <option value="">Otro documento</option>
            {d.tipos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </label>
      )}
      {forma.tipo === "documento" && !docType && <label className="campo">Nombre del documento<input value={docNombre} onChange={(e) => setDocNombre(e.target.value)} maxLength={80} /></label>}
      {forma.tipo === "pago" && (
        <>
          <div role="tablist" className="segmentos">
            <button role="tab" aria-selected={concepto === "mensualidad"} onClick={() => setConcepto("mensualidad")}>Mensualidad</button>
            <button role="tab" aria-selected={concepto === "inscripcion"} onClick={() => setConcepto("inscripcion")}>Inscripción</button>
          </div>
          {concepto === "mensualidad" && <label className="campo">Mes que pagaste<input type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></label>}
          <label className="campo">Monto<input inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="$0" /></label>
          <label className="campo">Cómo pagaste
            <select value={metodo} onChange={(e) => setMetodo(e.target.value)}>{Object.entries(METODOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          </label>
        </>
      )}
      {(forma.tipo === "documento" || (forma.tipo === "pago" && metodo !== "efectivo")) && (
        <label className="campo">{forma.tipo === "pago" ? "Comprobante (PDF o foto)" : "Archivo (PDF o foto)"}
          <input type="file" accept={ACEPTA_EXPEDIENTE} onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
        </label>
      )}
      <label className="campo">{forma.tipo === "mensaje" ? "Tu mensaje" : forma.tipo === "documento" || forma.tipo === "pago" || forma.tipo === "ya_pague" ? "Nota (opcional)" : forma.tipo === "otro" ? "Tu solicitud" : "Razón"}
        <textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={1000} />
      </label>
      {error && <p className="aviso error" style={{ margin: 0 }}>{error}</p>}
      <button className="boton principal" disabled={enviando} onClick={enviar}>{enviando ? "Enviando…" : forma.tipo === "ya_pague" ? "Avisar que ya pagué" : "Enviar"}</button>
    </Hoja>
  );
}

/** Enlace a una sección del portal desde fuera (notificaciones). */
export const rutaMiObra = (pid: string, ver?: Ver) => `/mi-obra/${pid}${ver ? `?ver=${ver}` : ""}`;
