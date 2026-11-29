import { NextResponse } from "next/server";
import type { PorHoja } from "@/lib/venta-fisica-rules";
import { hojasHtml } from "../imprimir/hojas-html";
import { cargarHojas } from "../imprimir/datos";

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

// Hojas para imprimir de un lote (0169), como documento aparte: sin el encabezado, el pie ni el menú del sitio, que
// al imprimir (sobre todo desde el teléfono) descuadraban las hojas y las partían en dos páginas. Arriba, una barra
// con «Imprimir» que no sale en papel. ?n=6|8 y ?modo=color|bn.
export async function GET(req: Request, ctx: RouteContext<"/panel/producciones/[id]/boletos/venta-fisica/[lote]/hojas">) {
  const { id, lote } = await ctx.params;
  const sp = new URL(req.url).searchParams;
  const n: PorHoja = sp.get("n") === "6" ? 6 : 8;
  const bn = sp.get("modo") === "bn";
  const r = await cargarHojas(id, lote, n, bn);
  if (!r.ok) return NextResponse.json({ error: r.message }, { status: 403 });
  const hojas = hojasHtml({ boletos: r.boletos, qrs: r.qrs, n, bn, d: r.d });
  const total = Math.ceil(r.boletos.length / n);
  const volver = `/panel/producciones/${encodeURIComponent(id)}/boletos/venta-fisica/${encodeURIComponent(lote)}`;
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Boletos · ${esc(r.lote.nombre)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Montserrat:wght@400;700;800;900&display=swap">
<style>
  * { box-sizing: border-box; margin: 0; }
  body { background: #d9d6de; font-family: Montserrat, Arial, sans-serif; padding: 16px 12px 40px; }
  .barra { max-width: 7.5in; margin: 0 auto 16px; background: #17121f; color: #fff; border-radius: 14px; padding: 12px 14px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; font-size: 13px; line-height: 1.4; }
  .barra a { color: #c7b8ff; font-weight: 700; text-decoration: none; }
  .barra button { background: #fff; color: #0b0910; border: 0; border-radius: 999px; padding: 10px 20px; font: inherit; font-weight: 800; cursor: pointer; }
  .barra p { flex-basis: 100%; color: #d3cddd; }
  @media print { body { background: #fff; padding: 0; } .barra { display: none; } }
</style></head>
<body>
<div class="barra">
  <a href="${volver}">Regresar a ${esc(r.lote.nombre)}</a>
  <button type="button" onclick="window.print()">Imprimir</button>
  <p>${r.boletos.length} boletos en ${total} ${total === 1 ? "hoja" : "hojas"} (${n} por hoja, ${bn ? "blanco y negro" : "color"}). Tamaño carta, <b>doble cara volteando por el lado largo</b>, escala 100%${bn ? "" : " y con gráficos de fondo"}. Haz primero una hoja de prueba.</p>
</div>
${r.boletos.length ? hojas : '<p style="text-align:center">No hay boletos apartados para imprimir.</p>'}
</body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" } });
}
