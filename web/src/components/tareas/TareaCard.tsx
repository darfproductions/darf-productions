"use client";

import { useState, useTransition } from "react";
import { compressImage } from "@/lib/image-compress";
import { peso } from "@/lib/image-compress-rules";
import { createClient } from "@/lib/supabase/client";
import { borrarTarea, marcarTarea, quitarFoto, registrarFoto, type TareaState } from "@/lib/tareas-actions";
import { MAX_FOTOS, nombresCortos, rutaFoto, venceTexto, type Tarea } from "@/lib/tareas-rules";

// Una tarea (0171). modo "panel": quien maneja el equipo (ve a quién se asignó, puede borrarla). modo "cuenta": a quien
// se le asignó (ve de qué obra es). En los dos se puede marcar lista, regresar a pendiente y subir fotos (opcionales).
export function TareaCard({ tarea, modo, hoy }: { tarea: Tarea; modo: "panel" | "cuenta"; hoy: string }) {
  const [msg, setMsg] = useState<TareaState>(null);
  const [nota, setNota] = useState("");
  const [abierta, setAbierta] = useState(false);
  const [pendiente, start] = useTransition();
  const [subiendo, setSubiendo] = useState("");
  const pid = tarea.production_id;
  const lista = tarea.estado === "lista";
  const vence = lista ? null : venceTexto(tarea.vence, hoy);
  const correr = (fn: () => Promise<TareaState>) => start(async () => setMsg(await fn()));

  async function subir(files: FileList) {
    setMsg(null);
    const lugar = MAX_FOTOS - tarea.fotos.length;
    const elegidas = [...files].filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, lugar));
    if (!elegidas.length) return setMsg({ ok: false, message: lugar <= 0 ? `Esta tarea ya tiene ${MAX_FOTOS} fotos (el máximo).` : "Elige fotos (JPG, PNG o WebP)." });
    let n = 0;
    for (const file of elegidas) {
      n += 1;
      setSubiendo(`Comprimiendo foto ${n} de ${elegidas.length}…`);
      const c = await compressImage(file, "tarea");
      const path = rutaFoto(pid, tarea.id, c.file.type);
      setSubiendo(`Subiendo foto ${n} de ${elegidas.length} (${peso(c.file.size)})…`);
      const { error } = await createClient().storage.from("tareas").upload(path, c.file, { contentType: c.file.type });
      if (error) { setSubiendo(""); return setMsg({ ok: false, message: "No se pudo subir la foto. Intenta de nuevo." }); }
      const r = await registrarFoto(tarea.id, path, pid);
      if (!r?.ok) { setSubiendo(""); return setMsg(r); }
    }
    setSubiendo("");
    setMsg({ ok: true, message: elegidas.length === 1 ? "Foto agregada." : `${elegidas.length} fotos agregadas.` });
  }

  const ocupado = pendiente || !!subiendo;
  return (
    <article className={`flex flex-col gap-3 rounded-2xl border p-5 ${lista ? "border-exito/30 bg-exito/5" : "border-linea-2 bg-telon"}`}>
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          {modo === "cuenta" && <span className="text-xs font-bold uppercase tracking-wide text-texto-3">{tarea.obra}</span>}
          <h3 className="text-lg font-bold leading-snug">{tarea.titulo}</h3>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${lista ? "bg-exito/20 text-[#c6f6e0]" : vence?.tarde ? "bg-carmin/20 text-[#ffd1d8]" : "bg-white/10 text-texto-2"}`}>
          {lista ? "Lista" : vence?.texto ?? "Pendiente"}
        </span>
      </header>

      {tarea.descripcion && <p className="whitespace-pre-line text-sm text-texto-2">{tarea.descripcion}</p>}

      <p className="text-xs text-texto-3">
        {modo === "panel" ? <>Para: {nombresCortos(tarea.personas, 4)}</> : tarea.creada_por ? <>Te la asignó {tarea.creada_por}</> : null}
      </p>

      {lista && (
        <p className="text-sm text-texto-2">
          La marcó {tarea.hecha_por ?? "alguien"}
          {tarea.hecha_at ? ` el ${new Date(tarea.hecha_at).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "America/Mexico_City" })}` : ""}.
          {tarea.nota && <span className="mt-1 block whitespace-pre-line text-texto">&ldquo;{tarea.nota}&rdquo;</span>}
        </p>
      )}

      {tarea.fotos.length > 0 && (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {tarea.fotos.map((f) => (
            <li key={f.id} className="relative">
              {f.url ? (
                <a href={f.url} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-lg bg-telon-2">
                  {/* eslint-disable-next-line @next/next/no-img-element -- liga temporal de la carpeta privada */}
                  <img src={f.url} alt={`Foto de ${f.subida_por}`} className="h-full w-full object-cover" loading="lazy" />
                </a>
              ) : (
                <span className="flex aspect-square items-center justify-center rounded-lg bg-telon-2 text-xs text-texto-3">Sin vista</span>
              )}
              {(f.mia || modo === "panel") && (
                <button
                  type="button"
                  disabled={ocupado}
                  onClick={() => { if (window.confirm("¿Quitar esta foto?")) correr(() => quitarFoto(f.id, pid)); }}
                  className="absolute right-1 top-1 rounded-full bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white disabled:opacity-60"
                >
                  Quitar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!lista && !abierta && (
          <button type="button" disabled={ocupado} onClick={() => setAbierta(true)} className="rounded-full bg-texto px-4 py-2 text-sm font-bold text-sala disabled:opacity-60">
            Marcar como lista
          </button>
        )}
        {lista && (
          <button type="button" disabled={ocupado} onClick={() => correr(() => marcarTarea(tarea.id, false, "", pid))} className="rounded-full border border-linea-2 px-4 py-2 text-sm font-bold hover:border-white/50 disabled:opacity-60">
            Regresar a pendiente
          </button>
        )}
        {tarea.fotos.length < MAX_FOTOS && (
          <label className={`cursor-pointer rounded-full border border-linea-2 px-4 py-2 text-sm font-bold hover:border-white/50 ${ocupado ? "pointer-events-none opacity-60" : ""}`}>
            {tarea.fotos.length ? "Agregar fotos" : "Subir fotos (opcional)"}
            <input type="file" accept="image/*" multiple className="sr-only" disabled={ocupado} onChange={(e) => { if (e.target.files?.length) void subir(e.target.files); e.target.value = ""; }} />
          </label>
        )}
        {modo === "panel" && (
          <button
            type="button"
            disabled={ocupado}
            onClick={() => { if (window.confirm("¿Borrar esta tarea y sus fotos? No se puede deshacer.")) correr(() => borrarTarea(tarea.id, pid)); }}
            className="ml-auto text-xs font-bold text-texto-3 underline hover:text-texto disabled:opacity-60"
          >
            Borrar
          </button>
        )}
      </div>

      {abierta && !lista && (
        <div className="flex flex-col gap-2 rounded-xl bg-telon-2 p-3">
          <label className="flex flex-col gap-1 text-sm font-bold">
            Nota (opcional)
            <textarea
              value={nota}
              maxLength={500}
              rows={2}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Por ejemplo: quedó en el camerino 2."
              className="rounded-lg border border-linea-2 bg-telon px-3 py-2 font-normal text-texto outline-none focus:border-lila"
            />
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={ocupado}
              onClick={() => correr(async () => { const r = await marcarTarea(tarea.id, true, nota, pid); if (r?.ok) { setAbierta(false); setNota(""); } return r; })}
              className="rounded-full bg-texto px-4 py-2 text-sm font-bold text-sala disabled:opacity-60"
            >
              Confirmar: ya está lista
            </button>
            <button type="button" disabled={ocupado} onClick={() => setAbierta(false)} className="rounded-full px-3 py-2 text-sm font-bold text-texto-2">
              Cancelar
            </button>
          </div>
        </div>
      )}

      {(subiendo || msg) && (
        <p role="status" className={`text-xs ${msg && !msg.ok && !subiendo ? "text-[#ffd1d8]" : "text-texto-2"}`}>{subiendo || msg?.message}</p>
      )}
    </article>
  );
}
