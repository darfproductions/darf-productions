import { ActionForm } from "@/components/panel/ActionForm";
import { input } from "@/components/panel/ui";
import { chico, etiqueta, resumenBtn } from "@/components/ventas/comun";
import { SubirComprobante } from "@/components/ventas/SubirComprobante";
import type { SaleOrder } from "@/lib/sales";
import { aplicarPaquete, cambiarAsiento, cambiarFuncion, datosOrden, precioBoleto } from "@/lib/ventas-plan-actions";
import type { OrdenVenta, Paquete } from "@/lib/ventas-plan-rules";

const campo = `${input} py-2 text-sm`;
const panel = "mt-2 flex w-full max-w-xl flex-col gap-3 rounded-xl bg-sala/60 p-3";

export type ListasVenta = {
  canales: { id: string; nombre: string }[];
  instituciones: { id: string; nombre: string }[];
  vendedores: { id: string; nombre: string; codigo: string }[];
  paquetes: Paquete[];
  funciones: { id: string; nombre: string }[];
};

/** Etiquetas de la venta (canal, vendedor, institución, paquete, nota) debajo de cada orden (0173). */
export function EtiquetasVenta({ v, l }: { v: OrdenVenta | undefined; l: ListasVenta }) {
  if (!v) return null;
  const canal = l.canales.find((c) => c.id === v.canal_id)?.nombre;
  const inst = l.instituciones.find((i) => i.id === v.institucion_id)?.nombre;
  const paq = l.paquetes.find((p) => p.id === v.paquete_id)?.nombre;
  const chips = [canal && `Canal: ${canal}${v.canal_registrado ? "" : " (por su código)"}`, v.vendedor && `Vendedor: ${v.vendedor}`, inst && `Institución: ${inst}`, paq && `Paquete: ${paq}`,
    v.descuento_especial && "Descuento por aprobar", v.comprobante && "Con comprobante", v.verificado && "Pago verificado"].filter(Boolean) as string[];
  return (
    <>
      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-1.5 text-[11px]">
          {chips.map((c) => <li key={c} className="rounded-full bg-white/10 px-2 py-0.5 text-texto-2">{c}</li>)}
        </ul>
      )}
      {!canal && v.estado !== "cancelado" && v.estado !== "liberado" && <p className="text-[11px] text-aviso">Sin canal: registra de dónde vino.</p>}
      {v.nota && <p className="text-xs text-texto-2">Nota: {v.nota}</p>}
    </>
  );
}

/** 0201: alias y nota de la orden, plegados. Solo los ve el equipo; si están vacíos no se muestra nada en la orden. */
export function AliasNota({ pid, o, v }: { pid: string; o: SaleOrder; v: OrdenVenta | undefined }) {
  const tiene = !!(o.alias || v?.nota);
  return (
    <details>
      <summary className={`${resumenBtn} w-fit`}>{tiene ? "Editar alias o nota" : "Agregar alias o nota"}</summary>
      <div className={panel}>
        <ActionForm action={datosOrden} hidden={{ pid, order: o.id }} submit="Guardar" submitClass={chico}>
          <div className="grid gap-2">
            <label className={etiqueta}>Alias (cómo la conocen)<input name="alias" maxLength={60} defaultValue={o.alias ?? ""} className={campo} placeholder="Ej. Tía de Sofi, Maestra Rosa" /></label>
            <label className={etiqueta}>Nota<textarea name="nota_venta" maxLength={500} rows={2} defaultValue={v?.nota ?? ""} className={campo} placeholder="Ej. plazo de pago extendido hasta el viernes" /></label>
            <p className="text-[11px] text-texto-3">Solo lo ve el equipo en el panel. Déjalos vacíos para quitarlos.</p>
          </div>
        </ActionForm>
      </div>
    </details>
  );
}

// Datos de la venta de una orden (0173): canal, vendedor, institución, fecha límite, paquete, comprobante,
// cambiar de función, cambiar un lugar y precio especial. Todo queda en la bitácora.
export function DatosVenta({ pid, o, v, l }: { pid: string; o: SaleOrder; v: OrdenVenta | undefined; l: ListasVenta }) {
  if (!v || o.status === "rechazado") return null;
  const h = { pid, order: o.id };
  const activos = o.tickets.filter((t) => t.is_active);
  const conAsiento = activos.filter((t) => t.seat_label);
  const otras = l.funciones.filter((f) => f.id !== o.performance_id);
  return (
    <details>
      <summary className={resumenBtn}>Datos de la venta</summary>
      <div className={panel}>
        <ActionForm action={datosOrden} hidden={h} submit="Guardar datos" submitClass={chico}>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className={etiqueta}>Canal
              <select name="canal_id" defaultValue={v.canal_registrado ? v.canal_id ?? "" : ""} className={campo}>
                <option value="">{v.canal_id && !v.canal_registrado ? "Por su código de vendedor" : "Sin registrar"}</option>
                {l.canales.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
            <label className={etiqueta}>Vendedor
              <select name="seller_id" defaultValue={v.seller_id ?? ""} className={campo}>
                <option value="">Sin vendedor</option>
                {l.vendedores.map((s) => <option key={s.id} value={s.id}>{s.nombre} ({s.codigo})</option>)}
              </select>
            </label>
            <label className={etiqueta}>Institución o grupo
              <select name="institucion_id" defaultValue={v.institucion_id ?? ""} className={campo}>
                <option value="">Ninguna</option>
                {l.instituciones.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
              </select>
            </label>
            {o.status === "pendiente" && (
              <label className={etiqueta}>Fecha límite de pago<input type="date" name="limite_pago" defaultValue={v.limite ?? ""} className={campo} /></label>
            )}
          </div>
        </ActionForm>

        {l.paquetes.length > 0 && o.metodo_pago !== "cortesia" && (
          <ActionForm inline action={aplicarPaquete} hidden={h} submit="Aplicar paquete" submitClass={chico}
            confirm="Se recalcula el precio de los lugares de esta orden con el paquete. ¿Seguir?">
            <select name="paquete" defaultValue={v.paquete_id ?? ""} aria-label="Paquete" className={campo}>
              <option value="">Sin paquete (precio normal)</option>
              {l.paquetes.filter((p) => p.activo || p.id === v.paquete_id).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </ActionForm>
        )}

        {otras.length > 0 && (
          <ActionForm inline action={cambiarFuncion} hidden={h} submit="Pasar a otra función" submitClass={chico}
            confirm="La orden y sus lugares pasan a la otra función (los mismos asientos, si están libres). ¿Seguir?">
            <select name="funcion" aria-label="Función nueva" className={campo}>
              {otras.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}
            </select>
          </ActionForm>
        )}

        {conAsiento.length > 0 && (
          <ActionForm inline action={cambiarAsiento} hidden={{ pid }} submit="Cambiar lugar" submitClass={chico}>
            <select name="ticket" aria-label="Lugar a cambiar" className={campo}>
              {conAsiento.map((t) => <option key={t.id} value={t.id}>{t.seat_label}</option>)}
            </select>
            <input name="etiqueta" placeholder="Nuevo, ej. F12" aria-label="Lugar nuevo" autoCapitalize="characters" className={`${campo} w-28 uppercase`} />
          </ActionForm>
        )}

        {activos.length > 0 && o.metodo_pago !== "cortesia" && (
          <ActionForm inline action={precioBoleto} hidden={{ pid }} submit="Precio especial" submitClass={chico}
            confirm="Si el precio es menor al normal, finanzas tiene que aprobar el descuento. ¿Seguir?">
            <select name="ticket" aria-label="Lugar" className={campo}>
              {activos.map((t) => <option key={t.id} value={t.id}>{t.seat_label ?? "General"}</option>)}
            </select>
            <input name="precio" inputMode="decimal" placeholder="$" aria-label="Precio especial" className={`${campo} w-24`} />
          </ActionForm>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <SubirComprobante pid={pid} order={o.id} tiene={v.comprobante} />
          {v.comprobante && <span className="text-xs text-texto-3">Se ve en Dinero y conciliación.</span>}
        </div>
      </div>
    </details>
  );
}
