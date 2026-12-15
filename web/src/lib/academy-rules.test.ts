import { describe, expect, it } from "vitest";
import { esDeAcademy, grupoAcademy, mostrarPresentadoPor, saleEnProductions } from "@/lib/academy-rules";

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
