// Progreso de venta por función y por zona (0172). Puro, con pruebas en ventas-progreso-rules.test.ts.

export type ZonaProgreso = { id: string | null; nombre: string; color: string | null; capacidad: number; pagados: number; apartados: number; bloqueados: number };
export type FuncionProgreso = { id: string; starts_at: string | null; cancelada: boolean; on_sale: boolean; zonas: ZonaProgreso[] };

export type Conteo = {
  capacidad: number;
  pagados: number;
  apartados: number;
  /** Bloqueados sin boleto (venta física apartada, lugares guardados): no se pueden vender. */
  bloqueados: number;
  /** Lugares que todavía se pueden vender. */
  quedan: number;
  /** Ancho de cada color en la barra (0–100; juntos nunca pasan de 100). */
  pctPagados: number;
  pctApartados: number;
  /** Pagados + apartados sobre la capacidad (redondeado). */
  pctTotal: number;
};

/** Números y anchos de una barra. */
export function conteo(z: Pick<ZonaProgreso, "capacidad" | "pagados" | "apartados" | "bloqueados">): Conteo {
  const capacidad = Math.max(0, z.capacidad);
  const quedan = Math.max(0, capacidad - z.pagados - z.apartados - z.bloqueados);
  const base = Math.max(capacidad, z.pagados + z.apartados);
  const pctPagados = base ? (z.pagados / base) * 100 : 0;
  const pctApartados = base ? Math.min(100 - pctPagados, (z.apartados / base) * 100) : 0;
  return {
    capacidad, pagados: z.pagados, apartados: z.apartados, bloqueados: z.bloqueados, quedan,
    pctPagados, pctApartados, pctTotal: capacidad ? Math.round(((z.pagados + z.apartados) / capacidad) * 100) : 0,
  };
}

/** Suma de las zonas de una función. */
export function totalFuncion(f: Pick<FuncionProgreso, "zonas">): Conteo {
  const s = f.zonas.reduce((a, z) => ({
    capacidad: a.capacidad + z.capacidad, pagados: a.pagados + z.pagados, apartados: a.apartados + z.apartados, bloqueados: a.bloqueados + z.bloqueados,
  }), { capacidad: 0, pagados: 0, apartados: 0, bloqueados: 0 });
  return conteo(s);
}

/** Funciones por venir (y las de hoy) primero; las que ya pasaron, aparte. Las canceladas no se muestran. */
export function separarFunciones(fs: FuncionProgreso[], ahora: Date = new Date()): { proximas: FuncionProgreso[]; pasadas: FuncionProgreso[] } {
  const corte = ahora.getTime() - 6 * 3600_000; // una función de hoy sigue "próxima" hasta 6 h después de empezar
  const vivas = fs.filter((f) => !f.cancelada);
  const pasa = (f: FuncionProgreso) => !!f.starts_at && Date.parse(f.starts_at) < corte;
  return { proximas: vivas.filter((f) => !pasa(f)), pasadas: vivas.filter(pasa).reverse() };
}

/** "1 boleto" / "3 boletos". */
export const boletos = (n: number) => `${n.toLocaleString("es-MX")} ${n === 1 ? "boleto" : "boletos"}`;
