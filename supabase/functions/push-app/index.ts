// push-app (Supabase Edge Function, 0193): manda a la app (iPhone y Android) una notificación de DARF.
//  * La llama el trigger notifications_push_app (pg_net) con {id} y el encabezado x-push-secret (el mismo de push-send).
//  * Secretos de la función (Supabase → Edge Functions → Secrets). Sin los de una plataforma, esa se salta:
//      APNS_KEY_P8      la llave .p8 de Apple (texto tal cual o en base64)
//      APNS_KEY_ID      el Key ID de esa llave (10 caracteres)
//      APNS_TEAM_ID     el Team ID de Apple Developer
//      APNS_BUNDLE_ID   opcional; por omisión com.darfproductions.app
//      FCM_SERVICE_ACCOUNT  el JSON de la cuenta de servicio de Firebase (tal cual o en base64)
//  * Los teléfonos que Apple o Google ya no reconocen se dan de baja (push_dispositivos).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { type ApnsCfg, type Aviso, type CuentaFcm, enviarApns, enviarFcm, jwtApns, textoOBase64, tokenFcm } from "./envio.ts";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function apnsCfg(): ApnsCfg | null {
  const keyPem = textoOBase64(Deno.env.get("APNS_KEY_P8"));
  const keyId = (Deno.env.get("APNS_KEY_ID") ?? "").trim();
  const teamId = (Deno.env.get("APNS_TEAM_ID") ?? "").trim();
  const bundleId = (Deno.env.get("APNS_BUNDLE_ID") ?? "").trim() || "com.darfproductions.app";
  if (!keyPem.includes("PRIVATE KEY") || !/^[A-Z0-9]{10}$/.test(keyId) || !/^[A-Z0-9]{10}$/.test(teamId)) return null;
  return { keyPem, keyId, teamId, bundleId };
}

function cuentaFcm(): CuentaFcm | null {
  try {
    const c = JSON.parse(textoOBase64(Deno.env.get("FCM_SERVICE_ACCOUNT"))) as CuentaFcm;
    return c.client_email && c.private_key?.includes("PRIVATE KEY") && c.project_id ? c : null;
  } catch {
    return null;
  }
}

type Config = { hook_secret: string; apns_jwt: string | null; apns_jwt_at: string | null; fcm_token: string | null; fcm_token_vence: string | null };

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const body = await req.json().catch(() => ({}));
  const { data: cfg, error } = await supa.from("push_config")
    .select("hook_secret, apns_jwt, apns_jwt_at, fcm_token, fcm_token_vence").eq("id", 1).single<Config>();
  if (error || !cfg) return json({ error: "config" }, 500);
  if (!cfg.hook_secret || !safeEqual(req.headers.get("x-push-secret") ?? "", cfg.hook_secret)) return json({ error: "auth" }, 401);

  const id = Number(body?.id);
  if (!Number.isFinite(id)) return json({ error: "id" }, 400);
  const { data: n } = await supa.from("notifications").select("user_id, titulo, detalle, href").eq("id", id).maybeSingle();
  if (!n) return json({ ok: true, enviados: 0 });
  const { data: tels } = await supa.from("push_dispositivos").select("token, plataforma").eq("user_id", n.user_id);
  if (!tels?.length) return json({ ok: true, enviados: 0 });

  const aviso: Aviso = { titulo: n.titulo, detalle: n.detalle, href: n.href };
  const ahora = Math.floor(Date.now() / 1000);
  const ios = tels.filter((t) => t.plataforma === "ios").map((t) => t.token);
  const android = tels.filter((t) => t.plataforma === "android").map((t) => t.token);
  const enviados: string[] = [], invalidos: string[] = [];
  let errores = 0, saltados = 0;

  const apple = apnsCfg();
  if (ios.length && !apple) saltados += ios.length;
  if (ios.length && apple) {
    let jwt = cfg.apns_jwt;
    if (!jwt || !cfg.apns_jwt_at || Date.now() - Date.parse(cfg.apns_jwt_at) > 40 * 60_000) {
      jwt = await jwtApns(apple, ahora);
      await supa.from("push_config").update({ apns_jwt: jwt, apns_jwt_at: new Date().toISOString() }).eq("id", 1);
    }
    const r = await enviarApns(apple, jwt, ios, aviso);
    enviados.push(...r.enviados); invalidos.push(...r.invalidos); errores += r.errores;
  }

  const google = cuentaFcm();
  if (android.length && !google) saltados += android.length;
  if (android.length && google) {
    try {
      let acceso = cfg.fcm_token;
      if (!acceso || !cfg.fcm_token_vence || Date.parse(cfg.fcm_token_vence) - Date.now() < 5 * 60_000) {
        const t = await tokenFcm(google, ahora);
        acceso = t.token;
        await supa.from("push_config").update({ fcm_token: t.token, fcm_token_vence: new Date(t.venceSeg * 1000).toISOString() }).eq("id", 1);
      }
      const r = await enviarFcm(google.project_id, acceso, android, aviso);
      enviados.push(...r.enviados); invalidos.push(...r.invalidos); errores += r.errores;
    } catch (e) {
      errores += android.length; console.error("fcm", String(e));
    }
  }

  if (enviados.length) await supa.from("push_dispositivos").update({ ultimo_ok_at: new Date().toISOString() }).in("token", enviados);
  if (invalidos.length) await supa.from("push_dispositivos").delete().in("token", invalidos);
  return json({ ok: true, enviados: enviados.length, bajas: invalidos.length, errores, saltados });
});
