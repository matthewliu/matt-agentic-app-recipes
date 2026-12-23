// The pieces that the three chat layouts share: the message box with Send inside it, the turns of the conversation,
// the reply actions (Copy and Retry), the suggestion starters, Clear chat, and the assistant's mark.
import * as Clipboard from 'expo-clipboard';
import Head from 'expo-router/head';
import CopyIcon from 'lucide-react-native/icons/copy';
import * as React from 'react';
import { Platform, Pressable, type ScrollViewProps, View } from 'react-native';

import { Button, IconButton } from '@/components/ui/components/button';
import { FOCUS_RING } from '@/components/ui/components/focus';
import { Icon } from '@/components/ui/components/icon';
import { Input } from '@/components/ui/components/input';
import { Text } from '@/components/ui/components/text';
import { useToast } from '@/components/ui/components/toast';
import { ArrowRight, RotateCcw, SendHorizontal, Sparkles, Square, Trash } from '@/components/ui/icons';
import { PAGE_SCROLL_PROPS } from '@/components/ui/shell';
import { slot, useTheme } from '@/components/ui/theme';
import { cn } from '@/lib/utils';

import { type Conversation, MARK_TEXT, STARTERS } from './conversation';
import { ReplyText } from './reply-text';
import type { ChatMessage } from './transport';

/**
 * Text for screen readers only. On the web it is the usual visually hidden box. On iOS and Android it is a 1 px box
 * with clear text: a status line there must stay laid out, or TalkBack does not read its live region.
 */
export const SCREEN_READER_ONLY = Platform.select({
  web: 'sr-only',
  default: 'absolute h-px w-px overflow-hidden text-transparent',
});

/**
 * The conversation scroll on top of the kit's page scroll. The page lifts the pinned message box for the keyboard
 * itself (keyboard.ts), so iOS adds no inset of its own, and a drag closes the keyboard at once: the box would
 * otherwise stay lifted while the keyboard slides away under the finger.
 */
export const CONVERSATION_SCROLL_PROPS: ScrollViewProps = {
  ...PAGE_SCROLL_PROPS,
  automaticallyAdjustKeyboardInsets: false,
  keyboardDismissMode: Platform.OS === 'web' ? 'none' : 'on-drag',
};

/** The browser tab title and the page heading, on the web only. The layouts show no visible "Chat" title. */
export function PageTitle() {
  // Web only: on iOS, expo-router's Head needs a handoff origin in the app config. Without one it throws in
  // development and shows an alert in a release build.
  if (Platform.OS !== 'web') return null;
  return (
    <>
      <Head>
        <title>Chat</title>
      </Head>
      <Text variant="h1" className={SCREEN_READER_ONLY}>
        Chat
      </Text>
    </>
  );
}

/** The assistant's mark: a sparkle on the theme's soft accent. */
export function AssistantMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
      className={cn('items-center justify-center rounded-md bg-accent-soft', slot('chat.mark'), className)}>
      <Icon as={Sparkles} size={Math.round(size * 0.5)} className="text-on-accent-soft" />
    </View>
  );
}

/**
 * Clear chat, away from Send, so a slip does not delete the conversation, and Undo brings it back. It is not
 * offered mid-reply. `icon` shows the icon only, with the name for screen readers.
 */
export function ClearChat({ chat, icon = false }: { chat: Conversation; icon?: boolean }) {
  if (!chat.messages.length || chat.busy) return null;
  return icon ? (
    <IconButton icon={Trash} label="Clear chat" onPress={chat.clearChat} />
  ) : (
    <Button variant="ghost" size="sm" icon={Trash} aria-label="Clear chat" accessibilityLabel="Clear chat" onPress={chat.clearChat}>
      Clear chat
    </Button>
  );
}

type ComposerShape = 'pill' | 'box' | 'tall';

/**
 * The message box, pinned at the foot of the page, with Send (Stop while a reply streams) inside it. The status
 * line, the room left, and the character count sit with it, so a failure shows even when the person has scrolled
 * up to read. The field's name is "Message" for screen readers; the placeholder says what to do.
 */
export function Composer({ chat, shape: asked, footnote }: { chat: Conversation; shape: ComposerShape; footnote?: string }) {
  const { tokens } = useTheme();
  // A pill suits a theme with round corners. A theme with square or near-square corners keeps its own box.
  const shape = asked === 'pill' && tokens.radius.lg < 8 ? 'box' : asked;
  const ids = React.useId().replace(/:/g, '');
  const errorId = `${ids}-error`;
  const keysId = `${ids}-keys`;
  const tall = shape === 'tall';
  // The message box ref, apart from the rest of the conversation: the React Compiler treats a value used as a
  // ref as a ref, and the other fields are plain render values.
  const { box } = chat;
  // The status line shows when it has news for the person (a stop or a failure). "Replying…" and "Reply complete."
  // are for screen readers: the reply itself shows them.
  const news = chat.phase === 'failed' || chat.phase === 'stopped';
  const describedBy = [chat.fieldError ? errorId : null, chat.enterSends ? keysId : null].filter(Boolean).join(' ');
  const action = chat.busy ? (
    <IconButton variant="secondary" icon={Square} label="Stop" onPress={chat.stop} className={shape === 'pill' ? 'rounded-full' : undefined} />
  ) : (
    <IconButton
      variant="primary"
      icon={SendHorizontal}
      label="Send"
      disabled={!chat.input.trim() || chat.tooLong || chat.full}
      onPress={chat.send}
      className={shape === 'pill' ? 'rounded-full' : undefined}
    />
  );
  return (
    <View testID="chat-composer" className={cn('w-full gap-1.5', slot('chat.composer'))}>
      <Text
        testID="chat-status"
        role="status"
        aria-live="polite"
        accessibilityLiveRegion="polite"
        className={cn('px-1 text-sm', chat.phase === 'failed' ? 'font-medium text-danger' : 'text-muted', !news && SCREEN_READER_ONLY)}>
        {chat.status}
      </Text>
      {/* Web only: a screen reader hears the reply that just ended. Always rendered, because a live region that
          appears with its text is not read reliably. iOS and Android announce it from the conversation hook. */}
      {Platform.OS === 'web' ? (
        <Text testID="chat-readout" role="status" aria-live="polite" className={SCREEN_READER_ONLY}>
          {chat.heardReply}
        </Text>
      ) : null}
      <View
        testID="chat-field"
        className={cn(
          'w-full border border-border-strong bg-surface p-1.5 pl-4',
          tall ? 'gap-1 rounded-lg shadow-md' : 'flex-row items-end gap-2',
          shape === 'pill' ? 'rounded-3xl' : shape === 'box' && 'rounded-lg',
          Platform.select({ web: 'focus-within:border-focus focus-within:ring-2 focus-within:ring-focus/30' }),
          chat.tooLong && 'border-danger dark:border-danger'
        )}>
        <Input
          ref={box}
          value={chat.input}
          onChangeText={chat.setInput}
          onKeyPress={chat.onKeyPress}
          // The box stays editable while a reply streams. A box that turns read-only loses focus on iOS and
          // Android, and the keyboard closes. Send is Stop until the reply ends, so nothing goes out early.
          multiline
          numberOfLines={tall ? 2 : 1}
          textAlignVertical="top"
          placeholder={chat.busy ? 'Replying…' : 'Message the assistant'}
          aria-label="Message"
          accessibilityLabel="Message"
          invalid={chat.tooLong}
          {...(Platform.OS === 'web' && describedBy ? { 'aria-describedby': describedBy } : {})}
          className={cn(
            // The field has no edge of its own: the box around it is the edge, and it shows the focus ring.
            'h-auto max-h-40 min-h-10 flex-1 rounded-none border-0 bg-transparent px-0 py-2.5 leading-5 dark:border-0 dark:bg-transparent',
            'focus-visible:border-0 focus-visible:ring-0 dark:focus-visible:border-0',
            tall && 'min-h-14'
          )}
        />
        {tall ? (
          <View className="flex-row items-center justify-between gap-2">
            {footnote ? <Text className="text-xs text-muted">{footnote}</Text> : <View />}
            {action}
          </View>
        ) : (
          action
        )}
      </View>
      {chat.fieldError ? (
        <Text nativeID={errorId} className="px-1 text-sm font-medium text-danger">
          {chat.fieldError}
        </Text>
      ) : null}
      {/* Always rendered: a live region that appears with its text is not read reliably. A screen reader hears when
          the conversation nears its limit or fills up. */}
      <Text
        testID="chat-room"
        role="status"
        aria-live="polite"
        accessibilityLiveRegion="polite"
        className={cn('px-1 text-sm text-muted', chat.full && 'font-medium text-danger', !chat.roomWarning && SCREEN_READER_ONLY)}>
        {chat.roomWarning}
      </Text>
      {chat.showCount ? (
        <Text variant="muted" className={cn('px-1 text-right text-sm tabular-nums', chat.tooLong && 'font-medium text-danger')}>
          {chat.count} / {chat.maxChars}
        </Text>
      ) : null}
      {chat.enterSends ? (
        <Text nativeID={keysId} className={SCREEN_READER_ONLY}>
          Enter sends. Shift+Enter starts a new line. Esc stops a reply.
        </Text>
      ) : null}
    </View>
  );
}

/** Copy a reply as written (Markdown included), on the web, iOS, and Android. The toast says how it went. */
function CopyReply({ text }: { text: string }) {
  const toast = useToast();
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(text);
      toast.show('Reply copied.', { tone: 'success' });
    } catch {
      // The browser can refuse, for example without clipboard permission.
      toast.show('The reply could not be copied.', { tone: 'danger' });
    }
  };
  return <IconButton testID="chat-copy" icon={CopyIcon} label="Copy reply" onPress={copy} />;
}

/**
 * Under a reply: the note when it ended early, Copy once it stops changing, and Retry on the reply that ended
 * early. Retry writes that reply again.
 */
function ReplyActions({ chat, index, message, className }: { chat: Conversation; index: number; message: ChatMessage; className?: string }) {
  const last = index === chat.messages.length - 1;
  const waiting = chat.busy && last;
  const mark = chat.marks[index];
  const copyable = !!message.content && !waiting;
  const retry = last && !!chat.retry && !chat.busy;
  if (!mark && !copyable && !retry) return null;
  return (
    <View className={cn('flex-row flex-wrap items-center gap-x-1', className)}>
      {mark ? <Text className={cn('px-1 text-xs text-muted', slot('chat.note'))}>{MARK_TEXT[mark]}</Text> : null}
      {copyable ? <CopyReply text={message.content} /> : null}
      {retry ? (
        <Button variant="ghost" size="sm" icon={RotateCcw} onPress={chat.again}>
          Retry
        </Button>
      ) : null}
    </View>
  );
}

export type TurnLook = 'bubble' | 'prose' | 'card';

/**
 * One turn of the conversation. The person's turn is a bubble on the right in every layout. A reply is a bubble
 * beside the assistant's mark (thread), prose under a speaker line (document), or a card (spotlight).
 */
function Turn({ chat, index, message, look }: { chat: Conversation; index: number; message: ChatMessage; look: TurnLook }) {
  const mine = message.role === 'user';
  const waiting = chat.busy && index === chat.messages.length - 1;
  const userText = cn('text-base leading-relaxed text-on-accent', slot('chat.bubble.user.label'));
  if (mine) {
    // The document layout uses a quieter note; the theme's bubble slots still apply, with their text color.
    const note = look === 'prose';
    return (
      <View role="listitem" className="max-w-[88%] gap-1 self-end md:max-w-[80%]">
        <Text className={cn(SCREEN_READER_ONLY)}>You</Text>
        <View
          className={cn(
            'rounded-lg px-4 py-3',
            note ? 'bg-sunken' : 'rounded-br-sm bg-accent',
            slot('chat.bubble.user')
          )}>
          {/* The person's own words stay exactly as typed. */}
          <Text selectable className={note ? cn('text-base leading-relaxed text-ink', slot('chat.bubble.user.label')) : userText}>
            {message.content}
          </Text>
        </View>
      </View>
    );
  }
  const body = message.content ? (
    <ReplyText text={message.content} caret={waiting} className="text-base leading-relaxed text-ink" />
  ) : (
    <Text className="text-base leading-relaxed text-muted">{waiting ? 'Writing a reply…' : ''}</Text>
  );
  if (look === 'prose') {
    return (
      <View role="listitem" className="gap-2">
        <View className="flex-row items-center gap-2">
          <AssistantMark size={24} />
          <Text className={cn('text-xs font-semibold uppercase tracking-[0.08em] text-ink2', slot('chat.speaker'))}>Assistant</Text>
        </View>
        {body}
        <ReplyActions chat={chat} index={index} message={message} className="-ml-2" />
      </View>
    );
  }
  if (look === 'card') {
    return (
      <View role="listitem" className="gap-1">
        <View className={cn('gap-2 rounded-lg border border-border bg-surface px-4 py-3', slot('chat.bubble.assistant'))}>
          <View className="flex-row items-center gap-2">
            <AssistantMark size={20} />
            <Text className={cn('text-xs font-semibold uppercase tracking-[0.08em] text-ink2', slot('chat.speaker'))}>Assistant</Text>
            {waiting ? <Text className="text-xs text-accent">Writing…</Text> : null}
          </View>
          {body}
        </View>
        <ReplyActions chat={chat} index={index} message={message} />
      </View>
    );
  }
  return (
    <View role="listitem" className="max-w-[92%] flex-row items-start gap-2.5 self-start md:max-w-[80%]">
      <AssistantMark size={28} className="mt-0.5" />
      <View className="min-w-0 flex-1 gap-1">
        <Text className={SCREEN_READER_ONLY}>Assistant</Text>
        <View className={cn('rounded-lg rounded-tl-sm border border-border bg-surface px-4 py-3', slot('chat.bubble.assistant'))}>{body}</View>
        <ReplyActions chat={chat} index={index} message={message} />
      </View>
    </View>
  );
}

/** The conversation as a list: one item per turn. */
export function Turns({ chat, look, className }: { chat: Conversation; look: TurnLook; className?: string }) {
  return (
    <View testID="chat-conversation" role="list" aria-label="Conversation" className={cn(look === 'prose' ? 'gap-8' : 'gap-5', className)}>
      {chat.messages.map((message, index) => (
        <Turn key={index} chat={chat} index={index} message={message} look={look} />
      ))}
    </View>
  );
}

/**
 * Starters for an empty conversation: chips, or a list of rows (document). They fill an empty box only, so they
 * never replace text the person typed or got back, and they send nothing until the person sends.
 */
export function Starters({ chat, look = 'chips', className }: { chat: Conversation; look?: 'chips' | 'list'; className?: string }) {
  if (chat.input) return null;
  if (look === 'list') {
    return (
      <View role="list" aria-label="Suggestions" className={cn('border-t border-border', className)}>
        {STARTERS.map((starter) => (
          <View key={starter} role="listitem">
            <Pressable
              role="button"
              accessibilityHint="Puts this text in the message box"
              onPress={() => chat.start(starter)}
              className={cn(
                'min-h-12 flex-row items-center justify-between gap-3 border-b border-border px-1 py-3',
                Platform.select({ web: 'hover:bg-sunken' }),
                FOCUS_RING
              )}>
              <Text className="flex-1 text-base text-ink">{starter}</Text>
              <Icon as={ArrowRight} size={16} className="text-accent" />
            </Pressable>
          </View>
        ))}
      </View>
    );
  }
  return (
    <View className={cn('flex-row flex-wrap justify-center gap-2', className)}>
      {STARTERS.map((starter) => (
        <Pressable
          key={starter}
          role="button"
          accessibilityHint="Puts this text in the message box"
          onPress={() => chat.start(starter)}
          className={cn(
            'min-h-10 flex-row items-center rounded-full border border-border-strong bg-surface px-4 py-2',
            Platform.select({ web: 'hover:border-accent' }),
            FOCUS_RING,
            slot('chat.chip')
          )}>
          <Text className="text-sm font-medium text-ink">{starter}</Text>
        </Pressable>
      ))}
    </View>
  );
}
