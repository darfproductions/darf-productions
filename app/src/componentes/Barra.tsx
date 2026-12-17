import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Capacitor } from "@capacitor/core";
import { useRef, useState, type PointerEvent } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { useVidrio } from "~/lib/vidrio";
import { useEquipo } from "~/lib/equipo-contexto";

// Barra de pestañas flotante de vidrio (abajo, al alcance del pulgar). La burbuja de la pestaña activa se desliza
// con resorte de una pestaña a otra, como la barra Liquid Glass de iOS.
/** Símbolo de iOS (SF Symbols) de cada pestaña, para la barra de vidrio nativa (iOS 26). */
const SIMBOLO: Partial<Record<NombreIcono, string>> = {
  inicio: "house.fill", obras: "theatermasks.fill", boletos: "ticket.fill", equipo: "person.3.fill", mascara: "theatermasks", cuenta: "person.crop.circle.fill",
};

const PESTANAS: { a: string; texto: string; icono: NombreIcono }[] = [
  { a: "/", texto: "Inicio", icono: "inicio" },
  { a: "/obras", texto: "Obras", icono: "obras" },
  { a: "/boletos", texto: "Boletos", icono: "boletos" },
  { a: "/equipo", texto: "Equipo", icono: "equipo" },
  { a: "/cuenta", texto: "Cuenta", icono: "cuenta" },
];

// Cuarta pestaña: "Equipo" a quien tiene permisos en el panel de alguna obra (o de Casa DARF); "Mi obra" a quien
// solo es elenco o taller. Nadie más la ve.
const tocar = () => { if (Capacitor.isNativePlatform()) void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); };

/** Índice de la pestaña activa para la ruta (la más larga que coincide; "/" solo exacta). */
export function pestanaActiva(rutas: string[], pathname: string): number {
  let mejor = -1;
  rutas.forEach((a, i) => {
    const ok = a === "/" ? pathname === "/" : pathname === a || pathname.startsWith(`${a}/`);
    if (ok && (mejor < 0 || a.length > rutas[mejor].length)) mejor = i;
  });
  return mejor;
}

/** Pestaña bajo el dedo según su posición horizontal en la barra (6 px de margen interno a cada lado). */
export function pestanaBajo(x: number, izquierda: number, ancho: number, n: number): number {
  return Math.max(0, Math.min(n - 1, Math.floor(((x - izquierda - 6) / Math.max(1, ancho - 12)) * n)));
}

export function Barra() {
  const { equipo, obras } = useEquipo();
  const { pathname } = useLocation();
  const navegar = useNavigate();
  const pestanas = PESTANAS.flatMap((p) => p.a !== "/equipo" ? [p] : equipo ? [p] : obras.length ? [{ a: "/mi-obra", texto: "Mi obra", icono: "mascara" as NombreIcono }] : []);
  const activa = pestanaActiva(pestanas.map((p) => p.a), pathname);
  const n = pestanas.length;
  // Como en iOS: pones el dedo en una pestaña y lo deslizas; la burbuja sigue al dedo y al soltar vas a esa pestaña.
  const nav = useRef<HTMLElement>(null);
  const [dedo, setDedo] = useState<number | null>(null);
  const bajo = (e: PointerEvent) => { const r = nav.current!.getBoundingClientRect(); return pestanaBajo(e.clientX, r.left, r.width, n); };
  const soltar = (e: PointerEvent) => {
    if (dedo === null) return;
    const i = bajo(e);
    setDedo(null);
    if (pestanas[i] && pathname !== pestanas[i].a) navegar(pestanas[i].a);
  };
  const visible = dedo ?? activa;
  // iOS 26: la barra la dibuja iOS con su vidrio (lib/vidrio.ts); esta se queda invisible marcando el lugar.
  useVidrio(nav, { id: "pestanas", tipo: "pestanas", activa, items: pestanas.map((p) => ({ texto: p.texto, simbolo: SIMBOLO[p.icono] ?? "circle" })) },
    (i) => { if (pestanas[i] && pathname !== pestanas[i].a) navegar(pestanas[i].a); });
  return (
    <nav ref={nav} className={dedo !== null ? "barra arrastrando" : "barra"} aria-label="Navegación principal"
      onPointerDown={(e) => { if (e.button !== 0) return; nav.current?.setPointerCapture(e.pointerId); setDedo(bajo(e)); tocar(); }}
      onPointerMove={(e) => { if (dedo === null) return; const i = bajo(e); if (i !== dedo) { setDedo(i); tocar(); } }}
      onPointerUp={soltar}
      onPointerCancel={() => setDedo(null)}
      // Con el dedo navega soltar(); el clic del enlace solo cuenta para el teclado (detail 0).
      onClickCapture={(e) => { if (e.detail > 0) e.preventDefault(); }}>
      {visible >= 0 && (
        <span aria-hidden="true" className="burbuja"
          style={{ width: `calc((100% - 12px - ${(n - 1) * 2}px) / ${n})`, transform: `translateX(calc(${visible} * (100% + 2px)))${dedo !== null ? " scale(1.06)" : ""}` }} />
      )}
      {pestanas.map((p, i) => (
        <NavLink key={p.a} to={p.a} end={p.a === "/"} className={dedo === i ? "bajo-dedo" : undefined} draggable={false}>
          <Icono nombre={p.icono} />
          {p.texto}
        </NavLink>
      ))}
    </nav>
  );
}
