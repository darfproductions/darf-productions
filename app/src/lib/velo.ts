import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import { useApariencia } from "~/lib/apariencia";
import { esClaro } from "~/lib/tema";

/** El velo de arriba (detrás de la hora y la batería) toma el color de lo que pasa por debajo, no el del modo:
 *  en Inicio, el de la obra que estás viendo. Con null vuelve al fondo normal. También pone la hora en blanco o negro. */
export function useVelo(color: string | null) {
  const { modo } = useApariencia();
  useEffect(() => {
    const raiz = document.documentElement;
    const oscuro = color ? !esClaro(color) : modo === "noche";
    if (color) raiz.style.setProperty("--velo", color);
    else raiz.style.removeProperty("--velo");
    if (Capacitor.isNativePlatform()) StatusBar.setStyle({ style: oscuro ? Style.Dark : Style.Light }).catch(() => {});
  }, [color, modo]);
  useEffect(() => () => {
    document.documentElement.style.removeProperty("--velo");
    if (Capacitor.isNativePlatform()) StatusBar.setStyle({ style: document.documentElement.dataset.modo === "dia" ? Style.Light : Style.Dark }).catch(() => {});
  }, []);
}
