// Market page: a public listing page in the marketing shell, with one of three compositions (stays, pins,
// or shop). It is public, so it exports page metadata and an ItemList JSON-LD block, and the static HTML
// holds the listings. Every listing is demo data from ./demo. Nothing here calls an API.
import * as React from 'react';
import { View } from 'react-native';

import { JsonLd } from '@/components/ui/seo/json-ld';
import { itemListJsonLd, pageMetadata } from '@/components/ui/seo/metadata';
import { MarketingShell } from '@/components/ui/shell';
import { theme, type MarketComposition } from '@/components/ui/theme';

import { override } from './composition';
import { PinsMarket } from './compositions/pins';
import { ShopMarket } from './compositions/shop';
import { StaysMarket } from './compositions/stays';
import { DEMO_PINS, DEMO_PRODUCTS, DEMO_STAYS } from './demo';

const COPY: Record<MarketComposition, { title: string; description: string }> = {
  stays: { title: 'Places to stay', description: 'Demo listings of cabins, lofts, and cottages to rent by the night.' },
  pins: { title: 'Ideas near you', description: 'A demo board of local ideas for gardens, food, the coast, and home.' },
  shop: { title: 'Shop', description: 'Demo listings of handmade goods from small shops.' },
};

function activeKind(composition?: MarketComposition): MarketComposition {
  return composition ?? override ?? theme.layout.market;
}

export function generateMetadata() {
  const copy = COPY[activeKind()];
  return pageMetadata({ title: copy.title, description: copy.description });
}

function listJsonLd(kind: MarketComposition) {
  const names =
    kind === 'stays' ? DEMO_STAYS.map((s) => s.name) : kind === 'pins' ? DEMO_PINS.map((p) => p.title) : DEMO_PRODUCTS.map((p) => p.name);
  return itemListJsonLd(COPY[kind].title, names.map((name) => ({ name })));
}

export type MarketScreenProps = {
  /** Show skeletons in place of listings, for example while the real API loads. */
  loading?: boolean;
  /** Use this composition. Defaults to the install override, then the theme layout. */
  composition?: MarketComposition;
};

export default function MarketScreen({ loading = false, composition }: MarketScreenProps) {
  const kind = activeKind(composition);
  return (
    <MarketingShell>
      <JsonLd data={listJsonLd(kind)} />
      {/* max-w-6xl matches the marketing nav and footer, so the content lines up with the brand. */}
      <View className="mx-auto w-full max-w-6xl px-4 py-8 md:px-8">
        {kind === 'stays' ? <StaysMarket loading={loading} /> : kind === 'pins' ? <PinsMarket loading={loading} /> : <ShopMarket loading={loading} />}
      </View>
    </MarketingShell>
  );
}
