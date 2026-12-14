/* eslint-disable @next/next/no-img-element -- dentro de ImageResponse (satori), no es una página */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { ImageResponse } from "next/og";
import sharp, { type Sharp } from "sharp";
import type { CSSProperties, ReactNode } from "react";
import { hora } from "./logistica-rules";
import { qrPath } from "./pdf-ticket";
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

const GUIA = px(1); // línea punteada de corte
const CORTE = inch(0.09); // margen entre la guía y el boleto

/** Dónde va cada boleto en la hoja (en píxeles de la imagen). */
function geometria(n: PorHoja) {
  const filas = n === 8 ? 4 : 3;
  const CW = HOJA_W / 2, CH = HOJA_H / filas;
  const x0 = (PAG_W - HOJA_W) / 2, y0 = (PAG_H - HOJA_H) / 2;
  const celda = (i: number) => ({ x: x0 + (i % 2) * (CW - GUIA), y: y0 + Math.floor(i / 2) * (CH - GUIA) });
  const dentro = GUIA + CORTE; // del borde de la celda al boleto
  return { CW, CH, celda, dentro, bw: CW - 2 * dentro, bh: CH - 2 * dentro };
}

/** Una página: cada celda en su lugar fijo, con o sin guías y fondo (sin fondo = capa transparente). */
function pagina(celdas: ReactNode[], n: PorHoja, conFondo: boolean) {
  const g = geometria(n);
  return (
    <div style={flex({ width: PAG_W, height: PAG_H, position: "relative", fontFamily: "Montserrat", ...(conFondo ? { background: "#ffffff" } : {}) })}>
      {celdas.map((c, i) => {
        const p = g.celda(i);
        return (
          <div key={i} style={flex({ position: "absolute", left: p.x, top: p.y, width: g.CW, height: g.CH, padding: CORTE,
            border: `${GUIA}px dashed ${conFondo ? "#9a9a9a" : "transparent"}` })}>{c}</div>
        );
      })}
    </div>
  );
}

/** Lo que va en el PDF de un lote. Para que sea rápido y ligero, la parte fija (fondo, logos, cuadros, fecha,
 *  contacto) se dibuja una sola vez por lote y va una sola vez en el PDF; de cada boleto solo se dibujan y se
 *  guardan los recortes que cambian (sección, fila, asiento, folio, zona y precio) y el QR va en vectores. */
export async function planHojas({ boletos, n, bn, d, logos }: Opciones): Promise<PlanHojas> {
  const c = d.colores;
  const seis = n === 6;
  const g = geometria(n);
  const cw = g.bw, ch = g.bh; // boleto
  const lado = inch(seis ? 1.45 : 1.25), qrLado = Math.round(inch(seis ? 1.22 : 1.05));
  const tinta = bn ? "#000000" : c.texto;
  const sobreAcento = textoSobre(c.acento);

  // Columna del QR: medidas fijas para saber dónde pegar cada QR.
  const qrPad = bn ? 0 : px(5);
  const qrCaja = qrLado + 2 * qrPad;
  const folioTam = pt(seis ? 8.5 : 7.5), folioH = folioTam * 1.3, qrGap = px(5);
  const qrTop = (ch - (qrCaja + qrGap + folioH)) / 2;
  const qrLeft = cw - lado + (lado - qrCaja) / 2;

  // Columna de datos: logo DARF, logo de la obra y los tres cuadros del asiento, con alturas fijas.
  const padX = inch(0.13), padTop = inch(0.13), padBot = inch(0.12);
  const infoW = cw - lado - padX * 2;
  const darfW = Math.min(px(seis ? 26 : 22) * (5289.9 / 744), infoW * 0.8), darfH = darfW * (744 / 5289.9);
  const etH = pt(5.8) * 1.35, valTam = pt(seis ? 20 : 16), valH = valTam * 1.1;
  const cuadroBorde = bn ? px(1.5) : 0;
  const asientoH = etH + valH + px(8) + cuadroBorde * 2;
  const obraH = ch - padTop - padBot - darfH - asientoH - px(12);
  const obraTam = logos.obra ? (() => {
    const r = Math.min(infoW / logos.obra.w, obraH / logos.obra.h);
    return { w: logos.obra.w * r, h: logos.obra.h * r };
  })() : null;
  const anchoSeccion = (infoW - px(8)) / (1 + 0.55 + 0.6) - px(10);
  const tamSeccion = (t: string) => Math.min(pt(seis ? 12 : 10), anchoSeccion / Math.max(1, t.length * 0.72));

  /** Frente de un boleto. capa "base": solo lo fijo; capa "datos": solo lo de cada boleto, en el mismo lugar. */
  const frente = (b: BoletoFisico | null, capa: "base" | "datos") => {
    const base = capa === "base";
    const a = b ? partesAsiento(b) : { seccion: "", fila: "", numero: "" };
    const cuadro = (et: string, valor: string, fl: number, chico = false) => (
      <div style={flex({ flex: fl, flexDirection: "column", alignItems: "center", borderRadius: px(7), padding: `${px(4)}px ${px(3)}px`,
        border: `${cuadroBorde}px solid ${base ? "#000000" : "transparent"}`, ...(base && !bn ? { background: c.sup } : {}) })}>
        <div style={flex({ height: etH, alignItems: "center" })}>
          {base ? <span style={{ fontSize: pt(5.8), fontWeight: 700, letterSpacing: pt(5.8) * 0.1, textTransform: "uppercase", color: bn ? "#000000" : c.acento }}>{et}</span> : null}
        </div>
        <div style={flex({ height: valH, alignItems: "center" })}>
          {base ? null : <span style={{ fontSize: chico ? tamSeccion(valor) : valTam, fontWeight: 900, lineHeight: 1, color: tinta }}>{valor}</span>}
        </div>
      </div>
    );
    return (
      <div style={flex({ position: "relative", width: cw, height: ch, borderRadius: px(10), ...(base ? { background: bn ? "#ffffff" : c.fondo } : {}) })}>
        <div style={flex({ position: "absolute", left: 0, top: 0, width: cw - lado, height: ch, flexDirection: "column", justifyContent: "space-between",
          padding: `${padTop}px ${padX}px ${padBot}px` })}>
          {base ? <img src={logos.darf} height={darfH} width={darfW} alt="" /> : <div style={{ height: darfH }} />}
          <div style={flex({ flex: 1, alignItems: "center", justifyContent: "center" })}>
            {!base ? null : logos.obra && obraTam ? <img src={logos.obra.src} width={obraTam.w} height={obraTam.h} alt="" />
              : <span style={{ fontWeight: 900, fontSize: pt(22), lineHeight: 0.95, textTransform: "uppercase", textAlign: "center", color: bn ? "#000000" : c.acento }}>{d.obra}</span>}
          </div>
          <div style={flex({ gap: px(4) })}>
            {cuadro("Sección", a.seccion, 1, true)}
            {cuadro("Fila", a.fila, 0.55)}
            {cuadro("Asiento", a.numero, 0.6)}
          </div>
        </div>
        {base ? (
          <div style={flex({ position: "absolute", left: cw - lado, top: 0, width: lado, height: ch,
            ...(bn ? { borderLeft: `${px(2)}px dashed #000000` } : { background: c.acento, borderTopRightRadius: px(10), borderBottomRightRadius: px(10) }) })} />
        ) : null}
        {base && !bn ? <div style={flex({ position: "absolute", left: qrLeft, top: qrTop, width: qrCaja, height: qrCaja, background: "#ffffff", borderRadius: px(5) })} /> : null}
        {!base && b ? (
          <div style={flex({ position: "absolute", left: cw - lado, top: qrTop + qrCaja + qrGap, width: lado, height: folioH, justifyContent: "center", alignItems: "center" })}>
            <span style={{ fontSize: folioTam, fontWeight: 800, letterSpacing: pt(7.5) * 0.1, lineHeight: 1, color: bn ? "#000000" : sobreAcento }}>{b.folio}</span>
          </div>
        ) : null}
        {base && bn ? <div style={{ position: "absolute", left: 0, top: 0, width: cw, height: ch, border: `${px(2)}px solid #000000`, borderRadius: px(10) }} /> : null}
      </div>
    );
  };

  const caja: CSSProperties = bn ? { background: "#ffffff", color: "#000000", border: `${px(2)}px solid #000000` } : { background: c.fondo, color: c.texto };
  const reverso = (b: BoletoFisico | null, plantilla = false) => {
    const oculto: CSSProperties = plantilla ? { color: "transparent", background: "transparent", borderColor: "transparent" } : {};
    if (!b) return <div style={flex({ width: cw, height: ch })} />;
    const chip = `${b.zona ? `${b.zona} · ` : ""}${precioBoleto(Number(b.precio))}`;
    const fs = seis ? 8.6 : 7.2;
    const dato = (et: string, v: string) => v
      ? <span style={{ fontSize: pt(fs), lineHeight: 1.45, whiteSpace: "nowrap" }}><b style={{ fontWeight: 800, color: bn ? "#000000" : c.acento, marginRight: pt(fs) * 0.35 }}>{et}</b>{v}</span>
      : <span style={{ fontSize: pt(fs), lineHeight: 1.45 }}> </span>;
    return (
      <div style={flex({ width: cw, height: ch, flexDirection: "column", justifyContent: "space-between", borderRadius: px(10), padding: `${inch(0.16)}px ${inch(0.18)}px`, ...caja })}>
        <div style={flex({ flexDirection: "column" })}>
          <span style={{ fontSize: pt(seis ? 17 : 13), fontWeight: 900, lineHeight: 1.1 }}>{fechaBoleto(d.inicia)}</span>
          <span style={{ fontSize: pt(seis ? 17 : 13), fontWeight: 900, lineHeight: 1.1 }}>{hora(d.inicia)}</span>
          {d.lugar ? <span style={{ fontSize: pt(seis ? 12 : 10.5), fontWeight: 700, marginTop: px(4) }}>{d.lugar}</span> : null}
          {d.puertas ? <span style={{ fontSize: pt(seis ? 11 : 9.5), marginTop: px(1) }}>Puertas {hora(d.puertas)}</span> : null}
        </div>
        <div style={flex({ justifyContent: "space-between", alignItems: "center" })}>
          <span style={{ fontSize: pt(seis ? 10.5 : 9), fontWeight: 800, padding: `${px(2)}px ${px(9)}px`, borderRadius: px(99),
            ...(bn ? { border: `${px(1.5)}px solid #000000` } : { background: c.acento, color: sobreAcento }), ...oculto }}>{chip}</span>
          <span style={{ fontSize: pt(8), fontWeight: 800, letterSpacing: pt(8) * 0.08, ...oculto }}>{b.folio}</span>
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
  const png = async (el: ReactNode) => Buffer.from(await new ImageResponse(el as React.ReactElement, { width: PAG_W, height: PAG_H, fonts }).arrayBuffer());
  const crudo = async (img: Buffer | Sharp) => {
    const { data } = await (Buffer.isBuffer(img) ? sharp(img) : img).flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return data;
  };
  const W = PAG_W;
  const imagenes: ImagenPdf[] = [];
  const guardar = async (rgb: Buffer, r: Caja): Promise<Parche> => {
    const jpg = await sharp(rgb, { raw: { width: PAG_W, height: PAG_H, channels: 3 } })
      .extract({ left: r.x, top: r.y, width: r.w, height: r.h }).jpeg({ quality: 88, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();
    imagenes.push({ jpg, w: r.w, h: r.h });
    return { img: imagenes.length - 1, ...r };
  };
  /** Recuadro (con 2 px de margen) de lo que cambia entre dos páginas dentro de una zona; null si nada. */
  const cambios = (a: Buffer, b: Buffer, z: Caja): Caja | null => {
    let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
    for (let y = z.y; y < z.y + z.h; y++) {
      for (let x = z.x; x < z.x + z.w; x++) {
        const i = (y * W + x) * 3;
        if (Math.abs(a[i] - b[i]) > 6 || Math.abs(a[i + 1] - b[i + 1]) > 6 || Math.abs(a[i + 2] - b[i + 2]) > 6) {
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) return null;
    const x = Math.max(z.x, x0 - 2), y = Math.max(z.y, y0 - 2);
    return { x, y, w: Math.min(z.x + z.w, x1 + 3) - x, h: Math.min(z.y + z.h, y1 + 3) - y };
  };
  const zona = (x: number, y: number, w: number, h: number): Caja => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) });

  // Lo fijo, una vez por lote: frentes sin datos y reversos sin zona, precio ni folio.
  const fijaFrente = await png(pagina(Array.from({ length: n }, () => frente(null, "base")), n, true));
  const ejemplo = boletos[0];
  const fijaReverso = await png(pagina(Array.from({ length: n }, () => reverso(ejemplo, true)), n, true));
  const [rgbFrente, rgbReverso] = await Promise.all([crudo(fijaFrente), crudo(fijaReverso)]);
  const fondoFrente = (await guardar(rgbFrente, zona(0, 0, PAG_W, PAG_H))).img;
  const fondoReverso = (await guardar(rgbReverso, zona(0, 0, PAG_W, PAG_H))).img;

  const paginas: PaginaPdf[] = [];
  for (const hoja of enHojas(boletos, n)) {
    // Frente: los datos de cada boleto encima de lo fijo; al PDF solo van los recortes que cambian y el QR en vectores.
    const rgbF = await crudo(sharp(fijaFrente).composite([{ input: await png(pagina(hoja.map((b) => frente(b, "datos")), n, false)) }]));
    const pf: PaginaPdf = { fondo: fondoFrente, parches: [], qrs: [], blancos: [] };
    for (let i = 0; i < n; i++) {
      const p = g.celda(i), bx = p.x + g.dentro, by = p.y + g.dentro;
      const b = hoja[i];
      if (!b) { pf.blancos.push(zona(p.x, p.y, g.CW, g.CH)); continue; }
      for (const z of [zona(bx, by, cw - lado, ch), zona(bx + cw - lado, by, lado, ch)]) {
        const r = cambios(rgbFrente, rgbF, z);
        if (r) pf.parches.push(await guardar(rgbF, r));
      }
      pf.qrs.push({ token: b.qr, x: bx + qrLeft + qrPad, y: by + qrTop + qrPad, lado: qrLado });
    }
    paginas.push(pf);

    // Reverso (en espejo): solo cambia la fila de zona · precio y folio.
    const esp = espejo(hoja);
    const rgbR = await crudo(await png(pagina(esp.map((b) => reverso(b)), n, true)));
    const pr: PaginaPdf = { fondo: fondoReverso, parches: [], qrs: [], blancos: [] };
    for (let i = 0; i < n; i++) {
      const p = g.celda(i);
      if (!esp[i]) { pr.blancos.push(zona(p.x, p.y, g.CW, g.CH)); continue; }
      const r = cambios(rgbReverso, rgbR, zona(p.x + g.dentro, p.y + g.dentro, cw, ch));
      if (r) pr.parches.push(await guardar(rgbR, r));
    }
    paginas.push(pr);
  }
  return { imagenes, paginas };
}

type Caja = { x: number; y: number; w: number; h: number };
type Parche = Caja & { img: number };
type ImagenPdf = { jpg: Buffer; w: number; h: number };
type PaginaPdf = { fondo: number; parches: Parche[]; qrs: { token: string; x: number; y: number; lado: number }[]; blancos: Caja[] };
export type PlanHojas = { imagenes: ImagenPdf[]; paginas: PaginaPdf[] };

/** PDF carta: cada página es la imagen fija (compartida) más sus recortes, rectángulos en blanco y QR en vectores. */
export function pdfDePlan({ imagenes, paginas }: PlanHojas): Uint8Array {
  const s = 72 / DPI; // píxel → punto
  const X = (v: number) => (v * s).toFixed(2);
  const Y = (y: number, h: number) => (792 - (y + h) * s).toFixed(2);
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
  // 1 catálogo, 2 páginas, 3.. imágenes, luego página y contenido por cada página.
  const imgObj = (i: number) => 3 + i;
  const pagObj = (k: number) => 3 + imagenes.length + k * 2;
  const total = 2 + imagenes.length + paginas.length * 2;
  obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
  obj(2, `<< /Type /Pages /Kids [${paginas.map((_, k) => `${pagObj(k)} 0 R`).join(" ")}] /Count ${paginas.length} >>`);
  imagenes.forEach((im, i) => obj(imgObj(i),
    `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpg.length} >>`, im.jpg));
  paginas.forEach((pg, k) => {
    const usadas = [...new Set([pg.fondo, ...pg.parches.map((p) => p.img)])];
    const ops = [`q 612 0 0 792 0 0 cm /I${pg.fondo} Do Q`];
    for (const p of pg.parches) ops.push(`q ${X(p.w)} 0 0 ${X(p.h)} ${X(p.x)} ${Y(p.y, p.h)} cm /I${p.img} Do Q`);
    for (const b of pg.blancos) ops.push(`1 1 1 rg ${X(b.x)} ${Y(b.y, b.h)} ${X(b.w)} ${X(b.h)} re f`);
    for (const q of pg.qrs) ops.push(qrPath(q.token, Number(X(q.x)), Number(Y(q.y, q.lado)), Number(X(q.lado))));
    const cont = deflateSync(Buffer.from(ops.join("\n"), "latin1"));
    obj(pagObj(k), `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << ${usadas.map((i) => `/I${i} ${imgObj(i)} 0 R`).join(" ")} >> >> /Contents ${pagObj(k) + 1} 0 R >>`);
    obj(pagObj(k) + 1, `<< /Length ${cont.length} /Filter /FlateDecode >>`, cont);
  });
  const xref = len;
  add(`xref\n0 ${total + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= total; i++) add(`${String(offs[i]).padStart(10, "0")} 00000 n \n`);
  add(`trailer\n<< /Size ${total + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Uint8Array(Buffer.concat(partes));
}

/** Las hojas de un lote como PDF carta listo para imprimir a doble cara. */
export async function hojasPdf(o: Opciones): Promise<Uint8Array> {
  return pdfDePlan(await planHojas(o));
}
