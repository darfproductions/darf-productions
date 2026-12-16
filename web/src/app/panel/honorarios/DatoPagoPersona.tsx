import { CopiarTexto } from "@/components/CopiarTexto";
import { formatearClabe } from "@/lib/clabe-rules";
import type { DatoPago } from "@/lib/honorarios";

// 0161: junto al pago de cada persona, cómo quiere cobrar (para depositar sin preguntar).
export function DatoPagoPersona({ d }: { d: DatoPago | undefined }) {
  if (!d) return <span className="mt-1 block text-[11px] font-normal text-aviso">Sin datos de pago (los pone en Mi cuenta, Mis honorarios)</span>;
  // Aunque prefiera efectivo, su CLABE se muestra.
  return (
    <span className="mt-1 flex flex-col gap-1 text-[11px] font-normal text-texto-2">
      <span><b className="text-texto">{d.metodo === "efectivo" ? "Prefiere efectivo" : "Transferencia"}</b>{d.banco ? ` · ${d.banco}` : ""}{d.titular ? ` · ${d.titular}` : ""}</span>
      {d.clabe && (
        <span className="flex flex-wrap items-center gap-2">
          <span className="select-all font-mono text-xs text-texto">{formatearClabe(d.clabe)}</span>
          <CopiarTexto texto={d.clabe} etiqueta="Copiar CLABE" />
        </span>
      )}
    </span>
  );
}

// 0175: junto a un pago marcado, cómo se pagó y si falta que la persona lo confirme (efectivo) o avisó que no le llegó.
export function EstadoPagoPersona({ metodo, pagado, recibido, noLlego }: { metodo: "transferencia" | "efectivo" | null; pagado: boolean; recibido: boolean; noLlego: string | null }) {
  if (!pagado) return null;
  return (
    <>
      {metodo && <span className="text-texto-3">{metodo === "efectivo" ? "En efectivo" : "Por transferencia"}</span>}
      {noLlego !== null && !recibido && <span className="max-w-56 text-right font-bold text-[#ff8fa3]">Dice que no le llegó{noLlego ? `: “${noLlego}”` : ""}</span>}
      {metodo === "efectivo" && !recibido && noLlego === null && <span className="font-bold text-aviso">Falta que confirme que lo recibió</span>}
    </>
  );
}
