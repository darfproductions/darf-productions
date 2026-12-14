import { describe, expect, it } from "vitest";
import { boletos, conteo, separarFunciones, totalFuncion, type FuncionProgreso } from "./ventas-progreso-rules";

const z = (capacidad: number, pagados: number, apartados: number, bloqueados = 0) => ({ id: null, nombre: "Z", color: null, capacidad, pagados, apartados, bloqueados });

describe("progreso de venta (0172)", () => {
  it("pagados, apartados y los que quedan", () => {
    const c = conteo(z(100, 40, 10, 5));
    expect(c).toMatchObject({ capacidad: 100, pagados: 40, apartados: 10, bloqueados: 5, quedan: 45, pctTotal: 50 });
    expect(c.pctPagados).toBe(40);
    expect(c.pctApartados).toBe(10);
  });
  it("sin capacidad o vendido de más, la barra no se desborda", () => {
    expect(conteo(z(0, 0, 0))).toMatchObject({ quedan: 0, pctPagados: 0, pctApartados: 0, pctTotal: 0 });
    const lleno = conteo(z(10, 9, 3));
    expect(lleno.quedan).toBe(0);
    expect(lleno.pctPagados + lleno.pctApartados).toBeCloseTo(100);
  });
  it("suma las zonas de una función", () => {
    expect(totalFuncion({ zonas: [z(2, 1, 0), z(3, 0, 1, 1), z(10, 2, 1)] })).toMatchObject({ capacidad: 15, pagados: 3, apartados: 2, bloqueados: 1, quedan: 9 });
  });
  it("próximas primero; pasadas aparte (la más reciente arriba); canceladas fuera", () => {
    const f = (id: string, starts_at: string | null, cancelada = false): FuncionProgreso => ({ id, starts_at, cancelada, on_sale: true, zonas: [] });
    const ahora = new Date("2026-12-13T20:00:00Z");
    const r = separarFunciones([f("a", "2026-12-01T02:00:00Z"), f("b", "2026-12-05T02:00:00Z"), f("hoy", "2026-12-13T18:00:00Z"), f("c", "2026-12-20T02:00:00Z", true), f("d", "2026-12-21T02:00:00Z"), f("sin", null)], ahora);
    expect(r.proximas.map((x) => x.id)).toEqual(["hoy", "d", "sin"]);
    expect(r.pasadas.map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("texto", () => {
    expect(boletos(1)).toBe("1 boleto");
    expect(boletos(1200)).toBe("1,200 boletos");
  });
});
