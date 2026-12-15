import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { mensajeError } from "@/lib/errores";
import { MEDIDAS_VESTUARIO } from "@/lib/medidas";
import { edad, GENEROS, type PersonFile } from "@/lib/member-rules";
import {
  listaFalta, textoAmbito, textoVigencia, TIPOS_IDENTIFICACION, vigencia, type PasoClave, type Vigencia,
} from "@/lib/requisitos-rules";
import { Icono } from "~/componentes/Icono";
import { useHojaLegal } from "~/componentes/Legal";
import { leerIdentificacion, leerMisContratos, leerMisRequisitos, subirIdentificacion } from "~/lib/requisitos";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";
import { abrir, useCarga } from "~/lib/usar";
import { Marco } from "~/pantallas/CuentaSecciones";

// Requisitos al entrar a un taller u obra (0174), como /cuenta/requisitos, /cuenta/expediente y Mis contratos en la web.
// A todos: correo, WhatsApp y el expediente completo (con tutor si es menor). Al equipo, además: identificación oficial
// y datos de pago. La base calcula qué falta (mis_requisitos); la app solo lo muestra y deja llenarlo aquí mismo.

const LISTO = { fondo: "#14532d", texto: "#bbf7d0" };

// ── Antes de empezar ───────────────────────────────────────────────────────────────────────────────────────────────
export function Requisitos() {
  const navegar = useNavigate();
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? "";
  const [version, setVersion] = useState(0);
  const { datos, cargando } = useCarga(async () => {
    const [r, ident] = await Promise.all([leerMisRequisitos(), leerIdentificacion()]);
    return { r, ident };
  }, [version]);
  const [tipo, setTipo] = useState("ine");
  const [subiendo, setSubiendo] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  useEffect(() => { if (datos?.ident.tipo) setTipo(datos.ident.tipo); }, [datos?.ident.tipo]);

  const r = datos?.r ?? null;
  const ident = datos?.ident;
  const pidenIdent = !!r?.pasos.some((p) => p.clave === "identificacion");

  const ir = (clave: PasoClave) => {
    if (clave === "cuenta") navegar("/cuenta/perfil");
    else if (clave === "expediente") navegar("/cuenta/expediente");
    else if (clave === "pago") navegar("/cuenta/honorarios");
    else document.getElementById("identificacion")?.scrollIntoView({ behavior: "smooth" });
  };

  const subir = async (archivo?: File) => {
    if (!archivo || !uid) return;
    setSubiendo(true); setMsg(null);
    try {
      const e = await subirIdentificacion(uid, tipo, archivo);
      setMsg(e ? { ok: false, t: mensajeError({ message: e }) } : { ok: true, t: "Identificación guardada." });
      if (!e) setVersion((v) => v + 1);
    } finally { setSubiendo(false); }
  };

  return (
    <Marco titulo="Antes de empezar" intro="Lo que necesitamos de ti para formar parte de un taller u obra de DARF. Lo llenas una vez y sirve para todas.">
      {cargando && !datos && <div className="esqueleto" style={{ height: 220 }} />}
      {datos && !r && (
        <div className="tarjeta" style={{ padding: 18 }}><p className="suave" style={{ margin: 0 }}>Cuando entres a un taller u obra, aquí te diremos qué necesitamos de ti.</p></div>
      )}
      {r && (
        <>
          {r.completo
            ? <p className="aviso" style={{ margin: 0, fontWeight: 700, color: "#22c55e" }}>Tienes todo listo.</p>
            : <p className="suave" style={{ margin: 0, fontSize: 14 }}>{r.equipo ? "Como parte del equipo" : "Para empezar"} necesitamos estos datos. Completa cada paso.</p>}
          <div className="tarjeta lista">
            {r.pasos.map((p, i) => (
              <button key={p.clave} className="fila" onClick={() => !p.completo && ir(p.clave)} style={{ cursor: p.completo ? "default" : "pointer" }}>
                <span style={{ width: 34, height: 34, borderRadius: 17, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 14,
                  background: p.completo ? LISTO.fondo : "var(--linea-2, var(--linea))", color: p.completo ? LISTO.texto : "var(--texto)" }}>
                  {p.completo ? <Icono nombre="palomita" tamano={16} /> : i + 1}
                </span>
                <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span>{p.titulo}</span>
                  <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>{p.completo ? "Listo" : `Falta: ${listaFalta(p.falta)}`}</span>
                </span>
                {!p.completo && <Icono nombre="derecha" tamano={18} color="var(--suave)" grosor={2} />}
              </button>
            ))}
          </div>
        </>
      )}

      {ident && (pidenIdent || ident.path) && (
        <section id="identificacion" className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 className="titulo-seccion" style={{ margin: 0 }}>Identificación oficial</h2>
          {ident.path && (
            <p style={{ margin: 0, fontSize: 14 }}>
              {TIPOS_IDENTIFICACION[ident.tipo ?? "otra"] ?? "Identificación"} guardada
              {ident.url && <> · <button className="liga" style={{ fontWeight: 700 }} onClick={() => void abrir(ident.url!)}>Ver archivo</button></>}
            </p>
          )}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {Object.entries(TIPOS_IDENTIFICACION).map(([k, l]) => (
              <button key={k} className="pildora" aria-pressed={tipo === k} onClick={() => setTipo(k)}
                style={{ cursor: "pointer", border: "1px solid var(--linea)", background: tipo === k ? "var(--texto)" : "var(--tarjeta)", color: tipo === k ? "var(--fondo)" : "var(--texto)" }}>{l}</button>
            ))}
          </div>
          <label className="boton principal" style={{ cursor: subiendo ? "default" : "pointer" }}>
            {subiendo ? "Subiendo…" : ident.path ? "Cambiar archivo" : "Tomar foto o subir PDF"}
            <input type="file" accept="image/*,application/pdf" hidden disabled={subiendo} onChange={(e) => { void subir(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <p className="suave" style={{ margin: 0, fontSize: 12 }}>Por ambos lados si es INE (un PDF o una foto donde se vean los dos). Solo la ve la producción.</p>
          {msg && <p className={`aviso ${msg.ok ? "" : "error"}`} role="status" style={{ margin: 0 }}>{msg.t}</p>}
        </section>
      )}
    </Marco>
  );
}

// ── Mi expediente (person_files, el mismo en todas las obras) ──────────────────────────────────────────────────────
const TEXTOS = ["fecha_nacimiento", "telefono", "emergencia_nombre", "emergencia_telefono", "emergencia_parentesco", "tutor_nombre",
  "tutor_telefono", "tutor_email", "alergias", "condiciones", "medicamentos", "tipo_sangre", "talla_ropa", "talla_calzado", "genero"] as const;

export function Expediente() {
  const { sesion } = useSesion();
  const legal = useHojaLegal();
  const uid = sesion?.user.id ?? "";
  const { datos } = useCarga(async () => {
    const [{ data }, r] = await Promise.all([supabase.rpc("mi_expediente"), leerMisRequisitos()]);
    const d = data as (PersonFile & { fecha_nacimiento_cuenta?: string | null }) | null;
    return { f: d ? { ...d, fecha_nacimiento: d.fecha_nacimiento ?? d.fecha_nacimiento_cuenta ?? null } : null, falta: r?.pasos.find((p) => p.clave === "expediente")?.falta ?? null };
  }, []);
  const [v, setV] = useState<Record<string, string>>({});
  const [acepto, setAcepto] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    if (!datos) return;
    const f = (datos.f ?? {}) as Record<string, unknown>;
    setV(Object.fromEntries([...TEXTOS, ...MEDIDAS_VESTUARIO.map((m) => m.k)].map((k) => [k, f[k] == null ? "" : String(f[k])])));
  }, [datos]);

  const e = edad(v.fecha_nacimiento || null);
  const menor = e !== null && e < 18;
  const campo = (k: string, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="campo">{label}<input value={v[k] ?? ""} onChange={(ev) => setV({ ...v, [k]: ev.target.value })} {...props} /></label>
  );

  const guardar = async () => {
    if (!acepto) return setMsg({ ok: false, t: "Para guardar marca la casilla de autorización de tus datos de salud." });
    setGuardando(true); setMsg(null);
    const row: Record<string, unknown> = { user_id: uid };
    for (const k of TEXTOS) row[k] = (v[k] ?? "").trim() || null;
    for (const m of MEDIDAS_VESTUARIO) row[m.k] = (v[m.k] ?? "").trim() ? Number(v[m.k]) : null;
    const { error } = await supabase.from("person_files").upsert(row, { onConflict: "user_id" });
    setGuardando(false);
    setMsg(error ? { ok: false, t: /check/.test(error.message) ? "Revisa las medidas (en centímetros)." : mensajeError(error) } : { ok: true, t: "Expediente guardado. Se usa en todas tus producciones." });
  };

  return (
    <Marco titulo="Mi expediente" intro="Tus datos personales, de salud y de emergencia. Es uno solo y se usa en todas tus producciones; solo lo ve la producción.">
      {datos?.falta && datos.falta.length > 0 && <p className="aviso error" style={{ margin: 0 }}>Falta: {listaFalta(datos.falta, 5)}</p>}
      {!datos && <div className="esqueleto" style={{ height: 300 }} />}
      {datos && (
        <>
          <h2 className="titulo-seccion" style={{ margin: "8px 0 0" }}>Datos personales</h2>
          {campo("fecha_nacimiento", "Fecha de nacimiento *", { type: "date" })}
          {campo("telefono", "Teléfono *", { type: "tel", inputMode: "tel" })}
          <label className="campo">Género
            <select value={v.genero ?? ""} onChange={(ev) => setV({ ...v, genero: ev.target.value })}>
              <option value="">—</option>
              {Object.entries(GENEROS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>

          <h2 className="titulo-seccion" style={{ margin: "8px 0 0" }}>Contacto de emergencia *</h2>
          {campo("emergencia_nombre", "Nombre")}
          {campo("emergencia_telefono", "Teléfono", { type: "tel", inputMode: "tel" })}
          {campo("emergencia_parentesco", "Parentesco")}

          <h2 className="titulo-seccion" style={{ margin: "8px 0 0" }}>Madre, padre o tutor {menor ? "*" : "(si eres menor de edad)"}</h2>
          {campo("tutor_nombre", "Nombre")}
          {campo("tutor_telefono", "Teléfono", { type: "tel", inputMode: "tel" })}
          {campo("tutor_email", "Correo", { type: "email", inputMode: "email", autoCapitalize: "none" })}

          <h2 className="titulo-seccion" style={{ margin: "8px 0 0" }}>Salud</h2>
          {campo("alergias", "Alergias * (escribe “Ninguna” si no hay)")}
          {campo("tipo_sangre", "Tipo de sangre", { placeholder: "O+, A-…" })}
          {campo("condiciones", "Condiciones médicas o lesiones")}
          {campo("medicamentos", "Medicamentos")}

          <h2 className="titulo-seccion" style={{ margin: "8px 0 0" }}>Medidas para vestuario</h2>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {MEDIDAS_VESTUARIO.map((m) => <div key={m.k}>{campo(m.k, `${m.l} (cm)`, { type: "number", inputMode: "decimal", step: "0.1", min: 1, max: 250 })}</div>)}
            {campo("talla_ropa", "Talla de ropa", { placeholder: "CH, M, G…" })}
            {campo("talla_calzado", "Calzado (MX)")}
          </div>

          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13, lineHeight: 1.5 }}>
            <input type="checkbox" checked={acepto} onChange={(ev) => setAcepto(ev.target.checked)} style={{ marginTop: 3, width: 20, height: 20, flexShrink: 0 }} />
            <span>
              Autorizo a DARF Productions a guardar mis datos de salud y medidas solo para cuidarme y preparar vestuario en mis producciones
              {menor ? " (soy menor de edad y mi madre, padre o tutor lo autoriza)" : ""}.{" "}
              <button className="liga" onClick={(ev) => { ev.preventDefault(); legal.ver("privacidad"); }}>Aviso de privacidad</button>
            </span>
          </label>
          {legal.hoja}
          {msg && <p className={`aviso ${msg.ok ? "" : "error"}`} role="status" style={{ margin: 0 }}>{msg.t}</p>}
          <button className="boton principal" disabled={guardando} onClick={() => void guardar()}>{guardando ? "Guardando…" : "Guardar expediente"}</button>
        </>
      )}
    </Marco>
  );
}

// ── Mis contratos (los sube la producción en la web; aquí se ven) ──────────────────────────────────────────────────
const TONO_VIGENCIA: Record<Vigencia, { label: string; fondo: string; texto: string }> = {
  proximo: { label: "Empieza pronto", fondo: "#1e3a8a", texto: "#dbeafe" },
  vigente: { label: "Vigente", fondo: LISTO.fondo, texto: LISTO.texto },
  por_vencer: { label: "Por vencer", fondo: "#5a4313", texto: "#fde68a" },
  vencido: { label: "Vencido", fondo: "var(--linea-2, var(--linea))", texto: "var(--suave)" },
};

export function MisContratos() {
  const { datos, cargando, error } = useCarga(leerMisContratos, []);
  return (
    <Marco titulo="Mis contratos" intro="Los contratos que firmaste con DARF. Los sube la producción; aquí los consultas cuando quieras.">
      {cargando && !datos && <div className="esqueleto" style={{ height: 160 }} />}
      {error && <p className="aviso error">No pudimos cargar tus contratos. Revisa tu conexión.</p>}
      {datos && datos.length === 0 && <div className="tarjeta" style={{ padding: 18 }}><p className="suave" style={{ margin: 0 }}>Todavía no tienes contratos.</p></div>}
      {datos?.map((c) => {
        const t = TONO_VIGENCIA[vigencia(c)];
        return (
          <div key={c.id} className="tarjeta" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
              <span style={{ flex: 1, fontWeight: 800, fontSize: 16 }}>{c.titulo}</span>
              <span className="pildora" style={{ background: t.fondo, color: t.texto, flexShrink: 0 }}>{t.label}</span>
            </div>
            <span className="suave" style={{ fontSize: 13 }}>{textoAmbito(c)}</span>
            <span style={{ fontSize: 13 }}>{textoVigencia(c)}</span>
            {c.url && (
              <button className="boton contorno" style={{ minHeight: 44, marginTop: 4 }} onClick={() => void abrir(c.url!)}>
                <Icono nombre="documento" tamano={18} />Ver contrato
              </button>
            )}
          </div>
        );
      })}
    </Marco>
  );
}
