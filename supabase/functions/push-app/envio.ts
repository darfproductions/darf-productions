// Envío de avisos a la app (0193): Apple (APNs, iPhone) y Google (FCM, Android).
// Solo usa APIs estándar (fetch, crypto.subtle) para correr igual en Deno (Edge Function) y en las pruebas (vitest).

export type Aviso = { titulo: string; detalle: string | null; href: string | null };
export type ApnsCfg = { keyPem: string; keyId: string; teamId: string; bundleId: string };
export type CuentaFcm = { client_email: string; private_key: string; project_id: string; token_uri?: string };
export type Resultado = { enviados: string[]; invalidos: string[]; errores: number };
type Fetch = typeof fetch;

export const APNS_PROD = "https://api.push.apple.com";
export const APNS_SANDBOX = "https://api.sandbox.push.apple.com";
const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

const te = new TextEncoder();

export function b64url(data: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof data === "string" ? te.encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemABytes(pem: string): Uint8Array<ArrayBuffer> {
  const limpio = pem.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const bin = atob(limpio);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Acepta el texto tal cual o en base64 (más fácil de pegar en los secretos). */
export function textoOBase64(v: string | undefined | null): string {
  const t = (v ?? "").trim();
  if (!t) return "";
  if (t.includes("-----BEGIN") || t.startsWith("{")) return t;
  try { return atob(t); } catch { return ""; }
}

async function firmar(alg: "ES256" | "RS256", pem: string, cabecera: object, carga: object): Promise<string> {
  const datos = `${b64url(JSON.stringify(cabecera))}.${b64url(JSON.stringify(carga))}`;
  const llave = await crypto.subtle.importKey(
    "pkcs8", pemABytes(pem),
    alg === "ES256" ? { name: "ECDSA", namedCurve: "P-256" } : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false, ["sign"],
  );
  const firma = await crypto.subtle.sign(alg === "ES256" ? { name: "ECDSA", hash: "SHA-256" } : "RSASSA-PKCS1-v1_5", llave, te.encode(datos));
  return `${datos}.${b64url(firma)}`;
}

/** Firma para Apple (token-based, llave .p8). Vale una hora; se reutiliza ~40 min. */
export function jwtApns(c: ApnsCfg, ahoraSeg: number): Promise<string> {
  return firmar("ES256", c.keyPem, { alg: "ES256", kid: c.keyId }, { iss: c.teamId, iat: ahoraSeg });
}

/** Token de acceso de Google con la cuenta de servicio de Firebase. */
export async function tokenFcm(c: CuentaFcm, ahoraSeg: number, f: Fetch = fetch): Promise<{ token: string; venceSeg: number }> {
  const uri = c.token_uri || "https://oauth2.googleapis.com/token";
  const asercion = await firmar("RS256", c.private_key, { alg: "RS256", typ: "JWT" },
    { iss: c.client_email, scope: FCM_SCOPE, aud: uri, iat: ahoraSeg, exp: ahoraSeg + 3600 });
  const r = await f(uri, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: asercion }).toString(),
  });
  if (!r.ok) throw new Error(`fcm token ${r.status}`);
  const j = await r.json() as { access_token?: string; expires_in?: number };
  if (!j.access_token) throw new Error("fcm token vacío");
  return { token: j.access_token, venceSeg: ahoraSeg + (j.expires_in ?? 3600) };
}

const corto = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function cuerpoApns(a: Aviso) {
  return {
    aps: { alert: { title: corto(a.titulo, 120), body: corto(a.detalle ?? "", 600) }, sound: "default" },
    href: a.href ?? "/cuenta/notificaciones",
  };
}

export function cuerpoFcm(token: string, a: Aviso) {
  return {
    message: {
      token,
      notification: { title: corto(a.titulo, 120), body: corto(a.detalle ?? "", 600) },
      data: { href: a.href ?? "/cuenta/notificaciones" },
      android: { priority: "HIGH", notification: { channel_id: "default", sound: "default" } },
    },
  };
}

async function razonApns(r: Response): Promise<string | null> {
  try { return ((await r.json()) as { reason?: string }).reason ?? null; } catch { return null; }
}

/**
 * Manda a cada iPhone. Las apps instaladas desde Xcode usan el servidor de pruebas de Apple: si el de producción
 * dice BadDeviceToken, se intenta ahí. Solo se da de baja un token que Apple rechaza en ambos o que ya no existe (410).
 */
export async function enviarApns(c: ApnsCfg, jwt: string, tokens: string[], a: Aviso, f: Fetch = fetch): Promise<Resultado> {
  const res: Resultado = { enviados: [], invalidos: [], errores: 0 };
  const cuerpo = JSON.stringify(cuerpoApns(a));
  const uno = (host: string, t: string) => f(`${host}/3/device/${t}`, {
    method: "POST", body: cuerpo,
    headers: {
      authorization: `bearer ${jwt}`, "apns-topic": c.bundleId, "apns-push-type": "alert",
      "apns-priority": "10", "content-type": "application/json",
    },
  });
  await Promise.all(tokens.map(async (t) => {
    try {
      let r = await uno(APNS_PROD, t);
      let razon = r.ok ? null : await razonApns(r);
      if (r.status === 400 && razon === "BadDeviceToken") {
        r = await uno(APNS_SANDBOX, t);
        razon = r.ok ? null : await razonApns(r);
      }
      if (r.ok) res.enviados.push(t);
      else if (r.status === 410 || (r.status === 400 && razon === "BadDeviceToken")) res.invalidos.push(t);
      else { res.errores++; console.error("apns", r.status, razon ?? ""); }
    } catch (e) {
      res.errores++; console.error("apns", String(e));
    }
  }));
  return res;
}

/** Manda a cada Android. Un token que Google ya no reconoce (UNREGISTERED o no válido) se da de baja. */
export async function enviarFcm(projectId: string, acceso: string, tokens: string[], a: Aviso, f: Fetch = fetch): Promise<Resultado> {
  const res: Resultado = { enviados: [], invalidos: [], errores: 0 };
  await Promise.all(tokens.map(async (t) => {
    try {
      const r = await f(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
        method: "POST", body: JSON.stringify(cuerpoFcm(t, a)),
        headers: { authorization: `Bearer ${acceso}`, "content-type": "application/json" },
      });
      if (r.ok) { res.enviados.push(t); return; }
      const texto = await r.text().catch(() => "");
      if (r.status === 404 || texto.includes("UNREGISTERED") || (r.status === 400 && /registration token/i.test(texto))) res.invalidos.push(t);
      else { res.errores++; console.error("fcm", r.status, texto.slice(0, 200)); }
    } catch (e) {
      res.errores++; console.error("fcm", String(e));
    }
  }));
  return res;
}
