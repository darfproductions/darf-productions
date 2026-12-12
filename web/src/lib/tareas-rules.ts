// Tareas con fotos (0171). Funciones puras, con pruebas en tareas-rules.test.ts.

export const MAX_FOTOS = 10;

export type TareaPersona = { id: string; nombre: string };
export type TareaFoto = { id: string; path: string; mia: boolean; subida_por: string; url?: string | null };
export type Tarea = {
  id: string;
  production_id: string;
  obra: string;
  titulo: string;
  descripcion: string | null;
  vence: string | null;
  estado: "pendiente" | "lista";
  personas: TareaPersona[];
  hecha_por: string | null;
  hecha_at: string | null;
  nota: string | null;
  creada_por: string | null;
  created_at: string;
  fotos: TareaFoto[];
};
export type PersonaAsignable = { user_id: string; nombre: string; grupo: "equipo" | "elenco" };

/** Fecha de hoy en México (AAAA-MM-DD). */
export function hoyMexico(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);

/** "Para hoy", "Para mañana", "Venció hace 2 días", "Para el 20 de diciembre". `tarde`: ya pasó la fecha. */
export function venceTexto(vence: string | null, hoy: string): { texto: string; tarde: boolean } | null {
  if (!vence) return null;
  const d = dias(hoy, vence);
  if (d === 0) return { texto: "Para hoy", tarde: false };
  if (d === 1) return { texto: "Para mañana", tarde: false };
  if (d === -1) return { texto: "Venció ayer", tarde: true };
  if (d < -1) return { texto: `Venció hace ${-d} días`, tarde: true };
  const fecha = new Date(`${vence}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "UTC" });
  return { texto: `Para el ${fecha}`, tarde: false };
}

/** "Ana, Luis y 3 más". */
export function nombresCortos(personas: { nombre: string }[], max = 3): string {
  const n = personas.map((p) => p.nombre);
  if (n.length <= max) return n.length <= 1 ? (n[0] ?? "") : `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
  return `${n.slice(0, max).join(", ")} y ${n.length - max} más`;
}

/** Extensión del archivo según su tipo. */
export function extension(tipo: string): string {
  return tipo === "image/webp" ? "webp" : tipo === "image/png" ? "png" : "jpg";
}

/** Ruta de una foto en la carpeta privada "tareas": <obra>/<tarea>/<archivo>. */
export function rutaFoto(pid: string, tareaId: string, tipo: string, ahora = Date.now()): string {
  return `${pid}/${tareaId}/foto-${ahora.toString(36)}-${Math.random().toString(36).slice(2, 6)}.${extension(tipo)}`;
}
