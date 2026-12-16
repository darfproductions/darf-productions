import { useState } from "react";
import { salir } from "~/lib/push";
import { ActivarAvisos } from "~/pantallas/Notificaciones";
import { Link, useNavigate } from "react-router";
import { Capacitor } from "@capacitor/core";
import { numeroSocio } from "@/lib/fanzone-rules";
import { NIVEL } from "@/lib/credencial-rules";
import { Icono, type NombreIcono } from "~/componentes/Icono";
import { Pagina } from "~/pantallas/Paginas";
import { useApariencia } from "~/lib/apariencia";
import { leerResumen } from "~/lib/cuenta";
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

  return (
    <main className="pantalla">
      <div className="contenido">
        <h1 className="titulo-grande" style={{ minHeight: 44, display: "flex", alignItems: "center" }}>Cuenta</h1>

        {sesion ? (
          <Link to="/cuenta/perfil" style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 14 }}>
            {datos?.foto
              ? <img src={datos.foto} alt="" style={{ width: 60, height: 60, borderRadius: 30, objectFit: "cover" }} />
              : <div aria-hidden="true" style={{ width: 60, height: 60, borderRadius: 30, background: "var(--degradado)", color: "#ffffff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 21, fontWeight: 900 }}>{(nombre ?? "D").charAt(0).toUpperCase()}</div>}
            <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
              <span style={{ fontSize: 18, fontWeight: 800 }}>{nombre}</span>
              <span className="suave" style={{ fontSize: 13 }}>Ver y editar mis datos</span>
            </div>
            <span className="circulo" aria-hidden="true"><Icono nombre="derecha" tamano={18} grosor={2} /></span>
          </Link>
        ) : (
          <div className="tarjeta" style={{ marginTop: 12, padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>Entra para ver tus boletos, tu credencial del Club y tus avisos.</p>
            <Link to="/acceso" className="boton principal">Entrar</Link>
          </div>
        )}

        {c && (
          <Link to="/cuenta/credencial" style={{
            marginTop: 16, padding: 16, borderRadius: 20, display: "flex", alignItems: "center", gap: 14,
            background: c.nivel === "club" ? "linear-gradient(160deg, #1a1622, #0b0910)" : "var(--tarjeta)",
            border: `1px solid ${c.nivel === "club" ? "rgba(215,187,95,0.45)" : "var(--linea)"}`, color: c.nivel === "club" ? "#ffffff" : "var(--texto)",
          }}>
            <span aria-hidden="true" style={{ width: 48, height: 48, borderRadius: 14, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
              background: c.nivel === "club" ? "linear-gradient(135deg,#8a6b1f,#d7bb5f,#f3e3a3)" : "linear-gradient(135deg,#340feb,#830886,#d20122)", color: c.nivel === "club" ? "#0b0b0b" : "#ffffff" }}>
              <Icono nombre="qr" tamano={24} />
            </span>
            <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 15, fontWeight: 800, color: c.nivel === "club" ? "#f3e3a3" : undefined }}>{NIVEL[c.nivel].boton} con QR</span>
              <span style={{ fontSize: 12, lineHeight: 1.4, opacity: 0.8 }}>{socio ? `Socio ${numeroSocio(socio.numero)}${socio.fundador ? " · Fundador" : ""}` : NIVEL[c.nivel].ayuda}</span>
            </span>
            <Icono nombre="derecha" tamano={18} grosor={2} />
          </Link>
        )}

        {sesion && (
          <div className="tarjeta lista" style={{ marginTop: 16 }}>
            <Fila icono="tarjeta" texto="Compras y pagos" ayuda="Transacciones, apartados y eventos" onClick={() => navegar("/cuenta/compras")} />
            <Fila icono="estrella" texto="Club Fan" ayuda={socio ? "Zona Fans, preventas y eventos" : "Únete: preventas, videos y tu credencial dorada"} onClick={() => navegar("/fan-zone")} />
            <Fila icono="microfono" texto="Mis audiciones" ayuda="Convocatorias y tu QR" onClick={() => navegar("/audiciones")} />
            <Fila icono="campana" texto="Notificaciones" cuenta={nuevas ?? 0} onClick={() => navegar("/notificaciones")} />
            {loMioAqui && <Fila icono="mascara" texto="Lo mío en DARF" ayuda="Nómina, honorarios, contratos, ventas y perfil profesional" onClick={() => navegar("/cuenta/mio")} />}
          </div>
        )}

        <div className="tarjeta lista" style={{ marginTop: 12 }}>
          <Fila icono="engrane" texto="Ajustes" ayuda={sesion ? "Apariencia, ícono y contraseña" : "Apariencia e ícono"} onClick={() => navegar("/cuenta/ajustes")} />
          <Fila icono="ayuda" texto="Ayuda y DARF" ayuda="Contacto, equipo y legales" onClick={() => navegar("/cuenta/ayuda")} />
        </div>

        {sesion && (
          <button className="boton contorno" style={{ marginTop: 16, width: "100%" }} onClick={() => void salir()}>Cerrar sesión</button>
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
          <div className="tarjeta lista">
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
      <div className="tarjeta lista">
        <Fila icono="correo" texto="Contacto" ayuda="Escríbenos o pregunta a DARFY" onClick={() => navegar("/contacto")} />
        {env.whatsapp && <Fila icono="whatsapp" texto="WhatsApp" ayuda="+52 446 522 0560" onClick={() => abrir(`https://wa.me/${env.whatsapp}`)} />}
        <Fila icono="estrella" texto="Conoce al equipo" onClick={() => navegar("/nosotros")} />
      </div>
      <Titulo>Legales</Titulo>
      <div className="tarjeta lista">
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

export function Fila({ icono, texto, ayuda, cuenta, onClick }: { icono: NombreIcono; texto: string; ayuda?: string; cuenta?: number; onClick: () => void }) {
  return (
    <button className="fila" onClick={onClick}>
      <Icono nombre={icono} tamano={20} color="var(--acento)" />
      <span className="crece" style={{ display: "flex", flexDirection: "column", gap: 1, textAlign: "left" }}>
        <span>{texto}</span>
        {ayuda && <span className="suave" style={{ fontSize: 12, fontWeight: 500 }}>{ayuda}</span>}
      </span>
      {!!cuenta && <span aria-label={`${cuenta} sin leer`} style={{ minWidth: 22, height: 22, padding: "0 6px", borderRadius: 11, background: "var(--acento)", color: "#ffffff", fontSize: 11, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>{cuenta}</span>}
      <Icono nombre="derecha" tamano={18} color="var(--suave)" grosor={2} />
    </button>
  );
}

const ICONOS: { id: PreferenciaIcono; texto: string; ayuda: string }[] = [
  { id: "auto", texto: "Automático", ayuda: "Cambia solo según tu estatus" },
  { id: "principal", texto: "Principal", ayuda: "Para todos" },
  { id: "dorado", texto: "Dorado", ayuda: "Club de Fans" },
  { id: "casa", texto: "Casa DARF", ayuda: "Holográfico" },
];

/** Ícono de la app (fase 6e): automático por estatus o el que la persona elija. */
function ElegirIcono({ estatus }: { estatus: { socio: boolean; casa: boolean } }) {
  const [pref, setPref] = useState<PreferenciaIcono>(preferenciaIcono());
  const auto = iconoPorEstatus(estatus);
  const elegir = (id: PreferenciaIcono) => { setPref(id); void elegirIcono(id, estatus); };
  return (
    <div className="tarjeta" style={{ marginTop: 10, padding: 14 }}>
      <span className="etiqueta">Ícono de la app</span>
      <div role="radiogroup" aria-label="Ícono de la app" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, marginTop: 10 }}>
        {ICONOS.map((i) => {
          const img = i.id === "auto" ? auto : i.id;
          const activo = pref === i.id;
          return (
            <button key={i.id} role="radio" aria-checked={activo} onClick={() => elegir(i.id)}
              style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, padding: "8px 2px", borderRadius: 14, cursor: "pointer", color: "var(--texto)",
                background: activo ? "var(--linea-2, var(--linea))" : "transparent", border: `1px solid ${activo ? "var(--texto)" : "transparent"}` }}>
              <img src={`/iconos/${img}.png`} alt="" style={{ width: 52, height: 52, borderRadius: 12, opacity: i.id === "auto" ? 0.9 : 1 }} />
              <b style={{ fontSize: 11 }}>{i.texto}</b>
              <span className="suave" style={{ fontSize: 10, lineHeight: 1.2, textAlign: "center" }}>{i.ayuda}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
