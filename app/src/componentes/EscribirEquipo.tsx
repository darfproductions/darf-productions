import { useState } from "react";
import { TIPO_JUNTA } from "@/lib/team-rules";
import { crearAviso, crearJunta, crearNota, type Para, type Persona } from "~/lib/equipo-espacio";

// Escribir al equipo desde la app (quien gestiona el equipo de la obra: Dirección; en el espacio general, el Director):
// notas de dirección, juntas y llamados, y avisos. Lo mismo que el portal del equipo en el panel de la web.

type Rol = { id: string; nombre: string };
type Comun = { pid: string | null; gente: Persona[]; roles: Rol[]; listo: (mensaje: string) => void; cancelar: () => void };

export const chip = (activo: boolean) => ({
  height: 36, padding: "0 14px", borderRadius: 18, fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" as const,
  border: `1px solid ${activo ? "transparent" : "var(--vidrio-borde)"}`,
  background: activo ? "var(--texto)" : "var(--vidrio)", color: activo ? "var(--fondo)" : "var(--texto)",
});

const alternar = (xs: string[], x: string) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

/** Para quién: roles y personas del equipo (y, en juntas y avisos, "Todo el equipo"). */
function ElegirPara({ gente, roles, para, cambiar, conTodos }: { gente: Persona[]; roles: Rol[]; para: Para; cambiar: (p: Para) => void; conTodos: boolean }) {
  const [buscar, setBuscar] = useState("");
  const visibles = gente.filter((g) => g.nombre.toLowerCase().includes(buscar.trim().toLowerCase())).slice(0, 60);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <span style={{ fontSize: 13, fontWeight: 700 }}>Para quién</span>
      {conTodos && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(["todos", "roles", "personas"] as const).map((a) => (
            <button key={a} type="button" style={chip(para.audiencia === a)} onClick={() => cambiar({ ...para, audiencia: a })}>
              {a === "todos" ? "Todo el equipo" : a === "roles" ? "Por rol" : "Personas"}
            </button>
          ))}
        </div>
      )}
      {(!conTodos || para.audiencia === "roles") && roles.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {roles.map((r) => <button key={r.id} type="button" style={chip(para.roles.includes(r.id))} onClick={() => cambiar({ ...para, roles: alternar(para.roles, r.id) })}>{r.nombre}</button>)}
        </div>
      )}
      {(!conTodos || para.audiencia === "personas") && (
        <>
          {gente.length > 8 && <label className="campo"><input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar persona" aria-label="Buscar persona" /></label>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {visibles.map((g) => <button key={g.user_id} type="button" style={chip(para.personas.includes(g.user_id))} onClick={() => cambiar({ ...para, personas: alternar(para.personas, g.user_id) })}>{g.nombre}</button>)}
          </div>
        </>
      )}
    </div>
  );
}

export function Formulario({ titulo, enviar, texto, cancelar, children }: { titulo: string; enviar: () => Promise<void>; texto: string; cancelar: () => void; children: React.ReactNode }) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="tarjeta aparece" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14, borderRadius: 24 }}
      onSubmit={async (e) => {
        e.preventDefault();
        setOcupado(true); setError(null);
        try { await enviar(); } catch (x) { setError(x instanceof Error ? x.message : "No se pudo."); } finally { setOcupado(false); }
      }}>
      <b style={{ fontSize: 17 }}>{titulo}</b>
      {children}
      {error && <p className="aviso error" style={{ margin: 0 }}>{error}</p>}
      <div style={{ display: "flex", gap: 10 }}>
        <button type="button" className="boton contorno" style={{ flex: 1 }} onClick={cancelar} disabled={ocupado}>Cancelar</button>
        <button type="submit" className="boton principal" style={{ flex: 2 }} disabled={ocupado}>{ocupado ? "Enviando…" : texto}</button>
      </div>
    </form>
  );
}

export function NuevaNota({ pid, gente, roles, listo, cancelar }: Comun) {
  const [contexto, setContexto] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [urgente, setUrgente] = useState(false);
  const [para, setPara] = useState<Para>({ audiencia: "personas", roles: [], personas: [] });
  return (
    <Formulario titulo="Nueva nota de dirección" texto="Enviar nota" cancelar={cancelar}
      enviar={async () => { await crearNota(pid, { contexto, cuerpo, urgente, roles: para.roles, personas: para.personas }); listo("Nota enviada."); }}>
      <ElegirPara gente={gente} roles={roles} para={para} cambiar={setPara} conTodos={false} />
      <label className="campo">Escena o momento (opcional)<input value={contexto} onChange={(e) => setContexto(e.target.value)} maxLength={160} placeholder="Ej. Acto 1, escena del circo" /></label>
      <label className="campo">Nota<textarea value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} maxLength={4000} required placeholder="Lo que hay que ajustar…" /></label>
      <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 700 }}>
        <input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} style={{ width: 20, height: 20 }} />Urgente
      </label>
    </Formulario>
  );
}

export function NuevaJunta({ pid, gente, roles, listo, cancelar, tipoInicial = "junta" }: Comun & { tipoInicial?: string }) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [titulo, setTitulo] = useState("");
  const [inicia, setInicia] = useState("");
  const [lugar, setLugar] = useState("");
  const [enlace, setEnlace] = useState("");
  const [agenda, setAgenda] = useState("");
  const [para, setPara] = useState<Para>({ audiencia: "todos", roles: [], personas: [] });
  return (
    <Formulario titulo={`Agendar ${(TIPO_JUNTA[tipo] ?? "junta").toLowerCase()}`} texto="Agendar" cancelar={cancelar}
      enviar={async () => { await crearJunta(pid, { tipo, titulo, inicia, lugar, enlace, agenda, para }); listo(`${TIPO_JUNTA[tipo] ?? "Junta"} agendada. Le llega al equipo.`); }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {Object.entries(TIPO_JUNTA).map(([id, nombre]) => <button key={id} type="button" style={chip(tipo === id)} onClick={() => setTipo(id)}>{nombre}</button>)}
      </div>
      <label className="campo">Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} required placeholder={tipo === "llamado" ? "Ej. Llamado de vestuario" : "Ej. Junta de producción"} /></label>
      <label className="campo">Fecha y hora<input type="datetime-local" value={inicia} onChange={(e) => setInicia(e.target.value)} required /></label>
      <label className="campo">Lugar (opcional)<input value={lugar} onChange={(e) => setLugar(e.target.value)} maxLength={160} placeholder="Ej. Sala de ensayo" /></label>
      <label className="campo">Videollamada (opcional)<input type="url" inputMode="url" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://" /></label>
      <label className="campo">Agenda (opcional)<textarea value={agenda} onChange={(e) => setAgenda(e.target.value)} maxLength={4000} style={{ minHeight: 90 }} /></label>
      <ElegirPara gente={gente} roles={roles} para={para} cambiar={setPara} conTodos />
    </Formulario>
  );
}

export function NuevoAviso({ pid, gente, roles, listo, cancelar }: Comun) {
  const [titulo, setTitulo] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [importante, setImportante] = useState(false);
  const [para, setPara] = useState<Para>({ audiencia: "todos", roles: [], personas: [] });
  return (
    <Formulario titulo="Nuevo aviso al equipo" texto="Enviar aviso" cancelar={cancelar}
      enviar={async () => { await crearAviso(pid, { titulo, cuerpo, importante, para }); listo("Aviso enviado."); }}>
      <label className="campo">Título<input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} required /></label>
      <label className="campo">Mensaje<textarea value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} maxLength={4000} required /></label>
      <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, fontWeight: 700 }}>
        <input type="checkbox" checked={importante} onChange={(e) => setImportante(e.target.checked)} style={{ width: 20, height: 20 }} />Importante
      </label>
      <ElegirPara gente={gente} roles={roles} para={para} cambiar={setPara} conTodos />
    </Formulario>
  );
}
