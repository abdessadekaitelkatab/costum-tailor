import Link from 'next/link';
import { notFound } from 'next/navigation';
import { lt } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getProducts } from '@/lib/catalog';
import { DemoBadge, imageSrc } from '@/components/ui';
import { CataloguePicker } from '@/components/catalogue-picker';

export default async function ShopOrderPick({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ profile?: string; add?: string; edit?: string }> }) {
  const { profile, add, edit } = await searchParams;
  const addId = add && /^[0-9a-f-]{36}$/i.test(add) ? add : '';
  const editId = !addId && edit && /^[0-9a-f-]{36}$/i.test(edit) ? edit : '';
  const qp = new URLSearchParams({ ...(profile && /^[0-9a-f-]{36}$/i.test(profile) ? { profile } : {}), ...(addId ? { add: addId } : {}), ...(editId ? { edit: editId } : {}) }).toString();
  // "model=none": a piece moved to a plain cut loses its catalogue number
  const plain = [qp, editId ? 'model=none' : ''].filter(Boolean).join('&');
  const q = plain ? `?${plain}` : '';
  const { locale, t } = await i18n(params);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requirePermission(locale, 'orders.manage');
  const sb = (await supabaseServer())!;
  const [{ data: c }, products, { data: mp }, { data: cp }, { data: target }] = await Promise.all([sb.from('profiles').select('id,full_name,email').eq('id', id).eq('role', 'customer').maybeSingle(), getProducts(), sb.from('measurement_profiles').select('gender').eq('user_id', id), sb.from('customer_profiles').select('gender').eq('user_id', id).maybeSingle(),
    addId ? sb.from('orders').select('id,order_number').eq('id', addId).eq('customer_id', id).maybeSingle()
      : editId ? sb.from('order_items').select('id, order:orders!inner(id,order_number,customer_id)').eq('id', editId).eq('order.customer_id', id).maybeSingle() : Promise.resolve({ data: null })]);
  if (!c || ((addId || editId) && !target)) notFound();
  const editing = editId ? (target as unknown as { order: { id: string; order_number: string } }).order : null;
  const addTarget = addId ? (target as unknown as { id: string; order_number: string }) : null;
  // Models matching the client's measurement profiles come first (an order needs measurements of the same silhouette).
  const has = new Set((mp ?? []).map((m) => m.gender as string));
  const first = has.size ? has : new Set([cp?.gender as string]); // not measured yet: what was ticked on the client's form
  const genders = (['men', 'women'] as const).slice().sort((a, b) => Number(first.has(b)) - Number(first.has(a)));
  return (
    <div>
      <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link></p>
      <h1 className="h-display text-4xl mt-1">{editing ? t('edit.changeModel') : target ? t('piece.add') : t('shop.newOrder')}</h1>
      {editing ? <p className="mt-2 text-sm"><Link className="link-u text-gold-dark" href={`/${locale}/admin/orders/${editing.id}`}>← {t('edit.editing', { order: editing.order_number })}</Link></p>
        : addTarget && <p className="mt-2 text-sm"><Link className="link-u text-gold-dark" href={`/${locale}/admin/orders/${addTarget.id}`}>← {t('piece.addingTo', { order: addTarget.order_number })}</Link></p>}
      <p className="text-stone mt-2 text-sm">{editing ? t('edit.pickLead') : target ? t('piece.pickLead') : t('shop.newOrderLead')}</p>
      <CataloguePicker locale={locale} base={`/${locale}/admin/customers/${id}/order`} query={qp} slugs={products.map((p) => p.slug)} open={genders[0] === 'men'} />
      <h2 className="font-serif text-2xl mt-10">{t('cat.orOther')}</h2>
      {genders.map((g) => {
        const list = products.filter((p) => p.gender === g);
        if (!list.length) return null;
        return (
          <section key={g} className="mt-5">
            <h2 className="label">{t(`common.${g}`)}</h2>
            {has.size > 0 && !has.has(g) && <p className="text-xs text-gold-dark -mt-1 mb-3">{t('shop.noMeasuresFor', { gender: t(`common.${g}`) })}</p>}
            <ul className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
              {list.map((p) => {
                const img = [...p.images].sort((a, b) => a.sort - b.sort)[0];
                return (
                  <li key={p.id}><Link href={`/${locale}/admin/customers/${id}/order/${p.slug}${q}`} className="group block">
                    <div className="aspect-[4/5] bg-ink overflow-hidden">{img ? <img src={imageSrc(img)} alt={lt(p.name, locale)} loading="lazy" className="w-full h-full object-cover transition duration-500 group-hover:scale-[1.03]" /> : null}</div>
                    <p className="mt-2 font-medium text-sm">{lt(p.name, locale)} <DemoBadge show={p.is_demo} locale={locale} /></p>
                  </Link></li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
