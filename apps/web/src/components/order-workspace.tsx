import { snapshotDual, groupByMeasure, formatDate, formatMoney, lt, receiptFileName, shopDay, type Locale, type LText, type MeasurementDefinition, type OrderStatus } from '@ct/shared';
import { Icon } from './lux-icons';
import { makeT } from '@ct/shared';
import type { Sb } from '@/lib/supabase/server';
import type { Viewer } from '@/lib/auth';
import { can } from '@/lib/auth';
import { ReceiptShare } from '@/components/receipt-share';
import { ReceiptAfterOrder } from '@/components/receipt-after-order';
import { SendToClient } from '@/components/send-to-client';
import { assignPieces } from '@/lib/actions/pay';
import { ItemDetails, loadOrderItems, RetoucheLines, Timeline, WorkTags } from './order-parts';
import { ATELIERS, MAKES } from '@ct/shared';
import { ActionForm } from './forms';
import { H, StatusBadge } from './admin-bits';
import { addProductionNote, issueInvoice, recordPayment, reviewMeasurements, saveOrderNotes, setOrderSchedule, setOrderWork, transitionOrder, updateAlteration, updateOrderDetails, updateTask } from '@/lib/actions/admin';
import { HandoverFields, RetoucheEdit } from './order-edit';
import { AdvanceEdit } from './advance-edit';
import { Received } from './pay-amount';
import { PaymentAmountFields } from './record-payment-fields';
import { getFxRates } from '@/lib/catalog';
import { SITE_URL } from '@/lib/supabase/env';
import { ClientAccountCard } from './client-account-card';
import { ClientEditForm } from './client-edit';
import { PiecePrice, RemovePieceButton } from './order-pieces';
import { QcCard, StockUseCard, TransferCard, type TransferRow, type UsedRow } from './order-extras';
import { PhotoPanel } from './photos';
import { loadPhotos } from '@/lib/photos';
import { CLIENT_FABRIC_SKU } from '@ct/shared';
import { setOrderGroup } from '@/lib/actions/order-pieces';
import { TryOnCard } from './try-on-card';
import { waNumber } from '@/lib/phone';
import { whatsappConfigured } from '@/lib/whatsapp';
import { agreedPriceReady } from '@/lib/price-ready';

type Area = 'admin' | 'workshop';
const ALT = ['requested', 'accepted', 'in_progress', 'done', 'rejected'] as const;
const TASK = ['todo', 'in_progress', 'blocked', 'done'] as const;

/** Everything staff can see and do on one order. Every action is re-checked in the database (RLS + RPC permission checks). */
export async function OrderWorkspace({ sb, orderId, viewer, locale, area, fresh = false, waSent = false, added = false, edited = null, noNumber = false }: { sb: Sb; orderId: string; viewer: Viewer; locale: Locale; area: Area; fresh?: boolean; waSent?: boolean; added?: boolean; edited?: string | null; noNumber?: boolean }) {
  const t = makeT(locale);
  const { data: o } = await sb.from('orders').select('*, customer:profiles!orders_customer_id_fkey(id,full_name,email,phone,is_walk_in)').eq('id', orderId).maybeSingle();
  if (!o) return null;
  const seeMoney = can(viewer, 'payments.view') || can(viewer, 'payments.manage');
  const [items, { data: statuses }, { data: history }, { data: next }, { data: tasks }, { data: staff }, { data: notes }, { data: alterations }, { data: defs }, pay, inv] = await Promise.all([
    loadOrderItems(sb, o.id),
    sb.from('order_statuses').select('*').order('sort'),
    sb.from('production_status_history').select('id,from_status,to_status,note,created_at').eq('order_id', o.id).order('created_at'),
    sb.rpc('allowed_transitions', { p_order: o.id }),
    sb.from('production_tasks').select('id,status,due_date,stage,assigned_to,pieces,assignee:profiles!production_tasks_assigned_to_fkey(full_name)').eq('order_id', o.id).order('created_at'),
    can(viewer, 'orders.assign') ? sb.rpc('list_workshop_staff') : Promise.resolve({ data: [] }),
    sb.from('production_notes').select('id,kind,body,created_at,author:profiles!production_notes_author_id_fkey(full_name)').eq('order_id', o.id).order('created_at', { ascending: false }),
    sb.from('alterations').select('*').eq('order_id', o.id).order('created_at'),
    sb.from('measurement_definitions').select('*'),
    seeMoney ? sb.from('payments').select('*').eq('order_id', o.id).order('created_at') : Promise.resolve({ data: [] }),
    seeMoney ? sb.from('invoices').select('id,invoice_number,issued_at').eq('order_id', o.id) : Promise.resolve({ data: [] }),
  ]);
  const orderPieces = o.service === 'retouche' ? ['retouche'] : [...new Set(items.flatMap((it) => (it.product_snapshot as { parts?: string[] }).parts ?? []))];
  // the other orders of the same group (wedding party, family...): same label, any client
  type GroupRow = { id: string; order_number: string; status: string; total: number; amount_paid: number; amount_refunded: number; customer: { full_name: string | null } | null };
  const groupLabel = (o.group_label as string | null | undefined) ?? null;
  const { data: groupData } = groupLabel
    ? await sb.from('orders').select('id,order_number,status,total,amount_paid,amount_refunded,customer:profiles!orders_customer_id_fkey(full_name)').eq('group_label', groupLabel).order('created_at').limit(100)
    : { data: [] };
  const groupRows = (groupData ?? []) as unknown as GroupRow[];
  // Lot 5: quality check, transfers between workshops, stock used, photos (each read alone: missing data never blocks the page)
  const [qcRes, trRes, usedRes, supRes, photos] = await Promise.all([
    sb.from('order_qc').select('checks,passed,note,checked_at,checker:profiles!order_qc_checked_by_fkey(full_name)').eq('order_id', o.id).maybeSingle(),
    sb.from('order_transfers').select('id,from_atelier,to_atelier,note,sent_at,received_at').eq('order_id', o.id).order('sent_at', { ascending: false }),
    sb.from('stock_movements').select('id,kind,qty,created_at,note,fabric:fabrics(sku),supply:supplies(name,unit)').eq('order_id', o.id).order('created_at', { ascending: false }),
    sb.from('supplies').select('id,name,unit').eq('active', true).order('name'),
    o.customer_id ? loadPhotos(sb, { orderId: o.id }) : Promise.resolve([]),
  ]);
  const qcRow = qcRes.data as unknown as { checks: string[]; passed: boolean; note: string | null; checked_at: string; checker: { full_name: string | null } | null } | null;
  const qc = qcRow ? { ...qcRow, by: qcRow.checker?.full_name ?? null } : null;
  const fabricRefs = [...new Set(items.map((it) => (it.fabric_snapshot as { sku?: string }).sku).filter((x): x is string => !!x && x !== CLIENT_FABRIC_SKU))];
  const staffStock = area === 'workshop' || can(viewer, 'orders.manage') || can(viewer, 'catalog.manage');
  const invoiced = (inv.data ?? []).length > 0;
  const priceReady = area === 'admin' && can(viewer, 'orders.manage') ? await agreedPriceReady(sb) : false;
  const piecesOpen = o.service !== 'retouche' && !['ready', 'shipped', 'delivered', 'cancelled'].includes(o.status);
  const editPieces = area === 'admin' && can(viewer, 'orders.manage') && piecesOpen;
  const { data: fitting } = await sb.from('appointments').select('starts_at').eq('order_id', o.id).eq('kind', 'fitting').in('status', ['booked', 'confirmed']).gte('starts_at', new Date().toISOString()).order('starts_at').limit(1).maybeSingle();
  const st = (statuses ?? []) as OrderStatus[];
  const dl = (defs ?? []) as MeasurementDefinition[];
  const rates = area === 'admin' && can(viewer, 'payments.manage') ? await getFxRates() : {};
  const net = o.amount_paid - o.amount_refunded;
  const canReview = can(viewer, 'measurements.manage') || area === 'workshop';
  const ctx = <><H locale={locale} /><input type="hidden" name="order_id" value={o.id} /><input type="hidden" name="area" value={area} /></>;
  const nm = (code: string) => lt(dl.find((d) => d.code === code)?.name, locale) || code;
  const customer = o.customer as { id: string; full_name: string | null; email: string | null; phone: string | null; is_walk_in: boolean | null } | null;
  const closed = ['delivered', 'cancelled'].includes(o.status);
  const canEdit = area === 'admin' && can(viewer, 'orders.manage') && !closed;
  const waAuto = whatsappConfigured();
  // the prepared receipt PDF is made again when any of these change
  const receiptVersion = [o.updated_at, o.status, o.total, o.amount_paid, o.amount_refunded, o.fitting_at, o.due_at, items.length].join('|');

  return (
    <div>
      {fresh && area === 'admin' && (
        <div className="bg-ink text-ivory rounded-[10px] p-5 md:p-6 mb-8 flex flex-wrap items-center justify-between gap-4" role="status">
          <div><p className="font-serif text-2xl">{t('shop.orderSaved')}</p><p className="text-sm text-ivory/70 mt-1">{t('shop.orderSavedLead')}</p>{waSent && <p className="text-sm text-[#7BE0A0] mt-1">{t('shop.waReceiptAutoSent')}</p>}</div>
          <div className="flex flex-wrap items-start gap-2">
            <a href={`/api/orders/${o.id}/receipt?locale=${locale === 'en' || locale === 'de' ? locale : 'fr'}`} target="_blank" rel="noopener" className="btn btn-sm btn-gold">{t('shop.printReceipt')}</a>
            {customer && <ReceiptShare dark locale={locale} orderId={o.id} order={o.order_number} name={(customer.full_name ?? '').split(' ')[0]} fileName={receiptFileName(customer.full_name, o.order_number)} wa={waNumber(customer.phone)} waAuto={waAuto} version={receiptVersion} />}
            {customer && <SendToClient dark locale={locale} orderId={o.id} />}
          </div>
          {customer && <div className="basis-full"><ClientAccountCard locale={locale} orderId={o.id} wa={waNumber(customer.phone)} name={(customer.full_name ?? '').split(' ')[0]} order={o.order_number}
            receiptUrl={`${SITE_URL}/api/receipt/${o.receipt_token}`} loginUrl={`${SITE_URL}/${locale}/login`} hasEmail={Boolean(customer.email)} /></div>}
        </div>
      )}
      {fresh && area === 'admin' && customer && !waSent && can(viewer, 'orders.manage') && (
        <ReceiptAfterOrder locale={locale} orderId={o.id} order={o.order_number} name={(customer.full_name ?? '').split(' ')[0]} fullName={customer.full_name ?? '—'} phone={customer.phone} fileName={receiptFileName(customer.full_name, o.order_number)}
          wa={waNumber(customer.phone)} waAuto={waAuto} version={receiptVersion} paid={seeMoney && net > 0 ? formatMoney(net, locale) : null} balance={seeMoney ? formatMoney(Math.max(0, o.total - net), locale) : null} />
      )}
      {noNumber && area === 'admin' && <p className="card !border-danger text-danger px-5 py-4 mb-6 text-sm" role="alert">{t('cat.savedNoNumber')}</p>}
      {added && area === 'admin' && <p className="bg-ink text-ivory rounded-[10px] px-5 py-4 mb-6 text-sm" role="status">{t('piece.added')}</p>}
      {edited && area === 'admin' && <p className="bg-ink text-ivory rounded-[10px] px-5 py-4 mb-6 text-sm" role="status">{t('edit.saved')}{edited === 'updated' && <span className="block text-gold-soft mt-1">{t('edit.measuresUpdated')}</span>}</p>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{area === 'admin' ? t('admin.orders') : t('workshop.title')}</p>
          <h1 className="h-display text-4xl sm:text-5xl mt-1" dir="ltr">{o.order_number}</h1>
          <p className="text-stone mt-2 text-sm">{t('admin.placed')} {formatDate(o.created_at, locale)}{o.estimated_completion && ` · ${t('account.estimated')}: ${formatDate(o.estimated_completion, locale)}`}</p>
          <WorkTags order={o} locale={locale} className="mt-3" />
          {(groupLabel || items.length > 1) && <p className="mt-2 flex flex-wrap gap-2 text-xs">
            {items.length > 1 && <span className="badge">{t('piece.count', { n: items.length })}</span>}
            {groupLabel && (area === 'admin'
              ? <a className="badge !border-gold !text-gold-dark hover:!bg-gold/10" href={`/${locale}/admin/orders?${new URLSearchParams({ g: groupLabel })}`}>{t('piece.group')} · {groupLabel}</a>
              : <span className="badge !border-gold !text-gold-dark">{t('piece.group')} · {groupLabel}</span>)}
          </p>}
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <StatusBadge code={o.status} statuses={st} locale={locale} />
          {area === 'admin' && <a href={`/api/orders/${o.id}/receipt?locale=${locale === 'en' || locale === 'de' ? locale : 'fr'}`} target="_blank" rel="noopener" className="btn btn-primary btn-sm">{t('shop.receipt')}</a>}
          <a href={`/api/orders/${o.id}/sheet?locale=${locale}`} target="_blank" rel="noopener" className="btn btn-ghost btn-sm">{t('admin.techSheet')}</a>
          <a href={`/api/orders/${o.id}/labels`} target="_blank" rel="noopener" className="btn btn-ghost btn-sm" title={t('qr.lead')}>{t('qr.labels')}</a>
        </div>
      </div>

      <div className="grid xl:grid-cols-[minmax(0,1fr)_340px] gap-8 mt-8">
        <div className="space-y-6 min-w-0">
          {o.service === 'retouche' && <RetoucheLines lines={(o.retouche_lines ?? []) as { label: string; price: number }[]} locale={locale} showPrices={seeMoney} />}
          {o.service === 'retouche' && canEdit && seeMoney && !invoiced && (
            <details className="card p-5"><summary className="cursor-pointer font-medium inline-flex items-center gap-2"><Icon name="edit" size={16} className="text-gold-dark" />{t('edit.retouche')}</summary>
              <RetoucheEdit locale={locale} orderId={o.id} lines={(o.retouche_lines ?? []) as { label: string; price: number }[]} />
            </details>
          )}
          {items.map((it) => (
            <div key={it.id} className="space-y-3">
              <ItemDetails item={it} locale={locale} defs={dl} priceSlot={area === 'admin' && seeMoney && o.service !== 'retouche' ? (
                <PiecePrice locale={locale} orderId={o.id} itemId={it.id} unitPrice={Number(it.unit_price)} quantity={it.quantity}
                  catalogue={it.price_breakdown?.computed_unit_price != null ? Number(it.price_breakdown.computed_unit_price) : null} manual={Boolean(it.price_breakdown?.manual)}
                  editable={priceReady && can(viewer, 'orders.manage') && !['delivered', 'cancelled'].includes(o.status) && !invoiced} />) : null}
                editSlot={canEdit && o.service !== 'retouche' && customer && !invoiced && (it.product_snapshot as { slug?: string }).slug ? (
                  <a className="btn btn-ghost btn-sm mt-3" href={`/${locale}/admin/customers/${customer.id}/order/${(it.product_snapshot as { slug: string }).slug}?edit=${it.id}`}>
                    <Icon name="edit" size={15} />{t('edit.piece')}</a>) : null} />
              {editPieces && items.length > 1 && <div className="flex justify-end -mt-1"><RemovePieceButton locale={locale} orderId={o.id} itemId={it.id} name={lt((it.product_snapshot as { name?: LText }).name, locale)} /></div>}
              {it.snapshot && canReview && (
                <details className="card p-5" open={it.snapshot.status !== 'approved'}>
                  <summary className="cursor-pointer font-medium">{t('admin.measurementsReview')} · <span className="text-stone">{it.snapshot.profile_name}</span></summary>
                  <p className="text-xs text-stone mt-2">{t('admin.unitNote')}{it.snapshot.height_cm ? ` · ${t('measure.height')}: ${it.snapshot.height_cm}` : ''}{it.snapshot.fit_preference ? ` · ${t('measure.fit')}: ${it.snapshot.fit_preference}` : ''}</p>
                  <ActionForm action={reviewMeasurements} submit={t('common.save')} pendingLabel={t('common.saving')} className="mt-4" draft={{ id: `review:${it.snapshot.id}`, label: t('admin.measurementsReview'), detail: o.order_number }}>
                    {ctx}<input type="hidden" name="snapshot_id" value={it.snapshot.id} />
                    {groupByMeasure(Object.entries(it.snapshot.values_cm).sort(([a], [b]) => dl.findIndex((d) => d.code === a) - dl.findIndex((d) => d.code === b)), ([k]) => k).map(({ group, items: rows }) => (
                    <div key={group} className="mb-4">
                    <p className="label !mb-2">{t(`measure.group_${group}`)}</p>
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,12rem),1fr))] gap-3">
                      {rows.map(([k]) => { const { orig, fixed } = snapshotDual(it.snapshot!, k, 'cm'); return (
                        <label key={k} className="text-sm">
                          <span className="flex justify-between text-stone"><span>{nm(k)}</span><span className="num" dir="ltr">{orig} cm</span></span>
                          <input name={`fix_${k}`} inputMode="decimal" defaultValue={fixed ?? ''} placeholder={orig} className="field !min-h-10 mt-1" dir="ltr" />
                        </label>
                      ); })}
                    </div>
                    </div>
                    ))}
                    <div className="grid sm:grid-cols-[200px_1fr] gap-3 mt-4">
                      <select name="status" defaultValue={it.snapshot.status === 'approved' ? 'approved' : 'needs_review'} className="field" aria-label={t('common.status')}>
                        <option value="approved">{t('admin.approve')}</option><option value="needs_review">{t('admin.needsReview')}</option>
                      </select>
                      <input name="note" maxLength={1000} defaultValue={it.snapshot.review_note ?? ''} placeholder={t('common.notes')} className="field" />
                    </div>
                  </ActionForm>
                </details>
              )}
            </div>
          ))}
          {editPieces && customer && (
            <a href={`/${locale}/admin/customers/${customer.id}/order?add=${o.id}`} className="group flex items-center justify-between gap-4 rounded-[10px] border border-dashed border-gold/60 bg-white/60 p-5 hover:border-gold hover:bg-white transition">
              <span><span className="font-serif text-xl block">+ {t('piece.add')}</span><span className="text-sm text-stone block mt-1">{t('piece.addLead')}</span></span>
              <span className="btn btn-ghost btn-sm shrink-0 group-hover:border-gold" aria-hidden>→</span>
            </a>
          )}

          {staffStock && o.service !== 'retouche' && <StockUseCard locale={locale} ctx={ctx} used={(usedRes.data ?? []) as unknown as UsedRow[]} fabricRefs={fabricRefs} supplies={(supRes.data ?? []) as { id: string; name: string; unit: string }[]} />}

          <section className="card p-6">
            <h2 className="font-serif text-2xl">{t('workshop.notes')}</h2>
            <ActionForm action={addProductionNote} submit={t('workshop.addNote')} pendingLabel={t('common.saving')} className="mt-4" resetOnOk draft={{ id: `note:${o.id}`, label: t('workshop.notes'), detail: o.order_number }}>
              {ctx}
              <div className="grid sm:grid-cols-[220px_1fr] gap-3">
                <select name="kind" className="field" aria-label={t('admin.kind')}>
                  <option value="note">{t('workshop.addNote')}</option><option value="issue">{t('workshop.reportIssue')}</option>
                  <option value="measurement_issue">{t('workshop.measurementIssue')}</option><option value="fitting_result">{t('workshop.fittingResult')}</option>
                </select>
                <textarea name="body" required maxLength={4000} rows={2} className="field" aria-label={t('common.notes')} />
              </div>
              <label className="flex items-center gap-2 text-sm mt-3"><input type="checkbox" name="as_alteration" /> {t('workshop.requestAlteration')}</label>
            </ActionForm>
            {notes?.length ? (
              <ul className="mt-6 space-y-3 text-sm">{(notes as unknown as { id: string; kind: string; body: string; created_at: string; author: { full_name: string | null } | null }[]).map((n) => (
                <li key={n.id} className="border-b hairline pb-3">
                  <p className="text-xs text-stone"><span className={`badge me-2 ${n.kind !== 'note' ? '!border-gold !text-gold-dark' : ''}`}>{n.kind === 'note' ? t('common.notes') : n.kind === 'issue' ? t('workshop.reportIssue') : n.kind === 'measurement_issue' ? t('workshop.measurementIssue') : t('workshop.fittingResult')}</span>{n.author?.full_name} · {formatDate(n.created_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
                  <p className="mt-1 whitespace-pre-line">{n.body}</p>
                </li>
              ))}</ul>
            ) : null}
          </section>

          <section className="card p-6">
            <h2 className="font-serif text-2xl">{t('admin.alterations')}</h2>
            {alterations?.length ? (
              <ul className="mt-4 space-y-4">{alterations.map((a) => (
                <li key={a.id} className="border-b hairline pb-4 text-sm">
                  <p><span className="badge me-2">{t(`admin.alt_${a.status}` as 'admin.alt_done')}</span><span className="text-stone text-xs">{a.source} · {formatDate(a.created_at, locale)}</span></p>
                  <p className="mt-1 whitespace-pre-line">{a.description}</p>
                  <form action={updateAlteration} className="grid sm:grid-cols-[170px_1fr_auto] gap-2 mt-3">
                    {ctx}<input type="hidden" name="id" value={a.id} />
                    <select name="status" defaultValue={a.status} className="field !min-h-10" aria-label={t('common.status')}>{ALT.map((s) => <option key={s} value={s}>{t(`admin.alt_${s}`)}</option>)}</select>
                    <input name="response" defaultValue={a.response ?? ''} maxLength={2000} placeholder={t('admin.response')} className="field !min-h-10" />
                    <button className="btn btn-ghost btn-sm">{t('common.save')}</button>
                  </form>
                </li>
              ))}</ul>
            ) : <p className="text-sm text-stone mt-2">{t('admin.noAlterations')}</p>}
          </section>

          <section className="card p-6">
            <h2 className="font-serif text-2xl">{t('admin.history')}</h2>
            <ol className="mt-4 space-y-2 text-sm">{(history ?? []).map((h) => (
              <li key={h.id} className="flex flex-wrap gap-2 border-b hairline pb-2"><span className="text-stone text-xs w-36">{formatDate(h.created_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                <span>{h.from_status ? `${lt(st.find((s) => s.code === h.from_status)?.name, locale)} → ` : ''}<strong className="font-medium">{lt(st.find((s) => s.code === h.to_status)?.name, locale)}</strong></span>{h.note && <span className="text-stone">· {h.note}</span>}</li>
            ))}</ol>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="card p-5">
            <h2 className="label">{t('admin.changeStatus')}</h2>
            {(next ?? []).length ? (
              <ActionForm action={transitionOrder} submit={t('common.confirm')} pendingLabel={t('common.saving')}>
                {ctx}
                <select name="to" required className="field" aria-label={t('admin.changeStatus')}>{(next as { code: string; name: LText }[]).map((n) => <option key={n.code} value={n.code}>{lt(n.name, locale)}</option>)}</select>
                <input name="note" maxLength={500} placeholder={t('common.notes')} className="field mt-2" />
              </ActionForm>
            ) : <p className="text-sm text-stone">—</p>}
          </section>

          {o.status !== 'cancelled' && <QcCard locale={locale} ctx={ctx} service={o.service} qc={qc} />}
          <section><h2 className="label">{t('status.timeline')}</h2><Timeline status={o.status} statuses={st} history={history ?? []} locale={locale} advance={o.status !== 'cancelled' ? { orderId: o.id, area } : undefined} /></section>

          {customer && (
            <section className="card p-5 text-sm space-y-1">
              <h2 className="label">{t('admin.customer')}</h2>
              <p className="font-medium">{customer.full_name ?? '—'}</p>
              {area === 'admin' && <><p dir="ltr" className="text-start">{customer.email}</p>{customer.phone && <p dir="ltr" className="text-start">{customer.phone}</p>}
                {can(viewer, 'customers.view') && <a className="link-u text-gold-dark" href={`/${locale}/admin/customers/${customer.id}`}>{t('common.view')} →</a>}</>}
              <p className="text-stone pt-2">{o.delivery_method === 'delivery' && o.delivery_address ? [o.delivery_address.recipient, o.delivery_address.line1, o.delivery_address.city].filter(Boolean).join(', ') : t('checkout.pickup')}</p>
              {o.customer_notes && <p className="pt-2"><span className="text-stone">{t('admin.customerNotes')}:</span> {o.customer_notes}</p>}
              {area === 'admin' && (can(viewer, 'orders.manage') || can(viewer, 'measurements.manage')) && (
                <details className="border-t hairline mt-3 pt-3"><summary className="cursor-pointer text-gold-dark link-u w-fit">{t('edit.client')}</summary>
                  <ClientEditForm locale={locale} customer={customer} orderId={o.id} idPrefix="oc" />
                </details>
              )}
            </section>
          )}
          {canEdit && (
            <section className="card p-5 text-sm">
              <h2 className="label">{t('edit.handover')}</h2>
              <ActionForm action={updateOrderDetails} submit={t('common.save')} pendingLabel={t('common.saving')}>
                {ctx}
                <HandoverFields locale={locale} method={o.delivery_method} address={o.delivery_address?.line1 ?? ''} city={o.delivery_address?.city ?? ''} />
                <label className="label mt-3" htmlFor="ho-notes">{t('edit.orderNote')}</label>
                <textarea id="ho-notes" name="customer_notes" rows={2} maxLength={2000} defaultValue={o.customer_notes ?? ''} className="field" />
              </ActionForm>
            </section>
          )}
          {area === 'admin' && customer && can(viewer, 'customers.view') && <TryOnCard locale={locale} orderId={o.id} customerId={customer.id} canCreate={can(viewer, 'orders.manage')} />}
          {area === 'admin' && can(viewer, 'orders.manage') && (
            <section className="card p-5 text-sm">
              <h2 className="label">{t('work.orderWork')}</h2>
              <ActionForm action={setOrderWork} submit={t('common.save')} pendingLabel={t('common.saving')}>
                {ctx}
                <div className={`grid gap-2 ${o.service === 'retouche' ? '' : 'grid-cols-2'}`}>
                  <select name="atelier" defaultValue={o.atelier ?? ''} className="field !min-h-10" aria-label={t('work.atelier')}><option value="">{t('work.noAtelier')}</option>{ATELIERS.map((a) => <option key={a} value={a}>{t(`work.${a}`)}</option>)}</select>
                  {o.service !== 'retouche' && <select name="make" defaultValue={o.make ?? ''} className="field !min-h-10" aria-label={t('work.make')}><option value="">{t('work.make')}</option>{MAKES.map((m) => <option key={m} value={m}>{t(`work.${m}`)}</option>)}</select>}
                </div>
              </ActionForm>
            </section>
          )}
          {area === 'admin' && (can(viewer, 'orders.manage') || groupLabel) && (
            <section className="card p-5 text-sm">
              <h2 className="label">{t('piece.groupTitle')}</h2>
              {can(viewer, 'orders.manage') ? (
                <ActionForm action={setOrderGroup} submit={t('common.save')} pendingLabel={t('common.saving')}>
                  {ctx}
                  <input name="group" maxLength={80} defaultValue={groupLabel ?? ''} placeholder={t('piece.groupPh')} className="field !min-h-10" aria-label={t('piece.groupTitle')} aria-describedby="grp-h" />
                  <p id="grp-h" className="text-xs text-stone mt-1.5">{t('piece.groupLead')}</p>
                </ActionForm>
              ) : <p className="font-medium">{groupLabel}</p>}
              {groupLabel && (
                <div className="border-t hairline mt-4 pt-3">
                  <p className="text-xs text-stone mb-2">{t('piece.groupOthers')}</p>
                  {groupRows.length > 1 ? <ul className="space-y-1.5">{groupRows.filter((g) => g.id !== o.id).map((g) => (
                    <li key={g.id} className="flex justify-between gap-3"><a className="link-u truncate" href={`/${locale}/admin/orders/${g.id}`}>{g.customer?.full_name ?? '—'}</a><span className="text-stone shrink-0 text-xs" dir="ltr">{g.order_number}</span></li>
                  ))}</ul> : <p className="text-stone">{t('piece.groupNone')}</p>}
                  {seeMoney && groupRows.length > 1 && (() => {
                    const total = groupRows.reduce((a, g) => a + Number(g.total), 0);
                    const rest = groupRows.reduce((a, g) => a + Math.max(0, Number(g.total) - (Number(g.amount_paid) - Number(g.amount_refunded))), 0);
                    return <div className="border-t hairline mt-3 pt-2 space-y-1">
                      <p className="flex justify-between"><span>{t('piece.groupTotal')} · {t('piece.groupOrders', { n: groupRows.length })}</span><span className="num">{formatMoney(total, locale)}</span></p>
                      <p className="flex justify-between"><span>{t('piece.groupRest')}</span><span className={`num ${rest > 0 ? 'text-danger' : 'text-ok'}`}>{formatMoney(rest, locale)}</span></p>
                    </div>;
                  })()}
                  <a className="link-u text-gold-dark text-xs mt-3 inline-block" href={`/${locale}/admin/orders?${new URLSearchParams({ g: groupLabel })}`}>{t('piece.groupAll')} →</a>
                </div>
              )}
            </section>
          )}
          <TransferCard locale={locale} ctx={ctx} atelier={o.atelier ?? null} production={(o.production_atelier as string | null | undefined) ?? null}
            transfers={(trRes.data ?? []) as TransferRow[]} canSend={(can(viewer, 'orders.manage') || can(viewer, 'orders.assign')) && !['delivered', 'cancelled'].includes(o.status)} />
          {o.customer_id && <PhotoPanel locale={locale} customerId={o.customer_id} orderId={o.id} area={area} photos={photos} defaultKind={o.status === 'ready' ? 'finished' : 'fitting'} viewerId={viewer.id} canDeleteAll={can(viewer, 'orders.manage')} />}
          <section className="card p-5 text-sm space-y-1">
            <h2 className="label">{t('shop.schedule')}</h2>
            <p className="flex justify-between gap-3"><span className="text-stone">{t('shop.fittingAt')}</span><span>{o.fitting_at ? formatDate(o.fitting_at, locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }) : '—'}</span></p>
            <p className="flex justify-between gap-3"><span className="text-stone">{t('shop.dueAt')}</span><span>{o.due_at ? formatDate(o.due_at, locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }) : o.estimated_completion ? formatDate(o.estimated_completion, locale) : '—'}</span></p>
            {area === 'admin' && can(viewer, 'orders.manage') && (
              <ActionForm action={setOrderSchedule} submit={t('shop.saveSchedule')} pendingLabel={t('common.saving')} className="border-t hairline pt-3 mt-2">
                {ctx}
                <label className="label" htmlFor="sch-fit">{t('shop.fittingAt')}</label><input id="sch-fit" type="datetime-local" name="fitting_at" defaultValue={localInput(o.fitting_at)} className="field" />
                <label className="label mt-2" htmlFor="sch-due">{t('shop.dueAt')}</label><input id="sch-due" type="datetime-local" name="due_at" defaultValue={localInput(o.due_at)} className="field" />
              </ActionForm>
            )}
          </section>
          {customer && area === 'admin' && <WhatsAppPanel status={o.status} statusName={lt(st.find((x) => x.code === o.status)?.name, locale)} orderId={o.id} locale={locale} phone={customer.phone} name={(customer.full_name ?? '').split(' ')[0]} order={o.order_number}
            balance={formatMoney(Math.max(0, Number(o.total) - (Number(o.amount_paid) - Number(o.amount_refunded))), locale)} delivery={o.delivery_method === 'delivery'}
            fittingAt={o.fitting_at ?? fitting?.starts_at ?? null} receiptUrl={`${SITE_URL}/api/receipt/${o.receipt_token}`} waAuto={waAuto} version={receiptVersion} fileName={receiptFileName(customer.full_name, o.order_number)} />}

          <section className="card p-5 text-sm">
            <h2 className="label">{t('admin.tasks')}</h2>
            {(tasks ?? []).length ? <ul className="space-y-3">{(tasks as unknown as { id: string; status: string; due_date: string | null; assigned_to: string | null; pieces: string[] | null; assignee: { full_name: string | null } | null }[]).map((k) => (
              <li key={k.id}>
                <p>{k.assignee?.full_name ?? t('admin.unassigned')}{k.due_date && <span className="text-stone"> · {t('workshop.deadline')} {formatDate(k.due_date, locale)}</span>}</p>
                <p className="text-xs text-gold-dark">{k.pieces ? k.pieces.map((p) => t(`paie.piece_${p}` as 'paie.piece_jacket')).join(' · ') : t('paie.allPieces')}</p>
                {(k.assigned_to === viewer.id || can(viewer, 'orders.assign')) ? (
                  <form action={updateTask} className="flex gap-2 mt-1">{ctx}<input type="hidden" name="task_id" value={k.id} />
                    <select name="status" defaultValue={k.status} className="field !min-h-9 text-sm" aria-label={t('workshop.taskStatus')}>{TASK.map((s) => <option key={s} value={s}>{t(`workshop.${s}`)}</option>)}</select>
                    <button className="btn btn-ghost btn-sm">{t('common.save')}</button></form>
                ) : <span className="badge">{t(`workshop.${k.status as 'todo'}`)}</span>}
              </li>
            ))}</ul> : <p className="text-stone">{t('admin.unassigned')}</p>}
            {can(viewer, 'orders.assign') && (staff ?? []).length > 0 && (
              <ActionForm action={assignPieces} submit={t('admin.assign')} pendingLabel={t('common.saving')} className="mt-4 border-t hairline pt-4">
                {ctx}
                <select name="tailor" required className="field" aria-label={t('admin.assign')}>{(staff as { id: string; full_name: string | null; role: string }[]).map((p) => <option key={p.id} value={p.id}>{p.full_name ?? p.id.slice(0, 8)} · {p.role}</option>)}</select>
                <fieldset className="mt-3"><legend className="label">{t('paie.assignPieces')}</legend>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {orderPieces.map((p) => <label key={p} className="flex items-center gap-2"><input type="checkbox" name="pieces" value={p} className="accent-[#B69A6A] w-4 h-4" />{t(`paie.piece_${p}` as 'paie.piece_jacket')}</label>)}
                  </div>
                  <p className="text-xs text-stone mt-1.5">{t('paie.assignHint')}</p>
                </fieldset>
                <label className="label mt-2" htmlFor="due">{t('workshop.deadline')}</label><input id="due" type="date" name="due" className="field" />
              </ActionForm>
            )}
          </section>

          {seeMoney && (
            <section className="card p-5 text-sm space-y-2">
              <h2 className="label">{t('account.payments')}</h2>
              <div className="flex justify-between"><span>{t('common.total')}</span><span className="num">{formatMoney(o.total, locale)}</span></div>
              <div className="flex justify-between"><span>{t('export.deposit')}</span><span className="num">{formatMoney(o.deposit_required, locale)}</span></div>
              <div className="flex justify-between"><span>{t('account.paid')}</span><span className="num">{formatMoney(net, locale)}</span></div>
              <div className="flex justify-between font-medium border-t hairline pt-2"><span>{t('account.remaining')}</span><span className="num">{formatMoney(Math.max(0, o.total - net), locale)}</span></div>
              <p className="text-xs text-stone">{t('checkout.payment')}: {t(`payment.${o.payment_method}` as 'payment.in_store')}</p>
              {(pay.data ?? []).map((p) => <p key={p.id} className="flex justify-between gap-3 text-xs border-t hairline pt-1"><span>{formatDate(p.created_at, locale)} · {t(`admin.${p.kind === 'balance' ? 'balancePay' : p.kind}` as 'admin.deposit')} · {t(`payment.${p.method}` as 'payment.cash')}{p.provider_reference ? ` · ${p.provider_reference}` : ''}</span><span className="num text-end shrink-0">{p.kind === 'refund' ? '−' : ''}{formatMoney(p.amount, locale)}<Received p={p} /></span></p>)}
              {can(viewer, 'payments.manage') && area === 'admin' && (
                <>
                  <AdvanceEdit locale={locale} orderId={o.id} today={shopDay()} defaultMethod={o.payment_method} rates={rates} due={Math.max(0, o.total - net)}
                    rows={(pay.data ?? []).filter(isAdvance).map((p) => ({ id: p.id, amount: Number(p.amount), method: p.method, day: shopDay(new Date(p.created_at)), received_currency: p.received_currency, received_amount: p.received_amount, fx_rate: p.fx_rate }))} />
                  <ActionForm action={recordPayment} submit={t('admin.recordPayment')} pendingLabel={t('common.saving')} className="border-t hairline pt-3" resetOnOk>
                    {ctx}
                    <div className="grid grid-cols-2 gap-2">
                      <select name="kind" className="field" aria-label={t('admin.kind')}><option value="deposit">{t('admin.deposit')}</option><option value="balance">{t('admin.balancePay')}</option><option value="full">{t('admin.full')}</option><option value="refund">{t('admin.refund')}</option></select>
                      <select name="method" className="field" aria-label={t('admin.method')}>{['cash', 'card_terminal', 'bank_transfer', 'cheque', 'cash_on_delivery'].map((m) => <option key={m} value={m}>{t(`payment.${m}` as 'payment.cash')}</option>)}</select>
                    </div>
                    <div className="mt-2"><PaymentAmountFields locale={locale} rates={rates} label={t('admin.amount')} /></div>
                    <input name="reference" maxLength={100} placeholder={t('admin.reference')} className="field mt-2" />
                  </ActionForm>
                  <div className="border-t hairline pt-3 space-y-2">
                    {(inv.data ?? []).map((i) => <a key={i.id} href={`/api/invoices/${i.id}`} target="_blank" rel="noopener" className="btn btn-ghost btn-sm w-full">{t('account.invoice')} {i.invoice_number}</a>)}
                    {(inv.data ?? []).length === 0 && o.status !== 'cancelled' && <form action={issueInvoice}>{ctx}<button className="btn btn-ghost btn-sm w-full">{t('admin.issueInvoice')}</button></form>}
                  </div>
                </>
              )}
            </section>
          )}

          {area === 'admin' && can(viewer, 'orders.manage') && (
            <section className="card p-5">
              <ActionForm action={saveOrderNotes} submit={t('common.save')} pendingLabel={t('common.saving')} draft={{ id: `order-notes:${o.id}`, label: t('admin.internalNotes'), detail: o.order_number }}>
                {ctx}
                <label className="label" htmlFor="ec">{t('account.estimated')}</label><input id="ec" type="date" name="estimated_completion" defaultValue={o.estimated_completion ?? ''} className="field" />
                <label className="label mt-3" htmlFor="in">{t('admin.internalNotes')}</label><textarea id="in" name="internal_notes" rows={4} maxLength={4000} defaultValue={o.internal_notes ?? ''} className="field" />
              </ActionForm>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Payments staff may correct: taken by hand, not a refund, not the automatic "rest paid on delivery" line (same rule in staff_save_advance). */
const isAdvance = (p: { kind: string; status: string; provider: string | null; note: string | null }) =>
  p.kind !== 'refund' && p.status === 'succeeded' && p.provider === 'manual' && p.note !== 'Reste payé à la livraison';

/** Moroccan numbers: 06/07 12 34 56 78 or +212 6... -> 2126...; other international numbers kept as typed. */
/** ISO instant -> "YYYY-MM-DDTHH:mm" in Casablanca time, for datetime-local inputs. */
function localInput(iso: string | null): string | undefined {
  if (!iso) return undefined;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Casablanca', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

function WhatsAppPanel({ status, statusName, orderId, locale, phone, name, order, balance, delivery, fittingAt, receiptUrl, waAuto, version, fileName }: { status: string; statusName: string; orderId: string; locale: Locale; phone: string | null; name: string; order: string; balance: string; delivery: boolean; fittingAt: string | null; receiptUrl: string; waAuto: boolean; version: string; fileName: string }) {
  const t = makeT(locale);
  const n = waNumber(phone);
  const date = fittingAt ? formatDate(fittingAt, locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' }) : '';
  // the receipt is not in this list: it goes as a PDF file (ReceiptShare), not as a text with a link
  const msgs: [string, string][] = [
    [t('shop.waFitting'), fittingAt ? t('shop.waFittingMsg', { name, order, date }) : t('shop.waFittingNoDate', { name, order })],
    [t('shop.waReady'), t(delivery ? 'shop.waReadyDeliveryMsg' : 'shop.waReadyMsg', { name, order, balance })],
    ...(delivery ? [[t('shop.waDelivery'), t('shop.waDeliveryMsg', { name, order })] as [string, string]] : []),
    [t('shop.waDelivered'), t('shop.waDeliveredMsg', { name, order })],
  ];
  // The message that fits the order's current step, offered first ("send now").
  const nowIdx = status === 'fitting' ? 0 : status === 'ready' ? 1 : status === 'shipped' ? (delivery ? 2 : 1) : status === 'delivered' ? msgs.length - 1 : -1;
  const now = nowIdx >= 0 ? msgs[nowIdx] : null;
  return (
    <section className="card p-5 text-sm">
      <h2 className="label">{t('shop.whatsapp')}</h2>
      <div className="flex flex-wrap gap-3 items-start mb-3"><ReceiptShare locale={locale} orderId={orderId} order={order} name={name} fileName={fileName} wa={n} waAuto={waAuto} version={version} /><SendToClient locale={locale} orderId={orderId} /></div>
      {now && n && <div className="bg-[#25D366]/10 border border-[#25D366]/50 p-3 mb-3">
        <p className="text-xs">{t('shop.waNow', { step: statusName })}</p>
        <a className="btn btn-sm mt-2 bg-[#25D366] text-ink border-[#25D366]" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${n}?text=${encodeURIComponent(now[1])}`}>{now[0]} →</a>
        <p className="text-xs text-stone mt-2">{t('shop.waNowAccount')}</p>
      </div>}
      {n ? <div className="flex flex-wrap gap-2">{msgs.map(([label, text]) => <a key={label} className="btn btn-ghost btn-sm" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${n}?text=${encodeURIComponent(text)}`}>{label}</a>)}</div>
        : <p className="text-stone">{t('shop.waNoPhone')}</p>}
      <details className="mt-3 text-xs text-stone"><summary className="cursor-pointer">{t('shop.receiptLink')}</summary>
        <a className="link-u break-all mt-1 inline-block" dir="ltr" href={receiptUrl} target="_blank" rel="noopener noreferrer">{receiptUrl}</a>
      </details>
    </section>
  );
}
