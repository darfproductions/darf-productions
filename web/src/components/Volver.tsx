"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import { Icono } from "@/components/Icono";
import { leerPila, paginaAnterior, registrarCarga, registrarNavegacion, soloRuta, type TipoCarga } from "@/lib/historial-rules";

const CLAVE = "darf-historial";
const EVENTO = "darf-historial";

function pila(): string[] {
  try { return leerPila(sessionStorage.getItem(CLAVE)); } catch { return []; }
}

function guardar(p: string[]) {
  try { sessionStorage.setItem(CLAVE, JSON.stringify(p)); } catch { /* modo privado: sin pila */ }
  window.dispatchEvent(new Event(EVENTO));
}

/** Página anterior del sitio en esta pestaña (null si se entró directo). */
export function anteriorDelSitio(): string | null {
  return paginaAnterior(pila(), window.location.pathname);
}

// Se reinicia en cada carga completa de la página (no en los cambios de página dentro del sitio).
let cargaAnotada = false;

/** Va en el layout raíz: anota cada página que se abre en esta pestaña. */
export function HistorialSitio() {
  const ruta = soloRuta(usePathname() ?? "/");
  useEffect(() => {
    if (cargaAnotada) {
      guardar(registrarNavegacion(pila(), ruta));
      return;
    }
    // Primera página de esta carga completa.
    cargaAnotada = true;
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    const tipo = (nav?.type ?? "navigate") as TipoCarga;
    let vieneDelSitio = false;
    try { vieneDelSitio = !!document.referrer && new URL(document.referrer).origin === window.location.origin; } catch { /* sin referrer */ }
    guardar(registrarCarga(pila(), ruta, tipo, vieneDelSitio));
  }, [ruta]);
  // Atrás/adelante del navegador que restaura la página de memoria (sin recargar).
  useEffect(() => {
    const restaurada = (e: PageTransitionEvent) => {
      if (e.persisted) guardar(registrarCarga(pila(), soloRuta(window.location.pathname), "back_forward", true));
    };
    window.addEventListener("pageshow", restaurada);
    return () => window.removeEventListener("pageshow", restaurada);
  }, []);
  return null;
}

function suscribir(cb: () => void) {
  window.addEventListener(EVENTO, cb);
  return () => window.removeEventListener(EVENTO, cb);
}

/** ¿Hay página anterior del sitio? (se actualiza cuando HistorialSitio anota la actual). */
export function useAnteriorDelSitio(): string | null {
  return useSyncExternalStore(suscribir, anteriorDelSitio, () => null);
}

/**
 * Liga «Volver»: regresa a la página anterior del sitio si la hay; si se entró directo, va a
 * `href`. Si la anterior no es `href`, el texto dice solo «Volver» para no confundir.
 */
export function Volver({ href, className = "text-sm font-bold text-violeta-claro", children }: { href: string; className?: string; children: React.ReactNode }) {
  const router = useRouter();
  const anterior = useAnteriorDelSitio();
  const texto = anterior && anterior !== soloRuta(href) ? "Volver" : children;
  return (
    <Link href={href} className={className}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // abrir en otra pestaña
        if (anteriorDelSitio()) { e.preventDefault(); router.back(); }
      }}>
      <Icono nombre="flecha-izq" /> {texto}
    </Link>
  );
}
