import Link from "next/link";
import { Icono } from "@/components/Icono";
import { recuadro } from "@/components/panel/ui";

// Piezas del tablero del panel nuevo (2026-12-15): tarjetas de números, la lista "Por hacer" con su botón y la
// semana. Se usan en el Inicio de la obra y en el Inicio general.

const tarjeta = `${recuadro} p-4 md:p-5`;

export function TituloTarjeta({ children, liga, extra }: { children: React.ReactNode; liga?: { href: string; texto: string }; extra?: React.ReactNode }) {
  return (
    <h2 className="mb-3 flex items-center justify-between gap-2 text-[11.5px] font-bold uppercase tracking-[0.14em] text-texto-3">
      <span>{children}</span>
      {extra}
      {liga && <Link href={liga.href} className="text-[12.5px] normal-case tracking-normal text-lila hover:text-texto">{liga.texto} <Icono nombre="flecha-der" /></Link>}
    </h2>
  );
}

/** Barra de avance con el degradado de la marca; `marca` (0 a 100) pinta la meta del corte. */
export function Avance({ pct, marca, alto = "h-2" }: { pct: number; marca?: number | null; alto?: string }) {
  return (
    <div className={`relative ${alto} overflow-hidden rounded-full bg-telon-2`} role="img" aria-label={`${pct}%`}>
      <div className="h-full rounded-full bg-[linear-gradient(120deg,#340feb,#830886_55%,#d20122)]" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
      {marca != null && <span aria-hidden="true" className="absolute -top-1 h-[calc(100%+8px)] w-0.5 bg-oro" style={{ left: `${Math.max(0, Math.min(100, marca))}%` }} />}
    </div>
  );
}

export function Numero({ titulo, valor, de, nota, estado, href, children, className = "" }: {
  className?: string; titulo: string; valor?: React.ReactNode; de?: React.ReactNode; nota?: React.ReactNode; estado?: { texto: string; tono: "bien" | "aviso" | "mal" }; href?: string; children?: React.ReactNode;
}) {
  const color = estado?.tono === "bien" ? "text-exito" : estado?.tono === "aviso" ? "text-aviso" : "text-[#ff8fa3]";
  const cuerpo = (
    <>
      <p className="flex items-center justify-between gap-2 text-[11.5px] font-bold uppercase tracking-[0.14em] text-texto-3">
        {titulo}{estado && <span className={`text-[12px] normal-case tracking-normal ${color}`}>{estado.texto}</span>}
      </p>
      {valor != null && (
        <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 gap-y-1 leading-none">
          <span className="whitespace-nowrap text-[22px] font-extrabold tracking-tight sm:text-[28px] md:text-[30px]">{valor}</span>
          {de != null && <span className="whitespace-nowrap text-[12.5px] font-semibold text-texto-3 sm:text-sm">{de}</span>}
        </p>
      )}
      {children && <div className="mt-3">{children}</div>}
      {nota && <p className="mt-2 text-[12.5px] text-texto-3">{nota}</p>}
    </>
  );
  return href
    ? <Link href={href} className={`${tarjeta} block transition hover:border-linea-2 ${className}`}>{cuerpo}</Link>
    : <div className={`${tarjeta} ${className}`}>{cuerpo}</div>;
}

export type FilaPorHacer = { key: string; n: number; texto: string; detalle?: string | null; href: string; verbo: string; urgencia: "alta" | "media" | "normal" };
const COLOR = { alta: "bg-carmin/20 text-[#ff8fa3]", media: "bg-aviso/15 text-aviso", normal: "bg-lila/15 text-lila" };

export function PorHacer({ filas, titulo = "Por hacer", liga, vacio = "Todo al día: no hay nada pendiente." }: { filas: FilaPorHacer[]; titulo?: string; liga?: { href: string; texto: string }; vacio?: string }) {
  return (
    <section className={tarjeta} aria-label={titulo} id="por-hacer">
      <TituloTarjeta liga={liga}>{titulo}{filas.length > 0 && <span className="ml-2 rounded-full bg-aviso px-1.5 py-px text-[10.5px] tracking-normal text-sala">{filas.reduce((s, f) => s + f.n, 0)}</span>}</TituloTarjeta>
      {filas.length === 0 ? <p className="text-sm text-texto-2">{vacio}</p> : (
        <ul className="flex flex-col gap-1.5">
          {filas.map((f) => (
            <li key={f.key}>
              <Link href={f.href} className="flex items-center gap-3 rounded-xl border border-linea bg-sala px-3 py-2.5 hover:border-linea-2">
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-[13px] font-extrabold ${COLOR[f.urgencia]}`}>{f.n > 99 ? "99+" : f.n}</span>
                <span className="min-w-0 flex-1">
                  <b className="block text-[13.5px] leading-snug">{f.texto}</b>
                  {f.detalle && <span className="block truncate text-[12px] text-texto-3">{f.detalle}</span>}
                </span>
                <span className="shrink-0 rounded-full border border-linea-2 px-3 py-1 text-[12px] font-bold">{f.verbo}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export type FilaSemana = { key: string; at: string; titulo: string; detalle?: string | null; href: string; etiqueta?: string | null };

const dia = (iso: string) => new Intl.DateTimeFormat("es-MX", { weekday: "short", timeZone: "America/Mexico_City" }).format(new Date(iso)).replace(".", "").toUpperCase();
const num = (iso: string) => new Intl.DateTimeFormat("es-MX", { day: "numeric", timeZone: "America/Mexico_City" }).format(new Date(iso));
const hora = (iso: string) => new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" }).format(new Date(iso));

export function Semana({ filas, titulo = "Esta semana", liga, hoy, vacio = "Nada en la agenda de esta semana." }: { filas: FilaSemana[]; titulo?: string; liga?: { href: string; texto: string }; hoy: string; vacio?: string }) {
  const esHoy = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date(iso)) === hoy;
  return (
    <section className={tarjeta} aria-label={titulo}>
      <TituloTarjeta liga={liga}>{titulo}</TituloTarjeta>
      {filas.length === 0 ? <p className="text-sm text-texto-2">{vacio}</p> : (
        <ul className="flex flex-col divide-y divide-linea">
          {filas.map((f) => (
            <li key={f.key}>
              <Link href={f.href} className="grid grid-cols-[52px_minmax(0,1fr)] gap-3 py-2.5 hover:opacity-90">
                <span className="text-[11.5px] font-extrabold leading-tight text-texto-3">{esHoy(f.at) ? "HOY" : dia(f.at)}<b className="block text-[17px] text-texto">{num(f.at)}</b></span>
                <span className="min-w-0">
                  <b className="block text-[13.5px] leading-snug">
                    {f.etiqueta && <span className="mr-1.5 rounded-full bg-lila/15 px-2 py-px align-middle text-[10px] font-extrabold uppercase tracking-[0.08em] text-lila">{f.etiqueta}</span>}
                    {f.titulo}
                  </b>
                  <span className="block truncate text-[12px] text-texto-3">{hora(f.at)}{f.detalle ? ` · ${f.detalle}` : ""}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Renglones({ titulo, liga, filas, vacio }: { titulo: string; liga?: { href: string; texto: string }; filas: { k: string; v: React.ReactNode; tono?: "aviso" }[]; vacio?: string }) {
  return (
    <section className={tarjeta} aria-label={titulo}>
      <TituloTarjeta liga={liga}>{titulo}</TituloTarjeta>
      {filas.length === 0 ? <p className="text-sm text-texto-2">{vacio ?? "Sin datos todavía."}</p> : (
        <dl className="flex flex-col gap-1.5 text-[13.5px]">
          {filas.map((f) => (
            <div key={f.k} className="flex items-baseline justify-between gap-3">
              <dt className="truncate text-texto-3">{f.k}</dt>
              <dd className={`shrink-0 font-bold ${f.tono === "aviso" ? "text-aviso" : ""}`}>{f.v}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

export function Acciones({ items }: { items: { href: string; texto: string; principal?: boolean; externo?: boolean }[] }) {
  if (!items.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
      {items.map((x) => (
        <Link key={x.href + x.texto} href={x.href} target={x.externo ? "_blank" : undefined}
          className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-4 py-2.5 text-[13px] font-bold sm:py-2 ${x.principal ? "bg-texto text-sala hover:bg-white" : "border border-linea-2 hover:border-white/50"}`}>
          {x.texto}{x.externo && <Icono nombre="externo" />}
        </Link>
      ))}
    </div>
  );
}
