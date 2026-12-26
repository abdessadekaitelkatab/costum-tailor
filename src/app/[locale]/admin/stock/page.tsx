import Link from 'next/link';
import { formatDate, formatMoney, isAtelier, lt, type LText, type StockKind, type SupplyCategory, type SupplyUnit } from '@ct/shared';
import { i18n } from '@/lib/i18n';
import { can, requirePermission } from '@/lib/auth';
import { supabaseServer } from '@/lib/supabase/server';
import { AdminHeader } from '@/components/admin-bits';
import { Icon } from '@/components/lux-icons';
import { MovementForm, SupplyForm } from '@/components/stock-forms';
import { NavForm } from '@/components/lux-ui';

type Fab = { id: string; sku: string; name: LText; composition: string; is_client?: boolean; inventory: { meters_in_stock: number; reorder_level: number; cost_per_meter: number | null } | { meters_in_stock: number; reorder_level: number; cost_per_meter: number | null }[] | null };
type Sup = { id: string; name: string; category: string; unit: string; quantity: number; reorder_level: number; unit_cost: number | null; active: boolean; supplier: { name: string } | null };
type Mv = { id: string; kind: string; qty: number; unit_cost: number | null; atelier: string | null; note: string | null; created_at: string; fabric: { sku: string } | null; supply: { name: string; unit: string } | null; order: { id: string; order_number: string } | null; by: { full_name: string | null } | null };
const TABS = ['fabrics', 'supplies', 'moves'] as const;

/** Stock: fabric by the metre, supplies, and every movement (purchases, use for orders, counts). */
export default async function Stock({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string; q?: string }> }) {
  const { locale, t } = await i18n(params);
  const sp = await searchParams;
  const v = await requirePermission(locale, 'catalog.manage');
  const sb = (await supabaseServer())!;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? '') ? sp.tab as (typeof TABS)[number] : 'fabrics';
  const term = (sp.q ?? '').trim().slice(0, 60);
  const [{ data: fabs }, { data: sups }, { data: suppliers }, { data: me }] = await Promise.all([
    sb.from('fabrics').select('id,sku,name,composition,is_client,inventory:fabric_inventory(meters_in_stock,reorder_level,cost_per_meter)').eq('active', true).order('sku').limit(2000),
    sb.from('supplies').select('id,name,category,unit,quantity,reorder_level,unit_cost,active,supplier:suppliers(name)').order('name'),
    sb.from('suppliers').select('id,name').order('name'),
    sb.from('profiles').select('atelier').eq('id', v.id).maybeSingle(),
  ]);
  const atelier = isAtelier((me as { atelier?: string } | null)?.atelier) ? (me as { atelier: string }).atelier : 'casablanca';
  const inv = (f: Fab) => (Array.isArray(f.inventory) ? f.inventory[0] : f.inventory) ?? { meters_in_stock: 0, reorder_level: 0, cost_per_meter: null };
  const fabrics = ((fabs ?? []) as unknown as Fab[]).filter((f) => !f.is_client);
  const supplies = (sups ?? []) as unknown as Sup[];
  const lowF = fabrics.filter((f) => { const i = inv(f); return i.reorder_level > 0 && i.meters_in_stock <= i.reorder_level; });
  const lowS = supplies.filter((s) => s.active && s.reorder_level > 0 && s.quantity <= s.reorder_level);
  const money = (n: number) => formatMoney(n, locale);
  const qty = (n: number) => Number(n).toLocaleString(locale === 'ar' ? 'ar-MA' : locale === 'de' ? 'de-DE' : 'fr-FR', { maximumFractionDigits: 2 });
  const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const shownF = (term ? fabrics.filter((f) => norm(`${f.sku} ${lt(f.name, locale)} ${f.composition}`).includes(norm(term))) : fabrics)
    .sort((a, b) => Number(lowF.includes(b)) - Number(lowF.includes(a)) || inv(b).meters_in_stock - inv(a).meters_in_stock);
  const value = fabrics.reduce((a, f) => a + inv(f).meters_in_stock * (inv(f).cost_per_meter ?? 0), 0) + supplies.reduce((a, s) => a + s.quantity * (s.unit_cost ?? 0), 0);
  const unit = (u: string) => t(`stock.unit_${u as SupplyUnit}`);
  let moves: Mv[] = [];
  if (tab === 'moves') {
    const { data } = await sb.from('stock_movements').select('id,kind,qty,unit_cost,atelier,note,created_at,fabric:fabrics(sku),supply:supplies(name,unit),order:orders(id,order_number),by:profiles!stock_movements_created_by_fkey(full_name)').order('created_at', { ascending: false }).limit(300);
    moves = (data ?? []) as unknown as Mv[];
  }
  const tabHref = (k: string) => `?${new URLSearchParams(k === 'fabrics' ? {} : { tab: k })}`;
  return (
    <div>
      <AdminHeader eyebrow={t('admin.title')} title={t('stock.title')} image="/models/atelier-tailor.webp" lead={t('stock.lead')}>
        <a className="btn btn-sm border border-ivory/30 text-ivory hover:border-gold" href={`/api/admin/export?${new URLSearchParams({ kind: 'stock', locale })}`}>{t('stock.export')}</a>
      </AdminHeader>
      <div className="grid gap-3 sm:grid-cols-3 mb-6">
        <div className="card p-5"><p className="text-sm text-stone">{t('stock.fabrics')}</p><p className="num font-light text-3xl mt-1">{qty(fabrics.reduce((a, f) => a + inv(f).meters_in_stock, 0))} m</p></div>
        <div className={`card p-5 ${lowF.length + lowS.length ? '!border-danger/50' : ''}`}><p className="text-sm text-stone">{t('stock.low')}</p><p className={`num font-light text-3xl mt-1 ${lowF.length + lowS.length ? 'text-danger' : ''}`}>{lowF.length + lowS.length}</p></div>
        <div className="card p-5"><p className="text-sm text-stone">{t('stock.value')}</p><p className="num font-light text-3xl mt-1">{money(value)}</p></div>
      </div>
      <nav className="flex items-center gap-1 rounded-full border border-line bg-white p-1 text-sm w-fit mb-5">
        {TABS.map((k) => <Link key={k} href={tabHref(k)} aria-current={tab === k ? 'page' : undefined} className={`px-4 py-1.5 rounded-full transition ${tab === k ? 'bg-ink text-ivory' : 'hover:text-gold-dark'}`}>{t(`stock.${k}`)}</Link>)}
      </nav>

      {tab === 'fabrics' && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className="card overflow-hidden">
            <NavForm className="p-4 border-b hairline"><input type="hidden" name="tab" value="fabrics" />
              <div className="relative"><Icon name="search" size={17} className="absolute start-3.5 top-1/2 -translate-y-1/2 text-stone pointer-events-none" />
                <input name="q" type="search" defaultValue={term} placeholder={t('stock.refPh')} className="field !min-h-11 !ps-10" aria-label={t('common.search')} /></div></NavForm>
            <table className="table table-fixed">
              <thead><tr><th>{t('stock.ref')}</th><th className="w-[7.5rem] !text-end">{t('stock.inStock')}</th><th className="hidden md:table-cell w-[7.5rem] !text-end">{t('stock.reorder')}</th><th className="hidden lg:table-cell w-[8rem] !text-end">{t('stock.cost')}</th><th className="hidden sm:table-cell w-[8.5rem] !text-end">{t('stock.value')}</th></tr></thead>
              <tbody>{shownF.slice(0, 300).map((f) => { const i = inv(f); const low = lowF.includes(f); return (
                <tr key={f.id}>
                  <td data-label={t('stock.ref')} className="min-w-0"><Link href={`/${locale}/admin/fabrics/${f.id}`} className="link-u font-medium tracking-[0.04em]" dir="ltr">{f.sku}</Link><span className="block text-xs text-stone truncate">{lt(f.name, locale)}{f.composition ? ` · ${f.composition}` : ''}</span></td>
                  <td data-label={t('stock.inStock')} className={`num ${low ? 'text-danger font-medium' : i.meters_in_stock < 0 ? 'text-danger' : ''}`}>{qty(i.meters_in_stock)} m{low && <span className="block text-[11px]">{t('stock.low')}</span>}</td>
                  <td className="hidden md:table-cell num text-stone">{i.reorder_level ? `${qty(i.reorder_level)} m` : '—'}</td>
                  <td className="hidden lg:table-cell num text-stone">{i.cost_per_meter != null ? money(i.cost_per_meter) : '—'}</td>
                  <td className="hidden sm:table-cell num">{i.cost_per_meter != null ? money(i.meters_in_stock * i.cost_per_meter) : '—'}</td>
                </tr>); })}</tbody>
            </table>
          </section>
          <section className="card p-6 self-start"><h2 className="font-serif text-2xl mb-4">{t('stock.move')}</h2>
            <MovementForm locale={locale} mode="fabric" refs={fabrics.map((f) => f.sku)} supplies={[]} suppliers={suppliers ?? []} atelier={atelier} canPay={can(v, 'payments.manage')} /></section>
        </div>
      )}

      {tab === 'supplies' && (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <section className="card overflow-hidden">
            {supplies.length === 0 ? <p className="p-6 text-sm text-stone">{t('stock.noSupplies')}</p> : (
              <table className="table table-fixed">
                <thead><tr><th>{t('stock.item')}</th><th className="hidden md:table-cell w-[9rem]">{t('stock.category')}</th><th className="w-[8rem] !text-end">{t('stock.inStock')}</th><th className="hidden sm:table-cell w-[7.5rem] !text-end">{t('stock.reorder')}</th><th className="hidden lg:table-cell w-[8rem] !text-end">{t('stock.cost')}</th></tr></thead>
                <tbody>{supplies.map((s) => { const low = lowS.includes(s); return (
                  <tr key={s.id} className={s.active ? '' : 'opacity-50'}>
                    <td data-label={t('stock.item')} className="min-w-0"><span className="block font-medium truncate">{s.name}</span>{s.supplier && <span className="block text-xs text-stone truncate">{s.supplier.name}</span>}</td>
                    <td className="hidden md:table-cell text-stone">{t(`stock.cat_${s.category as SupplyCategory}`)}</td>
                    <td data-label={t('stock.inStock')} className={`num ${low ? 'text-danger font-medium' : ''}`}>{qty(s.quantity)} {unit(s.unit)}{low && <span className="block text-[11px]">{t('stock.low')}</span>}</td>
                    <td className="hidden sm:table-cell num text-stone">{s.reorder_level ? qty(s.reorder_level) : '—'}</td>
                    <td className="hidden lg:table-cell num text-stone">{s.unit_cost != null ? money(s.unit_cost) : '—'}</td>
                  </tr>); })}</tbody>
              </table>
            )}
          </section>
          <div className="space-y-6 self-start">
            {supplies.length > 0 && <section className="card p-6"><h2 className="font-serif text-2xl mb-4">{t('stock.move')}</h2>
              <MovementForm locale={locale} mode="supply" refs={[]} supplies={supplies.filter((s) => s.active).map((s) => ({ id: s.id, name: `${s.name} (${unit(s.unit)})`, unit: s.unit }))} suppliers={suppliers ?? []} atelier={atelier} canPay={can(v, 'payments.manage')} /></section>}
            <section className="card p-6"><h2 className="font-serif text-2xl mb-4">{t('stock.addSupply')}</h2><SupplyForm locale={locale} suppliers={suppliers ?? []} /></section>
          </div>
        </div>
      )}

      {tab === 'moves' && (
        <section className="card overflow-hidden">
          {moves.length === 0 ? <p className="p-6 text-sm text-stone">{t('stock.none')}</p> : (
            <table className="table table-fixed">
              <thead><tr><th className="w-[8.5rem]">{t('stock.date')}</th><th>{t('stock.item')}</th><th className="w-[11rem]">{t('stock.kind')}</th><th className="w-[7.5rem] !text-end">{t('stock.qty')}</th><th className="hidden lg:table-cell w-[9rem]">{t('stock.order')}</th><th className="hidden md:table-cell w-[9rem]">{t('stock.by')}</th></tr></thead>
              <tbody>{moves.map((m) => (
                <tr key={m.id}>
                  <td data-label={t('stock.date')} className="whitespace-nowrap text-xs">{formatDate(m.created_at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' })}</td>
                  <td data-label={t('stock.item')} className="min-w-0"><span className="block truncate font-medium" dir={m.fabric ? 'ltr' : undefined}>{m.fabric?.sku ?? m.supply?.name}</span>{m.note && <span className="block text-xs text-stone truncate">{m.note}</span>}</td>
                  <td data-label={t('stock.kind')} className="text-sm">{t(`stock.kind_${m.kind as StockKind}`)}{m.atelier && isAtelier(m.atelier) && <span className="block text-xs text-stone">{t(`work.${m.atelier}`)}</span>}</td>
                  <td data-label={t('stock.qty')} className={`num ${m.qty < 0 ? 'text-danger' : 'text-ok'}`}>{m.qty > 0 ? '+' : ''}{qty(m.qty)} {m.fabric ? 'm' : unit(m.supply?.unit ?? 'piece')}</td>
                  <td className="hidden lg:table-cell">{m.order ? <Link className="link-u" dir="ltr" href={`/${locale}/admin/orders/${m.order.id}`}>{m.order.order_number}</Link> : '—'}</td>
                  <td className="hidden md:table-cell text-sm text-stone truncate">{m.by?.full_name ?? '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}
