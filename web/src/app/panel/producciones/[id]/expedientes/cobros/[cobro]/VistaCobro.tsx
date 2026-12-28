import { BackLink, Card } from "@/components/panel/ui";
import { Icono } from "@/components/Icono";
import { ESTADO_COBRO, avanceCobro, mensajeCobro, textoAudiencia, type Candidato, type CobroEstado, type CobroPersona, type CobroResumen } from "@/lib/cobros-rules";
import { pesos } from "@/lib/member-rules";
import { METODOS, ligaWhatsApp } from "@/lib/pago-rules";
import { ReviewForm } from "../../../solicitudes/ReviewForm";
import { AccionesPersona, AgregarPersona, BotonesCobro } from "../Formas";

const dia = (d: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${d.slice(0, 10)}T12:00:00Z`));
const ORDEN: CobroEstado[] = ["por_confirmar", "vencido", "pendiente", "pagado", "perdonado"];
const SITIO = "https://www.darfproductions.com";

/** Un cobro extra con su gente (0202). */
export function VistaCobro({ id, c, personas, fuera, tel, urls, nombreObra }: {
  id: string; c: CobroResumen; personas: CobroPersona[]; fuera: Candidato[]; tel: Map<string, string | null>; urls: Map<string, string>; nombreObra: string;
}) {
  const cancelado = !!c.cancelado_at;
  const deben = personas.filter((p) => p.user_id && (p.estado === "pendiente" || p.estado === "vencido")).length;
  return (
    <div className="flex flex-col gap-5">
      <BackLink href={`/panel/producciones/${id}/expedientes/cobros`}>Cobros extra</BackLink>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold">{c.concepto}{cancelado && <span className="ml-2 rounded-full bg-[#5a1a22] px-2 py-0.5 align-middle text-xs font-bold text-[#fecdd3]">CANCELADO</span>}</h2>
        <p className="text-sm text-texto-2">
          {pesos(c.monto)} por persona · {textoAudiencia(c)}{c.fecha_limite ? ` · vence el ${dia(c.fecha_limite)}` : " · sin fecha límite"} · {c.metodos.map((m) => METODOS[m] ?? m).join(" o ")}
        </p>
        {c.descripcion && <p className="text-sm text-texto-3">{c.descripcion}</p>}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card className="text-center"><p className="text-2xl font-black">{c.pagaron}/{c.total}</p><p className="text-xs text-texto-3">Pagaron ({avanceCobro(c)}%)</p></Card>
        <Card className="text-center"><p className="text-2xl font-black">{pesos(c.cobrado)}</p><p className="text-xs text-texto-3">Cobrado</p></Card>
        <Card className="text-center"><p className="text-2xl font-black">{pesos(c.por_cobrar)}</p><p className="text-xs text-texto-3">Falta</p></Card>
        <Card className="text-center"><p className={`text-2xl font-black ${c.por_confirmar ? "text-[#fde68a]" : ""}`}>{c.por_confirmar}</p><p className="text-xs text-texto-3">Por confirmar</p></Card>
      </div>
      {!cancelado && <BotonesCobro pid={id} cobro={c.id} deben={deben} />}
      <ul className="flex flex-col gap-2">
        {[...personas].sort((a, b) => ORDEN.indexOf(a.estado) - ORDEN.indexOf(b.estado) || a.nombre.localeCompare(b.nombre, "es")).map((p) => {
          const e = ESTADO_COBRO[p.estado];
          const falta = Math.max(0, p.monto - p.pagado);
          const t = p.user_id ? tel.get(p.user_id) : null;
          const wa = t && (p.estado === "pendiente" || p.estado === "vencido") ? ligaWhatsApp(t, mensajeCobro(p.nombre, c, falta, nombreObra, `${SITIO}/cuenta/produccion/${id}#cobros`)) : null;
          const url = p.solicitud?.archivo_path ? urls.get(p.solicitud.archivo_path) : undefined;
          return (
            <li key={p.id}>
              <Card className="flex flex-col gap-2 p-4 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">{p.nombre}{p.sin_cuenta && <span className="ml-2 text-xs font-normal text-texto-3">sin cuenta</span>}</p>
                  <span className="flex items-center gap-2">
                    <span>{p.estado === "pagado" ? pesos(p.pagado) : p.pagado > 0 ? `${pesos(p.pagado)} de ${pesos(p.monto)}` : pesos(p.monto)}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${e.cls}`}>{e.label}</span>
                  </span>
                </div>
                {p.pagos.length > 0 && (
                  <p className="text-xs text-texto-3">
                    {p.pagos.map((x) => `${x.folio ?? "Pago"} · ${pesos(x.monto)} · ${METODOS[x.metodo] ?? x.metodo}${x.fecha_pago ? ` · ${dia(x.fecha_pago)}` : ""}`).join("  |  ")}
                  </p>
                )}
                {p.solicitud && (
                  <div className="rounded-lg border border-[#f2b544]/30 bg-[#f2b544]/5 p-3">
                    <p className="font-semibold">Avisó «Ya pagué»: {pesos(p.solicitud.monto)} · {METODOS[p.solicitud.metodo] ?? p.solicitud.metodo}{p.solicitud.fecha_pago ? ` · el ${dia(p.solicitud.fecha_pago)}` : ""}</p>
                    {p.solicitud.metodo === "efectivo" && !p.solicitud.archivo_path && <p className="text-xs font-bold text-aviso">Sin comprobante: confirma que se recibió el efectivo.</p>}
                    {url && <a href={url} target="_blank" rel="noreferrer" className="font-bold text-violeta-claro underline">Ver comprobante <Icono nombre="externo" /></a>}
                    {p.solicitud.nota && <p className="text-texto-2">«{p.solicitud.nota}»</p>}
                    <ReviewForm pid={id} id={p.solicitud.id} tipo="pago" monto={p.solicitud.monto} conDoc={false} queAprueba={`Al aprobar, el pago se registra en ${c.concepto} con este monto y le llega su recibo.`} />
                  </div>
                )}
                {!cancelado && !p.solicitud && (
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <AccionesPersona pid={id} p={p} metodos={c.metodos} />
                    {wa && <a href={wa} target="_blank" rel="noreferrer" className="rounded-full border border-linea-2 px-3 py-1 text-xs font-bold hover:border-white/50">Recordar por WhatsApp <Icono nombre="externo" /></a>}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
      {!cancelado && <AgregarPersona pid={id} cobro={c.id} opciones={fuera} />}
    </div>
  );
}
