import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { Volver } from "~/componentes/Volver";
import { diaMx, leerCalendario, rutaApp, type EventoCal, type TipoCal } from "~/lib/calendario";
import { hora24 } from "~/lib/formato";
import { useSesion } from "~/lib/sesion";
import { abrir, useCarga } from "~/lib/usar";
import { SegmentoEquipo } from "~/pantallas/LoMio";

// Mi calendario dentro de la app: el mes con un punto de color en los días que tienen algo y, abajo, lo que sigue
// (o el día que toques). Ensayos y llamados, funciones, boletos, juntas y montajes, eventos y audiciones.

const TIPOS: Record<TipoCal, { nombre: string; color: string; icono: NombreIcono }> = {
  ensayo: { nombre: "Ensayo", color: "#7b2fbe", icono: "microfono" },
  funcion: { nombre: "Función", color: "#e5445a", icono: "obras" },
  boleto: { nombre: "Tus boletos", color: "#d7a312", icono: "boletos" },
  junta: { nombre: "Junta", color: "#2f7be5", icono: "equipo" },
  montaje: { nombre: "Montaje", color: "#f08a24", icono: "mapa" },
  evento: { nombre: "Evento", color: "#14b8a6", icono: "estrella" },
  audicion: { nombre: "Audición", color: "#db2777", icono: "microfono" },
  otro: { nombre: "Otro", color: "#8a8a8a", icono: "calendario" },
};
const SEMANA = ["L", "M", "M", "J", "V", "S", "D"];
const MES = (a: number, m: number) => { const s = new Date(Date.UTC(a, m, 15)).toLocaleDateString("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }); return s.charAt(0).toUpperCase() + s.slice(1); };
const DIA_LARGO = (d: string) => { const s = new Date(`${d}T12:00:00Z`).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }); return s.charAt(0).toUpperCase() + s.slice(1); };

export function Calendario({ donde }: { donde: "equipo" | "cuenta" }) {
  const { sesion } = useSesion();
  const navegar = useNavigate();
  const uid = sesion?.user.id ?? null;
  const { datos, cargando, error } = useCarga(() => (uid ? leerCalendario() : Promise.resolve(null)), [uid]);
  const hoy = diaMx(new Date());
  const [mes, setMes] = useState(() => ({ a: Number(hoy.slice(0, 4)), m: Number(hoy.slice(5, 7)) - 1 }));
  const [dia, setDia] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<TipoCal | null>(null);

  const eventos = useMemo(() => (datos?.eventos ?? []).filter((e) => !filtro || e.tipo === filtro), [datos, filtro]);
  const porDia = useMemo(() => {
    const m = new Map<string, EventoCal[]>();
    for (const e of eventos) { const k = diaMx(e.inicia); m.set(k, [...(m.get(k) ?? []), e]); }
    return m;
  }, [eventos]);
  const tipos = useMemo(() => [...new Set((datos?.eventos ?? []).map((e) => e.tipo))], [datos]);

  // Cuadrícula del mes, empezando en lunes.
  const primero = new Date(Date.UTC(mes.a, mes.m, 1));
  const vacios = (primero.getUTCDay() + 6) % 7;
  const dias = new Date(Date.UTC(mes.a, mes.m + 1, 0)).getUTCDate();
  const celdas = [...Array(vacios).fill(null), ...Array.from({ length: dias }, (_, i) => `${mes.a}-${String(mes.m + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`)];
  const mover = (d: number) => setMes(({ a, m }) => { const n = new Date(Date.UTC(a, m + d, 1)); return { a: n.getUTCFullYear(), m: n.getUTCMonth() }; });

  // Abajo: el día elegido o, si no, lo que sigue desde hoy (agrupado por día).
  const lista = dia ? [[dia, porDia.get(dia) ?? []] as const] : [...porDia.entries()].filter(([d]) => d >= hoy).slice(0, 30);

  return (
    <main className={`pantalla${donde === "cuenta" ? " sin-barra" : ""}`}>
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        {donde === "cuenta" && <Volver a="/cuenta" className="circulo" etiqueta="Volver a Cuenta" />}
        <h1 className="titulo-grande" style={{ minHeight: 44, display: "flex", alignItems: "center" }}>{donde === "equipo" ? "Equipo" : "Mi calendario"}</h1>
        {donde === "equipo" && <SegmentoEquipo actual="calendario" />}

        {error && <p className="aviso error" style={{ margin: 0 }}>No pudimos cargar tu calendario. Revisa tu conexión.</p>}
        {cargando && !datos && <div className="esqueleto" style={{ height: 320, borderRadius: 24 }} />}

        {datos && (
          <>
            <section className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <button className="circulo vidrio" aria-label="Mes anterior" onClick={() => mover(-1)} style={{ width: 36, height: 36 }}><Icono nombre="atras" tamano={16} /></button>
                <b style={{ fontSize: 16 }}>{MES(mes.a, mes.m)}</b>
                <button className="circulo vidrio" aria-label="Mes siguiente" onClick={() => mover(1)} style={{ width: 36, height: 36 }}><Icono nombre="derecha" tamano={16} /></button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 2, textAlign: "center" }}>
                {SEMANA.map((s, i) => <span key={i} className="suave" style={{ fontSize: 11, fontWeight: 800, padding: "2px 0 6px" }}>{s}</span>)}
                {celdas.map((d, i) => {
                  if (!d) return <span key={`v${i}`} />;
                  const xs = porDia.get(d) ?? [];
                  const elegido = dia === d;
                  const esHoy = d === hoy;
                  return (
                    <button key={d} onClick={() => setDia(elegido ? null : d)} aria-pressed={elegido} aria-label={`${DIA_LARGO(d)}${xs.length ? `, ${xs.length} ${xs.length === 1 ? "cosa" : "cosas"}` : ""}`}
                      style={{ height: 44, borderRadius: 12, border: 0, cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3,
                        background: elegido ? "var(--texto)" : esHoy ? "var(--vidrio-fuerte)" : "transparent", color: elegido ? "var(--fondo)" : "var(--texto)", opacity: d < hoy && !elegido ? 0.45 : 1 }}>
                      <span style={{ fontSize: 14, fontWeight: esHoy || xs.length ? 900 : 500 }}>{Number(d.slice(8))}</span>
                      <span style={{ display: "flex", gap: 2, height: 5 }}>
                        {[...new Set(xs.map((e) => e.tipo))].slice(0, 3).map((t) => <span key={t} style={{ width: 5, height: 5, borderRadius: 3, background: TIPOS[t].color }} />)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {tipos.length > 1 && (
              <div style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -20px", padding: "0 20px", scrollbarWidth: "none" }}>
                {[null, ...tipos].map((t) => (
                  <button key={t ?? "todo"} className="pildora" onClick={() => setFiltro(t)}
                    style={{ flexShrink: 0, cursor: "pointer", border: "1px solid var(--vidrio-borde)", textTransform: "none", letterSpacing: 0, fontSize: 12,
                      background: filtro === t ? "var(--texto)" : "var(--vidrio)", color: filtro === t ? "var(--fondo)" : "var(--texto)" }}>
                    {t && <span style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: TIPOS[t].color, marginRight: 6 }} />}
                    {t ? TIPOS[t].nombre : "Todo"}
                  </button>
                ))}
              </div>
            )}

            <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
                <h2 className="titulo-seccion">{dia ? DIA_LARGO(dia) : "Lo que sigue"}</h2>
                {dia && <button className="liga" style={{ fontSize: 13, fontWeight: 700 }} onClick={() => setDia(null)}>Ver lo que sigue</button>}
              </div>
              {lista.length === 0 || lista.every(([, xs]) => xs.length === 0)
                ? <div className="tarjeta" style={{ padding: 18 }}><p className="suave" style={{ margin: 0 }}>{dia ? "Nada este día." : "No tienes nada próximo en tu calendario."}</p></div>
                : lista.map(([d, xs]) => (
                  <div key={d} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {!dia && <span className="etiqueta">{d === hoy ? "Hoy" : DIA_LARGO(d)}</span>}
                    <div className="grupo">
                      {xs.map((e) => (
                        <button key={e.uid} className="fila" onClick={() => navegar(rutaApp(e.ruta))} style={{ background: "none", border: 0, width: "100%", textAlign: "left", color: "inherit", cursor: "pointer", alignItems: "flex-start" }}>
                          <span style={{ width: 52, flexShrink: 0, display: "flex", flexDirection: "column", paddingTop: 2 }}>
                            <b style={{ fontSize: 15, fontVariantNumeric: "tabular-nums" }}>{hora24(e.inicia)}</b>
                            {e.termina && <span className="suave" style={{ fontSize: 11 }}>{hora24(e.termina)}</span>}
                          </span>
                          <span style={{ width: 4, alignSelf: "stretch", borderRadius: 2, background: TIPOS[e.tipo].color, flexShrink: 0 }} />
                          <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                            <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: TIPOS[e.tipo].color, textTransform: "uppercase" }}>{TIPOS[e.tipo].nombre}</span>
                            <b style={{ fontSize: 15 }}>{e.titulo.replace(/^(Ensayo|Función|Junta|Llamado|Montaje|Otro): /, "")}</b>
                            {e.lugar && <span className="suave" style={{ fontSize: 12 }}>{e.lugar}</span>}
                            {e.detalle && <span className="suave" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{e.detalle}</span>}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </section>

            {datos.liga && (
              <button className="boton vidrio" onClick={() => void abrir(datos.liga!.replace(/^https?:/, "webcal:"))}>
                <Icono nombre="calendario" tamano={16} /> Agregar a mi calendario del teléfono
              </button>
            )}
          </>
        )}
      </div>
    </main>
  );
}
