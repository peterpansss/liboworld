import { useEffect, useState } from 'react';
import {
  APP_VERSION_PATTERN,
  fetchAppVersionRules,
  updateAppVersionRule,
  type AppVersionRule,
} from '../../lib/adminApi';
import { Field, TextInput, Button } from '../../components/admin/FormField';
import { colors } from '../../theme';

// Edits public.app_version_rules. The mobile app reads it on launch and on every
// foreground and compares it to the installed STORE version (not the OTA):
//   below "Minimum"  → full-screen "update to carry on", no way past it
//   below "Latest"   → same screen with "Later" (hidden for a day)
// See libo-app-v2/src/lib/appVersion.ts.

const h1Style: React.CSSProperties = {
  fontFamily: 'Barlow Condensed, sans-serif',
  fontSize: 38,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: 0.5,
  margin: '0 0 6px 0',
  color: colors.text,
};

const LABEL: Record<AppVersionRule['platform'], string> = { ios: 'iOS (App Store)', android: 'Android (Google Play)' };

type Draft = { min: string; latest: string; url: string };

const toDraft = (r: AppVersionRule): Draft => ({
  min: r.min_version ?? '',
  latest: r.latest_version ?? '',
  url: r.store_url ?? '',
});

function validate(d: Draft): string | null {
  if (d.min && !APP_VERSION_PATTERN.test(d.min.trim())) return 'Minimum must look like 8.4.9';
  if (d.latest && !APP_VERSION_PATTERN.test(d.latest.trim())) return 'Latest must look like 8.4.9';
  if (d.url && !/^https:\/\//.test(d.url.trim())) return 'Store link must start with https://';
  return null;
}

function RuleCard({ rule, onSaved }: { rule: AppVersionRule; onSaved: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(rule));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const dirty =
    draft.min !== (rule.min_version ?? '') ||
    draft.latest !== (rule.latest_version ?? '') ||
    draft.url !== (rule.store_url ?? '');
  const error = validate(draft);

  const save = async () => {
    if (error) return;
    const min = draft.min.trim() || null;
    if (min && min !== rule.min_version) {
      const ok = window.confirm(
        `Block every ${LABEL[rule.platform]} member below ${min} until they update?\n\n` +
          `Only do this once ${min} is LIVE in the store, or they will be stuck with nothing to update to.`,
      );
      if (!ok) return;
    }
    setSaving(true);
    setMsg(null);
    try {
      await updateAppVersionRule(rule.platform, {
        min_version: min,
        latest_version: draft.latest.trim() || null,
        store_url: draft.url.trim() || null,
      });
      setMsg({ tone: 'ok', text: 'Saved. Members see it next time they open the app.' });
      onSaved();
    } catch (e) {
      setMsg({ tone: 'err', text: e instanceof Error ? e.message : 'Save failed' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        background: colors.bg2,
        border: `1px solid ${colors.border}`,
        borderRadius: 16,
        padding: 20,
        marginBottom: 16,
        maxWidth: 560,
      }}
    >
      <div style={{ fontWeight: 700, color: colors.text, marginBottom: 14 }}>{LABEL[rule.platform]}</div>
      <Field label="Latest version (nudge, can skip)" hint="Members below this see the update screen with Later. Empty = off.">
        <TextInput
          value={draft.latest}
          placeholder="e.g. 8.4.9"
          onChange={(e) => setDraft({ ...draft, latest: e.target.value })}
        />
      </Field>
      <Field label="Minimum version (blocks the app)" hint="Members below this cannot use the app until they update. Empty = off.">
        <TextInput value={draft.min} placeholder="e.g. 8.4.8" onChange={(e) => setDraft({ ...draft, min: e.target.value })} />
      </Field>
      <Field label="Store link (optional)" hint="Leave empty to use the normal Libo store page.">
        <TextInput value={draft.url} placeholder="https://" onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
      </Field>
      {error && <div style={{ color: colors.error, fontSize: 13, marginBottom: 10 }}>{error}</div>}
      {msg && (
        <div style={{ color: msg.tone === 'ok' ? colors.success : colors.error, fontSize: 13, marginBottom: 10 }}>
          {msg.text}
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <Button onClick={save} disabled={!dirty || !!error || saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <span style={{ color: colors.dim, fontSize: 12 }}>
          Last changed {new Date(rule.updated_at).toLocaleString()}
        </span>
      </div>
    </div>
  );
}

export function AppVersionPage() {
  const [rules, setRules] = useState<AppVersionRule[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchAppVersionRules()
      .then((r) => alive && setRules(r))
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : 'Could not load'));
    return () => {
      alive = false;
    };
  }, [nonce]);

  return (
    <div>
      <h1 style={h1Style}>App version</h1>
      <p style={{ color: colors.muted, marginTop: 0, marginBottom: 20, maxWidth: 560, lineHeight: 1.5 }}>
        Controls the "New version available" screen in the app. It compares each phone's installed store
        version with these numbers. Never set a minimum above a version that is not live in that store yet.
      </p>
      {loadError && <div style={{ color: colors.error }}>{loadError}</div>}
      {!rules && !loadError && <div style={{ color: colors.muted }}>Loading…</div>}
      {rules?.map((r) => (
        <RuleCard key={`${r.platform}-${r.updated_at}`} rule={r} onSaved={() => setNonce((n) => n + 1)} />
      ))}
    </div>
  );
}
