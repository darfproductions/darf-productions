import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/panel/ui";
import { listOrders, listPerformances, listZones, salesSummary, ventasActores, ordenesTabla } from "@/lib/boleteria";
import { filasTabla } from "@/lib/ventas-tabla-rules";
import { DesgloseZonas } from "./DesgloseZonas";
import { BarrasVenta } from "@/components/panel/BarrasVenta";
import { progresoVentas } from "@/lib/ventas-progreso";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { formatPerformanceDate } from "@/lib/productions";
import { formatMoney } from "@/lib/tickets";
import { createClient } from "@/lib/supabase/server";
import { limiteTexto, tiempoRestante } from "@/lib/expiry-rules";
import { getPanelProduction } from "@/lib/panel-data";
import { origenSitio } from "@/lib/site-origin";
import { estadoOrden, metodoLabel, textoBusqueda } from "@/lib/ventas-rules";
import { OrderActions } from "./OrderActions";
import { getLogistica } from "@/lib/logistica";
import { horario, textoPuertas } from "@/lib/logistica-rules";
import { Icono } from "@/components/Icono";
import { codigoOrden, PREFIJO_ORDEN, restoCodigo } from "@/lib/codigo-orden";
import { instituciones as listaInstituciones, ordenesVenta, planVenta, vendedoresAvance } from "@/lib/ventas-plan";
import { nombresCortos } from "@/lib/ventas-plan-rules";
import { AliasNota, DatosVenta, EtiquetasVenta, type ListasVenta } from "./DatosVenta";
import { SelectorFuncion } from "@/components/ventas/comun";

export const metadata: Metadata = { title: "Ventas y órdenes" };

const ESTADO: Record<string, string> = {
  pendiente: "bg-[#5a4313] text-aviso",
  aprobado: "bg-[#14532d] text-[#bbf7d0]",
  rechazado: "bg-[#3a3346] text-texto-3",
};
const fecha = (iso: string) => new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Mexico_City" }).format(new Date(iso));

// Fecha de la venta para la tabla por zona (se arma aquí para que el navegador no la formatee distinto).
const fechaVenta = (iso: string) => new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "2-digit", month: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));

// Ventas de la obra: resumen, progreso de venta por función (0172) y órdenes (aprobar/rechazar/cancelar).
export default async function SalesPage({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos">) {
  const { id } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos`);
  if (!can(access, id, "ventas.ver")) redirect(salidaBoletos(access, id, "boletos"));
  const operar = can(access, id, "ventas.operar");
  const funcion = typeof sp.funcion === "string" ? sp.funcion : "";
  const estado = typeof sp.estado === "string" ? sp.estado : "";
  // Desde el buscador (0085) o la casilla "Código" (solo se escribe lo que va después de DARF-): una orden por su
  // código, aunque sea vieja.
  const codigo = typeof sp.codigo === "string" ? codigoOrden(sp.codigo) : "";
  // Bloque 4A: "Soy Juan, pagué ayer": buscar por nombre o teléfono en todas las órdenes.
  const buscar = typeof sp.q === "string" ? textoBusqueda(sp.q) : "";

  await (await createClient()).rpc("expire_due_orders", { pid: id });
  const [funciones, s, filtradas, progreso, zonas, actores, logistica, porZona, venta, plan, insts, vendedores] = await Promise.all([
    listPerformances(id),
    salesSummary(id),
    listOrders(id, { funcion: funcion || undefined, estado: estado || undefined, codigo: codigo || undefined, buscar: buscar || undefined }),
    progresoVentas(id),
    listZones(id),
    ventasActores(id),
    getLogistica(id),
    ordenesTabla(id),
    // 0173: datos de la venta (canal, vendedor, institución, paquete…).
    ordenesVenta(id),
    planVenta(id),
    listaInstituciones(id),
    vendedoresAvance(id),
  ]);
  const ventaDe = new Map(venta.ordenes.map((v) => [v.id, v]));
  const cortos = nombresCortos(funciones.filter((f) => !f.cancelada_at).map((f) => ({ id: f.id, starts_at: f.starts_at })));
  const listas: ListasVenta = {
    canales: plan.canales.filter((c) => c.activo).map((c) => ({ id: c.id, nombre: c.nombre })),
    instituciones: insts.lista.map((i) => ({ id: i.id, nombre: i.nombre })),
    vendedores: vendedores.filter((v) => v.activo).map((v) => ({ id: v.seller_id, nombre: v.nombre, codigo: v.codigo })),
    paquetes: plan.paquetes,
    funciones: [...cortos].map(([fid, nombre]) => ({ id: fid, nombre })),
  };
  const quien = (uid: string | null | undefined) => (uid ? actores.get(uid) ?? "equipo" : null);
  const ordenes = filtradas;
  const obra = (await getPanelProduction(id))?.nombre ?? "DARF";
  const ligaCuenta = `${await origenSitio()}/cuenta`;
  const nombreFuncion = new Map(funciones.map((f) => [f.id, formatPerformanceDate(f.starts_at)]));
  // 0127: "Las puertas abren a las…" en el WhatsApp de pago confirmado (si la obra tiene su logística).
  const puertasDe = new Map(funciones.flatMap((f) => (f.starts_at && (logistica || f.puertas_at) ? [[f.id, textoPuertas(horario({ ...f, starts_at: f.starts_at }, logistica))] as const] : [])));
  const q = (k: string, v: string) => {
    const p = new URLSearchParams({ ...(funcion && { funcion }), ...(estado && { estado }), ...(buscar && { q: buscar }) });
    if (v) p.set(k, v); else p.delete(k);
    const str = p.toString();
    return `/panel/producciones/${id}/boletos${str ? `?${str}` : ""}`;
  };

  return (
    <>
      <SelectorFuncion base={`/panel/producciones/${id}/boletos`} funciones={funciones} actual={funcion} extra={{ estado, q: buscar }} />
      <DesgloseZonas pid={id} editar={operar} filas={filasTabla(porZona, zonas).map((f) => ({ ...f, fechaTexto: fechaVenta(f.fecha), funcionTexto: nombreFuncion.get(f.funcionId) ?? "" }))}
        zonas={zonas.map((z) => ({ id: z.id, nombre: z.nombre, color: z.color ?? null }))}
        funciones={funciones.map((f) => ({ id: f.id, nombre: formatPerformanceDate(f.starts_at) }))} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Ingresos aprobados", formatMoney(s.ingresos)],
          ["Boletos vendidos", String(s.vendidos)],
          ["Por aprobar", `${s.ordenesPendientes} órdenes · ${formatMoney(s.pendiente)}`],
          ["Ya entraron", `${s.validados} de ${s.vendidos}`],
        ].map(([k, v]) => (
          <Card key={k} className="p-4 md:p-5">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-texto-3">{k}</p>
            <p className="mt-1 text-xl font-black">{v}</p>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="titular mb-1 text-xl">Cómo va la venta</h2>
        <p className="mb-2 text-sm text-texto-2">Una barra por función: en verde lo pagado y enseguida, en ámbar, lo apartado. El porcentaje verde es lo pagado y el ámbar, lo pagado más lo apartado. Toca una función para verla por zona.</p>
        <BarrasVenta proximas={progreso.proximas} pasadas={progreso.pasadas} error={progreso.error} />
      </Card>

      <Card className="p-0 md:p-0">
        <div className="flex flex-col gap-3 px-5 pt-5">
          <h2 className="titular text-xl">Órdenes</h2>
          <div className="flex flex-wrap gap-2 text-xs">
            {[["", "Todas"], ["pendiente", "Por aprobar"], ["aprobado", "Aprobadas"], ["rechazado", "Canceladas y vencidas"]].map(([v, l]) => (
              <Link key={v} href={q("estado", v)} className={`rounded-full border px-3 py-1.5 font-semibold ${estado === v ? "border-texto" : "border-linea-2"}`}>{l}</Link>
            ))}
          </div>
        </div>
        <a href={`/panel/producciones/${id}/boletos/exportar?${new URLSearchParams({ ...(funcion && { funcion }), ...(estado && { estado }) }).toString()}`} className="mt-1 self-start px-5 text-sm font-bold text-violeta-claro">Descargar órdenes (Excel) <Icono nombre="flecha-abajo" /></a>
        <form className="mt-3 flex flex-wrap gap-2 px-5" role="search">
          {funcion && <input type="hidden" name="funcion" value={funcion} />}
          {estado && <input type="hidden" name="estado" value={estado} />}
          <input name="q" defaultValue={buscar} aria-label="Buscar por nombre, alias o teléfono" placeholder="Buscar por nombre, alias o teléfono" className="min-w-0 flex-1 rounded-lg bg-sala px-3 py-2 text-sm sm:max-w-xs" />
          <button className="rounded-full border border-linea-2 px-4 py-2 text-xs font-bold hover:border-white/50">Buscar</button>
          {buscar && <Link href={q("q", "")} className="self-center text-xs font-bold text-violeta-claro">Quitar búsqueda</Link>}
        </form>
        <form className="mt-2 flex flex-wrap items-center gap-2 px-5" role="search" aria-label="Buscar por código de venta">
          <label className="flex min-w-0 flex-1 items-center overflow-hidden rounded-lg bg-sala text-sm sm:max-w-xs">
            <span className="select-none py-2 pl-3 font-mono font-bold text-texto-3" aria-hidden="true">{PREFIJO_ORDEN}</span>
            <input name="codigo" defaultValue={restoCodigo(codigo)} aria-label="Código de venta (lo que va después de DARF-)" placeholder="A1B2C3"
              autoCapitalize="characters" autoComplete="off" spellCheck={false} className="min-w-0 flex-1 bg-transparent py-2 pr-3 font-mono uppercase" />
          </label>
          <button className="rounded-full border border-linea-2 px-4 py-2 text-xs font-bold hover:border-white/50">Buscar código</button>
        </form>
        {codigo && <p className="mt-3 px-5 text-sm text-texto-2">Orden <b className="font-mono">{codigo}</b> · <Link href={`/panel/producciones/${id}/boletos`} className="font-bold text-violeta-claro">Ver todas</Link></p>}
        <ul className="mt-3 divide-y divide-linea">
          {ordenes.map((o) => (
            <li key={o.id} className="flex flex-col gap-2 px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">
                    {o.order_code} <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${ESTADO[o.status]}`}>{estadoOrden(o)}</span>
                    {o.created_by_staff_id && <span className="ml-1 text-xs text-texto-3">taquilla</span>}
                    {o.vencida_at && <span className="ml-1 text-xs font-bold text-[#ff8fa3]">no se pagó a tiempo</span>}
                    {o.status === "pendiente" && tiempoRestante(o.expires_at ?? null) && <span className="ml-1 text-xs text-aviso">vence en {tiempoRestante(o.expires_at ?? null)}</span>}
                    {o.status === "pendiente" && !o.expires_at && <span className="ml-1 text-xs text-texto-3">sin vencimiento</span>}
                  </p>
                  <p className="text-sm text-texto-2">{o.alias && <span className="mr-1 rounded-full bg-violeta-claro/15 px-2 py-0.5 text-xs font-bold text-violeta-claro">{o.alias}</span>}{o.buyer_nombre} · <a href={`tel:${o.buyer_telefono}`} className="underline">{o.buyer_telefono}</a></p>
                  <p className="text-xs text-texto-3"><span>{nombreFuncion.get(o.performance_id)}</span> · pidió {fecha(o.created_at)}</p>
                  {(o.approved_by || o.created_by_staff_id) && o.status === "aprobado" && (
                    <p className="text-xs text-texto-3">
                      {o.created_by_staff_id ? `Vendió ${quien(o.created_by_staff_id)}` : `Aprobó ${quien(o.approved_by)}`}
                      {metodoLabel(o.metodo_pago) && ` · ${metodoLabel(o.metodo_pago)}`}{o.referencia && ` · ref. ${o.referencia}`}
                    </p>
                  )}
                  {o.status === "rechazado" && (o.motivo || o.rejected_by) && (
                    <p className="text-xs text-texto-3">{o.rejected_by ? `${quien(o.rejected_by)}: ` : ""}{o.motivo}</p>
                  )}
                </div>
                <div className="text-right">
                  <p className="text-lg font-black">{formatMoney(o.total)}</p>
                  {o.discount_codigo && <p className="text-xs text-exito">{o.discount_codigo} −{formatMoney(o.discount_amount)}</p>}
                </div>
              </div>
              <ul className="flex flex-wrap gap-2 text-xs">
                {o.tickets.map((t) => (
                  <li key={t.id} title={t.cancel_motivo ? `Cancelado: ${t.cancel_motivo}` : undefined} className={`rounded-full px-2.5 py-1 ${t.is_active ? "bg-telon-2" : "bg-telon-2 line-through opacity-60"}`}>
                    {t.seat_label ?? "General"}{t.checked_in_at && <> <Icono nombre="check" etiqueta="Ya entró" /></>}
                  </li>
                ))}
              </ul>
              {o.tickets.some((t) => t.cancelled_by) && (
                <p className="text-xs text-texto-3">
                  {o.tickets.filter((t) => t.cancelled_by).map((t) => `${t.seat_label ?? "General"} cancelado por ${quien(t.cancelled_by)}${t.cancel_motivo ? ` (${t.cancel_motivo})` : ""}`).join(" · ")}
                </p>
              )}
              <EtiquetasVenta v={ventaDe.get(o.id)} l={listas} />
              {operar && o.status !== "rechazado" && (
                <div className="flex flex-wrap items-start gap-2">
                  <AliasNota pid={id} o={o} v={ventaDe.get(o.id)} />
                  <DatosVenta pid={id} o={o} v={ventaDe.get(o.id)} l={listas} />
                </div>
              )}
              {operar && <OrderActions pid={id} o={o} obra={obra} funcion={nombreFuncion.get(o.performance_id) ?? ""} limite={o.status === "pendiente" && o.expires_at ? limiteTexto(o.expires_at) : null} ligaCuenta={ligaCuenta} puertas={puertasDe.get(o.performance_id) ?? null} comprobante={!!ventaDe.get(o.id)?.comprobante} />}
            </li>
          ))}
          {ordenes.length === 0 && <li className="px-5 py-4 text-texto-2">{codigo ? `No hay ninguna orden ${codigo} en esta obra. Revisa el código en el WhatsApp.` : estado === "pendiente" ? "No hay órdenes por aprobar." : "No hay órdenes con este filtro."}</li>}
          {filtradas.length >= 500 && <li className="px-5 py-4 text-sm text-texto-3">Mostrando las 500 más recientes. Usa los filtros de función y estado para ver las demás; los totales de arriba sí incluyen todas.</li>}
        </ul>
      </Card>
    </>
  );
}
