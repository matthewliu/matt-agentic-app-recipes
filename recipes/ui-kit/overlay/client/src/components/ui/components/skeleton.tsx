import * as React from 'react';
import { Platform, View, type ViewProps } from 'react-native';

import { cn } from '@/lib/utils';

/** A placeholder block for loading content. Hidden from assistive technology; the loading region announces itself. */
function Skeleton({ className, ...props }: ViewProps) {
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      className={cn('rounded-md bg-sunken', Platform.select({ web: 'motion-safe:animate-pulse' }), className)}
      {...props}
    />
  );
}

/** A labeled loading region: one announcement for the group of skeletons inside it. */
function LoadingRegion({ label = 'Loading', className, children }: { label?: string; className?: string; children: React.ReactNode }) {
  return (
    <View role="status" aria-busy aria-label={label} accessibilityLabel={label} className={cn('gap-3', className)}>
      {children}
    </View>
  );
}

export { LoadingRegion, Skeleton };
