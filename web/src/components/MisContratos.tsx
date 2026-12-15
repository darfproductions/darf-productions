import { textoVigencia, vigencia, VIGENCIA } from "@/lib/requisitos-rules";
import type { Contrato } from "@/lib/personales";

// 0174: copia de mis contratos (los sube la producción), con su vigencia.
export function MisContratos({ contratos, urls }: { contratos: Contrato[]; urls: Map<string, string> }) {
  if (!contratos.length) return null;
  return (
    <section aria-labelledby="contratos" className="flex flex-col gap-3 rounded-2xl bg-telon p-6">
      <h2 id="contratos" className="text-lg font-bold">Mis contratos</h2>
      <ul className="flex flex-col divide-y divide-white/10 text-sm">
        {contratos.map((c) => {
          const v = VIGENCIA[vigencia(c.vigente_desde, c.vigente_hasta)];
          const url = urls.get(c.archivo_path);
          return (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="min-w-0">
                <b className="block">{c.titulo}{c.obra ? ` · ${c.obra}` : ""}</b>
                <span className="block text-xs text-texto-3">{textoVigencia(c.vigente_desde, c.vigente_hasta)}</span>
              </span>
              <span className="flex items-center gap-3">
                <span className={`rounded-full px-3 py-1 text-xs font-bold ${v.cls}`}>{v.label}</span>
                {url && <a href={url} target="_blank" rel="noreferrer" className="font-bold text-violeta-claro underline">Ver</a>}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
