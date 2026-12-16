import { describe, expect, it } from "vitest";
import { esDeAcademy, grupoAcademy, academyDestacada, mostrarPresentadoPor, rutaObra, saleEnProductions } from "@/lib/academy-rules";

describe("DARF Academy: dónde sale cada obra", () => {
  const showman = { empresa: "productions", academy_en_productions: true };
  const madrigal = { empresa: "academy", academy_en_productions: true, academy_grupo: "young" };
  const tbm = { empresa: "academy", academy_en_productions: false, academy_grupo: null };
  it("Productions muestra las suyas y las de Academy con el interruptor encendido", () => {
    expect(saleEnProductions(showman)).toBe(true);
    expect(saleEnProductions(madrigal)).toBe(true);
    expect(saleEnProductions(tbm)).toBe(false);
    // Una obra de Productions con el interruptor apagado (sin efecto) sigue saliendo.
    expect(saleEnProductions({ empresa: "productions", academy_en_productions: false })).toBe(true);
  });
  it("sin la columna (base vieja) todo sigue en Productions", () => {
    expect(saleEnProductions({})).toBe(true);
    expect(esDeAcademy({})).toBe(false);
  });
  it("grupo Young o Adult", () => {
    expect(grupoAcademy(madrigal)).toBe("young");
    expect(grupoAcademy({ academy_grupo: "otro" })).toBeNull();
  });
  it("la nota de Productions solo con Academy abierta al público", () => {
    expect(mostrarPresentadoPor(madrigal, false)).toBe(false);
    expect(mostrarPresentadoPor(madrigal, true)).toBe(true);
    expect(mostrarPresentadoPor(showman, true)).toBe(false);
  });
});

describe("rutaObra", () => {
  it("las de Academy se venden desde Academy solo cuando ya está abierta", () => {
    const madrigal = { id: "lafamiliamadrigal", empresa: "academy", academy_en_productions: true };
    expect(rutaObra(madrigal, false)).toBe("/producciones/lafamiliamadrigal");
    expect(rutaObra(madrigal, true)).toBe("/academy/lafamiliamadrigal");
    expect(rutaObra({ id: "showman", empresa: "productions" }, true)).toBe("/producciones/showman");
  });
});

describe("academyDestacada", () => {
  const grease = { id: "grease", estadoPublico: "proximamente" };
  const madrigal = { id: "madrigal", estadoPublico: "cartelera" };
  const vieja = { id: "vieja", estadoPublico: "archivo" };
  it("respeta la elegida en el panel si sigue vigente", () => {
    expect(academyDestacada([grease, madrigal], "grease")?.id).toBe("grease");
  });
  it("si no hay elegida (o ya es archivo), la primera en cartelera y luego la próxima", () => {
    expect(academyDestacada([grease, madrigal], null)?.id).toBe("madrigal");
    expect(academyDestacada([grease, vieja], "vieja")?.id).toBe("grease");
    expect(academyDestacada([vieja], null)).toBeNull();
  });
});
