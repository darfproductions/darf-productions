import { Link } from "react-router";
import { can } from "@/lib/panel-nav";
import { conteo } from "@/lib/ventas-progreso-rules";
import { Icono } from "~/componentes/Icono";
import { Barra, dinero, VERDE, AMBAR } from "~/componentes/ResumenVentas";
import { useEquipo } from "~/lib/equipo-contexto";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";
import { misPagos, pagosEmpresa, progresoObra, sumaProximas, sumarioObra, type Totales } from "~/lib/ventas-resumen";

// Resumen general de dinero, arriba de Pagos: la venta de todas mis obras (si veo ventas), mis pagos de este año
// (honorarios y nómina) y, si soy cabeza de honorarios o nómina, lo que paga la empresa. Como el tablero de la web.

async function ventasDeMisObras(ids: string[] | null) {
  let q = supabase.from("productions").select("id, nombre, estado").not("estado", "in", "(archivada,cancelada)").order("created_at", { ascending: false });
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

/** Pagado contra pendiente en una barra, con los dos números. */
function Linea({ titulo, t, a }: { titulo: string; t: Totales; a?: string }) {
  const total = t.pagado + t.pendiente;
  const c = { capacidad: total, pagados: t.pagado, apartados: t.pendiente, pctPagados: total ? (t.pagado / total) * 100 : 0, pctApartados: total ? (t.pendiente / total) * 100 : 0 };
  const cuerpo = (
    <span style={{ display: "flex", flexDirection: "column", gap: 6, color: "inherit" }}>
      <span style={{ display: "flex", justifyContent: "space-between", fontSize: 14, fontWeight: 800 }}><span>{titulo}</span><span>{dinero(t.pagado)}</span></span>
      <Barra c={c} alto={8} />
      <span className="suave" style={{ fontSize: 12 }}>
        <span style={{ color: VERDE, fontWeight: 800 }}>{dinero(t.pagado)}</span> pagado este año
        {t.pendiente > 0 && <> · <span style={{ color: AMBAR, fontWeight: 800 }}>{dinero(t.pendiente)}</span> pendiente</>}
        {t.porConfirmar > 0 && <> · {dinero(t.porConfirmar)} sin confirmar de recibido</>}
      </span>
    </span>
  );
  return a ? <Link to={a} style={{ color: "inherit", textDecoration: "none" }}>{cuerpo}</Link> : cuerpo;
}

export function ResumenPagos({ ve }: { ve: { honorarios: boolean; nomina: boolean } }) {
  const { acceso } = useEquipo();
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? null;
  const ids = !acceso ? undefined : acceso.isDirector ? null : Object.keys(acceso.byProduction).filter((id) => can(acceso, id, "ventas.ver"));
  const { datos: ventas } = useCarga(() => (ids === undefined ? Promise.resolve([]) : ventasDeMisObras(ids)), [JSON.stringify(ids)]);
  const { datos: mios } = useCarga(() => (uid ? misPagos(uid) : Promise.resolve(null)), [uid]);
  const { datos: empresa } = useCarga(() => (ve.honorarios || ve.nomina ? pagosEmpresa(ve) : Promise.resolve(null)), [ve.honorarios, ve.nomina]);
  const totalVentas = (ventas ?? []).reduce((s, v) => s + (v.s?.ingresos ?? 0), 0);
  const maxIngreso = Math.max(1, ...(ventas ?? []).map((v) => v.s?.ingresos ?? 0));

  return (
    <>
      {ventas && ventas.length > 0 && (
        <Tarjeta titulo="Ventas de mis obras">
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span style={{ fontSize: 30, fontWeight: 900, letterSpacing: "-0.02em" }}>{dinero(totalVentas)}</span>
            <span className="suave" style={{ fontSize: 13 }}>aprobado en {ventas.length} {ventas.length === 1 ? "obra" : "obras"}</span>
          </div>
          {ventas.map((v) => {
            const c = conteo(v.prox);
            return (
              <Link key={v.id} to={`/equipo/ventas/${v.id}`} style={{ display: "flex", flexDirection: "column", gap: 6, color: "inherit", textDecoration: "none", paddingTop: 10, borderTop: "1px solid var(--linea-2, var(--linea))" }}>
                <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <b style={{ fontSize: 15 }}>{v.nombre}</b>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 900 }}>{dinero(v.s?.ingresos ?? 0)}<Icono nombre="derecha" tamano={14} /></span>
                </span>
                {/* Ingresos de la obra contra la que más lleva: para comparar de un vistazo. */}
                <span aria-hidden="true" style={{ height: 4, borderRadius: 2, background: "var(--degradado)", width: `${Math.max(2, ((v.s?.ingresos ?? 0) / maxIngreso) * 100)}%` }} />
                <span className="suave" style={{ fontSize: 12 }}>
                  {v.s ? `${v.s.vendidos.toLocaleString("es-MX")} vendidos` : ""}
                  {v.s?.ordenesPendientes ? ` · ${v.s.ordenesPendientes} por aprobar (${dinero(v.s.pendiente)})` : ""}
                </span>
                {v.funciones > 0 && (
                  <>
                    <Barra c={{ ...c, bloqueados: c.bloqueados }} alto={8} />
                    <span className="suave" style={{ fontSize: 12 }}>
                      Próximas {v.funciones} {v.funciones === 1 ? "función" : "funciones"}: <b style={{ color: VERDE }}>{c.pagados}</b> pagados · <b style={{ color: AMBAR }}>{c.apartados}</b> apartados · {c.quedan} quedan ({c.pctTotal}%)
                    </span>
                  </>
                )}
              </Link>
            );
          })}
        </Tarjeta>
      )}

      {mios && (mios.honorarios || mios.nomina) && (
        <Tarjeta titulo="Mis pagos">
          {mios.honorarios && <Linea titulo="Mis honorarios" t={mios.honorarios} a="/cuenta/honorarios" />}
          {mios.nomina && <Linea titulo="Mi nómina" t={mios.nomina} a="/cuenta/nomina" />}
        </Tarjeta>
      )}

      {empresa && (empresa.honorarios || empresa.nomina) && (
        <Tarjeta titulo="Pagos de la empresa">
          {empresa.honorarios && <Linea titulo="Honorarios" t={empresa.honorarios} />}
          {empresa.nomina && <Linea titulo="Nómina" t={empresa.nomina} />}
        </Tarjeta>
      )}
    </>
  );
}
