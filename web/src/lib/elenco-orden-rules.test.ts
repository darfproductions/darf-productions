import { describe, expect, it } from "vitest";
import { agruparEnsamble, ordenarReparto } from "./elenco-orden-rules";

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
