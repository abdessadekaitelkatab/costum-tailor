/** Turn a Postgres/RPC error message into a stable i18n key (see dictionaries: err.*). */
const KNOWN = ['auth_required','customer_has_orders','invalid_items','invalid_delivery','payment_method_unavailable','invalid_address','invalid_quantity',
  'invalid_product','invalid_fabric','fabric_not_offered','invalid_option_value','missing_option','too_many_values','text_too_long',
  'invalid_measurement_profile','measurement_gender_mismatch','missing_measurements','invalid_measurement','invalid_transition',
  'measurements_not_approved','not_allowed','not_found','slot_unavailable','too_many_appointments','invalid_order',
  'amount_exceeds_balance','refund_exceeds_paid','invalid_amount','invalid_assignee','consent_required','invalid_name','invalid_email','invalid_gender','invalid_code','invalid_date','invalid_buttons','invalid_schedule','invalid_source','invalid_atelier','invalid_service','order_locked','last_item','paid_exceeds_total','qc_required','invalid_link','price_locked','invoice_issued','price_required','order_closed','email_locked','invalid_currency','invalid_rate'] as const;
export type ErrorKey = (typeof KNOWN)[number] | 'generic';
export function errorKey(message: string | null | undefined): { key: ErrorKey; detail?: string } {
  const m = message ?? '';
  for (const k of KNOWN) {
    const i = m.indexOf(k);
    if (i >= 0) {
      const rest = m.slice(i + k.length).replace(/^[:\s]+/, '').trim();
      return { key: k, detail: rest || undefined };
    }
  }
  if (/row-level security|permission denied/i.test(m)) return { key: 'not_allowed' };
  return { key: 'generic' };
}
