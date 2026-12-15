import { describe, expect, it, vi } from "vitest";
vi.mock("~/lib/archivos", () => ({ guardarPdf: vi.fn() }));
import { reciboHonorariosPdf } from "~/lib/recibo-honorarios";

describe("recibo de honorarios", () => {
  it("arma un PDF con folio y acentos", () => {
    const b = reciboHonorariosPdf({ folio: "H-0112", nombre: "Ana Núñez", concepto: "Honorarios de noviembre de 2026", pagado_at: "2026-11-10T18:00:00Z", pago: 3240, bruto: 3247.5, partes: [] });
    const t = new TextDecoder("latin1").decode(b);
    expect(t.startsWith("%PDF")).toBe(true);
    expect(t).toContain("H-0112");
  });
});
