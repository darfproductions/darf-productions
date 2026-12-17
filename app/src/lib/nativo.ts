import { registerPlugin } from "@capacitor/core";

// Complemento propio de iOS (plugins/darf-apple): Iniciar sesión con Apple y Añadir a Apple Wallet.
export type RespuestaApple = { identityToken: string; nombre: string; apellido: string; correo: string };
export const DarfApple = registerPlugin<{
  entrar(o: { nonce: string }): Promise<RespuestaApple>;
  agregarPase(o: { datos: string }): Promise<{ estado: "agregado" | "ya_estaba" | "cancelado" }>;
}>("DarfApple");

// Widgets e ícono de la app (fase 6e). iOS: plugins/darf-apple (DarfNativoPlugin.swift); Android: MainActivity.
export type NombreIcono = "principal" | "dorado" | "casa" | "academy";
export const DarfNativo = registerPlugin<{
  guardarWidget(o: { datos: string }): Promise<void>;
  cambiarIcono(o: { nombre: NombreIcono }): Promise<{ nombre: NombreIcono }>;
  iconoActual(): Promise<{ nombre: NombreIcono }>;
  /** Modo puerta en vivo: iPhone, pantalla de bloqueo e isla dinámica (iOS 16.2+); Android, una notificación.
   *  funcion: la hora de la función en milisegundos. Se quita sola 3 horas después de que empieza. */
  puertaIniciar(o: { obra: string; funcion: number; entraron: number; vendidos: number; liga: string }): Promise<{ activa?: boolean }>;
  puertaTerminar(): Promise<void>;
}>("DarfNativo");
