/* eslint-disable @next/next/no-img-element -- dentro de ImageResponse (satori), no es una página */
import { ImageResponse } from "next/og";
import { cargarFuentes } from "@/lib/medalla";
import { comoPng } from "@/lib/tarjeta-elenco";

// Imágenes de venta (0173), 1080 x 1350 (post de Instagram y estado de WhatsApp):
// * "Aparta tu lugar": cuántos lugares quedan en cada función, para compartir.
// * "Regala": tarjeta de regalo para quien regala lugares (para, de, cuántos lugares, función).
// Siempre "aparta tu lugar" y "lugares"; nunca "boletos" ni "precios".

export type DatosImagenVenta = {
  obra: string;
  fondoUrl: string | null;
  logoUrl: string | null;
  colores: { fondo: string; acento: string };
  /** Fecha y teatro, en una línea. */
  cuando: string;
  whatsapp: string | null;
  sitio: string;
} & (
  | { tipo: "disponibles"; funciones: { nombre: string; quedan: number }[] }
  | { tipo: "regalo"; para: string; de: string; lugares: number; funcion: string }
);

const W = 1080, H = 1350;

export async function ventaPng(d: DatosImagenVenta): Promise<Buffer> {
  const [fondo, logoObra, marca] = await Promise.all([comoPng(d.fondoUrl, W), comoPng(d.logoUrl, 560), comoPng("/marca/darf-horizontal-blanco.svg", 420)]);
  const acento = d.colores.acento;
  const wa = d.whatsapp ? d.whatsapp.replace(/^(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3") : null;
  const res = new ImageResponse(
    (
      <div style={{ width: W, height: H, display: "flex", position: "relative", background: d.colores.fondo, color: "#ffffff", fontFamily: "Montserrat" }}>
        {fondo
          ? <img src={fondo} width={W} height={H} style={{ position: "absolute", left: 0, top: 0, width: W, height: H, objectFit: "cover" }} alt="" />
          : <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex", backgroundImage: `radial-gradient(circle at 50% 30%, ${acento}66 0%, ${d.colores.fondo} 70%)` }} />}
        <div style={{ position: "absolute", left: 0, top: 0, width: W, height: H, display: "flex",
          backgroundImage: "linear-gradient(180deg, rgba(11,9,16,0.8) 0%, rgba(11,9,16,0.1) 24%, rgba(11,9,16,0.35) 42%, rgba(11,9,16,0.92) 62%, rgba(11,9,16,0.98) 100%)" }} />
        <div style={{ position: "absolute", left: 0, top: 0, width: W, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "56px 64px 0" }}>
          {marca ? <img src={marca} style={{ width: 280, objectFit: "contain" }} alt="" /> : <span style={{ fontSize: 40, fontWeight: 900 }}>DARF</span>}
          {logoObra ? <img src={logoObra} style={{ maxWidth: 380, maxHeight: 180, objectFit: "contain" }} alt="" />
            : <span style={{ fontSize: 44, fontWeight: 900, letterSpacing: 2 }}>{d.obra.toUpperCase()}</span>}
        </div>
        <div style={{ position: "absolute", left: 0, bottom: 0, width: W, display: "flex", flexDirection: "column", alignItems: "center", padding: "0 64px 70px" }}>
          {d.tipo === "disponibles" ? (
            <>
              <span style={{ fontSize: 40, fontWeight: 800, letterSpacing: 8, color: acento }}>{d.cuando.toUpperCase()}</span>
              <span style={{ marginTop: 6, fontSize: 116, fontWeight: 900, lineHeight: 1, textAlign: "center" }}>APARTA TU LUGAR</span>
              <div style={{ marginTop: 34, display: "flex", gap: 28 }}>
                {d.funciones.map((f) => (
                  <div key={f.nombre} style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "22px 36px", border: `4px solid ${acento}`, borderRadius: 26, minWidth: 380 }}>
                    <span style={{ fontSize: 44, fontWeight: 900 }}>{f.nombre.toUpperCase()}</span>
                    <span style={{ marginTop: 6, fontSize: f.quedan > 0 ? 72 : 58, fontWeight: 900, color: acento, lineHeight: 1 }}>{f.quedan > 0 ? String(f.quedan) : "AGOTADO"}</span>
                    {f.quedan > 0 && <span style={{ marginTop: 4, fontSize: 30, fontWeight: 800 }}>{f.quedan === 1 ? "LUGAR" : "LUGARES"}</span>}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <span style={{ fontSize: 40, fontWeight: 800, letterSpacing: 10, color: acento }}>TARJETA DE REGALO</span>
              <span style={{ marginTop: 10, fontSize: 64, fontWeight: 900, textAlign: "center", lineHeight: 1.05 }}>{`PARA ${d.para.toUpperCase()}`}</span>
              <span style={{ marginTop: 18, fontSize: 42, fontWeight: 800, textAlign: "center" }}>{`${d.lugares} ${d.lugares === 1 ? "lugar" : "lugares"} para ${d.obra}`}</span>
              <span style={{ marginTop: 8, fontSize: 36, fontWeight: 800, color: acento, textAlign: "center" }}>{d.funcion || d.cuando}</span>
              {d.de && <span style={{ marginTop: 22, fontSize: 34, fontWeight: 800, textAlign: "center" }}>{`Con cariño, ${d.de}`}</span>}
            </>
          )}
          <div style={{ marginTop: 40, display: "flex", padding: "12px 36px", background: acento, transform: "skewX(-10deg)" }}>
            <span style={{ fontSize: 30, fontWeight: 900, letterSpacing: 2, color: "#0b0910" }}>{(wa ? `WHATSAPP ${wa} · ${d.sitio}` : d.sitio).toUpperCase()}</span>
          </div>
        </div>
      </div>
    ),
    { width: W, height: H, fonts: await cargarFuentes() },
  );
  return Buffer.from(await res.arrayBuffer());
}
