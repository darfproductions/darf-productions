import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, PanelTitle } from "@/components/panel/ui";
import { Icono } from "@/components/Icono";
import { nombreEmpresa, MOVIMIENTOS } from "@/lib/empresa-rules";
import { mesNombre, pesos } from "@/lib/member-rules";
import { signDocs } from "@/lib/members";
import { hasPagosAccess } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { ReviewForm } from "../producciones/[id]/solicitudes/ReviewForm";

export const metadata: Metadata = { title: "Pagos" };

type Mens = { id: string; production_id: string; obra: string; nombre: string; concepto: string; cobro?: string | null; periodo: string | null; monto: number; metodo: string; fecha_pago: string | null; archivo_path: string | null; motivo: string | null; created_at: string };
type Boletos = { production_id: string; obra: string; n: number; total: number };
type Hon = { tipo: "mes" | "cierre"; ref: string; nombre: string; monto: number; no_llego_at: string; no_llego_nota: string | null; titulo: string };
type Nom = { id: string; nombre: string; empresa: string; tipo: string; monto: number; fecha: string; concepto: string | null; no_llego_at?: string; no_llego_nota?: string | null };
type Bandeja = { mensualidades: Mens[]; boletos: Boletos[]; honorarios: Hon[]; nomina_no_llego: Nom[]; nomina_por_pagar: Nom[]; ve: { honorarios: boolean; nomina: boolean } };

const dia = (d: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d.slice(0, 10)}T12:00:00Z`));
const tipoMov = (t: string) => MOVIMIENTOS.find((x) => x.id === t)?.label ?? t;
const sub = "text-[11.5px] font-bold uppercase tracking-[0.14em] text-texto-3";

function Seccion({ titulo, n, ayuda, children }: { titulo: string; n: number; ayuda: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="text-lg font-bold">{titulo}</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${n ? "bg-[#f2b544]/20 text-[#fde68a]" : "bg-white/10 text-texto-3"}`}>{n}</span>
      </div>
      <p className="text-sm text-texto-2">{ayuda}</p>
      {n === 0 ? <p className="rounded-xl border border-linea px-4 py-3 text-sm text-texto-3"><Icono nombre="check" /> Nada pendiente.</p> : children}
    </section>
  );
}

// Bandeja de pagos (0192): todo lo de dinero que espera a alguien, en un solo lugar. Cada quien ve solo lo que le toca.
// Los «Ya pagué» se aprueban o rechazan aquí mismo; lo demás lleva a su pantalla.
export default async function Pagos() {
  const access = await requirePanel("/panel/pagos");
  if (!hasPagosAccess(access)) redirect("/panel");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("bandeja_pagos");
  if (error) console.error("pagos: bandeja", error.code);
  const b = (data ?? { mensualidades: [], boletos: [], honorarios: [], nomina_no_llego: [], nomina_por_pagar: [], ve: { honorarios: false, nomina: false } }) as Bandeja;
  const urls = await signDocs(b.mensualidades.map((m) => m.archivo_path));
  const total = b.mensualidades.length + b.boletos.length + b.honorarios.length + b.nomina_no_llego.length + b.nomina_por_pagar.length;

  return (
    <div className="flex flex-col gap-8">
      <PanelTitle eyebrow="Dinero" title="Pagos por revisar">
        {total === 0 ? "Todo al día: no hay pagos esperando a nadie." : "Lo que espera tu respuesta: avisos de «Ya pagué», depósitos por verificar y pagos que dicen que no llegaron."}
      </PanelTitle>

      <Seccion titulo="Mensualidades: «Ya pagué»" n={b.mensualidades.length}
        ayuda="Alumnos y elenco que avisan que ya pagaron. En efectivo, confirma que lo recibieron; en transferencia, revisa el comprobante. Al aprobar, el pago queda registrado y le llega su recibo.">
        <ul className="grid gap-3 lg:grid-cols-2">
          {b.mensualidades.map((m) => {
            const url = m.archivo_path ? urls.get(m.archivo_path) : undefined;
            return (
              <li key={m.id}>
                <Card className="flex flex-col gap-2 p-4 text-sm">
                  <p className={sub}>{m.obra}</p>
                  <p className="text-base font-bold">{m.nombre} · {m.concepto === "extra" ? (m.cobro ?? "Cobro extra") : m.concepto === "inscripcion" ? "Inscripción" : `Mensualidad de ${m.periodo ? mesNombre(m.periodo) : "—"}`}</p>
                  <p className="text-texto-2">
                    {pesos(Number(m.monto))} · {m.metodo === "efectivo" ? "Efectivo" : m.metodo === "transferencia" ? "Transferencia" : m.metodo}
                    {m.fecha_pago && <> · pagado el {dia(m.fecha_pago)}</>}
                  </p>
                  {m.metodo === "efectivo" && !m.archivo_path && <p className="text-xs font-bold text-aviso">Sin comprobante: confirma que se recibió el efectivo.</p>}
                  {url && <a href={url} target="_blank" rel="noreferrer" className="self-start font-bold text-violeta-claro underline">Ver comprobante <Icono nombre="externo" /></a>}
                  {m.motivo && <p className="whitespace-pre-line text-texto-2">«{m.motivo}»</p>}
                  <ReviewForm pid={m.production_id} id={m.id} tipo="pago" monto={Number(m.monto)} conDoc={false} queAprueba={m.concepto === "extra" ? `Al aprobar, el pago se registra en ${m.cobro ?? "el cobro"} con este monto y le llega su recibo.` : undefined} />
                </Card>
              </li>
            );
          })}
        </ul>
      </Seccion>

      <Seccion titulo="Boletos: depósitos por verificar" n={b.boletos.length}
        ayuda="Órdenes pagadas por transferencia o tarjeta que finanzas todavía no ha visto en la cuenta. El público no hace nada extra: lo verifica el equipo.">
        <ul className="flex flex-col divide-y divide-linea rounded-xl border border-linea bg-telon text-sm">
          {b.boletos.map((x) => (
            <li key={x.production_id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <span><b>{x.obra}</b><span className="block text-xs text-texto-3">{x.n} {x.n === 1 ? "orden" : "órdenes"} · {pesos(Number(x.total))}</span></span>
              <Link href={`/panel/producciones/${x.production_id}/boletos/dinero`} className="rounded-full border border-linea-2 px-4 py-1.5 text-xs font-bold hover:border-white/50">Verificar <Icono nombre="flecha-der" /></Link>
            </li>
          ))}
        </ul>
      </Seccion>

      {b.ve.nomina && (
        <>
          <Seccion titulo="Nómina: «No me llegó»" n={b.nomina_no_llego.length}
            ayuda="Empleados que dicen que no les llegó un pago. Revísalo y, si ya quedó, vuelve a marcarlo pagado en Empleados y nómina (el aviso se quita).">
            <ul className="flex flex-col divide-y divide-linea rounded-xl border border-linea bg-telon text-sm">
              {b.nomina_no_llego.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <span className="min-w-0"><b>{x.nombre}</b> · {tipoMov(x.tipo)} {pesos(Number(x.monto))}
                    <span className="block text-xs text-texto-3">{nombreEmpresa(x.empresa)} · {dia(x.fecha)}{x.no_llego_nota ? ` · «${x.no_llego_nota}»` : ""}</span></span>
                  <Link href="/panel/nomina" className="rounded-full border border-linea-2 px-4 py-1.5 text-xs font-bold hover:border-white/50">Ir a nómina <Icono nombre="flecha-der" /></Link>
                </li>
              ))}
            </ul>
          </Seccion>
          <Seccion titulo="Nómina por pagar" n={b.nomina_por_pagar.length}
            ayuda="Sueldos, comisiones, bonos y reembolsos con fecha de hoy o antes que todavía no se marcan pagados. Al marcarlos, al empleado le llega un aviso para que confirme.">
            <ul className="flex flex-col divide-y divide-linea rounded-xl border border-linea bg-telon text-sm">
              {b.nomina_por_pagar.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <span className="min-w-0"><b>{x.nombre}</b> · {tipoMov(x.tipo)} {pesos(Number(x.monto))}
                    <span className="block text-xs text-texto-3">{nombreEmpresa(x.empresa)} · {dia(x.fecha)}{x.concepto ? ` · ${x.concepto}` : ""}</span></span>
                  <Link href="/panel/nomina" className="rounded-full border border-linea-2 px-4 py-1.5 text-xs font-bold hover:border-white/50">Pagar <Icono nombre="flecha-der" /></Link>
                </li>
              ))}
            </ul>
          </Seccion>
        </>
      )}

      {b.ve.honorarios && (
        <Seccion titulo="Honorarios: «No me llegó»" n={b.honorarios.length}
          ayuda="Personas que dicen que no les llegó su pago de honorarios. Al volver a marcarlo pagado (o cuando confirmen), el aviso se quita.">
          <ul className="flex flex-col divide-y divide-linea rounded-xl border border-linea bg-telon text-sm">
            {b.honorarios.map((x) => (
              <li key={`${x.tipo}-${x.ref}-${x.nombre}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span className="min-w-0"><b>{x.nombre}</b> · {x.titulo} · {pesos(Number(x.monto))}
                  {x.no_llego_nota && <span className="block text-xs text-texto-3">«{x.no_llego_nota}»</span>}</span>
                <Link href={x.tipo === "mes" ? `/panel/honorarios/mes?m=${x.ref}` : `/panel/honorarios/cierres/${x.ref}`}
                  className="rounded-full border border-linea-2 px-4 py-1.5 text-xs font-bold hover:border-white/50">Revisar <Icono nombre="flecha-der" /></Link>
              </li>
            ))}
          </ul>
        </Seccion>
      )}
    </div>
  );
}
