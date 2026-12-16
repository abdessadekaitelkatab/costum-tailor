import { getViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { GET as orderReceipt } from '../orders/[id]/receipt/route';
import { GET as orderSheet } from '../orders/[id]/sheet/route';
import { GET as orderLabels } from '../orders/[id]/labels/route';
import { GET as invoice } from '../invoices/[id]/route';
import { GET as payout } from '../payouts/[id]/route';
import { GET as publicReceipt } from '../receipt/[token]/route';
import { GET as excelExport } from '../admin/export/route';

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const ROUTES: [RegExp, Handler, string][] = [
  [/^\/api\/orders\/([0-9a-f-]{36})\/receipt$/i, orderReceipt as Handler, 'id'],
  [/^\/api\/orders\/([0-9a-f-]{36})\/sheet$/i, orderSheet as Handler, 'id'],
  [/^\/api\/orders\/([0-9a-f-]{36})\/labels$/i, orderLabels as Handler, 'id'],
  [/^\/api\/invoices\/([0-9a-f-]{36})$/i, invoice as Handler, 'id'],
  [/^\/api\/payouts\/([0-9a-f-]{36})$/i, payout as Handler, 'id'],
  [/^\/api\/receipt\/([0-9a-f]{64})$/, publicReceipt as Handler, 'token'],
  [/^\/api\/admin\/export$/, excelExport as Handler, ''],
];
const BUCKET = 'exports';
const KEEP_MS = 60 * 60 * 1000;

/**
 * Files opened OUTSIDE the app (iPad home-screen app, Android app, Mac app): the file is made here for the signed-in
 * user exactly as its own link would make it, a copy is kept under exports/<user id>/ and a signed link valid for
 * 15 minutes is returned. Safari, Chrome or Preview open that link without the user's session.
 */
export async function POST(req: Request) {
  const v = await getViewer();
  if (!v) return Response.json({ error: 'auth' }, { status: 401 });
  const body = (await req.json().catch(() => null)) as { href?: unknown } | null;
  let target: URL;
  try { target = new URL(String(body?.href ?? ''), req.url); } catch { return Response.json({ error: 'bad' }, { status: 400 }); }
  if (target.origin !== new URL(req.url).origin) return Response.json({ error: 'bad' }, { status: 400 });
  const hit = ROUTES.map(([re, fn, key]) => ({ m: target.pathname.match(re), fn, key })).find((x) => x.m);
  if (!hit) return Response.json({ error: 'bad' }, { status: 400 });

  const params = Promise.resolve(hit.key ? { [hit.key]: hit.m![1] } : {});
  const res = await hit.fn(new Request(target.toString(), { headers: req.headers }), { params });
  if (!res.ok) return Response.json({ error: 'file' }, { status: res.status });
  const type = res.headers.get('content-type') ?? 'application/octet-stream';
  const disp = res.headers.get('content-disposition') ?? '';
  const isPdf = type.includes('pdf');
  const real = disp.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const shown = (real ? decodeURIComponent(real) : disp.match(/filename="?([^";]+)"?/i)?.[1]) ?? (isPdf ? 'document.pdf' : 'export.xlsx');
  // storage keys stay plain ASCII; the real name (accents, Arabic) is kept for downloads
  const name = shown.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]/g, '_').slice(0, 120);
  const bytes = new Uint8Array(await res.arrayBuffer());

  const sb = await supabaseServer();
  if (!sb) return Response.json({ error: 'config' }, { status: 503 });
  const store = sb.storage.from(BUCKET);
  const path = `${v.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${name}`;
  const up = await store.upload(path, bytes, { contentType: type, upsert: false, cacheControl: '60' });
  if (up.error) return Response.json({ error: 'upload' }, { status: 502 });
  // PDFs open in the viewer; spreadsheets download under their own name
  const signed = await store.createSignedUrl(path, 15 * 60, isPdf ? undefined : { download: shown });
  if (signed.error || !signed.data?.signedUrl) return Response.json({ error: 'sign' }, { status: 502 });

  // copies older than an hour are removed (best effort)
  try {
    const { data: old } = await store.list(v.id, { limit: 100, sortBy: { column: 'created_at', order: 'asc' } });
    const stale = (old ?? []).filter((f) => f.created_at && Date.now() - new Date(f.created_at).getTime() > KEEP_MS).map((f) => `${v.id}/${f.name}`);
    if (stale.length) await store.remove(stale);
  } catch { /* cleanup only */ }

  return Response.json({ url: signed.data.signedUrl, name }, { headers: { 'Cache-Control': 'no-store' } });
}
