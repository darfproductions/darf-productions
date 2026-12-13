import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import { CopiarTexto } from "@/components/CopiarTexto";
import { Barra, chico, resumenBtn } from "@/components/ventas/comun";
import { sellerPath } from "@/lib/seller-rules";
import type { VendedorAvance } from "@/lib/ventas-plan";
import { canjearPremio, metaVendedor } from "@/lib/ventas-plan-actions";
import { llenarPlantilla, pct, siguientePremio, textoPlantilla, type Incentivo } from "@/lib/ventas-plan-rules";

const TIPO = { elenco: "Elenco", equipo: "Equipo", externo: "Externo" } as const;

// Avance de vendedores (0173): ranking por lugares pagados (sin dinero, para poder enseñarlo), su meta, el siguiente
// premio, los premios ganados (y si ya se entregaron) y su mensaje con la liga personal. Los códigos no cambian.
export function AvanceVendedores({ pid, obra, origen, vendedores, incentivos, plantillas, entrega, metas }: {
  pid: string; obra: string; origen: string; vendedores: VendedorAvance[]; incentivos: Incentivo[]; plantillas: Record<string, string>;
  /** Puede marcar premios como entregados (vendedores.gestionar o ventas.operar). */ entrega: boolean;
  /** Puede poner metas propias (ventas.configurar). */ metas: boolean;
}) {
  const activos = vendedores.filter((v) => v.activo || v.pagados > 0 || v.apartados > 0);
  if (!activos.length) return null;
  const conMeta = activos.filter((v) => v.meta);
  const llegaron = conMeta.filter((v) => v.pagados >= (v.meta ?? 0)).length;
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="titular text-xl">Avance de vendedores</h2>
        <span className="text-sm text-texto-2">{llegaron} de {conMeta.length} ya llegaron a su meta</span>
      </div>
      <p className="text-xs text-texto-3">Lugares pagados con su código (sin cortesías). Las metas por grupo se cambian en Configuración; aquí se puede poner una meta propia.</p>
      <ol className="flex flex-col divide-y divide-white/10 text-sm">
        {activos.map((v, k) => {
          const sig = siguientePremio(v.pagados, incentivos.filter((i) => i.para === "todos" || i.para === v.tipo));
          const msg = llenarPlantilla(textoPlantilla("vendedor", plantillas), { nombre: v.nombre.split(" ")[0], obra, link: `${origen}${sellerPath(pid, v.codigo)}`, codigo: v.codigo });
          return (
            <li key={v.seller_id} className="flex flex-col gap-1.5 py-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p><b className="mr-2 text-texto-3">{k + 1}</b><b>{v.nombre}</b> <span className="font-mono text-xs text-texto-3">{v.codigo}</span> <span className="text-xs text-texto-3">· {TIPO[v.tipo]}</span>{!v.activo && <span className="text-xs text-texto-3"> · inactivo</span>}</p>
                <p className="text-texto-2"><b className="text-texto">{v.pagados}</b> pagados{v.meta ? ` de ${v.meta}` : ""} · {v.apartados} apartados · {v.semana} esta semana</p>
              </div>
              {v.meta ? <Barra pagados={v.pagados} apartados={v.apartados} total={v.meta} alto="h-2" /> : null}
              <p className="text-xs text-texto-3">
                {v.meta ? `${pct(v.pagados, v.meta)}% de su meta` : "Sin meta"}
                {sig && ` · le faltan ${sig.faltan} para: ${sig.premio}`}
              </p>
              {v.premios.length > 0 && (
                <ul className="flex flex-wrap items-center gap-2 text-xs">
                  {v.premios.map((p) => (
                    <li key={p.id} className="flex items-center gap-1.5 rounded-full bg-exito/10 px-2.5 py-1 text-exito">
                      Ganó: {p.premio}{p.canjeado ? " (entregado)" : ""}
                      {!p.canjeado && entrega && <ActionForm inline action={canjearPremio} hidden={{ pid, sid: v.seller_id, incentivo: p.id }} submit="Entregado" submitClass="rounded-full border border-exito/40 px-2 py-0.5 text-[11px] font-bold" confirm={`¿Marcar como entregado el premio de ${v.nombre}?`} />}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-start gap-2">
                <CopiarTexto texto={msg} etiqueta="Copiar mensaje con su liga" className={chico} />
                {metas && (
                  <details>
                    <summary className={resumenBtn}>Meta propia</summary>
                    <div className="mt-2 rounded-xl bg-sala/60 p-3">
                      <ActionForm inline action={metaVendedor} hidden={{ pid, sid: v.seller_id }} submit="Guardar meta" submitClass={chico}>
                        <input name="meta" type="number" min={0} aria-label="Meta de lugares pagados" placeholder="Vacío: la de su grupo" className={`${input} w-40 py-1.5 text-sm`} />
                      </ActionForm>
                    </div>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
