'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { exportCsv, toCsv } from '../_lib/export';
import { formatCount, formatNumber, signTone } from '../_lib/format';
import type { AgentTotal, AgentTotalToggleKey, Layout } from '../_lib/types';
import { Icon } from './Icon';
import { BUTTON, ColumnMenu, LayoutToggle } from './ui';
import { ZoomableTable } from './ZoomableTable';

/** Cards are added in batches so long agent lists stay quick on phones. */
const CARD_BATCH = 30;

type SortKey = keyof AgentTotal;
type Sort = { key: SortKey; dir: 'asc' | 'desc' } | null;

interface TotalColumn {
  key: SortKey;
  label: string;
  align: 'left' | 'right';
  calculated?: boolean;
  hint?: string;
}

const COLUMNS: TotalColumn[] = [
  { key: 'agent', label: 'Agent', align: 'left' },
  { key: 'agentId', label: 'Agent ID', align: 'left' },
  { key: 'games', label: 'Games', align: 'right', hint: 'Games this agent appears in' },
  {
    key: 'realProfit',
    label: 'Total Real Profit',
    align: 'right',
    calculated: true,
    hint: "The agent's Real Profit added up across all games, before applying Profit %",
  },
  {
    key: 'realProfitPercent',
    label: 'Total Real Profit %',
    align: 'right',
    calculated: true,
    hint: "The agent's Real Profit % added up across all games",
  },
];

const isToggleable = (key: SortKey): key is AgentTotalToggleKey =>
  key === 'agentId' || key === 'realProfit';

const TOGGLEABLE_COLUMNS = COLUMNS.filter((col) => isToggleable(col.key));

const collator = new Intl.Collator(undefined, { numeric: true });

const defaultDirection = (col: TotalColumn) => (col.align === 'right' ? 'desc' : 'asc');

const gamesLabel = (count: number) => `${formatCount(count)} ${count === 1 ? 'game' : 'games'}`;

// Treat values displayed as 0.00 as neutral, including tiny floating-point residues.
const displayRealProfit = (value: number) => Math.abs(value) < 0.005 ? 0 : value;

function TotalCards({
  rows,
  showAgentId,
  showRealProfit,
}: {
  rows: AgentTotal[];
  showAgentId: boolean;
  showRealProfit: boolean;
}) {
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        // content-visibility lets the phone skip drawing cards that are off screen.
        <li key={row.agentId} className="[contain-intrinsic-size:auto_120px] [content-visibility:auto]">
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{row.agent || '—'}</p>
              <p className="text-xs text-slate-500">
                {showAgentId && <><span className="font-mono">ID {row.agentId}</span> · </>}
                {gamesLabel(row.games)}
              </p>
            </div>
            <dl className={`mt-2 grid ${showRealProfit ? 'grid-cols-2' : 'grid-cols-1'} gap-3 border-t border-slate-100 pt-2`}>
              {showRealProfit && (
                <div className="min-w-0">
                  <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Total Real Profit</dt>
                  <dd className={`text-base font-semibold tabular-nums [overflow-wrap:anywhere] ${signTone(displayRealProfit(row.realProfit))}`}>
                    {formatNumber(displayRealProfit(row.realProfit))}
                  </dd>
                </div>
              )}
              <div className="min-w-0 text-right">
                <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">Total Real Profit %</dt>
                <dd className={`text-base font-semibold tabular-nums [overflow-wrap:anywhere] ${signTone(row.realProfitPercent)}`}>
                  {formatNumber(row.realProfitPercent)}
                </dd>
              </div>
            </dl>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function AgentTotals({
  totals,
  gameCount,
  hiddenColumns,
  onToggleColumn,
  isPhone,
  mobileLayout,
  onLayoutChange,
  zoom,
  onZoomChange,
}: {
  totals: AgentTotal[];
  gameCount: number;
  hiddenColumns: readonly AgentTotalToggleKey[];
  onToggleColumn: (key: AgentTotalToggleKey) => void;
  isPhone: boolean;
  mobileLayout: Layout;
  onLayoutChange: (layout: Layout) => void;
  zoom: number;
  onZoomChange: (zoom: number) => void;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>(null);
  const [batch, setBatch] = useState({ key: '', limit: CARD_BATCH });

  const showAgentId = !hiddenColumns.includes('agentId');
  const showRealProfit = !hiddenColumns.includes('realProfit');
  const columns = COLUMNS.filter((col) => !isToggleable(col.key) || !hiddenColumns.includes(col.key));
  const visibleColumns = new Set(columns.map((col) => col.key));

  const toggleColumn = (key: SortKey) => {
    if (!isToggleable(key)) return;
    // Do not leave an invisible column controlling the row order.
    if (visibleColumns.has(key)) setSort((prev) => prev?.key === key ? null : prev);
    onToggleColumn(key);
  };

  // Typing stays responsive while a long list filters in the background.
  const deferredQuery = useDeferredValue(query);

  const visibleRows = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const rows = q
      ? totals.filter((t) => t.agentId.toLowerCase().includes(q) || t.agent.toLowerCase().includes(q))
      : totals;

    if (!sort) return rows;

    const { key, dir } = sort;
    const sign = dir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      return (
        sign *
        (typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : collator.compare(String(av), String(bv)))
      );
    });
  }, [totals, deferredQuery, sort]);

  const toggleSort = (col: TotalColumn) =>
    setSort((prev) => {
      const first = defaultDirection(col);
      if (!prev || prev.key !== col.key) return { key: col.key, dir: first };
      if (prev.dir === first) return { key: col.key, dir: first === 'asc' ? 'desc' : 'asc' };
      return null;
    });

  const showCards = isPhone && mobileLayout === 'cards';

  // A new search or sort starts again from the first batch.
  const batchKey = `${deferredQuery}|${sort?.key}|${sort?.dir}`;
  const cardLimit = batch.key === batchKey ? batch.limit : CARD_BATCH;
  const remaining = visibleRows.length - cardLimit;

  const handleExport = () =>
    void exportCsv(
      'Agent_totals',
      toCsv(
        columns.map((c) => c.label),
        visibleRows.map((row) => columns.map((c) => row[c.key]))
      )
    );

  // The percentage-based total may be zero even when actual Real Profit is not.
  const allPercentZero = totals.length > 0 && totals.every((t) => t.realProfitPercent === 0);
  const emptyText = `No agents match “${query}”.`;

  return (
    // scroll-mt clears the sticky header (plus the game tabs on phones) for the jump button.
    <section id="agent-totals" className="scroll-mt-32 rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="space-y-3 border-b border-slate-200 px-3 py-3 sm:px-5 sm:py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Agent totals</h2>
          <p className="mt-0.5 text-sm text-slate-500" aria-live="polite">
            Real Profit and Real Profit % added up across {gameCount} {gameCount === 1 ? 'game' : 'games'} · Showing{' '}
            {visibleRows.length} of {totals.length} agents
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative sm:w-64">
            <Icon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              enterKeyHint="search"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search agent or ID"
              aria-label="Search agent totals"
              className="min-h-11 w-full rounded-md border border-slate-300 bg-white pl-9 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 sm:text-sm md:min-h-9"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
            <LayoutToggle value={mobileLayout} onChange={onLayoutChange} />
            <ColumnMenu<SortKey>
              columns={TOGGLEABLE_COLUMNS}
              visible={visibleColumns}
              onToggle={toggleColumn}
              requiredKey="agent"
            />
            <button type="button" onClick={handleExport} className={BUTTON}>
              <Icon name="download" className="h-4 w-4" />
              Export CSV
            </button>
          </div>

          {showCards && (
            <div className="flex items-center gap-2">
              <select
                aria-label="Sort agent totals by"
                value={sort?.key ?? ''}
                onChange={(e) => {
                  const col = columns.find((c) => c.key === e.target.value);
                  setSort(col ? { key: col.key, dir: defaultDirection(col) } : null);
                }}
                className="min-h-11 min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 text-sm text-slate-700"
              >
                <option value="">Sort: file order</option>
                {columns.map((col) => (
                  <option key={col.key} value={col.key}>
                    Sort: {col.label}
                  </option>
                ))}
              </select>
              {sort && (
                <button
                  type="button"
                  onClick={() => setSort({ ...sort, dir: sort.dir === 'asc' ? 'desc' : 'asc' })}
                  className={BUTTON}
                >
                  <Icon name={sort.dir === 'asc' ? 'sort-asc' : 'sort-desc'} className="h-4 w-4" />
                  {sort.dir === 'asc' ? 'Ascending' : 'Descending'}
                </button>
              )}
            </div>
          )}
        </div>

        {allPercentZero && (
          <p className="text-xs font-medium text-amber-700">
            All Total Real Profit % values are 0. Check the Profit % settings in each game if this is unexpected.
          </p>
        )}
      </div>

      {showCards ? (
        <div className="bg-slate-50 p-2">
          {visibleRows.length === 0 ? (
            <p className="px-4 py-10 text-center text-sm text-slate-500">{emptyText}</p>
          ) : (
            <TotalCards
              rows={visibleRows.slice(0, cardLimit)}
              showAgentId={showAgentId}
              showRealProfit={showRealProfit}
            />
          )}
          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setBatch({ key: batchKey, limit: cardLimit + CARD_BATCH })}
              className={`${BUTTON} mt-2 w-full`}
            >
              Show {Math.min(CARD_BATCH, remaining)} more ({remaining} left)
            </button>
          )}
        </div>
      ) : (
        <ZoomableTable
          zoom={zoom}
          onZoomChange={onZoomChange}
          className="isolate max-h-[68dvh] overflow-auto overscroll-x-contain"
        >
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                {columns.map((col) => {
                  const active = sort?.key === col.key;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      title={col.hint}
                      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                      className={`sticky top-0 border-b border-slate-200 px-3 py-2.5 text-xs font-semibold uppercase tracking-wide whitespace-nowrap ${
                        col.key === 'agent' ? 'left-0 z-20' : 'z-10'
                      } ${col.calculated ? 'bg-blue-50 text-blue-900' : 'bg-slate-50 text-slate-600'} ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className={`inline-flex min-h-8 items-center gap-1 uppercase tracking-wide hover:text-slate-900 ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.label}</span>
                        <Icon
                          name={active ? (sort.dir === 'asc' ? 'sort-asc' : 'sort-desc') : 'sort'}
                          className={`h-3.5 w-3.5 ${active ? 'text-slate-900' : 'text-slate-400'}`}
                        />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody>
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-12 text-center text-sm text-slate-500">
                    {emptyText}
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => (
                  <tr key={row.agentId} className="group">
                    {/* The agent name stays in view while the other columns scroll sideways. */}
                    <td className="sticky left-0 z-[1] max-w-[130px] truncate border-b border-slate-100 bg-white px-3 py-2.5 text-left font-medium text-slate-900 group-hover:bg-slate-50 sm:max-w-[280px]">
                      <span title={row.agent}>{row.agent || '—'}</span>
                    </td>
                    {showAgentId && (
                      <td className="border-b border-slate-100 px-3 py-2.5 text-left font-mono whitespace-nowrap text-slate-600 group-hover:bg-slate-50">
                        {row.agentId}
                      </td>
                    )}
                    <td className="border-b border-slate-100 px-3 py-2.5 text-right whitespace-nowrap tabular-nums text-slate-700 group-hover:bg-slate-50">
                      {formatCount(row.games)}
                    </td>
                    {showRealProfit && (
                      <td
                        className={`border-b border-slate-100 bg-blue-50/40 px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums group-hover:bg-blue-50 ${signTone(
                          displayRealProfit(row.realProfit)
                        )}`}
                      >
                        {formatNumber(displayRealProfit(row.realProfit))}
                      </td>
                    )}
                    <td
                      className={`border-b border-slate-100 bg-blue-50/40 px-3 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums group-hover:bg-blue-50 ${signTone(
                        row.realProfitPercent
                      )}`}
                    >
                      {formatNumber(row.realProfitPercent)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ZoomableTable>
      )}
    </section>
  );
}
