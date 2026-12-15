import { isoMx } from "./dates";

// Calendario del panel (0178): ensayos, llamados, funciones, juntas, montajes, eventos, audiciones y showcases.

export type TipoAgenda = "ensayo" | "llamado" | "funcion" | "junta" | "montaje" | "otro" | "evento" | "audicion" | "showcase";
export const TIPOS_AGENDA: { id: TipoAgenda; label: string; color: string }[] = [
  { id: "funcion", label: "Funciones", color: "#ffe6a8" },
  { id: "ensayo", label: "Ensayos", color: "#c9b2ff" },
  { id: "llamado", label: "Llamados", color: "#ffb8ec" },
  { id: "junta", label: "Juntas", color: "#9fe2ff" },
  { id: "montaje", label: "Montajes", color: "#b9ffe0" },
  { id: "otro", label: "Otras reuniones", color: "#d8d2e6" },
  { id: "evento", label: "Eventos", color: "#ffcf9f" },
  { id: "audicion", label: "Audiciones", color: "#ff8fa3" },
  { id: "showcase", label: "Showcases", color: "#a8f0ff" },
];
export const colorAgenda = (t: string) => TIPOS_AGENDA.find((x) => x.id === t)?.color ?? "#d8d2e6";

export type EventoAgenda = { uid: string; tipo: string; titulo: string; inicia: string; termina: string | null; lugar: string | null; detalle: string | null; ruta: string; production_id: string | null };

/** Mes "2026-12" válido o el actual. */
export function mesValido(v: unknown, hoy: string): string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : hoy.slice(0, 7);
}
export function moverMes(mes: string, d: number): string {
  const [y, m] = mes.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 + d, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Semanas del mes (lunes a domingo) con sus fechas "2026-12-01"; los días de otros meses también, para llenar la cuadrícula. */
export function semanasDelMes(mes: string): { fecha: string; delMes: boolean }[][] {
  const [y, m] = mes.split("-").map(Number);
  const primero = new Date(Date.UTC(y, m - 1, 1));
  const inicio = new Date(primero);
  inicio.setUTCDate(1 - ((primero.getUTCDay() + 6) % 7));
  const ultimo = new Date(Date.UTC(y, m, 0));
  const semanas: { fecha: string; delMes: boolean }[][] = [];
  for (const d = new Date(inicio); d <= ultimo || semanas.at(-1)?.length !== 7; d.setUTCDate(d.getUTCDate() + 1)) {
    if (!semanas.length || semanas.at(-1)!.length === 7) semanas.push([]);
    semanas.at(-1)!.push({ fecha: d.toISOString().slice(0, 10), delMes: d.getUTCMonth() === m - 1 });
  }
  return semanas;
}

/** Eventos agrupados por su día en México. */
export function porDia(eventos: EventoAgenda[]): Map<string, EventoAgenda[]> {
  const r = new Map<string, EventoAgenda[]>();
  for (const e of [...eventos].sort((a, b) => a.inicia.localeCompare(b.inicia))) {
    const dia = isoMx(new Date(e.inicia));
    r.set(dia, [...(r.get(dia) ?? []), e]);
  }
  return r;
}

/** Filtro de tipos desde la URL ("ensayo,funcion"); vacío = todos. */
export function tiposDeUrl(v: unknown): Set<string> {
  const ok = new Set(TIPOS_AGENDA.map((t) => t.id as string));
  return new Set(typeof v === "string" ? v.split(",").filter((t) => ok.has(t)) : []);
}

/** Rango UTC para pedir el mes completo de la cuadrícula (con un día de margen por la zona horaria). */
export function rangoMes(mes: string): { desde: string; hasta: string } {
  const s = semanasDelMes(mes);
  const desde = new Date(`${s[0][0].fecha}T00:00:00Z`); desde.setUTCDate(desde.getUTCDate() - 1);
  const hasta = new Date(`${s.at(-1)!.at(-1)!.fecha}T00:00:00Z`); hasta.setUTCDate(hasta.getUTCDate() + 2);
  return { desde: desde.toISOString(), hasta: hasta.toISOString() };
}
