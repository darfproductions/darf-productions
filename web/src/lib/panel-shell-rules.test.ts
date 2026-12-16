import { describe, expect, it } from "vitest";
import { panelMenu, productionGroups, type PanelAccessData } from "./panel-nav";
import { areaAbierta, areasDeObra, empresaMenu, obraDeRuta } from "./panel-shell-rules";

const director: PanelAccessData = { isDirector: true, byProduction: {} };
const taquilla: PanelAccessData = { isDirector: false, byProduction: { sh: ["obra.ver", "ventas.ver", "ventas.operar", "reportes.ver"] } };
const base = "/panel/producciones/sh";

describe("áreas de la obra en el menú", () => {
  const areas = areasDeObra(base, productionGroups(director, "sh"), { boletos: 3, expedientes: 2 });
  it("cada pestaña es un área y Día de función sale aparte de Ventas", () => {
    expect(areas.map((a) => a.id)).toEqual(["resumen", "gente", "ensayos", "audiciones", "boletos", "dia", "publico", "mas"]);
    expect(areas.find((a) => a.id === "boletos")!.paginas.map((p) => p.id)).not.toContain("v-acceso");
    expect(areas.find((a) => a.id === "dia")!.paginas.map((p) => p.id)).toContain("puerta");
  });
  it("suma los pendientes por área", () => {
    expect(areas.find((a) => a.id === "boletos")!.n).toBe(3);
    expect(areas.find((a) => a.id === "gente")!.n).toBe(2);
  });
  it("las ligas son de la obra y el inicio es la raíz", () => {
    expect(areas[0].href).toBe(base);
    expect(areas.find((a) => a.id === "ensayos")!.href).toBe(`${base}/ensayos`);
  });
  it("marca el área y la página abiertas (la ruta más larga)", () => {
    expect(areaAbierta(areas, "")).toEqual({ area: "resumen", pagina: "resumen" });
    expect(areaAbierta(areas, "/boletos/taquilla")).toEqual({ area: "boletos", pagina: "v-ordenes" });
    expect(areaAbierta(areas, "/boletos/configuracion/paquetes")).toEqual({ area: "boletos", pagina: "v-config" });
    expect(areaAbierta(areas, "/expedientes/cuotas")).toEqual({ area: "gente", pagina: "cuotas" });
    expect(areaAbierta(areas, "/puerta")).toEqual({ area: "dia", pagina: "puerta" });
  });
  it("taquilla solo ve lo suyo", () => {
    const t = areasDeObra(base, productionGroups(taquilla, "sh"), {});
    expect(t.map((a) => a.id)).not.toContain("gente");
    expect(t.map((a) => a.id)).toContain("boletos");
  });
});

describe("obra en la dirección y menú de la empresa", () => {
  it("lee la obra de la ruta", () => {
    expect(obraDeRuta("/panel/producciones/sh/boletos")).toBe("sh");
    expect(obraDeRuta("/panel/producciones/nueva")).toBeNull();
    expect(obraDeRuta("/panel/personas")).toBeNull();
  });
  it("la empresa no repite Inicio y marca la sección abierta", () => {
    const m = empresaMenu(panelMenu(director), "/panel/honorarios/mes", false);
    expect(m.map((s) => s.id)).not.toContain("hoy");
    expect(m.find((s) => s.id === "honorarios")!.activa).toBe(true);
    expect(empresaMenu(panelMenu(director), "/panel/producciones/sh", true).find((s) => s.id === "obras")!.activa).toBe(false);
  });
});
