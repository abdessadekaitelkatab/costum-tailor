import * as WebBrowser from 'expo-web-browser';
import { displayValue, lt, type LText } from '@ct/shared';
import { Badge, Button, Card, Loading, Row, Screen, T } from '@/components/ui';
import { NeedAuth } from '@/components/need-auth';
import { useApp } from '@/lib/app';
import { useLoad } from '@/lib/hooks';
import { SITE_URL, supabase } from '@/lib/supabase';

type Prof = { id: string; name: string; gender: string; is_verified: boolean; values: { definition_code: string; value_cm: number }[] };

export default function Measurements() {
  const { t, locale, session } = useApp();
  const { data, loading } = useLoad(async () => {
    if (!session) return null;
    const [{ data: profiles }, { data: unit }, { data: defs }] = await Promise.all([
      supabase.from('measurement_profiles').select('id,name,gender,is_verified,values:measurement_values(definition_code,value_cm)').eq('user_id', session.user.id).order('created_at'),
      supabase.from('profiles').select('unit_pref').eq('id', session.user.id).single(),
      supabase.from('measurement_definitions').select('code,name,sort').order('sort'),
    ]);
    return { profiles: (profiles ?? []) as unknown as Prof[], unit: (unit?.unit_pref ?? 'cm') as 'cm' | 'in', defs: (defs ?? []) as { code: string; name: LText; sort: number }[] };
  }, [session?.user.id]);
  if (!session) return <NeedAuth />;
  const rank = (c: string) => data?.defs.findIndex((d) => d.code === c) ?? 0;
  return (
    <Screen>
      <T kind="h1">{t('measure.title')}</T>
      <T kind="muted">{t('measure.lead')}</T>
      {loading && !data && <Loading />}
      {data?.profiles.length === 0 && <T kind="muted">{t('measure.createFirst')}</T>}
      {data?.profiles.map((p) => (
        <Card key={p.id}>
          <Row style={{ justifyContent: 'space-between' }}><T kind="h2">{p.name}</T><Badge label={p.is_verified ? t('measure.verified') : t('measure.notVerified')} tone={p.is_verified ? 'ok' : undefined} /></Row>
          {[...p.values].sort((a, b) => rank(a.definition_code) - rank(b.definition_code)).map((v) => (
            <Row key={v.definition_code} style={{ justifyContent: 'space-between' }}>
              <T kind="muted">{lt(data.defs.find((d) => d.code === v.definition_code)?.name, locale) || v.definition_code}</T>
              <T>{displayValue(v.value_cm, data.unit)} {data.unit}</T>
            </Row>
          ))}
          {SITE_URL ? <Button kind="ghost" title={t('mobile.editOnWeb')} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/${locale}/account/measurements/${p.id}`)} /> : null}
        </Card>
      ))}
      {SITE_URL ? <Button title={t('measure.newProfile')} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/${locale}/account/measurements/new`)} /> : null}
    </Screen>
  );
}
