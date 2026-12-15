"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { paginasDePestana, tabActiva, type GrupoTabs } from "@/lib/panel-nav";
import { NOMBRE_PAGINA } from "@/lib/tipo-obra-rules";
import { EncenderSeccion } from "./EncenderSeccion";

// Páginas del área abierta de la obra (panel nuevo 2026-12-15): las áreas están en el menú de la izquierda. En
// computadora solo queda, en Ventas, la fila con las páginas de la sección abierta (Órdenes: Órdenes · Taquilla ·
// Venta física). En celular también se ve la fila del área abierta, para cambiar de página sin abrir el menú.
export function ObraTabs({ base, grupos, conteo, pid, tipo }: { base: string; grupos: GrupoTabs[]; conteo: Record<string, number>; pid?: string; tipo?: string }) {
  const path = usePathname();
  const caja = useRef<HTMLDivElement>(null);
  // Si la pestaña abierta queda fuera de la vista (celular, o una fila larga), se desliza hasta ella; si ya se ve, no se mueve nada.
  useEffect(() => {
    caja.current?.querySelectorAll<HTMLElement>("[aria-current=page]").forEach((el) => {
      const nav = el.closest("nav");
      if (!nav || nav.scrollWidth <= nav.clientWidth) return;
      const r = el.getBoundingClientRect(), n = nav.getBoundingClientRect();
      if (r.left < n.left || r.right > n.right) nav.scrollLeft += r.left - n.left - (n.width - r.width) / 2;
    });
  }, [path]);
  const { grupo, tab, item } = tabActiva(grupos, path.startsWith(base) ? path.slice(base.length) : "");
  const abierto = grupos.find((g) => g.id === grupo) ?? null;
  const secciones = abierto ? paginasDePestana(abierto) : [];
  const paginaActiva = item ?? tab;
  const deTab = (t: GrupoTabs["tabs"][number]) => (conteo[t.id] ?? 0) + (t.items ?? []).reduce((s, i) => s + (conteo[i.id] ?? 0), 0);
  const liga = (p: string) => `${base}${p ? `/${p}` : ""}`;
  const num = (n: number) => (n ? <span className="ml-1.5 rounded-full bg-aviso px-1.5 py-0.5 text-[10px] font-bold text-sala" aria-label={`${n} pendientes`}>{n}</span> : null);
  const nPaginas = secciones.reduce((s, x) => s + x.paginas.length, 0);
  return (
    <div ref={caja} className="flex flex-col print:hidden">
      {/* 0173: Ventas tiene 10 secciones: una fila con las secciones y, abajo, las páginas de la sección abierta. */}
      {abierto && abierto.id === "boletos" && abierto.tabs.length > 1 && (
        <>
          <nav aria-label="Secciones de Ventas" className="-mx-1 flex lg:hidden items-center gap-1.5 overflow-x-auto pt-2.5 pb-1">
            {abierto.tabs.map((t) => (
              <Link
                key={t.id}
                href={liga(t.path)}
                aria-current={t.id === tab ? "page" : undefined}
                className={`flex shrink-0 items-center rounded-full border px-3 py-1.5 text-[13px] font-semibold ${t.id === tab ? "border-texto bg-texto text-sala" : "border-white/20 text-texto-2 hover:border-white/50"}`}
              >
                {t.label}{num(deTab(t))}
              </Link>
            ))}
          </nav>
          {(abierto.tabs.find((t) => t.id === tab)?.items?.length ?? 0) > 1 && (
            <nav aria-label="Páginas de la sección" className="-mx-1 flex items-center gap-1 overflow-x-auto py-1.5">
              {abierto.tabs.find((t) => t.id === tab)!.items!.map((p) => (
                <Link
                  key={p.id}
                  href={liga(p.path)}
                  aria-current={p.id === paginaActiva ? "page" : undefined}
                  className={`flex shrink-0 items-center border-b-2 px-2.5 py-1.5 text-[13px] font-semibold ${p.id === paginaActiva ? "border-violeta-claro text-texto" : "border-transparent text-texto-3 hover:text-texto"}`}
                >
                  {p.label}{num(conteo[p.id] ?? 0)}
                </Link>
              ))}
            </nav>
          )}
        </>
      )}
      {abierto && (abierto.id !== "boletos" || abierto.tabs.length === 1) && nPaginas > 1 && (
        <nav aria-label={abierto.label} className="-mx-1 flex lg:hidden items-center gap-1.5 overflow-x-auto py-2.5">
          {secciones.map((sec, k) => (
            <span key={sec.seccion || k} className={`flex shrink-0 items-center gap-1.5 ${k > 0 ? "ml-2 border-l border-white/15 pl-3" : ""}`}>
              {sec.seccion && <span className="mr-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-texto-3">{sec.seccion}</span>}
              {sec.paginas.map((p) => (
                <Link
                  key={p.id}
                  href={liga(p.path)}
                  aria-current={p.id === paginaActiva ? "page" : undefined}
                  className={`flex shrink-0 items-center rounded-full border px-3 py-1.5 text-[13px] font-semibold ${p.id === paginaActiva ? "border-texto bg-texto text-sala" : "border-white/20 text-texto-2 hover:border-white/50"}`}
                >
                  {p.label}{num(conteo[p.id] ?? 0)}
                </Link>
              ))}
            </span>
          ))}
        </nav>
      )}
      {/* 0155: en lo que no aplica al tipo, se puede encender para esta obra. */}
      {pid && tipo && tab === "sec-no-aplica" && item && NOMBRE_PAGINA[item] && (
        <EncenderSeccion key={item} pid={pid} seccion={item} nombre={NOMBRE_PAGINA[item]} tipo={tipo} />
      )}
    </div>
  );
}
