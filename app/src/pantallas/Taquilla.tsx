import { Volver } from "~/componentes/Volver";
import { elegirNativo } from "~/lib/vidrio";
import { PildoraVidrio } from "~/componentes/PildoraVidrio";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { funcionDePuerta } from "@/app/panel/producciones/[id]/puerta/door-rules";
import { can } from "@/lib/panel-nav";
import { ligaWhatsApp } from "@/lib/pago-rules";
import { formatMoney, type MapSeat } from "@/lib/tickets";
import { mensajeOrden } from "@/lib/ventas-rules";
import { Icono } from "~/componentes/Icono";
import { leerMapa } from "~/lib/compra";
import { env } from "~/lib/env";
import { useEquipo } from "~/lib/equipo-contexto";
import { abrir, useCarga } from "~/lib/usar";
import { leerTaquilla, METODOS_TAQUILLA, miCodigoVendedor, revisarCobro, venderAsientos, venderGeneral, type Cobro, type Venta } from "~/lib/taquilla";
import { Mapa } from "./Comprar";

// Taquilla express (fase 6d): vender en la puerta desde el teléfono. Eliges función, lugares (en el mapa o por zona),
// cobras en efectivo, transferencia o terminal y la venta queda aprobada al momento, a tu nombre de vendedor.

const fecha = (iso: string) => new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));
const COBRO: Cobro = { nombre: "", telefono: "", correo: "", metodo: "efectivo", codigo: "", motivo: "", vendedor: "" };

export function Taquilla() {
  const { pid = "" } = useParams();
  const { acceso } = useEquipo();
  const base = useCarga(() => leerTaquilla(pid), [pid]);
  const [fid, setFid] = useState("");
  const [vuelta, setVuelta] = useState(0);
  const f = base.datos?.funciones.find((x) => x.id === fid) ?? null;
  const mapa = useCarga(() => (f ? leerMapa(pid, f) : Promise.resolve(null)), [fid, vuelta]);
  const [modo, setModo] = useState<"asientos" | "general">("asientos");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [cant, setCant] = useState<Record<string, number>>({});
  const [hoja, setHoja] = useState<"" | "cobrar" | "funciones">("");
  const [venta, setVenta] = useState<Venta | null>(null);
  const [vendedor, setVendedor] = useState("");
  const [comprador, setComprador] = useState<Cobro | null>(null);

  useEffect(() => { void miCodigoVendedor().then(setVendedor).catch(() => {}); }, []);
  useEffect(() => {
    const fs = base.datos?.funciones;
    if (fs && !fid) setFid(funcionDePuerta(fs.map((x) => ({ id: x.id, starts_at: x.starts_at! })), new Date()) ?? fs[0]?.id ?? "");
  }, [base.datos, fid]);
  useEffect(() => { setSel(new Set()); setCant({}); }, [fid]);

  const d = mapa.datos;
  const hayAsientos = !!d && d.asientos.length > 0 && d.zonas.length > 0;
  const hayGeneral = !!d && d.general.length > 0;
  useEffect(() => { if (d) setModo(hayAsientos ? "asientos" : "general"); }, [d, hayAsientos]);
  const taken = useMemo(() => new Set(d?.taken ?? []), [d]);
  const precioZona = useMemo(() => new Map((d?.zonas ?? []).map((z) => [z.categoryId, z.price])), [d]);

  const elegidos = d ? d.asientos.filter((s) => sel.has(s.id)) : [];
  const zonaGen = Object.entries(cant).find(([, n]) => n > 0);
  const resumen = modo === "asientos"
    ? { n: elegidos.length, total: elegidos.reduce((t, s) => t + (precioZona.get(s.price_category_id ?? "") ?? 0), 0), texto: elegidos.map((s) => s.seat_label).join(", ") }
    : (() => {
      const z = zonaGen ? d?.general.find((g) => g.price_category_id === zonaGen[0]) : null;
      return { n: zonaGen?.[1] ?? 0, total: z ? z.precio * (zonaGen?.[1] ?? 0) : 0, texto: z ? z.nombre : "" };
    })();

  const alternar = (s: MapSeat) => {
    if (taken.has(s.id) || !precioZona.has(s.price_category_id ?? "")) return;
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    setSel((prev) => { const n = new Set(prev); if (n.has(s.id)) n.delete(s.id); else if (n.size < 40) n.add(s.id); return n; });
  };

  const puede = !acceso || can(acceso, pid, "ventas.operar");
  if (!puede) {
    return (
      <main className="pantalla"><div className="contenido">
        <Encabezado obra={base.datos?.obra ?? "Taquilla"} />
        <p className="suave" style={{ marginTop: 16 }}>No puedes vender en taquilla en esta obra.</p>
      </div></main>
    );
  }

  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 16, paddingBottom: 140 }}>
        <Encabezado obra={base.datos?.obra ?? "Taquilla"} />
        {base.error && <p className="aviso error">{base.error}</p>}
        {base.datos && base.datos.funciones.length === 0 && <Vacio texto="No hay funciones próximas para vender." />}

        {f && (
          <button className="tarjeta" onClick={async () => { const fs = base.datos?.funciones ?? []; const i = await elegirNativo("Elige la función", fs.map((x) => fecha(x.starts_at!) + (x.on_sale ? "" : " · sin venta en línea")), fs.findIndex((x) => x.id === fid)); if (i === null) setHoja("funciones"); else if (i >= 0) setFid(fs[i].id); }} style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, textAlign: "left", cursor: "pointer", color: "var(--texto)" }}>
            <Icono nombre="calendario" />
            <span style={{ flex: 1 }}><span className="etiqueta">Función</span><b style={{ display: "block" }}>{fecha(f.starts_at!)}</b></span>
            <Icono nombre="abajo" tamano={16} />
          </button>
        )}

        {mapa.cargando && f && <div className="esqueleto" style={{ height: 280, borderRadius: 24 }} />}
        {mapa.error && <p className="aviso error">{mapa.error}</p>}

        {d && hayAsientos && hayGeneral && (
          <div className="segmentos" role="tablist">
            <button role="tab" aria-selected={modo === "asientos"} onClick={() => { setModo("asientos"); setCant({}); }}>Con asiento</button>
            <button role="tab" aria-selected={modo === "general"} onClick={() => { setModo("general"); setSel(new Set()); }}>Entrada general</button>
          </div>
        )}

        {d && modo === "asientos" && hayAsientos && (
          <>
            <Mapa asientos={d.asientos} zonas={d.zonas} formas={d.formas} taken={taken} sel={sel} alternar={alternar} sinPrecios={false} />
            <button className="liga" style={{ alignSelf: "flex-start", fontSize: 13, fontWeight: 700 }} onClick={() => setVuelta((v) => v + 1)}>Actualizar disponibilidad</button>
          </>
        )}

        {d && modo === "general" && hayGeneral && (
          <div className="tarjeta lista">
            {d.general.map((z) => {
              const n = cant[z.price_category_id] ?? 0;
              const cambiar = (v: number) => setCant({ [z.price_category_id]: Math.max(0, Math.min(z.libres, v)) });
              return (
                <div key={z.price_category_id} className="fila" style={{ gap: 12 }}>
                  <span className="crece">
                    <b>{z.nombre}</b>
                    <span className="suave" style={{ display: "block", fontSize: 12 }}>{formatMoney(z.precio)}{z.antes ? ` (antes ${formatMoney(z.antes)})` : ""} · {z.libres} libres</span>
                  </span>
                  <button className="circulo" aria-label={`Quitar uno de ${z.nombre}`} disabled={n === 0} onClick={() => cambiar(n - 1)}>-</button>
                  <b style={{ minWidth: 22, textAlign: "center" }}>{n}</b>
                  <button className="circulo" aria-label={`Agregar uno de ${z.nombre}`} disabled={n >= z.libres} onClick={() => cambiar(n + 1)}>+</button>
                </div>
              );
            })}
          </div>
        )}

        {d && !hayAsientos && !hayGeneral && <Vacio texto="Esta función no tiene precios. Agrégalos en Funciones y horarios (web)." />}
      </div>

      {resumen.n > 0 && !hoja && (
        <PildoraVidrio id="cobrar-taquilla" texto={`Cobrar ${formatMoney(resumen.total)}`} detalle={`${resumen.n} ${resumen.n === 1 ? "lugar" : "lugares"}${resumen.texto ? ` · ${resumen.texto}` : ""}`} onClick={() => setHoja("cobrar")}
          style={{ position: "fixed", left: 12, right: 12, bottom: "calc(var(--abajo, 0px) + 12px)", zIndex: 40, padding: 14, borderRadius: 22, background: "var(--tarjeta)", border: "1px solid var(--linea)", boxShadow: "0 12px 30px rgba(0,0,0,0.3)", display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b>{resumen.n} {resumen.n === 1 ? "lugar" : "lugares"} · {formatMoney(resumen.total)}</b>
            <span className="suave" style={{ display: "block", fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{resumen.texto}</span>
          </span>
          <button className="boton acento" style={{ minHeight: 48, padding: "0 22px" }} onClick={() => setHoja("cobrar")}>Cobrar</button>
        </PildoraVidrio>
      )}

      {hoja === "funciones" && base.datos && (
        <Hoja titulo="Elige la función" cerrar={() => setHoja("")}>
          <div className="tarjeta lista">
            {base.datos.funciones.map((x) => (
              <button key={x.id} className="fila" onClick={() => { setFid(x.id); setHoja(""); }}>
                <span className="crece">{fecha(x.starts_at!)}{x.on_sale ? "" : <span className="suave" style={{ display: "block", fontSize: 12 }}>Sin venta en línea</span>}</span>
                {x.id === fid && <Icono nombre="palomita" tamano={18} />}
              </button>
            ))}
          </div>
        </Hoja>
      )}

      {hoja === "cobrar" && f && (
        <HojaCobro total={resumen.total} n={resumen.n} detalle={resumen.texto} vendedorInicial={vendedor} cerrar={() => setHoja("")}
          vender={(c) => (modo === "asientos" ? venderAsientos(pid, f.id, [...sel], c) : venderGeneral(f.id, zonaGen![0], zonaGen![1], c))}
          listo={(v, c) => {
            setHoja(""); setSel(new Set()); setCant({}); setVuelta((x) => x + 1);
            setVenta(v); setComprador(c);
            void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
          }} />
      )}

      {venta && f && (
        <Hoja titulo="Venta lista" cerrar={() => setVenta(null)}>
          <p style={{ margin: 0, fontSize: 28, fontWeight: 900 }}>{formatMoney(venta.total)}</p>
          <p className="suave" style={{ margin: 0 }}>Orden {venta.orderCode} · {venta.tickets.length} {venta.tickets.length === 1 ? "boleto" : "boletos"}</p>
          {venta.cuenta && <p className="aviso" style={{ margin: 0 }}>{venta.cuenta}</p>}
          {venta.aviso && <p className="aviso error" style={{ margin: 0 }}>{venta.aviso}</p>}
          <WhatsappVenta venta={venta} c={comprador} obra={base.datos?.obra ?? ""} funcion={fecha(f.starts_at!)} />
          <p className="suave" style={{ margin: 0, fontSize: 13 }}>Si no tiene cuenta, que tome foto de sus QR para entrar:</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 10 }}>
            {venta.tickets.map((t, i) => (
              <div key={i} style={{ background: "#ffffff", color: "#050506", borderRadius: 16, padding: 10, textAlign: "center" }}>
                <img src={t.qr} alt={`QR del boleto ${t.seat}`} style={{ width: "100%", display: "block" }} />
                <b style={{ fontSize: 13 }}>{t.seat}</b>
              </div>
            ))}
          </div>
          <button className="boton principal" onClick={() => setVenta(null)}>Vender otra</button>
        </Hoja>
      )}
    </main>
  );
}

function WhatsappVenta({ venta, c, obra, funcion }: { venta: Venta; c: Cobro | null; obra: string; funcion: string }) {
  if (!c) return null;
  const wa = ligaWhatsApp(c.telefono, mensajeOrden("aprobada", { order_code: venta.orderCode, buyer_nombre: c.nombre, total: venta.total }, { obra, funcion, liga: `${env.siteUrl}/cuenta` }));
  if (!wa) return null;
  return <button className="boton" style={{ background: "#25d366", color: "#062b16" }} onClick={() => void abrir(wa)}><Icono nombre="whatsapp" tamano={18} />Mandar confirmación por WhatsApp</button>;
}

function HojaCobro({ total, n, detalle, vendedorInicial, cerrar, vender, listo }: {
  total: number; n: number; detalle: string; vendedorInicial: string; cerrar: () => void;
  vender: (c: Cobro) => Promise<Venta>; listo: (v: Venta, c: Cobro) => void;
}) {
  const [c, setC] = useState<Cobro>({ ...COBRO, vendedor: vendedorInicial });
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const campo = (k: keyof Cobro) => ({ value: c[k], onChange: (e: { target: { value: string } }) => setC((x) => ({ ...x, [k]: e.target.value })) });
  const cortesia = c.metodo === "cortesia";
  const registrar = async () => {
    const falta = revisarCobro(c);
    if (falta) { setError(falta); return; }
    setOcupado(true); setError("");
    try { listo(await vender(c), c); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); void Haptics.notification({ type: NotificationType.Error }).catch(() => {}); }
    finally { setOcupado(false); }
  };
  return (
    <Hoja titulo={`Cobrar ${cortesia ? "$0" : formatMoney(total)}`} cerrar={cerrar}>
      <p className="suave" style={{ margin: 0 }}>{n} {n === 1 ? "lugar" : "lugares"} · {detalle}</p>
      <div className="segmentos" role="radiogroup" aria-label="Cómo pagó">
        {METODOS_TAQUILLA.map(([v, l]) => <button key={v} role="radio" aria-selected={c.metodo === v} aria-checked={c.metodo === v} onClick={() => setC((x) => ({ ...x, metodo: v }))}>{l}</button>)}
      </div>
      <label className="campo">Nombre del comprador<input {...campo("nombre")} autoComplete="off" /></label>
      <label className="campo">WhatsApp (10 dígitos)<input {...campo("telefono")} inputMode="tel" /></label>
      <label className="campo">Correo de su cuenta DARF (opcional)<input {...campo("correo")} type="email" autoComplete="off" placeholder="para que vea sus boletos en la app" /></label>
      {cortesia
        ? <label className="campo">Motivo de la cortesía<input {...campo("motivo")} maxLength={300} placeholder="Ej. Prensa, patrocinador, familia del elenco" /></label>
        : <label className="campo">Código de descuento (opcional)<input {...campo("codigo")} style={{ textTransform: "uppercase" }} /></label>}
      <label className="campo">Código de vendedor<input {...campo("vendedor")} style={{ textTransform: "uppercase" }} placeholder="Opcional" /></label>
      {error && <p className="aviso error" style={{ margin: 0 }}>{error}</p>}
      <button className="boton acento" style={{ minHeight: 52 }} disabled={ocupado} onClick={() => void registrar()}>
        {ocupado ? "Registrando…" : cortesia ? "Registrar cortesía" : `Ya cobré ${formatMoney(total)} · Registrar`}
      </button>
    </Hoja>
  );
}

function Hoja({ titulo, cerrar, children }: { titulo: string; cerrar: () => void; children: ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={titulo} style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <button aria-label="Cerrar" onClick={cerrar} style={{ position: "absolute", inset: 0, border: "none", background: "rgba(0,0,0,0.45)", cursor: "default" }} />
      <div style={{ position: "relative", background: "var(--fondo)", color: "var(--texto)", borderRadius: "24px 24px 0 0", borderTop: "1px solid var(--linea)", padding: "12px 20px calc(var(--abajo, 0px) + 24px)", display: "flex", flexDirection: "column", gap: 14, maxHeight: "88vh", overflowY: "auto" }}>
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

function Encabezado({ obra }: { obra: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <Volver a="/equipo" className="circulo" etiqueta="Volver a Equipo" />
      <div style={{ minWidth: 0 }}>
        <span className="etiqueta">Taquilla express</span>
        <h1 className="titulo-seccion" style={{ margin: 0, fontSize: 24, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{obra}</h1>
      </div>
    </div>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <div className="tarjeta" style={{ padding: 20 }}><p className="suave" style={{ margin: 0 }}>{texto}</p></div>;
}
