import { formatDate, makeT, type LText, lt } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';
import { can, getViewer } from '@/lib/auth';
import { labelsPdf, type LabelPiece } from '@/lib/labels';
import { pdfResponse } from '@/lib/pdf';
import { SITE_URL } from '@/lib/supabase/env';

/** QR labels for an order: one per piece (a two-piece suit ×2 gives 4 labels). Staff only. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const v = await getViewer();
  if (!v || !(can(v, 'orders.view_all') || can(v, 'workshop.access'))) return new Response('Unauthorized', { status: 401 });
  const sb = (await supabaseServer())!;
  const { data: o } = await sb.from('orders').select('id,order_number,atelier,service,retouche_lines,due_at,estimated_completion,customer:profiles!orders_customer_id_fkey(full_name),items:order_items(quantity,product_snapshot)').eq('id', id).maybeSingle();
  if (!o) return new Response('Not found', { status: 404 });
  const { data: extra } = await sb.from('orders').select('group_label,production_atelier').eq('id', id).maybeSingle();
  const t = makeT('fr');
  const ex = (extra ?? {}) as { group_label?: string | null; production_atelier?: string | null };
  const at = ex.production_atelier ?? o.atelier;
  const atelier = at === 'casablanca' ? 'Casablanca' : at === 'agadir' ? 'Agadir' : '';
  const dueIso = (o.due_at as string | null) ?? (o.estimated_completion as string | null);
  const due = dueIso ? `${t('shop.dueAt')} ${formatDate(dueIso, 'fr', { day: '2-digit', month: '2-digit', timeZone: 'Africa/Casablanca' })}` : '';
  const client = (o.customer as unknown as { full_name: string | null } | null)?.full_name ?? '';
  const base = { order: o.order_number as string, client, atelier, due, group: ex.group_label ?? null, url: `${SITE_URL}/fr/scan/${o.id}` };
  const names: string[] = [];
  if (o.service === 'retouche') for (const l of (o.retouche_lines ?? []) as { label: string }[]) names.push(`${t('work.retouche')} · ${l.label}`);
  else for (const it of (o.items ?? []) as { quantity: number; product_snapshot: { name?: LText; parts?: string[] } }[]) {
    const parts = it.product_snapshot.parts?.length ? it.product_snapshot.parts : [''];
    for (let q = 0; q < Math.max(1, it.quantity); q++) for (const p of parts) {
      names.push(p && ['jacket', 'trousers', 'waistcoat', 'shirt'].includes(p) ? t(`paie.piece_${p as 'jacket'}`) : lt(it.product_snapshot.name, 'fr'));
    }
  }
  if (!names.length) names.push(t('work.costume'));
  const pieces: LabelPiece[] = names.slice(0, 120).map((piece, i, all) => ({ ...base, piece, index: i + 1, count: all.length }));
  return pdfResponse(await labelsPdf(pieces, `Etiquettes ${o.order_number}`), `etiquettes-${o.order_number}.pdf`);
}
