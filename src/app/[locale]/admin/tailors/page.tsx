import Link from 'next/link';
import { formatMoney } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { ActionForm } from '@/components/forms';
import { saveRates } from '@/lib/actions/pay';

type Rate = { piece: string; machine: number; handmade: number };
type Line = { piece: string; qty: number };

/** Tailor pay: piece rates, and what each tailor has earned and not yet been paid. */
export default async function Tailors({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requirePermission(locale, 'payments.manage');
  const sb = (await supabaseServer())!;
  const { data: roles } = await sb.from('role_permissions').select('role').eq('permission', 'workshop.access');
  const workshopRoles = [...new Set((roles ?? []).map((r) => r.role as string))].filter((r) => !['admin', 'super_admin'].includes(r));
  const [{ data: people }, { data: rates }, { data: pct }, { data: earn }, { data: adv }] = await Promise.all([
    sb.from('profiles').select('id,full_name,email,role,atelier').in('role', workshopRoles.length ? workshopRoles : ['tailor']).order('full_name'),
    sb.from('tailor_rates').select('piece,machine,handmade'),
    sb.from('settings').select('value').eq('key', 'retouche_tailor_percent').maybeSingle(),
    sb.from('tailor_earnings').select('tailor_id,amount,lines').is('payout_id', null),
    sb.from('tailor_advances').select('tailor_id,amount').is('payout_id', null),
  ]);
  const money = (n: number) => formatMoney(n, locale);
  const rate = (p: string) => ((rates ?? []) as Rate[]).find((r) => r.piece === p);
  const allZero = ((rates ?? []) as Rate[]).every((r) => !Number(r.machine) && !Number(r.handmade));
  const sum = (rows: { tailor_id: string; amount: number }[] | null, id: string) => (rows ?? []).filter((r) => r.tailor_id === id).reduce((a, r) => a + Number(r.amount), 0);
  const pieces = (id: string) => ((earn ?? []) as { tailor_id: string; lines: Line[] }[]).filter((r) => r.tailor_id === id).reduce((a, r) => a + (r.lines ?? []).reduce((b, l) => b + Number(l.qty || 0), 0), 0);
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('paie.title')} image="/models/atelier-tailor.webp" lead={t('paie.lead')} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section className="card p-0 overflow-hidden min-w-0">
          {(people ?? []).length === 0 ? <p className="p-6 text-sm text-stone">{t('paie.noTailors')}</p> : (
            <table className="table table-fixed"><thead><tr><th>{t('paie.tailor')}</th><th className="w-[5.5rem] !text-end">{t('paie.pieces')}</th><th className="hidden sm:table-cell w-[8.5rem] !text-end">{t('paie.earned')}</th><th className="hidden md:table-cell w-[8rem] !text-end">{t('paie.advances')}</th><th className="w-[8.5rem] !text-end">{t('paie.due')}</th></tr></thead>
              <tbody>{(people ?? []).map((p) => {
                const e = sum(earn as never, p.id), a = sum(adv as never, p.id);
                return (
                  <tr key={p.id}><td data-label={t('paie.tailor')} className="min-w-0"><Link href={`/${locale}/admin/tailors/${p.id}`} className="link-u font-medium block truncate">{p.full_name || p.email}</Link><span className="text-xs text-stone">{p.atelier ? t(`work.${p.atelier as 'casablanca'}`) : ''}</span></td>
                    <td data-label={t('paie.pieces')} className="num">{pieces(p.id)}</td>
                    <td data-label={t('paie.earned')} className="hidden sm:table-cell num">{money(e)}</td>
                    <td data-label={t('paie.advances')} className="hidden md:table-cell num">{a ? `−${money(a)}` : '—'}</td>
                    <td data-label={t('paie.due')} className={`num font-medium ${e - a > 0 ? 'text-gold-dark' : ''}`}>{money(e - a)}</td></tr>
                );
              })}</tbody></table>)}
        </section>
        <section className="card p-6">
          <h2 className="font-serif text-2xl">{t('paie.rates')}</h2>
          <p className="text-sm text-stone mt-1">{t('paie.ratesLead')}</p>
          {allZero && <p className="text-sm text-danger mt-3" role="status">{t('paie.ratesEmpty')}</p>}
          <ActionForm action={saveRates} submit={t('paie.saveRates')} pendingLabel={t('common.saving')} className="mt-4">
            <input type="hidden" name="locale" value={locale} />
            <table className="w-full text-sm"><thead><tr className="text-[11px] uppercase tracking-[0.14em] text-stone"><th className="text-start font-normal pb-2">{t('paie.piece')}</th><th className="text-start font-normal pb-2">{t('paie.machine')}</th><th className="text-start font-normal pb-2">{t('paie.handmade')}</th></tr></thead>
              <tbody>{(['jacket', 'trousers', 'waistcoat', 'shirt'] as const).map((p) => (
                <tr key={p}><td className="pe-3 py-1.5">{t(`paie.piece_${p}`)}</td>
                  <td className="pe-2 py-1.5"><input name={`${p}_machine`} inputMode="decimal" defaultValue={Number(rate(p)?.machine ?? 0)} className="field !min-h-10" aria-label={`${t(`paie.piece_${p}`)} · ${t('paie.machine')}`} /></td>
                  <td className="py-1.5"><input name={`${p}_handmade`} inputMode="decimal" defaultValue={Number(rate(p)?.handmade ?? 0)} className="field !min-h-10" aria-label={`${t(`paie.piece_${p}`)} · ${t('paie.handmade')}`} /></td></tr>
              ))}</tbody></table>
            <label className="label mt-4" htmlFor="rt-pct">{t('paie.retouchePct')}</label>
            <input id="rt-pct" name="retouche_percent" inputMode="decimal" defaultValue={Number((pct?.value as { percent?: number } | null)?.percent ?? 0)} className="field max-w-[8rem]" />
          </ActionForm>
        </section>
      </div>
    </div>
  );
}
