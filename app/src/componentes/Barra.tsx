import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Capacitor } from "@capacitor/core";
import { NavLink, useLocation } from "react-router";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { useEquipo } from "~/lib/equipo-contexto";

// Barra de pestañas flotante de vidrio (abajo, al alcance del pulgar). La burbuja de la pestaña activa se desliza
// con resorte de una pestaña a otra, como la barra Liquid Glass de iOS.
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

export function Barra() {
  const { equipo, obras } = useEquipo();
  const { pathname } = useLocation();
  const pestanas = PESTANAS.flatMap((p) => p.a !== "/equipo" ? [p] : equipo ? [p] : obras.length ? [{ a: "/mi-obra", texto: "Mi obra", icono: "mascara" as NombreIcono }] : []);
  const activa = pestanaActiva(pestanas.map((p) => p.a), pathname);
  const n = pestanas.length;
  return (
    <nav className="barra" aria-label="Navegación principal">
      {activa >= 0 && (
        <span aria-hidden="true" className="burbuja"
          style={{ width: `calc((100% - 12px - ${(n - 1) * 2}px) / ${n})`, transform: `translateX(calc(${activa} * (100% + 2px)))` }} />
      )}
      {pestanas.map((p) => (
        <NavLink key={p.a} to={p.a} end={p.a === "/"} onClick={tocar}>
          <Icono nombre={p.icono} />
          {p.texto}
        </NavLink>
      ))}
    </nav>
  );
}
