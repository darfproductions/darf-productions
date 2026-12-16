/**
 * Botón «Volver» (Diego 2026-12-16): regresa a la página anterior del sitio cuando la hay en esta
 * pestaña; si se entró directo (liga, WhatsApp, buscador), va a una ruta fija.
 *
 * El sitio lleva su propia pila de rutas por pestaña (sessionStorage). Solo cuenta la ruta, sin
 * ?filtros: cambiar de mes o de pestaña dentro de una página no apila pantallas.
 */

export const MAX_PILA = 50;

/** Tipo de carga completa del navegador (performance navigation). */
export type TipoCarga = "navigate" | "reload" | "back_forward" | "prerender";

/** Ruta sin ?consulta ni #ancla, para comparar. */
export function soloRuta(url: string): string {
  const r = url.split(/[?#]/)[0] || "/";
  return r.length > 1 && r.endsWith("/") ? r.slice(0, -1) : r;
}

function recortar(pila: string[]): string[] {
  return pila.length > MAX_PILA ? pila.slice(pila.length - MAX_PILA) : pila;
}

/** Cambio de página dentro del sitio (sin recargar). */
export function registrarNavegacion(pila: string[], ruta: string): string[] {
  if (pila.at(-1) === ruta) return pila;
  if (pila.at(-2) === ruta) return pila.slice(0, -1); // fue «atrás»
  return recortar([...pila, ruta]);
}

/** Carga completa de la página (primera vez, recarga, liga externa). */
export function registrarCarga(pila: string[], ruta: string, tipo: TipoCarga, vieneDelSitio: boolean): string[] {
  if (tipo === "reload" || tipo === "back_forward") {
    const i = pila.lastIndexOf(ruta);
    if (i >= 0) return pila.slice(0, i + 1);
  }
  if (vieneDelSitio && pila.length > 0) return registrarNavegacion(pila, ruta);
  return [ruta];
}

/** Página anterior del sitio, solo si la pila ya registró la actual. */
export function paginaAnterior(pila: string[], actual: string): string | null {
  return pila.at(-1) === soloRuta(actual) ? (pila.at(-2) ?? null) : null;
}

/** Lee la pila guardada sin confiar en su forma. */
export function leerPila(crudo: string | null): string[] {
  try {
    const v: unknown = JSON.parse(crudo ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
