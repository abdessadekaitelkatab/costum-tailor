import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
// Email confirmation / password recovery links land here, then continue to ?next=
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const next = url.searchParams.get('next') ?? '/fr/account';
  const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/fr/account';
  const sb = await supabaseServer();
  if (code && sb) await sb.auth.exchangeCodeForSession(code);
  return NextResponse.redirect(new URL(safe, url.origin));
}
