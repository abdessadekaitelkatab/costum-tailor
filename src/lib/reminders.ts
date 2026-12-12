import { addDays, isAtelier, isLoyaltyTier, isService, loyaltyTier, shopDay, type LoyaltyTier } from '@ct/shared';
import type { Sb } from './supabase/server';

export interface CampaignFilter { at: string; svc: string; tier: LoyaltyTier | ''; months: number }
export interface CampaignRow { id: string; name: string; phone: string | null; atelier: string | null; orders: number; spent: number; last: string | null; tier: LoyaltyTier }

const MONTHS = [0, 3, 6, 12];
export function campaignFilter(sp: { at?: string; svc?: string; tier?: string; months?: string }, fallbackAt = ''): CampaignFilter {
  const m = Number(sp.months);
  return {
    at: sp.at === 'all' ? '' : isAtelier(sp.at) ? sp.at : fallbackAt,
    svc: isService(sp.svc) ? sp.svc : '',
    tier: isLoyaltyTier(sp.tier) ? sp.tier : '',
    months: MONTHS.includes(m) ? m : 0,
  };
}
export const CAMPAIGN_MONTHS = MONTHS;

/** Order counts and totals per client (cancelled orders left out), read in small batches. */
export async function clientStats(sb: Sb, ids: string[]) {
  const out = new Map<string, { orders: number; spent: number; last: string | null; services: Set<string> }>();
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await sb.from('orders').select('customer_id,total,created_at,service,status').in('customer_id', ids.slice(i, i + 150)).neq('status', 'cancelled').limit(5000);
    for (const o of (data ?? []) as { customer_id: string; total: number; created_at: string; service: string | null }[]) {
      const s = out.get(o.customer_id) ?? { orders: 0, spent: 0, last: null, services: new Set<string>() };
      s.orders += 1; s.spent += Number(o.total ?? 0);
      if (!s.last || o.created_at > s.last) s.last = o.created_at;
      if (o.service) s.services.add(o.service);
      out.set(o.customer_id, s);
    }
  }
  return out;
}

/** Clients who agreed to receive our messages (Law 09-08), filtered for a campaign. */
export async function loadCampaign(sb: Sb, f: CampaignFilter): Promise<CampaignRow[]> {
  let q = sb.from('profiles').select('id,full_name,phone,atelier').eq('role', 'customer').eq('marketing_consent', true).order('full_name').limit(2000);
  if (f.at) q = q.eq('atelier', f.at);
  const { data } = await q;
  const people = (data ?? []) as { id: string; full_name: string | null; phone: string | null; atelier: string | null }[];
  const stats = await clientStats(sb, people.map((p) => p.id));
  const cutoff = f.months ? addDays(shopDay(), -Math.round(f.months * 30.4)) : '';
  return people.map((p) => {
    const s = stats.get(p.id);
    return { p, s, row: { id: p.id, name: p.full_name ?? '—', phone: p.phone, atelier: p.atelier, orders: s?.orders ?? 0, spent: s?.spent ?? 0, last: s?.last ?? null, tier: loyaltyTier(s?.orders ?? 0, s?.spent ?? 0) } };
  }).filter(({ s, row }) => (!f.svc || s?.services.has(f.svc)) && (!f.tier || row.tier === f.tier) && (!cutoff || !row.last || row.last.slice(0, 10) < cutoff))
    .map(({ row }) => row);
}
