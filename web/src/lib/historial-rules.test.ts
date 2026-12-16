import { describe, expect, it } from "vitest";
import { leerPila, MAX_PILA, paginaAnterior, registrarCarga, registrarNavegacion, soloRuta } from "./historial-rules";

describe("historial del sitio", () => {
  it("soloRuta quita consulta, ancla y diagonal final", () => {
    expect(soloRuta("/cuenta?x=1#o-1")).toBe("/cuenta");
    expect(soloRuta("/panel/")).toBe("/panel");
    expect(soloRuta("/")).toBe("/");
  });

  it("apila al avanzar y desapila al regresar", () => {
    let p = registrarCarga([], "/", "navigate", false);
    p = registrarNavegacion(p, "/cuenta");
    p = registrarNavegacion(p, "/cuenta/nomina");
    expect(paginaAnterior(p, "/cuenta/nomina")).toBe("/cuenta");
    p = registrarNavegacion(p, "/cuenta"); // atrás
    expect(p).toEqual(["/", "/cuenta"]);
    expect(paginaAnterior(p, "/cuenta")).toBe("/");
    p = registrarNavegacion(p, "/"); // atrás otra vez
    expect(paginaAnterior(p, "/")).toBeNull(); // ya no hay: no se sale del sitio
  });

  it("la misma ruta (otro mes, otra pestaña) no apila", () => {
    const p = registrarNavegacion(["/", "/panel/nomina"], "/panel/nomina");
    expect(p).toEqual(["/", "/panel/nomina"]);
  });

  it("entrar desde fuera empieza de cero", () => {
    const p = registrarCarga(["/", "/cuenta"], "/cuenta/nomina", "navigate", false);
    expect(p).toEqual(["/cuenta/nomina"]);
    expect(paginaAnterior(p, "/cuenta/nomina")).toBeNull();
  });

  it("una liga normal del mismo sitio sí apila", () => {
    expect(registrarCarga(["/", "/cuenta"], "/cuenta/nomina", "navigate", true)).toEqual(["/", "/cuenta", "/cuenta/nomina"]);
  });

  it("recargar o usar atrás del navegador respeta la pila", () => {
    expect(registrarCarga(["/", "/cuenta"], "/cuenta", "reload", false)).toEqual(["/", "/cuenta"]);
    expect(registrarCarga(["/", "/cuenta", "/cuenta/nomina"], "/cuenta", "back_forward", true)).toEqual(["/", "/cuenta"]);
  });

  it("si la pila no registró la página actual, no adivina", () => {
    expect(paginaAnterior(["/", "/cuenta"], "/cuenta/nomina")).toBeNull();
  });

  it("no crece sin límite y tolera basura guardada", () => {
    let p: string[] = [];
    for (let i = 0; i < MAX_PILA + 10; i++) p = registrarNavegacion(p, `/p${i}`);
    expect(p.length).toBe(MAX_PILA);
    expect(leerPila("no es json")).toEqual([]);
    expect(leerPila('{"a":1}')).toEqual([]);
    expect(leerPila('["/", 3, "/cuenta"]')).toEqual(["/", "/cuenta"]);
  });
});
