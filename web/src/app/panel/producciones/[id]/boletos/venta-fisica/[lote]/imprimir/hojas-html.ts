import { textoSobre } from "@/lib/ticket-design";
import { hora } from "@/lib/logistica-rules";
import { enHojas, espejo, fechaBoleto, partesAsiento, precioBoleto, type BoletoFisico, type PorHoja } from "@/lib/venta-fisica-rules";

export type DatosHojas = {
  obra: string; inicia: string; lugar: string | null; puertas: string | null; logoObra: string | null;
  colores: { fondo: string; sup: string; texto: string; acento: string };
  web: string; ig: string; tt: string; wa: string;
};

const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

// Hojas de boletos impresos (0169), a doble cara, como texto HTML (la ruta ../hojas las sirve como documento aparte,
// sin el encabezado ni el menú del sitio). Por cada hoja, una página de frentes (logos, asiento y QR) y una de
// reversos (función, lugar, zona y precio, contacto) en espejo para voltear por el lado largo.
export function hojasHtml({ boletos, qrs, n, bn, d }: { boletos: BoletoFisico[]; qrs: Map<string, string>; n: PorHoja; bn: boolean; d: DatosHojas }): string {
  const c = d.colores;
  const l = { obra: d.obra, inicia: d.inicia, lugar: d.lugar };
  const logoObra = d.logoObra;
  const h = d.puertas ? { puertas: d.puertas } : null;
  const { web, ig, tt, wa } = d;
  const hojas = enHojas(boletos, n);
  const css = `
  /* Margen de 0.45 in: aunque el navegador (sobre todo en el teléfono) ponga su propio margen o la línea con la
     dirección, cada hoja cabe completa en su página. La hoja mide un poco menos que el área imprimible. */
  @page { size: letter; margin: 0.45in; }
  @media print { #hojas { gap: 0 !important; } .hoja { margin: 0 !important; box-shadow: none !important; } }
  #hojas { display: flex; flex-direction: column; align-items: center; gap: 24px; }
  .hoja { width: 7.5in; height: 9.9in; padding: 0; box-shadow: 0 4px 24px rgba(0,0,0,.35); display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); background: #fff; color: #000; page-break-after: always; break-after: page; overflow: hidden; font-family: Montserrat, Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .h8 { grid-template-rows: repeat(4, minmax(0, 1fr)); } .h6 { grid-template-rows: repeat(3, minmax(0, 1fr)); }
  .celda { padding: 0.09in; border: 1px dashed #999; display: flex; min-width: 0; min-height: 0; }
  .b { flex: 1; display: flex; border-radius: 10px; overflow: hidden; min-width: 0; }
  .vacia { border-color: transparent; }
  .f .info { flex: 1; display: flex; flex-direction: column; justify-content: space-between; gap: 5px; padding: 0.13in 0.13in 0.12in; min-width: 0; }
  .f .darf-h { height: 22px; width: auto; align-self: flex-start; }
  .f .obra-logo { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
  .f .obra-logo img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .f .obra-txt { font-weight: 900; text-transform: uppercase; line-height: .95; text-align: center; font-size: 22pt; }
  .asiento { display: flex; gap: 4px; }
  .asiento div { flex: 1; min-width: 0; border-radius: 7px; padding: 4px 3px; text-align: center; }
  .asiento small { display: block; font-size: 5.8pt; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; }
  .asiento b { display: block; font-weight: 900; line-height: 1.05; font-size: 16pt; }
  .asiento b.sec { font-size: 9.5pt; overflow-wrap: anywhere; }
  .lado { flex: none; width: 1.25in; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; padding: 8px; }
  .lado img { width: 1.05in; height: 1.05in; }
  .folio { font-size: 7.5pt; font-weight: 800; letter-spacing: .1em; }
  .r .b { flex-direction: column; justify-content: space-between; padding: 0.16in 0.18in; gap: 6px; }
  .r .cuando { font-weight: 900; line-height: 1.1; font-size: 13pt; }
  .r .vf-chip { font-size: 9pt; font-weight: 800; padding: 2px 8px; border-radius: 99px; white-space: nowrap; }
  .r .nota { font-size: 8pt; line-height: 1.3; }
  .r .contacto { display: grid; grid-template-columns: auto auto; justify-content: start; column-gap: 12px; row-gap: 2px; font-size: 7.2pt; line-height: 1.45; padding-top: 5px; }
  .r .contacto span { white-space: nowrap; }
  .r .contacto b { font-weight: 800; }
  .h6 .asiento b { font-size: 20pt; } .h6 .lado { width: 1.6in; } .h6 .lado img { width: 1.38in; height: 1.38in; }
  .h6 .r .cuando { font-size: 17pt; } .h6 .r .nota { font-size: 10pt; } .h6 .r .contacto { font-size: 8.6pt; }
  .c .b { background: ${c.fondo}; color: ${c.texto}; }
  .c .asiento div { background: ${c.sup}; } .c .asiento small { color: ${c.acento}; }
  .c .lado { background: ${c.acento}; color: ${textoSobre(c.acento)}; } .c .lado img { background: #fff; padding: 5px; border-radius: 5px; }
  .c .obra-txt { color: ${c.acento}; }
  .c.r .vf-chip { background: ${c.acento}; color: ${textoSobre(c.acento)}; } .c.r .nota { opacity: .8; }
  .c.r .contacto { border-top: 1px solid ${c.sup}; } .c.r .contacto b { color: ${c.acento}; }
  .n .b { background: #fff; color: #000; border: 2px solid #000; }
  .n .darf-h { filter: brightness(0); }
  .n .obra-logo img { filter: grayscale(1) brightness(.45) contrast(2.2); }
  .n .asiento div { border: 1.5px solid #000; }
  .n .lado { border-left: 2px dashed #000; }
  .n.r .vf-chip { border: 1.5px solid #000; } .n.r .contacto { border-top: 1px solid #000; }
  `;


  const frente = (b: BoletoFisico) => {
    const a = partesAsiento(b);
    return `<div class="celda"><div class="b">
      <div class="info">
        <img class="darf-h" src="${bn ? "/marca/darf-horizontal.svg" : "/marca/darf-horizontal-blanco.svg"}" alt="DARF Productions">
        <div class="obra-logo">${logoObra ? `<img src="${esc(logoObra)}" alt="${esc(l.obra)}">` : `<p class="obra-txt">${esc(l.obra)}</p>`}</div>
        <div class="asiento">
          <div><small>Sección</small><b class="sec">${esc(a.seccion)}</b></div>
          <div style="flex:.55"><small>Fila</small><b>${esc(a.fila)}</b></div>
          <div style="flex:.6"><small>Asiento</small><b>${esc(a.numero)}</b></div>
        </div>
      </div>
      <div class="lado"><img src="${qrs.get(b.id) ?? ""}" alt="QR ${esc(b.folio)}"><span class="folio">${esc(b.folio)}</span></div>
    </div></div>`;
  };
  const reverso = (b: BoletoFisico | null) => b ? `<div class="celda"><div class="b">
      <div>
        <p class="cuando">${esc(fechaBoleto(l.inicia))}<br>${esc(hora(l.inicia))}</p>
        ${l.lugar ? `<p style="font-size:${n === 6 ? "12pt" : "10.5pt"};font-weight:700;margin-top:3px">${esc(l.lugar)}</p>` : ""}
        ${h ? `<p style="font-size:${n === 6 ? "11pt" : "9.5pt"}">Puertas ${esc(hora(h.puertas))}</p>` : ""}
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <span class="vf-chip">${b.zona ? `${esc(b.zona)} · ` : ""}${esc(precioBoleto(Number(b.precio)))}</span>
        <span style="font-size:8pt;font-weight:800;letter-spacing:.08em">${esc(b.folio)}</span>
      </div>
      <p class="nota">Presenta el QR del frente en la entrada. Cada boleto es para una persona y solo para esta función.</p>
      <div class="contacto">
        <span><b>Web</b> ${esc(web)}</span><span>${tt ? `<b>TikTok</b> ${esc(tt)}` : ""}</span>
        <span>${ig ? `<b>IG</b> ${esc(ig)}` : ""}</span><span>${wa ? `<b>WhatsApp</b> ${esc(wa)}` : ""}</span>
      </div>
    </div></div>` : `<div class="celda vacia"></div>`;

  const clase = `h${n} ${bn ? "n" : "c"}`;
  return `<div id="hojas"><style>${css}</style>${hojas.map((hoja) =>
    `<section class="hoja ${clase} f">${hoja.map(frente).join("")}</section><section class="hoja ${clase} r">${espejo(hoja).map(reverso).join("")}</section>`).join("")}</div>`;
}
