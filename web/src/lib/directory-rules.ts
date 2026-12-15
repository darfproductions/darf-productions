// Directorio de Personas (Bloque 2): une Talento (fichas de persona, 0042) y Usuarios (cuentas, 0031)
// en una sola lista. Funciones puras: directory-rules.test.ts.

export type FichaPersona = { id: string; profile_id: string | null; nombre: string; email: string | null; obras: string[]; creditos: number; equipo?: boolean; elenco?: boolean };
export type CuentaUsuario = { id: string; email: string; nombre: string | null; rol: "fan" | "staff" | "admin" };

export type FiltroDirectorio = "todos" | "elenco" | "equipo" | "sin-cuenta" | "vacias";
export const FILTROS: { id: FiltroDirectorio; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "elenco", label: "Con obras en DARF" },
  { id: "equipo", label: "Casa DARF y admin" },
  { id: "sin-cuenta", label: "Sin cuenta" },
  // 0111: cuentas sin ficha, obras, compras ni registros (solo el admin las ve y las puede borrar).
  { id: "vacias", label: "Cuentas vacías" },
];

export type FilaDirectorio = {
  key: string;
  nombre: string;
  email: string | null;
  personId: string | null;
  userId: string | null;
  rol: CuentaUsuario["rol"] | null;
  /** Puestos de Casa DARF (0102) de su cuenta. */
  casa: string[];
  obras: string[];
  creditos: number;
  fichaHref: string;
  /** Cuenta vacía que se puede borrar (0111). */
  vacia: boolean;
  /** 0176: créditos de equipo (creativo, producción, crew, técnico) o acceso a una obra con puesto de equipo. */
  equipo: boolean;
  /** 0176: créditos de reparto o ensamble. */
  elenco: boolean;
};

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function filtroValido(v: unknown): FiltroDirectorio {
  return FILTROS.some((f) => f.id === v) ? (v as FiltroDirectorio) : "todos";
}

/** Una fila por persona: la ficha y su cuenta juntas; las cuentas sin ficha también aparecen.
 *  `casa`: puestos de Casa DARF por cuenta (solo los ve el admin). `vacias`: cuentas que se pueden borrar. */
export function unirDirectorio(fichas: FichaPersona[], cuentas: CuentaUsuario[], filtro: FiltroDirectorio = "todos", casa: Record<string, string[]> = {}, vacias: Set<string> = new Set(), equipos: Set<string> = new Set()): FilaDirectorio[] {
  const porCuenta = new Map(cuentas.map((c) => [c.id, c]));
  const usadas = new Set<string>();
  const filas: FilaDirectorio[] = fichas.map((f) => {
    const c = f.profile_id ? porCuenta.get(f.profile_id) : undefined;
    if (f.profile_id) usadas.add(f.profile_id);
    return {
      key: `p:${f.id}`,
      nombre: f.nombre,
      email: f.email ?? c?.email ?? null,
      personId: f.id,
      userId: f.profile_id,
      rol: c?.rol ?? null,
      casa: f.profile_id ? casa[f.profile_id] ?? [] : [],
      obras: f.obras,
      creditos: f.creditos,
      fichaHref: f.profile_id ? `/panel/talento/${f.profile_id}` : `/panel/talento/p/${f.id}`,
      vacia: false,
      equipo: !!f.equipo || (!!f.profile_id && equipos.has(f.profile_id)),
      elenco: !!f.elenco,
    };
  });
  for (const c of cuentas) {
    if (usadas.has(c.id)) continue;
    filas.push({
      key: `u:${c.id}`,
      nombre: c.nombre?.trim() || c.email.split("@")[0],
      email: c.email,
      personId: null,
      userId: c.id,
      rol: c.rol,
      casa: casa[c.id] ?? [],
      obras: [],
      creditos: 0,
      fichaHref: `/panel/talento/${c.id}`,
      vacia: vacias.has(c.id),
      equipo: equipos.has(c.id),
      elenco: false,
    });
  }
  return filas
    .filter((f) => {
      if (filtro === "elenco") return f.creditos > 0 || f.obras.length > 0;
      if (filtro === "equipo") return f.rol === "admin" || f.casa.length > 0;
      if (filtro === "sin-cuenta") return !f.userId;
      if (filtro === "vacias") return f.vacia;
      return true;
    })
    .sort((a, b) => norm(a.nombre).localeCompare(norm(b.nombre)));
}

export type ListaDirectorio = "casa" | "empresa" | "equipo" | "elenco" | "inactivos" | "cuentas";
export const LISTAS: { id: ListaDirectorio; titulo: string; ayuda: string }[] = [
  { id: "casa", titulo: "Casa DARF", ayuda: "Quienes tienen un puesto en Casa DARF. Los ve toda la empresa." },
  { id: "empresa", titulo: "Empleados de DARF", ayuda: "Personal de DARF Productions y DARF Academy (no de una obra). Se dan de alta en Empleados y nómina." },
  { id: "equipo", titulo: "Producción, staff y maestros", ayuda: "Quienes hoy están en el equipo de una obra o taller vigente: creativos, producción, crew, técnicos y quien tiene un puesto." },
  { id: "elenco", titulo: "Elenco", ayuda: "Quienes hoy están en el reparto o ensamble de una obra o taller vigente." },
  { id: "inactivos", titulo: "Inactivos", ayuda: "Estuvieron en alguna obra pero ahora no están en nada. Sus créditos se conservan; si entran a una obra nueva, salen solos en su lista." },
  { id: "cuentas", titulo: "Demás cuentas", ayuda: "Todas las demás cuentas: público, compradores de boletos y registros." },
];

/** Lo que cada quien hace hoy en obras vigentes (0185), por ficha y por cuenta. */
export type Activos = { equipo: { personas: Set<string>; cuentas: Set<string> }; elenco: { personas: Set<string>; cuentas: Set<string> } };

/** Arma `Activos` con lo que regresa directorio_activos. */
export function armarActivos(xs: { person_id: string | null; user_id: string | null; tipo: string }[]): Activos {
  const r: Activos = { equipo: { personas: new Set(), cuentas: new Set() }, elenco: { personas: new Set(), cuentas: new Set() } };
  for (const x of xs) {
    const g = x.tipo === "elenco" ? r.elenco : r.equipo;
    if (x.person_id) g.personas.add(x.person_id);
    if (x.user_id) g.cuentas.add(x.user_id);
  }
  return r;
}

/** Reparte el directorio en listas. 0185: cada quien sale en la lista de lo que hace HOY en obras vigentes (si hace
 *  dos cosas, en las dos). Quien estuvo en obras pero hoy no está en nada (ni Casa DARF ni empleado) va a "Inactivos".
 *  "Demás cuentas": quienes nunca han estado en una obra. Sin `activos` (si falla la consulta) se usa el historial. */
export function listasDirectorio(filas: FilaDirectorio[], empleados: Set<string> = new Set(), activos?: Activos): Record<ListaDirectorio, FilaDirectorio[]> {
  const r: Record<ListaDirectorio, FilaDirectorio[]> = { casa: [], empresa: [], equipo: [], elenco: [], inactivos: [], cuentas: [] };
  const en = (g: Activos["equipo"], f: FilaDirectorio) => (!!f.personId && g.personas.has(f.personId)) || (!!f.userId && g.cuentas.has(f.userId));
  for (const f of filas) {
    const enCasa = f.casa.length > 0;
    const enEmpresa = !!f.userId && empleados.has(f.userId);
    const equipoHoy = activos ? en(activos.equipo, f) : f.equipo;
    const elencoHoy = activos ? en(activos.elenco, f) : f.elenco;
    const historial = f.equipo || f.elenco;
    if (enCasa) r.casa.push(f);
    if (enEmpresa) r.empresa.push(f);
    if (equipoHoy) r.equipo.push(f);
    if (elencoHoy) r.elenco.push(f);
    const algoHoy = enCasa || enEmpresa || equipoHoy || elencoHoy;
    if (!algoHoy && historial) r.inactivos.push(f);
    if (!algoHoy && !historial) r.cuentas.push(f);
  }
  return r;
}
