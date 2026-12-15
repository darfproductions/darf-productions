import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { PASSWORD_AYUDA, passwordOk } from "@/lib/account-rules";
import { mensajeError } from "@/lib/errores";
import { Pagina } from "~/pantallas/Paginas";
import { useSesion } from "~/lib/sesion";
import { supabase } from "~/lib/supabase";

// Poner una contraseña nueva: a esta pantalla llega quien pidió "Olvidé mi contraseña" y abrió el enlace del correo
// (la app ya abrió su sesión con el código del enlace). También sirve para cambiarla estando dentro.
export function Contrasena() {
  const { sesion, cargando } = useSesion();
  const navegar = useNavigate();
  const [nueva, setNueva] = useState("");
  const [otra, setOtra] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [lista, setLista] = useState(false);

  if (!cargando && !sesion) return <Navigate to="/acceso" replace />;

  const guardar = async (ev: FormEvent) => {
    ev.preventDefault();
    setError(null);
    if (nueva !== otra) return setError("Las dos contraseñas no coinciden.");
    if (!passwordOk(nueva, sesion?.user.email ?? "")) return setError(`Esa contraseña no sirve. ${PASSWORD_AYUDA}`);
    setEnviando(true);
    const { error } = await supabase.auth.updateUser({ password: nueva });
    setEnviando(false);
    if (error) return setError(/different from the old/i.test(error.message) ? "Usa una contraseña distinta a la anterior." : mensajeError(error));
    setLista(true);
  };

  return (
    <Pagina etiqueta="Tu cuenta" titulo="Contraseña nueva" intro={sesion?.user.email ? `Para ${sesion.user.email}.` : undefined}>
      {lista ? (
        <>
          <p className="aviso" role="status" style={{ margin: 0 }}>Listo, ya puedes entrar con tu contraseña nueva.</p>
          <button className="boton principal" onClick={() => navegar("/cuenta", { replace: true })}>Ir a mi cuenta</button>
        </>
      ) : (
        <form onSubmit={guardar} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label className="campo">Contraseña nueva
            <input type="password" autoComplete="new-password" required value={nueva} onChange={(e) => setNueva(e.target.value)} />
            <span className="suave" style={{ fontSize: 12, fontWeight: 500, lineHeight: 1.5 }}>{PASSWORD_AYUDA}</span>
          </label>
          <label className="campo">Escríbela otra vez
            <input type="password" autoComplete="new-password" required value={otra} onChange={(e) => setOtra(e.target.value)} />
          </label>
          {error && <p className="aviso error" role="alert" style={{ margin: 0 }}>{error}</p>}
          <button className="boton principal" type="submit" disabled={enviando}>{enviando ? "Guardando…" : "Guardar contraseña"}</button>
        </form>
      )}
    </Pagina>
  );
}
