// Liga, QR e imagen de un código de descuento. Funciones puras: descuento-liga-rules.test.ts.
import { fechaLarga } from "@/lib/difusion-rules";
import type { TextoPreventa } from "@/lib/difusion-preventa-rules";

/** Igual que el formulario del panel: de 3 a 30 letras, números, guion o guion bajo. */
const CODIGO = /^[A-Za-z0-9_-]{3,30}$/;
const OBRA = /^[a-z0-9-]{1,60}$/;

export function limpiarCodigo(x: unknown): string | null {
  return typeof x === "string" && CODIGO.test(x.trim()) ? x.trim().toUpperCase() : null;
}
export function limpiarObra(x: unknown): string | null {
  return typeof x === "string" && OBRA.test(x) ? x : null;
}

/** La cookie que guarda el código de la liga para esa obra (dura 30 días). */
export const cookieDescuento = (pid: string) => `darf_desc_${pid}`;
export const DIAS_COOKIE = 30;

/** "/d/showman/FAMILIA15": abre la compra con el código ya puesto. */
export const ligaDescuento = (pid: string, codigo: string) => `/d/${pid}/${codigo.toUpperCase()}`;

/** Con una sola función a la venta va directo a comprar; si hay varias, a elegir función. */
export function destinoDescuento(pid: string, vendibles: { id: string }[]): string {
  return vendibles.length === 1 ? `/comprar/${vendibles[0].id}` : `/producciones/${pid}#funciones`;
}

/** Textos de la imagen del código. */
export function textoDescuento(c: { codigo: string; percent: number; hasta?: string | null; obra: string; pid: string; sitio: string }): TextoPreventa & { codigo: string; liga: string } {
  return {
    arriba: "Código de descuento",
    grande: `${c.percent}%\nde descuento`,
    abajo: c.hasta ? `Válido hasta el ${fechaLarga(c.hasta).toLowerCase()}` : `En tus boletos para ${c.obra}`,
    banda: "Aplícalo al comprar",
    codigo: c.codigo,
    liga: `${c.sitio}${ligaDescuento(c.pid, c.codigo)}`,
  };
}

/** Mensaje para WhatsApp (la liga completa va al final). */
export function mensajeDescuento(c: { codigo: string; percent: number; obra: string; hasta?: string | null }): string {
  const vence = c.hasta ? ` Válido hasta el ${fechaLarga(c.hasta).toLowerCase()}.` : "";
  return `¡Tienes ${c.percent}% de descuento en tus boletos para ${c.obra}! Usa el código ${c.codigo}.${vence} Compra aquí:`;
}
