import { describe, expect, it } from "vitest";
import { accionesYaPague, accionInscripcion } from "./mi-obra";
import type { MemberRequest } from "@/lib/request-rules";

const pago = (concepto: string, periodo: string | null, estado = "pendiente") =>
  ({ tipo: "pago", estado, concepto, periodo } as unknown as MemberRequest);

describe("accionesYaPague (igual que la web)", () => {
  const meses = [
    { periodo: "2027-01-01", estado: "pagado" },
    { periodo: "2027-02-01", estado: "vencido" },
    { periodo: "2027-03-01", estado: "parcial" },
    { periodo: "2027-04-01", estado: "futuro" },
    { periodo: "2027-05-01", estado: "futuro" },
    { periodo: "2027-06-01", estado: "beca" },
  ];
  it("botón en vencido/parcial y solo en el primer futuro", () => {
    expect(accionesYaPague(meses, [])).toEqual({ "2027-02-01": "boton", "2027-03-01": "boton", "2027-04-01": "boton" });
  });
  it("en revisión gana sobre todo, por mes exacto", () => {
    const r = accionesYaPague(meses, [pago("mensualidad", "2027-01-01"), pago("mensualidad", "2027-03-01"), pago("mensualidad", "2027-02-01", "aprobada")]);
    expect(r["2027-02-01"]).toBe("boton");
    expect(r["2027-03-01"]).toBe("revision");
  });
  it("inscripción", () => {
    expect(accionInscripcion("pendiente", [])).toBe("boton");
    expect(accionInscripcion("pagado", [])).toBe(null);
    expect(accionInscripcion("pagado", [pago("inscripcion", null)])).toBe("revision");
  });
});

import { estadoMovimiento, puedeConfirmar } from "~/pantallas/Nomina";
describe("nómina (0192)", () => {
  it("estados como la web", () => {
    expect(estadoMovimiento({ tipo: "descuento", pagado: true, recibido_at: null })).toBe("Aplicado");
    expect(estadoMovimiento({ tipo: "sueldo", pagado: true, recibido_at: "x" })).toBe("Recibido");
    expect(estadoMovimiento({ tipo: "sueldo", pagado: true, recibido_at: null })).toBe("Pagado");
    expect(estadoMovimiento({ tipo: "bono", pagado: false, recibido_at: null })).toBe("Pendiente");
  });
  it("botones solo en pagado, no descuento, sin confirmar", () => {
    expect(puedeConfirmar({ tipo: "sueldo", pagado: true, recibido_at: null })).toBe(true);
    expect(puedeConfirmar({ tipo: "descuento", pagado: true, recibido_at: null })).toBe(false);
    expect(puedeConfirmar({ tipo: "sueldo", pagado: false, recibido_at: null })).toBe(false);
    expect(puedeConfirmar({ tipo: "sueldo", pagado: true, recibido_at: "x" })).toBe(false);
  });
});
