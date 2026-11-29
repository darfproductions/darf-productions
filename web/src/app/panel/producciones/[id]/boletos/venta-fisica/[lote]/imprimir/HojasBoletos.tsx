/* eslint-disable @next/next/no-img-element -- logos y QR para imprimir (data URL y kit de la obra) */
import { textoSobre } from "@/lib/ticket-design";
import { hora } from "@/lib/logistica-rules";
import { enHojas, espejo, fechaBoleto, partesAsiento, precioBoleto, type BoletoFisico, type PorHoja } from "@/lib/venta-fisica-rules";

export type DatosHojas = {
  obra: string; inicia: string; lugar: string | null; puertas: string | null; logoObra: string | null;
  colores: { fondo: string; sup: string; texto: string; acento: string };
  web: string; ig: string; tt: string; wa: string;
};

// Hojas de boletos impresos (0169), a doble cara: por cada hoja, una página de frentes (logos, asiento y QR) y una de
// reversos (función, lugar, zona y precio, contacto) en espejo para voltear por el lado largo. Sin datos de la base:
// lo arma la página de imprimir.
export function HojasBoletos({ boletos, qrs, n, bn, d }: { boletos: BoletoFisico[]; qrs: Map<string, string>; n: PorHoja; bn: boolean; d: DatosHojas }) {
  const c = d.colores;
  const l = { obra: d.obra, inicia: d.inicia, lugar: d.lugar };
  const logoObra = d.logoObra;
  const h = d.puertas ? { puertas: d.puertas } : null;
  const { web, ig, tt, wa } = d;
  const hojas = enHojas(boletos, n);
  const css = `
  @page { size: letter; margin: 0; }
  @media print {
    body * { visibility: hidden !important; }
    #hojas, #hojas * { visibility: visible !important; }
    #hojas { position: absolute; left: 0; top: 0; }
    .hoja { margin: 0 !important; box-shadow: none !important; }
  }
  #hojas { display: flex; flex-direction: column; gap: 24px; }
  .hoja { width: 8.5in; height: 11in; padding: 0.3in; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); background: #fff; color: #000; page-break-after: always; break-after: page; overflow: hidden; font-family: Montserrat, Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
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
  .lado { flex: none; width: 1.35in; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; padding: 8px; }
  .lado img { width: 1.12in; height: 1.12in; }
  .folio { font-size: 7.5pt; font-weight: 800; letter-spacing: .1em; }
  .r .b { flex-direction: column; justify-content: space-between; padding: 0.16in 0.18in; gap: 6px; }
  .r .cuando { font-weight: 900; line-height: 1.1; font-size: 14pt; }
  .r .vf-chip { font-size: 9pt; font-weight: 800; padding: 2px 8px; border-radius: 99px; white-space: nowrap; }
  .r .nota { font-size: 8pt; line-height: 1.3; }
  .r .contacto { display: grid; grid-template-columns: auto auto; justify-content: start; column-gap: 16px; row-gap: 2px; font-size: 7.8pt; line-height: 1.45; padding-top: 5px; }
  .r .contacto span { white-space: nowrap; }
  .r .contacto b { font-weight: 800; }
  .h6 .asiento b { font-size: 20pt; } .h6 .lado { width: 1.7in; } .h6 .lado img { width: 1.45in; height: 1.45in; }
  .h6 .r .cuando { font-size: 17pt; } .h6 .r .nota { font-size: 10pt; } .h6 .r .contacto { font-size: 9.2pt; }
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
    return (
      <div key={b.id} className="celda"><div className="b">
        <div className="info">
          <img className="darf-h" src={bn ? "/marca/darf-horizontal.svg" : "/marca/darf-horizontal-blanco.svg"} alt="DARF Productions" />
          <div className="obra-logo">{logoObra ? <img src={logoObra} alt={l.obra} /> : <p className="obra-txt">{l.obra}</p>}</div>
          <div className="asiento">
            <div><small>Sección</small><b className="sec">{a.seccion}</b></div>
            <div style={{ flex: 0.55 }}><small>Fila</small><b>{a.fila}</b></div>
            <div style={{ flex: 0.6 }}><small>Asiento</small><b>{a.numero}</b></div>
          </div>
        </div>
        <div className="lado"><img src={qrs.get(b.id)} alt={`QR ${b.folio}`} /><span className="folio">{b.folio}</span></div>
      </div></div>
    );
  };
  const reverso = (b: BoletoFisico | null, i: number) => b ? (
    <div key={b.id + "-r"} className="celda"><div className="b">
      <div>
        <p className="cuando">{fechaBoleto(l.inicia)}<br />{hora(l.inicia)}</p>
        {l.lugar && <p style={{ fontSize: n === 6 ? "12pt" : "10.5pt", fontWeight: 700, marginTop: 3 }}>{l.lugar}</p>}
        {h && <p style={{ fontSize: n === 6 ? "11pt" : "9.5pt" }}>Puertas {hora(h.puertas)}</p>}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <span className="vf-chip">{b.zona ? `${b.zona} · ` : ""}{precioBoleto(Number(b.precio))}</span>
        <span style={{ fontSize: "8pt", fontWeight: 800, letterSpacing: ".08em" }}>{b.folio}</span>
      </div>
      <p className="nota">Presenta el QR del frente en la entrada. Cada boleto es para una persona y solo para esta función.</p>
      {/* Arriba web y TikTok, abajo IG y WhatsApp: la segunda columna empieza a la izquierda para que el número quepa. */}
      <div className="contacto">
        <span><b>Web</b> {web}</span><span>{tt && <><b>TikTok</b> {tt}</>}</span>
        <span>{ig && <><b>IG</b> {ig}</>}</span><span>{wa && <><b>WhatsApp</b> {wa}</>}</span>
      </div>
    </div></div>
  ) : <div key={`vacia-${i}`} className="celda vacia" />;

  return (
    <div id="hojas">
      <style>{css}</style>
      {hojas.map((hoja, i) => (
        <div key={i} className="contents">
          <section className={`hoja h${n} ${bn ? "n" : "c"} f`}>{hoja.map(frente)}</section>
          <section className={`hoja h${n} ${bn ? "n" : "c"} r`}>{espejo(hoja).map(reverso)}</section>
        </div>
      ))}
    </div>
  );
}
