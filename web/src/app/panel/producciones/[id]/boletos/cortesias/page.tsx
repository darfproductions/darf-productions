import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import { chico, Dato, etiqueta, FaltaScript, SelectorFuncion } from "@/components/ventas/comun";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { listPerformances, ventasActores } from "@/lib/boleteria";
import { cortesiasSolicitudes, ordenesVenta, tableroVentas } from "@/lib/ventas-plan";
import { decidirCortesia, entregarCortesia, pedirCortesia } from "@/lib/ventas-plan-actions";
import { cortesiasLibres, MOTIVOS_CORTESIA, nombresCortos } from "@/lib/ventas-plan-rules";
import { PREFIJO_ORDEN, restoCodigo } from "@/lib/codigo-orden";

export const metadata: Metadata = { title: "Cortesías" };

const campo = `${input} py-2 text-sm`;
const ESTADO = { pendiente: ["Por aprobar", "bg-aviso/15 text-aviso"], aprobada: ["Aprobada: falta entregarla", "bg-violeta-claro/15 text-violeta-claro"], entregada: ["Entregada", "bg-exito/15 text-exito"], rechazada: ["Rechazada", "bg-white/10 text-texto-3"] } as const;
const fecha = (iso: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone: "America/Mexico_City" }).format(new Date(iso)).replace(".", "");

// Cortesías (0173): se piden, alguien con "Aprobar cortesías" las aprueba (pasarse del tope solo el Director), se
// hacen en Taquilla como cortesía y se ligan aquí con su código. Así se sabe a quién y por qué se regaló cada lugar.
export default async function Cortesias({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/cortesias">) {
  const { id } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/cortesias`);
  const aprueba = can(access, id, "cortesias.aprobar");
  const pide = aprueba || can(access, id, "ventas.operar");
  if (!pide && !can(access, id, "ventas.ver")) redirect(salidaBoletos(access, id, "boletos/cortesias"));
  const [{ t, falta }, solicitudes, { ordenes }, funciones, actores] = await Promise.all([tableroVentas(id), cortesiasSolicitudes(id), ordenesVenta(id), listPerformances(id), ventasActores(id)]);
  if (falta || !t) return <FaltaScript />;
  const base = `/panel/producciones/${id}/boletos`;
  const funcion = typeof sp.funcion === "string" && funciones.some((f) => f.id === sp.funcion) ? sp.funcion : "";
  const nombres = nombresCortos(funciones.map((f) => ({ id: f.id, starts_at: f.starts_at })));
  const tope = t.config?.cortesias_tope ?? null;
  const libres = cortesiasLibres(tope, t.cortesias_usadas);
  const sols = solicitudes.filter((s) => !funcion || s.performance_id === funcion);
  const entregadas = ordenes.filter((o) => o.estado === "cortesia" && (!funcion || o.funcion === funcion));
  const ligadas = new Set(solicitudes.map((s) => s.order_id).filter(Boolean));
  const vivas = funciones.filter((f) => !f.cancelada_at);

  return (
    <>
      <SelectorFuncion base={`${base}/cortesias`} funciones={vivas} actual={funcion} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Dato titulo="Cortesías usadas" valor={t.cortesias_usadas} nota={tope != null ? `de un tope de ${tope}` : "Sin tope (ponlo en Configuración)"} />
        <Dato titulo="Quedan del tope" valor={libres ?? "Sin tope"} tono={libres === 0 ? "mal" : libres != null && libres <= 5 ? "aviso" : "bien"} nota={libres === 0 ? "Solo el Director puede aprobar más" : undefined} />
        <Dato titulo="Por aprobar" valor={t.cortesias_por_aprobar} tono={t.cortesias_por_aprobar ? "aviso" : undefined} />
      </div>

      {pide && (
        <Card>
          <details>
            <summary className="cursor-pointer list-none text-lg font-black [&::-webkit-details-marker]:hidden">+ Pedir una cortesía</summary>
            <div className="mt-3 max-w-xl">
              <ActionForm action={pedirCortesia} hidden={{ pid: id }} submit="Pedir cortesía">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={etiqueta}>Para quién<input name="para" required maxLength={120} className={campo} placeholder="Nombre de la persona o medio" /></label>
                  <label className={etiqueta}>Motivo
                    <select name="motivo" className={campo} defaultValue="invitado">{MOTIVOS_CORTESIA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  </label>
                  <label className={etiqueta}>Cuántos lugares<input name="lugares" type="number" min={1} max={50} defaultValue={2} className={campo} /></label>
                  <label className={etiqueta}>Función
                    <select name="performance_id" className={campo} defaultValue={funcion}>
                      <option value="">La que elija</option>
                      {vivas.map((f) => <option key={f.id} value={f.id}>{nombres.get(f.id)}</option>)}
                    </select>
                  </label>
                  <label className={etiqueta}>Quién la pide<input name="pidio" maxLength={80} className={campo} placeholder="Ej. Emiliano (alianzas)" /></label>
                  <label className={etiqueta}>Nota<input name="nota" maxLength={300} className={campo} placeholder="Opcional" /></label>
                </div>
              </ActionForm>
            </div>
          </details>
        </Card>
      )}

      <Card className="p-0 md:p-0">
        <h2 className="titular px-5 pt-5 text-xl">Solicitudes</h2>
        <ul className="mt-2 divide-y divide-white/10">
          {sols.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 px-5 py-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{s.para} <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${ESTADO[s.estado][1]}`}>{ESTADO[s.estado][0]}</span></p>
                  <p className="text-sm text-texto-2">{s.lugares} {s.lugares === 1 ? "lugar" : "lugares"} · {MOTIVOS_CORTESIA.find(([v]) => v === s.motivo)?.[1]}{s.performance_id ? ` · ${nombres.get(s.performance_id)}` : ""}</p>
                  <p className="text-xs text-texto-3">
                    Pedida el {fecha(s.created_at)}{s.pidio ? ` por ${s.pidio}` : ""}
                    {s.aprobada_por && ` · ${s.estado === "rechazada" ? "rechazó" : "aprobó"} ${actores.get(s.aprobada_por) ?? "equipo"}`}
                    {s.nota && ` · ${s.nota}`}
                  </p>
                </div>
              </div>
              {s.estado === "pendiente" && aprueba && (
                <div className="flex flex-wrap gap-2">
                  <ActionForm inline action={decidirCortesia} hidden={{ pid: id, id: s.id, decision: "aprobar" }} submit="Aprobar" submitClass={`${chico} border-transparent bg-[#22c55e] text-[#052e16]`}
                    confirm={libres != null && s.lugares > libres ? `Esta cortesía pasa el tope (${tope}). Solo el Director la puede aprobar. ¿Seguir?` : undefined} />
                  <ActionForm inline action={decidirCortesia} hidden={{ pid: id, id: s.id, decision: "rechazar" }} submit="Rechazar" submitClass={chico} confirm={`¿Rechazar la cortesía para ${s.para}?`} />
                </div>
              )}
              {s.estado === "aprobada" && pide && (
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`${base}/taquilla${s.performance_id ? `?funcion=${s.performance_id}` : ""}`} className={chico}>Hacerla en Taquilla</Link>
                  <ActionForm inline action={entregarCortesia} hidden={{ pid: id, id: s.id }} submit="Ligar orden" submitClass={chico}>
                    <label className="flex items-center overflow-hidden rounded-lg bg-sala text-sm">
                      <span className="select-none py-2 pl-3 font-mono font-bold text-texto-3" aria-hidden="true">{PREFIJO_ORDEN}</span>
                      <input name="codigo" aria-label="Código de la orden de cortesía" placeholder="A1B2C3" autoCapitalize="characters" className="w-28 bg-transparent py-2 pr-3 font-mono uppercase" />
                    </label>
                  </ActionForm>
                </div>
              )}
            </li>
          ))}
          {sols.length === 0 && <li className="px-5 py-4 text-sm text-texto-2">No hay solicitudes de cortesía.</li>}
        </ul>
      </Card>

      <Card className="p-0 md:p-0">
        <h2 className="titular px-5 pt-5 text-xl">Órdenes de cortesía</h2>
        <p className="px-5 text-xs text-texto-3">Todas las órdenes marcadas como cortesía (también las de antes de las solicitudes).</p>
        <ul className="mt-2 divide-y divide-white/10">
          {entregadas.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
              <span><b>{o.comprador}</b> · {o.lugares} {o.lugares === 1 ? "lugar" : "lugares"} · {nombres.get(o.funcion)}{o.nota ? ` · ${o.nota}` : ""}</span>
              <span className="flex items-center gap-2">
                {!ligadas.has(o.id) && <span className="text-xs text-texto-3">sin solicitud</span>}
                <Link href={`${base}?codigo=${restoCodigo(o.codigo)}`} className="font-mono text-xs text-violeta-claro">{o.codigo}</Link>
              </span>
            </li>
          ))}
          {entregadas.length === 0 && <li className="px-5 py-3 text-sm text-texto-2">Aún no hay órdenes de cortesía.</li>}
        </ul>
      </Card>
    </>
  );
}
