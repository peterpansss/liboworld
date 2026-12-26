import { colors } from '../../theme';
import { APP_LANG_LABEL, type AppLang } from '../../lib/adminApi';

/**
 * Compact, wrapping row of language chips for admin translation editors.
 * One chip per language; the active one is highlighted. A chip whose
 * translation is empty shows dimmed with a hollow dot, so the admin can see
 * at a glance which languages still fall back to English.
 */
export function LangChips<L extends AppLang>({
  langs,
  active,
  onChange,
  isFilled,
  ariaLabel,
}: {
  langs: readonly L[];
  active: L;
  onChange: (l: L) => void;
  isFilled?: (l: L) => boolean;
  ariaLabel: string;
}) {
  return (
    <div role="tablist" aria-label={ariaLabel} style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
      {langs.map((l) => {
        const on = l === active;
        const filled = isFilled ? isFilled(l) : true;
        return (
          <button
            key={l}
            type="button"
            role="tab"
            aria-selected={on}
            title={`${APP_LANG_LABEL[l]}${filled ? '' : ' (empty, shows English)'}`}
            onClick={() => onChange(l)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '3px 8px',
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: 0.5,
              textTransform: 'uppercase',
              borderRadius: 12,
              cursor: 'pointer',
              border: `1px solid ${on ? colors.accent : colors.border}`,
              background: on ? colors.accentDim : 'transparent',
              color: on ? colors.accent : filled ? colors.text : colors.muted,
            }}
          >
            <span
              aria-hidden
              style={{
                width: 5,
                height: 5,
                borderRadius: 100,
                background: filled ? 'currentColor' : 'transparent',
                border: '1px solid currentColor',
                opacity: filled ? 0.8 : 0.5,
              }}
            />
            {l}
          </button>
        );
      })}
    </div>
  );
}
