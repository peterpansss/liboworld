import { useCallback, useEffect, useState } from 'react';
import {
  listReportedFoods,
  resolveReportedFood,
  type ReportedFood,
  type ResolveFoodAction,
  type ResolveFoodValues,
} from '../../lib/adminApi';
import { Field, TextInput, Select, Button } from '../../components/admin/FormField';
import { colors } from '../../theme';

// Foods members reported in the calorie tracker (wrong kcal, wrong product,
// wrong portion). Backed by admin_list_reported_foods() and
// admin_resolve_food() from the food catalogue migration in libo-app-v2.
// Generic (BLS) foods can be restored or corrected but never deleted.

const h1Style: React.CSSProperties = {
  fontFamily: 'Barlow Condensed, sans-serif',
  fontSize: 38,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
  margin: '0 0 6px 0',
  color: colors.text,
};

const errorBannerStyle: React.CSSProperties = {
  background: colors.errorDim,
  color: colors.error,
  border: `1px solid ${colors.error}`,
  borderRadius: 10,
  padding: '10px 14px',
  marginBottom: 14,
  fontSize: 13,
};

const successBannerStyle: React.CSSProperties = {
  background: colors.successDim,
  color: colors.success,
  border: `1px solid ${colors.success}`,
  borderRadius: 10,
  padding: '10px 14px',
  marginBottom: 14,
  fontSize: 13,
};

const cardStyle: React.CSSProperties = {
  background: colors.bg2,
  border: `1px solid ${colors.border}`,
  borderRadius: 16,
  padding: 20,
  marginBottom: 12,
};

const metaLabelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  color: colors.muted,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
};

function Badge({ tone, children }: { tone: 'muted' | 'accent' | 'warning'; children: React.ReactNode }) {
  const style: Record<typeof tone, React.CSSProperties> = {
    muted: { background: colors.bg3, color: colors.muted },
    accent: { background: colors.accentDim, color: colors.accent },
    warning: { background: colors.warningDim, color: colors.warning },
  };
  return (
    <span
      style={{
        display: 'inline-block',
        padding: '3px 10px',
        borderRadius: 8,
        fontSize: 11,
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
        ...style[tone],
      }}
    >
      {children}
    </span>
  );
}

const fmt = (n: number | null, digits = 1) =>
  n === null || Number.isNaN(n) ? '-' : Number.isInteger(n) ? String(n) : n.toFixed(digits);

const fmtTime = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : '-');

/** Turn the RPC's result code into something an admin can act on. */
function describeResult(action: ResolveFoodAction, result: string, name: string): { tone: 'ok' | 'err'; text: string } {
  if (result === 'ok') {
    const verb = action === 'restore' ? 'Restored' : action === 'update' ? 'Corrected' : 'Deleted';
    return { tone: 'ok', text: `${verb}: ${name}` };
  }
  if (result === 'not_allowed') {
    return { tone: 'err', text: `${name}: generic foods from the BLS catalogue cannot be deleted. Correct or restore it instead.` };
  }
  if (result === 'implausible' || result === 'invalid') {
    return {
      tone: 'err',
      text: `${name}: the server rejected these values as implausible and saved nothing. Check that protein, carbs and fat fit the calories (roughly 4, 4 and 9 kcal per gram) and try again.`,
    };
  }
  return { tone: 'err', text: `${name}: ${result || 'unknown result from the server'}` };
}

type Draft = { name: string; brand: string; kcal: string; p: string; c: string; f: string; serving: string };

const toDraft = (r: ReportedFood): Draft => ({
  name: r.name,
  brand: r.brand ?? '',
  kcal: r.kcal100 === null ? '' : String(r.kcal100),
  p: r.p100 === null ? '' : String(r.p100),
  c: r.c100 === null ? '' : String(r.c100),
  f: r.f100 === null ? '' : String(r.f100),
  serving: r.serving_g === null ? '' : String(r.serving_g),
});

const parseNum = (s: string): number | null => {
  const t = s.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

function draftToValues(d: Draft): { values: ResolveFoodValues | null; error: string | null } {
  const name = d.name.trim();
  if (!name) return { values: null, error: 'Name is required.' };
  const kcal = parseNum(d.kcal);
  const p = parseNum(d.p);
  const c = parseNum(d.c);
  const f = parseNum(d.f);
  const serving = parseNum(d.serving);
  for (const [label, v] of [
    ['Calories', kcal],
    ['Protein', p],
    ['Carbs', c],
    ['Fat', f],
  ] as const) {
    if (v === null) return { values: null, error: `${label} per 100 g is required.` };
    if (Number.isNaN(v) || v < 0) return { values: null, error: `${label} must be a number of 0 or more.` };
  }
  if (serving !== null && (Number.isNaN(serving) || serving <= 0)) {
    return { values: null, error: 'Portion must be a number above 0, or empty.' };
  }
  return {
    values: {
      name,
      brand: d.brand.trim() || null,
      kcal100: kcal as number,
      p100: p as number,
      c100: c as number,
      f100: f as number,
      serving_g: serving,
    },
    error: null,
  };
}

function FoodCard({
  food,
  onAction,
}: {
  food: ReportedFood;
  onAction: (food: ReportedFood, action: ResolveFoodAction, values?: ResolveFoodValues) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => toDraft(food));
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState<ResolveFoodAction | null>(null);

  const isGeneric = food.kind === 'generic';
  const reasons = food.reasons ?? {};

  const run = async (action: ResolveFoodAction, values?: ResolveFoodValues) => {
    setBusy(action);
    try {
      const ok = await onAction(food, action, values);
      if (ok && action === 'update') setEditing(false);
    } finally {
      setBusy(null);
    }
  };

  const save = () => {
    const { values, error } = draftToValues(draft);
    setFormError(error);
    if (values) void run('update', values);
  };

  const remove = () => {
    if (isGeneric) return;
    const label = food.brand ? `${food.name} (${food.brand})` : food.name;
    if (!window.confirm(`Delete "${label}" from the food catalogue?\n\nMembers will no longer find it. This cannot be undone.`)) return;
    void run('delete');
  };

  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, [k]: e.target.value });

  return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 10 }}>
        <div style={{ fontWeight: 700, color: colors.text, fontSize: 15 }}>
          {food.name}
          {food.brand && <span style={{ color: colors.muted, fontWeight: 600 }}> · {food.brand}</span>}
        </div>
        <Badge tone={isGeneric ? 'muted' : 'accent'}>{isGeneric ? 'Generic' : 'Product'}</Badge>
        {food.hidden_at && <Badge tone="warning">Hidden</Badge>}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 24px', fontSize: 13, color: colors.text, marginBottom: 10 }}>
        <div>
          <span style={metaLabelStyle}>Barcode</span> <span style={{ fontFamily: 'monospace' }}>{food.barcode || '-'}</span>
        </div>
        <div>
          <span style={metaLabelStyle}>Per 100 g</span> {fmt(food.kcal100, 0)} kcal · P {fmt(food.p100)} g · C {fmt(food.c100)} g · F{' '}
          {fmt(food.f100)} g
        </div>
        <div>
          <span style={metaLabelStyle}>Portion</span> {food.serving_g === null ? '-' : `${fmt(food.serving_g)} g`}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 24px', fontSize: 13, color: colors.text, marginBottom: 14 }}>
        <div>
          <span style={metaLabelStyle}>Reports</span> <strong>{food.report_count}</strong>{' '}
          <span style={{ color: colors.muted }}>
            (Wrong calories {reasons.kcal ?? 0} · Wrong product {reasons.product ?? 0} · Wrong portion {reasons.portion ?? 0})
          </span>
        </div>
        <div>
          <span style={metaLabelStyle}>Last reported</span> {fmtTime(food.last_reported_at)}
        </div>
        {food.hidden_at && (
          <div>
            <span style={metaLabelStyle}>Hidden since</span> {fmtTime(food.hidden_at)}
          </div>
        )}
      </div>

      {editing && (
        <div style={{ borderTop: `1px solid ${colors.border}`, paddingTop: 14, marginBottom: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0 12px' }}>
            <Field label="Name">
              <TextInput value={draft.name} onChange={set('name')} />
            </Field>
            <Field label="Brand">
              <TextInput value={draft.brand} onChange={set('brand')} placeholder="Optional" />
            </Field>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '0 12px' }}>
            <Field label="kcal / 100 g">
              <TextInput inputMode="decimal" value={draft.kcal} onChange={set('kcal')} />
            </Field>
            <Field label="Protein g / 100 g">
              <TextInput inputMode="decimal" value={draft.p} onChange={set('p')} />
            </Field>
            <Field label="Carbs g / 100 g">
              <TextInput inputMode="decimal" value={draft.c} onChange={set('c')} />
            </Field>
            <Field label="Fat g / 100 g">
              <TextInput inputMode="decimal" value={draft.f} onChange={set('f')} />
            </Field>
            <Field label="Portion g">
              <TextInput inputMode="decimal" value={draft.serving} onChange={set('serving')} placeholder="Optional" />
            </Field>
          </div>
          {formError && <div style={{ color: colors.error, fontSize: 13, marginBottom: 10 }}>{formError}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <Button onClick={save} disabled={busy !== null}>
              {busy === 'update' ? 'Saving…' : 'Save values'}
            </Button>
            <Button
              variant="ghost"
              disabled={busy !== null}
              onClick={() => {
                setEditing(false);
                setDraft(toDraft(food));
                setFormError(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        <Button variant="secondary" onClick={() => void run('restore')} disabled={busy !== null}>
          {busy === 'restore' ? 'Restoring…' : 'Restore'}
        </Button>
        {!editing && (
          <Button
            variant="secondary"
            onClick={() => {
              setDraft(toDraft(food));
              setFormError(null);
              setEditing(true);
            }}
            disabled={busy !== null}
          >
            Correct values
          </Button>
        )}
        <Button
          variant="danger"
          onClick={remove}
          disabled={isGeneric || busy !== null}
          title={isGeneric ? 'Generic BLS foods cannot be deleted' : undefined}
        >
          {busy === 'delete' ? 'Deleting…' : 'Delete'}
        </Button>
      </div>
    </div>
  );
}

type Filter = 'all' | 'hidden';

export function ReportedFoodsPage() {
  const [rows, setRows] = useState<ReportedFood[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listReportedFoods();
      setRows(data);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load reported foods');
    } finally {
      setLoading(false);
    }
  }, []);

  // First load. setState only runs in the promise callbacks, never synchronously in the effect.
  useEffect(() => {
    let alive = true;
    listReportedFoods()
      .then((data) => alive && setRows(data))
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : 'Could not load reported foods'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const onAction = async (food: ReportedFood, action: ResolveFoodAction, values?: ResolveFoodValues) => {
    setMsg(null);
    const label = food.brand ? `${food.name} (${food.brand})` : food.name;
    try {
      const result = await resolveReportedFood(food.id, action, values);
      const described = describeResult(action, result, label);
      setMsg(described);
      if (described.tone === 'ok') await refresh();
      return described.tone === 'ok';
    } catch (e) {
      setMsg({ tone: 'err', text: `${label}: ${e instanceof Error ? e.message : 'action failed'}` });
      return false;
    }
  };

  const visible = (rows ?? []).filter((r) => (filter === 'hidden' ? r.hidden_at !== null : true));
  const hiddenCount = (rows ?? []).filter((r) => r.hidden_at !== null).length;

  return (
    <div>
      <h1 style={h1Style}>Reported foods</h1>
      <p style={{ color: colors.muted, marginTop: 0, marginBottom: 20, maxWidth: 640, lineHeight: 1.5 }}>
        Foods members reported in the calorie tracker. Enough reports hide a food from search until you restore it,
        correct its values or delete it. Generic foods from the BLS catalogue can be corrected but not deleted.
      </p>

      {loadError && <div style={errorBannerStyle}>{loadError}</div>}
      {msg && (
        <div style={{ ...(msg.tone === 'ok' ? successBannerStyle : errorBannerStyle), display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <span>{msg.text}</span>
          <button
            onClick={() => setMsg(null)}
            aria-label="Dismiss"
            style={{ background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 18, lineHeight: 1, padding: 0 }}
          >
            ×
          </button>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
        <label style={metaLabelStyle}>Show</label>
        <div style={{ width: 200 }}>
          <Select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
            <option value="all">All reported</option>
            <option value="hidden">Hidden only</option>
          </Select>
        </div>
        {rows && (
          <span style={{ color: colors.dim, fontSize: 12 }}>
            {rows.length} reported · {hiddenCount} hidden
          </span>
        )}
        <Button variant="ghost" onClick={() => void refresh()} disabled={loading}>
          {loading ? 'Loading…' : 'Refresh'}
        </Button>
      </div>

      {!rows && !loadError && <div style={{ color: colors.muted }}>Loading…</div>}
      {rows && visible.length === 0 && (
        <div style={{ ...cardStyle, textAlign: 'center', color: colors.muted, padding: 40 }}>
          {filter === 'hidden' && rows.length > 0 ? 'No hidden foods.' : 'No reported foods.'}
        </div>
      )}
      {visible.map((r) => (
        <FoodCard key={`${r.id}-${r.hidden_at ?? ''}-${r.kcal100}-${r.name}-${r.report_count}`} food={r} onAction={onAction} />
      ))}
    </div>
  );
}
