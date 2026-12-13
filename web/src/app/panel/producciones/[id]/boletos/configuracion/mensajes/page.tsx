import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import { chico, FaltaScript } from "@/components/ventas/comun";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { planVenta } from "@/lib/ventas-plan";
import { guardarPlantilla } from "@/lib/ventas-plan-actions";
import { palabrasEvitadas, PLANTILLAS } from "@/lib/ventas-plan-rules";

export const metadata: Metadata = { title: "Mensajes de WhatsApp" };

const DATOS = "{nombre} {lugares} {monto} {fecha_limite} {funcion} {codigo} {obra} {link} {whatsapp} {quedan}";

// Mensajes de WhatsApp de la venta (0173): los textos que salen con un toque en Cobranza, Órdenes, Vendedores e
// Instituciones. Cada obra puede cambiar los suyos; "Regresar al de siempre" quita el cambio.
export default async function Mensajes({ params }: PageProps<"/panel/producciones/[id]/boletos/configuracion/mensajes">) {
  const { id } = await params;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/configuracion/mensajes`);
  const edita = can(access, id, "ventas.configurar");
  if (!edita && !can(access, id, "ventas.ver")) redirect(salidaBoletos(access, id, "boletos/configuracion/mensajes"));
  const plan = await planVenta(id);
  if (plan.falta) return <FaltaScript />;

  return (
    <>
      <Card>
        <h2 className="titular mb-1 text-xl">Mensajes de WhatsApp</h2>
        <p className="text-sm text-texto-2">Lo que va entre llaves se cambia solo por los datos de cada persona: <span className="font-mono text-xs">{DATOS}</span></p>
        <p className="mt-1 text-xs text-aviso">Recuerda: “aparta tu lugar” y “lugares”; nunca “boletos” ni “precios”.</p>
      </Card>
      {PLANTILLAS.map((p) => {
        const propio = plan.plantillas[p.clave];
        const texto = propio ?? p.texto;
        const evitar = palabrasEvitadas(texto);
        return (
          <Card key={p.clave}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-black">{p.titulo}</h3>
              <span className="text-xs text-texto-3">{p.para}{propio ? " · cambiado para esta obra" : ""}</span>
            </div>
            {evitar.length > 0 && <p className="mb-2 text-xs text-aviso">Este mensaje dice “{evitar.join("”, “")}”. Mejor usa “lugares” y “aparta tu lugar”.</p>}
            {edita ? (
              <div className="flex flex-col gap-2">
                <ActionForm action={guardarPlantilla} hidden={{ pid: id, clave: p.clave }} submit="Guardar mensaje" submitClass={chico}>
                  <textarea name="texto" rows={4} maxLength={2000} defaultValue={texto} aria-label={p.titulo} className={`${input} text-sm`} />
                </ActionForm>
                {propio && <ActionForm inline action={guardarPlantilla} hidden={{ pid: id, clave: p.clave, restaurar: "si" }} submit="Regresar al de siempre" submitClass={chico} confirm="¿Regresar al mensaje de siempre?" />}
              </div>
            ) : <p className="whitespace-pre-line rounded-xl bg-sala/60 p-3 text-sm">{texto}</p>}
          </Card>
        );
      })}
    </>
  );
}
