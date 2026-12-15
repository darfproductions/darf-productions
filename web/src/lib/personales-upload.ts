import { compressImage } from "@/lib/image-compress";
import { TIPOS_EXPEDIENTE } from "@/lib/expediente-upload";
import { createClient } from "@/lib/supabase/client";

// Archivos personales (0174): personales/<usuario>/identificacion/… (la sube la persona) y
// personales/<usuario>/contratos/… (los sube el equipo). PDF o foto, máximo 10 MB. Se usa desde el navegador.
export async function subirPersonal(uid: string, carpeta: "identificacion" | "contratos", file: File): Promise<{ path: string } | { error: string }> {
  if (!TIPOS_EXPEDIENTE.includes(file.type)) return { error: "Sube un PDF o una foto (JPG, PNG o WebP)." };
  if (file.type !== "application/pdf") file = (await compressImage(file, "documento")).file;
  if (file.size > 10 * 1024 * 1024) return { error: "El archivo pesa más de 10 MB." };
  const ext = file.type === "application/pdf" ? "pdf" : file.type.split("/")[1];
  const path = `${uid}/${carpeta}/${Date.now().toString(36)}.${ext}`;
  const { error } = await createClient().storage.from("personales").upload(path, file, { contentType: file.type });
  if (error) return { error: "No se pudo subir el archivo. Intenta de nuevo." };
  return { path };
}
