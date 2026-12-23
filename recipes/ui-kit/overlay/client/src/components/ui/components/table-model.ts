import * as React from 'react';

import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

type CellValue = string | number | null;

type Column<Row> = {
  key: string;
  label: string;
  /** Raw value for sorting and for the default cell text. */
  value: (row: Row) => CellValue;
  /** Custom cell content. Defaults to the value as text. */
  render?: (row: Row) => React.ReactNode;
  sortable?: boolean;
  align?: 'start' | 'end';
  /** Figures align on the digit with tabular numbers. */
  numeric?: boolean;
};

type SortState = { key: string; direction: 'ascending' | 'descending' } | null;

type TableState = 'ready' | 'loading' | 'error';

type DataTableProps<Row> = {
  /** Accessible name and visible caption. */
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  state?: TableState;
  /** Title and next step when there are no rows. */
  empty?: { title: string; description?: string; action?: { label: string; onPress: () => void } };
  error?: { title: string; description?: string; retry?: () => void };
  initialSort?: SortState;
  onSortChange?: (sort: SortState) => void;
  /** The row an inspector edits: it gets a fill (sunken, or the theme's table.row.selected). */
  isSelected?: (row: Row) => boolean;
  className?: string;
};

/** Classes for a selected row. Ink and muted text are contrast-tested on sunken. */
export const SELECTED_ROW = cn('bg-sunken', slot('table.row.selected'));

function compare(a: CellValue, b: CellValue): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

/** Sorted rows plus a toggle: an unsorted or other column sorts ascending; the same column flips direction. */
function useSortedRows<Row>(columns: Column<Row>[], rows: Row[], initial: SortState = null, onChange?: (s: SortState) => void) {
  const [sort, setSort] = React.useState<SortState>(initial);
  const sorted = React.useMemo(() => {
    if (!sort) return rows;
    const column = columns.find((c) => c.key === sort.key);
    if (!column) return rows;
    const factor = sort.direction === 'ascending' ? 1 : -1;
    return [...rows].sort((a, b) => factor * compare(column.value(a), column.value(b)));
  }, [columns, rows, sort]);
  const toggle = React.useCallback(
    (key: string) => {
      const next: SortState =
        sort?.key === key ? { key, direction: sort.direction === 'ascending' ? 'descending' : 'ascending' } : { key, direction: 'ascending' };
      setSort(next);
      onChange?.(next);
    },
    [sort, onChange]
  );
  return { sorted, sort, toggle };
}

function cellText(value: CellValue): string {
  return value === null ? '—' : String(value);
}

export { cellText, compare, useSortedRows };
export type { CellValue, Column, DataTableProps, SortState, TableState };
