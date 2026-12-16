import type { Metadata } from "next";
import Link from "next/link";
import { PageHeading } from "@/components/PageHeading";
import { requireSession } from "@/lib/auth";
import { mayus } from "@/lib/dates";
import { diaDePago, lineaParte } from "@/lib/honorarios-rules";
import { estadoPago, METODO_HON, porObra, textoEstado, totalesHon, type MiPago } from "@/lib/mis-honorarios-rules";
import { createClient } from "@/lib/supabase/server";
import { ActionForm } from "@/components/panel/ActionForm";
import { noMeLlego, yaMeLlego, yaMeLlegoCierre } from "./actions";
import { DatosPago, type DatosPagoFila } from "./DatosPago";
import { Volver } from "@/components/Volver";

export const metadata: Metadata = { title: "Mis honorarios" };

const pesosRed = (n: number) => `$${Number(n).toLocaleString("es-MX")}`;
const nombreMes = (periodo: string) => mayus(new Date(`${periodo.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }));

// Mis honorarios (0150, 0175): mi pago de cada mes cerrado y de cada cierre con su desglose, cómo se pagó (transferencia o
// efectivo), si ya lo confirmé o avisé que no me llegó, y cuánto llevo cobrado en total y por obra. La base solo me deja
// ver lo mío (hon_mes_personas y hon_cierre_personas, por mi ficha de persona).
export default async function MisHonorarios() {
  const session = await requireSession("/cuenta/honorarios");
  const supabase = await createClient();
  // 0186: solo mis fichas. A las cabezas la base les deja ver los pagos de todos; sin este filtro, su "Mis honorarios"
  // mezclaba pagos ajenos.
  const { data: misIds } = await supabase.rpc("mis_personas");
  const ids = ((misIds ?? []) as string[]).length ? (misIds as string[]) : ["00000000-0000-0000-0000-000000000000"];
  // "*": así la página sigue funcionando aunque la base todavía no tenga las columnas de 0175.
  const [{ data: dm }, { data: dc }, { data: dob }, { data: aplica }, { data: dp }, { data: emps }, { count: enCasa }] = await Promise.all([
    supabase.from("hon_mes_personas").select("*").in("person_id", ids).order("periodo", { ascending: false }),
    supabase.from("hon_cierre_personas").select("*").in("person_id", ids),
    supabase.rpc("mis_honorarios_obras"),
    // 0161: a quién le toca (creativos y elenco de obras profesionales) y cómo quiere cobrar.
    supabase.rpc("mis_honorarios_aplica"),
    // Solo mis fichas: a las cabezas la base les deja leer los datos de todos (salía la CLABE de otra persona).
    supabase.from("hon_datos_pago").select("metodo, titular, banco, clabe").in("person_id", ids).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    // 0186: si además es empleado de la empresa o está en Casa DARF.
    supabase.from("empleados").select("empresa, puesto, sueldo, periodicidad, activo").eq("user_id", session.userId).eq("activo", true),
    supabase.from("casa_members").select("user_id", { count: "exact", head: true }).eq("user_id", session.userId),
  ]);
  const empleos = (emps ?? []) as { empresa: string; puesto: string; sueldo: number; periodicidad: string }[];
  type Fila = Omit<MiPago, "tipo" | "id" | "titulo"> & { periodo?: string; cierre_id?: string; titulo?: string | null; fondo_aplicado?: boolean };
  const fila = (x: Fila) => ({ metodo: x.metodo ?? null, no_llego_at: x.no_llego_at ?? null, no_llego_nota: x.no_llego_nota ?? null });
  const meses = ((dm ?? []) as Fila[]).map((x) => ({ ...x, ...fila(x), tipo: "mes" as const, id: x.periodo!, titulo: nombreMes(x.periodo!) }));
  const cierres = ((dc ?? []) as Fila[]).map((x) => ({ ...x, ...fila(x), tipo: "cierre" as const, id: x.cierre_id!, titulo: x.titulo ?? "Cierre de temporada" }));
  const todos: MiPago[] = [...meses, ...cierres];
  // El comprobante (foto de la transferencia o del recibo de efectivo), con liga temporal.
  const paths = todos.map((m) => m.comprobante_path).filter((x): x is string => !!x);
  const firmadas = paths.length ? (await supabase.storage.from("honorarios").createSignedUrls(paths, 600)).data ?? [] : [];
  const urlDe = new Map(firmadas.filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl as string]));
  const anio = String(new Date().getFullYear());
  const t = totalesHon(todos, anio);
  const obras = porObra(todos, new Map(((dob ?? []) as { clave: string; production_id: string; nombre: string }[]).map((o) => [o.clave, o])));

  const estado = (p: MiPago) => {
    const e = estadoPago(p);
    const cls = e === "recibido" ? "bg-[#14532d] text-[#bbf7d0]" : e === "pendiente" ? "bg-white/10 text-texto-2" : e === "no_llego" ? "bg-[#5a1a22] text-[#fecdd3]" : "bg-aviso/20 text-aviso";
    return <span className={`rounded-full px-3 py-1 text-xs font-bold ${cls}`}>{textoEstado(p)}</span>;
  };
  const acciones = (p: MiPago) => {
    const e = estadoPago(p);
    if (e !== "por_confirmar" && e !== "no_llego") return null;
    return (
      <div className="flex flex-wrap items-start gap-3">
        {p.tipo === "mes"
          ? <ActionForm inline action={yaMeLlego} hidden={{ periodo: p.id }} submit={p.metodo === "efectivo" ? "Sí lo recibí" : "Ya me llegó"} submitClass="rounded-full bg-texto px-4 py-1.5 text-xs font-bold text-sala" />
          : <ActionForm inline action={yaMeLlegoCierre} hidden={{ cierre: p.id }} submit={p.metodo === "efectivo" ? "Sí lo recibí" : "Ya me llegó"} submitClass="rounded-full bg-texto px-4 py-1.5 text-xs font-bold text-sala" />}
        {e === "por_confirmar" && (
          <details className="text-sm">
            <summary className="cursor-pointer rounded-full border border-white/25 px-4 py-1.5 text-xs font-bold">No me llegó</summary>
            <div className="mt-2">
              <ActionForm action={noMeLlego} hidden={{ tipo: p.tipo, id: p.id }} submit="Avisar a DARF" submitClass="self-start rounded-full bg-texto px-4 py-1.5 text-xs font-bold text-sala">
                <input name="nota" maxLength={300} placeholder="¿Qué pasó? (opcional)" className="rounded-lg border border-white/10 bg-sala px-3 py-2 text-sm" />
              </ActionForm>
            </div>
          </details>
        )}
      </div>
    );
  };
  const tarjeta = (p: MiPago & { fondo_aplicado?: boolean }, nota: React.ReactNode, recibo: string) => (
    <li key={`${p.tipo}-${p.id}`} className="flex flex-col gap-3 rounded-2xl bg-telon p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="titular text-xl">{p.titulo}</h3>
        <p className="text-2xl font-black">{pesosRed(p.pago)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {estado(p)}
        {p.pagado_at && <span className="text-texto-3">{p.metodo ? METODO_HON[p.metodo] : "Pagado"} el {new Date(p.pagado_at).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "long" })}</span>}
        {p.comprobante_path && urlDe.get(p.comprobante_path) && <a href={urlDe.get(p.comprobante_path)} target="_blank" rel="noreferrer" className="font-bold text-violeta-claro underline">Ver comprobante</a>}
        {p.folio && <Link href={recibo} className="font-bold text-violeta-claro underline">Recibo {p.folio}</Link>}
      </div>
      {estadoPago(p) === "no_llego" && <p className="text-sm text-texto-2">Avisaste que no te llegó{p.no_llego_nota ? `: “${p.no_llego_nota}”` : ""}. DARF lo va a revisar contigo.</p>}
      {acciones(p)}
      <ul className="flex flex-col gap-1 text-sm text-texto-2">{p.partes.map((x, i) => <li key={i}>{lineaParte(x, [])}</li>)}</ul>
      <p className="text-xs text-texto-3">{nota}</p>
    </li>
  );

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-5 pb-16 md:px-8">
      <PageHeading eyebrow="Mi cuenta" title="Mis honorarios">
        Cómo quieres cobrar y lo que DARF te ha pagado: cuánto, cuándo, cómo y de qué obra (cada mes y en los cierres de temporada).
      </PageHeading>
      <Volver href="/cuenta" className="text-sm font-bold text-violeta-claro">Mi cuenta</Volver>
      {(empleos.length > 0 || (enCasa ?? 0) > 0) && (
        <section aria-labelledby="de-darf" className="flex flex-col gap-3 rounded-2xl bg-telon p-6">
          <h2 id="de-darf" className="titular text-xl">Lo que recibes de DARF</h2>
          <ul className="flex flex-col gap-2 text-sm text-texto-2">
            <li><b className="text-texto">Honorarios de las obras:</b> abajo, cada mes y en cada cierre de temporada.</li>
            {(enCasa ?? 0) > 0 && <li><b className="text-texto">Casa DARF:</b> tu parte llega en los cierres de temporada y aparece abajo, en el desglose de cada cierre.</li>}
            {empleos.map((e, i) => (
              <li key={i}><b className="text-texto">Sueldo como {e.puesto} ({e.empresa === "academy" ? "DARF Academy" : "DARF Productions"}):</b> {pesosRed(Number(e.sueldo))} {e.periodicidad}. Tus pagos, comisiones, bonos y descuentos están en <Link href="/cuenta/nomina" className="font-bold text-violeta-claro underline">Mi trabajo en DARF</Link>.</li>
            ))}
          </ul>
        </section>
      )}
      {aplica ? (
        <section aria-labelledby="como-cobro" className="flex flex-col gap-3 rounded-2xl bg-telon p-6">
          <h2 id="como-cobro" className="titular text-xl">Cómo quiero cobrar</h2>
          <DatosPago inicial={(dp as DatosPagoFila) ?? null} />
        </section>
      ) : todos.length === 0 ? (
        <p className="rounded-2xl bg-telon p-6 text-texto-2">Mis honorarios es para el equipo creativo de las obras y el elenco de las obras profesionales.</p>
      ) : null}
      {todos.length === 0 ? (
        aplica ? <p className="rounded-2xl bg-telon p-6 text-texto-2">Todavía no hay pagos para ti. Aquí vas a ver cada pago: cuánto, cuándo y de qué.</p> : null
      ) : (
        <>
          <section className="grid gap-3 rounded-2xl bg-telon p-6 sm:grid-cols-3">
            <div><p className="text-sm text-texto-3">Cobrado en {anio}</p><p className="text-3xl font-black">{pesosRed(t.delAnio)}</p><p className="text-xs text-texto-3">{pesosRed(t.cobrado)} en total</p></div>
            <div><p className="text-sm text-texto-3">Por confirmar</p><p className="text-2xl font-black">{pesosRed(t.porConfirmar)}</p><p className="text-xs text-texto-3">Pagado, falta que confirmes</p></div>
            <div><p className="text-sm text-texto-3">Pendiente de pago</p><p className="text-2xl font-black">{pesosRed(t.pendiente)}</p></div>
          </section>
          {obras.length > 0 && (
            <section aria-labelledby="por-obra" className="flex flex-col gap-3 rounded-2xl bg-telon p-6">
              <h2 id="por-obra" className="titular text-xl">Por obra</h2>
              <ul className="flex flex-col divide-y divide-white/10">
                {obras.map((o) => (
                  <li key={o.clave} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="font-semibold">{o.nombre}</span>
                    <span className="text-right"><b>{pesosRed(Math.round(o.total))}</b>{o.cobrado < o.total && <span className="block text-xs text-texto-3">{pesosRed(Math.round(o.cobrado))} cobrado</span>}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-texto-3">Lo de cada mes se reparte entre las obras de cada bolsa; lo de bolsas compartidas aparece con su nombre.</p>
            </section>
          )}
          <ul className="flex flex-col gap-4">
            {meses.map((m) => {
              const [a, mm] = m.id.split("-").map(Number);
              return tarjeta(m, <>
                Suma {`$${Number(m.bruto).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`}, redondeado hacia abajo a 10 pesos (lo que sobra va a la reserva de DARF).
                {m.fondo_aplicado ? " Este mes se aplicó el fondo creativo común (aprobado por las cabezas de DARF)." : ""}
                {" "}Día de pago: lunes {new Date(`${diaDePago(a, mm)}T12:00:00Z`).toLocaleDateString("es-MX", { day: "numeric", month: "long", timeZone: "UTC" })}.
              </>, `/cuenta/honorarios/recibo/m-${m.id.slice(0, 7)}`);
            })}
          </ul>
          {cierres.length > 0 && (
            <>
              <h2 className="titular mt-2 text-2xl">Cierres de temporada</h2>
              <ul className="flex flex-col gap-4">
                {cierres.map((c) => tarjeta(c, <>Suma {`$${Number(c.bruto).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`}, redondeado hacia abajo a 10 pesos.</>, `/cuenta/honorarios/recibo/c-${c.id}`))}
              </ul>
            </>
          )}
        </>
      )}
    </main>
  );
}
