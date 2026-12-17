import { Capacitor } from "@capacitor/core";
import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { DarfNativo } from "~/lib/nativo";

// Liquid Glass nativo (iPhone con iOS 26). Las pantallas son web; los controles que FLOTAN encima (pestañas, barra de
// arriba, botón de compra…) se dibujan en nativo con el vidrio de iOS en el mismo lugar que el control web, que se
// queda invisible (para que el diseño no se mueva). Cada toque regresa aquí. Sin iOS 26 (o en Android) no pasa nada:
// se ve el control web de siempre.
//
// Lo que se desplaza con la página (tarjetas, listas) sigue en web: el vidrio nativo no puede ir debajo del contenido.

const iosMayor = (): number => {
  const m = /OS (\d+)_/.exec(navigator.userAgent);
  return m ? Number(m[1]) : 0;
};
/** ¿Se usa el vidrio nativo? Solo iPhone/iPad con iOS 26 o más nuevo. */
export const VIDRIO = Capacitor.getPlatform() === "ios" && Capacitor.isPluginAvailable("DarfNativo") && iosMayor() >= 26;

type Base = { id: string; visible?: boolean; etiqueta?: string };
export type Pieza = Base & (
  | { tipo: "pestanas"; items: { texto: string; simbolo: string }[]; activa: number }
  | { tipo: "boton"; simbolo: string }
  | { tipo: "pildora"; texto: string; detalle?: string; simbolo?: string; tinte?: string }
  | { tipo: "barra"; texto: string; simbolo?: string }
);
type Registro = { pieza: Pieza; el: HTMLElement; toque: (indice: number) => void };

const registro = new Map<string, Registro>();
let pendiente = false;
let ultimo = "";
let escuchando = false;

/** Si algo que se abrió encima (una hoja, un visor) tapa la pieza, la pieza se esconde. */
function tapada(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  let n: Element | null = document.elementFromPoint(x, y);
  while (n && n !== document.body) {
    if (n === el || el.contains(n)) return false;
    const cs = getComputedStyle(n);
    if ((cs.position === "fixed" || cs.position === "absolute") && Number(cs.zIndex) > 20) return true;
    n = n.parentElement;
  }
  return false;
}

function enviar() {
  pendiente = false;
  const oscuro = document.documentElement.dataset.modo !== "dia";
  const piezas = [...registro.values()].filter((x) => x.el.isConnected).map(({ pieza, el }) => {
    const r = el.getBoundingClientRect();
    const visible = (pieza.visible ?? true) && r.width > 0 && !tapada(el);
    return { ...pieza, x: r.left, y: r.top, w: r.width, h: r.height, visible };
  });
  const datos = JSON.stringify({ piezas, oscuro });
  if (datos === ultimo) return;
  ultimo = datos;
  void DarfNativo.vidrio({ piezas, oscuro }).catch(() => {});
}

/** Junta los cambios de un cuadro y los manda de una vez. */
export function refrescarVidrio() {
  if (!VIDRIO || pendiente) return;
  pendiente = true;
  requestAnimationFrame(enviar);
}

function escuchar() {
  if (escuchando) return;
  escuchando = true;
  void DarfNativo.addListener("vidrioToque", ({ id, indice }) => registro.get(id)?.toque(indice));
  // Cambios de tamaño, de modo día/noche y hojas que se abren encima: se vuelve a medir.
  window.addEventListener("resize", refrescarVidrio);
  new MutationObserver(refrescarVidrio).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "aria-hidden"] });
  new MutationObserver(refrescarVidrio).observe(document.documentElement, { attributes: true, attributeFilter: ["data-modo"] });
}

/**
 * Hace nativa una pieza flotante: `ref` es el control web (se mide y se vuelve invisible). `pieza` puede cambiar
 * (pestaña activa, título, visible); `toque` recibe el índice tocado (pestañas) o 0.
 * Regresa VIDRIO para que el control sepa si se ve el web o el nativo.
 */
export function useVidrio(ref: RefObject<HTMLElement | null>, pieza: Pieza | null, toque: (indice: number) => void): boolean {
  const alToque = useRef(toque);
  alToque.current = toque;
  const firma = JSON.stringify(pieza);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!VIDRIO || !el || !pieza) return;
    escuchar();
    registro.set(pieza.id, { pieza, el, toque: (i) => alToque.current(i) });
    el.style.visibility = "hidden";
    refrescarVidrio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firma]);
  useEffect(() => {
    const el = ref.current;
    const id = pieza?.id;
    if (!VIDRIO || !el || !id) return;
    const ro = new ResizeObserver(refrescarVidrio);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (registro.get(id)?.el === el) registro.delete(id);
      el.style.visibility = "";
      refrescarVidrio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieza?.id]);
  return VIDRIO;
}

/** Un color CSS cualquiera ("#e5445a", "rgb(…)", "hsl(…)") a "#rrggbb" para iOS; vacío o raro, undefined. */
export function aHex(color: string): string | undefined {
  const c = color.trim();
  if (!c) return undefined;
  if (/^#[0-9a-f]{6}$/i.test(c)) return c;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return undefined;
  ctx.fillStyle = "#000000";
  ctx.fillStyle = c;
  const v = String(ctx.fillStyle);
  return /^#[0-9a-f]{6}$/i.test(v) ? v : undefined;
}

/**
 * Elegir una opción con el menú del sistema en iPhone (con vidrio en iOS 26). Regresa el índice, -1 si se canceló,
 * o null si no hay menú nativo (Android o web): entonces la pantalla muestra su hoja de siempre.
 */
export async function elegirNativo(titulo: string, opciones: string[], actual = -1): Promise<number | null> {
  if (Capacitor.getPlatform() !== "ios" || !Capacitor.isPluginAvailable("DarfNativo")) return null;
  try { return (await DarfNativo.menu({ titulo, opciones, actual })).indice; } catch { return null; }
}
