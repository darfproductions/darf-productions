import { useState, type ReactNode } from "react";
import { LEGAL_EMPRESA, PRIVACIDAD, REEMBOLSOS, TERMINOS, type LegalDoc } from "@/content/legal";
import { Hoja } from "~/pantallas/ListasFuncion";

// Textos legales en la app (los mismos que la web, de web/src/content/legal.ts). En pantalla propia (/legal/:slug)
// o en una hoja encima de un formulario a medias (compra, audición, requisitos, acceso) para no perder lo capturado.

export const LEGALES: Record<string, LegalDoc> = { privacidad: PRIVACIDAD, terminos: TERMINOS, reembolsos: REEMBOLSOS };
export type SlugLegal = "privacidad" | "terminos" | "reembolsos";

export function TextoLegal({ doc }: { doc: LegalDoc }) {
  return (
    <>
      {doc.secciones.map((s) => (
        <section key={s.titulo} style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
          <h2 className="titulo-seccion" style={{ margin: 0, fontSize: 18 }}>{s.titulo}</h2>
          {s.parrafos.map((t, i) => <p key={i} className="suave" style={{ margin: 0, fontSize: 14, lineHeight: 1.65 }}>{t}</p>)}
        </section>
      ))}
      <p className="suave" style={{ margin: "8px 0 0", fontSize: 12 }}>Última actualización: {LEGAL_EMPRESA.actualizado}.</p>
    </>
  );
}

/** `ver("terminos")` abre el texto en una hoja; `hoja` se pinta en cualquier parte de la pantalla. */
export function useHojaLegal(): { ver: (slug: SlugLegal) => void; hoja: ReactNode } {
  const [slug, setSlug] = useState<SlugLegal | null>(null);
  const doc = slug ? LEGALES[slug] : null;
  return {
    ver: setSlug,
    hoja: doc ? <Hoja titulo={doc.titulo} cerrar={() => setSlug(null)}><p className="suave" style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>{doc.resumen}</p><TextoLegal doc={doc} /></Hoja> : null,
  };
}
