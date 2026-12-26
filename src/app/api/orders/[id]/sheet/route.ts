import { catalogueDetails, catalogueModel, catalogueNo, catalogueTitle, snapshotDual, groupByMeasure, formatDate, lt, makeT, type Locale, type LText, CLIENT_FABRIC_SKU } from '@ct/shared';
import { supabaseServer } from '@/lib/supabase/server';
import { getViewer, can } from '@/lib/auth';
import { loadOrderItems } from '@/components/order-parts';
import { newDoc, pdfResponse } from '@/lib/pdf';
import { cataloguePhotoBytes } from '@/lib/catalogue-order';

/** Workshop technical sheet. Access: staff who can see the order (RLS decides which orders are visible). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response('Not found', { status: 404 });
  const v = await getViewer();
  if (!v) return new Response('Unauthorized', { status: 401 });
  if (!can(v, 'workshop.access') && !can(v, 'orders.view_all')) return new Response('Forbidden', { status: 403 });
  const sb = (await supabaseServer())!;
  const { data: o } = await sb.from('orders').select('id,order_number,status,created_at,estimated_completion,fitting_at,due_at,customer_notes,delivery_method,customer:profiles!orders_customer_id_fkey(full_name)').eq('id', id).maybeSingle();
  if (!o) return new Response('Not found', { status: 404 });
  const q = new URL(req.url).searchParams.get('locale');
  const locale: Locale = q === 'en' ? 'en' : 'fr'; // standard PDF fonts cannot draw Arabic
  const t = makeT(locale);
  const [items, { data: defs }, { data: tasks }, { data: notes }] = await Promise.all([
    loadOrderItems(sb, o.id),
    sb.from('measurement_definitions').select('code,name,sort').order('sort'),
    sb.from('production_tasks').select('due_date,status,assignee:profiles!production_tasks_assigned_to_fkey(full_name)').eq('order_id', o.id),
    sb.from('production_notes').select('kind,body,created_at').eq('order_id', o.id).order('created_at'),
  ]);
  const nm = (c: string) => lt((defs ?? []).find((d) => d.code === c)?.name as LText, locale) || c;
  const rank = (c: string) => (defs ?? []).findIndex((d) => d.code === c);
  const w = await newDoc(`${t('admin.techSheet')} ${o.order_number}`);
  w.header(t('brand.tagline'), o.order_number);
  const cu = (Array.isArray(o.customer) ? o.customer[0] : o.customer) as { full_name: string | null } | null;
  const dt = (x: string | null) => x ? formatDate(x, locale, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }) : '-';
  const assigned = (tasks as unknown as { assignee: { full_name: string | null } | null }[] ?? []).map((k) => k.assignee?.full_name).filter(Boolean).join(', ');
  // Name only: the sheet goes round the workshop, so the client's phone and e-mail stay off it.
  w.title(t('admin.customer'));
  w.pairs([[t('shop.fullName'), cu?.full_name || '-'], [t('shop.handover'), o.delivery_method === 'delivery' ? t('shop.delivery') : t('shop.pickup')]]);
  w.title(t('shop.schedule'));
  w.pairs([
    [t('admin.placed'), dt(o.created_at)], [t('shop.fittingAt'), dt(o.fitting_at)],
    [t('shop.dueAt'), dt(o.due_at ?? o.estimated_completion)], ...(assigned ? [[t('admin.assigned'), assigned] as [string, string]] : []),
  ]);
  for (const [n, it] of items.entries()) {
    const p = it.product_snapshot, f = it.fabric_snapshot;
    const model = catalogueModel(it.catalog_model);
    if (model) {
      const shots = await Promise.all((['half', 'full', 'back', 'fabric'] as const).map(async (k) => {
        const b = await cataloguePhotoBytes(model, k, new URL(req.url).origin);
        return b && { img: await w.doc.embedJpg(b), label: t(k === 'half' ? 'cat.front' : `cat.${k}`) };
      }));
      if (n) w.addPage(); // one page per suit: its photos stay with its own details
      w.title(`${t('cat.model')} · ${catalogueNo(model)}`);
      w.text(`${catalogueNo(model)}  ${lt(catalogueTitle(model), locale)}  x${it.quantity}`, { size: 15, bold: true });
      w.photos(shots.filter((x) => x !== null), 218);
      w.pairs(catalogueDetails(model).map((x) => [lt(x.label, locale), lt(x.value, locale)] as [string, string]));
      w.title(t('cat.chosen'));
    } else w.title(`${lt(p.name, locale)} x${it.quantity}`);
    w.pairs([[t('workshop.fabric'), lt(f.name, locale) || f.sku], ...(f.sku === CLIENT_FABRIC_SKU ? [] : [[t('admin.sku'), f.sku] as [string, string]]), [t('admin.composition'), `${f.composition}${f.weight_gsm ? ` · ${f.weight_gsm} g/m2` : ''}`], [t('admin.color'), lt(f.color_name, locale) || f.color_hex || '-'], [t('admin.parts'), p.parts.map((x) => t(`parts.${x}`)).join(' + ')]]);
    w.title(t('workshop.design'));
    w.pairs(it.customizations.map((c) => [lt(c.option_name, locale), c.text_value ?? lt(c.value_name, locale)] as [string, string]));
    if (it.snapshot) {
      const s = it.snapshot;
      const groups = groupByMeasure(Object.entries(s.values_cm).sort(([a], [b]) => rank(a) - rank(b)), ([k]) => k);
      if (model) w.ensure(50 + groups.reduce((h, g) => h + 13 + Math.ceil(g.items.length / 2) * 15, 0)); // measurements in one block
      w.title(`${t('workshop.measurements')} · ${s.profile_name ?? ''} · ${s.status === 'approved' ? t('measure.verified') : t('measure.notVerified')}`);
      if (s.height_cm || s.fit_preference) w.text(`${s.height_cm ? `${t('measure.height')}: ${s.height_cm}  ` : ''}${s.fit_preference ? `${t('measure.fit')}: ${s.fit_preference}` : ''}`, { color: 'stone', size: 9 });
      for (const { group, items } of groups) {
        w.text(t(`measure.group_${group}`).toUpperCase(), { size: 9 });
        w.pairs(items.map(([k]) => {
          const { orig, fixed } = snapshotDual(s, k, 'cm');
          return [nm(k), fixed != null ? `${fixed} cm (${t('workshop.original')}: ${orig})` : `${orig} cm`] as [string, string];
        }));
      }
      if (s.source?.notes) { w.text(t('measure.observation').toUpperCase(), { size: 9 }); w.text(s.source.notes, { size: 9 }); }
      if (s.review_note) w.text(s.review_note, { size: 9, color: 'stone' });
    }
  }
  if (o.customer_notes) { w.title(t('admin.customerNotes')); w.text(o.customer_notes); }
  if (notes?.length) { w.title(t('workshop.notes')); for (const n of notes) w.text(`${formatDate(n.created_at, locale)} [${n.kind}] ${n.body}`, { size: 9 }); }
  w.footer(`COSTUM TAILOR · ${o.order_number} · ${t('footer.dataNotice')}`);
  return pdfResponse(await w.bytes(), `${o.order_number}-fiche.pdf`);
}
