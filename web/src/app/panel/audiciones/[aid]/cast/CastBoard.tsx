"use client";

/* eslint-disable @next/next/no-img-element -- fotos privadas con enlace temporal */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ActionForm } from "@/components/panel/ActionForm";
import { resumenEnvio } from "@/lib/votacion-rules";
import { SECCIONES, type Categoria } from "./secciones";
import { agregarPersonaje, mandarCast, moverEnCast, quitarPersonaje } from "../../votacion-actions";

type Persona = { id: string; nombre: string; numero: number | null; foto_path: string | null; cuenta: boolean; votos?: number };
export type Tablero = {
  fase: string;
  /** 0167: solo Dirección general (audiciones.cast) mueve, agrega personajes y manda. */
  puede_mover?: boolean;
  titulo?: string; obra?: string | null;
  /** 0168: protagonista, apoyo o ensamble (grupo de ensamble). */
  roles: { id: string; nombre: string; categoria?: Categoria; nota?: string | null; sin_votos?: boolean; asignados: Persona[]; pista: { id: string; nombre: string; votos: number }[] }[];
  ensamble: Persona[];
  fuera: Persona[];
};

const input = "rounded-lg border border-linea bg-sala px-3 py-2.5 text-sm";

// Tablero del ajuste: columnas por personaje (en orden de importancia), Ensamble y No seleccionados.
// Se arrastra un nombre a otra columna o, en celular, se elige "Mover a…".
export function CastBoard({ aid, tablero, fotos, enviado, conObra, asigna = false }: { aid: string; tablero: Tablero; fotos: Record<string, string>; enviado: boolean; conObra: boolean; asigna?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [sobre, setSobre] = useState<string | null>(null);
  const [nuevo, setNuevo] = useState("");
  const [nuevoQuien, setNuevoQuien] = useState("");
  const [nuevoTipo, setNuevoTipo] = useState<Categoria>("apoyo");
  // Solo se ve (no se mueve) si ya se mandó o si quien lo ve no es Dirección general.
  const fijo = enviado || tablero.puede_mover === false;
  const todos = [...tablero.roles.flatMap((r) => r.asignados), ...tablero.ensamble, ...tablero.fuera]
    .sort((a, b) => (a.numero ?? 9999) - (b.numero ?? 9999) || a.nombre.localeCompare(b.nombre, "es"));
  const destinos = [...tablero.roles.map((r) => ({ id: r.id, nombre: r.nombre })), { id: "ensamble", nombre: "Ensamble general" }, { id: "fuera", nombre: "No seleccionados" }];
  // Dónde está hoy cada persona, para «Agregar a alguien» en cada personaje.
  const dondeEsta = new Map<string, string>([
    ...tablero.roles.flatMap((r) => r.asignados.map((p) => [p.id, r.nombre] as [string, string])),
    ...tablero.ensamble.map((p) => [p.id, "Ensamble general"] as [string, string]),
  ]);

  const correr = (f: () => Promise<{ ok: boolean; message?: string }>, si?: () => void) => {
    setError("");
    start(async () => {
      const r = await f();
      if (!r.ok) setError(r.message ?? "No se pudo.");
      else si?.();
      router.refresh();
    });
  };
  const agregar = () => {
    if (!nuevo.trim()) { setError("Escribe el nombre del personaje."); return; }
    correr(() => agregarPersonaje(aid, nuevo, nuevoQuien || null, nuevoTipo), () => { setNuevo(""); setNuevoQuien(""); });
  };

  const mover = (app: string, destino: string) => {
    setError("");
    start(async () => {
      const r = await moverEnCast(aid, app, destino);
      if (!r.ok) setError(r.message ?? "No se pudo mover.");
      router.refresh();
    });
  };

  const tarjeta = (p: Persona, actual: string) => (
    <li key={p.id} draggable={!fijo} onDragStart={(e) => e.dataTransfer.setData("text/plain", p.id)}
      className={`flex flex-col gap-1.5 rounded-lg bg-sala px-2 py-1.5 text-sm ${fijo ? "" : "cursor-grab active:cursor-grabbing"}`}>
      <span className="flex items-center gap-2">
      <span className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-telon-2">{p.foto_path && fotos[p.foto_path] && <img src={fotos[p.foto_path]} alt="" className="h-full w-full object-cover" />}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-tight [overflow-wrap:anywhere]">{p.numero ? `Nº ${p.numero} · ` : ""}{p.nombre}</span>
        <span className="block text-[11px] text-texto-3">{p.votos !== undefined ? `${p.votos} ${p.votos === 1 ? "voto" : "votos"}` : ""}{!p.cuenta ? `${p.votos !== undefined ? " · " : ""}sin cuenta` : ""}</span>
      </span>
      </span>
      {!fijo && (
        <select aria-label={`Mover a ${p.nombre}`} value="" disabled={pending} onChange={(e) => e.target.value && mover(p.id, e.target.value)} className="w-full rounded-md border border-linea-2 bg-telon px-1 py-1 text-xs">
          <option value="">Mover a…</option>
          {destinos.filter((d) => d.id !== actual).map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
        </select>
      )}
    </li>
  );

  const columna = (id: string, titulo: string, personas: Persona[], extra?: React.ReactNode) => (
    <section key={id} aria-label={titulo}
      onDragOver={(e) => { if (!fijo) { e.preventDefault(); setSobre(id); } }}
      onDragLeave={() => setSobre((s) => (s === id ? null : s))}
      onDrop={(e) => { e.preventDefault(); setSobre(null); const app = e.dataTransfer.getData("text/plain"); if (app) mover(app, id); }}
      className={`flex min-w-0 flex-col gap-2 rounded-2xl border p-3 transition ${sobre === id ? "border-lila bg-lila/10" : "border-linea bg-telon"}`}>
      <h3 className="flex items-baseline justify-between gap-2 text-sm font-black uppercase tracking-[0.08em]">
        <span className="truncate">{titulo}</span><span className="text-xs font-bold text-texto-3">{personas.length}</span>
      </h3>
      <ul className="flex flex-col gap-1.5">{personas.map((p) => tarjeta(p, id))}</ul>
      {personas.length === 0 && <p className="text-xs text-texto-3">Vacío{fijo ? "" : ": arrastra aquí a alguien o búscalo abajo"}</p>}
      {extra}
      {!fijo && id !== "fuera" && (
        <select aria-label={`Agregar a alguien a ${titulo}`} value="" disabled={pending} onChange={(e) => e.target.value && mover(e.target.value, id)}
          className="w-full rounded-md border border-dashed border-lila/50 bg-transparent px-2 py-1.5 text-xs font-semibold text-lila">
          <option value="">+ Agregar a alguien…</option>
          {todos.filter((p) => !personas.some((x) => x.id === p.id)).map((p) => (
            <option key={p.id} value={p.id}>{p.numero ? `Nº ${p.numero} · ` : ""}{p.nombre}{dondeEsta.has(p.id) ? ` (ahora: ${dondeEsta.get(p.id)})` : ""}</option>
          ))}
        </select>
      )}
    </section>
  );

  const cast = [...tablero.roles.flatMap((r) => r.asignados), ...tablero.ensamble];
  const resumen = resumenEnvio(cast, tablero.fuera);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texto-2">
        {enviado ? (asigna ? "Cast enviado. Los papeles quedaron asignados y ya aparecen en Elenco y equipos." : "Cast enviado. Las respuestas a las ofertas llegan a Elenco y equipos.")
          : fijo ? "Esta es la propuesta de la votación. Solo Dirección general puede mover el cast, agregar personajes y mandarlo (en la junta)."
          : "Esta es la propuesta de la votación. Mueve a quien quieras arrastrando su nombre o con “Mover a…”: cada cambio se guarda solo."}
        {pending && <span className="ml-2 text-texto-3">Guardando…</span>}
      </p>
      {error && <p role="alert" className="text-sm text-[#ff8fa3]">{error}</p>}
      {SECCIONES.map(([cat, titulo]) => {
        const rs = tablero.roles.filter((r) => (r.categoria ?? "protagonista") === cat);
        if (!rs.length) return null;
        return (
          <section key={cat} aria-label={titulo} className="flex flex-col gap-2">
            <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-texto-3">{titulo} · {rs.length}</h3>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {rs.map((r) => columna(r.id, r.nombre, r.asignados, (
          <>
            {r.nota && !enviado && <p className="rounded-lg bg-aviso/10 px-2 py-1.5 text-xs text-aviso">{r.nota}</p>}
            {r.asignados.length === 0 && r.pista.length > 0 && <p className="text-xs text-aviso">Más votados libres: {r.pista.map((p) => `${p.nombre} (${p.votos})`).join(", ")}</p>}
            {!fijo && r.sin_votos && r.asignados.length === 0 && (
              <button type="button" disabled={pending} onClick={() => confirm(`¿Quitar el personaje ${r.nombre}?`) && correr(() => quitarPersonaje(aid, r.id))}
                className="self-start text-xs font-bold text-texto-3 underline underline-offset-4">Quitar personaje</button>
            )}
          </>
        )))}
            </div>
          </section>
        );
      })}
      <section aria-label="Ensamble general y no seleccionados" className="flex flex-col gap-2">
        <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-texto-3">Ensamble general y no seleccionados</h3>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {columna("ensamble", "Ensamble general", tablero.ensamble)}
          {columna("fuera", "No seleccionados", tablero.fuera)}
        </div>
      </section>
      {!fijo && (
        <div className="flex flex-col gap-3 rounded-[18px] border border-linea bg-telon p-4">
          <h2 className="titular text-xl">Agregar un personaje o grupo de ensamble</h2>
          <p className="text-sm text-texto-2">¿Alguien queda perfecto para un papel que no estaba? Créalo aquí y, si quieres, dáselo de una vez. También puedes armar grupos de ensamble (por ejemplo «Surfistas» o «Bikers»): quien quede ahí recibe una oferta de Ensamble con el nombre del grupo.</p>
          <div className="grid gap-2 sm:grid-cols-[1fr_auto_1fr_auto] sm:items-end">
            <label className="flex flex-col gap-1 text-sm font-semibold">Nombre del personaje
              <input value={nuevo} maxLength={80} onChange={(e) => setNuevo(e.target.value)} className={input} placeholder={nuevoTipo === "ensamble" ? "Surfistas" : "Surfista 3"} />
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">Tipo
              <select value={nuevoTipo} onChange={(e) => setNuevoTipo(e.target.value as Categoria)} className={input}>
                <option value="protagonista">Protagonista</option>
                <option value="apoyo">Personaje de apoyo</option>
                <option value="ensamble">Grupo de ensamble</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm font-semibold">Para (opcional)
              <select value={nuevoQuien} onChange={(e) => setNuevoQuien(e.target.value)} className={input}>
                <option value="">Nadie todavía</option>
                {todos.map((p) => <option key={p.id} value={p.id}>{p.numero ? `Nº ${p.numero} · ` : ""}{p.nombre}</option>)}
              </select>
            </label>
            <button type="button" disabled={pending} onClick={agregar} className="rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala disabled:opacity-60">Agregar</button>
          </div>
        </div>
      )}
      {!fijo && (
        <div className="flex flex-col gap-3 rounded-[18px] border border-linea bg-telon p-4">
          <h2 className="titular text-xl">Guardar y mandar</h2>
          <p className="text-sm text-texto-2">El cast ya está guardado con cada cambio y lo puedes seguir moviendo. Cuando esté listo, {asigna ? "asigna los papeles (en taller y escuela no hay que aceptar)" : "manda las ofertas"}.</p>
          <p className="text-sm font-semibold">{resumen.texto}</p>
          {!conObra ? <p className="text-sm text-aviso">Esta convocatoria no es de una obra: no hay a dónde mandar ofertas.</p> : (
            <ActionForm action={mandarCast} hidden={asigna ? { aid, asigna: "1" } : { aid }} confirm={`${resumen.texto} ¿${asigna ? "Asignar" : "Mandar"} ahora? Ya no se podrá mover el cast.`} submit={asigna ? "Asignar papeles y avisar" : "Mandar ofertas y avisos"}>
              <label className="flex flex-col gap-1.5 text-sm font-semibold">Mensaje para quienes quedaron (opcional)
                <textarea name="mensaje" maxLength={2000} className={`${input} min-h-20 font-normal`} placeholder="¡Bienvenida al elenco! El primer ensayo es…" />
              </label>
              {!asigna && <label className="flex flex-col gap-1.5 text-sm font-semibold">Responder antes de (opcional)
                <input type="datetime-local" name="responder_antes" className={`${input} max-w-xs font-normal`} />
              </label>}
            </ActionForm>
          )}
        </div>
      )}
    </div>
  );
}
