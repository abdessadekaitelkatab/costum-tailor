import Link from 'next/link';
import { notFound } from 'next/navigation';
import { displayValue, groupByMeasure, formatDate, formatMoney, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { PhotoPanel } from '@/components/photos';
import { loadPhotos } from '@/lib/photos';
import { supabaseServer } from '@/lib/supabase/server';
import { H, StatusBadge } from '@/components/admin-bits';
import { setClientIntake, setClientSource, updateWalkInClient, verifyProfile } from '@/lib/actions/admin';
import { IntakePicker } from '@/components/intake-picker';
import { Icon } from '@/components/lux-icons';
import { isAtelier, isMake, isService } from '@ct/shared';
import { SourceIcon, SourcePicker } from '@/components/source-picker';
import { isClientSource } from '@ct/shared';
import { ActionForm } from '@/components/forms';

export default async function AdminCustomer({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requirePermission(locale, 'customers.view');
  const sb = (await supabaseServer())!;
  const photos = await loadPhotos(sb, { customerId: id });
  const [{ data: c }, { data: orders }, { data: profiles }, { data: defs }, { data: statuses }, { data: addresses }, { data: appts }, { data: intakeRow }] = await Promise.all([
    sb.from('profiles').select('id,full_name,email,phone,locale,unit_pref,marketing_consent,created_at,is_walk_in,claim_code,acquisition_source,cp:customer_profiles(notes)').eq('id', id).maybeSingle(),
    sb.from('orders').select('id,order_number,status,total,created_at,service').eq('customer_id', id).order('created_at', { ascending: false }),
    sb.from('measurement_profiles').select('id,name,gender,height_cm,fit_preference,is_verified,verified_at,updated_at,notes,values:measurement_values(definition_code,value_cm)').eq('user_id', id).order('created_at'),
    sb.from('measurement_definitions').select('code,name,sort').order('sort'),
    sb.from('order_statuses').select('code,name'),
    sb.from('addresses').select('id,label,recipient,line1,city,phone,is_default').eq('user_id', id),
    sb.from('appointments').select('id,kind,starts_at,status').eq('customer_id', id).order('starts_at', { ascending: false }).limit(10),
    sb.from('profiles').select('atelier,service_request,make_request').eq('id', id).maybeSingle(),
  ]);
  const ik = (intakeRow ?? {}) as { atelier?: string | null; service_request?: string | null; make_request?: string | null };
  if (!c) notFound();
  const cpNotes = ((c as unknown as { cp: { notes: string | null } | { notes: string | null }[] | null }).cp);
  const notes = Array.isArray(cpNotes) ? cpNotes[0]?.notes : cpNotes?.notes;
  const canMeasure = can(v, 'measurements.manage');
  const nm = (code: string) => lt((defs ?? []).find((d) => d.code === code)?.name as LText, locale) || code;
  const order = (code: string) => (defs ?? []).findIndex((d) => d.code === code);
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers`}>{t('admin.customers')}</Link></p>
      <h1 className="h-display text-4xl mt-1">{c.full_name ?? c.email}</h1>
      <p className="text-stone text-sm mt-2">{c.is_walk_in && <span className="badge me-2" title={t('shop.walkInInfo')}>{t('shop.walkIn')}</span>}{c.email && <span dir="ltr">{c.email}</span>}{c.phone && <> · <span dir="ltr">{c.phone}</span></>} · {t('admin.memberSince', { date: formatDate(c.created_at, locale) })} · {c.locale.toUpperCase()} · {c.unit_pref}</p>
      {c.is_walk_in && notes && <p className="text-sm mt-2 whitespace-pre-line">{notes}</p>}
      {c.is_walk_in && c.claim_code && <p className="text-sm mt-2"><span className="text-stone">{t('shop.claimCode')}:</span> <span className="font-medium tracking-[0.2em]" dir="ltr">{c.claim_code}</span></p>}
      <div className="flex flex-wrap gap-3 mt-5">
        {canMeasure && <Link className="btn btn-primary btn-sm" href={`/${locale}/admin/customers/${c.id}/measurements/new`}>+ {t('shop.newProfile')}</Link>}
        {can(v, 'orders.manage') && <Link className="btn btn-ghost btn-sm" href={`/${locale}/admin/customers/${c.id}/order`}>+ {t('shop.newOrder')}</Link>}
        {can(v, 'orders.manage') && <Link className="btn btn-ghost btn-sm" href={`/${locale}/admin/customers/${c.id}/retouche`}>+ {t('work.newRetouche')}</Link>}
      </div>
      <p className="text-sm mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="inline-flex items-center gap-1.5"><span className="text-stone">{t('work.atelier')} :</span><Icon name="pin" size={15} className="text-gold-dark" /><span className="font-medium">{isAtelier(ik.atelier) ? t(`work.${ik.atelier}`) : <span className="text-stone font-normal">{t('work.notSet')}</span>}</span></span>
        <span className="inline-flex items-center gap-1.5"><span className="text-stone">{t('work.request')} :</span><span className="font-medium">{isService(ik.service_request) ? t(`work.${ik.service_request}`) : <span className="text-stone font-normal">{t('work.notSet')}</span>}{ik.service_request !== 'retouche' && isMake(ik.make_request) ? ` · ${t(`work.${ik.make_request}`)}` : ''}</span></span>
      </p>
      {canMeasure && (
        <details className="mt-3 card p-5 max-w-3xl"><summary className="label cursor-pointer !mb-0">{t('work.editIntake')}</summary>
          <ActionForm action={setClientIntake} submit={t('common.save')} pendingLabel={t('common.saving')} className="mt-4">
            <H locale={locale} /><input type="hidden" name="customer_id" value={c.id} />
            <IntakePicker locale={locale} atelier={ik.atelier} service={ik.service_request} make={ik.make_request} requireMake={false} />
          </ActionForm>
        </details>
      )}
      <p className="text-sm mt-3 flex items-center gap-2"><span className="text-stone">{t('source.label')} :</span>
        {isClientSource(c.acquisition_source) ? <span className="inline-flex items-center gap-1.5 font-medium"><span className="text-gold-dark"><SourceIcon code={c.acquisition_source} size={16} /></span>{t(`source.${c.acquisition_source}`)}</span> : <span className="text-stone">—</span>}</p>
      <details className="mt-3 card p-5 max-w-3xl"><summary className="label cursor-pointer !mb-0">{t('source.edit')}</summary>
        <ActionForm action={setClientSource} submit={t('common.save')} pendingLabel={t('common.saving')} className="mt-4 space-y-4">
          <H locale={locale} /><input type="hidden" name="customer_id" value={c.id} />
          <SourcePicker locale={locale} defaultValue={c.acquisition_source} />
        </ActionForm>
      </details>
      {c.is_walk_in && canMeasure && (
        <details className="mt-5 card p-5 max-w-xl"><summary className="label cursor-pointer !mb-0">{t('shop.editClient')}</summary>
          <ActionForm action={updateWalkInClient} submit={t('common.save')} pendingLabel={t('common.saving')} className="mt-4 space-y-4">
            <H locale={locale} /><input type="hidden" name="customer_id" value={c.id} />
            <div><label className="label" htmlFor="full_name">{t('shop.fullName')}</label><input id="full_name" name="full_name" required maxLength={120} defaultValue={c.full_name ?? ''} className="field" /></div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label" htmlFor="phone">{t('common.phone')}</label><input id="phone" name="phone" type="tel" maxLength={40} defaultValue={c.phone ?? ''} className="field" dir="ltr" /></div>
              <div><label className="label" htmlFor="email">{t('common.email')}</label><input id="email" name="email" type="email" maxLength={160} defaultValue={c.email ?? ''} className="field" dir="ltr" /></div>
            </div>
            <div><label className="label" htmlFor="notes">{t('shop.notes')}</label><textarea id="notes" name="notes" maxLength={2000} defaultValue={notes ?? ''} className="field min-h-20" /></div>
          </ActionForm>
        </details>
      )}
      <div className="grid xl:grid-cols-[minmax(0,1fr)_320px] gap-8 mt-8">
        <div className="space-y-6 min-w-0">
          <h2 className="font-serif text-2xl">{t('measure.profiles')}</h2>
          {(profiles ?? []).length === 0 && <p className="text-stone text-sm">{t('common.empty')}</p>}
          {(profiles ?? []).map((p) => (
            <section key={p.id} className="card p-5">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <h3 className="font-medium">{p.name} <span className="text-stone text-sm">· {t(`common.${p.gender as 'men'}`)}{p.height_cm ? ` · ${p.height_cm} cm` : ''}</span>{canMeasure && <Link className="link-u text-sm ms-3" href={`/${locale}/admin/customers/${c.id}/measurements/${p.id}`}>{t('shop.editMeasurements')}</Link>}</h3>
                {p.is_verified ? <span className="badge !text-ok">{t('measure.verified')}{p.verified_at ? ` · ${formatDate(p.verified_at, locale)}` : ''}</span>
                  : can(v, 'measurements.manage') ? <form action={verifyProfile}><H locale={locale} /><input type="hidden" name="profile_id" value={p.id} /><input type="hidden" name="customer_id" value={c.id} /><button className="btn btn-ghost btn-sm">{t('admin.verifyProfile')}</button></form>
                  : <span className="badge">{t('measure.notVerified')}</span>}
              </div>
              <div className="grid md:grid-cols-2 gap-x-10 mt-3">
                {groupByMeasure([...(p.values as { definition_code: string; value_cm: number }[])].sort((a, b) => order(a.definition_code) - order(b.definition_code)), (m) => m.definition_code).map(({ group, items }) => (
                  <div key={group}>
                    <p className="label !mb-1 mt-2">{t(`measure.group_${group}`)}</p>
                    <dl className="text-sm">{items.map((m) => <div key={m.definition_code} className="flex justify-between border-b hairline py-1"><dt className="text-stone">{nm(m.definition_code)}</dt><dd className="num">{displayValue(m.value_cm, 'cm')} cm</dd></div>)}</dl>
                  </div>
                ))}
              </div>
              {p.notes && <p className="text-sm mt-4 rounded-lg bg-[#F3EEE6] px-3 py-2 whitespace-pre-line"><span className="text-[11px] uppercase tracking-[0.14em] text-gold-dark me-2">{t('measure.observation')}</span>{p.notes}</p>}
            </section>
          ))}
        </div>
        <aside className="space-y-6">
          <section className="card p-5 text-sm">
            <h2 className="label">{t('admin.orders')}</h2>
            {(orders ?? []).length ? <ul className="space-y-2">{orders!.map((o) => <li key={o.id} className="flex justify-between gap-2 items-center"><span className="min-w-0"><Link className="link-u" dir="ltr" href={`/${locale}/admin/orders/${o.id}`}>{o.order_number}</Link>{(o as { service?: string }).service === 'retouche' && <span className="block text-[11px] text-stone">{t('work.retouche')}</span>}</span><StatusBadge code={o.status} statuses={(statuses ?? []) as { code: string; name: LText }[]} locale={locale} /><span className="num">{formatMoney(o.total, locale)}</span></li>)}</ul> : <p className="text-stone">{t('common.empty')}</p>}
          </section>
          <PhotoPanel locale={locale} customerId={id} photos={photos} defaultKind="client" viewerId={v.id} canDeleteAll={can(v, 'orders.manage')} />
          <section className="card p-5 text-sm">
            <h2 className="label">{t('account.addresses')}</h2>
            {(addresses ?? []).map((a) => <p key={a.id} className="border-b hairline py-1">{[a.label, a.recipient, a.line1, a.city, a.phone].filter(Boolean).join(', ')}</p>)}
          </section>
          <section className="card p-5 text-sm">
            <h2 className="label">{t('admin.appointments')}</h2>
            {(appts ?? []).map((a) => <p key={a.id} className="flex justify-between border-b hairline py-1"><span>{formatDate(a.starts_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {t(`appt.${a.kind as 'fitting'}`)}</span><span className="badge">{t(`admin.as_${a.status as 'booked'}`)}</span></p>)}
          </section>
          <p className="text-xs text-stone">{t('footer.dataNotice')}</p>
        </aside>
      </div>
    </div>
  );
}
