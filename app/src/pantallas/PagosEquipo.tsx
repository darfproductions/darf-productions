import { Link } from "react-router";
import type { MemberRequest } from "@/lib/request-rules";
import { MOVIMIENTOS } from "@/lib/empresa-rules";
import { pesos } from "@/lib/member-rules";
import { Icono } from "~/componentes/Icono";
import { revisarSolicitud } from "~/lib/equipo-espacio";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";
import { Aviso, Vacio } from "~/pantallas/ListasFuncion";
import { Marco, SolicitudCard, useAviso } from "~/pantallas/EquipoEspacio";
import { useState } from "react";
import { ResumenPagos } from "~/componentes/ResumenPagos";

// Bandeja de pagos (0192): lo mismo que /panel/pagos en la web. bandeja_pagos() ya regresa solo lo que cada quien
// puede ver. Los "Ya pagué" se aprueban aquí mismo (request_review); boletos llevan a Ventas; honorarios y nómina
// se muestran para tenerlos a la vista (se pagan desde el panel de la web).

type Mensualidad = { id: string; production_id: string; obra: string; nombre: string; concepto: "mensualidad" | "inscripcion" | null; periodo: string | null; monto: number | null; metodo: string | null; fecha_pago: string | null; archivo_path: string | null; motivo: string | null; created_at: string };
type Boletos = { production_id: string; obra: string; n: number; total: number };
type Hon = { tipo: "mes" | "cierre"; ref: string; nombre: string; monto: number; no_llego_at: string | null; no_llego_nota: string | null; titulo: string };
type NomNoLlego = { id: string; nombre: string; empresa: string; tipo: string; monto: number; fecha: string; concepto: string | null; no_llego_at: string; no_llego_nota: string | null };
type NomPorPagar = { id: string; nombre: string; empresa: string; tipo: string; monto: number; fecha: string; concepto: string | null };
export type Bandeja = {
  mensualidades: Mensualidad[]; boletos: Boletos[]; honorarios: Hon[];
  nomina_no_llego: NomNoLlego[]; nomina_por_pagar: NomPorPagar[]; ve: { honorarios: boolean; nomina: boolean };
};

export async function leerBandeja(): Promise<Bandeja | null> {
  const { data, error } = await supabase.rpc("bandeja_pagos");
  if (error || !data) return null;
  const b = data as Partial<Bandeja>;
  return {
    mensualidades: b.mensualidades ?? [], boletos: b.boletos ?? [], honorarios: b.honorarios ?? [],
    nomina_no_llego: b.nomina_no_llego ?? [], nomina_por_pagar: b.nomina_por_pagar ?? [],
    ve: b.ve ?? { honorarios: false, nomina: false },
  };
}

/** Cuántas cosas esperan a alguien (para el aviso en la pestaña Equipo). */
export const pendientesBandeja = (b: Bandeja | null) =>
  b ? b.mensualidades.length + b.boletos.reduce((s, x) => s + x.n, 0) + b.honorarios.filter((h) => h.no_llego_at).length + b.nomina_no_llego.length + b.nomina_por_pagar.length : 0;

const comoSolicitud = (m: Mensualidad): MemberRequest => ({
  id: m.id, production_id: m.production_id, user_id: "", tipo: "pago", estado: "pendiente", motivo: m.motivo, archivo_path: m.archivo_path,
  doc_type_id: null, doc_nombre: null, concepto: m.concepto, periodo: m.periodo, monto: m.monto === null ? null : Number(m.monto), metodo: m.metodo,
  monto_aprobado: null, respuesta: null, revisado_at: null, created_at: m.created_at, fecha_pago: m.fecha_pago, ensayos: [],
});
const tipoMov = (t: string) => MOVIMIENTOS.find((x) => x.id === t)?.label ?? t;

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <section style={{ display: "flex", flexDirection: "column", gap: 10 }}><h2 className="titulo-seccion">{titulo}</h2>{children}</section>;
}

export function PagosEquipo() {
  const [v, setV] = useState(0);
  const { datos: b, error, cargando } = useCarga(leerBandeja, [v]);
  const { aviso, ocupado, correr } = useAviso();

  if (!b) return <Marco etiqueta="Equipo" titulo="Pagos"><ResumenPagos ve={{ honorarios: false, nomina: false }} />{cargando ? <div className="esqueleto" style={{ height: 240, borderRadius: 20 }} /> : <Vacio texto={error ? "No se pudo cargar." : "No tienes pagos que revisar."} />}</Marco>;
  const vacio = pendientesBandeja(b) === 0;
  const honNoLlego = b.honorarios.filter((h) => h.no_llego_at);
  const obras = [...new Set(b.mensualidades.map((m) => m.obra))];

  return (
    <Marco etiqueta="Equipo" titulo="Pagos">
      <ResumenPagos ve={b.ve} />
      <h2 className="titulo-seccion" style={{ marginTop: 8 }}>Por revisar</h2>
      {vacio && <Vacio texto="Todo al día: no hay pagos por revisar." />}

      {b.mensualidades.length > 0 && (
        <Seccion titulo={`Ya pagué · ${b.mensualidades.length}`}>
          {obras.map((obra) => (
            <div key={obra} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {obras.length > 1 && <span className="etiqueta">{obra}</span>}
              {b.mensualidades.filter((m) => m.obra === obra).map((m) => (
                <SolicitudCard key={m.id} r={comoSolicitud(m)} persona={m.nombre} ocupado={ocupado === m.id}
                  revisar={(aprobar, resp, monto) => correr(m.id, () => revisarSolicitud(m.id, aprobar, resp, monto), aprobar ? "Pago aprobado. Le llega el aviso y su recibo." : "Rechazado. Le avisamos con tu respuesta.", () => setV((x) => x + 1))} />
              ))}
            </div>
          ))}
        </Seccion>
      )}

      {b.boletos.length > 0 && (
        <Seccion titulo="Depósitos de boletos por verificar">
          <div className="tarjeta lista">
            {b.boletos.map((x) => (
              <Link key={x.production_id} to={`/equipo/ventas/${x.production_id}`} className="fila">
                <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <b>{x.obra}</b>
                  <span className="suave" style={{ fontSize: 12 }}>{x.n} {x.n === 1 ? "orden" : "órdenes"} · {pesos(Number(x.total))}</span>
                </span>
                <Icono nombre="derecha" tamano={16} />
              </Link>
            ))}
          </div>
        </Seccion>
      )}

      {(honNoLlego.length > 0 || b.nomina_no_llego.length > 0) && (
        <Seccion titulo="Avisaron que no les llegó">
          <div className="tarjeta lista">
            {honNoLlego.map((h) => (
              <div key={`h-${h.tipo}-${h.ref}`} className="fila" style={{ alignItems: "flex-start" }}>
                <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <b>{h.nombre}</b>
                  <span className="suave" style={{ fontSize: 12 }}>Honorarios · {h.titulo}{h.no_llego_nota ? ` · «${h.no_llego_nota}»` : ""}</span>
                </span>
                <b>{pesos(Number(h.monto))}</b>
              </div>
            ))}
            {b.nomina_no_llego.map((n) => (
              <div key={`n-${n.id}`} className="fila" style={{ alignItems: "flex-start" }}>
                <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <b>{n.nombre}</b>
                  <span className="suave" style={{ fontSize: 12 }}>Nómina · {tipoMov(n.tipo)} del {n.fecha}{n.no_llego_nota ? ` · «${n.no_llego_nota}»` : ""}</span>
                </span>
                <b>{pesos(Number(n.monto))}</b>
              </div>
            ))}
          </div>
        </Seccion>
      )}

      {b.nomina_por_pagar.length > 0 && (
        <Seccion titulo={`Nómina por pagar · ${b.nomina_por_pagar.length}`}>
          <div className="tarjeta lista">
            {b.nomina_por_pagar.map((n) => (
              <div key={n.id} className="fila">
                <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <b>{n.nombre}</b>
                  <span className="suave" style={{ fontSize: 12 }}>{tipoMov(n.tipo)} · {n.fecha}{n.concepto ? ` · ${n.concepto}` : ""}</span>
                </span>
                <b>{pesos(Number(n.monto))}</b>
              </div>
            ))}
          </div>
        </Seccion>
      )}

      {(honNoLlego.length > 0 || b.nomina_por_pagar.length > 0 || b.nomina_no_llego.length > 0) && (
        <p className="suave" style={{ margin: 0, fontSize: 12, lineHeight: 1.5 }}>Honorarios y nómina se pagan desde el panel en darfproductions.com; aquí los tienes a la vista.</p>
      )}
      {aviso && <Aviso texto={aviso} />}
    </Marco>
  );
}
