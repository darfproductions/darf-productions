import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ProgramaView } from "@/components/programa/ProgramaView";
import { getProductionContent } from "@/lib/production-content";
import { assetUrl, getProduction } from "@/lib/productions";
import { getProgram } from "@/lib/program";

export async function generateMetadata({ params }: PageProps<"/programa/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const data = await getProduction(slug);
  return { title: data ? `Programa · ${data.production.nombre}` : "Programa" };
}

// Programa de mano digital: se abre con el QR de la sala. Se llena solo con la obra
// (reparto, ensamble, canciones, equipos, agradecimientos) más notas de dirección y patrocinadores.
export default async function Programa({ params }: PageProps<"/programa/[slug]">) {
  const { slug } = await params;
  const data = await getProduction(slug);
  if (!data) notFound();
  const { page, sponsors } = await getProgram(slug);
  if (!page) notFound();
  // Enlace o archivo: el QR y "Programa de mano" llevan directo ahí.
  if (page.modo === "enlace" && page.enlace_url) redirect(page.enlace_url);
  if (page.modo === "archivo" && page.archivo_path) redirect(assetUrl(page.archivo_path));
  const c = await getProductionContent(data.production.id);
  return <ProgramaView production={data.production} performances={data.performances} c={c} page={page} sponsors={sponsors} />;
}
