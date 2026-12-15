import { describe, expect, it } from "vitest";
import { filtroValido, listasDirectorio, unirDirectorio, type CuentaUsuario, type FichaPersona } from "./directory-rules";

const fichas: FichaPersona[] = [
  { id: "p1", profile_id: "u1", nombre: "Ána López", email: "ana@x.mx", obras: ["Showman"], creditos: 2 },
  { id: "p2", profile_id: null, nombre: "Beto Ruiz", email: null, obras: ["MM"], creditos: 1 },
];
const cuentas: CuentaUsuario[] = [
  { id: "u1", email: "ana@x.mx", nombre: "Ana", rol: "staff" },
  { id: "u2", email: "carla@x.mx", nombre: null, rol: "fan" },
  { id: "u3", email: "dir@x.mx", nombre: "Dir", rol: "admin" },
];

describe("directorio de personas", () => {
  it("une ficha y cuenta en una sola fila y agrega cuentas sin ficha", () => {
    const f = unirDirectorio(fichas, cuentas);
    expect(f.map((x) => x.nombre)).toEqual(["Ána López", "Beto Ruiz", "carla", "Dir"]);
    expect(f[0]).toMatchObject({ userId: "u1", rol: "staff", fichaHref: "/panel/talento/u1" });
    expect(f[1]).toMatchObject({ userId: null, fichaHref: "/panel/talento/p/p2" });
    expect(f[2]).toMatchObject({ personId: null, rol: "fan", fichaHref: "/panel/talento/u2" });
  });
  it("filtros", () => {
    expect(unirDirectorio(fichas, cuentas, "elenco").map((x) => x.key)).toEqual(["p:p1", "p:p2"]);
    // Casa DARF y admin: el admin y quien tiene puesto de Casa DARF (staff ya no cuenta).
    expect(unirDirectorio(fichas, cuentas, "equipo").map((x) => x.key)).toEqual(["u:u3"]);
    const conCasa = unirDirectorio(fichas, cuentas, "equipo", { u2: ["Comunicación y Marketing"] });
    expect(conCasa.map((x) => x.key)).toEqual(["u:u2", "u:u3"]);
    expect(conCasa[0].casa).toEqual(["Comunicación y Marketing"]);
    expect(unirDirectorio(fichas, cuentas, "sin-cuenta").map((x) => x.key)).toEqual(["p:p2"]);
    // 0111: cuentas vacías (solo cuentas sin ficha que la base marcó como vacías).
    const vacias = unirDirectorio(fichas, cuentas, "vacias", {}, new Set(["u2", "u1"]));
    expect(vacias.map((x) => x.key)).toEqual(["u:u2"]);
    expect(vacias[0].vacia).toBe(true);
    expect(filtroValido("vacias")).toBe("vacias");
    expect(filtroValido("x")).toBe("todos");
    expect(filtroValido("equipo")).toBe("equipo");
  });
  it("reparte en listas: casa, empresa, equipo, elenco y demás cuentas", () => {
    const fx: FichaPersona[] = [
      { id: "p1", profile_id: "u1", nombre: "Ana", email: null, obras: ["Showman"], creditos: 2, elenco: true, equipo: true },
      { id: "p2", profile_id: null, nombre: "Beto", email: null, obras: ["MM"], creditos: 1, elenco: true },
    ];
    const cx: CuentaUsuario[] = [
      { id: "u1", email: "ana@x.mx", nombre: "Ana", rol: "fan" },
      { id: "u2", email: "carla@x.mx", nombre: "Carla", rol: "fan" },
      { id: "u3", email: "dir@x.mx", nombre: "Dir", rol: "admin" },
      { id: "u4", email: "eva@x.mx", nombre: "Eva", rol: "fan" },
      { id: "u5", email: "staff@x.mx", nombre: "Staff", rol: "fan" },
    ];
    const filas = unirDirectorio(fx, cx, "todos", { u3: ["Director"] }, new Set(), new Set(["u5"]));
    const l = listasDirectorio(filas, new Set(["u4"]));
    const k = (xs: { key: string }[]) => xs.map((x) => x.key);
    expect(k(l.casa)).toEqual(["u:u3"]);
    expect(k(l.empresa)).toEqual(["u:u4"]);
    expect(k(l.equipo)).toEqual(["p:p1", "u:u5"]);
    expect(k(l.elenco)).toEqual(["p:p1", "p:p2"]);
    expect(k(l.cuentas)).toEqual(["u:u2"]);
  });

  it("0185: el equipo sin obra vigente pasa a inactivos y no a Demás cuentas; si vuelve a una obra, regresa", () => {
    const fx: FichaPersona[] = [
      { id: "p1", profile_id: "u1", nombre: "Ana", email: null, obras: ["HSM"], creditos: 1, equipo: true },
      { id: "p2", profile_id: "u2", nombre: "Beto", email: null, obras: ["Showman"], creditos: 1, equipo: true },
      { id: "p3", profile_id: "u3", nombre: "Caro", email: null, obras: ["MM"], creditos: 1, equipo: true },
    ];
    const cx: CuentaUsuario[] = [{ id: "u4", email: "staff@x.mx", nombre: "Staff", rol: "fan" }];
    const filas = unirDirectorio(fx, cx, "todos", { u3: ["Finanzas"] }, new Set(), new Set(["u4"]));
    const k = (xs: { key: string }[]) => xs.map((x) => x.key);
    const l = listasDirectorio(filas, new Set(), { personas: new Set(["p2"]), cuentas: new Set() });
    expect(k(l.equipo)).toEqual(["p:p2"]);
    // Caro está en Casa DARF: no es ex trabajadora aunque su obra concluyó (sale en Casa DARF, no en el equipo).
    expect(k(l.inactivos)).toEqual(["p:p1", "u:u4"]);
    expect(k(l.cuentas)).toEqual([]);
    const otra = listasDirectorio(filas, new Set(), { personas: new Set(["p1", "p2"]), cuentas: new Set(["u4"]) });
    expect(k(otra.inactivos)).toEqual([]);
    expect(k(otra.equipo)).toEqual(["p:p1", "p:p2", "u:u4"]);
  });
});
