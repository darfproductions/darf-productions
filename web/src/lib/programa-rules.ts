import type { ProductionContent } from "@/lib/production-content";
import type { ProgramPage } from "@/lib/program";

// Reglas puras del programa de mano (sin base): qué capítulos lleva y qué función es "esta noche".

const TZ = "America/Mexico_City";
const dia = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

/** La función de hoy (hora de México); si hay varias, la próxima en empezar o la última que ya empezó. */
export function funcionDeHoy<T extends { starts_at: string | null }>(funciones: T[], ahora: Date): T | null {
  const hoy = dia(ahora);
  const deHoy = funciones.filter((f) => f.starts_at && dia(new Date(f.starts_at)) === hoy)
    .sort((a, b) => a.starts_at!.localeCompare(b.starts_at!));
  if (!deHoy.length) return null;
  // Una función dura unas 3 horas: después de eso ya toca la siguiente del día.
  const limite = ahora.getTime() - 3 * 3600_000;
  return deHoy.find((f) => new Date(f.starts_at!).getTime() >= limite) ?? deHoy[deHoy.length - 1];
}

export const horaFuncion = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ }).format(new Date(iso)) : "";

export type SeccionPrograma = { id: string; titulo: string };

/** Capítulos del programa en orden, solo los que tienen contenido. */
export function seccionesPrograma(c: ProductionContent, page: Pick<ProgramPage, "notas_direccion" | "mostrar_canciones" | "mostrar_equipos" | "mostrar_agradecimientos">, patrocinadores: number): SeccionPrograma[] {
  const equipo = [c.creativo, c.produccion, c.crew, c.tecnico, c.staff].some((x) => x.length > 0);
  return ([
    [!!page.notas_direccion, "notas", "Notas"],
    [c.sinopsis.length > 0, "historia", "La historia"],
    [c.reparto.length + c.ensamble.length > 0, "reparto", "Reparto"],
    [page.mostrar_canciones && c.actos.length > 0, "canciones", "Canciones"],
    [page.mostrar_equipos && equipo, "equipo", "Equipo"],
    [page.mostrar_agradecimientos && c.agradecimientos.length > 0, "gracias", "Gracias"],
    [patrocinadores > 0, "patrocinadores", "Patrocinadores"],
  ] as const).filter(([on]) => on).map(([, id, titulo]) => ({ id, titulo }));
}
