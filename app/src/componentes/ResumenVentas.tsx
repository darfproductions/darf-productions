import { Fragment, useMemo, useState } from "react";
import { conteo, totalFuncion, type Conteo, type FuncionProgreso } from "@/lib/ventas-progreso-rules";
import { filasTabla, filtrarTabla, resumenZonas, totalesTabla, type OrdenTabla } from "@/lib/ventas-tabla-rules";
import { metodoLabel } from "@/lib/ventas-rules";
import { Icono } from "~/componentes/Icono";
import { fechaLarga, hora24 } from "~/lib/formato";
import type { Sumario, Zona } from "~/lib/ventas-resumen";

// Lo mismo que arriba de panel › obra › Boletos en la web: los números de la venta, una barra por función
// (pagados en verde, apartados en ámbar, bloqueados en gris; al tocarla se abre por zona) y la venta por zona.

export const VERDE = "#22c55e";
export const AMBAR = "#f2b544";
export const GRIS = "color-mix(in srgb, var(--texto) 28%, transparent)";
const n = (x: number) => x.toLocaleString("es-MX");
export const dinero = (x: number) => `$${x.toLocaleString("es-MX", { maximumFractionDigits: 0 })}`;
export const nombreFuncion = (iso: string | null) => (iso ? `${fechaLarga(iso)} · ${hora24(iso)}` : "Sin fecha");

export function Estadisticas({ s }: { s: Sumario }) {
  const datos: [string, string, string?][] = [
    ["Ingresos aprobados", dinero(s.ingresos)],
    ["Boletos vendidos", n(s.vendidos), s.apartados ? `+${n(s.apartados)} apartados` : undefined],
    ["Por aprobar", `${n(s.ordenesPendientes)} ${s.ordenesPendientes === 1 ? "orden" : "órdenes"}`, s.pendiente ? dinero(s.pendiente) : undefined],
    ["Ya entraron", `${n(s.validados)} de ${n(s.vendidos)}`],
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
      {datos.map(([k, v, extra]) => (
        <div key={k} className="tarjeta" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 4 }}>
          <span className="etiqueta" style={{ fontSize: 10 }}>{k}</span>
          <span style={{ fontSize: 20, fontWeight: 900, letterSpacing: "-0.01em" }}>{v}</span>
          {extra && <span className="suave" style={{ fontSize: 12 }}>{extra}</span>}
        </div>
      ))}
    </div>
  );
}

export function Barra({ c, alto = 10 }: { c: Pick<Conteo, "pctPagados" | "pctApartados" | "pagados" | "apartados" | "capacidad"> & { bloqueados?: number }; alto?: number }) {
  const base = Math.max(c.capacidad, c.pagados + c.apartados) || 1;
  const pctBloq = c.bloqueados ? Math.min(100 - c.pctPagados - c.pctApartados, (c.bloqueados / base) * 100) : 0;
  return (
    <div role="img" aria-label={`${n(c.pagados)} pagados, ${n(c.apartados)} apartados${c.bloqueados ? `, ${n(c.bloqueados)} bloqueados` : ""} de ${n(c.capacidad)}`}
      style={{ display: "flex", width: "100%", height: alto, borderRadius: alto / 2, overflow: "hidden", background: "var(--linea-2, var(--linea))" }}>
      <span style={{ width: `${c.pctPagados}%`, background: VERDE }} />
      <span style={{ width: `${c.pctApartados}%`, background: AMBAR }} />
      {pctBloq > 0 && <span style={{ width: `${pctBloq}%`, background: GRIS }} />}
    </div>
  );
}

function Punto({ color }: { color: string }) {
  return <span aria-hidden="true" style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: color, marginRight: 5 }} />;
}

/** Los dos porcentajes: lo pagado en verde y, junto, lo pagado + apartado en ámbar. */
export function Porcentajes({ c, chico }: { c: Conteo; chico?: boolean }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6, fontWeight: 900, fontSize: chico ? 13 : 14 }} aria-label={`${Math.round(c.pctPagados)}% pagado, ${c.pctTotal}% con apartados`}>
      <span style={{ color: VERDE }}>{Math.round(c.pctPagados)}%</span>
      <span style={{ color: AMBAR, fontSize: chico ? 11 : 12 }}>{c.pctTotal}%</span>
    </span>
  );
}

export function Numeros({ c }: { c: Conteo }) {
  return (
    <p className="suave" style={{ margin: 0, fontSize: 12, display: "flex", flexWrap: "wrap", gap: "2px 12px" }}>
      <span><Punto color={VERDE} /><b style={{ color: "var(--texto)" }}>{n(c.pagados)}</b> pagados</span>
      <span><Punto color={AMBAR} /><b style={{ color: "var(--texto)" }}>{n(c.apartados)}</b> apartados</span>
      {c.bloqueados > 0 && <span><Punto color={GRIS} /><b style={{ color: "var(--texto)" }}>{n(c.bloqueados)}</b> reservados</span>}
      <span><b style={{ color: "var(--texto)" }}>{n(c.quedan)}</b> quedan de {n(c.capacidad)}</span>
    </p>
  );
}

function Funcion({ f }: { f: FuncionProgreso }) {
  const [abierta, setAbierta] = useState(false);
  const t = totalFuncion(f);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px 0" }}>
      <button onClick={() => setAbierta((v) => !v)} aria-expanded={abierta} style={{ display: "flex", flexDirection: "column", gap: 8, background: "none", border: 0, padding: 0, color: "inherit", textAlign: "left", cursor: "pointer" }}>
        <span style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, width: "100%" }}>
          <span style={{ fontWeight: 800, fontSize: 14 }}>{nombreFuncion(f.starts_at)}{!f.on_sale && <span className="suave" style={{ fontSize: 11, fontWeight: 600, marginLeft: 6 }}>sin venta</span>}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 900, fontSize: 14 }}><Porcentajes c={t} />
            <span style={{ display: "inline-flex", transition: "transform .2s", transform: abierta ? "rotate(90deg)" : "none", opacity: 0.6 }}><Icono nombre="derecha" tamano={14} /></span>
          </span>
        </span>
        <Barra c={t} alto={14} />
      </button>
      <Numeros c={t} />
      {abierta && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 12, borderRadius: 16, background: "var(--linea-2, var(--linea))" }}>
          {f.zonas.length === 0 && <span className="suave" style={{ fontSize: 13 }}>Esta función no tiene zonas con lugares.</span>}
          {f.zonas.map((z) => {
            const c = conteo(z);
            return (
              <div key={z.id ?? "sin"} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ display: "flex", justifyContent: "space-between", fontSize: 13, fontWeight: 700 }}>
                  <span>{z.color && <Punto color={z.color} />}{z.nombre}</span><Porcentajes c={c} chico />
                </span>
                <Barra c={c} alto={8} />
                <Numeros c={c} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ComoVa({ p }: { p: { proximas: FuncionProgreso[]; pasadas: FuncionProgreso[] } }) {
  const [pasadas, setPasadas] = useState(false);
  return (
    <section className="tarjeta" style={{ padding: "16px 18px" }}>
      <h2 className="titulo-seccion" style={{ fontSize: 18 }}>Cómo va la venta</h2>
      <p className="suave" style={{ margin: "4px 0 0", fontSize: 12 }}>Por función: verde pagado, ámbar apartado y gris reservado. El porcentaje verde es lo pagado y el ámbar, lo pagado más lo apartado. Toca una para verla por zona.</p>
      {p.proximas.length === 0 && <p className="suave" style={{ margin: "12px 0 0", fontSize: 13 }}>No hay funciones próximas.</p>}
      <div style={{ display: "flex", flexDirection: "column" }}>{p.proximas.map((f) => <Funcion key={f.id} f={f} />)}</div>
      {p.pasadas.length > 0 && (
        <>
          <button className="liga" style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }} onClick={() => setPasadas((v) => !v)}>
            {pasadas ? "Ocultar" : "Ver"} funciones pasadas ({p.pasadas.length})
          </button>
          {pasadas && p.pasadas.map((f) => <Funcion key={f.id} f={f} />)}
        </>
      )}
    </section>
  );
}

export function VentaPorZona({ ordenes, zonas, funciones }: { ordenes: OrdenTabla[]; zonas: Zona[]; funciones: { id: string; nombre: string }[] }) {
  const [funcion, setFuncion] = useState("");
  const [pendientes, setPendientes] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  const filas = useMemo(() => filasTabla(ordenes, zonas), [ordenes, zonas]);
  const vistas = useMemo(() => filtrarTabla(filas, { funcion, pendientes }), [filas, funcion, pendientes]);
  const porZona = useMemo(() => resumenZonas(vistas, zonas), [vistas, zonas]);
  const t = useMemo(() => totalesTabla(vistas), [vistas]);
  const color = new Map(zonas.map((z) => [z.id, z.color]));
  const total = porZona.reduce((s, z) => ({ boletos: s.boletos + z.boletos, cortesias: s.cortesias + z.cortesias, porAprobar: s.porAprobar + z.porAprobar }), { boletos: 0, cortesias: 0, porAprobar: 0 });
  const extra = (z: { cortesias: number; porAprobar: number }) => [z.cortesias ? `+${z.cortesias} ${z.cortesias === 1 ? "cortesía" : "cortesías"}` : "", z.porAprobar ? `${z.porAprobar} por aprobar` : ""].filter(Boolean).join(" · ");
  const hayPendientes = filas.some((f) => f.estado === "pendiente" && (!funcion || f.funcionId === funcion));
  const nombreDe = new Map(funciones.map((f) => [f.id, f.nombre]));
  const chip = (activo: boolean) => ({ flexShrink: 0, border: "1px solid var(--linea)", cursor: "pointer", background: activo ? "var(--texto)" : "transparent", color: activo ? "var(--fondo)" : "var(--texto)" });

  return (
    <section className="tarjeta" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <h2 className="titulo-seccion" style={{ fontSize: 18 }}>Venta por zona</h2>
        <span style={{ fontSize: 20, fontWeight: 900 }}>{dinero(t.neto)}</span>
      </div>
      {funciones.length > 1 && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", margin: "0 -18px", padding: "0 18px", scrollbarWidth: "none" }}>
          <button className="pildora" style={chip(!funcion)} onClick={() => setFuncion("")}>Todas</button>
          {funciones.map((f) => <button key={f.id} className="pildora" style={chip(funcion === f.id)} onClick={() => setFuncion(f.id)}>{f.nombre}</button>)}
        </div>
      )}
      {(hayPendientes || pendientes) && (
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
          <input type="checkbox" checked={pendientes} onChange={(e) => setPendientes(e.target.checked)} style={{ width: 18, height: 18 }} />
          Incluir órdenes por aprobar
        </label>
      )}
      <div role="table" style={{ display: "flex", flexDirection: "column" }}>
        <div role="row" className="suave" style={{ display: "grid", gridTemplateColumns: "1fr 76px 96px", fontSize: 10, fontWeight: 800, letterSpacing: "0.12em", paddingBottom: 6, borderBottom: "1px solid var(--linea)" }}>
          <span>ZONA</span><span style={{ textAlign: "right" }}>BOLETOS</span><span style={{ textAlign: "right" }}>DINERO</span>
        </div>
        {porZona.map((z) => {
          const k = z.id ?? "sin";
          const abre = abierta === k;
          return (
            <Fragment key={k}>
              <button role="row" disabled={!z.filas.length} onClick={() => setAbierta(abre ? null : k)} aria-expanded={abre}
                style={{ display: "grid", gridTemplateColumns: "1fr 76px 96px", alignItems: "start", padding: "10px 0", background: "none", border: 0, borderBlockEnd: "1px solid var(--linea-2, var(--linea))", color: "inherit", textAlign: "left", cursor: z.filas.length ? "pointer" : "default", fontSize: 14 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}><Punto color={(z.id && color.get(z.id)) || "#6b6475"} />{z.nombre}</span>
                <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}><b>{z.boletos}</b>{extra(z) && <span className="suave" style={{ display: "block", fontSize: 10 }}>{extra(z)}</span>}</span>
                <span style={{ textAlign: "right", fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>{dinero(z.dinero)}</span>
              </button>
              {abre && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "8px 0 12px" }}>
                  {z.filas.map((f) => (
                    <div key={f.key} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12 }}>
                      <span style={{ minWidth: 0 }}>
                        <b>{f.comprador}</b> · {f.cantidad} × {dinero(f.precio)}
                        <span className="suave" style={{ display: "block" }}>{[f.codigo, !funcion && nombreDe.get(f.funcionId), metodoLabel(f.metodo), f.estado === "pendiente" && "por aprobar"].filter(Boolean).join(" · ")}</span>
                      </span>
                      <b style={{ whiteSpace: "nowrap" }}>{dinero(f.neto)}</b>
                    </div>
                  ))}
                </div>
              )}
            </Fragment>
          );
        })}
        <div role="row" style={{ display: "grid", gridTemplateColumns: "1fr 76px 96px", padding: "10px 0 0", fontWeight: 900, fontSize: 15 }}>
          <span>Total</span>
          <span style={{ textAlign: "right" }}>{total.boletos}{extra(total) && <span className="suave" style={{ display: "block", fontSize: 10, fontWeight: 500 }}>{extra(total)}</span>}</span>
          <span style={{ textAlign: "right" }}>{dinero(t.neto)}</span>
        </div>
      </div>
      {t.porMetodo.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: 12, borderRadius: 14, background: "var(--linea-2, var(--linea))", fontSize: 13 }}>
          <span className="etiqueta" style={{ fontSize: 10 }}>Por método de pago</span>
          {t.porMetodo.map((m) => (
            <span key={m.metodo ?? "sin"} style={{ display: "flex", justifyContent: "space-between" }}>
              <span>{metodoLabel(m.metodo) ?? "Sin método"} <span className="suave">· {m.boletos}</span></span><b>{dinero(m.neto)}</b>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
