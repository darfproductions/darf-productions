import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ETIQUETA_ESTADO } from "@/lib/home-rules";
import { ACADEMY, esDeAcademy } from "@/lib/academy-rules";
import { SelloAcademy } from "~/componentes/SelloAcademy";
import { inscripcionAbierta } from "@/lib/audition-rules";
import { useAcademy } from "~/lib/academy";
import { ArteObra } from "~/componentes/ArteObra";
import { Icono } from "~/componentes/Icono";
import { imagen, leerCartelera, type ObraPublica } from "~/lib/datos";
import { elegir } from "@/lib/poster";
import { useApariencia } from "~/lib/apariencia";
import { useVelo } from "~/lib/velo";
import { hora24, partesFecha, saludo } from "~/lib/formato";
import { supabase } from "~/lib/supabase";
import { ajustar, mezclar, textoSobre } from "~/lib/tema";
import { nombreDe, useSesion } from "~/lib/sesion";
import { useCarga } from "~/lib/usar";
import { miBoleto } from "~/lib/widgets";
import { misPendientes, resumenPendientes } from "~/lib/cobros";
import { pesos } from "@/lib/member-rules";
import { textoVenta } from "~/lib/venta-texto";

// Inicio (diseño "Escenario vivo"): portada a pantalla completa que se desliza entre las obras en cartelera y viste
// toda la pantalla con el color de la obra; abajo tu próxima función, más obras, Academy, Fan Zone y audiciones.

const DIAS = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];

/** Las obras de la portada: la destacada primero y luego las que están en cartelera o próximamente (máximo 4). */
export function obrasPortada(destacada: ObraPublica | null, obras: ObraPublica[]): ObraPublica[] {
  const vivas = obras.filter((o) => o.estadoPublico !== "archivo" && o.id !== destacada?.id);
  return [...(destacada ? [destacada] : []), ...vivas].slice(0, 4);
}

/** Póster vertical para la portada (el limpio 3:4; si no, el 9:16). null = la obra no tiene póster: va su imagen de ambiente. */
export function posterPortada(o: ObraPublica): string | null {
  const e = elegir(o, "tarjeta-celular") ?? elegir(o, "voy");
  return e ? imagen(e.path) : null;
}

/** La foto del carrusel se desvanece hacia abajo para fundirse con la pantalla, sin línea entre el hero y lo de abajo. */
const FUNDIDO = "linear-gradient(180deg, #000 0%, #000 58%, rgba(0,0,0,0.55) 78%, transparent 100%)";
/** El póster se ve completo arriba y se funde con el color de la obra donde empiezan el logo y los botones. */
const FUNDIDO_POSTER = "linear-gradient(180deg, transparent 0%, #000 7%, #000 72%, rgba(0,0,0,0.6) 86%, transparent 100%)";

export function Inicio() {
  const { sesion } = useSesion();
  const navegar = useNavigate();
  const { datos, error, cargando } = useCarga(leerCartelera, []);
  const portada = datos ? obrasPortada(datos.destacada?.production ?? null, datos.obras) : [];
  const enPortada = new Set(portada.map((o) => o.id));
  const otras = (datos?.obras ?? []).filter((o) => !enPortada.has(o.id));
  const nombre = nombreDe(sesion);
  const uid = sesion?.user.id ?? null;
  const { datos: noLeidas } = useCarga(async () => (uid ? Number((await supabase.rpc("notifications_unread_count")).data ?? 0) : 0), [uid]);
  const { datos: boleto } = useCarga(() => (uid ? miBoleto(uid).catch(() => null) : Promise.resolve(null)), [uid]);
  const { datos: audicion } = useCarga(async () => {
    const { data } = await supabase.from("auditions").select("id, titulo, estado, inscripcion_cierra, productions(nombre)")
      .eq("estado", "abierta").eq("visibilidad", "publica").eq("permanente", false).order("created_at", { ascending: false }).limit(5);
    return ((data ?? []) as unknown as { id: string; titulo: string; estado: string; inscripcion_cierra: string | null; productions: { nombre: string } | null }[]).filter((a) => inscripcionAbierta(a));
  }, []);
  // Mensualidades, inscripción y cobros extra pendientes de todas tus obras (0202). Sin la función, no se muestra.
  const { datos: pendientes } = useCarga(() => (uid ? misPendientes() : Promise.resolve([])), [uid]);
  const debe = resumenPendientes(pendientes ?? []);
  const sinLeer = noLeidas ?? 0;
  const { visible: academy } = useAcademy();
  const [activa, setActiva] = useState(0);
  const carrusel = useRef<HTMLDivElement>(null);
  const actual = portada[activa] ?? portada[0] ?? null;
  const fondo = actual?.color_fondo ?? "#0c1830";
  const acento = actual?.color_acento ?? "#d7a312";
  const { modo } = useApariencia();
  const dia = modo === "dia";
  // Base de la pantalla: de noche, casi negro; de día, el fondo claro. La portada se funde hacia ella.
  const base = dia ? "#f4f4f4" : "#070b16";
  // Con póster (Showman) la portada crece para que se vea el póster completo y el logo; sin póster, el logo va más grande.
  const hayPoster = portada.some((o) => posterPortada(o));
  const alto = hayPoster ? "min(calc(100vw * 4 / 3 + 224px), 90dvh)" : "min(574px, 73dvh)";
  // El velo de arriba toma el color de la obra mientras estás en la portada; al bajar, el del fondo.
  const [arriba, setArriba] = useState(true);
  useEffect(() => {
    const al = () => setArriba(window.scrollY < window.innerHeight * 0.55);
    al();
    window.addEventListener("scroll", al, { passive: true });
    return () => window.removeEventListener("scroll", al);
  }, []);
  useVelo(arriba ? fondo : dia ? null : base);
  // Tarjeta de tu próxima función: vidrio (medio transparente) con un toque del color de la obra en portada.
  const fondoTarjeta = dia ? "#f4f4f4" : mezclar(fondo, base, 0.6);
  const textoTarjeta = dia ? "#0b0b0b" : "#ffffff";
  const etiquetaTarjeta = ajustar(acento, fondoTarjeta, 4.5);
  const fecha = boleto ? partesFecha(boleto.inicia) : null;

  useEffect(() => {
    const el = carrusel.current;
    if (!el) return;
    const al = () => setActiva(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
    el.addEventListener("scroll", al, { passive: true });
    return () => el.removeEventListener("scroll", al);
  }, [portada.length]);

  return (
    <main className="pantalla completa" style={{ background: base, paddingBottom: "calc(var(--abajo) + 110px)" }}>
      {/* El fondo de toda la pantalla toma el color de la obra que estás viendo. */}
      <div aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto 0", height: dia ? `calc(${alto} + 120px)` : 1000, transition: "background 0.6s ease", pointerEvents: "none",
        background: `radial-gradient(90% 60% at 30% 20%, color-mix(in srgb, ${acento} 28%, transparent), transparent 60%), radial-gradient(80% 60% at 90% 50%, color-mix(in srgb, ${fondo} 85%, transparent), transparent 70%), linear-gradient(180deg, ${fondo} 0%, ${fondo} ${dia ? 70 : 0}%, ${base} 100%)` }} />

      <section style={{ position: "relative", height: alto }}>
        <div ref={carrusel} style={{ position: "absolute", inset: 0, display: "flex", overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none" }}>
          {cargando && <div className="esqueleto" style={{ flex: "0 0 100%", borderRadius: 0 }} />}
          {portada.map((o) => {
            const cartel = posterPortada(o);
            const foto = cartel ?? imagen(o.ambiente_path);
            const logo = imagen(o.logo_path);
            const venta = o.on_sale && o.estadoPublico === "cartelera";
            const tv = textoVenta(o.modo_venta);
            return (
              <div key={o.id} className={esDeAcademy(o) ? "de-academy" : undefined} style={{ position: "relative", flex: "0 0 100%", scrollSnapAlign: "center", overflow: "hidden", color: o.color_texto ?? "#ffffff" }}>
                {foto && (cartel
                  ? <img src={foto} alt="" style={{ position: "absolute", top: 34, left: 0, width: "100%", aspectRatio: "3 / 4", objectFit: "cover", objectPosition: "center top", maskImage: FUNDIDO_POSTER, WebkitMaskImage: FUNDIDO_POSTER }} />
                  : <img src={foto} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", maskImage: FUNDIDO, WebkitMaskImage: FUNDIDO }} />)}
                {esDeAcademy(o) && <SelloAcademy grande style={{ top: "calc(var(--arriba) + 80px)", left: 20 }} />}
                <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, rgba(0,0,0,0.38) 0%, rgba(0,0,0,0.12) 16%, transparent 32%, transparent 46%, color-mix(in srgb, ${o.color_fondo ?? "#0a1226"} 55%, transparent) 72%, transparent 100%)` }} />
                <div style={{ position: "absolute", left: 20, right: 20, bottom: 50, display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
                  <span className="pildora" style={{ padding: "7px 14px", background: o.color_acento ?? "#d7a312", color: textoSobre(o.color_acento ?? "#d7a312"), fontSize: 11, letterSpacing: "0.08em" }}>
                    {ETIQUETA_ESTADO[o.estadoPublico].toUpperCase()}{venta ? ` · ${tv.estado}` : ""}
                  </span>
                  {logo
                    ? <img src={logo} alt={o.nombre} style={{ width: cartel ? 250 : 360, maxWidth: "100%", height: cartel ? 96 : 220, objectFit: "contain", filter: "drop-shadow(0 6px 18px rgba(0,0,0,0.5))" }} />
                    : <span style={{ fontSize: 30, fontWeight: 900, textTransform: "uppercase" }}>{o.nombre}</span>}
                  <span style={{ fontSize: 14, fontWeight: 600, opacity: 0.9 }}>{[o.temporada, o.venue].filter(Boolean).join(" · ")}</span>
                  <div style={{ display: "flex", gap: 10, width: "100%" }}>
                    <Link to={`/obras/${o.id}${venta ? "#funciones" : ""}`} className="boton principal" style={{ flex: 1, minHeight: 52, borderRadius: 26, fontSize: 13 }}>{venta ? tv.boton : "Conocer la obra"}</Link>
                    {venta && <Link to={`/obras/${o.id}`} className="boton vidrio" style={{ width: 124, minHeight: 52, borderRadius: 26, fontSize: 12, whiteSpace: "nowrap", color: "#ffffff", background: "rgba(255,255,255,0.14)", borderColor: "rgba(255,255,255,0.22)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.2)" }}>Ver obra</Link>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {portada.length > 1 && (
          <div aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 24, display: "flex", justifyContent: "center", gap: 6, pointerEvents: "none" }}>
            {portada.map((o, i) => <span key={o.id} style={{ width: i === activa ? 22 : 6, height: 6, borderRadius: 3, background: i === activa ? "#ffffff" : "rgba(255,255,255,0.4)", transition: "width 0.3s ease" }} />)}
          </div>
        )}

        <header style={{ position: "absolute", top: "calc(var(--arriba) + 14px)", left: 20, right: 20, display: "flex", alignItems: "center", gap: 10, color: "#ffffff" }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, textShadow: "0 1px 12px rgba(0,0,0,0.45)" }}>
            <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.85 }}>{saludo()}</span>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, letterSpacing: "-0.02em" }}>{nombre ? `Hola, ${nombre}` : "Hola"}</h1>
          </div>
          <Link to="/buscar" className="circulo vidrio" aria-label="Buscar" style={{ color: "#ffffff" }}><Icono nombre="buscar" tamano={20} /></Link>
          {sesion && (
            <Link to="/notificaciones" className="circulo vidrio" aria-label={sinLeer ? `Notificaciones, ${sinLeer} sin leer` : "Notificaciones"} style={{ position: "relative", color: "#ffffff" }}>
              <Icono nombre="campana" tamano={20} />
              {sinLeer > 0 && <span aria-hidden="true" style={{ position: "absolute", top: -2, right: -2, minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, background: "#e5445a", color: "#ffffff", fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box" }}>{sinLeer > 9 ? "9+" : sinLeer}</span>}
            </Link>
          )}
        </header>
      </section>

      <div className="contenido" style={{ padding: "12px 20px 0", gap: 26, color: dia ? "var(--texto)" : "#ffffff" }}>
        {new URLSearchParams(window.location.search).get("cuenta") === "eliminada" && (
          <p className="aviso" role="status" style={{ margin: 0 }}>Tu cuenta se eliminó. Gracias por haber sido parte de DARF.</p>
        )}
        {error && <p className="aviso error" style={{ margin: 0 }}>No pudimos cargar la cartelera. Revisa tu conexión e intenta de nuevo.</p>}

        {debe && (
          <Link to={debe.ruta} className="tarjeta presionable" style={{ borderRadius: 22, padding: 16, display: "flex", alignItems: "center", gap: 14, color: "var(--texto)", border: "1px solid rgba(229,68,90,0.45)", background: "linear-gradient(180deg, rgba(229,68,90,0.16), var(--tarjeta))" }}>
            <span className="ico-color" style={{ width: 44, height: 44, borderRadius: 14, background: "var(--acento)" }}><Icono nombre="wallet" tamano={22} /></span>
            <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 12, opacity: 0.75 }}>{debe.n === 1 ? "Tienes un pago pendiente" : `Tienes ${debe.n} pagos pendientes`}</span>
              <span style={{ fontSize: 20, fontWeight: 900 }}>{pesos(debe.total)}</span>
              <span style={{ fontSize: 12, opacity: 0.75 }}>{debe.vencido ? "Tienes un pago vencido" : debe.vence ? `El próximo vence el ${new Date(`${debe.vence.slice(0, 10)}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "America/Mexico_City" })}` : "Págalo en Mis pagos"}</span>
            </span>
            <span className="boton acento" style={{ minHeight: 36, padding: "0 16px", fontSize: 12 }}>Pagar</span>
          </Link>
        )}

        {boleto && (
          <Link to="/boletos" className="presionable" style={{ borderRadius: 24, padding: 14, display: "flex", alignItems: "center", gap: 14, color: textoTarjeta, background: dia ? "rgba(255,255,255,0.55)" : `color-mix(in srgb, ${fondo} 22%, rgba(255,255,255,0.08))`, backdropFilter: "blur(24px) saturate(1.6)", WebkitBackdropFilter: "blur(24px) saturate(1.6)", border: `1px solid ${dia ? "rgba(255,255,255,0.8)" : "rgba(255,255,255,0.16)"}`, boxShadow: dia ? "0 10px 28px rgba(0,0,0,0.08), inset 0 1px 0 rgba(255,255,255,0.9)" : "0 16px 36px rgba(0,0,0,0.3), inset 0 1px 0 rgba(255,255,255,0.18)", transition: "background 0.6s ease" }}>
            <span style={{ width: 58, height: 58, borderRadius: 16, background: "#ffffff", color: "#0b0b0b", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <span style={{ fontSize: 10, fontWeight: 800, color: "#c73350" }}>{fecha ? DIAS[fecha.semana] : ""}</span>
              <span style={{ fontSize: 22, fontWeight: 900, lineHeight: 1 }}>{fecha?.dia}</span>
            </span>
            <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", color: etiquetaTarjeta }}>TU PRÓXIMA FUNCIÓN</span>
              <span style={{ fontSize: 15, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{boleto.obra} · {boleto.lugares} {boleto.lugares === 1 ? "boleto" : "boletos"}</span>
              <span style={{ fontSize: 12, opacity: 0.75, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[hora24(boleto.inicia), boleto.lugar].filter(Boolean).join(" · ")}</span>
            </span>
            <span style={{ height: 36, padding: "0 14px", borderRadius: 18, background: "#ffffff", color: "#0b0b0b", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center" }}>QR</span>
          </Link>
        )}

        {otras.length > 0 && (
          <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
              <h2 className="titulo-seccion" style={{ fontSize: 22 }}>Más obras</h2>
              <Link to="/obras" style={{ fontSize: 13, fontWeight: 700, color: "#e5445a", padding: "10px 0" }}>Ver todas</Link>
            </div>
            <div style={{ display: "flex", gap: 14, overflowX: "auto", margin: "0 -20px", padding: "0 20px 18px", scrollPaddingInline: 20, scrollSnapType: "x mandatory", scrollbarWidth: "none" }}>
              {otras.map((o) => (
                <Link key={o.id} to={`/obras/${o.id}`} className="presionable" aria-label={o.nombre} style={{ position: "relative", width: 210, height: 290, flexShrink: 0, borderRadius: 26, overflow: "hidden", scrollSnapAlign: "start", background: o.color_fondo ?? "#1b1922", boxShadow: dia ? "0 12px 26px rgba(0,0,0,0.16)" : "0 18px 40px rgba(0,0,0,0.45)" }}>
                  <ArteObra obra={o} uso="tarjeta-celular" />
                  <span style={{ position: "absolute", left: 16, bottom: 16, fontSize: 11, fontWeight: 800, letterSpacing: "0.1em", color: o.color_texto ?? "#ffffff" }}>
                    {ETIQUETA_ESTADO[o.estadoPublico].toUpperCase()}{o.temporada ? ` · ${o.temporada}` : ""}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {academy && (
          <Link to="/academy" className="presionable aparece" style={{ position: "relative", minHeight: 132, borderRadius: 26, overflow: "hidden", padding: "0 20px", display: "flex", alignItems: "center", gap: 16, background: "linear-gradient(120deg, #340feb 0%, #ff2d87 55%, #ff7a1a 100%)", boxShadow: "0 18px 40px rgba(255,45,135,0.25)", color: "#ffffff" }}>
            <span aria-hidden="true" style={{ position: "absolute", right: -40, top: -60, width: 220, height: 220, borderRadius: 110, background: "radial-gradient(circle, rgba(255,255,255,0.28), transparent 70%)" }} />
            <img src="/academy/DARF-Academy-principal-blanco.svg" alt="DARF Academy" style={{ position: "relative", width: 132, flexShrink: 0 }} />
            <span style={{ position: "relative", display: "flex", flexDirection: "column", gap: 6, borderLeft: "1px solid rgba(255,255,255,0.4)", paddingLeft: 16 }}>
              <span style={{ fontSize: 16, fontWeight: 900, lineHeight: 1.15 }}>{ACADEMY.lema}</span>
              <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.85 }}>Talleres de teatro musical</span>
            </span>
          </Link>
        )}

        <button onClick={() => navegar("/fan-zone")} className="presionable" style={{ position: "relative", minHeight: 132, borderRadius: 26, overflow: "hidden", padding: "18px 22px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 14, textAlign: "left", cursor: "pointer", color: "#ffffff", background: "radial-gradient(120% 140% at 0% 0%, #3a2f12 0%, #120f08 55%, #0b0b0b 100%)", border: "1px solid rgba(215,187,95,0.45)", boxShadow: "inset 0 1px 0 rgba(243,227,166,0.25)" }}>
          <span aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg, transparent 35%, rgba(243,227,166,0.12) 50%, transparent 65%)" }} />
          <img src="/marca/fan-zone-oro.svg" alt="DARF Fan Zone" style={{ position: "relative", width: 250, maxWidth: "100%", height: 34, objectFit: "contain", objectPosition: "left center" }} />
          <span style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600, opacity: 0.8 }}>Preventas, videos y tu credencial dorada</span>
            <span style={{ height: 32, padding: "0 14px", borderRadius: 16, background: "linear-gradient(135deg, #f3e3a6, #d7bb5f 50%, #9e7b33)", color: "#1a1206", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", flexShrink: 0 }}>ENTRAR</span>
          </span>
        </button>

        {audicion && audicion.length > 0 && (
          // Lleva a la lista de audiciones; si solo hay una abierta, el texto dice de cuál es.
          <Link to={audicion.length === 1 ? `/audiciones/${audicion[0].id}` : "/audiciones"} className="tarjeta presionable" style={{ borderRadius: 22, padding: 16, display: "flex", alignItems: "center", gap: 14, color: "var(--texto)" }}>
            <span className="ico-color" style={{ width: 44, height: 44, borderRadius: 14, background: "#7b2fbe" }}><Icono nombre="microfono" tamano={22} /></span>
            <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 15, fontWeight: 800 }}>{audicion.length === 1 ? "Audiciones abiertas" : `${audicion.length} audiciones abiertas`}</span>
              <span style={{ fontSize: 12, opacity: 0.75, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {audicion.length === 1
                  ? `${audicion[0].productions?.nombre ?? audicion[0].titulo}${audicion[0].inscripcion_cierra ? ` · cierra el ${new Date(audicion[0].inscripcion_cierra).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "America/Mexico_City" })}` : ""}`
                  : audicion.map((a) => a.productions?.nombre ?? a.titulo).join(" · ")}
              </span>
            </span>
            <Icono nombre="derecha" tamano={18} grosor={2} />
          </Link>
        )}
      </div>
    </main>
  );
}
