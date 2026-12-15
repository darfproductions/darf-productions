import QRCode from "qrcode";
import { mensajeError } from "@/lib/errores";
import { supabase } from "~/lib/supabase";
import type { FuncionVenta } from "~/lib/compra";

// Taquilla express (fase 6d): vender en la puerta desde el teléfono, igual que boxOfficeSale y boxOfficeGeneralSale de la
// web (panel/producciones/[id]/boletos/actions.ts). La orden queda aprobada al momento; la base revisa el permiso
// ventas.operar, los asientos libres y el cupo. Después se aplican cortesía o código, el correo y el método de pago.

export const METODOS_TAQUILLA = [
  ["efectivo", "Efectivo"],
  ["transferencia", "Transferencia"],
  ["tarjeta", "Terminal"],
  ["cortesia", "Cortesía"],
] as const;

export type Cobro = { nombre: string; telefono: string; correo: string; metodo: string; codigo: string; motivo: string; vendedor: string };
export type Venta = { orderCode: string; total: number; tickets: { seat: string; qr: string }[]; aviso?: string; cuenta?: string };

/** Funciones que aún se pueden vender (hasta 3 h después de empezar), como la web. */
export async function leerTaquilla(pid: string) {
  const [p, f] = await Promise.all([
    supabase.from("productions").select("nombre").eq("id", pid).maybeSingle(),
    supabase.from("performances").select("id, starts_at, venue, on_sale, preventa_hasta, preventa_desde, puertas_at, termina_at")
      .eq("production_id", pid).not("starts_at", "is", null).is("cancelada_at", null).order("starts_at"),
  ]);
  const limite = Date.now() - 3 * 3600_000;
  return {
    obra: (p.data as { nombre: string } | null)?.nombre ?? "Obra",
    funciones: ((f.data ?? []) as FuncionVenta[]).filter((x) => x.starts_at && new Date(x.starts_at).getTime() > limite),
  };
}

/** Mi código de vendedor, para que la venta quede a mi nombre. */
export async function miCodigoVendedor(): Promise<string> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return "";
  const { data } = await supabase.from("sellers").select("codigo").eq("user_id", u.user.id).eq("active", true).limit(1).maybeSingle();
  return (data as { codigo: string } | null)?.codigo ?? "";
}

export function revisarCobro(c: Cobro): string | null {
  if (!c.nombre.trim() || !c.telefono.trim()) return "Escribe nombre y teléfono del comprador.";
  if (c.metodo === "cortesia" && !c.motivo.trim()) return "Escribe el motivo de la cortesía (a quién y por qué).";
  if (c.correo.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.correo.trim())) return "Revisa el correo de la cuenta del comprador.";
  return null;
}

type Resp = { order_id?: string; order_code: string; total: number; tickets: { seat_label: string; qr_token: string }[] };

async function despues(r: Resp, c: Cobro): Promise<Venta> {
  const id = r.order_id;
  let total = Number(r.total);
  let cuenta: string | undefined;
  const avisos: string[] = [];
  if (id) {
    const correo = c.correo.trim();
    if (correo) {
      const { data, error } = await supabase.rpc("order_asignar_correo", { target_order_id: id, p_correo: correo });
      if (error) avisos.push(`Se vendió, pero los boletos no quedaron en su cuenta: ${mensajeError(error)}.`);
      else cuenta = data === "cuenta"
        ? `Los boletos ya están en la cuenta de ${correo.toLowerCase()}.`
        : `${correo.toLowerCase()} aún no tiene cuenta: los boletos se le pasan solos cuando la cree con ese correo.`;
    }
    if (c.metodo === "cortesia") {
      const { error } = await supabase.rpc("order_cortesia", { target_order_id: id, p_motivo: c.motivo.trim() });
      if (error) avisos.push(`Se vendió, pero no quedó como cortesía: ${mensajeError(error)}. Hazlo desde Ventas en la web.`);
      else total = 0;
    } else {
      if (c.codigo.trim()) {
        const { data, error } = await supabase.rpc("order_aplicar_codigo", { target_order_id: id, p_codigo: c.codigo.trim() });
        if (error) avisos.push(`Se vendió sin descuento: ${mensajeError(error)}.`);
        else total = Number((data as { total: number }).total);
      }
      await supabase.rpc("order_set_pago", { target_order_id: id, p_metodo: c.metodo, p_referencia: null });
    }
  }
  const tickets = await Promise.all((r.tickets ?? []).map(async (t) => ({ seat: t.seat_label, qr: await QRCode.toDataURL(t.qr_token, { margin: 1, width: 360 }) })));
  return { orderCode: r.order_code, total, tickets, aviso: avisos.join(" ") || undefined, cuenta };
}

export async function venderAsientos(pid: string, fid: string, asientos: string[], c: Cobro): Promise<Venta> {
  await supabase.rpc("expire_due_orders", { pid });
  const { data, error } = await supabase.rpc("admin_create_seated_order", {
    target_performance_id: fid, target_buyer_nombre: c.nombre.trim(), target_buyer_telefono: c.telefono.trim(),
    target_seat_ids: asientos, target_seller_codigo: c.vendedor.trim() || null,
  });
  if (error) throw new Error(mensajeError(error));
  return despues(data as Resp, c);
}

export async function venderGeneral(fid: string, zona: string, cantidad: number, c: Cobro): Promise<Venta> {
  const { data, error } = await supabase.rpc("admin_create_general_order", {
    target_performance_id: fid, target_buyer_nombre: c.nombre.trim(), target_buyer_telefono: c.telefono.trim(),
    target_zone_id: zona, target_cantidad: cantidad, target_seller_codigo: c.vendedor.trim() || null,
  });
  if (error) throw new Error(mensajeError(error));
  return despues(data as Resp, c);
}
