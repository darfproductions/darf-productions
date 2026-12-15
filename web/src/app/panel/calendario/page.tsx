import type { Metadata } from "next";
import Link from "next/link";
import { CalendarioMes } from "@/components/panel/CalendarioMes";
import { Notice, PanelTitle } from "@/components/panel/ui";
import { mesValido, rangoMes, tiposDeUrl, type EventoAgenda } from "@/lib/agenda-rules";
import { isoMx } from "@/lib/dates";
import { requirePanel } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Calendario" };

// Calendario del panel (0178): todo lo que pasa en tus obras y en la empresa que manejas. La cuenta maestra ve todo.
// En compu, el mes en cuadrícula; en el celular, la lista de los días con algo.
export default async function Calendario({ searchParams }: PageProps<"/panel/calendario">) {
  const access = await requirePanel("/panel/calendario");
  const sp = await searchParams;
  const hoy = isoMx();
  const mes = mesValido(sp.mes, hoy);
  const filtro = tiposDeUrl(sp.tipos);
  const { desde, hasta } = rangoMes(mes);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("panel_calendario", { p_desde: desde, p_hasta: hasta });
  const todos = (data ?? []) as EventoAgenda[];
  return (
    <>
      <PanelTitle eyebrow="Calendario" title="Todo lo que viene">
        Funciones, ensayos, llamados, juntas, montajes, eventos, audiciones y showcases{access.isDirector ? " de todo DARF" : " de tus obras y de lo que manejas"}.
        {" "}Para tenerlo en Google, Apple u Outlook, saca tu liga en <Link href="/cuenta#mi-calendario" className="font-bold text-violeta-claro">Mi calendario DARF</Link>{access.isDirector ? ": en la cuenta maestra lleva todo esto." : "."}
      </PanelTitle>
      {error && <Notice>{error.message}</Notice>}

      <CalendarioMes todos={todos} mes={mes} hoy={hoy} filtro={filtro} />
    </>
  );
}
