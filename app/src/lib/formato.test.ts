import { describe, expect, it } from "vitest";
import { partesFecha } from "./formato";

describe("partesFecha", () => {
  it("usa la hora de México aunque el instante caiga en otro día en UTC", () => {
    // 2027-01-16 02:30 UTC = viernes 15 de enero, 20:30 en Ciudad de México.
    expect(partesFecha("2027-01-16T02:30:00Z")).toEqual({ semana: 5, dia: 15, mes: 0, hora: 20, minutos: 30 });
  });

  it("da medianoche como 0, no 24", () => {
    expect(partesFecha("2027-03-01T06:05:00Z")).toEqual({ semana: 1, dia: 1, mes: 2, hora: 0, minutos: 5 });
  });
});
