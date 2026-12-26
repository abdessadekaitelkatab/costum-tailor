'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ATELIERS, errorKey, parseDual, isAtelier, isClientSource, isMake, isService, MAIN_PATH, fabricSchema, isForeignCurrency, makeT, productSchema, typedAmount, validRate, type Locale, type TKey } from '@ct/shared';
import { supabaseServer, type Sb } from '../supabase/server';
import { notifyOrder } from '../notify';
import { orderErrorMessage } from '../order-errors';
import { agreedPrice } from '../agreed-price';
import { agreedPriceReady } from '../price-ready';
import { orderResume } from '../after-measures';
import { can, getViewer } from '../auth';
import { catalogueReady, setCatalogueModel } from '../catalogue-order';

export type AdminState = { error?: string; ok?: string } | undefined;
const L = (fd: FormData): Locale => (['fr', 'ar', 'en', 'de'].includes(String(fd.get('locale'))) ? String(fd.get('locale')) : 'fr') as Locale;
const s = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
async function ctx(fd: FormData) { const locale = L(fd); return { locale, t: makeT(locale), sb: await supabaseServer() }; }
const err = (t: ReturnType<typeof makeT>, m?: string) => { const k = errorKey(m); return { error: t(`err.${k.key}` as TKey, { detail: k.detail ?? '' }) }; };
const done = (t: ReturnType<typeof makeT>, path: string) => { revalidatePath(path); return { ok: t('common.saved') }; };
const ltext = (fd: FormData, base: string) => Object.fromEntries((['fr', 'ar', 'en'] as const).map((l) => [l, s(fd, `${base}_${l}`)]).filter(([, v]) => v));

// ---------- orders ----------
export async function transitionOrder(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const { error } = await sb.rpc('transition_order', { p_order: s(fd, 'order_id'), p_to: s(fd, 'to'), p_note: s(fd, 'note') || null });
  if (error) return err(t, error.message);
  if (s(fd, 'to') === 'ready') await notifyOrder(sb, s(fd, 'order_id'), 'ready', locale);
  return done(t, `/${locale}/${s(fd, 'area') || 'admin'}/orders/${s(fd, 'order_id')}`);
}
/** One click on a timeline step: walks the order forward through each step up to `to` (every step is checked by
 *  transition_order on the server, so rules such as approved measurements still apply). */
export async function advanceOrderTo(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const id = s(fd, 'order_id'), to = s(fd, 'to');
  const target = MAIN_PATH.indexOf(to as (typeof MAIN_PATH)[number]);
  if (target < 0) return err(t);
  for (let guard = 0; guard < 12; guard++) {
    const { data: o } = await sb.from('orders').select('status').eq('id', id).maybeSingle();
    if (!o) return err(t, 'not_found');
    const cur = o.status as string;
    if (cur === to) break;
    let next: string;
    if (cur === 'alterations_required') next = target >= MAIN_PATH.indexOf('fitting') ? 'fitting' : 'in_production';
    else { const i = MAIN_PATH.indexOf(cur as (typeof MAIN_PATH)[number]); if (i < 0 || i >= target) return err(t, 'invalid_transition'); next = MAIN_PATH[i + 1]; }
    const { error } = await sb.rpc('transition_order', { p_order: id, p_to: next, p_note: null });
    if (error) { revalidatePath(`/${locale}/${s(fd, 'area') || 'admin'}/orders/${id}`); return err(t, error.message); }
    if (next === 'ready') await notifyOrder(sb, id, 'ready', locale);
  }
  return done(t, `/${locale}/${s(fd, 'area') || 'admin'}/orders/${id}`);
}
export async function deleteCustomer(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const { error } = await sb.rpc('delete_customer', { p_id: s(fd, 'customer_id') });
  if (error) return err(t, error.message);
  revalidatePath(`/${locale}/admin/customers`);
  return { ok: t('clients.deleted') };
}
/** Bulk delete from the clients list: clients without orders are deleted, the others are kept and counted. */
export async function deleteCustomers(locale: Locale, ids: string[]): Promise<{ deleted: number; kept: number; error?: string }> {
  const t = makeT(locale); const sb = await supabaseServer(); if (!sb) return { deleted: 0, kept: 0, error: t('common.notConfigured') };
  let deleted = 0, kept = 0, firstError: string | undefined;
  for (const id of ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 300)) {
    const { error } = await sb.rpc('delete_customer', { p_id: id });
    if (!error) deleted++;
    else { kept++; if (!/customer_has_orders/.test(error.message)) firstError ??= err(t, error.message).error; }
  }
  revalidatePath(`/${locale}/admin/customers`);
  return { deleted, kept, error: firstError };
}
/** Tissus list, bulk: fabrics never used are deleted, those used in an order or in stock are archived (orders keep their fabric). */
export async function removeFabrics(locale: Locale, ids: string[]): Promise<{ deleted: number; archived: number; error?: string }> {
  const t = makeT(locale); const sb = await supabaseServer(); if (!sb) return { deleted: 0, archived: 0, error: t('common.notConfigured') };
  const list = ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500);
  const { data, error } = await sb.rpc('remove_fabrics', { p_ids: list });
  if (error) return { deleted: 0, archived: 0, error: err(t, error.message).error };
  revalidatePath(`/${locale}/admin/fabrics`);
  const r = (data ?? {}) as { deleted?: number; archived?: number };
  return { deleted: r.deleted ?? 0, archived: r.archived ?? 0 };
}
export async function restoreFabrics(locale: Locale, ids: string[]): Promise<{ restored: number; error?: string }> {
  const t = makeT(locale); const sb = await supabaseServer(); if (!sb) return { restored: 0, error: t('common.notConfigured') };
  const { data, error } = await sb.rpc('restore_fabrics', { p_ids: ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 500) });
  if (error) return { restored: 0, error: err(t, error.message).error };
  revalidatePath(`/${locale}/admin/fabrics`);
  return { restored: Number(data ?? 0) };
}
export async function deleteOrders(locale: Locale, ids: string[]): Promise<{ deleted: number; failed: number; error?: string }> {
  const t = makeT(locale); const sb = await supabaseServer(); if (!sb) return { deleted: 0, failed: 0, error: t('common.notConfigured') };
  let deleted = 0, failed = 0, firstError: string | undefined;
  for (const id of ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 300)) {
    const { error } = await sb.rpc('delete_order', { p_id: id });
    if (!error) deleted++; else { failed++; firstError ??= err(t, error.message).error; }
  }
  revalidatePath(`/${locale}/admin/orders`); revalidatePath(`/${locale}/admin`);
  return { deleted, failed, error: firstError };
}
export async function assignOrder(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const { error } = await sb.rpc('assign_order', { p_order: s(fd, 'order_id'), p_tailor: s(fd, 'tailor'), p_due: s(fd, 'due') || null });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/orders/${s(fd, 'order_id')}`);
}
/** Extra arguments of a payment in euro or dollar; none in dirhams. The database checks the rate. */
const fxArgs = (p: { currency?: string | null; rate?: number | null }) => (isForeignCurrency(p.currency) ? { p_currency: p.currency, p_rate: p.rate || null } : {});
export async function recordPayment(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const { error } = await sb.rpc('record_payment', { p_order: s(fd, 'order_id'), p_kind: s(fd, 'kind'), p_method: s(fd, 'method'), p_amount: typedAmount(s(fd, 'amount')), p_reference: s(fd, 'reference') || null, p_note: s(fd, 'note') || null, ...fxArgs({ currency: s(fd, 'currency'), rate: typedAmount(s(fd, 'rate')) }) });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/orders/${s(fd, 'order_id')}`);
}
/** Adds the advance of an order, or corrects one already recorded (amount, method, day; 0 removes it). Any status, checked in the database. */
export async function saveAdvance(input: { locale: Locale; orderId: string; paymentId: string | null; amount: string; method: string; day: string; currency?: string; rate?: number | null }): Promise<{ error?: string; ok?: string }> {
  const locale = (['fr', 'ar', 'en', 'de'].includes(input.locale) ? input.locale : 'fr') as Locale, t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  const raw = String(input.amount).trim().replace(',', '.'), amount = Number(raw);
  if (!raw || !Number.isFinite(amount) || amount < 0) return err(t, 'invalid_amount');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day)) return err(t, 'invalid_date');
  const { error } = await sb.rpc('staff_save_advance', { p_order: input.orderId, p_amount: amount, p_method: input.method, p_day: input.day, p_payment: input.paymentId, ...fxArgs(input) });
  if (error) return err(t, error.message);
  revalidatePath(`/${locale}/admin/orders/${input.orderId}`);
  return { ok: t(amount === 0 ? 'advance.removed' : 'advance.saved') };
}
export async function issueInvoice(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.rpc('issue_invoice', { p_order: s(fd, 'order_id') });
  revalidatePath(`/${locale}/admin/orders/${s(fd, 'order_id')}`);
}
export async function saveOrderNotes(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const { error } = await sb.from('orders').update({ internal_notes: s(fd, 'internal_notes') || null, estimated_completion: s(fd, 'estimated_completion') || null }).eq('id', s(fd, 'order_id'));
  return error ? err(t, error.message) : done(t, `/${locale}/admin/orders/${s(fd, 'order_id')}`);
}
export async function reviewMeasurements(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  // a correction may be one number or two as on the paper sheet ("80-77")
  const corrections: Record<string, number> = {}, corrections2: Record<string, number> = {};
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith('fix_') || !String(v).trim()) continue;
    const x = parseDual(String(v), 'cm');
    if (x.bad || x.a == null) return { error: t('measure.dualBad') };
    corrections[k.slice(4)] = x.a;
    if (x.b != null) corrections2[k.slice(4)] = x.b;
  }
  const { error } = await sb.rpc('review_measurements', { p_snapshot: s(fd, 'snapshot_id'), p_status: s(fd, 'status'), p_corrections: Object.keys(corrections).length ? corrections : null, p_note: s(fd, 'note') || null,
    ...(Object.keys(corrections2).length ? { p_corrections2: corrections2 } : {}) });
  return error ? err(t, error.message) : done(t, `/${locale}/${s(fd, 'area') || 'admin'}/orders/${s(fd, 'order_id')}`);
}
export async function addProductionNote(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const { data: { user } } = await sb.auth.getUser();
  const kind = ['note', 'issue', 'measurement_issue', 'fitting_result'].includes(s(fd, 'kind')) ? s(fd, 'kind') : 'note';
  const body = s(fd, 'body'); if (!body) return { error: t('common.required') };
  const { error } = await sb.from('production_notes').insert({ order_id: s(fd, 'order_id'), author_id: user?.id, kind, body: body.slice(0, 4000) });
  if (!error && fd.get('as_alteration') === 'on') await sb.from('alterations').insert({ order_id: s(fd, 'order_id'), requested_by: user?.id, source: kind === 'fitting_result' ? 'fitting' : 'workshop', description: body.slice(0, 4000) });
  return error ? err(t, error.message) : done(t, `/${locale}/${s(fd, 'area') || 'admin'}/orders/${s(fd, 'order_id')}`);
}
export async function updateTask(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  if (['todo', 'in_progress', 'blocked', 'done'].includes(s(fd, 'status'))) await sb?.from('production_tasks').update({ status: s(fd, 'status') }).eq('id', s(fd, 'task_id'));
  revalidatePath(`/${locale}/workshop`, 'layout');
}
export async function updateAlteration(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.from('alterations').update({ status: s(fd, 'status'), response: s(fd, 'response') || null }).eq('id', s(fd, 'id'));
  revalidatePath(`/${locale}/admin/orders/${s(fd, 'order_id')}`);
}

// ---------- catalogue ----------
export async function saveProduct(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const p = productSchema.safeParse({
    slug: s(fd, 'slug'), category_id: s(fd, 'category_id'), gender: s(fd, 'gender'), parts: fd.getAll('parts').map(String),
    name_fr: s(fd, 'name_fr'), name_ar: s(fd, 'name_ar'), name_en: s(fd, 'name_en'), description_fr: s(fd, 'description_fr'), description_ar: s(fd, 'description_ar'), description_en: s(fd, 'description_en'),
    base_price: s(fd, 'base_price'), production_days: s(fd, 'production_days'), active: fd.get('active') === 'on', featured: fd.get('featured') === 'on',
  });
  if (!p.success) return { error: `${t('common.error')} (${p.error.issues.map((i) => i.path.join('.')).join(', ')})` };
  const row = { slug: p.data.slug, category_id: p.data.category_id, gender: p.data.gender, parts: p.data.parts, base_price: p.data.base_price, production_days: p.data.production_days, active: p.data.active, featured: p.data.featured, name: ltext(fd, 'name'), description: ltext(fd, 'description') };
  const id = s(fd, 'id');
  const res = id ? await sb.from('products').update(row).eq('id', id).select('id').single() : await sb.from('products').insert(row).select('id').single();
  if (res.error) return err(t, res.error.message);
  const pid = res.data.id as string;
  const opts = fd.getAll('options').map(String), fabs = fd.getAll('fabrics').map(String);
  await sb.from('product_customization_options').delete().eq('product_id', pid);
  if (opts.length) await sb.from('product_customization_options').insert(opts.map((o, i) => ({ product_id: pid, option_id: o, sort: i })));
  await sb.from('product_fabrics').delete().eq('product_id', pid);
  if (fabs.length) await sb.from('product_fabrics').insert(fabs.map((f) => ({ product_id: pid, fabric_id: f })));
  revalidatePath(`/${locale}`, 'layout');
  if (!id) redirect(`/${locale}/admin/products/${pid}`);
  return { ok: t('common.saved') };
}
export async function addProductImage(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const file = fd.get('file'); const pid = s(fd, 'product_id');
  if (!(file instanceof File) || !file.size) return { error: t('common.required') };
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 8_000_000) return { error: 'JPEG / PNG / WebP < 8 MB' };
  const path = `products/${pid}/${crypto.randomUUID()}.${file.type.split('/')[1]}`;
  const up = await sb.storage.from('catalog').upload(path, file, { contentType: file.type });
  if (up.error) return err(t, up.error.message);
  const { error } = await sb.from('product_images').insert({ product_id: pid, storage_path: path, alt: ltext(fd, 'alt'), sort: Number(s(fd, 'sort')) || 0 });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/products/${pid}`);
}
export async function deleteProductImage(fd: FormData) {
  const { locale, sb } = await ctx(fd); if (!sb) return;
  const { data } = await sb.from('product_images').delete().eq('id', s(fd, 'id')).select('storage_path').single();
  if (data?.storage_path) await sb.storage.from('catalog').remove([data.storage_path]);
  revalidatePath(`/${locale}/admin/products/${s(fd, 'product_id')}`);
}
export async function saveFabric(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const p = fabricSchema.safeParse({ sku: s(fd, 'sku'), name_fr: s(fd, 'name_fr'), name_ar: s(fd, 'name_ar'), name_en: s(fd, 'name_en'), composition: s(fd, 'composition'), weight_gsm: s(fd, 'weight_gsm') || undefined, color_fr: s(fd, 'color_fr'), color_hex: s(fd, 'color_hex'), texture: s(fd, 'texture'), pattern: s(fd, 'pattern'), season: s(fd, 'season'), supplier_id: s(fd, 'supplier_id'), price_supplement: s(fd, 'price_supplement') || 0, meters_in_stock: s(fd, 'meters_in_stock') || undefined, available: fd.get('available') === 'on', active: fd.get('active') === 'on' });
  if (!p.success) return { error: `${t('common.error')} (${p.error.issues.map((i) => i.path.join('.')).join(', ')})` };
  const d = p.data;
  const row = { sku: d.sku, name: ltext(fd, 'name'), composition: d.composition, weight_gsm: d.weight_gsm ?? null, color_name: { fr: d.color_fr ?? '' }, color_hex: d.color_hex || null, texture: d.texture || null, pattern: d.pattern || null, season: d.season || null, supplier_id: d.supplier_id || null, price_supplement: d.price_supplement, available: d.available, active: d.active };
  const id = s(fd, 'id');
  // an archived fabric switched back to active from its page leaves the archive
  const res = id ? await sb.from('fabrics').update(row.active ? { ...row, archived_at: null } : row).eq('id', id).select('id').single() : await sb.from('fabrics').insert(row).select('id').single();
  if (res.error) return err(t, res.error.message);
  const file = fd.get('file');
  if (file instanceof File && file.size && /^image\/(jpeg|png|webp)$/.test(file.type) && file.size < 8_000_000) {
    const path = `fabrics/${res.data.id}/${crypto.randomUUID()}.${file.type.split('/')[1]}`;
    const up = await sb.storage.from('catalog').upload(path, file, { contentType: file.type });
    if (!up.error) await sb.from('fabrics').update({ image_path: path }).eq('id', res.data.id);
  }
  if (d.meters_in_stock != null) await sb.from('fabric_inventory').upsert({ fabric_id: res.data.id, meters_in_stock: d.meters_in_stock });
  revalidatePath(`/${locale}`, 'layout');
  if (!id) redirect(`/${locale}/admin/fabrics/${res.data.id}`);
  return { ok: t('common.saved') };
}
export async function saveSupplier(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  if (!s(fd, 'name')) return { error: t('common.required') };
  const { error } = await sb.from('suppliers').insert({ name: s(fd, 'name'), country: s(fd, 'country') || null, email: s(fd, 'email') || null, phone: s(fd, 'phone') || null });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/fabrics`);
}
export async function saveOptionValue(fd: FormData) {
  const { locale, sb } = await ctx(fd); if (!sb) return;
  const id = s(fd, 'id');
  const row = { price_supplement: Number(s(fd, 'price_supplement').replace(',', '.')) || 0, active: fd.get('active') === 'on', is_default: fd.get('is_default') === 'on' };
  if (id) await sb.from('customization_values').update(row).eq('id', id);
  revalidatePath(`/${locale}/admin/options`);
}
export async function addOptionValue(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const code = s(fd, 'code').toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (!code || !s(fd, 'name_fr')) return { error: t('common.required') };
  const { error } = await sb.from('customization_values').insert({ option_id: s(fd, 'option_id'), code, name: ltext(fd, 'name'), price_supplement: Number(s(fd, 'price_supplement')) || 0, sort: 99 });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/options`);
}
export async function addOption(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const code = s(fd, 'code').toLowerCase().replace(/[^a-z0-9_]/g, '_');
  if (!code || !s(fd, 'name_fr')) return { error: t('common.required') };
  const { error } = await sb.from('customization_options').insert({ code, part: s(fd, 'part'), name: ltext(fd, 'name'), input_type: s(fd, 'input_type') || 'single', required: fd.get('required') === 'on', sort: 200 });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/options`);
}
export async function toggleOption(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.from('customization_options').update({ active: s(fd, 'active') === 'true', price_supplement: Number(s(fd, 'price_supplement')) || 0 }).eq('id', s(fd, 'id'));
  revalidatePath(`/${locale}/admin/options`);
}

// ---------- people ----------
export async function setRole(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const email = s(fd, 'email').toLowerCase();
  const { data: p } = await sb.from('profiles').select('id').ilike('email', email).maybeSingle();
  if (!p) return { error: t('err.not_found') };
  const { error } = await sb.from('profiles').update({ role: s(fd, 'role') }).eq('id', p.id);
  if (error) return err(t, error.message);
  if (s(fd, 'role') !== 'customer') await sb.from('employee_profiles').upsert({ user_id: p.id, job_title: s(fd, 'job_title') || null, active: true });
  return done(t, `/${locale}/admin/employees`);
}
export async function setEmployeeActive(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.from('employee_profiles').upsert({ user_id: s(fd, 'user_id'), active: s(fd, 'active') === 'true' });
  revalidatePath(`/${locale}/admin/employees`);
}
export async function verifyProfile(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.rpc('verify_measurement_profile', { p_profile: s(fd, 'profile_id') });
  revalidatePath(`/${locale}/admin/customers/${s(fd, 'customer_id')}`);
}
export async function updateAppointment(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  const patch: Record<string, string | null> = { status: s(fd, 'status') };
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s(fd, 'starts_at'))) { const st = casablancaToUtc(s(fd, 'starts_at')); patch.starts_at = st.toISOString(); patch.ends_at = new Date(st.getTime() + 3600_000).toISOString(); }
  await sb?.from('appointments').update(patch).eq('id', s(fd, 'id'));
  revalidatePath(`/${locale}/admin/appointments`);
}

/** A datetime-local value typed in the shop's time zone, converted to a real instant. */
function casablancaToUtc(local: string) {
  const guess = new Date(`${local}:00Z`);
  const shown = new Date(`${guess.toLocaleString('sv-SE', { timeZone: 'Africa/Casablanca' }).replace(' ', 'T')}Z`);
  return new Date(guess.getTime() - (shown.getTime() - guess.getTime()));
}

// ---------- settings ----------
export async function saveSettings(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const { data: pm } = await sb.from('settings').select('value').eq('key', 'payment_methods').single();
  const methods = ((pm?.value ?? []) as { code: string; enabled: boolean; online: boolean; requires_configuration?: boolean }[])
    .map((m) => ({ ...m, enabled: m.requires_configuration ? m.enabled && fd.get(`pm_${m.code}`) === 'on' : fd.get(`pm_${m.code}`) === 'on' }));
  const rates = { EUR: typedAmount(s(fd, 'fx_EUR')), USD: typedAmount(s(fd, 'fx_USD')) };
  if (Object.values(rates).some((r) => r && !validRate(r))) return err(t, 'invalid_rate');
  const ups = [
    { key: 'payment_methods', value: methods, is_public: true },
    { key: 'deposit', value: { percent: Math.min(100, Math.max(0, Number(s(fd, 'deposit')) || 0)) }, is_public: true },
    { key: 'delivery_fee', value: { amount: Math.max(0, Number(s(fd, 'delivery_fee')) || 0) }, is_public: true },
    { key: 'contact', value: { email: s(fd, 'c_email'), phone: s(fd, 'c_phone'), whatsapp: s(fd, 'c_whatsapp'), address: s(fd, 'c_address') }, is_public: true },
    { key: 'company', value: { legal_name: s(fd, 'co_name'), address: s(fd, 'co_address'), ice: s(fd, 'co_ice'), if_number: s(fd, 'co_if'), rc: s(fd, 'co_rc'), patente: s(fd, 'co_patente') }, is_public: true },
    { key: 'bank_details', value: { holder: s(fd, 'b_holder'), bank: s(fd, 'b_bank'), iban: s(fd, 'b_iban') }, is_public: true },
    { key: 'fx_rates', value: Object.fromEntries((['EUR', 'USD'] as const).map((c) => [c, rates[c] || null])) as never, is_public: false },
    { key: 'qc_required', value: { enabled: fd.get('qc_required') === 'on' }, is_public: false },
  ];
  // Google review page of each workshop, sent to clients after delivery
  const review: Record<string, string> = {};
  for (const a of ATELIERS) {
    const u = s(fd, `review_${a}`);
    if (u) { try { if (new URL(u).protocol !== 'https:') throw 0; } catch { return err(t, 'invalid_link'); } }
    review[a] = u.slice(0, 500);
  }
  ups.push({ key: 'review_links', value: review as never, is_public: false });
  // address / phone of each workshop, printed on its receipts and shown on the client's tracking page
  const shops: Record<string, { address: string; phone: string; whatsapp: string }> = {};
  for (const a of ATELIERS) shops[a] = { address: s(fd, `at_addr_${a}`).slice(0, 300), phone: s(fd, `at_phone_${a}`).slice(0, 40), whatsapp: s(fd, `at_wa_${a}`).slice(0, 40) };
  ups.push({ key: 'atelier_contacts', value: shops as never, is_public: true });
  const { error } = await sb.from('settings').upsert(ups);
  if (error) return err(t, error.message);
  for (let d = 0; d < 7; d++) {
    const o = s(fd, `h_open_${d}`), c = s(fd, `h_close_${d}`);
    await sb.from('business_hours').update({ opens: o || null, closes: c || null }).eq('weekday', d);
  }
  return done(t, `/${locale}/admin/settings`);
}
export async function saveStatus(fd: FormData) {
  const { locale, sb } = await ctx(fd);
  await sb?.from('order_statuses').update({ notify_customer: fd.get('notify') === 'on', customer_visible: fd.get('visible') === 'on' }).eq('code', s(fd, 'code'));
  revalidatePath(`/${locale}/admin/settings`);
}

// ---------- shop (walk-in) clients ----------
export async function createWalkInClient(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const g = s(fd, 'gender');
  const { data, error } = await sb.rpc('create_walk_in_client', {
    p_full_name: [s(fd, 'first_name'), s(fd, 'last_name')].filter(Boolean).join(' ') || s(fd, 'full_name'), p_phone: s(fd, 'phone') || null, p_email: s(fd, 'email') || null,
    p_gender: g === 'men' || g === 'women' ? g : null, p_notes: s(fd, 'notes') || null,
    p_consent: fd.get('consent') === 'on', p_locale: locale, p_unit: s(fd, 'unit') === 'in' ? 'in' : 'cm',
    p_date: /^\d{4}-\d{2}-\d{2}$/.test(s(fd, 'sheet_date')) ? s(fd, 'sheet_date') : null,
  });
  if (error) return err(t, error.message);
  if (isClientSource(s(fd, 'source'))) await sb.rpc('set_client_source', { p_id: data as string, p_source: s(fd, 'source') });
  const service = isService(s(fd, 'service')) ? s(fd, 'service') : 'costume';
  await sb.rpc('set_client_intake', { p_id: data as string, p_atelier: isAtelier(s(fd, 'atelier')) ? s(fd, 'atelier') : null, p_service: service, p_make: isMake(s(fd, 'make')) ? s(fd, 'make') : null });
  revalidatePath(`/${locale}/admin/customers`);
  // the client chooses the model first; the measurements follow (staff who only measure go straight to them)
  const v = await getViewer();
  redirect(`/${locale}/admin/customers/${data as string}/${service === 'retouche' ? 'retouche' : v && can(v, 'orders.manage') ? 'order' : 'measurements/new'}`);
}
export async function setClientIntake(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const id = s(fd, 'customer_id');
  const { error } = await sb.rpc('set_client_intake', { p_id: id, p_atelier: isAtelier(s(fd, 'atelier')) ? s(fd, 'atelier') : null,
    p_service: isService(s(fd, 'service')) ? s(fd, 'service') : null, p_make: isMake(s(fd, 'make')) ? s(fd, 'make') : null });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/customers/${id}`);
}
export async function setOrderWork(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const id = s(fd, 'order_id');
  const { error } = await sb.rpc('set_order_work', { p_order: id, p_atelier: isAtelier(s(fd, 'atelier')) ? s(fd, 'atelier') : null, p_make: isMake(s(fd, 'make')) ? s(fd, 'make') : null });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/orders/${id}`);
}
export async function setClientSource(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const id = s(fd, 'customer_id'); const src = s(fd, 'source');
  const { error } = await sb.rpc('set_client_source', { p_id: id, p_source: isClientSource(src) ? src : null });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/customers/${id}`);
}
export async function updateClient(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const id = s(fd, 'customer_id');
  const { error } = await sb.rpc('staff_update_client', { p_id: id, p_full_name: s(fd, 'full_name'), p_phone: s(fd, 'phone') || null, p_email: s(fd, 'email') || null,
    p_notes: fd.has('notes') ? s(fd, 'notes') : null });
  if (error) return err(t, error.message);
  const order = s(fd, 'order_id');
  if (/^[0-9a-f-]{36}$/i.test(order)) revalidatePath(`/${locale}/admin/orders/${order}`);
  return done(t, `/${locale}/admin/customers/${id}`);
}
/** Hand-over (pickup / delivery address) and the order note of a saved order. */
export async function updateOrderDetails(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const delivery = s(fd, 'delivery') === 'delivery' ? 'delivery' : 'pickup';
  const { error } = await sb.rpc('staff_update_order_details', { p_order: s(fd, 'order_id'), p_delivery_method: delivery,
    p_address: delivery === 'delivery' ? s(fd, 'address') || null : null, p_city: delivery === 'delivery' ? s(fd, 'city') || null : null, p_notes: s(fd, 'customer_notes') || null });
  return error ? err(t, error.message) : done(t, `/${locale}/admin/orders/${s(fd, 'order_id')}`);
}
export async function createClientMeasurementProfile(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const id = s(fd, 'customer_id');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return err(t, 'not_found');
  const name = s(fd, 'name').slice(0, 80);
  if (!name) return { error: t('common.required') };
  const num = (k: string) => { const v = Number(s(fd, k).replace(',', '.')); return Number.isFinite(v) && v > 0 ? v : null; };
  const fit = ['slim', 'regular', 'relaxed'].includes(s(fd, 'fit')) ? s(fd, 'fit') : null;
  const { data, error } = await sb.from('measurement_profiles').insert({ user_id: id, name, gender: s(fd, 'gender') === 'women' ? 'women' : 'men', height_cm: num('height'), weight_kg: num('weight'), fit_preference: fit, notes: s(fd, 'notes').slice(0, 2000) || null }).select('id').single();
  if (error) return err(t, error.message);
  const then = orderResume(s(fd, 'then'));
  redirect(`/${locale}/admin/customers/${id}/measurements/${data.id}${then ? `?${new URLSearchParams({ then })}` : ''}`);
}
/** "YYYY-MM-DDTHH:mm" typed in the shop (Casablanca wall-clock time) -> ISO instant. */
function casablancaIso(local: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Casablanca', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess)).map((x) => [x.type, x.value]));
  const shown = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
  return new Date(guess - (shown - guess)).toISOString();
}
export async function setOrderSchedule(_: AdminState, fd: FormData): Promise<AdminState> {
  const { locale, t, sb } = await ctx(fd); if (!sb) return err(t);
  const { data: before } = await sb.from('orders').select('fitting_at').eq('id', s(fd, 'order_id')).maybeSingle();
  const fit = casablancaIso(s(fd, 'fitting_at'));
  const { error } = await sb.rpc('set_order_schedule', { p_order: s(fd, 'order_id'), p_fitting_at: fit, p_due_at: casablancaIso(s(fd, 'due_at')) });
  if (error) return err(t, error.message);
  if (fit && (!before?.fitting_at || new Date(before.fitting_at).getTime() !== new Date(fit).getTime())) await notifyOrder(sb, s(fd, 'order_id'), 'fitting', locale);
  revalidatePath(`/${locale}/admin/orders/${s(fd, 'order_id')}`);
  return { ok: t('common.saved') };
}
/** A fabric reference typed at the counter: returns the existing fabric or adds it to the list (completed later). */
export async function ensureFabricRefAction(locale: Locale, sku: string, productId: string): Promise<{ id?: string; sku?: string; error?: string }> {
  const t = makeT((['fr', 'ar', 'en', 'de'].includes(locale) ? locale : 'fr') as Locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  const { data, error } = await sb.rpc('ensure_fabric_ref', { p_sku: String(sku ?? '').slice(0, 60), p_product: /^[0-9a-f-]{36}$/i.test(productId) ? productId : null });
  if (error) return err(t, error.message);
  revalidatePath(`/${locale}/admin/fabrics`);
  return { id: data as string, sku: String(sku).trim().replace(/\s+/g, ' ').toUpperCase() };
}
/** Saves an order with its advance. In euro or dollar both go through one database call, so nothing is half saved. */
async function placeWithAdvance(sb: Sb, service: 'costume' | 'retouche', args: Record<string, unknown>, a: { advance: number; advanceCurrency?: string; advanceRate?: number | null }) {
  const advance = Number.isFinite(a.advance) && a.advance > 0 ? Math.round(a.advance * 100) / 100 : 0;
  if (advance && isForeignCurrency(a.advanceCurrency)) return sb.rpc('staff_place_with_foreign_advance', { p_service: service, p_args: args, p_advance: advance, p_currency: a.advanceCurrency, p_rate: a.advanceRate || null });
  return sb.rpc(service === 'retouche' ? 'staff_place_retouche' : 'staff_place_order', { ...args, p_advance: advance });
}
export async function staffPlaceRetoucheAction(input: { locale: Locale; customerId: string; lines: { label: string; price: number }[]; atelier: string; payment: string; notes: string; delivery: 'pickup' | 'delivery'; address: string; city: string; fittingAt: string; dueAt: string; advance: number; advanceCurrency?: string; advanceRate?: number | null }): Promise<{ error?: string; orderId?: string; waSent?: boolean }> {
  const locale = (['fr', 'ar', 'en', 'de'].includes(input.locale) ? input.locale : 'fr') as Locale;
  const t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  const lines = (input.lines ?? []).slice(0, 20).map((l) => ({ label: String(l.label ?? '').slice(0, 200), price: Number.isFinite(l.price) && l.price > 0 ? Math.round(l.price * 100) / 100 : 0 }));
  const args = { p_customer: input.customerId, p_lines: lines, p_payment_method: input.payment, p_notes: input.notes.slice(0, 2000) || null, p_locale: locale,
    p_delivery_method: input.delivery === 'delivery' ? 'delivery' : 'pickup', p_delivery_address: input.address.slice(0, 300) || null, p_delivery_city: input.city.slice(0, 80) || null,
    p_fitting_at: casablancaIso(input.fittingAt), p_due_at: casablancaIso(input.dueAt),
    p_atelier: isAtelier(input.atelier) ? input.atelier : null };
  const { data, error } = await placeWithAdvance(sb, 'retouche', args, input);
  if (error) return err(t, error.message);
  const orderId = (data as { order_id: string }).order_id;
  revalidatePath(`/${locale}/admin/customers/${input.customerId}`);
  const wa = await notifyOrder(sb, orderId, 'receipt', locale);
  return { orderId, waSent: wa.sent };
}
export async function staffPlaceOrderAction(input: { locale: Locale; customerId: string; item: { product_id: string; fabric_id: string; selections: unknown; quantity: number; measurement_profile_id: string; agreed_price?: number | null; catalogue?: string | null }; payment: string; notes: string; delivery: 'pickup' | 'delivery'; address: string; city: string; fittingAt: string; dueAt: string; advance: number; advanceCurrency?: string; advanceRate?: number | null; atelier?: string; make?: string; clientFabric?: { description: string; meters: number | null } | null; group?: string }): Promise<{ error?: string; orderId?: string; waSent?: boolean; noNumber?: boolean }> {
  const locale = (['fr', 'ar', 'en', 'de'].includes(input.locale) ? input.locale : 'fr') as Locale;
  const t = makeT(locale);
  const sb = await supabaseServer(); if (!sb) return { error: t('common.notConfigured') };
  // no catalogue price in the shop: every piece needs the price agreed with the client
  const ready = await agreedPriceReady(sb);
  if (agreedPrice(input.item.agreed_price) !== null && !ready) return { error: t('common.error') };
  if (ready && agreedPrice(input.item.agreed_price) === null) return { error: t('err.price_required') };
  const { catalogue, ...item } = input.item;
  if (catalogue && !(await catalogueReady(sb))) return { error: t('cat.notReady') };
  const args = { p_customer: input.customerId, p_items: [{ ...item, agreed_price: agreedPrice(input.item.agreed_price) }], p_payment_method: input.payment, p_notes: input.notes.slice(0, 2000) || null, p_locale: locale,
    p_delivery_method: input.delivery === 'delivery' ? 'delivery' : 'pickup', p_delivery_address: input.address.slice(0, 300) || null, p_delivery_city: input.city.slice(0, 80) || null,
    p_fitting_at: casablancaIso(input.fittingAt), p_due_at: casablancaIso(input.dueAt) };
  const { data, error } = await placeWithAdvance(sb, 'costume', args, input);
  if (error) return { error: await orderErrorMessage(sb, locale, error.message) };
  const orderId = (data as { order_id: string }).order_id;
  const group = (input.group ?? '').trim().slice(0, 80);
  if (group) await sb.rpc('set_order_group', { p_order: orderId, p_label: group });
  if (isAtelier(input.atelier) || isMake(input.make)) await sb.rpc('set_order_work', { p_order: orderId, p_atelier: isAtelier(input.atelier) ? input.atelier : null, p_make: isMake(input.make) ? input.make : null });
  // fabric brought by the client: its description and length become the line's fabric (receipt, sheet, exports)
  const cf = input.clientFabric;
  if (cf && cf.description.trim()) {
    const m = typeof cf.meters === 'number' && cf.meters > 0 && cf.meters <= 99 ? Math.round(cf.meters * 100) / 100 : null;
    await sb.rpc('set_client_fabric', { p_order: orderId, p_description: cf.description.trim().slice(0, 200), p_meters: m });
  }
  // before the receipt is sent: the model's photo is on it
  let noNumber = false;
  if (catalogue) {
    const { data: line } = await sb.from('order_items').select('id').eq('order_id', orderId).limit(1).maybeSingle();
    noNumber = !line || Boolean((await setCatalogueModel(sb, line.id as string, catalogue)).error);
  }
  revalidatePath(`/${locale}/admin/customers/${input.customerId}`);
  const wa = await notifyOrder(sb, orderId, 'receipt', locale);
  return { orderId, waSent: wa.sent, noNumber };
}
