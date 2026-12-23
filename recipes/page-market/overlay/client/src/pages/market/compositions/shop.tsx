// Shop: a search field, category chips, a filter panel (price, delivery, rating), active-filter chips with
// "Clear all", sorting, and a product grid. Filters change local state only.
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Badge, DemoBadge } from '@/components/ui/components/badge';
import { Button } from '@/components/ui/components/button';
import { Checkbox, RadioGroup } from '@/components/ui/components/choice';
import { EmptyState } from '@/components/ui/components/empty-state';
import { FOCUS_RING } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { SearchField } from '@/components/ui/components/search';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/components/select';
import { LoadingRegion } from '@/components/ui/components/skeleton';
import { Text } from '@/components/ui/components/text';
import { SlidersHorizontal, X } from '@/components/ui/icons';
import { Reveal } from '@/components/ui/motion/reveal';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import {
  activeFilterChips,
  DEMO_PRODUCTS,
  filterProducts,
  NO_FILTERS,
  PRICE_BANDS,
  PRODUCT_CATEGORIES,
  SORTS,
  usd,
  type PriceBand,
  type Product,
  type ShopFilters,
  type SortKey,
} from '../demo';
import { ChoiceChips, GridFill, ListingSkeleton, OVERLAY_TAG, SaveHeart, Stars, tileClass } from '../parts';
import { photoFor, photoLabel } from '../photos';

const COLS = { base: 2, md: 3, lg: 3 } as const;
const TILE = tileClass(COLS);
/** Products per page: two full rows of three. */
const PAGE_SIZE = 6;

/** Page indexes to show: the first, the last, and the current page with its neighbours. null is a gap (…). */
export function pageList(pages: number, current: number): (number | null)[] {
  const list: (number | null)[] = [];
  for (let i = 0; i < pages; i += 1) {
    if (i === 0 || i === pages - 1 || Math.abs(i - current) <= 1) list.push(i);
    else if (list[list.length - 1] !== null) list.push(null);
  }
  return list;
}

function Filters({ filters, set }: { filters: ShopFilters; set: (change: Partial<ShopFilters>) => void }) {
  return (
    <View aria-label="Filters" className="gap-6">
      <RadioGroup label="Price" value={filters.price} onValueChange={(v) => set({ price: v as PriceBand })} options={PRICE_BANDS} />
      <View className="gap-1">
        {/* Group heads beside the Price radio group: the same field.label voice. */}
        <Text className={cn('text-sm font-semibold text-ink', slot('field.label'))}>Delivery</Text>
        <Checkbox label="Free delivery" checked={filters.freeDelivery} onCheckedChange={(v) => set({ freeDelivery: v })} />
        <Checkbox label="Ships this week" checked={filters.shipsThisWeek} onCheckedChange={(v) => set({ shipsThisWeek: v })} />
      </View>
      <View className="gap-1">
        <Text className={cn('text-sm font-semibold text-ink', slot('field.label'))}>Rating</Text>
        <Checkbox label="4 stars and up" checked={filters.fourStars} onCheckedChange={(v) => set({ fourStars: v })} />
      </View>
    </View>
  );
}

export function ShopMarket({ loading = false }: { loading?: boolean }) {
  const [products, setProducts] = React.useState<Product[]>(DEMO_PRODUCTS);
  const [filters, setFilters] = React.useState<ShopFilters>(NO_FILTERS);
  const [sort, setSort] = React.useState<SortKey>('relevance');
  const [showFilters, setShowFilters] = React.useState(false);

  const [page, setPage] = React.useState(0);

  const set = (change: Partial<ShopFilters>) => setFilters((f) => ({ ...f, ...change }));
  const matches = filterProducts(products, filters, sort);
  // A new filter or sort starts again at the first page. The reset runs during render, not in an effect, so the
  // grid never renders one frame of an empty later page.
  const [pagedBy, setPagedBy] = React.useState({ filters, sort });
  if (pagedBy.filters !== filters || pagedBy.sort !== sort) {
    setPagedBy({ filters, sort });
    setPage(0);
  }
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = matches.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);
  // A new page starts at the top of the grid. On the web the grid scrolls into view. Pressed at the bottom
  // of a long page, Next otherwise left the person at the footer of a shorter one.
  const gridTop = React.useRef<React.ComponentRef<typeof View>>(null);
  const goTo = (i: number) => {
    setPage(i);
    if (Platform.OS === 'web') (gridTop.current as unknown as HTMLElement | null)?.scrollIntoView?.({ block: 'start' });
  };
  const chips = activeFilterChips(filters);
  const toggle = (id: string) => setProducts((list) => list.map((p) => (p.id === id ? { ...p, saved: !p.saved } : p)));
  const sortOption = SORTS.find((s) => s.value === sort) ?? SORTS[0]!;

  return (
    <View className="gap-6">
      <View className="gap-4 md:flex-row md:items-center">
        <View className="md:flex-1">
          {/* No "/" shortcut on this public page: a signed-out visitor has no account menu to turn shortcuts off (WCAG 2.1.4). */}
          <SearchField value={filters.query} onChangeText={(q) => set({ query: q })} label="Search the shop" />
        </View>
        {/* Phones and tablets open the filter panel with this button. From lg the panel always shows. */}
        <Button
          variant="secondary"
          icon={SlidersHorizontal}
          aria-expanded={showFilters}
          onPress={() => setShowFilters((v) => !v)}
          className="lg:hidden">
          {showFilters ? 'Hide filters' : 'Filters'}
        </Button>
      </View>
      <ChoiceChips label="Categories" options={PRODUCT_CATEGORIES} value={filters.category} onChange={(c) => set({ category: c })} />

      <View className="gap-8 lg:flex-row lg:items-start">
        <View className={cn('lg:flex lg:w-56', showFilters ? 'flex' : 'hidden')}>
          <Filters filters={filters} set={set} />
        </View>

        <View className="min-w-0 flex-1 gap-4">
          <View className="gap-3 md:flex-row md:items-center">
            <View className="flex-row flex-wrap items-center gap-2 md:flex-1">
              <Text variant="h1" className="text-2xl" aria-live="polite">
                {`${matches.length} ${matches.length === 1 ? 'result' : 'results'}`}
              </Text>
              <DemoBadge label="Demo content" />
            </View>
            <View className="md:w-56">
              <Select value={{ value: sortOption.value, label: sortOption.label }} onValueChange={(o) => o && setSort(o.value as SortKey)}>
                <SelectTrigger aria-label="Sort by">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent>
                  {SORTS.map((s) => (
                    <SelectItem key={s.value} label={s.label} value={s.value} />
                  ))}
                </SelectContent>
              </Select>
            </View>
          </View>

          {chips.length > 0 ? (
            <View testID="active-filters" className="flex-row flex-wrap items-center gap-2">
              {chips.map((c) => (
                <Pressable
                  key={c.id}
                  role="button"
                  aria-label={`Remove ${c.label} filter`}
                  accessibilityLabel={`Remove ${c.label} filter`}
                  onPress={() => set(c.clear)}
                  className={cn('min-h-8 flex-row items-center gap-1.5 rounded-full bg-accent-soft px-3', FOCUS_RING)}>
                  <Text className="text-sm font-medium text-on-accent-soft">{c.label}</Text>
                  <Icon as={X} size={14} className="text-on-accent-soft" />
                </Pressable>
              ))}
              <Button variant="ghost" size="sm" onPress={() => setFilters({ ...NO_FILTERS, query: filters.query })}>
                Clear all
              </Button>
            </View>
          ) : null}

          {loading ? (
            <LoadingRegion label="Loading products" className="flex-row flex-wrap justify-between gap-y-6">
              {[0, 1, 2].map((i) => (
                <ListingSkeleton key={i} className={TILE} />
              ))}
            </LoadingRegion>
          ) : matches.length === 0 ? (
            <EmptyState
              title="No products match"
              description="Remove a filter or try another search."
              action={{ label: 'Clear all filters', onPress: () => setFilters(NO_FILTERS) }}
            />
          ) : (
            <View ref={gridTop} testID="market-shop" className="flex-row flex-wrap justify-between gap-y-8">
              {shown.map((p) => (
                <Reveal key={p.id} stagger className={cn('gap-1.5', TILE)}>
                  <View className={cn('relative overflow-hidden rounded-lg', slot('media'))}>
                    <Placeholder seed={p.id} aspect={1} label={photoLabel(p.id, p.name)} photo={photoFor(p.id)} hideBadge />
                    <SaveHeart name={p.name} saved={p.saved} onPress={() => toggle(p.id)} className="absolute right-2 top-2" />
                    {p.tag ? (
                      <View className={cn(OVERLAY_TAG, 'left-2 top-2')}>
                        <Badge tone="accent">{p.tag}</Badge>
                      </View>
                    ) : null}
                  </View>
                  <Text variant="h2" className={cn('text-sm font-semibold', slot('heading.item'))} numberOfLines={2}>
                    {p.name}
                  </Text>
                  <Text variant="muted">{p.shop}</Text>
                  <Stars rating={p.rating} reviews={p.reviews} />
                  <View className="flex-row flex-wrap items-center gap-2">
                    <Text className={cn('font-semibold tabular-nums text-ink', slot('price'))}>{usd(p.price)}</Text>
                    {p.was ? (
                      <Text className="text-sm tabular-nums text-muted line-through" accessibilityLabel={`was ${usd(p.was)}`}>
                        {usd(p.was)}
                      </Text>
                    ) : null}
                    {p.freeDelivery ? <Badge tone="success">Free delivery</Badge> : null}
                  </View>
                </Reveal>
              ))}
              <GridFill count={shown.length} cols={COLS} />
            </View>
          )}
          {!loading && pages > 1 ? (
            <View role="navigation" aria-label="Pages" className="flex-row flex-wrap items-center justify-center gap-2 pt-2">
              <Button variant="ghost" size="sm" disabled={current === 0} onPress={() => goTo(current - 1)}>
                Previous
              </Button>
              {pageList(pages, current).map((i, at) =>
                i === null ? (
                  <Text key={`gap-${at}`} aria-hidden variant="muted" className="px-1">
                    …
                  </Text>
                ) : (
                  <Button
                    key={i}
                    variant={i === current ? 'secondary' : 'ghost'}
                    size="sm"
                    aria-label={`Page ${i + 1}`}
                    aria-current={i === current ? 'page' : undefined}
                    onPress={() => goTo(i)}>
                    {String(i + 1)}
                  </Button>
                )
              )}
              <Button variant="ghost" size="sm" disabled={current === pages - 1} onPress={() => goTo(current + 1)}>
                Next
              </Button>
              <Text variant="muted" className="w-full text-center text-sm" aria-live="polite" accessibilityLiveRegion="polite">
                {`Page ${current + 1} of ${pages}`}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}
