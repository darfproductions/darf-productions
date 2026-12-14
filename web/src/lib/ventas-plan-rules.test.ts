import { describe, expect, it } from "vitest";
import {
  cobranza, comisionInstitucion, cortesiasDePaquete, cortesiasLibres, diasEntre, fechaCorta, grupoCobranza, horaFuncion, llenarPlantilla,
  nombresCortos, palabrasEvitadas, pct, PLANTILLAS, resumenPaquete, ritmo, siguientePremio, textoPlantilla, textoQuedan, type Paquete,
} from "./ventas-plan-rules";

// Metas semanales de Showman (plan de Diego).
const METAS = [
  { fecha: "2026-12-20", meta: 383, alerta: null }, { fecha: "2027-01-03", meta: 553, alerta: null },
  { fecha: "2027-01-10", meta: 703, alerta: 620 }, { fecha: "2027-01-17", meta: 873, alerta: null }, { fecha: "2027-01-23", meta: 1000, alerta: null },
];

describe("fechas", () => {
  it("días entre fechas y textos cortos", () => {
    expect(diasEntre("2026-12-13", "2026-12-20")).toBe(7);
    expect(diasEntre("2026-12-20", "2026-12-13")).toBe(-7);
    expect(fechaCorta("2026-12-18")).toBe("18 dic");
    expect(horaFuncion("2027-01-23T22:00:00Z")).toBe("4:00 pm");
    expect(horaFuncion("2027-01-24T01:00:00Z")).toBe("7:00 pm");
  });
  it("nombres de función: solo la hora si son el mismo día", () => {
    const m = nombresCortos([{ id: "a", starts_at: "2027-01-23T22:00:00Z" }, { id: "b", starts_at: "2027-01-24T01:00:00Z" }]);
    expect([...m.values()]).toEqual(["4:00 pm", "7:00 pm"]);
    const d = nombresCortos([{ id: "a", starts_at: "2027-01-23T22:00:00Z" }, { id: "b", starts_at: "2027-01-30T22:00:00Z" }]);
    expect(d.get("b")).toBe("30 ene 4:00 pm");
  });
});

describe("ritmo contra las metas semanales", () => {
  it("sin metas", () => expect(ritmo([], 10, "2026-12-13").estado).toBe("sin_meta"));
  it("hoy: 279 ocupados, faltan 104 para el 20 de diciembre (15 por día)", () => {
    const r = ritmo(METAS, 279, "2026-12-13");
    expect(r.corte?.fecha).toBe("2026-12-20");
    expect([r.faltan, r.dias, r.porDia, r.estado]).toEqual([104, 7, 15, "en_meta"]);
    expect(r.anterior).toBeNull();
  });
  it("atrás si no llegamos al corte anterior; alerta abajo de 620 después del 10 de enero", () => {
    expect(ritmo(METAS, 500, "2027-01-04").estado).toBe("atras");
    expect(ritmo(METAS, 600, "2027-01-11").estado).toBe("alerta");
    expect(ritmo(METAS, 650, "2027-01-11").estado).toBe("atras");
    expect(ritmo(METAS, 710, "2027-01-11")).toMatchObject({ estado: "en_meta", anterior: { fecha: "2027-01-10", llego: true } });
  });
  it("meta cumplida", () => expect(ritmo(METAS, 1000, "2027-01-20")).toMatchObject({ faltan: 0, porDia: 0, estado: "en_meta" }));
  it("porcentaje", () => {
    expect(pct(279, 1000)).toBe(28);
    expect(pct(1200, 1000)).toBe(100);
    expect(pct(5, null)).toBe(0);
  });
});

describe("cobranza", () => {
  it("grupos por fecha límite", () => {
    expect(grupoCobranza("2026-12-12", "2026-12-13")).toBe("vencido");
    expect(grupoCobranza("2026-12-13", "2026-12-13")).toBe("hoy");
    expect(grupoCobranza("2026-12-16", "2026-12-13")).toBe("pronto");
    expect(grupoCobranza("2026-12-18", "2026-12-13")).toBe("despues");
    expect(grupoCobranza(null, "2026-12-13")).toBe("sin_fecha");
  });
  it("solo apartados, del que vence antes", () => {
    const o = (estado: string, limite: string | null, created_at = "2026-12-01") => ({ estado, limite, created_at }) as never;
    const g = cobranza([o("pagado", "2026-12-10"), o("apartado", "2026-12-18"), o("apartado", "2026-12-10"), o("apartado", "2026-12-13"), o("apartado", null)], "2026-12-13");
    expect(g.map((x) => [x.grupo, x.ordenes.length])).toEqual([["vencido", 1], ["hoy", 1], ["despues", 1], ["sin_fecha", 1]]);
  });
});

describe("mensajes de WhatsApp", () => {
  it("se llenan los datos y lo que falta no deja llaves", () => {
    expect(llenarPlantilla("Hola {nombre}, {lugares} lugares ({funcion}).", { nombre: "Ana", lugares: 3 })).toBe("Hola Ana, 3 lugares .");
    expect(llenarPlantilla("{obra} {x}", { obra: "Showman" })).toBe("Showman");
  });
  it("las plantillas de siempre no dicen boletos ni precios", () => {
    for (const p of PLANTILLAS) expect(palabrasEvitadas(p.texto)).toEqual([]);
    expect(palabrasEvitadas("Compra tus Boletos al mejor precio")).toEqual(["boleto", "precio"]);
  });
  it("la de la obra gana a la de siempre", () => {
    expect(textoPlantilla("pagado", { pagado: "Gracias {nombre}" })).toBe("Gracias {nombre}");
    expect(textoPlantilla("pagado", {})).toContain("{link}");
  });
  it("texto de lugares que quedan", () => {
    expect(textoQuedan([{ nombre: "4:00 pm", quedan: 440 }, { nombre: "7:00 pm", quedan: 0 }])).toBe("4:00 pm: quedan 440 lugares. 7:00 pm: lugares agotados.");
  });
});

describe("paquetes, instituciones, cortesías y premios", () => {
  const base: Paquete = { id: "p", nombre: "Familia 4", descripcion: null, activo: true, min_lugares: 4, precio_fijo: null, pct_descuento: null,
    cada_n: 4, ultimo_pct: 50, cortesias_cada: null, zonas: ["gen"], comision: null, regalo: false, orden: 1 };
  it("resumen del paquete", () => {
    expect(resumenPaquete(base, new Map([["gen", "General"]]))).toBe("Desde 4 lugares · cada 4o lugar con 50% menos · solo General");
    expect(resumenPaquete({ ...base, min_lugares: 1, cada_n: null, precio_fijo: 250, comision: 40, cortesias_cada: 20, zonas: [] }, new Map()))
      .toBe("Cada lugar a $250 · 1 cortesía por cada 20 · $40 por lugar para la institución · todas las zonas");
  });
  it("cortesías del paquete", () => {
    expect(cortesiasDePaquete({ cortesias_cada: 10 }, 25)).toBe(2);
    expect(cortesiasDePaquete(null, 25)).toBe(0);
  });
  it("comisión: la propia, la del paquete o la de escuelas", () => {
    expect(comisionInstitucion({ tipo: "escuela", comision_por_lugar: null }, null, 40, 30)).toBe(1200);
    expect(comisionInstitucion({ tipo: "escuela", comision_por_lugar: 30 }, { comision: 40 }, 40, 10)).toBe(300);
    expect(comisionInstitucion({ tipo: "empresa", comision_por_lugar: null }, null, 40, 10)).toBe(0);
  });
  it("tope de cortesías", () => {
    expect(cortesiasLibres(60, 45)).toBe(15);
    expect(cortesiasLibres(60, 70)).toBe(0);
    expect(cortesiasLibres(null, 70)).toBeNull();
  });
  it("siguiente premio del vendedor", () => {
    const inc = [{ pagados: 20, premio: "VIP" }, { pagados: 10, premio: "1 cortesía" }];
    expect(siguientePremio(7, inc)).toEqual({ faltan: 3, premio: "1 cortesía" });
    expect(siguientePremio(12, inc)).toEqual({ faltan: 8, premio: "VIP" });
    expect(siguientePremio(20, inc)).toBeNull();
  });
});
