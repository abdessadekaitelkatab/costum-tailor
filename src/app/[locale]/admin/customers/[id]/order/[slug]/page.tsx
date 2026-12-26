import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CLIENT_FABRIC_SKU, catalogueModel, catalogueNo, cataloguePreset, catalogueSetsButtons, catalogueTitle, lt, type CustomizationValue, type Fabric, type Selections } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { getFxRates, getPaymentMethods, getProduct } from '@/lib/catalog';
import { Configurator } from '@/components/configurator';
import { agreedPriceReady } from '@/lib/price-ready';
import { catalogueKeys } from '@/lib/catalogue-order';

export default async function ShopOrderConfigure({ params, searchParams }: { params: Promise<{ locale: string; id: string; slug: string }>; searchParams: Promise<{ profile?: string; add?: string; edit?: string; model?: string; waistcoat?: string; pleats?: string; leg?: string }> }) {
  const { profile: wanted, add, edit, model: modelKey, waistcoat, pleats, leg } = await searchParams;
  const addId = add && /^[0-9a-f-]{36}$/i.test(add) ? add : '';
  const editId = !addId && edit && /^[0-9a-f-]{36}$/i.test(edit) ? edit : '';
  const { locale, t } = await i18n(params);
  const { id, slug } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const v = await requirePermission(locale, 'orders.manage');
  const sb = (await supabaseServer())!;
  const [d, { data: c }, pms, rates] = await Promise.all([getProduct(slug), sb.from('profiles').select('id,full_name,email').eq('id', id).eq('role', 'customer').maybeSingle(), getPaymentMethods(), getFxRates()]);
  if (!d || !c) notFound();
  const [{ data: profiles }, { data: intake }, { data: target }, { data: recent }, { data: editRow }] = await Promise.all([
    sb.from('measurement_profiles').select('id,name').eq('user_id', id).eq('gender', d.product.gender).order('created_at'),
    sb.from('profiles').select('atelier,make_request').eq('id', id).maybeSingle(),
    addId ? sb.from('orders').select('id,order_number,status,service').eq('id', addId).eq('customer_id', id).maybeSingle() : Promise.resolve({ data: null }),
    // groups already in use (wedding parties...), suggested when a new order is opened
    addId || editId ? Promise.resolve({ data: [] }) : sb.from('orders').select('group_label').not('group_label', 'is', null).order('created_at', { ascending: false }).limit(300),
    // the piece being changed: its fabric, options, quantity, price and measurement profile are the starting point
    editId ? sb.from('order_items').select('id,product_id,fabric_id,quantity,unit_price,fabric_snapshot, customizations:order_customizations(option_code,value_code,text_value), snapshot:order_measurement_snapshots(source_profile_id), order:orders!inner(id,order_number,status,service,customer_id)')
      .eq('id', editId).eq('order.customer_id', id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (editId && !editRow) notFound();
  // Model first, then the measurements: a client without a profile of this silhouette is measured now, and comes back to this model.
  const then = `${slug}?${new URLSearchParams(Object.entries({ add: addId, model: modelKey, waistcoat, pleats, leg }).filter((x): x is [string, string] => !!x[1]))}`;
  const measureHref = `/${locale}/admin/customers/${id}/measurements/new?${new URLSearchParams({ gender: d.product.gender, then })}`;
  if (!editId && !(profiles ?? []).length && can(v, 'measurements.manage')) redirect(measureHref);
  type EditRow = { id: string; product_id: string; fabric_id: string; quantity: number; unit_price: number; fabric_snapshot: { sku?: string; client_note?: string | null; meters?: number | null; composition?: string | null };
    customizations: { option_code: string; value_code: string | null; text_value: string | null }[]; snapshot: { source_profile_id: string | null } | { source_profile_id: string | null }[] | null;
    order: { id: string; order_number: string; status: string; service: string } };
  const er = editRow as unknown as EditRow | null;
  const invoiced = er ? ((await sb.from('invoices').select('id').eq('order_id', er.order.id).limit(1)).data ?? []).length > 0 : false;
  if (er && (['delivered', 'cancelled'].includes(er.order.status) || er.order.service === 'retouche' || invoiced)) return (
    <div className="empty-state"><p className="font-serif text-2xl">{invoiced ? t('edit.invoiced') : t('edit.closed')}</p>
      <Link className="btn btn-primary btn-sm" href={`/${locale}/admin/orders/${er.order.id}`}>{t('piece.back')}</Link></div>
  );
  let initial: { fabric_id?: string | null; selections?: Selections } | undefined;
  let editMode: { orderId: string; orderNumber: string; itemId: string; quantity: number; price: number | null; fabric?: Fabric | null; clientFabric?: { id: string; description: string; meters: number | null } | null } | undefined;
  let editProfile: string | undefined;
  if (er) {
    // a choice withdrawn since the order was taken ("3 boutons roulé 2") stays selectable on this piece
    if (er.product_id === d.product.id) {
      const gone = (er.customizations ?? []).flatMap((c) => { const o = d.options.find((x) => x.code === c.option_code); return o && c.value_code && !o.values.some((v) => v.code === c.value_code) ? [{ o, code: c.value_code }] : []; });
      if (gone.length) {
        const { data: old } = await sb.from('customization_values').select('*').in('option_id', gone.map((g) => g.o.id));
        for (const { o, code } of gone) { const v = ((old ?? []) as CustomizationValue[]).find((x) => x.option_id === o.id && x.code === code); if (v) o.values = [...o.values, v]; }
      }
    }
    const values: string[] = []; const texts: Record<string, string> = {};
    for (const c of er.customizations ?? []) {
      const o = d.options.find((x) => x.code === c.option_code);
      if (c.text_value) texts[c.option_code] = c.text_value;
      const v = o?.values.find((x) => x.code === c.value_code);
      if (v) values.push(v.id);
    }
    initial = { fabric_id: er.fabric_id, selections: { values, texts } };
    const isClient = er.fabric_snapshot?.sku === CLIENT_FABRIC_SKU;
    const known = d.fabrics.some((f) => f.id === er.fabric_id);
    // another model may not list this fabric yet: link it, as typing its reference in the configurator would
    if (!known && er.fabric_snapshot?.sku) await sb.rpc('ensure_fabric_ref', { p_sku: er.fabric_snapshot.sku, p_product: d.product.id });
    const fabric = !isClient && !known ? ((await sb.from('fabrics').select('*').eq('id', er.fabric_id).maybeSingle()).data as Fabric | null) : null;
    editMode = { orderId: er.order.id, orderNumber: er.order.order_number, itemId: er.id, quantity: er.quantity, price: Number(er.unit_price),
      fabric: fabric ? { ...fabric, available: true } : null,
      clientFabric: isClient ? { id: er.fabric_id, description: er.fabric_snapshot.client_note ?? er.fabric_snapshot.composition ?? '', meters: er.fabric_snapshot.meters ?? null } : null };
    const snap = Array.isArray(er.snapshot) ? er.snapshot[0] : er.snapshot;
    editProfile = snap?.source_profile_id ?? undefined;
  }
  if (addId && !target) notFound();
  // catalogue number: just picked, or already on the piece being edited (unless its model is changed)
  const picked = catalogueModel(modelKey);
  const model = picked ?? (er && !modelKey && er.product_id === d.product.id ? catalogueModel((await catalogueKeys(sb, er.order.id)).get(er.id)) : null);
  if (picked) {
    const yes = (v?: string) => (v === '1' ? true : v === '0' ? false : undefined);
    const preset = cataloguePreset(picked, { waistcoat: yes(waistcoat), pleats: yes(pleats), leg: yes(leg) });
    const values = new Set(initial?.selections?.values ?? []);
    for (const o of d.options) {
      const v = o.values.find((x) => x.code === preset[o.code]);
      if (v) { for (const x of o.values) values.delete(x.id); values.add(v.id); }
    }
    initial = { ...initial, selections: { values: [...values], texts: initial?.selections?.texts ?? {} } };
  }
  const options = model && catalogueSetsButtons(model) ? d.options.filter((o) => o.code !== 'jacket_buttons') : d.options;
  const ik = intake as { atelier: string | null; make_request: string | null } | null;
  const groups = [...new Set(((recent ?? []) as { group_label: string | null }[]).map((r) => r.group_label).filter((g): g is string => !!g))].slice(0, 60);
  const addTo = target ? { orderId: target.id as string, orderNumber: target.order_number as string } : undefined;
  const sub = addTo ? `?add=${addTo.orderId}` : '';
  const locked = !!target && (target.service === 'retouche' || ['ready', 'shipped', 'delivered', 'cancelled'].includes(target.status as string));
  if (locked) return (
    <div className="empty-state"><p className="font-serif text-2xl">{t('piece.locked')}</p>
      <Link className="btn btn-primary btn-sm" href={`/${locale}/admin/orders/${target!.id}`}>{t('piece.back')}</Link></div>
  );
  return (
    <div>
      {editMode ? <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link> · <Link className="link-u" dir="ltr" href={`/${locale}/admin/orders/${editMode.orderId}`}>{editMode.orderNumber}</Link> · <Link className="link-u" href={`/${locale}/admin/customers/${id}/order?edit=${editMode.itemId}`}>{t('edit.changeModel')}</Link></p>
      : <p className="eyebrow"><Link className="link-u" href={`/${locale}/admin/customers/${id}`}>{c.full_name ?? c.email}</Link> · {addTo ? <Link className="link-u" dir="ltr" href={`/${locale}/admin/orders/${addTo.orderId}`}>{addTo.orderNumber}</Link> : null}{addTo && ' · '}<Link className="link-u" href={`/${locale}/admin/customers/${id}/order${sub}`}>{addTo ? t('piece.add') : t('shop.newOrder')}</Link></p>}
      <h1 className="h-display text-4xl mt-1 mb-8">{editMode && <span className="block text-base font-sans text-gold-dark tracking-normal mb-1">{t('edit.piece')}</span>}{model ? <><span dir="ltr" className="text-gold-dark">{catalogueNo(model)}</span> {lt(catalogueTitle(model), locale)}</> : lt(d.product.name, locale)}</h1>
      <Configurator locale={locale} product={d.product} fabrics={d.fabrics} options={options} catalogue={model?.key} signedIn initial={initial}
        shop={{ priceReady: await agreedPriceReady(sb), customerId: id, customerName: c.full_name ?? c.email ?? undefined, profiles: profiles ?? [], profileId: (profiles ?? []).some((x) => x.id === wanted) ? wanted : (profiles ?? []).some((x) => x.id === editProfile) ? editProfile : undefined, payments: pms.filter((p) => p.enabled).map((p) => p.code), rates, newProfileHref: editId ? `/${locale}/admin/customers/${id}/measurements/new` : measureHref, atelier: ik?.atelier, make: ik?.make_request, addTo, groups, edit: editMode }} />
    </div>
  );
}
