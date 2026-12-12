import Link from 'next/link';
import { formatDate, lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requireViewer } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { GarmentArt } from '@/components/garment-art';
import { Empty } from '@/components/ui';

export default async function Designs({ params }: { params: Promise<{ locale: string }> }) {
  const { locale, t } = await i18n(params);
  await requireViewer(locale);
  const sb = (await supabaseServer())!;
  const { data } = await sb.from('designs').select('id,name,created_at,product:products(slug,name,parts,gender),fabric:fabrics(color_hex,name)').order('created_at', { ascending: false });
  return (
    <div>
      <h1 className="h-display text-4xl sm:text-5xl mb-8">{t('account.designs')}</h1>
      {data?.length ? <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">{data.map((d) => {
        const p = d.product as unknown as { slug: string; name: Record<string, string>; parts: ('jacket')[]; gender: 'men' | 'women' } | null;
        const f = d.fabric as unknown as { color_hex: string | null } | null;
        if (!p) return null;
        return <li key={d.id} className="card"><div className="bg-[#EFEBE3]"><GarmentArt parts={p.parts} gender={p.gender} color={f?.color_hex} className="w-full aspect-[4/5]" /></div>
          <div className="p-4"><p className="font-serif text-xl">{d.name ?? lt(p.name, locale)}</p><p className="text-xs text-stone">{formatDate(d.created_at, locale)}</p>
          <Link href={`/${locale}/customize/${p.slug}?design=${d.id}`} className="btn btn-ghost btn-sm mt-3">{t('account.reorder')}</Link></div></li>;
      })}</ul> : <Empty>{t('account.noDesigns')}</Empty>}
    </div>
  );
}
