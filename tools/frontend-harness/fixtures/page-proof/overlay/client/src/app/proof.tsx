// Harness-only proof screen: theme colors, mode switch, one skin slot, and font roles on every platform.
import { Pressable, ScrollView, Text, View } from 'react-native';

import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';
import { useAppearance } from '@/design/appearance';

const SWATCHES = ['bg-canvas', 'bg-surface', 'bg-accent', 'bg-highlight', 'bg-nav-active', 'bg-danger', 'bg-chart1'] as const;

export default function Proof() {
  const { mode, theme } = useTheme();
  const { preference, setPreference } = useAppearance();
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="gap-4 p-6">
      <Text testID="proof-title" className="font-head text-3xl font-bold text-ink">
        {theme.name} proof, {mode}
      </Text>
      <Text className="font-body text-base text-ink2">Body text in the body font.</Text>
      <Text className="font-mono text-sm font-semibold text-muted">mono 600: 0123456789</Text>
      <View className="flex-row flex-wrap gap-2">
        {SWATCHES.map((s) => (
          <View key={s} className={cn('h-12 w-12 rounded-md border border-border', s)} />
        ))}
      </View>
      <Pressable
        testID="proof-toggle"
        role="button"
        onPress={() => setPreference(mode === 'dark' ? 'light' : 'dark')}
        className={cn('self-start rounded-md bg-accent px-4 py-3', slot('button.primary'))}>
        <Text className="font-body font-semibold text-on-accent">Switch mode (now {preference})</Text>
      </Pressable>
    </ScrollView>
  );
}
