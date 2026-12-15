"use client";

import { useState, useTransition } from "react";
import { compressImage } from "@/lib/image-compress";
import { peso } from "@/lib/image-compress-rules";
import { createClient } from "@/lib/supabase/client";
import { marcarPagado, marcarPagadoCierre } from "../actions";

// Marcar pagado (0151, 0175). Se elige cómo se pagó (transferencia o efectivo; de inicio, lo que la persona prefiere).
// La foto es opcional (Diego): la de la transferencia o la del recibo firmado del efectivo, antes o después. Se comprime
// al máximo aquí (solo tiene que existir y leerse) y se guarda en la carpeta privada "honorarios" (AAAA-MM/<persona>/…).
// En efectivo, el pago cuenta como cobrado hasta que la persona confirma que lo recibió.
export function Comprobante({ mes, cierre, persona, pagado, conFoto, metodo: inicial }: {
  mes?: string; cierre?: string; persona: string; pagado: boolean; conFoto: boolean; metodo?: "transferencia" | "efectivo" | null;
}) {
  const [msg, setMsg] = useState("");
  const [metodo, setMetodo] = useState<"transferencia" | "efectivo">(inicial ?? "transferencia");
  const efectivo = metodo === "efectivo";
  const [pendiente, start] = useTransition();
  const enviar = (path: string | null, listo: string) => {
    const f = new FormData();
    if (mes) f.set("mes", mes);
    if (cierre) f.set("cierre", cierre);
    f.set("persona", persona);
    f.set("metodo", metodo);
    if (path) f.set("path", path);
    start(async () => {
      const r = cierre ? await marcarPagadoCierre(null, f) : await marcarPagado(null, f);
      setMsg(r?.ok ? listo : r?.message ?? "No se pudo marcar.");
    });
  };
  async function subir(file: File) {
    if (!file.type.startsWith("image/")) return setMsg(efectivo ? "Sube una foto del recibo firmado." : "Sube una foto o captura de la transferencia.");
    setMsg("Comprimiendo…");
    const c = await compressImage(file, "comprobante");
    const ext = c.file.type === "image/webp" ? "webp" : c.file.type === "image/png" ? "png" : "jpg";
    // Mes: AAAA-MM/<persona>/…; cierre de temporada: cierre-<id>/<persona>/….
    const path = `${cierre ? `cierre-${cierre}` : mes}/${persona}/${efectivo ? "efectivo" : "transferencia"}-${Date.now().toString(36)}.${ext}`;
    setMsg(`Subiendo (${peso(c.file.size)})…`);
    const { error } = await createClient().storage.from("honorarios").upload(path, c.file, { contentType: c.file.type });
    if (error) return setMsg("No se pudo subir. Intenta de nuevo.");
    enviar(path, `Listo: comprobante guardado (${peso(c.file.size)}).`);
  }
  return (
    <span className="flex flex-col items-end gap-1">
      {!pagado && (
        <span className="inline-flex overflow-hidden rounded-full border border-white/25 text-[11px] font-bold" role="radiogroup" aria-label="Cómo se pagó">
          {(["transferencia", "efectivo"] as const).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={metodo === m} onClick={() => setMetodo(m)}
              className={`px-2.5 py-1 ${metodo === m ? "bg-texto text-sala" : "text-texto-2"}`}>{m === "efectivo" ? "Efectivo" : "Transferencia"}</button>
          ))}
        </span>
      )}
      {!pagado && (
        <button type="button" disabled={pendiente} onClick={() => enviar(null, efectivo ? "Marcado: entregado en efectivo. Falta que lo confirme." : "Marcado como pagado.")} className="rounded-full bg-texto px-3 py-1.5 text-xs font-bold text-sala disabled:opacity-60">
          {efectivo ? "Entregué en efectivo" : "Marcar pagado"}
        </button>
      )}
      <label className={`cursor-pointer rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold ${pendiente ? "opacity-60" : ""}`}>
        {conFoto ? "Cambiar comprobante" : efectivo ? "Foto del recibo firmado (opcional)" : pagado ? "Subir comprobante (opcional)" : "Subir transferencia (opcional)"}
        <input type="file" accept="image/*" className="sr-only" disabled={pendiente} onChange={(e) => { const f = e.target.files?.[0]; if (f) void subir(f); e.target.value = ""; }} />
      </label>
      {msg && <span role="status" className="text-[11px] text-texto-3">{msg}</span>}
    </span>
  );
}
