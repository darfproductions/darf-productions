import { Volver } from "~/componentes/Volver";
import { useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { cuando } from "@/lib/panel-home-rules";
import { ESTADO_SOLICITUD, TIPO_SOLICITUD, horaMx, montoValido, resumenSolicitud, type MemberRequest, type RequestEstado, type RequestTipo } from "@/lib/request-rules";
import { mesNombre, pesos } from "@/lib/member-rules";
import { TIPO_JUNTA, espacioPid, separarJuntas } from "@/lib/team-rules";
import { Icono } from "~/componentes/Icono";
import {
  atenderNota, comentar, enteradoEquipo, firmarEquipo, leerEspacio, leerSolicitudesElenco, revisarSolicitud, type Material, type Nota,
} from "~/lib/equipo-espacio";
import { firmar } from "~/lib/mi-obra";
import { useSesion } from "~/lib/sesion";
import { abrir, useCarga } from "~/lib/usar";
import { Aviso, Vacio } from "~/pantallas/ListasFuncion";
import { NuevaJunta, NuevaNota, NuevoArchivo, NuevoAviso } from "~/componentes/EscribirEquipo";

// Mi equipo (/equipo/espacio/:id, id = obra o "general") y Solicitudes del elenco (/equipo/solicitudes/:pid).

const fecha = (iso: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" }).format(new Date(iso));

// "2026-12-14" → "14 dic 2026" (la fecha del pago viene sin hora; se lee como día, no como instante).
const diaPago = (d: string) => {
  const [y, m, dd] = d.slice(0, 10).split("-").map(Number);
  if (!y || !m || !dd) return d;
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, dd))).replace(/\./g, "");
};

export function Marco({ etiqueta, titulo, children }: { etiqueta: string; titulo: string; children: ReactNode }) {
  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 14, paddingBottom: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Volver a="/equipo" className="circulo" etiqueta="Atrás" />
          <div style={{ minWidth: 0 }}>
            <span className="etiqueta">{etiqueta}</span>
            <h1 className="titulo-seccion" style={{ margin: 0, fontSize: 24, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titulo}</h1>
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}

export function useAviso() {
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const correr = async (clave: string, fn: () => Promise<void>, ok: string, listo?: () => void) => {
    setOcupado(clave);
    try { await fn(); setAviso(ok); listo?.(); } catch (e) { setAviso(e instanceof Error ? e.message : "No se pudo."); } finally { setOcupado(null); setTimeout(() => setAviso(null), 2600); }
  };
  const avisar = (m: string) => { setAviso(m); setTimeout(() => setAviso(null), 2600); };
  return { aviso, ocupado, correr, avisar };
}

// ── Mi equipo ───────────────────────────────────────────────────────────────────────────────
export function EspacioEquipo() {
  const { id = "general" } = useParams();
  const pid = espacioPid(id);
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? "";
  const [v, setV] = useState(0);
  const { datos: d, error } = useCarga(() => leerEspacio(pid, uid), [pid, uid, v]);
  const { aviso, ocupado, correr, avisar } = useAviso();
  const recargar = () => setV((x) => x + 1);
  const [ver, setVer] = useState<"notas" | "juntas" | "avisos" | "materiales">("notas");
  // Quien gestiona el equipo (Dirección) escribe desde aquí: notas, juntas y llamados, y avisos.
  const [escribir, setEscribir] = useState<null | "nota" | "junta" | "llamado" | "aviso" | "archivo">(null);

  if (!d) return <Marco etiqueta="Mi equipo" titulo="Equipo">{error ? <Vacio texto="No se pudo cargar." /> : <div className="esqueleto" style={{ height: 240, borderRadius: 20 }} />}</Marco>;
  if (!d.yo && !d.gestiona) return <Marco etiqueta="Mi equipo" titulo={d.nombre}><Vacio texto="No eres parte del equipo de esta producción." /></Marco>;

  const pend = d.notas.filter((n) => !n.atendida_at).length;
  const sinLeer = d.avisos.filter((a) => !a.leido).length;
  const { proximas, pasadas } = separarJuntas(d.juntas);
  const abrirMaterial = (m: Material) => (m.url ? abrir(m.url) : m.archivo_path ? firmarEquipo(m.archivo_path).then(abrir) : Promise.resolve());

  return (
    <Marco etiqueta="Mi equipo" titulo={d.nombre}>
      {d.yo?.roles?.length ? <span className="suave" style={{ fontSize: 13 }}>Tu rol: {d.yo.roles.join(", ")}</span> : null}
      <div role="tablist" className="segmentos">
        <button role="tab" aria-selected={ver === "notas"} onClick={() => { setVer("notas"); setEscribir(null); }}>Notas{pend ? ` ${pend}` : ""}</button>
        <button role="tab" aria-selected={ver === "juntas"} onClick={() => { setVer("juntas"); setEscribir(null); }}>Juntas</button>
        <button role="tab" aria-selected={ver === "avisos"} onClick={() => { setVer("avisos"); setEscribir(null); }}>Avisos{sinLeer ? ` ${sinLeer}` : ""}</button>
        <button role="tab" aria-selected={ver === "materiales"} onClick={() => { setVer("materiales"); setEscribir(null); }}>Archivos</button>
      </div>

      {d.gestiona && !escribir && (
        <div style={{ display: "flex", gap: 8 }}>
          {ver === "notas" && <button className="boton principal" style={{ flex: 1 }} onClick={() => setEscribir("nota")}><Icono nombre="mas" tamano={18} />Nueva nota</button>}
          {ver === "juntas" && <>
            <button className="boton principal" style={{ flex: 1 }} onClick={() => setEscribir("junta")}><Icono nombre="mas" tamano={18} />Junta</button>
            <button className="boton contorno" style={{ flex: 1 }} onClick={() => setEscribir("llamado")}><Icono nombre="mas" tamano={18} />Llamado</button>
          </>}
          {ver === "avisos" && <button className="boton principal" style={{ flex: 1 }} onClick={() => setEscribir("aviso")}><Icono nombre="mas" tamano={18} />Nuevo aviso</button>}
          {ver === "materiales" && <button className="boton principal" style={{ flex: 1 }} onClick={() => setEscribir("archivo")}><Icono nombre="mas" tamano={18} />Subir archivo</button>}
        </div>
      )}
      {escribir && (() => {
        const comun = { pid, gente: d.gente, roles: d.roles, conElenco: d.conElenco, cancelar: () => setEscribir(null), listo: (m: string) => { setEscribir(null); avisar(m); recargar(); } };
        return escribir === "nota" ? <NuevaNota {...comun} gente={d.gente.filter((g) => g.equipo !== "elenco")} /> : escribir === "aviso" ? <NuevoAviso {...comun} /> : escribir === "archivo" ? <NuevoArchivo {...comun} /> : <NuevaJunta key={escribir} {...comun} tipoInicial={escribir} />;
      })()}

      {ver === "notas" && (d.notas.length === 0 ? <Vacio texto={d.gestiona ? "Aún no hay notas de dirección. Escribe la primera." : "No tienes notas de dirección."} /> : d.notas.map((n) => <NotaCard key={n.id} n={n} ocupado={ocupado === n.id} atender={(r, deshacer) => correr(n.id, () => atenderNota(n.id, r, deshacer), deshacer ? "Nota pendiente otra vez." : "Nota atendida.", recargar)} />))}

      {ver === "juntas" && (d.juntas.length === 0 ? <Vacio texto="No hay juntas." /> : [...proximas, ...pasadas].map((j) => (
        <div key={j.id} className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
            <b style={{ flex: 1 }}>{TIPO_JUNTA[j.tipo] ?? j.tipo}: {j.titulo}</b>
            <span className="suave" style={{ fontSize: 12 }}>{j.estado === "realizada" ? "Realizada" : "Programada"}</span>
          </div>
          <span className="suave" style={{ fontSize: 13 }}>{cuando(j.inicia)}{j.lugar ? ` · ${j.lugar}` : ""}</span>
          {j.agenda && <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-line" }}><b>Agenda:</b> {j.agenda}</p>}
          {j.resumen && <p className="suave" style={{ margin: 0, fontSize: 14, whiteSpace: "pre-line" }}><b>Resumen:</b> {j.resumen}</p>}
          {(j.acuerdos ?? []).map((a, k) => <p key={k} style={{ margin: 0, fontSize: 13 }}>· {a.texto}{a.responsable ? ` — ${a.responsable}` : ""}{a.fecha ? ` (${a.fecha})` : ""}</p>)}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {j.enlace && j.estado === "programada" && <button className="boton principal" style={{ minHeight: 38, fontSize: 12, padding: "0 14px" }} onClick={() => abrir(j.enlace!)}>Entrar a la videollamada</button>}
            {j.transcript_path && <button className="boton contorno" style={{ minHeight: 38, fontSize: 12, padding: "0 14px" }} onClick={() => firmarEquipo(j.transcript_path!).then(abrir)}>Transcript</button>}
            {j.grabacion_url && <button className="boton contorno" style={{ minHeight: 38, fontSize: 12, padding: "0 14px" }} onClick={() => abrir(j.grabacion_url!)}>Grabación</button>}
          </div>
          {j.transcript_texto && <details><summary style={{ fontWeight: 700, cursor: "pointer", fontSize: 13 }}>Ver transcript</summary><p className="suave" style={{ fontSize: 12, whiteSpace: "pre-line", maxHeight: 320, overflow: "auto" }}>{j.transcript_texto}</p></details>}
        </div>
      )))}

      {ver === "avisos" && (d.avisos.length === 0 ? <Vacio texto="No hay avisos." /> : d.avisos.map((a) => (
        <div key={a.id} className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 6, borderColor: a.importante && !a.leido ? "#fbbf24" : undefined }}>
          <b>{a.titulo}</b>
          <span className="suave" style={{ fontSize: 12 }}>{fecha(a.created_at)}</span>
          <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-line" }}>{a.cuerpo}</p>
          {a.leido ? <span style={{ fontSize: 12, color: "#4ade80", fontWeight: 700 }}>Enterado</span>
            : d.yo && <button className="boton contorno" style={{ alignSelf: "flex-start", minHeight: 36, fontSize: 12, padding: "0 14px" }} disabled={ocupado === a.id} onClick={() => correr(a.id, () => enteradoEquipo(a.id, uid), "Marcado como leído.", recargar)}>Enterado</button>}
        </div>
      )))}

      {ver === "materiales" && (d.materiales.length === 0 ? <Vacio texto="No hay archivos del equipo." /> : d.materiales.map((m) => (
        <MaterialCard key={m.id} m={m} subio={d.nombres.get(m.created_by ?? "") ?? "el equipo"} comentarios={d.comentarios.filter((c) => c.material_id === m.id)}
          abrir={() => void abrirMaterial(m)} ocupado={ocupado === m.id} comentar={(t) => correr(m.id, () => comentar(m.id, t), "Comentario enviado.", recargar)} />
      )))}
      {aviso && <Aviso texto={aviso} />}
    </Marco>
  );
}

function NotaCard({ n, ocupado, atender }: { n: Nota; ocupado: boolean; atender: (respuesta: string | null, deshacer?: boolean) => void }) {
  const [r, setR] = useState("");
  const urgente = n.prioridad === "urgente" && !n.atendida_at;
  return (
    <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, borderColor: urgente ? "#ff8fa3" : undefined }}>
      <span className="suave" style={{ fontSize: 12 }}>{n.contexto ? `${n.contexto} · ` : ""}{fecha(n.created_at)}{urgente && <b style={{ color: "#ff8fa3", marginLeft: 8 }}>URGENTE</b>}</span>
      <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-line" }}>{n.cuerpo}</p>
      {n.atendida_at ? (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, color: "#4ade80", fontWeight: 700 }}>Atendida {fecha(n.atendida_at)}{n.respuesta ? ` — “${n.respuesta}”` : ""}</span>
          <button className="boton texto" style={{ minHeight: 32, fontSize: 12 }} disabled={ocupado} onClick={() => atender(null, true)}>Marcar pendiente</button>
        </div>
      ) : (
        <>
          <input value={r} onChange={(e) => setR(e.target.value)} maxLength={2000} placeholder="Respuesta (opcional)" aria-label="Respuesta"
            style={{ height: 44, borderRadius: 12, border: "1px solid var(--linea)", background: "var(--fondo)", color: "var(--texto)", padding: "0 12px", fontFamily: "inherit", fontSize: 15 }} />
          <button className="boton principal" style={{ alignSelf: "flex-start", minHeight: 40, fontSize: 12, padding: "0 16px" }} disabled={ocupado} onClick={() => atender(r.trim() || null)}>Marcar atendida</button>
        </>
      )}
    </div>
  );
}

function MaterialCard({ m, subio, comentarios, abrir: abrirlo, ocupado, comentar }: { m: Material; subio: string; comentarios: { id: string; autor: string; cuerpo: string; created_at: string }[]; abrir: () => void; ocupado: boolean; comentar: (t: string) => void }) {
  const [t, setT] = useState("");
  return (
    <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
      <button onClick={abrirlo} style={{ background: "none", border: "none", padding: 0, textAlign: "left", color: "var(--texto)", cursor: "pointer", display: "flex", gap: 10, alignItems: "center" }}>
        <Icono nombre="documento" tamano={20} color="var(--acento)" />
        <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <b style={{ fontSize: 14 }}>{m.titulo}</b>
          <span className="suave" style={{ fontSize: 12 }}>{m.carpeta ? `${m.carpeta} · ` : ""}Subió {subio}{m.descripcion ? ` · ${m.descripcion}` : ""}</span>
        </span>
        <Icono nombre="externo" tamano={16} color="var(--suave)" />
      </button>
      {comentarios.map((c) => <p key={c.id} className="suave" style={{ margin: 0, fontSize: 13 }}><b style={{ color: "var(--texto)" }}>{c.autor}:</b> {c.cuerpo}</p>)}
      <form onSubmit={(e) => { e.preventDefault(); if (t.trim()) { comentar(t.trim()); setT(""); } }} style={{ display: "flex", gap: 8 }}>
        <input value={t} onChange={(e) => setT(e.target.value)} placeholder="Comentar" aria-label="Comentar"
          style={{ flex: 1, minWidth: 0, height: 40, borderRadius: 12, border: "1px solid var(--linea)", background: "var(--fondo)", color: "var(--texto)", padding: "0 12px", fontFamily: "inherit", fontSize: 15 }} />
        <button className="boton contorno" style={{ minHeight: 40, fontSize: 12, padding: "0 14px" }} disabled={ocupado || !t.trim()}>Enviar</button>
      </form>
    </div>
  );
}

// ── Solicitudes del elenco ──────────────────────────────────────────────────────────────────
const QUE_PASA: Record<string, string> = {
  falta: "Al aprobar, los ensayos quedan como falta justificada.",
  llegada: "Al aprobar, la hora que pidió es su hora de entrada (con la tolerancia de la obra).",
  pago: "Al aprobar, el pago se registra en sus mensualidades con este monto.",
  documento: "Al aprobar, el documento queda como recibido en su expediente.",
  otro: "",
};
const TONO: Record<RequestEstado, { fondo: string; texto: string }> = {
  pendiente: { fondo: "rgba(245,158,11,0.15)", texto: "#fbbf24" },
  aprobada: { fondo: "rgba(34,197,94,0.15)", texto: "#4ade80" },
  rechazada: { fondo: "rgba(229,68,90,0.18)", texto: "#ff8fa3" },
  cancelada: { fondo: "var(--linea)", texto: "var(--suave)" },
};

export function SolicitudesElenco() {
  const { pid = "" } = useParams();
  const [v, setV] = useState(0);
  const { datos: d, error } = useCarga(() => leerSolicitudesElenco(pid), [pid, v]);
  const [estado, setEstado] = useState<RequestEstado | "todas">("pendiente");
  const [tipo, setTipo] = useState<RequestTipo | null>(null);
  const { aviso, ocupado, correr } = useAviso();
  if (!d) return <Marco etiqueta="Solicitudes del elenco" titulo="Obra">{error ? <Vacio texto="No se pudo cargar." /> : <div className="esqueleto" style={{ height: 240, borderRadius: 20 }} />}</Marco>;
  const lista = d.solicitudes.filter((r) => (estado === "todas" || r.estado === estado) && (!tipo || r.tipo === tipo));
  const pendientes = d.solicitudes.filter((r) => r.estado === "pendiente").length;
  return (
    <Marco etiqueta="Solicitudes del elenco" titulo={d.obra}>
      <div role="tablist" className="segmentos">
        {([["pendiente", `Por revisar${pendientes ? ` ${pendientes}` : ""}`], ["aprobada", "Aprobadas"], ["rechazada", "Rechazadas"], ["todas", "Todas"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={estado === k} onClick={() => setEstado(k)}>{l}</button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, overflowX: "auto" }}>
        {([null, ...Object.keys(TIPO_SOLICITUD)] as (RequestTipo | null)[]).map((t) => (
          <button key={t ?? "todos"} className="pildora" aria-pressed={tipo === t} onClick={() => setTipo(t)}
            style={{ border: "1px solid var(--linea)", whiteSpace: "nowrap", background: tipo === t ? "var(--texto)" : "transparent", color: tipo === t ? "var(--fondo)" : "var(--texto)" }}>
            {t ? TIPO_SOLICITUD[t].corto : "Todos"}
          </button>
        ))}
      </div>
      {lista.length === 0 ? <Vacio texto={estado === "pendiente" ? "No hay solicitudes por revisar." : "No hay solicitudes con este filtro."} /> : lista.map((r) => (
        <SolicitudCard key={r.id} r={r} persona={d.nombres.get(r.user_id) ?? "Integrante"} ocupado={ocupado === r.id}
          revisar={(aprobar, resp, monto) => correr(r.id, () => revisarSolicitud(r.id, aprobar, resp, monto), aprobar ? "Aprobada." : "Rechazada.", () => setV((x) => x + 1))} />
      ))}
      {aviso && <Aviso texto={aviso} />}
    </Marco>
  );
}

export function SolicitudCard({ r, persona, ocupado, revisar }: { r: MemberRequest; persona: string; ocupado: boolean; revisar: (aprobar: boolean, respuesta: string | null, monto: number | null) => void }) {
  const [resp, setResp] = useState("");
  const [monto, setMonto] = useState(r.monto != null ? String(r.monto) : "");
  const [err, setErr] = useState("");
  const nota = r.tipo === "documento" && !r.doc_type_id ? "Es un documento fuera de la lista: al aprobar solo queda registrado." : QUE_PASA[r.tipo];
  const decidir = (aprobar: boolean) => {
    setErr("");
    if (!aprobar && !resp.trim()) return setErr("Escribe por qué se rechaza; el integrante lo verá.");
    let m: number | null = null;
    if (aprobar && r.tipo === "pago") { m = montoValido(monto); if (!m) return setErr("Revisa el monto a registrar."); }
    revisar(aprobar, resp.trim() || null, m);
  };
  return (
    <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ flex: 1, display: "flex", flexDirection: "column" }}>
          <b style={{ fontSize: 15 }}>{persona}</b>
          <span className="suave" style={{ fontSize: 13 }}>{r.tipo === "pago" && (r.concepto as string | null) === "extra" ? `Ya pagué: ${(r as { cobro_concepto?: string }).cobro_concepto ?? "otro pago"}` : resumenSolicitud(r, mesNombre)}</span>
        </span>
        <span className="pildora" style={{ background: TONO[r.estado].fondo, color: TONO[r.estado].texto }}>{ESTADO_SOLICITUD[r.estado].label}</span>
      </div>
      <span className="suave" style={{ fontSize: 12 }}>{fecha(r.created_at)}{r.monto ? ` · ${pesos(r.monto)}` : ""}{r.tipo === "pago" && r.metodo ? ` · ${r.metodo}` : ""}{r.tipo === "pago" && r.fecha_pago ? ` · pagó el ${diaPago(r.fecha_pago)}` : ""}{r.llegada_hora ? ` · llega ${horaMx(r.llegada_hora)}` : ""}</span>
      {r.ensayos.length > 0 && <span style={{ fontSize: 13 }}>{r.ensayos.map((e) => `${e.titulo} (${cuando(e.inicia)})`).join(" · ")}</span>}
      {r.motivo && <p style={{ margin: 0, fontSize: 14, whiteSpace: "pre-line" }}>{r.motivo}</p>}
      {r.respuesta && <p className="suave" style={{ margin: 0, fontSize: 13 }}><b>Respuesta:</b> {r.respuesta}</p>}
      {r.archivo_path && <button className="boton contorno" style={{ alignSelf: "flex-start", minHeight: 36, fontSize: 12, padding: "0 14px" }} onClick={() => firmar("expedientes", r.archivo_path!).then(abrir)}>Ver archivo</button>}
      {r.estado === "pendiente" && (
        <div style={{ borderTop: "1px solid var(--linea)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
          {r.tipo === "pago" && <label className="campo">Monto a registrar<input inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>}
          <label className="campo">Respuesta (obligatoria si rechazas)<textarea value={resp} onChange={(e) => setResp(e.target.value)} maxLength={1000} style={{ minHeight: 70 }} /></label>
          {nota && <span className="suave" style={{ fontSize: 12 }}>{nota}</span>}
          {err && <span style={{ fontSize: 13, color: "#ff8fa3" }}>{err}</span>}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="boton" style={{ flex: 1, background: "#22c55e", color: "#052e16" }} disabled={ocupado} onClick={() => decidir(true)}>Aprobar</button>
            <button className="boton contorno" style={{ flex: 1, borderColor: "#ff8fa3", color: "#ff8fa3" }} disabled={ocupado} onClick={() => decidir(false)}>Rechazar</button>
          </div>
        </div>
      )}
    </div>
  );
}

