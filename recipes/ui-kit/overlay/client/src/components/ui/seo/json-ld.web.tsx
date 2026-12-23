// Web: one JSON-LD script element in the static HTML. serializeJsonLd escapes "<", so page data cannot
// close the script element (the reason dangerouslySetInnerHTML is safe here).
import * as React from 'react';

import { serializeJsonLd } from './metadata';

export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
