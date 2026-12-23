import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import type { LucideIcon } from '@/components/ui/icons';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';

import { colorVar, slot, theme, useTheme, WIRE_CLASS } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { contrastRatio } from '@/components/ui/theme/contrast';

import { Fill } from './fill';
import { FOCUS_RING, PRESS } from './focus';
import { GroundContext } from './ground';
import { Icon } from './icon';
import { Kbd } from './kbd';
import { useShortcut, useShortcutsEnabled } from './shortcuts';
import { Text, TextClassContext } from './text';

// A theme can give primary buttons their own color pair (tokens primary, onPrimary, primaryHover). Without
// it they use the accent. The class strings stay literal so Tailwind finds them.
const PRIMARY = !!theme.tokens.light.primary;
const PRIMARY_FILL = !PRIMARY
  ? cn('bg-accent active:bg-accent-hover', Platform.select({ web: 'hover:bg-accent-hover' }))
  : theme.tokens.light.primaryHover
    ? cn('bg-primary active:bg-primary-hover', Platform.select({ web: 'hover:bg-primary-hover' }))
    : cn('bg-primary active:opacity-90', Platform.select({ web: 'hover:opacity-90' }));

// On a dark hero ground (heroInk), a primary fill close to heroInk drew no button shape (Relay: 1:1).
// effects.heroButton 'inverse' draws the button in the hero pair (heroInk on onHero). Otherwise a fill under
// 3:1 against heroInk gets an onHero edge, which the contrast test holds at 4.5:1 against heroInk.
const HERO_INVERSE = theme.skin.effects.heroButton === 'inverse';
const HERO_EDGE = {
  light: contrastRatio(theme.tokens.light.primary ?? theme.tokens.light.accent, theme.tokens.light.heroInk) < 3,
  dark: contrastRatio(theme.tokens.dark.primary ?? theme.tokens.dark.accent, theme.tokens.dark.heroInk) < 3,
};
/**
 * The onHero edge for the current mode. The web uses the dark: variant, not the JS mode: static HTML renders
 * before the mode is known, so a mode-based class differed between the HTML and the first client render.
 */
function heroEdge(mode: 'light' | 'dark') {
  if (Platform.OS !== 'web') return HERO_EDGE[mode] && 'border-on-hero';
  if (HERO_EDGE.light && HERO_EDGE.dark) return 'border-on-hero';
  // The host puts the dark class on :root, so a light-only edge matches :root without it. In the other mode the
  // button keeps its own border (a theme's button.primary border, or transparent).
  if (HERO_EDGE.light) return '[:root:not(.dark)_&]:border-on-hero';
  return HERO_EDGE.dark && 'dark:border-on-hero';
}
const HERO_INVERSE_FILL = cn('bg-on-hero active:opacity-90', Platform.select({ web: 'hover:opacity-90' }));
// A secondary button on heroInk: a clear onHero glass with an onHero edge, not a page surface that outshone
// the primary. The contrast test holds onHero over this tint at 4.5:1.
const HERO_SECONDARY = cn('border-on-hero/50 bg-on-hero/10 active:bg-on-hero/20', Platform.select({ web: 'hover:bg-on-hero/20' }));

// On a filled button a grey key cap looked pasted on. There the cap is a clear outline in the label color.
const CAP_ON_FILL: Record<'primary' | 'secondary' | 'ghost' | 'destructive', string> = {
  primary: PRIMARY ? 'border-on-primary/40 bg-transparent text-on-primary' : 'border-on-accent/40 bg-transparent text-on-accent',
  destructive: 'border-on-accent/40 bg-transparent text-on-accent',
  secondary: '',
  ghost: '',
};

const buttonVariants = cva(
  cn(
    'flex-row items-center justify-center gap-2 rounded-md border border-transparent',
    Platform.select({ web: 'cursor-pointer select-none transition-colors duration-150 disabled:cursor-not-allowed' }),
    FOCUS_RING,
    PRESS,
    slot('button')
  ),
  {
    variants: {
      variant: {
        primary: cn(PRIMARY_FILL, slot('button.primary')),
        secondary: cn(
          'border-border-strong bg-surface active:bg-sunken',
          Platform.select({ web: 'hover:bg-sunken' }),
          slot('button.secondary')
        ),
        ghost: cn('bg-transparent active:bg-sunken', Platform.select({ web: 'hover:bg-sunken' }), slot('button.ghost')),
        destructive: cn('bg-danger active:opacity-90', Platform.select({ web: 'hover:opacity-90' }), slot('button.destructive')),
      },
      // Native uses a minimum height with padding, so labels grow with the system text size instead of clipping.
      // Native sm is 44 pt too: the platform touch-target minimum.
      size: {
        // On the web, h-control and h-control-sm come from the theme's density (40 px and 36 px by default).
        sm: cn('px-3', Platform.select({ web: 'h-control-sm', default: 'min-h-11 py-2' })),
        md: cn('px-4', Platform.select({ web: 'h-control', default: 'min-h-11 py-2' })),
        lg: cn('px-6', Platform.select({ web: 'h-12', default: 'min-h-12 py-2' }), slot('button.lg')),
        icon: Platform.select({ web: 'h-control w-control', default: 'h-11 w-11' }) ?? 'h-11 w-11',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  }
);

const buttonTextVariants = cva(cn('font-body text-sm font-semibold', slot('button.label')), {
  variants: {
    variant: {
      primary: PRIMARY ? 'text-on-primary' : 'text-on-accent',
      secondary: 'text-ink',
      ghost: cn('text-ink', slot('button.ghost.label')),
      destructive: 'text-on-accent',
    },
  },
  defaultVariants: { variant: 'primary' },
});

type ButtonProps = Omit<React.ComponentProps<typeof Pressable>, 'children'> &
  VariantProps<typeof buttonVariants> & {
    children?: React.ReactNode;
    /** Shows a spinner, sets aria-busy, and blocks presses. */
    loading?: boolean;
    /** Icon before the label. For an icon-only button, use IconButton. */
    icon?: LucideIcon;
    /**
     * A single key that presses the button on the web, such as "n" for New item. A key cap after the label
     * shows it. The caller passes the action in onShortcut, because a shortcut has no press event.
     */
    shortcut?: string;
    onShortcut?: () => void;
    /** False keeps a secondary button off the theme's wire border, for a button with its own brand colors. */
    wire?: boolean;
    /** Classes for the label and icon, for a slot that recolors the label on its own fill. */
    labelClassName?: string;
  };

function Button({
  className,
  variant = 'primary',
  size,
  loading = false,
  disabled,
  icon,
  children,
  style,
  shortcut: wanted,
  onShortcut,
  wire = true,
  labelClassName,
  ...props
}: ButtonProps) {
  // While the person has turned shortcuts off, the button shows no key cap and names no key.
  const [shortcutsOn] = useShortcutsEnabled();
  const shortcut = shortcutsOn ? wanted : undefined;
  useShortcut(shortcut ?? '', () => onShortcut?.(), !!shortcut && !!onShortcut && !disabled && !loading);
  const keyshortcuts = Platform.OS === 'web' && shortcut ? ({ 'aria-keyshortcuts': shortcut.toUpperCase() } as object) : {};
  const { tokens, palette, mode } = useTheme();
  const heroGround = React.useContext(GroundContext) === 'hero';
  const onHero = heroGround && variant === 'primary';
  const inverse = onHero && HERO_INVERSE;
  const heroSecondary = heroGround && variant === 'secondary';
  // A disabled primary button is a neutral well with muted text. Half-opacity accent read as a muddy color on
  // dark surfaces (a light accent over a dark card). Loading keeps the fill and dims it: the action is running.
  const muted = variant === 'primary' && !!disabled && !loading;
  const shadowKey = !muted && (variant === 'primary' || variant === 'destructive') ? theme.skin.effects.buttonShadow ?? 'sm' : 'none';
  const shadow = shadowKey === 'none' ? undefined : { boxShadow: tokens.shadow[shadowKey] };
  const textClass = cn(
    inverse
      ? cn(buttonTextVariants({ variant }), 'text-hero-ink')
      : heroSecondary
        ? cn(buttonTextVariants({ variant }), 'text-on-hero')
        : buttonTextVariants({ variant }),
    labelClassName,
    muted && 'text-muted',
    // A theme's ghost underline (button.ghost.label) marks a live action, so a disabled ghost button drops it.
    variant === 'ghost' && (disabled || loading) && 'no-underline'
  );
  const fill = variant === 'primary' && !inverse && !muted ? theme.skin.effects.buttonFill : undefined;
  const spinnerKey = inverse ? 'heroInk' : variant === 'primary' || variant === 'destructive' ? 'onAccent' : 'ink';
  const onPrimary = variant === 'primary' && PRIMARY && !inverse;
  const spinnerColor = onPrimary
    ? Platform.OS === 'web'
      ? 'rgb(var(--color-on-primary))'
      : theme.tokens[mode].onPrimary
    : Platform.OS === 'web'
      ? colorVar(spinnerKey)
      : palette[spinnerKey];
  return (
    <TextClassContext.Provider value={textClass}>
      <Pressable
        role="button"
        aria-busy={loading || undefined}
        aria-disabled={disabled || loading || undefined}
        disabled={disabled || loading}
        className={cn(
          buttonVariants({ variant, size }),
          inverse ? HERO_INVERSE_FILL : onHero && heroEdge(mode),
          variant === 'secondary' && (heroSecondary ? HERO_SECONDARY : wire && WIRE_CLASS),
          fill && cn('relative overflow-hidden', Platform.select({ web: 'isolate' })),
          // The border keeps the button's shape where sunken sits close to the card (dark mode).
          muted
            ? cn('border-border bg-sunken active:bg-sunken', Platform.select({ web: 'hover:bg-sunken' }), slot('button.disabled'))
            : (disabled || loading) && 'opacity-50',
          className
        )}
        style={[shadow, style as object]}
        {...keyshortcuts}
        {...props}>
        {fill ? <Fill keys={fill} /> : null}
        {loading ? (
          <ActivityIndicator size="small" color={spinnerColor} aria-label="Loading" accessibilityLabel="Loading" />
        ) : icon ? (
          <Icon as={icon} size={16} />
        ) : null}
        {typeof children === 'string' ? <Text>{children}</Text> : children}
        {shortcut ? (
          <Kbd className="ml-1" capClassName={inverse ? 'border-hero-ink/40 bg-transparent text-hero-ink' : CAP_ON_FILL[variant ?? 'primary']}>
            {shortcut.toUpperCase()}
          </Kbd>
        ) : null}
      </Pressable>
    </TextClassContext.Provider>
  );
}

type IconButtonProps = Omit<ButtonProps, 'icon' | 'children' | 'size'> & {
  icon: LucideIcon;
  /** Accessible name. Required: the button has no visible text. */
  label: string;
};

function IconButton({ icon, label, variant = 'ghost', ...props }: IconButtonProps) {
  return (
    <Button variant={variant} size="icon" aria-label={label} accessibilityLabel={label} {...props}>
      <View pointerEvents="none">
        <Icon as={icon} size={18} />
      </View>
    </Button>
  );
}

export { Button, buttonTextVariants, buttonVariants, IconButton };
export type { ButtonProps, IconButtonProps };
