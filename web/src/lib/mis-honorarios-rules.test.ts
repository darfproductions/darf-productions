import { describe, expect, it } from "vitest";
import { cuentaCobrado, estadoPago, porObra, textoEstado, totalesHon, type MiPago } from "./mis-honorarios-rules";

const pago = (x: Partial<MiPago>): MiPago => ({
  tipo: "mes", id: "2026-11-01", titulo: "Noviembre", pago: 1000, bruto: 1000, partes: [], metodo: "transferencia",
  pagado_at: null, recibido_at: null, no_llego_at: null, no_llego_nota: null, comprobante_path: null, folio: null, ...x,
});

describe("estado de un pago", () => {
  it("pendiente, por confirmar, no llegó y recibido", () => {
    expect(estadoPago(pago({}))).toBe("pendiente");
    expect(estadoPago(pago({ pagado_at: "2026-12-07T10:00:00Z" }))).toBe("por_confirmar");
    expect(estadoPago(pago({ pagado_at: "2026-12-07T10:00:00Z", no_llego_at: "2026-12-08T10:00:00Z" }))).toBe("no_llego");
    expect(estadoPago(pago({ pagado_at: "2026-12-07T10:00:00Z", recibido_at: "2026-12-08T10:00:00Z", no_llego_at: "2026-12-08T09:00:00Z" }))).toBe("recibido");
  });
  it("el efectivo solo cuenta como cobrado cuando lo confirmo", () => {
    expect(cuentaCobrado(pago({ metodo: "efectivo", pagado_at: "2026-12-07T10:00:00Z" }))).toBe(false);
    expect(cuentaCobrado(pago({ metodo: "efectivo", pagado_at: "2026-12-07T10:00:00Z", recibido_at: "2026-12-08T10:00:00Z" }))).toBe(true);
    expect(cuentaCobrado(pago({ metodo: "transferencia", pagado_at: "2026-12-07T10:00:00Z" }))).toBe(true);
    expect(cuentaCobrado(pago({ metodo: "transferencia", pagado_at: "2026-12-07T10:00:00Z", no_llego_at: "2026-12-08T10:00:00Z" }))).toBe(false);
  });
  it("texto según el método", () => {
    expect(textoEstado(pago({ metodo: "efectivo", pagado_at: "2026-12-07T10:00:00Z" }))).toMatch(/efectivo: confirma/);
    expect(textoEstado(pago({ pagado_at: "2026-12-07T10:00:00Z" }))).toMatch(/Transferido/);
  });
});

describe("totales", () => {
  it("separa cobrado, por confirmar y pendiente", () => {
    const t = totalesHon([
      pago({ id: "2026-10-01", pago: 500, pagado_at: "2026-11-09T10:00:00Z" }),
      pago({ id: "2026-11-01", pago: 700, metodo: "efectivo", pagado_at: "2026-12-07T10:00:00Z" }),
      pago({ id: "2026-12-01", pago: 300 }),
      pago({ id: "2025-12-01", pago: 200, pagado_at: "2026-01-12T10:00:00Z", recibido_at: "2026-01-12T12:00:00Z" }),
    ], "2026");
    expect(t).toEqual({ cobrado: 700, porConfirmar: 700, pendiente: 300, delAnio: 500 });
  });
});

describe("por obra", () => {
  const obras = new Map([
    ["creativa:grease", { production_id: "grease", nombre: "Grease" }],
    ["creativa:encanto", { production_id: "encanto", nombre: "Encanto" }],
    ["cierre:c1", { production_id: "grease", nombre: "Grease" }],
  ]);
  it("reparte cada parte del mes y escala al redondeo; suma los cierres a su obra", () => {
    const r = porObra([
      pago({ pago: 990, bruto: 1000, pagado_at: "2026-12-07T10:00:00Z", partes: [
        { bolsa: "creativa:grease", pct: 10, base: 6000, monto: 600 },
        { bolsa: "creativa:encanto", pct: 5, base: 6000, monto: 300 },
        { bolsa: "compartida:x", pct: 1, base: 10000, monto: 100, nombreBolsa: "Compartida A" },
      ] }),
      pago({ tipo: "cierre", id: "c1", titulo: "Grease · Temporada", pago: 2000, bruto: 2005 }),
    ], obras);
    expect(r).toEqual([
      { clave: "grease", nombre: "Grease", total: 2594, cobrado: 594 },
      { clave: "encanto", nombre: "Encanto", total: 297, cobrado: 297 },
      { clave: "compartida:x", nombre: "Compartida A", total: 99, cobrado: 99 },
    ]);
  });
});
