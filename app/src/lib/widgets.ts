import { Capacitor } from "@capacitor/core";
import { hasAnyAccess, myProductionIds, type PanelAccessData } from "@/lib/panel-nav";
import { leerOrdenes } from "~/lib/boletos";
import { leerCartelera } from "~/lib/datos";
import { DarfNativo, type NombreIcono } from "~/lib/nativo";
import { supabase } from "~/lib/supabase";
import { armarVistas, type ObraWidget, type Vistas } from "~/lib/widgets-vistas";

// Widgets (fase 6e). La app arma un resumen pequeño y lo guarda en el teléfono (llavero compartido en iOS,
// SharedPreferences en Android); los widgets solo lo dibujan, sin red ni sesión propia. Se actualiza al abrir
// la app y al volver a ella. Las cifras de ventas van marcadas como privadas: iOS las tapa con el teléfono bloqueado.

export type Instantanea = {
  /** Mi próximo boleto (la función más cercana que no ha pasado). */
  boleto: { obra: string; lugar: string; lugares: number; inicia: string; venue: string | null; zona: string | null; fondo: string | null; acento: string | null; texto: string | null } | null;
  /** La obra en cartelera con la función más próxima (para quien no tiene boletos). */
  cartelera: { id: string; obra: string; venue: string | null; desde: number; inicia: string | null } | null;
  /** Solo para el equipo. */
  equipo: { pendientes: number; obra: string | null; vendidos: number | null; funcion: string | null } | null;
  /** Fase 1 de widgets: la vista ya armada de cada widget nuevo (widgets-vistas.ts). */
  vistas: Vistas;
  /** Obras para elegir en el widget de ocupación (iOS 17+). */
  obras: ObraWidget[];
  actualizado: string;
};

const ahora = () => Date.now();

export async function miBoleto(uid: string): Promise<Instantanea["boleto"]> {
  const { ordenes } = await leerOrdenes(uid);
  const proximas = ordenes
    .filter((o) => o.status === "aprobado" && o.funcion?.starts_at && !o.funcion.cancelada_at && Date.parse(o.funcion.starts_at) > ahora() - 3 * 3600_000)
    .map((o) => ({ o, activos: o.boletos.filter((b) => b.is_active) }))
    .filter((x) => x.activos.length > 0)
    .sort((a, b) => a.o.funcion!.starts_at!.localeCompare(b.o.funcion!.starts_at!));
  const p = proximas[0];
  if (!p) return null;
  const lugares = p.activos.map((b) => b.etiqueta);
  return {
    obra: p.o.obra?.nombre ?? "DARF", lugar: lugares.length > 2 ? `${lugares.slice(0, 2).join(", ")} y ${lugares.length - 2} más` : lugares.join(", "),
    lugares: lugares.length, inicia: p.o.funcion!.starts_at!, zona: [...new Set(p.activos.map((b) => b.zona).filter(Boolean))].join(", ") || null, venue: p.o.funcion!.venue ?? p.o.obra?.venue ?? null,
    fondo: p.o.obra?.color_fondo ?? null, acento: p.o.obra?.color_acento ?? null, texto: p.o.obra?.color_texto ?? null,
  };
}

async function cartelera(): Promise<Instantanea["cartelera"]> {
  const { obras } = await leerCartelera();
  const ids = obras.filter((o) => !o.concluded && o.on_sale).map((o) => o.id);
  if (!ids.length) return null;
  const { data } = await supabase.from("performances").select("production_id, starts_at").in("production_id", ids).is("cancelada_at", null)
    .gt("starts_at", new Date().toISOString()).order("starts_at").limit(1);
  const f = (data ?? [])[0] as { production_id: string; starts_at: string } | undefined;
  const o = obras.find((x) => x.id === (f?.production_id ?? ids[0]))!;
  return { id: o.id, obra: o.nombre, venue: o.venue, desde: Number(o.price) || 0, inicia: f?.starts_at ?? null };
}

async function equipo(a: PanelAccessData): Promise<Instantanea["equipo"]> {
  const { data } = await supabase.rpc("panel_pendientes");
  const pendientes = ((data ?? []) as unknown[]).length;
  // La siguiente función de mis obras (hasta 3 h después de empezar) y cuántos lugares lleva vendidos.
  const ids = a.isDirector ? null : myProductionIds(a);
  let q = supabase.from("performances").select("id, starts_at, productions(nombre)").is("cancelada_at", null)
    .gt("starts_at", new Date(ahora() - 3 * 3600_000).toISOString()).order("starts_at").limit(1);
  if (ids) q = q.in("production_id", ids.length ? ids : ["-"]);
  const { data: fs } = await q;
  const f = (fs ?? [])[0] as unknown as { id: string; starts_at: string; productions: { nombre: string } | null } | undefined;
  const conteo = f ? (await supabase.rpc("puerta_conteo", { p_performance: f.id })).data as { vendidos: number } | null : null;
  return { pendientes, obra: f?.productions?.nombre ?? null, vendidos: conteo?.vendidos ?? null, funcion: f?.starts_at ?? null };
}

/** Arma el resumen y lo manda a los widgets. Nunca truena: si algo falla, se queda lo anterior. */
export async function actualizarWidgets(uid: string | null, acceso: PanelAccessData | null): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const conEquipo = !!acceso && hasAnyAccess(acceso);
    const [boleto, cart, eq, armadas] = await Promise.all([
      uid ? miBoleto(uid).catch(() => null) : Promise.resolve(null),
      cartelera().catch(() => null),
      acceso && conEquipo ? equipo(acceso).catch(() => null) : Promise.resolve(null),
      armarVistas(uid, uid ? acceso : null, conEquipo).catch(() => ({ vistas: {} as Vistas, obras: [] as ObraWidget[] })),
    ]);
    // Sin sesión (al cerrarla) todo lo personal va vacío, para que el widget no siga con datos de la cuenta anterior.
    // Las vistas vacías no se mandan: un null en la lista dejaba a todos los widgets de iPhone en blanco.
    const llenas = Object.fromEntries(Object.entries(armadas.vistas).filter(([, v]) => !!v)) as Vistas;
    const datos: Instantanea = { boleto, cartelera: cart, equipo: uid ? eq : null, vistas: llenas, obras: uid ? armadas.obras : [], actualizado: new Date().toISOString() };
    await DarfNativo.guardarWidget({ datos: JSON.stringify(datos) });
  } catch { /* los widgets se quedan con lo último que tenían */ }
}

// ──────── Ícono de la app ────────

const CLAVE = "darf.icono";
export type PreferenciaIcono = "auto" | NombreIcono;

export function preferenciaIcono(): PreferenciaIcono {
  try { return (localStorage.getItem(CLAVE) as PreferenciaIcono | null) ?? "auto"; } catch { return "auto"; }
}

export type EstatusIcono = { casa: boolean; socio: boolean; academy?: boolean };

/** El que toca por estatus: Casa DARF (holográfico) primero, luego alumno de DARF Academy (degradado de Academy),
 *  luego Club de Fans (dorado); si no, el principal. */
export function iconoPorEstatus(x: EstatusIcono): NombreIcono {
  return x.casa ? "casa" : x.academy ? "academy" : x.socio ? "dorado" : "principal";
}

/** Cambia el ícono solo si hace falta (iOS avisa con una ventana cada vez que cambia). */
export async function aplicarIcono(pref: PreferenciaIcono, estatus: EstatusIcono): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const quiero = pref === "auto" ? iconoPorEstatus(estatus) : pref;
    const { nombre } = await DarfNativo.iconoActual();
    if (nombre !== quiero) await DarfNativo.cambiarIcono({ nombre: quiero });
  } catch { /* sin íconos alternos en este teléfono */ }
}

export async function elegirIcono(pref: PreferenciaIcono, estatus: EstatusIcono): Promise<void> {
  try { localStorage.setItem(CLAVE, pref); } catch { /* sin almacenamiento */ }
  await aplicarIcono(pref, estatus);
}
