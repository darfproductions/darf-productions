import sharp from "sharp";

/** Logos como JPEG para las hojas de boletos (pdf-hojas). `darfBlanco` es el SVG horizontal en blanco: a color va
 *  sobre el fondo del boleto; en blanco y negro se usa su silueta en negro sólido sobre blanco (así sale también
 *  «PRODUCTIONS», que en el SVG de color es blanco). El de la obra va sobre el fondo, y en grises con contraste. */
export async function prepararLogos(darfBlanco: Buffer | null, obra: Buffer | null, bn: boolean, fondo: string): Promise<{ darf: Buffer; obra: Buffer | null }> {
  const fondoJpeg = bn ? "#ffffff" : fondo;
  let darf: Buffer;
  if (!darfBlanco) darf = await sharp({ create: { width: 10, height: 10, channels: 3, background: fondoJpeg } }).jpeg().toBuffer();
  else if (bn) darf = await sharp(darfBlanco, { density: 400 }).resize({ height: 120 }).flatten({ background: "#000000" }).negate({ alpha: false })
    .toColourspace("srgb").jpeg({ quality: 92 }).toBuffer();
  else darf = await sharp(darfBlanco, { density: 400 }).resize({ height: 120 }).flatten({ background: fondoJpeg }).toColourspace("srgb").jpeg({ quality: 92 }).toBuffer();

  let obraJpg: Buffer | null = null;
  if (obra) {
    let o = sharp(obra, { density: 300 }).resize({ width: 900, height: 450, fit: "inside", withoutEnlargement: true }).flatten({ background: fondoJpeg });
    if (bn) o = o.grayscale().linear(1.8, -204); // oscurece los tonos medios sin ensuciar el blanco
    obraJpg = await o.toColourspace("srgb").jpeg({ quality: 90 }).toBuffer();
  }
  return { darf, obra: obraJpg };
}
