import { marcarAtrasConBoton } from "~/lib/transicion";
import { elegirNativo } from "~/lib/vidrio";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { esPaseClub, etiquetaBoleto, funcionDePuerta } from "@/app/panel/producciones/[id]/puerta/door-rules";
import { MOMENTOS_ENTREGA, notaBeneficio, textoBeneficio, type BeneficioBoleto } from "@/lib/beneficios-rules";
import { mensajeError } from "@/lib/errores";
import { Camara } from "~/componentes/Camara";
import { Icono } from "~/componentes/Icono";
import { Capacitor } from "@capacitor/core";
import { DarfNativo } from "~/lib/nativo";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";

// Puerta en el teléfono (igual que Panel → obra → Puerta): se valida contra UNA función; un boleto de otra fecha se
// rechaza sin gastarse. El mismo escáner lee pases del Club Fan (suman la visita). Contador en vivo, beneficios del
// boleto para marcar entregados, y plan B: escribir el código o buscar por nombre y marcar a mano.

type Res =
  | { result: "ok" | "ya_usado" | "cancelado" | "no_encontrado" | "no_aprobado" | "otra_funcion"; seat_label?: string; buyer_nombre?: string; category?: string; checked_in_at?: string; production?: string; performance_starts_at?: string }
  | { result: "visita_ok" | "visita_ya" | "visita_sin_boleto" | "visita_no_encontrado"; nombre?: string; visitas?: number; socio?: boolean; hora?: string }
  | { result: "error"; message: string };
type Fila = { ticket_id: string; qr_token: string; order_code: string; buyer_nombre: string; lugar: string; checked_in_at: string | null };

const VISTA: Record<string, { fondo: string; tono: string; titulo: string; ok: boolean }> = {
  ok: { fondo: "#0f2a1c", tono: "#86efac", titulo: "Puede pasar", ok: true },
  ya_usado: { fondo: "#2a0f12", tono: "#fca5a5", titulo: "Ya entró", ok: false },
  cancelado: { fondo: "#2a0f12", tono: "#fca5a5", titulo: "Boleto cancelado", ok: false },
  no_aprobado: { fondo: "#2b1d08", tono: "#fcd34d", titulo: "Compra sin pagar", ok: false },
  otra_funcion: { fondo: "#2a0f12", tono: "#fca5a5", titulo: "Es de otra función", ok: false },
  no_encontrado: { fondo: "#2a0f12", tono: "#fca5a5", titulo: "QR no válido", ok: false },
  error: { fondo: "#2a0f12", tono: "#fca5a5", titulo: "No se pudo validar", ok: false },
  visita_ok: { fondo: "#0f2a1c", tono: "#86efac", titulo: "Visita sumada", ok: true },
  visita_ya: { fondo: "#2b2608", tono: "#fde68a", titulo: "Su visita ya contaba", ok: true },
  visita_sin_boleto: { fondo: "#2b1d08", tono: "#fcd34d", titulo: "Primero escanea su boleto", ok: false },
  visita_no_encontrado: { fondo: "#2a0f12", tono: "#fca5a5", titulo: "Pase no válido", ok: false },
};
const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));
const fecha = (iso: string) => new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));
const vibrar = (ok: boolean) => Haptics.notification({ type: ok ? NotificationType.Success : NotificationType.Error }).catch(() => {});

async function leerFunciones(pid: string) {
  const [p, f] = await Promise.all([
    supabase.from("productions").select("nombre").eq("id", pid).maybeSingle(),
    supabase.from("performances").select("id, starts_at").eq("production_id", pid).not("starts_at", "is", null).is("cancelada_at", null).order("starts_at"),
  ]);
  return { obra: (p.data as { nombre: string } | null)?.nombre ?? "Obra", funciones: (f.data ?? []) as { id: string; starts_at: string }[] };
}

export function Puerta() {
  const { pid = "" } = useParams();
  const navegar = useNavigate();
  const { datos } = useCarga(() => leerFunciones(pid), [pid]);
  const [funcion, setFuncion] = useState("");
  const [res, setRes] = useState<Res | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [benef, setBenef] = useState<BeneficioBoleto[]>([]);
  const [conteo, setConteo] = useState<{ vendidos: number; entraron: number } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [hoja, setHoja] = useState<"" | "funciones" | "buscar" | "codigo">("");
  const [camaraError, setCamaraError] = useState("");

  useEffect(() => { if (datos && !funcion) setFuncion(funcionDePuerta(datos.funciones, new Date()) ?? ""); }, [datos, funcion]);
  const actualizar = useCallback(async () => {
    if (!funcion) return;
    const { data } = await supabase.rpc("puerta_conteo", { p_performance: funcion });
    if (data) setConteo(data as { vendidos: number; entraron: number });
  }, [funcion]);
  useEffect(() => {
    void actualizar();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") void actualizar(); }, 15000);
    return () => clearInterval(t);
  }, [actualizar]);

  // Modo puerta en vivo: el día de la función, cuántos han entrado se ve en la pantalla de bloqueo y en la isla dinámica
  // (Android: una notificación). Se actualiza con cada conteo y se quita sola 3 horas después de que empieza.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !conteo || !datos) return;
    const fx = datos.funciones.find((x) => x.id === funcion);
    if (!fx) return;
    const t = Date.parse(fx.starts_at);
    if (Date.now() < t - 12 * 3600e3 || Date.now() > t + 3 * 3600e3) return;
    DarfNativo.puertaIniciar({ obra: datos.obra, funcion: t, entraron: conteo.entraron, vendidos: conteo.vendidos, liga: `/equipo/puerta/${pid}` }).catch(() => {});
  }, [conteo, funcion, datos, pid]);

  const leer = useCallback(async (code: string) => {
    if (!funcion) return;
    setOcupado(true); setBenef([]); setToken(null);
    try {
      if (esPaseClub(code)) {
        const { data, error } = await supabase.rpc("puerta_visita", { p_performance: funcion, p_code: code.trim() });
        if (error) { setRes({ result: "error", message: error.message === "No autorizado" ? "No puedes validar en esta obra." : mensajeError(error) }); void vibrar(false); return; }
        const r = data as { resultado: "ok" | "ya" | "sin_boleto" | "no_encontrado"; nombre?: string; visitas?: number; socio?: boolean; hora?: string };
        const final = { result: `visita_${r.resultado}`, nombre: r.nombre, visitas: r.visitas, socio: r.socio, hora: r.hora } as Res;
        setRes(final); void vibrar(VISTA[final.result].ok);
      } else {
        const { data, error } = await supabase.rpc("check_in_ticket", { target_qr_token: code.trim(), p_performance: funcion });
        if (error) { setRes({ result: "error", message: error.message === "No autorizado" ? "Este boleto no es de una obra en la que puedas validar." : "No se pudo validar. Revisa la conexión e intenta de nuevo." }); void vibrar(false); return; }
        const r = data as Res;
        setRes(r); void vibrar(r.result === "ok");
        if (r.result === "ok" || r.result === "ya_usado") {
          setToken(code.trim());
          const b = await supabase.rpc("beneficios_qr", { p_token: code.trim() });
          setBenef(((b.data as { beneficios?: BeneficioBoleto[] } | null)?.beneficios ?? []));
        }
      }
      await actualizar();
    } finally { setOcupado(false); }
  }, [funcion, actualizar]);

  const entregar = async (b: BeneficioBoleto, si: boolean) => {
    if (!token) return;
    const { data, error } = await supabase.rpc("beneficio_entregar", { p_token: token, p_beneficio: b.beneficio_id, p_entregado: si, p_nota: null });
    if (error) return setRes({ result: "error", message: mensajeError(error) });
    setBenef(((data as { beneficios?: BeneficioBoleto[] } | null)?.beneficios ?? []));
  };

  const f = datos?.funciones.find((x) => x.id === funcion);
  const v = res ? VISTA[res.result] : null;
  const pct = conteo && conteo.vendidos ? Math.round((conteo.entraron / conteo.vendidos) * 100) : 0;
  const boton = { background: "rgba(0,0,0,0.6)", color: "#ffffff", border: "none" };

  return (
    <main style={{ position: "fixed", inset: 0, background: "#050506", color: "#ffffff", overflow: "hidden" }}>
      {funcion && !hoja && <Camara busy={ocupado} onCode={leer} onRepetido={leer} onError={setCamaraError} />}
      <div style={{ position: "absolute", top: "calc(var(--arriba) + 8px)", left: 16, right: 16, display: "flex", gap: 10, alignItems: "center", zIndex: 2 }}>
        <button aria-label="Cerrar" onClick={() => { marcarAtrasConBoton(); navegar(-1); }} style={{ ...boton, width: 44, height: 44, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="x" tamano={20} grosor={2} /></button>
        <button onClick={async () => { if (!datos) return; const i = await elegirNativo("¿Qué función está entrando?", datos.funciones.map((x) => fecha(x.starts_at)), datos.funciones.findIndex((x) => x.id === funcion)); if (i === null) setHoja("funciones"); else if (i >= 0) { setFuncion(datos.funciones[i].id); setRes(null); } }} style={{ ...boton, flex: 1, minHeight: 44, borderRadius: 22, fontSize: 13, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "0 12px" }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{datos?.obra ?? "Puerta"}{f ? ` · ${fecha(f.starts_at)}` : ""}</span><Icono nombre="abajo" tamano={16} grosor={2} />
        </button>
      </div>
      {conteo && (
        <div style={{ position: "absolute", top: "calc(var(--arriba) + 62px)", left: "50%", transform: "translateX(-50%)", zIndex: 2, padding: "7px 14px", borderRadius: 100, background: "rgba(0,0,0,0.6)", fontSize: 13, fontWeight: 800, display: "flex", gap: 8, alignItems: "center", whiteSpace: "nowrap" }}>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: "#22c55e" }} />{conteo.entraron} de {conteo.vendidos} entraron · {pct}%
        </div>
      )}
      {camaraError && !res && <p style={{ position: "absolute", top: "38%", left: 24, right: 24, textAlign: "center", fontSize: 14, lineHeight: 1.5, zIndex: 2 }}>{camaraError}</p>}

      <div style={{ position: "absolute", left: 12, right: 12, bottom: "calc(var(--abajo) + 12px)", zIndex: 3, display: "flex", flexDirection: "column", gap: 8 }}>
        {res && v && (
          <section aria-live="assertive" style={{ borderRadius: 26, background: v.fondo, padding: 18, display: "flex", flexDirection: "column", gap: 10, maxHeight: "52vh", overflowY: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ width: 50, height: 50, borderRadius: 25, background: v.ok ? "#22c55e" : "#ef4444", color: v.ok ? "#052e16" : "#ffffff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icono nombre={v.ok ? "palomita" : "x"} tamano={28} grosor={3} />
              </span>
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.05 }}>{v.titulo}</span>
                {"seat_label" in res && (res.seat_label || res.buyer_nombre) && <span style={{ fontSize: 14, fontWeight: 700, color: v.tono }}>{etiquetaBoleto(res.seat_label, res.category)}{res.buyer_nombre ? ` · ${res.buyer_nombre}` : ""}</span>}
                {"nombre" in res && res.nombre && <span style={{ fontSize: 14, fontWeight: 700, color: v.tono }}>{res.nombre}{res.visitas ? ` · ${res.visitas === 1 ? "1 visita" : `${res.visitas} visitas`}` : ""}{res.socio ? " · Socio" : ""}</span>}
              </div>
            </div>
            {res.result === "ya_usado" && res.checked_in_at && <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Entró a las {hora(res.checked_in_at)}. No lo dejes pasar otra vez.</p>}
            {res.result === "otra_funcion" && <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Es para {res.production ? `${res.production} · ` : ""}{res.performance_starts_at ? fecha(res.performance_starts_at) : "otra fecha"}. No se gastó: mándalo a taquilla.</p>}
            {res.result === "no_aprobado" && <p style={{ margin: 0, fontSize: 14 }}>Su compra todavía no está pagada. Mándalo a taquilla.</p>}
            {res.result === "visita_sin_boleto" && <p style={{ margin: 0, fontSize: 14 }}>Todos los boletos que ya entraron tienen su visita. Escanea su boleto primero.</p>}
            {res.result === "error" && <p style={{ margin: 0, fontSize: 14 }}>{res.message}</p>}
            {benef.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, paddingTop: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.12em", textTransform: "uppercase", color: "#d7bb5f" }}>Incluye · {benef[0]?.zona}</span>
                {benef.map((b) => (
                  <div key={b.beneficio_id} style={{ padding: 10, borderRadius: 14, background: "rgba(215,187,95,0.10)", border: "1px solid rgba(215,187,95,0.35)", display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ color: "#d7bb5f", flexShrink: 0 }}><Icono nombre="regalo" tamano={20} /></span>
                    <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                      <b style={{ fontSize: 13 }}>{textoBeneficio(b)}</b>
                      {notaBeneficio(b) && <span style={{ fontSize: 11.5, color: "#d7bb5f" }}>{notaBeneficio(b)}</span>}
                      {b.estado === "otro_boleto" && <span style={{ fontSize: 11.5, opacity: 0.8 }}>Va con el boleto {b.con_boleto ?? "principal"}: no se entrega aquí</span>}
                      {b.alcanza === false && <span style={{ fontSize: 11.5, color: "#fca5a5" }}>No alcanzó: el cupo es de {b.cupo}</span>}
                      {b.entregado_at && <span style={{ fontSize: 11.5, color: "#86efac" }}>Entregado a las {hora(b.entregado_at)}</span>}
                      {!b.entregado_at && b.entrega && b.tipo !== "acceso" && b.alcanza !== false && b.estado !== "otro_boleto" && <span style={{ fontSize: 11.5, opacity: 0.75 }}>Se entrega {MOMENTOS_ENTREGA[b.entrega].corto}</span>}
                    </span>
                    {b.tipo !== "acceso" && b.alcanza !== false && b.estado !== "otro_boleto" && (b.entregado_at
                      ? <button onClick={() => entregar(b, false)} style={{ minHeight: 36, padding: "0 10px", borderRadius: 18, border: "1px solid rgba(255,255,255,0.3)", background: "transparent", color: "#ffffff", fontFamily: "inherit", fontSize: 11, fontWeight: 800 }}>Deshacer</button>
                      : <button onClick={() => entregar(b, true)} style={{ minHeight: 36, padding: "0 12px", borderRadius: 18, border: "none", background: "#d7bb5f", color: "#0b0b0b", fontFamily: "inherit", fontSize: 11, fontWeight: 800 }}>Entregado</button>)}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <Chip onClick={() => setHoja("codigo")} icono="teclado">Escribir código</Chip>
          <Chip onClick={() => setHoja("buscar")} icono="buscar">Buscar nombre</Chip>
        </div>
      </div>

      {hoja === "funciones" && datos && (
        <Hoja titulo="¿Qué función está entrando?" cerrar={() => setHoja("")}>
          {datos.funciones.map((x) => (
            <button key={x.id} onClick={() => { setFuncion(x.id); setRes(null); setHoja(""); }} className="fila" style={{ color: "#ffffff", fontWeight: x.id === funcion ? 900 : 600 }}>
              <span className="crece" style={{ textAlign: "left" }}>{fecha(x.starts_at)}</span>{x.id === funcion && <Icono nombre="palomita" tamano={18} grosor={2.4} />}
            </button>
          ))}
        </Hoja>
      )}
      {hoja === "codigo" && <Codigo cerrar={() => setHoja("")} enviar={(c) => { setHoja(""); void leer(c); }} />}
      {hoja === "buscar" && funcion && <Buscar funcion={funcion} cerrar={() => setHoja("")} marcado={(r) => { setRes(r); void actualizar(); }} />}
    </main>
  );
}

function Chip({ children, icono, onClick }: { children: ReactNode; icono: "teclado" | "buscar"; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ flex: 1, minHeight: 46, borderRadius: 23, border: "1px solid rgba(255,255,255,0.25)", background: "rgba(0,0,0,0.6)", color: "#ffffff", fontFamily: "inherit", fontSize: 13, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
      <Icono nombre={icono} tamano={18} />{children}
    </button>
  );
}

function Hoja({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} style={{ position: "absolute", inset: 0, zIndex: 10, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "flex-end" }} onClick={cerrar}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxHeight: "80vh", overflowY: "auto", borderRadius: "26px 26px 0 0", background: "#161616", padding: "18px 16px calc(var(--abajo) + 18px)", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 17, fontWeight: 900 }}>{titulo}</span>
          <button aria-label="Cerrar" onClick={cerrar} style={{ width: 40, height: 40, borderRadius: 20, border: "none", background: "#2a2a2a", color: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="x" tamano={18} grosor={2} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Codigo({ cerrar, enviar }: { cerrar: () => void; enviar: (c: string) => void }) {
  const [c, setC] = useState("");
  return (
    <Hoja titulo="Escribir el código" cerrar={cerrar}>
      <p style={{ margin: 0, fontSize: 13, color: "#a3a3a3", lineHeight: 1.5 }}>El código del boleto (debajo del QR) o el del pase del Club Fan (DRF-XXXX o FAN-XXXX).</p>
      <label className="campo" style={{ color: "#ffffff" }}>Código<input autoFocus autoCapitalize="characters" value={c} onChange={(e) => setC(e.target.value)} /></label>
      <button className="boton principal" disabled={c.trim().length < 4} onClick={() => enviar(c)}>Validar</button>
    </Hoja>
  );
}

function Buscar({ funcion, cerrar, marcado }: { funcion: string; cerrar: () => void; marcado: (r: Res) => void }) {
  const [q, setQ] = useState("");
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [aviso, setAviso] = useState("");
  const buscar = async () => {
    if (q.trim().length < 2) return;
    const { data, error } = await supabase.rpc("puerta_lista", { p_performance: funcion, p_q: q.trim().slice(0, 60) });
    if (error) return setAviso(mensajeError(error));
    setFilas(((data ?? []) as Fila[]).slice(0, 30));
  };
  const marcar = async (b: Fila) => {
    const { data, error } = await supabase.rpc("check_in_ticket", { target_qr_token: b.qr_token, p_performance: funcion });
    if (error) return setAviso(mensajeError(error));
    marcado(data as Res); void vibrar((data as Res).result === "ok"); await buscar();
  };
  const deshacer = async (b: Fila) => {
    if (!window.confirm(`¿Deshacer la entrada de ${b.buyer_nombre} (${b.lugar})? El boleto vuelve a servir.`)) return;
    const { error } = await supabase.rpc("puerta_deshacer", { p_ticket: b.ticket_id });
    if (error) return setAviso(mensajeError(error));
    setAviso("Entrada deshecha."); await buscar();
  };
  return (
    <Hoja titulo="Buscar en la lista" cerrar={cerrar}>
      <form onSubmit={(e) => { e.preventDefault(); void buscar(); }} style={{ display: "flex", gap: 8 }}>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, teléfono, orden o asiento" aria-label="Buscar"
          style={{ flex: 1, minWidth: 0, height: 48, borderRadius: 14, border: "1px solid #333333", background: "#1c1c1c", color: "#ffffff", padding: "0 14px", fontFamily: "inherit", fontSize: 16 }} />
        <button className="boton principal" style={{ minHeight: 48, padding: "0 16px" }}>Buscar</button>
      </form>
      {aviso && <p style={{ margin: 0, fontSize: 13, color: "#cfcfcf" }}>{aviso}</p>}
      {filas?.map((b) => (
        <div key={b.ticket_id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: "1px solid #2a2a2a" }}>
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
            <b style={{ fontSize: 14 }}>{b.buyer_nombre} · {b.lugar}</b>
            <span style={{ fontSize: 12, color: "#a3a3a3" }}>{b.order_code}{b.checked_in_at ? ` · entró a las ${hora(b.checked_in_at)}` : ""}</span>
          </div>
          {b.checked_in_at
            ? <button onClick={() => deshacer(b)} style={{ minHeight: 38, padding: "0 12px", borderRadius: 19, border: "1px solid #444", background: "transparent", color: "#ffffff", fontFamily: "inherit", fontSize: 12, fontWeight: 800 }}>Deshacer</button>
            : <button onClick={() => marcar(b)} style={{ minHeight: 38, padding: "0 12px", borderRadius: 19, border: "none", background: "#22c55e", color: "#052e16", fontFamily: "inherit", fontSize: 12, fontWeight: 800 }}>Marcar entrada</button>}
        </div>
      ))}
      {filas && filas.length === 0 && <p style={{ margin: 0, fontSize: 13, color: "#a3a3a3" }}>No hay boletos con esa búsqueda en esta función.</p>}
    </Hoja>
  );
}
