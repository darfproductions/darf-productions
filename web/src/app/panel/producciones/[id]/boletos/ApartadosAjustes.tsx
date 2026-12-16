import { ActionForm } from "@/components/panel/ActionForm";
import { Card } from "@/components/panel/ui";
import { plazoEnUnidad } from "@/lib/ventas-rules";
import { saveApartados } from "./actions";

const ghost = "rounded-full border border-linea-2 px-4 py-2 text-sm font-bold hover:border-white/50 disabled:opacity-60";
const campo = "rounded-lg border border-linea-2 bg-telon-2 px-3 py-2 text-sm text-texto";

// 0128 + 0179: cuánto tiempo hay para pagar un apartado y qué pasa cuando vence. Aplica a todos los apartados de la
// obra (los de la página y los del panel): cada orden toma su propia fecha límite al crearse.
export function ApartadosAjustes({ pid, vencen, horas, edita }: { pid: string; vencen: boolean; horas: number; edita: boolean }) {
  const plazo = plazoEnUnidad(horas);
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <h2 className="titular text-xl">Apartados sin pagar</h2>
        <p className="text-sm text-texto-2">Cada apartado tiene su propia fecha límite: el día en que se hizo más este plazo, y nunca después de su función. Esa fecha sale en Cobranza y en el WhatsApp de cobro. A una orden le puedes cambiar la fecha en Cobranza.</p>
      </div>
      <fieldset disabled={!edita}>
        <ActionForm action={saveApartados} hidden={{ pid }} submit="Guardar apartados" submitClass={ghost}>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold">Plazo para pagar</span>
            <input className={`${campo} w-20`} type="number" name="plazo" min={1} max={720} step={1} defaultValue={plazo.n} aria-label="Plazo para pagar" />
            <select name="unidad" defaultValue={plazo.unidad} className={campo} aria-label="Unidad del plazo">
              <option value="dias">días</option>
              <option value="horas">horas</option>
            </select>
            <span className="text-xs text-texto-3">De 1 hora a 30 días.</span>
          </div>
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-1 font-semibold">Cuando un apartado vence</legend>
            <label className="flex items-start gap-2"><input type="radio" name="vence" value="on" defaultChecked={vencen} className="mt-1" />
              <span><b>Se cancela solo</b>: los lugares se liberan para que otros los compren.</span></label>
            <label className="flex items-start gap-2"><input type="radio" name="vence" value="off" defaultChecked={!vencen} className="mt-1" />
              <span><b>No se cancela; me llega un aviso</b>: cada mañana le llega al equipo de ventas un aviso con los apartados que ya pasaron su fecha. Tú decides si los contactas o los cancelas en Cobranza.</span></label>
          </fieldset>
        </ActionForm>
      </fieldset>
    </Card>
  );
}
