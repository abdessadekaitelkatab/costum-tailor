import { ATELIERS, lt, type FxRates, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, H } from '@/components/admin-bits';
import { ActionForm } from '@/components/forms';
import { saveSettings, saveStatus } from '@/lib/actions/admin';

type PM = { code: string; enabled: boolean; online: boolean; requires_configuration?: boolean; label: LText };

export default async function AdminSettings({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requirePermission(locale, 'settings.manage');
  const sb = (await supabaseServer())!;
  const [{ data: settings }, { data: hours }, { data: statuses }, { data: transitions }] = await Promise.all([
    sb.from('settings').select('key,value'),
    sb.from('business_hours').select('weekday,opens,closes').order('weekday'),
    sb.from('order_statuses').select('code,name,sort,notify_customer,customer_visible,is_terminal').order('sort'),
    sb.from('order_status_transitions').select('from_status,to_status,allowed_roles'),
  ]);
  const get = <T,>(k: string, d: T): T => (settings?.find((s) => s.key === k)?.value as T) ?? d;
  const pms = get<PM[]>('payment_methods', []);
  const deposit = get<{ percent: number }>('deposit', { percent: 50 });
  const fee = get<{ amount: number }>('delivery_fee', { amount: 0 });
  const rates = get<FxRates>('fx_rates', {});
  const contact = get<Record<string, string>>('contact', {});
  const bank = get<Record<string, string>>('bank_details', {});
  const company = get<Record<string, string>>('company', {});
  const reviews = get<Record<string, string>>('review_links', {});
  const shops = get<Record<string, { address?: string; phone?: string; whatsapp?: string }>>('atelier_contacts', {});
  const qc = get<{ enabled?: boolean }>('qc_required', { enabled: true });
  const day = (d: number) => new Date(Date.UTC(2024, 0, 7 + d)).toLocaleDateString(locale === 'ar' ? 'ar-MA' : locale, { weekday: 'long', timeZone: 'UTC' });
  const sName = (c: string) => lt(statuses?.find((s) => s.code === c)?.name as LText, locale) || c;
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.settings')} image="/models/atelier-boutique.webp" lead={t('pages.settingsLead')} />
      <ActionForm action={saveSettings} submit={t('common.save')} pendingLabel={t('common.saving')} className="space-y-8">
        <H locale={locale} />
        <section className="card p-6">
          <h2 className="font-serif text-2xl mb-4">{t('admin.paymentMethods')}</h2>
          <ul className="space-y-2">{pms.map((m) => (
            <li key={m.code}>
              <label className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${m.requires_configuration && !m.enabled ? 'text-stone' : ''}`}>
                <input type="checkbox" name={`pm_${m.code}`} defaultChecked={m.enabled} disabled={m.requires_configuration && !m.enabled} />
                {lt(m.label, locale)}{m.requires_configuration && <span className="badge">{t('admin.requiresConfig')}</span>}
              </label>
            </li>
          ))}</ul>
          <p className="text-xs text-stone mt-3">{t('admin.onlineInfo')}</p>
          <div className="grid sm:grid-cols-2 gap-4 mt-6 max-w-md">
            <div><label className="label" htmlFor="dep">{t('admin.depositPercent')}</label><input id="dep" name="deposit" type="number" min={0} max={100} defaultValue={deposit.percent} className="field" /></div>
            <div><label className="label" htmlFor="fee">{t('admin.deliveryFee')}</label><input id="fee" name="delivery_fee" type="number" min={0} step="0.01" defaultValue={fee.amount} className="field" /></div>
          </div>
          <h3 id="taux" className="label mt-6 scroll-mt-24">{t('fx.ratesTitle')}</h3>
          <div className="grid grid-cols-2 gap-4 max-w-md">{([['EUR', '€'], ['USD', '$']] as const).map(([c, sign]) => (
            <div key={c}><label className="label" htmlFor={`fx_${c}`}><span dir="ltr">1 {sign} = … DH</span></label><input id={`fx_${c}`} name={`fx_${c}`} inputMode="decimal" maxLength={8} autoComplete="off" defaultValue={rates[c] ?? ''} className="field" dir="ltr" /></div>))}</div>
          <p className="text-xs text-stone mt-2">{t('fx.ratesHint')}</p>
        </section>
        <section className="card p-6 grid md:grid-cols-2 gap-8">
          <div className="space-y-3">
            <h2 className="font-serif text-2xl">{t('admin.contact')}</h2>
            <input name="c_email" type="email" defaultValue={contact.email ?? ''} placeholder={t('common.email')} className="field" dir="ltr" />
            <input name="c_phone" defaultValue={contact.phone ?? ''} placeholder={t('common.phone')} className="field" dir="ltr" />
            <input name="c_whatsapp" defaultValue={contact.whatsapp ?? ''} placeholder="WhatsApp" className="field" dir="ltr" />
            <textarea name="c_address" rows={2} defaultValue={contact.address ?? ''} placeholder={t('checkout.address')} className="field" />
          </div>
          <div className="space-y-3">
            <h2 className="font-serif text-2xl">{t('admin.bank')}</h2>
            <input name="b_holder" defaultValue={bank.holder ?? ''} placeholder={t('common.name')} className="field" />
            <input name="b_bank" defaultValue={bank.bank ?? ''} placeholder="Banque / Bank" className="field" />
            <input name="b_iban" defaultValue={bank.iban ?? ''} placeholder="RIB / IBAN" className="field" dir="ltr" />
          </div>
        </section>
        <section className="card p-6">
          <h2 className="font-serif text-2xl mb-1">{t('admin.company')}</h2>
          <p className="text-xs text-stone mb-4">{t('admin.companyInfo')}</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input name="co_name" defaultValue={company.legal_name ?? ''} placeholder={t('admin.legalName')} className="field" />
            <input name="co_address" defaultValue={company.address ?? ''} placeholder={t('checkout.address')} className="field" />
            <input name="co_ice" defaultValue={company.ice ?? ''} placeholder="ICE" className="field" dir="ltr" />
            <input name="co_if" defaultValue={company.if_number ?? ''} placeholder="IF" className="field" dir="ltr" />
            <input name="co_rc" defaultValue={company.rc ?? ''} placeholder="RC" className="field" dir="ltr" />
            <input name="co_patente" defaultValue={company.patente ?? ''} placeholder="Patente" className="field" dir="ltr" />
          </div>
        </section>
        <section id="ateliers" className="card p-6 scroll-mt-24">
          <h2 className="font-serif text-2xl">{t('atelierSet.title')}</h2>
          <p className="text-xs text-stone mb-4">{t('atelierSet.lead')}</p>
          <div className="grid md:grid-cols-2 gap-8">
            {ATELIERS.map((a) => (
              <fieldset key={a} className="space-y-3">
                <legend className="label">{t(`work.${a}`)}</legend>
                <textarea name={`at_addr_${a}`} rows={2} maxLength={300} defaultValue={shops[a]?.address ?? ''} placeholder={t('atelierSet.address')} aria-label={`${t('atelierSet.address')} · ${t(`work.${a}`)}`} className="field" />
                <div className="grid grid-cols-2 gap-3">
                  <input name={`at_phone_${a}`} maxLength={40} defaultValue={shops[a]?.phone ?? ''} placeholder={t('atelierSet.phone')} aria-label={`${t('atelierSet.phone')} · ${t(`work.${a}`)}`} className="field" dir="ltr" inputMode="tel" />
                  <input name={`at_wa_${a}`} maxLength={40} defaultValue={shops[a]?.whatsapp ?? ''} placeholder={t('atelierSet.whatsapp')} aria-label={`${t('atelierSet.whatsapp')} · ${t(`work.${a}`)}`} className="field" dir="ltr" inputMode="tel" />
                </div>
              </fieldset>
            ))}
          </div>
        </section>
        <section id="reviews" className="card p-6 grid md:grid-cols-2 gap-8 scroll-mt-24">
          <div className="space-y-3">
            <h2 className="font-serif text-2xl">{t('reviewSet.title')}</h2>
            <p className="text-xs text-stone">{t('reviewSet.lead')}</p>
            {ATELIERS.map((a) => <div key={a}><label className="label" htmlFor={`rv_${a}`}>{t(`work.${a}`)}</label><input id={`rv_${a}`} name={`review_${a}`} type="url" inputMode="url" maxLength={500} defaultValue={reviews[a] ?? ''} placeholder="https://g.page/r/…/review" className="field" dir="ltr" /></div>)}
          </div>
          <div className="space-y-3">
            <h2 className="font-serif text-2xl">{t('reviewSet.qcTitle')}</h2>
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="qc_required" defaultChecked={qc.enabled !== false} className="mt-1 accent-[#111]" />{t('reviewSet.qcLabel')}</label>
          </div>
        </section>
        <section className="card p-6">
          <h2 className="font-serif text-2xl mb-4">{t('admin.hours')}</h2>
          <div className="grid gap-2 max-w-lg">{[1, 2, 3, 4, 5, 6, 0].map((d) => { const h = hours?.find((x) => x.weekday === d); return (
            <div key={d} className="grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1fr)] gap-2 sm:gap-3 items-center text-sm">
              <span className="capitalize">{day(d)}</span>
              <input type="time" name={`h_open_${d}`} defaultValue={h?.opens?.slice(0, 5) ?? ''} aria-label={`${day(d)} ${t('admin.open')}`} className="field !min-h-9 min-w-0 !px-2 sm:!px-3" />
              <input type="time" name={`h_close_${d}`} defaultValue={h?.closes?.slice(0, 5) ?? ''} aria-label={`${day(d)} ${t('admin.closeAt')}`} className="field !min-h-9 min-w-0 !px-2 sm:!px-3" />
            </div>); })}</div>
          <p className="text-xs text-stone mt-2">{t('admin.closed')} = —</p>
        </section>
      </ActionForm>

      <section className="card p-6 mt-8">
        <h2 className="font-serif text-2xl mb-4">{t('admin.workflow')}</h2>
        <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>{t('common.status')}</th><th>{t('admin.transitions')}</th><th>{t('admin.notify')} / {t('admin.visible')}</th></tr></thead>
          <tbody>{(statuses ?? []).map((s) => (
            <tr key={s.code}>
              <td className="font-medium">{sName(s.code)}</td>
              <td className="text-xs text-stone">{(transitions ?? []).filter((x) => x.from_status === s.code).map((x) => `${sName(x.to_status)} (${x.allowed_roles.join(', ')})`).join(' · ') || '—'}</td>
              <td><form action={saveStatus} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 text-sm"><H locale={locale} /><input type="hidden" name="code" value={s.code} />
                <label className="flex items-center gap-1"><input type="checkbox" name="notify" defaultChecked={s.notify_customer} />{t('admin.notify')}</label>
                <label className="flex items-center gap-1"><input type="checkbox" name="visible" defaultChecked={s.customer_visible} />{t('admin.visible')}</label>
                <button className="btn btn-ghost btn-sm">{t('common.save')}</button></form></td>
            </tr>
          ))}</tbody>
        </table></div>
      </section>
    </div>
  );
}
