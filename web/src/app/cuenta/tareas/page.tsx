import type { Metadata } from "next";
import Link from "next/link";
import { Icono } from "@/components/Icono";
import { PageHeading } from "@/components/PageHeading";
import { TareaCard } from "@/components/tareas/TareaCard";
import { requireSession } from "@/lib/auth";
import { misTareas } from "@/lib/tareas-datos";
import { hoyMexico } from "@/lib/tareas-rules";

export const metadata: Metadata = { title: "Mis tareas" };

// Mis tareas (0171): las que me asignaron en mis obras. Las marco listas y, si quiero, subo fotos.
export default async function MisTareas() {
  await requireSession("/cuenta/tareas");
  const tareas = await misTareas();
  const hoy = hoyMexico();
  const pendientes = tareas.filter((t) => t.estado === "pendiente");
  const listas = tareas.filter((t) => t.estado === "lista");
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-5 pb-16 md:px-8">
      <PageHeading eyebrow="Mi cuenta" title="Mis tareas">
        Lo que te pidieron en tus obras. Cuando la termines, márcala como lista; las fotos son opcionales.
      </PageHeading>
      <Link href="/cuenta" className="text-sm font-bold text-violeta-claro"><Icono nombre="flecha-izq" /> Mi cuenta</Link>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Pendientes ({pendientes.length})</h2>
        {pendientes.length === 0 && <p className="text-sm text-texto-2">No tienes tareas pendientes.</p>}
        {pendientes.map((t) => <TareaCard key={t.id} tarea={t} modo="cuenta" hoy={hoy} />)}
      </section>
      {listas.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">Listas ({listas.length})</h2>
          {listas.map((t) => <TareaCard key={t.id} tarea={t} modo="cuenta" hoy={hoy} />)}
        </section>
      )}
    </main>
  );
}
