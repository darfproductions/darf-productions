import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import { chico, Dato, FaltaScript, pesos, SelectorFuncion } from "@/components/ventas/comun";
import { SubirComprobante } from "@/components/ventas/SubirComprobante";
import { can, canAny, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { listPerformances } from "@/lib/boleteria";
import { createClient } from "@/lib/supabase/server";
import { metodoLabel } from "@/lib/ventas-rules";
import { ordenesVenta, tableroVentas } from "@/lib/ventas-plan";
import { aprobarDescuento, verificarPago } from "@/lib/ventas-plan-actions";
import { fechaCorta, hoyMx, nombresCortos } from "@/lib/ventas-plan-rules";
import { restoCodigo } from "@/lib/codigo-orden";

export const metadata: Metadata = { title: "Dinero y conciliación" };

const campo = `${input} py-1.5 text-xs`;
const FILTROS = [["", "Por verificar"], ["verificados", "Verificados"], ["descuentos", "Descuentos por aprobar"], ["todos", "Todos los pagos"]] as const;

// Dinero y conciliación (0173): cada pago por transferencia o depósito se verifica contra la cuenta (con su
// comprobante); los descuentos especiales los aprueba finanzas; y el corte de cada día por forma de pago.
export default async function Dinero({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/dinero">) {
  const { id } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/dinero`);
  if (!canAny(access, id, ["ventas.ver", "reportes.ver", "dinero.verificar"])) redirect(salidaBoletos(access, id, "boletos/dinero"));
  const verifica = can(access, id, "dinero.verificar");
  const sube = verifica || can(access, id, "ventas.operar");
  const supabase = await createClient();
  const [{ t, falta }, { ordenes }, funciones, comps] = await Promise.all([
    tableroVentas(id), ordenesVenta(id), listPerformances(id),
    supabase.from("orders").select("id, comprobante_path, performances!inner(production_id)").eq("performances.production_id", id).not("comprobante_path", "is", null),
  ]);
  if (falta || !t) return <FaltaScript />;
  const base = `/panel/producciones/${id}/boletos`;
  const funcion = typeof sp.funcion === "string" && funciones.some((f) => f.id === sp.funcion) ? sp.funcion : "";
  const filtro = typeof sp.ver === "string" ? sp.ver : "";
  const nombres = nombresCortos(funciones.map((f) => ({ id: f.id, starts_at: f.starts_at })));
  const cuentas = t.config?.cuentas ?? [];

  // Comprobantes: ligas privadas que duran 1 hora.
  const rutas = ((comps.data ?? []) as { id: string; comprobante_path: string }[]);
  const firmadas = rutas.length ? (await supabase.storage.from("comprobantes").createSignedUrls(rutas.map((r) => r.comprobante_path), 3600)).data ?? [] : [];
  const ligaComp = new Map(rutas.map((r, k) => [r.id, firmadas[k]?.signedUrl ?? null]));

  const pagados = ordenes.filter((o) => o.estado === "pagado" && (!funcion || o.funcion === funcion));
  const porVerificar = (o: (typeof pagados)[number]) => !o.verificado && o.total > 0 && !["efectivo", "cortesia"].includes(o.metodo ?? "");
  const lista = pagados.filter((o) =>
    filtro === "verificados" ? !!o.verificado : filtro === "descuentos" ? o.descuento_especial : filtro === "todos" ? true : porVerificar(o));

  // Corte por día (últimos 14 días con pagos) por forma de pago.
  const porDia = new Map<string, Map<string, number>>();
  for (const o of pagados) {
    const d = hoyMx(new Date(o.approved_at ?? o.created_at));
    const m = porDia.get(d) ?? new Map<string, number>();
    const k = metodoLabel(o.metodo) ?? "Sin registrar";
    m.set(k, (m.get(k) ?? 0) + o.total);
    porDia.set(d, m);
  }
  const dias = [...porDia.keys()].sort().reverse().slice(0, 14);
  const metodos = [...new Set(dias.flatMap((d) => [...porDia.get(d)!.keys()]))].sort();

  return (
    <>
      <SelectorFuncion base={`${base}/dinero`} funciones={funciones.filter((f) => !f.cancelada_at)} actual={funcion} extra={{ ver: filtro }} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Dato titulo="Cobrado" valor={pesos(t.dinero.cobrado)} nota={`Hoy: ${pesos(t.dinero.cobrado_hoy)}`} tono="bien" />
        <Dato titulo="Por cobrar" valor={pesos(t.dinero.por_cobrar)} nota="Apartados sin pagar" />
        <Dato titulo="Sin verificar en la cuenta" valor={t.dinero.sin_verificar} tono={t.dinero.sin_verificar ? "aviso" : "bien"} nota="Transferencias, depósitos y tarjeta" />
        <Dato titulo="Descuentos dados" valor={pesos(t.dinero.descuentos)} nota={`${t.dinero.descuentos_por_aprobar} especiales por aprobar`} tono={t.dinero.descuentos_por_aprobar ? "aviso" : undefined} />
      </div>

      <nav aria-label="Qué pagos ver" className="flex flex-wrap gap-2 text-xs">
        {FILTROS.map(([v, l]) => {
          const p = new URLSearchParams({ ...(funcion && { funcion }), ...(v && { ver: v }) }).toString();
          return <Link key={v} href={`${base}/dinero${p ? `?${p}` : ""}`} className={`rounded-full border px-3 py-1.5 font-semibold ${filtro === v ? "border-texto" : "border-white/20"}`}>{l}</Link>;
        })}
        <a href={`${base}/exportar${funcion ? `?funcion=${funcion}` : ""}`} className="ml-auto self-center font-bold text-violeta-claro">Descargar órdenes (Excel)</a>
      </nav>

      <Card className="p-0 md:p-0">
        <ul className="divide-y divide-white/10">
          {lista.map((o) => (
            <li key={o.id} className="flex flex-col gap-2 px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold">{o.comprador} <Link href={`${base}?codigo=${restoCodigo(o.codigo)}`} className="ml-1 font-mono text-xs text-violeta-claro">{o.codigo}</Link></p>
                  <p className="text-sm text-texto-2">{metodoLabel(o.metodo) ?? "Sin forma de pago"}{o.referencia ? ` · ref. ${o.referencia}` : ""}{o.cuenta ? ` · cuenta ${o.cuenta}` : ""} · {nombres.get(o.funcion)} · {o.lugares} lugares</p>
                  <p className="text-xs text-texto-3">
                    Pagó {fechaCorta(hoyMx(new Date(o.approved_at ?? o.created_at)))}
                    {o.verificado ? <span className="text-exito"> · verificado {fechaCorta(hoyMx(new Date(o.verificado)))}</span> : porVerificar(o) ? <span className="text-aviso"> · sin verificar</span> : null}
                    {o.lista > o.total && <span className={o.descuento_especial ? "text-aviso" : ""}> · descuento {pesos(o.lista - o.total)}{o.descuento_especial ? " por aprobar" : ""}</span>}
                  </p>
                </div>
                <p className="text-lg font-black">{pesos(o.total)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {ligaComp.get(o.id) && <a href={ligaComp.get(o.id)!} target="_blank" rel="noreferrer" className={chico}>Ver comprobante</a>}
                {sube && <SubirComprobante pid={id} order={o.id} tiene={o.comprobante} />}
                {verifica && !o.verificado && (
                  <ActionForm inline action={verificarPago} hidden={{ pid: id, order: o.id }} submit="Ya está en la cuenta" submitClass={`${chico} border-transparent bg-[#22c55e] text-[#052e16]`}>
                    {cuentas.length > 0 && (
                      <select name="cuenta" defaultValue={o.cuenta ?? cuentas[0]} aria-label="Cuenta" className={campo}>
                        {cuentas.map((c) => <option key={c} value={c}>{c}</option>)}
                      </select>
                    )}
                  </ActionForm>
                )}
                {verifica && o.verificado && <ActionForm inline action={verificarPago} hidden={{ pid: id, order: o.id, ok: "no" }} submit="Quitar verificación" submitClass={chico} confirm="¿Quitar la verificación de este pago?" />}
                {verifica && o.descuento_especial && <ActionForm inline action={aprobarDescuento} hidden={{ pid: id, order: o.id }} submit="Aprobar descuento" submitClass={chico} confirm={`¿Aprobar el descuento de ${pesos(o.lista - o.total)}?`} />}
              </div>
            </li>
          ))}
          {lista.length === 0 && <li className="px-5 py-4 text-sm text-texto-2">{filtro ? "No hay pagos con este filtro." : "Todo verificado. No hay pagos pendientes de revisar."}</li>}
        </ul>
      </Card>

      <Card>
        <h2 className="titular mb-1 text-xl">Corte por día</h2>
        <p className="mb-3 text-xs text-texto-3">Lo que se cobró cada día por forma de pago (fecha en que se aprobó el pago). El corte de caja de taquilla sigue en Corte de caja.</p>
        {dias.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-sm">
              <thead><tr className="text-left text-xs text-texto-3"><th className="py-1 pr-3">Día</th>{metodos.map((m) => <th key={m} className="py-1 pr-3 text-right">{m}</th>)}<th className="py-1 text-right">Total</th></tr></thead>
              <tbody>
                {dias.map((d) => {
                  const m = porDia.get(d)!;
                  return (
                    <tr key={d} className="border-t border-white/10">
                      <td className="py-1.5 pr-3">{fechaCorta(d)}</td>
                      {metodos.map((k) => <td key={k} className="py-1.5 pr-3 text-right">{m.get(k) ? pesos(m.get(k)!) : ""}</td>)}
                      <td className="py-1.5 text-right font-bold">{pesos([...m.values()].reduce((s, v) => s + v, 0))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="text-sm text-texto-2">Aún no hay pagos.</p>}
        <Link href={`${base}/corte`} className="mt-3 inline-block text-xs font-bold text-violeta-claro">Ir a Corte de caja</Link>
      </Card>
    </>
  );
}
