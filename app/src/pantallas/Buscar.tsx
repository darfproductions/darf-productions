import { Volver } from "~/componentes/Volver";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ETIQUETA_ESTADO } from "@/lib/home-rules";
import { ArteObra } from "~/componentes/ArteObra";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { leerAudiciones } from "~/lib/audiciones";
import { leerCartelera } from "~/lib/datos";
import { env } from "~/lib/env";
import { leerEventosCartelera } from "~/lib/fanzone";
import { useAcademy } from "~/lib/academy";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";

// Buscador (arriba a la derecha en Inicio): obras, artistas, audiciones, eventos y atajos a las pantallas de la app.
// Todo se baja una vez al abrir y se filtra en el teléfono mientras se escribe (sin acentos ni mayúsculas).

/** "Canción" y "cancion" son lo mismo. */
export const normalizar = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** ¿Todas las palabras de la búsqueda aparecen en alguno de los textos? */
export function coincide(busqueda: string, ...textos: (string | null | undefined)[]): boolean {
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean);
  if (!palabras.length) return false;
  const todo = normalizar(textos.filter(Boolean).join(" "));
  return palabras.every((p) => todo.includes(p));
}

type Atajo = { texto: string; ayuda: string; a: string; icono: NombreIcono; claves: string; sesion?: boolean };
const ATAJOS: Atajo[] = [
  { texto: "Mis boletos", ayuda: "Tus QR para entrar", a: "/boletos", icono: "boletos", claves: "boletos entradas qr funcion" },
  { texto: "Producciones", ayuda: "Todas las obras", a: "/obras", icono: "obras", claves: "obras cartelera producciones musicales" },
  { texto: "Mi credencial", ayuda: "Tu credencial DARF y lealtad", a: "/cuenta/credencial", icono: "qr", claves: "credencial lealtad puntos casa", sesion: true },
  { texto: "Zona Fans", ayuda: "Club Fan, preventas y contenido", a: "/fan-zone", icono: "estrella", claves: "club fan fans zona preventa videos" },
  { texto: "Eventos", ayuda: "Encuentros y actividades", a: "/eventos", icono: "calendario", claves: "eventos encuentros meet" },
  { texto: "Audiciones", ayuda: "Convocatorias abiertas", a: "/audiciones", icono: "microfono", claves: "audiciones casting convocatoria" },
  { texto: "Notificaciones", ayuda: "Lo nuevo para ti", a: "/notificaciones", icono: "campana", claves: "notificaciones avisos", sesion: true },
  { texto: "Compras y pagos", ayuda: "Transacciones y apartados", a: "/cuenta/compras", icono: "tarjeta", claves: "compras pagos transacciones apartado recibo", sesion: true },
  { texto: "Mis honorarios", ayuda: "Pagos por tu trabajo", a: "/cuenta/honorarios", icono: "tarjeta", claves: "honorarios pagos", sesion: true },
  { texto: "Mi trabajo en DARF", ayuda: "Tu nómina: sueldo, bonos y descuentos", a: "/cuenta/nomina", icono: "tarjeta", claves: "nomina sueldo empleado trabajo pagos", sesion: true },
  { texto: "Mis contratos", ayuda: "Firmados y pendientes", a: "/cuenta/contratos", icono: "documento", claves: "contratos firma", sesion: true },
  { texto: "Mis datos y foto", ayuda: "Nombre, teléfono y foto", a: "/cuenta/perfil", icono: "cuenta", claves: "perfil datos foto nombre telefono", sesion: true },
  { texto: "Contraseña", ayuda: "Cámbiala o crea una", a: "/cuenta/contrasena", icono: "candado", claves: "contrasena password clave", sesion: true },
  { texto: "Ajustes", ayuda: "Apariencia (día y noche), ícono y avisos", a: "/cuenta/ajustes", icono: "engrane", claves: "ajustes apariencia modo dia noche oscuro claro icono avisos" },
  { texto: "Contacto", ayuda: "Escríbenos", a: "/contacto", icono: "correo", claves: "contacto ayuda soporte whatsapp correo" },
  { texto: "Conoce al equipo", ayuda: "Quiénes somos", a: "/nosotros", icono: "equipo", claves: "nosotros equipo quienes somos darf" },
  { texto: "Aviso de privacidad", ayuda: "Legales", a: "/legal/privacidad", icono: "documento", claves: "privacidad legal datos" },
  { texto: "Términos y condiciones", ayuda: "Legales", a: "/legal/terminos", icono: "documento", claves: "terminos condiciones legal" },
  { texto: "Reembolsos", ayuda: "Cambios y devoluciones", a: "/legal/reembolsos", icono: "documento", claves: "reembolsos devoluciones cancelar" },
];

type Artista = { slug: string; nombre: string; retrato: string | null };

async function leerArtistas(): Promise<Artista[]> {
  const { data } = await supabase.from("pro_profiles").select("slug, retrato_path, people(nombre)").eq("publico", true).not("slug", "is", null).limit(1000);
  return ((data ?? []) as unknown as { slug: string; retrato_path: string | null; people: { nombre: string } | null }[])
    .filter((p) => p.people?.nombre)
    .map((p) => ({
      slug: p.slug, nombre: p.people!.nombre,
      retrato: p.retrato_path ? `${env.supabaseUrl}/storage/v1/object/public/perfiles/${p.retrato_path.split("/").map(encodeURIComponent).join("/")}` : null,
    }));
}

export function Buscar() {
  const navegar = useNavigate();
  const { sesion } = useSesion();
  const { visible: conAcademy } = useAcademy();
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get("q") ?? "");
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => campo.current?.focus(), 350); return () => clearTimeout(t); }, []);

  const { datos, cargando } = useCarga(async () => {
    const [cartelera, artistas, aud, eventos] = await Promise.all([
      leerCartelera().catch(() => null), leerArtistas().catch(() => []), leerAudiciones(null).catch(() => null), leerEventosCartelera(40).catch(() => []),
    ]);
    const academy = conAcademy ? (cartelera?.academy ?? []).filter((o) => !(cartelera?.obras ?? []).includes(o)) : [];
    return { obras: [...(cartelera?.obras ?? []), ...academy], artistas, audiciones: aud?.convocatorias.filter((a) => a.estado === "abierta") ?? [], eventos };
  }, [conAcademy]);

  const r = useMemo(() => {
    const atajos = ATAJOS.filter((a) => (!a.sesion || sesion) && coincide(q, a.texto, a.claves));
    if (!datos) return { atajos, obras: [], artistas: [], audiciones: [], eventos: [] };
    return {
      atajos,
      obras: datos.obras.filter((o) => coincide(q, o.nombre, o.temporada, o.venue, ETIQUETA_ESTADO[o.estadoPublico], o.empresa === "academy" ? "academy taller" : null)),
      artistas: datos.artistas.filter((a) => coincide(q, a.nombre)).slice(0, 12),
      audiciones: datos.audiciones.filter((a) => coincide(q, a.titulo, a.productions?.nombre, a.sede)),
      eventos: datos.eventos.filter((e) => coincide(q, e.titulo, e.obra, e.lugar, e.categoria)),
    };
  }, [q, datos, sesion]);

  const hay = q.trim().length > 0;
  const total = r.atajos.length + r.obras.length + r.artistas.length + r.audiciones.length + r.eventos.length;
  const enCartelera = (datos?.obras ?? []).filter((o) => o.estadoPublico !== "archivo").slice(0, 6);

  return (
    <main className="pantalla sin-barra">
      <div className="contenido" style={{ gap: 18 }}>
        {/* Encabezado fijo con fondo de vidrio: lo de abajo pasa por debajo sin encimarse con el botón ni con el campo. */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, position: "sticky", top: 0, zIndex: 20, margin: "calc(-1 * (var(--arriba) + 14px)) -20px 0",
          padding: "calc(var(--arriba) + 10px) 20px 12px", background: "color-mix(in srgb, var(--fondo) 78%, transparent)",
          backdropFilter: "blur(20px) saturate(180%)", WebkitBackdropFilter: "blur(20px) saturate(180%)" }}>
          <Volver a="/" className="circulo vidrio" etiqueta="Volver" style={{ flexShrink: 0 }} />
          <label className="buscador crece">
            <Icono nombre="buscar" tamano={18} color="var(--suave)" grosor={2} />
            <input ref={campo} type="search" enterKeyHint="search" placeholder="Obras, artistas, audiciones…" value={q}
              onChange={(e) => { setQ(e.target.value); navegar(`?q=${encodeURIComponent(e.target.value)}`, { replace: true }); }}
              onKeyDown={(e) => { if (e.key === "Enter") campo.current?.blur(); }} aria-label="Buscar en DARF" />
            {q && <button type="button" className="limpiar" aria-label="Borrar" onClick={() => { setQ(""); campo.current?.focus(); }}><Icono nombre="x" tamano={14} grosor={2.4} /></button>}
          </label>
        </div>

        {!hay && (
          <>
            <section className="aparece" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 className="titulo-seccion">Ir a</h2>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {ATAJOS.filter((a) => !a.sesion || sesion).slice(0, 8).map((a) => (
                  <Link key={a.a} to={a.a} className="chip presionable"><Icono nombre={a.icono} tamano={16} grosor={2} />{a.texto}</Link>
                ))}
              </div>
            </section>
            {enCartelera.length > 0 && (
              <section className="aparece" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <h2 className="titulo-seccion">Obras</h2>
                <div className="tarjeta lista">{enCartelera.map((o) => <FilaObra key={o.id} o={o} />)}</div>
              </section>
            )}
          </>
        )}

        {hay && cargando && <div className="esqueleto" style={{ height: 180 }} />}
        {hay && !cargando && total === 0 && (
          <div className="aparece" style={{ textAlign: "center", padding: "40px 10px", display: "flex", flexDirection: "column", gap: 8, alignItems: "center" }}>
            <Icono nombre="buscar" tamano={34} color="var(--suave)" />
            <p style={{ margin: 0, fontWeight: 800 }}>Sin resultados para "{q.trim()}"</p>
            <p className="suave" style={{ margin: 0, fontSize: 14 }}>Prueba con el nombre de una obra o de un artista.</p>
          </div>
        )}

        {hay && r.obras.length > 0 && <Grupo titulo="Obras">{r.obras.map((o) => <FilaObra key={o.id} o={o} />)}</Grupo>}
        {hay && r.artistas.length > 0 && (
          <Grupo titulo="Artistas">
            {r.artistas.map((a) => (
              <Link key={a.slug} to={`/artista/${a.slug}`} className="fila">
                <span className="avatar">{a.retrato ? <img src={a.retrato} alt="" loading="lazy" /> : a.nombre.slice(0, 1)}</span>
                <span className="crece">{a.nombre}</span>
                <Icono nombre="derecha" tamano={18} color="var(--suave)" grosor={2} />
              </Link>
            ))}
          </Grupo>
        )}
        {hay && r.audiciones.length > 0 && (
          <Grupo titulo="Audiciones">
            {r.audiciones.map((a) => (
              <Link key={a.id} to={`/audiciones/${a.id}`} className="fila">
                <Icono nombre="microfono" tamano={20} color="var(--acento)" />
                <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span>{a.titulo}</span>
                  {a.productions?.nombre && <span className="suave" style={{ fontSize: 12 }}>{a.productions.nombre}</span>}
                </span>
                <Icono nombre="derecha" tamano={18} color="var(--suave)" grosor={2} />
              </Link>
            ))}
          </Grupo>
        )}
        {hay && r.eventos.length > 0 && (
          <Grupo titulo="Eventos">
            {r.eventos.map((e) => (
              <Link key={e.id} to="/eventos" className="fila">
                <Icono nombre="calendario" tamano={20} color="var(--acento)" />
                <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span>{e.titulo}</span>
                  <span className="suave" style={{ fontSize: 12 }}>{[e.obra, new Date(e.starts_at).toLocaleDateString("es-MX", { day: "numeric", month: "short" })].filter(Boolean).join(" · ")}</span>
                </span>
                <Icono nombre="derecha" tamano={18} color="var(--suave)" grosor={2} />
              </Link>
            ))}
          </Grupo>
        )}
        {hay && r.atajos.length > 0 && (
          <Grupo titulo="En la app">
            {r.atajos.map((a) => (
              <Link key={a.a} to={a.a} className="fila">
                <Icono nombre={a.icono} tamano={20} color="var(--acento)" />
                <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span>{a.texto}</span>
                  <span className="suave" style={{ fontSize: 12 }}>{a.ayuda}</span>
                </span>
                <Icono nombre="derecha" tamano={18} color="var(--suave)" grosor={2} />
              </Link>
            ))}
          </Grupo>
        )}
      </div>
    </main>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="aparece" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <h2 className="titulo-seccion">{titulo}</h2>
      <div className="tarjeta lista">{children}</div>
    </section>
  );
}

function FilaObra({ o }: { o: Awaited<ReturnType<typeof leerCartelera>>["obras"][number] }) {
  return (
    <Link to={o.empresa === "academy" ? `/academy/${o.id}` : `/obras/${o.id}`} className="fila">
      <span style={{ position: "relative", width: 44, height: 56, borderRadius: 10, overflow: "hidden", flexShrink: 0, background: o.color_fondo ?? "var(--linea)" }}>
        <ArteObra obra={o} uso="tarjeta-celular" sello={false} />
      </span>
      <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ fontWeight: 800 }}>{o.nombre}</span>
        <span className="suave" style={{ fontSize: 12 }}>{ETIQUETA_ESTADO[o.estadoPublico]}{o.temporada ? ` · ${o.temporada}` : ""}</span>
      </span>
      <Icono nombre="derecha" tamano={18} color="var(--suave)" grosor={2} />
    </Link>
  );
}
