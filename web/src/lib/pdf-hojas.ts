import { medidasJpeg, pdfText, qrPath, wrap } from "./pdf-ticket";
import { espejo, enHojas, fechaBoleto, partesAsiento, precioBoleto, type BoletoFisico, type PorHoja } from "./venta-fisica-rules";
import { hora } from "./logistica-rules";

// Hojas de boletos impresos (0169) como PDF carta real, para que se impriman igual en cualquier teléfono o
// computadora (el HTML lo escalaba y cortaba cada navegador a su manera). A doble cara: por cada hoja, una página de
// frentes (logos, asiento y QR) y una de reversos en espejo para voltear por el lado largo. Sin librerías nuevas: el
// PDF se escribe a mano (como pdf-ticket.ts), texto en Helvetica, QR en vectores y los logos como JPEG.

export type DatosPdf = {
  obra: string; inicia: string; lugar: string | null; puertas: string | null;
  colores: { fondo: string; sup: string; texto: string; acento: string };
  web: string; ig: string; tt: string; wa: string;
};
/** Logos ya convertidos a JPEG (con el fondo del boleto). null = sin logo de la obra (se escribe el nombre). */
export type LogosPdf = { darf: Buffer; obra: Buffer | null };

const PW = 612, PH = 792; // carta en puntos
const M = 21.6; // margen de la hoja (0.3 in)

const rgb = (hex: string) => {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0").slice(0, 6);
  return [0, 2, 4].map((i) => (parseInt(v.slice(i, i + 2), 16) / 255).toFixed(3)).join(" ");
};
const fill = (hex: string) => `${rgb(hex)} rg`;
const stroke = (hex: string) => `${rgb(hex)} RG`;
/** Color de texto que se lee encima (negro o blanco). */
const sobre = (hex: string) => {
  const [r, g, b] = rgb(hex).split(" ").map(Number);
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.6 ? "#0b0910" : "#ffffff";
};

/** Ancho aproximado de un texto en Helvetica (suficiente para centrar y no salirse). */
export function anchoTexto(s: string, size: number, bold = false): number {
  let u = 0;
  for (const ch of s) u += /[il.,:;'!|·]/.test(ch) ? 0.28 : /[mwMW@]/.test(ch) ? 0.86 : /[A-Z0-9#$%&]/.test(ch) ? 0.66 : ch === " " ? 0.28 : 0.53;
  return u * size * (bold ? 1.06 : 1);
}
const txt = (x: number, y: number, size: number, s: string, bold = false) => `BT /${bold ? "F2" : "F1"} ${size.toFixed(2)} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${pdfText(s)}) Tj ET`;
/** Achica el texto hasta que quepa en `max` puntos (no menos de `min`). */
const ajustar = (s: string, size: number, max: number, bold = false, min = 5) => {
  let t = size;
  while (t > min && anchoTexto(s, t, bold) > max) t -= 0.25;
  return t;
};

/** Rectángulo con esquinas redondeadas (curvas de Bézier). */
function rrect(x: number, y: number, w: number, h: number, r: number): string {
  const k = 0.5523 * r;
  return [
    `${(x + r).toFixed(2)} ${y.toFixed(2)} m`, `${(x + w - r).toFixed(2)} ${y.toFixed(2)} l`,
    `${(x + w - r + k).toFixed(2)} ${y.toFixed(2)} ${(x + w).toFixed(2)} ${(y + r - k).toFixed(2)} ${(x + w).toFixed(2)} ${(y + r).toFixed(2)} c`,
    `${(x + w).toFixed(2)} ${(y + h - r).toFixed(2)} l`,
    `${(x + w).toFixed(2)} ${(y + h - r + k).toFixed(2)} ${(x + w - r + k).toFixed(2)} ${(y + h).toFixed(2)} ${(x + w - r).toFixed(2)} ${(y + h).toFixed(2)} c`,
    `${(x + r).toFixed(2)} ${(y + h).toFixed(2)} l`,
    `${(x + r - k).toFixed(2)} ${(y + h).toFixed(2)} ${x.toFixed(2)} ${(y + h - r + k).toFixed(2)} ${x.toFixed(2)} ${(y + h - r).toFixed(2)} c`,
    `${x.toFixed(2)} ${(y + r).toFixed(2)} l`,
    `${x.toFixed(2)} ${(y + r - k).toFixed(2)} ${(x + r - k).toFixed(2)} ${y.toFixed(2)} ${(x + r).toFixed(2)} ${y.toFixed(2)} c`, "h",
  ].join("\n");
}

type Celda = { x: number; y: number; w: number; h: number };
function celdas(n: PorHoja): Celda[] {
  const filas = n === 8 ? 4 : 3;
  const w = (PW - 2 * M) / 2, h = (PH - 2 * M) / filas;
  const out: Celda[] = [];
  for (let f = 0; f < filas; f++) for (let c = 0; c < 2; c++) out.push({ x: M + c * w, y: PH - M - (f + 1) * h, w, h });
  return out;
}
/** Líneas punteadas de corte alrededor de cada celda. */
function guias(n: PorHoja): string {
  const cs = celdas(n);
  return ["q", "0.6 0.6 0.6 RG", "0.5 w", "[3 3] 0 d", ...cs.map((c) => `${c.x.toFixed(2)} ${c.y.toFixed(2)} ${c.w.toFixed(2)} ${c.h.toFixed(2)} re S`), "Q"].join("\n");
}

type Img = { nombre: string; jpeg: Buffer; w: number; h: number };
/** Dibuja una imagen dentro de una caja, sin deformarla. alineacion: "izq" o "centro". */
function imagen(im: Img, x: number, y: number, maxW: number, maxH: number, alineacion: "izq" | "centro" = "centro"): string {
  const k = Math.min(maxW / im.w, maxH / im.h);
  const w = im.w * k, h = im.h * k;
  const px = alineacion === "izq" ? x : x + (maxW - w) / 2;
  const py = y + (maxH - h) / 2;
  return `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${px.toFixed(2)} ${py.toFixed(2)} cm /${im.nombre} Do Q`;
}

export function hojasPdf({ boletos, n, bn, d, logos }: { boletos: BoletoFisico[]; n: PorHoja; bn: boolean; d: DatosPdf; logos: LogosPdf }): Uint8Array {
  const c = d.colores;
  const img = (nombre: string, b: Buffer): Img => ({ nombre, jpeg: b, ...((m) => ({ w: m.ancho, h: m.alto }))(medidasJpeg(b)) });
  const darf = img("ImD", logos.darf);
  const obra = logos.obra ? img("ImO", logos.obra) : null;
  const escala = n === 8 ? 1 : 1.25;
  const texto = bn ? "#000000" : c.texto;
  const acento = bn ? "#000000" : c.acento;

  const frente = (b: BoletoFisico, cel: Celda) => {
    const pad = 6;
    const x = cel.x + pad, y = cel.y + pad, w = cel.w - 2 * pad, h = cel.h - 2 * pad;
    const ops: string[] = ["q"];
    const ladoW = 86 * escala; // columna del QR
    const qr = Math.min(ladoW - 14, h - 34);
    // Fondo y borde
    if (bn) ops.push("0 0 0 RG", "1.6 w", rrect(x, y, w, h, 8), "S");
    else {
      ops.push(fill(c.fondo), rrect(x, y, w, h, 8), "f");
      ops.push("q", rrect(x, y, w, h, 8), "W n", fill(c.acento), `${(x + w - ladoW).toFixed(2)} ${y.toFixed(2)} ${ladoW.toFixed(2)} ${h.toFixed(2)} re f`, "Q");
    }
    if (bn) ops.push("q", "0 0 0 RG", "1.4 w", "[4 3] 0 d", `${(x + w - ladoW).toFixed(2)} ${y.toFixed(2)} m ${(x + w - ladoW).toFixed(2)} ${(y + h).toFixed(2)} l S`, "Q");
    // QR con su folio
    const qx = x + w - ladoW + (ladoW - qr) / 2, qy = y + h / 2 - qr / 2 + 7;
    ops.push(qrPath(b.qr, qx, qy, qr));
    const folioT = 6.5 * escala;
    ops.push(fill(bn ? "#000000" : sobre(c.acento)), txt(x + w - ladoW / 2 - anchoTexto(b.folio, folioT, true) / 2, qy - folioT - 3, folioT, b.folio, true));
    // Logo de DARF arriba a la izquierda
    const izqW = w - ladoW - 18;
    ops.push(imagen(darf, x + 10, y + h - 10 - 16 * escala, izqW * 0.62, 16 * escala, "izq"));
    // Asiento abajo
    const a = partesAsiento(b);
    const cajaH = 30 * escala, cy = y + 9;
    const anchos = [0.48, 0.24, 0.28].map((f) => f * (izqW - 8));
    let cx = x + 10;
    [["Sección", a.seccion], ["Fila", a.fila], ["Asiento", a.numero]].forEach(([k, v], i) => {
      const cw = anchos[i];
      if (bn) ops.push("0 0 0 RG", "1.1 w", rrect(cx, cy, cw, cajaH, 5), "S");
      else ops.push(fill(c.sup), rrect(cx, cy, cw, cajaH, 5), "f");
      const ls = 4.6 * escala;
      ops.push(fill(acento), txt(cx + cw / 2 - anchoTexto(k.toUpperCase(), ls, true) / 2, cy + cajaH - ls - 4, ls, k.toUpperCase(), true));
      const vs = ajustar(v, (i === 0 ? 9 : 13) * escala, cw - 6, true);
      ops.push(fill(texto), txt(cx + cw / 2 - anchoTexto(v, vs, true) / 2, cy + 6, vs, v, true));
      cx += cw + 4;
    });
    // Logo (o nombre) de la obra en medio
    const midY = cy + cajaH + 6, midH = (y + h - 10 - 16 * escala - 6) - midY;
    if (obra) ops.push(imagen(obra, x + 10, midY, izqW, midH));
    else {
      const s = ajustar(d.obra.toUpperCase(), 20 * escala, izqW, true);
      ops.push(fill(acento), txt(x + 10 + izqW / 2 - anchoTexto(d.obra.toUpperCase(), s, true) / 2, midY + midH / 2 - s / 3, s, d.obra.toUpperCase(), true));
    }
    ops.push("Q");
    return ops.join("\n");
  };

  const reverso = (b: BoletoFisico, cel: Celda) => {
    const pad = 6;
    const x = cel.x + pad, y = cel.y + pad, w = cel.w - 2 * pad, h = cel.h - 2 * pad;
    const ops: string[] = ["q"];
    if (bn) ops.push("0 0 0 RG", "1.6 w", rrect(x, y, w, h, 8), "S");
    else ops.push(fill(c.fondo), rrect(x, y, w, h, 8), "f");
    const L = x + 12, R = x + w - 12, ancho = R - L;
    const e = escala;
    let ty = y + h - 12 - 12 * e;
    ops.push(fill(texto));
    const s1 = ajustar(fechaBoleto(d.inicia), 12 * e, ancho, true);
    ops.push(txt(L, ty, s1, fechaBoleto(d.inicia), true)); ty -= 14 * e;
    ops.push(txt(L, ty, 12 * e, hora(d.inicia), true)); ty -= 13 * e;
    if (d.lugar) { const s = ajustar(d.lugar, 9 * e, ancho, true); ops.push(txt(L, ty, s, d.lugar, true)); ty -= 11 * e; }
    if (d.puertas) { ops.push(txt(L, ty, 8 * e, `Puertas ${hora(d.puertas)}`)); ty -= 8 * e; }
    // Zona y precio, y folio
    const chip = `${b.zona ? `${b.zona} · ` : ""}${precioBoleto(Number(b.precio))}`;
    const cs = 7.5 * e, chipW = anchoTexto(chip, cs, true) + 14, chipH = cs + 7;
    ty -= chipH + 2;
    if (bn) ops.push("0 0 0 RG", "1.1 w", rrect(L, ty, chipW, chipH, chipH / 2), "S", fill("#000000"));
    else ops.push(fill(c.acento), rrect(L, ty, chipW, chipH, chipH / 2), "f", fill(sobre(c.acento)));
    ops.push(txt(L + 7, ty + 4.2, cs, chip, true));
    ops.push(fill(texto), txt(R - anchoTexto(b.folio, 6.8 * e, true), ty + 4.5, 6.8 * e, b.folio, true));
    // Nota
    ty -= 10 * e;
    const ns = 6.6 * e;
    for (const lin of wrap("Presenta el QR del frente en la entrada. Cada boleto es para una persona y solo para esta función.", Math.floor(ancho / (ns * 0.5))).slice(0, 2)) {
      ops.push(fill(bn ? "#000000" : c.texto), txt(L, ty, ns, lin)); ty -= ns + 2;
    }
    // Contacto en dos renglones: Web y TikTok arriba, IG y WhatsApp abajo.
    const ks = 6.3 * e, y2 = y + 9, y1 = y2 + ks + 4, lineaY = y1 + ks + 4;
    ops.push(bn ? "0 0 0 RG" : stroke(c.sup), "0.8 w", `${L.toFixed(2)} ${lineaY.toFixed(2)} m ${R.toFixed(2)} ${lineaY.toFixed(2)} l S`);
    const col2 = L + Math.max(anchoTexto(`Web ${d.web}`, ks, true), anchoTexto(`IG ${d.ig}`, ks, true)) + 12;
    const par = (px: number, py: number, k: string, v: string) => {
      if (!v) return;
      ops.push(fill(acento), txt(px, py, ks, k, true), fill(texto), txt(px + anchoTexto(k, ks, true) + 3, py, ks, v));
    };
    par(L, y1, "Web", d.web); par(col2, y1, "TikTok", d.tt);
    par(L, y2, "IG", d.ig); par(col2, y2, "WhatsApp", d.wa);
    ops.push("Q");
    return ops.join("\n");
  };

  const cs = celdas(n);
  const paginas: string[] = [];
  for (const hoja of enHojas(boletos, n)) {
    paginas.push([guias(n), ...hoja.map((b, i) => frente(b, cs[i]))].join("\n"));
    paginas.push([guias(n), ...espejo(hoja).map((b, i) => (b ? reverso(b, cs[i]) : ""))].join("\n"));
  }
  return escribirPdf(paginas, [darf, ...(obra ? [obra] : [])]);
}

/** PDF 1.4 carta con Helvetica (F1/F2) y las imágenes JPEG compartidas por todas las páginas. */
function escribirPdf(paginas: string[], imagenes: Img[]): Uint8Array {
  const objs: string[] = [];
  const add = (s: string) => { objs.push(s); return objs.length; };
  const catalog = add(""), pages = add("");
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const ims = imagenes.map((im) => ({ nombre: im.nombre, id: add(`<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpeg.length} >>\nstream\n${im.jpeg.toString("latin1")}\nendstream`) }));
  const xobj = ims.length ? ` /XObject << ${ims.map((i) => `/${i.nombre} ${i.id} 0 R`).join(" ")} >>` : "";
  const kids = paginas.map((content) => {
    const cid = add(`<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`);
    return add(`<< /Type /Page /Parent ${pages} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xobj} >> /Contents ${cid} 0 R >>`);
  });
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pages} 0 R >>`;
  objs[pages - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(Buffer.byteLength(out, "latin1")); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, "latin1");
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}
