/**
 * Admin API for Libo Essentials (/admin/shop). Tables are read directly
 * (admin_read RLS policies, aal2); every write goes through an aal2-gated
 * RPC and is challenged with withRecentAuth, like the reward catalogue:
 * prices, stock and refunds move real money.
 */
import { supabase } from './supabase';
import { withRecentAuth, uploadGiveawayImage } from './adminApi';

export type AdminShopProductStatus = 'draft' | 'preview' | 'live' | 'archived';
export type AdminShopProduct = {
  id: string; slug: string; title: string; description: string; category: string;
  price_cents: number; images: string[]; sort_order: number;
  status: AdminShopProductStatus; show_price: boolean; preview_label: string;
};
export type AdminShopVariant = {
  id: string; product_id: string; colour: string; size: string | null; sku: string | null;
  stock: number; image_url: string | null; archived: boolean; sort_order: number;
};
export const SHOP_CARRIERS = [
  { id: 'dhl', label: 'DHL' },
  { id: 'deutsche_post', label: 'Deutsche Post' },
  { id: 'dpd', label: 'DPD' },
  { id: 'hermes', label: 'Hermes' },
  { id: 'gls', label: 'GLS' },
  { id: 'ups', label: 'UPS' },
  { id: 'other', label: 'Other' },
] as const;
export type ShopCarrier = (typeof SHOP_CARRIERS)[number]['id'];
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
  carrier: ShopCarrier | null; tracking_url: string | null;
  created_at: string; paid_at: string | null; shipped_at: string | null; delivered_at: string | null;
  lines: {
    title: string; qty: number; unit_price_cents: number;
    variant: { colour: string; size: string | null; sku: string | null } | null;
  }[];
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

/** oldestFirst: the queue view (paid orders), so nothing waits. */
export async function listShopOrders(status: AdminShopOrderStatus | null, oldestFirst: boolean): Promise<AdminShopOrder[]> {
  let q = supabase
    .from('shop_orders')
    .select('*, lines:shop_order_lines(title, qty, unit_price_cents, variant:shop_variants(colour, size, sku))')
    .order('created_at', { ascending: oldestFirst })
    .limit(500);
  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as AdminShopOrder[];
}

type UpsertResult = { ok?: boolean; id?: string; error?: string } | null;

/** Leave out undefined keys: the jsonb RPCs only touch the fields they get. */
function compact<T extends object>(o: T): Record<string, unknown> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}
function idOf(data: unknown, what: string): string {
  const r = data as UpsertResult;
  if (!r || r.ok === false || !r.id) throw new Error(r?.error ? `${what}: ${r.error}` : `${what} was not saved`);
  return r.id;
}

/** admin_upsert_shop_product(p jsonb): create when no id (slug, title, price_cents), update otherwise. */
export function upsertShopProduct(input: Partial<AdminShopProduct>) {
  return withRecentAuth(async () => {
    const { data, error } = await supabase.rpc('admin_upsert_shop_product', { p: compact(input) });
    if (error) throw error;
    return idOf(data, 'Product');
  });
}

/** admin_upsert_shop_variant(p jsonb): create when no id (product_id, colour; size null = one size; sku auto), update otherwise. */
export function upsertShopVariant(input: Partial<AdminShopVariant>) {
  return withRecentAuth(async () => {
    const { data, error } = await supabase.rpc('admin_upsert_shop_variant', { p: compact(input) });
    if (error) throw error;
    return idOf(data, 'Variant');
  });
}

/** admin_reorder_shop_products(p_ids uuid[]) -> {ok, updated}: sort_order = array position. */
export function reorderShopProducts(ids: string[]) {
  return withRecentAuth(async () => {
    const { error } = await supabase.rpc('admin_reorder_shop_products', { p_ids: ids });
    if (error) throw error;
  });
}

/** Variants have no reorder RPC: write sort_order = position for each that moved. */
export function reorderShopVariants(ordered: AdminShopVariant[]) {
  return withRecentAuth(async () => {
    for (let i = 0; i < ordered.length; i++) {
      if (ordered[i].sort_order === i) continue;
      const { data, error } = await supabase.rpc('admin_upsert_shop_variant', { p: { id: ordered[i].id, sort_order: i } });
      if (error) throw error;
      idOf(data, 'Variant');
    }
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

/**
 * admin_update_shop_order(p_id, p_status, p_tracking, p_note, p_carrier).
 * 'shipped' needs carrier + tracking (the server builds tracking_url and
 * emails the member); 'delivered' sets delivered_at; null saves the note only.
 */
export function updateShopOrder(input: {
  id: string; status: 'shipped' | 'delivered' | 'refunded' | null;
  tracking?: string; note?: string; carrier?: ShopCarrier;
}) {
  return withRecentAuth(async () => {
    const { error } = await supabase.rpc('admin_update_shop_order', {
      p_id: input.id, p_status: input.status, p_tracking: input.tracking ?? null,
      p_note: input.note ?? null, p_carrier: input.carrier ?? null,
    });
    if (error) throw error;
  });
}

/** Same bucket + resize path as giveaway / reward images. */
export const uploadShopImage = uploadGiveawayImage;
