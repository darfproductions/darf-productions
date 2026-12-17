import { Volver } from "~/componentes/Volver";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { cuentaComoPendiente, ESTADOS_ENTREGA, mensajeEntrega, textoLimite, type EstadoEntrega } from "@/lib/beneficios-rules";
import { mensajeError } from "@/lib/errores";
import { ligaWhatsApp } from "@/lib/pago-rules";
import { can } from "@/lib/panel-nav";
import { Icono } from "~/componentes/Icono";
import { useEquipo } from "~/lib/equipo-contexto";
import { leerEntregas, leerFunciones, leerVip, marcarEntrega, sinAcentos, type Entrega, type FuncionLista } from "~/lib/listas-funcion";
import { abrir, useCarga } from "~/lib/usar";

// Lista VIP y entregas de beneficios de una función (fase 6d), para recibir a la gente en la puerta.

const fecha = (iso: string | null) => (iso ? new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso)) : "Sin fecha");
const cuando = (iso: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));

const TONO: Record<string, { fondo: string; color: string }> = {
  ok: { fondo: "#14532d", color: "#bbf7d0" },
  alerta: { fondo: "#5a4313", color: "#fde68a" },
  error: { fondo: "#5a1a22", color: "#fecdd3" },
  neutro: { fondo: "var(--linea-2, var(--linea))", color: "var(--suave)" },
};

function useFuncion(pid: string) {
  const base = useCarga(() => leerFunciones(pid), [pid]);
  const [fid, setFid] = useState("");
  useEffect(() => { if (base.datos && !fid) setFid(base.datos.inicial); }, [base.datos, fid]);
  return { base, fid, setFid };
}

export function ListaVip() {
  const { pid = "" } = useParams();
  const { acceso } = useEquipo();
  const { base, fid, setFid } = useFuncion(pid);
  const [vuelta, setVuelta] = useState(0);
  const lista = useCarga(() => (fid ? leerVip(fid) : Promise.resolve([])), [fid, vuelta]);
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState !== "hidden") setVuelta((v) => v + 1); }, 30000);
    return () => clearInterval(t);
  }, []);
  const ver = !acceso || can(acceso, pid, "ventas.ver") || can(acceso, pid, "puerta.validar");
  const personas = (lista.datos ?? []).filter((p) => !q || sinAcentos(`${p.comprador} ${p.telefono} ${p.codigo} ${p.lugares.join(" ")}`).includes(sinAcentos(q)));
  const lugares = (lista.datos ?? []).reduce((n, p) => n + p.lugares.length, 0);
  const entraron = (lista.datos ?? []).reduce((n, p) => n + p.entraron, 0);

  return (
    <Pantalla etiqueta="Lista VIP" obra={base.datos?.obra ?? "Obra"}>
      {!ver ? <Vacio texto="No tienes acceso a la lista VIP de esta obra." /> : (
        <>
          <Funciones funciones={base.datos?.funciones ?? []} fid={fid} setFid={setFid} />
          {lista.error && <p className="aviso error">{lista.error}</p>}
          {lista.datos && (
            <div className="tarjeta" style={{ padding: 16, display: "flex", gap: 16 }}>
              <Dato n={lista.datos.length} t="personas" /><Dato n={lugares} t="lugares" /><Dato n={entraron} t="ya entraron" />
            </div>
          )}
          <Buscar q={q} setQ={setQ} />
          {lista.datos && personas.length === 0 && <Vacio texto={lista.datos.length ? "Nadie coincide con la búsqueda." : "No hay lugares VIP pagados en esta función."} />}
          {personas.length > 0 && (
            <div className="tarjeta lista">
              {personas.map((p) => {
                const todos = p.entraron >= p.lugares.length;
                const tono = p.entraron ? (todos ? TONO.ok : TONO.alerta) : TONO.neutro;
                return (
                  <div key={p.codigo} className="fila" style={{ gap: 12, alignItems: "flex-start" }}>
                    <span className="crece" style={{ minWidth: 0 }}>
                      <b>{p.comprador}</b>
                      <span className="suave" style={{ display: "block", fontSize: 12 }}>{p.lugares.join(", ")} · {p.codigo}</span>
                    </span>
                    <span className="pildora" style={{ fontSize: 11, padding: "2px 8px", background: tono.fondo, color: tono.color }}>
                      {p.entraron ? (todos ? "Entró" : `${p.entraron} de ${p.lugares.length}`) : "Por llegar"}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          <p className="suave" style={{ fontSize: 12, textAlign: "center", margin: 0 }}>La entrada se marca al escanear el boleto en Puerta.</p>
        </>
      )}
    </Pantalla>
  );
}

const FILTROS = { pendientes: "Por entregar", vencidos: "Vencidos", entregados: "Entregados", todos: "Todos" } as const;
type Filtro = keyof typeof FILTROS;
const pasa: Record<Filtro, (e: EstadoEntrega) => boolean> = {
  pendientes: cuentaComoPendiente, vencidos: (e) => e === "vencido", entregados: (e) => e === "entregado", todos: () => true,
};

export function Entregas() {
  const { pid = "" } = useParams();
  const { acceso } = useEquipo();
  const { base, fid, setFid } = useFuncion(pid);
  const [vuelta, setVuelta] = useState(0);
  const lista = useCarga(() => (fid ? leerEntregas(fid) : Promise.resolve([])), [fid, vuelta]);
  const [filtro, setFiltro] = useState<Filtro>("pendientes");
  const [q, setQ] = useState("");
  const [hoja, setHoja] = useState<Entrega | null>(null);
  const [aviso, setAviso] = useState("");

  const ver = !acceso || can(acceso, pid, "ventas.ver") || can(acceso, pid, "puerta.validar") || can(acceso, pid, "funciones.gestionar");
  const marca = !acceso || can(acceso, pid, "puerta.validar") || can(acceso, pid, "ventas.operar") || can(acceso, pid, "funciones.gestionar");
  const todas = useMemo(() => lista.datos ?? [], [lista.datos]);
  const filas = todas.filter((f) => pasa[filtro](f.estado) && (!q || sinAcentos(`${f.comprador} ${f.telefono} ${f.order_code} ${f.lugar} ${f.beneficio}`).includes(sinAcentos(q))));
  const porBeneficio = useMemo(() => {
    const m = new Map<string, { nombre: string; total: number; entregados: number; vencidos: number }>();
    for (const f of todas) {
      const t = m.get(f.beneficio_id) ?? { nombre: f.beneficio, total: 0, entregados: 0, vencidos: 0 };
      t.total++; if (f.estado === "entregado") t.entregados++; if (f.estado === "vencido") t.vencidos++;
      m.set(f.beneficio_id, t);
    }
    return [...m.values()];
  }, [todas]);

  const listo = (t: string) => {
    setHoja(null); setAviso(t); setVuelta((v) => v + 1);
    void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    setTimeout(() => setAviso(""), 3000);
  };

  return (
    <Pantalla etiqueta="Entregas de beneficios" obra={base.datos?.obra ?? "Obra"}>
      {!ver ? <Vacio texto="No tienes acceso a las entregas de esta obra." /> : (
        <>
          <Funciones funciones={base.datos?.funciones ?? []} fid={fid} setFid={setFid} />
          {lista.error && <p className="aviso error">{lista.error}</p>}
          {porBeneficio.length > 0 && (
            <div className="tarjeta lista">
              {porBeneficio.map((b) => (
                <div key={b.nombre} className="fila" style={{ cursor: "default" }}>
                  <span className="crece">{b.nombre}{b.vencidos > 0 && <span style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#f87171" }}>{b.vencidos} vencidos</span>}</span>
                  <b>{b.entregados}/{b.total}</b>
                </div>
              ))}
            </div>
          )}
          <div className="segmentos" role="tablist">
            {(Object.keys(FILTROS) as Filtro[]).map((fl) => (
              <button key={fl} role="tab" aria-selected={filtro === fl} onClick={() => setFiltro(fl)}>{FILTROS[fl]} {todas.filter((f) => pasa[fl](f.estado)).length}</button>
            ))}
          </div>
          <Buscar q={q} setQ={setQ} />
          {lista.datos && filas.length === 0 && <Vacio texto={todas.length === 0 ? "Esta función no tiene beneficios pagados." : filtro === "pendientes" ? "No falta nada por entregar." : "No hay nada con este filtro."} />}
          {filas.map((f) => {
            const est = ESTADOS_ENTREGA[f.estado];
            const tono = TONO[est.tono];
            const wa = f.estado !== "entregado" ? ligaWhatsApp(f.telefono, mensajeEntrega({ comprador: f.comprador, beneficio: f.beneficio, obra: base.datos?.obra ?? "", lugar: f.lugar, limite: f.limite, entrega: f.entrega })) : null;
            return (
              <div key={`${f.ticket_id}-${f.beneficio_id}`} className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b>{f.comprador}</b>
                    <span className="suave" style={{ display: "block", fontSize: 12 }}>{f.lugar}{f.lugar !== f.zona ? ` · ${f.zona}` : ""} · {f.order_code}</span>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 700, marginTop: 4 }}>{f.beneficio}</span>
                    <span className="suave" style={{ display: "block", fontSize: 12 }}>
                      {f.estado === "entregado" && f.entregado_at ? `Entregado ${cuando(f.entregado_at)}${f.entregado_por ? ` por ${f.entregado_por}` : ""}${f.nota ? ` · "${f.nota}"` : ""}` : textoLimite(f.limite, f.entrega)}
                    </span>
                  </span>
                  <span className="pildora" style={{ fontSize: 11, padding: "2px 8px", background: tono.fondo, color: tono.color }}>{est.label}</span>
                </div>
                {marca && (
                  <div style={{ display: "flex", gap: 8 }}>
                    {wa && <button className="boton" style={{ flex: 1, minHeight: 40, fontSize: 12, background: "#25d366", color: "#062b16" }} onClick={() => void abrir(wa)}><Icono nombre="whatsapp" tamano={16} />WhatsApp</button>}
                    {f.estado === "entregado"
                      ? <button className="boton contorno" style={{ flex: 1, minHeight: 40, fontSize: 12 }} onClick={() => setHoja(f)}>Deshacer</button>
                      : <button className="boton principal" style={{ flex: 1, minHeight: 40, fontSize: 12 }} onClick={() => setHoja(f)}>Entregado</button>}
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
      {aviso && <Aviso texto={aviso} />}
      {hoja && <HojaEntrega e={hoja} cerrar={() => setHoja(null)} listo={listo} />}
    </Pantalla>
  );
}

function HojaEntrega({ e, cerrar, listo }: { e: Entrega; cerrar: () => void; listo: (t: string) => void }) {
  const deshacer = e.estado === "entregado";
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const guardar = async () => {
    setOcupado(true); setError("");
    const { error: err } = await marcarEntrega(e.ticket_id, e.beneficio_id, !deshacer, nota.trim() || null);
    setOcupado(false);
    if (err) { setError(mensajeError(err)); return; }
    listo(deshacer ? "Entrega deshecha." : "Marcado como entregado.");
  };
  return (
    <Hoja titulo={deshacer ? "Deshacer entrega" : "Marcar entregado"} cerrar={cerrar}>
      <p className="suave" style={{ margin: 0 }}>{e.beneficio} · {e.comprador} · {e.lugar}</p>
      {!deshacer && <label className="campo">Nota (opcional)<input value={nota} onChange={(x) => setNota(x.target.value)} maxLength={200} placeholder="Ej. Lo recogió su mamá" /></label>}
      {error && <p className="aviso error" style={{ margin: 0 }}>{error}</p>}
      <button className={deshacer ? "boton contorno" : "boton acento"} disabled={ocupado} onClick={() => void guardar()}>{ocupado ? "Guardando…" : deshacer ? "Sí, deshacer" : "Entregado"}</button>
    </Hoja>
  );
}

function Funciones({ funciones, fid, setFid }: { funciones: FuncionLista[]; fid: string; setFid: (id: string) => void }) {
  if (funciones.length <= 1) return funciones[0] ? <span className="etiqueta">{fecha(funciones[0].starts_at)}</span> : <Vacio texto="Aún no hay funciones." />;
  return (
    <div style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -20px", padding: "0 20px", scrollbarWidth: "none" }}>
      {funciones.map((f) => (
        <button key={f.id} className="pildora" onClick={() => setFid(f.id)}
          style={{ border: "1px solid var(--linea)", flexShrink: 0, cursor: "pointer", background: f.id === fid ? "var(--texto)" : "var(--tarjeta)", color: f.id === fid ? "var(--fondo)" : "var(--texto)" }}>
          {fecha(f.starts_at)}
        </button>
      ))}
    </div>
  );
}

function Buscar({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  return (
    <label className="campo" style={{ margin: 0 }}>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre, teléfono, orden o lugar" aria-label="Buscar" />
    </label>
  );
}

function Dato({ n, t }: { n: number; t: string }) {
  return <span style={{ flex: 1 }}><b style={{ display: "block", fontSize: 26, fontWeight: 900 }}>{n}</b><span className="suave" style={{ fontSize: 12 }}>{t}</span></span>;
}

export function Pantalla({ etiqueta, obra, children }: { etiqueta: string; obra: string; children: ReactNode }) {
  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 14, paddingBottom: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Volver a="/equipo" className="circulo" etiqueta="Volver a Equipo" />
          <div style={{ minWidth: 0 }}>
            <span className="etiqueta">{etiqueta}</span>
            <h1 className="titulo-seccion" style={{ margin: 0, fontSize: 24, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{obra}</h1>
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}

export function Hoja({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <button aria-label="Cerrar" onClick={cerrar} style={{ position: "absolute", inset: 0, border: "none", background: "rgba(0,0,0,0.45)", cursor: "default" }} />
      <div style={{ position: "relative", background: "var(--fondo)", color: "var(--texto)", borderRadius: "24px 24px 0 0", borderTop: "1px solid var(--linea)", padding: "12px 20px calc(var(--abajo, 0px) + 24px)", display: "flex", flexDirection: "column", gap: 14, maxHeight: "85vh", overflowY: "auto" }}>
        <div style={{ width: 40, height: 5, borderRadius: 3, background: "var(--linea)", alignSelf: "center" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <h2 className="titulo-seccion" style={{ margin: 0, flex: 1 }}>{titulo}</h2>
          <button className="circulo" aria-label="Cerrar" onClick={cerrar}><Icono nombre="x" tamano={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Vacio({ texto }: { texto: string }) {
  return <div className="tarjeta" style={{ padding: 20 }}><p className="suave" style={{ margin: 0 }}>{texto}</p></div>;
}

export function Aviso({ texto }: { texto: string }) {
  return (
    <div role="status" style={{ position: "fixed", left: 16, right: 16, bottom: "calc(var(--abajo, 0px) + 20px)", zIndex: 70, padding: "14px 16px", borderRadius: 16, background: "var(--texto)", color: "var(--fondo)", fontWeight: 700, fontSize: 14, textAlign: "center" }}>
      {texto}
    </div>
  );
}
