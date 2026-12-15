import type { Metadata } from "next";
import Link from "next/link";
import { FormSinBorrar } from "@/components/FormSinBorrar";
import { Icono } from "@/components/Icono";
import { BuscarCuenta } from "@/components/panel/BuscarCuenta";
import { ConfirmSubmit } from "@/components/panel/ConfirmSubmit";
import { Card, Notice, PanelTitle, button, buttonGhost, input } from "@/components/panel/ui";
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
type Mov = Movimiento & { id: string; empleado_id: string; concepto: string | null };

const etiqueta = (xs: { id: string; label: string }[], id: string) => xs.find((x) => x.id === id)?.label ?? id;

// Empleados de la empresa (no de una obra): puesto, contrato, sueldo y todo lo que se les paga o descuenta (0176).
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
    ? await supabase.from("empleado_movimientos").select("id, empleado_id, tipo, monto, pagado, fecha, concepto").in("empleado_id", ids).order("fecha", { ascending: false })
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
        <nav aria-label="Empresa" className="inline-flex rounded-full border border-white/15 p-1 text-sm">
          {EMPRESAS.map((e) => (
            <Link key={e.id} href={`/panel/nomina?${new URLSearchParams({ empresa: e.id, mes })}`}
              className={`rounded-full px-4 py-1.5 font-bold ${e.id === empresa ? "bg-texto text-sala" : "text-texto-2 hover:text-texto"}`}>{e.label}</Link>
          ))}
        </nav>
        <nav aria-label="Mes" className="flex items-center gap-2 text-sm">
          <Link href={q({ mes: mesMover(-1) })} className={buttonGhost} aria-label="Mes anterior"><Icono nombre="flecha-izq" /></Link>
          <span className="min-w-36 text-center font-bold">{mayus(nombreMes)}</span>
          <Link href={q({ mes: mesMover(1) })} className={buttonGhost} aria-label="Mes siguiente"><Icono nombre="flecha-der" /></Link>
        </nav>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Numero titulo="Empleados activos" valor={String(activos.length)} nota={`${empleados.length - activos.length} dados de baja`} />
        <Numero titulo="Sueldos al mes" valor={pesos(costoMes)} nota="Según su sueldo y periodicidad" />
        <Numero titulo="Pagado en el mes" valor={pesos(tot.pagado)} nota={`${pesos(tot.adelantos)} en adelantos`} />
        <Numero titulo="Por pagar" valor={pesos(tot.porPagar)} nota={pendientesViejos > 0 ? `Más ${pesos(pendientesViejos)} de meses anteriores` : `${pesos(tot.descuentos)} en descuentos`}
          estado={tot.porPagar + pendientesViejos > 0 ? { texto: "Pendiente", tono: "aviso" } : { texto: "Al día", tono: "bien" }} />
      </div>

      <section aria-labelledby="lista-emp" className="flex flex-col gap-3">
        <h2 id="lista-emp" className="titular text-xl">Empleados de {etiqueta(EMPRESAS, empresa)}</h2>
        {empleados.length === 0 && <Card><p className="text-sm text-texto-2">Aún no hay empleados. Da de alta al primero abajo.</p></Card>}
        {empleados.map((e) => {
          const suyos = movs.filter((x) => x.empleado_id === e.id);
          const mesSuyo = suyos.filter((x) => mesDe(x.fecha) === mes);
          const t = totalesNomina(mesSuyo);
          return (
            <details key={e.id} id={`emp-${e.id}`} className={`group rounded-2xl border border-white/10 bg-sala/40 ${e.activo ? "" : "opacity-70"}`}>
              <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <b>{e.profiles?.nombre || "Sin nombre"}</b>{!e.activo && <span className="ml-2 text-xs text-texto-3">(de baja)</span>}
                  <span className="block text-xs text-texto-3">{e.puesto}{e.area ? ` · ${e.area}` : ""} · {etiqueta(CONTRATOS, e.contrato)} · {pesos(Number(e.sueldo))} {etiqueta(PERIODOS, e.periodicidad).toLowerCase()}{e.comision_pct != null ? ` · ${e.comision_pct}% comisión` : ""}</span>
                </span>
                <span className="flex items-center gap-3 text-sm">
                  <span><span className="text-texto-3">Pagado</span> <b>{pesos(t.pagado)}</b></span>
                  <span className={t.porPagar > 0 ? "text-aviso" : "text-texto-3"}>Por pagar <b>{pesos(t.porPagar)}</b></span>
                  <span className="text-texto-3 transition group-open:rotate-180"><Icono nombre="chevron-abajo" /></span>
                </span>
              </summary>
              <div className="grid gap-4 border-t border-white/10 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                <div className="flex flex-col gap-3">
                  <h3 className="text-sm font-bold uppercase tracking-[0.12em] text-texto-3">Pagos y descuentos de {nombreMes}</h3>
                  <ul className="divide-y divide-white/10 rounded-xl border border-white/10 text-sm">
                    {mesSuyo.map((x) => (
                      <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <span className="min-w-0">
                          <b>{etiqueta(MOVIMIENTOS, x.tipo)}</b> <span className={x.tipo === "descuento" ? "text-[#ff8fa3]" : ""}>{x.tipo === "descuento" ? "-" : ""}{pesos(Number(x.monto))}</span>
                          <span className="block text-xs text-texto-3">{x.fecha}{x.concepto ? ` · ${x.concepto}` : ""}</span>
                        </span>
                        <span className="flex items-center gap-2">
                          <FormSinBorrar action={marcarPagado}>{ocultos(e.id)}<input type="hidden" name="mid" value={x.id} /><input type="hidden" name="pagado" value={x.pagado ? "0" : "1"} />
                            <button className={`rounded-full border px-3 py-1 text-xs font-bold ${x.pagado ? "border-[#b9ffe0]/50 text-[#b9ffe0]" : "border-white/25"}`}>{x.pagado ? (x.tipo === "descuento" ? "Aplicado" : "Pagado") : (x.tipo === "descuento" ? "Aplicar" : "Marcar pagado")}</button>
                          </FormSinBorrar>
                          <FormSinBorrar action={borrarMovimiento}>{ocultos(e.id)}<input type="hidden" name="mid" value={x.id} />
                            <ConfirmSubmit message="¿Borrar este movimiento?" className="text-xs font-bold text-texto-3 hover:text-[#ff8fa3]">Borrar</ConfirmSubmit>
                          </FormSinBorrar>
                        </span>
                      </li>
                    ))}
                    {mesSuyo.length === 0 && <li className="px-3 py-2 text-texto-3">Nada registrado este mes.</li>}
                  </ul>
                  <FormSinBorrar action={agregarMovimiento} className="grid gap-2 rounded-xl border border-white/10 p-3 sm:grid-cols-2">
                    {ocultos(e.id)}
                    <label className="flex flex-col gap-1 text-xs font-semibold">Tipo
                      <select name="tipo" className={input} defaultValue="sueldo">{MOVIMIENTOS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold">Monto
                      <input name="monto" inputMode="decimal" required className={input} placeholder={String(e.sueldo)} />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold">Fecha
                      <input name="fecha" type="date" defaultValue={mesDe(hoy) === mes ? hoy : `${mes}-01`} className={input} />
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-semibold">Concepto
                      <input name="concepto" className={input} placeholder="Quincena 1, comisión Showman..." />
                    </label>
                    <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="pagado" /> Ya se pagó (o ya se aplicó el descuento)</label>
                    <button className={`${button} justify-self-start`}>Agregar</button>
                  </FormSinBorrar>
                </div>
                <FormSinBorrar action={guardarEmpleado} className="flex flex-col gap-3">
                  {ocultos(e.id)}
                  <h3 className="text-sm font-bold uppercase tracking-[0.12em] text-texto-3">Puesto y contrato</h3>
                  <CamposEmpleado e={e} />
                  <label className="flex flex-col gap-1 text-xs font-semibold">Situación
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
          <label className="flex flex-col gap-1 text-xs font-semibold">Persona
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
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-xs font-semibold">Puesto
        <input name="puesto" required defaultValue={e?.puesto} className={input} placeholder="Coordinación de producción" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">Área
        <input name="area" defaultValue={e?.area ?? ""} className={input} placeholder="Producción, Administración..." />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">Contrato
        <select name="contrato" defaultValue={e?.contrato ?? "nomina"} className={input}>{CONTRATOS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">Se le paga
        <select name="periodicidad" defaultValue={e?.periodicidad ?? "quincenal"} className={input}>{PERIODOS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">Sueldo por pago
        <input name="sueldo" inputMode="decimal" defaultValue={e ? String(e.sueldo) : ""} className={input} placeholder="0" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">Comisión (%)
        <input name="comision_pct" inputMode="decimal" defaultValue={e?.comision_pct ?? ""} className={input} placeholder="Sin comisión" />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">Desde
        <input name="inicio" type="date" defaultValue={e?.inicio ?? ""} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold">Hasta (si tiene fin)
        <input name="fin" type="date" defaultValue={e?.fin ?? ""} className={input} />
      </label>
      <label className="flex flex-col gap-1 text-xs font-semibold sm:col-span-2">Notas
        <textarea name="notas" rows={2} defaultValue={e?.notas ?? ""} className={input} />
      </label>
    </div>
  );
}
