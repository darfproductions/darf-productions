import { describe, expect, it } from "vitest";
import { avanceCobro, claveCandidato, mensajeCobro, separarClaves, textoAudiencia } from "./cobros-rules";

const U = "00000000-0000-0000-0000-0000000000b1", P = "00000000-0000-0000-0000-0000000000c1";

describe("cobros extra (0202)", () => {
  it("claves de persona: con cuenta o por ficha, sin repetidos ni basura", () => {
    expect(claveCandidato({ user_id: U, person_id: null })).toBe(`u:${U}`);
    expect(claveCandidato({ user_id: null, person_id: P })).toBe(`p:${P}`);
    expect(separarClaves([`u:${U}`, `u:${U}`, `p:${P}`, "u:no", "x:" + U])).toEqual({ usuarios: [U], fichas: [P] });
  });
  it("para quién, legible", () => {
    expect(textoAudiencia({ audiencia: "todos", roles: [], total: 9 })).toBe("Todo el elenco");
    expect(textoAudiencia({ audiencia: "equipos", roles: ["elenco:protagonistas", "elenco:reparto"], total: 5 })).toBe("Protagonistas y Reparto");
    expect(textoAudiencia({ audiencia: "personas", roles: [], total: 1 })).toBe("1 persona");
    expect(textoAudiencia({ audiencia: "personas", roles: [], total: 4 })).toBe("4 personas");
  });
  it("avance y recordatorio", () => {
    expect(avanceCobro({ total: 3, pagaron: 2 })).toBe(67);
    expect(avanceCobro({ total: 0, pagaron: 0 })).toBe(0);
    expect(mensajeCobro("Ana López", { concepto: "Vestuario", fecha_limite: "2027-01-15" }, 800, "Showman", "darfproductions.com/cuenta"))
      .toBe("Hola Ana, te recordamos el cobro de Vestuario de Showman: $800, vence el 15 de enero. Cuando pagues, avísanos con «Ya pagué» en darfproductions.com/cuenta");
  });
});
