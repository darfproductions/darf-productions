import { Volver } from "~/componentes/Volver";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Haptics, NotificationType } from "@capacitor/haptics";
import { ASISTENCIA, citados, fechaEnsayo, puedeAbrirYa, type Rehearsal } from "@/lib/rehearsal-rules";
import { mensajeError } from "@/lib/errores";
import { Camara } from "~/componentes/Camara";
import { Icono } from "~/componentes/Icono";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";

// Pasar lista de un ensayo (como /cuenta/ensayo en la web): el encargado lo abre; luego se checa con el QR del gafete
// o a mano. La base decide quién puede (puede_pasar_lista) y calcula presente o retardo con la tolerancia.

const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));
const COLOR: Record<string, { fondo: string; texto: string }> = {
  presente: { fondo: "#14532d", texto: "#bbf7d0" },
  retardo: { fondo: "#5a4313", texto: "#fde68a" },
  falta: { fondo: "#5a1a22", texto: "#fecdd3" },
  justificada: { fondo: "#1e3a8a", texto: "#dbeafe" },
};
// Igual que FilaLista de la web (components/ensayos/ListaAsistencia), sin traer ese archivo (usa acciones del servidor).
type FilaLista = {
  user_id: string; nombre: string; papeles: string[]; estado: string | null; minutos_tarde: number | null; nota: string | null;
  aviso: string | null; equipo: boolean; encargado: boolean; marcado_por: string | null; llegada_at: string | null;
};
type Ensayo = Rehearsal & { production_id: string; productions: { nombre: string } | null };
type Lectura = { tono: "ok" | "aviso" | "neutro" | "error"; titulo: string; nombre?: string };

export function PasarLista() {
  const { rid = "" } = useParams();
  const { sesion } = useSesion();
  const [e, setE] = useState<Ensayo | null>(null);
  const [puede, setPuede] = useState(false);
  const [lider, setLider] = useState(false);
  const [filas, setFilas] = useState<FilaLista[]>([]);
  const [cargando, setCargando] = useState(true);
  const [aviso, setAviso] = useState("");
  const [escaner, setEscaner] = useState(false);
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const leer = useCallback(async () => {
    const { data } = await supabase.from("rehearsals").select("*, productions(nombre)").eq("id", rid).maybeSingle();
    const r = data as Ensayo | null;
    setE(r);
    if (!r) { setCargando(false); return; }
    const [p, l] = await Promise.all([
      supabase.rpc("puede_pasar_lista", { rid }),
      supabase.rpc("has_perm", { pid: r.production_id, perm: "ensayos.gestionar" }),
    ]);
    setPuede(p.data === true); setLider(l.data === true);
    if (p.data === true) setFilas(((await supabase.rpc("rehearsal_roster", { rid })).data ?? []) as FilaLista[]);
    setCargando(false);
  }, [rid]);

  useEffect(() => {
    void leer();
    const t = setInterval(() => { if (document.visibilityState !== "hidden") void leer(); }, 30000);
    return () => clearInterval(t);
  }, [leer]);

  const abrirEnsayo = async () => {
    const { data, error } = await supabase.rpc("ensayo_abrir", { rid });
    if (error) return setAviso(mensajeError(error));
    setAviso((data as { resultado: string }).resultado === "ya_abierto"
      ? "El ensayo ya lo abrió otro encargado. Pídele que escanee tu QR para que puedas pasar lista."
      : "Ensayo abierto. Ya puedes pasar lista.");
    await leer();
  };

  const marcar = async (uid: string, estado: string) => {
    let min: number | null = null;
    if (estado === "retardo") {
      const v = window.prompt("¿Cuántos minutos tarde?", "10");
      if (v === null) return;
      min = Number(v) || 1;
    }
    const { error } = await supabase.rpc("ensayo_marcar", { rid, uid, p_estado: estado, p_minutos: min });
    if (error) return setAviso(mensajeError(error));
    setFilas((xs) => xs.map((x) => (x.user_id === uid ? { ...x, estado, minutos_tarde: min } : x)));
  };

  const cerrar = async () => {
    if (!window.confirm("¿Cerrar la lista? Quienes no tengan registro quedan como falta (se pueden justificar después).")) return;
    const { data, error } = await supabase.rpc("ensayo_cerrar", { rid });
    if (error) return setAviso(mensajeError(error));
    const n = (data as { faltas: number }).faltas;
    setAviso(n ? `Lista cerrada: ${n} ${n === 1 ? "falta" : "faltas"}.` : "Lista cerrada: llegaron todos.");
    await leer();
  };
  const reabrir = async () => {
    const { error } = await supabase.rpc("ensayo_reabrir", { rid });
    if (error) return setAviso(mensajeError(error));
    setAviso("Lista abierta otra vez."); await leer();
  };

  const gafete = useCallback(async (code: string) => {
    setOcupado(true);
    try {
      const { data, error } = await supabase.rpc("rehearsal_checkin", { rid, p_code: code.trim() });
      if (error) { setLectura({ tono: "error", titulo: mensajeError(error) }); return; }
      const r = data as { resultado: string; nombre?: string; minutos?: number | null; llegada?: string };
      const h = r.llegada ? hora(r.llegada) : "";
      const l: Lectura =
        r.resultado === "presente" ? { tono: "ok", titulo: `Presente · ${h}`, nombre: r.nombre }
        : r.resultado === "retardo" ? { tono: "aviso", titulo: `Retardo · ${r.minutos ?? 0} min`, nombre: r.nombre }
        : r.resultado === "ya" ? { tono: "neutro", titulo: `Ya registrado a las ${h}`, nombre: r.nombre }
        : r.resultado === "no_citado" ? { tono: "error", titulo: "No está citado a este ensayo", nombre: r.nombre }
        : { tono: "error", titulo: "Gafete no encontrado" };
      setLectura(l);
      void Haptics.notification({ type: l.tono === "error" ? NotificationType.Error : l.tono === "aviso" ? NotificationType.Warning : NotificationType.Success }).catch(() => {});
    } finally { setOcupado(false); }
  }, [rid]);

  const cerrarEscaner = () => { setEscaner(false); setLectura(null); void leer(); };

  if (escaner) {
    const fondo = { ok: "#0f2a1c", aviso: "#2b1d08", neutro: "#1f1f1f", error: "#2a0f12" }[lectura?.tono ?? "neutro"];
    return (
      <main style={{ position: "fixed", inset: 0, background: "#050506", color: "#ffffff", overflow: "hidden" }}>
        <Camara busy={ocupado} onCode={gafete} onRepetido={() => {}} onError={(m) => setLectura({ tono: "error", titulo: m })} />
        <div style={{ position: "absolute", top: "calc(var(--arriba) + 8px)", left: 16, right: 16, display: "flex", gap: 10, alignItems: "center", zIndex: 2 }}>
          <button aria-label="Cerrar escáner" onClick={cerrarEscaner} style={{ width: 44, height: 44, borderRadius: 22, border: "none", background: "rgba(0,0,0,0.6)", color: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center" }}><Icono nombre="x" tamano={20} grosor={2} /></button>
          <span style={{ flex: 1, minHeight: 44, borderRadius: 22, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800 }}>Escanea el gafete</span>
        </div>
        {lectura && (
          <section aria-live="assertive" style={{ position: "absolute", left: 12, right: 12, bottom: "calc(var(--abajo) + 12px)", zIndex: 3, borderRadius: 26, background: fondo, padding: 18, display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 22, fontWeight: 900 }}>{lectura.titulo}</span>
            {lectura.nombre && <span style={{ fontSize: 15, fontWeight: 700, opacity: 0.85 }}>{lectura.nombre}</span>}
          </section>
        )}
      </main>
    );
  }

  const encargado = !!sesion && !!e?.encargados?.includes(sesion.user.id);
  const cerrada = !!e?.cerrado_at;
  const puedeMarcar = puede && (!cerrada || lider);
  const cuenta = (k: string | null) => filas.filter((x) => x.estado === k).length;

  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <Volver a="/equipo" className="circulo" etiqueta="Volver a Equipo" />
        {cargando && !e && <div className="esqueleto" style={{ height: 220, borderRadius: 24 }} />}
        {!cargando && !e && <p className="aviso error">No encontramos este ensayo.</p>}
        {e && (
          <>
            <div>
              <span className="etiqueta">{e.productions?.nombre ?? "Ensayo"}</span>
              <h1 className="titulo-grande" style={{ marginTop: 4 }}>{e.titulo}</h1>
              <p className="suave" style={{ margin: "4px 0 0", fontSize: 14 }}>{fechaEnsayo(e.inicia, e.termina)}{e.lugar ? ` · ${e.lugar}` : ""}</p>
              <p className="suave" style={{ margin: "2px 0 0", fontSize: 12 }}>Citados: {citados(e)}</p>
            </div>
            {aviso && <p className="aviso">{aviso}</p>}

            {e.estado === "cancelado" ? (
              <div className="tarjeta" style={{ padding: 18 }}>Este ensayo está cancelado.</div>
            ) : puede ? (
              <>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {e.abierto_at
                    ? <span className="pildora" style={{ background: "#14532d", color: "#bbf7d0" }}>Abierto {hora(e.abierto_at)}</span>
                    : <span className="pildora" style={{ border: "1px solid var(--linea)" }}>Aún no se abre</span>}
                  {cerrada && e.cerrado_at && <span className="pildora" style={{ background: "var(--linea)" }}>Lista cerrada {hora(e.cerrado_at)}</span>}
                </div>
                {!cerrada && <button className="boton principal" onClick={() => setEscaner(true)}><Icono nombre="qr" tamano={18} /> Checar con gafete</button>}
                <div className="tarjeta" style={{ padding: 14, display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", textAlign: "center", gap: 4 }}>
                  {Object.entries(ASISTENCIA).map(([k, v]) => (
                    <div key={k}><b style={{ fontSize: 20 }}>{cuenta(k)}</b><div className="suave" style={{ fontSize: 10 }}>{v.label}</div></div>
                  ))}
                  <div><b style={{ fontSize: 20 }}>{cuenta(null)}</b><div className="suave" style={{ fontSize: 10 }}>Sin marcar</div></div>
                </div>
                {([["Elenco", filas.filter((x) => !x.equipo)], ["Equipo de producción", filas.filter((x) => x.equipo)]] as const).map(([titulo, lista]) => lista.length > 0 && (
                  <section key={titulo} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <h2 className="titulo-seccion">{titulo} · {lista.length}</h2>
                    <div className="tarjeta lista">
                      {lista.map((x) => (
                        <div key={x.user_id} style={{ padding: "12px 14px", borderBottom: "1px solid var(--linea-2, var(--linea))", display: "flex", flexDirection: "column", gap: 8 }}>
                          <div style={{ display: "flex", flexDirection: "column" }}>
                            <b style={{ fontSize: 14 }}>{x.nombre}{x.encargado ? " · Encargado" : ""}</b>
                            <span className="suave" style={{ fontSize: 12 }}>
                              {x.papeles.join(", ")}
                              {x.estado === "retardo" && x.minutos_tarde ? ` · ${x.minutos_tarde} min` : ""}
                              {x.estado && x.marcado_por ? ` · marcó ${x.marcado_por}` : ""}
                              {x.llegada_at ? ` · llegó ${hora(x.llegada_at)}` : ""}
                            </span>
                            {x.aviso && <span style={{ fontSize: 12, color: "var(--acento)" }}>{x.aviso}</span>}
                          </div>
                          {puedeMarcar ? (
                            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                              {Object.entries(ASISTENCIA).map(([k, v]) => {
                                const activo = x.estado === k;
                                return (
                                  <button key={k} onClick={() => marcar(x.user_id, k)} style={{
                                    minHeight: 34, padding: "0 12px", borderRadius: 17, fontFamily: "inherit", fontSize: 12, fontWeight: 800, cursor: "pointer",
                                    background: activo ? COLOR[k].fondo : "transparent", color: activo ? COLOR[k].texto : "var(--texto)",
                                    border: activo ? "none" : "1px solid var(--linea)",
                                  }}>{v.label}</button>
                                );
                              })}
                            </div>
                          ) : x.estado && (
                            <span className="pildora" style={{ alignSelf: "flex-start", background: COLOR[x.estado]?.fondo, color: COLOR[x.estado]?.texto }}>{ASISTENCIA[x.estado]?.label ?? x.estado}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
                {filas.length === 0 && <div className="tarjeta" style={{ padding: 18 }}>Nadie citado a este ensayo.</div>}
                {!cerrada && <button className="boton contorno" onClick={cerrar}><Icono nombre="candado" tamano={18} /> Cerrar lista</button>}
                {cerrada && lider && <button className="boton contorno" onClick={reabrir}>Abrir la lista otra vez</button>}
                <p className="suave" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>Varias personas pueden pasar lista al mismo tiempo; la lista se actualiza sola.</p>
              </>
            ) : encargado && cerrada && e.cerrado_at ? (
              <div className="tarjeta" style={{ padding: 18 }}>La lista de este ensayo ya se cerró a las {hora(e.cerrado_at)}.</div>
            ) : encargado && e.abierto_at ? (
              <div className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                <b>El ensayo ya está abierto (desde las {hora(e.abierto_at)}).</b>
                <p className="suave" style={{ margin: 0, fontSize: 14 }}>Para pasar lista tú también, pide a quien lo abrió que escanee tu QR.</p>
                <Link to="/cuenta/credencial" className="boton contorno">Abrir mi QR</Link>
              </div>
            ) : encargado && puedeAbrirYa(e.inicia) ? (
              <div className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>Eres encargado de este ensayo. Al abrirlo quedas registrado y puedes pasar lista con el QR de cada persona o a mano.</p>
                <button className="boton principal" onClick={abrirEnsayo}>Abrir ensayo</button>
              </div>
            ) : encargado ? (
              <div className="tarjeta" style={{ padding: 18 }}>Podrás abrir el ensayo el mismo día, desde una hora antes ({hora(new Date(new Date(e.inicia).getTime() - 3600_000).toISOString())}).</div>
            ) : (
              <div className="tarjeta" style={{ padding: 18 }}>No tienes permiso para pasar lista en este ensayo.</div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
