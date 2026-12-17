import { ACCESO_FAN, type AccesoFan } from "@/lib/credencial-fan-rules";
import { numeroSocio } from "@/lib/fanzone-rules";
import { permisosEvento, type PanelAccessData } from "@/lib/panel-nav";
import { supabase } from "~/lib/supabase";

// Eventos de DARF en la app (fase 6d): la puerta del evento (validar credenciales y marcar llegadas) y aprobar
// pagos de quienes apartaron. Crear y editar eventos sigue en la web (panel/eventos). Mismas funciones de la base
// que components/panel/EventosLista.tsx y validarCredencial().

export type EventoEquipo = {
  id: string; production_id: string | null; tipo: string; titulo: string; lugar: string | null; inicia: string | null; cuando: string | null;
  cupo: number | null; abierto: boolean; cancelado_at: string | null; obra: string | null;
  puede: ReturnType<typeof permisosEvento>;
};
export type PersonaEvento = {
  user_id: string; nombre: string; telefono: string | null; numero: number | null; llegada_at: string | null;
  orden_id: string | null; orden_codigo: string | null; orden_status: "pendiente" | "aprobado" | null; orden_monto: number | null; orden_expira: string | null;
};
export type Lectura = { pasa: boolean; titulo: string; nombre?: string; detalle?: string; foto?: string | null; tono: "ok" | "neutro" | "error" };

type Fila = Omit<EventoEquipo, "cuando" | "obra" | "puede"> & { performances: { starts_at: string } | null; productions: { nombre: string } | null };

function armar(a: PanelAccessData, e: Fila): EventoEquipo {
  const { performances, productions, ...resto } = e;
  return { ...resto, cuando: performances?.starts_at ?? e.inicia, obra: productions?.nombre ?? null, puede: permisosEvento(a, e) };
}

const SELECT = "id, production_id, tipo, titulo, lugar, inicia, cupo, abierto, cancelado_at, performances(starts_at), productions(nombre)";

/** Eventos de hoy en adelante (y los de las últimas 12 h) donde me toca la puerta o los cobros. */
export async function leerMisEventos(a: PanelAccessData): Promise<EventoEquipo[]> {
  const { data, error } = await supabase.from("fan_encuentros").select(SELECT).is("cancelado_at", null).limit(200);
  if (error) throw new Error(error.message);
  const desde = Date.now() - 12 * 3600_000;
  return ((data ?? []) as unknown as Fila[]).map((e) => armar(a, e))
    .filter((e) => (e.puede.puerta || e.puede.cobros) && (!e.cuando || Date.parse(e.cuando) > desde))
    .sort((x, y) => (x.cuando ?? "9").localeCompare(y.cuando ?? "9"));
}

export async function leerEvento(a: PanelAccessData, eid: string) {
  const [{ data, error }, personas] = await Promise.all([
    supabase.from("fan_encuentros").select(SELECT).eq("id", eid).maybeSingle(),
    supabase.rpc("fan_encuentro_personas", { eid }),
  ]);
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    evento: armar(a, data as unknown as Fila),
    personas: ((personas.data ?? []) as PersonaEvento[]).sort((x, y) => (x.nombre ?? "").localeCompare(y.nombre ?? "", "es")),
  };
}

export async function validarCredencial(eid: string, code: string): Promise<Lectura> {
  const { data, error } = await supabase.rpc("fan_checkin", { eid, p_code: code });
  if (error) return { pasa: false, tono: "error", titulo: "No se pudo validar", detalle: error.message };
  const r = data as { resultado: AccesoFan; nombre?: string; foto_path?: string | null; numero?: number; fundador?: boolean; llegada?: string; nivel?: string };
  const hora = r.llegada ? new Intl.DateTimeFormat("es-MX", { hour: "numeric", hourCycle: "h23", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(r.llegada)) : "";
  if (r.resultado === "no_encontrado") return { pasa: false, tono: "error", titulo: ACCESO_FAN.no_encontrado.titulo, detalle: "Revisa el código o pide a la persona que abra su credencial en Mi cuenta." };
  const foto = r.foto_path ? (await supabase.storage.from("avatares").createSignedUrl(r.foto_path, 600)).data?.signedUrl ?? null : null;
  const detalle = [r.nivel === "equipo" ? "Equipo DARF" : null, r.numero ? `Socio ${numeroSocio(r.numero)}${r.fundador ? " · Fan fundador" : ""}` : null].filter(Boolean).join(" · ") || undefined;
  const base = { nombre: r.nombre ?? "", foto, detalle };
  if (r.resultado === "ok") return { ...base, pasa: true, tono: "ok", titulo: `${ACCESO_FAN.ok.titulo} · ${hora}` };
  if (r.resultado === "ya") return { ...base, pasa: false, tono: "neutro", titulo: `${ACCESO_FAN.ya.titulo} a las ${hora}` };
  if (r.resultado === "sin_pago") return { ...base, pasa: false, tono: "error", titulo: ACCESO_FAN.sin_pago.titulo, detalle: "Revisa su pago en la lista y apruébalo para que pueda pasar." };
  return { ...base, pasa: false, tono: "error", titulo: ACCESO_FAN[r.resultado]?.titulo ?? "No puede pasar" };
}

export const accionesEvento = {
  llegada: (eid: string, uid: string, on: boolean) => supabase.rpc("evento_marcar", { eid, uid, p_on: on }),
  pago: (orden: string, aprobar: boolean) => supabase.rpc("evento_orden_revisar", { oid: orden, p_aprobar: aprobar }),
  abrir: (eid: string, on: boolean) => supabase.rpc("evento_abrir", { eid, p_on: on }),
};
