"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ACCEPT_EXPEDIENTE } from "@/lib/expediente-upload";
import { subirPersonal } from "@/lib/personales-upload";
import { TIPOS_IDENTIFICACION } from "@/lib/requisitos-rules";
import { guardarIdentificacion } from "./actions";

// Subir mi identificación oficial (INE, pasaporte…): primero el archivo, luego se guarda en mi expediente.
export function IdentificacionForm({ uid, tipoActual, hay }: { uid: string; tipoActual: string | null; hay: boolean }) {
  const router = useRouter();
  const [tipo, setTipo] = useState(tipoActual ?? "ine");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  async function subir(file: File) {
    setMsg(""); setBusy(true);
    try {
      const up = await subirPersonal(uid, "identificacion", file);
      if ("error" in up) return setMsg(up.error);
      const r = await guardarIdentificacion(tipo, up.path);
      setMsg(r.message);
      if (r.ok) router.refresh();
    } finally { setBusy(false); }
  }
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm font-bold">
        Tipo
        <select value={tipo} onChange={(e) => setTipo(e.target.value)} className="rounded-xl border border-white/15 bg-sala px-3 py-2.5 font-normal">
          {Object.entries(TIPOS_IDENTIFICACION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="cursor-pointer self-start rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala">
        {busy ? "Subiendo…" : hay ? "Cambiar archivo" : "Subir foto o PDF"}
        <input type="file" accept={ACCEPT_EXPEDIENTE} className="sr-only" disabled={busy}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void subir(f); e.target.value = ""; }} />
      </label>
      <p className="text-xs text-texto-3">Por ambos lados si es INE (puede ser un PDF o una foto donde se vean los dos). Solo la ve la producción.</p>
      {msg && <p role="status" className="text-sm text-texto-2">{msg}</p>}
    </div>
  );
}
