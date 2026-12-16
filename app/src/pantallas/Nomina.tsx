import { useState } from "react";
import { CONTRATOS, MOVIMIENTOS, PERIODOS, mesDe, nombreEmpresa, totalesNomina, type Movimiento } from "@/lib/empresa-rules";
import { mensajeError } from "@/lib/errores";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";
import { Marco } from "./CuentaSecciones";

// Mi trabajo en DARF (0177/0192): igual que /cuenta/nomina en la web. Mi puesto en la empresa y lo que me han
// pagado o descontado; en cada pago puedo confirmar que me llegó o avisar que no. La base solo me deja ver lo mío.

type Emp = { id: string; empresa: string; puesto: string; area: string | null; contrato: string; inicio: string | null; sueldo: number; periodicidad: string; comision_pct: number | null; activo: boolean };
export type MovNomina = Movimiento & { id: string; empleado_id: string; concepto: string | null; recibido_at: string | null; no_llego_at: string | null; no_llego_nota: string | null };

const etiqueta = (xs: { id: string; label: string }[], id: string) => xs.find((x) => x.id === id)?.label ?? id;
const pesos = (n: number) => `$${Number(n).toLocaleString("es-MX", { maximumFractionDigits: 2 })}`;
const nombreMes = (m: string) => {
  const s = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-15T12:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Igual que la web: descuento pagado = "Aplicado"; pagado y confirmado = "Recibido"; pagado = "Pagado". */
export const estadoMovimiento = (x: Pick<MovNomina, "tipo" | "pagado" | "recibido_at">) =>
  x.pagado ? (x.tipo === "descuento" ? "Aplicado" : x.recibido_at ? "Recibido" : "Pagado") : "Pendiente";
/** "Recibido" / "No me llegó" solo en lo ya pagado, que no es descuento y que no he confirmado. */
export const puedeConfirmar = (x: Pick<MovNomina, "tipo" | "pagado" | "recibido_at">) =>
  x.pagado && x.tipo !== "descuento" && !x.recibido_at;

async function leerNomina(uid: string) {
  const { data: e, error } = await supabase.from("empleados")
    .select("id, empresa, puesto, area, contrato, inicio, sueldo, periodicidad, comision_pct, activo")
    .eq("user_id", uid).order("activo", { ascending: false });
  if (error) throw error;
  const emps = (e ?? []) as Emp[];
  if (!emps.length) return { emps, movs: [] as MovNomina[] };
  const { data: m, error: e2 } = await supabase.from("empleado_movimientos")
    .select("id, empleado_id, tipo, monto, pagado, fecha, concepto, recibido_at, no_llego_at, no_llego_nota")
    .in("empleado_id", emps.map((x) => x.id)).order("fecha", { ascending: false });
  if (e2) throw e2;
  return { emps, movs: (m ?? []) as MovNomina[] };
}

export function MiNomina() {
  const { sesion } = useSesion();
  const uid = sesion?.user.id ?? "";
  const [version, setVersion] = useState(0);
  const { datos, cargando, error } = useCarga(() => (uid ? leerNomina(uid) : Promise.resolve(null)), [uid, version]);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const correr = async (id: string, fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setOcupado(id);
    const { error: e } = await fn();
    setOcupado(null);
    setMsg(e ? { ok: false, t: mensajeError(e) } : { ok: true, t: ok });
    if (!e) { setAbierto(null); setNota(""); setVersion((v) => v + 1); }
  };

  const movs = datos?.movs ?? [];
  const meses = [...new Set(movs.map((x) => mesDe(x.fecha)))];

  return (
    <Marco titulo="Mi trabajo en DARF" intro="Tu puesto en la empresa y todo lo que te han pagado: sueldo, comisiones, bonos, adelantos y descuentos.">
      {cargando && !datos && <div className="esqueleto" style={{ height: 180, borderRadius: 20 }} />}
      {error && <p className="aviso error">No pudimos cargar tu nómina. Revisa tu conexión.</p>}
      {msg && <p className={`aviso ${msg.ok ? "" : "error"}`} role="status" style={{ margin: 0 }}>{msg.t}</p>}
      {datos && datos.emps.length === 0 && <p className="aviso">No estás dado de alta como empleado de DARF.</p>}

      {datos?.emps.map((x) => (
        <section key={x.id} className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 4 }}>
          <span className="etiqueta">{nombreEmpresa(x.empresa)}{!x.activo && " · ya no activo"}</span>
          <span style={{ fontSize: 20, fontWeight: 900, letterSpacing: "-0.01em" }}>{x.puesto}{x.area ? ` · ${x.area}` : ""}</span>
          <span className="suave" style={{ fontSize: 13, lineHeight: 1.5 }}>
            {etiqueta(CONTRATOS, x.contrato)} · {pesos(Number(x.sueldo))} {etiqueta(PERIODOS, x.periodicidad).toLowerCase()}
            {x.comision_pct != null ? ` · ${x.comision_pct}% de comisión` : ""}{x.inicio ? ` · desde ${x.inicio}` : ""}
          </span>
        </section>
      ))}

      {meses.map((mes) => {
        const del = movs.filter((x) => mesDe(x.fecha) === mes);
        const t = totalesNomina(del);
        return (
          <section key={mes} className="tarjeta" style={{ padding: "16px 16px 4px", display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8, flexWrap: "wrap", paddingBottom: 6 }}>
              <span style={{ fontSize: 18, fontWeight: 900 }}>{nombreMes(mes)}</span>
              <span style={{ fontSize: 13 }}>
                <span className="suave">Recibido</span> <b>{pesos(t.pagado)}</b>
                {t.porPagar > 0 && <span style={{ color: "#d97706" }}> · Por recibir <b>{pesos(t.porPagar)}</b></span>}
              </span>
            </div>
            {del.map((x) => (
              <div key={x.id} style={{ borderTop: "1px solid var(--linea)", padding: "12px 0", display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                  <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                    <b style={{ fontSize: 14 }}>{etiqueta(MOVIMIENTOS, x.tipo)}</b>
                    <span className="suave" style={{ fontSize: 12 }}>{x.fecha}{x.concepto ? ` · ${x.concepto}` : ""}</span>
                  </span>
                  <span style={{ flexShrink: 0, textAlign: "right", display: "flex", flexDirection: "column", gap: 2 }}>
                    <b style={{ fontSize: 15 }}>{x.tipo === "descuento" ? "-" : ""}{pesos(Number(x.monto))}</b>
                    <span className="suave" style={{ fontSize: 12 }}>{estadoMovimiento(x)}</span>
                  </span>
                </div>
                {puedeConfirmar(x) && (
                  <div style={{ borderRadius: 14, background: "var(--superficie)", border: "1px solid var(--linea)", padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                    {x.no_llego_at
                      ? <span style={{ fontSize: 12, lineHeight: 1.5, color: "#d97706" }}>Avisaste que no te llegó{x.no_llego_nota ? `: «${x.no_llego_nota}»` : ""}. Ya le llegó el aviso a quien lleva la nómina. Si ya te llegó, confírmalo.</span>
                      : <span className="suave" style={{ fontSize: 12 }}>¿Ya te llegó este pago?</span>}
                    {abierto === x.id ? (
                      <>
                        <label className="campo">¿Qué pasó?<input value={nota} maxLength={300} placeholder="Ej. No veo el depósito en mi cuenta" onChange={(e) => setNota(e.target.value)} /></label>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button className="boton contorno" style={{ flex: 1, minHeight: 44 }} onClick={() => setAbierto(null)}>Cancelar</button>
                          <button className="boton principal" style={{ flex: 2, minHeight: 44 }} disabled={ocupado === x.id}
                            onClick={() => void correr(x.id, () => supabase.rpc("nomina_no_llego", { p_mov: x.id, p_nota: nota.trim() || null }), "Avisamos a quien lleva la nómina que no te llegó.")}>
                            Avisar que no me llegó
                          </button>
                        </div>
                      </>
                    ) : (
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="boton principal" style={{ flex: 1, minHeight: 40 }} disabled={ocupado === x.id}
                          onClick={() => void correr(x.id, () => supabase.rpc("nomina_recibido", { p_mov: x.id }), "Gracias: quedó registrado que te llegó.")}>
                          Recibido
                        </button>
                        {!x.no_llego_at && <button className="boton contorno" style={{ flex: 1, minHeight: 40 }} onClick={() => { setAbierto(x.id); setNota(""); }}>No me llegó</button>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </section>
        );
      })}
    </Marco>
  );
}
