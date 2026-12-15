import Link from "next/link";
import { BirthdayList } from "@/components/BirthdayList";
import { Card } from "@/components/panel/ui";
import { Acciones, Avance, Numero, PorHacer, Renglones, Semana, type FilaPorHacer, type FilaSemana } from "@/components/panel/Tablero";
import { pesos } from "@/components/ventas/comun";
import { ListaRevision } from "@/components/panel/ListaRevision";
import { cumplesDelMes, MESES, type Cumple } from "@/lib/account-rules";
import { createClient } from "@/lib/supabase/server";
import { formatPerformanceDate } from "@/lib/productions";
import { getPanelProduction, listMembers, performanceSummary } from "@/lib/panel-data";
import { can, canAny, groupMembers, PERMISOS_VENTAS } from "@/lib/panel-nav";
import { ordenarPendientes, pendienteHref, pendienteTexto, urgenciaPendiente, verboPendiente } from "@/lib/panel-home-rules";
import { getPendientes } from "@/lib/panel-pendientes";
import { requirePanel } from "@/lib/permissions";
import { kitMissing } from "@/lib/themes";
import { mayus, partesMx } from "@/lib/dates";
import { env } from "@/lib/env";
import { listPerformances, listZones } from "@/lib/boleteria";
import { listoParaVender } from "@/lib/listo-vender";
import { elegir } from "@/lib/poster";
import { todasLasFilas } from "@/lib/supabase/paginar";
import { datosCierre } from "@/lib/cierre-datos";
import { conBoleteria } from "@/lib/tipo-obra-rules";
import { tableroVentas, vendedoresAvance } from "@/lib/ventas-plan";
import { diasEntre, fechaCorta as fechaCortaVenta, funcionesProximas, hoyMx, nombresCortos, pct, ritmo } from "@/lib/ventas-plan-rules";

const fechaCorta = (iso: string) =>
  mayus(new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso)));

/** Asientos activos del mapa: total, sin zona de precio y zonas que usan. */
async function asientosDe(pid: string) {
  const supabase = await createClient();
  const { data } = await todasLasFilas<{ price_category_id: string | null }>((a, b) =>
    supabase.from("seats").select("price_category_id").eq("production_id", pid).eq("is_active", true).order("id").range(a, b));
  return {
    total: data.length,
    sinZona: data.filter((s) => !s.price_category_id).length,
    zonas: [...new Set(data.map((s) => s.price_category_id).filter((z): z is string => !!z))],
  };
}

// Resumen de la obra: estado del kit, funciones y equipo responsable.
export default async function ProductionSummary({ params, searchParams }: PageProps<"/panel/producciones/[id]">) {
  const { id } = await params;
  const creada = (await searchParams).creada === "1";
  const access = await requirePanel(`/panel/producciones/${id}`);
  const [p, funciones, miembros, todos] = await Promise.all([
    getPanelProduction(id),
    performanceSummary(id),
    can(access, id, "obra.ver") ? listMembers(id) : Promise.resolve([]),
    getPendientes(),
  ]);
  // 0085: lo pendiente de esta obra (mismo dato que la bandeja de Inicio).
  const porHacer = ordenarPendientes(todos.filter((x) => x.production_id === id));
  if (!p) return null;
  const faltan = kitMissing(p);
  // La lista que toca según la etapa: "Listo para vender" mientras haya funciones por venir (o ninguna todavía);
  // "Antes de cerrar la temporada" cuando ya pasaron todas.
  const activa = !p.concluded && !["archivada", "cancelada"].includes(p.estado);
  const yaPasaron = activa && funciones.total > 0 && !funciones.proxima;
  // 0139: sin boletería por DARF no hay "Listo para vender".
  const vende = activa && !yaPasaron && conBoleteria(p);
  const cierre = yaPasaron && (can(access, id, "obra.publicar") || can(access, id, "reportes.ver")) ? await datosCierre(id) : null;
  const [fs, zs, as] = vende ? await Promise.all([listPerformances(id), listZones(id), asientosDe(id)]) : [[], [], null];
  const lista = vende && as
    ? listoParaVender({ pid: id, estado: p.estado, funcionesPublicadas: p.funciones_publicadas, kitFaltan: faltan, funciones: fs, zonas: zs, asientos: as, whatsapp: !!env.whatsapp, posterDestacado: !!elegir(p, "destacada"), elencoSinPublicar: porHacer.find((x) => x.tipo === "elenco_sin_publicar")?.n ?? 0, fecha: fechaCorta })
    : null;
  const mes = partesMx().m;
  const supabase = await createClient();
  const ventas = conBoleteria(p) && canAny(access, id, PERMISOS_VENTAS);
  const verVendedores = can(access, id, "ventas.ver") || can(access, id, "vendedores.gestionar");
  const [cumplesTodos, { data: homeData }, tab, vendedores] = await Promise.all([
    can(access, id, "obra.ver") ? supabase.rpc("birthdays", { pid: id }).then((r) => (r.data ?? []) as Cumple[]) : Promise.resolve([] as Cumple[]),
    supabase.rpc("panel_home"),
    ventas ? tableroVentas(id) : Promise.resolve({ t: null, falta: false }),
    verVendedores && conBoleteria(p) ? vendedoresAvance(id).catch(() => []) : Promise.resolve([]),
  ]);
  const cumples = cumplesDelMes(cumplesTodos, mes);
  const base = `/panel/producciones/${id}`;
  const hoy = hoyMx();
  const t = tab.t;

  // Por hacer: los pendientes de la obra, más lo que la venta pide atender (con su botón).
  const filas: FilaPorHacer[] = porHacer.map((x) => ({
    key: `${x.tipo}-${x.ref_id ?? ""}`, n: x.n, texto: ((t) => t.charAt(0).toUpperCase() + t.slice(1))(pendienteTexto(x).replace(/^\d+\s/, "")), detalle: x.ref_titulo, href: pendienteHref(x),
    verbo: verboPendiente(x.tipo), urgencia: urgenciaPendiente(x.tipo),
  }));
  if (t) {
    const v = `${base}/boletos`;
    if (t.apartados_vencidos) filas.unshift({ key: "v-vencidos", n: t.apartados_vencidos, texto: "Apartados que ya pasaron su fecha límite", detalle: "Mandar recordatorio o liberar", href: `${v}/cobranza`, verbo: "Cobrar", urgencia: "alta" });
    if (t.dinero.sin_verificar) filas.push({ key: "v-verificar", n: t.dinero.sin_verificar, texto: "Pagos sin verificar en la cuenta", detalle: "Transferencias y depósitos", href: `${v}/dinero`, verbo: "Verificar", urgencia: "media" });
    if (t.cortesias_por_aprobar) filas.push({ key: "v-cortesias", n: t.cortesias_por_aprobar, texto: "Cortesías por aprobar", href: `${v}/cortesias`, verbo: "Revisar", urgencia: "media" });
    if (t.dinero.descuentos_por_aprobar) filas.push({ key: "v-descuentos", n: t.dinero.descuentos_por_aprobar, texto: "Descuentos especiales por aprobar", href: `${v}/dinero`, verbo: "Aprobar", urgencia: "media" });
  }

  // La semana de esta obra: funciones, ensayos, juntas y eventos.
  type Home = { funciones?: { id: string; production_id: string; starts_at: string; venue: string | null }[]; ensayos?: { id: string; production_id: string; titulo: string; inicia: string; lugar: string | null }[];
    juntas?: { id: string; production_id: string | null; titulo: string; inicia: string; lugar: string | null }[]; eventos?: { id: string; production_id: string | null; titulo: string; inicia: string; lugar: string | null }[] };
  const home = (homeData ?? {}) as Home;
  const semana: FilaSemana[] = [
    ...(home.funciones ?? []).filter((f) => f.production_id === id).map((f) => ({ key: `f${f.id}`, at: f.starts_at, titulo: "Función", detalle: f.venue, href: `${base}/boletos/hoy`, etiqueta: "Función" })),
    ...(home.ensayos ?? []).filter((r) => r.production_id === id).map((r) => ({ key: `e${r.id}`, at: r.inicia, titulo: r.titulo, detalle: r.lugar, href: `${base}/ensayos/${r.id}` })),
    ...(home.juntas ?? []).filter((j) => j.production_id === id).map((j) => ({ key: `j${j.id}`, at: j.inicia, titulo: j.titulo, detalle: j.lugar, href: `/cuenta/equipo/${id}`, etiqueta: "Junta" })),
    ...(home.eventos ?? []).filter((e) => e.production_id === id).map((e) => ({ key: `v${e.id}`, at: e.inicia, titulo: e.titulo, detalle: e.lugar, href: `/panel/eventos#e-${e.id}`, etiqueta: "Evento" })),
  ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 8);
  if (t?.config?.fecha_limite_pago && t.config.fecha_limite_pago >= hoy && diasEntre(hoy, t.config.fecha_limite_pago) <= 7) {
    semana.push({ key: "limite", at: `${t.config.fecha_limite_pago}T18:00:00Z`, titulo: "Fecha límite de pago de apartados", detalle: `${pesos(t.dinero.por_cobrar)} por cobrar`, href: `${base}/boletos/cobranza`, etiqueta: "Fecha límite" });
    semana.sort((a, b) => a.at.localeCompare(b.at));
  }

  // Números de la venta.
  const futuras = t ? funcionesProximas(t.funciones) : [];
  const ocupados = futuras.reduce((s, f) => s + f.pagados + f.cortesias + f.apartados, 0);
  const capacidad = futuras.reduce((s, f) => s + f.capacidad, 0);
  const r = t ? ritmo(t.metas_semana, ocupados, hoy) : null;
  const metaLugares = t?.config?.meta_lugares ?? null;
  const apartados = futuras.reduce((s, f) => s + f.apartados, 0);
  const nombres = t ? nombresCortos(t.funciones) : new Map<string, string>();
  const dias = funciones.proxima ? diasEntre(hoy, hoyMx(new Date(funciones.proxima))) : null;

  const acciones = [
    ...(conBoleteria(p) && can(access, id, "ventas.operar") ? [{ href: `${base}/boletos/taquilla`, texto: "+ Vender", principal: true }] : []),
    ...(t && can(access, id, "ventas.ver") ? [{ href: `${base}/boletos/cobranza`, texto: "Cobranza" }] : []),
    ...(can(access, id, "ensayos.gestionar") ? [{ href: `${base}/ensayos`, texto: "Ensayos" }] : []),
    { href: p.estado === "borrador" ? `/vista-previa/${p.id}` : `/producciones/${p.id}`, texto: p.estado === "borrador" ? "Vista previa" : "Página pública", externo: true },
  ];
  const equipo = groupMembers(miembros);
  const top = [...vendedores].sort((a, b) => b.pagados - a.pagados).filter((v) => v.pagados > 0).slice(0, 4);

  return (
    <>
      {creada && (
        <Card className="border border-exito/40">
          <p className="font-bold text-exito">¡Proyecto creado!</p>
          <p className="text-sm text-texto-2">Ya está en el panel como proyecto. Todo lo que llenaste lo encuentras en <Link href={`${base}/ficha`} className="font-bold text-violeta-claro">Ficha de la producción</Link>. Cuando quieras abrir audiciones, ve a Audiciones.</p>
        </Card>
      )}
      {p.asistente_paso != null && can(access, id, "obra.editar") && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border border-lila/40">
          <div>
            <p className="font-bold">Sigue configurando esta producción</p>
            <p className="text-sm text-texto-2">Te quedaste en el paso {p.asistente_paso} de 5.</p>
          </div>
          <Link href={`${base}/asistente?paso=${p.asistente_paso}`} className="rounded-full bg-texto px-5 py-2.5 text-sm font-bold text-sala">Continuar</Link>
        </Card>
      )}

      {/* Encabezado: la próxima función y los atajos de lo que más se hace. */}
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-[26px] font-extrabold tracking-tight md:text-[30px]">Inicio de la obra</h1>
          <p className="mt-1 text-sm text-texto-2">
            {funciones.proxima
              ? <>Próxima función: <b className="text-texto">{formatPerformanceDate(funciones.proxima)}</b>{dias != null && dias >= 0 ? <> · {dias === 0 ? <b className="text-texto">es hoy</b> : <>faltan <b className="text-texto">{dias} {dias === 1 ? "día" : "días"}</b></>}</> : null}</>
              : funciones.total ? "Ya pasaron todas las funciones." : "Todavía no hay funciones."}
          </p>
        </div>
        <Acciones items={acciones} />
      </header>

      {/* Números: con la venta, el avance; sin ella, lo básico de la obra. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {t ? (
          <>
            <Numero titulo="Lugares" valor={ocupados.toLocaleString("es-MX")} de={metaLugares ? `/ ${metaLugares.toLocaleString("es-MX")}` : `/ ${capacidad.toLocaleString("es-MX")}`} href={`${base}/boletos/resumen`}
              estado={r && r.estado !== "sin_meta" ? { texto: r.estado === "en_meta" ? "en ritmo" : r.estado === "atras" ? "atrás" : "alerta", tono: r.estado === "en_meta" ? "bien" : r.estado === "atras" ? "aviso" : "mal" } : undefined}
              nota={r?.corte ? <>Corte del {fechaCortaVenta(r.corte.fecha)}: {r.corte.meta.toLocaleString("es-MX")}{r.faltan ? <> · faltan {r.faltan}</> : <span className="text-exito"> · logrado</span>}</> : `${apartados} apartados`}>
              <Avance pct={pct(ocupados, metaLugares ?? capacidad)} marca={r?.corte && metaLugares ? pct(r.corte.meta, metaLugares) : null} />
            </Numero>
            <Numero titulo={t.config?.meta_dinero_desde ? "Dinero nuevo" : "Cobrado"} valor={pesos(t.config?.meta_dinero ? t.dinero.cobrado_desde : t.dinero.cobrado)} de={t.config?.meta_dinero ? `/ ${pesos(t.config.meta_dinero)}` : undefined}
              href={`${base}/boletos/dinero`} nota={t.dinero.sin_verificar ? `${t.dinero.sin_verificar} pagos por verificar` : `Hoy: ${pesos(t.dinero.cobrado_hoy)}`}>
              {t.config?.meta_dinero ? <Avance pct={pct(t.dinero.cobrado_desde, t.config.meta_dinero)} /> : null}
            </Numero>
            <Numero className="col-span-2 lg:col-span-1" titulo="Por cobrar" valor={pesos(t.dinero.por_cobrar)} href={`${base}/boletos/cobranza`}
              estado={t.apartados_vencidos ? { texto: `${t.apartados_vencidos} vencidos`, tono: "mal" } : undefined}
              nota={`${apartados} lugares apartados${t.config?.fecha_limite_pago ? ` · límite ${fechaCortaVenta(t.config.fecha_limite_pago)}` : ""}`} />
            <Numero className="col-span-2 lg:col-span-1" titulo="Por función" valor={futuras.length ? undefined : "—"} href={`${base}/boletos/lugares`}>
              <div className="flex flex-col gap-2">
                {futuras.slice(0, 3).map((f) => {
                  const o = f.pagados + f.cortesias + f.apartados;
                  return (
                    <div key={f.id}>
                      <p className="mb-1 flex justify-between text-[13px] font-bold"><span>{nombres.get(f.id)}</span><span>{o} / {f.capacidad}</span></p>
                      <Avance pct={pct(o, f.capacidad)} alto="h-1.5" />
                    </div>
                  );
                })}
              </div>
            </Numero>
          </>
        ) : (
          <>
            <Numero titulo="Funciones" valor={funciones.total} nota={`${funciones.enVenta} en venta`} />
            <Numero titulo="Por hacer" valor={filas.reduce((s, f) => s + f.n, 0)} nota={filas.length ? "pendientes en esta obra" : "todo al día"} />
            <Numero titulo="Equipo con acceso" valor={equipo.length} nota="personas en el panel" href={can(access, id, "permisos.gestionar") ? `${base}/permisos` : undefined} />
            <Numero titulo={`Cumpleaños de ${MESES[mes - 1]}`} valor={cumples.length} nota="del elenco y el equipo" />
          </>
        )}
      </div>
      {tab.falta && ventas && <p className="text-xs text-texto-3">El avance de la venta aparece cuando se aplique el script 0173.</p>}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <PorHacer filas={filas} titulo="Por hacer en esta obra" />
        <Semana filas={semana} hoy={hoy} vacio="Nada de esta obra en los próximos días." />
      </div>

      {lista && (
        <ListaRevision titulo="Listo para vender" listo={lista.listo}
          resumen={lista.listo ? "Todo listo: la obra puede vender boletos." : `Faltan ${lista.faltan} ${lista.faltan === 1 ? "cosa" : "cosas"} para vender.`}
          puntos={lista.puntos.map((x) => ({ ...x, nivel: x.obligatorio ? "obligatorio" : "opcional" }))} />
      )}
      {cierre && (
        <ListaRevision titulo="Antes de cerrar la temporada" listo={cierre.pendientes === 0}
          resumen={cierre.pendientes === 0 ? "Ya pasaron todas las funciones y todo está resuelto: puedes cerrar la temporada." : `Ya pasaron todas las funciones. ${cierre.pendientes} ${cierre.pendientes === 1 ? "cosa por revisar" : "cosas por revisar"} antes de cerrar.`}
          puntos={cierre.puntos.map((x) => ({ ...x, nivel: x.bloquea ? "obligatorio" : "aviso" }))} />
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {t && t.canales.length > 0 && (
          <Renglones titulo="Canales de venta" liga={{ href: `${base}/boletos/resumen`, texto: "Detalle" }}
            filas={[...t.canales].sort((a, b) => b.lugares - a.lugares).slice(0, 5).map((c) => ({ k: c.nombre, v: c.meta ? `${c.lugares} / ${c.meta}` : c.lugares }))} />
        )}
        {verVendedores && conBoleteria(p) && (
          <Renglones titulo="Vendedores" liga={{ href: `${base}/boletos/vendedores`, texto: "Ranking" }} vacio="Nadie ha vendido con código todavía."
            filas={top.map((v, i) => ({ k: `${i + 1}. ${v.nombre}`, v: `${v.pagados}${v.meta ? ` / ${v.meta}` : ""}` }))} />
        )}
        {can(access, id, "obra.ver") && (
          <section className="rounded-[18px] border border-linea bg-telon p-4 md:p-5" aria-label="Cumpleaños">
            <h2 className="mb-3 text-[11.5px] font-bold uppercase tracking-[0.14em] text-texto-3">Cumpleaños de {MESES[mes - 1]}</h2>
            <BirthdayList items={cumples} vacio="Nadie del elenco o del equipo cumple años este mes (o aún no registran su fecha)." />
          </section>
        )}
        <Renglones titulo="Equipo con acceso" liga={can(access, id, "permisos.gestionar") ? { href: `${base}/permisos`, texto: "Permisos" } : { href: `${base}/guia`, texto: "Guía de tu rol" }}
          vacio="Nadie tiene un rol asignado en esta obra todavía (el Director siempre tiene acceso)."
          filas={equipo.slice(0, 5).map((m) => ({ k: m.nombre || m.email, v: <span className="font-semibold text-texto-2">{m.roles.map((x) => x.role_nombre).join(", ")}</span> }))} />
      </div>
    </>
  );
}
