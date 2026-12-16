import { useRef, useState } from "react";
import type { BoletoVista } from "@/lib/ticket-design";
import { partesFecha } from "~/lib/formato";
import { imagen, poster } from "~/lib/datos";
import type { OrdenBoletos } from "~/lib/boletos";
import { useCarga } from "~/lib/usar";
import { boletosVista, estiloObra } from "~/lib/boletos";

// Boletos de la próxima función como en Wallet (diseño "Escenario vivo"): una tarjeta por boleto con el arte de la obra,
// fecha, hora y zona, el corte del boleto, el QR grande y fila, asiento y puertas. Se desliza de uno a otro.

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "F12", "F-12" o "F 12" → fila F, asiento 12. Si no se puede separar (entrada general), null. */
export function filaAsiento(etiqueta: string): { fila: string; asiento: string } | null {
  const m = /^([A-Za-zÑñ]{1,3})\s*-?\s*(\d{1,4})$/.exec(etiqueta.trim());
  return m ? { fila: m[1].toUpperCase(), asiento: m[2] } : null;
}

/** "Puertas para ti: 7:45 p.m." → "19:45" (reloj de 24 horas: cabe en la caja y no se corta el "p. m."). */
export function horaPuertas(acceso: string | null | undefined): string | null {
  if (!acceso) return null;
  const texto = acceso.split(":").slice(1).join(":").trim();
  const m = /(\d{1,2}):(\d{2})\s*([ap])?\.?\s*m?\.?/i.exec(texto);
  if (!m) return texto || null;
  let h = Number(m[1]) % 12;
  if (!m[3]) h = Number(m[1]);
  else if (m[3].toLowerCase() === "p") h += 12;
  return `${h}:${m[2]}`;
}

export function BoletoWallet({ o, alCambiar }: { o: OrdenBoletos; alCambiar?: (i: number, total: number) => void }) {
  const estilo = estiloObra(o.obra);
  const { datos: vista, error } = useCarga(() => boletosVista(o), [o.id]);
  const [i, setI] = useState(0);
  const carril = useRef<HTMLDivElement>(null);
  const total = vista?.length ?? o.boletos.filter((b) => b.is_active).length;
  if (error) return <p className="aviso error" style={{ margin: 0 }}>No pudimos preparar tus boletos. Revisa tu conexión.</p>;
  if (!vista) return <div className="esqueleto" style={{ height: 600, borderRadius: 30 }} />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div ref={carril} onScroll={(e) => { const el = e.currentTarget; const k = Math.round(el.scrollLeft / el.clientWidth); if (k !== i) { setI(k); alCambiar?.(k, total); } }}
        style={{ display: "flex", overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none", margin: "0 -20px", padding: "0 20px", gap: 12 }}>
        {vista.map((b, k) => (
          <div key={b.id} style={{ flex: "0 0 100%", scrollSnapAlign: "center" }}>
            <Tarjeta o={o} b={b} fondo={estilo.fondo} texto={estilo.texto} acento={estilo.acento} k={k} total={total} />
          </div>
        ))}
      </div>
      {total > 1 && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
          <span style={{ display: "flex", gap: 5 }}>{vista.map((_, k) => <span key={k} style={{ width: k === i ? 16 : 6, height: 6, borderRadius: 3, background: k === i ? "var(--texto)" : "color-mix(in srgb, var(--texto) 35%, transparent)", transition: "width .2s" }} />)}</span>
          <span className="suave" style={{ fontSize: 12 }}>Boleto {i + 1} de {total} · desliza</span>
        </div>
      )}
    </div>
  );
}

function Tarjeta({ o, b, fondo, texto, acento, k, total }: { o: OrdenBoletos; b: BoletoVista; fondo: string; texto: string; acento: string; k: number; total: number }) {
  // La imagen de ambiente (no el póster, que ya trae su propio texto) y encima el logo grande al centro.
  const foto = o.obra ? imagen(o.obra.ambiente_path) ?? poster(o.obra, "boleto") : null;
  const logo = imagen(o.obra?.logo_path);
  const f = o.funcion?.starts_at ? partesFecha(o.funcion.starts_at) : null;
  const fa = filaAsiento(b.asiento);
  const puertas = horaPuertas(b.acceso);
  const dato = (etiqueta: string, valor: string, color?: string) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
      <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", opacity: 0.6 }}>{etiqueta}</span>
      <span style={{ fontSize: 15, fontWeight: 900, color, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{valor}</span>
    </div>
  );
  const caja = (etiqueta: string, valor: string) => (
    <div style={{ flex: 1, minWidth: 0, padding: "10px 6px", borderRadius: 14, background: "color-mix(in srgb, #ffffff 9%, transparent)", textAlign: "center", display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: "0.14em", opacity: 0.6 }}>{etiqueta}</span>
      <span style={{ fontSize: 18, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{valor}</span>
    </div>
  );
  return (
    <article aria-label={`Boleto ${k + 1} de ${total}: ${b.asiento}`} style={{ position: "relative", borderRadius: 30, overflow: "hidden", background: fondo, color: texto, boxShadow: "0 24px 50px rgba(0,0,0,0.45)", border: "1px solid rgba(255,255,255,0.12)" }}>
      <div style={{ position: "relative", height: 210 }}>
        {foto && <img src={foto} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", objectPosition: "center 20%" }} />}
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg, color-mix(in srgb, ${fondo} 25%, transparent) 0%, color-mix(in srgb, ${fondo} 20%, transparent) 55%, ${fondo} 100%)` }} />
        {logo
          ? <img src={logo} alt={b.obra} style={{ position: "absolute", left: "9%", width: "82%", top: 22, height: 170, objectFit: "contain", filter: "drop-shadow(0 8px 22px rgba(0,0,0,0.55))" }} />
          : <span style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, textAlign: "center", fontSize: 30, fontWeight: 900, textTransform: "uppercase" }}>{b.obra}</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: 10, padding: "12px 20px 16px" }}>
        {dato("FECHA", f ? `${DIAS[f.semana]} ${f.dia} ${MESES[f.mes]}` : "Por anunciar")}
        {dato("HORA", f ? `${f.hora}:${String(f.minutos).padStart(2, "0")}` : "—")}
        {dato("ZONA", b.zona ?? "General", acento)}
      </div>
      {/* Corte del boleto: línea punteada con dos medias lunas a los lados. */}
      <div aria-hidden="true" style={{ position: "relative", height: 0, borderTop: "2px dashed rgba(255,255,255,0.22)", margin: "0 22px" }}>
        <span style={{ position: "absolute", left: -36, top: -14, width: 26, height: 26, borderRadius: 13, background: "var(--fondo)" }} />
        <span style={{ position: "absolute", right: -36, top: -14, width: 26, height: 26, borderRadius: 13, background: "var(--fondo)" }} />
      </div>
      <div style={{ padding: "20px 20px 20px", display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
        {b.qr
          ? <img src={b.qr} alt={`Código QR del boleto ${b.asiento}`} style={{ width: 210, height: 210, padding: 12, borderRadius: 22, background: "#ffffff", opacity: b.usado ? 0.35 : 1 }} />
          : <div style={{ width: 210, height: 120, borderRadius: 22, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(255,255,255,0.08)", fontSize: 13, fontWeight: 700, textAlign: "center", padding: 16 }}>Esta función ya pasó.</div>}
        {b.usado && <span className="pildora" style={{ background: "#14532d", color: "#a7f3c0" }}>Ya entró</span>}
        <div style={{ display: "flex", gap: 8, width: "100%" }}>
          {fa ? <>{caja("FILA", fa.fila)}{caja("ASIENTO", fa.asiento)}</> : caja("LUGAR", b.asiento)}
          {puertas && caja("PUERTAS", puertas)}
        </div>
        {b.incluye && b.incluye.length > 0 && <span style={{ fontSize: 12, opacity: 0.75, textAlign: "center" }}>Incluye: {b.incluye.join(" · ")}</span>}
      </div>
    </article>
  );
}
