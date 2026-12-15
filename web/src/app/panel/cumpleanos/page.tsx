import type { Metadata } from "next";
import Link from "next/link";
import { BirthdayList } from "@/components/BirthdayList";
import { Card, PanelTitle } from "@/components/panel/ui";
import { cumplesDelMes, MESES, type Cumple } from "@/lib/account-rules";
import { requirePanel } from "@/lib/permissions";
import { casa } from "@/lib/panel-nav";
import { createClient } from "@/lib/supabase/server";
import { partesMx } from "@/lib/dates";

export const metadata: Metadata = { title: "Cumpleaños" };

// Cumpleaños (0176): de tu gente, quien comparte algún crédito contigo (Casa DARF, tu empresa y tus obras).
// Quien maneja Personas puede ver además los de todas las cuentas.
export default async function Cumpleanos({ searchParams }: PageProps<"/panel/cumpleanos">) {
  const access = await requirePanel("/panel/cumpleanos");
  const sp = await searchParams;
  const puedeTodas = casa(access, "casa.personas");
  const todas = puedeTodas && sp.todas === "1";
  const actual = partesMx().m;
  const m = Number(sp.mes);
  const mes = Number.isInteger(m) && m >= 1 && m <= 12 ? m : actual;
  const supabase = await createClient();
  const { data, error } = todas ? await supabase.rpc("birthdays") : await supabase.rpc("mis_cumples");
  const todos = (data ?? []) as Cumple[];
  const delMes = cumplesDelMes(todos, mes);
  const paths = delMes.map((c) => c.foto_path).filter((p): p is string => !!p);
  const signed = paths.length ? (await supabase.storage.from("avatares").createSignedUrls(paths, 3600)).data ?? [] : [];
  const fotos = new Map(signed.filter((s) => s.signedUrl && s.path).map((s) => [s.path as string, s.signedUrl as string]));

  return (
    <>
      <PanelTitle eyebrow="Personas" title="Cumpleaños">
        {todas ? "Todas las cuentas" : "Tu gente: Casa DARF, tu empresa y el equipo y elenco de tus obras"}. {todos.length} {todos.length === 1 ? "persona tiene" : "personas tienen"} su fecha registrada. Cada quien la pone en Mi cuenta (o en su expediente).
      </PanelTitle>
      <div className="flex flex-col gap-4">
        {puedeTodas && (
          <nav aria-label="Quiénes" className="inline-flex self-start rounded-full border border-white/15 p-1 text-sm">
            <Link href={`/panel/cumpleanos?mes=${mes}`} className={`rounded-full px-4 py-1.5 font-bold ${!todas ? "bg-texto text-sala" : "text-texto-2"}`}>Tu gente</Link>
            <Link href={`/panel/cumpleanos?mes=${mes}&todas=1`} className={`rounded-full px-4 py-1.5 font-bold ${todas ? "bg-texto text-sala" : "text-texto-2"}`}>Todas las cuentas</Link>
          </nav>
        )}
        <nav aria-label="Mes" className="flex flex-wrap gap-2 text-sm">
          {MESES.map((nombre, i) => (
            <Link key={nombre} href={`/panel/cumpleanos?mes=${i + 1}${todas ? "&todas=1" : ""}`}
              className={`rounded-full border px-3 py-1.5 font-semibold capitalize ${mes === i + 1 ? "border-texto" : "border-white/20"}`}>
              {nombre} ({cumplesDelMes(todos, i + 1).length})
            </Link>
          ))}
        </nav>
        <Card>
          <h2 className="titular mb-3 text-xl capitalize">{MESES[mes - 1]}</h2>
          {error ? <p className="text-sm text-[#ff8fa3]">{error.message}</p> : <BirthdayList items={delMes} fotos={fotos} />}
        </Card>
      </div>
    </>
  );
}
