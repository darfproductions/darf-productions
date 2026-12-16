import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";

// Refresca la sesión de Supabase una vez por navegación, antes de renderizar,
// y devuelve las cookies actualizadas al navegador. No decide permisos: la
// autorización real vive en la base de datos (RLS + funciones).
export async function proxy(request: NextRequest) {
  // Sin sesión no hay nada que refrescar: la mayoría de las visitas (público y buscadores) se va directo,
  // sin crear el cliente de Supabase. Ahorra CPU de Vercel en cada página (2026-12-15).
  if (!tieneSesion(request)) return NextResponse.next({ request });
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    env.supabaseUrl,
    env.supabasePublishableKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
          Object.entries(headers ?? {}).forEach(([key, value]) =>
            response.headers.set(key, value),
          );
        },
      },
    },
  );

  await supabase.auth.getClaims();
  return response;
}

/** ¿Trae la cookie de sesión de Supabase (sb-<proyecto>-auth-token, a veces en partes .0, .1…)? */
function tieneSesion(request: NextRequest): boolean {
  return request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
