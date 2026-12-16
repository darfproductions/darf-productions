import type { CredencialMia } from "@/lib/credencial-rules";
import { numeroSocio } from "@/lib/fanzone-rules";
import { FRANJAS } from "@/lib/gafete-rules";

// Credencial por nivel (diseño "Escenario vivo"): la tarjeta de Cuenta y el fondo de la credencial en grande cambian
// solos según quién eres en DARF. Si tienes varias, gana la más alta: Casa > Equipo > Fan > Cliente.

export type NivelTarjeta = "casa" | "equipo" | "fan" | "cliente";

type Dato = Pick<CredencialMia, "nivel" | "franja" | "casa_desde" | "socio" | "papel" | "desde">;

export function nivelTarjeta(c: Dato): NivelTarjeta {
  if (c.franja === "casa" || !!c.casa_desde) return "casa";
  if (c.nivel === "equipo") return "equipo";
  if (c.nivel === "club" || !!c.socio) return "fan";
  return "cliente";
}

/** Renglón bajo el nombre en la tarjeta. */
export function subtituloTarjeta(c: Dato, hoy: Date = new Date()): string {
  const n = nivelTarjeta(c);
  const anio = (f?: string | null) => (f ? new Date(f) : hoy).getFullYear();
  if (n === "casa") return c.casa_desde ? `Casa DARF · desde ${c.casa_desde}` : "Casa DARF";
  if (n === "equipo") return c.papel || (c.franja ? FRANJAS[c.franja].label.charAt(0) + FRANJAS[c.franja].label.slice(1).toLowerCase() : "Equipo DARF");
  if (n === "fan") return c.socio ? `Socio ${numeroSocio(c.socio.numero)}${c.socio.fundador ? " · Fundador" : ""}` : "Club Fan";
  return `Cliente · desde ${anio(c.desde)}`;
}

/** Colores de cada nivel: fondo de la tarjeta, rayos de luz, texto y la pastilla. */
export const ESTILO_NIVEL: Record<NivelTarjeta, { fondo: string; rayo: string; texto: string; pastilla: string; pastillaFondo: string; ambiente: string; capa?: string; brillos?: boolean }> = {
  cliente: {
    fondo: "radial-gradient(120% 90% at 85% 0%, #2a2a30 0%, #111114 45%, #050506 100%)",
    capa: "linear-gradient(160deg, rgba(200,205,215,0.18), transparent 40%, rgba(200,205,215,0.12) 80%)",
    rayo: "rgba(220,225,235,0.9)", texto: "#ffffff", pastilla: "DARF", pastillaFondo: "rgba(255,255,255,0.14)",
    ambiente: "radial-gradient(90% 50% at 50% 0%, rgba(200,205,215,0.18), transparent 70%)",
  },
  equipo: {
    fondo: "linear-gradient(135deg, #3b1670 0%, #7b2fbe 40%, #e5445a 100%)",
    rayo: "rgba(255,180,220,0.9)", texto: "#ffffff", pastilla: "EQUIPO", pastillaFondo: "rgba(0,0,0,0.3)", brillos: true,
    ambiente: "radial-gradient(90% 50% at 20% 0%, rgba(123,47,190,0.45), transparent 70%), radial-gradient(70% 40% at 100% 10%, rgba(229,68,90,0.35), transparent 70%)",
  },
  fan: {
    fondo: "linear-gradient(135deg, #3a2c0b 0%, #a07a12 45%, #f1cf63 70%, #8a6510 100%)",
    rayo: "rgba(255,236,170,0.9)", texto: "#1a1206", pastilla: "CLUB FAN", pastillaFondo: "rgba(0,0,0,0.35)",
    ambiente: "radial-gradient(90% 50% at 50% 0%, rgba(215,187,95,0.4), transparent 70%)",
  },
  casa: {
    fondo: "linear-gradient(135deg, #ffb8ec 0%, #c9b2ff 28%, #9fe2ff 52%, #b9ffe0 74%, #ffe6a8 100%)",
    capa: "linear-gradient(200deg, rgba(255,255,255,0.45), transparent 35%, rgba(255,255,255,0.25) 70%, transparent)",
    rayo: "rgba(255,255,255,1)", texto: "#2a1640", pastilla: "CASA", pastillaFondo: "rgba(42,22,64,0.85)",
    ambiente: "radial-gradient(80% 45% at 15% 0%, rgba(255,184,236,0.35), transparent 70%), radial-gradient(70% 45% at 90% 5%, rgba(159,226,255,0.35), transparent 70%)",
  },
};
