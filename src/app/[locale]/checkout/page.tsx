import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { getPaymentMethods, getSetting } from '@/lib/catalog';
import { supabaseServer } from '@/lib/supabase/server';
import { CheckoutView } from '@/components/checkout-view';
import { NotConfigured, PageTitle } from '@/components/ui';
import { isConfigured } from '@/lib/supabase/env';

export default async function Checkout({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  if (!isConfigured) return <div className="container-x py-20"><NotConfigured locale={locale} /></div>;
  await requireViewer(locale, `/${locale}/checkout`);
  const sb = (await supabaseServer())!;
  const [{ data: addresses }, methods, deposit, fee, bank] = await Promise.all([
    sb.from('addresses').select('id,label,recipient,line1,city,is_default').order('created_at'), getPaymentMethods(),
    getSetting<{ percent: number }>('deposit'), getSetting<{ amount: number }>('delivery_fee'), getSetting<{ iban?: string; bank?: string; holder?: string }>('bank_details'),
  ]);
  return <div className="container-x"><PageTitle title={t('checkout.title')} /><CheckoutView locale={locale} addresses={addresses ?? []} methods={methods} depositPercent={deposit?.percent ?? 50} deliveryFee={fee?.amount ?? 0} bank={bank} /></div>;
}
