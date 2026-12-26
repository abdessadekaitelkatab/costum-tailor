import { notFound } from 'next/navigation';
import { displayDual, formatDate, lt, type MeasurementDefinition, type MeasurementProfile, type Part } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { MeasurementEditor } from '@/components/measurement-editor';

export default async function EditProfile({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ parts?: string; next?: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  const sp = await searchParams;
  const v = await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const [{ data: profile }, { data: defs }, { data: vals }, { data: hist }] = await Promise.all([
    sb.from('measurement_profiles').select('*').eq('id', id).maybeSingle(),
    sb.from('measurement_definitions').select('*').eq('active', true).order('sort'),
    sb.from('measurement_values').select('definition_code,value_cm,value2_cm').eq('profile_id', id),
    sb.from('measurement_history').select('*').eq('profile_id', id).order('changed_at', { ascending: false }).limit(30),
  ]);
  if (!profile) notFound();
  const parts = sp.parts ? (sp.parts.split(',').filter((p) => ['jacket', 'trousers', 'waistcoat', 'shirt'].includes(p)) as Part[]) : null;
  const next = sp.next?.startsWith('/') && !sp.next.startsWith('//') ? sp.next : null;
  const d = (defs ?? []) as MeasurementDefinition[];
  return (
    <div>
      <p className="eyebrow">{t('measure.profiles')}</p>
      <h1 className="h-display text-4xl sm:text-5xl mt-2">{profile.name}</h1>
      <p className="text-stone mt-2 mb-6">{profile.is_verified ? t('measure.verified') : t('measure.notVerified')}{parts && ` · ${t('measure.forGarment', { garment: parts.map((p) => t(`parts.${p}`)).join(' + ') })}`}</p>
      <MeasurementEditor locale={locale} profile={profile as MeasurementProfile} definitions={d} values={Object.fromEntries((vals ?? []).map((x) => [x.definition_code, Number(x.value_cm)]))} values2={Object.fromEntries((vals ?? []).filter((x) => x.value2_cm != null).map((x) => [x.definition_code, Number(x.value2_cm)]))} unit={v.unit_pref} focusParts={parts} next={next} />
      {hist && hist.length > 0 && (
        <details className="mt-12"><summary className="label cursor-pointer">{t('measure.history')}</summary>
          <table className="table mt-3"><tbody>{hist.map((h) => <tr key={h.id}><td className="text-stone text-xs">{formatDate(h.changed_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>{lt(d.find((x) => x.code === h.definition_code)?.name, locale)}</td><td className="num" dir="ltr">{h.old_value_cm != null ? displayDual(h.old_value_cm, h.old_value2_cm, 'cm') : '—'} → {h.new_value_cm != null ? displayDual(h.new_value_cm, h.new_value2_cm, 'cm') : '—'} cm</td></tr>)}</tbody></table>
        </details>
      )}
    </div>
  );
}
