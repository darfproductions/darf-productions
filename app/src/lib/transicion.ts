import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigationType, type Location } from "react-router";

// Transiciones entre pantallas como en iPhone: al entrar a algo, la pantalla nueva llega desde la derecha y la
// anterior se recorre un poco a la izquierda; al regresar, al revés. Entre pestañas, un fundido corto.
// Usa View Transitions (WebKit 18+ y Android WebView 111+); sin soporte, o con "reducir movimiento", cambia directo.
// Devuelve la ubicación que se debe pintar (se cambia dentro de la transición).

type ConTransicion = Document & { startViewTransition?: (cb: () => void) => unknown };

// En iPhone, deslizar desde la orilla izquierda usa el gesto nativo de WKWebView (ya anima la pantalla anterior con
// su foto). Para no animar dos veces, el regreso solo se anima en la app cuando lo pide el botón de Volver.
let atrasConBoton = false;
export function marcarAtrasConBoton() { atrasConBoton = true; }

// Al regresar, la pantalla anterior aparece donde la dejaste (como en iPhone), no hasta arriba.
const scrollPorPantalla = new Map<string, number>();

export function useTransicion(pestanas: Set<string>): Location {
  const ubicacion = useLocation();
  const tipo = useNavigationType();
  const [vista, setVista] = useState(ubicacion);
  const previa = useRef(ubicacion);

  useEffect(() => {
    const antes = previa.current;
    if (ubicacion.key === antes.key) return;
    previa.current = ubicacion;
    scrollPorPantalla.set(antes.key, window.scrollY);
    const otraPantalla = ubicacion.pathname !== antes.pathname;
    const conBoton = atrasConBoton;
    atrasConBoton = false;
    const cambiar = () => {
      flushSync(() => setVista(ubicacion));
      if (!otraPantalla) return;
      const guardado = tipo === "POP" ? scrollPorPantalla.get(ubicacion.key) : undefined;
      window.scrollTo(0, guardado ?? 0);
      // Las pantallas que cargan datos crecen después; se vuelve a intentar cuando ya hay contenido.
      if (guardado) requestAnimationFrame(() => setTimeout(() => window.scrollTo(0, guardado), 120));
    };
    const doc = document as ConTransicion;
    const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const gestoNativo = tipo === "POP" && !conBoton && esIOS();
    if (tipo === "REPLACE" || quieto || gestoNativo || !doc.startViewTransition) return cambiar();
    const entrePestanas = pestanas.has(antes.pathname) && pestanas.has(ubicacion.pathname);
    document.documentElement.dataset.nav = entrePestanas ? "pestana" : tipo === "POP" ? "atras" : "adelante";
    doc.startViewTransition(cambiar);
  }, [ubicacion, tipo, pestanas]);

  return vista;
}

function esIOS(): boolean {
  const c = (window as unknown as { Capacitor?: { getPlatform?: () => string } }).Capacitor;
  return c?.getPlatform?.() === "ios";
}
