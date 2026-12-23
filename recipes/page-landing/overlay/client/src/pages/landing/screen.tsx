// Landing page: the public home page at `/`, in the marketing shell, with one of five compositions
// (photo, center, split, editorial, app). It is static HTML, so it exports page metadata and FAQ JSON-LD,
// and it sends the host page view for "/". Every word and figure is demo copy from ./demo.
import * as React from 'react';

import { usePageView } from '@/analytics/page-view';
import { JsonLd } from '@/components/ui/seo/json-ld';
import { faqJsonLd, pageMetadata } from '@/components/ui/seo/metadata';
import { MarketingShell } from '@/components/ui/shell';
import { appName } from '@/components/ui/shell/nav-items';
import { theme, type HeroKind, type LandingComposition } from '@/components/ui/theme';

import { override } from './composition';
import { LANDINGS } from './compositions';
import { CONSUMER_COPY, THEME_HEROES, WORK_COPY, type LandingCopy } from './demo';

function activeKind(composition?: LandingComposition): LandingComposition {
  return composition ?? override ?? theme.layout.landing;
}

/** The copy for a composition: consumer copy for app, work copy for the others, with the active theme's headline and lede. */
export const copyFor = (kind: LandingComposition): LandingCopy => ({
  ...(kind === 'app' ? CONSUMER_COPY : WORK_COPY),
  ...THEME_HEROES[theme.id],
});

export function generateMetadata() {
  return pageMetadata({ title: appName, description: copyFor(activeKind()).lede });
}

export type LandingScreenProps = {
  /** Use this composition. Defaults to the install override, then the theme layout. */
  composition?: LandingComposition;
  /** Use this hero effect. Defaults to the theme layout. */
  hero?: HeroKind;
};

export default function LandingScreen({ composition, hero }: LandingScreenProps) {
  usePageView('/');
  const kind = activeKind(composition);
  const Landing = LANDINGS[kind];
  const copy = React.useMemo(() => copyFor(kind), [kind]);
  return (
    <MarketingShell testID={`landing-${kind}`}>
      {/* The JSON-LD lists the same questions the page shows, so search engines see what readers see. */}
      <JsonLd data={faqJsonLd(copy.faq)} />
      <Landing copy={copy} hero={hero ?? theme.layout.hero} />
    </MarketingShell>
  );
}
