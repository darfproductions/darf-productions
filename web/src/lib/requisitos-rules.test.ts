import { describe, expect, it } from "vitest";
import { listaFalta, pasoHref, pasosPendientes, textoAmbito, textoVigencia, vigencia, type ContratoVista } from "./requisitos-rules";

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
  const obra = (nombre: string, cerrada = false, cerrada_at: string | null = null) => ({ id: nombre, nombre, cerrada, cerrada_at });
  const c = (x: Partial<ContratoVista>): Pick<ContratoVista, "vigente_desde" | "termino" | "vigente_hasta" | "obras"> =>
    ({ vigente_desde: "2027-01-01", termino: "fecha", vigente_hasta: "2027-12-31", obras: [], ...x });

  it("por fecha: próximo, vigente, por vencer y vencido", () => {
    expect(vigencia(c({ vigente_desde: "2027-04-01" }), ahora)).toBe("proximo");
    expect(vigencia(c({}), ahora)).toBe("vigente");
    expect(vigencia(c({ vigente_hasta: "2027-04-09" }), ahora)).toBe("por_vencer");
    expect(vigencia(c({ vigente_hasta: "2027-03-10" }), ahora)).toBe("por_vencer");
    expect(vigencia(c({ vigente_hasta: "2027-03-09" }), ahora)).toBe("vencido");
  });
  it("usa el día de México, no el de UTC", () => {
    expect(vigencia(c({ vigente_hasta: "2027-03-10" }), new Date("2027-03-11T03:00:00Z"))).toBe("por_vencer");
  });
  it("hasta que cierre: vence cuando cierran todas sus producciones", () => {
    expect(vigencia(c({ termino: "cierre", vigente_hasta: null, obras: [obra("Grease", true), obra("Madrigal")] }), ahora)).toBe("vigente");
    expect(vigencia(c({ termino: "cierre", vigente_hasta: null, obras: [obra("Grease", true), obra("Madrigal", true)] }), ahora)).toBe("vencido");
  });
  it("sin fecha de término sigue vigente", () => {
    expect(vigencia(c({ termino: "indefinido", vigente_hasta: null }), ahora)).toBe("vigente");
  });
  it("escribe la vigencia", () => {
    expect(textoVigencia(c({ vigente_hasta: "2027-06-30" }))).toBe("Del 1 de enero de 2027 al 30 de junio de 2027");
    expect(textoVigencia(c({ termino: "cierre", vigente_hasta: null, obras: [obra("Grease")] }))).toBe("Desde el 1 de enero de 2027 hasta que cierre Grease");
    expect(textoVigencia(c({ termino: "cierre", vigente_hasta: null, obras: [obra("Grease", true, "2027-05-20T02:00:00Z")] })))
      .toBe("Del 1 de enero de 2027 al 20 de mayo de 2027 (cerró la producción)");
    expect(textoVigencia(c({ termino: "indefinido", vigente_hasta: null }))).toBe("Desde el 1 de enero de 2027, sin fecha de término");
  });
  it("escribe a qué se asocia", () => {
    expect(textoAmbito({ ambito: "casa", obras: [] })).toBe("Casa DARF");
    expect(textoAmbito({ ambito: "producciones", obras: [obra("Grease"), obra("Madrigal"), obra("Showman")] })).toBe("Grease, Madrigal y Showman");
  });
});
