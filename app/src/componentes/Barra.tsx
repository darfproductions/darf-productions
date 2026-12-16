import { Haptics, ImpactStyle } from "@capacitor/haptics";
import { Capacitor } from "@capacitor/core";
import { NavLink } from "react-router";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { useEquipo } from "~/lib/equipo-contexto";

// Barra de pestañas flotante (abajo, al alcance del pulgar).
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

export function Barra() {
  const { equipo, obras } = useEquipo();
  const pestanas = PESTANAS.flatMap((p) => p.a !== "/equipo" ? [p] : equipo ? [p] : obras.length ? [{ a: "/mi-obra", texto: "Mi obra", icono: "mascara" as NombreIcono }] : []);
  return (
    <nav className="barra" aria-label="Navegación principal">
      {pestanas.map((p) => (
        <NavLink key={p.a} to={p.a} end={p.a === "/"} onClick={tocar}>
          <Icono nombre={p.icono} />
          {p.texto}
        </NavLink>
      ))}
    </nav>
  );
}
