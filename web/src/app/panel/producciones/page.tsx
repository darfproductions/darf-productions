import type { Metadata } from "next";
import Link from "next/link";
import { Card, EstadoChip, PanelTitle } from "@/components/panel/ui";
import { ActionForm } from "@/components/panel/ActionForm";
import { ETIQUETA_ESTADO } from "@/lib/home-rules";
import { listPanelProductions } from "@/lib/panel-data";
import { can, casa, myProductionIds } from "@/lib/panel-nav";
import { getHomeData } from "@/lib/productions";
import { elegir } from "@/lib/poster";
import { setFeatured } from "./actions";
import { requirePanel } from "@/lib/permissions";
import { kitMissing } from "@/lib/themes";
import { Icono } from "@/components/Icono";
import { textoMeses } from "@/lib/produccion-nueva-rules";

export const metadata: Metadata = { title: "Producciones" };

export default async function PanelProductions({ searchParams }: PageProps<"/panel/producciones">) {
  const borrada = (await searchParams).borrada === "1";
  const access = await requirePanel("/panel/producciones");
  const [obras, home] = await Promise.all([listPanelProductions(access.isDirector ? undefined : myProductionIds(access)), getHomeData()]);
  const estadoPub = new Map([...home.productions, ...home.academy].map((p) => [p.id, p.estadoPublico]));
  // Póster oficial (0093): con la destacada 16:9 o 4:3 limpia, la portada se ve con el póster.
  const conPoster = new Set([...home.productions, ...home.academy].filter((p) => elegir(p, "destacada")).map((p) => p.id));
  const portada = home.featured?.production ?? null;
  const destacada = obras.find((p) => p.destacada) ?? null;

  return (
    <>
      <PanelTitle eyebrow="Obras y talleres" title="Producciones">
        Cada obra tiene su espacio de trabajo: contenido, audiciones, elenco, funciones y permisos.
      </PanelTitle>
      {borrada && <p role="status" className="rounded-xl bg-exito/15 px-4 py-3 text-sm font-semibold text-exito">La obra se borró por completo.</p>}
      {casa(access, "casa.producciones") && (
        <Link href="/panel/producciones/nueva" className="self-start rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala">
          + Nueva producción o duplicar
        </Link>
      )}
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm">
          <b>Portada del sitio:</b> {portada ? portada.nombre : "—"}{" "}
          <span className="text-texto-3">{destacada ? "(destacada a mano)" : "(automático: la función más cercana en cartelera)"}</span>
        </p>
        {destacada && can(access, destacada.id, "obra.publicar") && (
          <ActionForm inline action={setFeatured} hidden={{ pid: "" }} submit="Volver a automático" submitClass="rounded-full border border-linea-2 px-3 py-1.5 text-xs font-bold" />
        )}
      </Card>
      <Card className="p-0 md:p-0">
        <ul className="divide-y divide-linea">
          {obras.map((p) => {
            const faltan = kitMissing(p).length;
            return (
              <li key={p.id} className="flex flex-col hover:bg-telon-2 sm:flex-row sm:items-center">
                <Link href={`/panel/producciones/${p.id}`} className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <p className="font-bold">{p.nombre}</p>
                    <p className="text-sm text-texto-3">
                      {[p.temporada && `Temporada ${p.temporada}`, textoMeses(p.tentativa_desde, p.tentativa_hasta), p.venue, p.on_sale ? "En venta" : null].filter(Boolean).join(" · ") || "Sin datos"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {p.asistente_paso != null && <span className="text-xs font-bold text-lila">Configuración: paso {p.asistente_paso} de 5</span>}
                    {p.estado === "borrador" && p.asistente_paso == null && <span className="text-xs font-bold uppercase tracking-[0.12em] text-lila">Proyecto</span>}
                    {faltan > 0 && <span className="text-xs font-bold text-aviso">Kit incompleto</span>}
                    {estadoPub.get(p.id) && <span className="text-xs font-bold uppercase tracking-[0.12em] text-texto-3">{ETIQUETA_ESTADO[estadoPub.get(p.id)!]}</span>}
                    <EstadoChip estado={p.estado} />
                  </div>
                </Link>
                {p.estado === "publicada" && can(access, p.id, "obra.publicar") && (
                <div className="flex flex-wrap items-center gap-3 px-5 pb-4 sm:shrink-0 sm:pb-0 sm:pl-0">
                {!conPoster.has(p.id) && (
                  <Link href={`/panel/producciones/${p.id}/pagina/imagen#poster`} className="text-xs text-texto-3 underline-offset-4 hover:underline" title="Sin póster oficial la portada usa la imagen de ambiente">
                    Sin póster destacado
                  </Link>
                )}
                {p.destacada
                    ? <span className="text-sm font-bold text-aviso" title="Destacada en la portada"><Icono nombre="estrella" /> En portada</span>
                    : <ActionForm inline action={setFeatured} hidden={{ pid: p.id }} submit={<><Icono nombre="estrella-vacia" /> Destacar en portada</>} submitClass="rounded-full border border-linea-2 px-3 py-1.5 text-xs font-bold" />}
                </div>
                )}
              </li>
            );
          })}
          {obras.length === 0 && <li className="px-5 py-4 text-texto-2">Aún no tienes obras asignadas.</li>}
        </ul>
      </Card>
    </>
  );
}
