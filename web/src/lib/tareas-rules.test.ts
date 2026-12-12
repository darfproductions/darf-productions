import { describe, expect, it } from "vitest";
import { extension, hoyMexico, nombresCortos, rutaFoto, venceTexto } from "./tareas-rules";

describe("tareas (0171)", () => {
  it("fecha de hoy en México", () => {
    // 3 am UTC del 13 = 9 pm del 12 en México.
    expect(hoyMexico(new Date("2026-12-13T03:00:00Z"))).toBe("2026-12-12");
  });
  it("texto de la fecha límite", () => {
    expect(venceTexto(null, "2026-12-12")).toBeNull();
    expect(venceTexto("2026-12-12", "2026-12-12")).toEqual({ texto: "Para hoy", tarde: false });
    expect(venceTexto("2026-12-13", "2026-12-12")).toEqual({ texto: "Para mañana", tarde: false });
    expect(venceTexto("2026-12-11", "2026-12-12")).toEqual({ texto: "Venció ayer", tarde: true });
    expect(venceTexto("2026-12-09", "2026-12-12")).toEqual({ texto: "Venció hace 3 días", tarde: true });
    expect(venceTexto("2026-12-20", "2026-12-12")?.texto).toBe("Para el 20 de diciembre");
  });
  it("nombres cortos", () => {
    const p = (...n: string[]) => n.map((nombre) => ({ nombre }));
    expect(nombresCortos(p("Ana"))).toBe("Ana");
    expect(nombresCortos(p("Ana", "Luis"))).toBe("Ana y Luis");
    expect(nombresCortos(p("Ana", "Luis", "Eva"))).toBe("Ana, Luis y Eva");
    expect(nombresCortos(p("Ana", "Luis", "Eva", "Iris", "Leo"))).toBe("Ana, Luis, Eva y 2 más");
  });
  it("ruta de la foto dentro de su obra y su tarea", () => {
    expect(extension("image/webp")).toBe("webp");
    expect(extension("image/jpeg")).toBe("jpg");
    expect(rutaFoto("showman", "abc", "image/png")).toMatch(/^showman\/abc\/foto-[a-z0-9]+-[a-z0-9]+\.png$/);
  });
});
