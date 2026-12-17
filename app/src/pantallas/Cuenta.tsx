import { leerCredencialAcademy, useAcademy } from "~/lib/academy";
import { useState } from "react";
import { salir } from "~/lib/push";
import { ActivarAvisos } from "~/pantallas/Notificaciones";
import { Link, useNavigate } from "react-router";
import { Capacitor } from "@capacitor/core";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { Pagina } from "~/pantallas/Paginas";
import { useApariencia } from "~/lib/apariencia";
import { leerResumen } from "~/lib/cuenta";
import { ESTILO_NIVEL, nivelTarjeta, subtituloTarjeta } from "~/lib/credencial-nivel";
import { TarjetaCredencial } from "~/componentes/TarjetaCredencial";
import { OfertasPapel } from "~/componentes/OfertasPapel";
import { walletDelTelefono } from "~/lib/archivos";
import { useEquipo } from "~/lib/equipo-contexto";
import { env } from "~/lib/env";
import { supabase } from "~/lib/supabase";
import { nombreDe, useSesion } from "~/lib/sesion";
import type { Preferencia } from "~/lib/tema";
import { abrir, useCarga } from "~/lib/usar";
import { elegirIcono, iconoPorEstatus, preferenciaIcono, type PreferenciaIcono } from "~/lib/widgets";

// Cuenta: solo lo personal. Perfil, credencial con QR, compras, Club Fan, audiciones y avisos; Ajustes y Ayuda en
// pantallas aparte. Lo de trabajar o estar en una obra (honorarios, contratos, requisitos, ventas…) vive en la cuarta
// pestaña ("Equipo › Lo mío" o "Mi obra"; ver LoMio.tsx).

const APARIENCIAS: { id: Preferencia; texto: string; icono: NombreIcono }[] = [
  { id: "auto", texto: "Auto", icono: "auto" },
  { id: "dia", texto: "Día", icono: "sol" },
  { id: "noche", texto: "Noche", icono: "luna" },
];

export function Cuenta() {
  const { sesion } = useSesion();
  const { equipo, obras } = useEquipo();
  const navegar = useNavigate();
  const uid = sesion?.user.id ?? null;
  const { datos } = useCarga(() => (uid ? leerResumen(uid) : Promise.resolve(null)), [uid]);
  const { datos: nuevas } = useCarga(async () => {
    if (!uid) return 0;
    const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    return count ?? 0;
  }, [uid]);
  const nombre = datos?.perfil?.nombre ?? nombreDe(sesion);
  const c = datos?.credencial ?? null;
  const socio = c?.socio ?? null;
  // Sin cuarta pestaña pero con algo "de DARF" (vendedor, honorarios, requisitos…): se llega desde aquí.
  const loMioAqui = !equipo && obras.length === 0 && !!datos && (datos.honorarios || datos.nomina || !!datos.requisitos || datos.contratos > 0 || datos.ventas.some((v) => v.production_id));

  const nivel = c ? nivelTarjeta(c) : null;
  const ambiente = nivel ? ESTILO_NIVEL[nivel].ambiente : ESTILO_NIVEL.equipo.ambiente;
  const quien = !sesion ? null : socio ? `Socio Club Fan · desde ${new Date(socio.desde).getFullYear()}` : c ? subtituloTarjeta(c) : "Ver y editar mis datos";
  const mio = datos && loMioAqui ? datos : null;
  const wallet = walletDelTelefono();

  return (
    <main className="pantalla">
      <div aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto 0", height: 560, background: `${ambiente}, linear-gradient(180deg, var(--ambiente-base, transparent), transparent)`, pointerEvents: "none" }} />
      <div className="contenido" style={{ position: "relative", gap: 22 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: 46 }}>
          <h1 className="titulo-grande" style={{ margin: 0 }}>Cuenta</h1>
          {sesion && (
            <Link to="/notificaciones" className="circulo" aria-label={nuevas ? `Notificaciones, ${nuevas} sin leer` : "Notificaciones"} style={{ position: "relative" }}>
              <Icono nombre="campana" tamano={20} grosor={2} />
              {!!nuevas && <span aria-hidden="true" style={{ position: "absolute", top: 9, right: 10, width: 9, height: 9, borderRadius: 5, background: "#e5445a", boxShadow: "0 0 0 2px var(--fondo)" }} />}
            </Link>
          )}
        </div>

        {sesion ? (
          <Link to="/cuenta/perfil" style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span aria-hidden="true" style={{ width: 76, height: 76, borderRadius: 38, padding: 3, flexShrink: 0, background: "linear-gradient(135deg, #7b2fbe, #e5445a)" }}>
              {datos?.foto
                ? <img src={datos.foto} alt="" style={{ width: "100%", height: "100%", borderRadius: 35, objectFit: "cover", border: "3px solid var(--fondo)", boxSizing: "border-box", display: "block" }} />
                : <span style={{ width: "100%", height: "100%", borderRadius: 35, background: "#2a1d3a", border: "3px solid var(--fondo)", boxSizing: "border-box", color: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26, fontWeight: 900 }}>{(nombre ?? "D").charAt(0).toUpperCase()}</span>}
            </span>
            <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
              <span style={{ fontSize: 22, fontWeight: 900, letterSpacing: "-0.02em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nombre}</span>
              {quien && <span className="suave" style={{ fontSize: 13 }}>{quien}</span>}
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--rosa-liga, #ff8fa3)" }}>Mis datos y foto</span>
            </span>
          </Link>
        ) : (
          <div className="tarjeta" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>Entra para ver tus boletos, tu credencial del Club y tus avisos.</p>
            <Link to="/acceso" className="boton principal">Entrar</Link>
          </div>
        )}

        {c && nivel && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Link to="/cuenta/credencial" className="presionable" aria-label="Abrir mi credencial en grande" style={{ display: "block", borderRadius: 26 }}>
              <TarjetaCredencial nivel={nivel} nombre={(nombre ?? "").split(" ")[0] || "DARF"} subtitulo={subtituloTarjeta(c)} qr={c.qr} style={{ height: 200 }} />
            </Link>
            <div style={{ display: "grid", gridTemplateColumns: wallet ? "1fr 1fr" : "1fr", gap: 10 }}>
              {wallet && <Link to="/cuenta/credencial?wallet=1" className="boton" style={{ minHeight: 48, borderRadius: 24, background: "#000000", color: "#ffffff", border: "1px solid rgba(255,255,255,0.22)", fontSize: 14 }}>{wallet === "apple" ? "Agregar a Wallet" : "Google Wallet"}</Link>}
              <Link to={nivel === "fan" ? "/fan-zone" : "/cuenta/credencial"} className="boton vidrio" style={{ minHeight: 48, borderRadius: 24, fontSize: 14 }}>{nivel === "fan" ? "Ver beneficios" : "Ver en grande"}</Link>
            </div>
          </div>
        )}

        {sesion && <OfertasPapel />}

        {sesion && (
          <div className="grupo">
            <Fila icono="tarjeta" texto="Compras y pagos" ayuda="Transacciones, apartados y eventos" onClick={() => navegar("/cuenta/compras")} />
            <Fila icono="estrella" texto="Club Fan" ayuda={socio ? "Zona Fans, preventas y eventos" : "Únete: preventas, videos y tu credencial dorada"} onClick={() => navegar("/fan-zone")} />
            <Fila icono="microfono" texto="Mis audiciones" ayuda="Convocatorias y tu QR" onClick={() => navegar("/audiciones")} />
            <Fila icono="campana" texto="Notificaciones" cuenta={nuevas ?? 0} onClick={() => navegar("/notificaciones")} />
          </div>
        )}

        {mio && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <span className="encabezado-grupo">Lo mío en DARF</span>
            <div className="grupo">
              {mio.nomina && <Fila icono="tarjeta" color="#0f9d77" texto="Mi trabajo en DARF" ayuda="Nómina: sueldo, bonos y descuentos" onClick={() => navegar("/cuenta/nomina")} />}
              {mio.honorarios && <Fila icono="wallet" texto="Mis honorarios" ayuda="Cómo cobras y lo que te han pagado" onClick={() => navegar("/cuenta/honorarios")} />}
              {mio.contratos > 0 && <Fila icono="documento" texto="Mis contratos" ayuda={`${mio.contratos} ${mio.contratos === 1 ? "contrato" : "contratos"}`} onClick={() => navegar("/cuenta/contratos")} />}
              {mio.requisitos && <Fila icono="lista" texto="Antes de empezar" ayuda={mio.requisitos.completo ? "Tienes todo listo" : "Lo que falta para tu taller u obra"} onClick={() => navegar("/cuenta/requisitos")} />}
              {mio.ventas.length > 0 && <Fila icono="flecha" texto="Mis ventas" ayuda="Boletos con tu código" onClick={() => navegar("/cuenta/ventas")} />}
              <Fila icono="cuenta" texto="Perfil profesional" ayuda="Lo que ven directores y público" onClick={() => navegar("/cuenta/perfil-profesional")} />
            </div>
          </div>
        )}

        <div className="grupo">
          <Fila icono="engrane" texto="Ajustes" ayuda={sesion ? "Apariencia, ícono y contraseña" : "Apariencia e ícono"} onClick={() => navegar("/cuenta/ajustes")} />
          <Fila icono="ayuda" texto="Ayuda y DARF" ayuda="Contacto, equipo y legales" onClick={() => navegar("/cuenta/ayuda")} />
        </div>

        {sesion && (
          <button className="liga" style={{ textDecoration: "none", alignSelf: "center", minHeight: 44, padding: "0 20px", fontSize: 14, fontWeight: 800, color: "#ff8fa3" }} onClick={() => void salir()}>Cerrar sesión</button>
        )}
      </div>
    </main>
  );
}

/** Ajustes: apariencia, ícono de la app y lo de la cuenta (datos, contraseña, eliminar). */
export function Ajustes() {
  const { sesion } = useSesion();
  const { preferencia, elegir } = useApariencia();
  const navegar = useNavigate();
  const uid = sesion?.user.id ?? null;
  const { datos } = useCarga(() => (uid ? leerResumen(uid) : Promise.resolve(null)), [uid]);
  return (
    <Pagina titulo="Ajustes">
      <Titulo>Apariencia</Titulo>
      <div role="radiogroup" aria-label="Apariencia" className="segmentos">
        {APARIENCIAS.map((a) => (
          <button key={a.id} role="radio" aria-checked={preferencia === a.id} onClick={() => elegir(a.id)}>
            <Icono nombre={a.icono} tamano={15} grosor={2} />{a.texto}
          </button>
        ))}
      </div>
      {Capacitor.isNativePlatform() && <ElegirIcono estatus={{ socio: !!datos?.socio, casa: datos?.credencial?.franja === "casa" }} />}
      {sesion && (
        <>
          {Capacitor.isNativePlatform() && <><Titulo>Avisos</Titulo><ActivarAvisos siempre /></>}
          <Titulo>Tu cuenta</Titulo>
          <div className="grupo">
            <Fila icono="cuenta" texto="Mis datos y foto" onClick={() => navegar("/cuenta/perfil")} />
            <Fila icono="candado" texto="Contraseña" ayuda="Cámbiala o crea una si entras con Apple o Google" onClick={() => navegar("/cuenta/contrasena")} />
          </div>
          <Link to="/cuenta/eliminar" className="boton contorno" style={{ marginTop: 18, color: "var(--acento)", borderColor: "var(--acento)" }}>Eliminar mi cuenta</Link>
        </>
      )}
    </Pagina>
  );
}

/** Ayuda y DARF: contacto, equipo y legales. */
export function Ayuda() {
  const navegar = useNavigate();
  return (
    <Pagina titulo="Ayuda y DARF">
      <div className="grupo">
        <Fila icono="correo" texto="Contacto" ayuda="Escríbenos o pregunta a DARFY" onClick={() => navegar("/contacto")} />
        {env.whatsapp && <Fila icono="whatsapp" texto="WhatsApp" ayuda="+52 446 522 0560" onClick={() => abrir(`https://wa.me/${env.whatsapp}`)} />}
        <Fila icono="estrella" texto="Conoce al equipo" onClick={() => navegar("/nosotros")} />
      </div>
      <Titulo>Legales</Titulo>
      <div className="grupo">
        <Fila icono="lista" texto="Aviso de privacidad" onClick={() => navegar("/legal/privacidad")} />
        <Fila icono="lista" texto="Términos y condiciones" onClick={() => navegar("/legal/terminos")} />
        <Fila icono="lista" texto="Cambios y reembolsos" onClick={() => navegar("/legal/reembolsos")} />
      </div>
    </Pagina>
  );
}

export function Titulo({ children }: { children: string }) {
  return <h2 className="suave" style={{ margin: "22px 0 8px", fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase" }}>{children}</h2>;
}

/** Color del cuadrito de cada ícono (listas tipo Ajustes de iPhone, diseño "Escenario vivo"). */
const COLOR_ICONO: Partial<Record<NombreIcono, string>> = {
  tarjeta: "#e5445a", estrella: "#d7a312", microfono: "#7b2fbe", campana: "#2f6fe0", wallet: "#c2410c", documento: "#475569",
  cuenta: "#9333ea", engrane: "#52525b", ayuda: "#52525b", candado: "#52525b", lista: "#0e7490", flecha: "#0f9d77",
  mascara: "#db2777", equipo: "#2563eb", correo: "#2f6fe0", whatsapp: "#16a34a", mapa: "#0f9d77", reloj: "#c2410c",
};

export function Fila({ icono, texto, ayuda, cuenta, color, onClick }: { icono: NombreIcono; texto: string; ayuda?: string; cuenta?: number; color?: string; onClick: () => void }) {
  return (
    <button className="fila" onClick={onClick}>
      <span className="ico-color" aria-hidden="true" style={{ background: color ?? COLOR_ICONO[icono] ?? "#52525b" }}><Icono nombre={icono} tamano={18} grosor={2} /></span>
      <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 2, textAlign: "left", minWidth: 0 }}>
        <span style={{ fontSize: 15, fontWeight: 700 }}>{texto}</span>
        {ayuda && <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>{ayuda}</span>}
      </span>
      {!!cuenta && <span aria-label={`${cuenta} sin leer`} style={{ minWidth: 36, height: 22, padding: "0 8px", borderRadius: 11, background: "#e5445a", color: "#ffffff", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>{cuenta}</span>}
      <Icono nombre="derecha" tamano={16} color="var(--suave)" grosor={2} />
    </button>
  );
}

const ICONOS: { id: PreferenciaIcono; texto: string; ayuda: string }[] = [
  { id: "auto", texto: "Auto", ayuda: "Según tu estatus" },
  { id: "principal", texto: "Principal", ayuda: "Para todos" },
  { id: "dorado", texto: "Dorado", ayuda: "Club de Fans" },
  { id: "casa", texto: "Casa DARF", ayuda: "Holográfico" },
  { id: "academy", texto: "Academy", ayuda: "DARF Academy" },
];

/** Ícono de la app (fase 6e): automático por estatus o el que la persona elija. */
function ElegirIcono({ estatus: base }: { estatus: { socio: boolean; casa: boolean } }) {
  // Mientras DARF Academy no esté publicada, su ícono solo lo ve Casa DARF.
  const { visible: conAcademy } = useAcademy();
  const { datos: alumno } = useCarga(() => (conAcademy ? leerCredencialAcademy().catch(() => null) : Promise.resolve(null)), [conAcademy]);
  const estatus = { ...base, academy: conAcademy && !!alumno };
  const iconos = conAcademy ? ICONOS : ICONOS.filter((i) => i.id !== "academy");
  const [pref, setPref] = useState<PreferenciaIcono>(preferenciaIcono());
  const auto = iconoPorEstatus(estatus);
  const elegir = (id: PreferenciaIcono) => { setPref(id); void elegirIcono(id, estatus); };
  return (
    <div className="tarjeta" style={{ marginTop: 10, padding: 14 }}>
      <span className="etiqueta">Ícono de la app</span>
      <div role="radiogroup" aria-label="Ícono de la app" style={{ display: "grid", gridTemplateColumns: `repeat(${iconos.length}, minmax(0, 1fr))`, gap: 4, marginTop: 10 }}>
        {iconos.map((i) => {
          const img = i.id === "auto" ? auto : i.id;
          const activo = pref === i.id;
          return (
            <button key={i.id} role="radio" aria-checked={activo} onClick={() => elegir(i.id)}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: "8px 2px", minWidth: 0, borderRadius: 14, cursor: "pointer", color: "var(--texto)",
                background: activo ? "var(--linea-2, var(--linea))" : "transparent", border: `1px solid ${activo ? "var(--texto)" : "transparent"}` }}>
              <img src={`/iconos/${img}.png`} alt="" style={{ width: 50, height: 50, borderRadius: 12, opacity: i.id === "auto" ? 0.9 : 1 }} />
              <b style={{ fontSize: 11, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>{i.texto}</b>
              <span className="suave" style={{ fontSize: 10, lineHeight: 1.2, textAlign: "center" }}>{i.ayuda}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
