import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';
import { formatMoney, lt, type LText } from '@ct/shared';
import { Badge, Button, Card, Loading, Row, Screen, T } from '@/components/ui';
import { useApp } from '@/lib/app';
import { useLoad } from '@/lib/hooks';
import { SITE_URL, supabase } from '@/lib/supabase';

type Fab = { id: string; sku: string; name: LText; composition: string; color_hex: string | null; price_supplement: number; is_demo: boolean };

export default function ProductScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { t, locale } = useApp();
  const { data, loading } = useLoad(async () => {
    const { data: p } = await supabase.from('products').select('id,slug,name,description,gender,parts,base_price,production_days,is_demo').eq('slug', slug).eq('active', true).maybeSingle();
    if (!p) return null;
    const [{ data: linked }, { data: allFabrics }, { data: req }] = await Promise.all([
      supabase.from('product_fabrics').select('fabric_id').eq('product_id', p.id),
      supabase.from('fabrics').select('id,sku,name,composition,color_hex,price_supplement,is_demo').eq('active', true).eq('available', true).order('sort'),
      supabase.rpc('required_measurements', { p_product: p.id }),
    ]);
    const ids = new Set((linked ?? []).map((l) => l.fabric_id));
    const fabrics = ((allFabrics ?? []) as Fab[]).filter((f) => ids.size === 0 || ids.has(f.id));
    return { p, fabrics, req: (req ?? []) as { code: string; name: LText }[] };
  }, [slug]);
  if (loading && !data) return <Screen><Loading /></Screen>;
  if (!data) return <Screen><T kind="muted">{t('err.not_found')}</T></Screen>;
  const { p, fabrics, req } = data;
  const open = (path: string) => SITE_URL && WebBrowser.openBrowserAsync(`${SITE_URL}/${locale}${path}`);
  return (
    <Screen>
      <Stack.Screen options={{ title: lt(p.name as LText, locale) }} />
      <Row style={{ justifyContent: 'space-between' }}><T kind="eyebrow">{t(`common.${p.gender as 'men'}`)}</T>{p.is_demo && <Badge label={t('common.demo')} tone="gold" />}</Row>
      <T kind="h1">{lt(p.name as LText, locale)}</T>
      <T kind="h2">{t('mobile.fromPrice', { price: formatMoney(p.base_price, locale) })}</T>
      <T kind="muted">{t('mobile.production', { days: p.production_days })} · {(p.parts as string[]).map((x) => t(`parts.${x as 'jacket'}`)).join(' + ')}</T>
      {lt(p.description as LText, locale) ? <T>{lt(p.description as LText, locale)}</T> : null}
      {SITE_URL ? (
        <View style={{ gap: 8 }}>
          <Button title={t('mobile.customize')} onPress={() => open(`/customize/${p.slug}`)} />
          <T kind="muted">{t('mobile.customizeInfo')}</T>
          <Button title={t('mobile.bookOnWeb')} kind="ghost" onPress={() => open('/appointments')} />
        </View>
      ) : null}
      <T kind="eyebrow" style={{ marginTop: 10 }}>{t('mobile.fabricsAvailable')}</T>
      {fabrics.map((f) => (
        <Card key={f.id}>
          <Row>
            <View style={{ width: 36, height: 36, backgroundColor: f.color_hex ?? '#ccc', borderWidth: 1, borderColor: '#0001' }} />
            <View style={{ flex: 1 }}><T>{lt(f.name, locale)}</T><T kind="muted">{f.sku} · {f.composition}</T></View>
            <T kind="small">{f.price_supplement > 0 ? `+ ${formatMoney(f.price_supplement, locale)}` : ''}</T>
          </Row>
        </Card>
      ))}
      {req.length > 0 && <>
        <T kind="eyebrow" style={{ marginTop: 10 }}>{t('mobile.requiredMeasurements')}</T>
        <T kind="muted">{req.map((r) => lt(r.name, locale)).join(' · ')}</T>
      </>}
    </Screen>
  );
}
