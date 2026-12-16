import { Volver } from "~/componentes/Volver";
import { Link, Navigate } from "react-router";
import { ACADEMY, GRUPOS_ACADEMY, academyDestacada, grupoAcademy } from "@/lib/academy-rules";
import { ETIQUETA_ESTADO } from "@/lib/home-rules";
import { ArteObra } from "~/componentes/ArteObra";
import { Icono } from "~/componentes/Icono";
import { useApariencia } from "~/lib/apariencia";
import { audicionesDe, useAcademy, type CredencialAcademy } from "~/lib/academy";
import { leerCartelera, type ObraPublica } from "~/lib/datos";
import { useCarga } from "~/lib/usar";

// DARF Academy (0187–0189) en la app: la casa "de día" de DARF. Mismo contenido que /academy de la web: lema,
// grupos Young y Adult, la obra destacada en grande y los demás talleres, cada uno con su audición abierta.
// Colores del kit de Academy (lib/academy-rules.ts): hueso de día, sala de noche.

export function useColoresAcademy() {
  const { modo } = useApariencia();
  const noche = modo !== "dia";
  return { noche, fondo: noche ? ACADEMY.sala : ACADEMY.hueso, texto: noche ? ACADEMY.hueso : ACADEMY.sala, suave: noche ? "#b9b2c6" : "#4a4357", tarjeta: noche ? "#17131f" : "#ffffff" };
}

export function CintaGrupo({ grupo, giro = -2 }: { grupo: "young" | "adult"; giro?: number }) {
  const g = GRUPOS_ACADEMY[grupo];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", padding: "6px 12px", borderRadius: 8, background: g.fondo, color: g.texto, fontSize: 11, fontWeight: 900, letterSpacing: "0.06em", textTransform: "uppercase", transform: `rotate(${giro}deg)` }}>
      {g.label} · {g.edades}
    </span>
  );
}

export function Academy() {
  const { visible, config } = useAcademy();
  const c = useColoresAcademy();
  const { datos, cargando } = useCarga(async () => {
    const cartelera = await leerCartelera();
    const vigentes = cartelera.academy.filter((o) => o.estadoPublico !== "archivo");
    return { vigentes, audiciones: await audicionesDe(vigentes.map((o) => o.id)) };
  }, []);
  if (config && !visible) return <Navigate to="/" replace />;

  const destacada = datos ? academyDestacada(datos.vigentes, config?.destacada ?? null) : null;
  const otros = (datos?.vigentes ?? []).filter((o) => o !== destacada);

  return (
    <main className="pantalla sin-barra" style={{ background: c.fondo, color: c.texto }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto", height: 420, background: `radial-gradient(120% 80% at 10% 0%, ${ACADEMY.indigo}55, transparent 60%), radial-gradient(90% 70% at 100% 10%, ${ACADEMY.pulso}44, transparent 60%)`, pointerEvents: "none" }} />
      <div className="contenido" style={{ gap: 22 }}>
        <Volver a="/" className="circulo" etiqueta="Volver" style={{ background: c.tarjeta, borderColor: "transparent", color: c.texto }} />

        <header className="aparece" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <img src={c.noche ? "/academy/DARF-Academy-principal-color-fondo-oscuro.svg" : "/academy/DARF-Academy-principal-color-fondo-claro.svg"} alt="DARF Academy" style={{ width: "min(280px, 78%)" }} />
          <h1 style={{ margin: 0, fontSize: 38, lineHeight: 1.02, fontWeight: 900, letterSpacing: "-0.03em" }}>{ACADEMY.lema}</h1>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: c.suave }}>
            Talleres de teatro musical de DARF: canto, baile y actuación en ensayos de sábado, con una obra completa al final. Para entrar a un taller hay audición.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", paddingTop: 4 }}>
            <CintaGrupo grupo="young" /><CintaGrupo grupo="adult" giro={2} />
          </div>
        </header>

        {cargando && <div className="esqueleto" style={{ height: 300, borderRadius: 26 }} />}
        {destacada && <Destacada o={destacada} audicion={datos!.audiciones.get(destacada.id) ?? null} />}

        {otros.length > 0 && (
          <section className="aparece" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 className="titulo-seccion" style={{ fontSize: 22 }}>{destacada ? "Más talleres" : "Talleres"}</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
              {otros.map((o) => {
                const g = grupoAcademy(o);
                const aud = datos!.audiciones.get(o.id);
                return (
                  <Link key={o.id} to={`/academy/${o.id}`} className="presionable" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ position: "relative", aspectRatio: "3 / 4", borderRadius: 20, overflow: "hidden", background: o.color_fondo ?? ACADEMY.sala }}>
                      <ArteObra obra={o} uso="tarjeta-celular" sello={false} />
                      {g && <span style={{ position: "absolute", left: 10, top: 10 }}><CintaGrupo grupo={g} /></span>}
                    </div>
                    <span style={{ fontSize: 14, fontWeight: 800 }}>{o.nombre}</span>
                    <span style={{ fontSize: 12, marginTop: -6, color: aud ? ACADEMY.pulso : c.suave, fontWeight: aud ? 800 : 500 }}>{aud ? "Audición abierta" : ETIQUETA_ESTADO[o.estadoPublico]}</span>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
        {datos && !destacada && !otros.length && <p style={{ color: c.suave }}>Pronto anunciamos los próximos talleres.</p>}
      </div>
    </main>
  );
}

function Destacada({ o, audicion }: { o: ObraPublica; audicion: { id: string; titulo: string } | null }) {
  const g = grupoAcademy(o);
  return (
    <section className="aparece" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <Link to={`/academy/${o.id}`} className="presionable" style={{ position: "relative", height: 420, borderRadius: 28, overflow: "hidden", display: "block", color: "#ffffff", background: o.color_fondo ?? ACADEMY.sala, boxShadow: "0 24px 60px rgba(52,15,235,0.25)" }}>
        <ArteObra obra={o} uso="destacada-celular" sello={false} />
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, transparent 55%, ${o.color_fondo ?? "#000000"} 100%)` }} />
        {g && <span style={{ position: "absolute", top: 16, left: 16 }}><CintaGrupo grupo={g} /></span>}
        <div style={{ position: "absolute", left: 18, right: 18, bottom: 18, display: "flex", flexDirection: "column", gap: 6, color: o.color_texto ?? "#ffffff" }}>
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", opacity: 0.85 }}>{ETIQUETA_ESTADO[o.estadoPublico]}{o.temporada ? ` · ${o.temporada}` : ""}</span>
          <span style={{ fontSize: 30, lineHeight: 1, fontWeight: 900, textTransform: "uppercase" }}>{o.nombre}</span>
          {o.venue && <span style={{ fontSize: 13, opacity: 0.85 }}>{o.venue}</span>}
        </div>
      </Link>
      {audicion && (
        <Link to={`/audiciones/${audicion.id}`} className="boton presionable" style={{ background: ACADEMY.luz, color: "#ffffff" }}>
          <Icono nombre="microfono" tamano={18} color="#ffffff" />Audición abierta · Inscríbete
        </Link>
      )}
    </section>
  );
}

/** Credencial de alumno (0190): degradado de Academy con logo y foto arriba; nombre, taller, código y el QR personal abajo. */
export function TarjetaAcademy({ c, nombre, foto, qr }: { c: CredencialAcademy; nombre: string; foto: string | null; qr: string }) {
  const g = c.grupo === "young" || c.grupo === "adult" ? c.grupo : null;
  return (
    <div style={{ width: 300, borderRadius: 26, overflow: "hidden", boxShadow: "0 24px 60px rgba(0,0,0,0.45)", background: ACADEMY.hueso, color: ACADEMY.sala }}>
      <div style={{ position: "relative", height: 150, background: ACADEMY.luz, display: "flex", alignItems: "flex-end", justifyContent: "space-between", padding: 18 }}>
        <img src="/academy/DARF-Academy-principal-blanco.svg" alt="DARF Academy" style={{ width: 130 }} />
        <span style={{ width: 84, height: 84, borderRadius: 42, overflow: "hidden", border: "3px solid #ffffff", background: "rgba(255,255,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center", color: "#ffffff", fontSize: 30, fontWeight: 900 }}>
          {foto ? <img src={foto} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : nombre.slice(0, 1)}
        </span>
      </div>
      <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 6 }}>
        <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: ACADEMY.pulso }}>Credencial de alumno · {c.anio}</span>
        <span style={{ fontSize: 20, fontWeight: 900, lineHeight: 1.15 }}>{nombre}</span>
        <span style={{ fontSize: 13, color: "#4a4357" }}>Taller de teatro musical · {c.obra}</span>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10, marginTop: 8 }}>
          <span style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {g && <CintaGrupo grupo={g} />}
            <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.08em" }}>{c.codigo}</span>
          </span>
          <img src={qr} alt={`Código QR de ${nombre}`} style={{ width: 110, height: 110, imageRendering: "pixelated", borderRadius: 8, background: "#ffffff" }} />
        </div>
      </div>
    </div>
  );
}
