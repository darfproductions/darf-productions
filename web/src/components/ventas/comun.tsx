import Link from "next/link";
import { Card } from "@/components/panel/ui";
import { nombresCortos } from "@/lib/ventas-plan-rules";

// Piezas que comparten las pantallas de Ventas (0173).

/** Selector de función arriba de cada pantalla: Ambas · 4:00 pm · 7:00 pm. Se guarda en ?funcion=. */
export function SelectorFuncion({ base, funciones, actual, extra = {}, todas = true }: {
  base: string; funciones: { id: string; starts_at: string | null }[]; actual: string; extra?: Record<string, string>;
  /** false: solo una función a la vez (mapa, lista VIP). */
  todas?: boolean;
}) {
  if (funciones.length < 2) return null;
  const nombres = nombresCortos(funciones);
  const liga = (f: string) => {
    const p = new URLSearchParams(Object.entries(extra).filter(([, v]) => v));
    if (f) p.set("funcion", f);
    const s = p.toString();
    return `${base}${s ? `?${s}` : ""}`;
  };
  const pill = (activo: boolean) => `rounded-full border px-3.5 py-1.5 text-sm font-bold ${activo ? "border-texto bg-texto text-sala" : "border-white/20 text-texto-2 hover:border-white/50"}`;
  return (
    <nav aria-label="Función" className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold uppercase tracking-[0.16em] text-texto-3">Función</span>
      {todas && <Link href={liga("")} className={pill(!actual)} aria-current={!actual ? "true" : undefined}>{funciones.length === 2 ? "Ambas" : "Todas"}</Link>}
      {funciones.map((f) => (
        <Link key={f.id} href={liga(f.id)} className={pill(actual === f.id)} aria-current={actual === f.id ? "true" : undefined}>{nombres.get(f.id)}</Link>
      ))}
    </nav>
  );
}

/** Aviso cuando la base aún no tiene lo de 0173. */
export function FaltaScript() {
  return (
    <Card className="border-aviso/40">
      <p className="text-sm text-aviso">No se pudieron leer los datos del plan de ventas. Si es la primera vez, falta correr el script 0173 en la base.</p>
    </Card>
  );
}

/** Barra de avance (verde lo pagado, ámbar lo apartado). */
export function Barra({ pagados, apartados = 0, total, alto = "h-3" }: { pagados: number; apartados?: number; total: number; alto?: string }) {
  const p = total > 0 ? Math.min(100, (pagados / total) * 100) : 0;
  const a = total > 0 ? Math.min(100 - p, (apartados / total) * 100) : 0;
  return (
    <div className={`flex w-full overflow-hidden rounded-full bg-white/10 ${alto}`} role="img" aria-label={`${pagados} pagados y ${apartados} apartados de ${total}`}>
      <div className="bg-exito" style={{ width: `${p}%` }} />
      <div className="bg-aviso" style={{ width: `${a}%` }} />
    </div>
  );
}

/** Un número grande con su etiqueta. */
export function Dato({ titulo, valor, nota, tono }: { titulo: string; valor: React.ReactNode; nota?: React.ReactNode; tono?: "bien" | "aviso" | "mal" }) {
  const color = tono === "bien" ? "text-exito" : tono === "aviso" ? "text-aviso" : tono === "mal" ? "text-[#ff8fa3]" : "";
  return (
    <Card className="p-4 md:p-5">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-texto-3">{titulo}</p>
      <p className={`mt-1 text-2xl font-black ${color}`}>{valor}</p>
      {nota && <p className="mt-0.5 text-xs text-texto-2">{nota}</p>}
    </Card>
  );
}

export const chico = "rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold hover:border-white/50 disabled:opacity-60";
export const resumenBtn = "cursor-pointer list-none rounded-full border border-white/25 px-3 py-1.5 text-xs font-bold hover:border-white/50 [&::-webkit-details-marker]:hidden";
export const etiqueta = "flex flex-col gap-1 text-xs font-semibold text-texto-2";

/** "$1,250" sin decimales ni MXN (para tableros). */
export function pesos(n: number): string {
  return `$${Math.round(n).toLocaleString("es-MX")}`;
}
