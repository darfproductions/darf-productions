import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { claveCandidato } from "@/lib/cobros-rules";
import { VistaCobro } from "./VistaCobro";
import { getCandidatos, getCobroPersonas, getCobros } from "@/lib/cobros";
import { signDocs } from "@/lib/members";
import { can } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Cobro extra" };

// Un cobro extra (0202): quién pagó, quién avisó «Ya pagué» (se confirma aquí), quién debe; recibir, perdonar, agregar o quitar.
export default async function Cobro({ params }: PageProps<"/panel/producciones/[id]/expedientes/cobros/[cobro]">) {
  const { id, cobro } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(cobro)) notFound();
  const access = await requirePanel(`/panel/producciones/${id}/expedientes/cobros/${cobro}`);
  if (!can(access, id, "mensualidades.gestionar")) redirect(`/panel/producciones/${id}/expedientes`);
  const [cobros, personas, candidatos] = await Promise.all([getCobros(id), getCobroPersonas(cobro), getCandidatos(id)]);
  const c = cobros.find((x) => x.id === cobro);
  if (!c) notFound();
  const supabase = await createClient();
  const [{ data: obra }, telefonos] = await Promise.all([
    supabase.from("productions").select("nombre").eq("id", id).maybeSingle(),
    supabase.from("person_files").select("user_id, telefono").in("user_id", personas.flatMap((p) => (p.user_id ? [p.user_id] : []))),
  ]);
  const tel = new Map(((telefonos.data ?? []) as { user_id: string; telefono: string | null }[]).map((t) => [t.user_id, t.telefono]));
  const urls = await signDocs(personas.map((p) => p.solicitud?.archivo_path ?? null));
  const dentro = new Set(personas.map(claveCandidato));
  const fuera = candidatos.filter((k) => !dentro.has(claveCandidato(k)));
  const nombreObra = (obra?.nombre as string) ?? id;

  return <VistaCobro id={id} c={c} personas={personas} fuera={fuera} tel={tel} urls={urls} nombreObra={nombreObra} />;
}
