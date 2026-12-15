"use client";

import { usePathname } from "next/navigation";

/** Lo de adentro (encabezado y pie del sitio) no sale en el panel: el panel tiene su propio menú (2026-12-15). */
export function FueraDelPanel({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  return path === "/panel" || path.startsWith("/panel/") ? null : <>{children}</>;
}
