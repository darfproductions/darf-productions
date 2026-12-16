import type { IconoNombre } from "@/components/Icono";
import { activeNav, type GrupoTabs, type NavSection } from "./panel-nav";

// Menú lateral del panel nuevo (Diego 2026-12-15): un solo menú a la izquierda con la obra abierta y sus áreas,
// y abajo lo de la empresa. Las rutas no cambian; solo cambia cómo se llega a cada página.
// Funciones puras para poder probarlas (panel-shell-rules.test.ts).

/** Una página dentro de un área. `rutas`: las direcciones (relativas a la obra) que la marcan como abierta. */
export type PaginaMenu = { id: string; label: string; href: string; seccion: string; n: number; rutas: string[] };
export type AreaMenu = { id: string; label: string; icono: IconoNombre; href: string; n: number; paginas: PaginaMenu[] };

const AREA: Record<string, { label: string; icono: IconoNombre }> = {
  resumen: { label: "Inicio de la obra", icono: "mascaras" },
  gente: { label: "Gente", icono: "personas" },
  ensayos: { label: "Ensayos", icono: "calendario" },
  audiciones: { label: "Audiciones", icono: "estrella" },
  boletos: { label: "Ventas", icono: "boleto" },
  dia: { label: "Día de función", icono: "credencial" },
  publico: { label: "Página y difusión", icono: "megafono" },
  mas: { label: "Más de la obra", icono: "lista" },
};
const ETIQUETA_PAGINA: Record<string, string> = { resumen: "Inicio", "v-acceso": "Día de función" };

const liga = (base: string, path: string) => `${base}${path ? `/${path}` : ""}`;

/** Las áreas de una obra para el menú: cada pestaña de antes es un área. En Ventas, cada sección es una página
 *  (sus páginas internas salen arriba del contenido); "Acceso el día de la función" sale como área propia. */
export function areasDeObra(base: string, grupos: GrupoTabs[], conteo: Record<string, number>): AreaMenu[] {
  const cuenta = (ids: string[]) => ids.reduce((s, id) => s + (conteo[id] ?? 0), 0);
  const out: AreaMenu[] = [];
  for (const g of grupos) {
    if (g.id === "boletos") {
      const secciones = g.tabs.map((t) => {
        const items = t.items ?? [t];
        return {
          id: t.id, label: ETIQUETA_PAGINA[t.id] ?? t.label, href: liga(base, t.path), seccion: "",
          n: cuenta([t.id, ...items.map((i) => i.id)]), rutas: items.map((i) => i.path),
        };
      });
      const venta = secciones.filter((s) => s.id !== "v-acceso");
      const dia = secciones.find((s) => s.id === "v-acceso");
      if (venta.length) out.push({ id: "boletos", ...AREA.boletos, href: venta[0].href, n: venta.reduce((s, x) => s + x.n, 0), paginas: venta });
      if (dia) {
        const items = g.tabs.find((t) => t.id === "v-acceso")?.items ?? [];
        const paginas = items.map((i) => ({ id: i.id, label: i.label, href: liga(base, i.path), seccion: "", n: conteo[i.id] ?? 0, rutas: [i.path] }));
        out.push({ id: "dia", ...AREA.dia, href: dia.href, n: dia.n, paginas });
      }
      continue;
    }
    const conSeccion = g.tabs.length > 1;
    const paginas = g.tabs.flatMap((t) => (t.items ?? [t]).map((i) => ({
      id: i.id, label: ETIQUETA_PAGINA[i.id] ?? i.label, href: liga(base, i.path), seccion: conSeccion ? t.label : "", n: conteo[i.id] ?? 0, rutas: [i.path],
    })));
    const info = AREA[g.id] ?? { label: g.label, icono: "lista" as IconoNombre };
    out.push({ id: g.id, label: info.label, icono: info.icono, href: liga(base, g.path), n: paginas.reduce((s, p) => s + p.n, 0), paginas });
  }
  return out;
}

/** Qué área y qué página están abiertas (la ruta más larga que coincide; el Inicio solo exacto). */
export function areaAbierta(areas: AreaMenu[], sub: string): { area: string | null; pagina: string | null } {
  const limpio = sub.replace(/^\/+|\/+$/g, "");
  const coincide = (p: string) => (p === "" ? limpio === "" : limpio === p || limpio.startsWith(`${p}/`));
  let mejor: { area: string; pagina: string; largo: number } | null = null;
  for (const a of areas) for (const p of a.paginas) for (const r of p.rutas) {
    if (coincide(r) && (!mejor || r.length > mejor.largo)) mejor = { area: a.id, pagina: p.id, largo: r.length };
  }
  return mejor ? { area: mejor.area, pagina: mejor.pagina } : { area: null, pagina: null };
}

/** La obra abierta según la dirección (/panel/producciones/<id>/…), o null. */
export function obraDeRuta(pathname: string): string | null {
  const m = /^\/panel\/producciones\/([^/]+)/.exec(pathname);
  return m && m[1] !== "nueva" ? decodeURIComponent(m[1]) : null;
}

/** Lo de la empresa en el menú: las secciones generales del panel (menos Inicio), con su ícono. */
const EMPRESA: Record<string, { label: string; icono: IconoNombre }> = {
  obras: { label: "Obras y talleres", icono: "mascaras" },
  academy: { label: "DARF Academy", icono: "estrella" },
  pagos: { label: "Pagos por revisar", icono: "tarjeta" },
  personas: { label: "Personas", icono: "personas" },
  ventas: { label: "Ventas de todas las obras", icono: "boleto" },
  eventos: { label: "Eventos y showcases", icono: "estrella" },
  sitio: { label: "Sitio y marca", icono: "megafono" },
  nomina: { label: "Empleados y nómina", icono: "credencial" },
  honorarios: { label: "Honorarios", icono: "tarjeta" },
  ajustes: { label: "Ajustes", icono: "engrane" },
};
export type EmpresaMenu = { id: string; label: string; icono: IconoNombre; href: string; subs: { href: string; label: string }[]; activa: boolean; sub: string | null };

export function empresaMenu(menu: NavSection[], pathname: string, enObra: boolean): EmpresaMenu[] {
  const { section, sub } = activeNav(menu, pathname);
  return menu.filter((s) => s.id !== "hoy").map((s) => ({
    id: s.id, label: EMPRESA[s.id]?.label ?? s.label, icono: EMPRESA[s.id]?.icono ?? "lista", href: s.href, subs: s.subs.length > 1 ? s.subs : [],
    // Dentro de una obra no se marca "Obras y talleres": la obra ya está marcada arriba.
    activa: section?.id === s.id && !(enObra && s.id === "obras"), sub: sub?.href ?? null,
  }));
}
