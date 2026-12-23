// Native data table: Views with ARIA table roles. Narrow screens get stacked cards. See table.web.tsx for the web.
import * as React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { ChevronDown, ChevronUp } from '@/components/ui/icons';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { EmptyState } from './empty-state';
import { Icon } from './icon';
import { LoadingRegion, Skeleton } from './skeleton';
import { cellText, SELECTED_ROW, useSortedRows, type DataTableProps } from './table-model';
import { Text } from './text';

const STACK_BELOW = 640;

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
  const { width } = useWindowDimensions();
  const { sorted, sort, toggle } = useSortedRows(columns, rows, initialSort, onSortChange);
  const stacked = width < STACK_BELOW;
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
      <View className={frame}>
        <EmptyState
          tone="error"
          title={error?.title ?? 'This table did not load'}
          description={error?.description}
          action={error?.retry ? { label: 'Try again', onPress: error.retry } : undefined}
        />
      </View>
    );
  }
  if (sorted.length === 0) {
    return (
      <View className={frame}>
        <EmptyState title={empty?.title ?? 'Nothing here yet'} description={empty?.description} action={empty?.action} />
      </View>
    );
  }

  if (stacked) {
    return (
      <View role="list" aria-label={caption} accessibilityLabel={caption} className="gap-3">
        {sorted.map((row) => (
          <View
            key={rowKey(row)}
            role="listitem"
            className={cn('gap-2 rounded-lg border border-border bg-surface p-4', slot('table.row'), slot('table.item'), isSelected?.(row) && SELECTED_ROW)}>
            {columns.map((column, index) => (
              <View key={column.key} className="flex-row items-baseline justify-between gap-4">
                <Text variant="muted">{column.label}</Text>
                <View className="flex-1 items-end">
                  {column.render ? (
                    column.render(row)
                  ) : (
                    <Text className={cn('text-right text-sm', index === 0 && 'font-semibold', column.numeric && 'tabular-nums')}>
                      {cellText(column.value(row))}
                    </Text>
                  )}
                </View>
              </View>
            ))}
          </View>
        ))}
      </View>
    );
  }

  return (
    <View role="table" aria-label={caption} accessibilityLabel={caption} className={frame}>
      <View role="row" className={cn('flex-row border-b border-border bg-sunken px-4', slot('table.header'))}>
        {columns.map((column) => {
          const active = sort?.key === column.key ? sort.direction : null;
          const label = active ? `${column.label}, sorted ${active}` : column.label;
          const content = (
            <View className={cn('min-h-11 flex-row items-center gap-1', column.align === 'end' && 'justify-end')}>
              <Text className={cn('text-xs font-semibold uppercase tracking-wide text-muted', slot('table.head.label'))}>{column.label}</Text>
              {active ? <Icon as={active === 'ascending' ? ChevronUp : ChevronDown} size={14} className="text-muted" /> : null}
            </View>
          );
          return (
            <View key={column.key} role="columnheader" className="flex-1">
              {column.sortable ? (
                <Pressable role="button" accessibilityLabel={label} onPress={() => toggle(column.key)}>
                  {content}
                </Pressable>
              ) : (
                content
              )}
            </View>
          );
        })}
      </View>
      {sorted.map((row, rowIndex) => (
        <View
          key={rowKey(row)}
          role="row"
          className={cn('min-h-12 flex-row items-center px-4', rowIndex > 0 && 'border-t border-border', slot('table.row'), isSelected?.(row) && SELECTED_ROW)}>
          {columns.map((column) => (
            <View key={column.key} role="cell" className={cn('flex-1 py-3', column.align === 'end' && 'items-end')}>
              {column.render ? column.render(row) : <Text className={cn('text-sm', column.numeric && 'tabular-nums')}>{cellText(column.value(row))}</Text>}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export { DataTable };
export type { Column, DataTableProps, SortState } from './table-model';
