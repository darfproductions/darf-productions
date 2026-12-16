/* eslint-disable @next/next/no-img-element -- logo SVG del kit, foto y QR ya listos (data URL) */
import { GRUPOS_ACADEMY, grupoAcademy } from "@/lib/academy-rules";
import type { MiCredencialAcademyVista } from "@/lib/credencial";

// Credencial de alumno de DARF Academy (0190), según el kit: franja de luz con el logo y la foto a la izquierda,
// hueso a la derecha con el nombre, el taller, el grupo en cinta y el QR (el mismo QR personal de DARF).
export function CredencialAcademy({ c }: { c: MiCredencialAcademyVista }) {
  const g = grupoAcademy({ academy_grupo: c.grupo });
  const grupo = g ? GRUPOS_ACADEMY[g] : null;
  return (
    <section aria-label="Credencial de alumno de DARF Academy" className="flex flex-col gap-3">
      <div className="grid overflow-hidden rounded-2xl shadow-[0_18px_40px_rgb(0_0_0/0.35)] [grid-template-columns:38%_1fr]" style={{ background: "#F4F1F8", color: "#0B0910" }}>
        <div className="flex flex-col items-center justify-between gap-4 p-4" style={{ background: "linear-gradient(160deg,#340FEB,#FF2D87 55%,#FF7A1A)" }}>
          <img src="/academy/DARF-Academy-principal-blanco.svg" alt="DARF Academy" className="w-full max-w-[120px]" />
          <div className="aspect-[3/4] w-full max-w-[96px] overflow-hidden rounded-lg bg-white/20">
            {c.fotoUrl ? <img src={c.fotoUrl} alt="" className="h-full w-full object-cover" />
              : <span className="grid h-full w-full place-items-center text-2xl font-black text-white">{c.nombre.slice(0, 1)}</span>}
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-2 p-4">
          <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-[#4a4357]">Credencial de alumno · {c.anio}</p>
          <p className="text-xl font-black leading-tight tracking-[-0.02em]">{c.nombre}</p>
          <p className="text-xs text-[#4a4357]">Taller de teatro musical · {c.obra}<br />{c.codigo}</p>
          <div className="mt-auto flex items-end justify-between gap-2 pt-2">
            {grupo ? (
              <span className="-rotate-3 px-3 py-1 text-xs font-black uppercase italic" style={{ background: grupo.fondo, color: grupo.texto }}>{grupo.label}</span>
            ) : <span />}
            <img src={c.qr} alt={`QR de ${c.nombre}`} className="h-20 w-20 rounded-md bg-white p-1" />
          </div>
        </div>
      </div>
      <p className="text-xs text-texto-3">Muéstrala al llegar a tus ensayos y en la entrada de tu obra. Es el mismo QR de tu credencial de DARF.</p>
    </section>
  );
}
