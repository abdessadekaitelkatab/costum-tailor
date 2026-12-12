import { lt, type Selections } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { getProduct } from '@/lib/catalog';
import { getViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { Configurator } from '@/components/configurator';
import { DemoBadge, NotConfigured } from '@/components/ui';

export default async function Customize({ params, searchParams }: { params: Promise<{ locale: string; slug: string }>; searchParams: Promise<{ design?: string }> }) {
  const { locale, t } = await i18n(params);
  const { slug } = await params;
  const { design } = await searchParams;
  const [d, v] = await Promise.all([getProduct(slug), getViewer()]);
  if (!d) return <div className="container-x py-24"><NotConfigured locale={locale} /><p className="mt-6 text-stone">{t('err.not_found')}</p></div>;
  let initial: { fabric_id?: string | null; selections?: Selections } | undefined;
  if (design && v) {
    const sb = await supabaseServer();
    const { data } = await sb!.from('designs').select('fabric_id, selections').eq('id', design).maybeSingle();
    if (data) initial = { fabric_id: data.fabric_id, selections: data.selections as Selections };
  }
  return (
    <div className="container-x pt-10">
      <p className="eyebrow">{t('config.title')}</p>
      <div className="flex items-center gap-3 mt-2 mb-8"><h1 className="h-display text-4xl md:text-5xl">{lt(d.product.name, locale)}</h1><DemoBadge show={d.product.is_demo} locale={locale} /></div>
      <Configurator locale={locale} product={d.product} fabrics={d.fabrics} options={d.options} signedIn={Boolean(v)} initial={initial} />
    </div>
  );
}
