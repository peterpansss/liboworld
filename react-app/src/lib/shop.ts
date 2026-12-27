/**
 * Libo Essentials shop (liboworld.com/shop): catalog, cart, member session,
 * checkout calls.
 *
 * Canon (Noah, 1 Dec 2026): 1,000 points = EUR 1, points cover any share of
 * an order, every member can buy, card part paid through Stripe. Every amount
 * is computed server-side (place_shop_order / create_shop_checkout); the
 * numbers here are only a preview.
 * Wording rule: "member price", never "discount".
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

export const POINTS_PER_EUR = 1000;
export const POINTS_PER_CENT = POINTS_PER_EUR / 100;
export const EU_COUNTRIES = [
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT',
  'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
] as const;

export type ShopVariant = {
  id: string;
  colour: string;
  size: string | null;
  image_url: string | null;
  in_stock: boolean;
};
export type ShopProductStatus = 'preview' | 'live';
export type ShopProduct = {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  /** null when the product is a preview with the price hidden. */
  price_cents: number | null;
  images: string[];
  sort_order: number;
  /** 'preview' = shown as coming soon, never orderable. */
  status: ShopProductStatus;
  show_price: boolean;
  /** e.g. "Available mid January"; empty = translated "Coming soon". */
  preview_label: string;
  variants: ShopVariant[];
};

/** Only live products with a price can go in the bag. */
export function isOrderable(p: ShopProduct): p is ShopProduct & { price_cents: number } {
  return p.status === 'live' && typeof p.price_cents === 'number';
}
export type ShopShipping = {
  de_cents: number;
  eu_cents: number;
  gb_cents: number;
  free_over_cents: number;
  card_checkout_open: boolean;
};
export type ShopCatalog = { products: ShopProduct[]; shipping: ShopShipping | null };

export type ShipAddress = {
  name: string;
  line1: string;
  line2: string;
  postcode: string;
  city: string;
  country: string;
};

// ── Formatting ────────────────────────────────────────────────────────────
const EUR_LOCALES: Record<string, string> = {
  de: 'de-DE', fr: 'fr-FR', es: 'es-ES', pt: 'pt-PT', it: 'it-IT', nl: 'nl-NL',
  pl: 'pl-PL', tr: 'tr-TR', ru: 'ru-RU', id: 'id-ID', hi: 'hi-IN', zh: 'zh-CN',
  ja: 'ja-JP', ko: 'ko-KR',
};

export function formatEur(cents: number, lang = 'en'): string {
  const locale = EUR_LOCALES[lang.split('-')[0]] ?? 'en-IE';
  const whole = cents % 100 === 0;
  return new Intl.NumberFormat(locale, {
    style: 'currency', currency: 'EUR',
    minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2,
  }).format(cents / 100);
}
export function formatPts(points: number, lang = 'en'): string {
  return new Intl.NumberFormat(lang.startsWith('de') ? 'de-DE' : 'en-GB').format(points);
}
export function centsToPoints(cents: number): number {
  return cents * POINTS_PER_CENT;
}

// ── Pricing preview (mirrors _shop_shipping_cents) ────────────────────────
export function shippingCents(shipping: ShopShipping | null, country: string, subtotalCents: number): number {
  if (!shipping) return 0;
  if (subtotalCents >= shipping.free_over_cents) return 0;
  if (country === 'DE') return shipping.de_cents;
  if (country === 'GB') return shipping.gb_cents;
  return shipping.eu_cents;
}

/** Points the member can apply: whole cents only, never more than the total or the balance. */
export function maxPointsFor(totalCents: number, balance: number): number {
  const capped = Math.min(centsToPoints(totalCents), Math.max(0, balance));
  return Math.floor(capped / POINTS_PER_CENT) * POINTS_PER_CENT;
}

/** Stripe's EUR minimum. A card part between 1 and 49 cents is not chargeable. */
export const MIN_CARD_CENTS = 50;

/**
 * Snap a chosen points amount so the card part is either 0 or at least 50 cents.
 * Rounds down to whole cents first.
 */
export function snapPoints(points: number, totalCents: number, balance: number): number {
  const max = maxPointsFor(totalCents, balance);
  const p = Math.min(Math.max(0, Math.floor(points / POINTS_PER_CENT) * POINTS_PER_CENT), max);
  const card = totalCents - p / POINTS_PER_CENT;
  if (card <= 0 || card >= MIN_CARD_CENTS) return p;
  // Card part would be 1..49 cents: cover it all with points when the balance
  // allows, otherwise leave exactly the minimum on the card.
  if (max === centsToPoints(totalCents)) return max;
  return centsToPoints(Math.max(0, totalCents - MIN_CARD_CENTS));
}

// ── Catalog ───────────────────────────────────────────────────────────────
export async function fetchShopCatalog(): Promise<ShopCatalog> {
  const { data, error } = await supabase.rpc('get_shop_catalog');
  if (error) throw error;
  const d = (data ?? {}) as { products?: ShopProduct[]; shipping?: ShopShipping };
  const products = (d.products ?? []).map((p) => ({
    ...p,
    // Older catalog shape (v1) had no status: everything it returned was live.
    status: (p.status ?? 'live') as ShopProductStatus,
    show_price: p.show_price ?? true,
    preview_label: p.preview_label ?? '',
    images: p.images ?? [],
    variants: p.variants ?? [],
  }));
  return { products, shipping: d.shipping ?? null };
}

export function useShopCatalog(): { catalog: ShopCatalog | null; error: boolean } {
  const [catalog, setCatalog] = useState<ShopCatalog | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    fetchShopCatalog()
      .then((c) => { if (alive) setCatalog(c); })
      .catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, []);
  return { catalog, error };
}

/** First image for a colour: the variant's own photo, else the product's first. */
export function imageFor(product: ShopProduct, colour?: string | null): string | null {
  const v = product.variants.find((x) => x.colour === colour && x.image_url);
  return v?.image_url ?? product.images[0] ?? product.variants.find((x) => x.image_url)?.image_url ?? null;
}

export function coloursOf(product: ShopProduct): string[] {
  return [...new Set(product.variants.map((v) => v.colour))];
}
export function sizesOf(product: ShopProduct): string[] {
  return [...new Set(product.variants.map((v) => v.size).filter((s): s is string => !!s))];
}

// ── Cart (localStorage, shared across tabs) ───────────────────────────────
export type CartLine = { variant_id: string; qty: number };
const CART_KEY = 'libo-shop-cart';
const listeners = new Set<() => void>();
let cartCache: CartLine[] | null = null;

function readCart(): CartLine[] {
  if (cartCache) return cartCache;
  try {
    const raw = JSON.parse(localStorage.getItem(CART_KEY) ?? '[]') as unknown;
    cartCache = Array.isArray(raw)
      ? raw.filter((l): l is CartLine => typeof l?.variant_id === 'string' && Number.isInteger(l?.qty) && l.qty > 0)
      : [];
  } catch {
    cartCache = [];
  }
  return cartCache;
}
function writeCart(lines: CartLine[]) {
  cartCache = lines;
  try { localStorage.setItem(CART_KEY, JSON.stringify(lines)); } catch { /* private mode */ }
  listeners.forEach((l) => l());
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CART_KEY) { cartCache = null; listeners.forEach((l) => l()); }
  });
}

export const cart = {
  get: readCart,
  add(variantId: string, qty = 1) {
    const lines = [...readCart()];
    const i = lines.findIndex((l) => l.variant_id === variantId);
    if (i >= 0) lines[i] = { ...lines[i], qty: Math.min(10, lines[i].qty + qty) };
    else lines.push({ variant_id: variantId, qty: Math.min(10, qty) });
    writeCart(lines.slice(0, 10));
  },
  setQty(variantId: string, qty: number) {
    writeCart(readCart()
      .map((l) => (l.variant_id === variantId ? { ...l, qty: Math.min(10, qty) } : l))
      .filter((l) => l.qty > 0));
  },
  clear() { writeCart([]); },
};

export function useCart(): CartLine[] {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    readCart,
    () => [],
  );
}

export type ResolvedLine = CartLine & { product: ShopProduct & { price_cents: number }; variant: ShopVariant };
/** Lines whose product is no longer live (preview, archived, gone) drop out. */
export function resolveCart(lines: CartLine[], products: ShopProduct[]): ResolvedLine[] {
  const out: ResolvedLine[] = [];
  for (const l of lines) {
    for (const p of products) {
      if (!isOrderable(p)) continue;
      const v = p.variants.find((x) => x.id === l.variant_id);
      if (v) { out.push({ ...l, product: p, variant: v }); break; }
    }
  }
  return out;
}

// ── Member session (email code sign-in, existing members only) ────────────
export function useMemberSession(): { session: Session | null; ready: boolean } {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setReady(true); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  return { session, ready };
}

/** Sends a 6-digit code. shouldCreateUser false: the shop is for app members. */
export async function sendSignInCode(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: false },
  });
  if (error) throw error;
}
export async function verifySignInCode(email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(), token: code.trim(), type: 'email',
  });
  if (error) throw error;
}

export async function fetchPointsBalance(userId: string): Promise<number> {
  const { data } = await supabase.from('user_points_balance').select('balance').eq('user_id', userId).maybeSingle();
  return Number((data as { balance?: number } | null)?.balance ?? 0);
}

// ── Checkout (create_shop_checkout edge function) ─────────────────────────
export type CheckoutResult = {
  ok: boolean;
  error?: string | null;
  order_id?: string;
  status?: 'paid' | 'pending_payment';
  total_cents?: number;
  shipping_cents?: number;
  points_used?: number;
  card_cents?: number;
  client_secret?: string;
};

async function callCheckout(body: Record<string, unknown>): Promise<CheckoutResult> {
  const { data, error } = await supabase.functions.invoke('create_shop_checkout', { body });
  if (error) {
    // Non-2xx: the function's JSON error body is on error.context.
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === 'function') {
      try { return (await ctx.json()) as CheckoutResult; } catch { /* fall through */ }
    }
    return { ok: false, error: 'network' };
  }
  return data as CheckoutResult;
}

export function startCheckout(input: {
  lines: CartLine[]; ship: ShipAddress; points: number; termsAccepted: boolean;
}): Promise<CheckoutResult> {
  return callCheckout({
    action: 'create',
    lines: input.lines,
    ship: input.ship,
    points: input.points,
    terms_accepted: input.termsAccepted,
  });
}
export function cancelCheckout(orderId: string): Promise<CheckoutResult> {
  return callCheckout({ action: 'cancel', order_id: orderId });
}

// ── My orders (get_my_shop_orders) ────────────────────────────────────────
export type MyShopOrderStatus = 'pending_payment' | 'paid' | 'shipped' | 'delivered' | 'refunded';
export type MyShopOrder = {
  id: string;
  status: MyShopOrderStatus;
  created_at: string;
  shipped_at: string | null;
  delivered_at: string | null;
  subtotal_cents: number;
  shipping_cents: number;
  total_cents: number;
  points_used: number;
  card_cents: number;
  carrier: string | null;
  tracking: string | null;
  tracking_url: string | null;
  ship: ShipAddress | null;
  lines: { title: string; colour: string | null; size: string | null; qty: number; image_url: string | null }[];
};

export async function fetchMyShopOrders(): Promise<MyShopOrder[]> {
  const { data, error } = await supabase.rpc('get_my_shop_orders');
  if (error) throw error;
  return (Array.isArray(data) ? data : []) as MyShopOrder[];
}

/** Display names for carrier codes (shop_orders.carrier). */
export const CARRIER_NAMES: Record<string, string> = {
  dhl: 'DHL', deutsche_post: 'Deutsche Post', dpd: 'DPD', hermes: 'Hermes', gls: 'GLS', ups: 'UPS', other: '',
};
