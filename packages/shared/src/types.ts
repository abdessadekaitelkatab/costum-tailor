export type Locale = 'fr' | 'ar' | 'en' | 'de';
export const LOCALES: Locale[] = ['fr', 'ar', 'en', 'de'];
export const DEFAULT_LOCALE: Locale = 'fr';
export type Gender = 'men' | 'women';
export type Part = 'jacket' | 'trousers' | 'waistcoat' | 'shirt';
export type Unit = 'cm' | 'in';
/** Localized text stored as jsonb {"fr": .., "ar": .., "en": ..} */
export type LText = Partial<Record<Locale, string>>;

export type RoleCode = 'customer' | 'support' | 'tailor' | 'workshop_manager' | 'admin' | 'super_admin';
export type Permission =
  | 'catalog.manage' | 'orders.view_all' | 'orders.manage' | 'orders.assign' | 'payments.view' | 'payments.manage'
  | 'customers.view' | 'measurements.manage' | 'appointments.manage' | 'employees.manage' | 'analytics.view'
  | 'settings.manage' | 'workshop.access';

export interface Category { id: string; slug: string; gender: Gender; name: LText; description: LText; sort: number; active: boolean }
export interface Product {
  id: string; slug: string; category_id: string; gender: Gender; parts: Part[]; name: LText; description: LText;
  base_price: number; currency: string; production_days: number; active: boolean; featured: boolean; is_demo: boolean; sort: number;
}
export interface ProductImage { id: string; product_id: string; storage_path: string | null; external_url: string | null; alt: LText; sort: number }
export interface Fabric {
  id: string; sku: string; name: LText; composition: string; weight_gsm: number | null; color_name: LText; color_hex: string | null;
  texture: string | null; pattern: string | null; season: string | null; supplier_id: string | null; price_supplement: number;
  image_path: string | null; image_url: string | null; available: boolean; active: boolean; is_demo: boolean; sort: number;
}
export interface CustomizationOption {
  id: string; code: string; part: Part | 'extras'; name: LText; help: LText; input_type: 'single' | 'multi' | 'text';
  required: boolean; max_length: number | null; price_supplement: number; sort: number; active: boolean;
}
export interface CustomizationValue { id: string; option_id: string; code: string; name: LText; price_supplement: number; is_default: boolean; sort: number; active: boolean }
export interface MeasurementDefinition {
  code: string; genders: Gender[]; parts: Part[]; name: LText; instructions: LText; illustration: string | null; video_url: string | null;
  min_cm: number; max_cm: number; typical_min_cm: number | null; typical_max_cm: number | null; sort: number; active: boolean;
  /** false = asked on the sheet, but an order can be placed without it */
  required?: boolean;
}
export interface MeasurementProfile {
  id: string; user_id: string; name: string; gender: Gender; height_cm: number | null; weight_kg: number | null;
  fit_preference: 'slim' | 'regular' | 'relaxed' | null; notes: string | null; is_verified: boolean; verified_at: string | null;
  created_at: string; updated_at: string;
}
export interface Selections { values: string[]; texts: Record<string, string> }
export interface QuoteLine { option_code: string; option_name: LText; value_id?: string; value_code?: string; value_name?: LText; text_value?: string; price_supplement: number; defaulted?: boolean }
export interface Quote {
  product_id: string; fabric_id: string; currency: string; base_price: number; fabric_supplement: number; options_supplement: number;
  unit_price: number; options: QuoteLine[]; production_days: number;
}
export interface OrderStatus { code: string; name: LText; description: LText; sort: number; is_terminal: boolean; customer_visible: boolean }
export interface Order {
  id: string; order_number: string; customer_id: string; status: string; currency: string; subtotal: number; discount: number;
  delivery_fee: number; total: number; deposit_required: number; amount_paid: number; amount_refunded: number; payment_method: string;
  delivery_method: 'pickup' | 'delivery'; delivery_address: Record<string, string> | null; customer_notes: string | null;
  internal_notes?: string | null; locale: Locale; estimated_completion: string | null; created_at: string; updated_at: string;
}
export interface PaymentMethodSetting { code: string; enabled: boolean; online: boolean; requires_configuration?: boolean; label: LText }
/** One configured garment waiting in the bag, before checkout. Prices are never stored here: the server re-quotes. */
export interface BagItem { key: string; product_id: string; product_slug: string; fabric_id: string; selections: Selections; quantity: number; measurement_profile_id?: string; design_id?: string }
