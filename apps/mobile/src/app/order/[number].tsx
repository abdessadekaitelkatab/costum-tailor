import { Stack, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { View } from 'react-native';
import { formatDate, formatMoney, lt, MAIN_PATH, progressIndex, type LText } from '@ct/shared';
import { Badge, Button, Card, Loading, Row, Screen, T } from '@/components/ui';
import { NeedAuth } from '@/components/need-auth';
import { useApp } from '@/lib/app';
import { useLoad } from '@/lib/hooks';
import { SITE_URL, supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';

export default function OrderScreen() {
  const { number } = useLocalSearchParams<{ number: string }>();
  const { t, locale, session } = useApp();
  const { data, loading } = useLoad(async () => {
    if (!session) return null;
    const { data: o } = await supabase.from('orders').select('*').eq('order_number', number).maybeSingle();
    if (!o) return null;
    const [{ data: items }, { data: st }, { data: hist }] = await Promise.all([
      supabase.from('order_items').select('id,quantity,line_total,product_snapshot,fabric_snapshot').eq('order_id', o.id),
      supabase.from('order_statuses').select('code,name'),
      supabase.from('production_status_history').select('to_status,created_at').eq('order_id', o.id),
    ]);
    return { o, items: items ?? [], st: (st ?? []) as { code: string; name: LText }[], hist: hist ?? [] };
  }, [number, session?.user.id]);
  if (!session) return <NeedAuth />;
  if (loading && !data) return <Screen><Loading /></Screen>;
  if (!data) return <Screen><T kind="muted">{t('err.not_found')}</T></Screen>;
  const { o, items, st, hist } = data;
  const at = progressIndex(o.status);
  const name = (c: string) => lt(st.find((s) => s.code === c)?.name, locale) || c;
  const when = new Map(hist.map((h) => [h.to_status, h.created_at]));
  const net = o.amount_paid - o.amount_refunded;
  return (
    <Screen>
      <Stack.Screen options={{ title: o.order_number }} />
      <T kind="h1">{o.order_number}</T>
      <T kind="muted">{t('account.orderPlaced', { date: formatDate(o.created_at, locale) })}{o.estimated_completion ? ` · ${t('account.estimated')}: ${formatDate(o.estimated_completion, locale)}` : ''}</T>
      {o.status === 'cancelled' ? <Badge label={name('cancelled')} tone="danger" /> : (
        <Card>
          {MAIN_PATH.map((c, i) => (
            <Row key={c} style={{ alignItems: 'flex-start' }}>
              <View style={{ width: 12, height: 12, borderRadius: 6, marginTop: 6, backgroundColor: i < at ? C.ink : i === at ? C.gold : C.line }} />
              <View style={{ flex: 1 }}>
                <T kind={i <= at ? 'body' : 'muted'}>{name(c)}{o.status === 'alterations_required' && c === 'fitting' ? ` · ${name('alterations_required')}` : ''}</T>
                {when.get(c) && <T kind="muted">{formatDate(when.get(c)!, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</T>}
              </View>
            </Row>
          ))}
        </Card>
      )}
      {items.map((it) => (
        <Card key={it.id}>
          <Row style={{ justifyContent: 'space-between' }}><T kind="h2" style={{ flexShrink: 1 }}>{lt(it.product_snapshot.name, locale)} ×{it.quantity}</T><T>{formatMoney(it.line_total, locale)}</T></Row>
          <T kind="muted">{lt(it.fabric_snapshot.name, locale)} · {it.fabric_snapshot.sku}</T>
        </Card>
      ))}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}><T>{t('common.total')}</T><T>{formatMoney(o.total, locale)}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T kind="muted">{t('account.paid')}</T><T kind="muted">{formatMoney(net, locale)}</T></Row>
        <Row style={{ justifyContent: 'space-between' }}><T>{t('account.remaining')}</T><T>{formatMoney(Math.max(0, o.total - net), locale)}</T></Row>
      </Card>
      {SITE_URL ? <Button title={t('checkout.bookFitting')} onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/${locale}/appointments?order=${o.id}`)} /> : null}
    </Screen>
  );
}
