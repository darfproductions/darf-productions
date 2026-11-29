"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { input } from "@/components/panel/ui";
import { precioBoleto, type BoletoFisico } from "@/lib/venta-fisica-rules";
import { liberarBoletos, venderBoletos } from "../actions";

const METODOS: [string, string][] = [["efectivo", "Efectivo"], ["transferencia", "Transferencia"], ["tarjeta", "Tarjeta"], ["deposito", "Depósito"], ["otro", "Otro"]];
const ESTADO: Record<BoletoFisico["estado"], string> = { apartado: "Apartado", vendido: "Vendido", liberado: "Liberado" };
const CLASE: Record<BoletoFisico["estado"], string> = { apartado: "bg-aviso/15 text-aviso", vendido: "bg-exito/15 text-exito", liberado: "bg-white/10 text-texto-3" };

// Después de la venta: palomea los que se vendieron y dales «Marcar vendidos»; los que sobraron, «Liberar».
export function MarcarLote({ pid, lote, boletos }: { pid: string; lote: string; boletos: BoletoFisico[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [metodo, setMetodo] = useState("efectivo");
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const apartados = boletos.filter((b) => b.estado === "apartado");
  const elegidos = [...sel].filter((id) => apartados.some((b) => b.id === id));
  const total = apartados.filter((b) => sel.has(b.id)).reduce((a, b) => a + Number(b.precio), 0);

  const cambiar = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const correr = (f: () => Promise<{ ok: boolean; message?: string }>) => start(async () => {
    const r = await f();
    setMsg({ ok: r.ok, t: r.message ?? (r.ok ? "Listo." : "No se pudo.") });
    if (r.ok) { setSel(new Set()); router.refresh(); }
  });
  const vender = () => {
    if (!elegidos.length) return setMsg({ ok: false, t: "Palomea los boletos que se vendieron." });
    if (!confirm(`¿Marcar ${elegidos.length} ${elegidos.length === 1 ? "boleto" : "boletos"} como vendidos (${precioBoleto(total)}, ${METODOS.find((m) => m[0] === metodo)?.[1].toLowerCase()})? Quedan pagados y pasan en la puerta.`)) return;
    correr(() => venderBoletos(pid, lote, elegidos, metodo));
  };
  const liberar = (todos: boolean) => {
    const n = todos ? apartados.length : elegidos.length;
    if (!n) return setMsg({ ok: false, t: "Palomea los boletos que vas a liberar." });
    if (!confirm(`¿Liberar ${n} ${n === 1 ? "asiento" : "asientos"}? Vuelven a estar a la venta y esos boletos impresos ya no sirven en la puerta.`)) return;
    correr(() => liberarBoletos(pid, lote, todos ? null : elegidos));
  };

  return (
    <div className="flex flex-col gap-3">
      {apartados.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl bg-sala p-3">
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setSel(new Set(apartados.map((b) => b.id)))} className="rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold">Palomear todos</button>
            <button type="button" onClick={() => setSel(new Set())} className="rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold">Quitar palomitas</button>
            <span className="text-sm text-texto-2">{elegidos.length} de {apartados.length} palomeados · {precioBoleto(total)}</span>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs font-semibold">Cómo pagaron
              <select className={input} value={metodo} onChange={(e) => setMetodo(e.target.value)}>
                {METODOS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <button type="button" disabled={pending} onClick={vender} className="rounded-full bg-texto px-4 py-2.5 text-sm font-bold text-sala disabled:opacity-60">Marcar vendidos</button>
            <button type="button" disabled={pending} onClick={() => liberar(false)} className="rounded-full border border-white/25 px-4 py-2.5 text-sm font-bold disabled:opacity-60">Liberar palomeados</button>
            <button type="button" disabled={pending} onClick={() => liberar(true)} className="rounded-full border border-aviso/50 px-4 py-2.5 text-sm font-bold text-aviso disabled:opacity-60">Liberar todos los que sobraron</button>
          </div>
        </div>
      )}
      {msg && <p role="status" className={`text-sm font-semibold ${msg.ok ? "text-exito" : "text-aviso"}`}>{msg.t}</p>}
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {boletos.map((b) => (
          <li key={b.id}>
            <label className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${b.estado === "apartado" ? "cursor-pointer" : ""} ${sel.has(b.id) ? "border-texto bg-white/5" : "border-white/10"}`}>
              {b.estado === "apartado" && <input type="checkbox" checked={sel.has(b.id)} onChange={() => cambiar(b.id)} className="h-5 w-5 shrink-0" />}
              <span className="min-w-0 flex-1">
                <b>{b.seccion ? `${b.seccion} · ` : ""}Fila {b.fila || "—"} · {b.numero ?? b.asiento}</b>
                <span className="block text-xs text-texto-3">{b.folio} · {b.zona ?? ""} {precioBoleto(Number(b.precio))}{b.orden ? ` · orden ${b.orden}` : ""}</span>
              </span>
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${CLASE[b.estado]}`}>{ESTADO[b.estado]}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}
