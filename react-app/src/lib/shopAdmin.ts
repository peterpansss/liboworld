/**
 * Admin API for Libo Essentials (/admin/shop). Tables are read directly
 * (admin_read RLS policies, aal2); every write goes through an aal2-gated
 * RPC and is challenged with withRecentAuth, like the reward catalogue:
 * prices, stock and refunds move real money.
 */
import { supabase } from './supabase';
import { withRecentAuth, uploadGiveawayImage } from './adminApi';

export type AdminShopProduct = {
  id: string; slug: string; title: string; description: string; category: string;
  price_cents: number; images: string[]; active: boolean; sort_order: number;
};
export type AdminShopVariant = {
  id: string; product_id: string; colour: string; size: string; sku: string;
  stock: number; image_url: string | null; active: boolean; sort_order: number;
};
export type AdminShopSettings = {
  ship_de_cents: number; ship_eu_cents: number; ship_gb_cents: number;
  free_ship_over_cents: number; card_checkout_open: boolean;
};
export type AdminShopOrderStatus =
  'pending_payment' | 'paid' | 'shipped' | 'delivered' | 'cancelled' | 'expired' | 'refunded';
export type AdminShopOrder = {
  id: string; user_id: string; status: AdminShopOrderStatus; source: 'app' | 'web';
  subtotal_cents: number; shipping_cents: number; total_cents: number;
  points_used: number; points_value_cents: number; card_cents: number;
  stripe_payment_intent_id: string | null;
  ship_name: string; ship_line1: string; ship_line2: string | null; ship_postcode: string;
  ship_city: string; ship_country: string; tracking: string | null; admin_note: string | null;
  created_at: string; paid_at: string | null; shipped_at: string | null;
  lines: { title: string; qty: number; unit_price_cents: number }[];
};

export async function listShopAdmin(): Promise<{
  products: AdminShopProduct[]; variants: AdminShopVariant[]; settings: AdminShopSettings | null;
}> {
  const [p, v, s] = await Promise.all([
    supabase.from('shop_products').select('*').order('sort_order'),
    supabase.from('shop_variants').select('*').order('sort_order'),
    supabase.from('shop_settings').select('*').maybeSingle(),
  ]);
  if (p.error) throw p.error;
  if (v.error) throw v.error;
  return {
    products: (p.data ?? []) as AdminShopProduct[],
    variants: (v.data ?? []) as AdminShopVariant[],
    settings: (s.data ?? null) as AdminShopSettings | null,
  };
}

export async function listShopOrders(status: AdminShopOrderStatus | null): Promise<AdminShopOrder[]> {
  let q = supabase
    .from('shop_orders')
    .select('*, lines:shop_order_lines(title, qty, unit_price_cents)')
    .order('created_at', { ascending: false })
    .limit(300);
  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as AdminShopOrder[];
}

export function upsertShopProduct(input: Partial<AdminShopProduct>) {
  return withRecentAuth(async () => {
    const { data, error } = await supabase.rpc('admin_upsert_shop_product', {
      p_id: input.id ?? null, p_slug: input.slug ?? null, p_title: input.title ?? null,
      p_description: input.description ?? null, p_category: input.category ?? null,
      p_price_cents: input.price_cents ?? null, p_images: input.images ?? null,
      p_active: input.active ?? null, p_sort_order: input.sort_order ?? null,
    });
    if (error) throw error;
    return data as string;
  });
}

export function upsertShopVariant(input: Partial<AdminShopVariant>) {
  return withRecentAuth(async () => {
    const { data, error } = await supabase.rpc('admin_upsert_shop_variant', {
      p_id: input.id ?? null, p_product_id: input.product_id ?? null, p_colour: input.colour ?? null,
      p_size: input.size ?? null, p_sku: input.sku ?? null, p_stock: input.stock ?? null,
      p_image_url: input.image_url ?? null, p_active: input.active ?? null, p_sort_order: input.sort_order ?? null,
    });
    if (error) throw error;
    return data as string;
  });
}

export function updateShopSettings(input: Partial<AdminShopSettings>) {
  return withRecentAuth(async () => {
    const { error } = await supabase.rpc('admin_update_shop_settings', {
      p_ship_de_cents: input.ship_de_cents ?? null, p_ship_eu_cents: input.ship_eu_cents ?? null,
      p_ship_gb_cents: input.ship_gb_cents ?? null, p_free_ship_over_cents: input.free_ship_over_cents ?? null,
      p_card_checkout_open: input.card_checkout_open ?? null,
    });
    if (error) throw error;
  });
}

export function updateShopOrder(id: string, status: 'shipped' | 'delivered' | 'refunded' | null, tracking?: string, note?: string) {
  return withRecentAuth(async () => {
    const { error } = await supabase.rpc('admin_update_shop_order', {
      p_id: id, p_status: status, p_tracking: tracking ?? null, p_note: note ?? null,
    });
    if (error) throw error;
  });
}

/** Same bucket + resize path as giveaway / reward images. */
export const uploadShopImage = uploadGiveawayImage;
