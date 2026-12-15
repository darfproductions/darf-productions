import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { supabase } from "~/lib/supabase";

// Día de función sin internet (0180). Mientras hay conexión, la app baja un respaldo compacto de la función
// (puerta_respaldo) y lo guarda comprimido en el teléfono. Si se cae el internet o el servidor, UN teléfono sigue:
// valida contra el respaldo, apunta entradas, entregas y ventas en taquilla (efectivo, entrada general) y, al volver
// la conexión, lo sube todo con puerta_sincronizar (idempotente por local_id) y muestra lo que hay que revisar.

/** Respaldo tal cual lo arma la base. Tiempos en segundos unix. */
export type Respaldo = {
  v: number; g: number;
  f: [string, number, string];
  o: [string, string][];
  z: [string, string, number, number][];
  /** [huella, ref, orden, lugar (texto o posición en z), estado 0 ok/1 cancelado/2 no aprobado, entró, beneficios?] */
  b: [string, string, number, string | number, number, number, ([number, number][] | undefined)?][];
  /** Beneficios que se entregan en puerta (si la base ya los manda). */
  e?: [string, string, string][];
};
export type Registro =
  | { tipo: "entrada"; local_id: string; token: string | null; ref: string | null; huella: string; at: string; dudoso: boolean }
  | { tipo: "entrega"; local_id: string; ref: string; beneficio_id: string; at: string }
  | { tipo: "venta"; local_id: string; zone_id: string; cantidad: number; nombre: string; telefono: string; monto: number; seller_codigo: string | null; at: string };
export type SesionLocal = { funcion: string; dispositivo: string; desde: string; registros: Registro[] };
export type Resultado = { local_id: string; resultado: string; detalle?: Record<string, unknown> | null };
export type Subida = { sesion_id: string; desde: string; hasta: string; registros: Registro[]; resultados: Resultado[] };

const LLAVE_R = (f: string) => `darf.respaldo.${f}`;
const LLAVE_S = (f: string) => `darf.sin-internet.${f}`;
const LLAVE_U = (f: string) => `darf.subida.${f}`;

// ── Guardado comprimido ────────────────────────────────────────────────────────────────────
const aB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function comprimir(texto: string): Promise<string> {
  if (typeof CompressionStream === "undefined") return `j:${texto}`;
  const flujo = new Blob([texto]).stream().pipeThrough(new CompressionStream("gzip"));
  return `z:${aB64(new Uint8Array(await new Response(flujo).arrayBuffer()))}`;
}
async function descomprimir(v: string): Promise<string> {
  if (v.startsWith("j:")) return v.slice(2);
  const flujo = new Blob([deB64(v.slice(2)) as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(flujo).text();
}
async function leerJson<T>(llave: string): Promise<T | null> {
  const { value } = await Preferences.get({ key: llave });
  if (!value) return null;
  try { return JSON.parse(value.startsWith("j:") || value.startsWith("z:") ? await descomprimir(value) : value) as T; } catch { return null; }
}

// ── Respaldo ────────────────────────────────────────────────────────────────────────────────
/** Baja el respaldo de la función y lo guarda. Falla si no hay conexión. */
export async function bajarRespaldo(funcion: string, pid?: string): Promise<Respaldo> {
  const { data, error } = await supabase.rpc("puerta_respaldo", { p_performance: funcion });
  if (error) throw new Error(error.message === "No autorizado" ? "No puedes trabajar la puerta de esta función." : "Sin conexión con DARF.");
  const r = data as Respaldo;
  await Preferences.set({ key: LLAVE_R(funcion), value: await comprimir(JSON.stringify(r)) });
  if (pid) await Preferences.set({ key: `darf.respaldo-obra.${pid}`, value: funcion });
  return r;
}
/** La última función respaldada de una obra (para abrir el día de función sin internet). */
export const ultimaRespaldada = async (pid: string) => (await Preferences.get({ key: `darf.respaldo-obra.${pid}` })).value;
export const leerRespaldo = (funcion: string) => leerJson<Respaldo>(LLAVE_R(funcion));

/** Huella del QR igual que la base: 16 caracteres de sha256(lower(token)) en hex. */
export async function huella(token: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token.trim().toLowerCase()));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

// ── Sesión local (un solo teléfono) ─────────────────────────────────────────────────────────
export async function dispositivo(): Promise<string> {
  const { value } = await Preferences.get({ key: "darf.dispositivo" });
  if (value) return value;
  const id = `${Capacitor.getPlatform()}-${crypto.randomUUID().slice(0, 8)}`;
  await Preferences.set({ key: "darf.dispositivo", value: id });
  return id;
}
export const leerSesion = (funcion: string) => leerJson<SesionLocal>(LLAVE_S(funcion));
export async function guardarSesion(s: SesionLocal): Promise<void> {
  await Preferences.set({ key: LLAVE_S(s.funcion), value: JSON.stringify(s) });
}
export async function empezarSesion(funcion: string): Promise<SesionLocal> {
  const ya = await leerSesion(funcion);
  if (ya) return ya;
  const s = { funcion, dispositivo: await dispositivo(), desde: new Date().toISOString(), registros: [] };
  await guardarSesion(s);
  return s;
}
export async function agregar(s: SesionLocal, r: Registro): Promise<SesionLocal> {
  const nueva = { ...s, registros: [...s.registros, r] };
  await guardarSesion(nueva);
  return nueva;
}
export const nuevoId = () => crypto.randomUUID();

// ── Validar sin internet ────────────────────────────────────────────────────────────────────
export type Boleto = { huella: string; ref: string; comprador: string; orden: string; lugar: string; estado: number; entro: number; beneficios: { id: string; nombre: string; entregado: number }[]; deOrden: [number, number] };
export type Local =
  | { r: "ok" | "ya_usado" | "cancelado" | "no_aprobado"; b: Boleto; cuando?: string }
  | { r: "no_encontrado"; token: string; huella: string };

export function boletos(resp: Respaldo, s: SesionLocal | null): Boleto[] {
  const entradas = new Map((s?.registros ?? []).flatMap((x) => (x.tipo === "entrada" ? [[x.huella, x.at] as const] : [])));
  const entregas = new Map((s?.registros ?? []).flatMap((x) => (x.tipo === "entrega" ? [[`${x.ref}|${x.beneficio_id}`, x.at] as const] : [])));
  const porOrden = new Map<number, number>();
  for (const b of resp.b) porOrden.set(b[2], (porOrden.get(b[2]) ?? 0) + 1);
  const vistos = new Map<number, number>();
  return resp.b.map((b) => {
    const n = (vistos.get(b[2]) ?? 0) + 1; vistos.set(b[2], n);
    const local = entradas.get(b[0]);
    return {
      huella: b[0], ref: b[1], orden: resp.o[b[2]]?.[0] ?? "", comprador: resp.o[b[2]]?.[1] ?? "",
      lugar: typeof b[3] === "number" ? `General · ${resp.z[b[3]]?.[1] ?? ""}` : b[3],
      estado: b[4], entro: b[5] || (local ? Math.floor(new Date(local).getTime() / 1000) : 0),
      beneficios: (b[6] ?? []).flatMap(([i, ent]) => {
        const e = resp.e?.[i];
        if (!e) return [];
        const l = entregas.get(`${b[1]}|${e[0]}`);
        return [{ id: e[0], nombre: e[1], entregado: ent || (l ? Math.floor(new Date(l).getTime() / 1000) : 0) }];
      }),
      deOrden: [n, porOrden.get(b[2]) ?? 1],
    };
  });
}

export async function validar(resp: Respaldo, s: SesionLocal | null, token: string): Promise<Local> {
  const h = await huella(token);
  const b = boletos(resp, s).find((x) => x.huella === h);
  if (!b) return { r: "no_encontrado", token: token.trim(), huella: h };
  if (b.estado === 1) return { r: "cancelado", b };
  if (b.estado === 2) return { r: "no_aprobado", b };
  if (b.entro) return { r: "ya_usado", b, cuando: new Date(b.entro * 1000).toISOString() };
  return { r: "ok", b };
}

/** Zonas de entrada general con lo que queda, descontando lo vendido en este teléfono. */
export function zonas(resp: Respaldo, s: SesionLocal | null) {
  return resp.z.map(([id, nombre, precio, disp]) => {
    const vendidas = (s?.registros ?? []).reduce((n, x) => n + (x.tipo === "venta" && x.zone_id === id ? x.cantidad : 0), 0);
    return { id, nombre, precio: Number(precio), quedan: Math.max(0, disp - vendidas), vendidas };
  });
}

// ── Conexión ────────────────────────────────────────────────────────────────────────────────
/** ¿Hay conexión con DARF? (internet y servidor). Se prueba con una llamada corta. */
export async function hayConexion(funcion: string, ms = 5000): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  try {
    const r = await Promise.race([
      supabase.rpc("puerta_conteo", { p_performance: funcion }),
      new Promise<never>((_, no) => setTimeout(() => no(new Error("tiempo")), ms)),
    ]);
    return !r.error || !/fetch|network|Failed/i.test(r.error.message);
  } catch { return false; }
}

// ── Subir ───────────────────────────────────────────────────────────────────────────────────
/** Sube lo que se hizo sin internet. Los 'error' se quedan en el teléfono para reintentar; lo demás se borra. */
export async function subir(s: SesionLocal): Promise<Subida> {
  const hasta = new Date().toISOString();
  const registros = s.registros.map((r) => (r.tipo === "entrada" ? (r.token ? { tipo: r.tipo, local_id: r.local_id, token: r.token, at: r.at, dudoso: r.dudoso } : { tipo: r.tipo, local_id: r.local_id, ref: r.ref, at: r.at, dudoso: r.dudoso }) : r));
  const { data, error } = await supabase.rpc("puerta_sincronizar", { p_performance: s.funcion, p_dispositivo: s.dispositivo, p_desde: s.desde, p_hasta: hasta, p_registros: registros });
  if (error) throw new Error(/fetch|network|Failed/i.test(error.message) ? "Todavía no hay conexión con DARF." : error.message);
  const res = data as { sesion_id: string; resultados: Resultado[] };
  const fallaron = new Set(res.resultados.filter((x) => x.resultado === "error").map((x) => x.local_id));
  const subida: Subida = { sesion_id: res.sesion_id, desde: s.desde, hasta, registros: s.registros, resultados: res.resultados };
  await Preferences.set({ key: LLAVE_U(s.funcion), value: JSON.stringify(subida) });
  if (fallaron.size) await guardarSesion({ ...s, registros: s.registros.filter((r) => fallaron.has(r.local_id)) });
  else await Preferences.remove({ key: LLAVE_S(s.funcion) });
  return subida;
}
export const leerSubida = (funcion: string) => leerJson<Subida>(LLAVE_U(funcion));
export const olvidarSubida = (funcion: string) => Preferences.remove({ key: LLAVE_U(funcion) });
