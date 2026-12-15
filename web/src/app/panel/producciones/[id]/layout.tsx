import Link from "next/link";
import { notFound } from "next/navigation";
import { EstadoChip } from "@/components/panel/ui";
import { ObraTabs } from "@/components/panel/ObraTabs";
import { conteoPorPestana } from "@/lib/panel-home-rules";
import { getPendientes } from "@/lib/panel-pendientes";
import { getPanelProduction } from "@/lib/panel-data";
import { ConcludedGuard } from "@/components/panel/ConcludedGuard";
import { CONCLUIDA_TABS, can, productionGroups, productionTabs } from "@/lib/panel-nav";
import { requirePanel } from "@/lib/permissions";
import { Icono } from "@/components/Icono";
import { createClient } from "@/lib/supabase/server";
import { nombreEmpresa } from "@/lib/empresa-rules";
import { TIPO_LABEL, etiquetaTipo, tipoDe } from "@/lib/tipo-obra-rules";

// Espacio de trabajo de una obra: encabezado y pestañas agrupadas (0085) según mis permisos en ELLA.
export default async function ProductionWorkspace({ children, params }: LayoutProps<"/panel/producciones/[id]">) {
  const { id } = await params;
  const access = await requirePanel(`/panel/producciones/${id}`);
  const p = productionTabs(access, id).length ? await getPanelProduction(id) : null;
  if (!p) notFound();
  const concluida = p.estado === "archivada";
  const grupos = productionGroups(access, id, concluida, p);
  const conteo = conteoPorPestana(await getPendientes(), id);
  // 0177: de qué empresa es (si la base aún no tiene la columna, no se muestra).
  const { data: emp } = await (await createClient()).from("productions").select("empresa").eq("id", id).maybeSingle();
  const empresa = (emp as { empresa?: string } | null)?.empresa;

  return (
    <>
      <header className="flex flex-col gap-3">
        {/* Panel nuevo (2026-12-15): las áreas de la obra están en el menú de la izquierda; aquí solo el nombre. */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href={`/panel/producciones/${id}`} className="text-[11px] font-bold uppercase tracking-[0.2em] text-oro hover:text-oro-claro">{p.nombre}</Link>
          <EstadoChip estado={p.estado} />
          {/* 0139: el tipo de producción (y si vende boletos por DARF) se cambia en Ficha de la producción. */}
          <Link href={`/panel/producciones/${id}/ficha#tipo`} className="rounded-full border border-white/15 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-texto-3 hover:border-white/40" title="Tipo de producción">{etiquetaTipo(p)}</Link>
          {empresa && <span className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.12em] ${empresa === "academy" ? "bg-[#9fe2ff]/15 text-[#9fe2ff]" : "border border-white/15 text-texto-3"}`} title="Empresa">{nombreEmpresa(empresa)}</span>}
        </div>
        {concluida && (
          <p className="rounded-xl border border-white/15 bg-telon px-4 py-3 text-sm text-texto-2 print:hidden">
            <b className="text-texto">Producción concluida.</b> Se ocultan las secciones de temporada (boletería, ensayos, audiciones…).
            {can(access, id, "obra.publicar") && <> <Link href={`/panel/producciones/${id}/cierre`} className="font-bold text-violeta-claro">Reactivar <Icono nombre="flecha-der" /></Link></>}
          </p>
        )}
        {concluida && <ConcludedGuard base={`/panel/producciones/${id}`} permitidas={[...CONCLUIDA_TABS.map((t) => (t === "resumen" ? "" : t)), "guia"]} />}
        <ObraTabs base={`/panel/producciones/${id}`} grupos={grupos} conteo={conteo} pid={id} tipo={TIPO_LABEL[tipoDe(p)]} />
      </header>
      {children}
    </>
  );
}
