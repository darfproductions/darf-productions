// DARF Academy (0187): reglas puras de qué obra sale dónde. Sin base ni servidor: ver academy-rules.test.ts.
//   * Toda obra de Academy sale en la sección de Academy.
//   * En DARF Productions salen las suyas y las de Academy con "Mostrar también en DARF Productions" encendido.

export type GrupoAcademy = "young" | "adult";
export type ObraEmpresa = { empresa?: string | null; academy_en_productions?: boolean | null; academy_grupo?: string | null };

/** Colores del kit de DARF Academy v1.0. */
export const ACADEMY = {
  hueso: "#F4F1F8", sala: "#0B0910", mandarina: "#FF7A1A", pulso: "#FF2D87", indigo: "#340FEB",
  luz: "linear-gradient(135deg,#340FEB,#FF2D87 55%,#FF7A1A)",
  lema: "Jóvenes, en escena.",
} as const;

export const GRUPOS_ACADEMY: Record<GrupoAcademy, { label: string; edades: string; fondo: string; texto: string }> = {
  young: { label: "Young", edades: "6 a 17 años", fondo: ACADEMY.mandarina, texto: ACADEMY.sala },
  adult: { label: "Adult", edades: "18 años en adelante", fondo: ACADEMY.indigo, texto: "#FFFFFF" },
};

export const esDeAcademy = (p: ObraEmpresa) => p.empresa === "academy";

/** ¿Sale en la cartelera y en la lista de producciones de DARF Productions? */
export const saleEnProductions = (p: ObraEmpresa) => !esDeAcademy(p) || p.academy_en_productions !== false;

export function grupoAcademy(p: ObraEmpresa): GrupoAcademy | null {
  return p.academy_grupo === "young" || p.academy_grupo === "adult" ? p.academy_grupo : null;
}

/** La nota "Presentado por DARF Productions" solo se ve cuando DARF Academy ya está abierta al público. */
export const mostrarPresentadoPor = (p: ObraEmpresa, academyPublica: boolean) => academyPublica && esDeAcademy(p);

/**
 * Dónde vive la página de la obra (y su venta). Las obras de Academy se venden desde la sección de
 * Academy en cuanto está abierta al público; antes, todo sigue en /producciones como hoy.
 */
export const rutaObra = (p: ObraEmpresa & { id: string }, academyPublica: boolean) =>
  academyPublica && esDeAcademy(p) ? `/academy/${p.id}` : `/producciones/${p.id}`;

/**
 * La obra en grande de /academy: la que eligieron en el panel si sigue vigente; si no, la primera en cartelera y,
 * si no hay, la primera próxima. Sin vigentes, ninguna.
 */
export function academyDestacada<T extends { id: string; estadoPublico: string }>(obras: T[], elegida: string | null): T | null {
  const vigentes = obras.filter((o) => o.estadoPublico !== "archivo");
  return vigentes.find((o) => o.id === elegida) ?? vigentes.find((o) => o.estadoPublico === "cartelera") ?? vigentes[0] ?? null;
}
