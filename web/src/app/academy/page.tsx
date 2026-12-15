/* eslint-disable @next/next/no-img-element -- logos SVG del kit de DARF Academy */
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AcademyBarra } from "@/components/academy/AcademyBarra";
import { getAcademyPublica, puedeVerAcademy } from "@/lib/academy";
import { listOpenAuditionsFor } from "@/lib/auditions";
import { ACADEMY, GRUPOS_ACADEMY, grupoAcademy } from "@/lib/academy-rules";
import { getSession } from "@/lib/auth";
import { ETIQUETA_ESTADO } from "@/lib/home-rules";
import { getPanelAccess } from "@/lib/permissions";
import { getHomeData, getTheme, posterUrl, type PublicProduction } from "@/lib/productions";

export const metadata: Metadata = { title: "DARF Academy", robots: { index: false, follow: false } };

// DARF Academy (0187, fase 0): la casa "de día" de DARF. Mientras no se abra al público, solo la ve Casa DARF.
export default async function Academy() {
  const [publica, session] = await Promise.all([getAcademyPublica(), getSession()]);
  const access = session ? await getPanelAccess(session) : null;
  if (!puedeVerAcademy(publica, access)) notFound();
  const { academy } = await getHomeData();
  const vigentes = academy.filter((p) => p.estadoPublico !== "archivo");
  // Fase 2: cada taller con su audición abierta (inscripción en línea).
  const audiciones = await Promise.all(vigentes.map((p) => listOpenAuditionsFor(p.id)));

  return (
    <main style={{ background: ACADEMY.hueso, color: ACADEMY.sala }} className="min-h-dvh pb-24">
      <AcademyBarra publica={publica} />

      <section className="mx-auto grid max-w-[1200px] items-center gap-10 px-5 pb-16 pt-12 md:grid-cols-[1.1fr_1fr] md:pt-20">
        <div className="flex flex-col gap-6">
          <img src="/academy/DARF-Academy-principal-color-fondo-claro.svg" alt="DARF Academy" className="w-full max-w-[420px]" />
          <h1 className="text-5xl font-black leading-[1.02] tracking-[-0.03em] md:text-6xl">{ACADEMY.lema}</h1>
          <p className="max-w-xl text-lg leading-relaxed text-[#4a4357]">
            Talleres de teatro musical de DARF: canto, baile y actuación en ensayos de sábado, con una obra completa al final.
            Para entrar a un taller hay audición.
          </p>
          <div className="flex flex-wrap gap-3">
            <Cinta fondo={ACADEMY.mandarina} texto={ACADEMY.sala}>Young · 6 a 17</Cinta>
            <Cinta fondo={ACADEMY.indigo} texto="#fff" giro={2}>Adult · 18+</Cinta>
          </div>
        </div>
        <div aria-hidden="true" className="relative aspect-square overflow-hidden rounded-3xl" style={{ background: ACADEMY.luz }}>
          <span className="absolute left-[12%] top-[14%] text-[120px] font-black leading-none text-white/90">5, 6,</span>
          <span className="absolute bottom-[14%] right-[12%] text-[120px] font-black leading-none text-white/90">7, 8…</span>
        </div>
      </section>

      <section id="talleres" className="mx-auto max-w-[1200px] px-5">
        <h2 className="mb-2 text-3xl font-black tracking-[-0.02em] md:text-4xl">Talleres</h2>
        <p className="mb-8 text-[#4a4357]">Cada taller monta su propia obra. Elige el de tu grupo.</p>
        {vigentes.length ? (
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {vigentes.map((p, i) => <li key={p.id}><TallerCard p={p} audicion={audiciones[i][0] ?? null} /></li>)}
          </ul>
        ) : <p className="rounded-2xl bg-white p-6 text-[#4a4357]">Pronto anunciamos los talleres del próximo ciclo.</p>}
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

function TallerCard({ p, audicion }: { p: PublicProduction; audicion: { id: string; titulo: string } | null }) {
  const t = getTheme(p);
  const poster = posterUrl(p, "tarjeta-celular") ?? posterUrl(p, "destacada");
  const g = grupoAcademy(p);
  const grupo = g ? GRUPOS_ACADEMY[g] : null;
  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-2xl bg-white shadow-sm transition hover:shadow-lg">
      <Link href={`/academy/${p.id}`} className="block">
        <div className="relative aspect-[3/4] overflow-hidden" style={{ background: t?.fondo ?? ACADEMY.sala }}>
          {poster ? <Image src={poster.url} alt={p.nombre} fill sizes="(min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.03]" />
            : t ? <Image src={t.logo} alt={p.nombre} fill sizes="30vw" className="object-contain p-10" /> : null}
          {grupo && <span className="absolute left-3 top-3 -rotate-3 px-3 py-1 text-xs font-black uppercase italic" style={{ background: grupo.fondo, color: grupo.texto }}>{grupo.label} · {grupo.edades}</span>}
        </div>
        <div className="flex items-center justify-between gap-3 p-4">
          <div>
            <p className="text-lg font-extrabold leading-tight">{p.nombre}</p>
            <p className="text-sm text-[#4a4357]">{ETIQUETA_ESTADO[p.estadoPublico]}</p>
          </div>
          <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-[#4a4357]">Presentado por<br />DARF Productions</span>
        </div>
      </Link>
      {audicion && (
        <Link href={`/audiciones/${audicion.id}`} className="mx-4 mb-4 mt-auto flex items-center justify-between gap-2 rounded-full px-5 py-2.5 text-sm font-black uppercase tracking-[0.08em]" style={{ background: ACADEMY.mandarina, color: ACADEMY.sala }}>
          Audición abierta · Inscríbete <span aria-hidden="true">&rsaquo;</span>
        </Link>
      )}
    </article>
  );
}
