import Link from 'next/link';
import { lt, type LText, type TKey } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { ActionForm } from '@/components/forms';
import { setRolePermissions } from '@/lib/actions/access';

const PERMS = ['orders.view_all', 'orders.manage', 'orders.assign', 'measurements.manage', 'customers.view', 'appointments.manage', 'workshop.access', 'payments.view', 'payments.manage', 'catalog.manage', 'analytics.view', 'employees.manage', 'settings.manage'] as const;

/** Roles and access: one card per staff role with its permissions. Editing is for the super admin only. */
export default async function Roles({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  const v = await requirePermission(locale, 'employees.manage');
  const sb = (await supabaseServer())!;
  const [{ data: roles }, { data: rp }, { data: staff }] = await Promise.all([
    sb.from('roles').select('code,name,rank,is_staff').eq('is_staff', true).order('rank', { ascending: false }),
    sb.from('role_permissions').select('role,permission'),
    sb.from('profiles').select('role').neq('role', 'customer'),
  ]);
  const edit = v.role === 'super_admin';
  const has = (r: string, p: string) => (rp ?? []).some((x) => x.role === r && x.permission === p);
  const count = (r: string) => (staff ?? []).filter((s) => s.role === r).length;
  return (
    <div>
      <AdminHeader eyebrow={t('admin.employees')} title={t('roles.title')} image="/models/atelier-tailor.webp" lead={t('roles.lead')}>
        <Link className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/${locale}/admin/employees`}>{t('admin.employees')}</Link>
      </AdminHeader>
      {!edit && <p className="text-sm text-gold-dark mb-5">{t('roles.readOnly')}</p>}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {(roles ?? []).map((r) => {
          const superRole = r.code === 'super_admin';
          const boxes = PERMS.map((p) => (
            <label key={p} className={`flex items-start gap-2.5 py-1 ${!edit || superRole ? 'opacity-80' : ''}`}>
              <input type="checkbox" name="perms" value={p} defaultChecked={superRole || has(r.code, p)} disabled={!edit || superRole} className="accent-[#B69A6A] w-4 h-4 mt-0.5 shrink-0" />
              <span>{t(`roles.p_${p.replace('.', '_')}` as TKey)}</span>
            </label>
          ));
          return (
            <section key={r.code} className="card p-5 text-sm">
              <div className="flex items-baseline justify-between gap-2"><h2 className="font-serif text-2xl">{lt(r.name as LText, locale)}</h2><span className="text-xs text-stone">{count(r.code)} · {t('admin.employees').toLowerCase()}</span></div>
              {superRole ? <><p className="text-xs text-stone mt-1 mb-3">{t('roles.superAll')}</p><div>{boxes}</div></>
                : edit ? (
                  <ActionForm action={setRolePermissions} submit={t('roles.save')} pendingLabel={t('common.saving')}>
                    <input type="hidden" name="locale" value={locale} /><input type="hidden" name="role" value={r.code} />
                    <div className="mt-3">{boxes}</div>
                  </ActionForm>
                ) : <div className="mt-3">{boxes}</div>}
            </section>
          );
        })}
      </div>
    </div>
  );
}
