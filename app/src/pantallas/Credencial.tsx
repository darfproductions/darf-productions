import { Volver } from "~/componentes/Volver";
import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { ESTILO_NIVEL, nivelTarjeta } from "~/lib/credencial-nivel";
import { Rayos } from "~/componentes/TarjetaCredencial";
import { NIVEL, paseCredencial } from "@/lib/credencial-rules";
import { paseEnPdf } from "@/components/gafete/gafete-canvas";
import { Gafete } from "~/componentes/Gafete";
import { agregarAWallet, guardarPdf, walletDelTelefono } from "~/lib/archivos";
import { Icono } from "~/componentes/Icono";
import { Lealtad } from "~/componentes/Lealtad";
import { fotoPerfil, leerCredencial, leerPerfil } from "~/lib/cuenta";
import { leerCredencialAcademy, useAcademy } from "~/lib/academy";
import { useSesion } from "~/lib/sesion";
import { TarjetaAcademy } from "~/pantallas/Academy";
import { supabase } from "~/lib/supabase";
import { abrir, useCarga } from "~/lib/usar";

// Mi credencial (0083): una sola por persona, mismo QR para ensayos y la entrada de los eventos. Se dibuja según su
// nivel más alto: gafete del equipo, credencial dorada del Club Fan o la básica de la cuenta. Como en la web, el
// equipo elige qué ve quien la escanea y cualquiera puede hacer un código nuevo.

export function Credencial() {
  const { sesion, cargando: cargandoSesion } = useSesion();
  const uid = sesion?.user.id ?? null;
  const navegar = useNavigate();
  const [version, setVersion] = useState(0);
  const [ajustes, setAjustes] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"wallet" | "pdf" | null>(null);
  const wallet = walletDelTelefono();
  const { datos, error, cargando } = useCarga(async () => {
    if (!uid) return null;
    const [c, perfil] = await Promise.all([leerCredencial(), leerPerfil(uid)]);
    return c ? { c, perfil, foto: await fotoPerfil(perfil?.foto_path) } : null;
  }, [uid, version]);
  const { visible: conAcademy } = useAcademy();
  const { datos: alumno } = useCarga(() => (uid && conAcademy ? leerCredencialAcademy() : Promise.resolve(null)), [uid, conAcademy, version]);
  const [compartir, setCompartir] = useState({ telefono: false, correo: false, instagram: false, perfil: false });
  useEffect(() => {
    if (datos?.c) setCompartir({ telefono: datos.c.compartir_telefono, correo: datos.c.compartir_correo, instagram: datos.c.compartir_instagram, perfil: datos.c.compartir_perfil });
  }, [datos]);

  const [params, setParams] = useSearchParams();
  const aWallet = async () => {
    setOcupado("wallet"); setAviso(null);
    try { const m = await agregarAWallet("credencial"); if (m) setAviso(m); } catch (e) { setAviso(e instanceof Error ? e.message : String(e)); } finally { setOcupado(null); }
  };
  // "Agregar a Wallet" desde la tarjeta de Cuenta: abre la credencial y la manda a Wallet.
  useEffect(() => {
    if (datos && wallet && params.get("wallet") === "1") { setParams({}, { replace: true }); void aWallet(); }
  }, [datos]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cargandoSesion && !sesion) return <Navigate to="/acceso" replace />;

  const regenerar = async () => {
    if (!window.confirm("¿Hacer un código nuevo? El anterior dejará de servir.")) return;
    const { error } = await supabase.rpc("badge_regenerar");
    setAviso(error ? error.message : "Código nuevo listo. El anterior ya no sirve.");
    if (!error) setVersion((v) => v + 1);
  };
  const guardar = async () => {
    const { error } = await supabase.rpc("badge_compartir", { p_tel: compartir.telefono, p_correo: compartir.correo, p_insta: compartir.instagram, p_perfil: compartir.perfil });
    setAviso(error ? error.message : "Listo: así se verá tu credencial al escanearla.");
  };

  const nivel = datos ? nivelTarjeta(datos.c) : "cliente";
  const pase = datos ? paseCredencial({ ...datos.c, nombre: datos.perfil?.nombre ?? "", fotoUrl: datos.foto }) : null;

  return (
    <main className="pantalla sin-barra" style={{ background: "#060509", color: "#ffffff", minHeight: "100dvh", position: "relative", overflowX: "hidden" }}>
      <div aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto 0", height: 620, background: ESTILO_NIVEL[nivel].ambiente, pointerEvents: "none" }} />
      <div aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto 0", height: 620, opacity: 0.18, pointerEvents: "none", WebkitMaskImage: "linear-gradient(180deg, #000, transparent)", maskImage: "linear-gradient(180deg, #000, transparent)" }}><Rayos nivel={nivel} alto="200%" /></div>
      <div className="contenido" style={{ position: "relative", alignItems: "center", gap: 18 }}>
        <div style={{ alignSelf: "stretch", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Volver a="/cuenta" className="circulo vidrio" etiqueta="Volver" />
          <span style={{ fontSize: 15, fontWeight: 800 }}>Mi credencial</span>
          <span style={{ width: 44 }} />
        </div>

        {cargando && <div className="esqueleto" style={{ width: 300, height: 560, borderRadius: 26 }} />}
        {error && <p className="aviso error">No pudimos cargar tu credencial. Revisa tu conexión.</p>}
        {!cargando && !datos && !error && <p className="aviso">Esta cuenta no tiene credencial.</p>}

        {datos && pase && (
          <>
            <Gafete p={pase} nivel={nivel} />
            {wallet && (
              <button onClick={() => void aWallet()} disabled={!!ocupado} aria-label={wallet === "apple" ? "Añadir a Apple Wallet" : "Agregar a Google Wallet"}
                style={{ minHeight: 52, padding: "0 24px", borderRadius: 26, border: "1px solid rgba(255,255,255,0.28)", background: "#000000", color: "#ffffff", display: "flex", alignItems: "center", gap: 10, fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
                <Icono nombre="wallet" tamano={22} />{ocupado === "wallet" ? "Preparando tu pase…" : wallet === "apple" ? "Añadir a Apple Wallet" : "Agregar a Google Wallet"}
              </button>
            )}
            <p style={{ margin: 0, maxWidth: 340, textAlign: "center", fontSize: 14, lineHeight: 1.6, color: "#bbbbbb" }}>
              {NIVEL[datos.c.nivel].ayuda} Sube el brillo de tu pantalla para que el QR se lea fácil.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 10 }}>
              {datos.c.nivel === "equipo" && (
                <button className="boton vidrio" onClick={() => setAjustes(!ajustes)} aria-expanded={ajustes} style={{ minHeight: 44, color: "#ffffff", fontSize: 12 }}>Qué compartir</button>
              )}
              <button disabled={!!ocupado} onClick={async () => {
                setOcupado("pdf"); setAviso(null);
                const nombre = datos.c.nivel === "equipo" ? `gafete-darf-${datos.c.codigo}.pdf` : datos.c.nivel === "club" ? `credencial-club-fan-${datos.c.codigo}.pdf` : `credencial-darf-${datos.c.codigo}.pdf`;
                try { await guardarPdf(await paseEnPdf(pase), nombre); } catch { setAviso("No se pudo preparar el PDF. Intenta de nuevo."); } finally { setOcupado(null); }
              }} className="boton vidrio" style={{ minHeight: 44, color: "#ffffff", fontSize: 12 }}>{ocupado === "pdf" ? "Preparando…" : "Descargar PDF"}</button>
              <button className="boton vidrio" onClick={() => abrir(datos.c.liga)} style={{ minHeight: 44, color: "#ffffff", fontSize: 12 }}>Ver cómo la ven</button>
            </div>

            {ajustes && datos.c.nivel === "equipo" && (
              <div style={{ width: "min(420px, 92vw)", display: "flex", flexDirection: "column", gap: 12, padding: 18, borderRadius: 22, background: "rgba(255,255,255,0.07)", border: "1px solid rgba(255,255,255,0.14)", backdropFilter: "blur(24px) saturate(180%)", WebkitBackdropFilter: "blur(24px) saturate(180%)", fontSize: 14 }}>
                <p style={{ margin: 0, color: "#bbbbbb", lineHeight: 1.5 }}>Cuando alguien escanee tu credencial con su celular verá tu nombre y tu papel, y además:</p>
                {([["telefono", "Mi teléfono"], ["correo", "Mi correo"], ["instagram", "Mi Instagram (de mi perfil profesional)"], ["perfil", "Liga a mi perfil profesional (si es público)"]] as const).map(([k, t]) => (
                  <label key={k} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 32 }}>
                    <input type="checkbox" checked={compartir[k]} onChange={(e) => setCompartir({ ...compartir, [k]: e.target.checked })} style={{ width: 20, height: 20 }} />{t}
                  </label>
                ))}
                <p style={{ margin: 0, fontSize: 12, color: "#8d8d99" }}>Si eres menor de edad, tu teléfono y correo no se comparten aunque los marques.</p>
                <button className="boton principal" onClick={guardar} style={{ minHeight: 44, alignSelf: "flex-start" }}>Guardar</button>
              </div>
            )}

            {alumno && (
              <div className="aparece" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12, marginTop: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "#8d8d99" }}>DARF Academy</span>
                <TarjetaAcademy c={alumno} nombre={datos.perfil?.nombre ?? ""} foto={datos.foto} qr={datos.c.qr} />
                <p style={{ margin: 0, maxWidth: 320, textAlign: "center", fontSize: 13, lineHeight: 1.5, color: "#bbbbbb" }}>Es el mismo QR de tu credencial DARF: sirve para tus ensayos del taller.</p>
              </div>
            )}

            <button onClick={regenerar} className="liga" style={{ fontSize: 12, fontWeight: 700, color: "#8d8d99" }}>Regenerar código</button>
            {aviso && <p role="status" style={{ margin: 0, fontSize: 13, color: "#bbbbbb", textAlign: "center" }}>{aviso}</p>}

            {((datos.c.lealtad ?? 0) > 0 || (datos.c.fan_visitas ?? 0) > 0) && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.1em", textTransform: "uppercase", color: "#8d8d99" }}>Tu camino en DARF</span>
                <Lealtad n={datos.c.lealtad ?? 0} programa="equipo" />
                <Lealtad n={datos.c.fan_visitas ?? 0} programa="fan" socio={!!datos.c.socio} unirse={() => navegar("/fan-zone")} />
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
