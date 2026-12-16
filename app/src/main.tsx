import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "~/App";
import "~/estilos.css";

// En iPhone, :active (el "hundirse" al presionar) solo se activa si la página escucha toques.
document.addEventListener("touchstart", () => {}, { passive: true });

createRoot(document.getElementById("raiz")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
