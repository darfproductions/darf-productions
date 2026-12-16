import { SegmentoEquipo } from "~/pantallas/LoMio";
import { Link, useNavigate } from "react-router";
import { can } from "@/lib/panel-nav";
import { pendienteHref, pendienteTexto } from "@/lib/panel-home-rules";
import { Icono } from "~/componentes/Icono";
import { leerMisAudiciones } from "~/lib/audiciones-equipo";
import { leerMisEventos } from "~/lib/eventos-equipo";
import { esHoyMx, leerHoy, type EnsayoHoy, type FuncionHoy } from "~/lib/equipo";
import { useEquipo } from "~/lib/equipo-contexto";
import { useSesion } from "~/lib/sesion";
import { abrirWeb, useCarga } from "~/lib/usar";
import { leerBandeja, pendientesBandeja } from "~/pantallas/PagosEquipo";

// Pestaña Equipo: lo del día para quien trabaja en una obra. Funciones (escanear la puerta), ensayos (pasar lista),
// lo que está pendiente y las obras. Lo que todavía no es nativo abre el panel de la web.

const fecha = (iso: string) => new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));
const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));

export function EquipoHoy() {
  const { acceso, equipo } = useEquipo();
  const { sesion } = useSesion();
  const navegar = useNavigate();
  const { datos, error, cargando } = useCarga(() => (acceso ? leerHoy(acceso) : Promise.resolve(null)), [acceso]);
  const { datos: eventos } = useCarga(() => (acceso ? leerMisEventos(acceso).catch(() => []) : Promise.resolve([])), [acceso]);
  const { datos: audiciones } = useCarga(() => (acceso ? leerMisAudiciones(acceso).catch(() => []) : Promise.resolve([])), [acceso]);
  const { datos: bandeja } = useCarga(() => (acceso ? leerBandeja() : Promise.resolve(null)), [acceso]);
  const porRevisar = pendientesBandeja(bandeja);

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
        {porRevisar > 0 && (
          <Link to="/equipo/pagos" className="tarjeta fila" style={{ padding: "14px 16px", color: "inherit", textDecoration: "none" }}>
            <span style={{ minWidth: 34, height: 34, borderRadius: 17, background: "var(--acento)", color: "#ffffff", fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>{porRevisar}</span>
            <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <b>Pagos</b>
              <span className="suave" style={{ fontSize: 12 }}>"Ya pagué", depósitos y nómina por revisar</span>
            </span>
            <Icono nombre="derecha" tamano={16} />
          </Link>
        )}

        {datos && hoyF.map((f) => <TarjetaFuncion key={f.id} f={f} puerta={!!acceso && can(acceso, f.production_id, "puerta.validar")} taquilla={!!acceso && can(acceso, f.production_id, "ventas.operar")} />)}

        {datos && datos.ensayos.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Ensayos</h2>
            <div className="tarjeta lista">
              {datos.ensayos.slice(0, 8).map((e) => <FilaEnsayo key={e.id} e={e} uid={uid} />)}
            </div>
          </section>
        )}

        {datos && datos.pendientes.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Por hacer</h2>
            <div className="tarjeta lista">
              {datos.pendientes.slice(0, 12).map((p, i) => (
                <button key={`${p.tipo}-${p.production_id}-${p.ref_id ?? i}`} className="fila" onClick={() => (p.tipo === "ordenes" && p.production_id ? navegar(`/equipo/ventas/${p.production_id}`)
                  : (p.tipo === "beneficios_vencidos" || p.tipo === "beneficios_hoy") && p.production_id ? navegar(`/equipo/entregas/${p.production_id}`)
                  : p.tipo === "solicitudes_elenco" && p.production_id ? navegar(`/equipo/solicitudes/${p.production_id}`)
                  : (p.tipo === "notas_equipo" || p.tipo === "avisos_equipo") ? navegar(`/equipo/espacio/${p.production_id ?? "general"}`)
                  : p.tipo === "solicitudes" && p.ref_id ? navegar(`/equipo/audicion/${p.ref_id}`)
                  : p.tipo === "pagos_evento" && p.ref_id ? navegar(`/equipo/evento/${p.ref_id}`)
                  : abrirWeb(pendienteHref(p)))}>
                  <span style={{ minWidth: 30, height: 30, borderRadius: 15, padding: "0 8px", background: "var(--acento)", color: "#ffffff", fontSize: 13, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>{p.n}</span>
                  <span className="crece" style={{ display: "flex", flexDirection: "column" }}>
                    <span>{pendienteTexto(p)}</span>
                    {p.production_id && <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>{datos.nombre.get(p.production_id) ?? ""}</span>}
                  </span>
                  <Icono nombre={p.tipo === "ordenes" ? "derecha" : "externo"} tamano={16} />
                </button>
              ))}
            </div>
          </section>
        )}

        {datos && proxF.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Próximas funciones</h2>
            <div className="tarjeta lista">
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
            <div className="tarjeta lista">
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

        {eventos && eventos.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="titulo-seccion">Eventos</h2>
            <div className="tarjeta lista">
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
            <div className="tarjeta lista">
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
            <div className="tarjeta lista">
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

function TarjetaFuncion({ f, puerta, taquilla = false }: { f: FuncionHoy; puerta: boolean; taquilla?: boolean }) {
  return (
    <section className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="pildora" style={{ background: "#14532d", color: "#bbf7d0" }}>Función hoy</span>
        <span className="suave" style={{ fontSize: 13, fontWeight: 700 }}>{hora(f.starts_at)}</span>
      </div>
      <div>
        <h2 className="titulo-seccion" style={{ fontSize: 22 }}>{f.obra}</h2>
        {f.venue && <p className="suave" style={{ margin: "2px 0 0", fontSize: 13 }}>{f.venue}</p>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {puerta && <Link to={`/equipo/puerta/${f.production_id}`} className="boton principal" style={{ flex: 1 }}><Icono nombre="qr" tamano={18} /> Escanear puerta</Link>}
        {taquilla && <Link to={`/equipo/taquilla/${f.production_id}`} className="boton acento" style={{ flex: 1 }}>Taquilla</Link>}
        <Link to={`/equipo/funcion/${f.production_id}`} className="boton contorno" style={{ flex: 1 }}>Día de función</Link>
      </div>
      {(puerta || taquilla) && (
        <div style={{ display: "flex", gap: 16 }}>
          <Link to={`/equipo/vip/${f.production_id}`} className="liga" style={{ fontSize: 13, fontWeight: 800 }}>Lista VIP</Link>
          <Link to={`/equipo/entregas/${f.production_id}`} className="liga" style={{ fontSize: 13, fontWeight: 800 }}>Entregas de beneficios</Link>
        </div>
      )}
    </section>
  );
}

function FilaEnsayo({ e, uid }: { e: EnsayoHoy; uid: string }) {
  const hoy = esHoyMx(e.inicia);
  const encargado = !!e.encargados?.includes(uid);
  return (
    <Link to={`/equipo/ensayo/${e.id}`} className="fila">
      <Icono nombre="lista" tamano={18} />
      <span className="crece" style={{ display: "flex", flexDirection: "column" }}>
        <span>{e.titulo} · {e.obra}</span>
        <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>
          {hoy ? `Hoy ${hora(e.inicia)}` : fecha(e.inicia)}{e.lugar ? ` · ${e.lugar}` : ""}
          {e.cerrado_at ? " · Lista cerrada" : e.abierto_at ? " · Abierto" : encargado ? " · Eres encargado" : ""}
        </span>
      </span>
      <Icono nombre="derecha" tamano={16} />
    </Link>
  );
}
