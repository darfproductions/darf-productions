import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Card, PanelTitle } from "@/components/panel/ui";
import { TareaCard } from "@/components/tareas/TareaCard";
import { can } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { personasAsignables, tareasDeObra } from "@/lib/tareas-datos";
import { hoyMexico } from "@/lib/tareas-rules";
import { NuevaTarea } from "./NuevaTarea";

export const metadata: Metadata = { title: "Tareas" };

// Tareas con fotos (0171): las asigna quien maneja el equipo de la obra (equipo.gestionar).
export default async function TareasObra({ params }: PageProps<"/panel/producciones/[id]/tareas">) {
  const { id } = await params;
  const access = await requirePanel(`/panel/producciones/${id}/tareas`);
  if (!can(access, id, "equipo.gestionar")) redirect(`/panel/producciones/${id}`);
  const [tareas, personas] = await Promise.all([tareasDeObra(id), personasAsignables(id)]);
  const hoy = hoyMexico();
  const pendientes = tareas.filter((t) => t.estado === "pendiente");
  const listas = tareas.filter((t) => t.estado === "lista");
  return (
    <>
      <PanelTitle eyebrow="Equipo" title="Tareas">
        Asigna una tarea a alguien del equipo o del elenco. Le llega un aviso y la ve en Mi cuenta. Queda lista con que una de esas personas la marque; puede subir fotos de lo que hizo si quiere.
      </PanelTitle>
      <Card>
        <h2 className="mb-3 text-lg font-bold">Nueva tarea</h2>
        <NuevaTarea pid={id} personas={personas} hoy={hoy} />
      </Card>
      <section className="mt-8 flex flex-col gap-3">
        <h2 className="text-lg font-bold">Pendientes ({pendientes.length})</h2>
        {pendientes.length === 0 && <p className="text-sm text-texto-2">No hay tareas pendientes.</p>}
        {pendientes.map((t) => <TareaCard key={t.id} tarea={t} modo="panel" hoy={hoy} />)}
      </section>
      {listas.length > 0 && (
        <section className="mt-8 flex flex-col gap-3">
          <h2 className="text-lg font-bold">Listas ({listas.length})</h2>
          {listas.map((t) => <TareaCard key={t.id} tarea={t} modo="panel" hoy={hoy} />)}
        </section>
      )}
    </>
  );
}
