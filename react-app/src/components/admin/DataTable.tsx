import { useMemo, useState } from 'react';
import { colors } from '../../theme';

export type Column<T> = {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  sort?: (a: T, b: T) => number;
  width?: string | number;
  align?: 'left' | 'right' | 'center';
};

type Props<T> = {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  emptyLabel?: string;
  dense?: boolean;
  /** Turns on paging: the page sizes to offer, e.g. [10, 20, 50, 100]. Sorting
   *  still runs over every row; paging cuts the sorted list. Omit = one long table. */
  pageSizes?: number[];
  /** localStorage key that remembers the chosen page size. */
  pageSizeStorageKey?: string;
  /** Change this (e.g. the search text or a filter) to jump back to page 1. */
  pageResetKey?: string;
};

function readStoredSize(key: string | undefined, sizes: number[] | undefined): number | null {
  if (!key || !sizes) return null;
  try {
    const n = Number(localStorage.getItem(key));
    return sizes.includes(n) ? n : null;
  } catch {
    return null;
  }
}

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  emptyLabel = 'No data',
  dense,
  pageSizes,
  pageSizeStorageKey,
  pageResetKey,
}: Props<T>) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const paged = Boolean(pageSizes && pageSizes.length > 0);
  const [pageSize, setPageSize] = useState<number>(
    () => readStoredSize(pageSizeStorageKey, pageSizes) ?? pageSizes?.[0] ?? 0,
  );
  // Back to page 1 when the search/filter, sort or page size changes. Rows
  // arriving while a list streams in do NOT reset the page (that would yank
  // you back). The page is stored with the "signature" it was chosen under.
  const sig = `${pageResetKey ?? ''}|${sortKey ?? ''}|${sortDir}|${pageSize}`;
  const [pageState, setPageState] = useState({ sig, page: 0 });
  const page = pageState.sig === sig ? pageState.page : 0;
  const setPage = (p: number) => setPageState({ sig, page: p });

  const sorted = useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sort) return rows;
    const copy = [...rows].sort(col.sort);
    return sortDir === 'asc' ? copy : copy.reverse();
  }, [rows, columns, sortKey, sortDir]);

  const pageCount = paged ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const safePage = Math.min(page, pageCount - 1); // list shrank (filter): stay in range
  const shown = paged ? sorted.slice(safePage * pageSize, safePage * pageSize + pageSize) : sorted;

  const choosePageSize = (n: number) => {
    setPageSize(n);
    if (pageSizeStorageKey) {
      try { localStorage.setItem(pageSizeStorageKey, String(n)); } catch { /* private mode */ }
    }
  };

  const toggleSort = (key: string, sortable: boolean) => {
    if (!sortable) return;
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const cellPad = dense ? '8px 10px' : '12px 14px';

  return (
    <div>
    <div style={{ background: colors.bg2, borderRadius: 12, border: `1px solid ${colors.border}`, overflow: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: colors.bg3, borderBottom: `1px solid ${colors.border}` }}>
            {columns.map((c) => (
              <th
                key={c.key}
                onClick={() => toggleSort(c.key, Boolean(c.sort))}
                style={{
                  padding: cellPad,
                  textAlign: c.align ?? 'left',
                  color: colors.muted,
                  fontWeight: 600,
                  fontSize: 11,
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                  cursor: c.sort ? 'pointer' : 'default',
                  userSelect: 'none',
                  width: c.width,
                  whiteSpace: 'nowrap',
                }}
              >
                {c.header}
                {sortKey === c.key && <span style={{ marginLeft: 6 }}>{sortDir === 'asc' ? '↑' : '↓'}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 ? (
            <tr>
              <td colSpan={columns.length} style={{ padding: 40, textAlign: 'center', color: colors.muted }}>
                {emptyLabel}
              </td>
            </tr>
          ) : (
            shown.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={() => onRowClick?.(row)}
                style={{
                  borderBottom: `1px solid ${colors.border}`,
                  cursor: onRowClick ? 'pointer' : 'default',
                  color: colors.text,
                  transition: 'background 120ms ease',
                }}
                onMouseEnter={(e) => { if (onRowClick) (e.currentTarget as HTMLTableRowElement).style.background = colors.bg3; }}
                onMouseLeave={(e) => { if (onRowClick) (e.currentTarget as HTMLTableRowElement).style.background = 'transparent'; }}
              >
                {columns.map((c) => (
                  <td key={c.key} style={{ padding: cellPad, textAlign: c.align ?? 'left', verticalAlign: 'middle' }}>
                    {c.render(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
    {paged && sorted.length > 0 && (
      <Pager
        page={safePage}
        pageCount={pageCount}
        pageSize={pageSize}
        pageSizes={pageSizes!}
        total={sorted.length}
        onPage={setPage}
        onPageSize={choosePageSize}
      />
    )}
    </div>
  );
}

/** Page numbers to show: first, last, and a window around the current page. */
function pageList(page: number, count: number): (number | 'gap')[] {
  const keep = new Set([0, count - 1, page - 1, page, page + 1]);
  const out: (number | 'gap')[] = [];
  for (let i = 0; i < count; i++) {
    if (keep.has(i)) out.push(i);
    else if (out[out.length - 1] !== 'gap') out.push('gap');
  }
  return out;
}

function Pager({
  page,
  pageCount,
  pageSize,
  pageSizes,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageCount: number;
  pageSize: number;
  pageSizes: number[];
  total: number;
  onPage: (p: number) => void;
  onPageSize: (n: number) => void;
}) {
  const from = page * pageSize + 1;
  const to = Math.min(total, from + pageSize - 1);
  const btn = (active: boolean, disabled = false): React.CSSProperties => ({
    minWidth: 32,
    height: 32,
    padding: '0 10px',
    borderRadius: 8,
    border: `1px solid ${active ? colors.accent : colors.border}`,
    background: active ? colors.accent : colors.bg2,
    color: active ? colors.bg : disabled ? colors.muted : colors.text,
    fontSize: 13,
    fontWeight: 600,
    cursor: disabled ? 'default' : 'pointer',
    opacity: disabled ? 0.4 : 1,
  });
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        marginTop: 12,
        fontSize: 12,
        color: colors.muted,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span>Per page</span>
        {pageSizes.map((n) => (
          <button key={n} type="button" style={btn(n === pageSize)} onClick={() => onPageSize(n)}>
            {n}
          </button>
        ))}
        <span style={{ marginLeft: 8 }}>
          {from.toLocaleString()}–{to.toLocaleString()} of {total.toLocaleString()}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button type="button" style={btn(false, page === 0)} disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="Previous page">
          ‹
        </button>
        {pageList(page, pageCount).map((p, i) =>
          p === 'gap' ? (
            <span key={`gap-${i}`} style={{ padding: '0 4px' }}>…</span>
          ) : (
            <button key={p} type="button" style={btn(p === page)} onClick={() => onPage(p)}>
              {p + 1}
            </button>
          ),
        )}
        <button
          type="button"
          style={btn(false, page >= pageCount - 1)}
          disabled={page >= pageCount - 1}
          onClick={() => onPage(page + 1)}
          aria-label="Next page"
        >
          ›
        </button>
      </div>
    </div>
  );
}
