import { Haptics, ImpactStyle } from "@capacitor/haptics";

/**
 * Las barras de opciones (.segmentos) se pueden deslizar como la barra de pestañas de abajo: arrastras el dedo de lado
 * y cambia a la opción que queda debajo, sin tener que levantarlo y tocar. Se instala una vez para toda la app.
 */
export function instalarDeslizarSegmentos(): () => void {
  let barra: HTMLElement | null = null;
  let actual: HTMLElement | null = null;
  let x0 = 0, y0 = 0, deslizando = false;

  const opcionEn = (x: number, y: number): HTMLElement | null => {
    if (!barra) return null;
    const r = barra.getBoundingClientRect();
    const yy = Math.min(Math.max(y, r.top + 2), r.bottom - 2);
    const el = document.elementFromPoint(Math.min(Math.max(x, r.left + 2), r.right - 2), yy) as HTMLElement | null;
    const op = el?.closest<HTMLElement>(".segmentos > button, .segmentos > a") ?? null;
    return op && barra.contains(op) ? op : null;
  };

  const inicio = (e: TouchEvent) => {
    const t = e.touches[0];
    const b = (e.target as HTMLElement | null)?.closest<HTMLElement>(".segmentos");
    if (!t || !b) { barra = null; return; }
    barra = b; x0 = t.clientX; y0 = t.clientY; deslizando = false;
    actual = opcionEn(t.clientX, t.clientY);
  };
  const mover = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!barra || !t) return;
    if (!deslizando) {
      const dx = Math.abs(t.clientX - x0), dy = Math.abs(t.clientY - y0);
      if (dy > dx && dy > 8) { barra = null; return; } // está bajando la página
      if (dx < 10) return;
      deslizando = true;
    }
    if (e.cancelable) e.preventDefault();
    const op = opcionEn(t.clientX, t.clientY);
    if (op && op !== actual) {
      actual = op;
      op.click();
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    }
  };
  const fin = (e: TouchEvent) => {
    // Al soltar después de deslizar no se repite el toque (el navegador mandaría un "click" a la opción inicial).
    if (deslizando && e.cancelable) e.preventDefault();
    barra = null; actual = null; deslizando = false;
  };

  document.addEventListener("touchstart", inicio, { passive: true });
  document.addEventListener("touchmove", mover, { passive: false });
  document.addEventListener("touchend", fin, { passive: false });
  document.addEventListener("touchcancel", fin, { passive: true });
  return () => {
    document.removeEventListener("touchstart", inicio);
    document.removeEventListener("touchmove", mover);
    document.removeEventListener("touchend", fin);
    document.removeEventListener("touchcancel", fin);
  };
}
