import { describe, expect, it } from "vitest";
import { filaAsiento, horaPuertas } from "./BoletoWallet";

describe("boleto", () => {
  it("puertas en 24 horas", () => {
    expect(horaPuertas("Puertas para ti: 6:45 p.m.")).toBe("18:45");
    expect(horaPuertas("Puertas: 7:05 p. m.")).toBe("19:05");
    expect(horaPuertas("Puertas: 12:30 p.m.")).toBe("12:30");
    expect(horaPuertas("Puertas: 11:15 a.m.")).toBe("11:15");
    expect(horaPuertas("Puertas: 19:30")).toBe("19:30");
    expect(horaPuertas(null)).toBeNull();
  });
  it("fila y asiento", () => {
    expect(filaAsiento("F12")).toEqual({ fila: "F", asiento: "12" });
    expect(filaAsiento("General")).toBeNull();
  });
});
