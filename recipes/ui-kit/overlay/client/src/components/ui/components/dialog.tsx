import * as DialogPrimitive from '@rn-primitives/dialog';
import * as React from 'react';
import { Platform, View, type GestureResponderEvent, type ViewProps } from 'react-native';

import { X } from '@/components/ui/icons';
import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { FOCUS_RING } from './focus';
import { Icon } from './icon';
import { FullWindowOverlay, NativeOnlyAnimatedView } from './overlay';
import { textVariants } from './text';

const Dialog = DialogPrimitive.Root;
const DialogTrigger = DialogPrimitive.Trigger;
const DialogClose = DialogPrimitive.Close;

function DialogOverlay({ children }: { children?: React.ReactNode }) {
  const { onOpenChange } = DialogPrimitive.useRootContext();
  function onOverlayPress(event: GestureResponderEvent) {
    // Web: a press on the scrim itself closes the dialog. Presses inside the panel do not.
    if (event.target === event.currentTarget) onOpenChange(false);
  }
  return (
    <FullWindowOverlay>
      <DialogPrimitive.Overlay
        className={cn(
          'absolute bottom-0 left-0 right-0 top-0 z-50 items-center justify-center bg-black/50 p-4',
          Platform.select({ web: 'fixed cursor-default' })
        )}
        onPress={Platform.select({ web: onOverlayPress })}
        asChild={Platform.OS !== 'web'}>
        <NativeOnlyAnimatedView as="Pressable">
          <>{children}</>
        </NativeOnlyAnimatedView>
      </DialogPrimitive.Overlay>
    </FullWindowOverlay>
  );
}

type DialogContentProps = React.ComponentProps<typeof DialogPrimitive.Content> & {
  portalHost?: string;
  /** Label of the close button for assistive technology. */
  closeLabel?: string;
};

function DialogContent({ className, portalHost, children, closeLabel = 'Close', ...props }: DialogContentProps) {
  const { tokens } = useTheme();
  return (
    <DialogPrimitive.Portal hostName={portalHost}>
      <DialogOverlay>
        <DialogPrimitive.Content
          className={cn(
            'z-50 w-full max-w-lg gap-4 rounded-lg border border-border bg-surface p-6',
            Platform.select({ web: 'cursor-auto' }),
            slot('dialog'),
            className
          )}
          style={{ boxShadow: tokens.shadow.md }}
          {...props}>
          <>{children}</>
          <DialogPrimitive.Close
            aria-label={closeLabel}
            accessibilityLabel={closeLabel}
            hitSlop={12}
            className={cn('absolute right-3 top-3 h-9 w-9 items-center justify-center rounded-md active:bg-sunken', Platform.select({ web: 'hover:bg-sunken' }), FOCUS_RING)}>
            <Icon as={X} size={18} className="text-muted" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogOverlay>
    </DialogPrimitive.Portal>
  );
}

function DialogHeader({ className, ...props }: ViewProps) {
  return <View className={cn('gap-1.5 pr-8', className)} {...props} />;
}

function DialogFooter({ className, ...props }: ViewProps) {
  return <View className={cn('flex-col-reverse gap-2 md:flex-row md:justify-end', className)} {...props} />;
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title className={cn(textVariants({ variant: 'h3' }), className)} {...props} />;
}

function DialogDescription({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return <DialogPrimitive.Description className={cn('font-body text-sm text-muted', className)} {...props} />;
}

export { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger };
