import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { formatMoney, lt, type LText } from '@ct/shared';
import { Badge, Card, Loading, Row, Screen, T } from '@/components/ui';
import { useApp } from '@/lib/app';
import { useLoad } from '@/lib/hooks';
import { SITE_URL, storageUrl, supabase } from '@/lib/supabase';
import { C, serif } from '@/lib/theme';

type P = { id: string; slug: string; name: LText; base_price: number; is_demo: boolean; gender: string; images: { storage_path: string | null; external_url: string | null; sort: number }[] };

export default function Collections() {
  const { t, locale } = useApp();
  const [gender, setGender] = useState<'men' | 'women'>('men');
  const { data, loading, error } = useLoad(async () => {
    const { data, error } = await supabase.from('products').select('id,slug,name,base_price,is_demo,gender,images:product_images(storage_path,external_url,sort)').eq('active', true).eq('gender', gender).order('sort');
    if (error) throw error; return data as unknown as P[];
  }, [gender]);
  return (
    <Screen>
      <T kind="eyebrow">COSTUM TAILOR</T>
      <T kind="h1">{t('home.heroTitle')}</T>
      <Row style={{ marginTop: 6 }}>
        {(['men', 'women'] as const).map((g) => (
          <Pressable key={g} onPress={() => setGender(g)} accessibilityRole="tab" accessibilityState={{ selected: gender === g }} style={{ paddingVertical: 8, paddingHorizontal: 14, borderBottomWidth: 2, borderColor: gender === g ? C.ink : 'transparent' }}>
            <T kind={gender === g ? 'body' : 'muted'}>{t(`common.${g}`)}</T>
          </Pressable>
        ))}
      </Row>
      {loading && <Loading />}
      {error && <T kind="muted">{t('common.error')}</T>}
      {data?.length === 0 && <T kind="muted">{t('common.empty')}</T>}
      {data?.map((p) => {
        const img = [...p.images].sort((a, b) => a.sort - b.sort)[0];
        const uri = img ? (img.storage_path ? storageUrl(img.storage_path) : (img.external_url?.startsWith('/') ? `${SITE_URL}${img.external_url}` : img.external_url)) : null;
        return (
          <Link key={p.id} href={{ pathname: '/product/[slug]', params: { slug: p.slug } }} asChild>
            <Pressable accessibilityRole="link">
              <Card style={{ padding: 0 }}>
                {uri ? <Image source={{ uri }} style={{ width: '100%', aspectRatio: 4 / 5 }} contentFit="cover" accessibilityIgnoresInvertColors />
                  : <View style={{ aspectRatio: 16 / 9, backgroundColor: C.ivory, alignItems: 'center', justifyContent: 'center' }}><T style={{ fontFamily: serif, fontSize: 28, color: C.goldDark, textAlign: 'center' }}>{lt(p.name, locale)}</T></View>}
                <View style={{ padding: 16, gap: 4 }}>
                  <Row style={{ justifyContent: 'space-between' }}><T kind="h2" style={{ flexShrink: 1 }}>{lt(p.name, locale)}</T>{p.is_demo && <Badge label={t('common.demo')} tone="gold" />}</Row>
                  <T kind="muted">{t('mobile.fromPrice', { price: formatMoney(p.base_price, locale) })}</T>
                </View>
              </Card>
            </Pressable>
          </Link>
        );
      })}
    </Screen>
  );
}
