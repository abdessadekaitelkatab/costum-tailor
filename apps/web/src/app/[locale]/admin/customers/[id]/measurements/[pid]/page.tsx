import Link from 'next/link';
import { notFound } from 'next/navigation';
import { displayDual, formatDate, lt, type MeasurementDefinition, type MeasurementProfile } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { orderResume, resumeHref } from '@/lib/after-measures';
import { MeasurementEditor } from '@/components/measurement-editor';

export default async function EditClientProfile({ params, searchParams }: { params: Promise<{ locale: string; id: string; pid: string }>; searchParams: Promise<{ then?: string }> }) {
  const { then } = await searchParams;
  const { locale, t } = await i18n(params);
  const { id, pid } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(pid)) notFound();
  await requirePermission(locale, 'measurements.manage');
  const sb = (await supabaseServer())!;
  const [{ data: c }, { data: profile }, { data: defs }, { data: vals }, { data: hist }] = await Promise.all([
    sb.from('profiles').select('id,full_name,email,unit_pref').eq('id', id).maybeSingle(),
    sb.from('measurement_profiles').select('*').eq('id', pid).eq('user_id', id).maybeSingle(),
    sb.from('measurement_definitions').select('*').eq('active', true).order('sort'),
    sb.from('measurement_values').select('definition_code,value_cm,value2_cm').eq('profile_id', pid),
    sb.from('measurement_history').select('*').eq('profile_id', pid).order('changed_at', { ascending: false }).limit(30),
  ]);
  if (!c || !profile) notFound();
  const d = (defs ?? []) as MeasurementDefinition[];
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link></p>
      <h1 className="h-display text-4xl mt-1">{profile.name}</h1>
      <p className="text-stone mt-2 mb-6 text-sm">{t(`common.${profile.gender as 'men'}`)} · {profile.is_verified ? t('measure.verified') : t('measure.notVerified')}</p>
      <MeasurementEditor draftDetail={c.full_name ?? c.email ?? undefined} locale={locale} profile={profile as MeasurementProfile} definitions={d} values={Object.fromEntries((vals ?? []).map((x) => [x.definition_code, Number(x.value_cm)]))} values2={Object.fromEntries((vals ?? []).filter((x) => x.value2_cm != null).map((x) => [x.definition_code, Number(x.value2_cm)]))} unit={c.unit_pref === 'in' ? 'in' : 'cm'} next={resumeHref(`/${locale}/admin/customers/${id}/order`, orderResume(then), pid)} defaultMode="manual" />
      {hist && hist.length > 0 && (
        <details className="mt-12"><summary className="label cursor-pointer">{t('measure.history')}</summary>
          <table className="table mt-3"><tbody>{hist.map((h) => <tr key={h.id}><td className="text-stone text-xs">{formatDate(h.changed_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{lt(d.find((x) => x.code === h.definition_code)?.name, locale)}</td><td className="num" dir="ltr">{h.old_value_cm != null ? displayDual(h.old_value_cm, h.old_value2_cm, 'cm') : '—'} → {h.new_value_cm != null ? displayDual(h.new_value_cm, h.new_value2_cm, 'cm') : '—'} cm</td></tr>)}</tbody></table>
        </details>
      )}
    </div>
  );
}
