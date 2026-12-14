import Link from "next/link";
import { Card } from "@/components/panel/ui";
import { CopiarTexto } from "@/components/CopiarTexto";
import { Barra, Dato, pesos, SelectorFuncion } from "@/components/ventas/comun";
import { ligaWhatsApp } from "@/lib/pago-rules";
import type { Tablero } from "@/lib/ventas-plan";
import { cortesiasLibres, fechaCorta, funcionesProximas, fechaLarga, hoyMx, llenarPlantilla, nombresCortos, pct, ritmo, textoPlantilla, textoQuedan } from "@/lib/ventas-plan-rules";

const RITMO = {
  en_meta: ["Vamos en meta", "bg-exito/15 text-exito"],
  atras: ["Vamos atrás", "bg-aviso/15 text-aviso"],
  alerta: ["Alerta: muy abajo de la meta", "bg-carmin/20 text-[#ffd1d8]"],
  sin_meta: ["Sin metas semanales", "bg-white/10 text-texto-2"],
} as const;

/** Lo que se ve en el Resumen de ventas (0173), ya con los datos leídos. */
export function ResumenVista({ t, plantillas, obra, origen, base, id, sp }: {
  t: Tablero; plantillas: Record<string, string>; obra: { nombre: string } | null; origen: string; base: string; id: string; sp: { funcion?: string | string[] };
}) {
  const hoy = hoyMx();
  const futuras = funcionesProximas(t.funciones);
  const funcion = typeof sp.funcion === "string" && t.funciones.some((f) => f.id === sp.funcion) ? sp.funcion : "";
  const vista = funcion ? t.funciones.filter((f) => f.id === funcion) : futuras;
  const suma = (k: "capacidad" | "pagados" | "cortesias" | "apartados" | "bloqueados") => vista.reduce((s, f) => s + f[k], 0);
  const ocupadosTodo = futuras.reduce((s, f) => s + f.pagados + f.cortesias + f.apartados, 0);
  const ocupados = suma("pagados") + suma("cortesias") + suma("apartados");
  const quedan = Math.max(0, suma("capacidad") - ocupados - suma("bloqueados"));
  const cfg = t.config;
  const r = ritmo(t.metas_semana, ocupadosTodo, hoy);
  const nombres = nombresCortos(t.funciones);
  const libresCortesia = cortesiasLibres(cfg?.cortesias_tope, t.cortesias_usadas);

  // Lo que hay que atender hoy.
  const alertas: { texto: string; liga: string; tono: "mal" | "aviso" }[] = [];
  if (t.apartados_vencidos) alertas.push({ texto: `${t.apartados_vencidos} apartados ya pasaron su fecha límite de pago`, liga: "cobranza", tono: "mal" });
  if (t.dinero.sin_verificar) alertas.push({ texto: `${t.dinero.sin_verificar} pagos por transferencia o depósito sin verificar en la cuenta`, liga: "dinero", tono: "aviso" });
  if (t.dinero.descuentos_por_aprobar) alertas.push({ texto: `${t.dinero.descuentos_por_aprobar} descuentos especiales por aprobar`, liga: "dinero", tono: "aviso" });
  if (t.cortesias_por_aprobar) alertas.push({ texto: `${t.cortesias_por_aprobar} cortesías esperando aprobación`, liga: "cortesias", tono: "aviso" });
  if (libresCortesia != null && libresCortesia <= 5) alertas.push({ texto: libresCortesia === 0 ? "Ya se usó todo el tope de cortesías" : `Solo quedan ${libresCortesia} cortesías del tope`, liga: "cortesias", tono: "aviso" });
  if (t.sin_canal) alertas.push({ texto: `${t.sin_canal} lugares sin canal registrado (no se sabe de dónde vinieron)`, liga: "", tono: "aviso" });
  if (t.comision_escuelas > 0) alertas.push({ texto: `${pesos(t.comision_escuelas)} de aportación a escuelas por pagar`, liga: "instituciones", tono: "aviso" });
  if (r.estado === "alerta" || r.estado === "atras") alertas.unshift({ texto: r.estado === "alerta" ? "La venta va muy abajo de la meta de la semana" : `No llegamos al corte del ${fechaCorta(r.anterior?.fecha)} (${r.anterior?.meta} lugares)`, liga: "", tono: r.estado === "alerta" ? "mal" : "aviso" });

  // Texto de lugares disponibles para compartir (siempre "aparta tu lugar").
  const quedanTexto = textoQuedan(futuras.map((f) => ({ nombre: nombres.get(f.id) ?? "", quedan: Math.max(0, f.capacidad - f.pagados - f.cortesias - f.apartados - f.bloqueados) })));
  const ligaObra = `${origen}/producciones/${id}`;
  const textoDisp = llenarPlantilla(textoPlantilla("disponibilidad", plantillas), { obra: obra?.nombre ?? "la obra", quedan: quedanTexto, link: ligaObra, whatsapp: cfg?.whatsapp ?? "" });

  // Avance de los últimos 21 días.
  const dias = t.diario.slice(-21);
  const maxDia = Math.max(1, ...dias.map((d) => d.lugares));

  return (
    <>
      <SelectorFuncion base={`${base}/resumen`} funciones={futuras} actual={funcion} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Dato titulo={funcion ? `Ocupados en ${nombres.get(funcion)}` : "Lugares ocupados"} valor={ocupados.toLocaleString("es-MX")}
          nota={<>{suma("pagados")} pagados · {suma("apartados")} apartados · {suma("cortesias")} cortesías</>} />
        <Dato titulo="Quedan" valor={quedan.toLocaleString("es-MX")} nota={`de ${suma("capacidad").toLocaleString("es-MX")} lugares${suma("bloqueados") ? ` · ${suma("bloqueados")} bloqueados` : ""}`} />
        <Dato titulo="Cobrado" valor={pesos(t.dinero.cobrado)} nota={`Hoy: ${pesos(t.dinero.cobrado_hoy)}`} tono="bien" />
        <Dato titulo="Por cobrar (apartados)" valor={pesos(t.dinero.por_cobrar)} nota={cfg?.fecha_limite_pago ? `Fecha límite: ${fechaLarga(cfg.fecha_limite_pago)}` : undefined} tono={t.dinero.por_cobrar ? "aviso" : undefined} />
      </div>

      <Card>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="titular text-xl">Meta de la temporada</h2>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${RITMO[r.estado][1]}`}>{RITMO[r.estado][0]}</span>
        </div>
        {cfg?.meta_lugares ? (
          <div className="mt-3 flex flex-col gap-1.5">
            <p className="text-sm"><b className="text-lg">{ocupadosTodo.toLocaleString("es-MX")}</b> de {cfg.meta_lugares.toLocaleString("es-MX")} lugares ({pct(ocupadosTodo, cfg.meta_lugares)}%)</p>
            <Barra pagados={futuras.reduce((s, f) => s + f.pagados + f.cortesias, 0)} apartados={futuras.reduce((s, f) => s + f.apartados, 0)} total={cfg.meta_lugares} />
          </div>
        ) : <p className="mt-2 text-sm text-texto-2">Aún no hay meta de lugares. <Link href={`${base}/configuracion`} className="font-bold text-violeta-claro">Ponla en Configuración</Link>.</p>}
        {cfg?.meta_dinero ? (
          <div className="mt-4 flex flex-col gap-1.5">
            <p className="text-sm"><b className="text-lg">{pesos(t.dinero.cobrado_desde)}</b> de {pesos(cfg.meta_dinero)} {cfg.meta_dinero_desde ? `nuevos desde el ${fechaCorta(cfg.meta_dinero_desde)}` : "cobrados"} ({pct(t.dinero.cobrado_desde, cfg.meta_dinero)}%)</p>
            <Barra pagados={t.dinero.cobrado_desde} total={cfg.meta_dinero} alto="h-2" />
          </div>
        ) : null}
        {r.corte && (
          <div className="mt-4 rounded-xl bg-sala/60 p-3 text-sm">
            {r.faltan > 0
              ? <p>Próximo corte: <b>{fechaLarga(r.corte.fecha)}</b>, meta <b>{r.corte.meta}</b> lugares. Faltan <b>{r.faltan}</b> en {r.dias} {r.dias === 1 ? "día" : "días"}: unos <b>{r.porDia} lugares por día</b>.</p>
              : <p>Ya llegamos a la meta del corte del {fechaLarga(r.corte.fecha)} ({r.corte.meta} lugares).</p>}
            <ul className="mt-2 flex flex-wrap gap-1.5 text-xs">
              {t.metas_semana.map((m) => (
                <li key={m.fecha} className={`rounded-full px-2.5 py-1 ${m.fecha < hoy ? (ocupadosTodo >= m.meta ? "bg-exito/15 text-exito" : "bg-carmin/15 text-[#ffd1d8]") : m.fecha === r.corte?.fecha ? "bg-texto text-sala font-bold" : "bg-white/10 text-texto-2"}`}>
                  {fechaCorta(m.fecha)}: {m.meta}{m.alerta ? ` (alerta ${m.alerta})` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      {alertas.length > 0 && (
        <Card>
          <h2 className="titular mb-2 text-xl">Para atender</h2>
          <ul className="flex flex-col gap-2 text-sm">
            {alertas.map((a) => (
              <li key={a.texto} className="flex flex-wrap items-center justify-between gap-2">
                <span className={a.tono === "mal" ? "text-[#ff8fa3]" : "text-aviso"}>{a.texto}</span>
                {a.liga && <Link href={`${base}/${a.liga}`} className="text-xs font-bold text-violeta-claro">Ver</Link>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="titular mb-3 text-xl">Por función</h2>
        <ul className="flex flex-col gap-4">
          {vista.map((f) => {
            const q = Math.max(0, f.capacidad - f.pagados - f.cortesias - f.apartados - f.bloqueados);
            return (
              <li key={f.id} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <b>{nombres.get(f.id)}</b>
                  <span className="text-texto-2">{f.pagados} pagados · {f.apartados} apartados · {f.cortesias} cortesías · <b className="text-texto">quedan {q}</b></span>
                </div>
                <Barra pagados={f.pagados + f.cortesias} apartados={f.apartados} total={f.capacidad} />
              </li>
            );
          })}
          {vista.length === 0 && <li className="text-sm text-texto-2">No hay funciones próximas.</li>}
        </ul>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="titular mb-1 text-xl">Por canal</h2>
          <p className="mb-3 text-xs text-texto-3">Lugares apartados y pagados según de dónde vinieron. Elenco y Equipo se cuentan solos por el código de vendedor.</p>
          {t.canales.length ? (
            <ul className="flex flex-col gap-3">
              {t.canales.map((c) => (
                <li key={c.id} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-2 text-sm"><span>{c.nombre}</span><span className="text-texto-2">{c.lugares}{c.meta ? ` de ${c.meta}` : ""}</span></div>
                  <Barra pagados={c.pagados} apartados={c.lugares - c.pagados} total={c.meta || Math.max(c.lugares, 1)} alto="h-2" />
                </li>
              ))}
              {t.sin_canal > 0 && <li className="text-xs text-texto-3">Sin canal registrado: {t.sin_canal} lugares. Regístralo en cada orden (Órdenes, Datos de la venta).</li>}
            </ul>
          ) : <p className="text-sm text-texto-2">Aún no hay canales. <Link href={`${base}/configuracion`} className="font-bold text-violeta-claro">Créalos en Configuración</Link>.</p>}
        </Card>
        <Card>
          <h2 className="titular mb-1 text-xl">Quién vendió más esta semana</h2>
          <p className="mb-3 text-xs text-texto-3">Lugares pagados en los últimos 7 días.</p>
          {t.top_semana.length ? (
            <ol className="flex flex-col gap-2 text-sm">
              {t.top_semana.map((v, k) => (
                <li key={v.seller_id} className="flex justify-between gap-2"><span><b className="mr-2 text-texto-3">{k + 1}</b>{v.nombre}</span><b>{v.lugares}</b></li>
              ))}
            </ol>
          ) : <p className="text-sm text-texto-2">Nadie ha vendido con código esta semana.</p>}
          <Link href={`${base}/vendedores`} className="mt-3 inline-block text-xs font-bold text-violeta-claro">Ver todos los vendedores</Link>
        </Card>
      </div>

      {dias.length > 0 && (
        <Card>
          <h2 className="titular mb-3 text-xl">Lugares por día</h2>
          <div className="flex h-28 items-end gap-1" role="img" aria-label="Lugares apartados o pagados por día en las últimas semanas">
            {dias.map((d) => (
              <div key={d.fecha} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-[10px] text-texto-3">{d.lugares}</span>
                <div className="w-full rounded-t bg-violeta-claro/70" style={{ height: `${Math.max(4, (d.lugares / maxDia) * 80)}px` }} />
              </div>
            ))}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-texto-3"><span>{fechaCorta(dias[0].fecha)}</span><span>{fechaCorta(dias[dias.length - 1].fecha)}</span></div>
        </Card>
      )}

      <Card>
        <h2 className="titular mb-1 text-xl">Lugares disponibles para compartir</h2>
        <p className="mb-3 text-xs text-texto-3">Para estados de WhatsApp y grupos. El texto se cambia en Configuración, Mensajes.</p>
        <p className="whitespace-pre-line rounded-xl bg-sala/60 p-3 text-sm">{textoDisp}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <CopiarTexto texto={textoDisp} etiqueta="Copiar texto" className="rounded-full border border-white/25 px-4 py-2 text-xs font-bold hover:border-white/50" />
          <a href={`https://wa.me/?text=${encodeURIComponent(textoDisp)}`} target="_blank" rel="noreferrer" className="rounded-full border border-white/25 px-4 py-2 text-xs font-bold hover:border-white/50">Mandar por WhatsApp</a>
          <a href={`${base}/resumen/imagen`} download className="rounded-full border border-white/25 px-4 py-2 text-xs font-bold hover:border-white/50">Descargar imagen</a>
          {cfg?.whatsapp && ligaWhatsApp(cfg.whatsapp, "") && <span className="self-center text-xs text-texto-3">WhatsApp de producción: {cfg.whatsapp}</span>}
        </div>
      </Card>
    </>
  );
}
