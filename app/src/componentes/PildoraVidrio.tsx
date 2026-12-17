import { useRef, type CSSProperties, type ReactNode } from "react";
import { useVidrio } from "~/lib/vidrio";

/**
 * Barra flotante con acción (Continuar, Cobrar). En iPhone con iOS 26 la dibuja el sistema como una píldora de
 * vidrio con título y detalle; en los demás se queda la barra web de siempre (children).
 */
export function PildoraVidrio({ id, texto, detalle, onClick, style, children }: {
  id: string; texto: string; detalle?: string; onClick: () => void; style: CSSProperties; children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useVidrio(ref, { id, tipo: "pildora", texto, detalle }, onClick);
  return <div ref={ref} style={style}>{children}</div>;
}
