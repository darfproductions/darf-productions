import { useEffect, useRef, useState } from "react";
import { decidir, estadoInicial, registrar } from "@/lib/escaner-rules";

type Detector = { detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]> };
type ConDetector = Window & { BarcodeDetector?: new (o: { formats: string[] }) => Detector };

// Cámara que lee QR (puerta, pasar lista, recepción): la de atrás, a pantalla completa del contenedor. Lee con el
// lector del sistema (Android) o con jsQR (iPhone). Las mismas reglas que la web (escaner-rules): después de cada
// lectura se pausa un momento, y un código ya leído en esta sesión llama a onRepetido en lugar de mandarse otra vez.
export function Camara({ onCode, onRepetido, busy = false, onError }: {
  onCode: (code: string) => void; onRepetido?: (code: string) => void; busy?: boolean; onError?: (m: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const estado = useRef(estadoInicial());
  const ocupado = useRef(busy);
  const cb = useRef({ onCode, onRepetido, onError });
  const [lista, setLista] = useState(false);
  useEffect(() => { cb.current = { onCode, onRepetido, onError }; ocupado.current = busy; }, [onCode, onRepetido, onError, busy]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let parado = false;
    const Det = (window as ConDetector).BarcodeDetector;
    const nativo = Det ? new Det({ formats: ["qr_code"] }) : null;
    const lienzo = document.createElement("canvas");
    const leer = async (v: HTMLVideoElement): Promise<string | null> => {
      if (nativo) return (await nativo.detect(v).catch(() => []))[0]?.rawValue ?? null;
      const { default: jsQR } = await import("jsqr");
      const w = 480, h = Math.round((v.videoHeight / v.videoWidth) * w) || w;
      lienzo.width = w; lienzo.height = h;
      const ctx = lienzo.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(v, 0, 0, w, h);
      return jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: "dontInvert" })?.data ?? null;
    };
    if (!navigator.mediaDevices?.getUserMedia) { cb.current.onError?.("Este teléfono no deja usar la cámara aquí. Escribe el código."); return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        if (parado) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) { video.current.srcObject = s; void video.current.play(); }
        setLista(true);
        timer = setInterval(async () => {
          const v = video.current;
          if (!v || v.readyState < 2 || ocupado.current) return;
          const token = (await leer(v))?.trim();
          if (!token) return;
          const ahora = Date.now();
          const que = decidir(estado.current, token, ahora);
          if (que === "ignorar") return;
          registrar(estado.current, token, ahora);
          if (que === "repetido" && cb.current.onRepetido) cb.current.onRepetido(token);
          else cb.current.onCode(token);
        }, 350);
      })
      .catch(() => cb.current.onError?.("Sin permiso para la cámara. Actívalo en Ajustes > DARF > Cámara, o escribe el código."));
    return () => { parado = true; if (timer) clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);

  return (
    <>
      <video ref={video} playsInline muted aria-label="Cámara para leer el QR"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", background: "#000000", opacity: lista ? 1 : 0, transition: "opacity .3s" }} />
      <div aria-hidden="true" style={{ position: "absolute", left: "50%", top: "42%", width: 240, height: 240, transform: "translate(-50%, -50%)", pointerEvents: "none" }}>
        {[["top", "left"], ["top", "right"], ["bottom", "left"], ["bottom", "right"]].map(([v, h]) => (
          <span key={v + h} style={{ position: "absolute", [v]: 0, [h]: 0, width: 46, height: 46, borderColor: "#ffffff", borderStyle: "solid",
            borderWidth: `${v === "top" ? 5 : 0}px ${h === "right" ? 5 : 0}px ${v === "bottom" ? 5 : 0}px ${h === "left" ? 5 : 0}px`,
            borderRadius: `${v === "top" && h === "left" ? 22 : 0}px ${v === "top" && h === "right" ? 22 : 0}px ${v === "bottom" && h === "right" ? 22 : 0}px ${v === "bottom" && h === "left" ? 22 : 0}px` }} />
        ))}
      </div>
    </>
  );
}
