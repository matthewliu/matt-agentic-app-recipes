// Settings page: profile and notification sections with demo values, a real account section (the sign-in email
// from the host session, read-only), and a real appearance section.
// The appearance control writes the host appearance preference, saved on this device. "Save profile" sets the
// kit's account name in app memory only. The other demo Save buttons change component state only. Each says so in a
// toast.
import Head from 'expo-router/head';
import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { Avatar } from '@/components/ui/components/avatar';
import { DemoBadge } from '@/components/ui/components/badge';
import { Button } from '@/components/ui/components/button';
import { Card } from '@/components/ui/components/card';
import { Switch } from '@/components/ui/components/choice';
import { FormField } from '@/components/ui/components/form-field';
import { Input } from '@/components/ui/components/input';
import { Text } from '@/components/ui/components/text';
import { useToast } from '@/components/ui/components/toast';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { AppearanceControl } from '@/components/ui/shell/appearance-control';
import { PAGE_SCROLL_PROPS, useAccountName } from '@/components/ui/shell';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';
import { useSession } from '@/session';

import { DEMO_NOTIFICATIONS, DEMO_PROFILE, DEMO_PROFILE_SAVED_MESSAGE, DEMO_SAVED_MESSAGE, type NotificationKey } from './demo';
import { themePicture } from './photos';

/** The picture seed of the profile cover. */
const COVER = 'settings-cover';
const COVER_PICTURE = themePicture('cover', 'profile cover');

/**
 * The profile header: a demo cover photo, the initials over its lower edge, and the saved name and team on the card
 * below it. No text sits on the photo. The photo is decorative, so assistive technology skips it, and it dims in dark
 * mode. "Change cover" shows where an app puts its cover upload; in the demo it only says so in a toast.
 */
function ProfileCover({ name, team, onChangeCover }: { name: string; team: string; onChangeCover: () => void }) {
  return (
    <View testID="settings-cover" className="gap-2">
      <View aria-hidden className={cn('relative h-24 overflow-hidden rounded-md bg-sunken md:h-32', slot('media'))}>
        <Placeholder seed={COVER} fill label={COVER_PICTURE.label} photo={COVER_PICTURE.photo} dimInDark />
      </View>
      <View className="flex-row items-start gap-3 px-3">
        {/* The ring in the card color keeps the initials clear of the photo they overlap. It takes only the
            theme's avatar shape: a theme avatar edge or fill would replace the ring. */}
        <View className={cn('-mt-10 rounded-full p-1', slot('avatar'), 'border-0 bg-surface')}>
          <Avatar name={name} size="lg" decorative />
        </View>
        {/* Phones put the button under the name, so a theme with wide caps does not cut the name short. */}
        <View className="min-w-0 flex-1 gap-2 pt-1 md:flex-row md:items-start">
          <View className="min-w-0 md:flex-1">
            <Text numberOfLines={1} className="font-semibold text-ink">
              {name}
            </Text>
            <Text variant="muted" numberOfLines={1}>
              {team}
            </Text>
          </View>
          <Button variant="secondary" size="sm" className="shrink-0 self-start" onPress={onChangeCover}>
            Change cover
          </Button>
        </View>
      </View>
    </View>
  );
}

function Section({
  testID,
  title,
  description,
  demo,
  children,
}: {
  testID: string;
  title: string;
  description: string;
  demo: boolean;
  children: React.ReactNode;
}) {
  return (
    <View testID={testID} className="gap-4 md:flex-row md:gap-8">
      <View className="gap-1 md:w-64">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text variant="h2" className={cn('text-xl', slot('heading.item'))}>
            {title}
          </Text>
          {demo ? <DemoBadge /> : null}
        </View>
        <Text variant="muted">{description}</Text>
      </View>
      <Card className="flex-1 gap-4">{children}</Card>
    </View>
  );
}

export default function SettingsScreen() {
  const toast = useToast();
  const { email } = useSession();
  // The display name is the account's, from the kit: the account menu and the feed show the same name and
  // initials. Until the person saves one, the header shows the sign-in email.
  const account = useAccountName();
  const [displayName, setDisplayName] = React.useState<string>(account.displayName ?? '');
  const [team, setTeam] = React.useState<string>(DEMO_PROFILE.team);
  // The profile header shows the saved values, so typing does not look saved before "Save profile".
  const [savedTeam, setSavedTeam] = React.useState<string>(DEMO_PROFILE.team);
  const [notify, setNotify] = React.useState<Record<NotificationKey, boolean>>(
    () => Object.fromEntries(DEMO_NOTIFICATIONS.map((n) => [n.key, n.on])) as Record<NotificationKey, boolean>
  );

  // An empty name is valid: the app then shows the sign-in email. So a save that changes only the team works, and a
  // saved name can be cleared.
  const saveProfile = () => {
    const name = displayName.trim();
    account.setDisplayName(name === '' ? undefined : name);
    setDisplayName(name);
    setSavedTeam(team.trim());
    toast.show(DEMO_PROFILE_SAVED_MESSAGE);
  };

  return (
    <ScrollView className={cn('flex-1 bg-canvas', slot('page'))} contentContainerClassName="mx-auto w-full max-w-5xl gap-10 px-4 py-6 md:px-8 md:py-8" {...PAGE_SCROLL_PROPS}>
      {/* Web only: on iOS, expo-router's Head needs a handoff origin in the app config. Without one it throws in
          development and shows an alert in a release build. */}
      {Platform.OS === 'web' ? (
        <Head>
          <title>Settings</title>
        </Head>
      ) : null}
      <View className="gap-1">
        <Text variant="h1">Settings</Text>
        <Text variant="muted">Profile and notifications on this page are demo settings. Your sign-in email is real. Appearance is real and stays on this device.</Text>
      </View>

      <Section testID="settings-profile" title="Profile" description="How you appear to your team." demo>
        <ProfileCover
          name={account.label}
          team={savedTeam || 'No team'}
          onChangeCover={() => toast.show('Demo: changing the cover is not part of this template.')}
        />
        <FormField label="Display name" hint="Leave it empty to show your sign-in email.">
          <Input value={displayName} onChangeText={setDisplayName} autoComplete="name" />
        </FormField>
        <FormField label="Team">
          <Input value={team} onChangeText={setTeam} />
        </FormField>
        <View className="flex-row">
          <Button onPress={saveProfile}>Save profile</Button>
        </View>
      </Section>

      {/* Real data from the host session, so it is not in a section labeled Demo. */}
      <Section testID="settings-account" title="Account" description="The account you signed in with." demo={false}>
        {/* Read-only, not disabled: the value stays readable at full contrast. */}
        <FormField label="Sign-in email" hint="Change it in your Google account.">
          <Input value={email ?? ''} readOnly />
        </FormField>
      </Section>

      <Section testID="settings-notifications" title="Notifications" description="Which emails the app would send you." demo>
        {DEMO_NOTIFICATIONS.map((n) => (
          <Switch
            key={n.key}
            checked={notify[n.key]}
            onCheckedChange={(on) => setNotify((s) => ({ ...s, [n.key]: on }))}
            label={n.label}
            description={n.description}
          />
        ))}
        <View className="flex-row">
          <Button onPress={() => toast.show(DEMO_SAVED_MESSAGE)}>Save notifications</Button>
        </View>
      </Section>

      <Section testID="settings-appearance" title="Appearance" description="Light, dark, or match this device. Applies at once." demo={false}>
        <AppearanceControl label="Color mode" />
      </Section>
    </ScrollView>
  );
}
