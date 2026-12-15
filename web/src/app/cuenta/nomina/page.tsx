import type { Metadata } from "next";
import Link from "next/link";
import { Icono } from "@/components/Icono";
import { PageHeading } from "@/components/PageHeading";
import { requireSession } from "@/lib/auth";
import { mayus } from "@/lib/dates";
import { CONTRATOS, MOVIMIENTOS, PERIODOS, mesDe, nombreEmpresa, totalesNomina, type Movimiento } from "@/lib/empresa-rules";
import { pesos } from "@/lib/member-rules";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Mi trabajo en DARF" };

type Emp = { id: string; empresa: string; puesto: string; area: string | null; contrato: string; inicio: string | null; sueldo: number; periodicidad: string; comision_pct: number | null; activo: boolean };
type Mov = Movimiento & { id: string; empleado_id: string; concepto: string | null };
const etiqueta = (xs: { id: string; label: string }[], id: string) => xs.find((x) => x.id === id)?.label ?? id;
const nombreMes = (m: string) => new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T12:00:00Z`));

// Mi trabajo en DARF (0176): si soy empleado de la empresa, mi puesto y lo que me han pagado o descontado.
// La base solo me deja ver lo mío.
export default async function MiNomina() {
  await requireSession("/cuenta/nomina");
  const supabase = await createClient();
  const { data: e } = await supabase.from("empleados").select("id, empresa, puesto, area, contrato, inicio, sueldo, periodicidad, comision_pct, activo").order("activo", { ascending: false });
  const emps = (e ?? []) as Emp[];
  const { data: m } = emps.length
    ? await supabase.from("empleado_movimientos").select("id, empleado_id, tipo, monto, pagado, fecha, concepto").in("empleado_id", emps.map((x) => x.id)).order("fecha", { ascending: false })
    : { data: [] };
  const movs = (m ?? []) as Mov[];
  const meses = [...new Set(movs.map((x) => mesDe(x.fecha)))];

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-5 pb-16 md:px-8">
      <PageHeading eyebrow="Mi cuenta" title="Mi trabajo en DARF">
        Tu puesto en la empresa y todo lo que te han pagado: sueldo, comisiones, bonos, adelantos y descuentos.
      </PageHeading>
      <Link href="/cuenta" className="text-sm font-bold text-violeta-claro"><Icono nombre="flecha-izq" /> Mi cuenta</Link>
      {emps.length === 0 && <p className="rounded-2xl bg-telon p-6 text-texto-2">No estás dado de alta como empleado de DARF.</p>}
      {emps.map((x) => (
        <section key={x.id} className="flex flex-col gap-1 rounded-2xl bg-telon p-6">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-texto-3">{nombreEmpresa(x.empresa)}{!x.activo && " · ya no activo"}</p>
          <h2 className="titular text-xl">{x.puesto}{x.area ? ` · ${x.area}` : ""}</h2>
          <p className="text-sm text-texto-2">
            {etiqueta(CONTRATOS, x.contrato)} · {pesos(Number(x.sueldo))} {etiqueta(PERIODOS, x.periodicidad).toLowerCase()}
            {x.comision_pct != null ? ` · ${x.comision_pct}% de comisión` : ""}{x.inicio ? ` · desde ${x.inicio}` : ""}
          </p>
        </section>
      ))}
      {meses.map((mes) => {
        const del = movs.filter((x) => mesDe(x.fecha) === mes);
        const t = totalesNomina(del);
        return (
          <section key={mes} className="flex flex-col gap-3 rounded-2xl bg-telon p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="titular text-xl">{mayus(nombreMes(mes))}</h2>
              <p className="text-sm"><span className="text-texto-3">Recibido</span> <b>{pesos(t.pagado)}</b>{t.porPagar > 0 && <> · <span className="text-aviso">Por recibir <b>{pesos(t.porPagar)}</b></span></>}</p>
            </div>
            <ul className="divide-y divide-white/10 text-sm">
              {del.map((x) => (
                <li key={x.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0"><b>{etiqueta(MOVIMIENTOS, x.tipo)}</b><span className="block text-xs text-texto-3">{x.fecha}{x.concepto ? ` · ${x.concepto}` : ""}</span></span>
                  <span className="shrink-0 text-right">{x.tipo === "descuento" ? "-" : ""}{pesos(Number(x.monto))}<span className="block text-xs text-texto-3">{x.pagado ? (x.tipo === "descuento" ? "Aplicado" : "Pagado") : "Pendiente"}</span></span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
