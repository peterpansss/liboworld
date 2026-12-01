import { useCallback, useEffect, useMemo, useState } from 'react';
import { colors } from '../../theme';
import { DataTable, type Column } from '../../components/admin/DataTable';
import { Field, TextInput, TextArea, Select, Button } from '../../components/admin/FormField';
import { Modal } from '../../components/admin/Modal';
import {
  listShopAdmin, listShopOrders, upsertShopProduct, upsertShopVariant, updateShopSettings,
  updateShopOrder, uploadShopImage,
  type AdminShopProduct, type AdminShopVariant, type AdminShopSettings, type AdminShopOrder,
  type AdminShopOrderStatus,
} from '../../lib/shopAdmin';

/**
 * /admin/shop: Libo Essentials.
 *  - Orders: queue, tracking (emails the member), delivered, refund.
 *    A refund returns stock (if not shipped) and points; the CARD part is
 *    refunded by hand in the Stripe dashboard.
 *  - Products: price, active, photos, colours/sizes with stock.
 *  - Settings: shipping fees and the card-checkout switch (legal gate).
 */
const eur = (c: number) => `€${(c / 100).toFixed(c % 100 === 0 ? 0 : 2)}`;
const toCents = (v: string) => Math.round(Number(v.replace(',', '.')) * 100);
const STATUSES: AdminShopOrderStatus[] = ['paid', 'shipped', 'delivered', 'pending_payment', 'refunded', 'expired', 'cancelled'];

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
function OrdersTab() {
  const [status, setStatus] = useState<AdminShopOrderStatus | ''>('paid');
  const [rows, setRows] = useState<AdminShopOrder[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<AdminShopOrder | null>(null);

  const load = useCallback(() => {
    listShopOrders(status || null)
      .then((r) => { setRows(r); setErr(null); })
      .catch((e: Error) => setErr(e.message));
  }, [status]);
  useEffect(load, [load]);

  const columns: Column<AdminShopOrder>[] = [
    { key: 'created', header: 'Ordered', render: (o) => new Date(o.created_at).toLocaleString('de-DE'), sort: (a, b) => a.created_at.localeCompare(b.created_at) },
    { key: 'items', header: 'Items', render: (o) => o.lines.map((l) => `${l.qty}× ${l.title}`).join(', ') },
    { key: 'to', header: 'Ship to', render: (o) => `${o.ship_name}, ${o.ship_city} ${o.ship_country}` },
    { key: 'pts', header: 'Points', align: 'right', render: (o) => o.points_used.toLocaleString('de-DE') },
    { key: 'card', header: 'Card', align: 'right', render: (o) => eur(o.card_cents) },
    { key: 'src', header: 'From', render: (o) => o.source },
    { key: 'status', header: 'Status', render: (o) => o.status },
  ];

  return (
    <div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
        <Select value={status} onChange={(e) => setStatus(e.target.value as AdminShopOrderStatus | '')} style={{ width: 220 }}>
          <option value="">All</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </Select>
        <Button variant="ghost" onClick={load}>Refresh</Button>
      </div>
      {err && <p style={{ color: colors.error }}>{err}</p>}
      <DataTable rows={rows} columns={columns} rowKey={(o) => o.id} onRowClick={setOpen} emptyLabel="No orders" />
      {open && <OrderModal order={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load(); }} />}
    </div>
  );
}

function OrderModal({ order, onClose, onDone }: { order: AdminShopOrder; onClose: () => void; onDone: () => void }) {
  const [tracking, setTracking] = useState(order.tracking ?? '');
  const [note, setNote] = useState(order.admin_note ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async (status: 'shipped' | 'delivered' | 'refunded' | null) => {
    if (status === 'refunded' && !window.confirm(
      order.card_cents > 0
        ? `Refund this order? Points come back now. Refund the card part (${eur(order.card_cents)}) by hand in Stripe.`
        : 'Refund this order? The points go back to the member.',
    )) return;
    setBusy(true); setErr(null);
    try { await updateShopOrder(order.id, status, tracking.trim() || undefined, note.trim() || undefined); onDone(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={`Order ${order.id.slice(0, 8)} · ${order.status}`} width={620}>
      <div style={{ fontSize: 14, lineHeight: 1.7 }}>
        {order.lines.map((l, i) => <div key={i}>{l.qty}× {l.title} · {eur(l.unit_price_cents * l.qty)}</div>)}
        <div style={{ color: colors.muted }}>Shipping {eur(order.shipping_cents)} · Total {eur(order.total_cents)}</div>
        <div style={{ color: colors.muted }}>
          Points {order.points_used.toLocaleString('de-DE')} ({eur(order.points_value_cents)}) · Card {eur(order.card_cents)}
          {order.stripe_payment_intent_id && <> · <code>{order.stripe_payment_intent_id}</code></>}
        </div>
        <div style={{ margin: '12px 0', padding: 12, borderRadius: 10, background: colors.bg3, whiteSpace: 'pre-line' }}>
          {[order.ship_name, order.ship_line1, order.ship_line2, `${order.ship_postcode} ${order.ship_city}`, order.ship_country].filter(Boolean).join('\n')}
        </div>
      </div>
      <Field label="Tracking number (emails the member when marked shipped)">
        <TextInput value={tracking} onChange={(e) => setTracking(e.target.value)} disabled={order.status !== 'paid'} />
      </Field>
      <Field label="Admin note (internal)">
        <TextArea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {err && <p style={{ color: colors.error, fontSize: 13 }}>{err}</p>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {order.status === 'paid' && <Button disabled={busy || !tracking.trim()} onClick={() => run('shipped')}>Mark shipped</Button>}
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
function ProductsTab() {
  const [data, setData] = useState<{ products: AdminShopProduct[]; variants: AdminShopVariant[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    listShopAdmin().then(setData).catch((e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  if (err) return <p style={{ color: colors.error }}>{err}</p>;
  if (!data) return <p style={{ color: colors.muted }}>Loading…</p>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {data.products.map((p) => (
        <ProductCard key={p.id} product={p} variants={data.variants.filter((v) => v.product_id === p.id)} onSaved={load} />
      ))}
    </div>
  );
}

function ProductCard({ product, variants, onSaved }: { product: AdminShopProduct; variants: AdminShopVariant[]; onSaved: () => void }) {
  const [title, setTitle] = useState(product.title);
  const [price, setPrice] = useState(String(product.price_cents / 100));
  const [desc, setDesc] = useState(product.description);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const totalStock = useMemo(() => variants.reduce((n, v) => n + v.stock, 0), [variants]);

  const save = async (patch: Partial<AdminShopProduct>) => {
    setBusy(true); setErr(null);
    try { await upsertShopProduct({ id: product.id, ...patch }); onSaved(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const onImage = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setErr(null);
    try { const url = await uploadShopImage(file); await upsertShopProduct({ id: product.id, images: [url, ...product.images] }); onSaved(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };

  return (
    <section style={{ padding: 20, borderRadius: 16, background: colors.bg2, border: `1px solid ${colors.border}` }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <div>
          <strong style={{ fontSize: 18 }}>{product.title}</strong>
          <span style={{ color: colors.muted, fontSize: 13, marginLeft: 10 }}>/shop/{product.slug} · {variants.length} variants · {totalStock} in stock</span>
        </div>
        <Button
          variant={product.active ? 'warning' : 'primary'} disabled={busy}
          onClick={() => {
            if (!product.active && (product.images.length === 0 || totalStock === 0)
              && !window.confirm('This product has no photo or no stock yet. Show it anyway?')) return;
            save({ active: !product.active });
          }}
        >{product.active ? 'Hide from shop' : 'Show in shop'}</Button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <Field label="Title"><TextInput value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="Full price (€, incl. VAT)" hint={`= ${(toCents(price) * 10 || 0).toLocaleString('de-DE')} points`}>
          <TextInput inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
      </div>
      <Field label="Description"><TextArea value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
        <Button disabled={busy || !(toCents(price) > 0)} onClick={() => save({ title, description: desc, price_cents: toCents(price) })}>Save product</Button>
        <label style={{ fontSize: 13, color: colors.muted }}>
          Add product photo <input type="file" accept="image/*" onChange={(e) => onImage(e.target.files?.[0])} disabled={busy} />
        </label>
        {product.images.map((u) => <img key={u} src={u} alt="" style={{ width: 40, height: 50, objectFit: 'cover', borderRadius: 6 }} />)}
      </div>
      {err && <p style={{ color: colors.error, fontSize: 13 }}>{err}</p>}
      <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ color: colors.muted, textAlign: 'left' }}>
            <th>Colour</th><th>Size</th><th>SKU</th><th>Stock</th><th>Photo</th><th>Active</th><th />
          </tr>
        </thead>
        <tbody>
          {variants.map((v) => <VariantRow key={v.id} variant={v} onSaved={onSaved} />)}
        </tbody>
      </table>
    </section>
  );
}

function VariantRow({ variant, onSaved }: { variant: AdminShopVariant; onSaved: () => void }) {
  const [colour, setColour] = useState(variant.colour);
  const [stock, setStock] = useState(String(variant.stock));
  const [active, setActive] = useState(variant.active);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const dirty = colour !== variant.colour || stock !== String(variant.stock) || active !== variant.active;

  const save = async (patch: Partial<AdminShopVariant>) => {
    setBusy(true); setErr(null);
    try { await upsertShopVariant({ id: variant.id, ...patch }); onSaved(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const onImage = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try { const url = await uploadShopImage(file); await save({ image_url: url }); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };

  return (
    <tr style={{ borderTop: `1px solid ${colors.border}` }}>
      <td><TextInput value={colour} onChange={(e) => setColour(e.target.value)} style={{ width: 120 }} /></td>
      <td>{variant.size || 'One size'}</td>
      <td style={{ color: colors.muted }}>{variant.sku}</td>
      <td><TextInput inputMode="numeric" value={stock} onChange={(e) => setStock(e.target.value.replace(/\D/g, ''))} style={{ width: 70 }} /></td>
      <td>
        {variant.image_url && <img src={variant.image_url} alt="" style={{ width: 32, height: 40, objectFit: 'cover', borderRadius: 4, verticalAlign: 'middle', marginRight: 6 }} />}
        <input type="file" accept="image/*" onChange={(e) => onImage(e.target.files?.[0])} disabled={busy} style={{ width: 160 }} />
      </td>
      <td><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /></td>
      <td>
        <Button variant="secondary" disabled={busy || !dirty || stock === ''} onClick={() => save({ colour, stock: Number(stock), active })}>Save</Button>
        {err && <div style={{ color: colors.error, fontSize: 12 }}>{err}</div>}
      </td>
    </tr>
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
