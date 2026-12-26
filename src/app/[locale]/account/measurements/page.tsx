import Link from 'next/link';
import { formatDate } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { deleteMeasurementProfile } from '@/lib/actions/account';
import { ConfirmButton } from '@/components/forms';
import { Empty } from '@/components/ui';

export default async function Measurements({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const { data: profiles } = await sb.from('measurement_profiles').select('*, values:measurement_values(count)').order('created_at');
  return (
    <div>
      <div className="flex flex-wrap justify-between items-end gap-4 mb-2"><h1 className="h-display text-4xl sm:text-5xl">{t('measure.title')}</h1><Link href={`/${locale}/account/measurements/new`} className="btn btn-primary">{t('measure.newProfile')}</Link></div>
      <p className="text-stone mb-8">{t('measure.lead')}</p>
      {profiles?.length ? (
        <ul className="grid sm:grid-cols-2 gap-4">{profiles.map((p) => (
          <li key={p.id} className="card p-5">
            <div className="flex justify-between gap-3"><h2 className="font-serif text-2xl">{p.name}</h2><span className={`badge ${p.is_verified ? '!text-ok' : ''}`}>{p.is_verified ? t('measure.verified') : t('measure.notVerified')}</span></div>
            <p className="text-sm text-stone mt-1">{p.gender === 'men' ? t('common.men') : t('common.women')} · {(p.values as { count: number }[])[0]?.count ?? 0} · {formatDate(p.updated_at, locale)}</p>
            <div className="flex items-center gap-4 mt-4">
              <Link href={`/${locale}/account/measurements/${p.id}`} className="btn btn-ghost btn-sm">{t('common.edit')}</Link>
              <form action={deleteMeasurementProfile}><input type="hidden" name="locale" value={locale} /><input type="hidden" name="id" value={p.id} /><ConfirmButton label={t('common.delete')} confirm={t('measure.deleteConfirm')} /></form>
            </div>
          </li>
        ))}</ul>
      ) : <Empty>{t('measure.createFirst')}</Empty>}
    </div>
  );
}
