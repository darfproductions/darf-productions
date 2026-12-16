import { describe, expect, it } from "vitest";
import { accionesYaPague, inscripcionEnRevision } from "./request-rules";

describe("accionesYaPague (0191)", () => {
  const meses = [
    { periodo: "2026-10-01", estado: "pagado" },
    { periodo: "2026-11-01", estado: "vencido" },
    { periodo: "2026-12-01", estado: "pendiente" },
    { periodo: "2027-01-01", estado: "futuro" },
    { periodo: "2027-02-01", estado: "futuro" },
  ];
  it("botón en vencidos, pendientes y solo el primer mes próximo", () => {
    expect(accionesYaPague(meses, [])).toEqual({ "2026-11-01": "boton", "2026-12-01": "boton", "2027-01-01": "boton" });
  });
  it("«En revisión» si ya lo avisó y sigue pendiente", () => {
    const sol = [{ tipo: "pago" as const, estado: "pendiente" as const, concepto: "mensualidad" as const, periodo: "2026-11-01" },
                 { tipo: "pago" as const, estado: "rechazada" as const, concepto: "mensualidad" as const, periodo: "2026-12-01" }];
    const r = accionesYaPague(meses, sol);
    expect(r["2026-11-01"]).toBe("revision");
    expect(r["2026-12-01"]).toBe("boton");
  });
  it("beca y pagado no llevan nada", () => {
    expect(accionesYaPague([{ periodo: "2026-12-01", estado: "beca" }], [])).toEqual({});
  });
  it("inscripción en revisión", () => {
    expect(inscripcionEnRevision([{ tipo: "pago", estado: "pendiente", concepto: "inscripcion" }])).toBe(true);
    expect(inscripcionEnRevision([{ tipo: "pago", estado: "aprobada", concepto: "inscripcion" }])).toBe(false);
  });
});
