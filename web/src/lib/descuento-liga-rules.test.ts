import { describe, expect, it } from "vitest";
import { cookieDescuento, destinoDescuento, ligaDescuento, limpiarCodigo, limpiarObra, mensajeDescuento, textoDescuento } from "./descuento-liga-rules";

describe("liga de código de descuento", () => {
  it("limpia el código como el formulario del panel", () => {
    expect(limpiarCodigo(" familia15 ")).toBe("FAMILIA15");
    expect(limpiarCodigo("A&B")).toBeNull();
    expect(limpiarCodigo("ab")).toBeNull();
    expect(limpiarCodigo(undefined)).toBeNull();
  });
  it("solo acepta ids de obra simples", () => {
    expect(limpiarObra("teenbeachmovie")).toBe("teenbeachmovie");
    expect(limpiarObra("../x")).toBeNull();
  });
  it("arma la liga y la cookie por obra", () => {
    expect(ligaDescuento("showman", "familia15")).toBe("/d/showman/FAMILIA15");
    expect(cookieDescuento("showman")).toBe("darf_desc_showman");
  });
  it("con una función va directo a comprar; con varias, a elegir", () => {
    expect(destinoDescuento("showman", [{ id: "f1" }])).toBe("/comprar/f1");
    expect(destinoDescuento("showman", [{ id: "f1" }, { id: "f2" }])).toBe("/producciones/showman#funciones");
    expect(destinoDescuento("showman", [])).toBe("/producciones/showman#funciones");
  });
  it("textos de la imagen y del mensaje", () => {
    const t = textoDescuento({ codigo: "FAMILIA15", percent: 15, obra: "Showman", pid: "showman", sitio: "darfproductions.com" });
    expect(t.grande).toBe("15%\nde descuento");
    expect(t.liga).toBe("darfproductions.com/d/showman/FAMILIA15");
    expect(t.abajo).toBe("En tus boletos para Showman");
    expect(textoDescuento({ codigo: "X15", percent: 15, obra: "S", pid: "s", sitio: "d", hasta: "2026-12-20T18:00:00Z" }).abajo).toMatch(/^Válido hasta el domingo 20 de diciembre$/);
    expect(mensajeDescuento({ codigo: "FAMILIA15", percent: 15, obra: "Showman" })).toBe("¡Tienes 15% de descuento en tus boletos para Showman! Usa el código FAMILIA15. Compra aquí:");
  });
});
