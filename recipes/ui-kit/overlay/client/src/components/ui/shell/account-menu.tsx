// The signed-in account menu: who is signed in, the appearance choice, and sign-out.
// Sign-out calls the host session only. The host (app) gate redirects when the status changes.
import * as React from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Avatar } from '@/components/ui/components/avatar';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu';
import { FOCUS_RING } from '@/components/ui/components/focus';
import { useShortcutsEnabled } from '@/components/ui/components/shortcuts';
import { Text } from '@/components/ui/components/text';
import { useToast } from '@/components/ui/components/toast';
import { LogOut } from '@/components/ui/icons';
import { APPEARANCE_OPTIONS, useAppearance } from '@/components/ui/theme/appearance';
import { cn } from '@/lib/utils';
import { useSession } from '@/session';

import { useAccountName } from './account-name';
import { nativeLabel, WebOnlyLabel } from './labels';

/**
 * Sign out through the host. A false result means the server did not confirm. On native the host has already
 * cleared the device, so it is signed out. On the web the host keeps the session that the server still holds.
 */
export function useSignOut() {
  const { signOut } = useSession();
  const toast = useToast();
  const [pending, setPending] = React.useState(false);
  const run = React.useCallback(async () => {
    if (pending) return;
    setPending(true);
    try {
      const confirmed = await signOut();
      if (!confirmed && Platform.OS === 'web') {
        // Never tell a person on a shared computer that they are signed out when the session may still be open.
        toast.show('Sign-out did not finish. If you are still signed in, try again.', { tone: 'danger' });
      } else if (!confirmed) {
        toast.show('You are signed out on this device. The server did not confirm, so other sessions may stay open.');
      }
    } catch {
      toast.show('Sign-out did not finish. Try again.', { tone: 'danger' });
    } finally {
      setPending(false);
    }
  }, [pending, signOut, toast]);
  return { signOut: run, pending };
}

export function AccountMenu({ showEmail = false, className }: { showEmail?: boolean; className?: string }) {
  const { preference, setPreference } = useAppearance();
  const { signOut, pending } = useSignOut();
  const [shortcutsOn, setShortcutsOn] = useShortcutsEnabled();
  // The saved display name, else the email: the same name and initials as the settings profile. "Signed in as"
  // names the sign-in email.
  const name = useAccountName().label;
  const { email } = useSession();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Pressable
          role="button"
          {...nativeLabel(`Account menu for ${name}`)}
          className={cn(
            'min-h-11 flex-row items-center gap-2 rounded-md px-1.5',
            Platform.select({ web: 'cursor-pointer hover:bg-on-nav/10' }),
            FOCUS_RING,
            // The nav links' ring: the trigger sits on the nav color, where the page accent ring can vanish.
            Platform.select({ web: 'focus-visible:ring-on-nav focus-visible:ring-offset-nav' }),
            className
          )}>
          <WebOnlyLabel>Account menu for</WebOnlyLabel>
          <Avatar name={name} size="sm" decorative />
          {showEmail ? (
            <Text numberOfLines={1} className="flex-1 text-sm text-on-nav">
              {name}
            </Text>
          ) : (
            <WebOnlyLabel>{name}</WebOnlyLabel>
          )}
        </Pressable>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[14rem]">
        <View className="gap-0.5 px-2 py-1.5">
          <Text className="text-xs text-muted">Signed in as</Text>
          <Text numberOfLines={1} className="text-sm font-semibold text-ink">
            {email ?? name}
          </Text>
        </View>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Appearance</DropdownMenuLabel>
        {APPEARANCE_OPTIONS.map((option) => (
          <DropdownMenuCheckboxItem
            key={option.value}
            checked={preference === option.value}
            onCheckedChange={() => setPreference(option.value)}
            closeOnPress={false}>
            {option.label}
          </DropdownMenuCheckboxItem>
        ))}
        {Platform.OS === 'web' ? (
          <>
            <DropdownMenuSeparator />
            {/* WCAG 2.1.4: a person can turn the single-key shortcuts ("/" and "n") off. */}
            <DropdownMenuCheckboxItem checked={shortcutsOn} onCheckedChange={setShortcutsOn} closeOnPress={false}>
              Keyboard shortcuts
            </DropdownMenuCheckboxItem>
          </>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem icon={LogOut} disabled={pending} onPress={() => void signOut()}>
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
