import type { CSSProperties } from "react";
import { ESTILO_NIVEL, type NivelTarjeta } from "~/lib/credencial-nivel";

// Tarjeta de credencial estilo Wallet (diseño "Escenario vivo"): color según el nivel y rayos de luz diagonales.

const RAYOS: { left: string; width: number; opacity: number }[] = [
  { left: "-20%", width: 26, opacity: 0.55 },
  { left: "18%", width: 12, opacity: 0.35 },
  { left: "52%", width: 40, opacity: 0.4 },
  { left: "78%", width: 16, opacity: 0.3 },
];

export function Rayos({ nivel, alto = "180%" }: { nivel: NivelTarjeta; alto?: string }) {
  const e = ESTILO_NIVEL[nivel];
  return (
    <div aria-hidden="true" className="rayos" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {e.capa && <div style={{ position: "absolute", inset: 0, background: e.capa }} />}
      {RAYOS.map((r) => (
        <span key={r.left} style={{ position: "absolute", top: "-40%", left: r.left, width: r.width, height: alto, transform: "rotate(28deg)", background: `linear-gradient(180deg, transparent, ${e.rayo} 45%, transparent)`, opacity: r.opacity, filter: "blur(6px)" }} />
      ))}
      {e.brillos && <>
        <span style={{ position: "absolute", right: -50, top: -70, width: 220, height: 220, borderRadius: 110, background: "radial-gradient(circle, rgba(255,255,255,0.35), transparent 70%)" }} />
        <span style={{ position: "absolute", left: -60, bottom: -90, width: 200, height: 200, borderRadius: 100, background: "radial-gradient(circle, rgba(255,122,26,0.45), transparent 70%)" }} />
      </>}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.18) 45%, transparent 60%)" }} />
    </div>
  );
}

export function TarjetaCredencial({ nivel, nombre, subtitulo, qr, style }: { nivel: NivelTarjeta; nombre: string; subtitulo: string; qr?: string; style?: CSSProperties }) {
  const e = ESTILO_NIVEL[nivel];
  return (
    <div className="tarjeta-credencial" style={{
      position: "relative", height: 204, borderRadius: 26, overflow: "hidden", padding: 20, boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "space-between",
      background: e.fondo, boxShadow: "0 20px 44px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.35)", color: e.texto, ...style,
    }}>
      <Rayos nivel={nivel} />
      <div style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        {nivel === "casa"
          ? <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <img src="/marca/darf-monograma-casa.svg" alt="" style={{ height: 34, filter: "drop-shadow(0 2px 6px rgba(80,40,120,0.35))" }} />
              <span style={{ fontSize: 14, fontWeight: 900, letterSpacing: "0.04em" }}>CASA DARF</span>
            </span>
          : <img src="/marca/darf-horizontal-blanco.svg" alt="DARF Productions" style={{ height: 26 }} />}
        <span style={{ padding: "5px 10px", borderRadius: 100, background: e.pastillaFondo, color: nivel === "cliente" ? "#e6e8ee" : "#ffffff", fontSize: 10, fontWeight: 800, letterSpacing: "0.12em" }}>{e.pastilla}</span>
      </div>
      <div style={{ position: "relative", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: "0.14em", opacity: 0.7 }}>MI CREDENCIAL</span>
          <span style={{ fontSize: 20, fontWeight: 900, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nombre}</span>
          <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.75 }}>{subtitulo}</span>
        </div>
        <div style={{ width: 62, height: 62, flexShrink: 0, borderRadius: 12, background: "#ffffff", padding: 5, boxSizing: "border-box" }}>
          {qr && <img src={qr} alt="" style={{ width: "100%", height: "100%", display: "block", imageRendering: "pixelated" }} />}
        </div>
      </div>
    </div>
  );
}
