import type { Metadata } from "next";
import Link from "next/link";
import { FormSinBorrar } from "@/components/FormSinBorrar";
import { Icono } from "@/components/Icono";
import { BuscarCuenta } from "@/components/panel/BuscarCuenta";
import { ConfirmSubmit } from "@/components/panel/ConfirmSubmit";
import { Card, Notice, PanelTitle, Segmentos, botonIcono, button, buttonGhost, input, recuadro } from "@/components/panel/ui";
import { Numero } from "@/components/panel/Tablero";
import { isoMx, mayus } from "@/lib/dates";
import { CONTRATOS, EMPRESAS, MOVIMIENTOS, PERIODOS, empresaValida, mesDe, sueldoMensual, totalesNomina, type Movimiento } from "@/lib/empresa-rules";
import { pesos } from "@/lib/member-rules";
import { requireCasa } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { agregarMovimiento, altaEmpleado, borrarMovimiento, guardarEmpleado, marcarPagado } from "./actions";

export const metadata: Metadata = { title: "Empleados y nómina" };

type Empleado = {
  id: string; empresa: string; user_id: string; puesto: string; area: string | null; contrato: string; inicio: string | null; fin: string | null;
  sueldo: number; periodicidad: string; comision_pct: number | null; notas: string | null; activo: boolean;
  profiles: { nombre: string | null } | null;
};
type Mov = Movimiento & { id: string; empleado_id: string; concepto: string | null; recibido_at: string | null; no_llego_at: string | null; no_llego_nota: string | null };

const etiqueta = (xs: { id: string; label: string }[], id: string) => xs.find((x) => x.id === id)?.label ?? id;

// Empleados de la empresa (no de una obra): puesto, contrato, sueldo y todo lo que se les paga o descuenta (0177).
// Cada empresa lleva su dinero aparte: arriba se elige Productions o Academy.
export default async function Nomina({ searchParams }: PageProps<"/panel/nomina">) {
  await requireCasa("casa.nomina", "/panel/nomina");
  const sp = await searchParams;
  const empresa = empresaValida(sp.empresa) ?? "productions";
  const hoy = isoMx().slice(0, 10);
  const mes = typeof sp.mes === "string" && /^\d{4}-\d{2}$/.test(sp.mes) ? sp.mes : mesDe(hoy);
  const supabase = await createClient();
  const { data: emps, error } = await supabase.from("empleados")
    .select("id, empresa, user_id, puesto, area, contrato, inicio, fin, sueldo, periodicidad, comision_pct, notas, activo, profiles(nombre)")
    .eq("empresa", empresa).order("activo", { ascending: false }).order("puesto");
  const empleados = (emps ?? []) as unknown as Empleado[];
  const ids = empleados.map((e) => e.id);
  const { data: movsData } = ids.length
    ? await supabase.from("empleado_movimientos").select("id, empleado_id, tipo, monto, pagado, fecha, concepto, recibido_at, no_llego_at, no_llego_nota").in("empleado_id", ids).order("fecha", { ascending: false })
    : { data: [] };
  const movs = (movsData ?? []) as Mov[];
  const delMes = movs.filter((m) => mesDe(m.fecha) === mes);
  const tot = totalesNomina(delMes);
  const pendientesViejos = totalesNomina(movs.filter((m) => mesDe(m.fecha) < mes)).porPagar;
  const activos = empleados.filter((e) => e.activo);
  const costoMes = activos.reduce((a, e) => a + sueldoMensual(Number(e.sueldo), e.periodicidad), 0);
  const [y, m] = mes.split("-").map(Number);
  const mesMover = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`; };
  const nombreMes = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  const q = (extra: Record<string, string>) => `/panel/nomina?${new URLSearchParams({ empresa, mes, ...extra })}`;
  const ocultos = (eid?: string) => (<><input type="hidden" name="empresa" value={empresa} /><input type="hidden" name="mes" value={mes} />{eid && <input type="hidden" name="eid" value={eid} />}</>);

  return (
    <>
      <PanelTitle eyebrow="Empresa" title="Empleados y nómina">
        El personal de la empresa (no el de cada obra): puesto, contrato, sueldo, comisiones, bonos, adelantos y descuentos. Cada empresa lleva su dinero aparte. Cada empleado ve sus pagos en Mi cuenta.
      </PanelTitle>
      {typeof sp.error === "string" && <Notice>{sp.error}</Notice>}
      {typeof sp.ok === "string" && <Notice ok>{sp.ok}</Notice>}
      {error && <Notice>{error.message}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmentos label="Empresa" items={EMPRESAS.map((e) => ({ href: `/panel/nomina?${new URLSearchParams({ empresa: e.id, mes })}`, texto: e.label, activo: e.id === empresa }))} />
        <nav aria-label="Mes" className="flex items-center gap-3">
          <Link href={q({ mes: mesMover(-1) })} className={botonIcono} aria-label="Mes anterior"><Icono nombre="flecha-izq" /></Link>
          <span className="min-w-36 text-center text-[15px] font-extrabold tracking-tight">{mayus(nombreMes)}</span>
          <Link href={q({ mes: mesMover(1) })} className={botonIcono} aria-label="Mes siguiente"><Icono nombre="flecha-der" /></Link>
        </nav>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero titulo="Empleados activos" valor={String(activos.length)} nota={`${empleados.length - activos.length} dados de baja`} />
        <Numero titulo="Sueldos al mes" valor={pesos(costoMes)} nota="Según su sueldo y periodicidad" />
        <Numero titulo="Pagado en el mes" valor={pesos(tot.pagado)} nota={`${pesos(tot.adelantos)} en adelantos`} />
        <Numero titulo="Por pagar" valor={pesos(tot.porPagar)} nota={pendientesViejos > 0 ? `Más ${pesos(pendientesViejos)} de meses anteriores` : `${pesos(tot.descuentos)} en descuentos`}
          estado={tot.porPagar + pendientesViejos > 0 ? { texto: "Pendiente", tono: "aviso" } : { texto: "Al día", tono: "bien" }} />
      </div>

      <section aria-labelledby="lista-emp" className="flex flex-col gap-2.5">
        <h2 id="lista-emp" className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-texto-3">Empleados de {etiqueta(EMPRESAS, empresa)}</h2>
        {empleados.length === 0 && <p className={`${recuadro} p-5 text-sm text-texto-2`}>Aún no hay empleados de esta empresa. Da de alta al primero abajo.</p>}
        {empleados.map((e) => {
          const suyos = movs.filter((x) => x.empleado_id === e.id);
          const mesSuyo = suyos.filter((x) => mesDe(x.fecha) === mes);
          const t = totalesNomina(mesSuyo);
          return (
            <details key={e.id} id={`emp-${e.id}`} className={`group ${recuadro} overflow-hidden ${e.activo ? "" : "opacity-70"}`}>
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5 hover:bg-telon-2/50 md:px-5">
                <span className="min-w-0">
                  <b>{e.profiles?.nombre || "Sin nombre"}</b>{!e.activo && <span className="ml-2 text-xs text-texto-3">(de baja)</span>}
                  <span className="block text-xs text-texto-3">{e.puesto}{e.area ? ` · ${e.area}` : ""} · {etiqueta(CONTRATOS, e.contrato)} · {pesos(Number(e.sueldo))} {etiqueta(PERIODOS, e.periodicidad).toLowerCase()}{e.comision_pct != null ? ` · ${e.comision_pct}% comisión` : ""}</span>
                </span>
                <span className="flex items-center gap-4 text-[13px]">
                  <span><span className="text-texto-3">Pagado</span> <b>{pesos(t.pagado)}</b></span>
                  <span className={t.porPagar > 0 ? "text-aviso" : "text-texto-3"}>Por pagar <b>{pesos(t.porPagar)}</b></span>
                  <span className="text-texto-3 transition group-open:rotate-180"><Icono nombre="chevron-abajo" /></span>
                </span>
              </summary>
              <div className="grid gap-6 border-t border-linea bg-sala/40 p-4 md:p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="flex flex-col gap-3">
                  <h3 className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-texto-3">Pagos y descuentos de {nombreMes}</h3>
                  <ul className="divide-y divide-linea rounded-xl border border-linea bg-telon text-[13.5px]">
                    {mesSuyo.map((x) => (
                      <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                        <span className="min-w-0">
                          <b>{etiqueta(MOVIMIENTOS, x.tipo)}</b> <span className={x.tipo === "descuento" ? "text-[#ffb3be]" : "text-texto-2"}>{x.tipo === "descuento" ? "-" : ""}{pesos(Number(x.monto))}</span>
                          <span className="block text-xs text-texto-3">{x.fecha}{x.concepto ? ` · ${x.concepto}` : ""}</span>
                          {/* 0192: lo que contestó el empleado. */}
                          {x.pagado && x.recibido_at && <span className="block text-xs text-exito"><Icono nombre="check" /> Le llegó</span>}
                          {x.pagado && !x.recibido_at && x.no_llego_at && <span className="block text-xs font-bold text-[#ffb3be]">Dice que no le llegó{x.no_llego_nota ? `: «${x.no_llego_nota}»` : ""}</span>}
                        </span>
                        <span className="flex items-center gap-2">
                          <FormSinBorrar action={marcarPagado}>{ocultos(e.id)}<input type="hidden" name="mid" value={x.id} /><input type="hidden" name="pagado" value={x.pagado ? "0" : "1"} />
                            <button className={`rounded-full border px-3 py-1 text-[12px] font-bold ${x.pagado ? "border-exito/40 bg-exito/10 text-exito" : "border-linea-2 text-texto hover:border-white/50"}`}>{x.pagado ? (x.tipo === "descuento" ? "Aplicado" : "Pagado") : (x.tipo === "descuento" ? "Aplicar" : "Marcar pagado")}</button>
                          </FormSinBorrar>
                          <FormSinBorrar action={borrarMovimiento}>{ocultos(e.id)}<input type="hidden" name="mid" value={x.id} />
                            <ConfirmSubmit message="¿Borrar este movimiento?" className="text-[12px] font-bold text-texto-3 hover:text-[#ffb3be]">Borrar</ConfirmSubmit>
                          </FormSinBorrar>
                        </span>
                      </li>
                    ))}
                    {mesSuyo.length === 0 && <li className="px-3.5 py-3 text-texto-3">Nada registrado este mes.</li>}
                  </ul>
                  <FormSinBorrar action={agregarMovimiento} className="grid gap-3 rounded-xl border border-linea bg-telon p-4 sm:grid-cols-2">
                    <p className="text-[13px] font-bold sm:col-span-2">Registrar un pago o descuento</p>
                    {ocultos(e.id)}
                    <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Tipo
                      <select name="tipo" className={input} defaultValue="sueldo">{MOVIMIENTOS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
                    </label>
                    <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Monto
                      <input name="monto" inputMode="decimal" required className={input} placeholder={String(e.sueldo)} />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Fecha
                      <input name="fecha" type="date" defaultValue={mesDe(hoy) === mes ? hoy : `${mes}-01`} className={input} />
                    </label>
                    <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Concepto
                      <input name="concepto" className={input} placeholder="Quincena 1, comisión Showman..." />
                    </label>
                    <label className="flex items-center gap-2 text-[13px] text-texto-2 sm:col-span-2"><input type="checkbox" name="pagado" className="size-4 accent-[var(--lila)]" /> Ya se pagó (o ya se aplicó el descuento)</label>
                    <button className={`${button} justify-self-start`}>Agregar</button>
                  </FormSinBorrar>
                </div>
                <FormSinBorrar action={guardarEmpleado} className="flex flex-col gap-3">
                  {ocultos(e.id)}
                  <h3 className="text-[11.5px] font-bold uppercase tracking-[0.14em] text-texto-3">Puesto y contrato</h3>
                  <CamposEmpleado e={e} />
                  <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Situación
                    <select name="activo" defaultValue={e.activo ? "1" : "0"} className={input}><option value="1">Activo</option><option value="0">De baja</option></select>
                  </label>
                  <button className={`${buttonGhost} self-start`}>Guardar datos</button>
                </FormSinBorrar>
              </div>
            </details>
          );
        })}
      </section>

      <Card>
        <h2 className="titular mb-1 text-xl">Dar de alta a un empleado</h2>
        <p className="mb-3 text-sm text-texto-2">Busca a la persona por su nombre (necesita cuenta en DARF). Queda como empleado de {etiqueta(EMPRESAS, empresa)}.</p>
        <FormSinBorrar action={altaEmpleado} className="flex flex-col gap-3">
          {ocultos()}
          <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Persona
            <BuscarCuenta name="cuenta" placeholder="Escribe su nombre" />
          </label>
          <CamposEmpleado />
          <button className={`${button} self-start`}>Dar de alta</button>
        </FormSinBorrar>
      </Card>
    </>
  );
}

function CamposEmpleado({ e }: { e?: Empleado }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Puesto
        <input name="puesto" required defaultValue={e?.puesto} className={input} placeholder="Coordinación de producción" />
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Área
        <input name="area" defaultValue={e?.area ?? ""} className={input} placeholder="Producción, Administración..." />
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Contrato
        <select name="contrato" defaultValue={e?.contrato ?? "nomina"} className={input}>{CONTRATOS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Se le paga
        <select name="periodicidad" defaultValue={e?.periodicidad ?? "quincenal"} className={input}>{PERIODOS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Sueldo por pago
        <input name="sueldo" inputMode="decimal" defaultValue={e ? String(e.sueldo) : ""} className={input} placeholder="0" />
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Comisión (%)
        <input name="comision_pct" inputMode="decimal" defaultValue={e?.comision_pct ?? ""} className={input} placeholder="Sin comisión" />
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Desde
        <input name="inicio" type="date" defaultValue={e?.inicio ?? ""} className={input} />
      </label>
      <label className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-texto-2">Hasta (si tiene fin)
        <input name="fin" type="date" defaultValue={e?.fin ?? ""} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold sm:col-span-2">Notas
        <textarea name="notas" rows={2} defaultValue={e?.notas ?? ""} className={input} />
      </label>
    </div>
  );
}
