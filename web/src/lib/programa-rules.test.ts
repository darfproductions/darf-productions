import { describe, expect, it } from "vitest";
import type { ProductionContent } from "@/lib/production-content";
import { funcionDeHoy, horaFuncion, seccionesPrograma } from "@/lib/programa-rules";

const vacio: ProductionContent = { sinopsis: [], actos: [], videos: [], reparto: [], ensamble: [], creativo: [], produccion: [], crew: [], tecnico: [], staff: [], agradecimientos: [], ficha: [] };
const page = { notas_direccion: null, mostrar_canciones: true, mostrar_equipos: true, mostrar_agradecimientos: true };

describe("funcionDeHoy", () => {
  // 19 dic 2026 en CDMX (UTC-6): funciones a las 13:00 y 18:00.
  const fs = [{ starts_at: "2026-12-19T19:00:00Z" }, { starts_at: "2026-12-20T00:00:00Z" }, { starts_at: "2026-12-20T19:00:00Z" }];
  it("toma la del día en hora de México aunque en UTC ya sea otro día", () => {
    expect(funcionDeHoy(fs, new Date("2026-12-19T18:00:00Z"))).toBe(fs[0]);
    expect(funcionDeHoy(fs, new Date("2026-12-20T03:00:00Z"))).toBe(fs[1]);
  });
  it("pasa a la siguiente cuando la primera ya terminó", () => {
    expect(funcionDeHoy(fs, new Date("2026-12-19T23:00:00Z"))).toBe(fs[1]);
  });
  it("sin función hoy no marca nada", () => {
    expect(funcionDeHoy(fs, new Date("2026-12-18T20:00:00Z"))).toBeNull();
  });
  it("hora en formato de México", () => {
    expect(horaFuncion("2026-12-20T00:00:00Z")).toMatch(/^6:00\s?p/);
  });
});

describe("seccionesPrograma", () => {
  it("solo los capítulos con contenido, en orden", () => {
    const c = { ...vacio, reparto: [{ personaje: "P", persona: "A" }], actos: [{ nombre: "", canciones: ["x"] }], staff: [{ rol: "", persona: "S" }] };
    expect(seccionesPrograma(c, { ...page, notas_direccion: "Hola" }, 2).map((s) => s.id)).toEqual(["notas", "reparto", "canciones", "equipo", "patrocinadores"]);
  });
  it("respeta lo que se apaga en el panel", () => {
    const c = { ...vacio, actos: [{ nombre: "", canciones: ["x"] }], agradecimientos: ["g"] };
    expect(seccionesPrograma(c, { ...page, mostrar_canciones: false, mostrar_agradecimientos: false }, 0)).toEqual([]);
  });
});
