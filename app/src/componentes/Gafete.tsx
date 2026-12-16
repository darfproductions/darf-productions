import { iniciales, sellosDe, type PaseVista } from "@/lib/gafete-rules";
import { nivelDe } from "@/lib/lealtad-rules";
import { srcMarca } from "~/lib/cuenta";
import { ESTILO_NIVEL, type NivelTarjeta } from "~/lib/credencial-nivel";
import { Rayos } from "~/componentes/TarjetaCredencial";

// Credencial en grande, desglosada como la web (web/src/components/gafete/GafeteVista.tsx): logo, sellos, foto,
// nombre, cargo, QR y código, las líneas de cada programa y la banda de color. En la app va sobre vidrio, con el color
// y los rayos de luz del nivel (Casa, Equipo, Fan, Cliente). El PDF y Wallet siguen usando el dibujo de la web.

const ORO = "#e6c766";
const HOLO = "linear-gradient(90deg,#ffb8ec,#c9b2ff,#9fe2ff,#b9ffe0,#ffe6a8)";

/** Aro de la foto según el nivel. */
const ARO: Record<NivelTarjeta, string> = {
  casa: "linear-gradient(135deg,#ffb8ec,#c9b2ff,#9fe2ff,#b9ffe0,#ffe6a8)",
  equipo: "linear-gradient(135deg,#7b2fbe,#e5445a,#ff7a1a)",
  fan: "linear-gradient(135deg,#8a6b1f,#f1cf63,#fff0b3,#a07a12)",
  cliente: "linear-gradient(135deg,#8e959e,#f4f6f8,#b8bec7)",
};

export function Gafete({ p, nivel }: { p: PaseVista; nivel: NivelTarjeta }) {
  const fan = p.tema === "fan";
  const lealtad = nivelDe(p.lealtad);
  const nivelFan = fan || p.sello ? nivelDe(p.fanVisitas, "fan") : null;
  const sellos = sellosDe(p);
  const e = ESTILO_NIVEL[nivel];
  const linea = { margin: 0, fontSize: 10.5, fontWeight: 800, letterSpacing: "0.2em", textTransform: "uppercase" as const, textAlign: "center" as const };
  const banda = p.banda.degradado ? `linear-gradient(90deg, ${p.banda.degradado.map(([o, c]) => `${c} ${Math.round(o * 100)}%`).join(", ")})` : p.banda.fondo;
  return (
    <article className="aparece" aria-label={fan ? `Credencial Club Fan de ${p.nombre}` : `Credencial de ${p.nombre}`} style={{
      position: "relative", width: "min(350px, 90vw)", display: "flex", flexDirection: "column", alignItems: "center", overflow: "hidden", borderRadius: 32, color: "#ffffff",
      background: "linear-gradient(180deg, rgba(255,255,255,0.10), rgba(255,255,255,0.04))",
      backdropFilter: "blur(28px) saturate(180%)", WebkitBackdropFilter: "blur(28px) saturate(180%)",
      border: "1px solid rgba(255,255,255,0.18)",
      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35), 0 40px 90px -30px rgba(0,0,0,0.9)",
    }}>
      {/* Luz del nivel arriba: el color de tu credencial, con los rayos diagonales. */}
      <div aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto 0", height: 300, background: e.ambiente, opacity: 0.95 }} />
      <div aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto 0", height: 300, opacity: 0.35, WebkitMaskImage: "linear-gradient(180deg, #000, transparent)", maskImage: "linear-gradient(180deg, #000, transparent)" }}>
        <Rayos nivel={nivel} alto="220%" />
      </div>

      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", width: "100%", padding: "26px 22px 0", boxSizing: "border-box" }}>
        <img src={p.logo} alt={p.logoAlt} style={{ height: fan ? 40 : 46, width: "auto", maxWidth: fan ? 190 : 160 }} />

        {sellos.length > 0 && (
          <div style={{ marginTop: 14, display: "flex", gap: 10, justifyContent: "center", padding: "8px 12px", borderRadius: 22, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.12)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.18)" }}>
            {sellos.map((s) => <img key={s.src} src={srcMarca(s.src)} alt={s.alt} title={s.alt} style={{ width: 56, height: 56 }} />)}
          </div>
        )}

        <div style={{ marginTop: 18, width: 112, height: 112, borderRadius: 56, padding: 3, background: ARO[nivel], boxShadow: "0 12px 30px rgba(0,0,0,0.45)" }}>
          <div style={{ width: "100%", height: "100%", borderRadius: 53, overflow: "hidden", border: "3px solid #0b0910", boxSizing: "border-box", background: "linear-gradient(160deg, #2a2236, #141019)" }}>
            {p.fotoUrl
              ? <img src={p.fotoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
              : <span style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", fontSize: 32, fontWeight: 900, color: fan ? "#f3e3a3" : "#e6e1ef" }}>{iniciales(p.nombre)}</span>}
          </div>
        </div>

        <p style={{ margin: "16px 0 0", textAlign: "center", fontSize: 24, fontWeight: 900, textTransform: "uppercase", lineHeight: 1.05, letterSpacing: "-0.01em" }}>{p.nombre}</p>
        <p style={{ margin: "8px 0 0", textAlign: "center", fontSize: 11, fontWeight: 800, letterSpacing: "0.28em", textTransform: "uppercase", color: ORO }}>{p.titulo}</p>

        {p.qr && (
          <div style={{ marginTop: 18, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
            <div style={{ borderRadius: 22, background: "#ffffff", padding: 12, boxShadow: "0 0 0 6px rgba(255,255,255,0.08), 0 18px 40px rgba(0,0,0,0.45)" }}>
              <img src={p.qr} alt={`Código QR de ${p.nombre}`} style={{ width: 168, height: 168, display: "block", imageRendering: "pixelated" }} />
            </div>
            {p.codigo && <span style={{ fontFamily: "ui-monospace, SFMono-Regular, monospace", fontSize: 14, fontWeight: 800, letterSpacing: "0.24em", color: fan ? "#f3e3a3" : "#d6d3de" }}>{p.codigo}</span>}
          </div>
        )}

        <div style={{ marginTop: 16, marginBottom: 18, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 7, padding: "14px 10px", borderRadius: 18, background: "rgba(0,0,0,0.22)", border: "1px solid rgba(255,255,255,0.08)", boxSizing: "border-box" }}>
          <p style={{ ...linea, fontWeight: 700, color: "#a19cad" }}>{p.pie}</p>
          {p.casa && <p style={{ ...linea, background: HOLO, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{p.casa}</p>}
          {p.sello && <p style={{ ...linea, color: ORO }}>Club Fan · {p.sello}</p>}
          {nivelFan && <p style={{ ...linea, color: nivelFan.linea[0] }}>Fan Zone · {nivelFan.nombre}</p>}
          {lealtad && <p style={{ ...linea, color: lealtad.linea[0] }}>DARF Loyalty · {lealtad.nombre}</p>}
        </div>
      </div>

      <div style={{ position: "relative", width: "100%", overflow: "hidden", padding: "14px 0", textAlign: "center", fontSize: 22, fontWeight: 900, fontStyle: "italic", letterSpacing: "0.08em", background: banda, color: p.banda.texto }}>
        <span aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.35) 45%, transparent 60%)" }} />
        <span style={{ position: "relative" }}>{p.banda.label}</span>
      </div>
    </article>
  );
}
