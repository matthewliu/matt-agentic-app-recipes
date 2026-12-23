// Questions and answers that expand one at a time or together. Each question is a button with
// aria-expanded that names its answer region. Collapsed answers stay in the markup with display: none, so
// the static HTML of a public page holds every answer, the same text as its FAQ JSON-LD (faqJsonLd).
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { ChevronDown } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

import { FOCUS_RING } from './focus';
import { Icon } from './icon';
import { Text } from './text';

export type FaqItem = { question: string; answer: string };

type FaqProps = {
  items: FaqItem[];
  /** Questions open on first render, by index. */
  defaultOpen?: number[];
  className?: string;
};

export function Faq({ items, defaultOpen = [], className }: FaqProps) {
  const id = React.useId().replace(/:/g, '');
  const [open, setOpen] = React.useState<ReadonlySet<number>>(new Set(defaultOpen));
  const toggle = (i: number) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  return (
    <View className={cn('border-t border-border', className)}>
      {items.map((item, i) => {
        const expanded = open.has(i);
        const panelId = `${id}-answer-${i}`;
        return (
          <View key={item.question} className="border-b border-border">
            <Pressable
              role="button"
              aria-expanded={expanded}
              aria-controls={panelId}
              accessibilityState={{ expanded }}
              onPress={() => toggle(i)}
              className={cn('min-h-12 flex-row items-center gap-3 py-4', FOCUS_RING)}>
              <Text className="flex-1 font-semibold text-ink">{item.question}</Text>
              <View className={cn(expanded && 'rotate-180')}>
                <Icon as={ChevronDown} size={18} className="text-muted" />
              </View>
            </Pressable>
            <View id={panelId} role="region" aria-label={item.question} className={cn('pb-4 pr-8', expanded ? 'flex' : 'hidden')}>
              <Text className="text-ink2">{item.answer}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}
