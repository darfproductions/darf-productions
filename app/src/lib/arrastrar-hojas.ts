import { Haptics, ImpactStyle } from "@capacitor/haptics";

// Hojas (.hoja) que se cierran arrastrándolas hacia abajo, como en iOS: desde el asa, o desde cualquier parte
// mientras la hoja está hasta arriba de su scroll. Pasando ~110 px (o un jalón rápido) se cierra con su botón de velo.

export function instalarArrastrarHojas(): () => void {
  let hoja: HTMLElement | null = null;
  let y0 = 0, t0 = 0, dy = 0, activo = false;

  const inicio = (e: TouchEvent) => {
    const el = (e.target as HTMLElement | null)?.closest<HTMLElement>(".hoja");
    if (!el || e.touches.length !== 1) return;
    const enAsa = !!(e.target as HTMLElement).closest(".hoja-asa");
    if (!enAsa && el.scrollTop > 0) return;
    if ((e.target as HTMLElement).closest("input, textarea, select")) return;
    hoja = el; y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; activo = false;
  };
  const mover = (e: TouchEvent) => {
    if (!hoja) return;
    dy = e.touches[0].clientY - y0;
    if (!activo) {
      if (dy < 6) { if (dy < -4) hoja = null; return; }
      activo = true;
      hoja.style.animation = "none";
    }
    e.preventDefault();
    hoja.style.transition = "none";
    hoja.style.transform = `translateY(${Math.max(0, dy)}px)`;
  };
  const fin = () => {
    const el = hoja;
    hoja = null;
    if (!el || !activo) return;
    const rapido = dy > 40 && dy / Math.max(1, Date.now() - t0) > 0.6;
    if (dy > 110 || rapido) {
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      el.style.transition = "transform 0.25s ease-in";
      el.style.transform = "translateY(110%)";
      setTimeout(() => el.parentElement?.querySelector<HTMLElement>(".hoja-velo")?.click(), 200);
    } else {
      el.style.transition = "transform 0.35s cubic-bezier(0.22, 1.12, 0.36, 1)";
      el.style.transform = "";
    }
  };
  document.addEventListener("touchstart", inicio, { passive: true });
  document.addEventListener("touchmove", mover, { passive: false });
  document.addEventListener("touchend", fin);
  document.addEventListener("touchcancel", fin);
  return () => {
    document.removeEventListener("touchstart", inicio);
    document.removeEventListener("touchmove", mover);
    document.removeEventListener("touchend", fin);
    document.removeEventListener("touchcancel", fin);
  };
}
