import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { can } from "@/lib/panel-nav";
import { cuentaAdvertencias, NIVEL_INCIDENCIA, TIPO_INCIDENCIA } from "@/lib/member-rules";
import { hoyMx } from "@/lib/ventas-plan-rules";
import { chip, Formulario } from "~/componentes/EscribirEquipo";
import { Icono } from "~/componentes/Icono";
import { useEquipo } from "~/lib/equipo-contexto";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";
import { Aviso, Vacio } from "~/pantallas/ListasFuncion";
import { Marco, useAviso } from "~/pantallas/EquipoEspacio";

// Llamadas de atención (0042) en la app, para quien lleva la disciplina de la obra (expedientes, ensayos o elenco:
// can_manage_discipline en la base). Quién lleva cuántas advertencias contra el límite, el detalle de cada una,
// registrar una nueva y anularla con motivo (queda en el historial). Igual que Expedientes en el panel de la web.

type Inc = { id: string; user_id: string; tipo: string; nivel: string; descripcion: string; fecha: string; origen: string | null; anulada_at: string | null; anulada_motivo: string | null };
type Persona = { user_id: string; nombre: string };

const PERMISOS = ["expedientes.ver", "ensayos.gestionar", "elenco.gestionar"];
const TONO: Record<string, { fondo: string; texto: string }> = {
  nota: { fondo: "var(--linea-2, var(--linea))", texto: "var(--suave)" },
  advertencia: { fondo: "rgba(242,181,68,0.18)", texto: "#d99a1e" },
  grave: { fondo: "rgba(229,68,90,0.18)", texto: "#e5445a" },
};
const fechaCorta = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "short", timeZone: "UTC" });

async function leer(pid: string) {
  const [inc, ros, disc, prod] = await Promise.all([
    supabase.from("member_incidents").select("id, user_id, tipo, nivel, descripcion, fecha, origen, anulada_at, anulada_motivo").eq("production_id", pid).order("fecha", { ascending: false }).order("created_at", { ascending: false }),
    supabase.rpc("cast_roster", { pid }),
    supabase.from("production_discipline").select("limite_advertencias").eq("production_id", pid).maybeSingle(),
    supabase.from("productions").select("nombre").eq("id", pid).maybeSingle(),
  ]);
  if (inc.error) throw new Error(inc.error.message);
  return {
    incs: (inc.data ?? []) as Inc[],
    gente: ((ros.data ?? []) as Persona[]).filter((p) => p.user_id).sort((a, b) => a.nombre.localeCompare(b.nombre)),
    limite: Number((disc.data as { limite_advertencias: number } | null)?.limite_advertencias ?? 3),
    obra: (prod.data as { nombre: string } | null)?.nombre ?? "Obra",
  };
}

export function Atencion() {
  const { pid: param } = useParams();
  const navegar = useNavigate();
  const { acceso } = useEquipo();
  const { sesion } = useSesion();
  // Las obras donde llevo la disciplina (como Ventas: el Director, todas las activas).
  const { datos: obrasDisc } = useCarga(async () => {
    if (!acceso) return [];
    let q = supabase.from("productions").select("id, nombre").not("estado", "in", "(archivada,cancelada)").order("created_at", { ascending: false });
    if (!acceso.isDirector) {
      const ids = Object.keys(acceso.byProduction).filter((id) => PERMISOS.some((p) => can(acceso, id, p)));
      q = q.in("id", ids.length ? ids : ["-"]);
    }
    return ((await q).data ?? []) as { id: string; nombre: string }[];
  }, [acceso]);
  const mias = obrasDisc ?? [];
  const pid = param ?? mias[0]?.id ?? "";
  const [v, setV] = useState(0);
  const { datos, error, cargando } = useCarga(() => (pid ? leer(pid) : Promise.resolve(null)), [pid, v]);
  const { aviso, ocupado, correr } = useAviso();
  const [nueva, setNueva] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [anuladas, setAnuladas] = useState(false);
  const [anular, setAnular] = useState<{ id: string; motivo: string } | null>(null);

  const nombre = useMemo(() => new Map((datos?.gente ?? []).map((g) => [g.user_id, g.nombre])), [datos]);
  const personas = useMemo(() => {
    const m = new Map<string, Inc[]>();
    for (const i of datos?.incs ?? []) if (anuladas || !i.anulada_at) m.set(i.user_id, [...(m.get(i.user_id) ?? []), i]);
    return [...m.entries()].map(([uid, xs]) => ({ uid, xs, n: cuentaAdvertencias(xs) })).sort((a, b) => b.n - a.n || (b.xs[0]?.fecha ?? "").localeCompare(a.xs[0]?.fecha ?? ""));
  }, [datos, anuladas]);

  return (
    <Marco etiqueta={datos?.obra ?? "Equipo"} titulo="Llamadas de atención">
      {mias.length > 1 && (
        <div style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -20px", padding: "0 20px", scrollbarWidth: "none" }}>
          {mias.map((o) => <button key={o.id} style={chip(o.id === pid)} onClick={() => navegar(`/equipo/atencion/${o.id}`, { replace: true })}>{o.nombre}</button>)}
        </div>
      )}
      {!pid && <Vacio texto="No llevas la disciplina de ninguna obra." />}
      {error && <p className="aviso error">No pudimos cargarlas. Revisa tu conexión.</p>}
      {cargando && !datos && <div className="esqueleto" style={{ height: 200, borderRadius: 20 }} />}

      {datos && (
        <>
          <p className="suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
            El límite de esta obra es de <b style={{ color: "var(--texto)" }}>{datos.limite}</b> advertencias (las graves cuentan). Las notas internas no las ve la persona.
          </p>
          {!nueva && <button className="boton principal" onClick={() => setNueva(true)}><Icono nombre="mas" tamano={16} /> Registrar llamada de atención</button>}
          {nueva && sesion && (
            <NuevaIncidencia pid={pid} uid={sesion.user.id} gente={datos.gente} cancelar={() => setNueva(false)}
              listo={() => { setNueva(false); setV((x) => x + 1); }} />
          )}

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={anuladas} onChange={(e) => setAnuladas(e.target.checked)} style={{ width: 18, height: 18 }} />Mostrar las anuladas
          </label>

          {personas.length === 0 && <Vacio texto="Nadie tiene llamadas de atención en esta obra." />}
          {personas.length > 0 && (
            <div className="grupo">
              {personas.map(({ uid, xs, n }) => {
                const abre = abierta === uid;
                const tope = n >= datos.limite;
                return (
                  <div key={uid} style={{ display: "flex", flexDirection: "column" }}>
                    <button className="fila" onClick={() => setAbierta(abre ? null : uid)} aria-expanded={abre} style={{ background: "none", border: 0, color: "inherit", textAlign: "left", width: "100%", cursor: "pointer" }}>
                      <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <b>{nombre.get(uid) ?? "Persona"}</b>
                        <span className="suave" style={{ fontSize: 12 }}>{xs.length} {xs.length === 1 ? "registro" : "registros"} · la última el {fechaCorta(xs[0].fecha)}</span>
                      </span>
                      <span className="pildora" style={{ background: tope ? TONO.grave.fondo : n ? TONO.advertencia.fondo : TONO.nota.fondo, color: tope ? TONO.grave.texto : n ? TONO.advertencia.texto : TONO.nota.texto, textTransform: "none", letterSpacing: 0 }}>
                        {n} de {datos.limite}
                      </span>
                      <span style={{ display: "inline-flex", transform: abre ? "rotate(90deg)" : "none", transition: "transform .2s", opacity: 0.6 }}><Icono nombre="derecha" tamano={14} /></span>
                    </button>
                    {abre && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "4px 16px 14px" }}>
                        {xs.map((i) => (
                          <div key={i.id} style={{ display: "flex", flexDirection: "column", gap: 4, padding: 12, borderRadius: 14, background: "var(--linea-2, var(--linea))", opacity: i.anulada_at ? 0.6 : 1 }}>
                            <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
                              <span className="pildora" style={{ background: TONO[i.nivel]?.fondo, color: TONO[i.nivel]?.texto, textTransform: "none", letterSpacing: 0, fontSize: 11 }}>{NIVEL_INCIDENCIA[i.nivel]?.label ?? i.nivel}</span>
                              <b>{TIPO_INCIDENCIA[i.tipo] ?? i.tipo}</b>
                              <span className="suave">· {fechaCorta(i.fecha)}{i.origen === "auto" ? " · automática" : ""}</span>
                            </span>
                            <span style={{ fontSize: 14, lineHeight: 1.45, textDecoration: i.anulada_at ? "line-through" : undefined }}>{i.descripcion}</span>
                            {i.anulada_at && <span className="suave" style={{ fontSize: 12 }}>Anulada: {i.anulada_motivo}</span>}
                            {!i.anulada_at && anular?.id !== i.id && (
                              <button className="liga" style={{ alignSelf: "flex-start", fontSize: 12, fontWeight: 700 }} onClick={() => setAnular({ id: i.id, motivo: "" })}>Anular</button>
                            )}
                            {anular?.id === i.id && (
                              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                <label className="campo">Por qué se anula<input value={anular.motivo} onChange={(e) => setAnular({ id: i.id, motivo: e.target.value })} placeholder="Ej. sí avisó de la falta" /></label>
                                <div style={{ display: "flex", gap: 8 }}>
                                  <button className="boton contorno" style={{ flex: 1, minHeight: 40 }} onClick={() => setAnular(null)}>Cancelar</button>
                                  <button className="boton acento" style={{ flex: 1, minHeight: 40 }} disabled={!anular.motivo.trim() || ocupado === i.id}
                                    onClick={() => correr(i.id, async () => {
                                      const { error: e, count } = await supabase.from("member_incidents").update({ anulada_at: new Date().toISOString(), anulada_motivo: anular.motivo.trim() }, { count: "exact" }).eq("id", i.id).eq("production_id", pid);
                                      if (e) throw new Error(e.message);
                                      if (!count) throw new Error("No tienes permiso.");
                                    }, "Anulada. Queda en el historial.", () => { setAnular(null); setV((x) => x + 1); })}>Anular</button>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
      {aviso && <Aviso texto={aviso} />}
    </Marco>
  );
}

function NuevaIncidencia({ pid, uid, gente, cancelar, listo }: { pid: string; uid: string; gente: Persona[]; cancelar: () => void; listo: () => void }) {
  const [quien, setQuien] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [tipo, setTipo] = useState("conducta");
  const [nivel, setNivel] = useState("advertencia");
  const [fecha, setFecha] = useState(hoyMx());
  const [descripcion, setDescripcion] = useState("");
  const visibles = gente.filter((g) => g.nombre.toLowerCase().includes(buscar.trim().toLowerCase())).slice(0, 40);
  const elegido = gente.find((g) => g.user_id === quien);
  return (
    <Formulario titulo="Nueva llamada de atención" texto="Registrar" cancelar={cancelar}
      enviar={async () => {
        if (!quien) throw new Error("Elige a la persona.");
        if (descripcion.trim().length < 3) throw new Error("Describe qué pasó.");
        const { error } = await supabase.from("member_incidents").insert({ production_id: pid, user_id: quien, tipo, nivel, descripcion: descripcion.trim(), fecha, created_by: uid });
        if (error) throw new Error(error.message);
        listo();
      }}>
      <span style={{ fontSize: 13, fontWeight: 700 }}>Persona</span>
      {elegido
        ? <button type="button" style={{ ...chip(true), alignSelf: "flex-start" }} onClick={() => setQuien(null)}>{elegido.nombre} ✕</button>
        : (
          <>
            <label className="campo"><input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar en el elenco" aria-label="Buscar persona" /></label>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", maxHeight: 180, overflowY: "auto" }}>
              {visibles.map((g) => <button key={g.user_id} type="button" style={chip(false)} onClick={() => setQuien(g.user_id)}>{g.nombre}</button>)}
            </div>
          </>
        )}
      <span style={{ fontSize: 13, fontWeight: 700 }}>Nivel</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {Object.entries(NIVEL_INCIDENCIA).map(([k, x]) => <button key={k} type="button" style={chip(nivel === k)} onClick={() => setNivel(k)}>{x.label}</button>)}
      </div>
      <span style={{ fontSize: 13, fontWeight: 700 }}>Motivo</span>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {Object.entries(TIPO_INCIDENCIA).map(([k, t]) => <button key={k} type="button" style={chip(tipo === k)} onClick={() => setTipo(k)}>{t}</button>)}
      </div>
      <label className="campo">Fecha<input type="date" value={fecha} max={hoyMx()} onChange={(e) => setFecha(e.target.value)} /></label>
      <label className="campo">Qué pasó<textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={2000} placeholder="Descríbelo con hechos: cuándo, qué y cómo se habló." /></label>
    </Formulario>
  );
}
