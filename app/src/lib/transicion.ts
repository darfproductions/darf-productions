import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useLocation, useNavigationType, type Location } from "react-router";

// Transiciones entre pantallas como en iPhone: al entrar a algo, la pantalla nueva llega desde la derecha y la
// anterior se recorre un poco a la izquierda; al regresar, al revés. Entre pestañas, un fundido corto.
// Usa View Transitions (WebKit 18+ y Android WebView 111+); sin soporte, o con "reducir movimiento", cambia directo.
// Devuelve la ubicación que se debe pintar (se cambia dentro de la transición).

type ConTransicion = Document & { startViewTransition?: (cb: () => void) => unknown };

export function useTransicion(pestanas: Set<string>): Location {
  const ubicacion = useLocation();
  const tipo = useNavigationType();
  const [vista, setVista] = useState(ubicacion);
  const previa = useRef(ubicacion);

  useEffect(() => {
    const antes = previa.current;
    if (ubicacion.key === antes.key) return;
    previa.current = ubicacion;
    const otraPantalla = ubicacion.pathname !== antes.pathname;
    const cambiar = () => {
      flushSync(() => setVista(ubicacion));
      if (otraPantalla) window.scrollTo(0, 0);
    };
    const doc = document as ConTransicion;
    const quieto = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (tipo === "REPLACE" || quieto || !doc.startViewTransition) return cambiar();
    const entrePestanas = pestanas.has(antes.pathname) && pestanas.has(ubicacion.pathname);
    document.documentElement.dataset.nav = entrePestanas ? "pestana" : tipo === "POP" ? "atras" : "adelante";
    doc.startViewTransition(cambiar);
  }, [ubicacion, tipo, pestanas]);

  return vista;
}
