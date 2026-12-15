import { describe, expect, it } from "vitest";
import { listaFalta, pasoHref, pasosPendientes, textoVigencia, vigencia } from "./requisitos-rules";

describe("requisitos", () => {
  it("cuenta los pasos pendientes", () => {
    expect(pasosPendientes(null)).toBe(0);
    expect(pasosPendientes({ equipo: false, completo: false, pasos: [
      { clave: "cuenta", titulo: "Tu cuenta", completo: true, falta: [] },
      { clave: "expediente", titulo: "Expediente", completo: false, falta: ["Alergias"] },
    ] })).toBe(1);
  });
  it("arma la lista de lo que falta", () => {
    expect(listaFalta(["WhatsApp"])).toBe("WhatsApp");
    expect(listaFalta(["Correo", "WhatsApp"])).toBe("Correo y WhatsApp");
    expect(listaFalta(["a", "b", "c", "d", "e"])).toBe("a, b, c y 2 más");
  });
  it("manda cada paso a su pantalla", () => {
    expect(pasoHref("expediente")).toBe("/cuenta/expediente");
    expect(pasoHref("pago")).toBe("/cuenta/honorarios");
  });
});

describe("vigencia de contratos", () => {
  const ahora = new Date("2027-03-10T18:00:00Z"); // 10 de marzo en México
  it("distingue próximo, vigente, por vencer y vencido", () => {
    expect(vigencia("2027-04-01", "2027-12-31", ahora)).toBe("proximo");
    expect(vigencia("2027-01-01", "2027-12-31", ahora)).toBe("vigente");
    expect(vigencia("2027-01-01", "2027-04-09", ahora)).toBe("por_vencer");
    expect(vigencia("2027-01-01", "2027-03-10", ahora)).toBe("por_vencer");
    expect(vigencia("2026-01-01", "2027-03-09", ahora)).toBe("vencido");
  });
  it("usa el día de México, no el de UTC", () => {
    // 11 de marzo 03:00 UTC sigue siendo 10 de marzo en México.
    expect(vigencia("2027-01-01", "2027-03-10", new Date("2027-03-11T03:00:00Z"))).toBe("por_vencer");
  });
  it("escribe las fechas", () => {
    expect(textoVigencia("2027-01-01", "2027-06-30")).toBe("1 de enero de 2027 al 30 de junio de 2027");
  });
});
