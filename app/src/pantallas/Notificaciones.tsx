import { Volver } from "~/componentes/Volver";
import { useEffect, useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { cuando } from "@/lib/panel-home-rules";
import { Icono } from "~/componentes/Icono";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";
import { abrirWeb, useCarga } from "~/lib/usar";
import { activarPush, estadoPush, type EstadoPush } from "~/lib/push";

// Mis notificaciones dentro de la app: las mismas que en la web (tabla notifications, 0066; cada quien ve solo las
// suyas por RLS). Tocar una la marca leída y lleva a su pantalla en la app cuando existe; si no, a la web.

type Notificacion = { id: number; tipo: string; titulo: string; detalle: string | null; href: string | null; created_at: string; read_at: string | null };

/** Ruta de la app equivalente a la liga de la notificación (null = todavía solo en la web). */
export function rutaEnApp(href: string | null): string | null {
  if (!href) return null;
  const obra = /^\/producciones\/([^/?#]+)/.exec(href);
  if (obra) return `/obras/${obra[1]}`;
  if (href.startsWith("/cuenta/boletos") || href === "/cuenta#boletos") return "/boletos";
  if (href === "/cuenta" || href.startsWith("/cuenta?")) return "/cuenta";
  const fan = /^\/(fan-zone|club-fan)(?:\/([^/?#]+))?/.exec(href);
  if (fan) return fan[2] ? `/fan-zone?obra=${fan[2]}` : "/fan-zone";
  if (href.startsWith("/eventos")) return "/eventos";
  const academy = /^\/academy(?:\/([^/?#]+))?/.exec(href);
  if (academy) return academy[1] ? `/academy/${academy[1]}` : "/academy";
  const comprar = /^\/comprar\/([0-9a-f-]{36})/.exec(href);
  if (comprar) return `/comprar/${comprar[1]}`;
  const audicion = /^\/audiciones(\/[0-9a-f-]{36})?/.exec(href);
  if (audicion) return `/audiciones${audicion[1] ?? ""}`;
  // Equipo: ventas de una obra (el id de la obra es su clave, p. ej. "showman") y audiciones.
  const ventas = /^\/panel\/producciones\/([^/?#]+)\/boletos(?:[/?#]|$)/.exec(href);
  if (ventas) return `/equipo/ventas/${ventas[1]}`;
  const aud = /^\/panel\/audiciones\/([0-9a-f-]{36})/.exec(href);
  if (aud) return `/equipo/audicion/${aud[1]}`;
  const cobro = /^\/panel\/producciones\/([^/?#]+)\/expedientes\/cobros(?:\/([0-9a-f-]{36}))?/.exec(href);
  if (cobro) return `/equipo/cobros/${cobro[1]}${cobro[2] ? `/${cobro[2]}` : ""}`;
  const solElenco = /^\/panel\/producciones\/([^/?#]+)\/solicitudes(?:[?#]|$)/.exec(href);
  if (solElenco) return `/equipo/solicitudes/${solElenco[1]}`;
  const equipo = /^\/cuenta\/equipo\/([^/?#]+)/.exec(href);
  if (equipo) return `/equipo/espacio/${equipo[1]}`;
  if (href === "/panel" || href.startsWith("/panel?")) return "/equipo";
  if (/^\/panel\/producciones\/[^/?#]+(\/guia)?(?:[?#]|$)/.test(href)) return "/equipo";
  const portal = href.match(/^\/cuenta\/produccion\/([^/?#]+)(?:[?#](.*))?$/);
  if (portal) {
    const ancla = portal[2] ?? "";
    const ver = /avisos/.test(ancla) ? "avisos" : /pedir|solicitud/.test(ancla) ? "pedir" : /docs|documentos/.test(ancla) ? "documentos" : /pagos|cuotas|recibo|cobros/.test(ancla) ? "pagos" : /materiales/.test(ancla) ? "materiales" : /ensayos/.test(ancla) ? "ensayos" : /evaluacion|boleta/.test(ancla) ? "evaluaciones" : null;
    return `/mi-obra/${portal[1]}${ver ? `?ver=${ver}` : ""}`;
  }
  if (href.startsWith("/cuenta/notificaciones")) return "/notificaciones";
  if (href === "/panel/pagos" || href.startsWith("/panel/pagos?")) return "/equipo/pagos";
  if (href === "/cuenta#club") return "/cuenta/credencial";
  const legal = /^\/(privacidad|terminos|reembolsos)\b/.exec(href);
  if (legal) return `/legal/${legal[1]}`;
  const artista = /^\/artistas\/([^/?#]+)/.exec(href);
  if (artista) return `/artista/${artista[1]}`;
  for (const r of ["/contacto", "/nosotros", "/cuenta/credencial", "/cuenta/requisitos", "/cuenta/contratos", "/cuenta/expediente", "/cuenta/perfil", "/cuenta/contrasena", "/cuenta/honorarios", "/cuenta/nomina", "/cuenta/perfil-profesional", "/cuenta/ventas", "/cuenta/transacciones", "/cuenta/eventos"]) {
    if (href === r || href.startsWith(`${r}?`) || href.startsWith(`${r}#`)) return r;
  }
  return null;
}

/** Tarjeta para activar los avisos push en este teléfono. `siempre` la muestra también cuando ya están activos. */
export function ActivarAvisos({ siempre = false }: { siempre?: boolean }) {
  const [estado, setEstado] = useState<EstadoPush | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  useEffect(() => { void estadoPush().then(setEstado); }, []);
  if (!estado || estado === "no-disponible") return null;
  if (estado === "activo" && !siempre) return null;
  const activar = async () => { setPidiendo(true); setEstado(await activarPush()); setPidiendo(false); };
  return (
    <div className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Icono nombre="campana" tamano={22} color="var(--acento)" grosor={2} />
        <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 14, fontWeight: 800 }}>{estado === "activo" ? "Avisos activos" : "Avisos en este teléfono"}</span>
          <span className="suave" style={{ fontSize: 13, lineHeight: 1.45 }}>
            {estado === "activo" ? "Te avisamos al momento de tus boletos, ensayos, pagos y lo de tu equipo."
              : estado === "bloqueado" ? "Están apagados. Actívalos en Ajustes del teléfono › DARF › Notificaciones."
              : "Entérate al momento de tus boletos, ensayos, pagos y avisos de tu equipo."}
          </span>
        </span>
      </div>
      {estado === "pendiente" && <button className="boton principal" disabled={pidiendo} onClick={activar}>{pidiendo ? "Activando…" : "Activar avisos"}</button>}
    </div>
  );
}

export function Notificaciones() {
  const { sesion, cargando: cargandoSesion } = useSesion();
  const navegar = useNavigate();
  const [soloNuevas, setSoloNuevas] = useState(false);
  const [version, setVersion] = useState(0);
  const { datos, error, cargando } = useCarga(async () => {
    let q = supabase.from("notifications").select("id, tipo, titulo, detalle, href, created_at, read_at").order("created_at", { ascending: false }).limit(100);
    if (soloNuevas) q = q.is("read_at", null);
    const { data, error } = await q;
    if (error) throw error;
    return (data ?? []) as Notificacion[];
  }, [soloNuevas, version, sesion?.user.id]);

  if (!cargandoSesion && !sesion) return <Navigate to="/acceso" replace />;

  const recargar = () => setVersion((v) => v + 1);
  const abrirNoti = async (n: Notificacion) => {
    if (!n.read_at) await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
    const ruta = rutaEnApp(n.href);
    if (ruta) return navegar(ruta);
    if (n.href) return abrirWeb(n.href).then(recargar);
    recargar();
  };
  const todasLeidas = async () => { await supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null); recargar(); };
  const borrarLeidas = async () => {
    if (!window.confirm("¿Borrar todas las notificaciones leídas?")) return;
    await supabase.from("notifications").delete().not("read_at", "is", null);
    recargar();
  };

  return (
    <main className="pantalla sin-barra">
      <div className="contenido" style={{ gap: 14 }}>
        <Volver a="/cuenta" className="circulo" etiqueta="Volver" />
        <h1 className="titulo-grande">Notificaciones</h1>
        <p className="suave" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>Lo nuevo que tiene que ver contigo: tus boletos, respuestas a tus solicitudes, avisos de tu equipo y más.</p>

        <ActivarAvisos />

        <div role="tablist" aria-label="Filtro" className="segmentos">
          <button role="tab" aria-selected={!soloNuevas} onClick={() => setSoloNuevas(false)}>Todas</button>
          <button role="tab" aria-selected={soloNuevas} onClick={() => setSoloNuevas(true)}>No leídas</button>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="boton contorno" style={{ flex: 1, minHeight: 40, fontSize: 11 }} onClick={todasLeidas}>Marcar todas leídas</button>
          <button className="boton contorno" style={{ flex: 1, minHeight: 40, fontSize: 11 }} onClick={borrarLeidas}>Borrar leídas</button>
        </div>

        {cargando && <div className="esqueleto" style={{ height: 240 }} />}
        {error && <p className="aviso error">No pudimos cargar tus notificaciones. Revisa tu conexión.</p>}
        {!cargando && datos && datos.length === 0 && <p className="suave" style={{ fontSize: 14 }}>{soloNuevas ? "No tienes notificaciones sin leer." : "Aún no tienes notificaciones."}</p>}

        {!cargando && datos && datos.length > 0 && (
          <ul className="tarjeta lista" style={{ margin: 0, padding: 0, listStyle: "none" }}>
            {datos.map((n) => (
              <li key={n.id}>
                <button className="fila" onClick={() => abrirNoti(n)} style={{ alignItems: "flex-start", paddingTop: 14, paddingBottom: 14 }}>
                  <span aria-hidden="true" style={{ width: 8, height: 8, marginTop: 6, borderRadius: 4, flexShrink: 0, background: n.read_at ? "transparent" : "var(--acento)" }} />
                  <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <span style={{ fontSize: 14, fontWeight: n.read_at ? 600 : 800, lineHeight: 1.4 }}>{n.titulo}</span>
                    {n.detalle && <span className="suave" style={{ fontSize: 13, fontWeight: 500, lineHeight: 1.45 }}>{n.detalle}</span>}
                    <span className="suave" style={{ fontSize: 11, fontWeight: 600 }}>{cuando(n.created_at)}{n.read_at ? "" : " · Nueva"}</span>
                  </span>
                  {n.href && <Icono nombre="derecha" tamano={18} color="var(--suave)" grosor={2} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
