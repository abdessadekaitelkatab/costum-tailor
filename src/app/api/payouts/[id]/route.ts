import { formatDate, makeT, type Locale, type TKey } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';
import { getViewer } from '@/lib/auth';
import { newDoc, pdfResponse } from '@/lib/pdf';

/** Pay slip of one payout. RLS: the tailor paid, or staff with payments/employees management. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  if (!(await getViewer())) return new Response('Unauthorized', { status: 401 });
  const sb = (await supabaseServer())!;
  const { data: p } = await sb.from('tailor_payouts').select('id,upto,gross,advances,net,method,atelier,paid_at,note,tailor:profiles!tailor_payouts_tailor_id_fkey(full_name,email)').eq('id', id).maybeSingle();
  if (!p) return new Response('Not found', { status: 404 });
  const locale: Locale = new URL(req.url).searchParams.get('locale') === 'en' ? 'en' : 'fr';
  const t = makeT(locale);
  const [{ data: earn }, { data: adv }] = await Promise.all([
    sb.from('tailor_earnings').select('order_number,lines,amount,earned_on').eq('payout_id', id).order('earned_on'),
    sb.from('tailor_advances').select('amount,given_on,note').eq('payout_id', id).order('given_on'),
  ]);
  const tl = (Array.isArray(p.tailor) ? p.tailor[0] : p.tailor) as { full_name: string | null; email: string | null } | null;
  const money = (n: number) => `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} DH`;
  const day = (d: string) => formatDate(d, locale, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const w = await newDoc(`${t('paie.slip')} ${tl?.full_name ?? ''}`);
  w.header(t('brand.tagline'), t('paie.slip'));
  w.pairs([[t('paie.tailor'), tl?.full_name || tl?.email || '-'], [t('paie.paidOn'), day(p.paid_at)], [t('paie.payUpto'), day(p.upto)], [t('work.atelier'), t(`work.${p.atelier as 'casablanca'}`)]]);
  w.title(t('paie.lines'));
  w.table([t('paie.date'), t('paie.order'), t('paie.pieces'), t('paie.amount')],
    ((earn ?? []) as { order_number: string | null; lines: { piece: string; qty: number }[]; amount: number; earned_on: string }[]).map((e) => [day(e.earned_on), e.order_number ?? '', e.lines.map((l) => `${l.qty}x ${t(`paie.piece_${l.piece}` as TKey)}`).join(', '), money(e.amount)]), [0.18, 0.22, 0.38, 0.22]);
  if ((adv ?? []).length) {
    w.title(t('paie.advances'));
    w.table([t('paie.date'), t('paie.note'), t('paie.amount')], (adv ?? []).map((a) => [day(a.given_on as string), (a.note as string | null) ?? '', `-${money(a.amount as number)}`]), [0.2, 0.55, 0.25]);
  }
  w.title(t('paie.total'));
  w.boxes([[t('paie.gross'), money(p.gross)], [t('paie.advances'), `-${money(p.advances)}`], [t('paie.net'), money(p.net)]], { dark: 2 });
  if (p.note) w.text(p.note, { size: 9, color: 'stone' });
  w.footer('COSTUM TAILOR');
  return pdfResponse(await w.doc.save(), `paie-${(tl?.full_name ?? 'tailleur').replace(/\s+/g, '-')}-${p.upto}.pdf`);
}
