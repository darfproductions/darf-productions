// Elenco en la página de la obra (Diego 2026-12-17): primero los principales (personajes "protagonista"),
// luego el reparto (los demás personajes con nombre) en el orden de los personajes de la obra,
// y el ensamble agrupado por su grupo (Surfistas, Motociclistas…); quien no tiene grupo va en "Ensamble".

export type Personaje = { nombre: string; categoria: string | null; orden: number | null };

const clave = (s: string | null | undefined) => (s ?? "").trim().toLocaleLowerCase("es");

/** Ordena el reparto por el orden del personaje y marca a los principales. Los papeles que no están
 *  en la lista de personajes van al final, en el orden en que llegaron. */
export function ordenarReparto<T extends { personaje: string }>(reparto: T[], personajes: Personaje[]): (T & { principal: boolean })[] {
  const info = new Map(personajes.map((p, i) => [clave(p.nombre), { principal: p.categoria === "protagonista", orden: p.orden ?? i }]));
  return reparto
    .map((r, i) => {
      // Un papel doble ("Pulgarcita / Joven Barnum") cuenta por el primero de sus personajes que esté en la lista.
      const p = info.get(clave(r.personaje)) ?? r.personaje.split("/").map((x) => info.get(clave(x))).find(Boolean);
      return { r: { ...r, principal: !!p?.principal }, k: [p?.principal ? 0 : 1, p ? p.orden : Number.MAX_SAFE_INTEGER, i] };
    })
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2])
    .map((x) => x.r);
}

/** Agrupa el ensamble por grupo, en el orden en que aparece cada grupo; sin grupo va al final como "Ensamble". */
export function agruparEnsamble<T extends { grupo?: string | null }>(ensamble: T[]): { grupo: string; items: T[] }[] {
  const grupos = new Map<string, T[]>();
  for (const e of ensamble) {
    const g = (e.grupo ?? "").trim();
    if (!grupos.has(g)) grupos.set(g, []);
    grupos.get(g)!.push(e);
  }
  const conNombre = [...grupos.entries()].filter(([g]) => g).map(([grupo, items]) => ({ grupo, items }));
  const sinGrupo = grupos.get("");
  return sinGrupo ? [...conNombre, { grupo: "", items: sinGrupo }] : conNombre;
}

/** Ordena el ensamble por el orden de su grupo en los personajes de la obra; sin grupo, al final. */
export function ordenarEnsamble<T extends { grupo?: string | null }>(ensamble: T[], personajes: Personaje[]): T[] {
  const orden = new Map(personajes.map((p, i) => [clave(p.nombre), p.orden ?? i]));
  const k = (e: T) => (e.grupo?.trim() ? orden.get(clave(e.grupo)) ?? Number.MAX_SAFE_INTEGER - 1 : Number.MAX_SAFE_INTEGER);
  return ensamble.map((e, i) => ({ e, i })).sort((a, b) => k(a.e) - k(b.e) || a.i - b.i).map((x) => x.e);
}

/**
 * Columnas de las tarjetas de personaje según cuántas haya (Diego 2026-12-17):
 * 1 → una grande; 2 → dos; 3 → tres; 4 → 2 y 2; más de 4 → filas de 3.
 * En computadora no se deja hueco: hasta 4 ocupan su fila, con tope de ancho; más, rejilla normal.
 */
export function columnasElenco(n: number): string {
  if (n <= 1) return "grid-cols-1 max-w-[360px] md:max-w-[320px]";
  if (n === 2) return "grid-cols-2 md:max-w-[640px]";
  if (n === 3) return "grid-cols-3 md:max-w-[900px]";
  if (n === 4) return "grid-cols-2 md:grid-cols-4";
  return "grid-cols-3 md:grid-cols-4 xl:grid-cols-6";
}
