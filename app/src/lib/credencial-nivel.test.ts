import { describe, expect, it } from "vitest";
import { nivelTarjeta, subtituloTarjeta } from "./credencial-nivel";

const base = { nivel: "cuenta" as const, franja: null, casa_desde: null, socio: null, papel: null, desde: "2024-03-01T00:00:00Z" };

describe("credencial por nivel", () => {
  it("gana el nivel más alto: Casa > Equipo > Fan > Cliente", () => {
    expect(nivelTarjeta(base)).toBe("cliente");
    expect(nivelTarjeta({ ...base, nivel: "club", socio: { numero: 3, desde: "2024", fundador: true } })).toBe("fan");
    expect(nivelTarjeta({ ...base, nivel: "equipo", franja: "crew", socio: { numero: 3, desde: "2024", fundador: true } })).toBe("equipo");
    expect(nivelTarjeta({ ...base, nivel: "equipo", franja: "casa", casa_desde: 2025 })).toBe("casa");
  });
  it("renglón bajo el nombre", () => {
    expect(subtituloTarjeta(base)).toBe("Cliente · desde 2024");
    expect(subtituloTarjeta({ ...base, nivel: "club", socio: { numero: 3, desde: "2024", fundador: true } })).toBe("Socio #0003 · Fundador");
    expect(subtituloTarjeta({ ...base, nivel: "equipo", franja: "produccion", papel: "Producción · Showman" })).toBe("Producción · Showman");
    expect(subtituloTarjeta({ ...base, nivel: "equipo", franja: "casa", casa_desde: 2025 })).toBe("Casa DARF · desde 2025");
  });
});
