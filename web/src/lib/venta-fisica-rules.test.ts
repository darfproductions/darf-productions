import { describe, expect, it } from "vitest";
import { enHojas, espejo, fechaBoleto, partesAsiento, precioBoleto } from "./venta-fisica-rules";

describe("venta física", () => {
  it("reparte en hojas de 6 u 8", () => {
    const l = Array.from({ length: 17 }, (_, i) => i);
    expect(enHojas(l, 8).map((h) => h.length)).toEqual([8, 8, 1]);
    expect(enHojas(l, 6).map((h) => h.length)).toEqual([6, 6, 5]);
  });

  it("el reverso intercambia las columnas de cada renglón", () => {
    expect(espejo([1, 2, 3, 4, 5, 6])).toEqual([2, 1, 4, 3, 6, 5]);
    // Renglón incompleto: el boleto suelto (izquierda al frente) queda a la derecha atrás.
    expect(espejo([1, 2, 3])).toEqual([2, 1, null, 3]);
  });

  it("fecha y precio como van impresos", () => {
    expect(fechaBoleto("2026-12-14T01:00:00Z")).toBe("Domingo 13 de diciembre");
    expect(precioBoleto(350)).toBe("$350");
    expect(precioBoleto(99.5)).toBe("$99.50");
  });

  it("asiento sin sección ni fila", () => {
    expect(partesAsiento({ zona: null, seccion: null, fila: null, numero: null, asiento: "VIP-12" })).toEqual({ seccion: "—", fila: "—", numero: "VIP-12" });
    // La sección del boleto es la zona del mapa, no el bloque (centro, izquierda…).
    expect(partesAsiento({ zona: "Preferente", seccion: "Centro", fila: "F", numero: 11, asiento: "x" }).seccion).toBe("Preferente");
  });
});
