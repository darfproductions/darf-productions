import { describe, expect, it } from "vitest";
import { textoVenta } from "./venta-texto";

describe("textoVenta", () => {
  it("en híbrido nunca habla de boletos ni de comprar", () => {
    const t = textoVenta("hibrido");
    expect(t.boton).toBe("Aparta tu lugar");
    expect(Object.values(t).join(" ").toLowerCase()).not.toMatch(/boleto|compr/);
  });
  it("por la página compra boletos (también cuando la obra no dice su modo)", () => {
    expect(textoVenta("web").boton).toBe("Comprar boletos");
    expect(textoVenta(null).boton).toBe("Comprar boletos");
  });
  it("por WhatsApp pide informes", () => {
    expect(textoVenta("whatsapp").boton).toMatch(/WhatsApp/);
  });
});
