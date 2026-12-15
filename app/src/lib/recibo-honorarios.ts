import { lineaParte, type Parte } from "@/lib/honorarios-rules";
import { buildPdf, text, wrap } from "@/lib/pdf-ticket";
import { guardarPdf } from "~/lib/archivos";

// Recibo de honorarios (0152) en PDF desde el teléfono: lo mismo que /cuenta/honorarios/recibo/[clave] de la web,
// con el escritor de PDF de los boletos. Comprobante interno, no factura.

const W = 612;
const H = 792;
const GRIS = "0.45 0.45 0.45 rg";
const NEGRO = "0 0 0 rg";
const pesos = (n: number) => `$${Number(n).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type ReciboHon = { folio: string; nombre: string; concepto: string; pagado_at: string; pago: number; bruto: number; partes: Parte[] };

export function reciboHonorariosPdf(r: ReciboHon): Uint8Array {
  const ops: string[] = [];
  ops.push("0.043 0.035 0.063 rg", `0 ${H - 110} ${W} 110 re f`);
  ops.push("1 1 1 rg", text(48, H - 45, 10, "DARF PRODUCTIONS · COMPROBANTE DE PAGO DE HONORARIOS", true));
  ops.push(text(48, H - 78, 20, `Folio ${r.folio}`, true), NEGRO);
  let y = H - 150;
  const fila = (k: string, v: string) => {
    ops.push(GRIS, text(48, y, 9, k.toUpperCase(), true), NEGRO);
    y -= 15;
    for (const l of wrap(v, 80).slice(0, 3)) { ops.push(text(48, y, 12, l)); y -= 15; }
    y -= 8;
  };
  fila("Para", r.nombre);
  fila("Concepto", r.concepto);
  fila("Fecha de pago", new Date(r.pagado_at).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", dateStyle: "long" }));
  y -= 6;
  ops.push(GRIS, text(48, y, 9, "DE DÓNDE SALE", true), text(W - 148, y, 9, "MONTO", true), NEGRO);
  y -= 18;
  const linea = (izq: string, der: string, negrita = false) => {
    const ls = wrap(izq, 62);
    ops.push(text(48, y, 11, ls[0] ?? "", negrita), text(W - 148, y, 11, der, negrita));
    for (const l of ls.slice(1, 3)) { y -= 14; ops.push(text(48, y, 11, l, negrita)); }
    y -= 8;
    ops.push("0.85 0.85 0.85 RG", `48 ${y} m ${W - 48} ${y} l S`, "0 0 0 RG");
    y -= 16;
  };
  for (const p of r.partes) { if (y < 120) break; linea(lineaParte(p, []), pesos(p.monto)); }
  linea("Redondeo hacia abajo (lo que sobra va a la reserva de DARF)", `- ${pesos(Number(r.bruto) - Number(r.pago))}`);
  linea("Total pagado", pesos(Number(r.pago)), true);
  ops.push(GRIS, text(48, 30, 9, "Comprobante interno de DARF Productions. No es una factura fiscal."));
  return buildPdf([ops.join("\n")], W, H);
}

export const guardarReciboHonorarios = (r: ReciboHon) => guardarPdf(reciboHonorariosPdf(r), `recibo-honorarios-${r.folio}.pdf`);
