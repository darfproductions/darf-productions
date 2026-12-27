import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { isoMx } from "@/lib/dates";
import { pesos } from "@/lib/member-rules";
import { montoValido } from "@/lib/request-rules";
import { Icono } from "~/componentes/Icono";
import {
  ESTADO_COBRO, GRUPOS_COBRO, agregarPersona, cambiarMonto, cancelarCobro, candidatos, cobrosObra, crearCobro, perdonar,
  personasCobro, quitarPersona, recibi, recordar, type Candidato, type Cobro, type EstadoCobro, type MetodoCobro, type PersonaCobro,
} from "~/lib/cobros";
import { revisarSolicitud } from "~/lib/equipo-espacio";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";
import { Marco, useAviso } from "~/pantallas/EquipoEspacio";
import { Aviso, Hoja, Vacio } from "~/pantallas/ListasFuncion";

// Cobros extra de una obra (0202): lo mismo que Panel › Obra › Expedientes › Cobros en la web.
// /equipo/cobros/:pid lista los cobros; /equipo/cobros/:pid/:cid, las personas de uno. Sin recargo, sin tarjeta (Parte 1).

const TONO = { verde: ["rgba(34,197,94,0.16)", "#4ade80"], ambar: ["rgba(245,184,74,0.18)", "#f5b84a"], rojo: ["rgba(229,68,90,0.2)", "#ff8090"], gris: ["rgba(127,127,127,0.18)", "var(--suave)"] } as const;
function Estado({ e }: { e: EstadoCobro }) {
  const { t, tono } = ESTADO_COBRO[e];
  return <span style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 99, whiteSpace: "nowrap", background: TONO[tono][0], color: TONO[tono][1] }}>{t}</span>;
}
const dia = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "America/Mexico_City" });
const METODO: Record<string, string> = { efectivo: "Efectivo", transferencia: "Transferencia", tarjeta: "Tarjeta", otro: "Otro" };

function Avance({ c }: { c: Cobro }) {
  const pct = c.total ? Math.round((c.pagaron / c.total) * 100) : 0;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span style={{ fontSize: 13, fontWeight: 700 }}>{c.pagaron} de {c.total} pagaron{c.por_confirmar ? ` · ${c.por_confirmar} por confirmar` : ""}{c.vencidos ? ` · ${c.vencidos} vencidos` : ""}</span>
      <div style={{ height: 6, borderRadius: 6, background: "var(--linea)", overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: "#22c55e" }} /></div>
      <span className="suave" style={{ fontSize: 12 }}>Cobrado {pesos(c.cobrado)} · falta {pesos(c.por_cobrar)}</span>
    </div>
  );
}

export function CobrosObra() {
  const { pid = "", cid } = useParams();
  const navegar = useNavigate();
  const [v, setV] = useState(0);
  const recargar = () => setV((x) => x + 1);
  const { datos: cobros, cargando } = useCarga(() => cobrosObra(pid), [pid, v]);
  const { datos: obra } = useCarga(async () => ((await supabase.from("productions").select("nombre").eq("id", pid).maybeSingle()).data as { nombre: string } | null)?.nombre ?? "", [pid]);
  const [nuevo, setNuevo] = useState(false);
  const { aviso, avisar } = useAviso();
  const actual = cid ? cobros?.find((c) => c.id === cid) ?? null : null;

  if (cid) {
    return actual ? <DetalleCobro c={actual} pid={pid} obra={obra ?? ""} cambio={recargar} />
      : <Marco etiqueta="Cobros" titulo={obra ?? ""}>{cargando ? <div className="esqueleto" style={{ height: 240, borderRadius: 20 }} /> : <Vacio texto="Este cobro ya no existe." />}</Marco>;
  }
  const activos = (cobros ?? []).filter((c) => !c.cancelado_at);
  const cancelados = (cobros ?? []).filter((c) => c.cancelado_at);
  return (
    <Marco etiqueta="Cobros" titulo={obra ?? ""}>
      {cobros === null && !cargando && <Vacio texto="Los cobros todavía no están disponibles. Intenta más tarde." />}
      {cobros !== null && <button className="boton acento" onClick={() => setNuevo(true)}>Nuevo cobro</button>}
      {cargando && !cobros && <div className="esqueleto" style={{ height: 160, borderRadius: 20 }} />}
      {cobros && activos.length === 0 && <Vacio texto="Todavía no hay cobros. Crea uno para vestuario, fotos, un viaje o lo que haga falta." />}
      {activos.map((c) => (
        <button key={c.id} className="tarjeta presionable" onClick={() => navegar(`/equipo/cobros/${pid}/${c.id}`)} style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, textAlign: "left", color: "inherit", border: 0, width: "100%" }}>
          <span style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
            <span style={{ flex: 1, fontWeight: 800, fontSize: 16 }}>{c.concepto}</span>
            <span style={{ fontWeight: 800 }}>{pesos(c.monto)}</span>
          </span>
          {c.fecha_limite && <span className="suave" style={{ fontSize: 12, marginTop: -6 }}>Vence el {dia(c.fecha_limite)}</span>}
          <Avance c={c} />
        </button>
      ))}
      {cancelados.length > 0 && (
        <details>
          <summary className="suave" style={{ fontSize: 13, padding: "8px 0" }}>Cancelados ({cancelados.length})</summary>
          {cancelados.map((c) => <div key={c.id} className="suave" style={{ fontSize: 13, padding: "6px 0" }}>{c.concepto} · {pesos(c.monto)}</div>)}
        </details>
      )}
      {nuevo && <NuevoCobro pid={pid} cerrar={() => setNuevo(false)} listo={(t) => { setNuevo(false); avisar(t); recargar(); }} />}
      {aviso && <Aviso texto={aviso} />}
    </Marco>
  );
}

// ── Nuevo cobro ───────────────────────────────────────────────────────────────────
function NuevoCobro({ pid, cerrar, listo }: { pid: string; cerrar: () => void; listo: (t: string) => void }) {
  const [concepto, setConcepto] = useState("");
  const [desc, setDesc] = useState("");
  const [monto, setMonto] = useState("");
  const [fecha, setFecha] = useState("");
  const [para, setPara] = useState<"todos" | "equipos" | "personas">("todos");
  const [roles, setRoles] = useState<string[]>(["elenco"]);
  const [elegidos, setElegidos] = useState<Set<string>>(new Set());
  const [metodos, setMetodos] = useState<MetodoCobro[]>(["efectivo", "transferencia"]);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const { datos: gente } = useCarga(() => candidatos(pid).catch(() => [] as Candidato[]), [pid]);
  const clave = (c: Candidato) => c.user_id ?? `f:${c.person_id}`;
  const alterna = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  const cuantos = useMemo(() => {
    const g = gente ?? [];
    if (para === "todos") return g.length;
    if (para === "personas") return elegidos.size;
    if (roles.includes("elenco")) return g.length;
    return g.filter((c) => c.grupo && roles.includes(`elenco:${c.grupo}`)).length;
  }, [gente, para, roles, elegidos]);

  const crear = async () => {
    setError(null);
    const m = montoValido(monto);
    if (!concepto.trim()) return setError("Escribe qué se cobra.");
    if (!m) return setError("Escribe el monto por persona.");
    if (!metodos.length) return setError("Elige al menos una forma de pago.");
    if (para === "equipos" && !roles.length) return setError("Elige al menos un grupo.");
    if (para === "personas" && !elegidos.size) return setError("Elige al menos una persona.");
    const sel = (gente ?? []).filter((c) => elegidos.has(clave(c)));
    try {
      setEnviando(true);
      await crearCobro(pid, {
        concepto: concepto.trim().slice(0, 120), descripcion: desc.trim().slice(0, 600) || null, monto: m, fecha: fecha || null, audiencia: para,
        roles: para === "equipos" ? roles : [], usuarios: para === "personas" ? sel.flatMap((c) => (c.user_id ? [c.user_id] : [])) : [],
        fichas: para === "personas" ? sel.flatMap((c) => (!c.user_id && c.person_id ? [c.person_id] : [])) : [], metodos,
      });
      listo(`Cobro creado. Avisamos a ${cuantos} ${cuantos === 1 ? "persona" : "personas"}.`);
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo crear."); } finally { setEnviando(false); }
  };

  const grupos: [string, Candidato[]][] = [["protagonistas", []], ["reparto", []], ["ensamble", []], ["", []]];
  for (const c of gente ?? []) (grupos.find(([g]) => g === (c.grupo ?? "")) ?? grupos[3])[1].push(c);
  const NOMBRE_GRUPO: Record<string, string> = { protagonistas: "Protagonistas", reparto: "Reparto", ensamble: "Ensamble", "": "Sin grupo" };

  return (
    <Hoja titulo="Nuevo cobro" cerrar={cerrar}>
      <label className="campo">Qué se cobra<input value={concepto} onChange={(e) => setConcepto(e.target.value)} maxLength={120} placeholder="Vestuario del segundo acto" /></label>
      <label className="campo">Detalle (opcional)<textarea value={desc} onChange={(e) => setDesc(e.target.value)} maxLength={600} /></label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <label className="campo">Monto por persona<input inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="$0" /></label>
        <label className="campo">Pagar antes del<input type="date" value={fecha} min={isoMx()} onChange={(e) => setFecha(e.target.value)} /></label>
      </div>
      <span className="etiqueta">Para quién</span>
      <div role="tablist" className="segmentos">
        <button role="tab" aria-selected={para === "todos"} onClick={() => setPara("todos")}>Todos</button>
        <button role="tab" aria-selected={para === "equipos"} onClick={() => setPara("equipos")}>Por grupos</button>
        <button role="tab" aria-selected={para === "personas"} onClick={() => setPara("personas")}>Por persona</button>
      </div>
      {para === "equipos" && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {GRUPOS_COBRO.map((g) => (
            <button key={g.id} className={`pildora${roles.includes(g.id) ? " activa" : ""}`} aria-pressed={roles.includes(g.id)} onClick={() => setRoles((r) => alterna(r, g.id))}
              style={{ border: "1px solid var(--linea)", background: roles.includes(g.id) ? "var(--texto)" : "transparent", color: roles.includes(g.id) ? "var(--fondo)" : "var(--texto)" }}>{g.t}</button>
          ))}
        </div>
      )}
      {para === "personas" && (
        <div className="grupo" style={{ maxHeight: 280, overflowY: "auto" }}>
          {grupos.filter(([, xs]) => xs.length).map(([g, xs]) => (
            <div key={g}>
              <div className="etiqueta" style={{ padding: "10px 16px 4px" }}>{NOMBRE_GRUPO[g]}</div>
              {xs.map((c) => (
                <label key={clave(c)} className="fila" style={{ gap: 10 }}>
                  <input type="checkbox" checked={elegidos.has(clave(c))} onChange={() => setElegidos((s) => { const n = new Set(s); if (n.has(clave(c))) n.delete(clave(c)); else n.add(clave(c)); return n; })} />
                  <span className="crece">{c.nombre}{c.sin_cuenta && <span className="suave" style={{ fontSize: 12 }}> · sin cuenta</span>}</span>
                </label>
              ))}
            </div>
          ))}
        </div>
      )}
      <span className="etiqueta">Se puede pagar con</span>
      <div style={{ display: "flex", gap: 8 }}>
        {(["efectivo", "transferencia"] as const).map((m) => (
          <button key={m} className="pildora" aria-pressed={metodos.includes(m)} onClick={() => setMetodos((x) => alterna(x, m))}
            style={{ border: "1px solid var(--linea)", background: metodos.includes(m) ? "var(--texto)" : "transparent", color: metodos.includes(m) ? "var(--fondo)" : "var(--texto)" }}>{METODO[m]}</button>
        ))}
      </div>
      <p className="suave" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>La lista de personas se fija al crear el cobro. Después puedes agregar o quitar a alguien. Los cobros extra no llevan recargo.</p>
      {error && <p className="aviso error" style={{ margin: 0 }}>{error}</p>}
      <button className="boton acento" disabled={enviando} onClick={crear}>{enviando ? "Creando…" : `Crear y avisar a ${cuantos} ${cuantos === 1 ? "persona" : "personas"}`}</button>
    </Hoja>
  );
}

// ── Un cobro: personas ───────────────────────────────────────────────────────────────
type HojaDetalle = { tipo: "recibi" | "opciones" | "confirmar"; p: PersonaCobro } | { tipo: "agregar" } | null;

function DetalleCobro({ c, pid, obra, cambio }: { c: Cobro; pid: string; obra: string; cambio: () => void }) {
  const navegar = useNavigate();
  const [v, setV] = useState(0);
  const { datos: personas, cargando, error } = useCarga(() => personasCobro(c.id), [c.id, v]);
  const [hoja, setHoja] = useState<HojaDetalle>(null);
  const { aviso, ocupado, correr } = useAviso();
  const recargar = () => { setV((x) => x + 1); cambio(); };
  const hecho = (t: string) => () => { setHoja(null); recargar(); return t; };
  const orden: EstadoCobro[] = ["por_confirmar", "vencido", "pendiente", "pagado", "perdonado"];
  const lista = (personas ?? []).slice().sort((a, b) => orden.indexOf(a.estado) - orden.indexOf(b.estado) || a.nombre.localeCompare(b.nombre));
  const pendientes = lista.filter((p) => p.estado === "pendiente" || p.estado === "vencido").length;

  return (
    <Marco etiqueta={obra} titulo={c.concepto}>
      <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <span style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
          <span className="suave" style={{ flex: 1, fontSize: 13 }}>{pesos(c.monto)} por persona{c.fecha_limite ? ` · vence el ${dia(c.fecha_limite)}` : ""}</span>
        </span>
        {c.descripcion && <p className="suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>{c.descripcion}</p>}
        <Avance c={c} />
        <span className="suave" style={{ fontSize: 12 }}>Se paga con {c.metodos.map((m) => METODO[m]?.toLowerCase() ?? m).join(" o ")}</span>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className="boton contorno" style={{ flex: 1 }} disabled={!pendientes || ocupado === "recordar"} onClick={() => correr("recordar", async () => { const n = await recordar(c.id); if (!n) throw new Error("No había a quién recordarle."); }, "Recordatorio enviado.")}>
          {ocupado === "recordar" ? "Enviando…" : pendientes ? `Recordar a ${pendientes}` : "Nadie pendiente"}
        </button>
        <button className="boton contorno" style={{ flex: 1 }} onClick={() => setHoja({ tipo: "agregar" })}>Agregar persona</button>
      </div>
      {error && <Vacio texto="No se pudo cargar la lista." />}
      {cargando && !personas && <div className="esqueleto" style={{ height: 200, borderRadius: 20 }} />}
      {personas && (
        <div className="grupo">
          {lista.map((p) => (
            <div key={p.id} className="fila" style={{ gap: 10, alignItems: "center" }}>
              <span className="crece" style={{ minWidth: 0 }}>
                {p.nombre}{p.sin_cuenta && <span className="suave" style={{ fontSize: 12 }}> · sin cuenta</span>}
                <span className="suave" style={{ display: "block", fontSize: 12 }}>
                  {p.estado === "por_confirmar" && p.solicitud ? `Dice que pagó ${pesos(Number(p.solicitud.monto ?? 0))} en ${METODO[p.solicitud.metodo ?? ""]?.toLowerCase() ?? "otro"}${p.solicitud.fecha_pago ? ` el ${dia(p.solicitud.fecha_pago)}` : ""}`
                    : p.estado === "pagado" ? p.pagos.map((x) => `${METODO[x.metodo] ?? x.metodo}${x.folio ? ` · ${x.folio}` : ""}`).join(" · ") || pesos(p.pagado)
                    : p.pagado > 0 ? `Pagó ${pesos(p.pagado)} de ${pesos(p.monto)}` : p.monto !== c.monto ? `Le toca ${pesos(p.monto)}` : ""}
                </span>
              </span>
              {p.estado === "por_confirmar" && p.solicitud
                ? <button className="boton" style={{ minHeight: 34, padding: "0 14px", fontSize: 12, background: "#22c55e", color: "#052e16" }} onClick={() => setHoja({ tipo: "confirmar", p })}>Confirmar</button>
                : p.estado === "pendiente" || p.estado === "vencido"
                  ? <button className="boton contorno" style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }} onClick={() => setHoja({ tipo: "recibi", p })}>Recibí</button>
                  : <Estado e={p.estado} />}
              <button className="circulo" aria-label={`Más opciones de ${p.nombre}`} style={{ width: 34, height: 34, minWidth: 34 }} onClick={() => setHoja({ tipo: "opciones", p })}><Icono nombre="puntos" tamano={18} grosor={3} /></button>
            </div>
          ))}
          {lista.length === 0 && <div className="fila suave">Nadie en este cobro.</div>}
        </div>
      )}
      <button className="boton texto" style={{ color: "var(--acento)" }} disabled={ocupado === "cancelar"} onClick={() => {
        if (!window.confirm(`¿Cancelar el cobro «${c.concepto}»? Ya no le aparecerá a nadie. Los pagos que ya se registraron se quedan.`)) return;
        void correr("cancelar", () => cancelarCobro(c.id), "Cobro cancelado.", () => { cambio(); navegar(`/equipo/cobros/${pid}`, { replace: true }); });
      }}>Cancelar cobro</button>

      {hoja?.tipo === "recibi" && <Recibi p={hoja.p} cerrar={() => setHoja(null)} correr={correr} listo={hecho("ok")} />}
      {hoja?.tipo === "confirmar" && <Confirmar p={hoja.p} cerrar={() => setHoja(null)} correr={correr} listo={hecho("ok")} />}
      {hoja?.tipo === "opciones" && <Opciones p={hoja.p} cerrar={() => setHoja(null)} correr={correr} listo={hecho("ok")} />}
      {hoja?.tipo === "agregar" && <Agregar c={c} pid={pid} ya={personas ?? []} cerrar={() => setHoja(null)} correr={correr} listo={hecho("ok")} />}
      {aviso && <Aviso texto={aviso} />}
    </Marco>
  );
}

type Correr = ReturnType<typeof useAviso>["correr"];

function Recibi({ p, cerrar, correr, listo }: { p: PersonaCobro; cerrar: () => void; correr: Correr; listo: () => void }) {
  const falta = Math.max(0, p.monto - p.pagado);
  const [monto, setMonto] = useState(String(falta));
  const [metodo, setMetodo] = useState<"efectivo" | "transferencia" | "otro">("efectivo");
  const [fecha, setFecha] = useState(isoMx());
  const [nota, setNota] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const guardar = () => {
    const m = montoValido(monto);
    if (!m) return setErr("Revisa el monto.");
    void correr("recibi", () => recibi(p.id, { monto: m, metodo, fecha, nota: nota.trim() || null }), p.sin_cuenta ? "Pago registrado." : "Pago registrado. Le mandamos su recibo.", listo);
  };
  return (
    <Hoja titulo={`Recibí de ${p.nombre.split(" ")[0]}`} cerrar={cerrar}>
      <div role="tablist" className="segmentos">
        {(["efectivo", "transferencia", "otro"] as const).map((m) => <button key={m} role="tab" aria-selected={metodo === m} onClick={() => setMetodo(m)}>{METODO[m]}</button>)}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <label className="campo">Monto<input inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>
        <label className="campo">Día<input type="date" value={fecha} max={isoMx()} onChange={(e) => setFecha(e.target.value)} /></label>
      </div>
      <label className="campo">Nota (opcional)<input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} /></label>
      {err && <p className="aviso error" style={{ margin: 0 }}>{err}</p>}
      <button className="boton" style={{ background: "#22c55e", color: "#052e16" }} onClick={guardar}>Registrar {pesos(montoValido(monto) ?? 0)}</button>
    </Hoja>
  );
}

function Confirmar({ p, cerrar, correr, listo }: { p: PersonaCobro; cerrar: () => void; correr: Correr; listo: () => void }) {
  const s = p.solicitud!;
  const [monto, setMonto] = useState(String(s.monto ?? Math.max(0, p.monto - p.pagado)));
  const [motivo, setMotivo] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [verArchivo, setVerArchivo] = useState<string | null>(null);
  const abrir = async () => {
    if (!s.archivo_path) return;
    const { data } = await supabase.storage.from("expedientes").createSignedUrl(s.archivo_path, 600);
    if (data?.signedUrl) setVerArchivo(data.signedUrl);
  };
  return (
    <Hoja titulo={`Pago de ${p.nombre.split(" ")[0]}`} cerrar={cerrar}>
      <p className="suave" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
        Dice que pagó {pesos(Number(s.monto ?? 0))} en {METODO[s.metodo ?? ""]?.toLowerCase() ?? "otro"}{s.fecha_pago ? ` el ${dia(s.fecha_pago)}` : ""}.{s.nota ? ` «${s.nota}»` : ""}
      </p>
      {s.archivo_path && (verArchivo ? <a className="boton contorno" href={verArchivo} target="_blank" rel="noreferrer">Abrir comprobante</a> : <button className="boton contorno" onClick={abrir}>Ver comprobante</button>)}
      <label className="campo">Monto a registrar<input inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>
      {err && <p className="aviso error" style={{ margin: 0 }}>{err}</p>}
      <button className="boton" style={{ background: "#22c55e", color: "#052e16" }} onClick={() => {
        const m = montoValido(monto); if (!m) return setErr("Revisa el monto.");
        void correr("conf", () => revisarSolicitud(s.id, true, null, m), "Pago confirmado. Le mandamos su recibo.", listo);
      }}>Aprobar</button>
      <label className="campo">Si no lo recibiste, dile por qué<input value={motivo} onChange={(e) => setMotivo(e.target.value)} maxLength={300} placeholder="No me llegó la transferencia" /></label>
      <button className="boton texto" style={{ color: "var(--acento)" }} onClick={() => {
        if (!motivo.trim()) return setErr("Escribe por qué lo rechazas.");
        void correr("rech", () => revisarSolicitud(s.id, false, motivo.trim(), null), "Aviso rechazado.", listo);
      }}>Rechazar</button>
    </Hoja>
  );
}

function Opciones({ p, cerrar, correr, listo }: { p: PersonaCobro; cerrar: () => void; correr: Correr; listo: () => void }) {
  const [monto, setMonto] = useState(String(p.monto));
  const [err, setErr] = useState<string | null>(null);
  return (
    <Hoja titulo={p.nombre} cerrar={cerrar}>
      <span className="suave" style={{ fontSize: 13 }}>{ESTADO_COBRO[p.estado].t} · pagó {pesos(p.pagado)} de {pesos(p.monto)}</span>
      {p.estado !== "perdonado" && (
        <>
          <label className="campo">Lo que le toca pagar<input inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>
          <button className="boton contorno" onClick={() => { const m = montoValido(monto); if (!m) return setErr("Revisa el monto."); void correr("monto", () => cambiarMonto(p.id, m), "Monto cambiado.", listo); }}>Guardar monto</button>
        </>
      )}
      <button className="boton contorno" onClick={() => void correr("perdonar", () => perdonar(p.id, p.estado !== "perdonado"), p.estado === "perdonado" ? "Vuelve a deberlo." : "Cobro perdonado.", listo)}>
        {p.estado === "perdonado" ? "Ya no perdonar" : "Perdonar este cobro"}
      </button>
      {p.pagos.length === 0 && (
        <button className="boton texto" style={{ color: "var(--acento)" }} onClick={() => { if (window.confirm(`¿Quitar a ${p.nombre} de este cobro?`)) void correr("quitar", () => quitarPersona(p.id), "Quitado del cobro.", listo); }}>Quitar de este cobro</button>
      )}
      {err && <p className="aviso error" style={{ margin: 0 }}>{err}</p>}
    </Hoja>
  );
}

function Agregar({ c, pid, ya, cerrar, correr, listo }: { c: Cobro; pid: string; ya: PersonaCobro[]; cerrar: () => void; correr: Correr; listo: () => void }) {
  const { datos: gente, cargando } = useCarga(() => candidatos(pid).catch(() => [] as Candidato[]), [pid]);
  const [q, setQ] = useState("");
  const tiene = new Set(ya.map((p) => p.user_id ?? `f:${p.person_id}`));
  const libres = (gente ?? []).filter((g) => !tiene.has(g.user_id ?? `f:${g.person_id}`) && g.nombre.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Hoja titulo="Agregar persona" cerrar={cerrar}>
      <label className="campo">Buscar<input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre" /></label>
      {cargando && <div className="esqueleto" style={{ height: 120, borderRadius: 16 }} />}
      <div className="grupo" style={{ maxHeight: 320, overflowY: "auto" }}>
        {libres.map((g) => (
          <button key={g.user_id ?? g.person_id} className="fila" style={{ background: "none", border: 0, width: "100%", textAlign: "left", color: "inherit" }}
            onClick={() => void correr("agregar", () => agregarPersona(c.id, g), `${g.nombre} agregado. Le avisamos.`, listo)}>
            <span className="crece">{g.nombre}{g.sin_cuenta && <span className="suave" style={{ fontSize: 12 }}> · sin cuenta</span>}</span>
            <Icono nombre="mas" tamano={16} />
          </button>
        ))}
        {gente && libres.length === 0 && <div className="fila suave">No hay más personas para agregar.</div>}
      </div>
    </Hoja>
  );
}
