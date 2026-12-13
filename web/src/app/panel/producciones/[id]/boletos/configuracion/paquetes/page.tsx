import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import { chico, etiqueta, FaltaScript, resumenBtn } from "@/components/ventas/comun";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { listPerformances, listZones } from "@/lib/boleteria";
import { planVenta } from "@/lib/ventas-plan";
import { guardarIncentivo, guardarPaquete, quitarIncentivo } from "@/lib/ventas-plan-actions";
import { nombresCortos, resumenPaquete, type Paquete } from "@/lib/ventas-plan-rules";

export const metadata: Metadata = { title: "Paquetes e incentivos" };

const campo = `${input} py-2 text-sm`;
const PARA: [string, string][] = [["todos", "Todos"], ["elenco", "Elenco"], ["equipo", "Equipo"], ["externo", "Externos"]];

function CamposPaquete({ p, zonas }: { p?: Paquete; zonas: { id: string; nombre: string }[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <label className={etiqueta}>Nombre<input name="nombre" required maxLength={60} defaultValue={p?.nombre} className={campo} placeholder="Ej. Familia 4" /></label>
      <label className={etiqueta}>Desde cuántos lugares<input name="min_lugares" type="number" min={1} defaultValue={p?.min_lugares ?? 1} className={campo} /></label>
      <label className={etiqueta}>Precio fijo por lugar<input name="precio_fijo" inputMode="decimal" defaultValue={p?.precio_fijo ?? ""} className={campo} placeholder="Vacío: el de su zona" /></label>
      <label className={etiqueta}>% menos a todos<input name="pct_descuento" inputMode="decimal" defaultValue={p?.pct_descuento ?? ""} className={campo} placeholder="Ej. 10" /></label>
      <label className={etiqueta}>Cada cuántos lugares uno con descuento<input name="cada_n" type="number" min={2} defaultValue={p?.cada_n ?? ""} className={campo} placeholder="Ej. 4 (el 4o)" /></label>
      <label className={etiqueta}>% menos a ese lugar<input name="ultimo_pct" inputMode="decimal" defaultValue={p?.ultimo_pct ?? ""} className={campo} placeholder="Ej. 50 (mitad)" /></label>
      <label className={etiqueta}>1 cortesía por cada<input name="cortesias_cada" type="number" min={1} defaultValue={p?.cortesias_cada ?? ""} className={campo} placeholder="Ej. 10" /></label>
      <label className={etiqueta}>Aportación por lugar a la institución<input name="comision" inputMode="decimal" defaultValue={p?.comision ?? ""} className={campo} placeholder="Ej. 40" /></label>
      <label className={etiqueta}>Orden<input name="orden" type="number" defaultValue={p?.orden ?? 0} className={campo} /></label>
      <fieldset className="flex flex-col gap-1 text-xs font-semibold text-texto-2 sm:col-span-2">
        <legend>Zonas donde aplica (ninguna marcada: todas)</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {zonas.map((z) => (
            <label key={z.id} className="flex items-center gap-1.5 text-sm font-normal text-texto">
              <input type="checkbox" name="zonas" value={z.id} defaultChecked={p?.zonas.includes(z.id)} /> {z.nombre}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="regalo" value="si" defaultChecked={p?.regalo} /> Lleva tarjeta de regalo</label>
        <label className="flex items-center gap-2">
          <select name="activo" defaultValue={p?.activo === false ? "no" : "si"} className={campo}><option value="si">Activo</option><option value="no">Apagado</option></select>
        </label>
      </div>
      <label className={`${etiqueta} sm:col-span-2 lg:col-span-3`}>Descripción<input name="descripcion" maxLength={400} defaultValue={p?.descripcion ?? ""} className={campo} /></label>
    </div>
  );
}

// Paquetes e incentivos (0173). Los paquetes se aplican a una orden desde Órdenes (no cambian lo que ve el público al
// apartar). Los premios de vendedores se ganan por lugares pagados con su código y se marcan como entregados en
// Vendedores. La tarjeta de regalo se arma aquí.
export default async function Paquetes({ params }: PageProps<"/panel/producciones/[id]/boletos/configuracion/paquetes">) {
  const { id } = await params;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/configuracion/paquetes`);
  const edita = can(access, id, "ventas.configurar");
  if (!edita && !can(access, id, "ventas.ver")) redirect(salidaBoletos(access, id, "boletos/configuracion/paquetes"));
  const [plan, zonasTodas, funciones] = await Promise.all([planVenta(id), listZones(id), listPerformances(id)]);
  if (plan.falta) return <FaltaScript />;
  const zonas = zonasTodas.filter((z) => z.is_active).map((z) => ({ id: z.id, nombre: z.nombre }));
  const nombreZona = new Map(zonasTodas.map((z) => [z.id, z.nombre]));
  const nombres = nombresCortos(funciones.filter((f) => !f.cancelada_at).map((f) => ({ id: f.id, starts_at: f.starts_at })));
  const h = { pid: id };

  return (
    <>
      <Card>
        <h2 className="titular mb-1 text-xl">Paquetes</h2>
        <p className="mb-3 text-xs text-texto-3">Se aplican a una orden en Órdenes, Datos de la venta. Recalculan el precio desde el de lista de cada lugar; las zonas fuera del paquete (por ejemplo VIP) no cambian.</p>
        <ul className="flex flex-col gap-3">
          {plan.paquetes.map((p) => (
            <li key={p.id} className={`rounded-xl border border-white/10 p-3 ${p.activo ? "" : "opacity-60"}`}>
              <p className="font-bold">{p.nombre}{!p.activo && <span className="ml-2 text-xs text-texto-3">apagado</span>}</p>
              <p className="text-sm text-texto-2">{resumenPaquete(p, nombreZona)}</p>
              {p.descripcion && <p className="text-xs text-texto-3">{p.descripcion}</p>}
              {edita && (
                <details className="mt-2">
                  <summary className={resumenBtn}>Editar</summary>
                  <div className="mt-2"><ActionForm action={guardarPaquete} hidden={{ ...h, id: p.id }} submit="Guardar paquete"><CamposPaquete p={p} zonas={zonas} /></ActionForm></div>
                </details>
              )}
            </li>
          ))}
          {plan.paquetes.length === 0 && <li className="text-sm text-texto-2">Aún no hay paquetes.</li>}
        </ul>
        {edita && (
          <details className="mt-4 border-t border-white/10 pt-3">
            <summary className={resumenBtn}>+ Agregar paquete</summary>
            <div className="mt-2"><ActionForm action={guardarPaquete} hidden={h} submit="Agregar paquete"><CamposPaquete zonas={zonas} /></ActionForm></div>
          </details>
        )}
      </Card>

      <Card>
        <h2 className="titular mb-1 text-xl">Premios para vendedores</h2>
        <p className="mb-3 text-xs text-texto-3">Al llegar a esos lugares pagados con su código, el vendedor gana el premio. Se marcan como entregados en Vendedores y códigos.</p>
        <ul className="flex flex-col gap-2">
          {plan.incentivos.map((i) => (
            <li key={i.id}>
              {edita ? (
                <div className="flex flex-wrap items-center gap-2">
                  <ActionForm inline action={guardarIncentivo} hidden={{ ...h, id: i.id }} submit="Guardar" submitClass={chico}>
                    <input name="pagados" type="number" min={1} defaultValue={i.pagados} aria-label="Lugares pagados" className={`${campo} w-20`} />
                    <input name="premio" defaultValue={i.premio} maxLength={200} aria-label="Premio" className={`${campo} min-w-0 flex-1 sm:w-80`} />
                    <select name="para" defaultValue={i.para} aria-label="Para quién" className={campo}>{PARA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  </ActionForm>
                  <ActionForm inline action={quitarIncentivo} hidden={{ ...h, id: i.id }} submit="Quitar" submitClass={chico} confirm="¿Quitar este premio?" />
                </div>
              ) : <p className="text-sm"><b>{i.pagados} pagados:</b> {i.premio} ({PARA.find(([v]) => v === i.para)?.[1]})</p>}
            </li>
          ))}
          {plan.incentivos.length === 0 && <li className="text-sm text-texto-2">Sin premios.</li>}
        </ul>
        {edita && (
          <div className="mt-3 border-t border-white/10 pt-3">
            <ActionForm inline action={guardarIncentivo} hidden={h} submit="Agregar premio" submitClass={chico}>
              <input name="pagados" type="number" min={1} required placeholder="Pagados" aria-label="Lugares pagados" className={`${campo} w-24`} />
              <input name="premio" required maxLength={200} placeholder="Premio" aria-label="Premio" className={`${campo} min-w-0 flex-1 sm:w-80`} />
              <select name="para" defaultValue="todos" aria-label="Para quién" className={campo}>{PARA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </ActionForm>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="titular mb-1 text-xl">Tarjeta de regalo</h2>
        <p className="mb-3 text-xs text-texto-3">Para quien regala lugares: se arma la imagen y se manda por WhatsApp.</p>
        <form action={`/panel/producciones/${id}/boletos/configuracion/regalo`} method="get" target="_blank" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={etiqueta}>Para<input name="para" required maxLength={40} className={campo} placeholder="Nombre de quien recibe" /></label>
          <label className={etiqueta}>De parte de<input name="de" maxLength={40} className={campo} placeholder="Opcional" /></label>
          <label className={etiqueta}>Cuántos lugares<input name="lugares" type="number" min={1} max={20} defaultValue={2} className={campo} /></label>
          <label className={etiqueta}>Función
            <select name="funcion" className={campo}><option value="">Sin función</option>{[...nombres].map(([fid, n]) => <option key={fid} value={fid}>{n}</option>)}</select>
          </label>
          <div><button className={chico}>Ver tarjeta</button></div>
        </form>
      </Card>
    </>
  );
}
