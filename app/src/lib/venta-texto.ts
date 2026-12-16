import type { ModoVenta } from "@/lib/ventas-rules";

// Lo que dicen los botones de una obra según cómo se vende (misma regla que la web, ventas-rules.ts → textosVenta):
// 'web' compra con boletos; 'hibrido' nunca habla de boletos ni de comprar, solo de apartar tu lugar;
// 'whatsapp' manda a pedir informes por WhatsApp.

export type TextoVenta = { boton: string; corto: string; estado: string };

export function textoVenta(modo: ModoVenta | null | undefined): TextoVenta {
  if (modo === "hibrido") return { boton: "Aparta tu lugar", corto: "APARTAR", estado: "LUGARES DISPONIBLES" };
  if (modo === "whatsapp") return { boton: "Informes por WhatsApp", corto: "INFORMES", estado: "INFORMES POR WHATSAPP" };
  return { boton: "Comprar boletos", corto: "BOLETOS", estado: "BOLETOS A LA VENTA" };
}
