import type { Metadata } from "next";
import Link from "next/link";
import { Icono } from "@/components/Icono";
import { PageHeading } from "@/components/PageHeading";
import { requireSession } from "@/lib/auth";
import { getMisRequisitos, signPersonales } from "@/lib/personales";
import { listaFalta, pasoHref, TIPOS_IDENTIFICACION } from "@/lib/requisitos-rules";
import { createClient } from "@/lib/supabase/server";
import { IdentificacionForm } from "./IdentificacionForm";
import { Volver } from "@/components/Volver";

export const metadata: Metadata = { title: "Antes de empezar" };

// 0174: lo que se pide al entrar a un taller u obra. A todos: correo y WhatsApp, y el expediente completo (con los
// datos de su madre, padre o tutor si es menor). Al equipo, además: identificación oficial y datos de pago.
export default async function Requisitos() {
  const session = await requireSession("/cuenta/requisitos");
  const supabase = await createClient();
  const [r, { data: exp }] = await Promise.all([getMisRequisitos(), supabase.rpc("mi_expediente")]);
  const ident = exp as { identificacion_tipo?: string | null; identificacion_path?: string | null; identificacion_at?: string | null } | null;
  const urls = await signPersonales([ident?.identificacion_path]);
  const verIdent = ident?.identificacion_path ? urls.get(ident.identificacion_path) : undefined;
  const pidenIdent = !!r?.pasos.some((p) => p.clave === "identificacion");

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-5 pb-16 md:px-8">
      <PageHeading eyebrow="Mi cuenta" title="Antes de empezar">
        Lo que necesitamos de ti para formar parte de un taller u obra de DARF. Lo llenas una vez y sirve para todas.
      </PageHeading>
      <Volver href="/cuenta" className="text-sm font-bold text-violeta-claro">Mi cuenta</Volver>

      {!r ? (
        <p className="rounded-2xl bg-telon p-5 text-texto-2">Cuando entres a un taller u obra, aquí te diremos qué necesitamos de ti.</p>
      ) : (
        <>
          {r.completo
            ? <p className="rounded-2xl bg-telon px-4 py-3 text-sm font-bold text-exito"><Icono nombre="check" /> Tienes todo listo.</p>
            : <p className="text-sm text-texto-2">{r.equipo ? "Como parte del equipo" : "Para empezar"} necesitamos estos datos. Completa cada paso; se guarda solo.</p>}
          <ol className="flex flex-col gap-3">
            {r.pasos.map((p, i) => (
              <li key={p.clave} className="flex items-center gap-4 rounded-2xl bg-telon p-4">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black ${p.completo ? "bg-[#14532d] text-[#bbf7d0]" : "bg-white/10"}`}>
                  {p.completo ? <Icono nombre="check" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block">{p.titulo}</b>
                  <span className="block text-sm text-texto-3">{p.completo ? "Listo" : `Falta: ${listaFalta(p.falta)}`}</span>
                </span>
                {!p.completo && p.clave !== "identificacion" && (
                  <Link href={pasoHref(p.clave)} className="shrink-0 rounded-full bg-texto px-4 py-2 text-xs font-bold text-sala">Completar</Link>
                )}
              </li>
            ))}
          </ol>
        </>
      )}

      {(pidenIdent || ident?.identificacion_path) && (
        <section id="identificacion" aria-labelledby="t-ident" className="scroll-mt-24 flex flex-col gap-3 rounded-2xl bg-telon p-6">
          <h2 id="t-ident" className="text-lg font-bold">Identificación oficial</h2>
          {ident?.identificacion_path && (
            <p className="text-sm text-texto-2">
              <Icono nombre="check" /> {TIPOS_IDENTIFICACION[ident.identificacion_tipo ?? "otra"] ?? "Identificación"} guardada
              {verIdent && <> · <a href={verIdent} target="_blank" rel="noreferrer" className="font-bold text-violeta-claro underline">Ver archivo</a></>}
            </p>
          )}
          <IdentificacionForm uid={session.userId} tipoActual={ident?.identificacion_tipo ?? null} hay={!!ident?.identificacion_path} />
        </section>
      )}
    </main>
  );
}
