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

// Equipo solo aparece a quien tiene permisos en el panel de alguna obra (o de Casa DARF).
export function Barra() {
  const { equipo } = useEquipo();
  return (
    <nav className="barra" aria-label="Navegación principal">
      {PESTANAS.filter((p) => p.a !== "/equipo" || equipo).map((p) => (
        <NavLink key={p.a} to={p.a} end={p.a === "/"}>
          <Icono nombre={p.icono} />
          {p.texto}
        </NavLink>
      ))}
    </nav>
  );
}
