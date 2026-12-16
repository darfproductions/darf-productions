import type { CSSProperties } from "react";
import { useLocation, useNavigate } from "react-router";
import { Icono } from "~/componentes/Icono";
import { marcarAtrasConBoton } from "~/lib/transicion";

/** ¿Hay una pantalla anterior dentro de la app? La primera entrada (abrir la app, un aviso o un enlace) trae la llave "default". */
export function hayAnterior(llave: string): boolean {
  return llave !== "default";
}

/** Botón de regresar: vuelve literal a la pantalla de donde viniste. Si se abrió directo (aviso, enlace), va a `a`. */
export function Volver({ a = "/", etiqueta = "Volver", className = "circulo", style }: { a?: string; etiqueta?: string; className?: string; style?: CSSProperties }) {
  const navegar = useNavigate();
  const { key } = useLocation();
  return (
    <button type="button" className={className} aria-label={etiqueta} style={style} onClick={() => { if (hayAnterior(key)) { marcarAtrasConBoton(); navegar(-1); } else navegar(a, { replace: true }); }}>
      <Icono nombre="atras" />
    </button>
  );
}
