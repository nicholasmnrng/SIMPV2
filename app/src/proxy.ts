import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { readSupabaseEnv } from "@/shared/supabase/env";

/**
 * Memperbarui sesi Supabase dan menahan halaman akun bagi pengguna yang belum
 * masuk. Hanya berjalan pada rute autentikasi; halaman prototipe simulasi T01
 * tidak tersentuh.
 */
export async function proxy(request: NextRequest) {
  const env = readSupabaseEnv();
  let response = NextResponse.next({ request });
  if (!env) return response;

  const supabase = createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet, headers) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet)
          response.cookies.set(name, value, options);
        for (const [key, value] of Object.entries(headers))
          response.headers.set(key, value);
      },
    },
  });

  // getUser memvalidasi token ke server Auth (bukan hanya membaca cookie).
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;

  if (!user && path.startsWith("/akun")) {
    const url = request.nextUrl.clone();
    url.pathname = "/masuk";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (user && path === "/masuk") {
    const url = request.nextUrl.clone();
    url.pathname = "/akun";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/masuk", "/akun/:path*"],
};
