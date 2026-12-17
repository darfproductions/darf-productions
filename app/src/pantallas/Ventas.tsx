import { Volver } from "~/componentes/Volver";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { can } from "@/lib/panel-nav";
import { mensajeError } from "@/lib/errores";
import { pesos } from "@/lib/member-rules";
import { ligaWhatsApp } from "@/lib/pago-rules";
import {
  cobranza, fechaLarga, GRUPO_COBRANZA, hoyMx, llenarPlantilla, MEDIOS_CONTACTO, RESULTADOS_CONTACTO, textoPlantilla,
  type GrupoCobranza, type OrdenVenta,
} from "@/lib/ventas-plan-rules";
import { METODOS_PAGO, mensajeOrden, metodoLabel } from "@/lib/ventas-rules";
import { Icono } from "~/componentes/Icono";
import { MenuOrden } from "~/componentes/MenuOrden";
import { env } from "~/lib/env";
import { useEquipo } from "~/lib/equipo-contexto";
import { supabase } from "~/lib/supabase";
import { abrir, abrirWeb } from "~/lib/usar";
import { accionesVentas, leerVentas, porVerificar, resumenMeta, type DatosVentas } from "~/lib/ventas";
import { progresoObra, sumarioObra, tablaObra } from "~/lib/ventas-resumen";
import { ComoVa, Estadisticas, nombreFuncion, VentaPorZona } from "~/componentes/ResumenVentas";
import { useCarga } from "~/lib/usar";

// Ventas de una obra en el teléfono (fase 6b): aprobar órdenes (el comprobante lo sube el staff, opcional), cobrar apartados y confirmar
// que los pagos llegaron a la cuenta. Lo demás (configuración, paquetes, canales, reportes) sigue en la web.

type Vista = "ordenes" | "cobranza" | "pagos";
type Hoja =
  | { tipo: "aprobar"; o: OrdenVenta; hecho?: boolean }
  | { tipo: "rechazar"; o: OrdenVenta }
  | { tipo: "liberar"; o: OrdenVenta }
  | { tipo: "limite"; o: OrdenVenta }
  | { tipo: "contacto"; o: OrdenVenta; resultado?: string }
  | { tipo: "verificar"; o: OrdenVenta }
  | { tipo: "orden"; o: OrdenVenta };

const TONO: Record<GrupoCobranza, { fondo: string; texto: string }> = {
  vencido: { fondo: "#5a1a22", texto: "#fecdd3" },
  hoy: { fondo: "#5a4313", texto: "#fde68a" },
  pronto: { fondo: "#4a3a10", texto: "#fef3c7" },
  despues: { fondo: "var(--linea-2, var(--linea))", texto: "var(--texto)" },
  sin_fecha: { fondo: "var(--linea-2, var(--linea))", texto: "var(--suave)" },
};

function hace(iso: string): string {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

export function Ventas() {
  const { pid = "" } = useParams();
  const navegar = useNavigate();
  const { acceso } = useEquipo();
  const [datos, setDatos] = useState<DatosVentas | null>(null);
  const [error, setError] = useState("");
  const [vista, setVista] = useState<Vista>("ordenes");
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const [obras, setObras] = useState<{ id: string; nombre: string }[]>([]);
  const [aviso, setAviso] = useState("");
  // Orden de las listas: lo más nuevo arriba (como llegan) o lo más viejo arriba (lo que lleva más tiempo esperando).
  const [nuevas, setNuevas] = useState(true);
  // Resumen como en la web: números, cómo va cada función y la venta por zona.
  const { datos: resumen } = useCarga(async () => {
    const [s, p, t] = await Promise.all([sumarioObra(pid), progresoObra(pid), tablaObra(pid).catch(() => null)]);
    return { s, p, t };
  }, [pid]);

  const ver = !!acceso && can(acceso, pid, "ventas.ver");
  const operar = !!acceso && can(acceso, pid, "ventas.operar");
  const verifica = !!acceso && can(acceso, pid, "dinero.verificar");

  const leer = async () => {
    try { setDatos(await leerVentas(pid)); setError(""); }
    catch (e) { setError(mensajeError(e as { message: string }, "No pudimos cargar las ventas. Revisa tu conexión.")); }
  };

  useEffect(() => {
    setDatos(null); setVista("ordenes");
    void leer();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") void leer(); }, 60000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid]);

  // Las otras obras donde puedo ver ventas, para cambiar de obra sin salir.
  useEffect(() => {
    if (!acceso) return;
    let q = supabase.from("productions").select("id, nombre").neq("estado", "archivada").order("created_at", { ascending: true });
    if (!acceso.isDirector) {
      const ids = Object.keys(acceso.byProduction).filter((id) => can(acceso, id, "ventas.ver"));
      q = q.in("id", ids.length ? ids : ["-"]);
    }
    void q.then(({ data }) => setObras((data ?? []) as { id: string; nombre: string }[]));
  }, [acceso]);

  const hoy = hoyMx();
  const listas = useMemo(() => {
    const ordenes = datos?.ordenes ?? [];
    const apartados = ordenes.filter((o) => o.estado === "apartado");
    // Órdenes: todos los apartados por aprobar (el pago y el comprobante llegan por WhatsApp; el staff aprueba).
    // Cobranza: los mismos apartados, agrupados por su fecha límite, para recordar y cobrar.
    const signo = nuevas ? -1 : 1;
    const porFecha = (a: string, b: string) => signo * a.localeCompare(b);
    const porAprobar = [...apartados].sort((a, b) => porFecha(a.created_at, b.created_at));
    const grupos = cobranza(apartados, hoy).map((g) => ({ ...g, ordenes: [...g.ordenes].sort((a, b) => porFecha(a.created_at, b.created_at)) }));
    const pagos = ordenes.filter(porVerificar).sort((a, b) => porFecha(a.approved_at ?? a.created_at, b.approved_at ?? b.created_at));
    return { porAprobar, grupos, nCobranza: grupos.reduce((s, g) => s + g.ordenes.length, 0), pagos };
  }, [datos, hoy, nuevas]);

  const meta = resumenMeta(datos?.tablero ?? null, hoy);
  const liga = `${env.siteUrl}/cuenta`;
  const funcion = (o: OrdenVenta) => datos?.funciones.get(o.funcion) ?? "";

  const listo = async (texto: string) => {
    setHoja(null); setAviso(texto);
    await Haptics.notification({ type: NotificationType.Success }).catch(() => {});
    setTimeout(() => setAviso(""), 3500);
    await leer();
  };

  if (acceso && !ver) {
    return (
      <main className="pantalla"><div className="contenido">
        <Encabezado obra="Ventas" />
        <p className="suave" style={{ marginTop: 16 }}>No tienes acceso a las ventas de esta obra.</p>
      </div></main>
    );
  }

  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 16, paddingBottom: 40 }}>
        <Encabezado obra={datos?.obra ?? "Ventas"} />

        {obras.length > 1 && (
          <div style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -20px", padding: "0 20px", scrollbarWidth: "none" }}>
            {obras.map((ob) => (
              <button key={ob.id} className="pildora" onClick={() => navegar(`/equipo/ventas/${ob.id}`, { replace: true })}
                style={{ border: "1px solid var(--linea)", flexShrink: 0, cursor: "pointer", background: ob.id === pid ? "var(--texto)" : "var(--tarjeta)", color: ob.id === pid ? "var(--fondo)" : "var(--texto)" }}>
                {ob.nombre}
              </button>
            ))}
          </div>
        )}

        {error && <p className="aviso error">{error}</p>}
        {!datos && !error && <div className="esqueleto" style={{ height: 240, borderRadius: 24 }} />}

        {meta && meta.meta > 0 && (
          <div className="tarjeta" style={{ padding: 18 }}>
            <span className="etiqueta">Meta de la temporada</span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 6 }}>
              <span style={{ fontSize: 32, fontWeight: 900, letterSpacing: "-0.02em" }}>{meta.ocupados.toLocaleString("es-MX")}</span>
              <span className="suave" style={{ fontSize: 14 }}>de {meta.meta.toLocaleString("es-MX")} lugares</span>
              <span style={{ marginLeft: "auto", fontWeight: 800 }}>{meta.pct}%</span>
            </div>
            <div style={{ height: 8, borderRadius: 4, background: "var(--linea-2, var(--linea))", marginTop: 10, overflow: "hidden" }}>
              <div style={{ width: `${meta.pct}%`, height: "100%", borderRadius: 4, background: "var(--degradado, var(--acento))" }} />
            </div>
            <p className="suave" style={{ margin: "8px 0 0", fontSize: 13 }}>
              {meta.hoy > 0 ? `+${meta.hoy} hoy` : "Sin lugares nuevos hoy"}
              {datos?.tablero && datos.tablero.dinero.por_cobrar > 0 ? ` · ${pesos(datos.tablero.dinero.por_cobrar)} por cobrar` : ""}
            </p>
          </div>
        )}

        {resumen?.s && <Estadisticas s={resumen.s} />}
        {resumen?.p && <ComoVa p={resumen.p} />}
        {resumen?.t && resumen.t.zonas.length > 0 && (
          <VentaPorZona ordenes={resumen.t.ordenes} zonas={resumen.t.zonas}
            funciones={datos ? [...datos.funciones].map(([id, nombre]) => ({ id, nombre })) : [...(resumen.p?.proximas ?? []), ...(resumen.p?.pasadas ?? [])].map((f) => ({ id: f.id, nombre: nombreFuncion(f.starts_at) }))} />
        )}

        {datos && <h2 className="titulo-seccion" style={{ marginTop: 6 }}>Órdenes y cobranza</h2>}
        {datos && (
          <div className="segmentos" role="tablist">
            <button role="tab" aria-selected={vista === "ordenes"} onClick={() => setVista("ordenes")}>Órdenes {listas.porAprobar.length}</button>
            <button role="tab" aria-selected={vista === "cobranza"} onClick={() => setVista("cobranza")}>Cobranza {listas.nCobranza}</button>
            {verifica && <button role="tab" aria-selected={vista === "pagos"} onClick={() => setVista("pagos")}>Pagos {listas.pagos.length}</button>}
          </div>
        )}
        {datos && (
          <div role="radiogroup" aria-label="Orden" style={{ display: "flex", alignItems: "center", gap: 6, marginTop: -6 }}>
            <span className="suave" style={{ fontSize: 12, marginRight: 4 }}>Ordenar:</span>
            {([[true, "Más nuevas"], [false, "Más viejas"]] as const).map(([v, t]) => (
              <button key={t} role="radio" aria-checked={nuevas === v} className="pildora" onClick={() => setNuevas(v)}
                style={{ cursor: "pointer", border: "1px solid var(--linea)", background: nuevas === v ? "var(--texto)" : "transparent", color: nuevas === v ? "var(--fondo)" : "var(--texto)", fontSize: 11 }}>{t}</button>
            ))}
          </div>
        )}

        {datos && vista === "ordenes" && (
          <>
            {listas.porAprobar.length === 0 && <Vacio texto="No hay órdenes por aprobar." />}
            {listas.porAprobar.map((o) => (
              <div key={o.id} className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", gap: 12 }}>
                  <Miniatura url={datos.comprobantes.get(o.id)} tamano={64} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontWeight: 800 }}>{o.comprador}</p>
                    <p className="suave" style={{ margin: "2px 0 0", fontSize: 12 }}>{o.codigo} · {funcion(o)} · {o.lugares} {o.lugares === 1 ? "lugar" : "lugares"}</p>
                    {o.detalle && <p className="suave" style={{ margin: "2px 0 0", fontSize: 12 }}>{o.detalle}</p>}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <p style={{ margin: 0, fontWeight: 900 }}>{pesos(o.total)}</p>
                    <p className="suave" style={{ margin: "2px 0 0", fontSize: 11 }}>{hace(o.created_at)}</p>
                  </div>
                  <Puntos abrir={() => setHoja({ tipo: "orden", o })} />
                </div>
                {operar && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="boton contorno" style={{ flex: 1, minHeight: 44 }} onClick={() => setHoja({ tipo: "rechazar", o })}>Rechazar</button>
                    <button className="boton" style={{ flex: 2, minHeight: 44, background: VERDE, color: VERDE_TEXTO }} onClick={() => setHoja({ tipo: "aprobar", o })}>Aprobar</button>
                  </div>
                )}
              </div>
            ))}
          </>
        )}

        {datos && vista === "cobranza" && (
          <>
            {listas.grupos.length === 0 && <Vacio texto="No hay apartados por cobrar." />}
            {listas.grupos.map((g) => (
              <section key={g.grupo} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <h2 className="titulo-seccion">{GRUPO_COBRANZA[g.grupo]} <span className="suave" style={{ fontSize: 14 }}>· {g.ordenes.length}</span></h2>
                {g.ordenes.map((o) => {
                  const clave = g.grupo === "hoy" || g.grupo === "vencido" ? "ultimo_aviso" : "recordatorio";
                  const texto = llenarPlantilla(textoPlantilla(clave, datos.plantillas), {
                    nombre: o.comprador.split(" ")[0], lugares: o.lugares, obra: datos.obra, funcion: funcion(o), codigo: o.codigo,
                    monto: pesos(o.total), fecha_limite: fechaLarga(o.limite), link: liga, whatsapp: datos.tablero?.config?.whatsapp ?? "",
                  });
                  const wa = ligaWhatsApp(o.telefono, texto);
                  return (
                    <div key={o.id} className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ margin: 0, fontWeight: 800 }}>{o.comprador}</p>
                          <p className="suave" style={{ margin: "2px 0 0", fontSize: 12 }}>{o.codigo} · {funcion(o)} · {o.lugares} {o.lugares === 1 ? "lugar" : "lugares"} · {pesos(o.total)}</p>
                        </div>
                        <span className="pildora" style={{ background: TONO[g.grupo].fondo, color: TONO[g.grupo].texto }}>
                          {o.limite ? (g.grupo === "hoy" ? "Hoy" : fechaLarga(o.limite).split(" ").slice(1).join(" ")) : "Sin fecha"}
                        </span>
                        <Puntos abrir={() => setHoja({ tipo: "orden", o })} />
                      </div>
                      <p className="suave" style={{ margin: 0, fontSize: 12 }}>
                        {o.contactos ? `${o.contactos} ${o.contactos === 1 ? "contacto" : "contactos"}${o.ultimo_contacto ? `, el último ${hace(o.ultimo_contacto)}` : ""}` : "Nadie le ha escrito"}
                        {o.vendedor ? ` · vendió ${o.vendedor}` : ""}
                      </p>
                      {operar && (
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 6 }}>
                          <button className="boton" disabled={!wa} style={{ gridColumn: "span 3", minHeight: 40, fontSize: 11, background: "#25d366", color: "#062b16" }}
                            onClick={() => { if (wa) { void abrir(wa); setHoja({ tipo: "contacto", o, resultado: "recordatorio" }); } }}>
                            <Icono nombre="whatsapp" tamano={16} />Recordar
                          </button>
                          <button className="boton" style={{ gridColumn: "span 3", minHeight: 40, fontSize: 11, background: VERDE, color: VERDE_TEXTO }} onClick={() => setHoja({ tipo: "aprobar", o })}>Aprobar</button>
                          <button className="boton contorno" style={{ minHeight: 40, fontSize: 11, padding: "0 6px", minWidth: 0 }} onClick={() => setHoja({ tipo: "contacto", o })}>Anotar</button>
                          <button className="boton contorno" style={{ minHeight: 40, fontSize: 11, padding: "0 6px", minWidth: 0 }} onClick={() => setHoja({ tipo: "limite", o })}>Fecha</button>
                          <button className="boton contorno" style={{ minHeight: 40, fontSize: 11, padding: "0 6px", minWidth: 0 }} onClick={() => setHoja({ tipo: "liberar", o })}>Liberar</button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
          </>
        )}

        {datos && vista === "pagos" && verifica && (
          <>
            {listas.pagos.length === 0 && <Vacio texto="Todo verificado. No hay pagos pendientes de revisar." />}
            {listas.pagos.map((o) => (
              <div key={o.id} className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", gap: 14 }}>
                  <Miniatura url={datos.comprobantes.get(o.id)} tamano={88} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 24, fontWeight: 900 }}>{pesos(o.total)}</p>
                    <p style={{ margin: "2px 0 0", fontWeight: 700 }}>{o.comprador}</p>
                    <p className="suave" style={{ margin: "2px 0 0", fontSize: 12 }}>{o.codigo}{o.approved_at ? ` · ${hace(o.approved_at)}` : ""}</p>
                    <p className="suave" style={{ margin: "2px 0 0", fontSize: 12 }}>
                      {[metodoLabel(o.metodo), o.cuenta, o.referencia && `ref. ${o.referencia}`].filter(Boolean).join(" · ") || "Sin datos del pago"}
                    </p>
                  </div>
                  <Puntos abrir={() => setHoja({ tipo: "orden", o })} />
                </div>
                {datos.comprobantes.get(o.id) && <button className="liga" style={{ fontSize: 13, fontWeight: 700, textAlign: "left" }} onClick={() => void abrir(datos.comprobantes.get(o.id)!)}>Ver comprobante completo</button>}
                <button className="boton" style={{ minHeight: 44, background: "#22c55e", color: "#052e16" }} onClick={() => setHoja({ tipo: "verificar", o })}>Sí llegó a la cuenta</button>
              </div>
            ))}
          </>
        )}

        <button className="boton texto" onClick={() => abrirWeb(`/panel/producciones/${pid}/boletos`)}>Abrir ventas completas en la web <Icono nombre="externo" tamano={14} /></button>
      </div>

      {aviso && (
        <div role="status" style={{ position: "fixed", left: 16, right: 16, bottom: "calc(var(--abajo, 0px) + 20px)", zIndex: 50, padding: "14px 16px", borderRadius: 16, background: "var(--texto)", color: "var(--fondo)", fontWeight: 700, fontSize: 14, textAlign: "center" }}>
          {aviso}
        </div>
      )}

      {hoja?.tipo === "orden" && datos && (
        <MenuOrden pid={pid} o={hoja.o} operar={operar} comprobante={datos.comprobantes.get(hoja.o.id)}
          funciones={[...datos.funciones].map(([id, nombre]) => ({ id, nombre }))} cerrar={() => setHoja(null)} listo={listo} />
      )}
      {hoja && hoja.tipo !== "orden" && datos && (
        <HojaAccion pid={pid} hoja={hoja} cerrar={() => setHoja(null)} listo={listo} cuentas={datos.tablero?.config?.cuentas ?? []}
          whatsappAprobada={(o) => ligaWhatsApp(o.telefono, mensajeOrden("aprobada", { order_code: o.codigo, buyer_nombre: o.comprador, total: o.total }, { obra: datos.obra, funcion: funcion(o), liga }))}
          aprobada={(o) => { setHoja({ tipo: "aprobar", o, hecho: true }); void leer(); }} />
      )}
    </main>
  );
}

const VERDE = "#22c55e";
const VERDE_TEXTO = "#052e16";

function Puntos({ abrir }: { abrir: () => void }) {
  return (
    <button className="circulo" aria-label="Ver la orden completa y más acciones" onClick={abrir}
      style={{ width: 34, height: 34, minWidth: 34, flexShrink: 0, alignSelf: "flex-start", margin: "-4px -6px 0 0" }}>
      <Icono nombre="puntos" tamano={20} grosor={3.2} />
    </button>
  );
}

function Encabezado({ obra }: { obra: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <Volver a="/equipo" className="circulo" etiqueta="Volver a Equipo" />
      <div style={{ minWidth: 0 }}>
        <span className="etiqueta">Ventas</span>
        <h1 className="titulo-seccion" style={{ margin: 0, fontSize: 24, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{obra}</h1>
      </div>
    </div>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <div className="tarjeta" style={{ padding: 20 }}><p className="suave" style={{ margin: 0 }}>{texto}</p></div>;
}

function Miniatura({ url, tamano }: { url?: string; tamano: number }) {
  const caja = { width: tamano, height: tamano, borderRadius: 12, flexShrink: 0, border: "1px solid var(--linea)" } as const;
  if (!url) return <div style={{ ...caja, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--linea-2, var(--linea))", color: "var(--suave)", fontSize: tamano < 80 ? 9 : 10, lineHeight: 1.15, fontWeight: 700, textAlign: "center", padding: 4, boxSizing: "border-box", flexDirection: "column", gap: 3, overflow: "hidden" }}>
      <Icono nombre="documento" tamano={tamano < 80 ? 16 : 20} /><span>Sin<br />compro&shy;bante</span>
    </div>;
  const pdf = /\.pdf(\?|$)/i.test(url);
  return (
    <button onClick={() => void abrir(url)} aria-label="Ver comprobante" style={{ ...caja, padding: 0, overflow: "hidden", cursor: "pointer", background: "var(--linea-2, var(--linea))", color: "var(--texto)" }}>
      {pdf ? <Icono nombre="documento" /> : <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
    </button>
  );
}

function HojaAccion({ pid, hoja, cerrar, listo, cuentas, whatsappAprobada, aprobada }: {
  pid: string; hoja: Hoja; cerrar: () => void; listo: (t: string) => Promise<void>; cuentas: string[];
  whatsappAprobada: (o: OrdenVenta) => string | null; aprobada: (o: OrdenVenta) => void;
}) {
  const o = hoja.o;
  const [metodo, setMetodo] = useState<string>(o.metodo ?? "transferencia");
  const [texto, setTexto] = useState(hoja.tipo === "aprobar" ? (o.referencia ?? "") : "");
  const [fecha, setFecha] = useState(o.limite ?? hoyMx());
  const [medio, setMedio] = useState("whatsapp");
  const [resultado, setResultado] = useState(hoja.tipo === "contacto" ? (hoja.resultado ?? "recordatorio") : "recordatorio");
  const [cuenta, setCuenta] = useState(o.cuenta ?? cuentas[0] ?? "");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [archivo, setArchivo] = useState<File | null>(null);

  const correr = async (accion: () => PromiseLike<{ error: { message: string } | null }>, ok: (() => void) | string) => {
    setOcupado(true); setError("");
    const { error: e } = await accion();
    setOcupado(false);
    if (e) { setError(mensajeError(e)); return; }
    if (typeof ok === "string") await listo(ok); else ok();
  };

  let titulo = "";
  let cuerpo: ReactNode = null;
  if (hoja.tipo === "aprobar" && hoja.hecho) {
    const wa = whatsappAprobada(o);
    titulo = "Orden aprobada";
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>Los boletos de {o.comprador} ya están en su cuenta. Avísale por WhatsApp con la liga.</p>
        {wa && <button className="boton" style={{ background: "#25d366", color: "#062b16" }} onClick={() => { void abrir(wa); void listo("Orden aprobada."); }}><Icono nombre="whatsapp" tamano={18} />Mandar boletos por WhatsApp</button>}
        <button className="boton texto" onClick={() => void listo("Orden aprobada.")}>Listo</button>
      </>
    );
  } else if (hoja.tipo === "aprobar") {
    titulo = `Aprobar ${pesos(o.total)}`;
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>{o.comprador} · {o.codigo} · {o.lugares} {o.lugares === 1 ? "lugar" : "lugares"}</p>
        <Chips opciones={METODOS_PAGO.filter(([m]) => m !== "cortesia").map(([m, l]) => [m, l])} valor={metodo} cambiar={setMetodo} />
        <label className="campo">Referencia (opcional)<input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Folio o últimos dígitos" /></label>
        {metodo !== "efectivo" && (
          <label className="campo">Comprobante (opcional, PDF o foto)
            <input type="file" accept="image/*,application/pdf" onChange={(e) => setArchivo(e.target.files?.[0] ?? null)} />
            <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>El que te mandaron por WhatsApp. Si no lo tienes, puedes aprobar sin él.</span>
          </label>
        )}
        <button className="boton" style={{ background: VERDE, color: VERDE_TEXTO }} disabled={ocupado} onClick={() => void correr(async () => {
          if (archivo && metodo !== "efectivo") {
            const r = await accionesVentas.comprobante(pid, o.id, archivo);
            if (r.error) return r;
          }
          return accionesVentas.aprobar(o.id, metodo, texto.trim() || null);
        }, () => aprobada(o))}>
          {ocupado ? "Aprobando…" : "Aprobar"}
        </button>
      </>
    );
  } else if (hoja.tipo === "rechazar" || hoja.tipo === "liberar") {
    const liberar = hoja.tipo === "liberar";
    titulo = liberar ? "Liberar lugares" : "Rechazar orden";
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>
          {liberar ? `Los ${o.lugares} lugares de ${o.comprador} vuelven a estar disponibles.` : `Los lugares de ${o.comprador} quedan libres y le llega el aviso.`}
        </p>
        <label className="campo">Motivo (opcional)<input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={liberar ? "No se recibió el pago a tiempo" : "El comprobante no corresponde"} /></label>
        <button className="boton acento" disabled={ocupado}
          onClick={() => void correr(() => (liberar ? accionesVentas.liberar(o.id, texto) : accionesVentas.rechazar(o.id, texto.trim() || null)), liberar ? "Lugares liberados." : "Orden rechazada.")}>
          {ocupado ? "Un momento…" : liberar ? "Liberar lugares" : "Rechazar"}
        </button>
      </>
    );
  } else if (hoja.tipo === "limite") {
    titulo = "Fecha límite de pago";
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>{o.comprador} · {o.codigo}</p>
        <label className="campo">Paga a más tardar el<input type="date" value={fecha} min={hoyMx()} onChange={(e) => setFecha(e.target.value)} /></label>
        <button className="boton acento" disabled={ocupado || !fecha} onClick={() => void correr(() => accionesVentas.limite(o.id, fecha), "Fecha límite guardada.")}>Guardar</button>
      </>
    );
  } else if (hoja.tipo === "contacto") {
    titulo = "Anotar contacto";
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>{o.comprador} · {o.codigo}</p>
        <Chips opciones={MEDIOS_CONTACTO} valor={medio} cambiar={setMedio} />
        <label className="campo">Qué pasó
          <select value={resultado} onChange={(e) => setResultado(e.target.value)}>
            {RESULTADOS_CONTACTO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label className="campo">Nota (opcional)<input value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
        <button className="boton acento" disabled={ocupado} onClick={() => void correr(() => accionesVentas.contacto(o.id, medio, resultado, texto.trim() || null), "Contacto anotado.")}>Anotar</button>
      </>
    );
  } else if (hoja.tipo === "verificar") {
    titulo = `¿Llegaron ${pesos(o.total)}?`;
    cuerpo = (
      <>
        <p className="suave" style={{ margin: 0 }}>Confirma que el dinero de {o.comprador} ({o.codigo}) ya se ve en la cuenta.</p>
        {cuentas.length > 0 && (
          <label className="campo">Cuenta
            <select value={cuenta} onChange={(e) => setCuenta(e.target.value)}>{cuentas.map((c) => <option key={c} value={c}>{c}</option>)}</select>
          </label>
        )}
        <button className="boton" style={{ background: "#22c55e", color: "#052e16" }} disabled={ocupado} onClick={() => void correr(() => accionesVentas.verificar(o.id, true, cuenta || null), "Pago verificado en la cuenta.")}>
          Sí llegó a la cuenta
        </button>
        <p className="suave" style={{ margin: 0, fontSize: 12 }}>Si no llegó, déjalo sin verificar y avísale a quien aprobó la orden.</p>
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

function Chips({ opciones, valor, cambiar }: { opciones: readonly (readonly [string, string])[]; valor: string; cambiar: (v: string) => void }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {opciones.map(([v, l]) => (
        <button key={v} className="pildora" onClick={() => cambiar(v)} aria-pressed={valor === v}
          style={{ cursor: "pointer", border: "1px solid var(--linea)", background: valor === v ? "var(--texto)" : "var(--tarjeta)", color: valor === v ? "var(--fondo)" : "var(--texto)" }}>
          {l}
        </button>
      ))}
    </div>
  );
}
