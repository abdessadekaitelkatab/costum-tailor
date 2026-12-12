import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ATELIERS, formatDate, isAtelier, lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { SITE_URL } from '@/lib/supabase/env';
import { H } from '@/components/admin-bits';
import { ActionForm } from '@/components/forms';
import { StaffAccess } from '@/components/staff-access';
import { updateEmployee } from '@/lib/actions/staff-account';

/** Team member card: all details, login and first password, and an edit form. */
export default async function Employee({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requirePermission(locale, 'employees.manage');
  const sb = (await supabaseServer())!;
  const [{ data: p }, { data: e }, { data: cred }, { data: roles }, { data: info }, { data: atRow }] = await Promise.all([
    sb.from('profiles').select('id,full_name,email,phone,role,created_at,locale').eq('id', id).neq('role', 'customer').maybeSingle(),
    sb.from('employee_profiles').select('job_title,active,hired_on').eq('user_id', id).maybeSingle(),
    sb.from('staff_credentials').select('login_email,temp_password,created_at').eq('user_id', id).maybeSingle(),
    sb.from('roles').select('code,name,rank,is_staff').order('rank'),
    sb.rpc('staff_account_info', { p_id: id }),
    sb.from('profiles').select('atelier').eq('id', id).maybeSingle(),
  ]);
  const staffAtelier = (atRow as { atelier?: string | null } | null)?.atelier ?? null;
  if (!p) notFound();
  const myRank = roles?.find((r) => r.code === v.role)?.rank ?? 0;
  const theirRank = roles?.find((r) => r.code === p.role)?.rank ?? 0;
  const canEdit = theirRank <= myRank;
  const assignable = (roles ?? []).filter((r) => r.is_staff && r.rank <= myRank);
  const roleName = (c: string) => lt(roles?.find((r) => r.code === c)?.name as LText, locale) || c;
  const active = e?.active ?? true;
  const acc = (info ?? {}) as { last_sign_in_at?: string | null; created_at?: string | null };
  const dt = (x?: string | null) => (x ? formatDate(x, locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }) : '—');
  const initials = (p.full_name ?? p.email ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w: string) => w[0]!.toUpperCase()).join('');
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/employees`}>{t('admin.employees')}</Link></p>
      <div className="page-head flex flex-wrap items-center gap-5 !mt-2">
        <span className="inline-flex w-16 h-16 rounded-full bg-ink text-gold-soft items-center justify-center font-serif text-2xl ring-4 ring-[#F1EADF] shrink-0">{initials}</span>
        <div className="min-w-0 flex-1"><h1 className="h-display break-words">{p.full_name ?? p.email}</h1>
          <p className="text-sm text-stone mt-1 flex flex-wrap items-center gap-2">{roleName(p.role)}{e?.job_title && <> · {e.job_title}</>}<span className={`badge ${active ? '!text-ok' : '!text-danger'}`}>{active ? t('common.active') : t('common.inactive')}</span></p></div>
      </div>
      <div className="grid xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-5">
        <StaffAccess locale={locale} userId={p.id} loginUrl={`${SITE_URL}/${locale}/login`} email={cred?.login_email ?? p.email ?? ''} password={cred?.temp_password ?? null} canForget={canEdit} />
        <section className="card p-6">
          <h2 className="font-serif text-[1.6rem]">{t('staff.details')}</h2>
          <dl className="mt-3 text-sm divide-y divide-line">
            {[[t('admin.role'), roleName(p.role)], [t('work.staffAtelier'), isAtelier(staffAtelier) ? t(`work.${staffAtelier}`) : '—'], [t('admin.jobTitle'), e?.job_title ?? '—'], [t('common.phone'), p.phone ?? '—'], [t('staff.hiredOn'), e?.hired_on ? formatDate(e.hired_on, locale) : '—'],
              [t('staff.createdAt'), dt(acc.created_at ?? p.created_at)], [t('staff.lastSignIn'), acc.last_sign_in_at ? dt(acc.last_sign_in_at) : t('staff.never')], [t('account.localePref'), (p.locale ?? 'fr').toUpperCase()]].map(([k, val]) => (
              <div key={k} className="flex justify-between gap-4 py-2.5"><dt className="text-stone">{k}</dt><dd className="text-end break-words min-w-0">{val}</dd></div>
            ))}
          </dl>
        </section>
      </div>
      {canEdit ? (
        <ActionForm action={updateEmployee} submit={t('common.save')} pendingLabel={t('common.saving')} className="card p-6 mt-5 max-w-3xl">
          <h2 className="font-serif text-[1.6rem] mb-1">{t('staff.edit')}</h2>
          <p className="text-xs text-stone mb-5">{t('staff.emailNote')}</p>
          <H locale={locale} /><input type="hidden" name="user_id" value={p.id} />
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className="label" htmlFor="fn">{t('shop.fullName')}</label><input id="fn" name="full_name" required maxLength={120} defaultValue={p.full_name ?? ''} className="field" /></div>
            <div><label className="label" htmlFor="ph">{t('common.phone')}</label><input id="ph" name="phone" type="tel" maxLength={40} defaultValue={p.phone ?? ''} className="field" dir="ltr" /></div>
            <div><label className="label" htmlFor="ro">{t('admin.role')}</label><select id="ro" name="role" defaultValue={p.role} className="field" disabled={p.id === v.id}>{assignable.map((r) => <option key={r.code} value={r.code}>{roleName(r.code)}</option>)}</select>{p.id === v.id && <input type="hidden" name="role" value={p.role} />}</div>
            <div><label className="label" htmlFor="jt">{t('admin.jobTitle')}</label><input id="jt" name="job_title" maxLength={80} defaultValue={e?.job_title ?? ''} className="field" /></div>
            <div><label className="label" htmlFor="sat">{t('work.staffAtelier')}</label><select id="sat" name="atelier" defaultValue={staffAtelier ?? ''} className="field" aria-describedby="sat-h"><option value="">{t('work.allAteliers')}</option>{ATELIERS.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select><p id="sat-h" className="text-xs text-stone mt-1">{t('work.staffAtelierHint')}</p></div>
            <div><label className="label" htmlFor="ho">{t('staff.hiredOn')}</label><input id="ho" name="hired_on" type="date" defaultValue={e?.hired_on ?? ''} className="field" /></div>
            <label className="flex items-center gap-3 text-sm self-end pb-3"><input type="checkbox" name="active" defaultChecked={active} disabled={p.id === v.id} className="accent-[#111] w-4 h-4" />{t('staff.activeLabel')}{p.id === v.id && <input type="hidden" name="active" value="on" />}</label>
          </div>
        </ActionForm>
      ) : <p className="text-sm text-stone mt-5">{t('staff.higherRank')}</p>}
    </div>
  );
}
