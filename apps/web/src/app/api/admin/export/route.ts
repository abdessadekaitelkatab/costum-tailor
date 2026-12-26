import ExcelJS from 'exceljs';
import { CLIENT_SOURCES, displayDual, groupByMeasure, isAtelier, isService, lt, makeT, type LText, type Locale, isDueView, type TKey } from '@ct/shared';
import { withDueView } from '@/lib/deadlines';
import { supabaseServer } from '@/lib/supabase/server';
import { can, getViewer } from '@/lib/auth';
import { campaignFilter, loadCampaign } from '@/lib/reminders';

export const runtime = 'nodejs';
const re = /^\d{4}-\d{2}-\d{2}$/;
const TZ = 'Africa/Casablanca';
/** xlsx text cells are stored as plain strings (never evaluated as formulas), so values like "+212…" stay intact. */
const txt = (v: unknown) => (v == null ? '' : String(v));
const wall = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Casablanca wall-clock time as a Date for Excel (independent of the server's time zone). */
const day = (x: string | null | undefined) => {
  if (!x) return null;
  const p = Object.fromEntries(wall.formatToParts(new Date(x)).map((q) => [q.type, q.value]));
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute));
};

type Col = { header: string; key: string; width?: number; money?: boolean; date?: 'date' | 'datetime' };
/** One styled sheet: black header row with gold text, frozen header, filters, money and date formats. */
function addSheet(wb: ExcelJS.Workbook, name: string, cols: Col[], rows: Record<string, unknown>[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = cols.map((c) => ({ header: c.header, key: c.key, width: c.width ?? Math.max(12, Math.min(40, c.header.length + 4)) }));
  for (const r of rows) {
    const row: Record<string, unknown> = {};
    for (const c of cols) { const v = r[c.key]; row[c.key] = v instanceof Date || typeof v === 'number' || v == null ? v : txt(v); }
    ws.addRow(row);
  }
  const head = ws.getRow(1);
  head.height = 22;
  head.eachCell((cell) => { cell.font = { bold: true, color: { argb: 'FFD9C7A4' } }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF111111' } }; cell.alignment = { vertical: 'middle' }; });
  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.money) col.numFmt = '#,##0.00 "MAD"';
    if (c.date) col.numFmt = c.date === 'date' ? 'dd/mm/yyyy' : 'dd/mm/yyyy hh:mm';
    col.alignment = { vertical: 'top', wrapText: !c.money && !c.date };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
  return ws;
}

export async function GET(req: Request) {
  const v = await getViewer();
  if (!v) return new Response('Unauthorized', { status: 401 });
  const sp = new URL(req.url).searchParams;
  const kind = sp.get('kind');
  const locale = (['fr', 'en', 'ar', 'de'].includes(sp.get('locale') ?? '') ? sp.get('locale') : 'fr') as Locale;
  const t = makeT(locale);
  const sb = (await supabaseServer())!;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'COSTUM TAILOR'; wb.created = new Date();
  const { data: statuses } = await sb.from('order_statuses').select('code,name');
  const stName = (c: string) => lt((statuses ?? []).find((s) => s.code === c)?.name as LText, locale) || c;
  let name: string;

  if (kind === 'orders') {
    if (!can(v, 'orders.view_all') && !can(v, 'analytics.view')) return new Response('Forbidden', { status: 403 });
    const grp = (sp.get('g') ?? '').trim().slice(0, 80);
    // group_label arrived with a later migration: if the database is not there yet, export without it
    const run = async (withGroup: boolean) => {
    let q = sb.from('orders').select((withGroup ? 'group_label,' : '') + 'id,order_number,status,created_at,atelier,service,make,retouche_lines,fitting_at,due_at,estimated_completion,subtotal,discount,delivery_fee,total,deposit_required,amount_paid,amount_refunded,payment_method,delivery_method,customer_notes,internal_notes,cancelled_reason,customer:profiles!orders_customer_id_fkey(full_name,email,phone,is_walk_in,acquisition_source),items:order_items(quantity,unit_price,line_total,product_snapshot,fabric_snapshot,customizations:order_customizations(option_name,value_name,text_value,price_supplement)),payments(*)')
      .order('created_at', { ascending: false }).limit(10000);
    if (re.test(sp.get('from') ?? '')) q = q.gte('created_at', sp.get('from')!);
    if (re.test(sp.get('to') ?? '')) q = q.lt('created_at', new Date(new Date(sp.get('to')!).getTime() + 864e5).toISOString());
    if (/^[a-z_]+$/.test(sp.get('status') ?? '')) q = q.eq('status', sp.get('status')!);
    if (isAtelier(sp.get('at'))) q = q.eq('atelier', sp.get('at')!);
    if (isService(sp.get('svc'))) q = q.eq('service', sp.get('svc')!);
    const dv = sp.get('d');
    if (isDueView(dv)) q = withDueView(q, dv);
    if (withGroup && grp) q = q.eq('group_label', grp);
    return q;
    };
    let { data, error } = await run(true);
    if (error) ({ data, error } = await run(false));
    if (error) return new Response('Error', { status: 500 });
    type It = { quantity: number; unit_price: number; line_total: number; product_snapshot: { name: LText }; fabric_snapshot: { sku: string; name?: LText; composition?: string }; customizations: { option_name: LText; value_name: LText | null; text_value: string | null; price_supplement: number }[] };
    type R = { group_label?: string | null; id: string; order_number: string; status: string; created_at: string; atelier: string | null; service: string; make: string | null; retouche_lines: { label: string; price: number }[]; fitting_at: string | null; due_at: string | null; estimated_completion: string | null; subtotal: number; discount: number; delivery_fee: number; total: number; deposit_required: number; amount_paid: number; amount_refunded: number; payment_method: string; delivery_method: string; customer_notes: string | null; internal_notes: string | null; cancelled_reason: string | null;
      customer: { full_name: string | null; email: string | null; phone: string | null; is_walk_in: boolean; acquisition_source: string | null } | null; items: It[]; payments: { kind: string; method: string; amount: number; status: string; created_at: string; note: string | null; received_currency?: string | null; received_amount?: number | null; fx_rate?: number | null }[] };
    const rows = (data ?? []) as unknown as R[];
    const src = (c: string | null | undefined) => (c && (CLIENT_SOURCES as readonly string[]).includes(c) ? t(`source.${c as 'other'}`) : '');
    const atName = (a: string | null | undefined) => (isAtelier(a) ? t(`work.${a}`) : '');
    const mkName = (m: string | null | undefined) => (m === 'machine' || m === 'handmade' ? t(`work.${m}`) : '');
    addSheet(wb, t('admin.orders'), [
      { header: 'N°', key: 'n', width: 14 }, { header: t('admin.placed'), key: 'created', date: 'datetime', width: 17 }, { header: t('common.status'), key: 'status', width: 20 }, { header: t('piece.group'), key: 'group', width: 20 },
      { header: t('work.atelier'), key: 'atelier', width: 14 }, { header: t('work.service'), key: 'service', width: 18 }, { header: t('work.make'), key: 'make', width: 12 },
      { header: t('admin.customer'), key: 'client', width: 24 }, { header: t('common.phone'), key: 'phone', width: 15 }, { header: t('common.email'), key: 'email', width: 28 },
      { header: t('clients.type'), key: 'type', width: 14 }, { header: t('source.label'), key: 'source', width: 16 },
      { header: t('export.models'), key: 'models', width: 30 }, { header: t('export.fabrics'), key: 'fabrics', width: 30 },
      { header: t('shop.fittingAt'), key: 'fitting', date: 'datetime', width: 17 }, { header: t('shop.dueAt'), key: 'due', date: 'datetime', width: 17 }, { header: t('account.estimated'), key: 'est', date: 'date', width: 14 },
      { header: t('export.subtotal'), key: 'subtotal', money: true, width: 15 }, { header: t('export.discount'), key: 'discount', money: true, width: 13 }, { header: t('export.deliveryFee'), key: 'fee', money: true, width: 13 },
      { header: t('common.total'), key: 'total', money: true, width: 15 }, { header: t('export.deposit'), key: 'deposit', money: true, width: 15 }, { header: t('cash.paidCol'), key: 'paid', money: true, width: 15 }, { header: t('cash.restCol'), key: 'rest', money: true, width: 15 },
      { header: t('export.paymentMethod'), key: 'pm', width: 16 }, { header: t('export.delivery'), key: 'dm', width: 14 },
      { header: t('export.customerNotes'), key: 'cn', width: 30 }, { header: t('export.internalNotes'), key: 'inotes', width: 30 }, { header: t('export.cancelReason'), key: 'cr', width: 22 },
    ], rows.map((o) => { const paid = Number(o.amount_paid) - Number(o.amount_refunded); return {
      n: o.order_number, created: day(o.created_at), status: stName(o.status), group: o.group_label ?? '', atelier: atName(o.atelier), service: t(o.service === 'retouche' ? 'work.retouche' : 'work.costume'), make: mkName(o.make), client: o.customer?.full_name, phone: o.customer?.phone, email: o.customer?.email,
      type: o.customer ? (o.customer.is_walk_in ? t('clients.filterShop') : t('clients.filterOnline')) : '', source: src(o.customer?.acquisition_source),
      models: o.service === 'retouche' ? (o.retouche_lines ?? []).map((l) => l.label).join('\n') : o.items.map((i) => `${i.quantity}× ${lt(i.product_snapshot.name, locale)}`).join('\n'), fabrics: o.items.map((i) => `${lt(i.fabric_snapshot.name, locale) || ''} (${i.fabric_snapshot.sku})`).join('\n'),
      fitting: day(o.fitting_at), due: day(o.due_at), est: day(o.estimated_completion),
      subtotal: Number(o.subtotal), discount: Number(o.discount), fee: Number(o.delivery_fee), total: Number(o.total), deposit: Number(o.deposit_required), paid, rest: Math.max(0, Number(o.total) - paid),
      pm: o.payment_method, dm: o.delivery_method, cn: o.customer_notes, inotes: o.internal_notes, cr: o.cancelled_reason }; }));
    addSheet(wb, t('export.itemsSheet'), [
      { header: 'N°', key: 'n', width: 14 }, { header: t('work.atelier'), key: 'atelier', width: 14 }, { header: t('admin.customer'), key: 'client', width: 24 }, { header: t('work.service'), key: 'service', width: 18 }, { header: t('work.make'), key: 'make', width: 12 }, { header: t('export.models'), key: 'model', width: 26 }, { header: t('common.quantity'), key: 'qty', width: 8 },
      { header: t('export.fabrics'), key: 'fabric', width: 26 }, { header: 'SKU', key: 'sku', width: 14 }, { header: t('admin.composition'), key: 'comp', width: 20 },
      { header: t('account.customizations'), key: 'opts', width: 60 }, { header: t('export.unitPrice'), key: 'unit', money: true, width: 15 }, { header: t('common.total'), key: 'line', money: true, width: 15 },
    ], rows.flatMap((o) => o.service === 'retouche'
      ? (o.retouche_lines ?? []).map((l) => ({ n: o.order_number, atelier: atName(o.atelier), client: o.customer?.full_name, service: t('work.retouche'), model: l.label, qty: 1, unit: Number(l.price), line: Number(l.price) }))
      : o.items.map((i) => ({ n: o.order_number, atelier: atName(o.atelier), client: o.customer?.full_name, service: t('work.costume'), make: mkName(o.make), model: lt(i.product_snapshot.name, locale), qty: i.quantity, fabric: lt(i.fabric_snapshot.name, locale), sku: i.fabric_snapshot.sku, comp: i.fabric_snapshot.composition,
      opts: i.customizations.map((c) => `${lt(c.option_name, locale)} : ${c.text_value ?? lt(c.value_name, locale)}${Number(c.price_supplement) ? ` (+${c.price_supplement})` : ''}`).join('\n'), unit: Number(i.unit_price), line: Number(i.line_total) }))));
    addSheet(wb, t('export.paymentsSheet'), [
      { header: 'N°', key: 'n', width: 14 }, { header: t('admin.customer'), key: 'client', width: 24 }, { header: t('common.date'), key: 'date', date: 'datetime', width: 17 },
      { header: t('export.paymentKind'), key: 'kind', width: 12 }, { header: t('export.paymentMethod'), key: 'method', width: 16 }, { header: t('export.amount'), key: 'amount', money: true, width: 15 }, { header: t('fx.received'), key: 'got', width: 15 }, { header: t('fx.currency'), key: 'cur', width: 10 }, { header: t('fx.rateCol'), key: 'fx', width: 10 }, { header: t('common.status'), key: 'status', width: 12 }, { header: t('common.notes'), key: 'note', width: 26 },
    ], rows.flatMap((o) => (o.payments ?? []).map((p) => ({ n: o.order_number, client: o.customer?.full_name, date: day(p.created_at), kind: p.kind, method: p.method, amount: p.kind === 'refund' ? -Number(p.amount) : Number(p.amount), got: p.received_amount == null ? null : p.kind === 'refund' ? -Number(p.received_amount) : Number(p.received_amount), cur: p.received_currency ?? 'MAD', fx: p.fx_rate == null ? null : Number(p.fx_rate), status: p.status, note: p.note }))));
    name = 'commandes';
  } else if (kind === 'customers') {
    if (!can(v, 'customers.view')) return new Response('Forbidden', { status: 403 });
    let q = sb.from('profiles').select('id,full_name,email,phone,locale,unit_pref,marketing_consent,created_at,is_walk_in,claim_code,acquisition_source,atelier,service_request,make_request,cp:customer_profiles(gender,notes),orders:orders!orders_customer_id_fkey(order_number,total,status,amount_paid,amount_refunded,created_at)')
      .eq('role', 'customer').order('created_at', { ascending: false }).limit(10000);
    const term = (sp.get('q') ?? '').trim().slice(0, 60).replace(/[%,()]/g, ' ');
    if (term) q = q.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
    if (sp.get('type') === 'shop') q = q.eq('is_walk_in', true);
    if (sp.get('type') === 'online') q = q.eq('is_walk_in', false);
    if ((CLIENT_SOURCES as readonly string[]).includes(sp.get('src') ?? '')) q = q.eq('acquisition_source', sp.get('src')!);
    if (isAtelier(sp.get('at'))) q = q.eq('atelier', sp.get('at')!);
    if (isService(sp.get('svc'))) q = q.eq('service_request', sp.get('svc')!);
    const { data } = await q;
    type C = { id: string; full_name: string | null; email: string | null; phone: string | null; locale: string; unit_pref: string; marketing_consent: boolean; created_at: string; is_walk_in: boolean; claim_code: string | null; acquisition_source: string | null; atelier: string | null; service_request: string | null; make_request: string | null;
      cp: { gender: string | null; notes: string | null } | { gender: string | null; notes: string | null }[] | null; orders: { order_number: string; total: number; status: string; amount_paid: number; amount_refunded: number; created_at: string }[] };
    let rows = (data ?? []) as unknown as C[];
    if (sp.get('orders') === 'with') rows = rows.filter((r) => r.orders.length > 0);
    if (sp.get('orders') === 'none') rows = rows.filter((r) => r.orders.length === 0);
    addSheet(wb, t('admin.customers'), [
      { header: t('common.name'), key: 'name', width: 26 }, { header: t('common.phone'), key: 'phone', width: 15 }, { header: t('common.email'), key: 'email', width: 28 },
      { header: t('work.atelier'), key: 'atelier', width: 14 }, { header: t('work.request'), key: 'request', width: 18 }, { header: t('work.make'), key: 'make', width: 12 },
      { header: t('clients.type'), key: 'type', width: 14 }, { header: t('source.label'), key: 'source', width: 18 }, { header: t('shop.gender'), key: 'gender', width: 12 },
      { header: t('export.createdAt'), key: 'created', date: 'datetime', width: 17 }, { header: t('clients.orders'), key: 'orders', width: 11 }, { header: t('export.orderNumbers'), key: 'nums', width: 22 },
      { header: t('export.totalValue'), key: 'value', money: true, width: 16 }, { header: t('cash.paidCol'), key: 'paid', money: true, width: 15 }, { header: t('cash.restCol'), key: 'rest', money: true, width: 15 },
      { header: t('export.lastOrder'), key: 'last', date: 'date', width: 14 }, { header: t('shop.claimCode'), key: 'code', width: 14 }, { header: t('account.localePref'), key: 'locale', width: 9 }, { header: t('account.unitPref'), key: 'unit', width: 9 },
      { header: t('account.marketing'), key: 'mkt', width: 12 }, { header: t('shop.notes'), key: 'notes', width: 34 },
    ], rows.map((c) => {
      const cp = Array.isArray(c.cp) ? c.cp[0] : c.cp;
      const live = c.orders.filter((o) => o.status !== 'cancelled');
      const value = live.reduce((s, o) => s + Number(o.total), 0), paid = live.reduce((s, o) => s + Number(o.amount_paid) - Number(o.amount_refunded), 0);
      const last = [...c.orders].sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.created_at;
      return { name: c.full_name, phone: c.phone, email: c.email, atelier: isAtelier(c.atelier) ? t(`work.${c.atelier}`) : '',
        request: isService(c.service_request) ? t(`work.${c.service_request}`) : '', make: c.service_request !== 'retouche' && (c.make_request === 'machine' || c.make_request === 'handmade') ? t(`work.${c.make_request}`) : '', type: c.is_walk_in ? t('clients.filterShop') : t('clients.filterOnline'),
        source: c.acquisition_source && (CLIENT_SOURCES as readonly string[]).includes(c.acquisition_source) ? t(`source.${c.acquisition_source as 'other'}`) : '',
        gender: cp?.gender === 'men' || cp?.gender === 'women' ? t(`common.${cp.gender}`) : '', created: day(c.created_at), orders: live.length, nums: c.orders.map((o) => o.order_number).join(', '),
        value, paid, rest: Math.max(0, value - paid), last: day(last), code: c.claim_code, locale: (c.locale ?? '').toUpperCase(), unit: c.unit_pref, mkt: c.marketing_consent ? t('common.yes') : t('common.no'), notes: cp?.notes };
    }));
    // Body measurements: one row per measurement profile (private data — staff with measurements.manage only).
    if (can(v, 'measurements.manage') && rows.length) {
      const ids = rows.map((r) => r.id);
      const [{ data: defs }, { data: profs }] = await Promise.all([
        sb.from('measurement_definitions').select('code,name,sort').order('sort'),
        sb.from('measurement_profiles').select('user_id,name,gender,height_cm,weight_kg,is_verified,updated_at,notes,values:measurement_values(definition_code,value_cm,value2_cm)').in('user_id', ids.slice(0, 2000)),
      ]);
      type P = { user_id: string; name: string; gender: string; height_cm: number | null; weight_kg: number | null; is_verified: boolean; updated_at: string; notes: string | null; values: { definition_code: string; value_cm: number; value2_cm: number | null }[] };
      const plist = (profs ?? []) as unknown as P[];
      const used = new Set(plist.flatMap((p) => p.values.map((x) => x.definition_code)));
      const ordered = groupByMeasure((defs ?? []).filter((d) => used.has(d.code)), (d) => d.code).flatMap(({ group, items }) => items.map((d) => ({ ...d, group })));
      const byId = new Map(rows.map((r) => [r.id, r]));
      addSheet(wb, t('export.measuresSheet'), [
        { header: t('common.name'), key: 'client', width: 24 }, { header: t('common.phone'), key: 'phone', width: 15 }, { header: t('measure.profileName'), key: 'profile', width: 22 }, { header: t('shop.gender'), key: 'gender', width: 10 },
        { header: t('measure.height'), key: 'h', width: 9 }, { header: t('measure.weight'), key: 'w', width: 9 }, { header: t('measure.verified'), key: 'ver', width: 10 }, { header: t('export.updatedAt'), key: 'upd', date: 'date', width: 13 },
        ...ordered.map((d) => ({ header: `${t(`measure.group_${d.group}`).slice(0, 3).toUpperCase()} · ${lt(d.name as LText, locale)} (cm)`, key: `m_${d.code}`, width: 16 })),
        { header: t('shop.notes'), key: 'notes', width: 30 },
      ], plist.map((p) => ({ client: byId.get(p.user_id)?.full_name, phone: byId.get(p.user_id)?.phone, profile: p.name, gender: t(`common.${p.gender as 'men'}`), h: p.height_cm != null ? Number(p.height_cm) : null, w: p.weight_kg != null ? Number(p.weight_kg) : null,
        ver: p.is_verified ? t('common.yes') : t('common.no'), upd: day(p.updated_at), notes: p.notes, ...Object.fromEntries(p.values.map((x) => [`m_${x.definition_code}`, x.value2_cm != null ? displayDual(Number(x.value_cm), Number(x.value2_cm), 'cm') : Number(x.value_cm)])) })));
    }
    name = 'clients';
  } else if (kind === 'expenses') {
    if (!can(v, 'payments.view') && !can(v, 'payments.manage')) return new Response('Forbidden', { status: 403 });
    const re = /^\d{4}-\d{2}-\d{2}$/;
    let q = sb.from('expenses').select('spent_on,atelier,category,label,amount,method,note,created_at,by:profiles!expenses_created_by_fkey(full_name)').order('spent_on', { ascending: false }).limit(10000);
    if (re.test(sp.get('from') ?? '')) q = q.gte('spent_on', sp.get('from')!);
    if (re.test(sp.get('to') ?? '')) q = q.lte('spent_on', sp.get('to')!);
    if (isAtelier(sp.get('at'))) q = q.eq('atelier', sp.get('at')!);
    const { data, error } = await q;
    if (error) return new Response('Error', { status: 500 });
    type E = { spent_on: string; atelier: string; category: string; label: string; amount: number; method: string; note: string | null; by: { full_name: string | null } | null };
    const mKey = { cash: 'caisse.cash', card_terminal: 'caisse.card', bank_transfer: 'caisse.transfer', cheque: 'caisse.cheque' } as Record<string, TKey>;
    addSheet(wb, t('caisse.expenses'), [
      { header: t('caisse.date'), key: 'd', date: 'date', width: 12 }, { header: t('work.atelier'), key: 'at', width: 13 }, { header: t('caisse.category'), key: 'cat', width: 20 },
      { header: t('caisse.label'), key: 'label', width: 34 }, { header: t('caisse.amount'), key: 'amount', money: true, width: 15 }, { header: t('caisse.method'), key: 'm', width: 14 },
      { header: t('caisse.note'), key: 'note', width: 28 }, { header: t('caisse.by'), key: 'by', width: 18 },
    ], ((data ?? []) as unknown as E[]).map((e) => ({ d: new Date(`${e.spent_on}T00:00:00Z`), at: isAtelier(e.atelier) ? t(`work.${e.atelier}`) : e.atelier, cat: t(`caisse.cat_${e.category}` as TKey),
      label: e.label, amount: Number(e.amount), m: mKey[e.method] ? t(mKey[e.method]!) : e.method, note: e.note, by: e.by?.full_name })));
    name = 'depenses';
  } else if (kind === 'stock') {
    if (!can(v, 'catalog.manage')) return new Response('Forbidden', { status: 403 });
    const [{ data: fabs }, { data: sups }, { data: mvs }] = await Promise.all([
      sb.from('fabrics').select('sku,name,composition,is_client,active,inventory:fabric_inventory(meters_in_stock,reorder_level,cost_per_meter),supplier:suppliers(name)').order('sku').limit(5000),
      sb.from('supplies').select('name,category,unit,quantity,reorder_level,unit_cost,active,supplier:suppliers(name)').order('name'),
      sb.from('stock_movements').select('created_at,kind,qty,unit_cost,atelier,note,fabric:fabrics(sku),supply:supplies(name,unit),order:orders(order_number),by:profiles!stock_movements_created_by_fkey(full_name)').order('created_at', { ascending: false }).limit(10000),
    ]);
    type I = { meters_in_stock: number; reorder_level: number; cost_per_meter: number | null };
    type F = { sku: string; name: LText; composition: string; is_client: boolean; active: boolean; inventory: I | I[] | null; supplier: { name: string } | null };
    const one = (x: I | I[] | null) => (Array.isArray(x) ? x[0] : x) ?? { meters_in_stock: 0, reorder_level: 0, cost_per_meter: null };
    addSheet(wb, t('stock.fabrics'), [
      { header: t('stock.ref'), key: 'sku', width: 16 }, { header: t('admin.fabrics'), key: 'name', width: 26 }, { header: t('admin.composition'), key: 'comp', width: 22 },
      { header: `${t('stock.inStock')} (m)`, key: 'qty', width: 12 }, { header: `${t('stock.reorder')} (m)`, key: 'reorder', width: 14 }, { header: t('stock.cost'), key: 'cost', money: true, width: 14 },
      { header: t('stock.value'), key: 'value', money: true, width: 15 }, { header: t('stock.supplier'), key: 'sup', width: 20 }, { header: t('stock.low'), key: 'low', width: 10 },
    ], ((fabs ?? []) as unknown as F[]).filter((f) => !f.is_client && f.active).map((f) => { const i = one(f.inventory); return { sku: f.sku, name: lt(f.name, locale), comp: f.composition, qty: Number(i.meters_in_stock), reorder: Number(i.reorder_level),
      cost: i.cost_per_meter != null ? Number(i.cost_per_meter) : null, value: i.cost_per_meter != null ? Number(i.meters_in_stock) * Number(i.cost_per_meter) : null, sup: f.supplier?.name, low: i.reorder_level > 0 && i.meters_in_stock <= i.reorder_level ? '!' : '' }; }));
    type S = { name: string; category: string; unit: string; quantity: number; reorder_level: number; unit_cost: number | null; active: boolean; supplier: { name: string } | null };
    addSheet(wb, t('stock.supplies'), [
      { header: t('stock.item'), key: 'name', width: 28 }, { header: t('stock.category'), key: 'cat', width: 16 }, { header: t('stock.unit'), key: 'unit', width: 10 },
      { header: t('stock.inStock'), key: 'qty', width: 12 }, { header: t('stock.reorder'), key: 'reorder', width: 12 }, { header: t('stock.cost'), key: 'cost', money: true, width: 14 },
      { header: t('stock.value'), key: 'value', money: true, width: 15 }, { header: t('stock.supplier'), key: 'sup', width: 20 },
    ], ((sups ?? []) as unknown as S[]).map((x) => ({ name: x.name, cat: t(`stock.cat_${x.category}` as TKey), unit: t(`stock.unit_${x.unit}` as TKey), qty: Number(x.quantity), reorder: Number(x.reorder_level),
      cost: x.unit_cost != null ? Number(x.unit_cost) : null, value: x.unit_cost != null ? Number(x.quantity) * Number(x.unit_cost) : null, sup: x.supplier?.name })));
    type M = { created_at: string; kind: string; qty: number; unit_cost: number | null; atelier: string | null; note: string | null; fabric: { sku: string } | null; supply: { name: string; unit: string } | null; order: { order_number: string } | null; by: { full_name: string | null } | null };
    addSheet(wb, t('stock.moves'), [
      { header: t('stock.date'), key: 'd', date: 'datetime', width: 17 }, { header: t('stock.item'), key: 'item', width: 26 }, { header: t('stock.kind'), key: 'kind', width: 24 },
      { header: t('stock.qty'), key: 'qty', width: 10 }, { header: t('stock.unit'), key: 'unit', width: 8 }, { header: t('stock.cost'), key: 'cost', money: true, width: 14 },
      { header: t('work.atelier'), key: 'at', width: 13 }, { header: t('stock.order'), key: 'order', width: 14 }, { header: t('stock.note'), key: 'note', width: 26 }, { header: t('stock.by'), key: 'by', width: 18 },
    ], ((mvs ?? []) as unknown as M[]).map((m) => ({ d: day(m.created_at), item: m.fabric?.sku ?? m.supply?.name, kind: t(`stock.kind_${m.kind}` as TKey), qty: Number(m.qty),
      unit: m.fabric ? 'm' : t(`stock.unit_${m.supply?.unit ?? 'piece'}` as TKey), cost: m.unit_cost != null ? Number(m.unit_cost) : null, at: isAtelier(m.atelier) ? t(`work.${m.atelier}`) : '',
      order: m.order?.order_number, note: m.note, by: m.by?.full_name })));
    name = 'stock';
  } else if (kind === 'campaign') {
    // only clients who agreed to receive our messages (Law 09-08)
    if (!can(v, 'customers.view')) return new Response('Forbidden', { status: 403 });
    const rows = await loadCampaign(sb, campaignFilter(Object.fromEntries(sp.entries())));
    addSheet(wb, t('remind.campaign'), [
      { header: t('admin.customers'), key: 'name', width: 26 }, { header: t('common.phone'), key: 'phone', width: 18 }, { header: t('work.atelier'), key: 'at', width: 13 },
      { header: t('remind.tier'), key: 'tier', width: 12 }, { header: t('remind.orders'), key: 'orders', width: 12 }, { header: t('remind.spent'), key: 'spent', money: true, width: 16 },
      { header: t('remind.lastOrder'), key: 'last', date: 'date', width: 16 },
    ], rows.map((r) => ({ name: r.name, phone: r.phone, at: isAtelier(r.atelier) ? t(`work.${r.atelier}`) : '', tier: t(`loyal.${r.tier}`), orders: r.orders, spent: r.spent, last: day(r.last) })));
    name = 'campagne';
  } else return new Response('Bad request', { status: 400 });

  const buf = await wb.xlsx.writeBuffer();
  return new Response(buf as ArrayBuffer, { headers: {
    'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="costum-tailor-${name}-${new Date().toISOString().slice(0, 10)}.xlsx"`, 'Cache-Control': 'private, no-store' } });
}
