import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import { chico, Dato, etiqueta, FaltaScript, pesos, resumenBtn, SelectorFuncion } from "@/components/ventas/comun";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { getPanelProduction } from "@/lib/panel-data";
import { listPerformances } from "@/lib/boleteria";
import { origenSitio } from "@/lib/site-origin";
import { ligaWhatsApp } from "@/lib/pago-rules";
import { contactosCobranza, ordenesVenta, planVenta } from "@/lib/ventas-plan";
import { datosOrden, liberarOrden, registrarContacto } from "@/lib/ventas-plan-actions";
import {
  cobranza, fechaCorta, fechaLarga, GRUPO_COBRANZA, grupoCobranza, hoyMx, llenarPlantilla, MEDIOS_CONTACTO, nombresCortos, RESULTADOS_CONTACTO, textoPlantilla,
} from "@/lib/ventas-plan-rules";
import { restoCodigo } from "@/lib/codigo-orden";

export const metadata: Metadata = { title: "Cobranza" };

const TONO = { vencido: "text-[#ff8fa3]", hoy: "text-aviso", pronto: "text-aviso", despues: "text-texto-2", sin_fecha: "text-texto-3" } as const;
const campo = `${input} py-2 text-sm`;
const fechaHora = (iso: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));

// Cobranza (0173): los apartados que faltan por pagar, del que vence antes al que vence después. Con un toque se
// manda el recordatorio por WhatsApp, se anota qué dijo, se cambia la fecha límite o se liberan los lugares.
export default async function Cobranza({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/cobranza">) {
  const { id } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/cobranza`);
  if (!can(access, id, "ventas.ver") && !can(access, id, "ventas.operar")) redirect(salidaBoletos(access, id, "boletos/cobranza"));
  const operar = can(access, id, "ventas.operar");
  const [{ ordenes, falta }, plan, funciones, obra, origen] = await Promise.all([ordenesVenta(id), planVenta(id), listPerformances(id), getPanelProduction(id), origenSitio()]);
  if (falta) return <FaltaScript />;
  const base = `/panel/producciones/${id}/boletos`;
  const funcion = typeof sp.funcion === "string" && funciones.some((f) => f.id === sp.funcion) ? sp.funcion : "";
  const hoy = hoyMx();
  const vistas = ordenes.filter((o) => !funcion || o.funcion === funcion);
  const grupos = cobranza(vistas, hoy);
  const apartados = grupos.flatMap((g) => g.ordenes);
  const contactos = await contactosCobranza(id, apartados.map((o) => o.id));
  const nombres = nombresCortos(funciones.map((f) => ({ id: f.id, starts_at: f.starts_at })));
  const ligaCuenta = `${origen}/cuenta`;
  const sinContacto = apartados.filter((o) => !o.contactos).length;

  return (
    <>
      <SelectorFuncion base={`${base}/cobranza`} funciones={funciones.filter((f) => !f.cancelada_at)} actual={funcion} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Dato titulo="Apartados por cobrar" valor={apartados.length} nota={`${apartados.reduce((s, o) => s + o.lugares, 0)} lugares`} tono={apartados.length ? "aviso" : "bien"} />
        <Dato titulo="Dinero por cobrar" valor={pesos(apartados.reduce((s, o) => s + o.total, 0))} nota={plan.config?.fecha_limite_pago ? `Fecha límite general: ${fechaLarga(plan.config.fecha_limite_pago)}` : "Sin fecha límite general (ponla en Configuración)"} />
        <Dato titulo="Sin contactar" valor={sinContacto} nota="Apartados a los que nadie les ha escrito" tono={sinContacto ? "mal" : undefined} />
      </div>

      {grupos.length === 0 && <Card><p className="text-texto-2">No hay apartados por cobrar{funcion ? " en esta función" : ""}. </p></Card>}

      {grupos.map((g) => (
        <Card key={g.grupo} className="p-0 md:p-0">
          <h2 className={`px-5 pt-5 text-lg font-black ${TONO[g.grupo]}`}>{GRUPO_COBRANZA[g.grupo]} <span className="text-sm font-bold text-texto-3">· {g.ordenes.length}</span></h2>
          <ul className="mt-2 divide-y divide-white/10">
            {g.ordenes.map((o) => {
              const clave = g.grupo === "hoy" || g.grupo === "vencido" ? "ultimo_aviso" : "recordatorio";
              const texto = llenarPlantilla(textoPlantilla(clave, plan.plantillas), {
                nombre: o.comprador.split(" ")[0], lugares: o.lugares, obra: obra?.nombre ?? "la obra", funcion: nombres.get(o.funcion), codigo: o.codigo,
                monto: pesos(o.total), fecha_limite: fechaLarga(o.limite), link: ligaCuenta, whatsapp: plan.config?.whatsapp ?? "",
              });
              const wa = ligaWhatsApp(o.telefono, texto);
              const hist = contactos.get(o.id) ?? [];
              const h = { pid: id, order: o.id };
              return (
                <li key={o.id} className="flex flex-col gap-2 px-5 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold">{o.comprador} <span className="ml-1 font-mono text-xs text-texto-3">{o.codigo}</span></p>
                      <p className="text-sm text-texto-2"><a href={`tel:${o.telefono}`} className="underline">{o.telefono}</a> · {nombres.get(o.funcion)} · {o.lugares} {o.lugares === 1 ? "lugar" : "lugares"}{o.detalle ? ` (${o.detalle})` : ""}</p>
                      <p className="text-xs text-texto-3">
                        {o.limite ? <span className={TONO[grupoCobranza(o.limite, hoy)]}>Fecha límite {fechaCorta(o.limite)}</span> : "Sin fecha límite"}
                        {o.vendedor && ` · vendió ${o.vendedor}`} · apartó {fechaHora(o.created_at)}
                      </p>
                      {o.nota && <p className="mt-1 text-xs text-texto-2">Nota: {o.nota}</p>}
                      {hist.length > 0 && (
                        <p className="mt-1 text-xs text-texto-3">
                          {hist.length} {hist.length === 1 ? "contacto" : "contactos"}; el último {fechaHora(hist[0].at)}: {RESULTADOS_CONTACTO.find(([v]) => v === hist[0].resultado)?.[1]}{hist[0].nota ? ` (${hist[0].nota})` : ""}
                        </p>
                      )}
                    </div>
                    <p className="text-lg font-black">{pesos(o.total)}</p>
                  </div>
                  <div className="flex flex-wrap items-start gap-2">
                    {wa && <a href={wa} target="_blank" rel="noreferrer" className={`${chico} border-transparent bg-[#22c55e] text-[#052e16]`}>{clave === "ultimo_aviso" ? "WhatsApp: último aviso" : "WhatsApp: recordar"}</a>}
                    <Link href={`${base}?codigo=${restoCodigo(o.codigo)}`} className={chico}>Aprobar pago</Link>
                    {operar && (
                      <>
                        <details>
                          <summary className={resumenBtn}>Anotar contacto</summary>
                          <div className="mt-2 w-full max-w-md rounded-xl bg-sala/60 p-3">
                            <ActionForm action={registrarContacto} hidden={h} submit="Anotar" submitClass={chico}>
                              <div className="grid grid-cols-2 gap-2">
                                <label className={etiqueta}>Cómo
                                  <select name="medio" className={campo} defaultValue="whatsapp">{MEDIOS_CONTACTO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                                </label>
                                <label className={etiqueta}>Qué dijo
                                  <select name="resultado" className={campo} defaultValue="recordatorio">{RESULTADOS_CONTACTO.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                                </label>
                              </div>
                              <label className={etiqueta}>Nota (opcional)<input name="nota" maxLength={300} className={campo} placeholder="Ej. paga el viernes en efectivo" /></label>
                            </ActionForm>
                          </div>
                        </details>
                        <details>
                          <summary className={resumenBtn}>Cambiar fecha límite</summary>
                          <div className="mt-2 w-full max-w-md rounded-xl bg-sala/60 p-3">
                            <ActionForm action={datosOrden} hidden={h} submit="Guardar fecha" submitClass={chico}>
                              <label className={etiqueta}>Fecha límite de esta orden
                                <input type="date" name="limite_pago" defaultValue={o.limite ?? ""} className={campo} />
                              </label>
                              <p className="text-[11px] text-texto-3">Es la fecha para cobrar. No cambia el vencimiento automático (si la obra lo tiene prendido).</p>
                            </ActionForm>
                          </div>
                        </details>
                        <details>
                          <summary className={resumenBtn}>Liberar lugares</summary>
                          <div className="mt-2 w-full max-w-md rounded-xl bg-sala/60 p-3">
                            <ActionForm action={liberarOrden} hidden={h} confirm={`¿Liberar los ${o.lugares} lugares de ${o.comprador}? Se cancelan y cualquiera los puede volver a apartar.`} submit="Liberar" submitClass={`${chico} border-carmin/60 text-[#ffd1d8]`}>
                              <label className={etiqueta}>Motivo<input name="motivo" maxLength={270} className={campo} placeholder="No se recibió el pago a tiempo" /></label>
                            </ActionForm>
                          </div>
                        </details>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
    </>
  );
}
