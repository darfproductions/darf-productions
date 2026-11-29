import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { hojasPdf, prepararLogos, type DatosHojas } from "./hojas-boletos";
import type { BoletoFisico } from "./venta-fisica-rules";

const d: DatosHojas = {
  obra: "The Greatest Showman", inicia: "2026-12-12T19:00:00-06:00", lugar: "Teatro Ejemplo", puertas: "2026-12-12T18:15:00-06:00",
  colores: { fondo: "#120b1f", sup: "#1f1533", texto: "#ffffff", acento: "#d4a72c" },
  web: "darfproductions.com", ig: "@darfproductions", tt: "@darfproductions", wa: "55 1234 5678",
};

const boletos = (k: number): BoletoFisico[] => Array.from({ length: k }, (_, i) => ({
  id: `b${i}`, folio: `VF-${String(100000 + i)}`, qr: `qr-token-${i}`, estado: "apartado", precio: 450,
  zona: i % 2 ? "VIP" : "Preferente", seccion: "Centro", fila: "C", numero: i + 1, asiento: `C-${i + 1}`, orden: null,
}));

const pub = path.join(__dirname, "../../public");
const logos = (bn: boolean) => prepararLogos(readFileSync(path.join(pub, "marca/darf-horizontal-blanco.svg"), "utf8"),
  readFileSync(path.join(pub, "producciones/showman/logo.webp")), bn);

const paginas = (pdf: Uint8Array) => (Buffer.from(pdf).toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;

describe("hojasPdf", () => {
  it("arma una página de frentes y una de reversos por hoja", async () => {
    const pdf = await hojasPdf({ boletos: boletos(9), n: 8, bn: false, d, logos: await logos(false) });
    expect(paginas(pdf)).toBe(4);
    const s = Buffer.from(pdf).toString("latin1");
    expect(s.startsWith("%PDF-1.")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(paginas(await hojasPdf({ boletos: boletos(1), n: 6, bn: true, d, logos: await logos(true) }))).toBe(2);
  }, 60_000);

  it("en blanco y negro el logo de DARF va en negro", async () => {
    const [r, g, b, a] = (await sharp(Buffer.from((await logos(true)).darf.split(",")[1], "base64")).stats()).channels;
    expect([r.max, g.max, b.max]).toEqual([0, 0, 0]); // todo lo que se ve es negro puro
    expect([a.min, a.max]).toEqual([0, 255]); // sobre transparente
  });

  // Para revisar a ojo: VF_PDF_OUT=/ruta npx vitest run src/lib/hojas-boletos.test.ts
  it.runIf(!!process.env.VF_PDF_OUT)("escribe ejemplos", async () => {
    const out = process.env.VF_PDF_OUT!;
    mkdirSync(out, { recursive: true });
    for (const bn of [false, true]) for (const n of [6, 8] as const) {
      const t = Date.now();
      writeFileSync(path.join(out, `ejemplo-${n}-${bn ? "bn" : "color"}.pdf`), await hojasPdf({ boletos: boletos(n === 8 ? 16 : 12), n, bn, d, logos: await logos(bn) }));
      console.log(n, bn, Date.now() - t, "ms");
    }
  }, 120_000);
});
