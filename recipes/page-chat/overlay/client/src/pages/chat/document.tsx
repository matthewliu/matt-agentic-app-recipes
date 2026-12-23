// The document layout: a writing desk. Replies are prose on the page under a speaker line, the person's turns are
// notes on the right, and a tall message box is pinned at the foot of the page. An empty conversation opens with a
// large question in the theme's heading font and a list of starts.
import * as React from 'react';
import { ScrollView, View } from 'react-native';

import { Text } from '@/components/ui/components/text';
import { slot } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import type { Conversation } from './conversation';
import { ClearChat, Composer, CONVERSATION_SCROLL_PROPS, PageTitle, Starters, Turns } from './parts';

export function DocumentLayout({ chat }: { chat: Conversation }) {
  const empty = chat.messages.length === 0;
  return (
    <View testID="chat-page" {...chat.pageProps} className={cn('flex-1 bg-canvas', slot('page'))}>
      <PageTitle />
      <ScrollView
        testID="chat-scroll"
        {...CONVERSATION_SCROLL_PROPS}
        {...chat.scrollProps}
        className="flex-1"
        contentContainerClassName={cn('mx-auto w-full max-w-[760px] gap-6 px-5 pb-6 pt-6 md:px-8 md:pt-10', empty && 'flex-grow justify-end')}>
        {empty ? (
          <View testID="chat-greeting" className="gap-6">
            <View className="gap-2">
              <Text variant="display" className={cn('text-4xl md:text-5xl', slot('chat.greeting'))}>
                What should we work on?
              </Text>
              <Text variant="lead" className="text-muted">
                Ask a question, or start from one of these. The reply appears as it is written.
              </Text>
            </View>
            <Starters chat={chat} look="list" />
          </View>
        ) : (
          <>
            <View className="flex-row justify-end">
              <ClearChat chat={chat} />
            </View>
            <Turns chat={chat} look="prose" />
          </>
        )}
      </ScrollView>
      {/* The same side padding and width as the page column above, so the box lines up with the text. */}
      <View className="px-5 pb-4 pt-2 md:px-8">
        <View className="mx-auto w-full max-w-[696px]">
          <Composer chat={chat} shape="tall" footnote="Replies come from an AI model and can be wrong." />
        </View>
      </View>
    </View>
  );
}
