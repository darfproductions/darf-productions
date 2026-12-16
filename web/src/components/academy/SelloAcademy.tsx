/* eslint-disable @next/next/no-img-element -- logo SVG del kit */

// Sello de DARF Academy para las obras de Academy que también salen en la cartelera de DARF Productions:
// una cinta con el degradado de Academy (índigo → rosa → naranja) y el logo horizontal en blanco,
// en la esquina de arriba a la izquierda de la tarjeta.
export function SelloAcademy({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex -rotate-2 items-center px-3 py-2 shadow-[0_8px_20px_rgb(0_0_0/0.35)] md:px-3.5 ${className}`}
      style={{ background: "linear-gradient(100deg,#340FEB,#FF2D87 55%,#FF7A1A)" }}>
      <img src="/academy/DARF-Academy-horizontal-color-fondo-claro.svg" alt="DARF Academy" width={4837} height={744}
        className="h-3.5 w-auto brightness-0 invert md:h-4" />
    </span>
  );
}
