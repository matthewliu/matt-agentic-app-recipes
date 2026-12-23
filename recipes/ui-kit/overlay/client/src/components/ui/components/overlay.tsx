// Shared pieces for floating layers: a native fade-in, and the iOS full-window overlay.
// The fade uses React Native's Animated, so the kit needs no Reanimated setup in the app or its tests.
import * as React from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, type PressableProps, type ViewProps } from 'react-native';
import { FullWindowOverlay as RNFullWindowOverlay } from 'react-native-screens';

import { useTheme } from '@/components/ui/theme';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function useFadeIn() {
  const { tokens } = useTheme();
  // State, not a ref: the value is created once, and reading it during render is allowed.
  const [opacity] = React.useState(() => new Animated.Value(0));
  React.useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        if (reduce) opacity.setValue(1);
        else Animated.timing(opacity, { toValue: 1, duration: tokens.motion.base, useNativeDriver: true }).start();
      });
    return () => {
      cancelled = true;
    };
  }, [opacity, tokens.motion.base]);
  return opacity;
}

type AnimatedViewProps = (ViewProps & { as?: 'View' }) | (PressableProps & { as: 'Pressable' });

/** Fades in on native, or appears at once when Reduce Motion is on. The web renders the children alone. */
function NativeOnlyAnimatedView(props: AnimatedViewProps) {
  if (Platform.OS === 'web') return <>{props.children as React.ReactNode}</>;
  return <NativeFade {...props} />;
}

function NativeFade({ as, style, ...props }: AnimatedViewProps) {
  const opacity = useFadeIn();
  const animated = [style as object, { opacity }];
  if (as === 'Pressable') return <AnimatedPressable {...(props as PressableProps)} style={animated} />;
  return <Animated.View {...(props as ViewProps)} style={animated} />;
}

const FullWindowOverlay = Platform.OS === 'ios' ? RNFullWindowOverlay : React.Fragment;

/** Floating surface classes: menus, select lists, and popovers. */
const FLOATING = 'rounded-md border border-border bg-surface';

// Space a menu or select list keeps from the screen edges (web: collision padding).
const MENU_INSETS = { top: 12, bottom: 12, left: 12, right: 12 };

export { FLOATING, FullWindowOverlay, MENU_INSETS, NativeOnlyAnimatedView };
