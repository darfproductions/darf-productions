import type { Metadata } from "next";
import { PanelSubTabs } from "@/components/panel/PanelNav";
import { PanelShell, type ObraMenu } from "@/components/panel/PanelShell";
import { env } from "@/lib/env";
import { unreadCount } from "@/lib/notifications";
import { conteoPorPestana, totalPendientes } from "@/lib/panel-home-rules";
import { areasDeObra } from "@/lib/panel-shell-rules";
import { etiquetaTipo } from "@/lib/tipo-obra-rules";
import { BuscadorPanel } from "@/components/panel/BuscadorPanel";
import { listPanelProductions } from "@/lib/panel-data";
import type { Atajo } from "@/lib/panel-buscar-rules";
import { esCasa, myProductionIds, panelMenu, paginasDeGrupos, productionGroups } from "@/lib/panel-nav";
import { getPendientes } from "@/lib/panel-pendientes";
import { requirePanel } from "@/lib/permissions";

export const metadata: Metadata = { title: { default: "Panel", template: "%s · Panel DARF" } };

// Estructura del panel: menú lateral en computadora, plegable en celular.
// Cada página vuelve a revisar permisos; la base es la que decide al final.
export default async function PanelLayout({ children }: LayoutProps<"/panel">) {
  const access = await requirePanel();
  const menu = panelMenu(access);
  const [nuevas, pendientes, obras] = await Promise.all([unreadCount(), getPendientes(), listPanelProductions(access.isDirector ? undefined : myProductionIds(access))]);
  // Atajos del buscador (0085): secciones del menú y cada obra con sus pestañas permitidas.
  const atajos: Atajo[] = [
    ...menu.flatMap((s) => (s.subs.length ? s.subs : [{ href: s.href, label: s.label }]).map((x) => ({
      tipo: "seccion", titulo: x.label, detalle: s.label === x.label ? "Panel" : s.label, href: x.href, claves: `${s.label} ${x.label}`,
    }))),
    ...obras.flatMap((p) => [
      { tipo: "obra", titulo: p.nombre, detalle: "Resumen de la obra", href: `/panel/producciones/${p.id}`, claves: `${p.nombre} obra resumen` },
      ...paginasDeGrupos(productionGroups(access, p.id, p.estado === "archivada", p)).filter((t) => t.path).map((t) => ({
        tipo: "seccion", titulo: `${p.nombre} · ${t.label}`, detalle: t.grupo, href: `/panel/producciones/${p.id}/${t.path}`, claves: `${p.nombre} ${t.grupo} ${t.label}`,
      })),
    ]),
  ];
  const nombre = access.session.profile?.nombre || access.session.email;
  // Menú lateral (Diego 2026-12-15): cada obra con sus áreas y el número de pendientes de cada una.
  // Diego 2026-12-16: en el menú, de la obra más vieja a la más nueva (como en la app).
  const obrasMenu: ObraMenu[] = [...obras].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "")).flatMap((p) => {
    const concluida = p.estado === "archivada";
    const base = `/panel/producciones/${p.id}`;
    const areas = areasDeObra(base, productionGroups(access, p.id, concluida, p), conteoPorPestana(pendientes, p.id));
    return areas.length ? [{ id: p.id, nombre: p.nombre, estado: p.estado, tipo: etiquetaTipo(p), concluida, areas }] : [];
  });

  return (
    <PanelShell
      menu={menu}
      obras={obrasMenu}
      pendientes={totalPendientes(pendientes)}
      avisos={nuevas}
      nombre={nombre}
      rol={access.isDirector ? "Director" : esCasa(access) ? "Casa DARF" : ""}
      panel1Url={env.panel1Url || undefined}
      arriba={<BuscadorPanel atajos={atajos} />}
    >
      {/* En celular, las subpáginas de la sección de empresa abierta (en computadora ya están en el menú). */}
      <div className="contents lg:hidden print:hidden"><PanelSubTabs menu={menu} /></div>
      {children}
    </PanelShell>
  );
}
