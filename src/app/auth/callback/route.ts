import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { SITE_URL } from '@/lib/supabase/env';
// Email confirmation / password recovery links land here, then continue to ?next=
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next') ?? '/fr/account';
  const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/fr/account';
  const sb = await supabaseServer();
  if (code && sb) await sb.auth.exchangeCodeForSession(code);
  // Behind the host's proxy req.url carries the internal address (0.0.0.0:3000): use the public site URL.
  const host = req.headers.get('x-forwarded-host');
  const origin = host ? `${req.headers.get('x-forwarded-proto') ?? 'https'}://${host}` : SITE_URL;
  return NextResponse.redirect(new URL(safe, origin));
}
