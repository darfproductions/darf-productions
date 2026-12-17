/* eslint-disable @next/next/no-img-element -- retratos y logos desde Storage */
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icono } from "@/components/Icono";
import type { ProductionContent } from "@/lib/production-content";
import { assetUrl, getTheme, posterHero, themeStyle, type Performance, type Production } from "@/lib/productions";
import type { ProgramPage, Sponsor } from "@/lib/program";
import { funcionDeHoy, horaFuncion, seccionesPrograma } from "@/lib/programa-rules";
import { agruparEnsamble } from "@/lib/elenco-orden-rules";

// Programa de mano digital (plantilla): se abre con el QR en la butaca. Pensado como cuadernillo de teatro en el
// celular: portada a pantalla completa, índice que se queda arriba y capítulos numerados con los colores de la obra.

type Props = {
  production: Production;
  performances: Performance[];
  c: ProductionContent;
  page: ProgramPage;
  sponsors: Sponsor[];
  /** Vista previa del panel: sin enlaces de salida para no perderse dentro del marco. */
  vistaPrevia?: boolean;
  ahora?: Date;
};

export function ProgramaView({ production: p, performances, c, page, sponsors, vistaPrevia, ahora = new Date() }: Props) {
  const theme = getTheme(p);
  const poster = posterHero(p);
  const hoy = funcionDeHoy(performances, ahora);
  const secciones = seccionesPrograma(c, page, sponsors.length);
  const num = (id: string) => String(secciones.findIndex((s) => s.id === id) + 1).padStart(2, "0");
  const fondoPortada = poster?.alto ?? theme?.ambiente;
  const duracion = c.ficha.find((f) => f.etiqueta === "Duración")?.valor;
  const clasificacion = c.ficha.find((f) => f.etiqueta === "Clasificación")?.valor;
  const equipos = [
    { titulo: "Equipo creativo", items: c.creativo },
    { titulo: "Equipo de producción", items: c.produccion },
    { titulo: "Crew", items: c.crew },
    { titulo: "Equipo técnico", items: c.tecnico },
  ].filter((g) => g.items.length);
  let n = 0;

  return (
    <main style={themeStyle(theme)} className="min-h-dvh bg-obra-fondo text-obra-texto">
      {/* Portada */}
      <section className="relative flex min-h-[calc(100svh-6.5rem)] flex-col overflow-hidden">
        {fondoPortada && (
          <div aria-hidden="true" className="absolute inset-0">
            <Image src={fondoPortada} alt="" fill priority sizes="100vw" className="object-cover object-top" />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,color-mix(in_srgb,var(--obra-fondo)_55%,transparent)_0%,transparent_22%,transparent_40%,var(--obra-fondo)_88%)]" />
          </div>
        )}
        <div className="relative mx-auto flex w-full max-w-[720px] flex-1 flex-col px-5 pt-6">
          <p className="w-fit whitespace-nowrap rounded-full bg-obra-fondo/80 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.25em] backdrop-blur">Programa de mano</p>
          <div className="mt-auto flex flex-col gap-4 pb-8">
            {hoy && (
              <p className="w-fit rounded-full bg-obra-acento px-4 py-1.5 text-xs font-black uppercase tracking-[0.2em] text-obra-fondo">
                Esta noche · {horaFuncion(hoy.starts_at)}
              </p>
            )}
            {theme ? (
              <h1>
                <Image src={theme.logo} alt={p.nombre} width={1400} height={1400} priority sizes="90vw" style={{ width: "auto", height: "auto" }}
                  className="max-h-[200px] max-w-full object-contain object-left-bottom drop-shadow-[0_8px_24px_var(--obra-sombra)]" />
              </h1>
            ) : <h1 className="titular text-6xl">{p.nombre}</h1>}
            {theme?.tagline && <p className="text-xl italic leading-snug opacity-90">{theme.tagline}</p>}
            <div className="flex flex-wrap gap-2 text-xs font-bold uppercase tracking-[0.12em]">
              {(hoy?.venue ?? p.venue) && <Dato>{hoy?.venue ?? p.venue}</Dato>}
              {duracion && <Dato>{duracion}</Dato>}
              {clasificacion && <Dato>{clasificacion}</Dato>}
            </div>
            <p aria-hidden="true" className="mt-4 animate-bounce text-center text-xs font-bold uppercase tracking-[0.3em] opacity-70">Desliza <Icono nombre="flecha-abajo" /></p>
          </div>
        </div>
      </section>

      {/* Índice que se queda arriba */}
      {secciones.length > 1 && (
        <nav aria-label="Índice del programa" className="sticky top-0 z-20 border-y border-current/15 bg-obra-fondo/90 backdrop-blur">
          <ol className="mx-auto flex max-w-[720px] gap-2 overflow-x-auto px-5 py-3 text-xs font-bold uppercase tracking-[0.1em] [scrollbar-width:none]">
            {secciones.map((s, i) => (
              <li key={s.id} className="shrink-0">
                <a href={`#${s.id}`} className="flex items-center gap-1.5 rounded-full border border-current/25 px-3 py-1.5 hover:border-obra-acento">
                  <span className="text-obra-acento">{String(i + 1).padStart(2, "0")}</span>{s.titulo}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}

      <div className="mx-auto flex max-w-[720px] flex-col gap-20 px-5 py-14">
        {page.notas_direccion && (
          <Capitulo id="notas" n={num("notas")} titulo="Notas de dirección">
            <div className="relative rounded-3xl bg-obra-superficie p-6 pt-14 md:p-10 md:pt-16">
              <span aria-hidden="true" className="titular absolute left-5 top-0 text-8xl leading-none text-obra-acento">“</span>
              <p className="whitespace-pre-line text-lg leading-relaxed">{page.notas_direccion}</p>
              {page.firma_direccion && <p className="mt-6 text-right text-xl italic text-obra-acento">— {page.firma_direccion}</p>}
            </div>
          </Capitulo>
        )}

        {c.sinopsis.length > 0 && (
          <Capitulo id="historia" n={num("historia")} titulo="La historia">
            <div className="flex flex-col gap-4 text-lg leading-relaxed opacity-90 first-letter:float-left first-letter:mr-2 first-letter:text-6xl first-letter:font-black first-letter:leading-none first-letter:text-obra-acento">
              {c.sinopsis.map((t, i) => <p key={i}>{t}</p>)}
            </div>
          </Capitulo>
        )}

        {(c.reparto.length > 0 || c.ensamble.length > 0) && (
          <Capitulo id="reparto" n={num("reparto")} titulo="Reparto">
            {c.reparto.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {c.reparto.map((r, i) => (
                  <li key={`${r.persona}-${i}`} className="relative aspect-[3/4] overflow-hidden rounded-2xl bg-obra-superficie">
                    {r.foto
                      ? <img src={r.foto} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
                      : <span aria-hidden="true" className="titular absolute inset-0 grid place-items-center bg-obra-acento pb-10 text-6xl text-obra-fondo">{iniciales(r.persona)}</span>}
                    <div className="absolute inset-x-0 bottom-0 bg-[linear-gradient(0deg,rgb(0_0_0/0.85),transparent)] p-3 pt-10 text-white">
                      <p className="text-[10px] font-black uppercase tracking-[0.16em] text-white/75">{r.personaje}</p>
                      <p className="text-base font-bold leading-tight">{r.persona}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {c.ensamble.length > 0 && (
              <div className="mt-8">
                {agruparEnsamble(c.ensamble).map((g) => (
                  <div key={g.grupo || "-"} className="mb-6">
                    <p className="mb-3 text-xs font-black uppercase tracking-[0.25em] text-obra-acento">{g.grupo ? `Ensamble · ${g.grupo}` : "Ensamble"}</p>
                    <ul className="flex flex-wrap gap-2">
                      {g.items.map((e, i) => <li key={`${e.persona}-${i}`} className="rounded-full border border-current/25 px-3 py-1.5 text-sm font-semibold">{e.persona}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </Capitulo>
        )}

        {page.mostrar_canciones && c.actos.length > 0 && (
          <Capitulo id="canciones" n={num("canciones")} titulo="Números musicales">
            <div className="flex flex-col gap-8">
              {c.actos.map((a, i) => (
                <div key={i}>
                  {i > 0 && <p className="mb-8 flex items-center gap-3 text-xs font-black uppercase tracking-[0.3em] text-obra-acento before:h-px before:flex-1 before:bg-current/40 after:h-px after:flex-1 after:bg-current/40">Intermedio</p>}
                  {a.nombre && <p className="titular mb-3 text-2xl">{a.nombre}</p>}
                  <ol className="flex flex-col divide-y divide-current/10">
                    {a.canciones.map((song) => (
                      <li key={`${i}-${song}`} className="flex items-baseline gap-4 py-2.5">
                        <span className="w-7 shrink-0 text-right text-sm font-black tabular-nums text-obra-acento">{++n}</span>
                        <span className="text-lg">{song}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </Capitulo>
        )}

        {page.mostrar_equipos && (equipos.length > 0 || c.staff.length > 0) && (
          <Capitulo id="equipo" n={num("equipo")} titulo="Detrás del telón">
            <div className="flex flex-col gap-10">
              {equipos.map((g) => (
                <div key={g.titulo}>
                  <p className="mb-3 text-xs font-black uppercase tracking-[0.25em] text-obra-acento">{g.titulo}</p>
                  <ul className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                    {g.items.map((x, i) => (
                      <li key={`${x.persona}-${i}`} className="border-l-2 border-obra-acento/60 pl-3">
                        <p className="text-sm opacity-70">{x.rol}</p>
                        <p className="text-lg font-bold leading-tight">{x.persona}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {c.staff.length > 0 && (
                <div>
                  <p className="mb-3 text-xs font-black uppercase tracking-[0.25em] text-obra-acento">Staff</p>
                  <p className="leading-relaxed">{c.staff.map((s) => s.persona).join(" · ")}</p>
                </div>
              )}
            </div>
          </Capitulo>
        )}

        {page.mensaje && (
          <section className="rounded-3xl bg-obra-acento p-7 text-obra-fondo md:p-10">
            <p className="mb-2 text-xs font-black uppercase tracking-[0.25em] opacity-80">Un mensaje para ti</p>
            <p className="whitespace-pre-line text-xl font-semibold leading-snug">{page.mensaje}</p>
          </section>
        )}

        {page.mostrar_agradecimientos && c.agradecimientos.length > 0 && (
          <Capitulo id="gracias" n={num("gracias")} titulo="Agradecimientos">
            <ul className="flex flex-col gap-2 text-lg opacity-90">{c.agradecimientos.map((a, i) => <li key={i}>{a}</li>)}</ul>
          </Capitulo>
        )}

        {sponsors.length > 0 && (
          <Capitulo id="patrocinadores" n={num("patrocinadores")} titulo="Patrocinadores">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {sponsors.map((s) => {
                const inner = s.logo_path
                  ? <img src={assetUrl(s.logo_path)} alt={s.nombre} className="h-16 w-full object-contain" />
                  : <span className="font-bold">{s.nombre}</span>;
                return (
                  <li key={s.id} className="grid min-h-24 place-items-center rounded-2xl bg-white p-4 text-center text-[#111]">
                    {s.url && !vistaPrevia ? <a href={s.url} target="_blank" rel="noreferrer" className="grid w-full place-items-center">{inner}</a> : inner}
                  </li>
                );
              })}
            </ul>
          </Capitulo>
        )}

        {/* Contraportada */}
        <footer className="flex flex-col items-center gap-5 border-t border-current/15 pt-12 text-center">
          <p className="titular text-4xl">Gracias por venir</p>
          <p className="max-w-sm text-sm opacity-75">Comparte tu foto con el elenco, guarda tu recuerdo de la función y entérate de lo que viene.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link href={`/fan-zone/${p.id}`} className="rounded-full bg-obra-acento px-5 py-3 text-sm font-black uppercase tracking-[0.1em] text-obra-fondo">Fan Zone</Link>
            <Link href={`/producciones/${p.id}`} className="rounded-full border border-current/30 px-5 py-3 text-sm font-bold uppercase tracking-[0.1em]">Página de la obra</Link>
          </div>
          <p className="mt-6 text-[11px] font-bold uppercase tracking-[0.3em] opacity-60">DARF Productions</p>
        </footer>
      </div>
    </main>
  );
}

function Dato({ children }: { children: ReactNode }) {
  return <span className="rounded-full border border-current/20 bg-obra-fondo/80 px-3 py-1.5 backdrop-blur">{children}</span>;
}

function Capitulo({ id, n, titulo, children }: { id: string; n: string; titulo: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <header className="mb-6 flex items-end gap-4 border-b-2 border-obra-acento pb-3">
        <span className="titular text-5xl leading-none text-obra-acento">{n}</span>
        <h2 className="titular text-2xl leading-tight md:text-3xl">{titulo}</h2>
      </header>
      {children}
    </section>
  );
}

const iniciales = (nombre: string) => nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
