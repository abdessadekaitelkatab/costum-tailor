import Link from 'next/link';
import { notFound } from 'next/navigation';
import { displayValue, formatDate, formatMoney, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { H, StatusBadge } from '@/components/admin-bits';
import { verifyProfile } from '@/lib/actions/admin';

export default async function AdminCustomer({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requirePermission(locale, 'customers.view');
  const sb = (await supabaseServer())!;
  const [{ data: c }, { data: orders }, { data: profiles }, { data: defs }, { data: statuses }, { data: addresses }, { data: appts }] = await Promise.all([
    sb.from('profiles').select('id,full_name,email,phone,locale,unit_pref,marketing_consent,created_at').eq('id', id).maybeSingle(),
    sb.from('orders').select('id,order_number,status,total,created_at').eq('customer_id', id).order('created_at', { ascending: false }),
    sb.from('measurement_profiles').select('id,name,gender,height_cm,fit_preference,is_verified,verified_at,updated_at,values:measurement_values(definition_code,value_cm)').eq('user_id', id).order('created_at'),
    sb.from('measurement_definitions').select('code,name,sort').order('sort'),
    sb.from('order_statuses').select('code,name'),
    sb.from('addresses').select('id,label,recipient,line1,city,phone,is_default').eq('user_id', id),
    sb.from('appointments').select('id,kind,starts_at,status').eq('customer_id', id).order('starts_at', { ascending: false }).limit(10),
  ]);
  if (!c) notFound();
  const nm = (code: string) => lt((defs ?? []).find((d) => d.code === code)?.name as LText, locale) || code;
  const order = (code: string) => (defs ?? []).findIndex((d) => d.code === code);
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers`}>{t('admin.customers')}</Link></p>
      <h1 className="h-display text-4xl mt-1">{c.full_name ?? c.email}</h1>
      <p className="text-stone text-sm mt-2"><span dir="ltr">{c.email}</span>{c.phone && <> · <span dir="ltr">{c.phone}</span></>} · {t('admin.memberSince', { date: formatDate(c.created_at, locale) })} · {c.locale.toUpperCase()} · {c.unit_pref}</p>
      <div className="grid xl:grid-cols-[1fr_320px] gap-8 mt-8">
        <div className="space-y-6 min-w-0">
          <h2 className="font-serif text-2xl">{t('measure.profiles')}</h2>
          {(profiles ?? []).length === 0 && <p className="text-stone text-sm">{t('common.empty')}</p>}
          {(profiles ?? []).map((p) => (
            <section key={p.id} className="card p-5">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <h3 className="font-medium">{p.name} <span className="text-stone text-sm">· {t(`common.${p.gender as 'men'}`)}{p.height_cm ? ` · ${p.height_cm} cm` : ''}</span></h3>
                {p.is_verified ? <span className="badge !text-ok">{t('measure.verified')}{p.verified_at ? ` · ${formatDate(p.verified_at, locale)}` : ''}</span>
                  : can(v, 'measurements.manage') ? <form action={verifyProfile}><H locale={locale} /><input type="hidden" name="profile_id" value={p.id} /><input type="hidden" name="customer_id" value={c.id} /><button className="btn btn-ghost btn-sm">{t('admin.verifyProfile')}</button></form>
                  : <span className="badge">{t('measure.notVerified')}</span>}
              </div>
              <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1 text-sm mt-3">
                {[...(p.values as { definition_code: string; value_cm: number }[])].sort((a, b) => order(a.definition_code) - order(b.definition_code)).map((m) => <div key={m.definition_code} className="flex justify-between border-b hairline py-1"><dt className="text-stone">{nm(m.definition_code)}</dt><dd className="num">{displayValue(m.value_cm, 'cm')} cm</dd></div>)}
              </dl>
            </section>
          ))}
        </div>
        <aside className="space-y-6">
          <section className="card p-5 text-sm">
            <h2 className="label">{t('admin.orders')}</h2>
            {(orders ?? []).length ? <ul className="space-y-2">{orders!.map((o) => <li key={o.id} className="flex justify-between gap-2 items-center"><Link className="link-u" dir="ltr" href={`/${locale}/admin/orders/${o.id}`}>{o.order_number}</Link><StatusBadge code={o.status} statuses={(statuses ?? []) as { code: string; name: LText }[]} locale={locale} /><span className="num">{formatMoney(o.total, locale)}</span></li>)}</ul> : <p className="text-stone">{t('common.empty')}</p>}
          </section>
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
