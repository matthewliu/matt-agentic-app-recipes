// The spotlight layout: the theme's band photo opens the page. An empty conversation shows the photo with a card
// that greets the person and offers starts. In a conversation the photo shrinks to a band behind the header strip,
// and replies are cards. The message box is pinned at the foot of the page in both states. A theme with no band
// photo gets the thread layout instead (screen.tsx).
import * as React from 'react';
import { ScrollView, View } from 'react-native';

import { Text } from '@/components/ui/components/text';
import { Placeholder } from '@/components/ui/placeholder/placeholder';
import { slot, type ThemePhoto } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import type { Conversation } from './conversation';
import { AssistantMark, ClearChat, Composer, CONVERSATION_SCROLL_PROPS, PageTitle, Starters, Turns } from './parts';

const SEED = 'chat-spotlight';

export function SpotlightLayout({ chat, photo }: { chat: Conversation; photo: ThemePhoto }) {
  const empty = chat.messages.length === 0;
  return (
    <View testID="chat-page" {...chat.pageProps} className={cn('flex-1 bg-canvas', slot('page'))}>
      <PageTitle />
      {empty ? null : (
        <View className="relative overflow-hidden">
          {/* The band is decoration behind the header strip; the greeting shows the photo with its demo label. */}
          <View aria-hidden importantForAccessibility="no-hide-descendants" className="absolute inset-0">
            <Placeholder seed={SEED} fill hideBadge photo={photo.source} dimInDark />
          </View>
          <View className={cn('mt-8 flex-row items-center gap-3 bg-surface/90 px-4 py-2 md:px-8', slot('chat.header'))}>
            <AssistantMark size={28} />
            <Text className={cn('flex-1 font-head text-base font-semibold text-ink', slot('heading.minor'))}>Assistant</Text>
            <ClearChat chat={chat} icon />
          </View>
        </View>
      )}
      <ScrollView
        testID="chat-scroll"
        {...CONVERSATION_SCROLL_PROPS}
        {...chat.scrollProps}
        className="flex-1"
        contentContainerClassName={cn('mx-auto w-full px-4 md:px-8', empty ? 'max-w-5xl py-4 md:py-8' : 'max-w-3xl py-6')}>
        {empty ? (
          <View testID="chat-greeting">
            <View className="h-44 overflow-hidden rounded-lg md:h-72">
              <Placeholder seed={SEED} fill label={photo.alt} photo={photo.source} dimInDark />
            </View>
            <View className="-mt-12 mx-3 gap-1 rounded-lg border border-border bg-surface p-5 shadow-md md:mx-auto md:-mt-20 md:w-full md:max-w-xl">
              <View className="flex-row items-center gap-3">
                <AssistantMark size={40} />
                <View className="min-w-0 flex-1">
                  <Text variant="h3" className={slot('chat.greeting')}>
                    Ask the assistant
                  </Text>
                  <Text variant="muted" className="text-sm">
                    Pick a start, or write your own message below.
                  </Text>
                </View>
              </View>
            </View>
            <Starters chat={chat} className="mt-5 max-w-xl self-center" />
          </View>
        ) : (
          <Turns chat={chat} look="card" />
        )}
      </ScrollView>
      <View className="border-t border-border bg-canvas px-4 py-3 md:px-8">
        <View className="mx-auto w-full max-w-3xl">
          <Composer chat={chat} shape="box" />
        </View>
      </View>
    </View>
  );
}
