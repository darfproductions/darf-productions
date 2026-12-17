import { Volver } from "~/componentes/Volver";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { Preferences } from "@capacitor/preferences";
import { esPaseClub } from "@/app/panel/producciones/[id]/puerta/door-rules";
import { Camara } from "~/componentes/Camara";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { useEquipo } from "~/lib/equipo-contexto";
import { can } from "@/lib/panel-nav";
import { leerFunciones } from "~/lib/listas-funcion";
import {
  agregar, bajarRespaldo, boletos, empezarSesion, hayConexion, leerRespaldo, leerSesion, leerSubida, nuevoId, olvidarSubida, subir,
  ultimaRespaldada, validar, zonas, type Boleto, type Local, type Registro, type Respaldo, type SesionLocal, type Subida,
} from "~/lib/sin-internet";
import { supabase } from "~/lib/supabase";
import { miCodigoVendedor } from "~/lib/taquilla";
import { useCarga } from "~/lib/usar";
import { Hoja, Vacio } from "~/pantallas/ListasFuncion";

// Día de función: todo lo de una función en un lugar (puerta, taquilla, entregas, VIP) y el plan B sin internet.
// Mientras hay conexión se baja un respaldo cada pocos minutos. Si se cae el internet o el servidor, UN teléfono
// sigue con la puerta (PuertaLocal) y, al volver, sube todo y muestra lo que hay que revisar.

const hora = (iso: string | number) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(typeof iso === "number" ? iso * 1000 : iso));
const fecha = (iso: string) => new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));
const pesos = (n: number) => `$${n.toLocaleString("es-MX", { maximumFractionDigits: 2 })}`;
const vibrar = (ok: boolean) => Haptics.notification({ type: ok ? NotificationType.Success : NotificationType.Error }).catch(() => {});
const AMBAR = "#fbbf24";
const CADA_RESPALDO = 4 * 60_000;

type Conteo = { vendidos: number; entraron: number; ultima_sesion_local?: { usuario: string | null; dispositivo: string; desde: string; hasta: string; registros: number; conflictos: number; subida_at: string } | null };

export function DiaFuncion() {
  const { pid = "" } = useParams();
  const navegar = useNavigate();
  const { acceso } = useEquipo();
  const { datos } = useCarga(() => leerFunciones(pid).catch(() => null), [pid]);
  const [funcion, setFuncion] = useState("");
  const [enLinea, setEnLinea] = useState<boolean | null>(null);
  const [resp, setResp] = useState<Respaldo | null>(null);
  const [sesion, setSesion] = useState<SesionLocal | null>(null);
  const [subida, setSubida] = useState<Subida | null>(null);
  const [conteo, setConteo] = useState<Conteo | null>(null);
  const [msg, setMsg] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [sinRespaldo, setSinRespaldo] = useState("");

  // Función: la que da el servidor; sin conexión, la última respaldada en este teléfono.
  useEffect(() => {
    if (funcion) return;
    if (datos?.inicial) setFuncion(datos.inicial);
    else if (datos === null) void ultimaRespaldada(pid).then((f) => f && setFuncion(f));
  }, [datos, funcion, pid]);

  useEffect(() => {
    if (!funcion) return;
    void Promise.all([leerRespaldo(funcion), leerSesion(funcion), leerSubida(funcion)]).then(([r, s, u]) => { setResp(r); setSesion(s); setSubida(u); });
  }, [funcion]);

  const revisar = useCallback(async () => {
    if (!funcion) return;
    const ok = await hayConexion(funcion);
    setEnLinea(ok);
    if (!ok) return;
    const { data } = await supabase.rpc("puerta_conteo", { p_performance: funcion });
    if (data) setConteo(data as Conteo);
    const r = await leerRespaldo(funcion);
    if (!r || Date.now() - r.g * 1000 > CADA_RESPALDO) {
      try { setResp(await bajarRespaldo(funcion, pid)); setSinRespaldo(""); } catch (e) { setSinRespaldo(e instanceof Error ? e.message : ""); }
    }
    void miCodigoVendedor().then((c) => Preferences.set({ key: "darf.vendedor", value: c })).catch(() => {});
  }, [funcion, pid]);
  useEffect(() => {
    void revisar();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") void revisar(); }, 20_000);
    const vuelve = () => void revisar();
    window.addEventListener("online", vuelve); window.addEventListener("offline", vuelve);
    return () => { clearInterval(t); window.removeEventListener("online", vuelve); window.removeEventListener("offline", vuelve); };
  }, [revisar]);

  const subirTodo = async () => {
    if (!sesion) return;
    setSubiendo(true); setMsg("");
    try {
      const u = await subir(sesion);
      setSubida(u); setSesion(await leerSesion(funcion));
      void revisar();
    } catch (e) { setMsg(e instanceof Error ? e.message : "No se pudo subir."); } finally { setSubiendo(false); }
  };

  const f = datos?.funciones.find((x) => x.id === funcion);
  const cuando = f?.starts_at ? fecha(f.starts_at) : resp ? fecha(new Date(resp.f[1] * 1000).toISOString()) : "";
  const obra = datos?.obra ?? resp?.f[2] ?? "Día de función";
  const pendientes = sesion?.registros.length ?? 0;
  // Sin conexión los permisos pueden no haber cargado: se deja trabajar y la base revisa al subir.
  const puerta = acceso ? can(acceso, pid, "puerta.validar") : true;
  const taquilla = acceso ? can(acceso, pid, "ventas.operar") : enLinea === false;

  if (subida) return <Resumen obra={obra} cuando={cuando} subida={subida} listo={async () => { await olvidarSubida(funcion); setSubida(null); }} />;

  const totalBoletos = resp?.b.length ?? 0;
  const pct = conteo && conteo.vendidos ? Math.round((conteo.entraron / conteo.vendidos) * 100) : 0;
  const u = conteo?.ultima_sesion_local;

  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 14, paddingBottom: 40 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Volver a="/equipo" className="circulo" etiqueta="Volver a Equipo" />
          <div style={{ minWidth: 0 }}>
            <span className="etiqueta">Día de función</span>
            <h1 className="titulo-seccion" style={{ margin: 0, fontSize: 24, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{obra}</h1>
          </div>
        </div>
        {datos && datos.funciones.length > 1 && (
          <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 2 }}>
            {datos.funciones.map((x) => (
              <button key={x.id} className="pildora" aria-pressed={x.id === funcion} onClick={() => { setFuncion(x.id); setConteo(null); }}
                style={{ border: "1px solid var(--linea)", whiteSpace: "nowrap", background: x.id === funcion ? "var(--texto)" : "transparent", color: x.id === funcion ? "var(--fondo)" : "var(--texto)" }}>
                {x.starts_at ? fecha(x.starts_at) : "Sin fecha"}
              </button>
            ))}
          </div>
        )}
        {!datos?.funciones.length && cuando && <span className="suave" style={{ fontSize: 13, fontWeight: 700 }}>{cuando}</span>}

        {pendientes > 0 && (
          <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10, borderColor: AMBAR }}>
            <span style={{ fontWeight: 800 }}>{pendientes === 1 ? "1 registro" : `${pendientes} registros`} sin internet en este teléfono</span>
            <span className="suave" style={{ fontSize: 13 }}>Desde las {hora(sesion!.desde)}. {enLinea ? "Ya hay conexión: súbelos para que los demás teléfonos los vean." : "Se suben en cuanto vuelva la conexión."}</span>
            <div style={{ display: "flex", gap: 8 }}>
              {enLinea && <button className="boton principal" style={{ flex: 1 }} disabled={subiendo} onClick={subirTodo}>{subiendo ? "Subiendo…" : "Subir todo"}</button>}
              <button className="boton contorno" style={{ flex: 1 }} onClick={() => navegar(`/equipo/funcion/${pid}/sin-internet/${funcion}`)}>Seguir sin internet</button>
            </div>
            {msg && <p className="aviso error" style={{ margin: 0 }}>{msg}</p>}
          </div>
        )}

        {enLinea === false && pendientes === 0 && (
          <div style={{ borderRadius: 22, padding: 16, background: "#2a1e08", border: `1px solid ${AMBAR}`, color: "#ffffff", display: "flex", flexDirection: "column", gap: 10 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 900, fontSize: 17 }}><Icono nombre="foco" tamano={20} color={AMBAR} /> No hay conexión con DARF</span>
            <span style={{ fontSize: 14, lineHeight: 1.5, color: "rgba(255,255,255,0.85)" }}>Puede ser el internet o el servidor. La puerta puede seguir, pero <b>con un solo teléfono</b>: si dos registran por su lado, el mismo boleto podría entrar dos veces.</span>
            {resp
              ? <span style={{ fontSize: 12.5, color: "rgba(255,255,255,0.7)" }}>Respaldo de las {hora(resp.g)} · {resp.b.length} boletos</span>
              : <span style={{ fontSize: 12.5, color: AMBAR }}>Este teléfono no tiene respaldo de la función. Usa otro teléfono que sí lo tenga.</span>}
            {resp && puerta && <button className="boton principal" onClick={() => navegar(`/equipo/funcion/${pid}/sin-internet/${funcion}`)}>Este teléfono sigue con la puerta</button>}
            <button className="boton texto" style={{ color: "rgba(255,255,255,0.75)" }} onClick={() => void revisar()}>Esperar a que vuelva</button>
          </div>
        )}

        {u && (
          <div className="tarjeta" style={{ padding: 14, fontSize: 13, lineHeight: 1.5 }}>
            La puerta siguió sin internet{u.usuario ? ` en el teléfono de ${u.usuario}` : ""} de {hora(u.desde)} a {hora(u.hasta)}; ya se subió ({u.registros} {u.registros === 1 ? "registro" : "registros"}{u.conflictos ? `, ${u.conflictos} para revisar` : ""}).
          </div>
        )}

        <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          {conteo ? (
            <>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                <span style={{ fontSize: 26, fontWeight: 900 }}>{conteo.entraron} <span className="suave" style={{ fontSize: 14, fontWeight: 700 }}>de {conteo.vendidos} entraron</span></span>
                <span style={{ fontWeight: 900 }}>{pct}%</span>
              </div>
              <div aria-hidden="true" style={{ height: 8, borderRadius: 4, background: "var(--linea)", overflow: "hidden" }}><div style={{ width: `${pct}%`, height: "100%", background: "#22c55e" }} /></div>
            </>
          ) : <span className="suave" style={{ fontSize: 13 }}>{enLinea === false ? "Sin conexión: el conteo en vivo vuelve con el internet." : "Cargando el conteo…"}</span>}
          <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 700, color: resp ? "#4ade80" : "var(--suave)" }}>
            <Icono nombre={resp ? "palomita" : "reloj"} tamano={16} grosor={2.4} />
            {resp ? `Listo para trabajar sin internet · respaldo de las ${hora(resp.g)} · ${totalBoletos} boletos` : sinRespaldo || (enLinea ? "Bajando el respaldo para trabajar sin internet…" : null) || "Sin respaldo en este teléfono"}
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {puerta && <Atajo icono="qr" t="Escanear puerta" s={enLinea === false ? "Usa el modo sin internet" : "En línea con todos"} onClick={() => navegar(enLinea === false && resp ? `/equipo/funcion/${pid}/sin-internet/${funcion}` : `/equipo/puerta/${pid}`)} />}
          {taquilla && <Atajo icono="boletos" t="Taquilla" s="Vender en puerta" onClick={() => navegar(enLinea === false && resp ? `/equipo/funcion/${pid}/sin-internet/${funcion}?vender=1` : `/equipo/taquilla/${pid}`)} />}
          <Atajo icono="regalo" t="Entregas" s="Beneficios de la función" onClick={() => navegar(enLinea === false && resp ? `/equipo/funcion/${pid}/sin-internet/${funcion}?entregas=1` : `/equipo/entregas/${pid}`)} />
          <Atajo icono="estrella" t="Lista VIP" s="Quién llega y a qué" onClick={() => navegar(`/equipo/vip/${pid}`)} />
        </div>
      </div>
    </main>
  );
}

function Atajo({ icono, t, s, onClick }: { icono: NombreIcono; t: string; s: string; onClick: () => void }) {
  return (
    <button className="tarjeta" onClick={onClick} style={{ padding: 14, minHeight: 92, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 6, textAlign: "left", color: "var(--texto)", cursor: "pointer" }}>
      <Icono nombre={icono} tamano={20} color="var(--acento)" />
      <span style={{ fontWeight: 800, fontSize: 14 }}>{t}</span>
      <span className="suave" style={{ fontSize: 12, fontWeight: 600 }}>{s}</span>
    </button>
  );
}

// ── Volvió el internet: lo que se subió y lo que hay que revisar ─────────────────────────────
function Resumen({ obra, cuando, subida, listo }: { obra: string; cuando: string; subida: Subida; listo: () => void }) {
  const porId = new Map(subida.resultados.map((r) => [r.local_id, r]));
  const cuenta = (t: Registro["tipo"]) => subida.registros.filter((r) => r.tipo === t && porId.get(r.local_id)?.resultado === "ok").length;
  const revisar = subida.registros.flatMap((r) => {
    const x = porId.get(r.local_id);
    if (!x) return [];
    const d = (x.detalle ?? {}) as Record<string, string | number | boolean | null>;
    if (x.resultado === "error") return [{ id: r.local_id, t: "No se pudo subir", s: "Se quedó en el teléfono; se reintenta en la siguiente subida." }];
    if (r.tipo === "entrada") {
      if (x.resultado === "ya_usado") return [{ id: r.local_id, t: `${d.lugar ?? "Boleto"} · también lo registró otro teléfono`, s: `${d.comprador ?? ""}${d.marcado_por ? ` · ${d.marcado_por}` : ""}${d.checked_in_at ? ` lo marcó a las ${hora(String(d.checked_in_at))}` : ""}. Pudo entrar dos veces.` }];
      if (x.resultado !== "ok") return [{ id: r.local_id, t: r.dudoso ? "Pasó sin estar en el respaldo" : "Entrada con problema", s: x.resultado === "no_encontrado" ? "El QR no existe en DARF. Revisa quién era." : x.resultado === "otra_funcion" ? "Era de otra función." : x.resultado === "cancelado" ? "El boleto estaba cancelado." : x.resultado === "no_aprobado" ? "La compra no estaba pagada." : x.resultado }];
      if (r.dudoso) return [{ id: r.local_id, t: "Pasó sin estar en el respaldo", s: "Ya existe y quedó registrado. Todo bien." }];
    }
    if (r.tipo === "venta") {
      if (x.resultado === "sin_cupo") return [{ id: r.local_id, t: `Venta de ${r.cantidad} sin cupo`, s: `${r.nombre || "Venta en taquilla"} · ${pesos(r.monto)}. Ya no había lugares en esa zona: revísala en Ventas.` }];
      if (d.revisar) return [{ id: r.local_id, t: `Venta ${d.order_code ?? ""} para revisar`, s: `${r.nombre || "Venta en taquilla"} · ${pesos(Number(d.total ?? r.monto))}` }];
    }
    if (r.tipo === "entrega" && x.resultado !== "ok") return [{ id: r.local_id, t: "Entrega con problema", s: x.resultado }];
    return [];
  });
  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 14, paddingBottom: 40 }}>
        <div>
          <span className="etiqueta">{obra}{cuando ? ` · ${cuando}` : ""}</span>
          <h1 className="titulo-seccion" style={{ margin: 0, fontSize: 26 }}>Volvió el internet</h1>
          <span className="suave" style={{ fontSize: 13 }}>Sin conexión de {hora(subida.desde)} a {hora(subida.hasta)}. Ya se subió todo.</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
          {([["Entradas", cuenta("entrada")], ["Entregas", cuenta("entrega")], ["Ventas", cuenta("venta")]] as const).map(([t, n]) => (
            <div key={t} className="tarjeta" style={{ padding: 12, display: "flex", flexDirection: "column" }}><b style={{ fontSize: 24 }}>{n}</b><span className="suave" style={{ fontSize: 12 }}>{t}</span></div>
          ))}
        </div>
        {revisar.length > 0 ? (
          <div className="tarjeta" style={{ padding: "4px 16px" }}>
            <span className="etiqueta" style={{ display: "block", padding: "10px 0 4px" }}>Para revisar · {revisar.length}</span>
            {revisar.map((x) => (
              <div key={x.id} style={{ padding: "10px 0", borderTop: "1px solid var(--linea)", display: "flex", flexDirection: "column", gap: 2 }}>
                <b style={{ fontSize: 14 }}>{x.t}</b><span className="suave" style={{ fontSize: 13, lineHeight: 1.45 }}>{x.s}</span>
              </div>
            ))}
          </div>
        ) : <Vacio texto="No hay nada que revisar." />}
        <p className="suave" style={{ margin: 0, fontSize: 12.5 }}>Los demás teléfonos ven el aviso de que la puerta siguió sin internet en este teléfono y ya se subió.</p>
        <button className="boton principal" onClick={listo}>Listo, seguir en línea</button>
      </div>
    </main>
  );
}

// ── Escáner y taquilla sin internet (un solo teléfono) ──────────────────────────────────────
const VISTA: Record<Local["r"] | "club", { fondo: string; tono: string; titulo: string; ok: boolean }> = {
  ok: { fondo: "#0f2a1c", tono: "#86efac", titulo: "Puede pasar", ok: true },
  ya_usado: { fondo: "#2a0f12", tono: "#fca5a5", titulo: "Ya entró", ok: false },
  cancelado: { fondo: "#2a0f12", tono: "#fca5a5", titulo: "Boleto cancelado", ok: false },
  no_aprobado: { fondo: "#2b1d08", tono: "#fcd34d", titulo: "Compra sin pagar", ok: false },
  no_encontrado: { fondo: "#2a1e08", tono: AMBAR, titulo: "No está en el respaldo", ok: false },
  club: { fondo: "#2b1d08", tono: "#fcd34d", titulo: "Pase del Club Fan", ok: false },
};

export function PuertaLocal() {
  const { pid = "", fid = "" } = useParams();
  const navegar = useNavigate();
  const [params] = useSearchParams();
  const [resp, setResp] = useState<Respaldo | null>(null);
  const [sesion, setSesion] = useState<SesionLocal | null>(null);
  const [res, setRes] = useState<Local | { r: "club" } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [hoja, setHoja] = useState<"" | "buscar" | "entregas" | "vender">(params.get("vender") ? "vender" : params.get("entregas") ? "entregas" : "");
  const [volvio, setVolvio] = useState(false);
  const [camaraError, setCamaraError] = useState("");

  useEffect(() => { void Promise.all([leerRespaldo(fid), empezarSesion(fid)]).then(([r, s]) => { setResp(r); setSesion(s); }); }, [fid]);
  useEffect(() => {
    const t = setInterval(() => { void hayConexion(fid, 4000).then(setVolvio); }, 15_000);
    return () => clearInterval(t);
  }, [fid]);

  const lista = useMemo(() => (resp ? boletos(resp, sesion) : []), [resp, sesion]);
  const entraron = lista.filter((b) => b.entro).length + (sesion?.registros.filter((r) => r.tipo === "entrada" && r.dudoso).length ?? 0);
  const anotar = async (r: Registro) => { if (sesion) setSesion(await agregar(sesion, r)); };

  const leer = useCallback(async (code: string) => {
    if (!resp || !sesion) return;
    setOcupado(true);
    try {
      if (esPaseClub(code)) { setRes({ r: "club" }); void vibrar(false); return; }
      const v = await validar(resp, sesion, code);
      setRes(v); void vibrar(v.r === "ok");
      if (v.r === "ok") setSesion(await agregar(sesion, { tipo: "entrada", local_id: nuevoId(), token: code.trim(), ref: v.b.ref, huella: v.b.huella, at: new Date().toISOString(), dudoso: false }));
    } finally { setOcupado(false); }
  }, [resp, sesion]);

  const dejarPasar = async () => {
    if (!res || res.r !== "no_encontrado") return;
    await anotar({ tipo: "entrada", local_id: nuevoId(), token: res.token, ref: null, huella: res.huella, at: new Date().toISOString(), dudoso: true });
    setRes(null); void vibrar(true);
  };

  if (!resp) {
    return (
      <main className="pantalla"><div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <Volver a={`/equipo/funcion/${pid}`} className="circulo" etiqueta="Volver" />
        <Vacio texto="Este teléfono no tiene el respaldo de esta función. Ábrela con internet para bajarlo." />
      </div></main>
    );
  }
  const v = res ? VISTA[res.r] : null;
  const b = res && "b" in res ? res.b : null;
  const boton = { background: "rgba(0,0,0,0.6)", color: "#ffffff", border: "none" };

  return (
    <main style={{ position: "fixed", inset: 0, background: "#050506", color: "#ffffff", overflow: "hidden" }}>
      {!hoja && <Camara busy={ocupado} onCode={leer} onRepetido={leer} onError={setCamaraError} />}
      <div style={{ position: "absolute", top: "calc(var(--arriba) + 8px)", left: 16, right: 16, display: "flex", flexDirection: "column", gap: 8, zIndex: 2 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button aria-label="Cerrar" onClick={() => navegar(`/equipo/funcion/${pid}`)} style={{ ...boton, width: 44, height: 44, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="x" tamano={20} grosor={2} /></button>
          <div style={{ flex: 1, minHeight: 44, borderRadius: 22, background: "#2a1e08", border: `1px solid ${AMBAR}`, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "0 12px", fontSize: 13, fontWeight: 800, color: AMBAR }}>
            <Icono nombre="foco" tamano={16} /> Sin internet · solo este teléfono
          </div>
        </div>
        <div style={{ alignSelf: "center", padding: "7px 14px", borderRadius: 100, background: "rgba(0,0,0,0.6)", fontSize: 13, fontWeight: 800 }}>{entraron} de {lista.length} entraron · {sesion?.registros.length ?? 0} por subir</div>
        {volvio && (
          <button onClick={() => navegar(`/equipo/funcion/${pid}`)} style={{ minHeight: 44, borderRadius: 22, border: "none", background: "#22c55e", color: "#052e16", fontFamily: "inherit", fontSize: 13, fontWeight: 900 }}>
            Volvió el internet · subir todo
          </button>
        )}
      </div>
      {camaraError && !res && <p style={{ position: "absolute", top: "38%", left: 24, right: 24, textAlign: "center", fontSize: 14, lineHeight: 1.5, zIndex: 2 }}>{camaraError}</p>}

      <div style={{ position: "absolute", left: 12, right: 12, bottom: "calc(var(--abajo) + 12px)", zIndex: 3, display: "flex", flexDirection: "column", gap: 8 }}>
        {res && v && (
          <section aria-live="assertive" style={{ borderRadius: 26, background: v.fondo, padding: 18, display: "flex", flexDirection: "column", gap: 10, maxHeight: "52vh", overflowY: "auto" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ width: 50, height: 50, borderRadius: 25, background: v.ok ? "#22c55e" : res.r === "no_encontrado" || res.r === "club" ? AMBAR : "#ef4444", color: v.ok || res.r === "no_encontrado" || res.r === "club" ? "#052e16" : "#ffffff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icono nombre={v.ok ? "palomita" : res.r === "no_encontrado" || res.r === "club" ? "foco" : "x"} tamano={28} grosor={3} />
              </span>
              <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ fontSize: 24, fontWeight: 900, lineHeight: 1.05 }}>{v.titulo}</span>
                {b && <span style={{ fontSize: 14, fontWeight: 700, color: v.tono }}>{b.lugar} · {b.comprador}</span>}
                {b && b.deOrden[1] > 1 && <span style={{ fontSize: 12.5, opacity: 0.8 }}>Boleto {b.deOrden[0]} de {b.deOrden[1]} · Orden {b.orden}</span>}
              </div>
            </div>
            {res.r === "ya_usado" && res.cuando && <p style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Entró a las {hora(res.cuando)}. No lo dejes pasar otra vez.</p>}
            {res.r === "no_aprobado" && <p style={{ margin: 0, fontSize: 14 }}>Su compra no estaba pagada al hacer el respaldo. Pide su comprobante.</p>}
            {res.r === "club" && <p style={{ margin: 0, fontSize: 14 }}>Las visitas del Club Fan se suman con internet. Escanea su boleto.</p>}
            {res.r === "no_encontrado" && (
              <>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>Pudo comprarse después de las {hora(resp.g)}, o ser de otra función. Pide ver su compra o su comprobante. Si lo dejas pasar, se revisa al volver el internet.</p>
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="boton contorno" style={{ flex: 1, color: "#ffffff", borderColor: "rgba(255,255,255,0.35)" }} onClick={() => setRes(null)}>No pasa</button>
                  <button className="boton" style={{ flex: 1, background: AMBAR, color: "#0b0b0b" }} onClick={dejarPasar}>Pasa (se revisa)</button>
                </div>
              </>
            )}
            {b && (res.r === "ok" || res.r === "ya_usado") && b.beneficios.length > 0 && <Beneficios b={b} entregar={(id) => anotar({ tipo: "entrega", local_id: nuevoId(), ref: b.ref, beneficio_id: id, at: new Date().toISOString() })} />}
          </section>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <Chip onClick={() => setHoja("buscar")} icono="buscar">Buscar</Chip>
          {(resp.e?.length ?? 0) > 0 && <Chip onClick={() => setHoja("entregas")} icono="regalo">Entregas</Chip>}
          {resp.z.length > 0 && <Chip onClick={() => setHoja("vender")} icono="boletos">Vender</Chip>}
        </div>
      </div>

      {(hoja === "buscar" || hoja === "entregas") && (
        <BuscarLocal lista={lista} soloEntregas={hoja === "entregas"} cerrar={() => setHoja("")}
          marcar={(x) => anotar({ tipo: "entrada", local_id: nuevoId(), token: null, ref: x.ref, huella: x.huella, at: new Date().toISOString(), dudoso: false })}
          entregar={(x, id) => anotar({ tipo: "entrega", local_id: nuevoId(), ref: x.ref, beneficio_id: id, at: new Date().toISOString() })} />
      )}
      {hoja === "vender" && sesion && <VenderLocal resp={resp} sesion={sesion} cerrar={() => setHoja("")} anotar={anotar} />}
    </main>
  );
}

function Chip({ children, icono, onClick }: { children: ReactNode; icono: NombreIcono; onClick: () => void }) {
  return (
    <button onClick={onClick} style={{ flex: 1, minHeight: 46, borderRadius: 23, border: "1px solid rgba(255,255,255,0.25)", background: "rgba(0,0,0,0.6)", color: "#ffffff", fontFamily: "inherit", fontSize: 13, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
      <Icono nombre={icono} tamano={18} />{children}
    </button>
  );
}

function Beneficios({ b, entregar }: { b: Boleto; entregar: (id: string) => void }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {b.beneficios.map((x) => (
        <div key={x.id} style={{ padding: 10, borderRadius: 14, background: "rgba(215,187,95,0.10)", border: "1px solid rgba(215,187,95,0.35)", display: "flex", alignItems: "center", gap: 10 }}>
          <Icono nombre="regalo" tamano={20} color="#d7bb5f" />
          <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
            <b style={{ fontSize: 13 }}>{x.nombre}</b>
            {x.entregado ? <span style={{ fontSize: 11.5, color: "#86efac" }}>Entregado a las {hora(x.entregado)}</span> : null}
          </span>
          {!x.entregado && <button onClick={() => entregar(x.id)} style={{ minHeight: 36, padding: "0 12px", borderRadius: 18, border: "none", background: "#d7bb5f", color: "#0b0b0b", fontFamily: "inherit", fontSize: 11, fontWeight: 800 }}>Entregar</button>}
        </div>
      ))}
    </div>
  );
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function BuscarLocal({ lista, soloEntregas, cerrar, marcar, entregar }: { lista: Boleto[]; soloEntregas: boolean; cerrar: () => void; marcar: (b: Boleto) => void; entregar: (b: Boleto, id: string) => void }) {
  const [q, setQ] = useState("");
  const [ver, setVer] = useState<"por" | "ya">("por");
  const t = norm(q.trim());
  const base = soloEntregas ? lista.filter((b) => b.beneficios.length && (ver === "por" ? b.beneficios.some((x) => !x.entregado) : b.beneficios.every((x) => x.entregado))) : lista;
  const filas = (t.length >= 2 ? base.filter((b) => norm(`${b.comprador} ${b.lugar} ${b.orden}`).includes(t)) : soloEntregas ? base : []).slice(0, 40);
  const porEntregar = lista.filter((b) => b.beneficios.some((x) => !x.entregado)).length;
  return (
    <Hoja titulo={soloEntregas ? "Entregas" : "Buscar en el respaldo"} cerrar={cerrar}>
      {soloEntregas && (
        <div role="tablist" className="segmentos">
          <button role="tab" aria-selected={ver === "por"} onClick={() => setVer("por")}>Por entregar {porEntregar}</button>
          <button role="tab" aria-selected={ver === "ya"} onClick={() => setVer("ya")}>Entregadas</button>
        </div>
      )}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar nombre, asiento u orden" aria-label="Buscar"
        style={{ height: 48, borderRadius: 14, border: "1px solid var(--linea)", background: "var(--tarjeta)", color: "var(--texto)", padding: "0 14px", fontFamily: "inherit", fontSize: 16 }} />
      {filas.map((b) => (
        <div key={b.ref} style={{ padding: "10px 0", borderBottom: "1px solid var(--linea)", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
              <b style={{ fontSize: 14 }}>{b.comprador} · {b.lugar}</b>
              <span className="suave" style={{ fontSize: 12 }}>{b.orden}{b.entro ? ` · entró a las ${hora(b.entro)}` : b.estado === 1 ? " · cancelado" : b.estado === 2 ? " · sin pagar" : ""}</span>
            </div>
            {!soloEntregas && !b.entro && b.estado === 0 && <button className="boton" style={{ minHeight: 38, padding: "0 12px", background: "#22c55e", color: "#052e16", fontSize: 12 }} onClick={() => marcar(b)}>Marcar entrada</button>}
          </div>
          {soloEntregas && b.beneficios.map((x) => (
            <div key={x.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Icono nombre="regalo" tamano={16} color="#d7bb5f" />
              <span style={{ flex: 1, fontSize: 13, fontWeight: 700 }}>{x.nombre}</span>
              {x.entregado ? <span style={{ fontSize: 12, color: "#4ade80" }}>Entregado {hora(x.entregado)}</span>
                : <button className="boton" style={{ minHeight: 34, padding: "0 12px", background: "#d7bb5f", color: "#0b0b0b", fontSize: 11 }} onClick={() => entregar(b, x.id)}>Entregar</button>}
            </div>
          ))}
        </div>
      ))}
      {t.length >= 2 && filas.length === 0 && <p className="suave" style={{ margin: 0, fontSize: 13 }}>Nada con esa búsqueda en el respaldo.</p>}
    </Hoja>
  );
}

function VenderLocal({ resp, sesion, cerrar, anotar }: { resp: Respaldo; sesion: SesionLocal; cerrar: () => void; anotar: (r: Registro) => Promise<void> }) {
  const zs = zonas(resp, sesion);
  const [zona, setZona] = useState(zs.find((z) => z.quedan > 0)?.id ?? zs[0]?.id ?? "");
  const [cantidad, setCantidad] = useState(1);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [monto, setMonto] = useState("");
  const [hecho, setHecho] = useState<string | null>(null);
  const z = zs.find((x) => x.id === zona);
  const total = monto.trim() ? Number(monto.replace(/[$,\s]/g, "")) : (z?.precio ?? 0) * cantidad;
  const vender = async () => {
    if (!z || cantidad < 1 || cantidad > z.quedan || !Number.isFinite(total) || total < 0) return;
    const { value } = await Preferences.get({ key: "darf.vendedor" });
    await anotar({ tipo: "venta", local_id: nuevoId(), zone_id: z.id, cantidad, nombre: nombre.trim(), telefono: telefono.trim(), monto: total, seller_codigo: value || null, at: new Date().toISOString() });
    setHecho(`Apuntado: ${cantidad} ${cantidad === 1 ? "boleto" : "boletos"} de ${z.nombre}. Cobra ${pesos(total)} en efectivo. Puede pasar; la orden se crea al volver el internet.`);
    setCantidad(1); setNombre(""); setTelefono(""); setMonto("");
  };
  return (
    <Hoja titulo="Vender sin internet" cerrar={cerrar}>
      <p className="suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>Solo entrada general y en efectivo. Los lugares que quedan son los del respaldo menos lo que vendas aquí.</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {zs.map((x) => (
          <button key={x.id} className="pildora" aria-pressed={x.id === zona} disabled={x.quedan === 0} onClick={() => setZona(x.id)}
            style={{ border: "1px solid var(--linea)", background: x.id === zona ? "var(--texto)" : "transparent", color: x.id === zona ? "var(--fondo)" : "var(--texto)", opacity: x.quedan ? 1 : 0.45 }}>
            {x.nombre} · {pesos(x.precio)} · quedan {x.quedan}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ flex: 1, fontWeight: 700 }}>Cantidad</span>
        <button className="circulo" aria-label="Menos" onClick={() => setCantidad((n) => Math.max(1, n - 1))}>−</button>
        <b style={{ fontSize: 20, minWidth: 28, textAlign: "center" }}>{cantidad}</b>
        <button className="circulo" aria-label="Más" onClick={() => setCantidad((n) => Math.min(z?.quedan ?? 1, n + 1))}>+</button>
      </div>
      <label className="campo">Nombre (opcional)<input value={nombre} onChange={(e) => setNombre(e.target.value)} /></label>
      <label className="campo">Teléfono (opcional)<input inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} /></label>
      <label className="campo">Total cobrado<input inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder={pesos((z?.precio ?? 0) * cantidad)} /></label>
      {hecho && <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "#4ade80" }}>{hecho}</p>}
      <button className="boton principal" disabled={!z || z.quedan < cantidad} onClick={vender}>Cobrar {pesos(Number.isFinite(total) ? total : 0)} en efectivo</button>
    </Hoja>
  );
}
