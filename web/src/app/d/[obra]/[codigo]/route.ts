import { NextResponse } from "next/server";
import { cookieDescuento, destinoDescuento, DIAS_COOKIE, limpiarCodigo, limpiarObra } from "@/lib/descuento-liga-rules";
import { getProduction } from "@/lib/productions";
import { funcionVendible } from "@/lib/ventas-rules";

// Liga de un código de descuento: guarda el código para esa obra (la compra lo pone solo) y lleva a comprar.
// La base revisa el código al aplicarlo y al pagar; aquí solo se guarda.
export async function GET(req: Request, ctx: RouteContext<"/d/[obra]/[codigo]">) {
  const { obra, codigo } = await ctx.params;
  const pid = limpiarObra(obra);
  const c = limpiarCodigo(decodeURIComponent(codigo));
  const data = pid ? await getProduction(pid) : null;
  if (!pid || !data) return NextResponse.redirect(new URL("/producciones", req.url));
  const vendibles = data.performances.filter((f) => funcionVendible(f, !!data.production.concluded));
  const res = NextResponse.redirect(new URL(destinoDescuento(pid, vendibles), req.url));
  if (c) res.cookies.set(cookieDescuento(pid), c, { maxAge: DIAS_COOKIE * 86400, path: "/", sameSite: "lax", httpOnly: true, secure: true });
  return res;
}
