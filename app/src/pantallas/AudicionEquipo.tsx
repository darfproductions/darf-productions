import { Volver } from "~/componentes/Volver";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { dayStatus, mensajeAprobada, mensajeRegreso, type DayStatus } from "@/lib/audition-rules";
import { mensajeError } from "@/lib/errores";
import { ligaWhatsApp } from "@/lib/pago-rules";
import { Camara } from "~/componentes/Camara";
import { Icono } from "~/componentes/Icono";
import {
  accionesAud, enRevision, leerAudicion, leerFila, leerMisAudiciones, leerSolicitudes, puedeGestionar, puedeRecepcion,
  type AudEquipo, type DatosFila, type DeskRes, type FilaAud, type Solicitud,
} from "~/lib/audiciones-equipo";
import { env } from "~/lib/env";
import { useEquipo } from "~/lib/equipo-contexto";
import { abrir, abrirWeb } from "~/lib/usar";

// Audiciones en el teléfono (fase 6d): recepción del día (QR de llegada, quién está en escena y quién sigue,
// la fila y alta rápida) y la revisión de solicitudes. Calificar, votar y el cast se hacen en computadora o tablet.

type Vista = "recepcion" | "solicitudes";
type Hoja =
  | { tipo: "alta" }
  | { tipo: "regresar"; s: Solicitud }
  | { tipo: "aprobada"; s: Solicitud }
  | { tipo: "persona"; r: FilaAud; falto: boolean };

const vibrar = (ok: boolean) => Haptics.notification({ type: ok ? NotificationType.Success : NotificationType.Error }).catch(() => {});
const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));

const PILDORA: Record<DayStatus | "falto", { texto: (r: FilaAud) => string; fondo: string; color: string }> = {
  pendiente: { texto: () => "Por llegar", fondo: "var(--linea-2, var(--linea))", color: "var(--suave)" },
  llego: { texto: (r) => (r.checked_in_at ? `Llegó ${hora(r.checked_in_at)}` : "En fila"), fondo: "#5a4313", color: "#fde68a" },
  en_sala: { texto: () => "En sala", fondo: "#1e3a8a", color: "#dbeafe" },
  termino: { texto: () => "Terminó", fondo: "#14532d", color: "#bbf7d0" },
  no_cumple: { texto: () => "No cumple", fondo: "#5a1a22", color: "#fecdd3" },
  falto: { texto: () => "Faltó", fondo: "#5a1a22", color: "#fecdd3" },
};

const ESCANEO: Record<string, { titulo: string; fondo: string; ok: boolean }> = {
  ok: { titulo: "Registrado", fondo: "#14532d", ok: true },
  ya_registrado: { titulo: "Ya estaba registrado", fondo: "#5a4313", ok: false },
  no_admitido: { titulo: "No admitido", fondo: "#5a1a22", ok: false },
  no_encontrado: { titulo: "No se encontró", fondo: "#5a1a22", ok: false },
  no_callback: { titulo: "No está llamado a callback", fondo: "#5a1a22", ok: false },
  error: { titulo: "No se pudo registrar", fondo: "#5a1a22", ok: false },
};

const ESTADO_SOL: Record<string, { texto: string; fondo: string; color: string }> = {
  inscrito: { texto: "Nueva", fondo: "#3a3346", color: "#e9e3f5" },
  convocado: { texto: "Aprobada", fondo: "#1e3a8a", color: "#dbeafe" },
  en_espera: { texto: "En espera", fondo: "#5a4313", color: "#fde68a" },
  no_cumple: { texto: "No cumple", fondo: "#5a1a22", color: "#fecdd3" },
  callback: { texto: "Callback", fondo: "#581c87", color: "#f3e8ff" },
  seleccionado: { texto: "Seleccionado", fondo: "#14532d", color: "#bbf7d0" },
  no_seleccionado: { texto: "No seleccionado", fondo: "#2b2f3a", color: "#a1a1aa" },
  cancelado: { texto: "Cancelado", fondo: "#2b2f3a", color: "#a1a1aa" },
};

/** Lista de convocatorias (cuando hay más de una) o directo a la única. */
export function AudicionesEquipo() {
  const { acceso } = useEquipo();
  const navegar = useNavigate();
  const [lista, setLista] = useState<AudEquipo[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!acceso) return;
    leerMisAudiciones(acceso).then((l) => {
      if (l.length === 1) navegar(`/equipo/audicion/${l[0].id}`, { replace: true });
      else setLista(l);
    }).catch((e: Error) => setError(e.message));
  }, [acceso, navegar]);
  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Encabezado etiqueta="Equipo" titulo="Audiciones" />
        {error && <p className="aviso error">{error}</p>}
        {!lista && !error && <div className="esqueleto" style={{ height: 160, borderRadius: 24 }} />}
        {lista?.length === 0 && <Vacio texto="No hay convocatorias activas donde te toque la recepción." />}
        {lista && lista.length > 0 && (
          <div className="tarjeta lista">
            {lista.map((a) => (
              <Link key={a.id} to={`/equipo/audicion/${a.id}`} className="fila">
                <span className="crece"><b>{a.titulo}</b><span className="suave" style={{ display: "block", fontSize: 12 }}>{[a.obra, a.sede].filter(Boolean).join(" · ") || "Convocatoria general"}</span></span>
                <Icono nombre="derecha" tamano={16} />
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}

export function AudicionEquipo() {
  const { aid = "" } = useParams();
  const { acceso } = useEquipo();
  const [aud, setAud] = useState<AudEquipo | null>(null);
  const [fila, setFila] = useState<DatosFila | null>(null);
  const [sols, setSols] = useState<Solicitud[] | null>(null);
  const [error, setError] = useState("");
  const [vista, setVista] = useState<Vista>("recepcion");
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const [escaner, setEscaner] = useState(false);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const gestiona = !!acceso && !!aud && puedeGestionar(acceso, aud);
  const permitido = !acceso || !aud || puedeRecepcion(acceso, aud);

  const leer = useCallback(async () => {
    try {
      const a = await leerAudicion(aid);
      if (!a) { setError("No encontramos esta convocatoria."); return; }
      setAud(a);
      const [f, s] = await Promise.all([leerFila(a), acceso && puedeGestionar(acceso, a) ? leerSolicitudes(aid) : Promise.resolve(null)]);
      setFila(f); setSols(s); setError("");
    } catch (e) { setError(mensajeError(e as { message: string }, "No pudimos cargar la audición. Revisa tu conexión.")); }
  }, [aid, acceso]);

  useEffect(() => {
    setAud(null); setFila(null); setSols(null);
    void leer();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") void leer(); }, 30000);
    return () => clearInterval(t);
  }, [leer]);

  const mostrar = async (texto: string, ok = true) => {
    setAviso(texto); void vibrar(ok);
    setTimeout(() => setAviso(""), 3500);
    await leer();
  };

  const correr = async (accion: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setOcupado(true);
    const { error: e } = await accion();
    setOcupado(false);
    if (e) { await mostrar(mensajeError(e), false); return false; }
    await mostrar(ok);
    return true;
  };

  // La fila sin las solicitudes que aún no se aprueban (van en Solicitudes); si llegan, se registran igual.
  const filas = useMemo(() => (fila?.todos ?? []).filter((r) => !(r.estado === "inscrito" && !r.walk_in && !r.checked_in_at)), [fila]);
  const cuenta = useMemo(() => {
    const vivos = filas.filter((r) => !["cancelado", "no_cumple"].includes(r.estado) && !fila?.faltaron.has(r.id));
    return { llegaron: vivos.filter((r) => r.checked_in_at).length, total: vivos.length };
  }, [filas, fila]);
  const porRevisar = (sols ?? []).filter(enRevision);
  const completas = porRevisar.filter((s) => !s.regresada && s.faltan.length === 0).length;
  const enVivo = aud?.modalidad !== "en_linea";

  if (acceso && aud && !permitido) {
    return (
      <main className="pantalla"><div className="contenido">
        <Encabezado etiqueta="Audiciones" titulo={aud.titulo} />
        <p className="suave" style={{ marginTop: 16 }}>No te toca la recepción de esta convocatoria.</p>
      </div></main>
    );
  }

  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 16, paddingBottom: 40 }}>
        <Encabezado etiqueta={aud?.obra ? `Audiciones · ${aud.obra}` : "Audiciones"} titulo={aud?.titulo ?? "Audición"} />
        {error && <p className="aviso error">{error}</p>}
        {!fila && !error && <div className="esqueleto" style={{ height: 240, borderRadius: 24 }} />}

        {fila && gestiona && (
          <div className="segmentos" role="tablist">
            <button role="tab" aria-selected={vista === "recepcion"} onClick={() => setVista("recepcion")}>Recepción</button>
            <button role="tab" aria-selected={vista === "solicitudes"} onClick={() => setVista("solicitudes")}>Solicitudes {porRevisar.length || ""}</button>
          </div>
        )}

        {fila && aud && vista === "recepcion" && (
          <>
            {aud.fase === "callback" && <span className="pildora" style={{ alignSelf: "flex-start", background: "#581c87", color: "#f3e8ff" }}>Ronda de callback · solo los llamados</span>}
            <button className="boton acento" style={{ minHeight: 56, fontSize: 16 }} onClick={() => setEscaner(true)}>
              <Icono nombre="qr" tamano={20} />Escanear QR de llegada
            </button>

            {enVivo && (
              <div className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
                <div>
                  <span className="etiqueta">En escena</span>
                  <p style={{ margin: "4px 0 0", fontSize: 26, fontWeight: 900, letterSpacing: "-0.02em", lineHeight: 1.15 }}>
                    {fila.actual ? `${fila.actual.numero ? `${fila.actual.numero} · ` : ""}${fila.actual.nombre}` : "Nadie"}
                  </p>
                  <p className="suave" style={{ margin: "6px 0 0", fontSize: 14 }}>
                    {fila.sigue ? <>Sigue: <b style={{ color: "var(--texto)" }}>{fila.sigue.numero ? `${fila.sigue.numero} · ` : ""}{fila.sigue.nombre}</b></> : fila.esperan === 0 ? "Nadie esperando" : ""}
                    {` · ${fila.esperan} ${fila.esperan === 1 ? "espera" : "esperan"}`}
                  </p>
                </div>
                <button className="boton principal" style={{ minHeight: 56, fontSize: 18, fontWeight: 900, letterSpacing: "0.04em" }}
                  disabled={ocupado || (!fila.sigue && !fila.actual)}
                  onClick={() => void correr(() => accionesAud.siguiente(aud.id), fila.sigue ? `Pasa ${fila.sigue.nombre}.` : "Terminó la fila.")}>
                  {ocupado ? "Un momento…" : fila.sigue ? "SIGUIENTE" : fila.actual ? "TERMINAR (ya no hay más)" : "SIGUIENTE"}
                </button>
              </div>
            )}

            <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
              <h2 className="titulo-seccion" style={{ margin: 0, flex: 1 }}>Fila <span className="suave" style={{ fontSize: 14 }}>· {cuenta.llegaron} llegaron de {cuenta.total}</span></h2>
              <button className="liga" style={{ fontWeight: 800, fontSize: 14 }} onClick={() => setHoja({ tipo: "alta" })}>Alta rápida</button>
            </div>

            {filas.length === 0 && <Vacio texto="Todavía no hay nadie en la lista del día." />}
            {filas.length > 0 && (
              <div className="tarjeta lista">
                {filas.map((r) => {
                  const falto = !!fila.faltaron.has(r.id);
                  const st: DayStatus | "falto" = falto ? "falto" : r.id === aud.en_escena ? "en_sala" : dayStatus(r);
                  const p = PILDORA[st];
                  return (
                    <div key={r.id} className="fila" style={{ gap: 12 }}>
                      <span style={{ width: 40, height: 40, borderRadius: 12, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 15, background: "var(--linea-2, var(--linea))" }}>
                        {r.numero ?? "–"}
                      </span>
                      <span className="crece" style={{ minWidth: 0 }}>
                        <b style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.nombre}</b>
                        <span className="pildora" style={{ marginTop: 4, display: "inline-block", fontSize: 11, padding: "2px 8px", background: p.fondo, color: p.color }}>
                          {p.texto(r)}{r.es_menor ? " · menor" : ""}{r.walk_in ? " · alta rápida" : ""}
                        </span>
                      </span>
                      {st === "pendiente" && !aud.asumir_llegada && (
                        <button className="boton contorno" style={{ minHeight: 36, padding: "0 14px", fontSize: 13 }} disabled={ocupado}
                          onClick={() => void correr(() => accionesAud.checkin(aud.id, r.id), `${r.nombre} llegó.`)}>Llegó</button>
                      )}
                      {(st === "llego" || st === "falto" || (st === "pendiente" && aud.asumir_llegada) || st === "en_sala" || st === "termino") && (
                        <button className="circulo" aria-label={`Opciones de ${r.nombre}`} onClick={() => setHoja({ tipo: "persona", r, falto })}><Icono nombre="lista" tamano={16} /></button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            <p className="suave" style={{ fontSize: 12, textAlign: "center", margin: 0 }}>Calificar, votar y el cast se hacen en computadora o tablet.</p>
            <button className="boton texto" onClick={() => abrirWeb(`/panel/audiciones/${aud.id}/registro`)}>Abrir el día completo en la web <Icono nombre="externo" tamano={14} /></button>
          </>
        )}

        {sols && aud && vista === "solicitudes" && (
          <>
            {completas > 0 && (
              <button className="boton acento" disabled={ocupado}
                onClick={() => { if (window.confirm(`¿Aprobar ${completas} ${completas === 1 ? "solicitud completa" : "solicitudes completas"}? Pasan a la lista del día y les llega el aviso.`)) void correr(() => accionesAud.aprobarCompletas(aud.id), "Solicitudes completas aprobadas."); }}>
                Aprobar las {completas} completas
              </button>
            )}
            {porRevisar.length === 0 && <Vacio texto="No hay solicitudes por revisar." />}
            {porRevisar.map((s) => (
              <TarjetaSolicitud key={s.id} s={s} ocupado={ocupado}
                noCumple={() => { if (window.confirm(`¿${s.nombre} no cumple los requisitos?`)) void correr(() => accionesAud.noCumple(aud.id, s.id), "Marcada como no cumple."); }}
                regresar={() => setHoja({ tipo: "regresar", s })}
                aprobar={() => void (async () => { if (await correr(() => accionesAud.revisar(aud.id, s.id, "aprobar", null), "Aprobada: ya está en la lista y le llegó el aviso.")) setHoja({ tipo: "aprobada", s }); })()} />
            ))}
            <OtrasSolicitudes sols={(sols ?? []).filter((s) => !enRevision(s))} />
            <button className="boton texto" onClick={() => abrirWeb(`/panel/audiciones/${aud.id}/solicitudes`)}>Abrir solicitudes en la web <Icono nombre="externo" tamano={14} /></button>
          </>
        )}
      </div>

      {aviso && (
        <div role="status" style={{ position: "fixed", left: 16, right: 16, bottom: "calc(var(--abajo, 0px) + 20px)", zIndex: 70, padding: "14px 16px", borderRadius: 16, background: "var(--texto)", color: "var(--fondo)", fontWeight: 700, fontSize: 14, textAlign: "center" }}>
          {aviso}
        </div>
      )}

      {escaner && aud && <Escaner aid={aud.id} cerrar={() => { setEscaner(false); void leer(); }} />}

      {hoja && aud && (
        <HojaAud hoja={hoja} aud={aud} cerrar={() => setHoja(null)}
          listo={async (t) => { setHoja(null); await mostrar(t); }} />
      )}
    </main>
  );
}

function TarjetaSolicitud({ s, ocupado, noCumple, regresar, aprobar }: { s: Solicitud; ocupado: boolean; noCumple: () => void; regresar: () => void; aprobar: () => void }) {
  const est = s.regresada ? { texto: "Completar", fondo: "#5a4313", color: "#fde68a" } : ESTADO_SOL[s.estado] ?? ESTADO_SOL.inscrito;
  return (
    <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 12 }}>
        <Foto url={s.foto} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <p style={{ margin: 0, fontWeight: 800, flex: 1 }}>{s.nombre}</p>
            <span className="pildora" style={{ fontSize: 11, padding: "2px 8px", background: est.fondo, color: est.color }}>{est.texto}</span>
          </div>
          <p className="suave" style={{ margin: "2px 0 0", fontSize: 12 }}>{s.edad != null ? `${s.edad} años` : "Sin edad"}</p>
          {s.roles && <p className="suave" style={{ margin: "2px 0 0", fontSize: 12 }}>Para: {s.roles}</p>}
          {s.faltan.length > 0 && <p style={{ margin: "4px 0 0", fontSize: 12, fontWeight: 700, color: "#f59e0b" }}>Le falta: {s.faltan.join(", ")}</p>}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.3fr", gap: 6 }}>
        <button className="boton contorno" style={{ minHeight: 40, fontSize: 12 }} disabled={ocupado} onClick={noCumple}>No cumple</button>
        <button className="boton contorno" style={{ minHeight: 40, fontSize: 12 }} disabled={ocupado} onClick={regresar}>Regresar</button>
        <button className="boton" style={{ minHeight: 40, fontSize: 12, background: "#22c55e", color: "#052e16" }} disabled={ocupado} onClick={aprobar}>Aprobar</button>
      </div>
    </div>
  );
}

function OtrasSolicitudes({ sols }: { sols: Solicitud[] }) {
  if (!sols.length) return null;
  const n = (e: string) => sols.filter((s) => s.estado === e).length;
  const partes = (["convocado", "en_espera", "no_cumple", "callback", "seleccionado", "cancelado"] as const)
    .map((e) => [ESTADO_SOL[e].texto, n(e)] as const).filter(([, c]) => c > 0);
  return (
    <div className="tarjeta" style={{ padding: 16 }}>
      <span className="etiqueta">Ya revisadas</span>
      <p className="suave" style={{ margin: "6px 0 0", fontSize: 13 }}>{partes.map(([t, c]) => `${c} ${t.toLowerCase()}`).join(" · ")}</p>
    </div>
  );
}

function Foto({ url }: { url: string | null }) {
  const caja = { width: 64, height: 80, borderRadius: 12, flexShrink: 0, border: "1px solid var(--linea)", overflow: "hidden", background: "var(--linea-2, var(--linea))" } as const;
  if (!url) return <div style={{ ...caja, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--suave)" }}><Icono nombre="cuenta" /></div>;
  return <button onClick={() => void abrir(url)} aria-label="Ver foto" style={{ ...caja, padding: 0, cursor: "pointer" }}><img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /></button>;
}

/** Cámara de pantalla completa para el QR de inscripción; muestra el turno grande y sigue escaneando. */
function Escaner({ aid, cerrar }: { aid: string; cerrar: () => void }) {
  const [res, setRes] = useState<DeskRes | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [camaraError, setCamaraError] = useState("");
  const leerQr = useCallback(async (code: string) => {
    setOcupado(true);
    const { data, error } = await accionesAud.checkin(aid, code.trim());
    setOcupado(false);
    const r: DeskRes = error ? { result: "error", message: mensajeError(error) } : (data as DeskRes);
    setRes(r); void vibrar(ESCANEO[r.result]?.ok ?? false);
  }, [aid]);
  const v = res ? ESCANEO[res.result] ?? ESCANEO.error : null;
  const boton = { background: "rgba(0,0,0,0.6)", color: "#ffffff", border: "none" };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 80, background: "#050506", color: "#ffffff", overflow: "hidden" }}>
      <Camara busy={ocupado} onCode={leerQr} onError={setCamaraError} />
      <div style={{ position: "absolute", top: "calc(var(--arriba) + 8px)", left: 16, right: 16, display: "flex", gap: 10, alignItems: "center", zIndex: 2 }}>
        <button aria-label="Cerrar" onClick={cerrar} style={{ ...boton, width: 44, height: 44, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="x" tamano={20} grosor={2} /></button>
        <span style={{ ...boton, flex: 1, minHeight: 44, borderRadius: 22, fontSize: 13, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>QR de la inscripción</span>
      </div>
      {camaraError && !res && <p style={{ position: "absolute", top: "38%", left: 24, right: 24, textAlign: "center", fontSize: 14, lineHeight: 1.5, zIndex: 2 }}>{camaraError}</p>}
      {res && v && (
        <div role="status" style={{ position: "absolute", left: 12, right: 12, bottom: "calc(var(--abajo) + 12px)", zIndex: 3, borderRadius: 24, padding: 20, background: v.fondo, display: "flex", flexDirection: "column", gap: 6 }}>
          <p style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>{v.titulo}</p>
          {res.numero ? <p style={{ margin: 0, fontSize: 48, fontWeight: 900, lineHeight: 1 }}>Turno {res.numero}</p> : null}
          {res.nombre && <p style={{ margin: 0, fontSize: 17 }}>{res.nombre}{res.es_menor ? " · menor de edad" : ""}</p>}
          {res.personajes?.length ? <p style={{ margin: 0, fontSize: 13, opacity: 0.9 }}>Personaje: {res.personajes.join(", ")}</p> : null}
          {res.sin_aprobar && <p style={{ margin: "4px 0 0", padding: "6px 10px", borderRadius: 10, background: "rgba(0,0,0,0.3)", fontSize: 13, fontWeight: 700, color: "#fde68a" }}>Ojo: su solicitud no estaba aprobada. Ya quedó registrado.</p>}
          {res.message && <p style={{ margin: 0, fontSize: 14 }}>{res.message}</p>}
          <button onClick={() => setRes(null)} style={{ marginTop: 8, minHeight: 44, borderRadius: 22, border: "none", background: "rgba(255,255,255,0.92)", color: "#050506", fontWeight: 800, fontSize: 15 }}>Escanear otro</button>
        </div>
      )}
    </div>
  );
}

function HojaAud({ hoja, aud, cerrar, listo }: { hoja: Hoja; aud: AudEquipo; cerrar: () => void; listo: (t: string) => Promise<void> }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [nota, setNota] = useState("");
  const [alta, setAlta] = useState({ nombre: "", telefono: "", fecha_nacimiento: "", tutor_nombre: "", tutor_telefono: "" });

  const correr = async (accion: () => PromiseLike<{ error: { message: string } | null; data?: unknown }>, ok: string | ((d: unknown) => string)) => {
    setOcupado(true); setError("");
    const r = await accion();
    setOcupado(false);
    if (r.error) { setError(mensajeError(r.error)); return; }
    await listo(typeof ok === "string" ? ok : ok(r.data));
  };

  let titulo = "";
  let cuerpo: ReactNode = null;
  if (hoja.tipo === "alta") {
    const menor = (() => {
      if (!alta.fecha_nacimiento) return false;
      const n = new Date(`${alta.fecha_nacimiento}T12:00:00`), h = new Date();
      return h.getFullYear() - n.getFullYear() - (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate()) ? 1 : 0) < 18;
    })();
    const campo = (k: keyof typeof alta) => ({ value: alta[k], onChange: (e: { target: { value: string } }) => setAlta((x) => ({ ...x, [k]: e.target.value })) });
    titulo = "Alta rápida";
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>Para quien llegó sin inscribirse. Le damos número y entra a la fila.</p>
        <label className="campo">Nombre completo<input {...campo("nombre")} autoComplete="off" /></label>
        <label className="campo">WhatsApp (10 dígitos)<input {...campo("telefono")} inputMode="tel" /></label>
        <label className="campo">Fecha de nacimiento<input type="date" {...campo("fecha_nacimiento")} /></label>
        {menor && (
          <>
            <label className="campo">Nombre de mamá, papá o tutor<input {...campo("tutor_nombre")} /></label>
            <label className="campo">WhatsApp del tutor<input {...campo("tutor_telefono")} inputMode="tel" /></label>
          </>
        )}
        <button className="boton acento" disabled={ocupado || !alta.nombre.trim() || !alta.fecha_nacimiento}
          onClick={() => void correr(() => accionesAud.altaRapida(aud.id, alta), (d) => { const r = d as { numero: number; nombre: string }; return `${r.nombre} registrado con el número ${r.numero}.`; })}>
          {ocupado ? "Registrando…" : "Registrar y dar número"}
        </button>
      </>
    );
  } else if (hoja.tipo === "regresar") {
    const s = hoja.s;
    const wa = ligaWhatsApp(s.telefono, mensajeRegreso(s.nombre, aud.titulo, nota || "Revisa y completa tu inscripción.", `${env.siteUrl}/audiciones/${aud.id}`));
    titulo = "Regresar solicitud";
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>{s.nombre} recibe el aviso con tu nota para completar su inscripción.</p>
        {s.faltan.length > 0 && <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#f59e0b" }}>Le falta: {s.faltan.join(", ")}</p>}
        <label className="campo">Nota<input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} placeholder="Ej. Falta la foto de cuerpo completo" /></label>
        <button className="boton acento" disabled={ocupado}
          onClick={() => void correr(() => accionesAud.revisar(aud.id, s.id, "regresar", nota.trim() || null), "Regresada: le llegó el aviso con tu nota.")}>
          {ocupado ? "Un momento…" : "Regresar con nota"}
        </button>
        {wa && <button className="boton" style={{ background: "#25d366", color: "#062b16" }} onClick={() => void abrir(wa)}><Icono nombre="whatsapp" tamano={18} />Mandar también por WhatsApp</button>}
      </>
    );
  } else if (hoja.tipo === "aprobada") {
    const s = hoja.s;
    const wa = ligaWhatsApp(s.telefono, mensajeAprobada(s.nombre, aud.titulo, `${env.siteUrl}/cuenta`));
    titulo = "Solicitud aprobada";
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>{s.nombre} ya está en la lista para audicionar y le llegó el aviso. Si quieres, avísale también por WhatsApp.</p>
        {wa && <button className="boton" style={{ background: "#25d366", color: "#062b16" }} onClick={() => { void abrir(wa); cerrar(); }}><Icono nombre="whatsapp" tamano={18} />Avisar por WhatsApp</button>}
        <button className="boton texto" onClick={cerrar}>Listo</button>
      </>
    );
  } else if (hoja.tipo === "persona") {
    const { r, falto } = hoja;
    const st = dayStatus(r);
    titulo = `${r.numero ? `${r.numero} · ` : ""}${r.nombre}`;
    cuerpo = (
      <>
        {r.checked_in_at && <p className="suave" style={{ margin: 0 }}>Llegó a las {hora(r.checked_in_at)}{r.entered_at ? ` · entró ${hora(r.entered_at)}` : ""}{r.finished_at ? ` · terminó ${hora(r.finished_at)}` : ""}</p>}
        {st === "llego" && !falto && (
          <button className="boton contorno" disabled={ocupado} onClick={() => void correr(() => accionesAud.alFinal(aud.id, r.id), `${r.nombre} pasó al final de la fila.`)}>Mandar al final de la fila</button>
        )}
        {aud.asumir_llegada && !r.entered_at && (
          falto
            ? <button className="boton acento" disabled={ocupado} onClick={() => void correr(() => accionesAud.falto(aud.id, r.id, false), `${r.nombre} volvió a la fila.`)}>Sí vino</button>
            : <button className="boton contorno" style={{ color: "#ff8fa3", borderColor: "#ff8fa3" }} disabled={ocupado} onClick={() => void correr(() => accionesAud.falto(aud.id, r.id, true), `${r.nombre} salió de la fila.`)}>Faltó</button>
        )}
        {(st === "en_sala" || st === "termino") && (
          <button className="boton contorno" disabled={ocupado} onClick={() => void correr(() => accionesAud.deshacer(aud.id, r.id), "Se deshizo el último paso.")}>Deshacer el último paso</button>
        )}
      </>
    );
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <button aria-label="Cerrar" onClick={cerrar} style={{ position: "absolute", inset: 0, border: "none", background: "rgba(0,0,0,0.45)", cursor: "default" }} />
      <div style={{ position: "relative", background: "var(--fondo)", color: "var(--texto)", borderRadius: "24px 24px 0 0", borderTop: "1px solid var(--linea)", padding: "12px 20px calc(var(--abajo, 0px) + 24px)", display: "flex", flexDirection: "column", gap: 14, maxHeight: "85vh", overflowY: "auto" }}>
        <div style={{ width: 40, height: 5, borderRadius: 3, background: "var(--linea)", alignSelf: "center" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <h2 className="titulo-seccion" style={{ margin: 0, flex: 1 }}>{titulo}</h2>
          <button className="circulo" aria-label="Cerrar" onClick={cerrar}><Icono nombre="x" tamano={18} /></button>
        </div>
        {cuerpo}
        {error && <p className="aviso error" style={{ margin: 0 }}>{error}</p>}
      </div>
    </div>
  );
}

function Encabezado({ etiqueta, titulo }: { etiqueta: string; titulo: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <Volver a="/equipo" className="circulo" etiqueta="Volver a Equipo" />
      <div style={{ minWidth: 0 }}>
        <span className="etiqueta">{etiqueta}</span>
        <h1 className="titulo-seccion" style={{ margin: 0, fontSize: 24, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{titulo}</h1>
      </div>
    </div>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <div className="tarjeta" style={{ padding: 20 }}><p className="suave" style={{ margin: 0 }}>{texto}</p></div>;
}
