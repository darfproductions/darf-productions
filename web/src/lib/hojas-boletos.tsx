/* eslint-disable @next/next/no-img-element -- dentro de ImageResponse (satori), no es una página */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import QRCode from "qrcode";
import sharp from "sharp";
import type { CSSProperties, ReactNode } from "react";
import { hora } from "./logistica-rules";
import { textoSobre } from "./ticket-design";
import { espejo, enHojas, fechaBoleto, partesAsiento, precioBoleto, type BoletoFisico, type PorHoja } from "./venta-fisica-rules";

// Hojas de boletos impresos (0169) como PDF carta. Cada hoja se dibuja como imagen con el diseño aprobado y la
// letra de la marca (Montserrat), igual que la medalla (ImageResponse), y el PDF solo la coloca a tamaño carta: así
// se imprime idéntico en cualquier teléfono o computadora (como página web, cada navegador la escalaba y la cortaba).
// A doble cara: por cada hoja, una página de frentes y una de reversos en espejo para voltear por el lado largo.

export type DatosHojas = {
  obra: string; inicia: string; lugar: string | null; puertas: string | null;
  colores: { fondo: string; sup: string; texto: string; acento: string };
  web: string; ig: string; tt: string; wa: string;
};
/** Logos listos (ver prepararLogos): DARF como SVG y el de la obra como PNG con sus medidas. */
export type LogosHojas = { darf: string; obra: { src: string; w: number; h: number } | null };

const DPI = 200; // nítido al imprimir y ligero
const K = DPI / 96; // 1 px de CSS
const px = (v: number) => v * K;
const pt = (v: number) => v * (4 / 3) * K;
const inch = (v: number) => v * DPI;
const PAG_W = inch(8.5), PAG_H = inch(11);
const HOJA_W = inch(7.6), HOJA_H = inch(10); // área de boletos, centrada

let fuentes: Promise<{ name: string; data: Buffer; weight: 400 | 700 | 800 | 900 }[]> | null = null;
function cargarFuentes() {
  const f = (archivo: string, weight: 400 | 700 | 800 | 900) =>
    readFile(path.join(process.cwd(), "assets/fuentes", archivo)).then((data) => ({ name: "Montserrat", data, weight }));
  fuentes ??= Promise.all([f("Montserrat-Regular.ttf", 400), f("Montserrat-Bold.ttf", 700), f("Montserrat-ExtraBold.ttf", 800), f("Montserrat-Black.ttf", 900)])
    .catch((e) => { fuentes = null; throw e; });
  return fuentes;
}

/** DARF (SVG horizontal en blanco) y el logo de la obra, listos para las hojas. En blanco y negro los dos van en
 *  negro sólido (la silueta), sin grises que la impresora aclare. */
export async function prepararLogos(darfBlancoSvg: string | null, obra: Buffer | null, bn: boolean): Promise<LogosHojas> {
  const darfSvg = darfBlancoSvg ?? `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>`;
  // Ya como PNG: resvg dibuja lento los SVG de muchos trazos, y el logo se repite en cada boleto.
  const darfPng = await sharp(Buffer.from(bn ? darfSvg.replace(/#FFFFFF|#FFF\b|white/gi, "#000000") : darfSvg), { density: 600 }).resize({ height: 140 }).png().toBuffer();
  const darf = `data:image/png;base64,${darfPng.toString("base64")}`;
  if (!obra) return { darf, obra: null };
  const base = sharp(obra, { density: 300 }).resize({ width: 900, height: 500, fit: "inside", withoutEnlargement: true });
  const { data, info } = await base.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let png: Buffer;
  if (bn) {
    // Silueta: negro donde hay logo. Si la imagen no trae transparencia, lo oscuro del dibujo cuenta como logo.
    const opaco = (() => { for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return false; return true; })();
    const out = Buffer.alloc(data.length);
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      out[i] = out[i + 1] = out[i + 2] = 0;
      out[i + 3] = opaco ? (lum < 200 ? 255 : 0) : data[i + 3];
    }
    png = await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  } else {
    png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer();
  }
  return { darf, obra: { src: `data:image/png;base64,${png.toString("base64")}`, w: info.width, h: info.height } };
}

type Opciones = { boletos: BoletoFisico[]; n: PorHoja; bn: boolean; d: DatosHojas; logos: LogosHojas };

const flex = (s: CSSProperties): CSSProperties => ({ display: "flex", ...s });

/** Una página (frentes o reversos) como imagen. */
function pagina(celdas: ReactNode[], n: PorHoja) {
  const filas = n === 8 ? 4 : 3;
  const cw = HOJA_W / 2, ch = HOJA_H / filas;
  return (
    <div style={flex({ width: PAG_W, height: PAG_H, background: "#ffffff", alignItems: "center", justifyContent: "center", fontFamily: "Montserrat" })}>
      <div style={flex({ width: HOJA_W, height: HOJA_H, flexWrap: "wrap" })}>
        {celdas.map((c, i) => (
          <div key={i} style={flex({ width: cw, height: ch, padding: inch(0.09), border: `${px(1)}px dashed #9a9a9a`, marginLeft: i % 2 ? -px(1) : 0, marginTop: i > 1 ? -px(1) : 0 })}>{c}</div>
        ))}
      </div>
    </div>
  );
}

export async function hojasImagenes({ boletos, n, bn, d, logos }: Opciones): Promise<Buffer[]> {
  const c = d.colores;
  const seis = n === 6;
  const filas = seis ? 3 : 4;
  const cw = HOJA_W / 2 - inch(0.18), ch = HOJA_H / filas - inch(0.18); // boleto sin el margen de corte
  const lado = inch(seis ? 1.45 : 1.25), qrLado = inch(seis ? 1.22 : 1.05);
  const tinta = bn ? "#000000" : c.texto;
  const sobreAcento = textoSobre(c.acento);
  const caja: CSSProperties = bn ? { background: "#ffffff", color: "#000000", border: `${px(2)}px solid #000000` } : { background: c.fondo, color: c.texto };
  const qrs = new Map(await Promise.all(boletos.map(async (b) =>
    [b.id, `data:image/png;base64,${(await QRCode.toBuffer(b.qr, { type: "png", width: Math.round(qrLado), margin: bn ? 0 : 1, errorCorrectionLevel: "M" })).toString("base64")}`] as const)));

  // Medidas del logo de la obra dentro de su espacio (la imagen necesita ancho y alto fijos).
  const padX = inch(0.13);
  const infoW = cw - lado - padX * 2 - (bn ? px(4) : 0);
  const darfW = Math.min(px(seis ? 26 : 22) * (5289.9 / 744), infoW * 0.8), darfH = darfW * (744 / 5289.9);
  const asientoH = pt(5.8) * 1.3 + pt(seis ? 20 : 16) * 1.05 + px(8) + (bn ? px(3) : 0);
  const obraH = ch - inch(0.25) - darfH - asientoH - px(10) - (bn ? px(4) : 0);
  const obraTam = (() => {
    if (!logos.obra) return null;
    const r = Math.min(infoW / logos.obra.w, obraH / logos.obra.h);
    return { w: logos.obra.w * r, h: logos.obra.h * r };
  })();

  const anchoSeccion = (infoW - px(8)) / (1 + 0.55 + 0.6) - px(10);
  const tamSeccion = (t: string) => Math.min(pt(seis ? 12 : 10), anchoSeccion / Math.max(1, t.length * 0.72));

  const frente = (b: BoletoFisico) => {
    const a = partesAsiento(b);
    const cuadro = (et: string, valor: string, fl: number, chico = false) => (
      <div style={flex({ flex: fl, flexDirection: "column", alignItems: "center", justifyContent: "center", borderRadius: px(7), padding: `${px(4)}px ${px(3)}px`,
        ...(bn ? { border: `${px(1.5)}px solid #000000` } : { background: c.sup }) })}>
        <span style={{ fontSize: pt(5.8), fontWeight: 700, letterSpacing: pt(5.8) * 0.1, textTransform: "uppercase", color: bn ? "#000000" : c.acento }}>{et}</span>
        <span style={{ fontSize: chico ? tamSeccion(valor) : pt(seis ? 20 : 16), fontWeight: 900, lineHeight: chico ? 1.6 : 1.05, textAlign: "center" }}>{valor}</span>
      </div>
    );
    return (
      <div style={flex({ flex: 1, borderRadius: px(10), overflow: "hidden", ...caja })}>
        <div style={flex({ flex: 1, flexDirection: "column", justifyContent: "space-between", padding: `${inch(0.13)}px ${padX}px ${inch(0.12)}px` })}>
          <img src={logos.darf} height={darfH} width={darfW} alt="" />
          <div style={flex({ flex: 1, alignItems: "center", justifyContent: "center" })}>
            {logos.obra && obraTam ? <img src={logos.obra.src} width={obraTam.w} height={obraTam.h} alt="" />
              : <span style={{ fontWeight: 900, fontSize: pt(22), lineHeight: 0.95, textTransform: "uppercase", textAlign: "center", color: bn ? "#000000" : c.acento }}>{d.obra}</span>}
          </div>
          <div style={flex({ gap: px(4) })}>
            {cuadro("Sección", a.seccion, 1, true)}
            {cuadro("Fila", a.fila, 0.55)}
            {cuadro("Asiento", a.numero, 0.6)}
          </div>
        </div>
        <div style={flex({ width: lado, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: px(5), padding: px(8),
          ...(bn ? { borderLeft: `${px(2)}px dashed #000000` } : { background: c.acento, color: sobreAcento }) })}>
          <div style={flex({ background: "#ffffff", padding: bn ? 0 : px(5), borderRadius: px(5) })}>
            <img src={qrs.get(b.id)} width={qrLado} height={qrLado} alt="" />
          </div>
          <span style={{ fontSize: pt(seis ? 8.5 : 7.5), fontWeight: 800, letterSpacing: pt(7.5) * 0.1 }}>{b.folio}</span>
        </div>
      </div>
    );
  };

  const reverso = (b: BoletoFisico | null) => {
    if (!b) return <div style={flex({ flex: 1 })} />;
    const chip = `${b.zona ? `${b.zona} · ` : ""}${precioBoleto(Number(b.precio))}`;
    const fs = seis ? 8.6 : 7.2;
    const dato = (et: string, v: string) => v
      ? <span style={{ fontSize: pt(fs), lineHeight: 1.45, whiteSpace: "nowrap" }}><b style={{ fontWeight: 800, color: bn ? "#000000" : c.acento, marginRight: pt(fs) * 0.35 }}>{et}</b>{v}</span>
      : <span style={{ fontSize: pt(fs), lineHeight: 1.45 }}> </span>;
    return (
      <div style={flex({ flex: 1, flexDirection: "column", justifyContent: "space-between", borderRadius: px(10), padding: `${inch(0.16)}px ${inch(0.18)}px`, ...caja })}>
        <div style={flex({ flexDirection: "column" })}>
          <span style={{ fontSize: pt(seis ? 17 : 13), fontWeight: 900, lineHeight: 1.1 }}>{fechaBoleto(d.inicia)}</span>
          <span style={{ fontSize: pt(seis ? 17 : 13), fontWeight: 900, lineHeight: 1.1 }}>{hora(d.inicia)}</span>
          {d.lugar ? <span style={{ fontSize: pt(seis ? 12 : 10.5), fontWeight: 700, marginTop: px(4) }}>{d.lugar}</span> : null}
          {d.puertas ? <span style={{ fontSize: pt(seis ? 11 : 9.5), marginTop: px(1) }}>Puertas {hora(d.puertas)}</span> : null}
        </div>
        <div style={flex({ justifyContent: "space-between", alignItems: "center" })}>
          <span style={{ fontSize: pt(seis ? 10.5 : 9), fontWeight: 800, padding: `${px(2)}px ${px(9)}px`, borderRadius: px(99),
            ...(bn ? { border: `${px(1.5)}px solid #000000` } : { background: c.acento, color: sobreAcento }) }}>{chip}</span>
          <span style={{ fontSize: pt(8), fontWeight: 800, letterSpacing: pt(8) * 0.08 }}>{b.folio}</span>
        </div>
        <span style={{ fontSize: pt(seis ? 10 : 8), lineHeight: 1.3, opacity: bn ? 1 : 0.8 }}>Presenta el QR del frente en la entrada. Cada boleto es para una persona y solo para esta función.</span>
        <div style={flex({ gap: px(14), paddingTop: px(5), borderTop: `${px(1)}px solid ${bn ? "#000000" : c.sup}`, color: tinta })}>
          <div style={flex({ flexDirection: "column" })}>{dato("Web", d.web)}{dato("IG", d.ig)}</div>
          <div style={flex({ flexDirection: "column" })}>{dato("TikTok", d.tt)}{dato("WhatsApp", d.wa)}</div>
        </div>
      </div>
    );
  };

  const fonts = await cargarFuentes();
  const dibujar = async (el: ReactNode) => {
    const png = Buffer.from(await new ImageResponse(el as React.ReactElement, { width: PAG_W, height: PAG_H, fonts }).arrayBuffer());
    return sharp(png).flatten({ background: "#ffffff" }).jpeg({ quality: 90, chromaSubsampling: "4:4:4" }).toBuffer();
  };
  const paginas: Buffer[] = [];
  for (const hoja of enHojas(boletos, n)) {
    paginas.push(await dibujar(pagina(hoja.map((b) => frente(b)), n)));
    paginas.push(await dibujar(pagina(espejo(hoja).map(reverso), n)));
  }
  return paginas;
}

/** PDF carta con una imagen a página completa por página. */
export function pdfDeImagenes(jpgs: Buffer[], w: number, h: number): Uint8Array {
  const partes: Buffer[] = [];
  const offs: number[] = [];
  let len = 0;
  const add = (b: Buffer | string) => { const x = typeof b === "string" ? Buffer.from(b, "latin1") : b; partes.push(x); len += x.length; };
  const obj = (num: number, cuerpo: string, stream?: Buffer) => {
    offs[num] = len;
    add(`${num} 0 obj\n${cuerpo}\n`);
    if (stream) { add("stream\n"); add(stream); add("\nendstream\n"); }
    add("endobj\n");
  };
  add("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const total = 2 + jpgs.length * 3;
  const kids = jpgs.map((_, i) => `${3 + i * 3} 0 R`).join(" ");
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${jpgs.length} >>`);
  jpgs.forEach((jpg, i) => {
    const p = 3 + i * 3;
    const cont = Buffer.from("q 612 0 0 792 0 0 cm /Im Do Q", "latin1");
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
    obj(p + 1, `<< /Length ${cont.length} >>`, cont);
    obj(p + 2, `<< /Type /XObject /Subtype /Image /Width ${Math.round(w)} /Height ${Math.round(h)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  });
  const xref = len;
  add(`xref\n0 ${total + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= total; i++) add(`${String(offs[i]).padStart(10, "0")} 00000 n \n`);
  add(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Uint8Array(Buffer.concat(partes));
}

/** Las hojas de un lote como PDF carta listo para imprimir a doble cara. */
export async function hojasPdf(o: Opciones): Promise<Uint8Array> {
  return pdfDeImagenes(await hojasImagenes(o), PAG_W, PAG_H);
}
