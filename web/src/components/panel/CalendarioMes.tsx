import Link from "next/link";
import { Icono } from "@/components/Icono";
import { botonIcono, recuadro } from "@/components/panel/ui";
import { TIPOS_AGENDA, colorAgenda, moverMes, porDia, semanasDelMes, type EventoAgenda } from "@/lib/agenda-rules";
import { isoMx, mayus } from "@/lib/dates";

const HORA = new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" });
const HORA_24 = new Intl.DateTimeFormat("es-MX", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Mexico_City" });
const DIA_LARGO = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

// Calendario del panel (0177): en compu, el mes en cuadrícula; en el celular, la lista de los días con algo.
export function CalendarioMes({ todos, mes, hoy, filtro, base = "/panel/calendario" }: { todos: EventoAgenda[]; mes: string; hoy: string; filtro: Set<string>; base?: string }) {
  const eventos = filtro.size ? todos.filter((e) => filtro.has(e.tipo)) : todos;
  const dias = porDia(eventos);
  const semanas = semanasDelMes(mes);
  const [y, m] = mes.split("-").map(Number);
  const titulo = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15)));
  const conteo = (t: string) => todos.filter((e) => e.tipo === t && isoMx(new Date(e.inicia)).startsWith(mes)).length;
  const url = (cambios: { mes?: string; tipos?: Set<string> }) => {
    const t = cambios.tipos ?? filtro;
    return `${base}?${new URLSearchParams({ mes: cambios.mes ?? mes, ...(t.size ? { tipos: [...t].join(",") } : {}) })}`;
  };
  const alternar = (t: string) => { const n = new Set(filtro); if (n.has(t)) n.delete(t); else n.add(t); return url({ tipos: n }); };
  const delMesConAlgo = semanas.flat().filter((d) => d.delMes && dias.has(d.fecha));
  // En el celular, el mes actual empieza en hoy; lo que ya pasó queda plegado.
  const pasados = delMesConAlgo.filter((d) => d.fecha < hoy);
  const proximos = delMesConAlgo.filter((d) => d.fecha >= hoy);

  const tarjetaDia = (d: { fecha: string }) => {
          const esHoy = d.fecha === hoy;
          return (
            <div key={d.fecha} className={`${recuadro} overflow-hidden ${esHoy ? "border-oro/50" : ""}`}>
              <p className={`flex items-center gap-2 border-b border-linea px-4 py-2.5 text-[13px] font-bold ${esHoy ? "bg-oro/[0.07] text-oro-claro" : "text-texto-2"}`}>
                {esHoy && <span className="rounded-full bg-oro px-2 py-px text-[10.5px] font-extrabold uppercase tracking-[0.1em] text-sala">Hoy</span>}
                {mayus(DIA_LARGO.format(new Date(`${d.fecha}T12:00:00Z`)))}
              </p>
              <ul className="flex flex-col divide-y divide-linea">
                {(dias.get(d.fecha) ?? []).map((e) => (
                  <li key={e.uid}>
                    <Link href={e.ruta} className="grid grid-cols-[76px_minmax(0,1fr)] gap-2 px-4 py-3 active:bg-telon-2">
                      <span className="whitespace-nowrap pt-px text-[12.5px] tabular-nums text-texto-3">{HORA.format(new Date(e.inicia))}</span>
                      <span className="min-w-0">
                        <span className="flex items-start gap-2">
                          <span className="mt-[7px] size-2 shrink-0 rounded-full" style={{ background: colorAgenda(e.tipo) }} />
                          <b className="text-[14px] leading-snug wrap-anywhere">{e.titulo}</b>
                        </span>
                        {(e.lugar || e.detalle) && <span className="mt-0.5 block pl-4 text-[12.5px] text-texto-3 wrap-anywhere">{[e.lugar, e.detalle].filter(Boolean).join(" · ")}</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
  };

  const pillTipo = (activo: boolean) => `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-[12.5px] font-bold transition ${activo ? "border-texto/70 bg-telon-2 text-texto" : "border-linea bg-telon text-texto-2 hover:border-linea-2 hover:text-texto"}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <Link href={url({ mes: moverMes(mes, -1) })} className={botonIcono} aria-label="Mes anterior"><Icono nombre="flecha-izq" /></Link>
          <h2 className="min-w-0 whitespace-nowrap text-lg font-extrabold tracking-tight md:text-xl">{mayus(titulo)}</h2>
          <Link href={url({ mes: moverMes(mes, 1) })} className={botonIcono} aria-label="Mes siguiente"><Icono nombre="flecha-der" /></Link>
          {mes !== hoy.slice(0, 7) && <Link href={url({ mes: hoy.slice(0, 7) })} className="rounded-full border border-linea-2 px-3 py-1.5 text-[12.5px] font-bold text-texto-2 hover:text-texto">Hoy</Link>}
        </div>
        {/* En el celular, una sola fila que se desliza; en compu, se acomodan solos. */}
        <nav aria-label="Qué mostrar" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {filtro.size > 0 && <Link href={url({ tipos: new Set() })} className={pillTipo(false)}>Todo</Link>}
          {TIPOS_AGENDA.filter((t) => conteo(t.id) > 0 || filtro.has(t.id)).map((t) => (
            <Link key={t.id} href={alternar(t.id)} aria-pressed={filtro.has(t.id)} className={pillTipo(filtro.has(t.id))}>
              <span className="size-2 rounded-full" style={{ background: t.color }} />{t.label}<span className="font-semibold text-texto-3">{conteo(t.id)}</span>
            </Link>
          ))}
        </nav>
      </div>

      {/* Compu: cuadrícula del mes. */}
      <div className={`${recuadro} hidden overflow-hidden lg:block`}>
        <div className="grid grid-cols-7 border-b border-linea bg-telon-2/60 text-[11px] font-bold uppercase tracking-[0.14em] text-texto-3">
          {SEMANA.map((d) => <div key={d} className="px-3 py-2.5">{d}</div>)}
        </div>
        {semanas.map((s) => (
          <div key={s[0].fecha} className="grid grid-cols-7 border-b border-linea last:border-b-0">
            {s.map((d) => {
              const lista = dias.get(d.fecha) ?? [];
              const esHoy = d.fecha === hoy;
              return (
                <div key={d.fecha} className={`flex min-h-[124px] flex-col gap-1.5 border-r border-linea p-2 last:border-r-0 ${!d.delMes ? "bg-sala/50" : esHoy ? "bg-oro/[0.05]" : ""}`}>
                  <span className={`grid size-6 place-items-center rounded-full text-[12px] font-bold ${esHoy ? "bg-oro text-sala" : d.delMes ? "text-texto-2" : "text-texto-3/50"}`}>{Number(d.fecha.slice(8))}</span>
                  <ul className={`flex flex-col gap-1 ${d.delMes ? "" : "opacity-50"}`}>
                    {lista.slice(0, 3).map((e) => (
                      <li key={e.uid}>
                        <Link href={e.ruta} title={`${HORA.format(new Date(e.inicia))} · ${e.titulo}${e.lugar ? ` · ${e.lugar}` : ""}`}
                          className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[11.5px] leading-tight text-texto transition hover:brightness-125"
                          style={{ background: `${colorAgenda(e.tipo)}1a` }}>
                          <span className="size-1.5 shrink-0 rounded-full" style={{ background: colorAgenda(e.tipo) }} />
                          <span className="shrink-0 tabular-nums text-texto-3">{HORA_24.format(new Date(e.inicia))}</span>
                          <span className="truncate font-semibold">{e.titulo}</span>
                        </Link>
                      </li>
                    ))}
                    {lista.length > 3 && <li className="px-1.5 text-[11px] font-bold text-texto-3">+{lista.length - 3} más</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* Celular: los días con algo, uno debajo del otro. */}
      <section aria-label="Lista del mes" className="flex flex-col gap-2.5 lg:hidden">
        {delMesConAlgo.length === 0 && <p className={`${recuadro} p-5 text-sm text-texto-2`}>Nada en este mes{filtro.size ? " con ese filtro" : ""}.</p>}
        {pasados.length > 0 && (
          <details className="group">
            <summary className="flex cursor-pointer list-none items-center justify-between rounded-[18px] border border-dashed border-linea-2 px-4 py-3 text-[13px] font-bold text-texto-2">
              Días anteriores ({pasados.length})
              <span className="transition group-open:rotate-180"><Icono nombre="chevron-abajo" /></span>
            </summary>
            <div className="mt-2.5 flex flex-col gap-2.5">{pasados.map(tarjetaDia)}</div>
          </details>
        )}
        {proximos.map(tarjetaDia)}
      </section>
    </div>
  );
}
