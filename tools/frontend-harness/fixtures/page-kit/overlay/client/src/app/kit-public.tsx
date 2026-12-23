// Harness fixture: a public page inside the marketing shell, with kit metadata and JSON-LD.
// All content is demo data. The FAQ answer holds a script-close string to prove the JSON-LD escaping.
import * as React from 'react';
import { ScrollView, View } from 'react-native';

import { DemoBadge } from '@/components/ui/components/badge';
import { Text } from '@/components/ui/components/text';
import { JsonLd } from '@/components/ui/seo/json-ld';
import { faqJsonLd, pageMetadata } from '@/components/ui/seo/metadata';
import { MarketingShell } from '@/components/ui/shell';

export function generateMetadata() {
  return pageMetadata({ title: 'Marketing shell', description: 'A demo public page that shows the marketing shell.' });
}

const FAQ = [{ question: 'Is this demo data?', answer: 'Yes. </script><script>alert(1)</script> stays inside the JSON.' }];

export default function KitPublicPage() {
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="min-h-full">
      <JsonLd data={faqJsonLd(FAQ)} />
      <MarketingShell>
        <View className="mx-auto w-full max-w-6xl gap-3 px-4 py-16 md:px-8">
          <DemoBadge />
          <Text variant="display">A public page in the marketing shell</Text>
          <Text variant="lead">The header links are real links. On phones they move into a menu.</Text>
        </View>
      </MarketingShell>
    </ScrollView>
  );
}
