import { describe, expect, it } from "vitest";
import { armarActivos, filtroValido, listasDirectorio, unirDirectorio, type CuentaUsuario, type FichaPersona } from "./directory-rules";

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

  it("0185: cada quien sale en lo que hace hoy; inactivos son quienes hoy no están en nada", () => {
    const fx: FichaPersona[] = [
      // Adri: fue elenco en MM (concluida) y hoy es equipo de Showman.
      { id: "p1", profile_id: "u1", nombre: "Adri", email: null, obras: ["MM", "Showman"], creditos: 2, elenco: true, equipo: true },
      // Beto: fue elenco en MM y hoy no está en nada.
      { id: "p2", profile_id: null, nombre: "Beto", email: null, obras: ["MM"], creditos: 1, elenco: true },
      // Caro: staff en una obra y elenco en otra, las dos vigentes.
      { id: "p3", profile_id: "u3", nombre: "Caro", email: null, obras: ["A", "B"], creditos: 2, elenco: true, equipo: true },
      // Dani: fue equipo, hoy en Casa DARF.
      { id: "p4", profile_id: "u4", nombre: "Dani", email: null, obras: ["HSM"], creditos: 1, equipo: true },
    ];
    const cx: CuentaUsuario[] = [{ id: "u5", email: "eva@x.mx", nombre: "Eva", rol: "fan" }];
    const filas = unirDirectorio(fx, cx, "todos", { u4: ["Finanzas"] });
    const activos = armarActivos([
      { person_id: "p1", user_id: "u1", tipo: "equipo" },
      { person_id: "p3", user_id: "u3", tipo: "equipo" },
      { person_id: "p3", user_id: "u3", tipo: "elenco" },
    ]);
    const k = (xs: { key: string }[]) => xs.map((x) => x.key);
    const l = listasDirectorio(filas, new Set(), activos);
    expect(k(l.equipo)).toEqual(["p:p1", "p:p3"]);
    expect(k(l.elenco)).toEqual(["p:p3"]);
    expect(k(l.casa)).toEqual(["p:p4"]);
    expect(k(l.inactivos)).toEqual(["p:p2"]);
    expect(k(l.cuentas)).toEqual(["u:u5"]);
    // Beto entra a una obra nueva como elenco: sale solo en elenco.
    const otra = listasDirectorio(filas, new Set(), armarActivos([{ person_id: "p2", user_id: null, tipo: "elenco" }]));
    expect(k(otra.elenco)).toEqual(["p:p2"]);
    expect(k(otra.inactivos)).toEqual(["p:p1", "p:p3"]);
  });
});
