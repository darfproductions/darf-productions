import { useEffect, useState } from "react";
import { useLocation } from "react-router";
import { Volver } from "~/componentes/Volver";

/** En las pantallas de adentro (sin barra de pestañas): si bajaste y subes un poquito, aparece arriba una barra de vidrio
 *  con el botón de regresar y el título, como en iPhone, para no tener que subir hasta arriba para regresar. */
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
  return (
    <div className={ver ? "barra-arriba visible" : "barra-arriba"} aria-hidden={!ver}>
      <Volver className="circulo vidrio" etiqueta="Volver" style={{ flexShrink: 0, width: 40, height: 40 }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 800, textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", paddingRight: 40 }}>{titulo}</span>
    </div>
  );
}
