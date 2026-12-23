// The thread layout: a messenger. A header bar names the assistant, replies are bubbles beside its mark, and a
// round message box is pinned at the foot of the page. An empty conversation greets the person in the middle.
import * as React from 'react';
import { ScrollView, View } from 'react-native';

import { Text } from '@/components/ui/components/text';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import type { Conversation } from './conversation';
import { AssistantMark, ClearChat, Composer, CONVERSATION_SCROLL_PROPS, PageTitle, Starters, Turns } from './parts';

export function ThreadLayout({ chat }: { chat: Conversation }) {
  const empty = chat.messages.length === 0;
  return (
    <View testID="chat-page" {...chat.pageProps} className={cn('flex-1 bg-canvas', slot('page'))}>
      <PageTitle />
      <View className={cn('flex-row items-center gap-3 border-b border-border bg-surface px-4 py-2.5 md:px-8', slot('chat.header'))}>
        <AssistantMark size={36} />
        <View className="min-w-0 flex-1">
          <Text className={cn('font-head text-base font-semibold text-ink', slot('heading.minor'))}>Assistant</Text>
          {/* The status line in the message box tells screen readers; this line is for the eye. */}
          <Text aria-hidden className="text-xs text-muted">
            {chat.busy ? 'Writing a reply…' : 'Replies appear as they are written'}
          </Text>
        </View>
        <ClearChat chat={chat} icon />
      </View>
      <ScrollView
        testID="chat-scroll"
        {...CONVERSATION_SCROLL_PROPS}
        {...chat.scrollProps}
        className="flex-1"
        contentContainerClassName={cn('mx-auto w-full max-w-3xl px-4 py-6 md:px-8', empty && 'flex-grow justify-center')}>
        {empty ? (
          <View testID="chat-greeting" className="items-center gap-3 py-6">
            <AssistantMark size={56} className="rounded-xl" />
            <Text variant="h2" className={cn('text-center', slot('chat.greeting'))}>
              Hi, how can I help?
            </Text>
            <Text variant="muted" className="max-w-md text-center">
              Ask a question or pick a start. The reply appears as it is written.
            </Text>
            <Starters chat={chat} className="mt-3 max-w-xl" />
          </View>
        ) : (
          <Turns chat={chat} look="bubble" />
        )}
      </ScrollView>
      <View className="border-t border-border bg-canvas px-4 py-3 md:px-8">
        <View className="mx-auto w-full max-w-3xl">
          <Composer chat={chat} shape="pill" />
        </View>
      </View>
    </View>
  );
}
