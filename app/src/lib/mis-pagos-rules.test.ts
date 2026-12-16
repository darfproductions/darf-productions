import { describe, expect, it } from "vitest";
import type { MiPago } from "@/lib/mis-honorarios-rules";
import { cortar, misPendientes, misPiezas, piezasEmpresa } from "./mis-pagos-rules";

const base = { bruto: 0, partes: [], metodo: "transferencia" as const, recibido_at: null, no_llego_at: null, no_llego_nota: null, comprobante_path: null, folio: null };
const hoy = new Date(2026, 11, 16);

describe("mis pagos", () => {
  it("parte cada pago por obra, Casa DARF y DARF, y corta por mes, año y global", () => {
    const obras = new Map([
      ["creativa:sm", { production_id: "sm", nombre: "Showman" }],
      ["cierre:c1", { production_id: "fm", nombre: "La Familia Madrigal" }],
    ]);
    const hon: MiPago[] = [
      { ...base, tipo: "mes", id: "2026-12-01", titulo: "Diciembre", pago: 1500, bruto: 1500, pagado_at: "2026-12-05T10:00:00Z",
        partes: [{ bolsa: "creativa:sm", pct: 10, base: 10000, monto: 1000 }, { bolsa: "casa:otros", pct: 10, base: 5000, monto: 500 }] },
      { ...base, tipo: "cierre", id: "c1", titulo: "Cierre", pago: 1500, pagado_at: "2026-12-10T10:00:00Z" },
      { ...base, tipo: "mes", id: "2025-06-01", titulo: "Junio", pago: 300, bruto: 300, pagado_at: "2025-07-01T10:00:00Z",
        partes: [{ bolsa: "empresa", pct: 5, base: 6000, monto: 300 }] },
      { ...base, tipo: "mes", id: "2026-11-01", titulo: "Noviembre", pago: 999, pagado_at: null },
    ];
    const nomina = [
      { monto: 2000, fecha: "2026-12-01", pagado: true, empresa: "productions" },
      { monto: 800, fecha: "2026-03-15", pagado: true, empresa: "academy" },
      { monto: 700, fecha: "2026-12-30", pagado: false, empresa: "productions" },
    ];
    const d = cortar(misPiezas(hon, obras, nomina), hoy);
    expect(d.mes.lineas.map((l) => [l.nombre, l.monto])).toEqual([["DARF", 2000], ["La Familia Madrigal", 1500], ["Showman", 1000], ["Casa DARF", 500]]);
    expect(d.mes.total).toBe(5000);
    expect(d.anio.total).toBe(5800);
    expect(d.global.total).toBe(6100);
    expect(d.global.lineas.find((l) => l.clave === "darf")!.monto).toBe(2300);
    expect(misPendientes(hon, nomina)).toEqual({ pendiente: 1699, porConfirmar: 0 });
  });

  it("un mes sin desglose cuenta como DARF; el efectivo sin confirmar no cuenta", () => {
    const hon: MiPago[] = [
      { ...base, tipo: "mes", id: "2026-12-01", titulo: "Dic", pago: 400, partes: null as unknown as [], pagado_at: "2026-12-02T00:00:00Z" },
      { ...base, tipo: "mes", id: "2026-12-01", titulo: "Dic", pago: 100, metodo: "efectivo", pagado_at: "2026-12-02T00:00:00Z" },
    ];
    const d = cortar(misPiezas(hon, new Map(), []), hoy);
    expect(d.mes.lineas).toEqual([{ clave: "darf", nombre: "DARF", monto: 400 }]);
    expect(misPendientes(hon, []).porConfirmar).toBe(100);
  });

  it("DARF: lo pagado por concepto y por persona", () => {
    const { porConcepto, porPersona } = piezasEmpresa([
      { nombre: "Ana", concepto: "honorarios", monto: 1000, fecha: "2026-12-01" },
      { nombre: "Ana", concepto: "nomina", empresa: "productions", monto: 500, fecha: "2026-12-03" },
      { nombre: "Luis", concepto: "nomina", empresa: "academy", monto: 700, fecha: "2026-01-03" },
      { nombre: "Eva", concepto: "honorarios", monto: 50, fecha: null },
    ]);
    expect(cortar(porConcepto, hoy).anio.total).toBe(2200);
    expect(cortar(porPersona, hoy).mes.lineas).toEqual([{ clave: "Ana", nombre: "Ana", monto: 1500 }]);
  });
});
