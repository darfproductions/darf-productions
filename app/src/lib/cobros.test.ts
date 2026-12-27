import { describe, expect, it } from "vitest";
import { faltaCobro, puedeYaPague, resumenPendientes, type MiCobro, type Pendiente } from "~/lib/cobros";

const p = (x: Partial<Pendiente>): Pendiente => ({ production_id: "madrigal", obra: "Madrigal", tipo: "extra", cobro_id: "c", concepto: "Vestuario", periodo: null, monto: 650, vence: "2027-01-17", estado: "pendiente", metodos: null, ...x });

describe("tarjeta de pagos pendientes", () => {
  it("suma y lleva a los pagos de la obra cuando es una sola", () => {
    const r = resumenPendientes([p({}), p({ tipo: "mensualidad", monto: 1800, vence: "2027-01-10" })]);
    expect(r).toMatchObject({ n: 2, total: 2450, vence: "2027-01-10", ruta: "/mi-obra/madrigal?ver=pagos", vencido: false });
  });
  it("con varias obras lleva a la lista; lo que está en revisión no cuenta", () => {
    const r = resumenPendientes([p({}), p({ production_id: "showman", estado: "vencido" }), p({ estado: "por_confirmar", monto: 999 })]);
    expect(r).toMatchObject({ n: 2, total: 1300, ruta: "/mi-obra", vencido: true });
  });
  it("sin pendientes no hay tarjeta", () => {
    expect(resumenPendientes([p({ estado: "por_confirmar" })])).toBeNull();
  });
});

describe("Ya pagué de un cobro extra", () => {
  const c = (x: Partial<MiCobro>): MiCobro => ({ id: "c", concepto: "Fotos", descripcion: null, monto: 500, pagado: 0, fecha_limite: null, metodos: ["efectivo"], estado: "pendiente", pagos: [], ...x });
  it("solo mientras debe algo y no hay otro aviso esperando", () => {
    expect(puedeYaPague(c({}))).toBe(true);
    expect(puedeYaPague(c({ estado: "vencido", pagado: 200 }))).toBe(true);
    expect(puedeYaPague(c({ estado: "por_confirmar" }))).toBe(false);
    expect(puedeYaPague(c({ estado: "perdonado" }))).toBe(false);
    expect(faltaCobro(c({ pagado: 700 }))).toBe(0);
  });
});
