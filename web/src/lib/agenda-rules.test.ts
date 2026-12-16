import { describe, expect, it } from "vitest";
import { mesValido, moverMes, porDia, rangoMes, semanasDelMes, tiposDeUrl, type EventoAgenda } from "./agenda-rules";

describe("calendario del panel", () => {
  it("mes válido y moverse de mes", () => {
    expect(mesValido("2026-13", "2026-12-15")).toBe("2026-12");
    expect(mesValido("2027-01", "2026-12-15")).toBe("2027-01");
    expect(moverMes("2026-12", 1)).toBe("2027-01");
    expect(moverMes("2026-01", -1)).toBe("2025-12");
  });
  it("cuadrícula de lunes a domingo", () => {
    const s = semanasDelMes("2026-12"); // 1 de dic 2026 es martes
    expect(s[0][0]).toEqual({ fecha: "2026-11-30", delMes: false });
    expect(s[0][1]).toEqual({ fecha: "2026-12-01", delMes: true });
    expect(s.every((w) => w.length === 7)).toBe(true);
    expect(s.at(-1)!.at(-1)!.fecha).toBe("2027-01-03");
    expect(rangoMes("2026-12").desde.slice(0, 10)).toBe("2026-11-29");
  });
  it("agrupa por día de México y filtra tipos", () => {
    const e = (uid: string, inicia: string): EventoAgenda => ({ uid, tipo: "ensayo", titulo: uid, inicia, termina: null, lugar: null, detalle: null, ruta: "/", production_id: null });
    const m = porDia([e("b", "2026-12-16T02:00:00Z"), e("a", "2026-12-15T18:00:00Z")]);
    expect(m.get("2026-12-15")!.map((x) => x.uid)).toEqual(["a", "b"]); // 02:00 UTC = 20:00 del día anterior en México
    expect([...tiposDeUrl("ensayo,nada,funcion")]).toEqual(["ensayo", "funcion"]);
  });
});
