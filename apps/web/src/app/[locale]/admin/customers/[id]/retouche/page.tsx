import Link from 'next/link';
import { notFound } from 'next/navigation';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getFxRates, getPaymentMethods } from '@/lib/catalog';
import { RetoucheForm } from '@/components/retouche-form';

export default async function NewRetouche({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, t } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requirePermission(locale, 'orders.manage');
  const sb = (await supabaseServer())!;
  const [{ data: c }, { data: intake }, pms, rates] = await Promise.all([
    sb.from('profiles').select('id,full_name,email').eq('id', id).eq('role', 'customer').maybeSingle(),
    sb.from('profiles').select('atelier').eq('id', id).maybeSingle(),
    getPaymentMethods(), getFxRates(),
  ]);
  if (!c) notFound();
  return (
    <div className="max-w-3xl">
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link></p>
      <h1 className="h-display text-4xl mt-1">{t('work.newRetouche')}</h1>
      <p className="text-stone mt-3 text-sm">{t('work.retoucheLead')}</p>
      <RetoucheForm rates={rates} customerName={c.full_name ?? c.email ?? undefined} locale={locale} customerId={id} atelier={(intake as { atelier?: string | null } | null)?.atelier ?? ''} payments={pms.filter((p) => p.enabled).map((p) => p.code)} />
    </div>
  );
}
