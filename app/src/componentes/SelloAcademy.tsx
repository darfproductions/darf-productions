import type { CSSProperties } from "react";

/** Sello "DARF Academy" para las obras de Academy que también salen en la cartelera de Productions: cinta con los
 *  colores de Academy en la esquina superior izquierda, igual que la web. En la sección de Academy no se muestra. */
/** `grande`: en la portada de Inicio y en la página de la obra, más visible. */
export function SelloAcademy({ style, grande }: { style?: CSSProperties; grande?: boolean }) {
  return (
    <span aria-label="DARF Academy" style={{
      position: "absolute", top: 12, left: 12, zIndex: 2, display: "flex", alignItems: "center", padding: grande ? "11px 16px" : "8px 12px", borderRadius: grande ? 6 : 4,
      transform: "rotate(-2deg)", background: "linear-gradient(100deg, #340FEB, #FF2D87 55%, #FF7A1A)", boxShadow: "0 6px 16px rgba(0,0,0,0.3)", ...style,
    }}>
      <img src="/academy/DARF-Academy-horizontal-color-fondo-claro.svg" alt="" style={{ height: grande ? 21 : 14, width: "auto", display: "block", filter: "brightness(0) invert(1)" }} />
    </span>
  );
}
