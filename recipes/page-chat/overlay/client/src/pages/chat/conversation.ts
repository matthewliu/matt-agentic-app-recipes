// The chat conversation: messages, the reply stream, Stop and Retry, Clear chat with Undo, the room left, what
// screen readers hear, and the scroll of the conversation. The three layouts (thread.tsx, document.tsx, and
// spotlight.tsx) draw the same conversation from this hook. The conversation is kept in the kit's signed-in memory
// (JavaScript memory only, never device storage), so it survives a move to another signed-in page and is dropped
// on sign-out, an account change, or a reload.
import * as React from 'react';
import {
  AccessibilityInfo,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  type ScrollView,
  type TextInput,
  type TextInputKeyPressEvent,
  type View,
} from 'react-native';

import { useAnnounce } from '@/components/ui/components/announce';
import { useToast } from '@/components/ui/components/toast';
import { useSessionMemory } from '@/components/ui/shell';
import { useSession } from '@/session';

import { useKeyboardLift } from './keyboard';
import { speakable } from './reply-text';
import { type ChatMessage, charCount, conversationProblem, LIMITS, refusalMessage, streamChat } from './transport';

/** Prompts that fill the message box on an empty conversation. They send nothing until the person sends. */
export const STARTERS = [
  'What can you help me with?',
  'Help me plan my week',
  'Draft a short reply to a customer',
  'Explain a term in plain words',
] as const;

/** Warn once the conversation has used this share of its message or character limit. */
const ROOM_WARN = 0.75;
/** Show the character count once a message is this close to the room it has. */
const COUNT_WITHIN = 1000;
/** The conversation follows a reply while the person is this close to its end. */
const FOLLOW_WITHIN = 96;

/**
 * The message box stays open while a reply streams, so the phone keyboard stays up. When a message comes back to
 * the box, it keeps the draft that the person typed meanwhile, after a blank line.
 */
const withDraft = (message: string, draft: string) => (draft.trim() ? `${message}\n\n${draft}` : message);

/**
 * True on the web with a mouse or trackpad. There Enter sends; on a touch keyboard Return starts a new line,
 * as people expect, and the Send button sends.
 */
function useEnterSends() {
  // The static HTML and the first browser render use false, so they agree. React reads the pointer right after.
  return React.useSyncExternalStore(watchPointer, finePointer, () => false);
}
const FINE_POINTER = '(pointer: fine)';
const finePointer = () => Platform.OS === 'web' && !!window.matchMedia?.(FINE_POINTER).matches;
/** Reads the pointer again when it changes, for example when a tablet gets a keyboard with a trackpad. */
const watchPointer = (onChange: () => void) => {
  if (Platform.OS !== 'web' || !window.matchMedia) return () => {};
  const query = window.matchMedia(FINE_POINTER);
  query.addEventListener?.('change', onChange);
  return () => query.removeEventListener?.('change', onChange);
};

export type Phase = 'idle' | 'replying' | 'stopped' | 'failed';
/** Why a reply ended early: the person stopped it, or it failed after some text arrived. */
export type Mark = 'stopped' | 'cut';
export const MARK_TEXT: Record<Mark, string> = { stopped: 'Stopped before the end', cut: 'Cut off before the end' };

/** What the signed-in memory keeps between visits to the page. `account` guards against another account. */
type Kept = {
  account: string;
  messages: ChatMessage[];
  marks: Record<number, Mark>;
  retry: ChatMessage[] | null;
  input: string;
  notice: string;
  phase: Phase;
};

type RetryBase = { messages: ChatMessage[]; marks: Record<number, Mark>; retry: ChatMessage[] | null; input: string };

export type Conversation = ReturnType<typeof useConversation>;

export function useConversation(account: string) {
  const { apiStream } = useSession();
  const memory = useSessionMemory<Kept>('chat');
  // The kept conversation seeds the first render only. Each state reads it once, at mount, and the page keeps
  // no copy of its own, so after Clear chat and its Undo no copy stays in this component.
  const seed = (): Kept | undefined => {
    const value = memory.read();
    return value?.account === account ? value : undefined;
  };
  const [messages, setMessages] = React.useState<ChatMessage[]>(() => seed()?.messages ?? []);
  const [input, setInput] = React.useState(() => seed()?.input ?? '');
  const [phase, setPhase] = React.useState<Phase>(() => seed()?.phase ?? 'idle');
  const [notice, setNotice] = React.useState(() => seed()?.notice ?? '');
  // After a reply ended early with some text: the request to write that reply again. Retry sits under that
  // reply; it never locks the box. When no text came, the message is back in the box, so Send is the retry.
  const [retry, setRetry] = React.useState<ChatMessage[] | null>(() => seed()?.retry ?? null);
  // Replies that ended early, by index. The mark is screen state only; the server gets the text as written.
  const [marks, setMarks] = React.useState<Record<number, Mark>>(() => seed()?.marks ?? {});
  // The reply that just ended, as a screen reader hears it (WCAG 4.1.3): the status line alone says only that
  // a reply came. Cleared when a reply starts, so the same text after a Retry is heard again. Never kept: a
  // return to the page reads nothing again.
  const [readout, setReadout] = React.useState('');
  const toast = useToast();
  const active = React.useRef<AbortController | null>(null);
  const page = React.useRef<React.ComponentRef<typeof View>>(null);
  const scroll = React.useRef<React.ComponentRef<typeof ScrollView>>(null);
  const box = React.useRef<React.ComponentRef<typeof TextInput>>(null);
  // The current conversation, for an Undo that runs after later renders.
  const current = React.useRef(messages);
  // The latest state, for the save when the page goes away mid-reply.
  const latest = React.useRef({ messages, input, marks });
  React.useEffect(() => {
    current.current = messages;
    latest.current = { messages, input, marks };
  }, [messages, input, marks]);
  // The id of the Clear chat toast while it can still offer Undo.
  const undoToast = React.useRef<number | null>(null);
  // While a Retry runs: the conversation as it was before it, given back if the Retry brings no text.
  const retryBase = React.useRef<RetryBase | null>(null);
  // True while the person is at the end of the conversation. The conversation then follows the reply, and opens
  // at the newest message on a return to the page. Scrolling up to read stops the follow until they come back.
  const pinned = React.useRef(true);
  const enterSends = useEnterSends();
  const keyboard = useKeyboardLift(page);

  const busy = phase === 'replying';

  // Keep the conversation for the next visit. A reply in progress is saved when the page goes away instead.
  React.useEffect(() => {
    if (busy) return;
    memory.write(messages.length || input ? { account, messages, marks, retry, input, notice, phase } : undefined);
  }, [memory, account, busy, messages, marks, retry, input, notice, phase]);

  React.useEffect(
    () => () => {
      // Leaving the page stops a reply in progress. It is kept as if the person pressed Stop.
      if (active.current) {
        active.current.abort();
        active.current = null;
        const { messages: now, marks: had } = latest.current;
        const last = now[now.length - 1];
        const request = now.slice(0, -1);
        const base = retryBase.current;
        retryBase.current = null;
        if (!last?.content && base) {
          // A Retry that brought no text: keep the conversation as it was before the Retry.
          memory.write({
            account,
            ...base,
            input: latest.current.input.trim() ? latest.current.input : base.input,
            notice: 'Reply stopped when you left the page. The earlier reply stays. Retry to write it again, or send a new message.',
            phase: 'stopped',
          });
        } else if (last?.content) {
          memory.write({
            account,
            messages: now,
            marks: { ...had, [now.length - 1]: 'stopped' },
            retry: request,
            input: latest.current.input,
            notice: 'Reply stopped when you left the page. Send a new message, or Retry to write it again.',
            phase: 'stopped',
          });
        } else {
          memory.write({
            account,
            messages: request.slice(0, -1),
            marks: had,
            retry: null,
            input: withDraft(request[request.length - 1]?.content ?? '', latest.current.input),
            notice: 'Reply stopped when you left the page. Your message is back in the box.',
            phase: 'stopped',
          });
        }
      }
      // An Undo cannot reach this page after it goes away.
      if (undoToast.current !== null) toast.dismiss(undoToast.current);
    },
    // Runs on unmount only: the account is fixed for the page (screen.tsx keys it by account), and the memory
    // slot and the toast API keep one identity. It reads the latest state through refs.
    [account, memory, toast]
  );

  // On the web, Esc stops a reply. The capture phase is needed: react-native-web's TextInput stops every
  // keydown from bubbling, so a bubbling listener never hears Esc while the message box has focus. Only Esc
  // in the message box or on the page body counts, so Esc that closes a menu or dialog stops nothing.
  React.useEffect(() => {
    if (Platform.OS !== 'web' || !busy) return;
    const onKey = (event: KeyboardEvent) => {
      const here = event.target === document.body || event.target === (box.current as unknown);
      if (event.key === 'Escape' && here) active.current?.abort();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy]);

  const status = busy ? 'Replying…' : notice || (messages.length ? 'Reply complete.' : '');
  const heardReply = readout ? `Assistant: ${readout}` : '';
  // iOS VoiceOver reads no live region, so it hears the status here, with the reply first: one announcement,
  // because a second one would cut off the first. A kept status is old news on a return to the page, so it
  // is not spoken again until the status changes.
  const spoken = busy ? 'Replying' : [heardReply, status].filter(Boolean).join(' ') || null;
  const [heard, setHeard] = React.useState(() => (seed() ? spoken : null));
  if (heard !== null && heard !== spoken) setHeard(null);
  useAnnounce(heard === null ? spoken : null);
  // Android TalkBack reads the status line's live region; the reply itself is announced here.
  React.useEffect(() => {
    if (Platform.OS === 'android' && heardReply) AccessibilityInfo.announceForAccessibility(heardReply);
  }, [heardReply]);

  // On the web, put the person back in the message box when the control they used went away (Send, Stop,
  // Retry, Clear chat, Undo). If they moved to another control meanwhile, leave focus there. On a phone this
  // would open the keyboard, so it is web only.
  const refocus = () => {
    if (Platform.OS !== 'web') return;
    const at = document.activeElement;
    const composer = document.querySelector('[data-testid="chat-composer"]');
    // Safari does not focus a clicked button; focus can land on #main (the shell's focus target) instead.
    if (at && at !== document.body && at.id !== 'main' && !composer?.contains(at)) return;
    (box.current as unknown as HTMLElement | null)?.focus({ preventScroll: true });
  };

  // Drop the conversation. The message box keeps any unsent text.
  const reset = () => {
    active.current?.abort();
    active.current = null;
    retryBase.current = null;
    setReadout('');
    setMessages([]);
    setMarks({});
    setPhase('idle');
    setNotice('');
    setRetry(null);
  };

  // Clear chat is the person's choice, so it can be undone for a few seconds. It is not offered mid-reply.
  const clearChat = () => {
    const saved = { messages, marks, retry, notice, phase };
    reset();
    // Clear chat leaves with the conversation; put the person back in the message box.
    if (Platform.OS === 'web') box.current?.focus();
    undoToast.current = toast.show('Chat cleared.', {
      action: {
        label: 'Undo',
        onPress: () => {
          undoToast.current = null;
          // Undo removes its button; put the person back in the message box.
          if (Platform.OS === 'web') box.current?.focus();
          // Sending a message closes this toast, so a new conversation is never replaced. This guard is for
          // a press that races the send.
          if (active.current || current.current.length) return;
          pinned.current = true;
          setMessages(saved.messages);
          setMarks(saved.marks);
          setRetry(saved.retry);
          setNotice(saved.notice);
          setPhase(saved.phase);
        },
      },
    });
  };

  // Nothing usable came back. After a Retry, put back the conversation as it was before the Retry (the
  // earlier partial reply and any unsent text) and return true. Otherwise drop the turn and put the person's
  // message back in the box to edit or send again.
  const restore = (request: ChatMessage[]) => {
    const base = retryBase.current;
    retryBase.current = null;
    if (base) {
      setMessages(base.messages);
      setMarks(base.marks);
      setRetry(base.retry);
      // The box stays open during a reply, so keep what the person typed there.
      setInput((now) => (now.trim() ? now : base.input));
      return true;
    }
    // A request always ends with the person's message: send() builds it that way.
    const text = request[request.length - 1]?.content ?? '';
    setMessages(request.slice(0, -1));
    setInput((now) => withDraft(text, now));
    return false;
  };

  const run = async (request: ChatMessage[], base: RetryBase | null = null) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    retryBase.current = base;
    pinned.current = true;
    // A new message starts a new conversation after Clear chat, so the old one can no longer come back.
    if (undoToast.current !== null) {
      toast.dismiss(undoToast.current);
      undoToast.current = null;
    }
    setPhase('replying');
    setNotice('');
    setReadout('');
    setRetry(null);
    // A reply written again replaces the one that ended early, and so loses its mark.
    setMarks((had) => Object.fromEntries(Object.entries(had).filter(([index]) => Number(index) < request.length)));
    setMessages([...request, { role: 'assistant', content: '' }]);
    let reply = '';
    try {
      await streamChat(apiStream, request, controller.signal, (text) => {
        if (active.current !== controller) return;
        reply += text;
        // Text arrived: the Retry replaces the earlier reply, so the copy from before it goes.
        if (reply) retryBase.current = null;
        setMessages([...request, { role: 'assistant', content: reply }]);
      });
      if (active.current !== controller) return;
      if (!reply) {
        // An empty reply cannot stay in the conversation: the server refuses an empty message.
        setPhase('failed');
        setNotice(
          restore(request)
            ? 'The assistant sent an empty reply. The earlier reply stays. Retry to write it again, or send a new message.'
            : 'The assistant sent an empty reply. Your message is back in the box to send again.'
        );
        return;
      }
      retryBase.current = null;
      setReadout(speakable(reply));
      setPhase('idle');
    } catch (error) {
      if (active.current !== controller) return;
      const failure = refusalMessage(error);
      if (failure.signedOut) {
        // The host session ends (a 401, or a 403 not_allowed); drop the conversation before the page goes.
        // Any other refusal leaves the person signed in, so it keeps the conversation like any failure.
        retryBase.current = null;
        reset();
        setNotice(failure.message);
        setPhase('failed');
        return;
      }
      const aborted = controller.signal.aborted;
      if (reply) {
        // Keep what was written, marked as ended early: the person may be reading it. They can send a new
        // message, or Retry to write the reply again.
        setMessages([...request, { role: 'assistant', content: reply }]);
        setMarks((had) => ({ ...had, [request.length]: aborted ? 'stopped' : 'cut' }));
        setReadout(speakable(reply));
        setRetry(request);
        setNotice(
          aborted
            ? 'Reply stopped. Send a new message, or Retry to write it again.'
            : `${failure.message} The text so far stays. Retry to write the reply again, or send a new message.`
        );
      } else if (restore(request)) {
        // A Retry that brought no text: the conversation is as it was before the Retry.
        setNotice(
          aborted
            ? 'Reply stopped. The earlier reply stays. Retry to write it again, or send a new message.'
            : `${failure.message} The earlier reply stays. Retry to write it again, or send a new message.`
        );
      } else {
        setNotice(aborted ? 'Reply stopped. Your message is back in the box.' : `${failure.message} Your message is back in the box.`);
      }
      setPhase(aborted ? 'stopped' : 'failed');
    } finally {
      if (active.current === controller) active.current = null;
      refocus();
    }
  };

  // Room left before the server's limits. The box, the count, and Send all use it, so the page never offers
  // a send the server would refuse.
  const count = charCount(input);
  const usedChars = messages.reduce((sum, message) => sum + charCount(message.content), 0);
  const roomChars = Math.max(0, LIMITS.conversationChars - usedChars);
  const maxChars = Math.min(LIMITS.messageChars, roomChars);
  // The new message must fit in the message limit; the reply then takes one more place.
  const full = messages.length + 1 > LIMITS.messages || roomChars === 0;
  // A full conversation has one message: the room line. The box adds no error or count of its own.
  const tooLong = !full && count > maxChars;
  const fieldError = !tooLong
    ? undefined
    : count > LIMITS.messageChars
      ? `Keep a message to ${LIMITS.messageChars} characters or fewer.`
      : `This conversation has room for ${roomChars} more characters. Shorten the message, or clear the chat.`;
  // Past ROOM_WARN of either limit, the page says how much is left. Each question adds a message and a reply.
  const questionsLeft = Math.max(1, Math.floor((LIMITS.messages - messages.length) / 2));
  const roomWarning = full
    ? 'This conversation is full. Clear the chat to start a new one.'
    : messages.length >= LIMITS.messages * ROOM_WARN || usedChars >= LIMITS.conversationChars * ROOM_WARN
      ? `This conversation is nearly full: room for about ${questionsLeft} more ${questionsLeft === 1 ? 'question' : 'questions'} or ${roomChars} characters. Clear the chat to start a new one.`
      : '';
  const showCount = !!count && !full && count >= maxChars - COUNT_WITHIN;

  // iOS has no live regions: say it once when the conversation fills up.
  useAnnounce(full ? roomWarning : null);

  const send = () => {
    const text = input.trim();
    // A message that does not fit shows its reason under the box, so Enter adds no second message.
    if (!text || active.current || full || tooLong) return;
    const next: ChatMessage[] = [...messages, { role: 'user', content: text }];
    // The checks above match the server's; this is the last guard before the request.
    const problem = conversationProblem(next);
    if (problem) {
      setNotice(problem);
      setPhase('failed');
      return;
    }
    setInput('');
    // Send becomes Stop while the reply streams. On the web, focus stays in the box, where Esc stops.
    if (Platform.OS === 'web') box.current?.focus();
    void run(next);
  };

  const stop = () => active.current?.abort();

  const again = () => {
    // Keep the conversation as it is now, so a Retry that brings no text gives it back unchanged.
    if (retry) void run(retry, { messages, marks, retry, input });
  };

  /** Starters fill an empty box only, so they never replace text the person typed or got back. */
  const start = (text: string) => {
    setInput(text);
    box.current?.focus();
  };

  // With a mouse or trackpad, Enter sends and Shift+Enter adds a line. A composing IME keeps Enter for itself.
  const onKeyPress = (event: TextInputKeyPressEvent) => {
    if (!enterSends) return;
    // react-native-web passes the browser's key event fields.
    const { key, shiftKey, isComposing } = event.nativeEvent as { key: string; shiftKey?: boolean; isComposing?: boolean };
    if (key === 'Enter' && !shiftKey && !isComposing) {
      (event as unknown as { preventDefault?: () => void }).preventDefault?.();
      send();
    }
  };

  // The conversation scroll. It opens at the newest message, follows a reply while the person is at the end, and
  // keeps the end in view when the keyboard makes the conversation shorter.
  const toEnd = () => {
    if (pinned.current) scroll.current?.scrollToEnd({ animated: false });
  };
  /** Where the person left the conversation: at its end (follow it) or higher up (leave it there). */
  const settle = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    pinned.current = contentSize.height - contentOffset.y - layoutMeasurement.height < FOLLOW_WITHIN;
  };
  const scrollProps = {
    ref: scroll,
    onContentSizeChange: toEnd,
    onLayout: toEnd,
    // On iOS and Android, only the person's own drag decides. A scroll event from the page's own scroll to the end
    // can arrive after the content has grown, and it would read as a scroll up. The web has no drag events for a
    // wheel or a trackpad, so it reads every scroll.
    ...(Platform.OS === 'web'
      ? { onScroll: settle, scrollEventThrottle: 64 }
      : {
          onScrollBeginDrag: () => {
            pinned.current = false;
          },
          onScrollEndDrag: settle,
          onMomentumScrollEnd: settle,
        }),
  };
  const pageProps = {
    ref: page,
    // The page's size changes with the window (rotation, a tablet split view): measure the keyboard cover again.
    onLayout: (_event: LayoutChangeEvent) => keyboard.measure(),
    style: keyboard.lift ? { paddingBottom: keyboard.lift } : undefined,
  };

  return {
    messages,
    marks,
    retry,
    busy,
    phase,
    status,
    heardReply,
    input,
    setInput,
    box,
    enterSends,
    onKeyPress,
    send,
    stop,
    again,
    start,
    clearChat,
    count,
    maxChars,
    showCount,
    full,
    tooLong,
    fieldError,
    roomWarning,
    scrollProps,
    pageProps,
  };
}
