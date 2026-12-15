import { describe, expect, it } from "vitest";
import { empresaValida, nombreEmpresa, sueldoMensual, tipoMovimientoValido, totalesNomina } from "./empresa-rules";

describe("empresas y nómina", () => {
  it("valida empresa y tipo", () => {
    expect(empresaValida("academy")).toBe("academy");
    expect(empresaValida("x")).toBeNull();
    expect(nombreEmpresa(null)).toBe("DARF Productions");
    expect(tipoMovimientoValido("bono")).toBe("bono");
    expect(tipoMovimientoValido("regalo")).toBeNull();
  });
  it("totales: pagado, por pagar con descuentos, adelantos aparte", () => {
    const t = totalesNomina([
      { tipo: "sueldo", monto: 10000, pagado: true, fecha: "2026-12-01" },
      { tipo: "sueldo", monto: 10000, pagado: false, fecha: "2026-12-15" },
      { tipo: "comision", monto: 1500, pagado: false, fecha: "2026-12-15" },
      { tipo: "adelanto", monto: 2000, pagado: true, fecha: "2026-12-05" },
      { tipo: "descuento", monto: 2000, pagado: false, fecha: "2026-12-15" },
    ]);
    expect(t).toEqual({ percepciones: 21500, adelantos: 2000, descuentos: 2000, pagado: 12000, porPagar: 9500 });
    expect(totalesNomina([{ tipo: "descuento", monto: 50, pagado: false, fecha: "2026-12-01" }]).porPagar).toBe(0);
  });
  it("sueldo mensual según periodicidad", () => {
    expect(sueldoMensual(5000, "quincenal")).toBe(10000);
    expect(sueldoMensual(1000, "semanal")).toBe(4333.33);
    expect(sueldoMensual(9000, "mensual")).toBe(9000);
  });
});
