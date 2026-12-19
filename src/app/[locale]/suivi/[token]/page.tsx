import type { Metadata } from 'next';
import { formatDate, formatMoney, lt, type Locale, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { supabaseServer } from '@/lib/supabase/server';
import { waNumber } from '@/lib/phone';
import type { ReceiptData } from '@/lib/receipt';
import { getViewer } from '@/lib/auth';
import { TrackLogin } from '@/components/track-login';

/** m•••@gmail.com: enough for the client to recognise their account, without showing the whole address. */
function maskEmail(e: string | null | undefined) {
  if (!e || !e.includes('@')) return null;
  const [u, dom] = e.split('@');
  return `${u.slice(0, 1)}${'•'.repeat(Math.max(3, Math.min(8, u.length - 1)))}@${dom}`;
}

export const metadata: Metadata = { robots: { index: false, follow: false } };

const STEPS = { costume: ['received', 'in_production', 'fitting', 'ready', 'delivered'], retouche: ['received', 'in_production', 'ready', 'delivered'] } as const;

/** Order tracking page opened by the QR code on the client's receipt. The long random token is the key: no account needed. */
export default async function Track({ params }: { params: Promise<{ locale: string; token: string }> }) {
  const { locale, t } = await i18n(params);
  const { token } = await params;
  const sb = await supabaseServer();
  const ok = /^[0-9a-f]{64}$/.test(token) && sb;
  const { data } = ok ? await sb.rpc('order_receipt', { p_token: token }) : { data: null };
  if (!data) {
    return (
      <div className="container-x max-w-xl py-16 text-center">
        <h1 className="font-serif text-4xl">{t('track.notFound')}</h1>
        <p className="text-stone mt-3">{t('track.notFoundLead')}</p>
      </div>
    );
  }
  const d = data as ReceiptData;
  const o = d.order as ReceiptData['order'] & { status: string };
  const { data: sts } = await sb!.from('order_statuses').select('code,name,description,sort');
  const byCode = new Map((sts ?? []).map((s) => [s.code as string, s as { code: string; name: LText; description: LText; sort: number }]));
  const cur = byCode.get(o.status);
  const cancelled = o.status === 'cancelled';
  const steps = (o.service === 'retouche' ? STEPS.retouche : STEPS.costume).map((code) => byCode.get(code)).filter(Boolean) as { code: string; name: LText; sort: number }[];
  const reached = (s: { sort: number }) => !cancelled && (cur?.sort ?? 0) >= s.sort;
  const L: Locale = locale;
  const when = (iso: string | null) => (iso ? formatDate(iso, L, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }) : t('track.notSet'));
  const dayOnly = (d: string) => formatDate(`${d}T12:00:00Z`, L, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Casablanca' });
  const rest = Math.max(0, Number(o.total) - Number(o.paid));
  const ac = d.atelier_contact ?? {};
  const phone = ac.phone || d.contact.phone || '';
  const wa = waNumber(ac.whatsapp || d.contact.whatsapp || phone);
  const address = ac.address || d.contact.address || '';
  const first = (d.customer.full_name ?? '').split(' ')[0];
  const viewer = await getViewer();
  const orderId = (o as { id?: string }).id;
  const hasAccount = !d.customer.claim_code;   // walk-in clients without an online account get a code instead

  return (
    <div className="container-x max-w-2xl py-10 sm:py-14">
      <p className="label">{t('track.title')} · <bdi dir="ltr">N° {o.order_number}</bdi></p>
      <h1 className="font-serif text-4xl sm:text-5xl mt-2">{first ? t('track.hello', { name: first }) : t('track.title')}</h1>
      <p className="text-stone mt-2">{t('track.lead')}</p>

      <section className="card p-6 sm:p-7 mt-8">
        <p className="label">{t('track.now')}</p>
        <p className={`font-serif text-3xl mt-1 ${cancelled ? 'text-danger' : ''}`}>{cur ? lt(cur.name, L) : o.status}</p>
        {cur && lt(cur.description, L) && <p className="text-sm text-stone mt-1">{lt(cur.description, L)}</p>}
        {!cancelled && (
          <ol className="mt-6 grid gap-3" aria-label={t('track.steps')}>
            {steps.map((s) => (
              <li key={s.code} className="flex items-center gap-3 text-sm">
                <span aria-hidden className={`inline-flex w-6 h-6 shrink-0 rounded-full items-center justify-center text-[11px] ${reached(s) ? 'bg-gold text-ink' : 'border border-line text-stone'}`}>{reached(s) ? '✓' : ''}</span>
                <span className={reached(s) ? 'text-ink' : 'text-stone'}>{lt(s.name, L)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="card p-6 sm:p-7 mt-4 grid sm:grid-cols-2 gap-5">
        {o.service !== 'retouche' && <div><p className="label">{t('track.fitting')}</p><p className="font-medium first-letter:uppercase">{when(o.fitting_at)}</p></div>}
        <div><p className="label">{t('track.due')}</p><p className="font-medium first-letter:uppercase">{o.due_at || !o.estimated_completion ? when(o.due_at) : dayOnly(o.estimated_completion)}</p></div>
      </section>

      <section className="card p-6 sm:p-7 mt-4">
        <p className="label">{t('track.pieces')}</p>
        <ul className="divide-y hairline">
          {d.items.map((it, i) => <li key={i} className="py-2 flex justify-between gap-4"><span>{lt(it.product, L)}{it.quantity > 1 ? ` ×${it.quantity}` : ''}</span><span className="num text-stone">{formatMoney(it.line_total, L)}</span></li>)}
          {o.service === 'retouche' && (o.retouche_lines ?? []).map((l, i) => <li key={`r${i}`} className="py-2 flex justify-between gap-4"><span>{l.label}</span><span className="num text-stone">{formatMoney(l.price, L)}</span></li>)}
        </ul>
        <dl className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-ink">
          <div><dt className="label">{t('track.total')}</dt><dd className="tabular-nums font-medium">{formatMoney(o.total, L)}</dd></div>
          <div><dt className="label">{t('track.paid')}</dt><dd className="tabular-nums font-medium">{formatMoney(o.paid, L)}</dd></div>
          <div><dt className="label">{t('track.rest')}</dt><dd className={`tabular-nums font-medium ${rest > 0 ? 'text-danger' : 'text-ok'}`}>{formatMoney(rest, L)}</dd></div>
        </dl>
        <a href={`/api/receipt/${token}?locale=${L === 'en' || L === 'de' ? L : 'fr'}`} target="_blank" rel="noopener" className="link-u text-sm inline-block mt-5">{t('track.receipt')}</a>
      </section>

      <section className="card p-6 sm:p-7 mt-4">
        <p className="label">{t('track.atelier')}</p>
        <p className="font-serif text-2xl">COSTUM TAILOR{o.atelier ? ` · ${t(`work.${o.atelier as 'casablanca'}`)}` : ''}</p>
        {address && <p className="text-sm text-stone mt-1 whitespace-pre-line" dir="auto">{address}</p>}
        <div className="flex flex-wrap gap-2 mt-4">
          {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`} className="btn btn-ghost btn-sm">{t('track.call')} · <bdi dir="ltr">{phone}</bdi></a>}
          {wa && <a href={`https://wa.me/${wa}?text=${encodeURIComponent(`${t('track.title')} N° ${o.order_number}`)}`} className="btn btn-primary btn-sm" target="_blank" rel="noopener noreferrer">{t('track.whatsapp')}</a>}
        </div>
      </section>

      <section className="card p-6 sm:p-7 mt-4 !bg-[#F3EEE6]">
        <p className="label">{t('track.accountTitle')}</p>
        {viewer ? (
          <a href={viewer.isStaff && orderId ? `/${L}/admin/orders/${orderId}` : `/${L}/account/orders/${encodeURIComponent(o.order_number)}`} className="btn btn-primary btn-sm mt-2">{viewer.isStaff ? t('track.openStaff') : t('track.open')}</a>
        ) : hasAccount ? (
          <>
            <p className="text-sm text-stone">{t('track.accountLeadLogin')}</p>
            <TrackLogin locale={L} next={`/${L}/account/orders/${encodeURIComponent(o.order_number)}`} emailHint={maskEmail(d.customer.email)} />
          </>
        ) : (
          <>
            <p className="text-sm">{t('track.accountLead')}</p>
            <p className="font-bold tracking-wider text-xl mt-2" dir="ltr">{d.customer.claim_code!.replace(/(.{5})/, '$1 ')}</p>
            <div className="flex flex-wrap items-center gap-4 mt-4">
              <a href={`/${L}/signup?next=${encodeURIComponent(`/${L}/account`)}`} className="btn btn-primary btn-sm">{t('track.account')}</a>
              <a href={`/${L}/login?next=${encodeURIComponent(`/${L}/account`)}`} className="link-u text-sm">{t('track.haveAccount')}</a>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
