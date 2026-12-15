import Link from "next/link";
import { Icono } from "@/components/Icono";
import { listaFalta, pasosPendientes, type Requisitos } from "@/lib/requisitos-rules";

// 0174: aviso fijo arriba de las notificaciones mientras falte algo de "Antes de empezar".
export function RequisitosAviso({ r }: { r: Requisitos | null }) {
  const n = pasosPendientes(r);
  if (!r || !n) return null;
  const falta = r.pasos.filter((p) => !p.completo).map((p) => p.titulo);
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-aviso/50 bg-aviso/10 px-4 py-3 text-sm">
      <p className="min-w-0 flex-1">
        <b className="text-aviso"><Icono nombre="alerta" /> Antes de empezar te faltan {n === 1 ? "un paso" : `${n} pasos`}.</b>{" "}
        {listaFalta(falta)}.
      </p>
      <Link href="/cuenta/requisitos" className="shrink-0 rounded-full bg-texto px-4 py-2 text-xs font-bold text-sala">Completar</Link>
    </div>
  );
}
