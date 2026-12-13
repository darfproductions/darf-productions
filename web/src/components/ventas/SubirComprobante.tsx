"use client";

import { useState } from "react";
import { compressImage } from "@/lib/image-compress";
import { createClient } from "@/lib/supabase/client";
import { registrarComprobante, type PlanState } from "@/lib/ventas-plan-actions";

// Subir el comprobante de un depósito o transferencia (0173): foto (se comprime) o PDF, a la carpeta privada
// "comprobantes" en <obra>/<orden>/. Solo lo ve quien ve las ventas de la obra.
export function SubirComprobante({ pid, order, tiene }: { pid: string; order: string; tiene: boolean }) {
  const [msg, setMsg] = useState<PlanState>(null);
  const [subiendo, setSubiendo] = useState(false);
  async function subir(file: File | undefined) {
    if (!file) return;
    setMsg(null);
    const pdf = file.type === "application/pdf";
    if (!pdf && !file.type.startsWith("image/")) return setMsg({ ok: false, message: "Elige una foto o un PDF." });
    if (pdf && file.size > 3 * 1024 * 1024) return setMsg({ ok: false, message: "El PDF pesa más de 3 MB." });
    setSubiendo(true);
    try {
      const f = pdf ? file : (await compressImage(file, "comprobante")).file;
      const ext = pdf ? "pdf" : f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg";
      const path = `${pid}/${order}/${Date.now()}.${ext}`;
      const { error } = await createClient().storage.from("comprobantes").upload(path, f, { contentType: f.type });
      if (error) return setMsg({ ok: false, message: "No se pudo subir el comprobante. Intenta de nuevo." });
      setMsg(await registrarComprobante(pid, order, path));
    } finally {
      setSubiendo(false);
    }
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <label className={`cursor-pointer rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold hover:border-white/50 ${subiendo ? "opacity-60" : ""}`}>
        {subiendo ? "Subiendo…" : tiene ? "Cambiar comprobante" : "Subir comprobante"}
        <input type="file" accept="image/*,application/pdf" className="sr-only" disabled={subiendo} onChange={(e) => subir(e.target.files?.[0])} />
      </label>
      {msg && <span className={`text-xs ${msg.ok ? "text-exito" : "text-[#ff8fa3]"}`}>{msg.message}</span>}
    </span>
  );
}
