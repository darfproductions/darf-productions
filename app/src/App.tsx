import { CobrosObra } from "~/pantallas/CobrosObra";
import { useEffect, useRef } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router";
import { App as AppNativa } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { BarraArriba } from "~/componentes/BarraArriba";
import { Barra } from "~/componentes/Barra";
import { useTransicion } from "~/lib/transicion";
import { AparienciaProvider } from "~/lib/apariencia";
import { completarRegreso, REGRESO } from "~/lib/entrar-social";
import { SesionProvider, useSesion } from "~/lib/sesion";
import { EquipoProvider, useEquipo } from "~/lib/equipo-contexto";
import { actualizarWidgets, aplicarIcono, preferenciaIcono } from "~/lib/widgets";
import { supabase } from "~/lib/supabase";
import { Acceso, destinoTrasEntrar } from "~/pantallas/Acceso";
import { Boletos, PasarBoletos } from "~/pantallas/Boletos";
import { Ajustes, Ayuda, Cuenta } from "~/pantallas/Cuenta";
import { LoMio } from "~/pantallas/LoMio";
import { Atencion } from "~/pantallas/Atencion";
import { Calendario } from "~/pantallas/Calendario";
import { MiObra, MiObraInicio } from "~/pantallas/MiObra";
import { DiaFuncion, PuertaLocal } from "~/pantallas/DiaFuncion";
import { EspacioEquipo, SolicitudesElenco } from "~/pantallas/EquipoEspacio";
import { EliminarCuenta } from "~/pantallas/EliminarCuenta";
import { Buscar } from "~/pantallas/Buscar";
import { Academy } from "~/pantallas/Academy";
import { leerAcademyConfig } from "~/lib/academy";
import { esCasa } from "@/lib/panel-nav";
import { Notificaciones, rutaEnApp } from "~/pantallas/Notificaciones";
import { escucharPush, renovarPush } from "~/lib/push";
import { Credencial } from "~/pantallas/Credencial";
import { EquipoHoy } from "~/pantallas/EquipoHoy";
import { Expediente, MisContratos, Requisitos } from "~/pantallas/Requisitos";
import { AudicionEquipo, AudicionesEquipo } from "~/pantallas/AudicionEquipo";
import { Taquilla } from "~/pantallas/Taquilla";
import { Entregas, ListaVip } from "~/pantallas/ListasFuncion";
import { EventoEquipo, EventosEquipo } from "~/pantallas/EventosEquipo";
import { Ventas } from "~/pantallas/Ventas";
import { PasarLista } from "~/pantallas/PasarLista";
import { Puerta } from "~/pantallas/Puerta";
import { Compras, EditarPerfil, MisVentas } from "~/pantallas/CuentaSecciones";
import { MisHonorarios, PerfilProfesional } from "~/pantallas/CuentaPro";
import { MiNomina } from "~/pantallas/Nomina";
import { PagosEquipo } from "~/pantallas/PagosEquipo";
import { Artista, Contacto, Legal, Nosotros } from "~/pantallas/Paginas";
import { Contrasena } from "~/pantallas/Contrasena";
import { Audicion, Audiciones } from "~/pantallas/Audiciones";
import { Comprar } from "~/pantallas/Comprar";
import { Eventos, FanZone } from "~/pantallas/FanZone";
import { Inicio } from "~/pantallas/Inicio";
import { instalarDeslizarSegmentos } from "~/lib/deslizar-segmentos";
import { instalarArrastrarHojas } from "~/lib/arrastrar-hojas";
import { Obra } from "~/pantallas/Obra";
import { Obras } from "~/pantallas/Obras";

// La barra de pestañas solo va en las cuatro pantallas principales; el detalle de una obra y el acceso la ocultan.
// Las pestañas y los segmentos de Equipo (Hoy, Lo mío, Calendario): conservan la barra de abajo y cambian sin deslizar.
const CON_BARRA = new Set(["/", "/obras", "/boletos", "/equipo", "/equipo/mio", "/equipo/calendario", "/cuenta"]);
// Pantallas con su propio velo arriba (la página de obra) o a pantalla completa: no llevan el velo general.
const SIN_VELO = /^\/(obras|academy)\/[^/]+$/;
// Pantallas que ya tienen su propio encabezado fijo o son de pantalla completa (escáner, compra, acceso): sin barra que reaparece.
const SIN_BARRA_ARRIBA = /^\/(acceso|buscar|comprar|equipo\/puerta|equipo\/taquilla|equipo\/funcion\/[^/]+\/sin-internet|cuenta\/credencial)/;

/** La liga con la que se abrió la app (widget) ya se usó. */
let ligaDeArranqueUsada = false;

function Marco() {
  const { pathname } = useLocation();
  const navegar = useNavigate();
  const vista = useTransicion(CON_BARRA);

  // Las barras de opciones se deslizan como la de abajo.
  useEffect(() => instalarDeslizarSegmentos(), []);
  useEffect(() => instalarArrastrarHojas(), []);

  // Regreso de "Continuar con Google" (com.darfproductions.app://auth/callback?code=…): abre la sesión.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const h = AppNativa.addListener("appUrlOpen", ({ url }) => {
      if (!url.startsWith(REGRESO)) return;
      completarRegreso(url)
        .then((ok) => ok && navegar(destinoTrasEntrar(), { replace: true }))
        .catch(() => navegar("/acceso?error=regreso", { replace: true }));
    });
    return () => { h.then((x) => x.remove()); };
  }, [navegar]);

  // Ligas de los widgets (com.darfproductions.app://ir/boletos, …/ir/equipo, …/ir/obras/<id>).
  // La liga con la que se abrió la app se usa UNA sola vez (antes se volvía a leer en cada cambio de pantalla y te
  // regresaba a la del widget). Se entra con Inicio debajo, para que "atrás" lleve a Inicio y no se quede trabado.
  const navegarRef = useRef(navegar);
  navegarRef.current = navegar;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let ultima = "";
    const ir = (url?: string) => {
      const m = url?.match(/^com\.darfproductions\.app:\/\/ir(\/[\w/-]*)?/);
      if (!m || !url) return;
      // getLaunchUrl y appUrlOpen pueden llegar los dos con la misma liga al abrir la app: solo una vez.
      if (url === ultima) return;
      ultima = url;
      setTimeout(() => { if (ultima === url) ultima = ""; }, 1500);
      const destino = m[1] || "/";
      const nav = navegarRef.current;
      nav("/", { replace: true });
      if (destino !== "/") nav(destino);
    };
    if (!ligaDeArranqueUsada) {
      ligaDeArranqueUsada = true;
      void AppNativa.getLaunchUrl().then((u) => ir(u?.url)).catch(() => {});
    }
    const h = AppNativa.addListener("appUrlOpen", ({ url }) => ir(url));
    return () => { h.then((x) => x.remove()); };
  }, []);

  // Widgets: se actualizan al abrir la app y cada vez que pasa al fondo (lo último que vio la persona).
  const { sesion } = useSesion();
  const { acceso } = useEquipo();
  const uid = sesion?.user.id ?? null;
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    // Los widgets se refrescan al abrir, al volver a la app, al salir de ella y cada 10 minutos mientras está abierta.
    void actualizarWidgets(uid, acceso);
    const h = AppNativa.addListener("appStateChange", () => { void actualizarWidgets(uid, acceso); });
    const t = setInterval(() => { if (document.visibilityState !== "hidden") void actualizarWidgets(uid, acceso); }, 10 * 60_000);
    return () => { h.then((x) => x.remove()); clearInterval(t); };
  }, [uid, acceso]);

  // Avisos push: tocar uno abre su pantalla; con sesión y permiso ya dado, el teléfono se vuelve a registrar.
  useEffect(() => escucharPush((href) => navegar(rutaEnApp(href) ?? "/notificaciones")), [navegar]);
  useEffect(() => { if (uid) void renovarPush(); }, [uid]);

  // Ícono automático: Casa DARF (holográfico), DARF Academy (alumnos) o Club de Fans (dorado); la persona puede fijar otro en Ajustes.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !uid) return;
    // El de Academy solo cuando DARF Academy ya está publicada o la persona es de Casa DARF (igual que la web).
    void Promise.all([supabase.rpc("is_fan_member"), supabase.rpc("credencial_mia"), supabase.rpc("credencial_academy_mia"), leerAcademyConfig().catch(() => null)]).then(([s, c, a, ac]) =>
      aplicarIcono(preferenciaIcono(), {
        socio: s.data === true, casa: (c.data as { franja?: string } | null)?.franja === "casa",
        academy: !a.error && !!a.data && (!!ac?.publica || (!!acceso && esCasa(acceso))),
      }));
  }, [uid, acceso]);

  // Botón "atrás" de Android: regresa dentro de la app; en Inicio, sale.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const h = AppNativa.addListener("backButton", ({ canGoBack }) => (canGoBack && pathname !== "/" ? navegar(-1) : AppNativa.exitApp()));
    return () => { h.then((x) => x.remove()); };
  }, [pathname, navegar]);

  return (
    <>
      <Routes location={vista}>
        <Route path="/" element={<Inicio />} />
        <Route path="/obras" element={<Obras />} />
        <Route path="/obras/:id" element={<Obra />} />
        <Route path="/boletos" element={<Boletos />} />
        <Route path="/boletos/:orden/pasar" element={<PasarBoletos />} />
        <Route path="/cuenta" element={<Cuenta />} />
        <Route path="/cuenta/eliminar" element={<EliminarCuenta />} />
        <Route path="/buscar" element={<Buscar />} />
        <Route path="/academy" element={<Academy />} />
        <Route path="/academy/:id" element={<Obra />} />
        <Route path="/notificaciones" element={<Notificaciones />} />
        <Route path="/cuenta/credencial" element={<Credencial />} />
        <Route path="/cuenta/perfil" element={<EditarPerfil />} />
        <Route path="/cuenta/compras" element={<Compras />} />
        <Route path="/cuenta/transacciones" element={<Navigate to="/cuenta/compras" replace />} />
        <Route path="/cuenta/eventos" element={<Navigate to="/cuenta/compras?ver=eventos" replace />} />
        <Route path="/cuenta/ajustes" element={<Ajustes />} />
        <Route path="/cuenta/ayuda" element={<Ayuda />} />
        <Route path="/cuenta/mio" element={<LoMio donde="cuenta" />} />
        <Route path="/equipo/mio" element={<LoMio donde="equipo" />} />
        <Route path="/equipo/calendario" element={<Calendario donde="equipo" />} />
        <Route path="/cuenta/calendario" element={<Calendario donde="cuenta" />} />
        <Route path="/mi-obra" element={<MiObraInicio lista={<LoMio donde="obra" />} />} />
        <Route path="/mi-obra/todo" element={<LoMio donde="obra" />} />
        <Route path="/mi-obra/:pid" element={<MiObra />} />
        <Route path="/cuenta/ventas" element={<MisVentas />} />
        <Route path="/cuenta/honorarios" element={<MisHonorarios />} />
        <Route path="/cuenta/nomina" element={<MiNomina />} />
        <Route path="/cuenta/requisitos" element={<Requisitos />} />
        <Route path="/cuenta/expediente" element={<Expediente />} />
        <Route path="/cuenta/contratos" element={<MisContratos />} />
        <Route path="/cuenta/perfil-profesional" element={<PerfilProfesional />} />
        <Route path="/comprar/:funcion" element={<Comprar />} />
        <Route path="/fan-zone" element={<FanZone />} />
        <Route path="/eventos" element={<Eventos />} />
        <Route path="/audiciones" element={<Audiciones />} />
        <Route path="/audiciones/:id" element={<Audicion />} />
        <Route path="/contacto" element={<Contacto />} />
        <Route path="/nosotros" element={<Nosotros />} />
        <Route path="/legal/:slug" element={<Legal />} />
        <Route path="/cuenta/contrasena" element={<Contrasena />} />
        <Route path="/artista/:slug" element={<Artista />} />
        <Route path="/equipo" element={<EquipoHoy />} />
        <Route path="/equipo/puerta/:pid" element={<Puerta />} />
        <Route path="/equipo/funcion/:pid" element={<DiaFuncion />} />
        <Route path="/equipo/espacio/:id" element={<EspacioEquipo />} />
        <Route path="/equipo/solicitudes/:pid" element={<SolicitudesElenco />} />
        <Route path="/equipo/funcion/:pid/sin-internet/:fid" element={<PuertaLocal />} />
        <Route path="/equipo/ensayo/:rid" element={<PasarLista />} />
        <Route path="/equipo/ventas/:pid" element={<Ventas />} />
        <Route path="/equipo/taquilla/:pid" element={<Taquilla />} />
        <Route path="/equipo/vip/:pid" element={<ListaVip />} />
        <Route path="/equipo/entregas/:pid" element={<Entregas />} />
        <Route path="/equipo/pagos" element={<PagosEquipo />} />
        <Route path="/equipo/cobros/:pid" element={<CobrosObra />} />
        <Route path="/equipo/cobros/:pid/:cid" element={<CobrosObra />} />
        <Route path="/equipo/atencion" element={<Atencion />} />
        <Route path="/equipo/atencion/:pid" element={<Atencion />} />
        <Route path="/equipo/eventos" element={<EventosEquipo />} />
        <Route path="/equipo/evento/:eid" element={<EventoEquipo />} />
        <Route path="/equipo/audiciones" element={<AudicionesEquipo />} />
        <Route path="/equipo/audicion/:aid" element={<AudicionEquipo />} />
        <Route path="/acceso" element={<Acceso />} />
        <Route path="*" element={<Inicio />} />
      </Routes>
      {CON_BARRA.has(vista.pathname)
        ? <><div className="barra-estado" aria-hidden="true" /><Barra /></>
        : !SIN_BARRA_ARRIBA.test(vista.pathname) && <>{!SIN_VELO.test(vista.pathname) && <div className="barra-estado" aria-hidden="true" />}<BarraArriba /></>}
    </>
  );
}

export function App() {
  return (
    <AparienciaProvider>
      <SesionProvider>
        <EquipoProvider>
          <BrowserRouter>
            <Marco />
          </BrowserRouter>
        </EquipoProvider>
      </SesionProvider>
    </AparienciaProvider>
  );
}
