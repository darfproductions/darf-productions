import { useEffect, useState, type ReactNode } from "react";
import { bancoDeClabe, clabeValida, formatearClabe, limpiarClabe } from "@/lib/clabe-rules";
import { diaDePago, lineaParte } from "@/lib/honorarios-rules";
import { estadoPago, METODO_HON, porObra, textoEstado, totalesHon, type EstadoPago, type MiPago } from "@/lib/mis-honorarios-rules";
import { httpsOrNull, LISTAS, parseList, TESITURAS, trayectoriaDe, usuarioRed, type Habilidades, type ProProfile, type Trayecto } from "@/lib/pro-rules";
import { edad } from "@/lib/member-rules";
import { compressImage } from "@/lib/image-compress";
import { mensajeError } from "@/lib/errores";
import { Icono } from "~/componentes/Icono";
import { leerPerfil } from "~/lib/cuenta";
import { env } from "~/lib/env";
import { useSesion } from "~/lib/sesion";
import { guardarReciboHonorarios } from "~/lib/recibo-honorarios";
import { supabase } from "~/lib/supabase";
import { abrir, useCarga } from "~/lib/usar";
import { useNavigate } from "react-router";
import { Marco } from "./CuentaSecciones";

// Mis honorarios (0150/0152/0161) y Perfil profesional (0057), nativos. Igual que /cuenta/honorarios y
// /cuenta/perfil-profesional en la web: la base (RLS y RPC) decide qué ve y qué puede editar cada quien.

type Msg = { ok: boolean; t: string } | null;
const pesos = (n: number) => `$${Number(n).toLocaleString("es-MX")}`;
const pesos2 = (n: number) => `$${Number(n).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`;
const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const nombreMes = (periodo: string) => mayus(new Date(`${periodo.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }));
const diaMx = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "long" });

function Aviso({ m }: { m: Msg }) {
  return m ? <p className={`aviso ${m.ok ? "" : "error"}`} role="status" style={{ margin: 0 }}>{m.t}</p> : null;
}
function Bloque({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <section className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
      {titulo && <h2 className="titulo-seccion">{titulo}</h2>}
      {children}
    </section>
  );
}

// ── Mis honorarios ───────────────────────────────────────────────────────────────────────────────────────────────
// 0175: cada pago dice cómo se pagó (transferencia o efectivo); el efectivo cuenta hasta que confirmas que lo recibiste;
// si algo no llegó, lo avisas con una nota. Arriba, lo cobrado, lo que falta confirmar y lo pendiente; luego por obra.
type Fila = Omit<MiPago, "tipo" | "id" | "titulo"> & { periodo?: string; cierre_id?: string; titulo?: string | null; fondo_aplicado?: boolean };
type DatosPagoFila = { metodo: "transferencia" | "efectivo"; titular: string | null; banco: string | null; clabe: string | null } | null;
type Pago = MiPago & { fondo_aplicado?: boolean };

async function leerHonorarios() {
  // "*": así funciona aunque la base todavía no tenga las columnas de 0175.
  // 0186: las cabezas de DARF pueden leer las filas de todos (también hon_datos_pago); aquí solo van las mías (mis_personas).
  const { data: ids } = await supabase.rpc("mis_personas");
  const mias = ((ids ?? []) as (string | { mis_personas: string })[]).map((x) => (typeof x === "string" ? x : x.mis_personas));
  const sinNadie = ["00000000-0000-0000-0000-000000000000"];
  const [m, c, ob, a, dp] = await Promise.all([
    supabase.from("hon_mes_personas").select("*").in("person_id", mias.length ? mias : sinNadie).order("periodo", { ascending: false }),
    supabase.from("hon_cierre_personas").select("*").in("person_id", mias.length ? mias : sinNadie),
    supabase.rpc("mis_honorarios_obras"),
    supabase.rpc("mis_honorarios_aplica"),
    supabase.from("hon_datos_pago").select("metodo, titular, banco, clabe").in("person_id", mias.length ? mias : sinNadie).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const extra = (x: Fila) => ({ metodo: x.metodo ?? null, no_llego_at: x.no_llego_at ?? null, no_llego_nota: x.no_llego_nota ?? null });
  const meses: Pago[] = ((m.data ?? []) as Fila[]).map((x) => ({ ...x, ...extra(x), tipo: "mes", id: x.periodo!, titulo: nombreMes(x.periodo!) }));
  const cierres: Pago[] = ((c.data ?? []) as Fila[])
    .map((x) => ({ ...x, ...extra(x), tipo: "cierre" as const, id: x.cierre_id!, titulo: x.titulo ?? "Cierre de temporada" }))
    .sort((x, y) => (y.pagado_at ?? "9").localeCompare(x.pagado_at ?? "9"));
  const pagos = [...meses, ...cierres];
  const paths = pagos.map((x) => x.comprobante_path).filter((x): x is string => !!x);
  const firmadas = paths.length ? (await supabase.storage.from("honorarios").createSignedUrls(paths, 600)).data ?? [] : [];
  const urls = new Map(firmadas.filter((x) => x.signedUrl).map((x) => [x.path as string, x.signedUrl as string]));
  const obras = new Map(((ob.data ?? []) as { clave: string; production_id: string; nombre: string }[]).map((o) => [o.clave, o]));
  return { meses, cierres, pagos, obras, aplica: a.data === true, datosPago: (dp.data as DatosPagoFila) ?? null, urls };
}

const TONO_ESTADO: Record<EstadoPago, { fondo: string; texto: string }> = {
  pendiente: { fondo: "var(--linea-2, var(--linea))", texto: "var(--suave)" },
  por_confirmar: { fondo: "rgba(245,158,11,0.16)", texto: "#d97706" },
  no_llego: { fondo: "rgba(220,38,38,0.14)", texto: "#dc2626" },
  recibido: { fondo: "rgba(34,197,94,0.16)", texto: "#16a34a" },
};

export function MisHonorarios() {
  const [version, setVersion] = useState(0);
  const { datos, cargando, error } = useCarga(leerHonorarios, [version]);
  const [msg, setMsg] = useState<Msg>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const anio = String(new Date().getFullYear());
  const t = datos ? totalesHon(datos.pagos, anio) : null;
  const obras = datos ? porObra(datos.pagos, datos.obras) : [];
  const porConfirmar = datos?.pagos.filter((p) => ["por_confirmar", "no_llego"].includes(estadoPago(p))) ?? [];

  const correr = async (accion: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setOcupado(true);
    const { error } = await accion();
    setOcupado(false);
    setMsg(error ? { ok: false, t: mensajeError(error) } : { ok: true, t: ok });
    if (!error) { setAbierto(null); setNota(""); setVersion((v) => v + 1); }
  };
  const meLlego = (p: Pago) => correr(() => (p.tipo === "mes" ? supabase.rpc("hon_ya_me_llego", { p_periodo: p.id }) : supabase.rpc("hon_cierre_me_llego", { p_cierre: p.id })),
    "Gracias: quedó registrado que te llegó.");
  const noLlego = (p: Pago) => correr(() => (p.tipo === "mes"
    ? supabase.rpc("hon_no_me_llego", { p_periodo: p.id, p_nota: nota.trim() || null })
    : supabase.rpc("hon_cierre_no_me_llego", { p_cierre: p.id, p_nota: nota.trim() || null })), "Avisamos a DARF que no te llegó. Te van a contactar.");

  const pildora = (p: Pago) => {
    const e = estadoPago(p);
    return <span className="pildora" style={{ background: TONO_ESTADO[e].fondo, color: TONO_ESTADO[e].texto, textTransform: "none", letterSpacing: 0, fontSize: 11 }}>{textoEstado(p)}</span>;
  };
  const detalle = (p: Pago) => [p.pagado_at && `${p.metodo ? METODO_HON[p.metodo] : "Pagado"} el ${diaMx(p.pagado_at)}`, p.folio && `Recibo ${p.folio}`].filter(Boolean).join(" · ");

  const sinPagos = datos && datos.pagos.length === 0;
  return (
    <Marco titulo="Mis honorarios" intro="Lo que DARF te ha pagado: cuánto, cuándo, cómo y de qué obra.">
      {cargando && !datos && <div className="esqueleto" style={{ height: 180 }} />}
      {error && <p className="aviso error">No pudimos cargar tus honorarios. Revisa tu conexión.</p>}
      <Aviso m={msg} />
      {datos?.aplica && !datos.datosPago && (
        <Bloque titulo="Cómo quiero cobrar"><DatosPago inicial={null} /></Bloque>
      )}
      {datos && !datos.aplica && sinPagos && (
        <p className="aviso">Mis honorarios es para el equipo creativo de las obras y el elenco de las obras profesionales.</p>
      )}
      {datos?.aplica && sinPagos && <p className="aviso">Todavía no hay pagos para ti. Aquí vas a ver cada pago: cuánto, cuándo y de qué.</p>}

      {datos && t && !sinPagos && (
        <>
          <Bloque>
            <span className="suave" style={{ fontSize: 13 }}>Cobrado en {anio}</span>
            <span style={{ fontSize: 34, fontWeight: 900, marginTop: -8, letterSpacing: "-0.02em" }}>{pesos(t.delAnio)}</span>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, borderTop: "1px solid var(--linea)", paddingTop: 12 }}>
              {[["En total", t.cobrado], ["Por confirmar", t.porConfirmar], ["Pendiente", t.pendiente]].map(([l, n]) => (
                <span key={l as string} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span className="suave" style={{ fontSize: 11, fontWeight: 700 }}>{l}</span>
                  <span style={{ fontSize: 16, fontWeight: 800 }}>{pesos(n as number)}</span>
                </span>
              ))}
            </div>
          </Bloque>

          {porConfirmar.map((p) => {
            const efectivo = p.metodo === "efectivo";
            const url = p.comprobante_path ? datos.urls.get(p.comprobante_path) : undefined;
            return (
              <section key={`c-${p.tipo}-${p.id}`} className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10, borderColor: estadoPago(p) === "no_llego" ? "#dc2626" : "#d97706" }}>
                <span className="etiqueta">{efectivo ? "¿Recibiste este efectivo?" : "¿Te llegó esta transferencia?"}</span>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
                  <span style={{ fontWeight: 800 }}>{p.titulo}</span>
                  <span style={{ fontSize: 24, fontWeight: 900 }}>{pesos(p.pago)}</span>
                </div>
                <span className="suave" style={{ fontSize: 13 }}>{detalle(p)}</span>
                {estadoPago(p) === "no_llego" && <span style={{ fontSize: 13 }}>Avisaste que no te llegó{p.no_llego_nota ? `: “${p.no_llego_nota}”` : ""}. DARF lo va a revisar contigo.</span>}
                {url && <button className="liga" style={{ fontSize: 13, fontWeight: 700, textAlign: "left" }} onClick={() => void abrir(url)}>Ver comprobante</button>}
                {abierto === `${p.tipo}-${p.id}` ? (
                  <>
                    <label className="campo">¿Qué pasó? (opcional)<input value={nota} maxLength={300} onChange={(e) => setNota(e.target.value)} /></label>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button className="boton contorno" style={{ flex: 1, minHeight: 44 }} onClick={() => setAbierto(null)}>Cancelar</button>
                      <button className="boton principal" style={{ flex: 2, minHeight: 44 }} disabled={ocupado} onClick={() => void noLlego(p)}>Avisar a DARF</button>
                    </div>
                  </>
                ) : (
                  <div style={{ display: "flex", gap: 8 }}>
                    {estadoPago(p) === "por_confirmar" && <button className="boton contorno" style={{ flex: 1, minHeight: 44 }} onClick={() => { setAbierto(`${p.tipo}-${p.id}`); setNota(""); }}>No me llegó</button>}
                    <button className="boton" style={{ flex: 2, minHeight: 44, background: "#22c55e", color: "#052e16" }} disabled={ocupado} onClick={() => void meLlego(p)}>{efectivo ? "Sí lo recibí" : "Ya me llegó"}</button>
                  </div>
                )}
              </section>
            );
          })}

          {obras.length > 0 && (
            <>
              <h2 className="titulo-seccion" style={{ marginTop: 6 }}>Por obra</h2>
              <div className="tarjeta lista">
                {obras.map((o) => (
                  <div key={o.clave} className="fila" style={{ cursor: "default" }}>
                    <span className="crece">{o.nombre}</span>
                    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                      <span style={{ fontWeight: 800 }}>{pesos(Math.round(o.total))}</span>
                      {o.cobrado < o.total && <span className="suave" style={{ fontSize: 11, fontWeight: 600 }}>{pesos(Math.round(o.cobrado))} cobrado</span>}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}

          <h2 className="titulo-seccion" style={{ marginTop: 6 }}>Pagos</h2>
          {datos.pagos.map((p) => {
            const url = p.comprobante_path ? datos.urls.get(p.comprobante_path) : undefined;
            const [a, mm] = p.tipo === "mes" ? p.id.split("-").map(Number) : [0, 0];
            return (
              <Bloque key={`${p.tipo}-${p.id}`}>
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
                  <h3 className="titulo-seccion" style={{ margin: 0, fontSize: 17 }}>{p.titulo}</h3>
                  <span style={{ fontSize: 20, fontWeight: 900 }}>{pesos(p.pago)}</span>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  {pildora(p)}
                  {detalle(p) && <span className="suave" style={{ fontSize: 12 }}>{detalle(p)}</span>}
                </div>
                <details>
                  <summary className="suave" style={{ fontSize: 13, fontWeight: 700, cursor: "pointer" }}>De dónde sale</summary>
                  <ul className="suave" style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
                    {p.partes.map((x, i) => <li key={i}>{lineaParte(x, [])}</li>)}
                  </ul>
                  <p className="suave" style={{ margin: "6px 0 0", fontSize: 12, lineHeight: 1.5 }}>
                    Suma {pesos2(p.bruto)}, redondeado hacia abajo a 10 pesos.
                    {p.fondo_aplicado ? " Este mes se aplicó el fondo creativo común." : ""}
                    {p.tipo === "mes" ? ` Día de pago: lunes ${new Date(`${diaDePago(a, mm)}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "UTC" })}.` : ""}
                  </p>
                </details>
                {(url || p.folio) && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {url && <button className="boton contorno" style={{ minHeight: 40, fontSize: 11 }} onClick={() => void abrir(url)}>Ver comprobante</button>}
                    {p.folio && <button className="boton contorno" style={{ minHeight: 40, fontSize: 11 }} onClick={() => void guardarReciboHonorarios({
                      folio: p.folio!, nombre: (p as Pago & { nombre?: string }).nombre ?? "", pagado_at: p.pagado_at ?? new Date().toISOString(),
                      pago: p.pago, bruto: p.bruto, partes: p.partes,
                      concepto: p.tipo === "mes" ? `Honorarios de ${p.titulo.toLowerCase()} (mensualidades de los talleres)` : `Honorarios del cierre de temporada${p.titulo ? `: ${p.titulo}` : ""}`,
                    }).catch(() => setMsg({ ok: false, t: "No se pudo preparar el recibo." }))}>Recibo {p.folio}</button>}
                  </div>
                )}
              </Bloque>
            );
          })}
        </>
      )}

      {datos?.aplica && datos.datosPago && (
        <Bloque titulo="Cómo quiero cobrar"><DatosPago inicial={datos.datosPago} /></Bloque>
      )}
    </Marco>
  );
}

function DatosPago({ inicial }: { inicial: DatosPagoFila }) {
  const [metodo, setMetodo] = useState<"transferencia" | "efectivo">(inicial?.metodo ?? "transferencia");
  const [clabe, setClabe] = useState(inicial?.clabe ? formatearClabe(inicial.clabe) : "");
  const [titular, setTitular] = useState(inicial?.titular ?? "");
  const [banco, setBanco] = useState(inicial?.banco ?? "");
  const [msg, setMsg] = useState<Msg>(null);
  const [guardando, setGuardando] = useState(false);
  const d = limpiarClabe(clabe);
  const aviso = d.length === 0 ? null : d.length < 18 ? `${d.length} de 18 dígitos` : clabeValida(d) ? null : "Esta CLABE no es válida: revisa los dígitos.";

  const guardar = async () => {
    if (d.length !== 18) return setMsg({ ok: false, t: "Pon tu CLABE de 18 dígitos: aunque prefieras efectivo, necesitamos tu información de cuenta." });
    if (titular.trim().length < 2) return setMsg({ ok: false, t: "Pon el nombre del titular de la cuenta." });
    setGuardando(true);
    const { error } = await supabase.rpc("hon_mis_datos_pago_guardar", { p_metodo: metodo, p_titular: titular.trim().slice(0, 120), p_banco: banco.slice(0, 60), p_clabe: d });
    setGuardando(false);
    setMsg(error ? { ok: false, t: mensajeError(error) } : { ok: true, t: "Guardado. Ya lo ven para tus pagos." });
  };

  return (
    <>
      <span style={{ fontSize: 13, fontWeight: 700 }}>¿Cómo prefieres que te paguen?</span>
      <div role="radiogroup" className="segmentos">
        {(["transferencia", "efectivo"] as const).map((m) => (
          <button key={m} role="radio" aria-checked={metodo === m} onClick={() => setMetodo(m)}>{m === "transferencia" ? "Transferencia" : "Efectivo"}</button>
        ))}
      </div>
      <label className="campo">CLABE
        <input inputMode="numeric" autoComplete="off" placeholder="18 dígitos" value={clabe} style={{ fontFamily: "ui-monospace, monospace", letterSpacing: "0.05em" }}
          onChange={(e) => { setClabe(e.target.value); const b = bancoDeClabe(e.target.value); if (b && !banco) setBanco(b); }} />
        <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>Aunque prefieras efectivo, necesitamos tu información de cuenta.</span>
        {aviso && <span style={{ fontSize: 12, color: "#d97706" }}>{aviso}</span>}
        {d.length === 18 && !aviso && <span style={{ fontSize: 12, color: "#16a34a" }}>CLABE válida{bancoDeClabe(d) ? ` · ${bancoDeClabe(d)}` : ""}</span>}
      </label>
      <label className="campo">Titular de la cuenta<input value={titular} onChange={(e) => setTitular(e.target.value)} placeholder="Como aparece en el banco" /></label>
      <label className="campo">Banco<input value={banco} onChange={(e) => setBanco(e.target.value)} /></label>
      <Aviso m={msg} />
      <button className="boton principal" disabled={guardando || d.length !== 18 || !!aviso} onClick={guardar}>{guardando ? "Guardando…" : "Guardar"}</button>
      <p className="suave" style={{ margin: 0, fontSize: 12 }}>Solo la ven las cabezas de DARF para hacerte los depósitos.</p>
    </>
  );
}

// ── Perfil profesional ───────────────────────────────────────────────────────────────────────────────────────────
type Foto = { id: string; path: string; orden: number };
const perfilUrl = (path: string) => `${env.supabaseUrl}/storage/v1/object/public/perfiles/${path.split("/").map(encodeURIComponent).join("/")}`;
const TIPOS = ["image/jpeg", "image/png", "image/webp"];
const VACIO: Trayecto = { obra: "", papel: "", compania: "", anio: "" };

async function leerPro(uid: string) {
  const [{ data: pid, error }, perfil] = await Promise.all([supabase.rpc("my_person"), leerPerfil(uid)]);
  if (error || !pid) return { pid: null, pro: null, fotos: [] as Foto[], menor: false, nombre: perfil?.nombre ?? "" };
  const [p, f] = await Promise.all([
    supabase.from("pro_profiles").select("*").eq("person_id", pid).maybeSingle(),
    supabase.from("pro_photos").select("id, path, orden").eq("person_id", pid).order("orden"),
  ]);
  const e = edad(perfil?.fecha_nacimiento ?? null);
  return { pid: pid as string, pro: (p.data as ProProfile) ?? null, fotos: (f.data ?? []) as Foto[], menor: e !== null && e < 18, nombre: perfil?.nombre ?? "" };
}

/** Crea la fila del perfil si no existe (el slug lo pone la base). */
async function asegurar(pid: string): Promise<string | null> {
  const { data } = await supabase.from("pro_profiles").select("person_id").eq("person_id", pid).maybeSingle();
  if (data) return null;
  const { error } = await supabase.from("pro_profiles").insert({ person_id: pid, slug: "" });
  return error ? mensajeError(error) : null;
}

export function PerfilProfesional() {
  const { sesion } = useSesion();
  const navegar = useNavigate();
  const uid = sesion?.user.id ?? null;
  const [version, setVersion] = useState(0);
  const { datos, cargando, error } = useCarga(() => (uid ? leerPro(uid) : Promise.resolve(null)), [uid, version]);
  const [msg, setMsg] = useState<Msg>(null);
  const [subiendo, setSubiendo] = useState<"retrato" | "galeria" | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [f, setF] = useState({ semblanza: "", canto: "", instagram: "", tiktok: "", youtube: "", reel: "", publico: false });
  const [listas, setListas] = useState<Record<string, string>>({});
  const [tray, setTray] = useState<Trayecto[]>([VACIO]);

  useEffect(() => {
    const p = datos?.pro;
    if (!datos) return;
    const h = p?.habilidades ?? {};
    setF({ semblanza: p?.semblanza ?? "", canto: h.canto ?? "", instagram: p?.instagram ?? "", tiktok: p?.tiktok ?? "", youtube: p?.youtube ?? "", reel: p?.reel_url ?? "", publico: !!p?.publico });
    setListas(Object.fromEntries(LISTAS.map((l) => [l.key, (h[l.key] ?? []).join(", ")])));
    setTray(p?.trayectoria?.length ? p.trayectoria : [VACIO]);
  }, [datos]);

  const pid = datos?.pid ?? null;

  const guardar = async () => {
    if (!pid) return;
    const t = trayectoriaDe(tray);
    if (!t.ok) return setMsg({ ok: false, t: t.message });
    const habilidades: Habilidades = { canto: f.canto || undefined };
    for (const l of LISTAS) { const v = parseList(listas[l.key] ?? ""); if (v.length) habilidades[l.key] = v; }
    const youtube = httpsOrNull(f.youtube), reel = httpsOrNull(f.reel);
    if (youtube === false || reel === false) return setMsg({ ok: false, t: "Los enlaces deben empezar con https://" });
    const instagram = f.instagram.trim() ? usuarioRed(f.instagram) : null, tiktok = f.tiktok.trim() ? usuarioRed(f.tiktok) : null;
    if ((f.instagram.trim() && !instagram) || (f.tiktok.trim() && !tiktok)) return setMsg({ ok: false, t: "Revisa tu usuario de Instagram o TikTok." });
    if (f.semblanza.trim().length > 3000) return setMsg({ ok: false, t: "La semblanza es muy larga (máx. 3000)." });
    setGuardando(true);
    try {
      const err = await asegurar(pid);
      if (err) return setMsg({ ok: false, t: err });
      const { error, count } = await supabase.from("pro_profiles").update({
        semblanza: f.semblanza.trim() || null, trayectoria: t.items, habilidades, instagram, tiktok, youtube, reel_url: reel, publico: f.publico,
      }, { count: "exact" }).eq("person_id", pid);
      if (error) return setMsg({ ok: false, t: mensajeError(error) });
      if (!count) return setMsg({ ok: false, t: "No tienes permiso para editar este perfil." });
      setMsg({ ok: true, t: "Perfil guardado." });
      setVersion((v) => v + 1);
    } finally {
      setGuardando(false);
    }
  };

  const subir = async (kind: "retrato" | "galeria", archivo: File | undefined) => {
    if (!archivo || !pid) return;
    if (!TIPOS.includes(archivo.type) && !archivo.type.startsWith("image/")) return setMsg({ ok: false, t: "Sube una foto JPG, PNG o WebP." });
    setSubiendo(kind);
    try {
      const c = await compressImage(archivo, "perfil");
      if (c.file.size > 8 * 1024 * 1024) return setMsg({ ok: false, t: "La foto pesa más de 8 MB." });
      const err = await asegurar(pid);
      if (err) return setMsg({ ok: false, t: err });
      const path = `${pid}/${kind}-${Date.now().toString(36)}.${c.file.type.split("/")[1]}`;
      const up = await supabase.storage.from("perfiles").upload(path, c.file, { contentType: c.file.type });
      if (up.error) return setMsg({ ok: false, t: `No se pudo subir: ${up.error.message}` });
      if (kind === "retrato") {
        const antes = datos?.pro?.retrato_path;
        const { error } = await supabase.from("pro_profiles").update({ retrato_path: path }).eq("person_id", pid);
        if (error) return setMsg({ ok: false, t: mensajeError(error) });
        if (antes && antes !== path) await supabase.storage.from("perfiles").remove([antes]);
      } else {
        const { error } = await supabase.from("pro_photos").insert({ person_id: pid, path, orden: (datos?.fotos.length ?? 0) + 1 });
        if (error) { await supabase.storage.from("perfiles").remove([path]); return setMsg({ ok: false, t: mensajeError(error) }); }
      }
      setMsg({ ok: true, t: [kind === "retrato" ? "Retrato guardado." : "Foto agregada.", c.nota].filter(Boolean).join(" · ") });
      setVersion((v) => v + 1);
    } finally {
      setSubiendo(null);
    }
  };

  const quitarRetrato = async () => {
    if (!pid || !datos?.pro?.retrato_path) return;
    const antes = datos.pro.retrato_path;
    const { error } = await supabase.from("pro_profiles").update({ retrato_path: null }).eq("person_id", pid);
    if (error) return setMsg({ ok: false, t: mensajeError(error) });
    await supabase.storage.from("perfiles").remove([antes]);
    setMsg({ ok: true, t: "Retrato quitado." });
    setVersion((v) => v + 1);
  };

  const quitarFoto = async (foto: Foto) => {
    if (!pid || !window.confirm("¿Quitar esta foto?")) return;
    const { error } = await supabase.from("pro_photos").delete().eq("id", foto.id).eq("person_id", pid);
    if (error) return setMsg({ ok: false, t: mensajeError(error) });
    await supabase.storage.from("perfiles").remove([foto.path]);
    setVersion((v) => v + 1);
  };

  const pro = datos?.pro ?? null;
  const esPublico = !!pro?.publico && (!datos?.menor || !!pro?.tutor_autorizado_at);
  const nombre = datos?.nombre || "D";

  return (
    <Marco titulo="Perfil profesional" intro="Lo que verán directores y público de ti como artista. Es distinto de tu foto personal de la cuenta.">
      {cargando && <div className="esqueleto" style={{ height: 220 }} />}
      {(error || (datos && !pid)) && <p className="aviso error">No se pudo abrir tu perfil. Intenta de nuevo.</p>}
      {datos && pid && (
        <>
          <Bloque titulo="Retrato profesional">
            <p className="suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>Foto de frente, buena luz, fondo liso. Sale en tu perfil y en el elenco de las obras que no tengan foto tuya.</p>
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <span style={{ width: 96, height: 128, borderRadius: 14, overflow: "hidden", flexShrink: 0, background: "var(--linea)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, fontWeight: 900 }}>
                {pro?.retrato_path ? <img src={perfilUrl(pro.retrato_path)} alt={`Retrato de ${nombre}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : nombre.charAt(0)}
              </span>
              <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
                <label className="boton contorno" style={{ minHeight: 44, fontSize: 11 }}>
                  {subiendo === "retrato" ? "Subiendo…" : pro?.retrato_path ? "Cambiar retrato" : "Subir retrato"}
                  <input type="file" accept="image/*" hidden disabled={!!subiendo} onChange={(e) => { void subir("retrato", e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {pro?.retrato_path && <button className="liga suave" style={{ fontSize: 12 }} onClick={quitarRetrato}>Quitar retrato</button>}
              </span>
            </div>
          </Bloque>

          <Bloque titulo="Sobre ti">
            <label className="campo">Semblanza
              <textarea rows={6} maxLength={3000} value={f.semblanza} onChange={(e) => setF({ ...f, semblanza: e.target.value })} placeholder="Quién eres, tu formación y lo que más te gusta hacer en escena." />
            </label>
          </Bloque>

          <Bloque titulo="Trayectoria fuera de DARF">
            <p className="suave" style={{ margin: 0, fontSize: 13 }}>Tus obras con DARF aparecen solas.</p>
            {tray.map((t, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 8, paddingBottom: 12, borderBottom: "1px solid var(--linea)" }}>
                <label className="campo">Obra<input value={t.obra} onChange={(e) => setTray(tray.map((x, j) => (j === i ? { ...x, obra: e.target.value } : x)))} /></label>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 96px", gap: 8 }}>
                  <label className="campo">Papel<input value={t.papel} onChange={(e) => setTray(tray.map((x, j) => (j === i ? { ...x, papel: e.target.value } : x)))} /></label>
                  <label className="campo">Año<input inputMode="numeric" maxLength={4} value={t.anio} onChange={(e) => setTray(tray.map((x, j) => (j === i ? { ...x, anio: e.target.value } : x)))} /></label>
                </div>
                <label className="campo">Compañía<input value={t.compania} onChange={(e) => setTray(tray.map((x, j) => (j === i ? { ...x, compania: e.target.value } : x)))} /></label>
                {tray.length > 1 && <button className="liga suave" style={{ alignSelf: "flex-start", fontSize: 12 }} onClick={() => setTray(tray.filter((_, j) => j !== i))}>Quitar</button>}
              </div>
            ))}
            {tray.length < 60 && <button className="boton contorno" style={{ minHeight: 40, fontSize: 11, alignSelf: "flex-start" }} onClick={() => setTray([...tray, VACIO])}>Agregar obra</button>}
          </Bloque>

          <Bloque titulo="Habilidades">
            <label className="campo">Canto (tesitura)
              <select value={f.canto} onChange={(e) => setF({ ...f, canto: e.target.value })}>
                <option value="">—</option>
                {TESITURAS.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            {LISTAS.map((l) => (
              <label key={l.key} className="campo">{l.label}
                <input value={listas[l.key] ?? ""} placeholder={l.ejemplo} onChange={(e) => setListas({ ...listas, [l.key]: e.target.value })} />
              </label>
            ))}
            <p className="suave" style={{ margin: 0, fontSize: 12 }}>Separa con comas.</p>
          </Bloque>

          <Bloque titulo="Redes y reel">
            <label className="campo">Instagram<input autoCapitalize="none" value={f.instagram} onChange={(e) => setF({ ...f, instagram: e.target.value })} placeholder="@usuario" /></label>
            <label className="campo">TikTok<input autoCapitalize="none" value={f.tiktok} onChange={(e) => setF({ ...f, tiktok: e.target.value })} placeholder="@usuario" /></label>
            <label className="campo">Canal de YouTube<input type="url" autoCapitalize="none" value={f.youtube} onChange={(e) => setF({ ...f, youtube: e.target.value })} placeholder="https://youtube.com/@…" /></label>
            <label className="campo">Reel (video)<input type="url" autoCapitalize="none" value={f.reel} onChange={(e) => setF({ ...f, reel: e.target.value })} placeholder="https://youtu.be/…" /></label>
          </Bloque>

          <Bloque titulo="¿Quién lo ve?">
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, fontSize: 14, lineHeight: 1.5 }}>
              <input type="checkbox" checked={f.publico} onChange={(e) => setF({ ...f, publico: e.target.checked })} style={{ width: 22, height: 22, marginTop: 2, flexShrink: 0 }} />
              <span>Hacer público mi perfil en <b>/artistas/{pro?.slug || "tu-nombre"}</b>. Tu nombre en el elenco de las obras enlazará aquí. Nunca se muestran tu teléfono, correo ni datos del expediente.</span>
            </label>
            {datos.menor && (
              <p className="aviso" style={{ margin: 0 }}>Eres menor de edad: tu perfil solo será público cuando la producción registre el permiso de tu madre, padre o tutor.{pro?.tutor_autorizado_at ? " (Ya está registrado.)" : ""}</p>
            )}
            {pro && (
              <p className="suave" style={{ margin: 0, fontSize: 13 }}>Ahora: {esPublico
                ? <button className="liga" style={{ fontWeight: 800, color: "var(--texto)" }} onClick={() => navegar(`/artista/${pro.slug}`)}>público <Icono nombre="derecha" tamano={12} grosor={2} /></button>
                : "privado"}</p>
            )}
          </Bloque>

          <Aviso m={msg} />
          <button className="boton principal" disabled={guardando} onClick={guardar}>{guardando ? "Guardando…" : "Guardar perfil"}</button>

          <Bloque titulo={`Galería · ${datos.fotos.length} de 6`}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {datos.fotos.map((foto) => (
                <div key={foto.id} style={{ position: "relative", borderRadius: 14, overflow: "hidden" }}>
                  <img src={perfilUrl(foto.path)} alt="" style={{ width: "100%", aspectRatio: "4 / 5", objectFit: "cover", display: "block" }} />
                  <button aria-label="Quitar foto" onClick={() => quitarFoto(foto)} style={{ position: "absolute", top: 8, right: 8, width: 34, height: 34, borderRadius: 17, border: "none", background: "rgba(0,0,0,0.7)", color: "#ffffff", fontSize: 18, fontWeight: 800, cursor: "pointer" }}>×</button>
                </div>
              ))}
            </div>
            {datos.fotos.length < 6 && (
              <label className="boton contorno" style={{ minHeight: 44, fontSize: 11, alignSelf: "flex-start" }}>
                {subiendo === "galeria" ? "Subiendo…" : "Agregar foto"}
                <input type="file" accept="image/*" hidden disabled={!!subiendo} onChange={(e) => { void subir("galeria", e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            )}
          </Bloque>
        </>
      )}
    </Marco>
  );
}
