import type { Metadata } from "next";
import Link from "next/link";
import { Icono } from "@/components/Icono";
import { Notice, PanelTitle, buttonGhost } from "@/components/panel/ui";
import { TIPOS_AGENDA, colorAgenda, mesValido, moverMes, porDia, rangoMes, semanasDelMes, tiposDeUrl, type EventoAgenda } from "@/lib/agenda-rules";
import { isoMx } from "@/lib/dates";
import { requirePanel } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Calendario" };

const HORA = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });
const DIA_LARGO = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

// Calendario del panel (0177): todo lo que pasa en tus obras y en la empresa que manejas. La cuenta maestra ve todo.
// En compu, el mes en cuadrícula; en el celular, la lista de los días con algo.
export default async function Calendario({ searchParams }: PageProps<"/panel/calendario">) {
  const access = await requirePanel("/panel/calendario");
  const sp = await searchParams;
  const hoy = isoMx();
  const mes = mesValido(sp.mes, hoy);
  const filtro = tiposDeUrl(sp.tipos);
  const { desde, hasta } = rangoMes(mes);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_calendario", { p_desde: desde, p_hasta: hasta });
  const todos = (data ?? []) as EventoAgenda[];
  const eventos = filtro.size ? todos.filter((e) => filtro.has(e.tipo)) : todos;
  const dias = porDia(eventos);
  const semanas = semanasDelMes(mes);
  const [y, m] = mes.split("-").map(Number);
  const titulo = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
  const conteo = (t: string) => todos.filter((e) => e.tipo === t && isoMx(new Date(e.inicia)).startsWith(mes)).length;
  const url = (cambios: { mes?: string; tipos?: Set<string> }) => {
    const t = cambios.tipos ?? filtro;
    return `/panel/calendario?${new URLSearchParams({ mes: cambios.mes ?? mes, ...(t.size ? { tipos: [...t].join(",") } : {}) })}`;
  };
  const alternar = (t: string) => { const n = new Set(filtro); if (n.has(t)) n.delete(t); else n.add(t); return url({ tipos: n }); };
  const delMesConAlgo = semanas.flat().filter((d) => d.delMes && dias.has(d.fecha));

  return (
    <>
      <PanelTitle eyebrow="Calendario" title="Todo lo que viene">
        Funciones, ensayos, llamados, juntas, montajes, eventos, audiciones y showcases{access.isDirector ? " de todo DARF" : " de tus obras y de lo que manejas"}.
        {" "}Para tenerlo en Google, Apple u Outlook, saca tu liga en <Link href="/cuenta#mi-calendario" className="font-bold text-violeta-claro">Mi calendario DARF</Link>{access.isDirector ? ": en la cuenta maestra lleva todo esto." : "."}
      </PanelTitle>
      {error && <Notice>{error.message}</Notice>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Link href={url({ mes: moverMes(mes, -1) })} className={buttonGhost} aria-label="Mes anterior"><Icono nombre="flecha-izq" /></Link>
          <h2 className="titular min-w-40 text-center text-xl capitalize">{titulo}</h2>
          <Link href={url({ mes: moverMes(mes, 1) })} className={buttonGhost} aria-label="Mes siguiente"><Icono nombre="flecha-der" /></Link>
          {mes !== hoy.slice(0, 7) && <Link href={url({ mes: hoy.slice(0, 7) })} className="text-sm font-bold text-violeta-claro">Hoy</Link>}
        </div>
        <nav aria-label="Qué mostrar" className="flex flex-wrap gap-1.5 text-xs">
          {filtro.size > 0 && <Link href={url({ tipos: new Set() })} className="rounded-full border border-white/25 px-3 py-1 font-bold">Todo</Link>}
          {TIPOS_AGENDA.filter((t) => conteo(t.id) > 0 || filtro.has(t.id)).map((t) => (
            <Link key={t.id} href={alternar(t.id)} aria-pressed={filtro.has(t.id)}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1 font-bold ${filtro.has(t.id) ? "border-texto bg-white/10" : "border-white/15 text-texto-2"}`}>
              <span className="size-2 rounded-full" style={{ background: t.color }} />{t.label} <span className="text-texto-3">{conteo(t.id)}</span>
            </Link>
          ))}
        </nav>
      </div>

      {/* Compu: cuadrícula del mes. */}
      <div className="hidden overflow-hidden rounded-2xl border border-white/10 lg:block">
        <div className="grid grid-cols-7 border-b border-white/10 bg-white/[0.03] text-[11px] font-bold uppercase tracking-[0.14em] text-texto-3">
          {SEMANA.map((d) => <div key={d} className="px-2 py-2">{d}</div>)}
        </div>
        {semanas.map((s) => (
          <div key={s[0].fecha} className="grid grid-cols-7 border-b border-white/10 last:border-b-0">
            {s.map((d) => {
              const lista = dias.get(d.fecha) ?? [];
              return (
                <div key={d.fecha} className={`min-h-28 border-r border-white/10 p-1.5 last:border-r-0 ${d.delMes ? "" : "bg-black/20 opacity-50"}`}>
                  <p className={`mb-1 text-xs font-bold ${d.fecha === hoy ? "inline-grid size-6 place-items-center rounded-full bg-oro text-sala" : "text-texto-3"}`}>{Number(d.fecha.slice(8))}</p>
                  <ul className="flex flex-col gap-1">
                    {lista.slice(0, 4).map((e) => (
                      <li key={e.uid}>
                        <Link href={e.ruta} title={`${e.titulo}${e.lugar ? ` · ${e.lugar}` : ""}`}
                          className="block truncate rounded-md px-1.5 py-0.5 text-[11.5px] leading-snug hover:bg-white/10" style={{ borderLeft: `3px solid ${colorAgenda(e.tipo)}` }}>
                          <span className="text-texto-3">{HORA.format(new Date(e.inicia))}</span> {e.titulo}
                        </Link>
                      </li>
                    ))}
                    {lista.length > 4 && <li className="px-1.5 text-[11px] font-bold text-texto-3">y {lista.length - 4} más</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Celular (y la lista completa en compu): los días con algo. */}
      <section aria-label="Lista del mes" className="flex flex-col gap-3 lg:mt-2">
        <h3 className="hidden text-sm font-bold uppercase tracking-[0.14em] text-texto-3 lg:block">Lista del mes</h3>
        {delMesConAlgo.length === 0 && <p className="rounded-2xl border border-white/10 p-5 text-sm text-texto-2">Nada en este mes{filtro.size ? " con ese filtro" : ""}.</p>}
        {delMesConAlgo.map((d) => (
          <div key={d.fecha} className={`rounded-2xl border p-3 ${d.fecha === hoy ? "border-oro/60" : "border-white/10"}`}>
            <p className="mb-2 text-sm font-bold capitalize">{d.fecha === hoy ? "Hoy · " : ""}{DIA_LARGO.format(new Date(`${d.fecha}T12:00:00Z`))}</p>
            <ul className="flex flex-col divide-y divide-white/10">
              {(dias.get(d.fecha) ?? []).map((e) => (
                <li key={e.uid}>
                  <Link href={e.ruta} className="flex items-start gap-3 py-2 hover:text-violeta-claro">
                    <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: colorAgenda(e.tipo) }} />
                    <span className="w-16 shrink-0 text-sm text-texto-3">{HORA.format(new Date(e.inicia))}</span>
                    <span className="min-w-0 text-sm">
                      <b className="wrap-anywhere">{e.titulo}</b>
                      {(e.lugar || e.detalle) && <span className="block text-xs text-texto-3 wrap-anywhere">{[e.lugar, e.detalle].filter(Boolean).join(" · ")}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </>
  );
}
