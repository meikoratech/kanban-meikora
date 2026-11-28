import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { createNonce, pageCsp } from "@/lib/security-headers";
import type { Database } from "@/types/database";

const PUBLIC_PATHS = ["/login", "/forgot-password", "/reset-password", "/accept-invite", "/oauth/consent"];

/** Renova a sessao em toda navegacao e manda para o login quem nao esta autenticado. */
export async function proxy(request: NextRequest) {
  // O Next le o nonce da CSP da requisicao e o coloca nos scripts dele; o layout le `x-nonce`.
  const nonce = createNonce();
  const csp = pageCsp(nonce, {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    dev: process.env.NODE_ENV === "development",
    https: (process.env.APP_URL ?? "").startsWith("https://"),
  });
  request.headers.set("x-nonce", nonce);
  request.headers.set("content-security-policy", csp);
  const withCsp = (res: NextResponse) => {
    res.headers.set("content-security-policy", csp);
    return res;
  };

  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items, headers) => {
          items.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers).forEach(([name, value]) => response.headers.set(name, value));
        },
      },
    },
  );

  // getClaims valida a assinatura do token e o renova se preciso. A autorizacao
  // de verdade e da RLS; as paginas ainda confirmam a pessoa com getUser.
  const { data } = await supabase.auth.getClaims();

  const { pathname, search } = request.nextUrl;
  if (!data?.claims && !PUBLIC_PATHS.includes(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return withCsp(redirect);
  }

  return withCsp(response);
}

export const config = {
  // API e .well-known autenticam por token, nao por cookie.
  matcher: ["/((?!api/|\\.well-known/|_next/static|_next/image|favicon\\.ico|apple-icon\\.png|.*\\.svg$).*)"],
};
