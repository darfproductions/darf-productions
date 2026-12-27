import { SegmentoEquipo } from "~/pantallas/LoMio";
import { Link, useNavigate } from "react-router";
import { can } from "@/lib/panel-nav";
import { pendienteHref, pendienteTexto } from "@/lib/panel-home-rules";
import type { CSSProperties } from "react";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { imagen, poster, type Obra } from "~/lib/datos";
import { supabase } from "~/lib/supabase";
import { hora24 } from "~/lib/formato";
import { POSTER_COLUMNS } from "@/lib/poster";
import { leerMisAudiciones } from "~/lib/audiciones-equipo";
import { leerMisEventos } from "~/lib/eventos-equipo";
import { esHoyMx, leerHoy, type EnsayoHoy, type FuncionHoy } from "~/lib/equipo";
import { useEquipo } from "~/lib/equipo-contexto";
import { useSesion } from "~/lib/sesion";
import { abrirWeb, useCarga } from "~/lib/usar";
import { leerBandeja, pendientesBandeja } from "~/pantallas/PagosEquipo";

// Pestaña Equipo: lo del día para quien trabaja en una obra. Funciones (escanear la puerta), ensayos (pasar lista),
// lo que está pendiente y las obras. Lo que todavía no es nativo abre el panel de la web.

const fecha = (iso: string) => new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));

export function EquipoHoy() {
  const { acceso, equipo } = useEquipo();
  const { sesion } = useSesion();
  const navegar = useNavigate();
  const { datos, error, cargando } = useCarga(() => (acceso ? leerHoy(acceso) : Promise.resolve(null)), [acceso]);
  const { datos: eventos } = useCarga(() => (acceso ? leerMisEventos(acceso).catch(() => []) : Promise.resolve([])), [acceso]);
  const { datos: audiciones } = useCarga(() => (acceso ? leerMisAudiciones(acceso).catch(() => []) : Promise.resolve([])), [acceso]);
  const { datos: bandeja } = useCarga(() => (acceso ? leerBandeja() : Promise.resolve(null)), [acceso]);
  const porRevisar = pendientesBandeja(bandeja);
  // Arte de las obras con función hoy (para la tarjeta grande).
  const idsHoy = (datos?.funciones ?? []).filter((f) => esHoyMx(f.starts_at)).map((f) => f.production_id).join(",");
  const { datos: arte } = useCarga(async () => {
    if (!idsHoy) return new Map<string, Obra>();
    const { data } = await supabase.from("productions").select(`id, nombre, logo_path, ambiente_path, color_fondo, color_texto, color_acento, ${POSTER_COLUMNS}`).in("id", idsHoy.split(","));
    return new Map(((data ?? []) as unknown as Obra[]).map((o) => [o.id, o]));
  }, [idsHoy]);

  if (!equipo) {
    return (
      <main className="pantalla"><div className="contenido">
        <h1 className="titulo-grande">Equipo</h1>
        <p className="suave" style={{ marginTop: 12 }}>Esta pestaña es para quien trabaja en una obra de DARF.</p>
      </div></main>
    );
  }

  const hoyF = datos?.funciones.filter((f) => esHoyMx(f.starts_at)) ?? [];
  const proxF = datos?.funciones.filter((f) => !esHoyMx(f.starts_at)).slice(0, 4) ?? [];
  const uid = sesion?.user.id ?? "";

  return (
    <main className="pantalla">
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <div>
          <span className="etiqueta">{new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Mexico_City" }).format(new Date())}</span>
          <h1 className="titulo-grande" style={{ marginTop: 4 }}>Equipo</h1>
        </div>
        <SegmentoEquipo actual="hoy" />
        {cargando && !datos && <div className="esqueleto" style={{ height: 200, borderRadius: 24 }} />}
        {error && <p className="aviso error">No pudimos cargar el día. Revisa tu conexión.</p>}
        {datos && hoyF.map((f) => <TarjetaFuncion key={f.id} f={f} arte={arte?.get(f.production_id) ?? null} puerta={!!acceso && can(acceso, f.production_id, "puerta.validar")} taquilla={!!acceso && can(acceso, f.production_id, "ventas.operar")} />)}

        {(porRevisar > 0 || (datos && datos.pendientes.length > 0)) && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Por atender</h2>
            <div className="grupo">
              {porRevisar > 0 && <FilaAtender icono="tarjeta" color="#10b981" titulo="Pagos" detalle={'"Ya pagué", depósitos y nómina'} n={porRevisar} ir={() => navegar("/equipo/pagos")} />}
              {(datos?.pendientes ?? []).slice(0, 12).map((p, i) => (
                <FilaAtender key={`${p.tipo}-${p.production_id}-${p.ref_id ?? i}`} {...ICONO_PENDIENTE(p.tipo)} titulo={pendienteTexto(p)} detalle={p.production_id ? datos!.nombre.get(p.production_id) ?? "" : ""} n={p.n}
                  ir={() => (p.tipo === "ordenes" && p.production_id ? navegar(`/equipo/ventas/${p.production_id}`)
                    : (p.tipo === "beneficios_vencidos" || p.tipo === "beneficios_hoy") && p.production_id ? navegar(`/equipo/entregas/${p.production_id}`)
                    : p.tipo === "solicitudes_elenco" && p.production_id ? navegar(`/equipo/solicitudes/${p.production_id}`)
                    : (p.tipo === "notas_equipo" || p.tipo === "avisos_equipo") ? navegar(`/equipo/espacio/${p.production_id ?? "general"}`)
                    : p.tipo === "solicitudes" && p.ref_id ? navegar(`/equipo/audicion/${p.ref_id}`)
                    : p.tipo === "pagos_evento" && p.ref_id ? navegar(`/equipo/evento/${p.ref_id}`)
                    : p.tipo === "advertencias" && p.production_id ? navegar(`/equipo/atencion/${p.production_id}`)
                    : abrirWeb(pendienteHref(p)))} />
              ))}
            </div>
          </section>
        )}

        {datos && datos.ensayos.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Ensayos</h2>
            <div className="grupo">
              {datos.ensayos.slice(0, 8).map((e) => <FilaEnsayo key={e.id} e={e} uid={uid} />)}
            </div>
          </section>
        )}

        {datos && proxF.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Próximas funciones</h2>
            <div className="grupo">
              {proxF.map((f) => (
                <div key={f.id} className="fila" style={{ cursor: "default" }}>
                  <Icono nombre="calendario" tamano={18} />
                  <span className="crece" style={{ display: "flex", flexDirection: "column" }}>
                    <span>{f.obra}</span>
                    <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>{fecha(f.starts_at)}{f.venue ? ` · ${f.venue}` : ""}</span>
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {datos && acceso && datos.obras.some((o) => can(acceso, o.id, "ventas.ver")) && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Ventas</h2>
            <div className="grupo">
              {datos.obras.filter((o) => can(acceso, o.id, "ventas.ver")).map((o) => (
                <div key={o.id} className="fila" style={{ gap: 8 }}>
                  <Link to={`/equipo/ventas/${o.id}`} className="crece" style={{ color: "inherit", textDecoration: "none" }}>{o.nombre}</Link>
                  {can(acceso, o.id, "ventas.operar") && <Link to={`/equipo/taquilla/${o.id}`} className="pildora" style={{ border: "1px solid var(--linea)", color: "var(--texto)", textDecoration: "none" }}>Taquilla</Link>}
                  <Link to={`/equipo/ventas/${o.id}`} aria-label={`Ventas de ${o.nombre}`} style={{ color: "inherit" }}><Icono nombre="derecha" tamano={16} /></Link>
                </div>
              ))}
            </div>
          </section>
        )}

        {datos && acceso && datos.obras.some((o) => can(acceso, o.id, "mensualidades.gestionar")) && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Cobros</h2>
            <div className="grupo">
              {datos.obras.filter((o) => can(acceso, o.id, "mensualidades.gestionar")).map((o) => (
                <Link key={o.id} to={`/equipo/cobros/${o.id}`} className="fila">
                  <span className="crece">{o.nombre}<span className="suave" style={{ display: "block", fontSize: 12 }}>Vestuario, fotos y otros pagos</span></span>
                  <Icono nombre="derecha" tamano={16} />
                </Link>
              ))}
            </div>
          </section>
        )}

        {datos && acceso && (acceso.isDirector || datos.obras.some((o) => ["expedientes.ver", "ensayos.gestionar", "elenco.gestionar"].some((x) => can(acceso, o.id, x)))) && (
          <div className="grupo">
            <Link to="/equipo/atencion" className="fila">
              <span className="ico-color" style={{ width: 32, height: 32, borderRadius: 10, background: "#e5445a" }}><Icono nombre="alerta" tamano={16} /></span>
              <span className="crece">Llamadas de atención<span className="suave" style={{ display: "block", fontSize: 12 }}>Advertencias del elenco por obra</span></span>
              <Icono nombre="derecha" tamano={16} />
            </Link>
          </div>
        )}

        {eventos && eventos.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Eventos</h2>
            <div className="grupo">
              {eventos.slice(0, 4).map((e) => (
                <Link key={e.id} to={`/equipo/evento/${e.id}`} className="fila">
                  <span className="crece">{e.titulo}<span className="suave" style={{ display: "block", fontSize: 12 }}>{e.cuando ? fecha(e.cuando) : "Sin fecha"}{e.obra ? ` · ${e.obra}` : ""}</span></span>
                  <Icono nombre="derecha" tamano={16} />
                </Link>
              ))}
              {eventos.length > 4 && <Link to="/equipo/eventos" className="fila"><span className="crece">Ver los {eventos.length} eventos</span><Icono nombre="derecha" tamano={16} /></Link>}
            </div>
          </section>
        )}

        {audiciones && audiciones.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Audiciones</h2>
            <div className="grupo">
              {audiciones.map((a) => (
                <Link key={a.id} to={`/equipo/audicion/${a.id}`} className="fila">
                  <span className="crece">{a.titulo}{a.obra && <span className="suave" style={{ display: "block", fontSize: 12 }}>{a.obra}</span>}</span>
                  <Icono nombre="derecha" tamano={16} />
                </Link>
              ))}
            </div>
          </section>
        )}

        {datos && datos.obras.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Mis obras</h2>
            <div className="grupo">
              {datos.obras.map((o) => (
                <button key={o.id} className="fila" onClick={() => abrirWeb(`/panel/producciones/${o.id}`)}>
                  <span className="crece">{o.nombre}</span>
                  <Icono nombre="externo" tamano={16} />
                </button>
              ))}
            </div>
          </section>
        )}

        {datos && !hoyF.length && !datos.ensayos.length && !datos.pendientes.length && (
          <div className="tarjeta" style={{ padding: 20 }}><p style={{ margin: 0 }}>Nada pendiente por hoy.</p></div>
        )}
        <button className="boton contorno" onClick={() => abrirWeb("/panel")}>Abrir el panel completo</button>
      </div>
    </main>
  );
}

/** "Faltan 2 h 40 min" hasta la función; "Ya empezó" después. */
export function faltan(iso: string, ahora = Date.now()): string {
  const min = Math.round((Date.parse(iso) - ahora) / 60000);
  if (min <= 0) return "Ya empezó";
  const h = Math.floor(min / 60), m = min % 60;
  return `Faltan ${h ? `${h} h ` : ""}${m} min`;
}

/** Función de hoy en grande: el arte de la obra, la hora, las puertas y los tres accesos (Puerta, Taquilla, Día de función). */
function TarjetaFuncion({ f, puerta, taquilla = false, arte }: { f: FuncionHoy; puerta: boolean; taquilla?: boolean; arte: Obra | null }) {
  const fondo = arte?.color_fondo ?? "#0c1830";
  const foto = arte ? (imagen(arte.ambiente_path) ?? poster(arte, "destacada-celular")) : null;
  const logo = imagen(arte?.logo_path);
  const azulejo = (activo: boolean): CSSProperties => ({ flex: 1, minWidth: 0, minHeight: 74, borderRadius: 20, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12, fontWeight: 800,
    background: activo ? "#ffffff" : "rgba(255,255,255,0.14)", color: activo ? "#0b0b0b" : "#ffffff", border: activo ? "none" : "1px solid rgba(255,255,255,0.25)", textDecoration: "none" });
  return (
    <section style={{ position: "relative", borderRadius: 30, overflow: "hidden", background: fondo, color: "#ffffff", boxShadow: "0 24px 50px rgba(0,0,0,0.45)" }}>
      {foto && <img src={foto} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.55 }} />}
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, transparent 0%, color-mix(in srgb, ${fondo} 70%, transparent) 45%, ${fondo} 100%)` }} />
      <div style={{ position: "relative", padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span className="pildora" style={{ background: "#22c55e", color: "#052e16", letterSpacing: "0.08em" }}>FUNCIÓN HOY</span>
          <span className="pildora vidrio-pildora" style={{ color: "#ffffff", textTransform: "none", letterSpacing: 0 }}>{faltan(f.starts_at)}</span>
        </div>
        <div style={{ height: 96, display: "flex", alignItems: "flex-end" }}>
          {logo ? <img src={logo} alt={f.obra} style={{ maxWidth: 220, height: 90, objectFit: "contain", objectPosition: "left bottom", filter: "drop-shadow(0 6px 18px rgba(0,0,0,0.5))" }} /> : <h2 className="titulo-seccion" style={{ fontSize: 26, color: "#ffffff" }}>{f.obra}</h2>}
        </div>
        <div>
          <b style={{ fontSize: 20 }}>{hora24(f.starts_at)}{f.puertas_at ? ` · Puertas ${hora24(f.puertas_at)}` : ""}</b>
          {f.venue && <p style={{ margin: "2px 0 0", fontSize: 13, opacity: 0.8 }}>{f.venue}</p>}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {puerta && <Link to={`/equipo/puerta/${f.production_id}`} className="presionable" style={azulejo(true)}><Icono nombre="qr" tamano={22} />Puerta</Link>}
          {taquilla && <Link to={`/equipo/taquilla/${f.production_id}`} className="presionable" style={azulejo(false)}><Icono nombre="tarjeta" tamano={22} />Taquilla</Link>}
          <Link to={`/equipo/funcion/${f.production_id}`} className="presionable" style={azulejo(!puerta)}><Icono nombre="mascara" tamano={22} />Día de función</Link>
        </div>
        {(puerta || taquilla) && (
          <div style={{ display: "flex", gap: 16 }}>
            <Link to={`/equipo/vip/${f.production_id}`} className="liga" style={{ fontSize: 13, fontWeight: 800, color: "#ffffff" }}>Lista VIP</Link>
            <Link to={`/equipo/entregas/${f.production_id}`} className="liga" style={{ fontSize: 13, fontWeight: 800, color: "#ffffff" }}>Entregas de beneficios</Link>
          </div>
        )}
      </div>
    </section>
  );
}

/** Íconos de colores de "Por atender", como Ajustes de iPhone. */
function ICONO_PENDIENTE(tipo: string): { icono: NombreIcono; color: string } {
  if (tipo === "ordenes" || tipo === "pagos_evento") return { icono: "tarjeta", color: "#10b981" };
  if (tipo === "solicitudes_elenco" || tipo === "solicitudes") return { icono: "palomita", color: "#8b5cf6" };
  if (tipo === "notas_equipo" || tipo === "avisos_equipo") return { icono: "campana", color: "#3b82f6" };
  if (tipo.startsWith("beneficios")) return { icono: "estrella", color: "#f59e0b" };
  return { icono: "lista", color: "#64748b" };
}

function FilaAtender({ icono, color, titulo, detalle, n, ir }: { icono: NombreIcono; color: string; titulo: string; detalle: string; n: number; ir: () => void }) {
  return (
    <button className="fila" onClick={ir} style={{ gap: 12 }}>
      <span className="ico-color" aria-hidden="true" style={{ background: color }}><Icono nombre={icono} tamano={18} grosor={2} /></span>
      <span className="crece" style={{ display: "flex", flexDirection: "column", minWidth: 0, textAlign: "left" }}>
        <b style={{ fontSize: 15 }}>{titulo}</b>
        {detalle && <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>{detalle}</span>}
      </span>
      <span style={{ minWidth: 28, height: 24, padding: "0 8px", borderRadius: 12, background: "#e5445a", color: "#ffffff", fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>{n}</span>
      <Icono nombre="derecha" tamano={16} />
    </button>
  );
}

function FilaEnsayo({ e, uid }: { e: EnsayoHoy; uid: string }) {
  const hoy = esHoyMx(e.inicia);
  const encargado = !!e.encargados?.includes(uid);
  const dia = hoy ? "hoy" : new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "America/Mexico_City" }).format(new Date(e.inicia)).replace(".", "");
  return (
    <Link to={`/equipo/ensayo/${e.id}`} className="fila" style={{ gap: 14 }}>
      <span style={{ width: 52, display: "flex", flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
        <b style={{ fontSize: 16 }}>{hora24(e.inicia)}</b>
        <span className="suave" style={{ fontSize: 11, fontWeight: 600 }}>{dia}</span>
      </span>
      <span className="crece" style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <b style={{ fontSize: 15 }}>{e.titulo}</b>
        <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>
          {e.obra}{e.lugar ? ` · ${e.lugar}` : ""}{e.cerrado_at ? " · Lista cerrada" : e.abierto_at ? " · Abierto" : ""}
        </span>
      </span>
      {hoy && encargado && !e.cerrado_at
        ? <span style={{ height: 34, padding: "0 14px", borderRadius: 17, background: "var(--texto)", color: "var(--fondo)", fontSize: 12, fontWeight: 800, display: "flex", alignItems: "center", whiteSpace: "nowrap" }}>Pasar lista</span>
        : <Icono nombre="derecha" tamano={16} />}
    </Link>
  );
}
