import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AcademyBarra } from "@/components/academy/AcademyBarra";
import { ProductionView } from "@/components/ProductionView";
import { getAcademyPublica, puedeVerAcademy } from "@/lib/academy";
import { esDeAcademy } from "@/lib/academy-rules";
import { getSession } from "@/lib/auth";
import { getCapa } from "@/lib/obra-capa";
import { getPanelAccess } from "@/lib/permissions";
import { getProduction } from "@/lib/productions";
import { cleanSellerCode } from "@/lib/seller-rules";

// DARF Academy (0187, fase 1): la página de una obra de Academy. Es la misma plantilla de obra
// (funciones, boletos, elenco) con la barra de Academy encima; la venta de sus obras sale de aquí.
export async function generateMetadata({ params }: PageProps<"/academy/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [data, publica] = await Promise.all([getProduction(slug), getAcademyPublica()]);
  if (!data) return { title: "DARF Academy" };
  const p = data.production;
  const description = p.frase?.trim() || `Funciones, boletos y elenco de ${p.nombre}, un taller de DARF Academy presentado por DARF Productions.`;
  return {
    title: `${p.nombre} · DARF Academy`,
    description,
    alternates: { canonical: `/academy/${p.id}` },
    openGraph: { title: `${p.nombre} · DARF Academy`, description, url: `/academy/${p.id}` },
    robots: publica ? undefined : { index: false, follow: false },
  };
}

export default async function ObraAcademy({ params, searchParams }: PageProps<"/academy/[slug]">) {
  const { slug } = await params;
  const v = (await searchParams).v;
  const [data, publica, session] = await Promise.all([getProduction(slug), getAcademyPublica(), getSession()]);
  const access = session ? await getPanelAccess(session) : null;
  if (!puedeVerAcademy(publica, access) || !data) notFound();
  const p = data.production;
  // Una obra de Productions no vive aquí.
  if (!esDeAcademy(p)) redirect(`/producciones/${p.id}${typeof v === "string" ? `?v=${encodeURIComponent(v)}` : ""}`);
  const vendedor = cleanSellerCode(v);
  const capa = session ? await getCapa(p.id, "fans") : {};
  return (
    <>
      <AcademyBarra publica={publica} aqui={{ href: `/academy/${p.id}`, label: p.nombre }} />
      <ProductionView data={data} vendedor={vendedor} capa={capa} academy />
    </>
  );
}
