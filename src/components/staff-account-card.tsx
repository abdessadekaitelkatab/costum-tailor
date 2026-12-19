'use client';
import { useState } from 'react';
import { makeT, type Locale } from '@ct/shared';
import { createStaffAccount, type StaffAccountResult } from '@/lib/actions/staff-account';

/** "Create a workshop account": name, email, role → account with a temporary password shown once. */
export function StaffAccountCard({ locale, roles, loginUrl }: { locale: Locale; roles: { code: string; name: string }[]; loginUrl: string }) {
  const t = makeT(locale);
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState<StaffAccountResult | null>(null);
  const def = roles.find((x) => x.code === 'workshop_manager')?.code ?? roles[0]?.code ?? '';
  async function go(fd: FormData) {
    setBusy(true);
    setR(await createStaffAccount(locale, { name: String(fd.get('name') ?? ''), email: String(fd.get('email') ?? ''), role: String(fd.get('role') ?? ''), jobTitle: String(fd.get('job_title') ?? '') }));
    setBusy(false);
  }
  return (
    <section className="card p-6 mt-8 max-w-2xl">
      <h2 className="font-serif text-2xl">{t('admin.staffCreate')}</h2>
      <p className="text-sm text-stone mt-1 mb-4">{t('admin.staffCreateLead')}</p>
      {r?.password ? (
        <div className="bg-ivory border hairline p-4 text-sm space-y-1" role="status">
          <p className="font-medium">{t('admin.staffCreated')}</p>
          <p>{t('admin.staffLogin')}: <span dir="ltr" className="select-all">{loginUrl}</span></p>
          <p>{t('common.email')}: <span dir="ltr" className="select-all">{r.email}</span></p>
          <p>{t('admin.staffTempPassword')}: <span dir="ltr" className="font-mono select-all">{r.password}</span></p>
          <p className="text-xs text-stone">{t('admin.staffPasswordNote')}</p>
          <div className="flex flex-wrap gap-2 mt-2">{r.id && <a href={`/${locale}/admin/employees/${r.id}`} className="btn btn-primary btn-sm">{t('staff.open')}</a>}<button type="button" className="btn btn-ghost btn-sm" onClick={() => setR(null)}>{t('admin.staffAnother')}</button></div>
        </div>
      ) : (
        <form action={go} className="grid sm:grid-cols-2 gap-3">
          <input name="name" required maxLength={120} placeholder={t('shop.fullName')} className="field" />
          <input name="email" type="email" required placeholder={t('common.email')} className="field" dir="ltr" />
          <select name="role" defaultValue={def} className="field" aria-label={t('admin.role')}>{roles.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
          <input name="job_title" maxLength={80} placeholder={t('admin.jobTitle')} className="field" />
          <button className="btn btn-primary sm:col-span-2" disabled={busy}>{busy ? t('common.saving') : t('admin.staffCreate')}</button>
          {r?.error && <p className="text-sm text-danger sm:col-span-2" role="alert">{r.error}</p>}
        </form>
      )}
    </section>
  );
}
