import { useEffect, useState } from "react";
import { DarfNativo } from "~/lib/nativo";
import { VIDRIO } from "~/lib/vidrio";

/**
 * Aviso corto de "listo" o de error. En iPhone con iOS 26 lo dibuja el sistema: una cápsula de vidrio que baja
 * desde arriba (con vibración); en los demás, la barra web de siempre abajo.
 */
export function AvisoFlotante({ texto, error }: { texto: string; error?: boolean }) {
  const [nativo, setNativo] = useState(VIDRIO);
  const malo = error ?? /^(no |error|algo salió mal)/i.test(texto.trim());
  useEffect(() => {
    if (!VIDRIO || !texto) return;
    const oscuro = document.documentElement.dataset.modo !== "dia";
    DarfNativo.aviso({ texto, error: malo, oscuro, simbolo: malo ? "exclamationmark.circle.fill" : "checkmark.circle.fill" })
      .then((r) => setNativo(r.mostrado))
      .catch(() => setNativo(false));
  }, [texto, malo]);
  if (nativo) return null;
  return (
    <div role="status" className="aparece" style={{ position: "fixed", left: 16, right: 16, bottom: "calc(var(--abajo, 0px) + 20px)", zIndex: 70, padding: "14px 16px", borderRadius: 18, background: malo ? "#7f1d1d" : "var(--texto)", color: malo ? "#fee2e2" : "var(--fondo)", fontWeight: 700, fontSize: 14, textAlign: "center", boxShadow: "0 12px 32px rgba(0,0,0,0.35)" }}>
      {texto}
    </div>
  );
}
