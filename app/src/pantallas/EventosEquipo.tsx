import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { mensajeError } from "@/lib/errores";
import { Camara } from "~/componentes/Camara";
import { Icono } from "~/componentes/Icono";
import { useEquipo } from "~/lib/equipo-contexto";
import { accionesEvento, leerEvento, leerMisEventos, validarCredencial, type Lectura, type PersonaEvento } from "~/lib/eventos-equipo";
import { useCarga } from "~/lib/usar";
import { Aviso, Pantalla, Vacio } from "./ListasFuncion";

// Eventos en el teléfono (fase 6d): la puerta del evento (credenciales y llegadas) y los pagos por aprobar.

const fecha = (iso: string | null) => (iso ? new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso)) : "Sin fecha");
const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));
const pesos = (n: number | null) => `$${Number(n ?? 0).toLocaleString("es-MX")}`;
const vibrar = (ok: boolean) => Haptics.notification({ type: ok ? NotificationType.Success : NotificationType.Error }).catch(() => {});

export function EventosEquipo() {
  const { acceso } = useEquipo();
  const { datos, error } = useCarga(() => (acceso ? leerMisEventos(acceso) : Promise.resolve(null)), [acceso]);
  return (
    <Pantalla etiqueta="Equipo" obra="Eventos">
      {error && <p className="aviso error">{error}</p>}
      {!datos && !error && <div className="esqueleto" style={{ height: 160, borderRadius: 24 }} />}
      {datos?.length === 0 && <Vacio texto="No hay eventos próximos donde te toque la puerta o los cobros." />}
      {datos && datos.length > 0 && (
        <div className="tarjeta lista">
          {datos.map((e) => (
            <Link key={e.id} to={`/equipo/evento/${e.id}`} className="fila">
              <span className="crece"><b>{e.titulo}</b><span className="suave" style={{ display: "block", fontSize: 12 }}>{[fecha(e.cuando), e.obra ?? "DARF", e.lugar].filter(Boolean).join(" · ")}</span></span>
              <Icono nombre="derecha" tamano={16} />
            </Link>
          ))}
        </div>
      )}
      <p className="suave" style={{ fontSize: 12, textAlign: "center", margin: 0 }}>Crear y editar eventos se hace en la web.</p>
    </Pantalla>
  );
}

export function EventoEquipo() {
  const { eid = "" } = useParams();
  const { acceso } = useEquipo();
  const [vuelta, setVuelta] = useState(0);
  const { datos, error } = useCarga(() => (acceso ? leerEvento(acceso, eid) : Promise.resolve(null)), [acceso, eid, vuelta]);
  const [escaner, setEscaner] = useState(false);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [vista, setVista] = useState<"todos" | "faltan" | "pagos">("todos");

  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState !== "hidden") setVuelta((v) => v + 1); }, 30000);
    return () => clearInterval(t);
  }, []);

  const correr = async (clave: string, accion: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setOcupado(clave);
    const { error: e } = await accion();
    setOcupado("");
    setAviso(e ? mensajeError(e) : ok); void vibrar(!e);
    setTimeout(() => setAviso(""), 3000);
    setVuelta((v) => v + 1);
  };

  const e = datos?.evento;
  const personas = datos?.personas ?? [];
  const llegaron = personas.filter((p) => p.llegada_at).length;
  const porPagar = personas.filter((p) => p.orden_status === "pendiente");
  const lista = vista === "faltan" ? personas.filter((p) => !p.llegada_at) : vista === "pagos" ? porPagar : personas;

  return (
    <Pantalla etiqueta={e ? `Evento · ${fecha(e.cuando)}` : "Evento"} obra={e?.titulo ?? "Evento"}>
      {error && <p className="aviso error">{error}</p>}
      {!datos && !error && <div className="esqueleto" style={{ height: 200, borderRadius: 24 }} />}
      {datos === null && !error && acceso && <Vacio texto="No encontramos este evento." />}
      {e && !e.puede.puerta && !e.puede.cobros && <Vacio texto="No te toca la puerta ni los cobros de este evento." />}
      {e && (e.puede.puerta || e.puede.cobros) && (
        <>
          <div className="tarjeta" style={{ padding: 16, display: "flex", gap: 16, alignItems: "center" }}>
            <span style={{ flex: 1 }}><b style={{ display: "block", fontSize: 26, fontWeight: 900 }}>{llegaron} <span className="suave" style={{ fontSize: 15, fontWeight: 600 }}>de {personas.length}</span></b><span className="suave" style={{ fontSize: 12 }}>llegaron{e.cupo ? ` · cupo ${e.cupo}` : ""}</span></span>
            {e.puede.editar && (
              <button className="pildora" disabled={!!ocupado} style={{ border: "1px solid var(--linea)", background: e.abierto ? "#14532d" : "var(--tarjeta)", color: e.abierto ? "#bbf7d0" : "var(--texto)", cursor: "pointer" }}
                onClick={() => void correr("abrir", () => accionesEvento.abrir(e.id, !e.abierto), e.abierto ? "Registro cerrado." : "Registro abierto.")}>
                {e.abierto ? "Registro abierto" : "Registro cerrado"}
              </button>
            )}
          </div>

          {e.puede.puerta && e.tipo !== "en_linea" && (
            <button className="boton acento" style={{ minHeight: 56, fontSize: 16 }} onClick={() => setEscaner(true)}><Icono nombre="qr" tamano={20} />Escanear credencial</button>
          )}

          <div className="segmentos" role="tablist">
            <button role="tab" aria-selected={vista === "todos"} onClick={() => setVista("todos")}>Todos {personas.length}</button>
            <button role="tab" aria-selected={vista === "faltan"} onClick={() => setVista("faltan")}>Faltan {personas.length - llegaron}</button>
            {e.puede.cobros && <button role="tab" aria-selected={vista === "pagos"} onClick={() => setVista("pagos")}>Pagos {porPagar.length}</button>}
          </div>

          {lista.length === 0 && <Vacio texto={vista === "pagos" ? "No hay pagos por aprobar." : vista === "faltan" ? "Ya llegaron todos." : "Nadie ha apartado lugar todavía."} />}
          {lista.length > 0 && (
            <div className="tarjeta lista">
              {lista.map((p) => <FilaPersona key={p.user_id} p={p} puerta={e.puede.puerta} cobros={e.puede.cobros} ocupado={ocupado}
                llegada={(on) => void correr(`l-${p.user_id}`, () => accionesEvento.llegada(e.id, p.user_id, on), on ? `${p.nombre} llegó.` : "Llegada quitada.")}
                pago={(si) => {
                  if (!p.orden_id) return;
                  if (!window.confirm(si ? `¿Aprobar el pago de ${p.nombre} por ${pesos(p.orden_monto)}? Confirma antes que lo recibiste.` : "¿Rechazar este apartado? Se libera su lugar.")) return;
                  void correr(`p-${p.user_id}`, () => accionesEvento.pago(p.orden_id!, si), si ? "Pago aprobado." : "Apartado rechazado.");
                }} />)}
            </div>
          )}
        </>
      )}
      {aviso && <Aviso texto={aviso} />}
      {escaner && e && <EscanerEvento eid={e.id} cerrar={() => { setEscaner(false); setVuelta((v) => v + 1); }} />}
    </Pantalla>
  );
}

function FilaPersona({ p, puerta, cobros, ocupado, llegada, pago }: {
  p: PersonaEvento; puerta: boolean; cobros: boolean; ocupado: string; llegada: (on: boolean) => void; pago: (si: boolean) => void;
}) {
  return (
    <div className="fila" style={{ gap: 10, alignItems: "flex-start", flexWrap: "wrap", cursor: "default" }}>
      <span className="crece" style={{ minWidth: 0 }}>
        <b>{p.nombre || "Sin nombre"}</b>
        <span className="suave" style={{ display: "block", fontSize: 12 }}>
          {[p.numero ? `#${p.numero}` : null, p.llegada_at ? `Llegó ${hora(p.llegada_at)}` : null,
            p.orden_status === "aprobado" && Number(p.orden_monto) > 0 ? `Pagado ${pesos(p.orden_monto)}` : null,
            p.orden_status === "pendiente" ? `Por pagar ${pesos(p.orden_monto)} · ${p.orden_codigo}` : null].filter(Boolean).join(" · ") || "Apartó lugar"}
        </span>
      </span>
      {puerta && (
        <button className={p.llegada_at ? "boton contorno" : "boton principal"} style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }} disabled={ocupado === `l-${p.user_id}`}
          onClick={() => llegada(!p.llegada_at)}>{p.llegada_at ? "Quitar llegada" : "Llegó"}</button>
      )}
      {cobros && p.orden_status === "pendiente" && (
        <span style={{ display: "flex", gap: 6, width: "100%" }}>
          <button className="boton contorno" style={{ flex: 1, minHeight: 36, fontSize: 12 }} disabled={ocupado === `p-${p.user_id}`} onClick={() => pago(false)}>Rechazar</button>
          <button className="boton" style={{ flex: 2, minHeight: 36, fontSize: 12, background: "#22c55e", color: "#052e16" }} disabled={ocupado === `p-${p.user_id}`} onClick={() => pago(true)}>Aprobar pago</button>
        </span>
      )}
    </div>
  );
}

const COLOR: Record<Lectura["tono"], string> = { ok: "#14532d", neutro: "#5a4313", error: "#5a1a22" };

function EscanerEvento({ eid, cerrar }: { eid: string; cerrar: () => void }) {
  const [res, setRes] = useState<Lectura | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [camaraError, setCamaraError] = useState("");
  const leer = useCallback(async (code: string) => {
    setOcupado(true);
    const r = await validarCredencial(eid, code.trim());
    setOcupado(false);
    setRes(r); void vibrar(r.pasa);
  }, [eid]);
  const boton = { background: "rgba(0,0,0,0.6)", color: "#ffffff", border: "none" };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 80, background: "#050506", color: "#ffffff", overflow: "hidden" }}>
      <Camara busy={ocupado} onCode={leer} onError={setCamaraError} />
      <div style={{ position: "absolute", top: "calc(var(--arriba) + 8px)", left: 16, right: 16, display: "flex", gap: 10, alignItems: "center", zIndex: 2 }}>
        <button aria-label="Cerrar" onClick={cerrar} style={{ ...boton, width: 44, height: 44, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="x" tamano={20} grosor={2} /></button>
        <span style={{ ...boton, flex: 1, minHeight: 44, borderRadius: 22, fontSize: 13, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>Credencial, gafete o pase</span>
      </div>
      {camaraError && !res && <p style={{ position: "absolute", top: "38%", left: 24, right: 24, textAlign: "center", fontSize: 14, lineHeight: 1.5, zIndex: 2 }}>{camaraError}</p>}
      {res && (
        <div role="status" style={{ position: "absolute", left: 12, right: 12, bottom: "calc(var(--abajo) + 12px)", zIndex: 3, borderRadius: 24, padding: 20, background: COLOR[res.tono], display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            {res.foto && <img src={res.foto} alt="" style={{ width: 64, height: 64, borderRadius: 32, objectFit: "cover", border: "2px solid rgba(255,255,255,0.5)" }} />}
            <span>
              <p style={{ margin: 0, fontSize: 21, fontWeight: 900 }}>{res.titulo}</p>
              {res.nombre && <p style={{ margin: "2px 0 0", fontSize: 17 }}>{res.nombre}</p>}
            </span>
          </div>
          {res.detalle && <p style={{ margin: 0, fontSize: 13, opacity: 0.9 }}>{res.detalle}</p>}
          <button onClick={() => setRes(null)} style={{ marginTop: 6, minHeight: 44, borderRadius: 22, border: "none", background: "rgba(255,255,255,0.92)", color: "#050506", fontWeight: 800, fontSize: 15 }}>Escanear otro</button>
        </div>
      )}
    </div>
  );
}
