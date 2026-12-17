import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Volver, hayAnterior } from "~/componentes/Volver";
import { marcarAtrasConBoton } from "~/lib/transicion";
import { VIDRIO, useVidrio } from "~/lib/vidrio";

/** En las pantallas de adentro (sin barra de pestañas): si bajaste y subes un poquito, aparece arriba una barra de vidrio
 *  con el botón de regresar y el título, como en iPhone, para no tener que subir hasta arriba para regresar. */
// Tocar la barra (fuera de regresar) sube hasta arriba, como tocar la hora en iPhone.
const subir = () => window.scrollTo({ top: 0, behavior: "smooth" });

export function BarraArriba() {
  const { pathname } = useLocation();
  const [ver, setVer] = useState(false);
  const [titulo, setTitulo] = useState("");
  useEffect(() => {
    setVer(false);
    let ultimo = window.scrollY;
    const al = () => {
      const y = window.scrollY;
      const delta = y - ultimo;
      if (y < 140) setVer(false);
      else if (delta < -6) { setVer(true); setTitulo(document.querySelector("main h1")?.textContent?.trim() ?? ""); }
      else if (delta > 6) setVer(false);
      if (Math.abs(delta) > 6) ultimo = y;
    };
    window.addEventListener("scroll", al, { passive: true });
    return () => window.removeEventListener("scroll", al);
  }, [pathname]);
  const navegar = useNavigate();
  const { key } = useLocation();
  const lugar = useRef<HTMLDivElement>(null);
  // iOS 26: barra de vidrio nativa (cápsula flotante con regresar y título) en lugar de la franja web.
  useVidrio(lugar, { id: "barra-arriba", tipo: "barra", texto: titulo, simbolo: "chevron.left", etiqueta: "Volver", visible: ver },
    (i) => {
      if (i === 1) { subir(); return; }
      if (hayAnterior(key)) { marcarAtrasConBoton(); navegar(-1); } else navegar("/", { replace: true });
    });
  if (VIDRIO) return <div className="barra-arriba nativa" aria-hidden="true"><div ref={lugar} className="lugar" /></div>;
  return (
    <div className={ver ? "barra-arriba visible" : "barra-arriba"} aria-hidden={!ver}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button, a")) subir(); }}>
      <Volver className="circulo vidrio" etiqueta="Volver" style={{ flexShrink: 0, width: 40, height: 40 }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 800, textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 40 }}>{titulo}</span>
    </div>
  );
}
