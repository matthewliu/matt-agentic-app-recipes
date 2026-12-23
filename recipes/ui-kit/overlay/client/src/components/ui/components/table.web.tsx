// Web data table: real <table> markup for screen readers and crawlers. Below 640 px, CSS shows stacked
// cards instead. Both layouts render, so the server HTML matches the first client render at any width.
import * as React from 'react';

import { ChevronDown, ChevronUp, ArrowUpDown } from '@/components/ui/icons';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { EmptyState } from './empty-state';
import { FOCUS_RING } from './focus';
import { Icon } from './icon';
import { LoadingRegion, Skeleton } from './skeleton';
import { cellText, SELECTED_ROW, useSortedRows, type DataTableProps } from './table-model';

function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  state = 'ready',
  empty,
  error,
  initialSort,
  onSortChange,
  isSelected,
  className,
}: DataTableProps<Row>) {
  const { sorted, sort, toggle } = useSortedRows(columns, rows, initialSort, onSortChange);
  const frame = cn('overflow-hidden rounded-lg border border-border bg-surface', slot('table'), className);

  if (state === 'loading') {
    return (
      <LoadingRegion label={`Loading ${caption}`} className={cn(frame, 'p-4')}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10" />
        ))}
      </LoadingRegion>
    );
  }
  if (state === 'error') {
    return (
      <div className={frame}>
        <EmptyState
          tone="error"
          title={error?.title ?? 'This table did not load'}
          description={error?.description}
          action={error?.retry ? { label: 'Try again', onPress: error.retry } : undefined}
        />
      </div>
    );
  }
  if (sorted.length === 0) {
    return (
      <div className={frame}>
        <EmptyState title={empty?.title ?? 'Nothing here yet'} description={empty?.description} action={empty?.action} />
      </div>
    );
  }

  return (
    <div className={className}>
      {/* The table can be wider than its frame (a narrow column beside an editor, or large text). The frame
          then scrolls sideways; tabIndex lets a keyboard user scroll it, and the label names the region. */}
      <div className={cn('hidden sm:block', frame, 'overflow-x-auto', FOCUS_RING)} role="region" aria-label={caption} tabIndex={0}>
        <table className="w-full border-collapse text-left font-body text-sm text-ink">
          <caption className="sr-only">{caption}</caption>
          <thead className={cn('bg-sunken', slot('table.header'))}>
            <tr>
              {columns.map((column) => {
                const active = sort?.key === column.key ? sort.direction : undefined;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={column.sortable ? (active ?? 'none') : undefined}
                    className={cn(
                      'h-11 px-4 text-xs font-semibold uppercase tracking-wide text-muted',
                      slot('table.head.label'),
                      column.align === 'end' && 'text-right'
                    )}>
                    {column.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggle(column.key)}
                        className={cn(
                          'inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-sm uppercase tracking-wide hover:text-ink',
                          'outline-none focus-visible:ring-2 focus-visible:ring-focus',
                          column.align === 'end' && 'flex-row-reverse'
                        )}>
                        {column.label}
                        <Icon
                          as={active === 'ascending' ? ChevronUp : active === 'descending' ? ChevronDown : ArrowUpDown}
                          size={14}
                          className={active ? 'text-ink' : 'text-muted'}
                        />
                      </button>
                    ) : (
                      column.label
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr key={rowKey(row)} className={cn('border-t border-border', slot('table.row'), isSelected?.(row) && SELECTED_ROW)}>
                {columns.map((column, index) => {
                  const Cell = index === 0 ? 'th' : 'td';
                  return (
                    <Cell
                      key={column.key}
                      scope={index === 0 ? 'row' : undefined}
                      className={cn(
                        'px-4 py-3 align-middle',
                        index === 0 ? 'font-semibold' : 'font-normal',
                        column.align === 'end' && 'text-right',
                        column.numeric && 'tabular-nums'
                      )}>
                      {column.render ? column.render(row) : cellText(column.value(row))}
                    </Cell>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul aria-label={caption} className="m-0 flex list-none flex-col gap-3 p-0 sm:hidden">
        {sorted.map((row) => (
          <li key={rowKey(row)} className={cn('rounded-lg border border-border bg-surface p-4', slot('table.row'), slot('table.item'), isSelected?.(row) && SELECTED_ROW)}>
            <dl className="m-0 flex flex-col gap-2 font-body text-sm text-ink">
              {columns.map((column, index) => (
                <div key={column.key} className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted">{column.label}</dt>
                  <dd className={cn('m-0 text-right', index === 0 && 'font-semibold', column.numeric && 'tabular-nums')}>
                    {column.render ? column.render(row) : cellText(column.value(row))}
                  </dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { DataTable };
export type { Column, DataTableProps, SortState } from './table-model';
