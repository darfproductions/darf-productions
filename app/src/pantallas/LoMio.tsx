import { Volver } from "~/componentes/Volver";
import { Navigate, useNavigate } from "react-router";
import { pasosPendientes } from "@/lib/requisitos-rules";
import { Icono } from "~/componentes/Icono";
import { leerResumen } from "~/lib/cuenta";
import { misEquipos } from "~/lib/equipo-espacio";
import { useEquipo } from "~/lib/equipo-contexto";
import { useSesion } from "~/lib/sesion";
import { useCarga } from "~/lib/usar";
import { Fila, Titulo } from "~/pantallas/Cuenta";

// "Lo mío": lo que es de cada quien por trabajar o estar en una obra (honorarios, contratos, requisitos, expediente,
// perfil profesional, ventas y sus obras). Ya no vive en Cuenta: está en la cuarta pestaña.
//   - /equipo/mio: pestaña Equipo › Lo mío (equipo con permisos de panel).
//   - /mi-obra:    pestaña Mi obra (elenco o taller).
//   - /cuenta/mio: quien no tiene cuarta pestaña pero sí algo de esto (p. ej. vendedor o perfil profesional).

/** Selector "Hoy · Lo mío" arriba de la pestaña Equipo. */
export function SegmentoEquipo({ actual }: { actual: "hoy" | "mio" | "calendario" }) {
  const navegar = useNavigate();
  const ir = (a: typeof actual, ruta: string) => actual !== a && navegar(ruta, { replace: true });
  return (
    <div role="tablist" aria-label="Equipo" className="segmentos">
      <button role="tab" aria-selected={actual === "hoy"} onClick={() => ir("hoy", "/equipo")}>Hoy</button>
      <button role="tab" aria-selected={actual === "mio"} onClick={() => ir("mio", "/equipo/mio")}>Lo mío</button>
      <button role="tab" aria-selected={actual === "calendario"} onClick={() => ir("calendario", "/equipo/calendario")}>Calendario</button>
    </div>
  );
}

export function LoMio({ donde }: { donde: "equipo" | "obra" | "cuenta" }) {
  const { sesion, cargando: cargandoSesion } = useSesion();
  const { obras } = useEquipo();
  const navegar = useNavigate();
  const uid = sesion?.user.id ?? null;
  const { datos, cargando } = useCarga(() => (uid ? leerResumen(uid) : Promise.resolve(null)), [uid]);
  const { datos: equipos } = useCarga(() => (uid ? misEquipos().catch(() => []) : Promise.resolve([])), [uid]);
  if (!cargandoSesion && !sesion) return <Navigate to="/acceso" replace />;

  const req = datos?.requisitos ?? null;
  const faltan = req && !req.completo ? pasosPendientes(req) : 0;
  const ventas = (datos?.ventas ?? []).filter((v) => v.production_id);
  const boletos = ventas.reduce((n, v) => n + v.boletos, 0);

  return (
    <main className={`pantalla${donde === "cuenta" ? " sin-barra" : ""}`}>
      <div className="contenido" style={{ display: "flex", flexDirection: "column", gap: 0 }}>
        {donde === "cuenta" && <Volver a="/cuenta" className="circulo" etiqueta="Volver a Cuenta" style={{ marginBottom: 14 }} />}
        <h1 className="titulo-grande" style={{ minHeight: 44, display: "flex", alignItems: "center" }}>{donde === "equipo" ? "Equipo" : donde === "obra" ? "Mi obra" : "Lo mío en DARF"}</h1>
        {donde === "equipo" && <div style={{ marginTop: 12 }}><SegmentoEquipo actual="mio" /></div>}

        {donde === "obra" && obras.length > 0 && (
          <>
            <Titulo>{obras.length === 1 ? "Mi obra" : "Mis obras"}</Titulo>
            <div className="tarjeta lista">
              {obras.map((o) => <Fila key={o.production_id} icono="mascara" texto={o.nombre} ayuda={o.papeles.join(" · ") || "Integrante"} onClick={() => navegar(`/mi-obra/${o.production_id}`)} />)}
            </div>
          </>
        )}

        {faltan > 0 && (
          <button onClick={() => navegar("/cuenta/requisitos")} className="tarjeta" style={{ marginTop: 16, padding: 16, display: "flex", alignItems: "center", gap: 14, textAlign: "left", cursor: "pointer", borderColor: "var(--acento)", color: "var(--texto)" }}>
            <span style={{ minWidth: 34, height: 34, borderRadius: 17, background: "var(--acento)", color: "#ffffff", fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center" }}>{faltan}</span>
            <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontWeight: 800 }}>Antes de empezar</span>
              <span className="suave" style={{ fontSize: 12 }}>{faltan === 1 ? "Te falta 1 paso" : `Te faltan ${faltan} pasos`} para tu taller u obra</span>
            </span>
            <Icono nombre="derecha" tamano={18} grosor={2} />
          </button>
        )}

        <Titulo>{donde === "obra" ? "Lo mío" : "Lo tuyo como parte de DARF"}</Titulo>
        {cargando && !datos ? <div className="esqueleto" style={{ height: 180, borderRadius: 20 }} /> : (
          <div className="tarjeta lista">
            <Fila icono="calendario" texto="Mi calendario" ayuda="Ensayos, funciones, juntas y tus boletos" onClick={() => navegar(donde === "equipo" ? "/equipo/calendario" : "/cuenta/calendario")} />
            {datos?.nomina && <Fila icono="tarjeta" texto="Mi trabajo en DARF" ayuda="Tu puesto y lo que te han pagado" onClick={() => navegar("/cuenta/nomina")} />}
            {datos?.honorarios && <Fila icono="wallet" texto="Mis honorarios" ayuda="Cómo cobras y lo que te han pagado" onClick={() => navegar("/cuenta/honorarios")} />}
            {(datos?.contratos ?? 0) > 0 && <Fila icono="documento" texto="Mis contratos" ayuda={`${datos!.contratos} ${datos!.contratos === 1 ? "contrato" : "contratos"}`} onClick={() => navegar("/cuenta/contratos")} />}
            {req && <Fila icono="lista" texto="Antes de empezar" ayuda={req.completo ? "Tienes todo listo" : "Lo que falta para tu taller u obra"} onClick={() => navegar("/cuenta/requisitos")} />}
            {req && <Fila icono="documento" texto="Mi expediente" ayuda="Datos personales, salud y emergencia" onClick={() => navegar("/cuenta/expediente")} />}
            <Fila icono="cuenta" texto="Perfil profesional" ayuda="Lo que ven directores y público" onClick={() => navegar("/cuenta/perfil-profesional")} />
            {ventas.length > 0 && <Fila icono="flecha" texto="Mis ventas" ayuda={`${boletos} ${boletos === 1 ? "boleto" : "boletos"} con tu código`} onClick={() => navegar("/cuenta/ventas")} />}
          </div>
        )}

        {(equipos?.length ?? 0) > 0 && (
          <>
            <Titulo>Mi equipo de producción</Titulo>
            <div className="tarjeta lista">
              {equipos!.map((e) => <Fila key={e.production_id ?? "general"} icono="equipo" texto={e.nombre} ayuda={`${e.roles.join(", ") || "Equipo"} · notas, juntas, avisos y archivos`} onClick={() => navegar(`/equipo/espacio/${e.production_id ?? "general"}`)} />)}
            </div>
          </>
        )}

        {donde === "equipo" && obras.length > 0 && (
          <>
            <Titulo>También estás en</Titulo>
            <div className="tarjeta lista">
              {obras.map((o) => <Fila key={o.production_id} icono="mascara" texto={o.nombre} ayuda={`${o.papeles.join(" · ") || "Integrante"} · portal de la obra`} onClick={() => navegar(`/mi-obra/${o.production_id}`)} />)}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
