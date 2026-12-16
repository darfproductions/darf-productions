/* eslint-disable @next/next/no-img-element -- logo SVG del kit */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, EstadoChip, PanelTitle, input } from "@/components/panel/ui";
import { Icono } from "@/components/Icono";
import { getAcademyComoPagar, getAcademyConfig } from "@/lib/academy";
import { GRUPOS_ACADEMY, grupoAcademy, type GrupoAcademy } from "@/lib/academy-rules";
import { esCasa } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { abrirAcademy, guardarComoPagar, guardarDestacadaAcademy, guardarObraAcademy } from "./actions";

export const metadata: Metadata = { title: "DARF Academy" };

type Obra = { id: string; nombre: string; estado: string; empresa: string; academy_en_productions: boolean; academy_grupo: string | null };

const boton = "w-fit rounded-full bg-texto px-4 py-2 text-xs font-bold text-sala";
const ayuda = "text-sm text-texto-2";

// DARF Academy en el panel (0187-0189). Cada bloque responde una sola pregunta, en el orden en que se usan:
// quién ve Academy, qué obra sale en grande, cómo se configura cada obra, cómo se paga y qué obra falta pasar.
// Solo Casa DARF; cambian el admin, las cabezas o quien tenga casa.academy.
export default async function PanelAcademy() {
  const access = await requirePanel("/panel/academy");
  if (!esCasa(access)) redirect("/panel");
  const supabase = await createClient();
  const [config, obrasRes, puedeRes, pago] = await Promise.all([
    getAcademyConfig(),
    supabase.from("productions").select("id, nombre, estado, empresa, academy_en_productions, academy_grupo").neq("estado", "cancelada").order("created_at", { ascending: false }),
    supabase.rpc("puede_academy"),
    getAcademyComoPagar(supabase),
  ]);
  const { publica, destacada } = config;
  const obras = (obrasRes.data ?? []) as Obra[];
  const puede = puedeRes.data === true;
  const deAcademy = obras.filter((o) => o.empresa === "academy");
  const otras = obras.filter((o) => o.empresa !== "academy");

  return (
    <>
      <PanelTitle eyebrow="Casa DARF" title="DARF Academy">
        Aquí decides qué obras son de DARF Academy y cómo se ven en la página. Cada bloque es una pregunta.
      </PanelTitle>

      {/* 1. ¿Quién la ve? */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-14 w-40 place-items-center rounded-lg bg-[#F4F1F8] p-2">
            <img src="/academy/DARF-Academy-horizontal-color-fondo-claro.svg" alt="DARF Academy" className="max-h-full max-w-full" />
          </span>
          <div className="flex-1">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-texto-3">1 · ¿Quién ve DARF Academy?</p>
            <p className="mt-1 text-lg font-bold">{publica ? "Todo el público" : "Solo Casa DARF (todavía no se anuncia)"}</p>
            <p className={ayuda}>
              {publica
                ? "La sección DARF Academy está abierta y los boletos de sus obras se venden desde ahí."
                : "El público no ve la sección. Madrigal, Grease y las demás obras se siguen viendo como hoy en DARF Productions."}
            </p>
          </div>
          <Link href="/academy" target="_blank" className="rounded-full border border-linea-2 px-4 py-2 text-sm font-bold">Ver la página <Icono nombre="externo" /></Link>
          {puede && (
            <ActionForm inline action={abrirAcademy} hidden={{ publica: publica ? "no" : "si" }}
              confirm={publica ? "¿Cerrar DARF Academy al público? Solo la verá Casa DARF." : "¿Abrir DARF Academy al público? Todos verán la sección y sus obras se venderán desde ahí."}
              submit={publica ? "Cerrar al público" : "Abrir al público"} />
          )}
        </div>
      </Card>

      {/* 2. Obra destacada */}
      <Card className="mt-4 flex flex-col gap-3">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-texto-3">2 · ¿Qué obra sale en grande?</p>
        <p className={ayuda}>Es la que aparece primero, en grande, al entrar a DARF Academy. Si no eliges, sale la primera en cartelera.</p>
        {puede && deAcademy.length > 0 ? (
          <ActionForm action={guardarDestacadaAcademy} submit="Guardar" submitClass={boton}>
            <select name="pid" defaultValue={destacada ?? ""} className={`${input} max-w-sm`} aria-label="Obra destacada de DARF Academy">
              <option value="">Automática (la primera en cartelera)</option>
              {deAcademy.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            </select>
          </ActionForm>
        ) : (
          <p className="text-sm font-bold">{deAcademy.find((o) => o.id === destacada)?.nombre ?? "Automática"}</p>
        )}
      </Card>

      {/* 3. Cada obra */}
      <Card className="mt-4 flex flex-col gap-3">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-texto-3">3 · Obras de DARF Academy</p>
        <p className={ayuda}>De cada obra eliges dos cosas: su grupo y si también sale en la cartelera de DARF Productions.</p>
        {deAcademy.length ? (
          <ul className="flex flex-col gap-3">{deAcademy.map((o) => <FilaObra key={o.id} o={o} puede={puede} />)}</ul>
        ) : <p className="text-sm text-texto-3">Aún no hay obras de DARF Academy. Pásalas en el bloque 5.</p>}
      </Card>

      {/* 4. Cómo se paga */}
      <Card className="mt-4 flex flex-col gap-3">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-texto-3">4 · ¿Cómo pagan la mensualidad los alumnos?</p>
        <p className={ayuda}>
          Lo ven los alumnos de Academy junto a sus pagos, en la página de su obra. No lo ve el público. Los pagos se siguen
          registrando en Pagos de cada obra.
        </p>
        {puede ? (
          <ActionForm action={guardarComoPagar} submit="Guardar" submitClass={boton}>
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

      {/* 5. Pasar una obra */}
      {puede && otras.length > 0 && (
        <Card className="mt-4">
          <details>
            <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.12em] text-texto-3">5 · ¿Falta una obra? Pásala a DARF Academy</summary>
            <p className={`${ayuda} mt-2`}>Al pasarla, sigue saliendo también en DARF Productions hasta que lo cambies en el bloque 3.</p>
            <ul className="mt-3 flex flex-col gap-2">
              {otras.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sala px-3 py-2.5 text-sm">
                  <span className="flex items-center gap-2"><b>{o.nombre}</b> <EstadoChip estado={o.estado} /></span>
                  <ActionForm inline action={guardarObraAcademy} hidden={{ pid: o.id, empresa: "academy", en_productions: "si" }}
                    confirm={`¿Pasar ${o.nombre} a DARF Academy? Seguirá saliendo también en DARF Productions.`}
                    submit="Pasar a Academy" submitClass="rounded-full border border-linea-2 px-3 py-1.5 text-xs font-bold" />
                </li>
              ))}
            </ul>
          </details>
        </Card>
      )}
    </>
  );
}

function FilaObra({ o, puede }: { o: Obra; puede: boolean }) {
  const g = grupoAcademy(o);
  return (
    <li className="flex flex-col gap-4 rounded-xl bg-sala p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-base">{o.nombre}</b> <EstadoChip estado={o.estado} />
        <span className="ml-auto text-xs text-texto-3">
          {g ? GRUPOS_ACADEMY[g].label : "Sin grupo"} · {o.academy_en_productions ? "También en DARF Productions" : "Solo en DARF Academy"}
        </span>
      </div>
      {puede ? (
        <ActionForm action={guardarObraAcademy} hidden={{ pid: o.id, empresa: "academy" }} submit="Guardar" submitClass={boton}>
          <div className="grid gap-4 md:grid-cols-2">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 font-semibold">¿De qué grupo es?</legend>
              {(Object.keys(GRUPOS_ACADEMY) as GrupoAcademy[]).map((k) => (
                <label key={k} className="flex items-center gap-2">
                  <input type="radio" name="grupo" value={k} defaultChecked={g === k} /> {GRUPOS_ACADEMY[k].label} ({GRUPOS_ACADEMY[k].edades})
                </label>
              ))}
              <label className="flex items-center gap-2"><input type="radio" name="grupo" value="" defaultChecked={!g} /> Sin grupo</label>
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 font-semibold">¿También sale en la cartelera de DARF Productions?</legend>
              <label className="flex items-start gap-2">
                <input type="radio" name="en_productions" value="si" defaultChecked={o.academy_en_productions} className="mt-1" />
                <span>Sí. Sale en DARF Academy y también en DARF Productions (y ahí se puede destacar).</span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="en_productions" value="no" defaultChecked={!o.academy_en_productions} className="mt-1" />
                <span>No. Solo sale en DARF Academy.</span>
              </label>
            </fieldset>
          </div>
        </ActionForm>
      ) : null}
      {puede && (
        <ActionForm inline action={guardarObraAcademy} hidden={{ pid: o.id, empresa: "productions", en_productions: "si" }}
          confirm={`¿Regresar ${o.nombre} a DARF Productions? Deja de salir en DARF Academy.`}
          submit="Esta obra ya no es de Academy: regresarla a DARF Productions" submitClass="w-fit text-xs font-bold text-texto-3 underline" />
      )}
    </li>
  );
}
