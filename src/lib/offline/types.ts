/** Offline mode: what the iPad keeps locally (snapshot) and what it queues while there is no internet. */
import type { FxRates, LText, PayCurrency } from '@ct/shared';

export interface OfflineOrder {
  id: string; order_number: string; status: string; customer_id: string; created_at: string;
  fitting_at: string | null; due_at: string | null; estimated_completion: string | null;
  total: number; paid: number; atelier: string | null; service: string | null; make: string | null;
  retouche_lines: { label: string; price: number }[] | null; customer_notes: string | null;
  items: { product: LText | string | null; fabric: string | null; quantity: number; line_total: number }[];
}
export interface OfflineClient {
  id: string; full_name: string | null; phone: string | null; email: string | null; created_at: string;
  atelier: string | null; service_request: string | null; make_request: string | null;
}
export interface OfflineProfile { id: string; user_id: string; name: string; gender: 'men' | 'women'; notes: string | null; created_at: string; values: Record<string, [number, number | null]> }
export interface OfflineDefinition { code: string; genders: string[]; parts: string[]; name: LText; sort: number }
export interface OfflineProduct { id: string; slug: string; gender: 'men' | 'women'; name: LText; parts: string[] }
export interface OfflineStatus { code: string; name: LText; sort: number }

export interface Snapshot {
  version: 1;
  userId: string; userName: string; at: string;
  can: { orders: boolean; clients: boolean; measurements: boolean; manage: boolean; payments: boolean };
  orders: OfflineOrder[]; clients: OfflineClient[]; profiles: OfflineProfile[];
  definitions: OfflineDefinition[]; products: OfflineProduct[]; statuses: OfflineStatus[]; payments: string[]; /** missing on data kept before 2026-12-26 */ rates?: FxRates;
}

/** A client + order typed while offline. Sent to /api/offline/sync when the internet is back. */
export interface QueuedOrder {
  id: string;                       // random id, also written on the order ("saisie hors ligne") so a retry never makes a second order
  createdAt: string; locale: string;
  client: { existingId?: string; fullName: string; phone: string; gender: 'men' | 'women'; atelier: string; consent: boolean };
  service: 'costume' | 'retouche';
  costume?: { productId: string; productName: string; make: string; fabricRef: string; price: number; measurements: Record<string, string>; measurementNotes: string; useProfileId?: string };
  retouche?: { lines: { label: string; price: number }[] };
  fittingAt: string; dueAt: string; advance: number; advanceCurrency?: PayCurrency; advanceRate?: number | null; payment: string; notes: string;
  // progress kept between attempts
  customerId?: string; profileId?: string; orderId?: string; orderNumber?: string;
  state: 'pending' | 'syncing' | 'done' | 'error'; error?: string; tries: number;
}
