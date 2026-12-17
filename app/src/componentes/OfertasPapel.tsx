import { useState } from "react";
import { mensajeError } from "@/lib/errores";
import { supabase } from "~/lib/supabase";
import { useCarga } from "~/lib/usar";

// Papeles (casting_offers): en una obra profesional el papel se ofrece y la persona lo acepta o no; en taller o
// escuela el papel se asigna (es educativo: el que te toca, te toca), así que solo se muestra, sin botones.
// my_casting_offers regresa las mías; el tipo de la obra se lee aparte (o de tipo_obra, si la base ya lo manda).

type Oferta = {
  id: string; production_id: string; obra: string; tipo: string; papel: string | null; mensaje: string | null;
  responder_antes: string | null; estado: "enviada" | "aceptada"; tipo_obra?: string | null;
};

export const esEducativa = (tipo: string | null | undefined) => tipo === "taller" || tipo === "escuela";

async function leerOfertas(): Promise<(Oferta & { educativa: boolean })[]> {
  const { data, error } = await supabase.rpc("my_casting_offers");
  if (error || !data) return [];
  const pendientes = (data as Oferta[]).filter((o) => o.estado === "enviada");
  if (!pendientes.length) return [];
  const sinTipo = [...new Set(pendientes.filter((o) => o.tipo_obra === undefined).map((o) => o.production_id))];
  const tipos = new Map<string, string>();
  if (sinTipo.length) {
    const { data: ps } = await supabase.from("productions").select("id, tipo").in("id", sinTipo);
    for (const p of (ps ?? []) as { id: string; tipo: string }[]) tipos.set(p.id, p.tipo);
  }
  return pendientes.map((o) => ({ ...o, educativa: esEducativa(o.tipo_obra ?? tipos.get(o.production_id)) }));
}

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "long" });

export function OfertasPapel() {
  const [v, setV] = useState(0);
  const { datos } = useCarga(leerOfertas, [v]);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [declinar, setDeclinar] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ ok: boolean; t: string } | null>(null);
  if (!datos?.length && !aviso) return null;

  const responder = async (o: Oferta, acepta: boolean) => {
    setOcupado(o.id);
    const { error } = await supabase.rpc("casting_offer_respond", { oid: o.id, acepta });
    setOcupado(null);
    setDeclinar(null);
    setAviso(error ? { ok: false, t: mensajeError(error) } : { ok: true, t: acepta ? `Listo: ya estás en ${o.obra}.` : "Avisamos a la producción que no aceptaste." });
    if (!error) setV((x) => x + 1);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {(datos ?? []).map((o) => (
        <section key={o.id} className="tarjeta" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
          <span className="etiqueta">{o.educativa ? "Tu papel" : "Te ofrecen un papel"}</span>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <b style={{ fontSize: 20, letterSpacing: "-0.01em" }}>{o.papel || "Elenco"}</b>
            <span className="suave" style={{ fontSize: 14 }}>{o.obra}</span>
          </div>
          {o.mensaje && <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>{o.mensaje}</p>}
          {o.educativa ? (
            <p className="suave" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>En los talleres y la escuela el papel se asigna. Si tienes dudas, habla con la producción.</p>
          ) : (
            <>
              {o.responder_antes && <span className="suave" style={{ fontSize: 13 }}>Responde antes del {fechaCorta(o.responder_antes)}.</span>}
              {declinar === o.id ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <span style={{ fontSize: 14, fontWeight: 700 }}>¿Seguro que no aceptas este papel?</span>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <button className="boton contorno" disabled={ocupado === o.id} onClick={() => setDeclinar(null)}>Regresar</button>
                    <button className="boton contorno" style={{ color: "var(--acento)", borderColor: "var(--acento)" }} disabled={ocupado === o.id} onClick={() => void responder(o, false)}>No acepto</button>
                  </div>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button className="boton contorno" disabled={ocupado === o.id} onClick={() => setDeclinar(o.id)}>No acepto</button>
                  <button className="boton principal" disabled={ocupado === o.id} onClick={() => void responder(o, true)}>{ocupado === o.id ? "Un momento…" : "Acepto"}</button>
                </div>
              )}
            </>
          )}
        </section>
      ))}
      {aviso && <p className={`aviso ${aviso.ok ? "" : "error"}`} role="status" style={{ margin: 0 }}>{aviso.t}</p>}
    </div>
  );
}
