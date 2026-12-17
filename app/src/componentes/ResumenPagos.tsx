import { useState } from "react";
import { Link } from "react-router";
import { can } from "@/lib/panel-nav";
import { conteo } from "@/lib/ventas-progreso-rules";
import { Icono } from "~/componentes/Icono";
import { Barra, dinero, VERDE, AMBAR } from "~/componentes/ResumenVentas";
import { useEquipo } from "~/lib/equipo-contexto";
import { cortar, piezasEmpresa, type Corte, type Desglose, type Periodo } from "~/lib/mis-pagos-rules";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";
import { misPagos, pagosDarf, progresoObra, sumaProximas, sumarioObra } from "~/lib/ventas-resumen";

// Pagos, en pestañas: Mis pagos (cuánto me han pagado y de dónde: este mes, este año, desde siempre), Mis obras
// (la venta de cada obra en un desplegable) y DARF (lo que ha entrado y lo que ha pagado la empresa; solo para quien
// tiene acceso a las cuentas: cabezas de honorarios o de nómina, igual que bandeja_pagos).

async function ventasDeMisObras(ids: string[] | null) {
  let q = supabase.from("productions").select("id, nombre, estado").not("estado", "in", "(archivada,cancelada)").order("created_at", { ascending: true });
  if (ids) q = q.in("id", ids.length ? ids : ["-"]);
  const obras = ((await q).data ?? []) as { id: string; nombre: string }[];
  const filas = await Promise.all(obras.map(async (o) => {
    const [s, p] = await Promise.all([sumarioObra(o.id), progresoObra(o.id)]);
    return { ...o, s, prox: sumaProximas(p), funciones: p?.proximas.length ?? 0 };
  }));
  return filas.filter((f) => (f.s && (f.s.ordenes > 0 || f.s.ingresos > 0)) || f.funciones > 0);
}

function Tarjeta({ titulo, children, a }: { titulo: string; children: React.ReactNode; a?: string }) {
  return (
    <section className="tarjeta" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h2 className="titulo-seccion" style={{ fontSize: 18 }}>{titulo}</h2>
        {a && <Link to={a} className="suave" aria-label={`Abrir ${titulo}`} style={{ display: "flex" }}><Icono nombre="derecha" tamano={16} /></Link>}
      </div>
      {children}
    </section>
  );
}

/** El mes y el año en curso por su nombre ("Diciembre", "2026") y "Siempre". */
const mayus = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const periodos = (hoy = new Date()): { id: Periodo; label: string }[] => [
  { id: "mes", label: mayus(hoy.toLocaleDateString("es-MX", { month: "long" })) },
  { id: "anio", label: String(hoy.getFullYear()) },
  { id: "global", label: "Siempre" },
];

/** Los tres totales (mes, año, siempre); el que tocas es el que se desglosa abajo. */
function Periodos({ d, p, set }: { d: Desglose; p: Periodo; set: (p: Periodo) => void }) {
  return (
    <div role="radiogroup" aria-label="Periodo" style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
      {periodos().map((x) => (
        <button key={x.id} role="radio" aria-checked={p === x.id} onClick={() => set(x.id)} className="presionable"
          style={{ border: "1px solid var(--vidrio-borde)", borderRadius: 16, padding: "10px 8px", textAlign: "left", cursor: "pointer", color: "inherit",
            background: p === x.id ? "var(--vidrio-fuerte)" : "transparent", boxShadow: p === x.id ? "var(--vidrio-luz)" : "none", display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <span className="suave" style={{ fontSize: 11, fontWeight: 700 }}>{x.label}</span>
          <b style={{ fontSize: 17, letterSpacing: "-0.02em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{dinero(d[x.id].total)}</b>
        </button>
      ))}
    </div>
  );
}

/** Una línea por fuente, con una barra contra la más grande. */
function Lineas({ c, vacio }: { c: Corte; vacio: string }) {
  if (!c.lineas.length) return <p className="suave" style={{ margin: 0, fontSize: 13 }}>{vacio}</p>;
  const max = Math.max(1, ...c.lineas.map((l) => l.monto));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {c.lineas.map((l) => (
        <div key={l.clave} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <span style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14 }}>
            <span style={{ fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nombre}</span>
            <b>{dinero(l.monto)}</b>
          </span>
          <span aria-hidden="true" style={{ height: 4, borderRadius: 2, background: "var(--degradado)", width: `${Math.max(2, (l.monto / max) * 100)}%` }} />
        </div>
      ))}
    </div>
  );
}

function Pendiente({ pendiente, porConfirmar, texto }: { pendiente: number; porConfirmar?: number; texto: string }) {
  if (!(pendiente > 0) && !(porConfirmar && porConfirmar > 0)) return null;
  return (
    <span className="suave" style={{ fontSize: 12 }}>
      {pendiente > 0 && <><span style={{ color: AMBAR, fontWeight: 800 }}>{dinero(pendiente)}</span> {texto}</>}
      {pendiente > 0 && porConfirmar ? " · " : ""}
      {porConfirmar ? <>{dinero(porConfirmar)} por confirmar que te llegó</> : null}
    </span>
  );
}

function MisPagos({ uid }: { uid: string | null }) {
  const [p, setP] = useState<Periodo>("mes");
  const { datos, cargando } = useCarga(() => (uid ? misPagos(uid) : Promise.resolve(null)), [uid]);
  if (!datos) return cargando ? <div className="esqueleto" style={{ height: 220, borderRadius: 20 }} /> : null;
  const d = cortar(datos.piezas);
  const titulo = periodos().find((x) => x.id === p)!.label;
  return (
    <>
      <Tarjeta titulo="Lo que te han pagado">
        <Periodos d={d} p={p} set={setP} />
        <span className="etiqueta" style={{ marginTop: 4 }}>{titulo} · de dónde</span>
        <Lineas c={d[p]} vacio={p === "mes" ? `En ${periodos()[0].label.toLowerCase()} todavía no te han pagado nada.` : "Todavía no hay pagos registrados."} />
        <Pendiente pendiente={datos.pendiente} porConfirmar={datos.porConfirmar} texto="pendiente de pago" />
      </Tarjeta>
      <div className="tarjeta lista">
        <Link to="/cuenta/honorarios" className="fila"><span className="crece">Mis honorarios</span><Icono nombre="derecha" tamano={16} /></Link>
        <Link to="/cuenta/nomina" className="fila"><span className="crece">Mi trabajo en DARF</span><Icono nombre="derecha" tamano={16} /></Link>
      </div>
    </>
  );
}

type FilaVenta = Awaited<ReturnType<typeof ventasDeMisObras>>[number];

/** Una obra en desplegable: arriba el nombre y lo vendido; adentro lo que ya se veía (ventas, barras, próximas). */
function ObraDesplegable({ v, abierta, alternar }: { v: FilaVenta; abierta: boolean; alternar: () => void }) {
  const c = conteo(v.prox);
  return (
    <section className="tarjeta" style={{ padding: 0, overflow: "hidden" }}>
      <button onClick={alternar} aria-expanded={abierta} className="presionable"
        style={{ width: "100%", border: "none", background: "transparent", color: "inherit", cursor: "pointer", padding: "16px 18px", display: "flex", alignItems: "center", gap: 10, textAlign: "left" }}>
        <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
          <b style={{ fontSize: 16 }}>{v.nombre}</b>
          <span className="suave" style={{ fontSize: 12 }}>{v.s ? `${v.s.vendidos.toLocaleString("es-MX")} vendidos` : "Sin ventas"}{v.funciones > 0 ? ` · ${v.funciones} ${v.funciones === 1 ? "función" : "funciones"} por venir` : ""}</span>
        </span>
        <b style={{ fontSize: 16 }}>{dinero(v.s?.ingresos ?? 0)}</b>
        <span style={{ display: "flex", transition: "transform 0.3s var(--resorte)", transform: abierta ? "rotate(180deg)" : "none" }}><Icono nombre="abajo" tamano={16} /></span>
      </button>
      {abierta && (
        <div style={{ padding: "0 18px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
          <span className="suave" style={{ fontSize: 12 }}>
            <span style={{ color: VERDE, fontWeight: 800 }}>{dinero(v.s?.ingresos ?? 0)}</span> aprobado
            {v.s?.ordenesPendientes ? <> · <span style={{ color: AMBAR, fontWeight: 800 }}>{v.s.ordenesPendientes}</span> por aprobar ({dinero(v.s.pendiente)})</> : null}
          </span>
          {v.funciones > 0 && (
            <>
              <Barra c={{ ...c, bloqueados: c.bloqueados }} alto={8} />
              <span className="suave" style={{ fontSize: 12 }}>
                Próximas {v.funciones} {v.funciones === 1 ? "función" : "funciones"}: <b style={{ color: VERDE }}>{c.pagados}</b> pagados · <b style={{ color: AMBAR }}>{c.apartados}</b> apartados · {c.quedan} quedan (<b style={{ color: VERDE }}>{Math.round(c.pctPagados)}%</b> · <b style={{ color: AMBAR }}>{c.pctTotal}%</b>)
              </span>
            </>
          )}
          <Link to={`/equipo/ventas/${v.id}`} className="boton contorno" style={{ marginTop: 4 }}>Ver ventas de {v.nombre}</Link>
        </div>
      )}
    </section>
  );
}

function MisObras({ ventas }: { ventas: FilaVenta[] }) {
  const [abiertas, setAbiertas] = useState<Set<string>>(() => new Set(ventas.length === 1 ? [ventas[0].id] : []));
  const total = ventas.reduce((s, v) => s + (v.s?.ingresos ?? 0), 0);
  const alternar = (id: string) => setAbiertas((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "0 4px" }}>
        <span style={{ fontSize: 30, fontWeight: 900, letterSpacing: "-0.02em" }}>{dinero(total)}</span>
        <span className="suave" style={{ fontSize: 13 }}>aprobado en {ventas.length} {ventas.length === 1 ? "obra" : "obras"}</span>
      </div>
      {ventas.map((v) => <ObraDesplegable key={v.id} v={v} abierta={abiertas.has(v.id)} alternar={() => alternar(v.id)} />)}
    </>
  );
}

type Ingreso = { production_id: string; obra: string; tipo: "boletos" | "mensualidades" | "inscripciones"; monto: number | string; n: number };
const TIPOS: Record<Ingreso["tipo"], string> = { boletos: "Boletos", mensualidades: "Mensualidades", inscripciones: "Inscripciones" };

/** Lo que ha entrado a DARF (0200, ingresos_darf): boletos, mensualidades e inscripciones; por obra y, dentro, por tipo. */
function LoQueHaEntrado({ ventas }: { ventas: FilaVenta[] }) {
  const { datos, cargando } = useCarga(async () => {
    const { data, error } = await supabase.rpc("ingresos_darf");
    if (error || !data) return null;
    return data as { ingresos: Ingreso[]; por_aprobar: Ingreso[] };
  }, []);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const alternar = (id: string) => setAbiertas((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (!datos) {
    if (cargando) return <div className="esqueleto" style={{ height: 180, borderRadius: 20 }} />;
    // Sin la función nueva: solo boletos, como antes.
    const ingresos = ventas.reduce((s, v) => s + (v.s?.ingresos ?? 0), 0);
    return (
      <Tarjeta titulo="Lo que ha entrado">
        <span style={{ fontSize: 30, fontWeight: 900, letterSpacing: "-0.02em" }}>{dinero(ingresos)}</span>
        <Lineas c={{ lineas: ventas.map((v) => ({ clave: v.id, nombre: v.nombre, monto: v.s?.ingresos ?? 0 })).filter((l) => l.monto > 0).sort((a, b) => b.monto - a.monto), total: ingresos }} vacio="Todavía no hay ventas aprobadas." />
        <Pendiente pendiente={ventas.reduce((s, v) => s + (v.s?.pendiente ?? 0), 0)} texto="en órdenes por aprobar" />
      </Tarjeta>
    );
  }

  const num = (x: number | string) => Number(x) || 0;
  const total = datos.ingresos.reduce((s, i) => s + num(i.monto), 0);
  const porTipo = (Object.keys(TIPOS) as Ingreso["tipo"][]).map((t) => ({ t, monto: datos.ingresos.filter((i) => i.tipo === t).reduce((s, i) => s + num(i.monto), 0) })).filter((x) => x.monto > 0);
  const obras = new Map<string, { obra: string; monto: number; pendiente: number; tipos: Ingreso[]; pendientes: Ingreso[] }>();
  const de = (i: Ingreso) => {
    if (!obras.has(i.production_id)) obras.set(i.production_id, { obra: i.obra, monto: 0, pendiente: 0, tipos: [], pendientes: [] });
    return obras.get(i.production_id)!;
  };
  for (const i of datos.ingresos) { const o = de(i); o.monto += num(i.monto); o.tipos.push(i); }
  for (const i of datos.por_aprobar) { const o = de(i); o.pendiente += num(i.monto); o.pendientes.push(i); }
  const lista = [...obras.entries()].filter(([, o]) => o.monto > 0 || o.pendiente > 0).sort((a, b) => b[1].monto - a[1].monto);
  const pendiente = datos.por_aprobar.reduce((s, i) => s + num(i.monto), 0);
  const max = Math.max(1, ...lista.map(([, o]) => o.monto));

  return (
    <Tarjeta titulo="Lo que ha entrado">
      <span style={{ fontSize: 30, fontWeight: 900, letterSpacing: "-0.02em" }}>{dinero(total)}</span>
      {porTipo.length > 0 && (
        <span className="suave" style={{ fontSize: 13, marginTop: -6 }}>
          {porTipo.map((x) => `${TIPOS[x.t]} ${dinero(x.monto)}`).join(" · ")}
        </span>
      )}
      {lista.length === 0 && <p className="suave" style={{ margin: 0, fontSize: 13 }}>Todavía no ha entrado dinero.</p>}
      <div style={{ display: "flex", flexDirection: "column" }}>
        {lista.map(([id, o], k) => {
          const abierta = abiertas.has(id);
          return (
            <div key={id} style={{ borderTop: k ? "1px solid var(--linea)" : "none" }}>
              <button onClick={() => alternar(id)} aria-expanded={abierta}
                style={{ all: "unset", boxSizing: "border-box", width: "100%", display: "flex", flexDirection: "column", gap: 6, padding: "12px 0", cursor: "pointer" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                  <span style={{ flex: 1, fontWeight: 700, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{o.obra}</span>
                  <b>{dinero(o.monto)}</b>
                  <span style={{ display: "flex", transform: abierta ? "rotate(180deg)" : "none", transition: "transform .2s" }}><Icono nombre="abajo" tamano={16} /></span>
                </span>
                <span aria-hidden="true" style={{ height: 4, borderRadius: 2, background: "var(--degradado)", width: `${Math.max(2, (o.monto / max) * 100)}%` }} />
              </button>
              {abierta && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "0 0 14px 12px", borderLeft: "2px solid var(--linea)", marginBottom: 4 }}>
                  {o.tipos.sort((a, b) => num(b.monto) - num(a.monto)).map((i) => (
                    <span key={i.tipo} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14 }}>
                      <span>{TIPOS[i.tipo] ?? i.tipo} <span className="suave" style={{ fontSize: 12 }}>· {i.n} {i.tipo === "boletos" ? (i.n === 1 ? "orden" : "órdenes") : (i.n === 1 ? "pago" : "pagos")}</span></span>
                      <b>{dinero(num(i.monto))}</b>
                    </span>
                  ))}
                  {o.pendientes.map((i) => (
                    <span key={`p-${i.tipo}`} className="suave" style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 12 }}>
                      <span>{TIPOS[i.tipo] ?? i.tipo} por aprobar · {i.n}</span>
                      <b style={{ color: AMBAR }}>{dinero(num(i.monto))}</b>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <Pendiente pendiente={pendiente} texto="por aprobar (órdenes y pagos)" />
    </Tarjeta>
  );
}

function Darf({ ve, ventas }: { ve: { honorarios: boolean; nomina: boolean }; ventas: FilaVenta[] }) {
  const [p, setP] = useState<Periodo>("mes");
  const { datos, cargando } = useCarga(() => pagosDarf(ve), [ve.honorarios, ve.nomina]);
  const piezas = datos ? piezasEmpresa(datos.filas) : null;
  const conceptos = piezas ? cortar(piezas.porConcepto) : null;
  const personas = piezas ? cortar(piezas.porPersona) : null;
  const titulo = periodos().find((x) => x.id === p)!.label;
  return (
    <>
      <LoQueHaEntrado ventas={ventas} />
      {!conceptos || !personas ? (cargando ? <div className="esqueleto" style={{ height: 220, borderRadius: 20 }} /> : null) : (
        <>
          <Tarjeta titulo="Lo que ha pagado DARF">
            <Periodos d={conceptos} p={p} set={setP} />
            <span className="etiqueta" style={{ marginTop: 4 }}>{titulo} · por concepto</span>
            <Lineas c={conceptos[p]} vacio="No hay pagos en este periodo." />
            <Pendiente pendiente={datos!.pendiente} texto="por pagar (honorarios y nómina)" />
          </Tarjeta>
          <Tarjeta titulo={`A quién · ${p === "mes" ? titulo.toLowerCase() : titulo}`}>
            <Lineas c={personas[p]} vacio="No hay pagos en este periodo." />
          </Tarjeta>
        </>
      )}
    </>
  );
}

type Pestana = "mios" | "obras" | "darf";

export function ResumenPagos({ ve }: { ve: { honorarios: boolean; nomina: boolean } }) {
  const { acceso } = useEquipo();
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? null;
  const ids = !acceso ? undefined : acceso.isDirector ? null : Object.keys(acceso.byProduction).filter((id) => can(acceso, id, "ventas.ver"));
  const { datos: ventas } = useCarga(() => (ids === undefined ? Promise.resolve([]) : ventasDeMisObras(ids)), [JSON.stringify(ids)]);
  const veDarf = ve.honorarios || ve.nomina;
  const [elegida, setPestana] = useState<Pestana>("mios");
  const hayObras = !!ventas && ventas.length > 0;
  const pestanas: { id: Pestana; label: string }[] = [
    { id: "mios", label: "Mis pagos" },
    ...(hayObras ? [{ id: "obras" as const, label: "Mis obras" }] : []),
    ...(veDarf ? [{ id: "darf" as const, label: "DARF" }] : []),
  ];
  const pestana = pestanas.some((x) => x.id === elegida) ? elegida : "mios";

  return (
    <>
      {pestanas.length > 1 && (
        <div className="segmentos" role="tablist">
          {pestanas.map((x) => <button key={x.id} role="tab" aria-selected={pestana === x.id} onClick={() => setPestana(x.id)}>{x.label}</button>)}
        </div>
      )}
      {pestana === "mios" && <MisPagos uid={uid} />}
      {pestana === "obras" && hayObras && <MisObras ventas={ventas!} />}
      {pestana === "darf" && veDarf && <Darf ve={ve} ventas={ventas ?? []} />}
    </>
  );
}
