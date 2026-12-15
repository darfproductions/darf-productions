/* eslint-disable @next/next/no-img-element -- logo SVG del kit */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, EstadoChip, PanelTitle, input } from "@/components/panel/ui";
import { Icono } from "@/components/Icono";
import { getAcademyComoPagar, getAcademyPublica } from "@/lib/academy";
import { GRUPOS_ACADEMY, grupoAcademy, type GrupoAcademy } from "@/lib/academy-rules";
import { esCasa } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { abrirAcademy, guardarComoPagar, guardarObraAcademy } from "./actions";

export const metadata: Metadata = { title: "DARF Academy" };

type Obra = { id: string; nombre: string; estado: string; empresa: string; academy_en_productions: boolean; academy_grupo: string | null; destacada: boolean | null };

// DARF Academy (0187, fase 0): abrirla al público y decidir qué obras son de Academy, su grupo y si salen
// también en DARF Productions. Solo Casa DARF; cambian el admin, las cabezas o quien tenga casa.academy.
export default async function PanelAcademy() {
  const access = await requirePanel("/panel/academy");
  if (!esCasa(access)) redirect("/panel");
  const supabase = await createClient();
  const [publica, obrasRes, puedeRes, pago] = await Promise.all([
    getAcademyPublica(),
    supabase.from("productions").select("id, nombre, estado, empresa, academy_en_productions, academy_grupo, destacada").neq("estado", "cancelada").order("created_at", { ascending: false }),
    supabase.rpc("puede_academy"),
    getAcademyComoPagar(supabase),
  ]);
  const obras = (obrasRes.data ?? []) as Obra[];
  const puede = puedeRes.data === true;
  const deAcademy = obras.filter((o) => o.empresa === "academy");
  const otras = obras.filter((o) => o.empresa !== "academy");

  return (
    <>
      <PanelTitle eyebrow="Casa DARF" title="DARF Academy">
        Los talleres de DARF. Mientras no la abras al público, la sección DARF Academy de la página solo la ve Casa DARF.
      </PanelTitle>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-14 w-40 place-items-center rounded-lg bg-[#F4F1F8] p-2">
            <img src="/academy/DARF-Academy-horizontal-color-fondo-claro.svg" alt="DARF Academy" className="max-h-full max-w-full" />
          </span>
          <div className="flex-1">
            <p className="font-bold">{publica ? "Abierta al público" : "Solo Casa DARF"}</p>
            <p className="text-sm text-texto-2">
              {publica
                ? "Cualquiera ve la sección DARF Academy, y las obras de Academy llevan «Presentado por DARF Productions»."
                : "El público no ve la sección. Las obras de Academy que salen también en Productions se ven como hoy, sin la nota."}
            </p>
          </div>
          <Link href="/academy" target="_blank" className="rounded-full border border-linea-2 px-4 py-2 text-sm font-bold">Ver la sección <Icono nombre="externo" /></Link>
          {puede && (
            <ActionForm inline action={abrirAcademy} hidden={{ publica: publica ? "no" : "si" }}
              confirm={publica ? "¿Cerrar DARF Academy al público? Solo la verá Casa DARF." : "¿Abrir DARF Academy al público? Todos verán la sección y la nota «Presentado por DARF Productions»."}
              submit={publica ? "Cerrar al público" : "Abrir al público"} />
          )}
        </div>
      </Card>

      <Card className="mt-4 flex flex-col gap-3">
        <h2 className="titular text-xl">Obras de DARF Academy</h2>
        <p className="text-sm text-texto-2">
          Todas salen en la sección DARF Academy. Con «Mostrar también en DARF Productions» salen además en la cartelera y la lista de
          producciones de Productions, y ahí se pueden destacar en <Link href="/panel/producciones" className="font-bold text-violeta-claro underline">Producciones</Link>.
        </p>
        {deAcademy.length ? (
          <ul className="flex flex-col gap-2">{deAcademy.map((o) => <FilaObra key={o.id} o={o} puede={puede} />)}</ul>
        ) : <p className="text-sm text-texto-3">Aún no hay obras de DARF Academy.</p>}
      </Card>

      <Card className="mt-4 flex flex-col gap-3">
        <h2 className="titular text-xl">Cómo pagan la mensualidad</h2>
        <p className="text-sm text-texto-2">
          Los alumnos de las obras de Academy lo ven junto a sus pagos, en la página de su obra. Solo lo ven cuentas con sesión, no el público.
          Los pagos se siguen registrando en Pagos de cada obra.
        </p>
        {puede ? (
          <ActionForm action={guardarComoPagar} submit="Guardar" submitClass="w-fit rounded-full bg-texto px-4 py-2 text-xs font-bold text-sala">
            <div className="grid gap-4 md:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold">Transferencia
                <textarea name="transferencia" rows={4} maxLength={600} defaultValue={pago.transferencia ?? ""} className={input}
                  placeholder="Banco, titular, CLABE y qué poner en el concepto (por ejemplo, el nombre del alumno)." />
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold">Efectivo
                <textarea name="efectivo" rows={4} maxLength={600} defaultValue={pago.efectivo ?? ""} className={input}
                  placeholder="Dónde y cuándo se paga en efectivo (por ejemplo, en el ensayo del sábado, con quién)." />
              </label>
            </div>
          </ActionForm>
        ) : (
          <dl className="grid gap-3 text-sm md:grid-cols-2">
            <div><dt className="text-xs font-semibold text-texto-3">Transferencia</dt><dd className="whitespace-pre-line">{pago.transferencia ?? "Sin escribir"}</dd></div>
            <div><dt className="text-xs font-semibold text-texto-3">Efectivo</dt><dd className="whitespace-pre-line">{pago.efectivo ?? "Sin escribir"}</dd></div>
          </dl>
        )}
      </Card>

      {puede && otras.length > 0 && (
        <Card className="mt-4 flex flex-col gap-3">
          <h2 className="titular text-xl">Pasar una obra a DARF Academy</h2>
          <ul className="flex flex-col gap-2">
            {otras.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sala px-3 py-2.5 text-sm">
                <span className="flex items-center gap-2"><b>{o.nombre}</b> <EstadoChip estado={o.estado} /></span>
                <ActionForm inline action={guardarObraAcademy} hidden={{ pid: o.id, empresa: "academy", en_productions: "on" }}
                  confirm={`¿Pasar ${o.nombre} a DARF Academy? Seguirá saliendo también en DARF Productions.`}
                  submit="Pasar a Academy" submitClass="rounded-full border border-linea-2 px-3 py-1.5 text-xs font-bold" />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function FilaObra({ o, puede }: { o: Obra; puede: boolean }) {
  const g = grupoAcademy(o);
  return (
    <li className="flex flex-col gap-3 rounded-lg bg-sala p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-base">{o.nombre}</b> <EstadoChip estado={o.estado} />
        {g && <span className="-rotate-2 px-2 py-0.5 text-[11px] font-black uppercase italic" style={{ background: GRUPOS_ACADEMY[g].fondo, color: GRUPOS_ACADEMY[g].texto }}>{GRUPOS_ACADEMY[g].label}</span>}
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${o.academy_en_productions ? "bg-green-500/15 text-green-300" : "bg-white/10 text-texto-3"}`}>
          {o.academy_en_productions ? "También en Productions" : "Solo en Academy"}
        </span>
        {o.destacada && <span className="rounded-full bg-[#FF7A1A]/20 px-2 py-0.5 text-[11px] font-bold text-[#FFB27A]">Destacada en la portada</span>}
      </div>
      {puede && (
        <ActionForm action={guardarObraAcademy} hidden={{ pid: o.id, empresa: "academy" }} submit="Guardar" submitClass="w-fit rounded-full bg-texto px-4 py-2 text-xs font-bold text-sala">
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1 text-xs font-semibold">Grupo
              <select name="grupo" defaultValue={g ?? ""} className={input}>
                <option value="">Sin grupo</option>
                {(Object.keys(GRUPOS_ACADEMY) as GrupoAcademy[]).map((k) => <option key={k} value={k}>{GRUPOS_ACADEMY[k].label} · {GRUPOS_ACADEMY[k].edades}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 pb-2.5"><input type="checkbox" name="en_productions" defaultChecked={o.academy_en_productions} /> Mostrar también en DARF Productions</label>
          </div>
        </ActionForm>
      )}
      {puede && (
        <ActionForm inline action={guardarObraAcademy} hidden={{ pid: o.id, empresa: "productions", en_productions: "on" }}
          confirm={`¿Regresar ${o.nombre} a DARF Productions? Deja de salir en la sección DARF Academy.`}
          submit="Regresar a DARF Productions" submitClass="w-fit text-xs font-bold text-texto-3 underline" />
      )}
    </li>
  );
}
