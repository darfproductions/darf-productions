import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCandidatos, getCobros } from "@/lib/cobros";
import { can } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { VistaCobros } from "./VistaCobros";

export const metadata: Metadata = { title: "Cobros extra" };


// Cobros aparte de la mensualidad (0202): vestuario, fotos, viaje… Se crean aquí y a cada quien le aparece en su cuenta con «Ya pagué».
export default async function Cobros({ params }: PageProps<"/panel/producciones/[id]/expedientes/cobros">) {
  const { id } = await params;
  const access = await requirePanel(`/panel/producciones/${id}/expedientes/cobros`);
  if (!can(access, id, "mensualidades.gestionar")) redirect(`/panel/producciones/${id}/expedientes`);
  const [cobros, candidatos] = await Promise.all([getCobros(id), getCandidatos(id)]);
  return <VistaCobros id={id} cobros={cobros} candidatos={candidatos} />;
}
