import type { CSSProperties } from "react";

/** Sello "DARF Academy" para las tarjetas de obras de Academy que también salen en Productions (esquina superior
 *  izquierda), para que se sepa que son de Academy. En la sección de Academy no hace falta. */
export function SelloAcademy({ style }: { style?: CSSProperties }) {
  return (
    <span aria-label="DARF Academy" style={{
      position: "absolute", top: 12, left: 12, zIndex: 2, display: "flex", alignItems: "center", padding: "6px 10px", borderRadius: 12,
      background: "rgba(11,9,16,0.45)", backdropFilter: "blur(18px) saturate(180%)", WebkitBackdropFilter: "blur(18px) saturate(180%)",
      border: "1px solid rgba(255,255,255,0.25)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.3)", ...style,
    }}>
      <img src="/academy/DARF-Academy-principal-blanco.svg" alt="" style={{ height: 22, width: "auto", display: "block" }} />
    </span>
  );
}
