import { createPublicKey, generateKeyPairSync, verify } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  APNS_PROD, APNS_SANDBOX, cuerpoApns, cuerpoFcm, enviarApns, enviarFcm, jwtApns, textoOBase64, tokenFcm,
} from "../../../supabase/functions/push-app/envio";

// Pruebas de push-app (0193): firmas de Apple y Google, y qué teléfonos se dan de baja.

const ec = generateKeyPairSync("ec", { namedCurve: "P-256" });
const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 });
const ecPem = ec.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const rsaPem = rsa.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const apple = { keyPem: ecPem, keyId: "ABC123DEFG", teamId: "TEAM123456", bundleId: "com.darfproductions.app" };
const aviso = { titulo: "Tu pago fue aprobado", detalle: "Mensualidad de enero", href: "/cuenta/produccion/x" };

const parte = (jwt: string, i: number) => JSON.parse(Buffer.from(jwt.split(".")[i], "base64url").toString("utf8"));

type Llamada = { url: string; init: RequestInit };
function falso(responder: (url: string, init: RequestInit) => Response) {
  const llamadas: Llamada[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    llamadas.push({ url: String(url), init: init ?? {} });
    return responder(String(url), init ?? {});
  }) as typeof fetch;
  return { f, llamadas };
}
const resp = (status: number, cuerpo: unknown = {}) => new Response(typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo), { status });

describe("push-app: firmas", () => {
  it("firma de Apple: ES256 con kid, iss e iat, verificable con la llave", async () => {
    const jwt = await jwtApns(apple, 1_800_000_000);
    expect(parte(jwt, 0)).toEqual({ alg: "ES256", kid: "ABC123DEFG" });
    expect(parte(jwt, 1)).toEqual({ iss: "TEAM123456", iat: 1_800_000_000 });
    const [h, p, s] = jwt.split(".");
    const ok = verify("sha256", Buffer.from(`${h}.${p}`), { key: createPublicKey(ec.privateKey), dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"));
    expect(ok).toBe(true);
  });

  it("token de Google: aserción RS256 válida y guarda el vencimiento", async () => {
    const { f, llamadas } = falso(() => resp(200, { access_token: "ya29.x", expires_in: 3599 }));
    const t = await tokenFcm({ client_email: "a@b.iam.gserviceaccount.com", private_key: rsaPem, project_id: "darf" }, 1000, f);
    expect(t).toEqual({ token: "ya29.x", venceSeg: 4599 });
    const form = new URLSearchParams(String(llamadas[0].init.body));
    const asercion = form.get("assertion")!;
    expect(parte(asercion, 1)).toMatchObject({ iss: "a@b.iam.gserviceaccount.com", scope: "https://www.googleapis.com/auth/firebase.messaging", exp: 4600 });
    const [h, p, s] = asercion.split(".");
    expect(verify("sha256", Buffer.from(`${h}.${p}`), createPublicKey(rsa.privateKey), Buffer.from(s, "base64url"))).toBe(true);
  });

  it("acepta llaves tal cual o en base64", () => {
    expect(textoOBase64(ecPem)).toBe(ecPem.trim());
    expect(textoOBase64(Buffer.from(ecPem).toString("base64"))).toBe(ecPem);
    expect(textoOBase64('{"a":1}')).toBe('{"a":1}');
    expect(textoOBase64("")).toBe("");
  });
});

describe("push-app: avisos", () => {
  it("el aviso lleva título, texto y la liga que abre la app", () => {
    expect(cuerpoApns(aviso)).toEqual({ aps: { alert: { title: aviso.titulo, body: aviso.detalle }, sound: "default" }, href: aviso.href });
    expect(cuerpoApns({ titulo: "x", detalle: null, href: null }).href).toBe("/cuenta/notificaciones");
    const m = cuerpoFcm("tok", aviso).message;
    expect(m.data.href).toBe(aviso.href);
    expect(m.android.notification.channel_id).toBe("default");
  });

  it("Apple: envía, prueba el servidor de pruebas y da de baja solo lo que no existe", async () => {
    const { f, llamadas } = falso((url) => {
      const t = url.split("/").pop();
      if (t === "ok") return resp(200);
      if (t === "xcode") return url.startsWith(APNS_SANDBOX) ? resp(200) : resp(400, { reason: "BadDeviceToken" });
      if (t === "malo") return resp(400, { reason: "BadDeviceToken" });
      if (t === "borrado") return resp(410, { reason: "Unregistered" });
      return resp(403, { reason: "InvalidProviderToken" });
    });
    const r = await enviarApns(apple, "JWT", ["ok", "xcode", "malo", "borrado", "llave"], aviso, f);
    expect(r.enviados.sort()).toEqual(["ok", "xcode"]);
    expect(r.invalidos.sort()).toEqual(["borrado", "malo"]);
    expect(r.errores).toBe(1); // un problema de la llave nunca borra teléfonos
    const h = llamadas.find((l) => l.url === `${APNS_PROD}/3/device/ok`)!.init.headers as Record<string, string>;
    expect(h).toMatchObject({ authorization: "bearer JWT", "apns-topic": "com.darfproductions.app", "apns-push-type": "alert" });
  });

  it("Google: envía y da de baja los tokens que ya no sirven", async () => {
    const { f, llamadas } = falso((_url, init) => {
      const t = (JSON.parse(String(init.body)) as { message: { token: string } }).message.token;
      if (t === "ok") return resp(200, { name: "x" });
      if (t === "viejo") return resp(404, { error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } });
      if (t === "raro") return resp(400, { error: { message: "The registration token is not a valid FCM registration token" } });
      return resp(500, "falla");
    });
    const r = await enviarFcm("darf", "ACCESO", ["ok", "viejo", "raro", "caido"], aviso, f);
    expect(r.enviados).toEqual(["ok"]);
    expect(r.invalidos.sort()).toEqual(["raro", "viejo"]);
    expect(r.errores).toBe(1);
    expect(llamadas[0].url).toBe("https://fcm.googleapis.com/v1/projects/darf/messages:send");
  });
});
