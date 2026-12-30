import { useEffect, useMemo, useRef, useState } from 'react';
import { colors } from '../../theme';
import { DataTable, type Column } from '../../components/admin/DataTable';
import { Field, TextInput, TextArea, Select, Button } from '../../components/admin/FormField';
import { Modal } from '../../components/admin/Modal';
import { PostalEntriesPanel } from '../../components/admin/PostalEntriesPanel';
import { GiveawayMembersPanel } from '../../components/admin/GiveawayMembersPanel';
import { GiveawayWinnersList } from '../../components/admin/GiveawayWinnersList';
import {
  listGiveaways,
  createGiveaway,
  updateGiveaway,
  // Destructive ops go through the *WithReauth wrappers so
  // requireRecentAuth() can challenge the operator before the mutation
  // hits the DB. The ungated `_unsafe` versions exist only for tests.
  deleteGiveawayWithReauth as deleteGiveaway,
  drawGiveawayWinnersWithReauth as drawGiveawayWinners,
  sendGiveawayWinnerEmailWithReauth as sendGiveawayWinnerEmail,
  uploadGiveawayImage,
  listGiveawayWinners,
  translateTexts,
  APP_LANGS,
  APP_LANG_LABEL,
  type AppLang,
  type Giveaway,
  type GiveawayListRow,
  type GiveawayInput,
  type GiveawayTextField,
  type GiveawayTranslations,
  type GiveawayWinnerRow,
} from '../../lib/adminApi';
import { safeUrl } from '../../utils/safeUrl';

type Row = GiveawayListRow;

const STATUS_OPTIONS: Giveaway['status'][] = ['upcoming', 'active', 'drawing', 'completed'];

const h1Style: React.CSSProperties = {
  margin: 0,
  fontFamily: 'Barlow Condensed, sans-serif',
  fontSize: 30,
  fontWeight: 800,
  color: colors.text,
  textTransform: 'uppercase',
  letterSpacing: 0.4,
};

const pageStyle: React.CSSProperties = {
  padding: 28,
  maxWidth: 1400,
  margin: '0 auto',
};

const headerRowStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginBottom: 20,
};

function statusChipStyle(status: Giveaway['status']): React.CSSProperties {
  let bg: string = colors.bg3;
  let fg: string = colors.muted;
  if (status === 'active') {
    bg = colors.accentDim;
    fg = colors.accent;
  } else if (status === 'upcoming') {
    bg = colors.warningDim;
    fg = colors.warning;
  } else if (status === 'completed') {
    bg = colors.successDim;
    fg = colors.success;
  }
  return {
    display: 'inline-block',
    padding: '3px 10px',
    borderRadius: 8,
    background: bg,
    color: fg,
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  };
}

/** Completed, or past its end date (draws are manual since 27 Dec 2026, so status can lag). */
function hasEnded(row: Pick<Giveaway, 'status' | 'ends_at'>): boolean {
  if (row.status === 'completed') return true;
  const end = new Date(row.ends_at).getTime();
  return !isNaN(end) && end < Date.now();
}

function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalDateTimeInput(value: string): string {
  if (!value) return '';
  const d = new Date(value);
  return isNaN(d.getTime()) ? '' : d.toISOString();
}

function formatDateCell(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

type FormState = {
  title: string;
  description: string;
  prize_description: string;
  image_url: string;
  type: Giveaway['type'];
  category: Giveaway['category'];
  status: Giveaway['status'];
  tickets_per_entry: string;
  max_entries_per_user: string;
  winner_count: string;
  starts_at: string;
  ends_at: string;
  featured: boolean;
  min_tier: 'free' | 'premium';
  translations: GiveawayTranslations;
};

const TEXT_FIELDS: GiveawayTextField[] = ['title', 'prize_description', 'description'];
const OTHER_LANGS = APP_LANGS.filter((l) => l !== 'en') as Exclude<AppLang, 'en'>[];

/** The English fields as the app compares them (trimmed, blanks left out). */
function englishOf(form: FormState): Partial<Record<GiveawayTextField, string>> {
  const out: Partial<Record<GiveawayTextField, string>> = {};
  for (const f of TEXT_FIELDS) if (form[f].trim()) out[f] = form[f].trim();
  return out;
}

/**
 * 'none' = no translations, 'stale' = the English changed after translating
 * (the app shows English for the changed fields), 'ok' = members see their language.
 */
function translationState(form: FormState): 'none' | 'stale' | 'ok' {
  const src = form.translations._source;
  if (!src || !OTHER_LANGS.some((l) => form.translations[l]?.title)) return 'none';
  const en = englishOf(form);
  return TEXT_FIELDS.every((f) => (src[f] ?? '').trim() === (en[f] ?? '')) ? 'ok' : 'stale';
}

const EMPTY_FORM: FormState = {
  title: '',
  description: '',
  prize_description: '',
  image_url: '',
  type: 'common',
  category: 'win',
  status: 'upcoming',
  tickets_per_entry: '1',
  max_entries_per_user: '',
  winner_count: '1',
  starts_at: '',
  ends_at: '',
  featured: false,
  min_tier: 'premium', // draws are paid-only since 21 Dec 2026 (Noah); Free is the exception, not the default
  translations: {},
};

function rowToForm(row: Giveaway): FormState {
  return {
    title: row.title,
    description: row.description ?? '',
    prize_description: row.prize_description,
    image_url: row.image_url ?? '',
    type: row.type,
    category: row.category,
    status: row.status,
    tickets_per_entry: String(row.tickets_per_entry),
    max_entries_per_user: row.max_entries_per_user == null ? '' : String(row.max_entries_per_user),
    winner_count: String(row.winner_count),
    starts_at: toLocalDateTimeInput(row.starts_at),
    ends_at: toLocalDateTimeInput(row.ends_at),
    featured: !!row.featured,
    min_tier: row.min_tier === 'premium' ? 'premium' : 'free',
    translations: row.translations && typeof row.translations === 'object' ? row.translations : {},
  };
}

/**
 * `min_tier` is only sent when it carries information: always when the row
 * already has the column (editing a row read after the migration), and when
 * the admin picks Premium. A new Free draw leaves it to the column default
 * ('free'), so saves keep working against a database that predates the
 * column instead of failing on an unknown field.
 */
function formToInput(form: FormState, hasMinTierColumn: boolean): GiveawayInput {
  return {
    ...(hasMinTierColumn || form.min_tier === 'premium' ? { min_tier: form.min_tier } : {}),
    title: form.title.trim(),
    description: form.description.trim() ? form.description.trim() : null,
    prize_description: form.prize_description.trim(),
    image_url: form.image_url.trim() ? form.image_url.trim() : null,
    type: form.type,
    category: form.category,
    status: form.status,
    tickets_per_entry: Number(form.tickets_per_entry) || 0,
    max_entries_per_user: form.max_entries_per_user.trim() ? Number(form.max_entries_per_user) : null,
    winner_count: Number(form.winner_count) || 1,
    starts_at: fromLocalDateTimeInput(form.starts_at),
    ends_at: fromLocalDateTimeInput(form.ends_at),
    featured: form.featured,
    translations: form.translations,
  };
}

export function GiveawaysPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [winners, setWinners] = useState<GiveawayWinnerRow[] | null>(null);
  const [translating, setTranslating] = useState(false);
  const [reviewLang, setReviewLang] = useState<Exclude<AppLang, 'en'>>('de');

  const handleTranslate = async () => {
    const en = englishOf(form);
    if (!en.title || !en.prize_description) {
      setFormError('Write the English title and prize description first.');
      return;
    }
    setTranslating(true);
    setFormError(null);
    try {
      const result = await translateTexts(en);
      // _source = exactly the English these were made from. A later English
      // edit no longer matches it, and the app falls back to English.
      setForm((f) => ({ ...f, translations: { _source: en, ...result } }));
    } catch (err) {
      setFormError((err as Error).message ?? 'Translation failed');
    } finally {
      setTranslating(false);
    }
  };

  const setTranslatedText = (field: GiveawayTextField, value: string) =>
    setForm((f) => ({
      ...f,
      translations: { ...f.translations, [reviewLang]: { ...f.translations[reviewLang], [field]: value } },
    }));
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const refresh = async () => {
    setLoading(true);
    setListError(null);
    try {
      const list = await listGiveaways();
      setRows(list);
    } catch (err) {
      setListError((err as Error).message ?? 'Failed to load giveaways');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormMessage(null);
    setWinners(null);
    setModalOpen(true);
  };

  const openEdit = async (row: Row) => {
    setEditing(row);
    setForm(rowToForm(row));
    setFormError(null);
    setFormMessage(null);
    setWinners(null);
    setModalOpen(true);
    if (hasEnded(row)) {
      try {
        const w = await listGiveawayWinners(row.id);
        setWinners(w);
      } catch {
        // Non-fatal — winners panel just stays empty.
      }
    }
  };

  const closeModal = () => {
    if (saving || uploading || drawing) return;
    setModalOpen(false);
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setFormMessage(null);
    setWinners(null);
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    setFormError(null);
    try {
      const url = await uploadGiveawayImage(file);
      setForm((f) => ({ ...f, image_url: url }));
    } catch (err) {
      setFormError((err as Error).message ?? 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      setFormError('Title is required.');
      return;
    }
    if (!form.prize_description.trim()) {
      setFormError('Prize description is required.');
      return;
    }
    if (!form.starts_at || !form.ends_at) {
      setFormError('Start and end dates are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const hasMinTierColumn = rows.some((r) => 'min_tier' in r);
      const input = formToInput(form, hasMinTierColumn);
      if (editing) {
        await updateGiveaway(editing.id, input);
      } else {
        await createGiveaway(input);
      }
      setModalOpen(false);
      setEditing(null);
      setForm(EMPTY_FORM);
      await refresh();
    } catch (err) {
      setFormError((err as Error).message ?? 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  const handleDraw = async () => {
    if (!editing) return;
    if (editing.status === 'completed') return;
    if (!window.confirm(`Draw ${editing.winner_count} winner(s) for "${editing.title}"? This cannot be undone.`)) return;
    setDrawing(true);
    setFormError(null);
    setFormMessage(null);
    try {
      const n = await drawGiveawayWinners(editing.id);
      setFormMessage(`Drew ${n} winner${n === 1 ? '' : 's'}.`);
      await refresh();
      // Reload the winners list into the panel for the currently open giveaway.
      try {
        const w = await listGiveawayWinners(editing.id);
        setWinners(w);
      } catch {
        // ignore
      }
    } catch (err) {
      setFormError((err as Error).message ?? 'Draw failed');
    } finally {
      setDrawing(false);
    }
  };

  /** Email the winner (after the call) and start their 7-day claim window, then reload the winners. */
  const handleSendWinnerEmail = async (w: GiveawayWinnerRow, resend: boolean) => {
    const result = await sendGiveawayWinnerEmail(w.id, resend);
    try {
      setWinners(await listGiveawayWinners(w.giveaway_id));
    } catch {
      // The email went out; the list just shows the old state until reopened.
    }
    return result;
  };

  const handleDelete = async (row: Row, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Delete giveaway "${row.title}"? This cannot be undone.`)) return;
    try {
      await deleteGiveaway(row.id);
      await refresh();
    } catch (err) {
      setListError((err as Error).message ?? 'Delete failed');
    }
  };

  /**
   * Open the "New giveaway" modal pre-filled with the source row's fields.
   * Dates are cleared (the user must pick a new schedule) and the status is
   * forced back to 'upcoming' so a live giveaway isn't accidentally duplicated
   * into another live one. editing=null so handleSave hits createGiveaway,
   * not updateGiveaway.
   */
  const handleDuplicate = (row: Row, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditing(null);
    setForm({
      ...rowToForm(row),
      title: `${row.title} (copy)`,
      status: 'upcoming',
      starts_at: '',
      ends_at: '',
      featured: false, // never clone "featured" — at most one giveaway should headline
    });
    setFormError(null);
    setFormMessage(null);
    setWinners(null);
    setModalOpen(true);
  };

  const columns: Column<Row>[] = useMemo(
    () => [
      {
        key: 'title',
        header: 'Title',
        render: (r) => {
          const safeImg = safeUrl(r.image_url);
          return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {safeImg ? (
              <img
                src={safeImg}
                alt=""
                style={{ width: 36, height: 36, borderRadius: 8, objectFit: 'cover', background: colors.bg3 }}
              />
            ) : (
              <div style={{ width: 36, height: 36, borderRadius: 8, background: colors.bg3 }} />
            )}
            <div>
              <div style={{ fontWeight: 600, color: colors.text, display: 'flex', alignItems: 'center', gap: 8 }}>
                {r.title}
                {r.featured && (
                  <span
                    title="Headlines the public /giveaway funnel"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 8px',
                      borderRadius: 6,
                      background: colors.accentDim,
                      color: colors.accent,
                      fontSize: 9,
                      fontWeight: 800,
                      letterSpacing: 1.5,
                      textTransform: 'uppercase',
                    }}
                  >
                    ★ Featured
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11, color: colors.muted }}>{r.prize_description}</div>
            </div>
          </div>
          );
        },
        sort: (a, b) => a.title.localeCompare(b.title),
      },
      {
        key: 'status',
        header: 'Status',
        render: (r) => <span style={statusChipStyle(r.status)}>{r.status}</span>,
        sort: (a, b) => a.status.localeCompare(b.status),
      },
      {
        key: 'who',
        header: 'Who',
        render: (r) =>
          r.min_tier === 'premium' ? (
            <span style={{ color: colors.accent, fontSize: 11, fontWeight: 700, textTransform: 'uppercase' }}>
              Premium draw
            </span>
          ) : (
            <span style={{ color: colors.muted }}>All members</span>
          ),
        sort: (a, b) => (a.min_tier ?? 'free').localeCompare(b.min_tier ?? 'free'),
      },
      {
        key: 'winner_count',
        header: 'Winners',
        align: 'right',
        render: (r) => r.winner_count,
        sort: (a, b) => a.winner_count - b.winner_count,
      },
      {
        key: 'entry_count',
        header: 'Joined / qualified',
        align: 'right',
        // Membership rounds write entry rows only when the draw closes, so an
        // open round always has 0 entries. Show who joined (opened the
        // giveaway screen) and who already qualifies (a points-earning workout
        // in the round) instead.
        render: (r) =>
          r.entry_count === 0 && r.joined_count != null ? (
            <span title="Joined = in the round (one points-earning workout joins automatically, or opened the giveaway screen). Qualified = did a workout that earned points in this round. Open the giveaway to see the names. Entries are written at the draw.">
              {r.joined_count} / {r.qualified_count ?? 0}
            </span>
          ) : (
            <span title="Entries recorded at the draw.">{r.entry_count} entries</span>
          ),
        sort: (a, b) => (a.joined_count ?? a.entry_count) - (b.joined_count ?? b.entry_count),
      },
      {
        key: 'starts_at',
        header: 'Starts',
        render: (r) => <span style={{ color: colors.muted, fontSize: 12 }}>{formatDateCell(r.starts_at)}</span>,
        sort: (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
      },
      {
        key: 'ends_at',
        header: 'Ends',
        render: (r) => <span style={{ color: colors.muted, fontSize: 12 }}>{formatDateCell(r.ends_at)}</span>,
        sort: (a, b) => new Date(a.ends_at).getTime() - new Date(b.ends_at).getTime(),
      },
      {
        key: 'actions',
        header: '',
        width: 84,
        align: 'right',
        render: (r) => (
          <div style={{ display: 'inline-flex', gap: 4 }}>
            <button
              onClick={(e) => handleDuplicate(r, e)}
              aria-label={`Duplicate ${r.title}`}
              title="Duplicate giveaway"
              style={{
                background: 'transparent',
                border: 'none',
                color: colors.muted,
                cursor: 'pointer',
                fontSize: 14,
                padding: '4px 6px',
                borderRadius: 6,
                lineHeight: 1,
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.color = colors.accent;
                (e.currentTarget as HTMLButtonElement).style.background = colors.accentDim;
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.color = colors.muted;
                (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
              }}
            >
              ⎘
            </button>
            <button
              onClick={(e) => void handleDelete(r, e)}
              aria-label={`Delete ${r.title}`}
              title="Delete giveaway"
              style={{
                background: 'transparent',
                border: 'none',
                color: colors.muted,
                cursor: 'pointer',
                fontSize: 16,
                padding: 4,
                borderRadius: 6,
                lineHeight: 1,
              }}
              onMouseEnter={(e) => {
                (e.currentTarget as HTMLButtonElement).style.color = colors.error;
                (e.currentTarget as HTMLButtonElement).style.background = colors.errorDim;
              }}
              onMouseLeave={(e) => {
                (e.currentTarget as HTMLButtonElement).style.color = colors.muted;
                (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
              }}
            >
              ×
            </button>
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div style={pageStyle}>
      <div style={headerRowStyle}>
        <h1 style={h1Style}>Giveaways</h1>
        <Button variant="primary" onClick={openCreate}>+ New giveaway</Button>
      </div>

      {listError && (
        <div
          style={{
            padding: 12,
            marginBottom: 16,
            background: colors.errorDim,
            color: colors.error,
            borderRadius: 10,
            border: `1px solid ${colors.error}`,
            fontSize: 13,
          }}
        >
          {listError}
        </div>
      )}

      <DataTable<Row>
        rows={rows}
        columns={columns}
        rowKey={(r) => r.id}
        onRowClick={(r) => void openEdit(r)}
        emptyLabel={loading ? 'Loading…' : 'No giveaways yet. Create the first one.'}
      />

      <Modal open={modalOpen} onClose={closeModal} title={editing ? 'Edit giveaway' : 'New giveaway'} width={720}>
        <form onSubmit={handleSave}>
          <Field label="Title">
            <TextInput
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. April Protein Powder Drop"
              required
            />
          </Field>

          <Field label="Prize description">
            <TextInput
              value={form.prize_description}
              onChange={(e) => setForm({ ...form, prize_description: e.target.value })}
              placeholder="e.g. 1kg tub of Whey Protein"
              required
            />
          </Field>

          <Field label="Description" hint="Optional long-form copy shown on the giveaway detail screen.">
            <TextArea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={3}
            />
          </Field>

          <Field
            label="Other languages"
            hint="Members see the giveaway in their app language. Translate after the English is final, check a few languages, then save."
          >
            {(() => {
              const state = translationState(form);
              const msg =
                state === 'ok'
                  ? 'Translated into all 15 languages.'
                  : state === 'stale'
                    ? 'The English changed since the last translation. Members see English for the changed texts until you translate again.'
                    : 'Not translated yet. Members in other languages see the English text.';
              return (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                    <Button type="button" variant="secondary" onClick={() => void handleTranslate()} disabled={translating || saving}>
                      {translating ? 'Translating… (about 30 s)' : state === 'none' ? 'Translate all languages' : 'Translate again'}
                    </Button>
                    <span style={{ fontSize: 12, color: state === 'ok' ? colors.muted : colors.accent }}>{msg}</span>
                  </div>
                  {state !== 'none' && (
                    <div style={{ border: `1px solid ${colors.border}`, borderRadius: 10, padding: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <span style={{ fontSize: 12, color: colors.muted }}>Check or edit</span>
                        <Select
                          style={{ width: 'auto' }}
                          value={reviewLang}
                          onChange={(e) => setReviewLang(e.target.value as Exclude<AppLang, 'en'>)}
                        >
                          {OTHER_LANGS.map((l) => (
                            <option key={l} value={l}>
                              {APP_LANG_LABEL[l]}
                            </option>
                          ))}
                        </Select>
                      </div>
                      {TEXT_FIELDS.filter((f) => form[f].trim()).map((f) => (
                        <div key={f} style={{ marginBottom: 6 }}>
                          <div style={{ fontSize: 11, color: colors.muted, marginBottom: 2 }}>
                            {f === 'prize_description' ? 'Prize description' : f === 'title' ? 'Title' : 'Description'}
                          </div>
                          {f === 'description' ? (
                            <TextArea
                              value={form.translations[reviewLang]?.[f] ?? ''}
                              onChange={(e) => setTranslatedText(f, e.target.value)}
                              rows={3}
                              dir={reviewLang === 'ar' ? 'rtl' : undefined}
                            />
                          ) : (
                            <TextInput
                              value={form.translations[reviewLang]?.[f] ?? ''}
                              onChange={(e) => setTranslatedText(f, e.target.value)}
                              dir={reviewLang === 'ar' ? 'rtl' : undefined}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </Field>

          <Field label="Image">
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
              {safeUrl(form.image_url) ? (
                <img
                  src={safeUrl(form.image_url) as string}
                  alt="preview"
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: 10,
                    objectFit: 'cover',
                    background: colors.bg3,
                    border: `1px solid ${colors.border}`,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 96,
                    height: 96,
                    borderRadius: 10,
                    background: colors.bg3,
                    border: `1px solid ${colors.border}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: colors.muted,
                    fontSize: 11,
                  }}
                >
                  No image
                </div>
              )}
              <div style={{ flex: 1 }}>
                <TextInput
                  value={form.image_url}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                  placeholder="https://…"
                />
                <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUpload(f);
                    }}
                  />
                  <Button type="button" variant="secondary" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
                    {uploading ? 'Uploading…' : 'Upload image'}
                  </Button>
                  {form.image_url && (
                    <Button type="button" variant="ghost" onClick={() => setForm({ ...form, image_url: '' })}>
                      Clear
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </Field>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {/* "Type" and "Category" removed (Noah, 14 Nov 2026): leftovers from the
                ticket era (only enter_giveaway_with_points reads them; the app
                maps but never shows them). New rows save 'common' / 'win' because
                giveaways.type is NOT NULL; edits keep the row's values. */}
            <Field label="Who is entered in the app" hint="Premium: only Premium members in the app; free route by post (rules #premium).">
              <Select
                value={form.min_tier}
                onChange={(e) => setForm({ ...form, min_tier: e.target.value as FormState['min_tier'] })}
              >
                <option value="free">Free (all members)</option>
                <option value="premium">Premium only</option>
              </Select>
            </Field>
            <Field label="Status">
              <Select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as Giveaway['status'] })}
              >
                {STATUS_OPTIONS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </Field>
          </div>

          {/* "Tickets per entry" and "Max entries per user" removed (Noah, 14 Nov
              2026): only the old ticket-era RPCs read them. Membership rounds
              take entries from the plan + loyalty months + letters. The form
              still saves the row's existing values untouched. */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 12 }}>
            <Field label="Winner count">
              <TextInput
                type="number"
                min={1}
                value={form.winner_count}
                onChange={(e) => setForm({ ...form, winner_count: e.target.value })}
              />
            </Field>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="Starts at">
              <TextInput
                type="datetime-local"
                value={form.starts_at}
                onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                required
              />
            </Field>
            <Field label="Ends at">
              <TextInput
                type="datetime-local"
                value={form.ends_at}
                onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
                required
              />
            </Field>
          </div>

          <Field
            label="Featured on /giveaway funnel"
            hint="When ON, this giveaway is the headline prize on the public liboworld.com/giveaway funnel page. Only one active giveaway can be featured at a time. Flipping a new one ON automatically unmarks any previously featured giveaway."
          >
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 14px',
                borderRadius: 10,
                border: `1px solid ${form.featured ? colors.accent : colors.border}`,
                background: form.featured ? colors.accentDim : colors.bg3,
                cursor: 'pointer',
                userSelect: 'none',
                transition: 'background 0.15s, border-color 0.15s',
              }}
            >
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                style={{
                  width: 18,
                  height: 18,
                  accentColor: colors.accent,
                  cursor: 'pointer',
                }}
              />
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: form.featured ? colors.accent : colors.text,
                  textTransform: 'uppercase',
                  letterSpacing: 1,
                }}
              >
                {form.featured ? 'Featured · headlines public funnel' : 'Not featured'}
              </span>
            </label>
          </Field>

          {editing && editing.entry_mode === 'membership' && (
            <GiveawayMembersPanel giveaway={editing} />
          )}

          {editing && editing.entry_mode === 'membership' && (
            <PostalEntriesPanel
              giveawayId={editing.id}
              startsAt={editing.starts_at}
              endsAt={editing.ends_at}
              drawn={editing.status === 'completed'}
            />
          )}

          {editing && hasEnded(editing) && winners && winners.length > 0 && (
            <div
              style={{
                marginTop: 8,
                marginBottom: 16,
                padding: 12,
                background: colors.bg3,
                border: `1px solid ${colors.border}`,
                borderRadius: 10,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: colors.muted,
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  marginBottom: 6,
                }}
              >
                Winners ({winners.length})
              </div>
              <GiveawayWinnersList
                winners={winners}
                onSendEmail={editing.entry_mode === 'membership' ? handleSendWinnerEmail : undefined}
              />
            </div>
          )}

          {formError && (
            <div
              style={{
                padding: 10,
                marginBottom: 12,
                background: colors.errorDim,
                color: colors.error,
                borderRadius: 10,
                border: `1px solid ${colors.error}`,
                fontSize: 13,
              }}
            >
              {formError}
            </div>
          )}

          {formMessage && (
            <div
              style={{
                padding: 10,
                marginBottom: 12,
                background: colors.successDim,
                color: colors.success,
                borderRadius: 10,
                border: `1px solid ${colors.success}`,
                fontSize: 13,
              }}
            >
              {formMessage}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 8,
              marginTop: 8,
              paddingTop: 16,
              borderTop: `1px solid ${colors.border}`,
            }}
          >
            <div>
              {editing && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleDraw}
                  disabled={editing.status === 'completed' || drawing || saving}
                >
                  {drawing ? 'Drawing…' : editing.status === 'completed' ? 'Winners drawn' : 'Draw winners'}
                </Button>
              )}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Button type="button" variant="ghost" onClick={closeModal} disabled={saving}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving || uploading}>
                {saving ? 'Saving…' : editing ? 'Save changes' : 'Create giveaway'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
