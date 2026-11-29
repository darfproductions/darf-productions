import { redirect } from "next/navigation";

// Las hojas ahora se abren como documento aparte (../hojas), sin el encabezado ni el menú del sitio. Esta dirección
// vieja manda allá con las mismas opciones.
export default async function Imprimir({ params, searchParams }: PageProps<"/panel/producciones/[id]/boletos/venta-fisica/[lote]/imprimir">) {
  const { id, lote } = await params;
  const sp = await searchParams;
  const n = sp.n === "6" ? "6" : "8";
  const modo = sp.modo === "bn" ? "bn" : "color";
  redirect(`/panel/producciones/${id}/boletos/venta-fisica/${lote}/hojas?n=${n}&modo=${modo}`);
}
