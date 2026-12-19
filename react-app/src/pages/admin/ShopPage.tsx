import { useCallback, useEffect, useMemo, useState } from 'react';
import { colors } from '../../theme';
import { DataTable, type Column } from '../../components/admin/DataTable';
import { Field, TextInput, TextArea, Select, Button } from '../../components/admin/FormField';
import { Modal } from '../../components/admin/Modal';
import {
  listShopAdmin, listShopOrders, upsertShopProduct, upsertShopVariant, updateShopSettings,
  updateShopOrder, uploadShopImage, reorderShopProducts, reorderShopVariants, SHOP_CARRIERS,
  type AdminShopProduct, type AdminShopVariant, type AdminShopSettings, type AdminShopOrder,
  type AdminShopOrderStatus, type AdminShopProductStatus, type ShopCarrier,
} from '../../lib/shopAdmin';

/**
 * /admin/shop: Libo Essentials. Dimitri's rule: adding a product (a sock, a
 * shirt) must never need code. Everything a member sees comes from here.
 *  - Orders: queue (paid, oldest first), carrier + tracking (emails the
 *    member), delivered, refund, CSV of addresses + items for labels.
 *    A refund returns stock (if not shipped) and points; the CARD part is
 *    refunded by hand in the Stripe dashboard.
 *  - Products: new product, status (draft / preview / live / archived),
 *    price, photos, order; colours/sizes with stock, photo, archive.
 *  - Settings: shipping fees and the card-checkout switch (legal gate).
 */
const eur = (c: number) => `€${(c / 100).toFixed(c % 100 === 0 ? 0 : 2)}`;
const toCents = (v: string) => Math.round(Number(v.replace(',', '.')) * 100);
const pts = (cents: number) => (cents > 0 ? cents * 10 : 0).toLocaleString('de-DE');
const STATUSES: AdminShopOrderStatus[] = ['paid', 'shipped', 'delivered', 'pending_payment', 'refunded', 'expired', 'cancelled'];
const carrierLabel = (c: string | null) => SHOP_CARRIERS.find((x) => x.id === c)?.label ?? '';
/** The shop RPCs raise a bare code as the error message; show it in words. */
const ERROR_TEXT: Record<string, string> = {
  not_authorized: 'Not allowed. Sign in again with your authenticator code.',
  not_found: 'Not found. It may have been changed elsewhere; refresh.',
  invalid_input: 'Something in the form is missing or wrong.',
  invalid_slug: 'The link (slug) can only use lowercase letters, numbers and dashes.',
  invalid_title: 'The title is missing or too long.',
  invalid_price: 'The price must be more than €0.',
  invalid_status: 'That status is not allowed.',
  invalid_label: 'The preview label is too long.',
  invalid_colour: 'The colour is missing or too long.',
  invalid_stock: 'Stock must be a whole number, 0 or more.',
  slug_taken: 'Another product already uses this link (slug).',
  sku_taken: 'Another variant already uses this SKU.',
  variant_exists: 'This colour and size already exists for this product.',
  carrier_required: 'Choose a carrier before marking it shipped.',
  tracking_required: 'Enter the tracking number before marking it shipped.',
  invalid_transition: 'That status change is not possible for this order. Refresh to see its current status.',
};
const errMsg = (e: unknown) => {
  const m = ((e as Error)?.message ?? String(e)).trim();
  return ERROR_TEXT[m] ?? m;
};

const PRODUCT_STATUSES: { id: AdminShopProductStatus; label: string; help: string; colour: string }[] = [
  { id: 'live', label: 'Live', help: 'On sale in the app and on the site. Members can order while stock lasts.', colour: colors.success },
  { id: 'preview', label: 'Preview', help: 'Shown in the app and on the site as coming soon. Nobody can order it.', colour: colors.accent },
  { id: 'draft', label: 'Draft', help: 'Only visible here. Not in the app, not on the site.', colour: colors.muted },
  { id: 'archived', label: 'Archived', help: 'Hidden everywhere. Past orders keep their lines.', colour: colors.dim },
];
/** Slugs that would collide with /shop/bag and /shop/orders. */
const RESERVED_SLUGS = ['bag', 'orders'];
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugify = (s: string) => s
  .toLowerCase()
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 60);
const slugError = (slug: string, taken: string[]) => {
  if (!slug) return 'Needed';
  if (!SLUG_RE.test(slug)) return 'Lowercase letters, numbers and dashes only';
  if (RESERVED_SLUGS.includes(slug)) return `"${slug}" is reserved by the shop`;
  if (taken.includes(slug)) return 'Another product already uses this';
  return null;
};

type Tab = 'orders' | 'products' | 'settings';

export function ShopPage() {
  const [tab, setTab] = useState<Tab>('orders');
  return (
    <div>
      <h1 style={{ fontSize: 28, fontWeight: 800, margin: '0 0 6px' }}>Shop · Libo Essentials</h1>
      <p style={{ color: colors.muted, margin: '0 0 20px', fontSize: 14 }}>
        1,000 points = €1, any share. Every member can buy; stock per colour/size is the only limit.
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
        {(['orders', 'products', 'settings'] as Tab[]).map((t) => (
          <Button key={t} variant={tab === t ? 'primary' : 'ghost'} onClick={() => setTab(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </Button>
        ))}
      </div>
      {tab === 'orders' && <OrdersTab />}
      {tab === 'products' && <ProductsTab />}
      {tab === 'settings' && <SettingsTab />}
    </div>
  );
}

// ── Orders ──────────────────────────────────────────────────────────────────
/** shop_order_lines.title is a snapshot ("Long socks, Black, M"); colour/size come from the variant. */
const lineText = (l: AdminShopOrder['lines'][number]) => `${l.qty}× ${l.title}`;
const lineOptions = (l: AdminShopOrder['lines'][number]) =>
  (l.variant ? `${l.variant.colour} / ${l.variant.size || 'one size'}` : '');

function csvCell(v: string | number | null | undefined): string {
  const s = v == null ? '' : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function downloadOrdersCsv(rows: AdminShopOrder[], status: string) {
  const header = ['order', 'ordered', 'status', 'name', 'line1', 'line2', 'postcode', 'city', 'country', 'items', 'colour_size', 'skus', 'qty_total'];
  const body = rows.map((o) => [
    o.id.slice(0, 8).toUpperCase(),
    o.created_at.slice(0, 10),
    o.status,
    o.ship_name, o.ship_line1, o.ship_line2 ?? '', o.ship_postcode, o.ship_city, o.ship_country,
    o.lines.map(lineText).join(' | '),
    o.lines.map((l) => `${l.qty}× ${lineOptions(l)}`).join(' | '),
    o.lines.map((l) => (l.variant?.sku ? `${l.qty}× ${l.variant.sku}` : '')).filter(Boolean).join(' | '),
    o.lines.reduce((n, l) => n + l.qty, 0),
  ].map(csvCell).join(','));
  // BOM so Excel opens umlauts correctly.
  const blob = new Blob(['﻿' + [header.join(','), ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `libo-shop-${status || 'all'}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function OrdersTab() {
  const [status, setStatus] = useState<AdminShopOrderStatus | ''>('paid');
  const [oldestFirst, setOldestFirst] = useState(true);
  const [rows, setRows] = useState<AdminShopOrder[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<AdminShopOrder | null>(null);

  const load = useCallback(() => {
    listShopOrders(status || null, oldestFirst)
      .then((r) => { setRows(r); setErr(null); })
      .catch((e: Error) => setErr(e.message));
  }, [status, oldestFirst]);
  useEffect(load, [load]);

  const columns: Column<AdminShopOrder>[] = [
    { key: 'created', header: 'Ordered', render: (o) => new Date(o.created_at).toLocaleString('de-DE'), sort: (a, b) => a.created_at.localeCompare(b.created_at) },
    { key: 'items', header: 'Items', render: (o) => o.lines.map(lineText).join(', ') },
    { key: 'to', header: 'Ship to', render: (o) => `${o.ship_name}, ${o.ship_city} ${o.ship_country}` },
    { key: 'pts', header: 'Points', align: 'right', render: (o) => o.points_used.toLocaleString('de-DE') },
    { key: 'card', header: 'Card', align: 'right', render: (o) => eur(o.card_cents) },
    { key: 'src', header: 'From', render: (o) => o.source },
    { key: 'ship', header: 'Parcel', render: (o) => (o.tracking ? `${carrierLabel(o.carrier)} ${o.tracking}`.trim() : '') },
    { key: 'status', header: 'Status', render: (o) => o.status },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <Select value={status} onChange={(e) => setStatus(e.target.value as AdminShopOrderStatus | '')} style={{ width: 200 }} aria-label="Status">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Select value={oldestFirst ? 'old' : 'new'} onChange={(e) => setOldestFirst(e.target.value === 'old')} style={{ width: 170 }} aria-label="Order">
          <option value="old">Oldest first</option>
          <option value="new">Newest first</option>
        </Select>
        <Button variant="ghost" onClick={load}>Refresh</Button>
        <Button variant="secondary" disabled={rows.length === 0} onClick={() => downloadOrdersCsv(rows, status)}>
          Export CSV ({rows.length})
        </Button>
        <span style={{ color: colors.muted, fontSize: 13 }}>Addresses + items of the orders shown, for labels.</span>
      </div>
      {err && <p style={{ color: colors.error }}>{err}</p>}
      <DataTable rows={rows} columns={columns} rowKey={(o) => o.id} onRowClick={setOpen} emptyLabel="No orders" />
      {open && <OrderModal order={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} />}
    </div>
  );
}

function OrderModal({ order, onClose, onDone }: { order: AdminShopOrder; onClose: () => void; onDone: () => void }) {
  const [carrier, setCarrier] = useState<ShopCarrier | ''>(order.carrier ?? '');
  const [tracking, setTracking] = useState(order.tracking ?? '');
  const [note, setNote] = useState(order.admin_note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const canShip = order.status === 'paid';
  // Shipping again on a shipped order corrects carrier + tracking.
  const canFix = order.status === 'shipped';
  const [fixing, setFixing] = useState(false);
  const editParcel = canShip || (canFix && fixing);

  const run = async (status: 'shipped' | 'delivered' | 'refunded' | null) => {
    if (status === 'refunded' && !window.confirm(
      order.card_cents > 0
        ? `Refund this order? Points come back now. Refund the card part (${eur(order.card_cents)}) by hand in Stripe.`
        : 'Refund this order? The points go back to the member.',
    )) return;
    setBusy(true); setErr(null);
    try {
      await updateShopOrder({
        id: order.id, status,
        tracking: status === 'shipped' ? tracking.trim() : undefined,
        carrier: status === 'shipped' && carrier ? carrier : undefined,
        note: note.trim() || undefined,
      });
      onDone();
    } catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={`Order ${order.id.slice(0, 8)} · ${order.status}`} width={640}>
      <div style={{ fontSize: 14, lineHeight: 1.7 }}>
        {order.lines.map((l, i) => <div key={i}>{lineText(l)} · {eur(l.unit_price_cents * l.qty)}</div>)}
        <div style={{ color: colors.muted }}>Shipping {eur(order.shipping_cents)} · Total {eur(order.total_cents)}</div>
        <div style={{ color: colors.muted }}>
          Points {order.points_used.toLocaleString('de-DE')} ({eur(order.points_value_cents)}) · Card {eur(order.card_cents)}
          {order.stripe_payment_intent_id && <> · <code>{order.stripe_payment_intent_id}</code></>}
        </div>
        <div style={{ color: colors.muted }}>
          Ordered {new Date(order.created_at).toLocaleString('de-DE')}
          {order.shipped_at && <> · Shipped {new Date(order.shipped_at).toLocaleDateString('de-DE')}</>}
          {order.delivered_at && <> · Delivered {new Date(order.delivered_at).toLocaleDateString('de-DE')}</>}
        </div>
        <div style={{ margin: '12px 0', padding: 12, borderRadius: 10, background: colors.bg3, whiteSpace: 'pre-line' }}>
          {[order.ship_name, order.ship_line1, order.ship_line2, `${order.ship_postcode} ${order.ship_city}`, order.ship_country].filter(Boolean).join('\n')}
        </div>
      </div>

      {editParcel ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
          <Field label="Carrier">
            <Select value={carrier} onChange={(e) => setCarrier(e.target.value as ShopCarrier | '')}>
              <option value="">Choose…</option>
              {SHOP_CARRIERS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Tracking number" hint="Marking shipped emails the member with a tap-to-track link.">
            <TextInput value={tracking} onChange={(e) => setTracking(e.target.value)} />
          </Field>
        </div>
      ) : order.tracking ? (
        <div style={{ marginBottom: 16, fontSize: 14 }}>
          <span style={{ color: colors.muted }}>Parcel: </span>
          {carrierLabel(order.carrier)} <code>{order.tracking}</code>
          {order.tracking_url && (
            <> · <a href={order.tracking_url} target="_blank" rel="noopener noreferrer" style={{ color: colors.accent }}>Open tracking</a></>
          )}
          {canFix && (
            <> · <button type="button" onClick={() => setFixing(true)} style={{ background: 'none', border: 'none', color: colors.muted, textDecoration: 'underline', cursor: 'pointer', fontSize: 14, padding: 0 }}>Correct</button></>
          )}
        </div>
      ) : null}

      <Field label="Admin note (internal)">
        <TextArea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {err && <p style={{ color: colors.error, fontSize: 13 }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {canShip && (
          <Button disabled={busy || !carrier || !tracking.trim()} onClick={() => run('shipped')}>Mark shipped</Button>
        )}
        {canFix && fixing && (
          <Button disabled={busy || !carrier || !tracking.trim()} onClick={() => run('shipped')}>Save tracking</Button>
        )}
        {order.status === 'shipped' && <Button disabled={busy} onClick={() => run('delivered')}>Mark delivered</Button>}
        <Button variant="secondary" disabled={busy} onClick={() => run(null)}>Save note</Button>
        {['paid', 'shipped', 'delivered'].includes(order.status) && (
          <Button variant="danger" disabled={busy} onClick={() => run('refunded')}>Refund</Button>
        )}
      </div>
    </Modal>
  );
}

// ── Products ────────────────────────────────────────────────────────────────
type ShopData = { products: AdminShopProduct[]; variants: AdminShopVariant[] };

function ProductsTab() {
  const [data, setData] = useState<ShopData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<AdminShopProductStatus | 'all'>('all');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    listShopAdmin().then((d) => { setData(d); setErr(null); }).catch((e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  const ordered = useMemo(
    () => [...(data?.products ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.title.localeCompare(b.title)),
    [data],
  );
  const categories = useMemo(() => [...new Set(ordered.map((p) => p.category).filter(Boolean))].sort(), [ordered]);

  /** Swap with the nearest product in the same status group, then save the full order. */
  const move = async (p: AdminShopProduct, dir: -1 | 1) => {
    const ids = ordered.map((x) => x.id);
    const i = ids.indexOf(p.id);
    let j = i + dir;
    while (j >= 0 && j < ordered.length && ordered[j].status !== p.status) j += dir;
    if (j < 0 || j >= ordered.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setBusy(true); setErr(null);
    try { await reorderShopProducts(ids); load(); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };

  if (err && !data) return <p style={{ color: colors.error }}>{err}</p>;
  if (!data) return <p style={{ color: colors.muted }}>Loading…</p>;

  const groups = PRODUCT_STATUSES
    .filter((s) => filter === 'all' || filter === s.id)
    .map((s) => ({ ...s, items: ordered.filter((p) => p.status === s.id) }));

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <Button onClick={() => setCreating(true)}>+ New product</Button>
        <span style={{ width: 12 }} />
        <Button variant={filter === 'all' ? 'secondary' : 'ghost'} onClick={() => setFilter('all')}>All ({ordered.length})</Button>
        {PRODUCT_STATUSES.map((s) => (
          <Button key={s.id} variant={filter === s.id ? 'secondary' : 'ghost'} onClick={() => setFilter(s.id)}>
            {s.label} ({ordered.filter((p) => p.status === s.id).length})
          </Button>
        ))}
      </div>
      <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 20px' }}>
        The order here is the order in the app and on the site. ↑ ↓ move a product within its group.
      </p>
      {err && <p style={{ color: colors.error }}>{err}</p>}

      {groups.map((g) => (
        <div key={g.id} style={{ marginBottom: 28 }}>
          <h2 style={{ fontSize: 16, margin: '0 0 4px', color: g.colour }}>{g.label} · {g.items.length}</h2>
          <p style={{ color: colors.muted, fontSize: 13, margin: '0 0 12px' }}>{g.help}</p>
          {g.items.length === 0 && <p style={{ color: colors.dim, fontSize: 13 }}>Nothing here.</p>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {g.items.map((p, idx) => (
              <ProductCard
                key={`${p.id}:${p.sort_order}`}
                product={p}
                variants={data.variants.filter((v) => v.product_id === p.id)}
                takenSlugs={ordered.filter((x) => x.id !== p.id).map((x) => x.slug)}
                categories={categories}
                canUp={!busy && idx > 0}
                canDown={!busy && idx < g.items.length - 1}
                onMove={(dir) => move(p, dir)}
                onSaved={load}
              />
            ))}
          </div>
        </div>
      ))}

      {creating && (
        <NewProductModal
          takenSlugs={ordered.map((p) => p.slug)}
          categories={categories}
          nextSort={ordered.length ? Math.max(...ordered.map((p) => p.sort_order)) + 1 : 0}
          onClose={() => setCreating(false)}
          onCreated={() => { setCreating(false); setFilter('all'); load(); }}
        />
      )}
    </div>
  );
}

function PriceField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const cents = toCents(value);
  return (
    <Field label="Full price (€, incl. VAT)" hint={cents > 0 ? `= ${pts(cents)} points (1,000 points = €1)` : 'e.g. 23 or 27.95'}>
      <TextInput inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function CategoryField({ value, onChange, categories, id }: { value: string; onChange: (v: string) => void; categories: string[]; id: string }) {
  return (
    <Field label="Category" hint="e.g. socks, tops, bottoms, accessories">
      <>
        <TextInput list={id} value={value} onChange={(e) => onChange(e.target.value)} />
        <datalist id={id}>{categories.map((c) => <option key={c} value={c} />)}</datalist>
      </>
    </Field>
  );
}

function PhotoStrip({ images, onChange, busy, onUpload }: {
  images: string[]; onChange: (next: string[]) => void; busy: boolean; onUpload: (files: FileList | null) => void;
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 }}>
        Photos (first = cover)
      </div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        {images.map((u, i) => (
          <div key={u} style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
            <img src={u} alt="" style={{ width: 64, height: 80, objectFit: 'cover', borderRadius: 8, border: `1px solid ${i === 0 ? colors.accent : colors.border}` }} />
            <div style={{ display: 'flex', gap: 4 }}>
              <SmallBtn disabled={busy || i === 0} title="Make cover" onClick={() => onChange([u, ...images.filter((x) => x !== u)])}>★</SmallBtn>
              <SmallBtn disabled={busy} title="Remove photo" onClick={() => onChange(images.filter((x) => x !== u))}>✕</SmallBtn>
            </div>
          </div>
        ))}
        <label style={{ fontSize: 13, color: colors.muted }}>
          Add photos <input type="file" accept="image/*" multiple onChange={(e) => { onUpload(e.target.files); e.target.value = ''; }} disabled={busy} />
        </label>
      </div>
    </div>
  );
}

function SmallBtn(props: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      style={{
        padding: '2px 8px', fontSize: 12, borderRadius: 6, background: colors.bg3, color: colors.text,
        border: `1px solid ${colors.border}`, cursor: props.disabled ? 'not-allowed' : 'pointer', opacity: props.disabled ? 0.4 : 1,
      }}
    />
  );
}

async function uploadAll(files: FileList | null): Promise<string[]> {
  const out: string[] = [];
  for (const f of Array.from(files ?? [])) out.push(await uploadShopImage(f));
  return out;
}

function NewProductModal({ takenSlugs, categories, nextSort, onClose, onCreated }: {
  takenSlugs: string[]; categories: string[]; nextSort: number; onClose: () => void; onCreated: () => void;
}) {
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [desc, setDesc] = useState('');
  const [category, setCategory] = useState('');
  const [price, setPrice] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const effSlug = slugTouched ? slug : slugify(title);
  const sErr = slugError(effSlug, takenSlugs);
  const ok = title.trim().length >= 2 && !sErr && toCents(price) > 0 && !busy;

  const onUpload = async (files: FileList | null) => {
    setBusy(true); setErr(null);
    try { const urls = await uploadAll(files); setImages((cur) => [...cur, ...urls]); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };
  const create = async () => {
    setBusy(true); setErr(null);
    try {
      await upsertShopProduct({
        slug: effSlug, title: title.trim(), description: desc.trim(), category: category.trim(),
        price_cents: toCents(price), images, status: 'draft', show_price: true, preview_label: '', sort_order: nextSort,
      });
      onCreated();
    } catch (e) { setErr(errMsg(e)); setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title="New product" width={640}>
      <p style={{ color: colors.muted, fontSize: 13, marginTop: 0 }}>
        Starts as a Draft: nobody sees it until you set it to Preview or Live. Add colours and sizes after creating it.
      </p>
      <Field label="Title"><TextInput value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Long socks" autoFocus /></Field>
      <Field label="Link (slug)" hint={sErr ?? `liboworld.com/shop/${effSlug}`} error={effSlug && sErr ? sErr : null}>
        <TextInput value={effSlug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); }} />
      </Field>
      <Field label="Description"><TextArea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <CategoryField id="shop-new-cats" value={category} onChange={setCategory} categories={categories} />
        <PriceField value={price} onChange={setPrice} />
      </div>
      <PhotoStrip images={images} onChange={setImages} busy={busy} onUpload={onUpload} />
      {err && <p style={{ color: colors.error, fontSize: 13 }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <Button disabled={!ok} onClick={create}>Create product</Button>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </Modal>
  );
}

function ProductCard({ product, variants, takenSlugs, categories, canUp, canDown, onMove, onSaved }: {
  product: AdminShopProduct; variants: AdminShopVariant[]; takenSlugs: string[]; categories: string[];
  canUp: boolean; canDown: boolean; onMove: (dir: -1 | 1) => void; onSaved: () => void;
}) {
  const [title, setTitle] = useState(product.title);
  const [slug, setSlug] = useState(product.slug);
  const [price, setPrice] = useState(String(product.price_cents / 100));
  const [desc, setDesc] = useState(product.description);
  const [category, setCategory] = useState(product.category ?? '');
  const [status, setStatus] = useState<AdminShopProductStatus>(product.status);
  const [showPrice, setShowPrice] = useState(product.show_price);
  const [label, setLabel] = useState(product.preview_label ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const liveVariants = variants.filter((v) => !v.archived);
  const totalStock = liveVariants.reduce((n, v) => n + v.stock, 0);
  const sErr = slugError(slug, takenSlugs);
  const dirty = title !== product.title || slug !== product.slug || toCents(price) !== product.price_cents
    || desc !== product.description || category !== (product.category ?? '') || status !== product.status
    || showPrice !== product.show_price || label !== (product.preview_label ?? '');
  const statusInfo = PRODUCT_STATUSES.find((s) => s.id === status)!;

  const save = async (patch: Partial<AdminShopProduct>) => {
    setBusy(true); setErr(null);
    try { await upsertShopProduct({ id: product.id, ...patch }); onSaved(); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };
  const onSave = () => {
    if (status !== product.status) {
      const warn: string[] = [];
      if (status === 'live' || status === 'preview') {
        if (product.images.length === 0 && !liveVariants.some((v) => v.image_url)) warn.push('it has no photo');
        if (liveVariants.length === 0) warn.push('it has no colours/sizes');
      }
      if (status === 'live' && liveVariants.length > 0 && totalStock === 0) warn.push('nothing is in stock');
      if (status === 'live' && warn.length && !window.confirm(`Put it on sale although ${warn.join(' and ')}?`)) return;
      if (status === 'preview' && warn.length && !window.confirm(`Show it as a preview although ${warn.join(' and ')}?`)) return;
      if (status === 'archived' && !window.confirm('Archive this product? It disappears from the app and the site. Past orders keep it.')) return;
      if (product.status === 'live' && status !== 'live' && status !== 'archived'
        && !window.confirm(`Take it off sale? Members will no longer be able to order it.`)) return;
    }
    save({
      title: title.trim(), slug, description: desc.trim(), category: category.trim(), price_cents: toCents(price),
      status, show_price: showPrice, preview_label: label.trim(),
    });
  };
  /** One-click hide / show / archive in the card header, saved straight away. Waits for unsaved edits so none are lost. */
  const quickTitle = dirty ? 'Save your changes first' : undefined;
  const quickStatus = (next: AdminShopProductStatus) => {
    const ask = next === 'archived' ? `Archive ${product.title}? It disappears from the app and the site. Past orders keep it.`
      : next === 'preview' ? `Show ${product.title} in the app as a preview? Nobody can order it yet.`
      : product.status === 'live' ? `Hide ${product.title}? Members will no longer be able to order it.` : null;
    if (ask && !window.confirm(ask)) return;
    void save({ status: next });
  };
  const onUpload = async (files: FileList | null) => {
    setBusy(true); setErr(null);
    try { const urls = await uploadAll(files); await save({ images: [...product.images, ...urls] }); }
    catch (e) { setErr(errMsg(e)); setBusy(false); }
  };

  return (
    <section style={{ padding: 20, borderRadius: 16, background: colors.bg2, border: `1px solid ${colors.border}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <div>
          <strong style={{ fontSize: 18 }}>{product.title}</strong>
          <span style={{ color: colors.muted, fontSize: 13, marginLeft: 10 }}>
            /shop/{product.slug} · {liveVariants.length} variants · {totalStock} in stock
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
          {(product.status === 'live' || product.status === 'preview') && (
            <Button variant="secondary" disabled={busy || dirty} title={quickTitle} onClick={() => quickStatus('draft')}>Hide</Button>
          )}
          {product.status === 'draft' && (
            <Button variant="secondary" disabled={busy || dirty} title={quickTitle} onClick={() => quickStatus('preview')}>Show as preview</Button>
          )}
          {product.status === 'archived'
            ? <Button variant="secondary" disabled={busy || dirty} title={quickTitle} onClick={() => quickStatus('draft')}>Restore (stays hidden)</Button>
            : <Button variant="ghost" disabled={busy || dirty} title={quickTitle} onClick={() => quickStatus('archived')}>Archive</Button>}
          <SmallBtn disabled={!canUp} title="Move up" onClick={() => onMove(-1)}>↑</SmallBtn>
          <SmallBtn disabled={!canDown} title="Move down" onClick={() => onMove(1)}>↓</SmallBtn>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Field label="Title"><TextInput value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <PriceField value={price} onChange={setPrice} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Field label="Link (slug)" error={slug !== product.slug ? sErr : null} hint={`liboworld.com/shop/${slug}`}>
          <TextInput value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} />
        </Field>
        <CategoryField id={`shop-cats-${product.id}`} value={category} onChange={setCategory} categories={categories} />
      </div>
      <Field label="Description"><TextArea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12, alignItems: 'start' }}>
        <Field label="Status" hint={statusInfo.help}>
          <Select value={status} onChange={(e) => setStatus(e.target.value as AdminShopProductStatus)}>
            {PRODUCT_STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </Select>
        </Field>
        {status === 'preview' && (
          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
            <Field label="Preview label" hint='Empty shows "Coming soon" in the member’s language.'>
              <TextInput value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Available mid January" maxLength={60} />
            </Field>
            <Field label="Price in preview">
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, paddingTop: 10 }}>
                <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
                Show price
              </label>
            </Field>
          </div>
        )}
      </div>

      <PhotoStrip
        images={product.images}
        busy={busy}
        onChange={(next) => save({ images: next })}
        onUpload={onUpload}
      />

      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <Button
          disabled={busy || !dirty || !(toCents(price) > 0) || title.trim().length < 2 || (slug !== product.slug && !!sErr)}
          onClick={onSave}
        >Save product</Button>
        {dirty && <span style={{ color: colors.warning, fontSize: 13 }}>Unsaved changes</span>}
      </div>
      {err && <p style={{ color: colors.error, fontSize: 13 }}>{err}</p>}

      <VariantsTable
        productId={product.id}
        variants={variants}
        showArchived={showArchived}
        onToggleArchived={() => setShowArchived((v) => !v)}
        onSaved={onSaved}
      />
    </section>
  );
}

function VariantsTable({ productId, variants, showArchived, onToggleArchived, onSaved }: {
  productId: string; variants: AdminShopVariant[]; showArchived: boolean; onToggleArchived: () => void; onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const sorted = useMemo(
    () => [...variants].sort((a, b) => a.sort_order - b.sort_order || a.colour.localeCompare(b.colour)),
    [variants],
  );
  const active = sorted.filter((v) => !v.archived);
  const archived = sorted.filter((v) => v.archived);

  const move = async (v: AdminShopVariant, dir: -1 | 1) => {
    const list = [...active];
    const i = list.findIndex((x) => x.id === v.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setBusy(true); setErr(null);
    try { await reorderShopVariants(list); onSaved(); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };

  return (
    <div>
      <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ color: colors.muted, textAlign: 'left' }}>
            <th>Colour</th><th>Size</th><th>SKU</th><th>Stock</th><th>Photo</th><th>Order</th><th />
          </tr>
        </thead>
        <tbody>
          {active.map((v, i) => (
            <VariantRow
              key={`${v.id}:${v.sort_order}`} variant={v} onSaved={onSaved}
              canUp={!busy && i > 0} canDown={!busy && i < active.length - 1} onMove={(dir) => move(v, dir)}
            />
          ))}
          {showArchived && archived.map((v) => <VariantRow key={v.id} variant={v} onSaved={onSaved} />)}
          {active.length === 0 && (
            <tr><td colSpan={7} style={{ color: colors.dim, padding: '8px 0' }}>No colours or sizes yet. Add one below.</td></tr>
          )}
        </tbody>
      </table>
      {err && <p style={{ color: colors.error, fontSize: 13 }}>{err}</p>}
      {archived.length > 0 && (
        <button type="button" onClick={onToggleArchived} style={{ background: 'none', border: 'none', color: colors.muted, fontSize: 13, padding: '8px 0', cursor: 'pointer', textDecoration: 'underline' }}>
          {showArchived ? 'Hide' : 'Show'} {archived.length} archived
        </button>
      )}
      <AddVariants productId={productId} existing={sorted} onSaved={onSaved} />
    </div>
  );
}

function VariantRow({ variant, onSaved, canUp, canDown, onMove }: {
  variant: AdminShopVariant; onSaved: () => void; canUp?: boolean; canDown?: boolean; onMove?: (dir: -1 | 1) => void;
}) {
  const [colour, setColour] = useState(variant.colour);
  const [sku, setSku] = useState(variant.sku ?? '');
  const [stock, setStock] = useState(String(variant.stock));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dirty = colour !== variant.colour || stock !== String(variant.stock) || sku !== (variant.sku ?? '');

  const save = async (patch: Partial<AdminShopVariant>) => {
    setBusy(true); setErr(null);
    try { await upsertShopVariant({ id: variant.id, ...patch }); onSaved(); }
    catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };
  const onImage = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setErr(null);
    try { const url = await uploadShopImage(file); await save({ image_url: url }); }
    catch (e) { setErr(errMsg(e)); setBusy(false); }
  };

  return (
    <tr style={{ borderTop: `1px solid ${colors.border}`, opacity: variant.archived ? 0.55 : 1 }}>
      <td><TextInput value={colour} onChange={(e) => setColour(e.target.value)} style={{ width: 120 }} disabled={variant.archived} /></td>
      <td>{variant.size || 'One size'}</td>
      <td><TextInput value={sku} onChange={(e) => setSku(e.target.value)} style={{ width: 120 }} disabled={variant.archived} placeholder="auto" /></td>
      <td><TextInput inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))} style={{ width: 70 }} disabled={variant.archived} /></td>
      <td>
        {variant.image_url && <img src={variant.image_url} alt="" style={{ width: 32, height: 40, objectFit: 'cover', borderRadius: 4, verticalAlign: 'middle', marginRight: 6 }} />}
        {!variant.archived && <input type="file" accept="image/*" onChange={(e) => onImage(e.target.files?.[0])} disabled={busy} style={{ width: 160 }} />}
        {!variant.archived && variant.image_url && (
          <SmallBtn disabled={busy} title="Remove this colour's photo; the product's main photo shows instead" onClick={() => void save({ image_url: null })}>
            Remove photo
          </SmallBtn>
        )}
      </td>
      <td>
        {onMove && (
          <span style={{ display: 'inline-flex', gap: 4 }}>
            <SmallBtn disabled={!canUp} title="Move up" onClick={() => onMove(-1)}>↑</SmallBtn>
            <SmallBtn disabled={!canDown} title="Move down" onClick={() => onMove(1)}>↓</SmallBtn>
          </span>
        )}
      </td>
      <td style={{ whiteSpace: 'nowrap' }}>
        {!variant.archived && (
          <Button variant="secondary" disabled={busy || !dirty || stock === '' || !colour.trim()} onClick={() => save({ colour: colour.trim(), stock: Number(stock), ...(sku.trim() ? { sku: sku.trim() } : {}) })}>Save</Button>
        )}{' '}
        {variant.archived ? (
          <Button variant="ghost" disabled={busy} onClick={() => save({ archived: false })}>Restore</Button>
        ) : (
          <Button
            variant="ghost" disabled={busy}
            onClick={() => { if (window.confirm(`Archive ${variant.colour}${variant.size ? `, ${variant.size}` : ''}? Members can no longer pick it; past orders keep it.`)) save({ archived: true }); }}
          >Archive</Button>
        )}
        {err && <div style={{ color: colors.error, fontSize: 12 }}>{err}</div>}
      </td>
    </tr>
  );
}

/** Add one colour in one or more sizes: "S, M, L, XL"; empty = one size. */
function AddVariants({ productId, existing, onSaved }: { productId: string; existing: AdminShopVariant[]; onSaved: () => void }) {
  const [colour, setColour] = useState('');
  const [sizes, setSizes] = useState('');
  const [stock, setStock] = useState('0');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const sizeList = [...new Set(sizes.split(',').map((s) => s.trim()).filter(Boolean))];
  const wanted: (string | null)[] = sizeList.length ? sizeList : [null];
  const clash = wanted.filter((s) => existing.some((v) => v.colour.toLowerCase() === colour.trim().toLowerCase() && (v.size || null) === s));

  const add = async () => {
    setBusy(true); setErr(null);
    try {
      let order = existing.length ? Math.max(...existing.map((v) => v.sort_order)) + 1 : 0;
      for (const size of wanted) {
        await upsertShopVariant({ product_id: productId, colour: colour.trim(), size, stock: Number(stock) || 0, sort_order: order++ });
      }
      setColour(''); setSizes(''); setStock('0');
      onSaved();
    } catch (e) { setErr(errMsg(e)); }
    finally { setBusy(false); }
  };

  return (
    <div style={{ marginTop: 12, padding: 12, borderRadius: 12, background: colors.bg3, display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
      <div style={{ width: 150 }}><Field label="Colour"><TextInput value={colour} onChange={(e) => setColour(e.target.value)} placeholder="Black" /></Field></div>
      <div style={{ width: 220 }}>
        <Field label="Sizes" hint="Comma separated. Empty = one size.">
          <TextInput value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="S, M, L, XL" />
        </Field>
      </div>
      <div style={{ width: 110 }}>
        <Field label="Stock each"><TextInput inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))} /></Field>
      </div>
      <div style={{ marginBottom: 16 }}>
        <Button variant="secondary" disabled={busy || !colour.trim() || clash.length > 0} onClick={add}>
          Add {wanted.length > 1 ? `${wanted.length} variants` : 'variant'}
        </Button>
        {clash.length > 0 && <div style={{ color: colors.warning, fontSize: 12, marginTop: 4 }}>Already exists: {clash.map((s) => s ?? 'one size').join(', ')}</div>}
        {err && <div style={{ color: colors.error, fontSize: 12, marginTop: 4 }}>{err}</div>}
      </div>
    </div>
  );
}

// ── Settings ────────────────────────────────────────────────────────────────
function SettingsTab() {
  const [s, setS] = useState<AdminShopSettings | null>(null);
  const [form, setForm] = useState({ de: '', eu: '', gb: '', free: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(() => {
    listShopAdmin().then(({ settings }) => {
      setS(settings);
      if (settings) {
        setForm({
          de: String(settings.ship_de_cents / 100), eu: String(settings.ship_eu_cents / 100),
          gb: String(settings.ship_gb_cents / 100), free: String(settings.free_ship_over_cents / 100),
        });
      }
    }).catch((e: Error) => setMsg(e.message));
  }, []);
  useEffect(load, [load]);

  const save = async (patch: Partial<AdminShopSettings>) => {
    setBusy(true); setMsg(null);
    try { await updateShopSettings(patch); setMsg('Saved'); load(); }
    catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  };

  if (!s) return <p style={{ color: colors.muted }}>{msg ?? 'Loading…'}</p>;
  return (
    <div style={{ maxWidth: 560 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Shipping Germany (€)"><TextInput value={form.de} onChange={(e) => setForm({ ...form, de: e.target.value })} /></Field>
        <Field label="Shipping other EU (€)"><TextInput value={form.eu} onChange={(e) => setForm({ ...form, eu: e.target.value })} /></Field>
        <Field label="Shipping UK (€, points-only orders)"><TextInput value={form.gb} onChange={(e) => setForm({ ...form, gb: e.target.value })} /></Field>
        <Field label="Free shipping from (€)"><TextInput value={form.free} onChange={(e) => setForm({ ...form, free: e.target.value })} /></Field>
      </div>
      <Button disabled={busy} onClick={() => save({
        ship_de_cents: toCents(form.de), ship_eu_cents: toCents(form.eu),
        ship_gb_cents: toCents(form.gb), free_ship_over_cents: toCents(form.free),
      })}>Save shipping</Button>

      <div style={{ marginTop: 28, padding: 16, borderRadius: 12, border: `1px solid ${s.card_checkout_open ? colors.success : colors.border}` }}>
        <strong>Card checkout is {s.card_checkout_open ? 'OPEN' : 'CLOSED'}</strong>
        <p style={{ color: colors.muted, fontSize: 13, lineHeight: 1.6 }}>
          While closed, members can only order when points cover the whole order. Open it only once the legal
          gate is done: VerpackG (LUCID) registration, Shop Terms checked by a lawyer, OSS VAT, Stripe live keys
          and the payment_intent.canceled webhook event.
        </p>
        <Button
          variant={s.card_checkout_open ? 'danger' : 'warning'} disabled={busy}
          onClick={() => {
            if (!s.card_checkout_open && !window.confirm('Open card payments? Members will be charged real money.')) return;
            save({ card_checkout_open: !s.card_checkout_open });
          }}
        >{s.card_checkout_open ? 'Close card checkout' : 'Open card checkout'}</Button>
      </div>
      {msg && <p style={{ color: colors.muted, fontSize: 13 }}>{msg}</p>}
    </div>
  );
}
