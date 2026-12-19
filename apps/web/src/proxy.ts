import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

const LOCALES = ['fr', 'ar', 'en', 'de'];
function pickLocale(req: NextRequest) {
  const cookie = req.cookies.get('ct_locale')?.value;
  if (cookie && LOCALES.includes(cookie)) return cookie;
  const accept = req.headers.get('accept-language') ?? '';
  for (const part of accept.split(',')) { const l = part.trim().slice(0, 2).toLowerCase(); if (LOCALES.includes(l)) return l; }
  return 'fr';
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const first = pathname.split('/')[1];
  if (!LOCALES.includes(first)) {
    const url = req.nextUrl.clone();
    url.pathname = `/${pickLocale(req)}${pathname === '/' ? '' : pathname}`;
    const host = req.headers.get('x-forwarded-host');
    if (host) { url.host = host; url.port = ''; url.protocol = `${req.headers.get('x-forwarded-proto') ?? 'https'}:`; }
    return NextResponse.redirect(url);
  }
  // Management platform: the public shop pages are switched off and lead to the entry page.
  if (['collections', 'products', 'fabrics', 'bag', 'checkout', 'customize'].includes(pathname.split('/')[2] ?? '')) {
    const url = req.nextUrl.clone();
    url.pathname = `/${first}`;
    const host = req.headers.get('x-forwarded-host');
    if (host) { url.host = host; url.port = ''; url.protocol = `${req.headers.get('x-forwarded-proto') ?? 'https'}:`; }
    return NextResponse.redirect(url);
  }
  let res = NextResponse.next({ request: req });
  res.cookies.set('ct_locale', first, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (url && key) {
    // keep the auth session fresh (rotates cookies)
    const sb = createServerClient(url, key, {
      cookies: {
        getAll: () => req.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => req.cookies.set(name, value));
          res = NextResponse.next({ request: req });
          res.cookies.set('ct_locale', first, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
          list.forEach(({ name, value, options }) => res.cookies.set(name, value, options));
        },
      },
    });
    await sb.auth.getClaims();   // refreshes an expired session; verified locally, no auth-server call per click
  }
  return res;
}
export const config = { matcher: ['/((?!_next|api|auth/callback|favicon.ico|icon.svg|robots.txt|sw.js|manifest.webmanifest|.*\\.(?:png|jpg|svg|webp|ico|webmanifest)$).*)'] };
