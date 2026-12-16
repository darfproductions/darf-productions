"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { refrescarPublico } from "@/lib/supabase/publico";

// DARF Academy (0187). La base revisa quién puede (admin, cabezas o casa.academy) y lo anota en la bitácora.
type State = { ok: boolean; message: string } | null;

const listo = (message: string): State => {
  for (const p of ["/panel/academy", "/academy", "/", "/producciones", "/panel/producciones"]) revalidatePath(p);
  refrescarPublico();
  return { ok: true, message };
};

export async function abrirAcademy(_p: State, f: FormData): Promise<State> {
  const publica = f.get("publica") === "si";
  const { error } = await (await createClient()).rpc("academy_abrir", { p_publica: publica });
  if (error) return { ok: false, message: error.message };
  return listo(publica ? "DARF Academy ya está abierta al público." : "DARF Academy queda solo para Casa DARF.");
}

export async function guardarObraAcademy(_p: State, f: FormData): Promise<State> {
  const pid = String(f.get("pid") ?? "");
  const empresa = f.get("empresa") === "academy" ? "academy" : "productions";
  const grupo = String(f.get("grupo") ?? "");
  const { error } = await (await createClient()).rpc("academy_obra", {
    p_production: pid, p_empresa: empresa, p_en_productions: ["on", "si"].includes(String(f.get("en_productions") ?? "")),
    p_grupo: grupo === "young" || grupo === "adult" ? grupo : null,
  });
  if (error) return { ok: false, message: error.message };
  return listo("Guardado.");
}

// 0188: cómo pagan la mensualidad los alumnos de Academy (transferencia o efectivo).
export async function guardarComoPagar(_p: State, f: FormData): Promise<State> {
  const { error } = await (await createClient()).rpc("academy_como_pagar", {
    p_transferencia: String(f.get("transferencia") ?? ""), p_efectivo: String(f.get("efectivo") ?? ""),
  });
  if (error) return { ok: false, message: error.message };
  revalidatePath("/panel/academy");
  revalidatePath("/cuenta/produccion/[id]", "page");
  return { ok: true, message: "Guardado. Los alumnos de Academy lo ven junto a sus pagos." };
}

// 0189: la obra que sale en grande en /academy.
export async function guardarDestacadaAcademy(_p: State, f: FormData): Promise<State> {
  const { error } = await (await createClient()).rpc("academy_destacar", { p_production: String(f.get("pid") ?? "") });
  if (error) return { ok: false, message: error.message };
  return listo("Listo. Esa obra sale en grande en DARF Academy.");
}
