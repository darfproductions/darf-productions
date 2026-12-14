import type { NextConfig } from "next";

// Imágenes de las obras (logo, ambiente, retratos) desde el Storage de Supabase
// del entorno (bucket público `producciones`).
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;

// Protecciones del navegador para todo el sitio (0088+, Bloque 2):
// - nadie más puede meter la página en un marco (evita clics engañados en el panel);
// - siempre por conexión segura; no adivinar tipos de archivo; no mandar la ruta completa a otros sitios;
// - solo la cámara propia (Puerta y escáneres), nada de micrófono ni ubicación.
const seguridad = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Wallet (2026-10-14): las rutas de los pases leen logos e imágenes de public/ desde el disco.
  outputFileTracingIncludes: {
    "/cuenta/wallet/**": ["./public/marca/**", "./public/producciones/**"],
    "/wallet/img/**": ["./public/marca/**", "./public/producciones/**"],
    "/wallet/apple/**": ["./public/marca/**", "./public/producciones/**"],
    // Medallas (0103/0104): se dibujan con Montserrat (assets/fuentes).
    "/medalla/**": ["./assets/fuentes/**"],
    // Hojas de boletos impresos: se dibujan con Montserrat.
    "/panel/producciones/*/boletos/venta-fisica/*/hojas": ["./assets/fuentes/**"],
    // Imágenes de venta (0173): "Aparta tu lugar" y tarjeta de regalo.
    "/panel/producciones/*/boletos/resumen/imagen": ["./assets/fuentes/**", "./public/marca/**"],
    "/panel/producciones/*/boletos/configuracion/regalo": ["./assets/fuentes/**", "./public/marca/**"],
  },
  images: {
    remotePatterns: supabaseHost
      ? [
          { protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/public/producciones/**" },
          // Copia local de pruebas (Storage simulado por http).
          ...(supabaseHost === "localhost" ? [{ protocol: "http" as const, hostname: "localhost", pathname: "/storage/v1/object/public/producciones/**" }] : []),
        ]
      : [],
  },
  // Service worker (app instalable y push): siempre la versión más reciente.
  async headers() {
    return [
      { source: "/:path*", headers: seguridad },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
