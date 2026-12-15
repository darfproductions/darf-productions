import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ProgramaView } from "@/components/programa/ProgramaView";
import { can } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { getProductionContent } from "@/lib/production-content";
import { getProduction } from "@/lib/productions";
import { getProgramBorrador, type ProgramPage } from "@/lib/program";

export const metadata: Metadata = { title: "Vista previa del programa", robots: { index: false } };

// Vista previa del programa de mano para quien lo edita: con lo guardado aunque no esté publicado, y con el elenco
// aún sin publicar. Siempre muestra la plantilla (el enlace o archivo se revisan desde el panel).
const SIN_CREAR: ProgramPage = {
  production_id: "", publicado: false, notas_direccion: null, firma_direccion: null, mensaje: null,
  mostrar_canciones: true, mostrar_equipos: true, mostrar_agradecimientos: true, modo: "plantilla", enlace_url: null, archivo_path: null,
};

export default async function VistaPrograma({ params }: PageProps<"/vista-previa/[id]/programa">) {
  const { id } = await params;
  const access = await requirePanel(`/vista-previa/${id}/programa`);
  if (!can(access, id, "programa.editar")) redirect(`/panel/producciones/${id}`);
  const data = await getProduction(id, { includeDrafts: true });
  if (!data) notFound();
  const [{ page, sponsors }, c] = await Promise.all([getProgramBorrador(id), getProductionContent(id, true)]);
  return <ProgramaView production={data.production} performances={data.performances} c={c} page={page ?? SIN_CREAR} sponsors={sponsors} vistaPrevia />;
}
