import { EQUIPOS } from "@/lib/team-rules";

type Persona = { user_id: string; nombre: string; equipo?: string; grupo?: string | null };

const GRUPO_PERSONAS: [string, (g: Persona) => boolean][] = [
  ["Equipo de producción", (g) => g.equipo === "produccion"],
  ["Equipo creativo", (g) => g.equipo === "creativo"],
  ["Elenco · Protagonistas", (g) => g.equipo === "elenco" && g.grupo === "protagonistas"],
  ["Elenco · Reparto", (g) => g.equipo === "elenco" && g.grupo === "reparto"],
  ["Elenco · Ensamble", (g) => g.equipo === "elenco" && g.grupo === "ensamble"],
  ["Elenco", (g) => g.equipo === "elenco" && !g.grupo],
];

/**
 * Para quién (0198, Diego 2026-12-17): Todos (equipo + elenco) | Por equipos | Por rol | Por persona.
 * conElenco = es de una obra (el espacio general de DARF no tiene elenco). Se lee con parseTeamAudience.
 */
export function TeamAudienceFields({ roles, gente, pregunta = "¿Para quién es?", conElenco = false }: {
  roles: { id: string; nombre: string }[];
  gente: Persona[];
  pregunta?: string;
  conElenco?: boolean;
}) {
  const opcion = "flex items-center gap-2 font-semibold";
  const chip = "flex items-center gap-1.5 rounded-full border border-white/20 px-3 py-1 text-xs has-[:checked]:border-white";
  const conGrupo = gente.some((g) => g.equipo);
  return (
    <fieldset className="flex flex-col gap-3 text-sm">
      <legend className="mb-1 font-semibold">{pregunta}</legend>
      <label className={opcion}><input type="radio" name="audiencia" value="todos" defaultChecked /> {conElenco ? "Todos (equipo y elenco)" : "Todo el equipo"}</label>
      {conElenco && (
        <div className="flex flex-col gap-2">
          <label className={opcion}><input type="radio" name="audiencia" value="equipos" /> Por equipos</label>
          <div className="ml-6 flex flex-wrap gap-2">
            {EQUIPOS.map((e) => (
              <label key={e.id} className={chip}><input type="checkbox" name="equipos" value={e.id} /> {e.nombre}</label>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <label className={opcion}><input type="radio" name="audiencia" value="roles" /> Por rol</label>
        <div className="ml-6 flex flex-wrap gap-2">
          {roles.map((r) => <label key={r.id} className={chip}><input type="checkbox" name="roles" value={r.id} /> {r.nombre}</label>)}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <label className={opcion}><input type="radio" name="audiencia" value="personas" /> Por persona</label>
        {conGrupo ? (
          <div className="ml-6 flex flex-col gap-2">
            {GRUPO_PERSONAS.map(([titulo, f]) => {
              const xs = gente.filter(f);
              return xs.length ? (
                <div key={titulo} className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-texto-3">{titulo}</span>
                  <PeopleChecks gente={xs} name="personas" className="" />
                </div>
              ) : null;
            })}
          </div>
        ) : <PeopleChecks gente={gente} name="personas" />}
      </div>
    </fieldset>
  );
}

export function PeopleChecks({ gente, name, className = "ml-6" }: { gente: { user_id: string; nombre: string }[]; name: string; className?: string }) {
  return (
    <div className={`${className} flex flex-wrap gap-2`}>
      {gente.map((g) => (
        <label key={g.user_id} className="flex items-center gap-2 rounded-full border border-white/20 px-3 py-1 text-xs has-[:checked]:border-white">
          <input type="checkbox" name={name} value={g.user_id} /> {g.nombre}
        </label>
      ))}
      {gente.length === 0 && <span className="text-xs text-texto-3">Aún no hay nadie en el equipo.</span>}
    </div>
  );
}
