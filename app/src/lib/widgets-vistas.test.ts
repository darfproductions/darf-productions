import { describe, expect, it } from "vitest";
import { vistasCalendario } from "~/lib/widgets-vistas";
import type { EventoCal } from "~/lib/calendario";

const en = (h: number) => new Date(Date.now() + h * 3600e3).toISOString();
const ev = (uid: string, tipo: EventoCal["tipo"], h: number, extra: Partial<EventoCal> = {}): EventoCal =>
  ({ uid, tipo, titulo: `${tipo} ${uid}`, inicia: en(h), termina: null, lugar: "Teatro", detalle: null, ruta: "/cuenta/produccion/showman", ...extra });

describe("vistasCalendario", () => {
  it("arma lo que sigue, el siguiente show y el próximo llamado", () => {
    const v = vistasCalendario([
      ev("ensayo-a", "ensayo", 48, { detalle: "Traer vestuario completo\nY agua" }),
      ev("funcion-b", "funcion", 24 * 10),
      ev("junta-c", "junta", 72),
      ev("ensayo-viejo", "ensayo", -48),
    ], true);
    expect(v.agenda?.filas.length).toBe(3);
    expect(v.agenda?.filas[0].l).toBe("/mi-obra/showman");
    expect(v.show?.unidad).toBe("días");
    expect(v.llamado?.filas.some((f) => f.t === "Qué traer: Traer vestuario completo")).toBe(true);
    expect(v.llamado?.filas.some((f) => f.t === "Ya confirmaste: Voy")).toBe(true);
  });
  it("mi siguiente show aparece aunque falten más de 30 días (la agenda no)", () => {
    const v = vistasCalendario([ev("funcion-lejos", "funcion", 24 * 37)], null);
    expect(v.show?.numero).toBe("37");
    expect(v.agenda).toBeNull();
  });
  it("sin eventos, todo vacío", () => {
    const v = vistasCalendario([], null);
    expect(v.agenda).toBeNull();
    expect(v.show).toBeNull();
    expect(v.llamado).toBeNull();
  });
});
