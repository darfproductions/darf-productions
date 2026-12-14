import { NextResponse } from "next/server";
import { hojasPdf } from "@/lib/hojas-boletos";
import type { PorHoja } from "@/lib/venta-fisica-rules";
import { cargarHojas, logosHojas } from "../imprimir/datos";

// Hojas para imprimir de un lote (0169) como PDF carta real: se imprime igual en cualquier teléfono o computadora
// (como página web, cada navegador la escalaba y cortaba distinto). ?n=6|8 y ?modo=color|bn. Cada hoja se dibuja
// como imagen (alrededor de 1 s por hoja), de ahí el tiempo extra.
export const maxDuration = 120;

export async function GET(req: Request, ctx: RouteContext<"/panel/producciones/[id]/boletos/venta-fisica/[lote]/hojas">) {
  const { id, lote } = await ctx.params;
  const url = new URL(req.url);
  const n: PorHoja = url.searchParams.get("n") === "6" ? 6 : 8;
  const bn = url.searchParams.get("modo") === "bn";
  const r = await cargarHojas(id, lote);
  if (!r.ok) return NextResponse.json({ error: r.message }, { status: 403 });
  if (!r.boletos.length) return NextResponse.json({ error: "No hay boletos apartados para imprimir." }, { status: 404 });
  const logos = await logosHojas(url.origin, r.logoObra, bn);
  const pdf = await hojasPdf({ boletos: r.boletos, n, bn, d: r.d, logos });
  const base = r.lote.nombre.normalize("NFD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "lote";
  const nombre = `boletos-${base}-${n}-${bn ? "bn" : "color"}.pdf`;
  return new Response(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${nombre}"`, "Cache-Control": "private, no-store" },
  });
}
