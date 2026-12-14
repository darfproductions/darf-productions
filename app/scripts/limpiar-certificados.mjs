// Cada compilación en la nube corre en una Mac nueva y Xcode (firma automática) crea ahí un certificado nuevo.
// Apple permite pocos por cuenta; al llegar al límite, la compilación falla con "Choose a certificate to revoke".
// Antes de compilar se revocan SOLO los certificados que creó la propia nube ("Created via API"); los de las
// computadoras del equipo no se tocan. Revocar un certificado no afecta las versiones ya publicadas.
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";

const { ASC_KEY_ID, ASC_ISSUER_ID, ASC_KEY_PATH } = process.env;
const b64 = (x) => Buffer.from(x).toString("base64url");
const ahora = Math.floor(Date.now() / 1000);
const cuerpo = `${b64(JSON.stringify({ alg: "ES256", kid: ASC_KEY_ID, typ: "JWT" }))}.${b64(JSON.stringify({ iss: ASC_ISSUER_ID, iat: ahora, exp: ahora + 600, aud: "appstoreconnect-v1" }))}`;
const firma = sign("sha256", Buffer.from(cuerpo), { key: createPrivateKey(readFileSync(ASC_KEY_PATH)), dsaEncoding: "ieee-p1363" });
const token = `${cuerpo}.${b64(firma)}`;
const api = (ruta, init = {}) => fetch(`https://api.appstoreconnect.apple.com/v1/${ruta}`, { ...init, headers: { Authorization: `Bearer ${token}` } });

const r = await api("certificates?limit=200");
if (!r.ok) { console.log(`No se pudo leer la lista de certificados (${r.status}); se sigue con la compilación.`); process.exit(0); }
const certs = (await r.json()).data ?? [];
for (const c of certs) {
  const { name = "", displayName = "", certificateType, expirationDate } = c.attributes ?? {};
  const deLaNube = `${name} ${displayName}`.includes("Created via API");
  console.log(`${deLaNube ? "revocar" : "dejar  "} ${certificateType} · ${displayName || name} · vence ${expirationDate?.slice(0, 10)}`);
  if (!deLaNube) continue;
  const d = await api(`certificates/${c.id}`, { method: "DELETE" });
  if (!d.ok) console.log(`  no se pudo revocar (${d.status})`);
}
