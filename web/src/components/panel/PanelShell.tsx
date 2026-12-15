"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/entrar/actions";
import { FormSinBorrar } from "@/components/FormSinBorrar";
import { Icono, type IconoNombre } from "@/components/Icono";
import type { NavSection } from "@/lib/panel-nav";
import { areaAbierta, empresaMenu, obraDeRuta, type AreaMenu } from "@/lib/panel-shell-rules";

export type ObraMenu = { id: string; nombre: string; estado: string; tipo: string; concluida: boolean; areas: AreaMenu[] };

type Props = {
  menu: NavSection[];
  obras: ObraMenu[];
  pendientes: number;
  avisos: number;
  nombre: string;
  rol: string;
  panel1Url?: string;
  arriba: React.ReactNode;
  children: React.ReactNode;
  /** Solo para vistas previas: la dirección a usar en lugar de la real. */
  ruta?: string;
};

// Panel nuevo (Diego 2026-12-15): un solo menú a la izquierda. Arriba la obra abierta (se cambia ahí mismo) con
// sus áreas y, al abrir un área, sus páginas; abajo lo de la empresa. En celular, una barra fija abajo
// (Inicio, Obra, Buscar, Avisos, Menú) y el mismo menú en un panel que se desliza.
export function PanelShell({ menu, obras, pendientes, avisos, nombre, rol, panel1Url, arriba, children, ruta }: Props) {
  const real = usePathname();
  const path = (ruta ?? real).replace(/\/+$/, "") || "/";
  const [abierto, setAbierto] = useState(false);
  const [rutaVista, setRutaVista] = useState(path);
  // Al cambiar de página se cierra el menú del celular.
  if (rutaVista !== path) { setRutaVista(path); setAbierto(false); }
  useEffect(() => {
    if (!abierto) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [abierto]);

  const obraId = obraDeRuta(path);
  const obra = obraId ? obras.find((o) => o.id === obraId) ?? null : null;
  const base = obra ? `/panel/producciones/${obra.id}` : "";

  const contenido = (
    <MenuLateral path={path} obra={obra} obras={obras} base={base} menu={menu} pendientes={pendientes} avisos={avisos} nombre={nombre} rol={rol} panel1Url={panel1Url} />
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_minmax(0,1fr)] print:block">
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-linea bg-[#100c17] px-3 pb-6 pt-5 lg:flex print:hidden">
        {contenido}
      </aside>
      <div className="flex min-w-0 flex-col">
        <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-linea bg-sala/90 px-4 py-2.5 backdrop-blur md:px-8 print:hidden">
          {path !== "/panel" && <Regresar />}
          <div className="min-w-0 flex-1">{arriba}</div>
        </div>
        <main className="flex min-w-0 flex-col gap-6 px-4 pb-28 pt-6 md:px-8 lg:pb-16 print:p-0">{children}</main>
      </div>

      {/* Celular: barra fija abajo. */}
      <nav aria-label="Atajos del panel" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-linea-2 bg-[#100c17]/95 pb-[max(env(safe-area-inset-bottom),8px)] pt-2 backdrop-blur lg:hidden print:hidden">
        <Atajo href="/panel" icono="check" label="Inicio" on={path === "/panel"} n={pendientes} />
        <Atajo href={obra ? base : "/panel/producciones"} icono="mascaras" label={obra ? "Obra" : "Obras"} on={!!obra && path === base} />
        <button type="button" onClick={() => window.dispatchEvent(new Event("panel:buscar"))} className="flex flex-col items-center gap-1 text-[11px] font-bold text-texto-3">
          <Icono nombre="lupa" className="text-lg" />Buscar
        </button>
        <Atajo href="/panel/notificaciones" icono="campana" label="Avisos" on={path === "/panel/notificaciones"} n={avisos} rosa />
        <button type="button" onClick={() => setAbierto(true)} aria-expanded={abierto} className={`flex flex-col items-center gap-1 text-[11px] font-bold ${abierto ? "text-texto" : "text-texto-3"}`}>
          <Icono nombre="lista" className="text-lg" />Menú
        </button>
      </nav>

      {abierto && (
        <div role="dialog" aria-modal="true" aria-label="Menú del panel" className="fixed inset-0 z-[60] lg:hidden" onClick={() => setAbierto(false)}>
          <div className="absolute inset-0 bg-[#050407]/75 backdrop-blur-sm" />
          <div className="absolute inset-y-0 left-0 flex w-[88vw] max-w-[340px] flex-col overflow-y-auto border-r border-linea-2 bg-[#100c17] px-3 pb-8 pt-4" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => setAbierto(false)} className="mb-1 self-end rounded-full border border-linea-2 px-3 py-1 text-xs font-bold">Cerrar <Icono nombre="x" /></button>
            {contenido}
          </div>
        </div>
      )}
    </div>
  );
}

function Atajo({ href, icono, label, on, n = 0, rosa }: { href: string; icono: IconoNombre; label: string; on: boolean; n?: number; rosa?: boolean }) {
  return (
    <Link href={href} aria-current={on ? "page" : undefined} className={`relative flex flex-col items-center gap-1 text-[11px] font-bold ${on ? "text-texto" : "text-texto-3"}`}>
      <Icono nombre={icono} className="text-lg" />{label}
      {n > 0 && <span className={`absolute -top-1 left-1/2 ml-2 rounded-full px-1.5 text-[10px] font-extrabold ${rosa ? "bg-pulso text-white" : "bg-aviso text-sala"}`}>{n > 99 ? "99+" : n}</span>}
    </Link>
  );
}

const fila = "flex items-center gap-2.5 rounded-xl px-3 py-2 text-[14px] font-semibold";
const num = (n: number, rosa = false) => (n > 0 ? <span className={`ml-auto rounded-full px-1.5 py-px text-[10.5px] font-extrabold ${rosa ? "bg-pulso text-white" : "bg-aviso text-sala"}`}>{n > 99 ? "99+" : n}</span> : null);
const titulo = "px-3 pb-1.5 pt-5 text-[10px] font-bold uppercase tracking-[0.2em] text-texto-3";

function MenuLateral({ path, obra, obras, base, menu, pendientes, avisos, nombre, rol, panel1Url }: {
  path: string; obra: ObraMenu | null; obras: ObraMenu[]; base: string; menu: NavSection[]; pendientes: number; avisos: number; nombre: string; rol: string; panel1Url?: string;
}) {
  const abierta = obra ? areaAbierta(obra.areas, path.slice(base.length)) : { area: null, pagina: null };
  const empresa = empresaMenu(menu, path, !!obra);
  const activas = obras.filter((o) => !o.concluida);
  const concluidas = obras.filter((o) => o.concluida);
  return (
    <>
      <Link href="/panel" className="px-3 pb-3 text-xs font-extrabold tracking-[0.24em] text-texto-3 hover:text-texto">DARF · PANEL</Link>

      {/* Cambiar de obra o taller. */}
      {obras.length > 0 && (
        <details key={path} className="group mb-2 rounded-2xl border border-linea-2 bg-telon-2">
          <summary className="flex cursor-pointer list-none items-center gap-3 p-2.5">
            <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[linear-gradient(120deg,#340feb,#830886_55%,#d20122)] text-sm font-extrabold">{(obra?.nombre ?? "O").slice(0, 1)}</span>
            <span className="min-w-0 flex-1">
              <b className="block truncate text-[14px]">{obra ? obra.nombre : "Elegir obra o taller"}</b>
              <span className="block truncate text-[11px] text-texto-3">{obra ? `${obra.tipo} · cambiar` : `${activas.length} activas`}</span>
            </span>
            <Icono nombre="chevron-abajo" className="text-texto-3 transition group-open:rotate-180" />
          </summary>
          <div className="flex max-h-[50vh] flex-col overflow-y-auto border-t border-linea p-1.5">
            {activas.map((o) => (
              <Link key={o.id} href={`/panel/producciones/${o.id}`} aria-current={o.id === obra?.id ? "page" : undefined}
                className={`rounded-lg px-2.5 py-2 text-[13px] font-semibold hover:bg-telon ${o.id === obra?.id ? "text-texto" : "text-texto-2"}`}>
                {o.nombre} <span className="text-[11px] font-normal text-texto-3">· {o.tipo}</span>
              </Link>
            ))}
            {concluidas.length > 0 && <p className="px-2.5 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.16em] text-texto-3">Concluidas</p>}
            {concluidas.map((o) => (
              <Link key={o.id} href={`/panel/producciones/${o.id}`} className="rounded-lg px-2.5 py-1.5 text-[13px] text-texto-3 hover:bg-telon">{o.nombre}</Link>
            ))}
            <Link href="/panel/producciones" className="mt-1 rounded-lg border-t border-linea px-2.5 py-2 text-[13px] font-bold text-lila">Todas las obras y talleres</Link>
          </div>
        </details>
      )}

      <nav aria-label="Panel" className="flex flex-col gap-0.5">
        <Link href="/panel" aria-current={path === "/panel" ? "page" : undefined} className={`${fila} ${path === "/panel" ? "bg-telon-2 text-texto" : "text-texto-2 hover:bg-telon-2"}`}>
          <Icono nombre="check" />Inicio y por hacer{num(pendientes)}
        </Link>
        <Link href="/panel/notificaciones" aria-current={path === "/panel/notificaciones" ? "page" : undefined} className={`${fila} ${path === "/panel/notificaciones" ? "bg-telon-2 text-texto" : "text-texto-2 hover:bg-telon-2"}`}>
          <Icono nombre="campana" />Avisos{num(avisos, true)}
        </Link>
        <Link href="/panel/calendario" aria-current={path === "/panel/calendario" ? "page" : undefined} className={`${fila} ${path === "/panel/calendario" ? "bg-telon-2 text-texto" : "text-texto-2 hover:bg-telon-2"}`}>
          <Icono nombre="calendario" />Calendario
        </Link>

        {obra && (
          <>
            <p className={`${titulo} truncate`}>{obra.nombre}</p>
            {obra.areas.map((a) => {
              const on = abierta.area === a.id;
              return (
                <div key={a.id} className="flex flex-col">
                  <Link href={a.href} aria-current={on && a.paginas.length <= 1 ? "page" : undefined}
                    className={`${fila} ${on ? "bg-telon-2 text-texto" : "text-texto-2 hover:bg-telon-2"}`}>
                    <Icono nombre={a.icono} />{a.label}{num(a.n)}
                  </Link>
                  {on && a.paginas.length > 1 && (
                    <div className="mb-1.5 ml-[22px] mt-0.5 flex flex-col border-l border-linea-2">
                      {a.paginas.map((p, i) => (
                        <div key={p.id} className="flex flex-col">
                          {p.seccion && p.seccion !== a.paginas[i - 1]?.seccion && <span className="px-3.5 pb-0.5 pt-2 text-[9.5px] font-bold uppercase tracking-[0.16em] text-texto-3">{p.seccion}</span>}
                          <Link href={p.href} aria-current={abierta.pagina === p.id ? "page" : undefined}
                            className={`-ml-px flex items-center border-l-2 px-3.5 py-1.5 text-[13px] font-semibold ${abierta.pagina === p.id ? "border-lila text-texto" : "border-transparent text-texto-3 hover:text-texto"}`}>
                            {p.label}{num(p.n)}
                          </Link>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </>
        )}

        {!obra && activas.length > 0 && (
          <>
            <p className={titulo}>Tus obras y talleres</p>
            {activas.slice(0, 6).map((o) => (
              <Link key={o.id} href={`/panel/producciones/${o.id}`} className={`${fila} text-texto-2 hover:bg-telon-2`}>
                <Icono nombre="mascaras" /><span className="truncate">{o.nombre}</span>{num(o.areas.reduce((s, a) => s + a.n, 0))}
              </Link>
            ))}
          </>
        )}

        {empresa.length > 0 && <p className={titulo}>Empresa</p>}
        {empresa.map((s) => (
          <div key={s.id} className="flex flex-col">
            <Link href={s.href} aria-current={s.activa && !s.subs.length ? "page" : undefined}
              className={`${fila} ${s.activa ? "bg-telon-2 text-texto" : "text-texto-2 hover:bg-telon-2"}`}>
              <Icono nombre={s.icono} />{s.label}
            </Link>
            {s.activa && s.subs.length > 0 && (
              <div className="mb-1.5 ml-[22px] mt-0.5 flex flex-col border-l border-linea-2">
                {s.subs.map((x) => (
                  <Link key={x.href} href={x.href} aria-current={s.sub === x.href ? "page" : undefined}
                    className={`-ml-px border-l-2 px-3.5 py-1.5 text-[13px] font-semibold ${s.sub === x.href ? "border-lila text-texto" : "border-transparent text-texto-3 hover:text-texto"}`}>
                    {x.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-0.5 border-t border-linea pt-3">
        <p className="truncate px-3 pb-1 text-[12.5px] text-texto-3"><b className="text-texto-2">{nombre}</b>{rol ? ` · ${rol}` : ""}</p>
        <Link href="/cuenta" className={`${fila} py-1.5 text-[13px] text-texto-3 hover:bg-telon-2`}>Mi cuenta</Link>
        <Link href="/" className={`${fila} py-1.5 text-[13px] text-texto-3 hover:bg-telon-2`}>Ver el sitio <Icono nombre="externo" /></Link>
        {panel1Url && <a href={panel1Url} className={`${fila} py-1.5 text-[13px] text-texto-3 hover:bg-telon-2`}>Panel anterior (1.0) <Icono nombre="externo" /></a>}
        <FormSinBorrar action={logout}>
          <button type="submit" className={`${fila} w-full py-1.5 text-left text-[13px] text-texto-3 hover:bg-telon-2`}>Cerrar sesión</button>
        </FormSinBorrar>
      </div>
    </>
  );
}

// Regresar a la pantalla anterior (Diego 2026-12-15: en celular había que abrir el menú para volver).
// Si se entró directo por una liga y no hay pantalla anterior del panel, va al Inicio.
function Regresar() {
  const router = useRouter();
  return (
    <button type="button" aria-label="Regresar" title="Regresar"
      onClick={() => {
        const delPanel = document.referrer.startsWith(window.location.origin) && window.history.length > 1;
        if (delPanel) router.back(); else router.push("/panel");
      }}
      className="grid size-10 shrink-0 place-items-center rounded-full border border-linea-2 text-texto-2 hover:border-white/50 hover:text-texto">
      <Icono nombre="flecha-izq" />
    </button>
  );
}
