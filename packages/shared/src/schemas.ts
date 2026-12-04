import { z } from 'zod';
export const signUpSchema = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  password: z.string().min(8).max(72),
  privacy_consent: z.literal(true),
  marketing_consent: z.boolean().optional(),
});
export const addressSchema = z.object({
  label: z.string().trim().max(60).optional().or(z.literal('')),
  recipient: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional().or(z.literal('')),
  city: z.string().trim().min(2).max(80),
  postal_code: z.string().trim().max(20).optional().or(z.literal('')),
  country: z.string().trim().length(2).default('MA'),
  is_default: z.boolean().optional(),
});
export const productSchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  category_id: z.string().uuid(),
  gender: z.enum(['men', 'women']),
  parts: z.array(z.enum(['jacket', 'trousers', 'waistcoat', 'shirt'])).min(1),
  name_fr: z.string().trim().min(2).max(120), name_ar: z.string().trim().max(120).optional(), name_en: z.string().trim().max(120).optional(),
  description_fr: z.string().trim().max(2000).optional(), description_ar: z.string().trim().max(2000).optional(), description_en: z.string().trim().max(2000).optional(),
  base_price: z.coerce.number().min(0).max(1_000_000),
  production_days: z.coerce.number().int().min(1).max(365),
  active: z.boolean(), featured: z.boolean(),
});
export const fabricSchema = z.object({
  sku: z.string().trim().min(2).max(40),
  name_fr: z.string().trim().min(2).max(120), name_ar: z.string().trim().max(120).optional(), name_en: z.string().trim().max(120).optional(),
  composition: z.string().trim().min(2).max(200),
  weight_gsm: z.coerce.number().int().min(50).max(1000).optional(),
  color_fr: z.string().trim().max(60).optional(), color_hex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().or(z.literal('')),
  texture: z.string().trim().max(60).optional(), pattern: z.string().trim().max(60).optional(), season: z.string().trim().max(60).optional(),
  supplier_id: z.string().uuid().optional().or(z.literal('')),
  price_supplement: z.coerce.number().min(0).max(1_000_000),
  meters_in_stock: z.coerce.number().min(0).max(100000).optional(),
  available: z.boolean(), active: z.boolean(),
});
