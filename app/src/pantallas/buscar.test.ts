import { describe, expect, it } from "vitest";
import { coincide, normalizar } from "~/pantallas/Buscar";

describe("buscador", () => {
  it("ignora acentos y mayúsculas", () => {
    expect(normalizar("  Canción ÁRBOL ")).toBe("cancion arbol");
    expect(coincide("cancion", "La Canción")).toBe(true);
  });
  it("pide todas las palabras, en cualquier orden y en cualquier texto", () => {
    expect(coincide("showman 2026", "The Greatest Showman", "Temporada 2026")).toBe(true);
    expect(coincide("showman mamma", "The Greatest Showman")).toBe(false);
  });
  it("una búsqueda vacía no coincide con nada", () => {
    expect(coincide("   ", "Algo")).toBe(false);
  });
});
