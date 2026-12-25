import { Icono } from "@/components/Icono";
import { CopyLink } from "@/components/panel/CopyLink";
import { ligaDescuento, mensajeDescuento } from "@/lib/descuento-liga-rules";
import { TAMANO_PREVENTA, type FormatoPreventa } from "@/lib/difusion-preventa-rules";
import { CompartirWhatsApp } from "../preventa/CompartirWhatsApp";

const chip = "inline-flex items-center gap-1 rounded-full border border-linea-2 px-3 py-1.5 text-xs font-bold hover:border-white/50";

/** Liga directa a la compra con el código puesto, su QR y la imagen para mandar (póster, %, código, liga y QR). */
export function CompartirCodigo({ pid, codigo, percent, hasta, obra }: { pid: string; codigo: string; percent: number; hasta: string | null; obra: string }) {
  const path = ligaDescuento(pid, codigo);
  const diseno = `/panel/producciones/${pid}/boletos/descuentos/${encodeURIComponent(codigo)}/diseno`;
  return (
    <div className="mt-3 flex flex-col gap-2 rounded-lg bg-sala p-3 text-xs">
      <p className="break-all text-texto-3">Liga: <span className="font-semibold text-texto-2">{path}</span> <span className="text-texto-3">(abre la compra con el código ya puesto)</span></p>
      <div className="flex flex-wrap items-center gap-2">
        <CopyLink path={path} />
        <CompartirWhatsApp path={path} texto={mensajeDescuento({ codigo: codigo, percent, obra, hasta })} />
        <a href={`${diseno}?f=qr&descargar=1`} className={chip}>QR <Icono nombre="flecha-abajo" /></a>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold text-texto-2">Imagen para mandar:</span>
        {(Object.entries(TAMANO_PREVENTA) as [FormatoPreventa, { label: string }][]).map(([f, t]) => (
          <a key={f} href={`${diseno}?f=${f}&descargar=1`} className={chip}>{t.label} <Icono nombre="flecha-abajo" /></a>
        ))}
        <a href={`${diseno}?f=historia`} target="_blank" rel="noopener" className="font-bold text-violeta-claro">Ver</a>
      </div>
    </div>
  );
}
