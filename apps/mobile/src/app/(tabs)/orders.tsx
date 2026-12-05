import { Link } from 'expo-router';
import { Pressable } from 'react-native';
import { formatDate, formatMoney, lt, type LText } from '@ct/shared';
import { Badge, Card, Loading, Row, Screen, T } from '@/components/ui';
import { NeedAuth } from '@/components/need-auth';
import { useApp } from '@/lib/app';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';

export default function Orders() {
  const { t, locale, session } = useApp();
  const { data, loading } = useLoad(async () => {
    if (!session) return null;
    const [{ data: orders }, { data: st }] = await Promise.all([
      supabase.from('orders').select('id,order_number,status,total,created_at').eq('customer_id', session.user.id).order('created_at', { ascending: false }),
      supabase.from('order_statuses').select('code,name'),
    ]);
    return { orders: orders ?? [], st: (st ?? []) as { code: string; name: LText }[] };
  }, [session?.user.id]);
  if (!session) return <NeedAuth />;
  return (
    <Screen>
      <T kind="h1">{t('account.orders')}</T>
      {loading && !data && <Loading />}
      {data?.orders.length === 0 && <T kind="muted">{t('account.noOrders')}</T>}
      {data?.orders.map((o) => (
        <Link key={o.id} href={{ pathname: '/order/[number]', params: { number: o.order_number } }} asChild>
          <Pressable accessibilityRole="link"><Card>
            <Row style={{ justifyContent: 'space-between' }}><T kind="h2">{o.order_number}</T><Badge label={lt(data.st.find((s) => s.code === o.status)?.name, locale) || o.status} tone={o.status === 'cancelled' ? 'danger' : undefined} /></Row>
            <Row style={{ justifyContent: 'space-between' }}><T kind="muted">{formatDate(o.created_at, locale)}</T><T>{formatMoney(o.total, locale)}</T></Row>
          </Card></Pressable>
        </Link>
      ))}
    </Screen>
  );
}
