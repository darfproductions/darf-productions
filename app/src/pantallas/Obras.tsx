import { useState } from "react";
import { Link } from "react-router";
import { agrupar, ETIQUETA_ESTADO } from "@/lib/home-rules";
import { ACADEMY, esDeAcademy } from "@/lib/academy-rules";
import { SelloAcademy } from "~/componentes/SelloAcademy";
import { useAcademy } from "~/lib/academy";
import { ArteObra } from "~/componentes/ArteObra";
import { Icono } from "~/componentes/Icono";
import { imagen, leerCartelera, poster, type ObraPublica } from "~/lib/datos";
import { dinero } from "~/lib/formato";
import { textoSobre } from "~/lib/tema";
import { useCarga } from "~/lib/usar";

// Cartelera (diseño "Escenario vivo"): filtro de vidrio, las obras vivas en tarjeta grande con su precio y el archivo
// en cuadrícula, cada obra un capítulo.

type Filtro = "todas" | "venta" | "pronto" | "archivo";
const FILTROS: { id: Filtro; texto: string }[] = [
  { id: "todas", texto: "Todas" }, { id: "venta", texto: "En venta" }, { id: "pronto", texto: "Pronto" }, { id: "archivo", texto: "Archivo" },
];

export function Obras() {
  const { datos, error, cargando } = useCarga(leerCartelera, []);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const { visible: academy } = useAcademy();
  const g = datos ? agrupar(datos.obras) : null;
  const vivas = !g ? [] : filtro === "todas" ? [...g.cartelera, ...g.proximamente] : filtro === "venta" ? g.cartelera.filter((o) => o.on_sale) : filtro === "pronto" ? g.proximamente : [];
  const archivo = !g || filtro === "venta" || filtro === "pronto" ? [] : g.archivo;

  return (
    <main className="pantalla" style={{ background: "#0b0b0b", color: "#ffffff" }}>
      <div aria-hidden="true" style={{ position: "absolute", left: -120, top: -120, width: 520, height: 520, borderRadius: "50%", background: "radial-gradient(circle, rgba(123,47,190,0.4), transparent 70%)", pointerEvents: "none" }} />
      <div aria-hidden="true" style={{ position: "absolute", right: -160, top: 120, width: 420, height: 420, borderRadius: "50%", background: "radial-gradient(circle, rgba(229,68,90,0.28), transparent 70%)", pointerEvents: "none" }} />
      <div className="contenido" style={{ gap: 20 }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.18em", color: "#e5445a" }}>DARF PRODUCTIONS</span>
            <h1 className="titulo-grande" style={{ fontSize: 38, lineHeight: 1 }}>Cartelera</h1>
          </div>
          <Link to="/buscar" className="circulo vidrio" aria-label="Buscar" style={{ color: "#ffffff" }}><Icono nombre="buscar" tamano={20} /></Link>
        </div>

        <div role="tablist" aria-label="Filtro" className="segmentos" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
          {FILTROS.map((f) => <button key={f.id} role="tab" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.texto}</button>)}
        </div>

        {cargando && [0, 1].map((i) => <div key={i} className="esqueleto" style={{ height: 430, borderRadius: 30 }} />)}
        {error && <p className="aviso error" style={{ margin: 0 }}>No pudimos cargar las obras. Revisa tu conexión e intenta de nuevo.</p>}
        {g && !vivas.length && !archivo.length && <p className="aviso" style={{ margin: 0 }}>Por ahora no hay obras aquí. Pronto anunciamos la siguiente.</p>}

        {vivas.map((o) => <ObraGrande key={o.id} o={o} />)}

        {archivo.length > 0 && (
          <>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", paddingTop: 6 }}>
              <h2 className="titulo-seccion" style={{ fontSize: 22 }}>Archivo</h2>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#999999" }}>Cada obra, un capítulo</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
              {archivo.map((o) => (
                <Link key={o.id} to={`/obras/${o.id}`} className="presionable" aria-label={o.nombre} style={{ position: "relative", height: 240, borderRadius: 24, overflow: "hidden", background: o.color_fondo ?? "#1b1922" }}>
                  <ArteObra obra={o} uso="tarjeta-celular" />
                  {o.temporada && <span style={{ position: "absolute", left: 14, bottom: 14, fontSize: 11, fontWeight: 800, letterSpacing: "0.08em", color: o.color_texto ?? "#ffffff" }}>{o.temporada}</span>}
                </Link>
              ))}
            </div>
          </>
        )}

        {academy && filtro === "todas" && (
          <Link to="/academy" className="presionable" style={{ position: "relative", minHeight: 210, borderRadius: 26, overflow: "hidden", padding: 20, display: "flex", flexDirection: "column", justifyContent: "flex-end", gap: 12, background: "linear-gradient(135deg, #340feb, #ff2d87 55%, #ff7a1a)", color: "#ffffff" }}>
            <img src="/academy/DARF-Academy-principal-blanco.svg" alt="DARF Academy" style={{ width: 150, marginBottom: 4 }} />
            <span style={{ fontSize: 20, fontWeight: 900, letterSpacing: "-0.02em" }}>Talleres de teatro musical</span>
            <span style={{ display: "flex", gap: 8 }}>
              <span style={{ padding: "6px 12px", borderRadius: 8, background: "#ff7a1a", color: "#0b0910", fontSize: 11, fontWeight: 900, transform: "rotate(-2deg)" }}>YOUNG · 6 A 17</span>
              <span style={{ padding: "6px 12px", borderRadius: 8, background: "#340feb", color: "#ffffff", fontSize: 11, fontWeight: 900, transform: "rotate(2deg)" }}>ADULT · 18+</span>
            </span>
            <span className="sr-only">{ACADEMY.lema}</span>
          </Link>
        )}
      </div>
    </main>
  );
}

/** Tarjeta grande de una obra en cartelera o próximamente: imagen, logo, datos, precio desde y botón. */
function ObraGrande({ o }: { o: ObraPublica }) {
  const fondo = o.color_fondo ?? "#0c1830";
  const acento = o.color_acento ?? "#d7a312";
  const foto = imagen(o.ambiente_path) ?? poster(o, "tarjeta-celular");
  const logo = imagen(o.logo_path);
  const venta = o.on_sale && o.estadoPublico === "cartelera";
  return (
    <Link to={`/obras/${o.id}`} className="presionable" style={{ position: "relative", height: 430, borderRadius: 30, overflow: "hidden", background: fondo, color: o.color_texto ?? "#ffffff", boxShadow: `0 24px 60px color-mix(in srgb, ${fondo} 80%, transparent)` }}>
      {foto && <img src={foto} alt="" loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />}
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, transparent 30%, color-mix(in srgb, ${fondo} 96%, transparent) 85%)` }} />
      {esDeAcademy(o) && <SelloAcademy style={{ top: 16, left: 16 }} />}
      <span className="pildora vidrio-pildora" style={{ position: "absolute", top: 16, ...(esDeAcademy(o) ? { right: 16 } : { left: 16 }), padding: "8px 14px", fontSize: 11, letterSpacing: "0.08em", color: "#ffffff" }}>{ETIQUETA_ESTADO[o.estadoPublico].toUpperCase()}</span>
      <div style={{ position: "absolute", left: 20, right: 20, bottom: 20, display: "flex", flexDirection: "column", gap: 10 }}>
        {logo
          ? <img src={logo} alt={o.nombre} style={{ width: 220, maxWidth: "100%", height: 96, objectFit: "contain", objectPosition: "left center", filter: "drop-shadow(0 6px 18px rgba(0,0,0,0.45))" }} />
          : <span style={{ fontSize: 26, fontWeight: 900, textTransform: "uppercase" }}>{o.nombre}</span>}
        <span style={{ fontSize: 13, opacity: 0.85 }}>{[o.temporada, o.venue].filter(Boolean).join(" · ") || "Detalles por anunciar"}</span>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          {o.price > 0 && o.mostrar_precios !== false
            ? <span style={{ display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.7 }}>Desde</span>
                <span style={{ fontSize: 22, fontWeight: 900, color: acento }}>{dinero(o.price)}</span>
              </span>
            : <span />}
          <span style={{ height: 46, padding: "0 20px", borderRadius: 23, background: acento, color: textoSobre(acento), fontSize: 12, fontWeight: 800, letterSpacing: "0.08em", display: "flex", alignItems: "center" }}>{venta ? "BOLETOS" : "VER OBRA"}</span>
        </div>
      </div>
    </Link>
  );
}
