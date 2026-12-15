import { FormSinBorrar } from "@/components/FormSinBorrar";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/panel/ActionForm";
import { BuscarCuenta } from "@/components/panel/BuscarCuenta";
import { ConfirmSubmit } from "@/components/panel/ConfirmSubmit";
import { Card, Notice, PanelTitle, button, input, recuadro } from "@/components/panel/ui";
import { FILTROS, LISTAS, filtroValido, listasDirectorio, unirDirectorio, type CuentaUsuario, type FichaPersona, type FilaDirectorio } from "@/lib/directory-rules";
import { requireCasa } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { linkAccount, mergePeople } from "../talento/actions";
import { borrarCuenta, changeGlobalRole } from "../usuarios/actions";
import { Icono } from "@/components/Icono";

export const metadata: Metadata = { title: "Directorio" };

// Directorio (solo el Director): Talento y Usuarios en una sola lista.
// Cada persona abre su ficha; aquí se cambia su rol general, se liga su cuenta y se unen duplicados.
export default async function Directorio({ searchParams }: PageProps<"/panel/personas">) {
  const access = await requireCasa("casa.personas", "/panel/personas");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const filtro = filtroValido(sp.filtro);
  const supabase = await createClient();
  const [{ data: fichas }, { data: cuentas, error }, { data: sug }, casaRes, puestosRes, vaciasRes, equiposRes, empleadosRes, activosRes] = await Promise.all([
    supabase.rpc("people_directory", { q: q || null }),
    supabase.rpc("admin_list_users", { q: q || null }),
    supabase.rpc("people_link_suggestions"),
    // Puestos de Casa DARF (0102). 0184: los ve todo quien entra al Directorio (antes solo el admin general y la lista salía en 0).
    supabase.rpc("casa_lista"),
    supabase.from("panel_roles").select("id, nombre").eq("alcance", "casa"),
    // Cuentas vacías (0111): solo el admin las ve y las borra.
    access.isDirector ? supabase.rpc("cuentas_vacias") : Promise.resolve({ data: null }),
    // 0176: cuentas sin ficha con acceso a alguna obra con puesto de equipo.
    supabase.rpc("cuentas_en_equipos"),
    // 0177: empleados de la empresa (Productions o Academy).
    supabase.rpc("cuentas_empleados"),
    // 0185: equipo en obras vigentes (el resto del equipo pasa a ex trabajadores).
    supabase.rpc("directorio_equipo_activo"),
  ]);
  const vaciasLista = (vaciasRes.data ?? []) as { id: string; email: string; nombre: string | null }[];
  const vacias = new Set(vaciasLista.map((v) => v.id));
  const cuentasLista = (cuentas ?? []) as CuentaUsuario[];
  // La lista de cuentas trae hasta 100; las vacías se agregan aunque no estén entre esas.
  for (const v of vaciasLista) if (!cuentasLista.some((c) => c.id === v.id) && (!q || `${v.email} ${v.nombre ?? ""}`.toLowerCase().includes(q.toLowerCase()))) cuentasLista.push({ id: v.id, email: v.email, nombre: v.nombre, rol: "fan" });
  const nombrePuesto = new Map(((puestosRes.data ?? []) as { id: string; nombre: string }[]).map((r) => [r.id, r.nombre]));
  // 0144: si tiene cargo específico, sale ese; si no, sus puestos.
  const casa = Object.fromEntries(((casaRes.data ?? []) as { user_id: string; roles: string[]; cargo: string | null }[])
    .map((m) => [m.user_id, m.cargo ? [m.cargo] : m.roles.map((r) => nombrePuesto.get(r) ?? r)]));
  const equipos = new Set((equiposRes.data ?? []) as string[]);
  const filas = unirDirectorio((fichas ?? []) as FichaPersona[], cuentasLista, filtro, casa, vacias, equipos);
  const activosLista = activosRes.error ? null : ((activosRes.data ?? []) as { person_id: string | null; user_id: string | null }[]);
  const activos = activosLista && {
    personas: new Set(activosLista.flatMap((x) => (x.person_id ? [x.person_id] : []))),
    cuentas: new Set(activosLista.flatMap((x) => (x.user_id ? [x.user_id] : []))),
  };
  const listas = listasDirectorio(filas, new Set(((empleadosRes.data ?? []) as { user_id: string }[]).map((e) => e.user_id)), activos ?? undefined);
  const filtros = FILTROS.filter((f) => f.id !== "vacias" || access.isDirector);
  const fichasLista = (fichas ?? []) as FichaPersona[];
  const sugerencias = (sug ?? []) as { person_id: string; persona: string; user_id: string; email: string; cuenta: string; motivo: string }[];
  const qs = (f: string) => `/panel/personas?${new URLSearchParams({ ...(q ? { q } : {}), ...(f !== "todos" ? { filtro: f } : {}) })}`;

  return (
    <>
      <PanelTitle eyebrow="Personas" title="Directorio">
        Todas las personas de DARF: elenco, equipos y cuentas registradas. Abre la ficha para ver su historial. “Admin (dueño)” lo puede todo; las demás son “Cuenta”. Para dar acceso a toda la empresa usa Ajustes, en Casa DARF; para una sola obra, la pestaña Permisos de esa obra.
      </PanelTitle>
      {typeof sp.error === "string" && <Notice>{sp.error}</Notice>}
      {sp.ok === "1" && <Notice ok>Rol actualizado.</Notice>}
      {sp.ok === "borrada" && <Notice ok>Cuenta borrada.</Notice>}
      {error && <Notice>{error.message}</Notice>}

      {sugerencias.length > 0 && (
        <Card className="flex flex-col gap-2 border border-[#a48bff]/40">
          <h2 className="titular text-xl">Posibles ligas ({sugerencias.length})</h2>
          <p className="text-sm text-texto-2">Personas del elenco sin cuenta cuyo nombre coincide con una cuenta registrada. Revisa que sea la misma persona antes de ligar: su historial de obras quedará en su ficha.</p>
          <ul className="flex flex-col gap-2">
            {sugerencias.map((x) => (
              <li key={`${x.person_id}-${x.user_id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sala px-3 py-2 text-sm">
                <span className="min-w-0 wrap-anywhere"><b>{x.persona}</b> <span className="text-texto-3"><Icono nombre="intercambio" /></span> {x.cuenta} <span className="text-texto-3">· {x.email} · {x.motivo}</span></span>
                <ActionForm inline action={linkAccount} hidden={{ id: x.person_id, email: x.email }} confirm={`¿Ligar la ficha de ${x.persona} a la cuenta ${x.email}?`} submit="Ligar" submitClass="rounded-full bg-texto px-3 py-1.5 text-xs font-bold text-sala" />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <form className="flex flex-wrap gap-2">
        <input className={`${input} max-w-md min-w-0 flex-1 basis-56`} name="q" defaultValue={q} placeholder="Buscar por nombre o correo" />
        {filtro !== "todos" && <input type="hidden" name="filtro" value={filtro} />}
        <button className={button}>Buscar</button>
      </form>
      <nav aria-label="Filtro" className="flex flex-wrap gap-2 text-sm">
        {filtros.map((f) => (
          <Link key={f.id} href={qs(f.id)} className={`rounded-full border px-3 py-1.5 font-semibold ${filtro === f.id ? "border-texto" : "border-linea-2"}`}>{f.label}</Link>
        ))}
      </nav>

      {/* 0176: listas desplegables por tipo de persona. Al buscar se abren las que tienen resultados. */}
      <div className="flex flex-col gap-2.5">
        {LISTAS.map((l) => {
          const lista = listas[l.id];
          return (
            <details key={l.id} open={!!q && lista.length > 0} className={`group ${recuadro} overflow-hidden`}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-4 py-3.5 hover:bg-telon-2/50 md:px-5">
                <span className="min-w-0">
                  <span className="flex items-center gap-2"><b className="text-[15px]">{l.titulo}</b><span className="rounded-full bg-telon-2 px-2 py-px text-[11.5px] font-bold text-texto-2">{lista.length}</span></span>
                  <span className="mt-0.5 block text-[12.5px] text-texto-3">{l.ayuda}</span>
                </span>
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-linea text-texto-3 transition group-open:rotate-180"><Icono nombre="chevron-abajo" /></span>
              </summary>
              <ul className="divide-y divide-linea border-t border-linea bg-sala/40">
                {lista.map((p) => <FilaPersona key={p.key} p={p} yo={access.session.userId} esDirector={access.isDirector} q={q} filtro={filtro} />)}
                {lista.length === 0 && <li className="px-4 py-3.5 text-sm text-texto-3 md:px-5">{l.id === "empresa" ? "Aún no hay empleados de la empresa dados de alta." : "Sin resultados."}</li>}
              </ul>
            </details>
          );
        })}
      </div>

      {fichasLista.length > 1 && (
        <Card>
          <h2 className="titular mb-1 text-xl">Unir fichas duplicadas</h2>
          <p className="mb-3 text-sm text-texto-2">Los créditos de la que se une pasan a la que se queda, y la duplicada desaparece. Si una tiene cuenta, se conserva esa cuenta.</p>
          <ActionForm action={mergePeople} confirm="¿Unir estas dos fichas? No se puede deshacer (queda en la Bitácora)." submit="Unir">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs font-semibold">Se queda
                <select className={input} name="keep" required defaultValue="">{[<option key="" value="" disabled>Elige…</option>, ...fichasLista.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.email ? ` (${p.email})` : ""} · {p.creditos} créditos</option>)]}</select>
              </label>
              <label className="flex flex-col gap-1 text-xs font-semibold">Se une (desaparece)
                <select className={input} name="quitar" required defaultValue="">{[<option key="" value="" disabled>Elige…</option>, ...fichasLista.map((p) => <option key={p.id} value={p.id}>{p.nombre}{p.email ? ` (${p.email})` : ""} · {p.creditos} créditos</option>)]}</select>
              </label>
            </div>
          </ActionForm>
        </Card>
      )}
    </>
  );
}

function FilaPersona({ p, yo, esDirector, q, filtro }: { p: FilaDirectorio; yo: string; esDirector: boolean; q: string; filtro: string }) {
  return (
    <li key={p.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm md:px-5">
      <span className="min-w-0 wrap-anywhere">
        <Link href={p.fichaHref} className="font-bold hover:text-violeta-claro">{p.nombre}</Link>
        {p.userId === yo && <span className="ml-2 text-xs text-texto-3">(tú)</span>}
        {p.email ? <span className="text-texto-3"> · {p.email}</span> : <span className="text-xs text-aviso"> · sin cuenta</span>}
        {p.casa.map((c) => (
          <span key={c} className="ml-2 inline-block rounded-full bg-[linear-gradient(90deg,#ffb8ec,#c9b2ff,#9fe2ff,#b9ffe0,#ffe6a8)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#1a1030]">Casa DARF · {c}</span>
        ))}
        <span className="block text-xs text-texto-3">{p.obras.join(", ") || "Sin créditos"}{p.creditos ? ` · ${p.creditos} créditos` : ""}</span>
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        {p.userId && p.rol && esDirector ? (
          <FormSinBorrar action={changeGlobalRole} className="flex items-center gap-2">
            <input type="hidden" name="id" value={p.userId} />
            <input type="hidden" name="q" value={q} />
            <select name="rol" defaultValue={p.rol} className={`${input} py-1.5 text-xs`} aria-label={`Rol general de ${p.nombre}`}>
              <option value="fan">Cuenta</option>
              <option value="admin">Admin (dueño)</option>
              {p.rol === "staff" && <option value="staff" disabled>Staff (antiguo)</option>}
            </select>
            <ConfirmSubmit message={`¿Cambiar el rol general de ${p.nombre}?`} className="rounded-full border border-linea-2 px-3 py-1 text-xs font-bold">Guardar</ConfirmSubmit>
          </FormSinBorrar>
        ) : !p.userId && p.personId ? (
          <ActionForm inline action={linkAccount} hidden={{ id: p.personId }} submit="Ligar" submitClass="rounded-full border border-linea-2 px-3 py-1 text-xs font-bold">
            <BuscarCuenta className="w-56 max-w-full" placeholder="Nombre o correo de su cuenta" />
          </ActionForm>
        ) : null}
        {/* 0105: la ficha quedó en la cuenta equivocada (alguien se registró dos veces): pasarla a la buena. */}
        {p.userId && p.personId && (
          <details className="relative">
            <summary className="cursor-pointer text-xs font-bold text-texto-3 hover:text-texto">Cambiar cuenta</summary>
            <div className="mt-2 flex flex-col gap-2 rounded-xl border border-linea-2 bg-telon p-3 sm:absolute sm:right-0 sm:z-20 sm:w-80">
              <p className="text-xs text-texto-2">Pasa esta ficha y sus créditos a otra cuenta de la misma persona. La cuenta actual queda sin ficha.</p>
              <ActionForm action={linkAccount} hidden={{ id: p.personId }} confirm={`¿Pasar la ficha de ${p.nombre} y sus créditos a la cuenta elegida?`} submit="Cambiar" submitClass="rounded-full border border-linea-2 px-3 py-1 text-xs font-bold self-start">
                <BuscarCuenta placeholder="Nombre o correo de la cuenta buena" />
              </ActionForm>
            </div>
          </details>
        )}
        {p.vacia && p.userId && (
          <FormSinBorrar action={borrarCuenta}>
            <input type="hidden" name="id" value={p.userId} />
            <input type="hidden" name="q" value={q} />
            <input type="hidden" name="filtro" value={filtro} />
            <ConfirmSubmit message={`¿Borrar la cuenta ${p.email ?? p.nombre}? Está vacía (sin ficha, obras ni compras). No se puede deshacer.`} className="rounded-full border border-[#ff8fa3]/50 px-3 py-1 text-xs font-bold text-[#ff8fa3]">Borrar</ConfirmSubmit>
          </FormSinBorrar>
        )}
        <Link href={p.fichaHref} className="text-xs font-bold text-violeta-claro">Ficha <Icono nombre="flecha-der" /></Link>
      </span>
    </li>
  );
}
