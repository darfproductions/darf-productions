import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm } from "@/components/panel/ActionForm";
import { Card, input } from "@/components/panel/ui";
import { chico, Dato, etiqueta, FaltaScript, pesos, resumenBtn } from "@/components/ventas/comun";
import { can, salidaBoletos } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { listPerformances } from "@/lib/boleteria";
import { getPanelProduction } from "@/lib/panel-data";
import { ligaWhatsApp } from "@/lib/pago-rules";
import { instituciones, ordenesVenta, planVenta, type Institucion } from "@/lib/ventas-plan";
import { guardarInstitucion, pagarComisionInstitucion } from "@/lib/ventas-plan-actions";
import { comisionInstitucion, ESTADOS_INSTITUCION, fechaCorta, hoyMx, llenarPlantilla, nombresCortos, textoPlantilla, TIPOS_INSTITUCION, type Paquete } from "@/lib/ventas-plan-rules";

export const metadata: Metadata = { title: "Instituciones y grupos" };

const campo = `${input} py-2 text-sm`;
const TONO: Record<string, string> = {
  por_contactar: "bg-white/10 text-texto-2", contactado: "bg-violeta-claro/15 text-violeta-claro", propuesta: "bg-aviso/15 text-aviso",
  visita: "bg-aviso/15 text-aviso", cerrado: "bg-exito/15 text-exito", perdido: "bg-carmin/15 text-[#ffd1d8]",
};

function Campos({ i, funciones, paquetes }: { i?: Institucion; funciones: { id: string; nombre: string }[]; paquetes: Paquete[] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={etiqueta}>Nombre<input name="nombre" required maxLength={120} defaultValue={i?.nombre} className={campo} placeholder="Colegio, empresa, academia…" /></label>
      <label className={etiqueta}>Tipo<select name="tipo" defaultValue={i?.tipo ?? "escuela"} className={campo}>{TIPOS_INSTITUCION.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className={etiqueta}>Estado<select name="estado" defaultValue={i?.estado ?? "por_contactar"} className={campo}>{ESTADOS_INSTITUCION.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label className={etiqueta}>Zona o colonia<input name="zona" maxLength={80} defaultValue={i?.zona ?? ""} className={campo} /></label>
      <label className={etiqueta}>Contacto<input name="contacto" maxLength={120} defaultValue={i?.contacto ?? ""} className={campo} placeholder="Nombre y cargo" /></label>
      <label className={etiqueta}>Teléfono<input name="telefono" inputMode="tel" maxLength={30} defaultValue={i?.telefono ?? ""} className={campo} /></label>
      <label className={etiqueta}>Quién de DARF la lleva<input name="responsable" maxLength={80} defaultValue={i?.responsable ?? ""} className={campo} /></label>
      <label className={etiqueta}>Lugares que se comprometieron<input name="lugares_comprometidos" type="number" min={0} defaultValue={i?.lugares_comprometidos ?? ""} className={campo} /></label>
      <label className={etiqueta}>Próximo paso<input name="proxima_accion" maxLength={200} defaultValue={i?.proxima_accion ?? ""} className={campo} placeholder="Ej. llevar carta a dirección" /></label>
      <label className={etiqueta}>Fecha del próximo paso<input name="proxima_fecha" type="date" defaultValue={i?.proxima_fecha ?? ""} className={campo} /></label>
      <label className={etiqueta}>Función<select name="performance_id" defaultValue={i?.performance_id ?? ""} className={campo}><option value="">Sin elegir</option>{funciones.map((f) => <option key={f.id} value={f.id}>{f.nombre}</option>)}</select></label>
      <label className={etiqueta}>Paquete<select name="paquete_id" defaultValue={i?.paquete_id ?? ""} className={campo}><option value="">Ninguno</option>{paquetes.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></label>
      <label className={etiqueta}>Aportación por lugar (opcional)<input name="comision_por_lugar" inputMode="decimal" defaultValue={i?.comision_por_lugar ?? ""} className={campo} placeholder="Vacío: la de su paquete o la de escuelas" /></label>
      <label className={`${etiqueta} sm:col-span-2`}>Notas<textarea name="notas" maxLength={2000} rows={2} defaultValue={i?.notas ?? ""} className={campo} /></label>
    </div>
  );
}

// Instituciones y grupos (0173): escuelas, empresas, alianzas, academias y parroquias. Cada una con su contacto, en qué
// va (por contactar, propuesta, cerrado…), su próximo paso, cuántos lugares lleva y la aportación que se le debe.
export default async function Instituciones({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/instituciones">) {
  const { id } = await params;
  const sp = await searchParams;
  const access = await requirePanel(`/panel/producciones/${id}/boletos/instituciones`);
  const gestiona = can(access, id, "instituciones.gestionar");
  if (!gestiona && !can(access, id, "ventas.ver")) redirect(salidaBoletos(access, id, "boletos/instituciones"));
  const paga = can(access, id, "dinero.verificar");
  const [{ lista, pagos }, plan, { ordenes, falta }, funciones, obra] = await Promise.all([instituciones(id), planVenta(id), ordenesVenta(id), listPerformances(id), getPanelProduction(id)]);
  if (falta) return <FaltaScript />;
  const estado = typeof sp.estado === "string" ? sp.estado : "";
  const hoy = hoyMx();
  const nombres = nombresCortos(funciones.map((f) => ({ id: f.id, starts_at: f.starts_at })));
  const fs = funciones.filter((f) => !f.cancelada_at).map((f) => ({ id: f.id, nombre: nombres.get(f.id) ?? "" }));
  const paquetes = plan.paquetes.filter((p) => p.activo);
  const comisionEscuela = plan.config?.comision_escuela ?? 40;
  const avance = (iid: string) => {
    const suyas = ordenes.filter((o) => o.institucion_id === iid);
    return {
      pagados: suyas.filter((o) => o.estado === "pagado").reduce((s, o) => s + o.lugares, 0),
      apartados: suyas.filter((o) => o.estado === "apartado").reduce((s, o) => s + o.lugares, 0),
      cortesias: suyas.filter((o) => o.estado === "cortesia").reduce((s, o) => s + o.lugares, 0),
    };
  };
  const filas = lista.map((i) => {
    const a = avance(i.id);
    const debe = comisionInstitucion(i, plan.paquetes.find((p) => p.id === i.paquete_id), comisionEscuela, a.pagados);
    const pagado = pagos.filter((p) => p.institucion_id === i.id).reduce((s, p) => s + Number(p.monto), 0);
    return { i, a, debe, pagado };
  });
  const vistas = filas.filter((f) => !estado || f.i.estado === estado);
  const porPagar = filas.reduce((s, f) => s + Math.max(0, f.debe - f.pagado), 0);
  const base = `/panel/producciones/${id}/boletos/instituciones`;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Dato titulo="Instituciones" valor={lista.length} nota={`${lista.filter((i) => i.estado === "cerrado").length} cerradas`} />
        <Dato titulo="Lugares comprometidos" valor={lista.reduce((s, i) => s + (i.lugares_comprometidos ?? 0), 0)} />
        <Dato titulo="Lugares pagados" valor={filas.reduce((s, f) => s + f.a.pagados, 0)} nota={`${filas.reduce((s, f) => s + f.a.apartados, 0)} apartados`} tono="bien" />
        <Dato titulo="Aportación por pagar" valor={pesos(porPagar)} nota={`Escuelas: ${pesos(comisionEscuela)} por lugar pagado`} tono={porPagar ? "aviso" : undefined} />
      </div>

      {gestiona && (
        <Card>
          <details>
            <summary className="cursor-pointer list-none text-lg font-black [&::-webkit-details-marker]:hidden">+ Agregar institución o grupo</summary>
            <div className="mt-3"><ActionForm action={guardarInstitucion} hidden={{ pid: id }} submit="Agregar"><Campos funciones={fs} paquetes={paquetes} /></ActionForm></div>
          </details>
        </Card>
      )}

      <nav aria-label="Filtrar por estado" className="flex flex-wrap gap-2 text-xs">
        {[["", "Todas"], ...ESTADOS_INSTITUCION].map(([v, l]) => (
          <Link key={v} href={v ? `${base}?estado=${v}` : base} className={`rounded-full border px-3 py-1.5 font-semibold ${estado === v ? "border-texto" : "border-white/20"}`}>
            {l} <span className="text-texto-3">{v ? lista.filter((i) => i.estado === v).length : lista.length}</span>
          </Link>
        ))}
      </nav>

      <ul className="flex flex-col gap-3">
        {vistas.map(({ i, a, debe, pagado }) => {
          const wa = ligaWhatsApp(i.telefono, llenarPlantilla(textoPlantilla("escuela", plan.plantillas), {
            nombre: (i.contacto ?? "").split(" ")[0] || "", obra: obra?.nombre ?? "la obra", funcion: i.performance_id ? nombres.get(i.performance_id) : fs.map((f) => f.nombre).join(" o "),
            monto: pesos(plan.paquetes.find((p) => p.id === i.paquete_id)?.precio_fijo ?? 250), whatsapp: plan.config?.whatsapp ?? "",
          }));
          const tarde = i.proxima_fecha && i.proxima_fecha < hoy && !["cerrado", "perdido"].includes(i.estado);
          return (
            <li key={i.id}>
              <Card className="flex flex-col gap-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-lg font-black">{i.nombre} <span className={`ml-1 rounded-full px-2 py-0.5 align-middle text-[11px] font-bold ${TONO[i.estado]}`}>{ESTADOS_INSTITUCION.find(([v]) => v === i.estado)?.[1]}</span></p>
                    <p className="text-sm text-texto-2">
                      {TIPOS_INSTITUCION.find(([v]) => v === i.tipo)?.[1]}{i.zona ? ` · ${i.zona}` : ""}{i.contacto ? ` · ${i.contacto}` : ""}
                      {i.telefono && <> · <a href={`tel:${i.telefono}`} className="underline">{i.telefono}</a></>}
                    </p>
                    {(i.proxima_accion || i.proxima_fecha) && <p className={`text-xs ${tarde ? "text-[#ff8fa3]" : "text-texto-3"}`}>Próximo paso: {i.proxima_accion ?? ""}{i.proxima_fecha ? ` (${fechaCorta(i.proxima_fecha)})` : ""}</p>}
                    {i.responsable && <p className="text-xs text-texto-3">La lleva {i.responsable}</p>}
                  </div>
                  <div className="text-right text-sm">
                    <p><b className="text-lg">{a.pagados}</b> pagados{i.lugares_comprometidos ? ` de ${i.lugares_comprometidos}` : ""}</p>
                    <p className="text-xs text-texto-2">{a.apartados} apartados · {a.cortesias} cortesías</p>
                    {debe > 0 && <p className={`text-xs ${debe - pagado > 0 ? "text-aviso" : "text-exito"}`}>Aportación {pesos(debe)} · pagado {pesos(pagado)}</p>}
                  </div>
                </div>
                {i.notas && <p className="whitespace-pre-line text-xs text-texto-2">{i.notas}</p>}
                <div className="flex flex-wrap items-start gap-2">
                  {wa && <a href={wa} target="_blank" rel="noreferrer" className={chico}>WhatsApp: propuesta</a>}
                  {gestiona && (
                    <details>
                      <summary className={resumenBtn}>Editar</summary>
                      <div className="mt-2 rounded-xl bg-sala/60 p-3"><ActionForm action={guardarInstitucion} hidden={{ pid: id, id: i.id }} submit="Guardar"><Campos i={i} funciones={fs} paquetes={paquetes} /></ActionForm></div>
                    </details>
                  )}
                  {paga && debe - pagado > 0 && (
                    <details>
                      <summary className={resumenBtn}>Pagar aportación</summary>
                      <div className="mt-2 max-w-sm rounded-xl bg-sala/60 p-3">
                        <ActionForm action={pagarComisionInstitucion} hidden={{ pid: id, institucion: i.id }} submit="Anotar pago" submitClass={chico} confirm={`¿Anotar el pago de la aportación a ${i.nombre}?`}>
                          <label className={etiqueta}>Monto<input name="monto" inputMode="decimal" defaultValue={debe - pagado} className={campo} /></label>
                          <label className={etiqueta}>Nota<input name="nota" maxLength={300} className={campo} placeholder="Ej. transferencia del 20 de enero" /></label>
                        </ActionForm>
                      </div>
                    </details>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
        {vistas.length === 0 && <li><Card><p className="text-sm text-texto-2">{lista.length ? "Ninguna con este estado." : "Aún no hay instituciones. Agrega la primera arriba."}</p></Card></li>}
      </ul>
      <p className="text-xs text-texto-3">Para contar los lugares de una institución, liga sus órdenes en Órdenes, Datos de la venta.</p>
    </>
  );
}
