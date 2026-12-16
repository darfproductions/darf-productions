import type { Metadata } from "next";
import Link from "next/link";
import { Icono } from "@/components/Icono";
import { Card, PanelTitle, botonIcono } from "@/components/panel/ui";
import { mayus } from "@/lib/dates";
import { requireCabeza } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Lo que paga DARF" };

type Fila = { honorarios: number; cierres: number; nomina: number; pagado: number; por_pagar: number };
type Resumen = { anio: number; personas: (Fila & { nombre: string })[]; meses: (Fila & { mes: string })[] };

const pesos = (n: number) => `$${Math.round(Number(n)).toLocaleString("es-MX")}`;
const nombreMes = (m: string) => mayus(new Date(`${m}-15T12:00:00Z`).toLocaleDateString("es-MX", { month: "long", timeZone: "UTC" }));
const th = "px-3 py-2 text-right font-semibold";
const td = "px-3 py-2 text-right tabular-nums";

function Tabla({ primera, filas }: { primera: string; filas: (Fila & { clave: string; titulo: string })[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-linea">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-sala text-xs uppercase tracking-[0.1em] text-texto-3">
          <tr><th className="px-3 py-2 text-left font-semibold">{primera}</th><th className={th}>Honorarios</th><th className={th}>Cierres</th><th className={th}>Nómina</th><th className={th}>Pagado</th><th className={th}>Por pagar</th></tr>
        </thead>
        <tbody className="divide-y divide-linea">
          {filas.map((f) => (
            <tr key={f.clave}>
              <td className="px-3 py-2 font-semibold">{f.titulo}</td>
              <td className={td}>{pesos(f.honorarios)}</td><td className={td}>{pesos(f.cierres)}</td><td className={td}>{pesos(f.nomina)}</td>
              <td className={`${td} font-bold`}>{pesos(f.pagado)}</td>
              <td className={`${td} ${Number(f.por_pagar) > 0 ? "text-aviso" : "text-texto-3"}`}>{pesos(f.por_pagar)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Lo que paga DARF (0186, Diego 2026-12-15): para las cabezas (directivos de Casa DARF y el admin), no solo lo que
// cada uno recibió sino lo que la empresa pagó a todos en el año: honorarios de cada mes, cierres de temporada (ahí va
// la parte de Casa DARF) y nómina de empleados, con lo que falta por pagar. Por persona y por mes.
export default async function PagosDarf({ searchParams }: PageProps<"/panel/honorarios/pagos">) {
  await requireCabeza("/panel/honorarios/pagos");
  const sp = await searchParams;
  const hoy = new Date().getFullYear();
  const pedido = Number(typeof sp.anio === "string" ? sp.anio : hoy);
  const anio = Number.isInteger(pedido) && pedido >= 2020 && pedido <= hoy + 1 ? pedido : hoy;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("darf_pagos_resumen", { p_anio: anio });
  const r = (data ?? { anio, personas: [], meses: [] }) as Resumen;
  const tot = r.personas.reduce(
    (a, p) => ({ honorarios: a.honorarios + Number(p.honorarios), cierres: a.cierres + Number(p.cierres), nomina: a.nomina + Number(p.nomina), pagado: a.pagado + Number(p.pagado), por_pagar: a.por_pagar + Number(p.por_pagar) }),
    { honorarios: 0, cierres: 0, nomina: 0, pagado: 0, por_pagar: 0 },
  );
  const tarjetas: [string, number][] = [["Pagado en el año", tot.pagado], ["Honorarios del mes", tot.honorarios], ["Cierres de temporada", tot.cierres], ["Nómina", tot.nomina]];

  return (
    <div className="flex flex-col gap-6">
      <PanelTitle eyebrow="Honorarios · solo las cabezas de DARF" title="Lo que paga DARF">
        Todo lo que la empresa pagó en el año a cada persona: honorarios de cada mes, cierres de temporada (ahí va la parte de Casa DARF) y nómina de empleados. Los sueldos se configuran en Empleados y nómina.
      </PanelTitle>
      <div className="flex items-center gap-2">
        {anio > 2020 && <Link href={`/panel/honorarios/pagos?anio=${anio - 1}`} className={botonIcono} aria-label="Año anterior"><Icono nombre="flecha-izq" /></Link>}
        <b className="min-w-16 text-center text-lg">{anio}</b>
        {anio <= hoy && <Link href={`/panel/honorarios/pagos?anio=${anio + 1}`} className={botonIcono} aria-label="Año siguiente"><Icono nombre="flecha-der" /></Link>}
      </div>
      {error && <Card className="text-aviso">No se pudo cargar el resumen. Intenta de nuevo.</Card>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tarjetas.map(([t, n]) => (
          <Card key={t} className="p-4 md:p-5"><p className="text-sm text-texto-3">{t}</p><p className="text-2xl font-black">{pesos(n)}</p></Card>
        ))}
      </div>
      {tot.por_pagar > 0 && <p className="text-sm text-aviso">Falta por pagar: <b>{pesos(tot.por_pagar)}</b> (pagos ya calculados que todavía no se marcan como pagados).</p>}

      <Card className="flex flex-col gap-3">
        <h2 className="titular text-xl">Por persona</h2>
        {r.personas.length === 0
          ? <p className="text-sm text-texto-3">No hay pagos registrados en {anio}.</p>
          : <Tabla primera="Persona" filas={r.personas.map((p, i) => ({ ...p, clave: `${i}-${p.nombre}`, titulo: p.nombre }))} />}
      </Card>

      {r.meses.length > 0 && (
        <Card className="flex flex-col gap-3">
          <h2 className="titular text-xl">Por mes</h2>
          <Tabla primera="Mes" filas={r.meses.map((m) => ({ ...m, clave: m.mes, titulo: nombreMes(m.mes) }))} />
        </Card>
      )}
      <p className="text-sm text-texto-3">
        El detalle de cada pago está en <Link href="/panel/honorarios/mes" className="font-bold text-lila">El mes</Link>,{" "}
        <Link href="/panel/honorarios/cierres" className="font-bold text-lila">Cierres de temporada</Link> y{" "}
        <Link href="/panel/nomina" className="font-bold text-lila">Empleados y nómina</Link>.
      </p>
    </div>
  );
}
