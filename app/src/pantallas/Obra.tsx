import { Volver } from "~/componentes/Volver";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { esDeAcademy, grupoAcademy, mostrarPresentadoPor } from "@/lib/academy-rules";
import { useAcademy } from "~/lib/academy";
import { CintaGrupo } from "~/pantallas/Academy";
import { Share } from "@capacitor/share";
import { Capacitor } from "@capacitor/core";
import { Icono } from "~/componentes/Icono";
import { VideoYoutube } from "~/componentes/VideoYoutube";
import { useApariencia } from "~/lib/apariencia";
import { leerContenido, type Contenido } from "~/lib/contenido";
import { funcionPasada, imagen, leerObra, poster, type Funcion } from "~/lib/datos";
import { env } from "~/lib/env";
import { dinero, fechaLarga, hora, partesFecha } from "~/lib/formato";
import { paletaObra, variables } from "~/lib/tema";
import { abrir, useCarga } from "~/lib/usar";
import { textoVenta } from "~/lib/venta-texto";
import { SelloAcademy } from "~/componentes/SelloAcademy";
import { elegir } from "@/lib/poster";
import { aHex, useVidrio } from "~/lib/vidrio";
import { inscripcionAbierta } from "@/lib/audition-rules";
import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";
import { recordarRegreso } from "./Acceso";

// Página de una obra con SUS colores (el kit de la obra en su modo y la versión aclarada u oscurecida en el otro) y
// el mismo contenido que la página de la web: funciones y precios, historia, ficha, canciones, elenco, equipos,
// galería, videos y agradecimientos. Cada sección aparece solo si la obra la tiene.

/** El botón grande de compra, abajo. En iOS 26 es un botón de vidrio nativo teñido con el color de la obra. */
// "30 de Junio de 2025" → "30 de junio de 2025": en español los meses van en minúscula.
const minusculaMes = (t: string) => t.replace(/\b(de|del) (Enero|Febrero|Marzo|Abril|Mayo|Junio|Julio|Agosto|Septiembre|Octubre|Noviembre|Diciembre)\b/g, (_, d: string, m: string) => `${d} ${m.toLowerCase()}`);

const SUBE_POSTER = 56;

/**
 * Sin boletos a la venta: si la obra tiene audiciones abiertas, "Inscribirme" lleva a la audición; si no,
 * "Avísame cuando haya fechas" (se activa y desactiva; llega una notificación cuando se anuncien).
 */
function PieSinVenta({ obraId }: { obraId: string }) {
  const navegar = useNavigate();
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? null;
  const { datos: aud } = useCarga(async () => {
    const { data } = await supabase.from("auditions").select("id, titulo, estado, inscripcion_cierra")
      .eq("production_id", obraId).eq("estado", "abierta").eq("visibilidad", "publica").eq("permanente", false).order("created_at", { ascending: false });
    return ((data ?? []) as { id: string; titulo: string; estado: string; inscripcion_cierra: string | null }[]).filter((a) => inscripcionAbierta(a));
  }, [obraId]);
  const [aviso, setAviso] = useState<boolean | null>(null);
  const [falla, setFalla] = useState(false);
  useEffect(() => {
    if (!uid) { setAviso(false); return; }
    void supabase.from("obra_avisos").select("production_id").eq("production_id", obraId).eq("user_id", uid).maybeSingle()
      .then(({ data, error }) => { setAviso(!error && !!data); });
  }, [obraId, uid]);
  if (aud === null || aud === undefined) return null;
  if (aud.length) {
    const a = aud[0];
    const cierra = a.inscripcion_cierra ? `Inscripción hasta el ${fechaLarga(a.inscripcion_cierra)}` : "Audiciones abiertas";
    return <BotonCompra texto="Inscribirme" detalle={aud.length > 1 ? `${aud.length} audiciones abiertas` : cierra} onClick={() => navegar(aud.length > 1 ? "/audiciones" : `/audiciones/${a.id}`)} />;
  }
  const alternar = async () => {
    if (!uid) { recordarRegreso(`/obras/${obraId}`); navegar("/acceso"); return; }
    const { data, error } = await supabase.rpc("obra_aviso_alternar", { pid: obraId });
    if (error) { setFalla(true); return; }
    setFalla(false);
    setAviso(!!data);
    void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  };
  return (
    <BotonCompra texto={aviso ? "Te avisaremos" : "Avísame cuando haya fechas"}
      detalle={falla ? "No se pudo guardar. Intenta de nuevo." : aviso ? "Toca para dejar de recibir el aviso" : "Te llega una notificación cuando se anuncien"}
      onClick={() => void alternar()} />
  );
}

function BotonCompra({ texto, detalle, onClick }: { texto: string; detalle: string | null; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [tinte, setTinte] = useState<string | undefined>();
  useEffect(() => { if (ref.current) setTinte(aHex(getComputedStyle(ref.current).getPropertyValue("--acento"))); }, []);
  useVidrio(ref, { id: "compra", tipo: "pildora", texto, detalle: detalle ?? undefined, tinte }, onClick);
  return (
    <button ref={ref} className="pie solo boton principal" onClick={onClick} aria-label={texto}>
      <span style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 1 }}>
        <span style={{ fontSize: 15, fontWeight: 900, letterSpacing: "0.02em" }}>{texto}</span>
        {detalle && <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.8, textTransform: "none", letterSpacing: 0 }}>{detalle}</span>}
      </span>
    </button>
  );
}

export function Obra() {
  const navegar = useNavigate();
  // Al bajar, una franja con el color de la obra tapa la barra de estado (la navegación de secciones se pega debajo).
  const [bajo, setBajo] = useState(false);
  // Parallax del póster: se mueve directo en el DOM para no volver a pintar toda la página en cada cuadro del scroll.
  const fotoHero = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const ver = () => {
      setBajo(window.scrollY > 300);
      const y = Math.max(0, Math.min(window.scrollY, 600));
      if (fotoHero.current) fotoHero.current.style.transform = `translateY(${y * 0.35 - SUBE_POSTER}px) scale(1.08)`;
    };
    window.addEventListener("scroll", ver, { passive: true });
    return () => window.removeEventListener("scroll", ver);
  }, []);
  const { id = "" } = useParams();
  const { modo } = useApariencia();
  const { datos, error, cargando } = useCarga(() => Promise.all([leerObra(id), leerContenido(id)]), [id]);
  const detalle = datos?.[0] ?? null;
  const c = datos?.[1] ?? null;
  const paleta = useMemo(() => (detalle ? paletaObra(detalle.obra, modo) : null), [detalle, modo]);
  const vendibles = useMemo(() => (detalle?.funciones ?? []).filter((f) => f.on_sale && f.starts_at && !funcionPasada(f.starts_at)), [detalle]);
  const [elegida, setElegida] = useState<string | null>(null);
  useEffect(() => setElegida(vendibles[0]?.id ?? null), [vendibles]);

  // El fondo de toda la pantalla (también detrás de la barra del sistema) toma el color de la obra.
  useEffect(() => {
    if (!paleta) return;
    const antes = document.body.style.background;
    document.body.style.background = paleta.fondo;
    return () => { document.body.style.background = antes; };
  }, [paleta]);

  useEffect(() => {
    if (!cargando && window.location.hash === "#funciones") setTimeout(() => document.getElementById("funciones")?.scrollIntoView({ behavior: "smooth", block: "start" }), 250);
  }, [cargando]);

  if (cargando) return <main className="pantalla"><div className="esqueleto" style={{ height: 420, margin: "0 -20px", borderRadius: 0 }} /></main>;
  if (error || !detalle || !c) {
    return (
      <main className="pantalla">
        <Volver a="/obras" className="circulo" etiqueta="Volver" />
        <p className="aviso error" style={{ marginTop: 16 }}>{error ? "No pudimos cargar la obra. Revisa tu conexión." : "Esta obra no está disponible."}</p>
      </main>
    );
  }

  const { obra, zonas } = detalle;
  // Como la web en el celular: la versión vertical limpia del póster; si no hay, la destacada o el ambiente.
  const hero = poster(obra, "voy") ?? poster(obra, "destacada-celular");
  // Con póster: encabezado alto y la imagen un poco más arriba (su centro quedaba bajo el logo). Sin póster: encabezado
  // compacto con el sello, el logo grande al centro y la información.
  const conPoster = !!(elegir(obra, "voy") ?? elegir(obra, "destacada-celular"));
  const logo = imagen(obra.logo_path);
  const funcion = vendibles.find((f) => f.id === elegida) ?? null;
  const desde = zonas.length ? Math.min(...zonas.map((z) => z.price)) : 0;
  const lugar = funcion?.venue ?? obra.venue;
  const mostrarPrecios = obra.mostrar_precios !== false && zonas.length > 0;


  const compartir = async () => {
    const url = `${env.siteUrl}/producciones/${obra.id}`;
    if (Capacitor.isNativePlatform() || (await Share.canShare()).value) await Share.share({ title: obra.nombre, text: obra.frase ?? obra.nombre, url }).catch(() => {});
    else await navigator.clipboard?.writeText(url);
  };
  const destino = c.logistica?.maps_url ?? (c.logistica?.direccion ?? lugar ? `https://maps.google.com/?q=${encodeURIComponent((c.logistica?.direccion ?? lugar) + ", Querétaro")}` : null);
  const comoLlegar = () => destino && abrir(destino);
  const comprar = () => {
    if (obra.modo_venta === "whatsapp" && env.whatsapp) {
      const texto = `Hola, quiero informes de ${obra.nombre}${funcion?.starts_at ? ` (${fechaLarga(funcion.starts_at)})` : ""}.`;
      return abrir(`https://wa.me/${env.whatsapp}?text=${encodeURIComponent(texto)}`);
    }
    if (funcion) navegar(`/comprar/${funcion.id}`);
  };
  const tv = textoVenta(obra.modo_venta);
  const elenco = c.reparto.length > 0 || c.ensamble.length > 0;
  const ir = (sid: string) => document.getElementById(sid)?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <main className={`pantalla completa sin-barra${esDeAcademy(obra) ? " de-academy" : ""}`} style={paleta ? (variables(paleta) as React.CSSProperties) : undefined}>
      <div aria-hidden="true" className="barra-estado" style={{ zIndex: 16, transition: "opacity .2s", opacity: bajo ? 1 : 0 }} />
      <section style={{ position: "relative", overflow: "hidden", background: obra.color_fondo ?? "#0b0b0b",
        ...(conPoster ? { height: "calc(540px + var(--arriba))" } : { paddingTop: `calc(var(--arriba) + ${esDeAcademy(obra) ? 128 : 66}px)`, paddingBottom: 18 }) }}>
        {hero && <img ref={fotoHero} src={hero} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center top", transform: `translateY(${conPoster ? -SUBE_POSTER : 0}px) scale(1.08)`, willChange: "transform" }} />}
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, color-mix(in srgb, var(--fondo) 50%, transparent) 0%, transparent 25%, color-mix(in srgb, var(--fondo) 20%, transparent) 55%, var(--fondo) 100%)" }} />
        <div style={{ position: "absolute", top: "calc(var(--arriba) + 12px)", left: 20, right: 20, display: "flex", justifyContent: "space-between" }}>
          <Volver a="/obras" className="circulo vidrio" etiqueta="Volver" />
          <button className="circulo vidrio" onClick={compartir} aria-label="Compartir"><Icono nombre="compartir" tamano={20} /></button>
        </div>
        {esDeAcademy(obra) && <SelloAcademy grande style={{ top: "calc(var(--arriba) + 72px)", left: 20 }} />}
        <div style={{ ...(conPoster ? { position: "absolute", left: 20, right: 20, bottom: 18 } : { position: "relative", margin: "0 20px" }), display: "flex", flexDirection: "column", alignItems: "center", gap: 12, textAlign: "center" }}>
          {logo
            ? <img src={logo} alt={obra.nombre} style={{ width: conPoster ? 300 : 360, maxWidth: conPoster ? "88%" : "100%", height: conPoster ? 140 : 210, objectFit: "contain", filter: "drop-shadow(0 6px 18px color-mix(in srgb, var(--texto) 22%, transparent))" }} />
            : <h1 className="titulo-grande" style={{ textTransform: "uppercase" }}>{obra.nombre}</h1>}
          {logo && <h1 className="oculto">{obra.nombre}</h1>}
          {obra.frase && <p style={{ margin: 0, fontSize: 15, fontWeight: 600, lineHeight: 1.5, opacity: 0.92 }}>{obra.frase}</p>}
        </div>
      </section>

      <div className="contenido" style={{ padding: "6px 20px 0", gap: 14 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
          {obra.temporada && <span className="pildora" style={{ padding: "8px 14px", background: "var(--acento)", color: "var(--sobre-acento, var(--sobre-boton))", letterSpacing: "0.06em" }}>TEMPORADA {obra.temporada}</span>}
          {lugar && <span className="pildora vidrio-pildora" style={{ padding: "8px 14px", color: "var(--texto)", textTransform: "none", letterSpacing: 0 }}>{lugar}</span>}
        </div>
        {esDeAcademy(obra) && <ExtraAcademy obra={obra} />}
      </div>

      <div className="contenido" style={{ padding: "0 20px", gap: 30, marginTop: 24 }}>
        {vendibles.length > 0 && (
          <section id="funciones" style={{ display: "flex", flexDirection: "column", gap: 12, scrollMarginTop: "calc(var(--arriba) + 20px)" }}>
            <h2 className="titulo-seccion">Funciones</h2>
            <div role="radiogroup" aria-label="Funciones" style={{ display: "flex", gap: 10, overflowX: "auto", margin: "0 -20px", padding: "0 20px 6px", scrollbarWidth: "none" }}>
              {vendibles.map((f) => <ChipFuncion key={f.id} f={f} elegida={f.id === elegida} elegir={() => setElegida(f.id)} />)}
            </div>
          </section>
        )}

        {mostrarPrecios && (
          <section id={vendibles.length ? "zonas" : "funciones"} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h2 className="titulo-seccion">Zonas</h2>
            <div className="grupo">
              {zonas.map((z, i) => (
                <div key={z.nombre} style={{ minHeight: 54, padding: "0 16px", display: "flex", alignItems: "center", gap: 12, borderTop: i ? "1px solid var(--vidrio-borde)" : "none" }}>
                  <span style={{ width: 12, height: 12, borderRadius: 6, background: z.color ?? "var(--acento)" }} />
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 700 }}>{z.nombre}</span>
                  <span style={{ fontSize: 15, fontWeight: 900 }}>{dinero(z.price)}</span>
                </div>
              ))}
            </div>
            {c.logistica?.indicaciones && <p className="suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>{c.logistica.indicaciones}</p>}
          </section>
        )}

        {c.sinopsis.length > 0 && (
          <Bloque id="historia" etiqueta="Sinopsis" titulo="La historia">
            {c.sinopsis.map((t, i) => <p key={i} style={{ margin: 0, fontSize: 15, lineHeight: 1.7 }}>{t}</p>)}
          </Bloque>
        )}

        {(() => {
          // Atajos a las secciones que tiene esta obra (y cómo llegar). En filas de hasta 3.
          const atajos = [
            elenco && <button key="e" className="boton tarjeta azulejo" onClick={() => ir("elenco")}><Icono nombre="equipo" tamano={22} />Elenco</button>,
            c.actos.length > 0 && <button key="c" className="boton tarjeta azulejo" onClick={() => ir("canciones")}><Icono nombre="musica" tamano={22} />Canciones</button>,
            c.galeria.length > 0 && <button key="g" className="boton tarjeta azulejo" onClick={() => ir("galeria")}><Icono nombre="foto" tamano={22} />Galería</button>,
            c.videos.length > 0 && <button key="v" className="boton tarjeta azulejo" onClick={() => ir("videos")}><Icono nombre="play" tamano={22} />Videos</button>,
            destino && <button key="m" className="boton tarjeta azulejo" onClick={comoLlegar}><Icono nombre="mapa" tamano={22} />Cómo llegar</button>,
          ].filter(Boolean);
          if (!atajos.length) return null;
          const cols = atajos.length === 4 ? 2 : Math.min(3, atajos.length);
          return <div style={{ display: "grid", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: 10 }}>{atajos}</div>;
        })()}

        {c.ficha.length > 0 && (
          <Bloque id="ficha" etiqueta="Ficha" titulo="Datos de la obra">
            <dl className="tarjeta" style={{ margin: 0, padding: "4px 16px", background: "var(--superficie)", borderColor: "var(--linea)" }}>
              {c.ficha.map((f, i) => (
                <div key={f.etiqueta + i} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "12px 0", borderBottom: i < c.ficha.length - 1 ? "1px solid var(--linea)" : "none" }}>
                  <dt className="suave" style={{ fontSize: 13, fontWeight: 600 }}>{f.etiqueta}</dt>
                  <dd style={{ margin: 0, fontSize: 14, fontWeight: 700, textAlign: "right" }}>{minusculaMes(f.valor)}</dd>
                </div>
              ))}
            </dl>
          </Bloque>
        )}

        {c.actos.length > 0 && (
          <Bloque id="canciones" etiqueta="Repertorio" titulo="Canciones">
            {c.actos.map((a, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {a.nombre && <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "var(--acento)" }}>{a.nombre}</h3>}
                <ol style={{ margin: 0, paddingLeft: 22, display: "flex", flexDirection: "column", gap: 4, fontSize: 14, lineHeight: 1.5 }}>
                  {a.canciones.map((t, j) => <li key={j}>{t}</li>)}
                </ol>
              </div>
            ))}
          </Bloque>
        )}

        {(c.reparto.length > 0 || c.ensamble.length > 0) && (
          <Bloque id="elenco" etiqueta="En escena · Jóvenes para jóvenes" titulo="Elenco">
            {c.reparto.length > 0 && (
              <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
                {c.reparto.map((r, i) => (
                  <li key={i}>
                    <ConPerfil slug={r.slug} estilo={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <Retrato foto={r.foto} nombre={r.persona} alto={200} />
                      <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--acento)" }}>{r.personaje}</span>
                      <span style={{ fontSize: 14, fontWeight: 800, marginTop: -4 }}>{r.persona}{r.slug ? " ›" : ""}</span>
                    </ConPerfil>
                  </li>
                ))}
              </ul>
            )}
            {c.ensamble.length > 0 && (
              <>
                <h3 style={{ margin: "6px 0 0", fontSize: 14, fontWeight: 800 }}>Ensamble</h3>
                <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {c.ensamble.map((e, i) => (
                    <li key={i}>
                      <ConPerfil slug={e.slug} estilo={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 12px 4px 4px", borderRadius: 22, background: "var(--superficie)", border: "1px solid var(--linea)", fontSize: 13, fontWeight: 600 }}>
                        <Retrato foto={e.foto} nombre={e.persona} alto={32} redondo />{e.persona}
                      </ConPerfil>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Bloque>
        )}

        {c.equipos.length > 0 && (
          <Bloque id="equipos" etiqueta="Detrás de la obra" titulo="Equipos">
            {c.equipos.map((g) => (
              <div key={g.titulo} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "var(--acento)" }}>{g.titulo}</h3>
                <ul style={{ margin: 0, padding: 0, listStyle: "none" }}>
                  {g.personas.map((p, i) => (
                    <li key={i} style={{ borderBottom: "1px solid var(--linea)" }}>
                      <ConPerfil slug={p.slug} estilo={{ display: "flex", alignItems: "center", gap: 12, padding: "8px 0" }}>
                        <Retrato foto={p.foto} nombre={p.persona} alto={40} redondo />
                        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                          <span style={{ fontSize: 14, fontWeight: 700 }}>{p.persona}</span>
                          {p.rol && <span className="suave" style={{ fontSize: 12 }}>{p.rol}</span>}
                        </div>
                        {p.slug && <Icono nombre="derecha" tamano={16} color="var(--suave)" grosor={2} />}
                      </ConPerfil>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </Bloque>
        )}

        {c.galeria.length > 0 && (
          <Bloque id="galeria" etiqueta="Así se vivió" titulo="Galería">
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gridAutoRows: 150, gap: 8 }}>
              {c.galeria.map((url, i) => (
                <li key={url} style={{ overflow: "hidden", borderRadius: 16, gridColumn: i === 0 ? "span 2" : undefined, gridRow: i === 0 ? "span 2" : undefined }}>
                  <img src={url} alt={`${obra.nombre}: foto ${i + 1} de ${c.galeria.length}`} loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </li>
              ))}
            </ul>
          </Bloque>
        )}

        {c.videos.length > 0 && (
          <Bloque id="videos" etiqueta="Mira" titulo="Videos">
            {c.videos.map((v) => <Video key={v.youtube} v={v} />)}
          </Bloque>
        )}

        {c.agradecimientos.length > 0 && (
          <Bloque id="gracias" etiqueta="Gracias" titulo="Agradecimientos">
            <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 4, fontSize: 14, lineHeight: 1.6 }}>{c.agradecimientos.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </Bloque>
        )}
      </div>

      {obra.concluded ? (
        <div className="pie" style={{ ["--pie-fondo" as string]: "var(--superficie)", paddingRight: 22 }}>
          <p style={{ margin: 0, flex: 1, fontSize: 14, fontWeight: 700 }}>Esta obra ya concluyó. Gracias por ser parte de su historia.</p>
        </div>
      ) : !funcion ? (
        <PieSinVenta obraId={obra.id} />
      ) : (
        <BotonCompra texto={tv.boton} onClick={comprar}
          detalle={funcion.starts_at ? `${fechaLarga(funcion.starts_at)} · ${hora(funcion.starts_at)}${mostrarPrecios ? ` · Desde ${dinero(desde)}` : ""}` : null} />
      )}
    </main>
  );
}

function Bloque({ id, etiqueta, titulo, children }: { id: string; etiqueta: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-t`} style={{ display: "flex", flexDirection: "column", gap: 12, scrollMarginTop: "calc(var(--arriba) + 64px)" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.16em", textTransform: "uppercase", color: "var(--acento)" }}>{etiqueta}</span>
        <h2 id={`${id}-t`} style={{ margin: 0, fontSize: 26, lineHeight: 1.05, fontWeight: 900, letterSpacing: "-0.03em", textTransform: "uppercase" }}>{titulo}</h2>
      </div>
      {children}
    </section>
  );
}

const DIAS = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];
const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

/** Función como fecha grande deslizable (diseño "Escenario vivo"); la elegida se llena con el color de la obra. */
function ChipFuncion({ f, elegida, elegir }: { f: Funcion; elegida: boolean; elegir: () => void }) {
  const d = f.starts_at ? partesFecha(f.starts_at) : null;
  return (
    <button role="radio" aria-checked={elegida} aria-label={f.starts_at ? `${fechaLarga(f.starts_at)}, ${hora(f.starts_at)}` : "Fecha por anunciar"} onClick={elegir}
      className={elegida ? "presionable" : "presionable vidrio-pildora"}
      style={{ width: 92, flexShrink: 0, borderRadius: 22, padding: "14px 0", display: "flex", flexDirection: "column", alignItems: "center", gap: 2, cursor: "pointer",
        background: elegida ? "var(--acento)" : undefined, color: elegida ? "var(--sobre-acento, var(--sobre-boton))" : "var(--texto)", border: elegida ? "1px solid transparent" : undefined }}>
      <span style={{ fontSize: 11, fontWeight: 800, opacity: elegida ? 1 : 0.75 }}>{d ? DIAS[d.semana] : "—"}</span>
      <span style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1 }}>{d ? d.dia : "?"}</span>
      <span style={{ fontSize: 11, fontWeight: 700, opacity: elegida ? 1 : 0.75 }}>{d ? `${MESES[d.mes]} · ${d.hora}:${String(d.minutos).padStart(2, "0")}` : ""}</span>
    </button>
  );
}

/** Si la persona hizo público su perfil profesional, su nombre abre su perfil en la app. */
function ConPerfil({ slug, estilo, children }: { slug?: string; estilo: CSSProperties; children: ReactNode }) {
  return slug ? <Link to={`/artista/${slug}`} style={{ ...estilo, color: "inherit" }}>{children}</Link> : <div style={estilo}>{children}</div>;
}

function Retrato({ foto, nombre, alto, redondo }: { foto?: string; nombre: string; alto: number; redondo?: boolean }) {
  const estilo = { width: redondo ? alto : "100%", height: alto, borderRadius: redondo ? alto / 2 : 16, flexShrink: 0, background: "var(--superficie)", border: "1px solid var(--linea)", overflow: "hidden" } as const;
  if (foto) return <img src={foto} alt="" loading="lazy" style={{ ...estilo, objectFit: "cover", objectPosition: "center top" }} />;
  const iniciales = nombre.split(/\s+/).slice(0, 2).map((x) => x.charAt(0)).join("").toUpperCase();
  return <span aria-hidden="true" style={{ ...estilo, display: "flex", alignItems: "center", justifyContent: "center", fontSize: Math.max(12, alto / 3.2), fontWeight: 900, color: "var(--suave)" }}>{iniciales}</span>;
}

// Video de YouTube (ver VideoYoutube: en iPhone se abre en YouTube dentro de la app).
function Video({ v }: { v: Contenido["videos"][number] }) {
  return (
    <figure style={{ margin: 0, display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ borderRadius: 16, overflow: "hidden" }}><VideoYoutube id={v.youtube} titulo={v.titulo} /></div>
      <figcaption style={{ fontSize: 13, fontWeight: 700 }}>{v.titulo}</figcaption>
    </figure>
  );
}

/** Obra de DARF Academy: su grupo y, ya abierta al público, "Presentado por DARF Productions". */
function ExtraAcademy({ obra }: { obra: Parameters<typeof esDeAcademy>[0] }) {
  const { visible, config } = useAcademy();
  const g = grupoAcademy(obra);
  if (!visible) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, flexWrap: "wrap" }}>
      {g && <CintaGrupo grupo={g} />}
      {mostrarPresentadoPor(obra, !!config?.publica) && <span className="suave" style={{ fontSize: 12, fontWeight: 600 }}>Presentado por DARF Productions</span>}
    </div>
  );
}
