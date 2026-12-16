// Fechas y dinero como los muestra la web: en español de México y con la hora de Querétaro.

const ZONA = "America/Mexico_City";

const SEMANA = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Día de la semana (0 = domingo), día, mes (0-11), hora (0-23) y minutos en la hora de México, sin importar la zona del teléfono. */
export function partesFecha(iso: string): { semana: number; dia: number; mes: number; hora: number; minutos: number } {
  const p: Record<string, string> = {};
  for (const x of new Intl.DateTimeFormat("en-US", { timeZone: ZONA, weekday: "short", day: "numeric", month: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso))) p[x.type] = x.value;
  return { semana: SEMANA.indexOf(p.weekday), dia: Number(p.day), mes: Number(p.month) - 1, hora: Number(p.hour) % 24, minutos: Number(p.minute) };
}

export function fechaLarga(iso: string): string {
  const s = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function fechaCorta(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, day: "numeric", month: "short" }).format(new Date(iso)).replace(".", "");
}

export function hora(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).replace(/\s?a\.\s?m\./, " a. m.").replace(/\s?p\.\s?m\./, " p. m.");
}

export function dinero(n: number): string {
  return "$" + n.toLocaleString("es-MX", { maximumFractionDigits: 0 });
}

/** Saludo según la hora de Querétaro. */
export function saludo(ahora = new Date()): string {
  const h = Number(new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "numeric", hour12: false }).format(ahora));
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

/** "19:00" en hora de México (para columnas angostas y boletos). */
export function hora24(iso: string): string {
  const p = partesFecha(iso);
  return `${p.hora}:${String(p.minutos).padStart(2, "0")}`;
}
