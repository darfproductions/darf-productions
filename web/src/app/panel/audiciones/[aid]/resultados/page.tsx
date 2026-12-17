import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card } from "@/components/panel/ui";
import { ESTADO_SOLICITUD, score, type Criterio } from "@/lib/audition-rules";
import { ESTADO_OFERTA, offerLabel, papelAsignado } from "@/lib/casting";
import { requireAudition } from "@/lib/panel-auditions";
import { listPanelProductions } from "@/lib/panel-data";
import { can, myProductionIds } from "@/lib/panel-nav";
import { OfferForm } from "../../../producciones/[id]/elenco/OfferForm";
import { createClient } from "@/lib/supabase/server";
import { setApplicationEstado } from "../../actions";
import { LlamarCallback } from "./LlamarCallback";
import { agruparPorPersona, type Evaluaciones } from "@/lib/evaluaciones-rules";
import { LoQuePusieron } from "../votacion/LoQuePusieron";

export const metadata: Metadata = { title: "Resultados" };

type Row = { id: string; numero: number | null; nombre: string; edad: number; estado: string; ronda: number; roles: string[] | null;
  promedios: Record<string, number>; promedio: string | null; jueces: number; notas: { juez: string; notas: string }[] };
const btn = "rounded-full border border-linea-2 px-3 py-1.5 text-xs font-bold hover:border-white/50 disabled:opacity-60";

// Tablero consolidado (solo dirección): promedios por criterio, notas y decisión.
export default async function Results({ params, searchParams }: PageProps<"/panel/audiciones/[aid]/resultados">) {
  const { aid } = await params;
  const sp = await searchParams;
  const { a, access } = await requireAudition(aid, ["audiciones.gestionar"], "/resultados");
  const criterios = (a.criterios ?? []) as Criterio[];
  const ronda = Math.max(1, Number(sp.ronda ?? 1) || 1);
  const rol = typeof sp.rol === "string" ? sp.rol : "";
  const supabase = await createClient();
  const [{ data, error }, roles] = await Promise.all([
    supabase.rpc("audition_board_v2", { aid, p_ronda: ronda }),
    supabase.from("audition_roles").select("id, nombre").eq("audition_id", aid).order("orden"),
  ]);
  const rows = ((data ?? []) as Row[]).filter((r) => !rol || r.roles?.includes(rol));
  // Ofertas de papel (3E): a qué obras puedo ofrecer y qué ofertas ya salieron de esta audición.
  const obrasIds = a.production_id ? [a.production_id] : access.isDirector ? undefined : myProductionIds(access);
  const obras = (await listPanelProductions(obrasIds)).filter((o) => can(access, o.id, "elenco.gestionar")).map((o) => ({ id: o.id, nombre: o.nombre, tipo: o.tipo ?? null }));
  const { data: ofertasData } = await supabase.from("casting_offers").select("application_id, estado, tipo, papel").in("application_id", rows.length ? rows.map((r) => r.id) : ["00000000-0000-0000-0000-000000000000"]);
  const ofertas = (ofertasData ?? []) as { application_id: string; estado: string; tipo: string; papel: string | null }[];
  const papeles = (roles.data ?? []).map((r) => r.nombre as string);
  const h = (app: string, r: number) => ({ aid, app, ronda: String(r) });
  // 0089: con personajes, en "Elegir callback" se ve cuántas veces marcaron a cada quien y para qué.
  const conVotacion = papeles.length > 0 && !a.permanente;
  const nombreRol = new Map(((roles.data ?? []) as unknown as { id?: string; nombre: string }[]).map((r) => [r.id ?? "", r.nombre]));
  let marcas = new Map<string, { total: number; detalle: Map<string, number> }>();
  if (conVotacion && a.fase === "seleccion_callback") {
    const { data: pk } = await supabase.from("audition_picks").select("application_id, role_id, ensamble").eq("ronda", 1)
      .in("application_id", rows.length ? rows.map((r) => r.id) : ["00000000-0000-0000-0000-000000000000"]);
    marcas = new Map();
    for (const k of (pk ?? []) as { application_id: string; role_id: string | null; ensamble: boolean }[]) {
      const m = marcas.get(k.application_id) ?? { total: 0, detalle: new Map<string, number>() };
      const n = k.ensamble ? "Ensamble" : nombreRol.get(k.role_id ?? "") ?? "—";
      m.total += 1;
      m.detalle.set(n, (m.detalle.get(n) ?? 0) + 1);
      marcas.set(k.application_id, m);
    }
  }

  if (conVotacion && a.fase === "seleccion_callback") {
    const orden = [...rows].sort((x, y) => (marcas.get(y.id)?.total ?? 0) - (marcas.get(x.id)?.total ?? 0));
    // 0166: lo que puso cada juez de cada persona, para decidir el callback.
    const { data: ev } = await supabase.rpc("audition_evaluaciones", { aid });
    const evals = agruparPorPersona(((ev as Evaluaciones | null)?.evaluaciones) ?? []);
    return (
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="titular text-xl">Elegir quién pasa a callback</h2>
          <a href={`/panel/audiciones/${aid}/exportar/evaluaciones`} className="text-sm font-bold text-violeta-claro">Descargar evaluaciones (Excel)</a>
        </div>
        <p className="text-sm text-texto-2">Ordenados por cuántas veces los marcaron los jueces. Palomea a quienes pasan, elige si el callback es hoy mismo o en otra fecha y dale «Llamar a callback»: ahí se les avisa.</p>
        <LlamarCallback aid={aid}>
          <ul className="flex flex-col divide-y divide-linea">
            {orden.map((r) => {
              const m = marcas.get(r.id);
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <input type="hidden" name="todos" value={r.id} />
                  <label className="flex flex-1 items-start gap-3">
                    <input type="checkbox" name="pasa" value={r.id} defaultChecked={r.estado === "callback"} className="mt-1 h-5 w-5" />
                    <span>
                      <b>{r.numero ? `Nº ${r.numero} · ` : ""}{r.nombre}</b> <span className="text-texto-3">· {r.edad}</span>
                      <span className="block text-xs text-texto-3">
                        {m ? `${m.total} ${m.total === 1 ? "marca" : "marcas"}: ${[...m.detalle].map(([n, c]) => `${n} ×${c}`).join(", ")}` : "Ningún juez lo marcó"}
                      </span>
                    </span>
                  </label>
                  {(evals.get(r.id) ?? []).length > 0 && (
                    <details className="w-full text-sm">
                      <summary className="cursor-pointer text-xs font-bold text-violeta-claro">Ver lo que pusieron los jueces</summary>
                      <div className="mt-2"><LoQuePusieron rondas={evals.get(r.id) ?? []} criterios={criterios} /></div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        </LlamarCallback>
      </Card>
    );
  }

  return (
    <>
      {conVotacion && (
        <Card className="text-sm">Esta convocatoria se decide por votación: las opciones de los jueces y los votos están en <Link href={`/panel/audiciones/${aid}/votacion`} className="font-bold text-lila">Votación</Link> y el cast se arma en <Link href={`/panel/audiciones/${aid}/cast`} className="font-bold text-lila">Cast</Link>. Aquí quedan las calificaciones opcionales.</Card>
      )}
      <a href={`/panel/audiciones/${aid}/exportar/evaluaciones`} className="self-start text-sm font-bold text-violeta-claro">Descargar evaluaciones de todos los jueces (Excel)</a>
      <div className="flex flex-wrap gap-2 text-xs">
        {[1, 2, 3].map((r) => (
          <Link key={r} href={`?ronda=${r}${rol ? `&rol=${encodeURIComponent(rol)}` : ""}`} className={`rounded-full border px-3 py-1.5 font-semibold ${r === ronda ? "border-texto" : "border-linea-2"}`}>{r === 1 ? "Audición" : `Callback ${r - 1}`}</Link>
        ))}
        <span className="mx-1 text-texto-3">·</span>
        <Link href={`?ronda=${ronda}`} className={`rounded-full border px-3 py-1.5 font-semibold ${!rol ? "border-texto" : "border-linea-2"}`}>Todos los personajes</Link>
        {(roles.data ?? []).map((r) => (
          <Link key={r.nombre} href={`?ronda=${ronda}&rol=${encodeURIComponent(r.nombre as string)}`} className={`rounded-full border px-3 py-1.5 font-semibold ${rol === r.nombre ? "border-texto" : "border-linea-2"}`}>{r.nombre}</Link>
        ))}
      </div>
      {error && <Card>{error.message}</Card>}
      <Card className="overflow-x-auto p-0 md:p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-xs uppercase tracking-[0.12em] text-texto-3">
            <tr>{["Nº", "Nombre", ...criterios.map((c) => c.l), "Promedio", "Jueces", "Decisión"].map((t) => <th key={t} className="px-3 py-3 font-bold">{t}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-linea">
            {rows.map((r) => (
              <tr key={r.id} className="align-top">
                <td className="px-3 py-3 font-black">{r.numero ?? "—"}</td>
                <td className="px-3 py-3">
                  <p className="font-bold"><Link href={`/panel/audiciones/${aid}/aspirante/${r.id}`} className="hover:underline">{r.nombre}</Link> <span className="font-normal text-texto-3">· {r.edad}</span></p>
                  {r.roles && <p className="text-xs text-texto-3">{r.roles.join(", ")}</p>}
                  <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${ESTADO_SOLICITUD[r.estado]?.cls}`}>{ESTADO_SOLICITUD[r.estado]?.label}</span>
                  {r.notas.length > 0 && (
                    <details className="mt-1 text-xs"><summary className="cursor-pointer text-violeta-claro">Notas ({r.notas.length})</summary>
                      <ul className="mt-1 flex flex-col gap-1">{r.notas.map((n, i) => <li key={i}><b>{n.juez}:</b> {n.notas}</li>)}</ul>
                    </details>
                  )}
                </td>
                {criterios.map((c) => <td key={c.k} className="px-3 py-3">{score(r.promedios?.[c.k])}</td>)}
                <td className="px-3 py-3 text-lg font-black">{score(r.promedio)}</td>
                <td className="px-3 py-3">{r.jueces}</td>
                <td className="px-3 py-3">
                  {ofertas.filter((o) => o.application_id === r.id).map((o, i) => (
                    <p key={i} className="mb-1.5 text-xs"><span className={`rounded-full px-2 py-0.5 font-bold ${ESTADO_OFERTA[o.estado]?.cls}`}>{ESTADO_OFERTA[o.estado]?.label}</span> {offerLabel(o)}</p>
                  ))}
                  <div className="flex flex-col gap-1.5">
                    <ActionForm inline action={setApplicationEstado} hidden={{ ...h(r.id, r.ronda), estado: "callback" }} confirm={`¿Llamar a ${r.nombre} a callback?`} submit="Callback" submitClass={btn} />
                    <ActionForm inline action={setApplicationEstado} hidden={{ ...h(r.id, r.ronda), estado: "seleccionado" }} confirm={`¿Seleccionar a ${r.nombre}?`} submit="Seleccionar" submitClass="rounded-full bg-[#22c55e] px-3 py-1.5 text-xs font-bold text-[#052e16]" />
                    <ActionForm inline action={setApplicationEstado} hidden={{ ...h(r.id, r.ronda), estado: "no_seleccionado" }} confirm={`¿Marcar a ${r.nombre} como no seleccionado?`} submit="No seleccionado" submitClass={btn} />
                    {obras.length > 0 && (
                      <details className="text-xs">
                        <summary className="cursor-pointer font-bold text-violeta-claro">Ofrecer papel</summary>
                        <div className="mt-2 w-72">
                          <OfferForm hidden={{ application_id: r.id, aid, ...(obras.length === 1 ? { production_id: obras[0].id } : {}) }} obras={obras.length > 1 ? obras : undefined} papeles={papeles} asigna={obras.length === 1 && papelAsignado(obras[0].tipo)} />
                        </div>
                      </details>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="px-5 py-4 text-texto-2">Sin personas en esta ronda.</p>}
      </Card>
      <p className="text-xs text-texto-3">Ordenado por promedio. Las notas de cada juez solo las ve la dirección. Con “Ofrecer papel” la persona recibe la oferta en Mi cuenta; al aceptarla entra al elenco de la obra.</p>
    </>
  );
}
