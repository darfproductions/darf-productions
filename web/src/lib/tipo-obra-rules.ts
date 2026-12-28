// Tipos de producción (0139, fase 4 del panel): un campo que enciende y apaga pestañas y textos de la obra.
// Funciones puras: tipo-obra-rules.test.ts. Nada se borra: lo que no aplica se ve en "Más", marcado.

export type TipoObra = "profesional" | "showcase" | "taller" | "escuela";
export const TIPOS_OBRA: { id: TipoObra; label: string; que: string }[] = [
  { id: "profesional", label: "Profesional", que: "Boletería completa, audiciones con callback, contratos y comisiones." },
  { id: "showcase", label: "Showcase", que: "Una muestra corta: página pública y boletería ligera, sin ensayos largos ni expedientes." },
  { id: "taller", label: "Taller", que: "Cuotas y adeudos, asistencia, evaluaciones y audiciones; boletería sin comisiones." },
  { id: "escuela", label: "Escuela", que: "Evaluaciones y boletas, asistencia, materiales y avisos. Los boletos los puede vender DARF o repartir la escuela." },
];
export const TIPO_LABEL: Record<TipoObra, string> = Object.fromEntries(TIPOS_OBRA.map((t) => [t.id, t.label])) as Record<TipoObra, string>;

export type ObraTipo = { tipo?: string | null; con_boleteria?: boolean | null; secciones_extra?: string[] | null };

/** Tipo válido (lo que venga raro de la base se toma como profesional). */
export function tipoDe(o: ObraTipo | null | undefined): TipoObra {
  const t = o?.tipo;
  return t === "showcase" || t === "taller" || t === "escuela" ? t : "profesional";
}

/** ¿La obra vende boletos por DARF? (apagado solo si alguien lo apagó) */
export function conBoleteria(o: ObraTipo | null | undefined): boolean {
  return o?.con_boleteria !== false;
}

/** Al elegir un tipo nuevo: la escuela empieza sin boletería; los demás, con. */
export function boleteriaPorDefecto(tipo: TipoObra): boolean {
  return tipo !== "escuela";
}

/** Páginas de boletería (se apagan todas juntas con con_boleteria). */
export const PAGINAS_BOLETERIA = ["funciones", "mapa", "beneficios", "preventa", "descuentos", "boletos", "taquilla", "venta-fisica", "vendedores", "corte", "hoy", "puerta", "entregas",
  // 0173: las secciones nuevas de Ventas.
  "resumen-venta", "cobranza", "lugares", "dinero", "instituciones", "cortesias", "vip", "plan", "paquetes", "mensajes"];

// Qué página de la obra NO aplica a cada tipo (ids de panel-nav). Lo demás se ve igual que siempre.
const NO_APLICA: Record<TipoObra, string[]> = {
  profesional: ["cuotas", "adeudos", "evaluaciones"],
  showcase: ["ensayos", "comunicados", "materiales", "preguntas", "expedientes", "cuotas", "adeudos", "cobros", "solicitudes", "evaluaciones", "audiciones", "fanzone", "fotos", "vendedores", "preventa", "beneficios"],
  taller: ["vendedores"],
  escuela: ["cuotas", "adeudos", "fanzone", "fotos", "vendedores", "preventa", "beneficios"],
};

/** Nombre de cada página que puede no aplicar (para encenderla en la ficha). */
export const NOMBRE_PAGINA: Record<string, string> = {
  cuotas: "Cuotas y recaudación", adeudos: "Adeudos", cobros: "Cobros extra", evaluaciones: "Evaluaciones", ensayos: "Ensayos", comunicados: "Comunicados",
  materiales: "Materiales", preguntas: "Preguntas frecuentes", expedientes: "Expedientes", solicitudes: "Solicitudes",
  audiciones: "Audiciones", fanzone: "Fan Zone", fotos: "Fotos", vendedores: "Vendedores", preventa: "Preventa privada", beneficios: "Beneficios",
};

/** 0155: páginas que el tipo manda a "No aplica" y que se pueden encender para una obra. */
export function paginasDelTipo(tipo: TipoObra): string[] {
  return NO_APLICA[tipo];
}

/** 0155: las secciones encendidas, limpias (solo las que el tipo apaga, sin repetir). */
export function limpiarExtras(tipo: TipoObra, extras: Iterable<string>): string[] {
  const validas = new Set(NO_APLICA[tipo]);
  return [...new Set([...extras].filter((x) => validas.has(x)))];
}

/** Ids de página que no aplican a la obra (por su tipo y si vende boletos). 0155: menos las que se encendieron. */
export function paginasNoAplican(o: ObraTipo | null | undefined): Set<string> {
  const extra = new Set(o?.secciones_extra ?? []);
  const out = new Set(NO_APLICA[tipoDe(o)].filter((x) => !extra.has(x)));
  if (!conBoleteria(o)) for (const p of PAGINAS_BOLETERIA) out.add(p);
  return out;
}

/** Texto corto para el encabezado de la obra ("Escuela · sin boletería"). */
export function etiquetaTipo(o: ObraTipo | null | undefined): string {
  return `${TIPO_LABEL[tipoDe(o)]}${conBoleteria(o) ? "" : " · sin boletería"}`;
}
