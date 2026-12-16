/* eslint-disable @next/next/no-img-element -- logos SVG del kit de DARF Academy */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AcademyBarra } from "@/components/academy/AcademyBarra";
import { getAcademyConfig, puedeVerAcademy } from "@/lib/academy";
import { listOpenAuditionsFor } from "@/lib/auditions";
import { ACADEMY, GRUPOS_ACADEMY, academyDestacada, grupoAcademy } from "@/lib/academy-rules";
import { ObraPanoramica } from "@/components/ObraCards";
import { ProductionCard } from "@/components/ProductionCard";
import { getSession } from "@/lib/auth";
import { getPanelAccess } from "@/lib/permissions";
import { getHomeData, type PublicProduction } from "@/lib/productions";

export const metadata: Metadata = { title: "DARF Academy", robots: { index: false, follow: false } };

// DARF Academy (0187, fase 0): la casa "de día" de DARF. Mientras no se abra al público, solo la ve Casa DARF.
export default async function Academy() {
  const [{ publica, destacada: elegida }, session] = await Promise.all([getAcademyConfig(), getSession()]);
  const access = session ? await getPanelAccess(session) : null;
  if (!puedeVerAcademy(publica, access)) notFound();
  const { academy } = await getHomeData();
  const vigentes = academy.filter((p) => p.estadoPublico !== "archivo");
  // Fase 2: cada taller con su audición abierta (inscripción en línea).
  const audiciones = await Promise.all(vigentes.map((p) => listOpenAuditionsFor(p.id)));
  const audicionDe = (id: string) => audiciones[vigentes.findIndex((p) => p.id === id)]?.[0] ?? null;
  // La obra en grande (elegida en el panel) y, abajo, los demás talleres.
  const destacada = academyDestacada(vigentes, elegida);
  const otros = vigentes.filter((p) => p !== destacada);

  return (
    <main style={{ background: ACADEMY.hueso, color: ACADEMY.sala }} className="min-h-dvh pb-24">
      <AcademyBarra publica={publica} />

      <section className="mx-auto flex max-w-[1200px] flex-col gap-6 px-5 pb-10 pt-10 md:flex-row md:items-end md:justify-between md:gap-12 md:pt-14">
        <div className="flex flex-col gap-4">
          <img src="/academy/DARF-Academy-principal-color-fondo-claro.svg" alt="DARF Academy" className="w-full max-w-[300px] md:max-w-[340px]" />
          <h1 className="text-4xl font-black leading-[1.02] tracking-[-0.03em] md:text-5xl">{ACADEMY.lema}</h1>
        </div>
        <div className="flex max-w-md flex-col gap-4">
          <p className="text-lg leading-relaxed text-[#4a4357]">
            Talleres de teatro musical de DARF: canto, baile y actuación en ensayos de sábado, con una obra completa al final.
            Para entrar a un taller hay audición.
          </p>
          <div className="flex flex-wrap gap-3">
            <Cinta fondo={ACADEMY.mandarina} texto={ACADEMY.sala}>Young · 6 a 17</Cinta>
            <Cinta fondo={ACADEMY.indigo} texto="#fff" giro={2}>Adult · 18+</Cinta>
          </div>
        </div>
      </section>

      {destacada && (
        <section aria-label="Obra destacada" className="mx-auto flex max-w-[1200px] flex-col gap-3 px-5">
          <GrupoYAudicion p={destacada} audicion={audicionDe(destacada.id)} />
          <ObraPanoramica p={destacada} base="/academy" />
        </section>
      )}

      <section id="talleres" className="mx-auto mt-16 max-w-[1200px] px-5">
        <h2 className="mb-2 text-3xl font-black tracking-[-0.02em] md:text-4xl">{destacada ? "Más talleres" : "Talleres"}</h2>
        <p className="mb-8 text-[#4a4357]">Cada taller monta su propia obra. Elige el de tu grupo.</p>
        {otros.length ? (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {otros.map((p) => (
              <li key={p.id} className="flex flex-col gap-3">
                <GrupoYAudicion p={p} audicion={audicionDe(p.id)} />
                <div className="text-texto"><ProductionCard p={p} base="/academy" sizes="(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw" /></div>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-2xl bg-white p-6 text-[#4a4357]">{destacada ? "Pronto anunciamos más talleres." : "Pronto anunciamos los talleres del próximo ciclo."}</p>}
      </section>

      <section className="mx-auto mt-20 max-w-[1200px] px-5">
        <div className="grid gap-4 md:grid-cols-3">
          {[["1", "Audiciona", "Te registras en línea a la audición del taller de tu grupo."], ["2", "Ensaya", "Sábados de canto, baile y actuación con tu grupo."], ["3", "Sube a escena", "Tu taller presenta su obra con público, boletos y todo."]].map(([n, t, d]) => (
            <div key={n} className="rounded-2xl bg-white p-6">
              <p className="text-4xl font-black" style={{ color: ACADEMY.mandarina }}>{n}</p>
              <p className="mt-2 text-xl font-extrabold">{t}</p>
              <p className="mt-1 text-[#4a4357]">{d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-20 max-w-[1200px] px-5">
        <div className="flex flex-col items-start gap-4 rounded-3xl p-8 text-white md:flex-row md:items-center md:justify-between md:p-10" style={{ background: ACADEMY.sala }}>
          <div>
            <p className="text-2xl font-black">¿Ya estás listo para una producción?</p>
            <p className="mt-1 text-white/75">Las audiciones de DARF Productions están abiertas para todos.</p>
          </div>
          <Link href="/audiciones" className="rounded-full px-6 py-3 text-sm font-black uppercase tracking-[0.1em]" style={{ background: ACADEMY.mandarina, color: ACADEMY.sala }}>Ver audiciones</Link>
        </div>
      </section>
    </main>
  );
}

function Cinta({ fondo, texto, giro = -3, children }: { fondo: string; texto: string; giro?: number; children: React.ReactNode }) {
  return (
    <span className="inline-block px-3.5 py-1.5 text-sm font-black uppercase italic tracking-[0.03em]" style={{ background: fondo, color: texto, transform: `rotate(${giro}deg)` }}>{children}</span>
  );
}

/** Arriba de cada obra: su grupo (cinta Young/Adult) y, si tiene audición abierta, la liga para inscribirse. */
function GrupoYAudicion({ p, audicion }: { p: PublicProduction; audicion: { id: string; titulo: string } | null }) {
  const g = grupoAcademy(p);
  const grupo = g ? GRUPOS_ACADEMY[g] : null;
  if (!grupo && !audicion) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {grupo ? <Cinta fondo={grupo.fondo} texto={grupo.texto}>{grupo.label} · {grupo.edades}</Cinta> : <span />}
      {audicion && (
        <Link href={`/audiciones/${audicion.id}`} className="rounded-full px-5 py-2.5 text-sm font-black uppercase tracking-[0.08em]" style={{ background: ACADEMY.mandarina, color: ACADEMY.sala }}>
          Audición abierta · Inscríbete <span aria-hidden="true">&rsaquo;</span>
        </Link>
      )}
    </div>
  );
}
