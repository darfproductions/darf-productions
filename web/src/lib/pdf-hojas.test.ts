import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { anchoTexto, hojasPdf, type DatosPdf } from "./pdf-hojas";
import { prepararLogos } from "./pdf-logos";
import type { BoletoFisico } from "./venta-fisica-rules";

const d: DatosPdf = {
  obra: "The Greatest Showman", inicia: "2026-12-12T19:00:00-06:00", lugar: "Teatro Ejemplo", puertas: "2026-12-12T18:15:00-06:00",
  colores: { fondo: "#120b1f", sup: "#1f1533", texto: "#ffffff", acento: "#d4a72c" },
  web: "darfproductions.com", ig: "@darfproductions", tt: "@darfproductions", wa: "55 1234 5678",
};

const boletos = (k: number): BoletoFisico[] => Array.from({ length: k }, (_, i) => ({
  id: `b${i}`, folio: `VF-${String(100000 + i)}`, qr: `qr-token-${i}`, estado: "apartado", precio: 450,
  zona: i % 2 ? "VIP" : "Preferente", seccion: "Centro", fila: "C", numero: i + 1, asiento: `C-${i + 1}`, orden: null,
}));

async function logos(bn: boolean) {
  const pub = path.join(__dirname, "../../public");
  return prepararLogos(readFileSync(path.join(pub, "marca/darf-horizontal-blanco.svg")), readFileSync(path.join(pub, "producciones/showman/logo.webp")), bn, d.colores.fondo);
}

const paginas = (pdf: Uint8Array) => (Buffer.from(pdf).toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;

describe("hojasPdf", () => {
  it("arma una página de frentes y una de reversos por hoja", async () => {
    const l = await logos(false);
    expect(paginas(hojasPdf({ boletos: boletos(20), n: 8, bn: false, d, logos: l }))).toBe(6);
    expect(paginas(hojasPdf({ boletos: boletos(20), n: 6, bn: false, d, logos: l }))).toBe(8);
    expect(paginas(hojasPdf({ boletos: boletos(1), n: 8, bn: true, d, logos: await logos(true) }))).toBe(2);
  });

  it("es un PDF válido que empieza y termina bien", async () => {
    const s = Buffer.from(hojasPdf({ boletos: boletos(3), n: 6, bn: false, d, logos: await logos(false) })).toString("latin1");
    expect(s.startsWith("%PDF-1.")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("mide el texto más ancho en negritas", () => {
    expect(anchoTexto("Preferente", 10, true)).toBeGreaterThan(anchoTexto("Preferente", 10));
    expect(anchoTexto("", 10)).toBe(0);
  });

  // Para revisar a ojo: VF_PDF_OUT=/ruta npx vitest run src/lib/pdf-hojas.test.ts
  it.runIf(!!process.env.VF_PDF_OUT)("escribe ejemplos", async () => {
    const out = process.env.VF_PDF_OUT!;
    mkdirSync(out, { recursive: true });
    for (const bn of [false, true]) for (const n of [6, 8] as const)
      writeFileSync(path.join(out, `ejemplo-${n}-${bn ? "bn" : "color"}.pdf`), hojasPdf({ boletos: boletos(20), n, bn, d, logos: await logos(bn) }));
  });
});
