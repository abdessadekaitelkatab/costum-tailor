import Link from 'next/link';
import { lt, type LText } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader, H } from '@/components/admin-bits';
import { ActionForm } from '@/components/forms';
import { setEmployeeActive, setRole } from '@/lib/actions/admin';
import { StaffAccountCard } from '@/components/staff-account-card';
import { SITE_URL } from '@/lib/supabase/env';

export default async function AdminEmployees({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requirePermission(locale, 'employees.manage');
  const sb = (await supabaseServer())!;
  const [{ data: roles }, { data: staff }, { data: emp }] = await Promise.all([
    sb.from('roles').select('code,name,rank,is_staff').order('rank'),
    sb.from('profiles').select('id,full_name,email,role').neq('role', 'customer').order('role'),
    sb.from('employee_profiles').select('user_id,job_title,active'),
  ]);
  const myRank = roles?.find((r) => r.code === v.role)?.rank ?? 0;
  const assignable = (roles ?? []).filter((r) => r.rank <= myRank);
  const roleName = (c: string) => lt(roles?.find((r) => r.code === c)?.name as LText, locale) || c;
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('admin.employees')} image="/models/atelier-tailor.webp" lead={t('pages.teamLead')}>
        <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/${locale}/admin/roles`}>{t('roles.open')}</a>
        <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/${locale}/admin/journal`}>{t('journal.title')}</a>
      </AdminHeader>
      <div className="overflow-x-auto card"><table className="table">
        <thead><tr><th>{t('common.name')}</th><th>{t('admin.role')}</th><th>{t('admin.jobTitle')}</th><th>{t('common.status')}</th><th></th></tr></thead>
        <tbody>{(staff ?? []).map((p) => { const e = emp?.find((x) => x.user_id === p.id); const active = e?.active ?? true; return (
          <tr key={p.id}>
            <td className="min-w-[12rem]"><Link href={`/${locale}/admin/employees/${p.id}`} className="link-u font-medium">{p.full_name ?? '—'}</Link><div className="text-xs text-stone break-all" dir="ltr">{p.email}</div></td>
            <td>{roleName(p.role)}</td><td>{e?.job_title ?? '—'}</td>
            <td><span className={`badge ${active ? '!text-ok' : '!text-danger'}`}>{active ? t('common.active') : t('common.inactive')}</span></td>
            <td><div className="flex flex-wrap justify-end gap-2"><Link href={`/${locale}/admin/employees/${p.id}`} className="btn btn-primary btn-sm">{t('staff.open')}</Link>{p.id !== v.id && <form action={setEmployeeActive}><H locale={locale} /><input type="hidden" name="user_id" value={p.id} /><input type="hidden" name="active" value={String(!active)} /><button className="btn btn-ghost btn-sm">{active ? t('staff.deactivate') : t('staff.activate')}</button></form>}</div></td>
          </tr>); })}</tbody>
      </table></div>
      <StaffAccountCard locale={locale} roles={assignable.filter((r) => r.is_staff).map((r) => ({ code: r.code, name: roleName(r.code) }))} loginUrl={`${SITE_URL}/${locale}/login`} />
      <ActionForm action={setRole} submit={t('admin.setRole')} pendingLabel={t('common.saving')} className="card p-6 mt-8 max-w-2xl" resetOnOk>
        <h2 className="font-serif text-2xl">{t('admin.setRole')}</h2>
        <p className="text-sm text-stone mt-1 mb-4">{t('admin.inviteInfo')} {t('admin.accessHint')}</p>
        <H locale={locale} />
        <div className="grid sm:grid-cols-3 gap-3">
          <input name="email" type="email" required placeholder={t('common.email')} className="field" dir="ltr" />
          <select name="role" className="field" aria-label={t('admin.role')}>{assignable.map((r) => <option key={r.code} value={r.code}>{roleName(r.code)}</option>)}</select>
          <input name="job_title" maxLength={80} placeholder={t('admin.jobTitle')} className="field" />
        </div>
      </ActionForm>
    </div>
  );
}
