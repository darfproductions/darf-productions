import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import { chico, etiqueta, FaltaScript } from "@/components/ventas/comun";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { planVenta } from "@/lib/ventas-plan";
import { guardarCanal, guardarConfig, guardarMetaSemana, iniciarCanales, quitarMetaSemana } from "@/lib/ventas-plan-actions";
import { fechaLarga } from "@/lib/ventas-plan-rules";
import { createClient } from "@/lib/supabase/server";
import { ApartadosAjustes } from "../ApartadosAjustes";

export const metadata: Metadata = { title: "Plan y metas" };

const campo = `${input} py-2 text-sm`;

// Plan de ventas de la obra (0173): todo lo que antes estaba fijo se configura aquí, por obra (Showman, Encanto,
// Grease…): plazo para pagar apartados (0179), WhatsApp de producción, metas de lugares y dinero, metas por semana y por canal,
// tope de cortesías, aportación a escuelas, metas de vendedores, cuentas de depósito y zonas VIP.
export default async function PlanVenta({ params }: PageProps<"/panel/producciones/[id]/boletos/configuracion">) {
  const { id } = await params;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/configuracion`);
  const edita = can(access, id, "ventas.configurar");
  if (!edita && !can(access, id, "ventas.ver")) redirect(salidaBoletos(access, id, "boletos/configuracion"));
  const plan = await planVenta(id);
  if (plan.falta) return <FaltaScript />;
  const c = plan.config;
  const { data: obra } = await (await createClient()).from("productions").select("apartados_vencen, apartados_horas").eq("id", id).maybeSingle();
  const h = { pid: id };

  return (
    <>
      {!edita && <p className="text-sm text-texto-2">Solo quien tiene el permiso “Configurar la venta” puede cambiar esto. Tú lo puedes ver.</p>}
      <ApartadosAjustes pid={id} vencen={obra?.apartados_vencen !== false} horas={obra?.apartados_horas ?? 24} edita={edita} />
      <Card>
        <h2 className="titular mb-3 text-xl">Plan y metas</h2>
        <fieldset disabled={!edita}>
          <ActionForm action={guardarConfig} hidden={h} submit="Guardar plan">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className={etiqueta}>WhatsApp de producción<input name="whatsapp" inputMode="tel" defaultValue={c?.whatsapp ?? ""} className={campo} placeholder="10 dígitos" /></label>
              <label className={etiqueta}>Meta de lugares (toda la temporada)<input name="meta_lugares" type="number" min={0} defaultValue={c?.meta_lugares ?? ""} className={campo} /></label>
              <label className={etiqueta}>Meta de dinero<input name="meta_dinero" inputMode="decimal" defaultValue={c?.meta_dinero ?? ""} className={campo} placeholder="Ej. 150000" /></label>
              <label className={etiqueta}>Contar el dinero desde<input name="meta_dinero_desde" type="date" defaultValue={c?.meta_dinero_desde ?? ""} className={campo} /></label>
              <label className={etiqueta}>Tope de cortesías<input name="cortesias_tope" type="number" min={0} defaultValue={c?.cortesias_tope ?? ""} className={campo} placeholder="Vacío: sin tope" /></label>
              <label className={etiqueta}>Aportación a escuelas por lugar pagado<input name="comision_escuela" inputMode="decimal" defaultValue={c?.comision_escuela ?? 40} className={campo} /></label>
              <label className={etiqueta}>Meta de cada vendedor del elenco<input name="meta_elenco" type="number" min={0} defaultValue={c?.meta_elenco ?? 15} className={campo} /></label>
              <label className={etiqueta}>Meta de cada vendedor del equipo<input name="meta_equipo" type="number" min={0} defaultValue={c?.meta_equipo ?? 7} className={campo} /></label>
              <label className={etiqueta}>Cuentas de depósito (una por renglón)<textarea name="cuentas" rows={3} defaultValue={(c?.cuentas ?? []).join("\n")} className={campo} placeholder="Ej. BBVA DARF terminación 1234" /></label>
              <label className={etiqueta}>Zonas VIP (separadas por coma)<input name="zonas_vip" defaultValue={(c?.zonas_vip ?? ["VIP"]).join(", ")} className={campo} /></label>
            </div>
          </ActionForm>
        </fieldset>
      </Card>

      <Card>
        <h2 className="titular mb-1 text-xl">Metas por semana</h2>
        <p className="mb-3 text-xs text-texto-3">Cuántos lugares ocupados (pagados, apartados y cortesías, todas las funciones) debe haber en cada corte. La alerta es el número debajo del cual el Resumen se pone en rojo.</p>
        <ul className="mb-3 flex flex-col gap-1.5 text-sm">
          {plan.metas.map((m) => (
            <li key={m.fecha} className="flex flex-wrap items-center justify-between gap-2 border-b border-linea pb-1.5">
              <span><b>{fechaLarga(m.fecha)}</b>: {m.meta} lugares{m.alerta ? ` · alerta abajo de ${m.alerta}` : ""}</span>
              {edita && <ActionForm inline action={quitarMetaSemana} hidden={{ ...h, fecha: m.fecha }} submit="Quitar" submitClass={chico} confirm="¿Quitar este corte?" />}
            </li>
          ))}
          {plan.metas.length === 0 && <li className="text-texto-2">Sin cortes semanales.</li>}
        </ul>
        {edita && (
          <ActionForm inline action={guardarMetaSemana} hidden={h} submit="Agregar o cambiar corte" submitClass={chico}>
            <input name="fecha" type="date" required aria-label="Fecha del corte" className={campo} />
            <input name="meta" type="number" min={0} required aria-label="Meta de lugares" placeholder="Lugares" className={`${campo} w-28`} />
            <input name="alerta" type="number" min={0} aria-label="Alerta (opcional)" placeholder="Alerta" className={`${campo} w-28`} />
          </ActionForm>
        )}
      </Card>

      <Card>
        <h2 className="titular mb-1 text-xl">Canales de venta</h2>
        <p className="mb-3 text-xs text-texto-3">De dónde viene cada venta, con su meta. Un canal que ya no se usa se apaga (no se borra). Las ventas con código del elenco o del equipo cuentan solas en “Elenco” y “Equipo”.</p>
        {plan.canales.length === 0 && edita && (
          <ActionForm action={iniciarCanales} hidden={h} submit="Crear los canales de siempre" submitClass={chico} />
        )}
        <ul className="flex flex-col gap-2">
          {plan.canales.map((k) => (
            <li key={k.id}>
              {edita ? (
                <ActionForm inline action={guardarCanal} hidden={{ ...h, id: k.id }} submit="Guardar" submitClass={chico}>
                  <input name="nombre" defaultValue={k.nombre} aria-label="Nombre del canal" maxLength={60} className={`${campo} w-48`} />
                  <input name="meta" type="number" min={0} defaultValue={k.meta ?? ""} aria-label="Meta de lugares" placeholder="Meta" className={`${campo} w-24`} />
                  <input name="orden" type="number" defaultValue={k.orden} aria-label="Orden" className={`${campo} w-16`} />
                  <select name="activo" defaultValue={k.activo ? "si" : "no"} aria-label="Activo" className={campo}><option value="si">Activo</option><option value="no">Apagado</option></select>
                </ActionForm>
              ) : <p className="text-sm">{k.nombre}{k.meta ? `: meta ${k.meta}` : ""}{k.activo ? "" : " (apagado)"}</p>}
            </li>
          ))}
        </ul>
        {edita && (
          <div className="mt-3 border-t border-linea pt-3">
            <ActionForm inline action={guardarCanal} hidden={h} submit="Agregar canal" submitClass={chico}>
              <input name="nombre" required placeholder="Nuevo canal" aria-label="Nombre del canal nuevo" maxLength={60} className={`${campo} w-48`} />
              <input name="meta" type="number" min={0} placeholder="Meta" aria-label="Meta del canal nuevo" className={`${campo} w-24`} />
              <input name="orden" type="number" defaultValue={plan.canales.length + 1} aria-label="Orden" className={`${campo} w-16`} />
            </ActionForm>
          </div>
        )}
      </Card>
    </>
  );
}
