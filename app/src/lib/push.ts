import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { PushNotifications } from "@capacitor/push-notifications";
import { supabase } from "~/lib/supabase";

// Avisos push. El teléfono se registra en DARF (rpc push_registrar) con su token: en iOS es el token de APNs y en
// Android el de Firebase. El servidor manda un aviso cada vez que se crea una notificación (tabla notifications);
// el aviso trae { href } para abrir la misma pantalla que en Notificaciones. Al cerrar sesión se quita el token.

const CLAVE = "darf.push-token";
export type EstadoPush = "activo" | "pendiente" | "bloqueado" | "no-disponible";

const disponible = () => Capacitor.isNativePlatform();

/** Android: canal "default" (el servidor lo usa) con prioridad alta para que el aviso aparezca arriba. */
async function canal() {
  if (Capacitor.getPlatform() !== "android") return;
  try { await PushNotifications.createChannel({ id: "default", name: "Avisos de DARF", importance: 4, visibility: 1 }); } catch { /* ya existe */ }
}

export async function estadoPush(): Promise<EstadoPush> {
  if (!disponible()) return "no-disponible";
  try {
    const p = await PushNotifications.checkPermissions();
    return p.receive === "granted" ? "activo" : p.receive === "denied" ? "bloqueado" : "pendiente";
  } catch {
    return "no-disponible";
  }
}

/** Pide permiso (si falta) y registra el teléfono. Devuelve el estado final. */
export async function activarPush(): Promise<EstadoPush> {
  if (!disponible()) return "no-disponible";
  try {
    let p = await PushNotifications.checkPermissions();
    if (p.receive === "prompt" || p.receive === "prompt-with-rationale") p = await PushNotifications.requestPermissions();
    if (p.receive !== "granted") return "bloqueado";
    await canal();
    await PushNotifications.register();
    return "activo";
  } catch {
    // Android sin Firebase configurado (google-services.json) cae aquí: la app sigue funcionando sin avisos.
    return "no-disponible";
  }
}

/** Con permiso ya dado, vuelve a registrar (renueva el token y lo liga a la sesión actual). No pregunta nada. */
export async function renovarPush(): Promise<void> {
  if ((await estadoPush()) !== "activo") return;
  try { await canal(); await PushNotifications.register(); } catch { /* sin Firebase */ }
}

async function guardarToken(token: string) {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const { error } = await supabase.rpc("push_registrar", { p_token: token, p_plataforma: Capacitor.getPlatform() });
  if (!error) await Preferences.set({ key: CLAVE, value: token });
}

/** Quita este teléfono de la cuenta. Llamar antes de cerrar sesión. */
export async function quitarPush(): Promise<void> {
  if (!disponible()) return;
  try {
    const { value } = await Preferences.get({ key: CLAVE });
    if (value) await supabase.rpc("push_quitar", { p_token: value });
    await Preferences.remove({ key: CLAVE });
  } catch { /* sin conexión: el servidor borra los tokens que ya no sirven */ }
}

/** Cerrar sesión quitando antes los avisos de este teléfono. */
export async function salir(): Promise<void> {
  await quitarPush();
  await supabase.auth.signOut();
}

/** Escucha el registro y los toques en los avisos. `abrir` recibe la liga (href) de la notificación. */
export function escucharPush(abrir: (href: string | null) => void): () => void {
  if (!disponible()) return () => {};
  const hs = [
    PushNotifications.addListener("registration", ({ value }) => void guardarToken(value)),
    PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
      const d = (notification.data ?? {}) as { href?: unknown };
      abrir(typeof d.href === "string" ? d.href : null);
    }),
  ];
  return () => { hs.forEach((h) => void h.then((x) => x.remove())); };
}
