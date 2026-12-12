// Keep-alive / health check: answered by the Node server itself (no database call, never cached).
// A Hostinger cron calls it every 4 minutes so the server does not go to sleep (a cold start once returned 500).
export const dynamic = 'force-dynamic';
export function GET() {
  return new Response('ok', { headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
}
