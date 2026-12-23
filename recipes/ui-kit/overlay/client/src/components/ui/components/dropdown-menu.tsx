import * as DropdownMenuPrimitive from '@rn-primitives/dropdown-menu';
import * as React from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Check, type LucideIcon } from '@/components/ui/icons';
import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { FOCUS_INSET } from './focus';
import { Icon } from './icon';
import { Kbd, SHOW_KEY_HINTS } from './kbd';
import { FLOATING, FullWindowOverlay, MENU_INSETS, NativeOnlyAnimatedView } from './overlay';
import { useShortcutsEnabled } from './shortcuts';
import { Text, TextClassContext } from './text';

const DropdownMenu = DropdownMenuPrimitive.Root;
const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;
const DropdownMenuGroup = DropdownMenuPrimitive.Group;

function DropdownMenuContent({
  className,
  portalHost,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Content> & { portalHost?: string }) {
  const { tokens } = useTheme();
  return (
    <DropdownMenuPrimitive.Portal hostName={portalHost}>
      <FullWindowOverlay>
        <DropdownMenuPrimitive.Overlay style={Platform.select({ native: StyleSheet.absoluteFill })} asChild={Platform.OS !== 'web'}>
          <NativeOnlyAnimatedView as="Pressable">
            <TextClassContext.Provider value="text-ink">
              <DropdownMenuPrimitive.Content
                className={cn(FLOATING, 'z-50 min-w-[10rem] overflow-hidden p-1', slot('menu'), className)}
                style={{ boxShadow: tokens.shadow.md }}
                // At 390 the menu sat flush on the screen edge.
                insets={MENU_INSETS}
                {...props}
              />
            </TextClassContext.Provider>
          </NativeOnlyAnimatedView>
        </DropdownMenuPrimitive.Overlay>
      </FullWindowOverlay>
    </DropdownMenuPrimitive.Portal>
  );
}

// The sunken tint alone is under 1.5:1 against the menu surface in every theme, so a focused item also gets
// the inset focus ring (FOCUS_INSET uses :focus-visible; arrow-key moves in the menu count as keyboard focus).
const ITEM = cn(
  'relative min-h-10 flex-row items-center gap-2 rounded-sm px-2 py-2 active:bg-sunken',
  // group: the menu.item.label slot can recolor the label while the row is focused (web:group-focus:...).
  Platform.select({ web: 'group cursor-pointer outline-none focus:bg-sunken data-[disabled]:pointer-events-none' }),
  FOCUS_INSET,
  slot('menu.item.active')
);
const ITEM_LABEL = slot('menu.item.label');

/**
 * Menu key caps (kit 0.11.0): while the menu is open, the item's single key runs it and closes the menu. Only when
 * the theme shows keyboard hints (SHOW_KEY_HINTS, web) and the person has shortcuts on: then the key cap shows the
 * key. Without the cap, a letter keeps its usual menu meaning (move to the item that starts with it).
 */
function useMenuKey(key: string | undefined, run: (() => void) | undefined, enabled: boolean) {
  const { onOpenChange } = DropdownMenuPrimitive.useRootContext();
  React.useEffect(() => {
    if (!enabled || !key || Platform.OS !== 'web') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() !== key.toLowerCase()) return;
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
      run?.();
    };
    // Capture: the key runs the item before the menu's type-ahead moves the focus.
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [key, run, enabled, onOpenChange]);
}

function DropdownMenuItem({
  className,
  tone = 'default',
  icon,
  shortcut: wanted,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.Item> & {
  tone?: 'default' | 'danger';
  icon?: LucideIcon;
  /** A single key that runs the item while the menu is open, shown as a key cap (web, keyboard hints on). */
  shortcut?: string;
  children?: React.ReactNode;
}) {
  const [shortcutsOn] = useShortcutsEnabled();
  const shortcut = SHOW_KEY_HINTS && shortcutsOn && !props.disabled ? wanted : undefined;
  useMenuKey(shortcut, props.onPress as (() => void) | undefined, !!shortcut);
  const keyshortcuts = shortcut ? ({ 'aria-keyshortcuts': shortcut.toUpperCase() } as object) : {};
  return (
    <TextClassContext.Provider value={cn('font-body text-sm select-none', tone === 'danger' ? 'text-danger' : 'text-ink', ITEM_LABEL)}>
      <DropdownMenuPrimitive.Item className={cn(ITEM, props.disabled && 'opacity-50', className)} {...keyshortcuts} {...props}>
        {icon ? <Icon as={icon} size={16} /> : null}
        {typeof children === 'string' ? <Text>{children}</Text> : children}
        {shortcut ? <Kbd className="ml-auto pl-4">{shortcut.toUpperCase()}</Kbd> : null}
      </DropdownMenuPrimitive.Item>
    </TextClassContext.Provider>
  );
}

// On the web the primitive renders role="button" with aria-checked, and screen readers drop the checked
// state for a button. menuitemcheckbox is the ARIA role for a checkable menu item. React Native's role type
// does not list it, hence the cast. On a device the primitive's own role="checkbox" stays.
const WEB_CHECK_ROLE = Platform.OS === 'web' ? { role: 'menuitemcheckbox' as never } : {};

function DropdownMenuCheckboxItem({
  className,
  children,
  ...props
}: React.ComponentProps<typeof DropdownMenuPrimitive.CheckboxItem> & { children?: React.ReactNode }) {
  return (
    <TextClassContext.Provider value={cn('font-body text-sm text-ink select-none', ITEM_LABEL)}>
      <DropdownMenuPrimitive.CheckboxItem
        className={cn(ITEM, 'pl-8', props.disabled && 'opacity-50', className)}
        {...WEB_CHECK_ROLE}
        {...props}>
        <View className="absolute left-2 h-4 w-4 items-center justify-center">
          <DropdownMenuPrimitive.ItemIndicator>
            <Icon as={Check} size={16} className="text-accent" />
          </DropdownMenuPrimitive.ItemIndicator>
        </View>
        {typeof children === 'string' ? <Text>{children}</Text> : children}
      </DropdownMenuPrimitive.CheckboxItem>
    </TextClassContext.Provider>
  );
}

function DropdownMenuLabel({ className, ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Label>) {
  return <DropdownMenuPrimitive.Label className={cn('px-2 py-1.5 font-body text-xs font-semibold text-muted', className)} {...props} />;
}

function DropdownMenuSeparator({ className, ...props }: React.ComponentProps<typeof DropdownMenuPrimitive.Separator>) {
  return <DropdownMenuPrimitive.Separator className={cn('-mx-1 my-1 h-px bg-border', className)} {...props} />;
}

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
};
