import { useEffect, useState, type ReactNode } from "react";
import { mensajeError } from "@/lib/errores";
import { pesos } from "@/lib/member-rules";
import { ligaWhatsApp } from "@/lib/pago-rules";
import { ESTADO_VENTA, fechaLarga, hoyMx, type OrdenVenta } from "@/lib/ventas-plan-rules";
import { METODOS_PAGO, metodoLabel } from "@/lib/ventas-rules";
import { Icono } from "~/componentes/Icono";
import { abrir } from "~/lib/usar";
import { accionesOrden, boletosOrden, listasOrden, type BoletoOrden, type ListasOrden, type Opcion } from "~/lib/ventas";

// Los tres puntos de una orden: toda su información y todo lo que la web deja hacer en Ventas y órdenes
// (de dónde fue la venta, cortesía, más tiempo, cambiar función o lugar, precio especial, cancelar…). La base revisa los permisos.

type Resultado = PromiseLike<{ error: { message: string } | null }>;
type Abierta = "" | "cortesia" | "extender" | "funcion" | "paquete" | "codigo" | "correo" | "pago" | "cancelar" | "descuento";

const TONO_ESTADO: Record<string, { fondo: string; texto: string }> = {
  apartado: { fondo: "#5a4313", texto: "#fde68a" },
  pagado: { fondo: "#14532d", texto: "#bbf7d0" },
  cortesia: { fondo: "#3b2a5a", texto: "#ddd6fe" },
  cancelado: { fondo: "#5a1a22", texto: "#fecdd3" },
  liberado: { fondo: "var(--linea-2, var(--linea))", texto: "var(--suave)" },
};

const fechaHora = (iso: string | null) => iso
  ? new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Mexico_City" }).format(new Date(iso)).replace(".", "")
  : "";

export function MenuOrden({ pid, o, funciones, comprobante, operar, cerrar, listo }: {
  pid: string; o: OrdenVenta; funciones: Opcion[]; comprobante?: string; operar: boolean;
  cerrar: () => void; listo: (texto: string) => Promise<void>;
}) {
  const [listas, setListas] = useState<ListasOrden | null>(null);
  const [boletos, setBoletos] = useState<BoletoOrden[] | null>(null);
  const [abierta, setAbierta] = useState<Abierta>("");
  const [boletoAbierto, setBoletoAbierto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useState("");
  // Formularios
  const [canal, setCanal] = useState(o.canal_id ?? "");
  const [vendedor, setVendedor] = useState(o.seller_id ?? "");
  const [institucion, setInstitucion] = useState(o.institucion_id ?? "");
  const [nota, setNota] = useState(o.nota ?? "");
  const [limite, setLimite] = useState(o.limite ?? "");
  const [texto, setTexto] = useState("");
  const [eleccion, setEleccion] = useState("");
  const [metodo, setMetodo] = useState(o.metodo ?? "transferencia");
  const [lugar, setLugar] = useState("");
  const [precio, setPrecio] = useState("");

  const cargarBoletos = () => boletosOrden(o.id).then(setBoletos).catch(() => setBoletos([]));
  useEffect(() => {
    void listasOrden(pid).then(setListas).catch(() => setListas({ canales: [], vendedores: [], instituciones: [], paquetes: [] }));
    void cargarBoletos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid, o.id]);

  const apartado = o.estado === "apartado";
  const vigente = o.estado === "apartado" || o.estado === "pagado" || o.estado === "cortesia";
  const wa = ligaWhatsApp(o.telefono, `Hola ${o.comprador.split(" ")[0]}, te escribimos de DARF Productions sobre tu orden ${o.codigo}.`);

  /** Corre una acción. `queda` deja el menú abierto (cambios de boletos); si no, se cierra y avisa. */
  const correr = async (accion: () => Resultado, ok: string, queda = false) => {
    setOcupado(true); setError(""); setAviso("");
    const { error: e } = await accion();
    setOcupado(false);
    if (e) { setError(mensajeError(e)); return; }
    if (queda) { setAviso(ok); setBoletoAbierto(""); setLugar(""); setPrecio(""); void cargarBoletos(); return; }
    await listo(ok);
  };
  const abrirAccion = (a: Abierta, inicial = "") => { setAbierta(abierta === a ? "" : a); setTexto(inicial); setEleccion(""); setError(""); };

  const guardarDatos = () => {
    const p: Record<string, string> = { canal_id: canal, seller_id: vendedor, institucion_id: institucion, nota_venta: nota.trim() };
    if (apartado && limite) p.limite_pago = limite;
    void correr(() => accionesOrden.datos(o.id, p), "Datos de la venta guardados.");
  };

  const filas: [string, ReactNode][] = [
    ["Función", funciones.find((f) => f.id === o.funcion)?.nombre ?? ""],
    ["Lugares", `${o.lugares}${o.detalle ? ` · ${o.detalle}` : ""}`],
    ["Teléfono", o.telefono ? (wa ? <button className="liga" style={{ fontWeight: 700 }} onClick={() => void abrir(wa)}>{o.telefono}</button> : o.telefono) : "Sin teléfono"],
    ["Total", o.lista > o.total ? `${pesos(o.total)} (antes ${pesos(o.lista)})` : pesos(o.total)],
    ["Se hizo", `${fechaHora(o.created_at)} · ${o.registro === "panel" ? "desde el panel" : "en la página"}`],
    ...(apartado ? [["Paga a más tardar", o.limite ? fechaLarga(o.limite) : "Sin fecha"] as [string, ReactNode]] : []),
    ...(o.approved_at ? [["Aprobada", fechaHora(o.approved_at)] as [string, ReactNode]] : []),
    ...(o.metodo || o.referencia ? [["Pago", [metodoLabel(o.metodo), o.cuenta, o.referencia && `ref. ${o.referencia}`].filter(Boolean).join(" · ")] as [string, ReactNode]] : []),
    ...(o.estado === "pagado" ? [["Verificado", o.verificado ? `Sí · ${fechaHora(o.verificado)}` : "Todavía no"] as [string, ReactNode]] : []),
    ...(o.vendedor ? [["Vendió", o.vendedor] as [string, ReactNode]] : []),
    ...(o.descuento_especial ? [["Descuento", "Precio especial por aprobar"] as [string, ReactNode]] : []),
    ["Cobranza", o.contactos ? `${o.contactos} ${o.contactos === 1 ? "contacto" : "contactos"}${o.ultimo_contacto ? `, el último ${fechaHora(o.ultimo_contacto)}` : ""}` : "Nadie le ha escrito"],
    ["Comprobante", comprobante ? <button className="liga" style={{ fontWeight: 700 }} onClick={() => void abrir(comprobante)}>Ver comprobante</button> : o.comprobante ? "Sí lo subieron" : "Sin comprobante"],
  ];

  return (
    <div role="dialog" aria-modal="true" aria-label={`Orden ${o.codigo}`} style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <button aria-label="Cerrar" onClick={cerrar} style={{ position: "absolute", inset: 0, border: "none", background: "rgba(0,0,0,0.45)", cursor: "default" }} />
      <div style={{ position: "relative", background: "var(--fondo)", color: "var(--texto)", borderRadius: "24px 24px 0 0", borderTop: "1px solid var(--linea)", padding: "12px 20px calc(var(--abajo, 0px) + 24px)", display: "flex", flexDirection: "column", gap: 16, maxHeight: "90vh", overflowY: "auto", overscrollBehavior: "contain" }}>
        <div style={{ width: 40, height: 5, borderRadius: 3, background: "var(--linea)", alignSelf: "center" }} />
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span className="pildora" style={{ background: TONO_ESTADO[o.estado]?.fondo, color: TONO_ESTADO[o.estado]?.texto, fontSize: 11 }}>{ESTADO_VENTA[o.estado]}</span>
            <h2 className="titulo-seccion" style={{ margin: "8px 0 0" }}>{o.comprador}</h2>
            <p className="suave" style={{ margin: "2px 0 0", fontSize: 13 }}>Orden {o.codigo}</p>
          </div>
          <button className="circulo" aria-label="Cerrar" onClick={cerrar}><Icono nombre="x" tamano={18} /></button>
        </div>

        {error && <p className="aviso error" style={{ margin: 0 }}>{error}</p>}
        {aviso && <p className="aviso" style={{ margin: 0 }}>{aviso}</p>}

        <div className="tarjeta" style={{ padding: "4px 16px" }}>
          {filas.map(([k, v], i) => (
            <div key={k} style={{ display: "flex", gap: 12, padding: "10px 0", borderTop: i ? "1px solid var(--linea)" : "none", fontSize: 14 }}>
              <span className="suave" style={{ width: 118, flexShrink: 0 }}>{k}</span>
              <span style={{ flex: 1, minWidth: 0, textAlign: "right", fontWeight: 600, overflowWrap: "anywhere" }}>{v}</span>
            </div>
          ))}
          {o.nota && (
            <p style={{ margin: 0, padding: "10px 0", borderTop: "1px solid var(--linea)", fontSize: 14 }}><span className="suave">Nota: </span>{o.nota}</p>
          )}
        </div>

        <Seccion titulo="Boletos">
          {!boletos && <div className="esqueleto" style={{ height: 56, borderRadius: 16 }} />}
          {boletos?.length === 0 && <p className="suave" style={{ margin: 0, fontSize: 14 }}>Sin boletos.</p>}
          {boletos?.map((b) => (
            <div key={b.id} className="tarjeta" style={{ padding: 0, opacity: b.activo ? 1 : 0.55 }}>
              <button disabled={!operar || !b.activo || !vigente} onClick={() => { setBoletoAbierto(boletoAbierto === b.id ? "" : b.id); setLugar(""); setPrecio(""); setError(""); }}
                style={{ all: "unset", boxSizing: "border-box", width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "12px 16px", cursor: operar && b.activo && vigente ? "pointer" : "default" }}>
                <span style={{ fontWeight: 800, minWidth: 48 }}>{b.lugar}</span>
                <span className="suave" style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                  {b.zona}{!b.activo ? ` · cancelado${b.motivo ? ` (${b.motivo})` : ""}` : b.entro ? " · ya entró" : ""}
                </span>
                <span style={{ fontWeight: 700 }}>{pesos(b.precio)}</span>
                {operar && b.activo && vigente && <Icono nombre="abajo" tamano={16} />}
              </button>
              {boletoAbierto === b.id && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 16px 14px" }}>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input value={lugar} onChange={(e) => setLugar(e.target.value)} placeholder="Lugar nuevo (ej. F12)" autoCapitalize="characters" style={{ flex: 1, minWidth: 0 }} className="entrada" />
                    <button className="boton contorno" style={{ minHeight: 42 }} disabled={ocupado || !lugar.trim()}
                      onClick={() => void correr(() => accionesOrden.asiento(pid, b.id, lugar), `Lugar cambiado a ${lugar.trim().toUpperCase()}.`, true)}>Cambiar</button>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input value={precio} onChange={(e) => setPrecio(e.target.value)} inputMode="decimal" placeholder="Precio especial" style={{ flex: 1, minWidth: 0 }} className="entrada" />
                    <button className="boton contorno" style={{ minHeight: 42 }} disabled={ocupado || !precio.trim() || Number.isNaN(Number(precio))}
                      onClick={() => void correr(() => accionesOrden.precio(b.id, Number(precio)), "Precio especial guardado. Si es menor, queda pendiente de aprobar por finanzas.", true)}>Guardar</button>
                  </div>
                  <button className="boton contorno" style={{ minHeight: 42, color: "#f87171" }} disabled={ocupado}
                    onClick={() => {
                      if (!window.confirm(`¿Cancelar el boleto ${b.lugar}? Su precio se descuenta de la orden y el lugar queda libre.`)) return;
                      void correr(() => accionesOrden.cancelarBoleto(b.id, null), "Boleto cancelado: el lugar quedó libre.", true);
                    }}>Cancelar este boleto</button>
                </div>
              )}
            </div>
          ))}
        </Seccion>

        {operar && vigente && (
          <Seccion titulo="De dónde fue la venta">
            <Selector etiqueta="Canal" valor={canal} cambiar={setCanal} opciones={listas?.canales} />
            <Selector etiqueta="Vendedor" valor={vendedor} cambiar={setVendedor} opciones={listas?.vendedores} />
            {(listas?.instituciones.length ?? 0) > 0 && <Selector etiqueta="Escuela o institución" valor={institucion} cambiar={setInstitucion} opciones={listas?.instituciones} />}
            {apartado && <label className="campo">Paga a más tardar el<input type="date" value={limite} min={hoyMx()} onChange={(e) => setLimite(e.target.value)} /></label>}
            <label className="campo">Nota<input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Algo que el equipo deba saber" /></label>
            <button className="boton acento" disabled={ocupado} onClick={guardarDatos}>{ocupado ? "Guardando…" : "Guardar datos de la venta"}</button>
          </Seccion>
        )}

        {operar && vigente && (
          <Seccion titulo="Más acciones">
            <div className="tarjeta" style={{ padding: 0, overflow: "hidden" }}>
              {o.estado !== "cortesia" && (
                <Accion titulo={apartado ? "Aprobar como cortesía" : "Hacer cortesía"} detalle="La orden queda en $0" abierta={abierta === "cortesia"} tocar={() => abrirAccion("cortesia")}>
                  <input className="entrada" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Motivo (ej. prensa, patrocinador)" />
                  <button className="boton acento" disabled={ocupado} onClick={() => void correr(
                    () => (apartado ? accionesOrden.aprobarCortesia(o.id, texto.trim()) : accionesOrden.cortesia(o.id, texto.trim())),
                    apartado ? "Aprobada como cortesía en $0." : "La orden quedó como cortesía en $0.")}>Confirmar cortesía</button>
                </Accion>
              )}
              {apartado && (
                <Accion titulo="Dar más tiempo" detalle="El apartado sigue y al comprador le llega el aviso" abierta={abierta === "extender"} tocar={() => abrirAccion("extender")}>
                  <div style={{ display: "flex", gap: 8 }}>
                    {[24, 48, 72].map((h) => (
                      <button key={h} className="boton contorno" style={{ flex: 1, minHeight: 42 }} disabled={ocupado}
                        onClick={() => void correr(() => accionesOrden.extender(o.id, h), `Listo: el apartado sigue ${h} horas más.`)}>{h} h</button>
                    ))}
                  </div>
                </Accion>
              )}
              {o.estado === "pagado" && (
                <Accion titulo="Registrar pago" detalle={o.metodo ? `Ahora: ${metodoLabel(o.metodo)}` : "Cómo pagó y la referencia"} abierta={abierta === "pago"} tocar={() => abrirAccion("pago", o.referencia ?? "")}>
                  <select className="entrada" value={metodo} onChange={(e) => setMetodo(e.target.value)}>
                    {METODOS_PAGO.filter(([m]) => m !== "cortesia").map(([m, l]) => <option key={m} value={m}>{l}</option>)}
                  </select>
                  <input className="entrada" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Referencia (opcional)" />
                  <button className="boton acento" disabled={ocupado} onClick={() => void correr(() => accionesOrden.pago(o.id, metodo, texto.trim() || null), "Pago registrado.")}>Guardar pago</button>
                </Accion>
              )}
              {funciones.length > 1 && (
                <Accion titulo="Cambiar de función" detalle="Pasa toda la orden a otra fecha" abierta={abierta === "funcion"} tocar={() => abrirAccion("funcion")}>
                  <select className="entrada" value={eleccion} onChange={(e) => setEleccion(e.target.value)}>
                    <option value="">Elige la función</option>
                    {funciones.filter((f) => f.id !== o.funcion).map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
                  </select>
                  <button className="boton acento" disabled={ocupado || !eleccion} onClick={() => void correr(() => accionesOrden.funcion(o.id, eleccion), "La orden se pasó a la otra función.")}>Cambiar función</button>
                </Accion>
              )}
              {(listas?.paquetes.length ?? 0) > 0 && (
                <Accion titulo="Paquete" detalle={o.paquete_id ? `Ahora: ${listas?.paquetes.find((p) => p.id === o.paquete_id)?.nombre ?? "con paquete"}` : "Aplicar un precio de paquete"} abierta={abierta === "paquete"} tocar={() => abrirAccion("paquete")}>
                  <select className="entrada" value={eleccion} onChange={(e) => setEleccion(e.target.value)}>
                    <option value="">Sin paquete (precio normal)</option>
                    {listas?.paquetes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                  <button className="boton acento" disabled={ocupado} onClick={() => void correr(() => accionesOrden.paquete(o.id, eleccion || null), eleccion ? "Paquete aplicado." : "Paquete quitado.")}>Aplicar</button>
                </Accion>
              )}
              {o.descuento_especial && (
                <Accion titulo="Aprobar descuento" detalle="Hay un precio especial esperando aprobación" abierta={abierta === "descuento"} tocar={() => abrirAccion("descuento")}>
                  <button className="boton acento" disabled={ocupado} onClick={() => void correr(() => accionesOrden.descuento(o.id), "Descuento aprobado.")}>Aprobar descuento</button>
                </Accion>
              )}
              {apartado && (
                <Accion titulo="Aplicar código de descuento" abierta={abierta === "codigo"} tocar={() => abrirAccion("codigo")}>
                  <input className="entrada" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Código" autoCapitalize="characters" />
                  <button className="boton acento" disabled={ocupado || !texto.trim()} onClick={() => void correr(() => accionesOrden.codigo(o.id, texto.trim()), "Código aplicado.")}>Aplicar código</button>
                </Accion>
              )}
              <Accion titulo="Pasar a una cuenta" detalle="Los boletos quedan en la cuenta de ese correo" abierta={abierta === "correo"} tocar={() => abrirAccion("correo")}>
                <input className="entrada" type="email" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="correo@ejemplo.com" autoCapitalize="none" />
                <button className="boton acento" disabled={ocupado || !texto.includes("@")} onClick={() => void correr(() => accionesOrden.correo(o.id, texto.trim()), "Listo: los boletos se asignaron a ese correo.")}>Asignar</button>
              </Accion>
              <Accion titulo="Cancelar toda la orden" detalle="Los lugares quedan libres" peligro abierta={abierta === "cancelar"} tocar={() => abrirAccion("cancelar")}>
                <input className="entrada" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Motivo (opcional)" />
                <button className="boton" style={{ background: "#dc2626", color: "#fff" }} disabled={ocupado}
                  onClick={() => { if (window.confirm(`¿Cancelar la orden ${o.codigo} de ${o.comprador}?`)) void correr(() => accionesOrden.cancelarOrden(o.id, texto.trim() || null), "Orden cancelada: los lugares quedaron libres."); }}>Cancelar orden</button>
              </Accion>
            </div>
          </Seccion>
        )}
      </div>
    </div>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <span className="etiqueta">{titulo}</span>
      {children}
    </section>
  );
}

function Selector({ etiqueta, valor, cambiar, opciones }: { etiqueta: string; valor: string; cambiar: (v: string) => void; opciones?: Opcion[] }) {
  return (
    <label className="campo">{etiqueta}
      <select value={valor} onChange={(e) => cambiar(e.target.value)} disabled={!opciones}>
        <option value="">Sin {etiqueta.toLowerCase()}</option>
        {opciones?.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
      </select>
    </label>
  );
}

function Accion({ titulo, detalle, abierta, tocar, peligro, children }: {
  titulo: string; detalle?: string; abierta: boolean; tocar: () => void; peligro?: boolean; children: ReactNode;
}) {
  return (
    <div style={{ borderTop: "1px solid var(--linea)", marginTop: -1 }}>
      <button onClick={tocar} aria-expanded={abierta}
        style={{ all: "unset", boxSizing: "border-box", width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", cursor: "pointer" }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontWeight: 700, color: peligro ? "#f87171" : undefined }}>{titulo}</span>
          {detalle && <span className="suave" style={{ display: "block", fontSize: 12, marginTop: 2 }}>{detalle}</span>}
        </span>
        <span style={{ transform: abierta ? "rotate(180deg)" : "none", transition: "transform .2s", display: "flex" }}><Icono nombre="abajo" tamano={16} /></span>
      </button>
      {abierta && <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "0 16px 14px" }}>{children}</div>}
    </div>
  );
}
