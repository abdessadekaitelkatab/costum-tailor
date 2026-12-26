'use client';
/** The offline screen: orders, clients and measurements from the copy kept on the device, a new order typed
 *  without internet (kept in a queue), and the list of orders waiting to be sent. No server call is needed to show it. */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ATELIERS, displayDual, formatDate, formatMoney, groupByMeasure, lt, makeT, parseDual, type Locale, type LText, type TKey } from '@ct/shared';
import { announce, CHANGED, getSnapshot, listQueue, putQueued, removeQueued } from '@/lib/offline/db';
import { isOnline, newId, refreshSnapshot, syncQueue } from '@/lib/offline/sync';
import type { OfflineClient, OfflineOrder, QueuedOrder, Snapshot } from '@/lib/offline/types';
import { DEVICE_SCOPE, useDraft } from '@/lib/drafts';
import { DraftList, DraftNotice } from './drafts';
import { Icon } from './lux-icons';
import { emptyPay, PayAmount, payIncomplete, payInput } from './pay-amount';

type Tab = 'orders' | 'clients' | 'new' | 'queue';
type T = ReturnType<typeof makeT>;
const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const digits = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '');

export function OfflineApp({ locale }: { locale: Locale }) {
  const t = makeT(locale);
  const [snap, setSnap] = useState<Snapshot | null | undefined>(undefined);
  const [queue, setQueue] = useState<QueuedOrder[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('orders');
  const [open, setOpen] = useState<{ kind: 'order' | 'client'; id: string } | null>(null);
  const [newFor, setNewFor] = useState<string | undefined>();

  const load = useCallback(async () => { setSnap((await getSnapshot()) ?? null); setQueue(await listQueue()); }, []);
  const syncNow = useCallback(async (force = true) => {
    if (!isOnline()) return;
    setBusy(true);
    await syncQueue();
    await refreshSnapshot(force);
    setBusy(false);
    void load();
  }, [load]);

  useEffect(() => {
    setOnline(isOnline());
    void load().then(() => syncNow(false));
    const up = () => { setOnline(true); void syncNow(false); };
    const down = () => setOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down); window.addEventListener(CHANGED, load);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); window.removeEventListener(CHANGED, load); };
  }, [load, syncNow]);

  // Shown in place of another page because the connection dropped: go back to that page by itself once the server
  // answers. Never after the person touched this screen (they may be reading or typing an order), nor when they
  // opened the offline screen themselves.
  useEffect(() => {
    if (/^\/[a-z]{2}\/offline\/?$/.test(location.pathname)) return;
    let stop = false;
    const touched = () => { stop = true; };
    const events = ['pointerdown', 'keydown'] as const;
    events.forEach((e) => window.addEventListener(e, touched));
    const timer = setInterval(async () => {
      if (stop || !isOnline() || document.visibilityState !== 'visible') return;
      try {
        const r = await fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout?.(4000) });
        if (r.ok && !stop) { stop = true; location.reload(); }
      } catch { /* still no connection: try again */ }
    }, 5000);
    return () => { stop = true; clearInterval(timer); events.forEach((e) => window.removeEventListener(e, touched)); };
  }, []);

  const clients = useMemo(() => new Map((snap?.clients ?? []).map((c) => [c.id, c])), [snap]);
  const waiting = queue.filter((q) => q.state !== 'done').length;
  const go = (x: Tab) => { setTab(x); setOpen(null); if (x !== 'new') setNewFor(undefined); window.scrollTo({ top: 0 }); };

  return (
    <div className="min-h-dvh bg-ivory">
      <header className="bg-ink text-ivory">
        <div className="container-x py-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <img src="/brand/logo.webp" alt="COSTUM TAILOR" className="h-12 w-auto" />
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-2xl sm:text-3xl leading-tight">{t('offline.title')}</h1>
            <p className="text-ivory/60 text-xs mt-1">
              {snap ? t('offline.updatedAt', { when: formatDate(snap.at, locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : ''}
              {snap?.userName ? ` · ${snap.userName}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs border ${online ? 'border-gold/60 text-gold' : 'border-danger bg-danger/20 text-ivory'}`}>
              <span className={`h-2 w-2 rounded-full ${online ? 'bg-gold' : 'bg-danger'}`} aria-hidden />{online ? t('offline.online') : t('offline.offline')}
            </span>
            {online && <button type="button" className="btn btn-sm btn-ghost !text-ivory !border-ivory/40" disabled={busy} onClick={() => void syncNow(true)}>{busy ? t('offline.syncing') : t('offline.refresh')}</button>}
            {online && <a href={`/${locale}/admin`} className="btn btn-sm btn-gold">{t('offline.backToApp')}</a>}
          </div>
        </div>
      </header>

      <div className="container-x py-6">
        {!online && <p className="mb-5 text-sm border-s-2 border-danger ps-3">{t('offline.noNetLead')}</p>}
        {snap === null && <div className="card p-6 text-sm">{t('offline.never')}</div>}

        <nav className="chip-row mb-6" aria-label={t('offline.title')}>
          {([['orders', t('offline.tabOrders'), 'orders'], ['clients', t('offline.tabClients'), 'customers'], ...(snap?.can.manage ? [['new', t('offline.tabNew'), 'plus']] : []), ['queue', `${t('offline.tabQueue')}${waiting ? ` (${waiting})` : ''}`, 'clock']] as [Tab, string, string][]).map(([k, label, icon]) => (
            <button key={k} type="button" onClick={() => go(k)} aria-current={tab === k ? 'page' : undefined}
              className={`chip !h-10 !px-4 !text-sm ${tab === k ? '!bg-ink !text-ivory !border-ink' : ''}`}><Icon name={icon} size={16} />{label}</button>
          ))}
        </nav>

        {snap?.can.manage && tab !== 'new' && !open && <DraftList locale={locale} scope={DEVICE_SCOPE} onOpen={(d) => { const id = d.id.split(':')[1]; go('new'); setNewFor(id === 'new' ? undefined : id); }} />}
        {snap && tab === 'orders' && (open?.kind === 'order'
          ? <OrderDetail t={t} locale={locale} snap={snap} order={snap.orders.find((o) => o.id === open.id)} client={clients.get(snap.orders.find((o) => o.id === open.id)?.customer_id ?? '')} onBack={() => setOpen(null)} onClient={(id) => { setTab('clients'); setOpen({ kind: 'client', id }); }} />
          : <OrdersList t={t} locale={locale} snap={snap} clients={clients} queue={queue} onOpen={(id) => setOpen({ kind: 'order', id })} onQueue={() => go('queue')} />)}
        {snap && tab === 'clients' && (open?.kind === 'client'
          ? <ClientDetail t={t} locale={locale} snap={snap} client={clients.get(open.id)} onBack={() => setOpen(null)} onOrder={(id) => { setTab('orders'); setOpen({ kind: 'order', id }); }} onNew={snap.can.manage ? (id) => { setNewFor(id); setTab('new'); setOpen(null); } : undefined} />
          : <ClientsList t={t} snap={snap} onOpen={(id) => setOpen({ kind: 'client', id })} />)}
        {snap && tab === 'new' && <NewOrder key={newFor ?? 'new'} t={t} locale={locale} snap={snap} clientId={newFor} online={online} onSaved={() => { void load(); go('queue'); if (isOnline()) void syncNow(false); }} />}
        {tab === 'queue' && <QueueList t={t} locale={locale} queue={queue} online={online} busy={busy} onSync={() => void syncNow(false)} onChange={load} />}

        <p className="mt-12 text-xs text-stone max-w-2xl">{t('offline.limits')} {t('offline.privacy')}</p>
      </div>
    </div>
  );
}

/* ---------------- orders ---------------- */
function money(locale: Locale, n: number) { return formatMoney(n, locale); }
function when(locale: Locale, iso: string | null, time = true) {
  return iso ? formatDate(iso, locale, time ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Casablanca' } : { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}
const statusName = (snap: Snapshot, code: string, locale: Locale) => lt(snap.statuses.find((s) => s.code === code)?.name, locale) || code;
const productName = (p: LText | string | null, locale: Locale) => (typeof p === 'string' ? p : lt(p, locale)) || '—';

function OrdersList({ t, locale, snap, clients, queue, onOpen, onQueue }: { t: T; locale: Locale; snap: Snapshot; clients: Map<string, OfflineClient>; queue: QueuedOrder[]; onOpen: (id: string) => void; onQueue: () => void }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const n = norm(q), d = digits(q);
    return snap.orders.filter((o) => all || !['delivered', 'cancelled'].includes(o.status)).filter((o) => {
      if (!n) return true;
      const c = clients.get(o.customer_id);
      return norm(o.order_number).includes(n) || norm(c?.full_name).includes(n) || (d.length >= 3 && digits(c?.phone).includes(d));
    }).slice(0, 300);
  }, [snap, clients, q, all]);
  const unsent = queue.filter((x) => x.state !== 'done');
  if (!snap.can.orders) return <p className="text-sm text-stone">{t('offline.noResult')}</p>;
  return (
    <div>
      <div className="flex flex-wrap gap-3 items-center mb-4">
        <input className="field flex-1 min-w-[14rem]" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('offline.searchOrders')} aria-label={t('offline.searchOrders')} />
        <div className="flex gap-2">
          <button type="button" className={`chip !h-10 ${!all ? '!bg-ink !text-ivory !border-ink' : ''}`} onClick={() => setAll(false)}>{t('offline.openOnly')}</button>
          <button type="button" className={`chip !h-10 ${all ? '!bg-ink !text-ivory !border-ink' : ''}`} onClick={() => setAll(true)}>{t('offline.all')}</button>
        </div>
      </div>
      {unsent.length > 0 && (
        <button type="button" onClick={onQueue} className="w-full text-start card !shadow-none p-4 mb-3 border-gold/60 flex items-center gap-3">
          <Icon name="clock" size={18} className="text-gold-dark" /><span className="text-sm">{t('offline.waiting', { n: unsent.length })}</span>
        </button>
      )}
      {rows.length === 0 ? <p className="text-sm text-stone py-6">{t('offline.noResult')}</p> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((o) => {
            const c = clients.get(o.customer_id), rest = Math.max(0, o.total - o.paid);
            return (
              <li key={o.id}>
                <button type="button" onClick={() => onOpen(o.id)} className="w-full text-start card !shadow-none p-4 hover:border-gold transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{c?.full_name ?? '—'}</p>
                      <p className="text-xs text-stone mt-0.5" dir="ltr">{o.order_number}{o.atelier ? ` · ${t(`work.${o.atelier}` as TKey)}` : ''}</p>
                    </div>
                    <span className="badge shrink-0">{statusName(snap, o.status, locale)}</span>
                  </div>
                  <p className="text-sm mt-2 truncate">{o.service === 'retouche' ? t('work.retouche') : o.items.map((i) => productName(i.product, locale)).join(' · ')}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone mt-2">
                    {o.fitting_at && <span>{t('offline.fitting')} {when(locale, o.fitting_at)}</span>}
                    {(o.due_at || o.estimated_completion) && <span>{t('offline.due')} {o.due_at ? when(locale, o.due_at) : when(locale, o.estimated_completion, false)}</span>}
                    <span className="ms-auto num">{money(locale, o.total)}{rest > 0 ? ` · ${t('offline.rest')} ${money(locale, rest)}` : ''}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Back({ t, onBack }: { t: T; onBack: () => void }) {
  return <button type="button" className="btn btn-sm btn-ghost mb-4" onClick={onBack}><span className="rtl:rotate-180 inline-block">←</span> {t('common.back')}</button>;
}

function OrderDetail({ t, locale, snap, order: o, client: c, onBack, onClient }: { t: T; locale: Locale; snap: Snapshot; order?: OfflineOrder; client?: OfflineClient; onBack: () => void; onClient: (id: string) => void }) {
  if (!o) return <div><Back t={t} onBack={onBack} /><p className="text-sm text-stone">{t('offline.noResult')}</p></div>;
  const rest = Math.max(0, o.total - o.paid);
  return (
    <div className="max-w-3xl">
      <Back t={t} onBack={onBack} />
      <div className="card !shadow-none p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="eyebrow" dir="ltr">{o.order_number}</p>
            <h2 className="font-serif text-3xl mt-1">{c?.full_name ?? '—'}</h2>
            {c?.phone && <p className="text-sm mt-1" dir="ltr"><a className="link-u" href={`tel:${c.phone}`}>{c.phone}</a></p>}
          </div>
          <span className="badge">{statusName(snap, o.status, locale)}</span>
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 text-sm">
          <div><dt className="label">{t('work.atelier')}</dt><dd>{o.atelier ? t(`work.${o.atelier}` as TKey) : '—'}</dd></div>
          <div><dt className="label">{t('work.service')}</dt><dd>{o.service ? t(`work.${o.service === 'retouche' ? 'retouche' : 'costumeShort'}` as TKey) : '—'}{o.make ? ` · ${t(`work.${o.make}` as TKey)}` : ''}</dd></div>
          <div><dt className="label">{t('offline.fitting')}</dt><dd>{when(locale, o.fitting_at)}</dd></div>
          <div><dt className="label">{t('offline.due')}</dt><dd>{o.due_at ? when(locale, o.due_at) : when(locale, o.estimated_completion, false)}</dd></div>
        </dl>
        <table className="table mt-6"><tbody>
          {o.service === 'retouche' && (o.retouche_lines ?? []).map((l, i) => <tr key={i}><td>{l.label}</td><td className="num text-end">{money(locale, l.price)}</td></tr>)}
          {o.service !== 'retouche' && o.items.map((i, k) => <tr key={k}><td>{productName(i.product, locale)}{i.fabric ? <span className="text-stone"> · {i.fabric}</span> : null}{i.quantity > 1 ? ` × ${i.quantity}` : ''}</td><td className="num text-end">{money(locale, i.line_total)}</td></tr>)}
        </tbody></table>
        <dl className="grid grid-cols-3 gap-4 mt-5 text-sm border-t border-line pt-4">
          <div><dt className="label">{t('common.total')}</dt><dd className="num text-lg">{money(locale, o.total)}</dd></div>
          <div><dt className="label">{t('offline.paid')}</dt><dd className="num text-lg">{money(locale, o.paid)}</dd></div>
          <div><dt className="label">{t('offline.rest')}</dt><dd className={`num text-lg ${rest > 0 ? 'text-danger' : ''}`}>{money(locale, rest)}</dd></div>
        </dl>
        {o.customer_notes && <p className="mt-5 text-sm whitespace-pre-line"><span className="label block">{t('offline.note')}</span>{o.customer_notes}</p>}
        {c && <button type="button" className="btn btn-sm btn-ghost mt-6" onClick={() => onClient(c.id)}><Icon name="customers" size={16} />{t('offline.client')}</button>}
      </div>
    </div>
  );
}

/* ---------------- clients ---------------- */
function ClientsList({ t, snap, onOpen }: { t: T; snap: Snapshot; onOpen: (id: string) => void }) {
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const n = norm(q), d = digits(q);
    return snap.clients.filter((c) => !n || norm(c.full_name).includes(n) || (d.length >= 3 && digits(c.phone).includes(d))).slice(0, 300);
  }, [snap, q]);
  const count = useMemo(() => { const m = new Map<string, number>(); snap.orders.forEach((o) => m.set(o.customer_id, (m.get(o.customer_id) ?? 0) + 1)); return m; }, [snap]);
  if (!snap.can.clients) return <p className="text-sm text-stone">{t('offline.noResult')}</p>;
  return (
    <div>
      <input className="field w-full mb-4" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('offline.searchClients')} aria-label={t('offline.searchClients')} />
      {rows.length === 0 ? <p className="text-sm text-stone py-6">{t('offline.noResult')}</p> : (
        <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onOpen(c.id)} className="w-full text-start card !shadow-none px-4 py-3 hover:border-gold transition-colors flex items-center gap-3">
                <span className="min-w-0 flex-1"><span className="block font-medium truncate">{c.full_name ?? c.email ?? '—'}</span>
                  <span className="block text-xs text-stone truncate" dir="ltr">{c.phone ?? ''}</span></span>
                {(count.get(c.id) ?? 0) > 0 && <span className="text-xs text-stone shrink-0">{count.get(c.id)} <Icon name="orders" size={13} className="inline" /></span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MeasuresTable({ t, locale, snap, values, gender }: { t: T; locale: Locale; snap: Snapshot; values: Record<string, [number, number | null]>; gender: string }) {
  const defs = snap.definitions.filter((d) => values[d.code] || d.genders.includes(gender));
  const shown = defs.filter((d) => values[d.code]);
  if (!shown.length) return <p className="text-sm text-stone">{t('offline.noMeasures')}</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {groupByMeasure(shown, (d) => d.code).map(({ group, items }) => (
        <div key={group}>
          <p className="label">{t(`measure.group_${group}` as TKey)}</p>
          <table className="table"><tbody>{items.map((d) => <tr key={d.code}><td>{lt(d.name, locale)}</td><td className="num text-end" dir="ltr">{displayDual(values[d.code]![0], values[d.code]![1], 'cm')} cm</td></tr>)}</tbody></table>
        </div>
      ))}
    </div>
  );
}

function ClientDetail({ t, locale, snap, client: c, onBack, onOrder, onNew }: { t: T; locale: Locale; snap: Snapshot; client?: OfflineClient; onBack: () => void; onOrder: (id: string) => void; onNew?: (id: string) => void }) {
  if (!c) return <div><Back t={t} onBack={onBack} /><p className="text-sm text-stone">{t('offline.noResult')}</p></div>;
  const orders = snap.orders.filter((o) => o.customer_id === c.id);
  const profiles = snap.profiles.filter((p) => p.user_id === c.id);
  return (
    <div className="max-w-4xl">
      <Back t={t} onBack={onBack} />
      <div className="card !shadow-none p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-serif text-3xl">{c.full_name ?? '—'}</h2>
            <p className="text-sm mt-1 text-stone">
              {c.phone && <a className="link-u text-ink" dir="ltr" href={`tel:${c.phone}`}>{c.phone}</a>}
              {c.atelier ? ` · ${t(`work.${c.atelier}` as TKey)}` : ''}{c.email ? ` · ${c.email}` : ''}
            </p>
          </div>
          {onNew && <button type="button" className="btn btn-primary btn-sm" onClick={() => onNew(c.id)}><Icon name="plus" size={16} />{t('offline.newFor')}</button>}
        </div>

        <h3 className="label mt-8">{t('offline.tabOrders')}</h3>
        {orders.length === 0 ? <p className="text-sm text-stone">{t('offline.noResult')}</p> : (
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id}><button type="button" className="w-full text-start py-3 flex flex-wrap items-center gap-x-4 gap-y-1 hover:text-gold-dark" onClick={() => onOrder(o.id)}>
                <span className="num" dir="ltr">{o.order_number}</span><span className="badge">{statusName(snap, o.status, locale)}</span>
                <span className="text-sm text-stone">{when(locale, o.created_at, false)}</span><span className="ms-auto num text-sm">{money(locale, o.total)}</span>
              </button></li>
            ))}
          </ul>
        )}

        <h3 className="label mt-8">{t('offline.measures')}</h3>
        {!snap.can.measurements ? null : profiles.length === 0 ? <p className="text-sm text-stone">{t('offline.noMeasures')}</p> : profiles.map((p) => (
          <div key={p.id} className="mt-4 border-t border-line pt-4">
            <p className="font-medium mb-3">{p.name} <span className="text-stone text-sm font-normal">· {t(`common.${p.gender}` as TKey)} · {when(locale, p.created_at, false)}</span></p>
            <MeasuresTable t={t} locale={locale} snap={snap} values={p.values} gender={p.gender} />
            {p.notes && <p className="text-sm mt-3 whitespace-pre-line"><span className="label block">{t('offline.observation')}</span>{p.notes}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- new order (kept on the device) ---------------- */
function NewOrder({ t, locale, snap, clientId, online, onSaved }: { t: T; locale: Locale; snap: Snapshot; clientId?: string; online: boolean; onSaved: () => void }) {
  const pre = clientId ? snap.clients.find((c) => c.id === clientId) : undefined;
  const lastProfile = (id?: string) => snap.profiles.find((p) => p.user_id === id);
  const [mode, setMode] = useState<'existing' | 'new'>(pre ? 'existing' : 'new');
  const [picked, setPicked] = useState<OfflineClient | undefined>(pre);
  const [search, setSearch] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [gender, setGender] = useState<'men' | 'women'>(lastProfile(pre?.id)?.gender ?? 'men');
  const [atelier, setAtelier] = useState<string>(() => pre?.atelier ?? (typeof localStorage !== 'undefined' ? localStorage.getItem('ct-offline-atelier') : null) ?? '');
  const [service, setService] = useState<'costume' | 'retouche'>(pre?.service_request === 'retouche' ? 'retouche' : 'costume');
  const [productId, setProductId] = useState('');
  const [make, setMake] = useState<string>(pre?.make_request ?? 'machine');
  const [fabricRef, setFabricRef] = useState('');
  const [price, setPrice] = useState('');
  const [sheet, setSheet] = useState<string>('');
  const [meas, setMeas] = useState<Record<string, string>>({});
  const [mNotes, setMNotes] = useState('');
  const [lines, setLines] = useState([{ label: '', price: '' }]);
  const [fittingAt, setFittingAt] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [adv, setAdv] = useState(emptyPay);
  const [payment, setPayment] = useState(snap.payments[0] ?? 'in_store');
  const [notes, setNotes] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const draft = useDraft({ id: `offline-order:${clientId ?? 'new'}`, scope: DEVICE_SCOPE, label: t('offline.tabNew'), detail: (mode === 'existing' ? picked?.full_name : fullName.trim()) || undefined,
    value: { mode, picked: picked?.id ?? null, fullName, phone, consent, gender, atelier, service, productId, make, fabricRef, price, sheet, meas, mNotes, lines, fittingAt, dueAt, advance: adv.amount, advCurrency: adv.currency, advRate: adv.rate, payment, notes },
    restore: (d) => {
      setMode(d.mode); setPicked(snap.clients.find((c) => c.id === d.picked)); setFullName(d.fullName); setPhone(d.phone); setConsent(d.consent); setGender(d.gender); setAtelier(d.atelier); setService(d.service);
      setProductId(snap.products.some((p) => p.id === d.productId) ? d.productId : ''); setMake(d.make); setFabricRef(d.fabricRef); setPrice(d.price);
      setSheet(d.sheet === 'new' || snap.profiles.some((p) => p.id === d.sheet) ? d.sheet : ''); setMeas(d.meas); setMNotes(d.mNotes); setLines(d.lines);
      setFittingAt(d.fittingAt); setDueAt(d.dueAt); setAdv({ amount: d.advance, currency: d.advCurrency ?? 'MAD', rate: d.advRate ?? '' }); setPayment(d.payment); setNotes(d.notes);
    } });

  const num = (s: string) => { const n = Number(String(s).replace(',', '.').replace(/\s/g, '')); return Number.isFinite(n) && n > 0 ? n : 0; };
  const product = snap.products.find((p) => p.id === productId);
  const products = snap.products.filter((p) => p.gender === gender);
  const profiles = snap.profiles.filter((p) => picked && mode === 'existing' && p.user_id === picked.id && p.gender === gender);
  const useSheet = sheet === '' ? (profiles[0]?.id ?? 'new') : sheet;
  const defs = snap.definitions.filter((d) => d.genders.includes(gender) && (!product || d.parts.some((x) => product.parts.includes(x)))).sort((a, b) => a.sort - b.sort);
  const typed = Object.entries(meas).filter(([, v]) => v.trim());
  const badMeas = typed.filter(([, v]) => parseDual(v, 'cm').bad).map(([k]) => k);
  const matches = useMemo(() => {
    const n = norm(search), d = digits(search);
    if (!n) return [];
    return snap.clients.filter((c) => norm(c.full_name).includes(n) || (d.length >= 3 && digits(c.phone).includes(d))).slice(0, 8);
  }, [snap, search]);

  const missing: string[] = [];
  if (mode === 'existing' && !picked) missing.push(t('offline.client'));
  if (mode === 'new' && !fullName.trim()) missing.push(t('offline.fullName'));
  if (mode === 'new' && !consent) missing.push(t('offline.consentShort'));
  if (!atelier) missing.push(t('work.atelier'));
  if (service === 'costume') {
    if (!product) missing.push(t('offline.model'));
    if (!fabricRef.trim()) missing.push(t('offline.fabricRef'));
    if (!num(price)) missing.push(t('offline.price'));
    if (useSheet === 'new' && !typed.length) missing.push(t('offline.measures'));
    if (badMeas.length) missing.push(badMeas.map((c) => lt(snap.definitions.find((d) => d.code === c)?.name, locale)).join(', '));
  } else if (!lines.some((l) => l.label.trim())) missing.push(t('offline.lines'));

  if (snap.can.payments && payIncomplete(adv)) missing.push(t('fx.ratesTitle'));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (missing.length) { setMsg(t('offline.missing', { fields: missing.join(', ') })); return; }
    const q: QueuedOrder = {
      id: newId(), createdAt: new Date().toISOString(), locale,
      client: mode === 'existing' && picked ? { existingId: picked.id, fullName: picked.full_name ?? '', phone: picked.phone ?? '', gender, atelier, consent: true } : { fullName: fullName.trim(), phone: phone.trim(), gender, atelier, consent },
      service,
      ...(service === 'costume' && product ? { costume: { productId: product.id, productName: lt(product.name, locale), make, fabricRef: fabricRef.trim().replace(/\s+/g, ' ').toUpperCase(), price: num(price),
        measurements: useSheet === 'new' ? Object.fromEntries(typed) : {}, measurementNotes: useSheet === 'new' ? mNotes.trim() : '', ...(useSheet !== 'new' ? { useProfileId: useSheet } : {}) } } : {}),
      ...(service === 'retouche' ? { retouche: { lines: lines.filter((l) => l.label.trim()).map((l) => ({ label: l.label.trim(), price: num(l.price) })) } } : {}),
      fittingAt, dueAt, advance: snap.can.payments ? payInput(adv).amount : 0, advanceCurrency: adv.currency, advanceRate: payInput(adv).rate, payment, notes: notes.trim(), state: 'pending', tries: 0,
    };
    await putQueued(q); announce(); draft.clear();
    try { localStorage.setItem('ct-offline-atelier', atelier); } catch { /* private mode */ }
    onSaved();
  }

  const seg = (on: boolean) => `flex-1 inline-flex items-center justify-center gap-2 px-3 py-2.5 border rounded-lg text-sm ${on ? 'bg-ink text-ivory border-ink' : 'hairline bg-white hover:border-gold'}`;
  return (
    <form onSubmit={save} className="max-w-3xl space-y-6">
      <DraftNotice locale={locale} at={draft.restoredAt} onDiscard={draft.discard} />
      <section className="card !shadow-none p-5 sm:p-6 space-y-4">
        <h2 className="label flex items-center gap-2"><Icon name="customers" size={15} className="text-gold-dark" />{t('offline.client')}</h2>
        <div className="flex gap-2 max-w-md">
          <button type="button" className={seg(mode === 'new')} aria-pressed={mode === 'new'} onClick={() => setMode('new')}>{t('offline.newClient')}</button>
          <button type="button" className={seg(mode === 'existing')} aria-pressed={mode === 'existing'} onClick={() => setMode('existing')}>{t('offline.existing')}</button>
        </div>
        {mode === 'existing' ? (picked ? (
          <div className="flex items-center gap-3 border border-line rounded-lg px-4 py-3 bg-white">
            <span className="flex-1 min-w-0"><span className="block font-medium truncate">{picked.full_name}</span><span className="block text-xs text-stone" dir="ltr">{picked.phone ?? ''}</span></span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => { setPicked(undefined); setSheet(''); }}>{t('offline.change')}</button>
          </div>
        ) : (
          <div>
            <input className="field w-full" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('offline.searchClients')} aria-label={t('offline.searchClients')} />
            {matches.length > 0 && <ul className="mt-2 border border-line rounded-lg bg-white divide-y divide-line">{matches.map((c) => (
              <li key={c.id}><button type="button" className="w-full text-start px-4 py-2.5 hover:bg-[#FBF7F0]" onClick={() => { setPicked(c); setSearch(''); setSheet(''); if (c.atelier) setAtelier(c.atelier); const g = lastProfile(c.id)?.gender; if (g) setGender(g); }}>
                {c.full_name} <span className="text-xs text-stone" dir="ltr">{c.phone ?? ''}</span></button></li>))}</ul>}
          </div>
        )) : (
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className="label" htmlFor="o-name">{t('offline.fullName')}</label><input id="o-name" className="field" maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="off" /></div>
            <div><label className="label" htmlFor="o-phone">{t('offline.phone')}</label><input id="o-phone" className="field" dir="ltr" inputMode="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" /></div>
            <label className="sm:col-span-2 flex gap-3 items-start text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="accent-[#111] mt-1" />{t('offline.consent')}</label>
          </div>
        )}
      </section>

      <section className="card !shadow-none p-5 sm:p-6 space-y-5">
        <fieldset><legend className="label">{t('work.atelier')}</legend>
          <div className="flex gap-2 max-w-md">{ATELIERS.map((c) => <button key={c} type="button" aria-pressed={atelier === c} onClick={() => setAtelier(c)} className={seg(atelier === c)}><Icon name="pin" size={15} />{t(`work.${c}` as TKey)}</button>)}</div>
        </fieldset>
        <fieldset><legend className="label">{t('work.service')}</legend>
          <div className="flex gap-2 max-w-md">{(['costume', 'retouche'] as const).map((s) => <button key={s} type="button" aria-pressed={service === s} onClick={() => setService(s)} className={seg(service === s)}>{t(`work.${s}` as TKey)}</button>)}</div>
        </fieldset>
      </section>

      {service === 'costume' ? (
        <section className="card !shadow-none p-5 sm:p-6 space-y-5">
          <h2 className="label flex items-center gap-2"><Icon name="suit" size={15} className="text-gold-dark" />{t('offline.model')}</h2>
          <div className="flex gap-2 max-w-md">{(['men', 'women'] as const).map((g) => <button key={g} type="button" aria-pressed={gender === g} onClick={() => { setGender(g); setProductId(''); setSheet(''); }} className={seg(gender === g)}>{t(`common.${g}` as TKey)}</button>)}</div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><label className="label" htmlFor="o-model">{t('offline.model')}</label>
              <select id="o-model" className="field" value={productId} onChange={(e) => setProductId(e.target.value)}>
                <option value="">{t('offline.pickModel')}</option>{products.map((p) => <option key={p.id} value={p.id}>{lt(p.name, locale)}</option>)}</select></div>
            <div><label className="label" htmlFor="o-make">{t('work.make')}</label>
              <select id="o-make" className="field" value={make} onChange={(e) => setMake(e.target.value)}>{(['machine', 'handmade'] as const).map((m) => <option key={m} value={m}>{t(`work.${m}` as TKey)}</option>)}</select></div>
            <div><label className="label" htmlFor="o-fabric">{t('offline.fabricRef')}</label><input id="o-fabric" className="field uppercase" dir="ltr" maxLength={60} value={fabricRef} onChange={(e) => setFabricRef(e.target.value)} autoComplete="off" /></div>
            <div><label className="label" htmlFor="o-price">{t('offline.price')}</label><input id="o-price" className="field text-end" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" /></div>
          </div>

          <div>
            <p className="label">{t('offline.measures')}</p>
            {profiles.length > 0 && (
              <div className="space-y-2 mb-4">
                {profiles.map((p) => <label key={p.id} className="flex items-center gap-3 text-sm"><input type="radio" name="sheet" className="accent-[#111]" checked={useSheet === p.id} onChange={() => setSheet(p.id)} />{t('offline.useSheet', { name: p.name, date: when(locale, p.created_at, false) })}</label>)}
                <label className="flex items-center gap-3 text-sm"><input type="radio" name="sheet" className="accent-[#111]" checked={useSheet === 'new'} onChange={() => setSheet('new')} />{t('offline.newSheet')}</label>
              </div>
            )}
            {useSheet !== 'new' ? <MeasuresTable t={t} locale={locale} snap={snap} values={profiles.find((p) => p.id === useSheet)?.values ?? {}} gender={gender} /> : (
              <div className="space-y-5">
                {groupByMeasure(defs, (d) => d.code).map(({ group, items }) => (
                  <fieldset key={group}><legend className="font-serif text-xl mb-2">{t(`measure.group_${group}` as TKey)}</legend>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                      {items.map((d) => (
                        <div key={d.code}><label className="label !text-[0.68rem]" htmlFor={`om-${d.code}`}>{lt(d.name, locale)}</label>
                          <input id={`om-${d.code}`} className={`field text-end ${badMeas.includes(d.code) ? '!border-danger' : ''}`} dir="ltr" inputMode="decimal" placeholder="cm" value={meas[d.code] ?? ''} onChange={(e) => setMeas((m) => ({ ...m, [d.code]: e.target.value }))} /></div>
                      ))}
                    </div>
                  </fieldset>
                ))}
                <div><label className="label" htmlFor="o-mnotes">{t('offline.observation')}</label><textarea id="o-mnotes" className="field min-h-20" maxLength={2000} value={mNotes} onChange={(e) => setMNotes(e.target.value)} /></div>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="card !shadow-none p-5 sm:p-6">
          <h2 className="label flex items-center gap-2"><Icon name="scissors" size={15} className="text-gold-dark" />{t('offline.lines')}</h2>
          <div className="space-y-3 mt-2">
            {lines.map((l, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-2 items-end">
                <input className="field" maxLength={200} value={l.label} placeholder={t('offline.lineLabel')} aria-label={t('offline.lineLabel')} onChange={(e) => setLines((xs) => xs.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
                <input className="field text-end" inputMode="decimal" value={l.price} placeholder="0" aria-label={t('offline.linePrice')} onChange={(e) => setLines((xs) => xs.map((x, j) => j === i ? { ...x, price: e.target.value } : x))} />
                <button type="button" className="icon-btn !w-10 !h-10" aria-label={t('offline.remove')} disabled={lines.length === 1} onClick={() => setLines((xs) => xs.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
              </div>
            ))}
          </div>
          <button type="button" className="btn btn-sm btn-ghost mt-3" disabled={lines.length >= 20} onClick={() => setLines((xs) => [...xs, { label: '', price: '' }])}><Icon name="plus" size={15} />{t('offline.addLine')}</button>
        </section>
      )}

      <section className="card !shadow-none p-5 sm:p-6 grid sm:grid-cols-2 gap-4">
        <div><label className="label" htmlFor="o-fit">{t('offline.fittingAt')}</label><input id="o-fit" type="datetime-local" className="field" value={fittingAt} onChange={(e) => setFittingAt(e.target.value)} /></div>
        <div><label className="label" htmlFor="o-due">{t('offline.dueAt')}</label><input id="o-due" type="datetime-local" className="field" value={dueAt} onChange={(e) => setDueAt(e.target.value)} /></div>
        {snap.can.payments && <>
          <PayAmount id="o-adv" locale={locale} label={t('shop.advance')} rates={snap.rates ?? {}} value={adv} onChange={setAdv} />
          <div><label className="label" htmlFor="o-pay">{t('offline.payment')}</label>
            <select id="o-pay" className="field" value={payment} onChange={(e) => setPayment(e.target.value)}>{(snap.payments.length ? snap.payments : ['in_store']).map((c) => <option key={c} value={c}>{t(`payment.${c}` as TKey)}</option>)}</select></div>
        </>}
        <div className="sm:col-span-2"><label className="label" htmlFor="o-notes">{t('offline.note')}</label><textarea id="o-notes" className="field min-h-20" maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      </section>

      {msg && <p className="text-sm text-danger" role="alert">{msg}</p>}
      <button className="btn btn-primary w-full sm:w-auto" type="submit"><Icon name="check" size={17} />{t('offline.save')}</button>
    </form>
  );
}

/* ---------------- queue ---------------- */
function QueueList({ t, locale, queue, online, busy, onSync, onChange }: { t: T; locale: Locale; queue: QueuedOrder[]; online: boolean; busy: boolean; onSync: () => void; onChange: () => void }) {
  const [asking, setAsking] = useState<string | null>(null);
  const items = [...queue].reverse();
  if (!items.length) return <p className="text-sm text-stone py-6">{t('offline.queueEmpty')}</p>;
  const anyToSend = queue.some((q) => q.state !== 'done');
  return (
    <div className="max-w-3xl space-y-3">
      {anyToSend && online && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={onSync}>{busy ? t('offline.syncing') : t('offline.sendNow')}</button>}
      {items.map((q) => {
        const label = q.state === 'done' ? t('offline.done', { number: q.orderNumber ?? '' }) : q.state === 'syncing' ? t('offline.syncing') : q.state === 'error' ? t('offline.failed') : t('offline.pending');
        const what = q.service === 'retouche' ? `${t('work.retouche')} · ${(q.retouche?.lines ?? []).map((l) => l.label).join(', ')}` : `${q.costume?.productName ?? ''} · ${q.costume?.fabricRef ?? ''}`;
        const total = q.service === 'retouche' ? (q.retouche?.lines ?? []).reduce((s, l) => s + l.price, 0) : q.costume?.price ?? 0;
        return (
          <div key={q.id} className={`card !shadow-none p-4 ${q.state === 'error' ? 'border-danger' : q.state === 'done' ? 'opacity-80' : ''}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium">{q.client.fullName || '—'} <span className="text-xs text-stone" dir="ltr">{q.client.phone}</span></p>
                <p className="text-sm mt-0.5 truncate">{what}</p>
                <p className="text-xs text-stone mt-1">{t('offline.typedOfflineShort')} · {when(locale, q.createdAt)} · {formatMoney(total, locale)}</p>
              </div>
              <span className={`badge ${q.state === 'error' ? '!text-danger' : q.state === 'done' ? '!text-gold-dark' : ''}`}>{label}</span>
            </div>
            {q.state === 'error' && q.error && <p className="text-sm text-danger mt-3">{q.error} <span className="text-stone">{t('offline.fixOnline')}</span></p>}
            {q.state === 'pending' && q.error && <p className="text-sm text-stone mt-3">{q.error}</p>}
            <div className="flex flex-wrap gap-2 mt-3">
              {q.state === 'done' && q.orderId && online && <a className="btn btn-sm btn-ghost" href={`/${locale}/admin/orders/${q.orderId}`}>{t('offline.openOrder')}</a>}
              {q.state === 'error' && online && <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={async () => { await putQueued({ ...q, state: 'pending', error: undefined }); announce(); onSync(); }}>{t('offline.retry')}</button>}
              {q.state !== 'syncing' && (asking === q.id ? (
                <span className="inline-flex flex-wrap items-center gap-2 text-sm">{q.state === 'done' ? '' : t('offline.removeConfirm')}
                  <button type="button" className="btn btn-sm !bg-danger !text-ivory !border-danger" onClick={async () => { await removeQueued(q.id); setAsking(null); announce(); onChange(); }}>{t('offline.remove')}</button>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => setAsking(null)}>{t('common.cancel')}</button></span>
              ) : <button type="button" className="btn btn-sm btn-ghost !text-danger" onClick={() => setAsking(q.id)}>{t('offline.remove')}</button>)}
            </div>
          </div>
        );
      })}
    </div>
  );
}
