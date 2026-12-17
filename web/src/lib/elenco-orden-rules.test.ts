import { describe, expect, it } from "vitest";
import { agruparEnsamble, columnasElenco, ordenarEnsamble, ordenarReparto } from "./elenco-orden-rules";

const personajes = [
  { nombre: "McKenzie “Mack”", categoria: "protagonista", orden: 1 },
  { nombre: "Brady", categoria: "protagonista", orden: 2 },
  { nombre: "Seacat", categoria: "apoyo", orden: 5 },
  { nombre: "Giggles", categoria: "apoyo", orden: 6 },
];

describe("ordenarReparto", () => {
  it("pone primero a los principales y luego el reparto, en el orden de los personajes", () => {
    const r = ordenarReparto(
      [{ personaje: "Wade" }, { personaje: "Giggles" }, { personaje: "Brady" }, { personaje: "Seacat" }, { personaje: "McKenzie “Mack”" }],
      personajes,
    );
    expect(r.map((x) => x.personaje)).toEqual(["McKenzie “Mack”", "Brady", "Seacat", "Giggles", "Wade"]);
    expect(r.map((x) => x.principal)).toEqual([true, true, false, false, false]);
  });
  it("reconoce papeles dobles separados por /", () => {
    const r = ordenarReparto([{ personaje: "Wade" }, { personaje: "Giggles / Brady" }], personajes);
    expect(r.map((x) => [x.personaje, x.principal])).toEqual([["Giggles / Brady", false], ["Wade", false]]);
    expect(ordenarReparto([{ personaje: "Wade" }, { personaje: "Brady / Seacat" }], personajes)[0].principal).toBe(true);
  });
  it("sin lista de personajes deja el orden como llegó", () => {
    expect(ordenarReparto([{ personaje: "B" }, { personaje: "A" }], []).map((x) => x.personaje)).toEqual(["B", "A"]);
  });
});

describe("agruparEnsamble", () => {
  it("agrupa por grupo y deja a quien no tiene grupo al final", () => {
    const g = agruparEnsamble([
      { persona: "a", grupo: null }, { persona: "b", grupo: "Surfistas" }, { persona: "c", grupo: "Motociclistas" }, { persona: "d", grupo: "Surfistas" },
    ]);
    expect(g.map((x) => [x.grupo, x.items.map((i) => i.persona)])).toEqual([["Surfistas", ["b", "d"]], ["Motociclistas", ["c"]], ["", ["a"]]]);
  });
});

describe("ordenarEnsamble", () => {
  it("ordena por el orden del grupo en los personajes y deja sin grupo al final", () => {
    const pers = [{ nombre: "Surfistas", categoria: "ensamble", orden: 17 }, { nombre: "Motociclistas", categoria: "ensamble", orden: 18 }];
    const r = ordenarEnsamble([{ grupo: null, n: 1 }, { grupo: "Motociclistas", n: 2 }, { grupo: "Surfistas", n: 3 }], pers);
    expect(r.map((x) => x.n)).toEqual([3, 2, 1]);
  });
});

describe("columnasElenco", () => {
  it("ajusta columnas según cuántas tarjetas hay", () => {
    expect(columnasElenco(1)).toMatch(/^grid-cols-1 /);
    expect(columnasElenco(2)).toMatch(/^grid-cols-2 /);
    expect(columnasElenco(3)).toMatch(/^grid-cols-3 /);
    expect(columnasElenco(4)).toMatch(/^grid-cols-2 md:grid-cols-4/);
    expect(columnasElenco(9)).toMatch(/^grid-cols-3 md:grid-cols-4 xl:grid-cols-6/);
  });
});
